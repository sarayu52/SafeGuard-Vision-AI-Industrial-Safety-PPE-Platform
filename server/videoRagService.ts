import { GoogleGenAI } from '@google/genai';
import { db } from './database.ts';

export class VideoRagError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'VideoRagError';
    this.statusCode = statusCode;
  }
}

export interface VideoRagCitation {
  chunkId: string;
  analysisId: string;
  videoName: string;
  sectionTitle: string;
  timestampRange: string | null;
  similarityScore: number;
  snippet: string;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new VideoRagError(
      503,
      'Video RAG Chatbot requires GEMINI_API_KEY to be configured on the server for embeddings and grounded generation.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatTs(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function lexicalOverlapScore(query: string, content: string): number {
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9\s:.-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
  if (terms.length === 0) return 0;
  const lower = content.toLowerCase();
  let matches = 0;
  for (const t of terms) {
    if (lower.includes(t)) matches++;
  }
  return matches / terms.length;
}

async function generateEmbedding(ai: GoogleGenAI, text: string): Promise<number[] | null> {
  try {
    const res = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: text,
    });
    const values = res.embeddings?.[0]?.values;
    return Array.isArray(values) && values.length > 0 ? values : null;
  } catch (err) {
    console.warn('[VideoRAG] Embedding generation warning:', err);
    return null;
  }
}

/**
 * Convert a completed video analysis into structured RAG chunks, compute vector embeddings,
 * and persist them in SQLite `video_rag_chunks`.
 */
