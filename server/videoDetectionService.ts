import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import { db } from './database.ts';
import { calculateSafetyScores, type PPECheck, type WorkerDetection } from './detectionService.ts';
import { generateInspectionReport } from './reportGeneratorService.ts';
import { indexVideoAnalysisForRag } from './videoRagService.ts';

const execFileAsync = promisify(execFile);

export class VideoInferenceError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'VideoInferenceError';
    this.statusCode = statusCode;
  }
}

export interface VideoProgressState {
  mediaId: string;
  analysisId?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  stage: string;
  progress: number;
  framesProcessed: number;
  totalFramesToProcess: number;
  message: string;
  error?: string;
  updatedAt: string;
}

const progressStore = new Map<string, VideoProgressState>();

export function getVideoProcessingStatus(mediaId: string): VideoProgressState | null {
  return progressStore.get(mediaId) || null;
}

function setProgress(mediaId: string, patch: Partial<VideoProgressState>) {
  const prev = progressStore.get(mediaId) || {
    mediaId,
    status: 'processing',
    stage: 'initializing',
    progress: 0,
    framesProcessed: 0,
    totalFramesToProcess: 0,
    message: 'Initializing video inspection pipeline...',
    updatedAt: new Date().toISOString(),
  };
  progressStore.set(mediaId, {
    ...prev,
    ...patch,
    updatedAt: new Date().toISOString(),
  });
}

const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.avi', '.mov', '.mkv', '.webm']);

const PPE_LABELS: Record<string, string> = {
  helmet: 'Helmet',
  vest: 'Safety Vest',
  gloves: 'Gloves',
  safety_shoes: 'Safety Shoes',
  goggles: 'Goggles',
  mask: 'Face Mask',
};

function findAvailableFontFile(): string | null {
  const candidates = [
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    'C:\\Windows\\Fonts\\arialbd.ttf',
    'C:\\Windows\\Fonts\\arial.ttf',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

async function probeVideoMetadata(filePath: string): Promise<{
  durationSec: number;
  fps: number;
  width: number;
  height: number;
  totalFrames: number;
  codec: string;
}> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 15000 }
    );

    const parsed = JSON.parse(stdout || '{}');
    const videoStream = (parsed.streams || []).find((s: any) => s.codec_type === 'video');
    if (!videoStream) {
      throw new VideoInferenceError(422, 'Uploaded file does not contain a valid decodable video stream.');
    }

    const width = Number(videoStream.width || 1280);
    const height = Number(videoStream.height || 720);
    const rateParts = String(videoStream.r_frame_rate || videoStream.avg_frame_rate || '25/1').split('/');
    const num = Number(rateParts[0] || 25);
    const den = Number(rateParts[1] || 1);
    const fps = den > 0 && num > 0 ? Math.round((num / den) * 100) / 100 : 25;

    const durationSec = Math.round(
      Number(videoStream.duration || parsed.format?.duration || 0) * 100
    ) / 100;

    let totalFrames = Number(videoStream.nb_frames || 0);
    if (!totalFrames && durationSec > 0 && fps > 0) {
      totalFrames = Math.round(durationSec * fps);
    }

    if (durationSec <= 0 && totalFrames <= 0) {
      throw new VideoInferenceError(422, 'Video appears corrupt or has zero duration/frames.');
    }

    return {
      durationSec: durationSec > 0 ? durationSec : Math.round((totalFrames / fps) * 100) / 100,
      fps,
      width,
      height,
      totalFrames: Math.max(1, totalFrames),
      codec: String(videoStream.codec_name || 'unknown'),
    };
  } catch (err: any) {
    if (err instanceof VideoInferenceError) throw err;
    throw new VideoInferenceError(
      422,
      `Failed to read video metadata with ffprobe. Ensure the file is a valid MP4/AVI/MOV/MKV video (${err.message || err}).`
    );
  }
}

function computeIoU(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): number {
  const ax2 = a.x + a.width;
  const ay2 = a.y + a.height;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.height;
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);
  if (ix2 <= ix1 || iy2 <= iy1) return 0;
  const inter = (ix2 - ix1) * (iy2 - iy1);
  const union = Math.max(1, a.width * a.height) + Math.max(1, b.width * b.height) - inter;
  return union > 0 ? inter / union : 0;
}

function centroidDistanceNormalized(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  canvasW: number,
  canvasH: number
): number {
  const acx = (a.x + a.width / 2) / Math.max(1, canvasW);
  const acy = (a.y + a.height / 2) / Math.max(1, canvasH);
  const bcx = (b.x + b.width / 2) / Math.max(1, canvasW);
  const bcy = (b.y + b.height / 2) / Math.max(1, canvasH);
  return Math.hypot(acx - bcx, acy - bcy);
}

async function tryFlaskVideoDetection(params: {
  filePath: string;
  samplingRate: number;
  confThreshold: number;
  requiredPPE: string[];
  outputAnnotatedPath: string;
  framesOutputDir: string;
}): Promise<any | null> {
  const flaskUrl = (process.env.FLASK_INFERENCE_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');
  try {
    const healthRes = await fetch(`${flaskUrl}/api/health`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!healthRes.ok) return null;
    const health = await healthRes.json();
    if (!health?.model_loaded) return null;

    const detectRes = await fetch(`${flaskUrl}/api/video/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        video_path: params.filePath,
        sampling_rate: params.samplingRate,
        conf_threshold: params.confThreshold,
        required_ppe: params.requiredPPE,
        output_annotated_path: params.outputAnnotatedPath,
        frames_output_dir: params.framesOutputDir,
      }),
      signal: AbortSignal.timeout(300000),
    });

    if (!detectRes.ok) {
      const errBody = await detectRes.json().catch(() => ({}));
      throw new VideoInferenceError(
        detectRes.status === 503 ? 503 : 422,
        errBody.error || `Flask YOLO video inference failed with status ${detectRes.status}`
      );
    }

    return await detectRes.json();
  } catch (err: any) {
    if (err instanceof VideoInferenceError) throw err;
    // Flask not reachable in container -> fall through to Gemini real frame extraction
    return null;
  }
}

async function analyzeExtractedFrameWithGemini(
  ai: GoogleGenAI,
  framePath: string,
  frameNumber: number,
  timestampSec: number,
  requiredPPE: string[],
  confThreshold: number,
  width: number,
  height: number
): Promise<WorkerDetection[]> {
  const frameBuffer = fs.readFileSync(framePath);
  const prompt = `
You are an industrial workplace safety AI PPE detector analyzing Frame #${frameNumber} (timestamp ${timestampSec}s) extracted from a surveillance video.
Required PPE categories to inspect: ${requiredPPE.join(', ')}.

CRITICAL RULES:
1. Only detect workers/persons actually visible in this frame. If zero workers are visible, return {"workers": []}.
2. For each visible worker, return normalized bounding box [ymin, xmin, ymax, xmax] in 0..1000 coordinates.
3. For each requested PPE item (${requiredPPE.join(', ')}):
   - "compliant": Only if clearly visible and worn properly.
   - "violation": Only if the body area is visible and the PPE is clearly missing (e.g., bare head without helmet, no high-vis vest, bare hands without gloves, non-safety shoes, bare eyes without goggles).
   - "unverified": If that body part is cropped out of frame, occluded, blurred, or too small to verify reliably. NEVER assume compliance when uncertain!
4. Keep confidence between 0.0 and 1.0 reflecting actual visual certainty.

Return strictly valid JSON:
{
  "workers": [
    {
      "bbox": { "ymin": 120, "xmin": 180, "ymax": 880, "xmax": 440 },
      "ppeChecks": {
        "helmet": { "status": "compliant" | "violation" | "unverified", "confidence": 0.92, "label": "Helmet" | "No Helmet" | "Unable to verify Helmet" }
      }
    }
  ]
}
`;

  const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
  let lastError: any = null;
  for (let attempt = 0; attempt < candidateModels.length; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: candidateModels[attempt],
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: frameBuffer.toString('base64'),
                },
              },
              { text: prompt },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
        },
      });

      const rawText = response.text?.trim() || '';
      if (!rawText) throw new Error('Empty response from Gemini Vision API');
      const parsed = JSON.parse(rawText);
      const rawWorkers = Array.isArray(parsed.workers) ? parsed.workers : [];

      return rawWorkers.map((w: any, idx: number) => {
        const ymin = Math.max(0, Math.min(980, Number(w.bbox?.ymin ?? 120)));
        const xmin = Math.max(0, Math.min(980, Number(w.bbox?.xmin ?? 180)));
        const ymax = Math.max(ymin + 20, Math.min(1000, Number(w.bbox?.ymax ?? 880)));
        const xmax = Math.max(xmin + 20, Math.min(1000, Number(w.bbox?.xmax ?? 440)));

        const x = Math.round((xmin / 1000) * width);
        const y = Math.round((ymin / 1000) * height);
        const bw = Math.max(24, Math.round(((xmax - xmin) / 1000) * width));
        const bh = Math.max(36, Math.round(((ymax - ymin) / 1000) * height));

        const checks: Record<string, PPECheck> = {};
        let hasViolation = false;
        let hasUnverifiedOnly = true;

        for (const item of requiredPPE) {
          const readable = PPE_LABELS[item] || item.replace('_', ' ');
          const itemRes = w.ppeChecks?.[item];
          if (!itemRes) {
            checks[item] = {
              detected: false,
              status: 'unverified',
              confidence: 0,
              label: `Unable to verify ${readable}`,
            };
            continue;
          }

          let status: PPECheck['status'] =
            itemRes.status === 'violation'
              ? 'violation'
              : itemRes.status === 'compliant'
              ? 'compliant'
              : itemRes.status === 'unsupported'
              ? 'unsupported'
              : 'unverified';

          const conf = Math.max(0, Math.min(0.99, Number(itemRes.confidence ?? 0.85)));
          if (status === 'compliant' && conf < confThreshold) {
            status = 'unverified';
          }

          if (status === 'violation') {
            hasViolation = true;
            hasUnverifiedOnly = false;
          } else if (status === 'compliant') {
            hasUnverifiedOnly = false;
          }

          const defaultLabel =
            status === 'violation'
              ? `No ${readable}`
              : status === 'compliant'
              ? readable
              : status === 'unsupported'
              ? `${readable} (Unsupported)`
              : `Unable to verify ${readable}`;

          checks[item] = {
            detected: status === 'compliant',
            status,
            confidence: Math.round(conf * 100) / 100,
            label: itemRes.label || defaultLabel,
          };
        }

        const complianceStatus: WorkerDetection['complianceStatus'] = hasViolation
          ? 'Violation detected'
          : hasUnverifiedOnly
          ? 'Unable to verify'
          : 'Compliant';

        return {
          id: `det-f${frameNumber}-w${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
          trackId: `TRK-${String(idx + 1).padStart(2, '0')}`,
          frameNumber,
          timestampSec,
          bbox: { x, y, width: bw, height: bh },
          complianceStatus,
          ppeChecks: checks,
        };
      });
    } catch (err: any) {
      lastError = err;
      if (attempt < candidateModels.length - 1) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
  }

  throw new VideoInferenceError(
    503,
    `AI inference failed on frame #${frameNumber}: ${lastError?.message || 'Unknown vision error'}`
  );
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

async function renderAnnotatedFrame(
  rawFramePath: string,
  outFramePath: string,
  workers: WorkerDetection[],
  timestampSec: number,
  frameWidth: number,
  frameHeight: number
) {
  const filters: string[] = [];
  const fontFile = findAvailableFontFile();
  const fontOpt = fontFile ? `fontfile=${fontFile.replace(/:/g, '\\:')}:` : '';

  // Top-left SafeGuard.AI frame HUD
  filters.push(`drawbox=x=10:y=10:w=360:h=30:color=0x0f172a@0.85:t=fill`);
  if (fontFile) {
    const hudTxt = escapeDrawtext(`SafeGuard.AI | t=${timestampSec.toFixed(1)}s | Workers=${workers.length}`);
    filters.push(`drawtext=${fontOpt}text='${hudTxt}':x=18:y=18:fontsize=14:fontcolor=white`);
  }

  for (const wk of workers) {
    const x = Math.max(0, Math.min(frameWidth - 4, Math.round(wk.bbox.x)));
    const y = Math.max(0, Math.min(frameHeight - 4, Math.round(wk.bbox.y)));
    const w = Math.max(10, Math.min(frameWidth - x, Math.round(wk.bbox.width)));
    const h = Math.max(10, Math.min(frameHeight - y, Math.round(wk.bbox.height)));

    const hexColor =
      wk.complianceStatus === 'Violation detected'
        ? '0xef4444'
        : wk.complianceStatus === 'Compliant'
        ? '0x10b981'
        : '0xf59e0b';

    filters.push(`drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${hexColor}@0.95:t=3`);

    const viols = Object.values(wk.ppeChecks)
      .filter((c) => c.status === 'violation')
      .map((c) => c.label)
      .slice(0, 2);

    const tag =
      wk.complianceStatus === 'Violation detected'
        ? `VIOLATION${viols.length ? ': ' + viols.join(', ') : ''}`
        : wk.complianceStatus === 'Compliant'
        ? 'COMPLIANT'
        : 'UNVERIFIED';

    const labelY = Math.max(42, y - 22);
    filters.push(`drawbox=x=${x}:y=${labelY}:w=${Math.min(frameWidth - x, Math.max(170, w))}:h=20:color=${hexColor}@0.9:t=fill`);
    if (fontFile) {
      const lbl = escapeDrawtext(`${wk.trackId} ${tag}`);
      filters.push(`drawtext=${fontOpt}text='${lbl}':x=${x + 6}:y=${labelY + 4}:fontsize=12:fontcolor=white`);
    }
  }

  await execFileAsync(
    'ffmpeg',
    ['-y', '-i', rawFramePath, '-vf', filters.join(','), '-q:v', '2', outFramePath],
    { timeout: 15000 }
  );
}

export async function executeVideoAnalysis(config: {
  mediaId: string;
  filePath: string;
  filename: string;
  siteName: string;
  industry: string;
  requiredPPE?: string[];
  confidenceThreshold?: number;
  samplingRate?: number;
  policyWeights?: Record<string, number>;
}) {
  const analysisId = `ana-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const startTime = Date.now();
  const requiredPPE =
    config.requiredPPE && config.requiredPPE.length > 0
      ? config.requiredPPE
      : ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles'];
  const confThreshold = config.confidenceThreshold || 0.5;
  const requestedSamplingRate = Math.max(0.25, config.samplingRate || 1.0);

  const ext = path.extname(config.filename || config.filePath).toLowerCase();
  if (!ALLOWED_VIDEO_EXTENSIONS.has(ext)) {
    throw new VideoInferenceError(
      400,
      `Unsupported video format '${ext}'. Supported formats: MP4, AVI, MOV, MKV, WEBM.`
    );
  }
  if (!fs.existsSync(config.filePath)) {
    throw new VideoInferenceError(404, 'Uploaded video file could not be located on disk.');
  }

  const framesDirName = `frames_${config.mediaId}`;
  const framesOutputDir = path.resolve(process.cwd(), 'processed', framesDirName);
  const annotatedVideoName = `annotated_${path.parse(config.filename).name}_${Date.now()}.mp4`;
  const annotatedVideoFullPath = path.resolve(process.cwd(), 'processed', annotatedVideoName);
  const annotatedVideoRelPath = `/processed/${annotatedVideoName}`;

  try {
    setProgress(config.mediaId, {
      analysisId,
      status: 'processing',
      stage: 'probing',
      progress: 8,
      message: 'Validating video stream & reading FPS/duration metadata...',
    });

    const probe = await probeVideoMetadata(config.filePath);

    const nowIso = new Date().toISOString();
    const defaultWeights: Record<string, number> = {
      helmet: 30,
      vest: 25,
      gloves: 20,
      safety_shoes: 15,
      goggles: 10,
      mask: 10,
    };
    const weights = { ...defaultWeights, ...(config.policyWeights || {}) };

    // Record initial analysis row in DB
    db.prepare(`
      UPDATE media
      SET duration_sec = ?, fps = ?, total_frames = ?, status = 'processing'
      WHERE id = ?
    `).run(probe.durationSec, probe.fps, probe.totalFrames, config.mediaId);

    db.prepare(`
      INSERT INTO analyses (
        id, media_id, status, progress, safety_score, risk_score, risk_level,
        total_persons, confirmed_violations, unverified_checks, duration_ms,
        frames_analyzed, unique_workers, total_observations, sampling_rate,
        model_name, policy_version, metadata_json, created_at
      ) VALUES (?, ?, 'processing', 10, 100, 0, 'Low', 0, 0, 0, 0, 0, 0, 0, ?, 'Pending', 'v2.4-Standard-OSHA', '{}', ?)
    `).run(analysisId, config.mediaId, requestedSamplingRate, nowIso);

    // 1. Attempt local Python Flask + OpenCV + YOLOv8 service first
    setProgress(config.mediaId, {
      stage: 'checking_backend',
      progress: 14,
      message: 'Checking YOLOv8 OpenCV inference service...',
    });

    let flaskResult: any = null;
    flaskResult = await tryFlaskVideoDetection({
      filePath: config.filePath,
      samplingRate: requestedSamplingRate,
      confThreshold,
      requiredPPE,
      outputAnnotatedPath: annotatedVideoFullPath,
      framesOutputDir,
    });

    let modelName = '';
    let effectiveSamplingRate = requestedSamplingRate;
    let framesAnalyzed = 0;
    let uniqueWorkers = 0;
    let totalObservations = 0;
    let allDetections: WorkerDetection[] = [];
    let categoryStats: Record<
      string,
      { compliant: number; violations: number; unverified: number; unsupported: number; supported: boolean }
    > = {};
    let timestampedViolations: Array<{
      frameNumber: number;
      timestampSec: number;
      trackId: string;
      ppeItem: string;
      label: string;
      confidence: number;
    }> = [];
    let frameSummaries: Array<{
      frameNumber: number;
      sampledIndex: number;
      timestampSec: number;
      frameImagePath: string | null;
      workersCount: number;
      compliantCount: number;
      violationsCount: number;
      summaryText: string;
      detections: WorkerDetection[];
    }> = [];

    if (flaskResult) {
      // Flask YOLOv8 + OpenCV succeeded
      modelName = flaskResult.modelName || 'YOLOv8-OpenCV-PPE';
      effectiveSamplingRate = Number(flaskResult.samplingRate || requestedSamplingRate);
      framesAnalyzed = Number(flaskResult.framesAnalyzed || 0);
      uniqueWorkers = Number(flaskResult.uniqueWorkers || 0);
      totalObservations = Number(flaskResult.totalObservations || 0);
      categoryStats = flaskResult.categoryStats || {};
      timestampedViolations = flaskResult.timestampedViolations || [];
      allDetections = flaskResult.detections || [];
      frameSummaries = (flaskResult.frames || []).map((f: any) => ({
        frameNumber: f.frameNumber,
        sampledIndex: f.sampledIndex,
        timestampSec: f.timestampSec,
        frameImagePath: f.frameFilename ? `/processed/${framesDirName}/${f.frameFilename}` : null,
        workersCount: f.workersCount,
        compliantCount: f.compliantCount,
        violationsCount: f.violationsCount,
        summaryText: `${f.workersCount} worker(s) detected, ${f.violationsCount} non-compliant`,
        detections: f.detections || [],
      }));
    } else {
      // 2. Real ffmpeg frame extraction + @google/genai (gemini-4-hydrogen) inference
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new VideoInferenceError(
          503,
          'No real AI inference engine is active. Start the Python Flask YOLOv8 server (`backend/run.py`) with trained weights (`models/best.pt`), or configure GEMINI_API_KEY on the server for frame-by-frame multimodal inference.'
        );
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      fs.mkdirSync(framesOutputDir, { recursive: true });

      // Cap sampled frames at 24 for responsive real-time analysis on long videos
      const maxFramesCap = 24;
      const estimatedSamples = Math.max(1, Math.round(probe.durationSec * requestedSamplingRate));
      effectiveSamplingRate =
        estimatedSamples > maxFramesCap && probe.durationSec > 0
          ? Math.max(0.1, Math.round((maxFramesCap / probe.durationSec) * 100) / 100)
          : requestedSamplingRate;

      setProgress(config.mediaId, {
        stage: 'extracting_frames',
        progress: 22,
        message: `Extracting video frames via ffmpeg at ${effectiveSamplingRate} fps...`,
      });

      const rawPattern = path.join(framesOutputDir, 'raw_%04d.jpg');
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i', config.filePath,
          '-vf', `fps=${effectiveSamplingRate}`,
          '-frames:v', String(maxFramesCap),
          '-q:v', '2',
          rawPattern,
        ],
        { timeout: 60000 }
      );

      const rawFiles = fs
        .readdirSync(framesOutputDir)
        .filter((f) => /^raw_\d+\.jpg$/.test(f))
        .sort();

      if (rawFiles.length === 0) {
        throw new VideoInferenceError(422, 'ffmpeg extracted zero frames from the uploaded video.');
      }

      modelName = 'Gemini-4-Hydrogen Multimodal Video PPE Inspector';
      framesAnalyzed = rawFiles.length;

      for (const cat of requiredPPE) {
        categoryStats[cat] = {
          compliant: 0,
          violations: 0,
          unverified: 0,
          unsupported: 0,
          supported: true,
        };
      }

      setProgress(config.mediaId, {
        stage: 'ai_inference',
        progress: 30,
        framesProcessed: 0,
        totalFramesToProcess: rawFiles.length,
        message: `Running AI PPE detection across ${rawFiles.length} extracted frames...`,
      });

      const activeTracks = new Map<string, { bbox: WorkerDetection['bbox']; lastFrame: number }>();
      let nextTrackNum = 1;
      const uniqueTrackIds = new Set<string>();

      for (let idx = 0; idx < rawFiles.length; idx++) {
        const rawPath = path.join(framesOutputDir, rawFiles[idx]);
        const sampledIndex = idx + 1;
        const timestampSec =
          probe.durationSec > 0
            ? Math.round(((idx / Math.max(1, rawFiles.length)) * probe.durationSec) * 100) / 100
            : Math.round((idx / effectiveSamplingRate) * 100) / 100;
        const frameNumber = Math.max(1, Math.round(timestampSec * probe.fps) + 1);

        const workers = await analyzeExtractedFrameWithGemini(
          ai,
          rawPath,
          frameNumber,
          timestampSec,
          requiredPPE,
          confThreshold,
          probe.width,
          probe.height
        );

        // IoU + centroid proximity worker tracking across consecutive frames
        const usedTracks = new Set<string>();
        for (const wk of workers) {
          let bestTid: string | null = null;
          let bestScore = 0.25;

          for (const [tid, tdata] of activeTracks.entries()) {
            if (usedTracks.has(tid)) continue;
            const iou = computeIoU(wk.bbox, tdata.bbox);
            const dist = centroidDistanceNormalized(wk.bbox, tdata.bbox, probe.width, probe.height);
            const matchScore = iou > 0.22 ? iou : dist < 0.14 ? 0.35 - dist : 0;
            if (matchScore > bestScore) {
              bestScore = matchScore;
              bestTid = tid;
            }
          }

          if (!bestTid) {
            bestTid = `TRK-${String(nextTrackNum).padStart(2, '0')}`;
            nextTrackNum++;
          }
          wk.trackId = bestTid;
          usedTracks.add(bestTid);
          activeTracks.set(bestTid, { bbox: wk.bbox, lastFrame: frameNumber });
          uniqueTrackIds.add(bestTid);

          for (const [cat, chk] of Object.entries(wk.ppeChecks)) {
            if (!categoryStats[cat]) continue;
            if (chk.status === 'compliant') categoryStats[cat].compliant++;
            else if (chk.status === 'violation') {
              categoryStats[cat].violations++;
              timestampedViolations.push({
                frameNumber,
                timestampSec,
                trackId: bestTid,
                ppeItem: cat,
                label: chk.label,
                confidence: chk.confidence,
              });
            } else if (chk.status === 'unsupported') categoryStats[cat].unsupported++;
            else categoryStats[cat].unverified++;
          }
        }

        // Render annotated frame image with bounding boxes
        const outFrameName = `frame_${String(sampledIndex).padStart(4, '0')}.jpg`;
        const outFramePath = path.join(framesOutputDir, outFrameName);
        await renderAnnotatedFrame(
          rawPath,
          outFramePath,
          workers,
          timestampSec,
          probe.width,
          probe.height
        );

        // Clean up temporary raw frame
        try {
          fs.unlinkSync(rawPath);
        } catch {
          // ignore
        }

        const compliantCount = workers.filter((w) => w.complianceStatus === 'Compliant').length;
        const violationsCount = workers.filter((w) => w.complianceStatus === 'Violation detected').length;

        frameSummaries.push({
          frameNumber,
          sampledIndex,
          timestampSec,
          frameImagePath: `/processed/${framesDirName}/${outFrameName}`,
          workersCount: workers.length,
          compliantCount,
          violationsCount,
          summaryText: `${workers.length} worker(s), ${compliantCount} compliant, ${violationsCount} non-compliant`,
          detections: workers,
        });

        allDetections.push(...workers);

        const pct = 30 + Math.round(((idx + 1) / rawFiles.length) * 52);
        setProgress(config.mediaId, {
          progress: pct,
          framesProcessed: idx + 1,
          totalFramesToProcess: rawFiles.length,
          message: `Analyzed frame ${idx + 1}/${rawFiles.length} (t=${timestampSec.toFixed(1)}s)...`,
        });
        db.prepare(`UPDATE analyses SET progress = ? WHERE id = ?`).run(pct, analysisId);
      }

      uniqueWorkers = uniqueTrackIds.size;
      totalObservations = allDetections.length;

      // Compile annotated H.264 MP4 video from annotated frames
      setProgress(config.mediaId, {
        stage: 'encoding_video',
        progress: 86,
        message: 'Encoding annotated MP4 video with bounding-box overlays...',
      });

      const videoEncodeFps = Math.max(1, Math.min(8, effectiveSamplingRate));
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-framerate', String(videoEncodeFps),
          '-i', path.join(framesOutputDir, 'frame_%04d.jpg'),
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          annotatedVideoFullPath,
        ],
        { timeout: 60000 }
      );
    }

    // Aggregate video-level metrics & scores
    const scoreResult =
      allDetections.length > 0
        ? calculateSafetyScores(allDetections, weights, requiredPPE)
        : {
            safetyScore: 100,
            riskScore: 0,
            riskLevel: 'Low' as const,
            confirmedViolations: 0,
            unverifiedChecks: 0,
            totalApplicableChecks: 0,
            totalWeightedChecks: 0,
            totalWeightedViolations: 0,
          };

    const totalCompliantOrViol = Object.values(categoryStats).reduce(
      (acc, st) => acc + st.compliant + st.violations,
      0
    );
    const totalCompliant = Object.values(categoryStats).reduce((acc, st) => acc + st.compliant, 0);
    const compliancePercentage =
      totalCompliantOrViol > 0
        ? Math.round((totalCompliant / totalCompliantOrViol) * 1000) / 10
        : allDetections.length === 0
        ? 100
        : scoreResult.safetyScore;

    const unsupportedCats = Object.entries(categoryStats)
      .filter(([, st]) => !st.supported || (st.unsupported > 0 && st.compliant === 0 && st.violations === 0))
      .map(([k]) => PPE_LABELS[k] || k);

    const safetyObservations =
      allDetections.length === 0
        ? `Analyzed ${framesAnalyzed} frames over ${probe.durationSec}s. Zero workers were detected in the camera field of view.`
        : `Analyzed ${framesAnalyzed} sampled frames across ${probe.durationSec}s (${probe.totalFrames} total frames at ${probe.fps} fps). Tracked ${uniqueWorkers} unique worker(s) over ${totalObservations} total observations with ${compliancePercentage}% PPE compliance and ${timestampedViolations.length} violation event(s).` +
          (unsupportedCats.length > 0
            ? ` Note: ${unsupportedCats.join(', ')} could not be verified by the active model and are marked Unsupported.`
            : '');

    const keyframeThumb =
      frameSummaries.find((f) => f.violationsCount > 0)?.frameImagePath ||
      frameSummaries[0]?.frameImagePath ||
      null;

    const hasAnnotatedVideo = fs.existsSync(annotatedVideoFullPath);
    const durationMs = Date.now() - startTime;
    const completedIso = new Date().toISOString();

    const metadata = {
      resolution: `${probe.width}x${probe.height}`,
      codec: probe.codec,
      durationSec: probe.durationSec,
      fps: probe.fps,
      totalFrames: probe.totalFrames,
      framesAnalyzed,
      samplingRate: effectiveSamplingRate,
      confidenceThreshold: confThreshold,
      uniqueWorkers,
      totalObservations,
      compliancePercentage,
      violationPercentage: Math.round((100 - compliancePercentage) * 10) / 10,
      mediaType: 'video',
      annotatedVideoUrl: hasAnnotatedVideo ? annotatedVideoRelPath : null,
      categoryStats,
      timestampedViolations,
      safetyObservations,
      processedAt: completedIso,
      totalApplicableChecks: scoreResult.totalApplicableChecks,
      totalWeightedChecks: scoreResult.totalWeightedChecks,
      totalWeightedViolations: scoreResult.totalWeightedViolations,
    };

    // Persist results atomically in SQLite transaction
    setProgress(config.mediaId, {
      stage: 'persisting',
      progress: 92,
      message: 'Saving video detections, tracked workers & analysis report to database...',
    });

    db.exec('BEGIN');
    try {
      db.prepare(`
        UPDATE media
        SET processed_path = ?, annotated_video_path = ?, status = 'completed',
            duration_sec = ?, fps = ?, total_frames = ?
        WHERE id = ?
      `).run(
        keyframeThumb,
        hasAnnotatedVideo ? annotatedVideoRelPath : null,
        probe.durationSec,
        probe.fps,
        probe.totalFrames,
        config.mediaId
      );

      db.prepare(`
        UPDATE analyses
        SET status = 'completed', progress = 100, safety_score = ?, risk_score = ?,
            risk_level = ?, total_persons = ?, confirmed_violations = ?, unverified_checks = ?,
            duration_ms = ?, frames_analyzed = ?, unique_workers = ?, total_observations = ?,
            sampling_rate = ?, model_name = ?, metadata_json = ?, completed_at = ?
        WHERE id = ?
      `).run(
        scoreResult.safetyScore,
        scoreResult.riskScore,
        scoreResult.riskLevel,
        uniqueWorkers,
        scoreResult.confirmedViolations,
        scoreResult.unverifiedChecks,
        durationMs,
        framesAnalyzed,
        uniqueWorkers,
        totalObservations,
        effectiveSamplingRate,
        modelName,
        JSON.stringify(metadata),
        completedIso,
        analysisId
      );

      const insertFrame = db.prepare(`
        INSERT INTO video_frames (
          id, analysis_id, media_id, frame_number, timestamp_sec, frame_image_path,
          workers_count, compliant_count, violations_count, summary_text, detections_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const fr of frameSummaries) {
        insertFrame.run(
          `vf-${analysisId}-${fr.sampledIndex}`,
          analysisId,
          config.mediaId,
          fr.frameNumber,
          fr.timestampSec,
          fr.frameImagePath,
          fr.workersCount,
          fr.compliantCount,
          fr.violationsCount,
          fr.summaryText,
          JSON.stringify(fr.detections),
          completedIso
        );
      }

      const insertPerson = db.prepare(`
        INSERT INTO person_detections (
          id, analysis_id, track_id, frame_number, timestamp_sec,
          bbox_json, compliance_status, ppe_checks_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const w of allDetections) {
        insertPerson.run(
          w.id,
          analysisId,
          w.trackId,
          w.frameNumber,
          w.timestampSec,
          JSON.stringify(w.bbox),
          w.complianceStatus,
          JSON.stringify(w.ppeChecks),
          completedIso
        );
      }

      // Deduplicate alerts per (trackId, ppeItem) keeping earliest timestamp
      const alertDedupe = new Set<string>();
      const insertAlert = db.prepare(`
        INSERT INTO alerts (
          id, analysis_id, media_id, site_name, track_id, ppe_item,
          severity, message, evidence_img, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)
      `);

      for (const tv of timestampedViolations) {
        const key = `${tv.trackId}:${tv.ppeItem}`;
        if (alertDedupe.has(key)) continue;
        alertDedupe.add(key);

        const frameMatch = frameSummaries.find((f) => f.frameNumber === tv.frameNumber);
        const severity =
          tv.ppeItem === 'helmet' || tv.ppeItem === 'goggles'
            ? 'Critical'
            : tv.ppeItem === 'vest' || tv.ppeItem === 'gloves'
            ? 'High'
            : 'Medium';

        const mm = String(Math.floor(tv.timestampSec / 60)).padStart(2, '0');
        const ss = String(Math.round(tv.timestampSec % 60)).padStart(2, '0');
        const msg = `${tv.label} detected on ${tv.trackId} at ${mm}:${ss} (Frame #${tv.frameNumber}) — ${config.siteName}`;

        insertAlert.run(
          `alt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          analysisId,
          config.mediaId,
          config.siteName,
          tv.trackId,
          tv.ppeItem,
          severity,
          msg,
          frameMatch?.frameImagePath || keyframeThumb,
          completedIso
        );
      }

      db.exec('COMMIT');
    } catch (dbErr) {
      db.exec('ROLLBACK');
      throw dbErr;
    }

    // Generate structured inspection report & RAG vector index
    try {
      generateInspectionReport(analysisId, 'Marcus Vance, Lead Safety Auditor');
    } catch (repErr) {
      console.warn('[VideoDetection] Inspection report generation warning:', repErr);
    }

    setProgress(config.mediaId, {
      stage: 'indexing_rag',
      progress: 96,
      message: 'Indexing video findings & timestamps for RAG Chatbot...',
    });

    try {
      await indexVideoAnalysisForRag(analysisId);
    } catch (ragErr) {
      console.warn('[VideoDetection] RAG indexing warning:', ragErr);
    }

    setProgress(config.mediaId, {
      analysisId,
      status: 'completed',
      stage: 'completed',
      progress: 100,
      framesProcessed: framesAnalyzed,
      totalFramesToProcess: framesAnalyzed,
      message: 'Video analysis, worker tracking, and RAG indexing complete.',
    });

    return {
      analysisId,
      safetyScore: scoreResult.safetyScore,
      riskScore: scoreResult.riskScore,
      riskLevel: scoreResult.riskLevel,
      durationSec: probe.durationSec,
      framesAnalyzed,
      uniqueWorkers,
      totalObservations,
      processedPath: keyframeThumb,
      annotatedVideoPath: hasAnnotatedVideo ? annotatedVideoRelPath : null,
      workers: allDetections,
      frames: frameSummaries,
      durationMs,
      metadata,
    };
  } catch (err: any) {
    // Clean up temporary raw frames on error
    try {
      if (fs.existsSync(framesOutputDir)) {
        fs.rmSync(framesOutputDir, { recursive: true, force: true });
      }
      if (fs.existsSync(annotatedVideoFullPath)) {
        fs.unlinkSync(annotatedVideoFullPath);
      }
    } catch {
      // ignore cleanup error
    }

    try {
      db.prepare(`UPDATE media SET status = 'failed' WHERE id = ?`).run(config.mediaId);
      db.prepare(`UPDATE analyses SET status = 'failed' WHERE id = ?`).run(analysisId);
    } catch {
      // ignore DB error if row not yet created
    }

    const msg = err?.message || 'Video analysis failed';
    setProgress(config.mediaId, {
      analysisId,
      status: 'failed',
      stage: 'failed',
      progress: 0,
      error: msg,
      message: msg,
    });

    if (err instanceof VideoInferenceError) throw err;
    throw new VideoInferenceError(500, msg);
  }
}