export async function indexVideoAnalysisForRag(analysisId: string): Promise<number> {
  const analysis = db.prepare(`SELECT * FROM analyses WHERE id = ?`).get(analysisId) as any;
  if (!analysis) {
    throw new Error(`Analysis ${analysisId} not found for RAG indexing`);
  }

  const media = db.prepare(`SELECT * FROM media WHERE id = ?`).get(analysis.media_id) as any;
  if (!media) {
    throw new Error(`Media for analysis ${analysisId} not found`);
  }

  let metadata: any = {};
  try {
    metadata = JSON.parse(analysis.metadata_json || '{}');
  } catch {
    metadata = {};
  }

  const frames = db.prepare(`
    SELECT * FROM video_frames WHERE analysis_id = ? ORDER BY frame_number ASC
  `).all(analysisId) as any[];

  const detections = db.prepare(`
    SELECT * FROM person_detections WHERE analysis_id = ? ORDER BY frame_number ASC, track_id ASC
  `).all(analysisId) as any[];

  const alerts = db.prepare(`
    SELECT * FROM alerts WHERE analysis_id = ? ORDER BY created_at ASC
  `).all(analysisId) as any[];

  const chunksToBuild: Array<{
    sectionTitle: string;
    timestampRange: string;
    content: string;
    meta: Record<string, any>;
  }> = [];

  const durationSec = Number(media.duration_sec || metadata.durationSec || 0);
  const fps = Number(media.fps || metadata.fps || 0);
  const totalFrames = Number(media.total_frames || metadata.totalFrames || 0);
  const framesAnalyzed = Number(analysis.frames_analyzed || frames.length || 0);
  const uniqueWorkers = Number(analysis.unique_workers || analysis.total_persons || 0);
  const totalObservations = Number(analysis.total_observations || detections.length || 0);
  const compliancePct = Number(metadata.compliancePercentage ?? analysis.safety_score ?? 0);
  const violationPct = Math.max(0, Math.round((100 - compliancePct) * 10) / 10);

  // Chunk 1: Video Overview & Operational Metadata
  chunksToBuild.push({
    sectionTitle: 'Video Overview & Metadata',
    timestampRange: `00:00 - ${formatTs(durationSec)}`,
    content: [
      `Video Filename: ${media.original_name}`,
      `Analysis ID: ${analysisId} | Media ID: ${media.id}`,
      `Site / Facility: ${media.site_name} (${media.location_code || 'N/A'}) | Department: ${media.department || 'N/A'} | Industry: ${media.industry}`,
      `Analysis Date: ${analysis.completed_at || analysis.created_at}`,
      `Detection Model: ${analysis.model_name} | Policy Version: ${analysis.policy_version}`,
      `Video Duration: ${durationSec}s (${formatTs(durationSec)}) | Resolution: ${metadata.resolution || 'N/A'} | FPS: ${fps} | Total Video Frames: ${totalFrames}`,
      `Frames Analyzed: ${framesAnalyzed} (Sampling Rate: ${analysis.sampling_rate || metadata.samplingRate || 1.0} fps)`,
      `Estimated Unique Tracked Workers: ${uniqueWorkers} | Total Worker Frame Observations: ${totalObservations}`,
      `PPE Compliance Percentage: ${compliancePct}% | PPE Violation Percentage: ${violationPct}%`,
      `Safety Score: ${analysis.safety_score}/100 | Risk Score: ${analysis.risk_score}/100 | Risk Level: ${analysis.risk_level}`,
      `Confirmed Violation Events: ${analysis.confirmed_violations} | Unverified Checks: ${analysis.unverified_checks}`,
      metadata.safetyObservations ? `Overall Safety Observations: ${metadata.safetyObservations}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    meta: { type: 'overview', durationSec, framesAnalyzed, uniqueWorkers },
  });

  // Chunk 2: PPE Category-Wise Statistics
  const categoryStats = metadata.categoryStats || {};
  const categoryLines = [
    `PPE Category-Wise Compliance Matrix for ${media.original_name}:`,
  ];
  const categoryOrder = ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles', 'mask'];
  const categoryLabels: Record<string, string> = {
    helmet: 'Helmet',
    vest: 'Safety Vest',
    gloves: 'Gloves',
    safety_shoes: 'Safety Shoes',
    goggles: 'Goggles',
    mask: 'Face Mask',
  };

  for (const key of categoryOrder) {
    const stat = categoryStats[key];
    if (!stat) continue;
    const label = categoryLabels[key] || key;
    if (stat.supported === false || (stat.unsupported > 0 && stat.compliant === 0 && stat.violations === 0)) {
      categoryLines.push(`- ${label}: Unsupported / Unavailable in current model or not visible across frames (Unsupported count: ${stat.unsupported || 0}).`);
    } else {
      const checked = (stat.compliant || 0) + (stat.violations || 0);
      const rate = checked > 0 ? Math.round(((stat.compliant || 0) / checked) * 100) : 0;
      categoryLines.push(
        `- ${label}: Compliant = ${stat.compliant || 0}, Violations = ${stat.violations || 0}, Unverified = ${stat.unverified || 0}, Compliance Rate = ${checked > 0 ? `${rate}%` : 'Unavailable (unverified)'}.`
      );
    }
  }

  chunksToBuild.push({
    sectionTitle: 'PPE Category Statistics',
    timestampRange: `00:00 - ${formatTs(durationSec)}`,
    content: categoryLines.join('\n'),
    meta: { type: 'category_stats' },
  });

  // Chunk 3+: Frame-by-Frame & Timestamped Violations (batched cleanly every 5 frames)
  const batchSize = 5;
  for (let i = 0; i < frames.length; i += batchSize) {
    const slice = frames.slice(i, i + batchSize);
    const startTs = formatTs(slice[0].timestamp_sec);
    const endTs = formatTs(slice[slice.length - 1].timestamp_sec);
    const lines: string[] = [
      `Frame & Timestamp Detections (${startTs} to ${endTs}) for ${media.original_name}:`,
    ];

    for (const f of slice) {
      let frameDets: any[] = [];
      try {
        frameDets = JSON.parse(f.detections_json || '[]');
      } catch {
        frameDets = [];
      }
      lines.push(
        `Frame #${f.frame_number} at ${formatTs(f.timestamp_sec)} (${f.timestamp_sec}s): ${f.workers_count} worker(s) detected, ${f.compliant_count} compliant, ${f.violations_count} non-compliant.`
      );
      for (const det of frameDets) {
        const checkDescriptions = Object.entries(det.ppeChecks || {})
          .map(([k, v]: [string, any]) => `${k}=${v.status}(${Math.round((v.confidence || 0) * 100)}%)`)
          .join(', ');
        lines.push(`  • ${det.trackId} [${det.complianceStatus}]: ${checkDescriptions}`);
      }
    }

    chunksToBuild.push({
      sectionTitle: `Frame Analysis (${startTs} - ${endTs})`,
      timestampRange: `${startTs} - ${endTs}`,
      content: lines.join('\n'),
      meta: { type: 'frames', startFrame: slice[0].frame_number, endFrame: slice[slice.length - 1].frame_number },
    });
  }

  // Chunk N: Worker Tracking Summary & Violations Log
  const workerTrackMap = new Map<string, { frames: number[]; violations: string[]; compliantFrames: number }>();
  for (const det of detections) {
    const tid = det.track_id || 'TRK-01';
    if (!workerTrackMap.has(tid)) {
      workerTrackMap.set(tid, { frames: [], violations: [], compliantFrames: 0 });
    }
    const entry = workerTrackMap.get(tid)!;
    entry.frames.push(det.frame_number);
    if (det.compliance_status === 'Compliant') {
      entry.compliantFrames++;
    }
    try {
      const checks = JSON.parse(det.ppe_checks_json || '{}');
      for (const [k, v] of Object.entries(checks) as any) {
        if (v.status === 'violation') {
          entry.violations.push(`${v.label || k} @ ${formatTs(det.timestamp_sec)} (Frame #${det.frame_number}, conf ${Math.round((v.confidence || 0) * 100)}%)`);
        }
      }
    } catch {
      // ignore
    }
  }

  const workerSummaryLines = [`Tracked Workers & Violation Timeline for ${media.original_name}:`];
  for (const [tid, info] of workerTrackMap.entries()) {
    workerSummaryLines.push(
      `- Worker ${tid}: Observed in ${info.frames.length} frame(s) [Frames: ${info.frames.join(', ')}], Compliant in ${info.compliantFrames} observation(s).` +
        (info.violations.length > 0 ? ` Violations: ${info.violations.join('; ')}` : ' No violations recorded.')
    );
  }
  if (alerts.length > 0) {
    workerSummaryLines.push('Recorded Safety Alerts:');
    for (const a of alerts) {
      workerSummaryLines.push(`  • [${a.severity}] ${a.ppe_item}: ${a.message} (Status: ${a.status})`);
    }
  }

  chunksToBuild.push({
    sectionTitle: 'Worker Tracking & Violation Timeline',
    timestampRange: `00:00 - ${formatTs(durationSec)}`,
    content: workerSummaryLines.join('\n'),
    meta: { type: 'worker_tracking', workerCount: workerTrackMap.size },
  });

  // Compute embeddings if GEMINI_API_KEY is available
  let ai: GoogleGenAI | null = null;
  if (process.env.GEMINI_API_KEY) {
    ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }

  const nowIso = new Date().toISOString();
  db.prepare(`DELETE FROM video_rag_chunks WHERE analysis_id = ?`).run(analysisId);

  const insertChunk = db.prepare(`
    INSERT INTO video_rag_chunks (
      id, analysis_id, media_id, chunk_index, section_title, timestamp_range,
      content, embedding_json, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (let i = 0; i < chunksToBuild.length; i++) {
    const ch = chunksToBuild[i];
    const emb = ai ? await generateEmbedding(ai, `${ch.sectionTitle}\n${ch.content}`) : null;
    insertChunk.run(
      `vrag-${analysisId}-${i + 1}`,
      analysisId,
      media.id,
      i + 1,
      ch.sectionTitle,
      ch.timestampRange,
      ch.content,
      emb ? JSON.stringify(emb) : null,
      JSON.stringify(ch.meta),
      nowIso
    );
  }

  return chunksToBuild.length;
}

export async function askVideoRagQuestion(params: {
  analysisId: string;
  question: string;
  compareAnalysisId?: string | null;
}): Promise<{
  answer: string;
  citations: VideoRagCitation[];
  modelUsed: string;
  embeddingModelUsed: string;
  scopedAnalysisIds: string[];
}> {
  const ai = getGenAIClient();
  const targetIds = [params.analysisId];
  if (params.compareAnalysisId && params.compareAnalysisId !== params.analysisId) {
    targetIds.push(params.compareAnalysisId);
  }

  // Ensure chunks exist for every target video analysis (lazy-index if needed)
  for (const aid of targetIds) {
    const countRow = db
      .prepare(`SELECT count(*) as count FROM video_rag_chunks WHERE analysis_id = ?`)
      .get(aid) as { count: number };
    if (countRow.count === 0) {
      await indexVideoAnalysisForRag(aid);
    }
  }

  // Fetch chunks ONLY for the target analysis ID(s)
  const placeholders = targetIds.map(() => '?').join(',');
  const chunkRows = db
    .prepare(
      `SELECT c.*, m.original_name as video_name
       FROM video_rag_chunks c
       JOIN media m ON c.media_id = m.id
       WHERE c.analysis_id IN (${placeholders})
       ORDER BY c.analysis_id, c.chunk_index ASC`
    )
    .all(...targetIds) as any[];

  if (chunkRows.length === 0) {
    throw new VideoRagError(404, 'No indexed analysis chunks found for this video.');
  }

  const queryEmbedding = await generateEmbedding(ai, params.question);

  // Backfill embeddings for any chunk that was indexed before GEMINI_API_KEY was set
  if (queryEmbedding) {
    for (const row of chunkRows) {
      if (!row.embedding_json) {
        const emb = await generateEmbedding(ai, `${row.section_title}\n${row.content}`);
        if (emb) {
          row.embedding_json = JSON.stringify(emb);
          db.prepare(`UPDATE video_rag_chunks SET embedding_json = ? WHERE id = ?`).run(
            row.embedding_json,
            row.id
          );
        }
      }
    }
  }

  // Score chunks using cosine similarity + lexical overlap
  const scored = chunkRows.map((row) => {
    let sim = 0;
    if (queryEmbedding && row.embedding_json) {
      try {
        const vec = JSON.parse(row.embedding_json) as number[];
        sim = cosineSimilarity(queryEmbedding, vec);
      } catch {
        sim = 0;
      }
    }
    const lex = lexicalOverlapScore(params.question, `${row.section_title} ${row.content}`);
    const combinedScore = queryEmbedding ? sim * 0.8 + lex * 0.2 : lex;
    return { row, combinedScore, sim };
  });

  scored.sort((a, b) => b.combinedScore - a.combinedScore);
  const topK = targetIds.length > 1 ? 8 : 5;
  const selected = scored.slice(0, topK);

  const contextBlock = selected
    .map(
      ({ row }, idx) =>
        `[CHUNK ${idx + 1} | Video: ${row.video_name} | Section: ${row.section_title} | Timestamps: ${row.timestamp_range || 'N/A'}]\n${row.content}`
    )
    .join('\n\n---\n\n');

  const prompt = `
You are the SafeGuard.AI Video Safety Analysis RAG Assistant.
Answer the user's question STRICTLY and EXCLUSIVELY using the retrieved video analysis chunks below.

CRITICAL RULES:
1. Only state facts, counts, worker track IDs, timestamps, frame numbers, confidence scores, and PPE categories present in the provided chunks.
2. Always cite exact video timestamps (e.g., 00:02), frame numbers (e.g., Frame #3), worker Track IDs (e.g., TRK-01), and report section names when answering.
3. If a PPE category is marked "Unsupported" or "Unable to verify / Unverified", state that explicitly—never assume compliance.
4. If the retrieved video analysis chunks do not contain the information needed to answer the question, respond clearly: "This information is not available in the current video analysis report."
5. Do NOT invent detections, statistics, or timestamps.

RETRIEVED VIDEO ANALYSIS CONTEXT:
${contextBlock}

USER QUESTION:
${params.question}
`;

  let response: any = null;
  let ragErr: any = null;
  for (const modelName of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
    try {
      response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
      });
      if (response?.text) break;
    } catch (e: any) {
      ragErr = e;
      await new Promise((r) => setTimeout(r, 900));
    }
  }
  if (!response?.text && ragErr) {
    throw new VideoRagError(503, ragErr.message || 'Video RAG model temporarily unavailable');
  }

  const answer =
    response?.text?.trim() ||
    'Unable to generate a grounded response from the video analysis report.';

  const citations: VideoRagCitation[] = selected.map(({ row, combinedScore }) => ({
    chunkId: row.id,
    analysisId: row.analysis_id,
    videoName: row.video_name,
    sectionTitle: row.section_title,
    timestampRange: row.timestamp_range,
    similarityScore: Math.max(1, Math.min(99, Math.round(combinedScore * 100))),
    snippet: row.content.slice(0, 220) + (row.content.length > 220 ? '...' : ''),
  }));

  return {
    answer,
    citations,
    modelUsed: 'gemini-4-hydrogen',
    embeddingModelUsed: queryEmbedding ? 'gemini-embedding-2' : 'lexical-fallback',
    scopedAnalysisIds: targetIds,
  };
}
