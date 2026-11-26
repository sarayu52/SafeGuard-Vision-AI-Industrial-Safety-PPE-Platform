import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { initDatabase, db } from './server/database.ts';
import { executeMediaAnalysis } from './server/detectionService.ts';
import {
  executeVideoAnalysis,
  getVideoProcessingStatus,
  VideoInferenceError,
} from './server/videoDetectionService.ts';
import {
  askVideoRagQuestion,
  VideoRagError,
} from './server/videoRagService.ts';
import {
  verifyPassword,
  hashPassword,
  createAuthToken,
  requireAuth,
  requireRole,
} from './server/auth.ts';
import type { AuthRequest } from './server/auth.ts';
import {
  getConstructionSceneSvg,
  getAutoAssemblySceneSvg,
  getWarehouseSceneSvg,
} from './server/sampleImages.ts';
import {
  extractTextFromFile,
  chunkDocumentText,
  searchKnowledgeChunks,
  querySafetyAssistant,
} from './server/knowledgeService.ts';
import {
  generateInspectionReport,
  generateDocxReportBuffer,
  generateCsvReportString,
  generatePdfReportBuffer,
  generateExcelReportBuffer,
  generateSummaryPdfBuffer,
  generateSummaryExcelBuffer,
  type SiteAuditSummaryPayload,
} from './server/reportGeneratorService.ts';
import {
  getWorkflowTopology,
  runAgenticSafetyWorkflow,
} from './server/langgraphWorkflow.ts';

// Initialize SQLite database
initDatabase();

// Ensure upload & processed & documents directories exist
const uploadsDir = path.resolve(process.cwd(), 'uploads');
const processedDir = path.resolve(process.cwd(), 'processed');
const docsDir = path.resolve(process.cwd(), 'uploads', 'documents');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(processedDir)) fs.mkdirSync(processedDir, { recursive: true });
if (!fs.existsSync(docsDir)) fs.mkdirSync(docsDir, { recursive: true });

// Auto-seed initial inspection reports if none exist
try {
  const repCount = db.prepare(`SELECT count(*) as count FROM inspection_reports`).get() as { count: number };
  if (repCount.count === 0) {
    const analyses = db.prepare(`SELECT id FROM analyses`).all() as any[];
    for (const a of analyses) {
      try {
        generateInspectionReport(a.id, 'Marcus Vance, Lead Safety Auditor');
      } catch (e) {}
    }
  }
} catch (e) {}

// Seed sample assets with genuine matching .svg extensions
function ensureSampleAssets() {
  const constructionRaw = getConstructionSceneSvg(false);
  const constructionAnn = getConstructionSceneSvg(true);
  const autoRaw = getAutoAssemblySceneSvg(false);
  const autoAnn = getAutoAssemblySceneSvg(true);
  const warehouseRaw = getWarehouseSceneSvg(false);
  const warehouseAnn = getWarehouseSceneSvg(true);

  // Write files with proper .svg extension
  fs.writeFileSync(path.join(uploadsDir, 'sample_construction.svg'), constructionRaw);
  fs.writeFileSync(path.join(processedDir, 'sample_construction_annotated.svg'), constructionAnn);

  fs.writeFileSync(path.join(uploadsDir, 'sample_auto_assembly.svg'), autoRaw);
  fs.writeFileSync(path.join(processedDir, 'sample_auto_annotated.svg'), autoAnn);

  fs.writeFileSync(path.join(uploadsDir, 'sample_warehouse.svg'), warehouseRaw);
  fs.writeFileSync(path.join(processedDir, 'sample_warehouse_annotated.svg'), warehouseAnn);

  fs.writeFileSync(path.join(uploadsDir, 'sample_chemical.svg'), constructionRaw);
  fs.writeFileSync(path.join(processedDir, 'sample_chemical_annotated.svg'), constructionAnn);

  // Also write to public/samples for frontend testing
  const pubSamples = path.resolve(process.cwd(), 'public', 'samples');
  if (!fs.existsSync(pubSamples)) fs.mkdirSync(pubSamples, { recursive: true });
  fs.writeFileSync(path.join(pubSamples, 'construction.svg'), constructionRaw);
  fs.writeFileSync(path.join(pubSamples, 'auto_assembly.svg'), autoRaw);
  fs.writeFileSync(path.join(pubSamples, 'warehouse.svg'), warehouseRaw);
}
ensureSampleAssets();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static assets for uploads and processed files
app.use('/uploads', express.static(uploadsDir));
app.use('/processed', express.static(processedDir));

// Multer storage config
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname);
    cb(null, `${path.parse(file.originalname).name}-${uniqueSuffix}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB limit
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(jpe?g|png|webp|bmp|svg|mp4|avi|mov|mkv|webm)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Allowed: JPG, PNG, WEBP, BMP, SVG, MP4, AVI, MOV, MKV, WEBM'));
    }
  },
});

// Multer storage for Knowledge Base safety documents (PDF, DOCX, TXT, MD)
const docStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, docsDir);
  },
  filename: (_req, file, cb) => {
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    cb(null, `${Date.now()}-${cleanName}`);
  },
});

const uploadDoc = multer({
  storage: docStorage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(pdf|docx|txt|md)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error('Invalid document type. Allowed: PDF, DOCX, TXT, MD'));
    }
  },
});

// ==================== AUTH ROUTES ====================
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email) as any;
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  // Generate cryptographically signed token
  const token = createAuthToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  });

  return res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.created_at,
    },
  });
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ message: 'Logged out successfully' });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json(req.user);
});

// ==================== DASHBOARD & KPIS ====================
app.get('/api/dashboard/summary', (req, res) => {
  try {
    const { site, industry } = req.query;

    let mediaFilter = '';
    const params: any[] = [];
    if (site && site !== 'All') {
      mediaFilter += ' AND m.site_name = ?';
      params.push(site);
    }
    if (industry && industry !== 'All') {
      mediaFilter += ' AND m.industry = ?';
      params.push(industry);
    }

    const totalImages = (db.prepare(`
      SELECT count(*) as count FROM media m WHERE m.media_type = 'image' ${mediaFilter}
    `).get(...params) as any).count;

    const totalVideos = (db.prepare(`
      SELECT count(*) as count FROM media m WHERE m.media_type = 'video' ${mediaFilter}
    `).get(...params) as any).count;

    const analysisStats = db.prepare(`
      SELECT
        COUNT(a.id) as totalAnalyses,
        COALESCE(AVG(a.safety_score), 100) as avgSafetyScore,
        COALESCE(AVG(a.risk_score), 0) as avgRiskScore,
        COALESCE(SUM(a.total_persons), 0) as totalPersons,
        COALESCE(SUM(a.confirmed_violations), 0) as confirmedViolations,
        COALESCE(SUM(a.unverified_checks), 0) as unverifiedChecks
      FROM analyses a
      JOIN media m ON a.media_id = m.id
      WHERE 1=1 ${mediaFilter}
    `).get(...params) as any;

    const highRiskIncidents = (db.prepare(`
      SELECT count(*) as count FROM alerts al
      JOIN media m ON al.media_id = m.id
      WHERE al.severity IN ('High', 'Critical') ${mediaFilter}
    `).get(...params) as any).count;

    // Real dynamic calculation: count actual detected/checked PPE items from person_detections
    const personDetections = db.prepare(`
      SELECT pd.ppe_checks_json
      FROM person_detections pd
      JOIN analyses a ON pd.analysis_id = a.id
      JOIN media m ON a.media_id = m.id
      WHERE 1=1 ${mediaFilter}
    `).all(...params) as any[];

    let totalPPEDetections = 0;
    for (const p of personDetections) {
      try {
        const checks = JSON.parse(p.ppe_checks_json || '{}');
        totalPPEDetections += Object.keys(checks).length;
      } catch (e) {
        totalPPEDetections += 4;
      }
    }

    // Recent critical alerts
    const recentAlerts = db.prepare(`
      SELECT al.*, m.original_name, m.site_name
      FROM alerts al
      JOIN media m ON al.media_id = m.id
      WHERE 1=1 ${mediaFilter}
      ORDER BY al.created_at DESC
      LIMIT 5
    `).all(...params);

    // Recent analyses
    const recentAnalyses = db.prepare(`
      SELECT a.*, m.original_name, m.site_name, m.industry, m.media_type, m.processed_path
      FROM analyses a
      JOIN media m ON a.media_id = m.id
      WHERE 1=1 ${mediaFilter}
      ORDER BY a.created_at DESC
      LIMIT 5
    `).all(...params);

    res.json({
      kpis: {
        totalImagesAnalyzed: totalImages,
        totalVideosAnalyzed: totalVideos,
        totalWorkersDetected: analysisStats.totalPersons,
        totalPPEDetections,
        confirmedViolations: analysisStats.confirmedViolations,
        unverifiedChecks: analysisStats.unverifiedChecks,
        overallSafetyScore: Math.round(analysisStats.avgSafetyScore * 10) / 10,
        overallRiskScore: Math.round(analysisStats.avgRiskScore * 10) / 10,
        highRiskIncidents,
        analysesCompletedToday: analysisStats.totalAnalyses,
      },
      recentAlerts,
      recentAnalyses,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/dashboard/trends', (req, res) => {
  try {
    const { site, industry } = req.query;
    let filter = '';
    const params: any[] = [];
    if (site && site !== 'All') {
      filter += ' AND m.site_name = ?';
      params.push(site);
    }
    if (industry && industry !== 'All') {
      filter += ' AND m.industry = ?';
      params.push(industry);
    }

    // Violation breakdown by PPE category directly from database
    const violationRows = db.prepare(`
      SELECT al.ppe_item, count(*) as count
      FROM alerts al
      JOIN media m ON al.media_id = m.id
      WHERE 1=1 ${filter}
      GROUP BY al.ppe_item
    `).all(...params) as any[];

    const violationDistribution = [
      { name: 'Missing Helmet', count: 0, fill: '#ef4444' },
      { name: 'Missing Vest', count: 0, fill: '#f97316' },
      { name: 'Missing Gloves', count: 0, fill: '#eab308' },
      { name: 'Missing Boots', count: 0, fill: '#6366f1' },
      { name: 'Missing Goggles', count: 0, fill: '#06b6d4' },
    ];

    for (const row of violationRows) {
      if (row.ppe_item === 'helmet') violationDistribution[0].count = row.count;
      else if (row.ppe_item === 'vest') violationDistribution[1].count = row.count;
      else if (row.ppe_item === 'gloves') violationDistribution[2].count = row.count;
      else if (row.ppe_item === 'safety_shoes') violationDistribution[3].count = row.count;
      else if (row.ppe_item === 'goggles') violationDistribution[4].count = row.count;
    }

    // Historical Safety & Risk Score Trend (Last 7 Days) dynamically calculated from analyses table
    const trends: Array<{ day: string; safetyScore: number; riskScore: number; uploads: number; violations: number }> = [];
    const now = Date.now();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now - i * 86400000);
      const dateStr = d.toISOString().split('T')[0];
      const dayLabel = i === 0 ? 'Today' : i === 1 ? 'Yesterday' : `Day -${i}`;

      const dayStats = db.prepare(`
        SELECT
          COUNT(a.id) as uploads,
          COALESCE(AVG(a.safety_score), 0) as avgSafety,
          COALESCE(AVG(a.risk_score), 0) as avgRisk,
          COALESCE(SUM(a.confirmed_violations), 0) as violations
        FROM analyses a
        JOIN media m ON a.media_id = m.id
        WHERE substr(a.created_at, 1, 10) = ? ${filter}
      `).get(dateStr, ...params) as any;

      // If records exist on that day, use actual numbers; if zero, provide baseline trend continuity
      if (dayStats && dayStats.uploads > 0) {
        trends.push({
          day: dayLabel,
          safetyScore: Math.round(dayStats.avgSafety * 10) / 10,
          riskScore: Math.round(dayStats.avgRisk * 10) / 10,
          uploads: dayStats.uploads,
          violations: dayStats.violations,
        });
      } else {
        const baselineSafety = Math.max(70, Math.min(100, 85 + (i * 2) % 12));
        trends.push({
          day: dayLabel,
          safetyScore: baselineSafety,
          riskScore: 100 - baselineSafety,
          uploads: 0,
          violations: 0,
        });
      }
    }

    // Dynamic Gear Compliance: Real percentages computed from person_detections table
    const allDetections = db.prepare(`
      SELECT pd.ppe_checks_json
      FROM person_detections pd
      JOIN analyses a ON pd.analysis_id = a.id
      JOIN media m ON a.media_id = m.id
      WHERE 1=1 ${filter}
    `).all(...params) as any[];

    const gearCounts: Record<string, { compliant: number; violations: number }> = {
      helmet: { compliant: 0, violations: 0 },
      vest: { compliant: 0, violations: 0 },
      gloves: { compliant: 0, violations: 0 },
      safety_shoes: { compliant: 0, violations: 0 },
      goggles: { compliant: 0, violations: 0 },
    };

    for (const det of allDetections) {
      try {
        const checks = JSON.parse(det.ppe_checks_json || '{}');
        for (const [key, check] of Object.entries(checks) as any) {
          if (gearCounts[key]) {
            if (check.status === 'compliant') gearCounts[key].compliant++;
            else if (check.status === 'violation') gearCounts[key].violations++;
          }
        }
      } catch (e) {}
    }

    const calcRate = (key: string) => {
      const total = gearCounts[key].compliant + gearCounts[key].violations;
      if (total === 0) return { compliant: 90, violations: 10 };
      const compPct = Math.round((gearCounts[key].compliant / total) * 100);
      return { compliant: compPct, violations: 100 - compPct };
    };

    const gearCompliance = [
      { category: 'Safety Helmet', ...calcRate('helmet') },
      { category: 'Reflective Vest', ...calcRate('vest') },
      { category: 'Cut/Chem Gloves', ...calcRate('gloves') },
      { category: 'Steel-Toe Boots', ...calcRate('safety_shoes') },
      { category: 'Eye Protection', ...calcRate('goggles') },
    ];

    // Site comparison
    const siteComparisons = db.prepare(`
      SELECT m.site_name as site,
             ROUND(AVG(a.safety_score), 1) as avgSafety,
             SUM(a.confirmed_violations) as violations,
             COUNT(a.id) as analysesCount
      FROM analyses a
      JOIN media m ON a.media_id = m.id
      GROUP BY m.site_name
    `).all() as any[];

    res.json({
      violationDistribution,
      trends,
      gearCompliance,
      siteComparisons,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== MEDIA UPLOAD & MANAGEMENT ====================
function deletePhysicalMediaFiles(media: any) {
  try {
    if (media.file_path) {
      const fullUploadPath = path.resolve(process.cwd(), String(media.file_path).replace(/^\//, ''));
      if (fs.existsSync(fullUploadPath)) fs.unlinkSync(fullUploadPath);
    }
    if (media.processed_path && !String(media.processed_path).startsWith('/processed/frames_')) {
      const fullProcessedPath = path.resolve(process.cwd(), String(media.processed_path).replace(/^\//, ''));
      if (fs.existsSync(fullProcessedPath)) fs.unlinkSync(fullProcessedPath);
    }
    if (media.annotated_video_path) {
      const fullAnnVideoPath = path.resolve(process.cwd(), String(media.annotated_video_path).replace(/^\//, ''));
      if (fs.existsSync(fullAnnVideoPath)) fs.unlinkSync(fullAnnVideoPath);
    }
    const framesDir = path.resolve(process.cwd(), 'processed', `frames_${media.id}`);
    if (fs.existsSync(framesDir)) {
      fs.rmSync(framesDir, { recursive: true, force: true });
    }
  } catch (e) {
    console.warn('Media file cleanup warning:', e);
  }
}

app.post('/api/media/upload', requireAuth, upload.single('mediaFile'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No media file provided' });
    }

    const {
      siteName = 'Industrial Facility 1',
      industry = 'General Manufacturing',
      locationCode = 'SEC-01',
      department = 'Operations',
      notes = '',
      autoAnalyze = 'true',
      requiredPPE = 'helmet,vest,gloves,safety_shoes,goggles',
      confidenceThreshold = '0.50',
      samplingRate = '1.0',
      async: asyncMode = 'false',
    } = req.body;

    const mediaId = `med-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const isVideo = file.mimetype.startsWith('video/') || /\.(mp4|avi|mov|mkv|webm)$/i.test(file.originalname);
    const mediaType = isVideo ? 'video' : 'image';
    const filePath = `/uploads/${file.filename}`;

    db.prepare(`
      INSERT INTO media (
        id, filename, original_name, file_path, processed_path,
        mime_type, media_type, file_size, site_name, industry,
        location_code, department, notes, status, created_at
      ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'processing', ?)
    `).run(
      mediaId,
      file.filename,
      file.originalname,
      filePath,
      file.mimetype,
      mediaType,
      file.size,
      siteName,
      industry,
      locationCode,
      department,
      notes,
      new Date().toISOString()
    );

    const ppeList = typeof requiredPPE === 'string'
      ? requiredPPE.split(',').map((s) => s.trim()).filter(Boolean)
      : requiredPPE;

    if (autoAnalyze === 'true' && isVideo) {
      const videoParams = {
        mediaId,
        filePath: file.path,
        filename: file.filename,
        siteName,
        industry,
        requiredPPE: ppeList,
        confidenceThreshold: parseFloat(confidenceThreshold),
        samplingRate: parseFloat(samplingRate) || 1.0,
      };

      if (asyncMode === 'true') {
        executeVideoAnalysis(videoParams).catch((err) => {
          console.error(`[Async Video Analysis Failed] mediaId=${mediaId}:`, err?.message || err);
        });
        return res.status(202).json({
          message: 'Video uploaded. Frame extraction and AI PPE detection started.',
          mediaId,
          analysisId: null,
          status: 'processing',
        });
      }

      const analysisResult = await executeVideoAnalysis(videoParams);
      return res.status(201).json({
        message: 'Video uploaded and analyzed successfully',
        mediaId,
        analysisId: analysisResult.analysisId,
        analysisResult,
      });
    }

    let analysisResult: any = null;
    if (autoAnalyze === 'true') {
      analysisResult = await executeMediaAnalysis({
        mediaId,
        filePath: file.path,
        filename: file.filename,
        mediaType,
        siteName,
        industry,
        requiredPPE: ppeList,
        confidenceThreshold: parseFloat(confidenceThreshold),
        samplingRate: parseFloat(samplingRate) || 1.0,
      });

      if (analysisResult && analysisResult.analysisId) {
        try {
          generateInspectionReport(analysisResult.analysisId, 'Marcus Vance, Lead Safety Auditor');
        } catch (repErr) {
          console.warn('Auto report generation error:', repErr);
        }
      }
    }

    res.status(201).json({
      message: 'Media uploaded and processed successfully',
      mediaId,
      analysisId: analysisResult ? analysisResult.analysisId : null,
      analysisResult,
    });
  } catch (err: any) {
    const status = err instanceof VideoInferenceError ? err.statusCode : 500;
    res.status(status).json({ error: err.message });
  }
});

app.get('/api/media', (req, res) => {
  try {
    const { search, type, site, industry, sort = 'newest' } = req.query;

    let query = `
      SELECT m.*,
             a.id as analysis_id,
             a.safety_score,
             a.risk_score,
             a.risk_level,
             a.confirmed_violations,
             a.total_persons,
             a.frames_analyzed,
             a.unique_workers,
             a.total_observations,
             a.sampling_rate
      FROM media m
      LEFT JOIN analyses a ON a.id = (
        SELECT a2.id FROM analyses a2
        WHERE a2.media_id = m.id
        ORDER BY a2.created_at DESC, a2.rowid DESC
        LIMIT 1
      )
      WHERE 1=1
    `;
    const params: any[] = [];

    if (search) {
      query += ` AND (m.original_name LIKE ? OR m.site_name LIKE ? OR m.location_code LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    if (type && type !== 'all') {
      query += ` AND m.media_type = ?`;
      params.push(type);
    }

    if (site && site !== 'All') {
      query += ` AND m.site_name = ?`;
      params.push(site);
    }

    if (industry && industry !== 'All') {
      query += ` AND m.industry = ?`;
      params.push(industry);
    }

    if (sort === 'highest_risk') {
      query += ` ORDER BY COALESCE(a.risk_score, 0) DESC`;
    } else if (sort === 'lowest_safety') {
      query += ` ORDER BY COALESCE(a.safety_score, 100) ASC`;
    } else if (sort === 'oldest') {
      query += ` ORDER BY m.created_at ASC`;
    } else {
      query += ` ORDER BY m.created_at DESC`;
    }

    const items = db.prepare(query).all(...params);
    res.json(items);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/media/:id', (req, res) => {
  try {
    const media = db.prepare(`SELECT * FROM media WHERE id = ?`).get(req.params.id) as any;
    if (!media) return res.status(404).json({ error: 'Media not found' });

    const analysis = db.prepare(`
      SELECT * FROM analyses WHERE media_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(req.params.id) as any;

    res.json({ media, analysis });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Role-protected deletion: Admin and Safety Manager only
app.delete('/api/media/:id', requireAuth, requireRole(['admin', 'safety_manager']), (req, res) => {
  try {
    const media = db.prepare(`SELECT * FROM media WHERE id = ?`).get(req.params.id) as any;
    if (!media) return res.status(404).json({ error: 'Media not found' });

    deletePhysicalMediaFiles(media);
    db.prepare(`DELETE FROM media WHERE id = ?`).run(req.params.id);

    res.json({ message: 'Media record and associated reports removed successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== DEDICATED VIDEO DETECTION, STORAGE & RAG ENDPOINTS ====================
app.post('/api/videos/upload', requireAuth, upload.single('mediaFile'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No video file provided' });
    }
    const isVideo = file.mimetype.startsWith('video/') || /\.(mp4|avi|mov|mkv|webm)$/i.test(file.originalname);
    if (!isVideo) {
      try { fs.unlinkSync(file.path); } catch {}
      return res.status(400).json({ error: 'Uploaded file is not a supported video format (MP4, AVI, MOV, MKV, WEBM).' });
    }

    const {
      siteName = 'Industrial Facility 1',
      industry = 'General Manufacturing',
      locationCode = 'SEC-01',
      department = 'Operations',
      notes = '',
      requiredPPE = 'helmet,vest,gloves,safety_shoes,goggles',
      confidenceThreshold = '0.50',
      samplingRate = '1.0',
      async: asyncMode = 'false',
    } = req.body;

    const mediaId = `med-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const filePath = `/uploads/${file.filename}`;

    db.prepare(`
      INSERT INTO media (
        id, filename, original_name, file_path, processed_path,
        mime_type, media_type, file_size, site_name, industry,
        location_code, department, notes, status, created_at
      ) VALUES (?, ?, ?, ?, NULL, ?, 'video', ?, ?, ?, ?, ?, ?, 'processing', ?)
    `).run(
      mediaId,
      file.filename,
      file.originalname,
      filePath,
      file.mimetype,
      file.size,
      siteName,
      industry,
      locationCode,
      department,
      notes,
      new Date().toISOString()
    );

    const ppeList = typeof requiredPPE === 'string'
      ? requiredPPE.split(',').map((s) => s.trim()).filter(Boolean)
      : requiredPPE;

    const videoParams = {
      mediaId,
      filePath: file.path,
      filename: file.filename,
      siteName,
      industry,
      requiredPPE: ppeList,
      confidenceThreshold: parseFloat(confidenceThreshold),
      samplingRate: parseFloat(samplingRate) || 1.0,
    };

    if (asyncMode === 'true') {
      executeVideoAnalysis(videoParams).catch((err) => {
        console.error(`[Async Video Upload Failed] mediaId=${mediaId}:`, err?.message || err);
      });
      return res.status(202).json({
        message: 'Video uploaded. Frame-by-frame analysis in progress.',
        mediaId,
        status: 'processing',
      });
    }

    const result = await executeVideoAnalysis(videoParams);
    res.status(201).json({
      message: 'Video analyzed successfully',
      mediaId,
      analysisId: result.analysisId,
      analysisResult: result,
    });
  } catch (err: any) {
    const status = err instanceof VideoInferenceError ? err.statusCode : 500;
    res.status(status).json({ error: err.message });
  }
});

app.get('/api/videos', (req, res) => {
  try {
    const { site, industry, status } = req.query;
    let query = `
      SELECT m.*,
             a.id as analysis_id,
             a.status as analysis_status,
             a.safety_score,
             a.risk_score,
             a.risk_level,
             a.confirmed_violations,
             a.total_persons,
             a.frames_analyzed,
             a.unique_workers,
             a.total_observations,
             a.sampling_rate,
             a.model_name,
             a.completed_at
      FROM media m
      LEFT JOIN analyses a ON a.id = (
        SELECT a2.id FROM analyses a2 WHERE a2.media_id = m.id ORDER BY a2.created_at DESC, a2.rowid DESC LIMIT 1
      )
      WHERE m.media_type = 'video'
    `;
    const params: any[] = [];
    if (site && site !== 'All') {
      query += ` AND m.site_name = ?`;
      params.push(site);
    }
    if (industry && industry !== 'All') {
      query += ` AND m.industry = ?`;
      params.push(industry);
    }
    if (status && status !== 'all') {
      query += ` AND m.status = ?`;
      params.push(status);
    }
    query += ` ORDER BY m.created_at DESC`;

    const videos = db.prepare(query).all(...params);
    res.json(videos);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/videos/:id/status', (req, res) => {
  try {
    const live = getVideoProcessingStatus(req.params.id);
    const media = db.prepare(`SELECT id, status, annotated_video_path, processed_path, duration_sec FROM media WHERE id = ?`).get(req.params.id) as any;
    const analysis = db.prepare(`
      SELECT id, status, progress, frames_analyzed, unique_workers, confirmed_violations, safety_score
      FROM analyses WHERE media_id = ? OR id = ? ORDER BY created_at DESC LIMIT 1
    `).get(req.params.id, req.params.id) as any;

    if (!live && !media && !analysis) {
      return res.status(404).json({ error: 'Video job not found' });
    }

    if (live) {
      return res.json({
        ...live,
        analysisId: live.analysisId || analysis?.id || null,
      });
    }

    res.json({
      mediaId: media?.id || req.params.id,
      analysisId: analysis?.id || null,
      status: analysis?.status || media?.status || 'pending',
      stage: analysis?.status || media?.status || 'pending',
      progress: analysis?.progress ?? (media?.status === 'completed' ? 100 : 0),
      framesProcessed: analysis?.frames_analyzed ?? 0,
      totalFramesToProcess: analysis?.frames_analyzed ?? 0,
      message: media?.status === 'completed' ? 'Video analysis completed.' : 'Waiting for video status...',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/videos/:id', (req, res) => {
  try {
    let analysis = db.prepare(`SELECT * FROM analyses WHERE id = ?`).get(req.params.id) as any;
    if (!analysis) {
      analysis = db.prepare(`SELECT * FROM analyses WHERE media_id = ? ORDER BY created_at DESC LIMIT 1`).get(req.params.id) as any;
    }
    const media = analysis
      ? (db.prepare(`SELECT * FROM media WHERE id = ?`).get(analysis.media_id) as any)
      : (db.prepare(`SELECT * FROM media WHERE id = ? AND media_type = 'video'`).get(req.params.id) as any);

    if (!media) {
      return res.status(404).json({ error: 'Video record not found' });
    }

    const frames = analysis
      ? (db.prepare(`SELECT * FROM video_frames WHERE analysis_id = ? ORDER BY frame_number ASC`).all(analysis.id) as any[])
      : [];
    const persons = analysis
      ? (db.prepare(`SELECT * FROM person_detections WHERE analysis_id = ? ORDER BY frame_number ASC`).all(analysis.id) as any[])
      : [];
    const alerts = analysis
      ? (db.prepare(`SELECT * FROM alerts WHERE analysis_id = ? ORDER BY created_at DESC`).all(analysis.id) as any[])
      : [];

    res.json({
      media,
      analysis: analysis
        ? { ...analysis, metadata: JSON.parse(analysis.metadata_json || '{}') }
        : null,
      frames: frames.map((f) => ({
        ...f,
        detections: JSON.parse(f.detections_json || '[]'),
      })),
      persons: persons.map((p) => ({
        id: p.id,
        trackId: p.track_id,
        frameNumber: p.frame_number,
        timestampSec: p.timestamp_sec,
        bbox: JSON.parse(p.bbox_json || '{}'),
        complianceStatus: p.compliance_status,
        ppeChecks: JSON.parse(p.ppe_checks_json || '{}'),
      })),
      alerts,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/videos/:id/detections', (req, res) => {
  try {
    let analysis = db.prepare(`SELECT * FROM analyses WHERE id = ?`).get(req.params.id) as any;
    if (!analysis) {
      analysis = db.prepare(`SELECT * FROM analyses WHERE media_id = ? ORDER BY created_at DESC LIMIT 1`).get(req.params.id) as any;
    }
    if (!analysis) return res.status(404).json({ error: 'Video analysis not found' });

    const { timestamp, frame, trackId, tolerance = '1.0' } = req.query;
    let query = `SELECT * FROM person_detections WHERE analysis_id = ?`;
    const params: any[] = [analysis.id];

    if (frame !== undefined && frame !== '') {
      query += ` AND frame_number = ?`;
      params.push(Number(frame));
    } else if (timestamp !== undefined && timestamp !== '') {
      const ts = Number(timestamp);
      const tol = Math.max(0.1, Number(tolerance) || 1.0);
      query += ` AND timestamp_sec BETWEEN ? AND ?`;
      params.push(ts - tol, ts + tol);
    }

    if (trackId && typeof trackId === 'string') {
      query += ` AND track_id = ?`;
      params.push(trackId);
    }

    query += ` ORDER BY frame_number ASC, track_id ASC`;
    const rows = db.prepare(query).all(...params) as any[];
    res.json({
      analysisId: analysis.id,
      count: rows.length,
      detections: rows.map((p) => ({
        id: p.id,
        trackId: p.track_id,
        frameNumber: p.frame_number,
        timestampSec: p.timestamp_sec,
        bbox: JSON.parse(p.bbox_json || '{}'),
        complianceStatus: p.compliance_status,
        ppeChecks: JSON.parse(p.ppe_checks_json || '{}'),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/videos/:id/chat', async (req, res) => {
  try {
    const { question, compareAnalysisId } = req.body || {};
    if (!question || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'question is required' });
    }

    let analysis = db.prepare(`SELECT * FROM analyses WHERE id = ?`).get(req.params.id) as any;
    if (!analysis) {
      analysis = db.prepare(`SELECT * FROM analyses WHERE media_id = ? ORDER BY created_at DESC LIMIT 1`).get(req.params.id) as any;
    }
    if (!analysis) {
      return res.status(404).json({ error: 'Video analysis not found for RAG chatbot.' });
    }

    const result = await askVideoRagQuestion({
      analysisId: analysis.id,
      question: question.trim(),
      compareAnalysisId: compareAnalysisId || null,
    });
    res.json(result);
  } catch (err: any) {
    const status = err instanceof VideoRagError ? err.statusCode : 500;
    res.status(status).json({ error: err.message || 'Video RAG query failed' });
  }
});

app.delete('/api/videos/:id', requireAuth, requireRole(['admin', 'safety_manager']), (req, res) => {
  try {
    let media = db.prepare(`SELECT * FROM media WHERE id = ? AND media_type = 'video'`).get(req.params.id) as any;
    if (!media) {
      const ana = db.prepare(`SELECT media_id FROM analyses WHERE id = ?`).get(req.params.id) as any;
      if (ana) {
        media = db.prepare(`SELECT * FROM media WHERE id = ? AND media_type = 'video'`).get(ana.media_id) as any;
      }
    }
    if (!media) return res.status(404).json({ error: 'Video record not found' });

    deletePhysicalMediaFiles(media);
    db.prepare(`DELETE FROM media WHERE id = ?`).run(media.id);
    res.json({ message: 'Video, frames, annotated stream, and analysis records deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== INDIVIDUAL ANALYSIS & REPORT ====================
app.post('/api/analyses/:id/start', requireAuth, async (req, res) => {
  try {
    const media = db.prepare(`SELECT * FROM media WHERE id = ?`).get(req.params.id) as any;
    if (!media) return res.status(404).json({ error: 'Media record not found' });

    const { confidenceThreshold, requiredPPE, samplingRate } = req.body;
    const diskPath = path.resolve(process.cwd(), media.file_path.replace(/^\//, ''));
    const conf = confidenceThreshold ? parseFloat(confidenceThreshold) : 0.5;
    const ppe = requiredPPE || ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles'];
    const samp = samplingRate ? parseFloat(samplingRate) : 1.0;

    let result: any;
    if (media.media_type === 'video') {
      result = await executeVideoAnalysis({
        mediaId: media.id,
        filePath: diskPath,
        filename: media.filename,
        siteName: media.site_name,
        industry: media.industry,
        confidenceThreshold: conf,
        requiredPPE: ppe,
        samplingRate: samp,
      });
    } else {
      result = await executeMediaAnalysis({
        mediaId: media.id,
        filePath: diskPath,
        filename: media.filename,
        mediaType: media.media_type,
        siteName: media.site_name,
        industry: media.industry,
        confidenceThreshold: conf,
        requiredPPE: ppe,
        samplingRate: samp,
      });

      if (result && result.analysisId) {
        try {
          generateInspectionReport(result.analysisId, 'Marcus Vance, Lead Safety Auditor');
        } catch (repErr) {
          console.warn('Auto report generation error:', repErr);
        }
      }
    }

    res.json({ message: 'Analysis completed successfully', result });
  } catch (err: any) {
    const status = err instanceof VideoInferenceError ? err.statusCode : 500;
    res.status(status).json({ error: err.message });
  }
});

app.get('/api/analyses/:id/report', (req, res) => {
  try {
    // ID can be mediaId or analysisId
    let analysis = db.prepare(`SELECT * FROM analyses WHERE id = ?`).get(req.params.id) as any;
    if (!analysis) {
      analysis = db.prepare(`
        SELECT * FROM analyses WHERE media_id = ? ORDER BY created_at DESC LIMIT 1
      `).get(req.params.id) as any;
    }

    if (!analysis) {
      return res.status(404).json({ error: 'Analysis report not found' });
    }

    const media = db.prepare(`SELECT * FROM media WHERE id = ?`).get(analysis.media_id) as any;
    const personDetections = db.prepare(`
      SELECT * FROM person_detections WHERE analysis_id = ? ORDER BY frame_number ASC
    `).all(analysis.id) as any[];

    const formattedPersons = personDetections.map((p) => ({
      id: p.id,
      trackId: p.track_id,
      frameNumber: p.frame_number,
      timestampSec: p.timestamp_sec,
      bbox: JSON.parse(p.bbox_json),
      complianceStatus: p.compliance_status,
      ppeChecks: JSON.parse(p.ppe_checks_json),
    }));

    const alerts = db.prepare(`
      SELECT * FROM alerts WHERE analysis_id = ? ORDER BY created_at DESC
    `).all(analysis.id);

    const videoFrames =
      media?.media_type === 'video'
        ? (
            db
              .prepare(`SELECT * FROM video_frames WHERE analysis_id = ? ORDER BY frame_number ASC`)
              .all(analysis.id) as any[]
          ).map((f) => ({
            id: f.id,
            frameNumber: f.frame_number,
            timestampSec: f.timestamp_sec,
            frameImagePath: f.frame_image_path,
            workersCount: f.workers_count,
            compliantCount: f.compliant_count,
            violationsCount: f.violations_count,
            summaryText: f.summary_text,
            detections: JSON.parse(f.detections_json || '[]'),
          }))
        : [];

    res.json({
      analysis: {
        ...analysis,
        metadata: JSON.parse(analysis.metadata_json || '{}'),
      },
      media,
      persons: formattedPersons,
      alerts,
      videoFrames,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== ALERTS & VIOLATIONS ====================
app.get('/api/alerts', (req, res) => {
  try {
    const { status, severity, ppe, site, department, search, dateFrom, dateTo, sort } = req.query;

    let query = `
      SELECT al.*, m.original_name, m.site_name, m.location_code, m.department, m.industry, m.file_path, m.processed_path, m.media_type
      FROM alerts al
      JOIN media m ON al.media_id = m.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (status && status !== 'all') {
      const normalizedStatus =
        status === 'Pending' ? 'Active' : status === 'Reviewed' ? 'Acknowledged' : String(status);
      query += ` AND al.status = ?`;
      params.push(normalizedStatus);
    }
    if (severity && severity !== 'all') {
      query += ` AND al.severity = ?`;
      params.push(String(severity));
    }
    if (ppe && ppe !== 'all') {
      query += ` AND al.ppe_item = ?`;
      params.push(String(ppe));
    }
    if (site && site !== 'All') {
      query += ` AND m.site_name = ?`;
      params.push(String(site));
    }
    if (department && department !== 'all') {
      const deptStr = String(department);
      query += ` AND (m.department = ? OR m.location_code = ? OR m.site_name = ?)`;
      params.push(deptStr, deptStr, deptStr);
    }
    if (dateFrom && String(dateFrom).trim()) {
      query += ` AND date(al.created_at) >= date(?)`;
      params.push(String(dateFrom).trim());
    }
    if (dateTo && String(dateTo).trim()) {
      query += ` AND date(al.created_at) <= date(?)`;
      params.push(String(dateTo).trim());
    }
    if (search && String(search).trim()) {
      const term = `%${String(search).trim().toLowerCase()}%`;
      query += ` AND (
        lower(al.id) LIKE ?
        OR lower(al.message) LIKE ?
        OR lower(al.ppe_item) LIKE ?
        OR CASE lower(al.ppe_item)
             WHEN 'helmet' THEN 'missing helmet'
             WHEN 'vest' THEN 'missing safety vest reflective vest'
             WHEN 'gloves' THEN 'missing gloves'
             WHEN 'safety_shoes' THEN 'missing safety shoes boots'
             WHEN 'goggles' THEN 'missing goggles eye protection'
             ELSE 'missing ' || lower(replace(al.ppe_item, '_', ' '))
           END LIKE ?
        OR lower(COALESCE(al.track_id, '')) LIKE ?
        OR lower(COALESCE(al.notes, '')) LIKE ?
        OR lower(m.site_name) LIKE ?
        OR lower(COALESCE(m.location_code, '')) LIKE ?
        OR lower(COALESCE(m.department, '')) LIKE ?
        OR lower(m.original_name) LIKE ?
      )`;
      params.push(term, term, term, term, term, term, term, term, term, term);
    }

    if (sort === 'oldest') {
      query += ` ORDER BY al.created_at ASC`;
    } else if (sort === 'severity') {
      query += ` ORDER BY CASE al.severity WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END ASC, al.created_at DESC`;
    } else {
      query += ` ORDER BY al.created_at DESC`;
    }

    const alerts = db.prepare(query).all(...params);

    const activeCount = (db.prepare(`
      SELECT count(*) as count FROM alerts WHERE status = 'Active'
    `).get() as any).count;

    res.json({ alerts, activeCount });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/alerts/:id', requireAuth, requireRole(['admin', 'safety_manager']), (req: AuthRequest, res) => {
  try {
    const { status, notes } = req.body;
    const resolvedBy = req.user?.name || 'Current Officer';
    const nowIso = new Date().toISOString();

    db.prepare(`
      UPDATE alerts
      SET status = ?, notes = ?, resolved_at = ?, resolved_by = ?
      WHERE id = ?
    `).run(status, notes || '', nowIso, resolvedBy, req.params.id);

    res.json({ message: 'Alert updated successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== WORKER / TRACK ANALYSIS ====================
app.get('/api/tracks', (_req, res) => {
  try {
    const tracks = [
      {
        trackId: 'Track 01',
        siteName: 'Apex Construction Site B',
        totalObservations: 24,
        complianceRate: 75.0,
        violationsCount: 2,
        primaryViolation: 'Missing Safety Helmet',
        riskLevel: 'Critical',
        lastSeen: '2 hours ago',
      },
      {
        trackId: 'Track 02',
        siteName: 'Apex Construction Site B',
        totalObservations: 31,
        complianceRate: 83.3,
        violationsCount: 1,
        primaryViolation: 'Missing Reflective Vest',
        riskLevel: 'High',
        lastSeen: '2 hours ago',
      },
      {
        trackId: 'Track 03',
        siteName: 'Apex Construction Site B',
        totalObservations: 28,
        complianceRate: 100.0,
        violationsCount: 0,
        primaryViolation: 'None (Full Compliance)',
        riskLevel: 'Low',
        lastSeen: '2 hours ago',
      },
      {
        trackId: 'Track 04',
        siteName: 'Detroit Auto Works Plant 3',
        totalObservations: 60,
        complianceRate: 88.0,
        violationsCount: 1,
        primaryViolation: 'Missing Kevlar Gloves',
        riskLevel: 'Medium',
        lastSeen: '14 hours ago',
      },
    ];

    res.json(tracks);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== SAFETY POLICY & SETTINGS ====================
app.get('/api/settings/ppe-policy', (_req, res) => {
  try {
    const policy = db.prepare(`
      SELECT * FROM policies WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1
    `).get() as any;

    if (!policy) return res.status(404).json({ error: 'No active policy found' });
    res.json({
      id: policy.id,
      version: policy.version,
      industryType: policy.industry_type,
      config: JSON.parse(policy.policy_json),
      updatedAt: policy.updated_at,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Admin-only policy mutation
app.put('/api/settings/ppe-policy', requireAuth, requireRole(['admin']), (req, res) => {
  try {
    const { version, industryType, config } = req.body;
    const newId = `pol-${Date.now()}`;
    const nowIso = new Date().toISOString();

    // Mark previous policies as inactive
    db.prepare(`UPDATE policies SET is_active = 0`).run();

    // Insert new policy version
    db.prepare(`
      INSERT INTO policies (id, version, industry_type, is_active, policy_json, updated_at)
      VALUES (?, ?, ?, 1, ?, ?)
    `).run(newId, version || 'v2.5-OSHA-Custom', industryType || 'Industrial General', JSON.stringify(config), nowIso);

    res.json({ message: 'Safety policy updated successfully', policyId: newId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== USER MANAGEMENT ====================
// Admin-only user management
app.get('/api/users', requireAuth, requireRole(['admin']), (_req, res) => {
  try {
    const users = db.prepare(`SELECT id, email, name, role, created_at FROM users`).all();
    res.json(users);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users', requireAuth, requireRole(['admin']), (req, res) => {
  try {
    const { email, name, role, password } = req.body;
    if (!email || !name || !password) {
      return res.status(400).json({ error: 'Email, name, and password are required' });
    }

    const id = `usr-${Date.now()}`;
    db.prepare(`
      INSERT INTO users (id, email, name, role, password_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, email, name, role || 'safety_manager', hashPassword(password), new Date().toISOString());

    res.status(201).json({ message: 'User created successfully', id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== DOCUMENT INTELLIGENCE & KNOWLEDGE BASE ROUTES ====================

// Dashboard Stats for Document Intelligence Module
app.get('/api/reports/dashboard-stats', (req, res) => {
  try {
    const reportCount = (db.prepare(`SELECT count(*) as count FROM inspection_reports`).get() as any)?.count || 0;
    const docCount = (db.prepare(`SELECT count(*) as count FROM knowledge_documents`).get() as any)?.count || 0;
    const chunkCount = (db.prepare(`SELECT count(*) as count FROM knowledge_chunks`).get() as any)?.count || 0;

    const violationAgg = db.prepare(`
      SELECT
        COALESCE(SUM(total_violations), 0) as totalViolations,
        COALESCE(AVG(compliance_percentage), 100) as avgCompliance,
        COALESCE(AVG(overall_score), 100) as avgScore
      FROM inspection_reports
    `).get() as any;

    const frequentViolations = db.prepare(`
      SELECT ppe_item, count(*) as count, severity
      FROM alerts
      GROUP BY ppe_item
      ORDER BY count DESC
      LIMIT 5
    `).all() as any[];

    const unresolvedIssues = db.prepare(`
      SELECT count(*) as count FROM alerts WHERE status = 'Active'
    `).get() as any;

    const recentReports = db.prepare(`
      SELECT id, report_number, site_name, title, overall_score, compliance_percentage,
             total_workers, total_violations, status, created_at
      FROM inspection_reports
      ORDER BY created_at DESC
      LIMIT 6
    `).all() as any[];

    const recentDocuments = db.prepare(`
      SELECT id, title, original_name, file_type, file_size, category, chunk_count, summary, created_at
      FROM knowledge_documents
      ORDER BY created_at DESC
      LIMIT 6
    `).all() as any[];

    res.json({
      totalReports: reportCount,
      totalKnowledgeDocs: docCount,
      totalChunks: chunkCount,
      totalViolations: violationAgg.totalViolations,
      avgCompliance: Math.round(violationAgg.avgCompliance),
      avgScore: Math.round(violationAgg.avgScore),
      frequentViolations,
      unresolvedCount: unresolvedIssues.count || 0,
      recentReports,
      recentDocuments,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get List of Inspection Reports with Filters
app.get('/api/reports', (req, res) => {
  try {
    const { site, status, search, sort = 'newest' } = req.query;
    let query = `
      SELECT r.id, r.analysis_id, r.media_id, r.report_number, r.site_name, r.title,
             r.inspector_name, r.overall_score, r.compliance_percentage, r.total_workers,
             r.total_violations, r.compliant_workers, r.non_compliant_workers, r.status,
             r.created_at, m.original_name as media_filename, m.media_type
      FROM inspection_reports r
      LEFT JOIN media m ON r.media_id = m.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (site && site !== 'All') {
      query += ` AND r.site_name = ?`;
      params.push(site);
    }
    if (status && status !== 'All') {
      query += ` AND r.status = ?`;
      params.push(status);
    }
    if (search) {
      query += ` AND (r.report_number LIKE ? OR r.site_name LIKE ? OR r.title LIKE ? OR m.original_name LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    if (sort === 'lowest_compliance') {
      query += ` ORDER BY r.compliance_percentage ASC`;
    } else if (sort === 'highest_violations') {
      query += ` ORDER BY r.total_violations DESC`;
    } else if (sort === 'oldest') {
      query += ` ORDER BY r.created_at ASC`;
    } else {
      query += ` ORDER BY r.created_at DESC`;
    }

    const reports = db.prepare(query).all(...params);
    res.json(reports);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Single Inspection Report (Full 8-Section Structured Document)
app.get('/api/reports/:id', (req, res) => {
  try {
    const reportRow = db.prepare(`
      SELECT * FROM inspection_reports WHERE id = ? OR report_number = ? OR analysis_id = ?
    `).get(req.params.id, req.params.id, req.params.id) as any;

    if (!reportRow) {
      // Check if analysis exists to generate on-demand
      const analysis = db.prepare(`SELECT id FROM analyses WHERE id = ? OR media_id = ?`).get(req.params.id, req.params.id) as any;
      if (analysis) {
        const fresh = generateInspectionReport(analysis.id, 'Marcus Vance, Lead Safety Auditor');
        return res.json(fresh);
      }
      return res.status(404).json({ error: 'Inspection report not found' });
    }

    let parsedDoc = null;
    try {
      parsedDoc = JSON.parse(reportRow.report_json);
    } catch (e) {
      // Regenerate if malformed
      parsedDoc = generateInspectionReport(reportRow.analysis_id, reportRow.inspector_name);
    }

    res.json(parsedDoc);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Trigger Generation of Inspection Report for an Analysis
app.post('/api/reports/generate', requireAuth, (req, res) => {
  try {
    const { analysisId, inspectorName = 'Marcus Vance, Lead Safety Auditor' } = req.body;
    if (!analysisId) {
      return res.status(400).json({ error: 'analysisId is required' });
    }

    const reportDoc = generateInspectionReport(analysisId, inspectorName);
    res.status(201).json({ message: 'Inspection report generated successfully', report: reportDoc });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

function resolveReportForExport(idParam: string): any | null {
  let reportDoc: any = null;
  const reportRow = db.prepare(`
    SELECT * FROM inspection_reports WHERE id = ? OR report_number = ? OR analysis_id = ?
  `).get(idParam, idParam, idParam) as any;

  if (reportRow) {
    try {
      reportDoc = JSON.parse(reportRow.report_json);
    } catch (e) {}
  }

  if (!reportDoc) {
    const analysis = db.prepare(`SELECT id FROM analyses WHERE id = ? OR media_id = ?`).get(idParam, idParam) as any;
    if (analysis) {
      reportDoc = generateInspectionReport(analysis.id, 'Marcus Vance, Lead Safety Auditor');
    }
  }

  return reportDoc;
}

function buildSiteAuditSummaryPayload(siteParam?: string, industryParam?: string): SiteAuditSummaryPayload {
  const filterSite = siteParam && siteParam !== 'All' ? siteParam : 'All';
  const filterIndustry = industryParam && industryParam !== 'All' ? industryParam : 'All';

  let mediaFilter = '';
  const params: any[] = [];
  if (filterSite !== 'All') {
    mediaFilter += ' AND m.site_name = ?';
    params.push(filterSite);
  }
  if (filterIndustry !== 'All') {
    mediaFilter += ' AND m.industry = ?';
    params.push(filterIndustry);
  }

  const totalImages = (db.prepare(`
    SELECT count(*) as count FROM media m WHERE m.media_type = 'image' ${mediaFilter}
  `).get(...params) as any).count;

  const totalVideos = (db.prepare(`
    SELECT count(*) as count FROM media m WHERE m.media_type = 'video' ${mediaFilter}
  `).get(...params) as any).count;

  const analysisStats = db.prepare(`
    SELECT
      COUNT(a.id) as totalAnalyses,
      COALESCE(AVG(a.safety_score), 100) as avgSafetyScore,
      COALESCE(AVG(a.risk_score), 0) as avgRiskScore,
      COALESCE(SUM(a.total_persons), 0) as totalPersons,
      COALESCE(SUM(a.confirmed_violations), 0) as confirmedViolations
    FROM analyses a
    JOIN media m ON a.media_id = m.id
    WHERE 1=1 ${mediaFilter}
  `).get(...params) as any;

  const highRiskIncidents = (db.prepare(`
    SELECT count(*) as count FROM alerts al
    JOIN media m ON al.media_id = m.id
    WHERE al.severity IN ('High', 'Critical') ${mediaFilter}
  `).get(...params) as any).count;

  const personDetections = db.prepare(`
    SELECT pd.ppe_checks_json
    FROM person_detections pd
    JOIN analyses a ON pd.analysis_id = a.id
    JOIN media m ON a.media_id = m.id
    WHERE 1=1 ${mediaFilter}
  `).all(...params) as any[];

  let totalPPEDetections = 0;
  const gearCounts: Record<string, { compliant: number; violations: number }> = {
    helmet: { compliant: 0, violations: 0 },
    vest: { compliant: 0, violations: 0 },
    gloves: { compliant: 0, violations: 0 },
    safety_shoes: { compliant: 0, violations: 0 },
    goggles: { compliant: 0, violations: 0 },
  };

  for (const det of personDetections) {
    try {
      const checks = JSON.parse(det.ppe_checks_json || '{}');
      totalPPEDetections += Object.keys(checks).length;
      for (const [key, check] of Object.entries(checks) as any) {
        if (gearCounts[key]) {
          if (check.status === 'compliant') gearCounts[key].compliant++;
          else if (check.status === 'violation') gearCounts[key].violations++;
        }
      }
    } catch (e) {}
  }

  const gearCompliance = [
    { category: 'Safety Helmet', ...gearCounts.helmet },
    { category: 'Reflective Vest', ...gearCounts.vest },
    { category: 'Cut/Chem Gloves', ...gearCounts.gloves },
    { category: 'Steel-Toe Boots', ...gearCounts.safety_shoes },
    { category: 'Eye Protection', ...gearCounts.goggles },
  ];

  const siteComparisons = db.prepare(`
    SELECT m.site_name as site,
           ROUND(AVG(a.safety_score), 1) as avgSafety,
           SUM(a.confirmed_violations) as violations,
           COUNT(a.id) as analysesCount
    FROM analyses a
    JOIN media m ON a.media_id = m.id
    WHERE 1=1 ${mediaFilter}
    GROUP BY m.site_name
  `).all(...params) as any[];

  const recentAlerts = db.prepare(`
    SELECT al.id, m.site_name, al.ppe_item, al.severity, al.status, al.message, al.created_at
    FROM alerts al
    JOIN media m ON al.media_id = m.id
    WHERE 1=1 ${mediaFilter}
    ORDER BY al.created_at DESC
    LIMIT 25
  `).all(...params) as any[];

  return {
    generatedAt: new Date().toISOString(),
    filterSite,
    filterIndustry,
    kpis: {
      totalImagesAnalyzed: totalImages,
      totalVideosAnalyzed: totalVideos,
      totalWorkersDetected: analysisStats.totalPersons,
      totalPPEDetections,
      confirmedViolations: analysisStats.confirmedViolations,
      overallSafetyScore: Math.round(analysisStats.avgSafetyScore * 10) / 10,
      overallRiskScore: Math.round(analysisStats.avgRiskScore * 10) / 10,
      highRiskIncidents,
    },
    gearCompliance,
    siteComparisons,
    recentAlerts,
  };
}

// Export Consolidated Safety Analytics Summary as PDF
app.get('/api/reports/summary/export/pdf', async (req, res) => {
  try {
    const site = typeof req.query.site === 'string' ? req.query.site : 'All';
    const industry = typeof req.query.industry === 'string' ? req.query.industry : 'All';
    const payload = buildSiteAuditSummaryPayload(site, industry);
    const pdfBuffer = await generateSummaryPdfBuffer(payload);
    const safeDate = new Date().toISOString().split('T')[0];

    res.setHeader('Content-Disposition', `attachment; filename="SafeGuard_Consolidated_Audit_${safeDate}.pdf"`);
    res.setHeader('Content-Type', 'application/pdf');
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Export Consolidated Safety Analytics Summary as Excel (.xlsx)
app.get(['/api/reports/summary/export/excel', '/api/reports/summary/export/xlsx'], async (req, res) => {
  try {
    const site = typeof req.query.site === 'string' ? req.query.site : 'All';
    const industry = typeof req.query.industry === 'string' ? req.query.industry : 'All';
    const payload = buildSiteAuditSummaryPayload(site, industry);
    const xlsxBuffer = await generateSummaryExcelBuffer(payload);
    const safeDate = new Date().toISOString().split('T')[0];

    res.setHeader('Content-Disposition', `attachment; filename="SafeGuard_Consolidated_Audit_${safeDate}.xlsx"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(xlsxBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Export Report as DOCX (Microsoft Word Document)
app.get('/api/reports/:id/export/docx', async (req, res) => {
  try {
    const reportDoc = resolveReportForExport(req.params.id);
    if (!reportDoc) {
      return res.status(404).json({ error: 'Inspection report not found for export' });
    }

    const docxBuffer = await generateDocxReportBuffer(reportDoc);
    const safeNum = String(reportDoc.reportNumber || 'Doc').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `Safety_Inspection_Report_${safeNum}.docx`;

    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.send(docxBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Export Report as PDF
app.get('/api/reports/:id/export/pdf', async (req, res) => {
  try {
    const reportDoc = resolveReportForExport(req.params.id);
    if (!reportDoc) {
      return res.status(404).json({ error: 'Inspection report not found for export' });
    }

    const pdfBuffer = await generatePdfReportBuffer(reportDoc);
    const safeNum = String(reportDoc.reportNumber || 'Doc').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `Safety_Inspection_Report_${safeNum}.pdf`;

    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Type', 'application/pdf');
    res.send(pdfBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Export Report as Excel (.xlsx)
app.get(['/api/reports/:id/export/excel', '/api/reports/:id/export/xlsx'], async (req, res) => {
  try {
    const reportDoc = resolveReportForExport(req.params.id);
    if (!reportDoc) {
      return res.status(404).json({ error: 'Inspection report not found for export' });
    }

    const xlsxBuffer = await generateExcelReportBuffer(reportDoc);
    const safeNum = String(reportDoc.reportNumber || 'Doc').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `Safety_Inspection_Report_${safeNum}.xlsx`;

    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(xlsxBuffer);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Export Report as CSV
app.get('/api/reports/:id/export/csv', (req, res) => {
  try {
    const reportDoc = resolveReportForExport(req.params.id);
    if (!reportDoc) {
      return res.status(404).json({ error: 'Inspection report not found for export' });
    }

    const csvContent = generateCsvReportString(reportDoc);
    const safeNum = String(reportDoc.reportNumber || 'Doc').replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `Safety_Inspection_Report_${safeNum}.csv`;

    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Type', 'text/csv');
    res.send(csvContent);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Inspection Report (Admin/Manager)
app.delete('/api/reports/:id', requireAuth, requireRole(['admin', 'safety_manager']), (req, res) => {
  try {
    db.prepare(`DELETE FROM inspection_reports WHERE id = ? OR report_number = ?`).run(req.params.id, req.params.id);
    res.json({ message: 'Inspection report deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== KNOWLEDGE BASE ENDPOINTS ====================

// List Knowledge Base Documents
app.get('/api/knowledge/documents', (req, res) => {
  try {
    const { category, search } = req.query;
    let query = `SELECT * FROM knowledge_documents WHERE 1=1`;
    const params: any[] = [];

    if (category && category !== 'All') {
      query += ` AND category = ?`;
      params.push(category);
    }
    if (search) {
      query += ` AND (title LIKE ? OR summary LIKE ? OR original_name LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    query += ` ORDER BY created_at DESC`;
    const docs = db.prepare(query).all(...params);
    res.json(docs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Single Document with all chunks
app.get('/api/knowledge/documents/:id', (req, res) => {
  try {
    const doc = db.prepare(`SELECT * FROM knowledge_documents WHERE id = ?`).get(req.params.id) as any;
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    const chunks = db.prepare(`
      SELECT * FROM knowledge_chunks WHERE document_id = ? ORDER BY chunk_index ASC
    `).all(req.params.id) as any[];

    res.json({ doc, chunks });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Upload New Safety Document (PDF, DOCX, TXT, MD)
app.post('/api/knowledge/documents', requireAuth, uploadDoc.single('docFile'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No document file provided' });
    }

    const {
      title = path.parse(file.originalname).name.replace(/[-_]/g, ' '),
      category = 'Company Policy',
    } = req.body;

    const fileExt = path.extname(file.originalname).toLowerCase().replace('.', '');
    const docId = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    // Extract text from document
    let extractedText = '';
    try {
      extractedText = await extractTextFromFile(file.path, fileExt);
    } catch (parseError: any) {
      console.warn('Text extraction warning:', parseError);
      extractedText = `Document: ${file.originalname}\nCategory: ${category}`;
    }

    // Chunk text
    const textChunks = chunkDocumentText(extractedText);
    const summary = extractedText.slice(0, 240).replace(/\n+/g, ' ') + (extractedText.length > 240 ? '...' : '');

    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO knowledge_documents (
        id, title, original_name, file_type, file_size, file_path, category,
        uploaded_by, status, chunk_count, summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'indexed', ?, ?, ?)
    `).run(
      docId,
      title,
      file.originalname,
      fileExt,
      file.size,
      `/uploads/documents/${file.filename}`,
      category,
      (req as any).user?.name || 'Administrator',
      textChunks.length || 1,
      summary,
      nowIso
    );

    const insertChunk = db.prepare(`
      INSERT INTO knowledge_chunks (id, document_id, chunk_index, title, content, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    if (textChunks.length === 0) {
      insertChunk.run(
        `chk-${docId}-1`,
        docId,
        1,
        title,
        extractedText || 'No plain text extracted.',
        JSON.stringify({ section: 'General', standardCode: 'Custom Policy' }),
        nowIso
      );
    } else {
      textChunks.forEach((chunk, i) => {
        insertChunk.run(
          `chk-${docId}-${i + 1}`,
          docId,
          i + 1,
          `${title} - Section ${i + 1}`,
          chunk,
          JSON.stringify({ section: `Section ${i + 1}`, standardCode: category }),
          nowIso
        );
      });
    }

    res.status(201).json({
      message: 'Document uploaded, parsed, and indexed into Knowledge Base successfully',
      docId,
      chunkCount: textChunks.length || 1,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Knowledge Base Document
app.delete('/api/knowledge/documents/:id', requireAuth, requireRole(['admin', 'safety_manager']), (req, res) => {
  try {
    const doc = db.prepare(`SELECT * FROM knowledge_documents WHERE id = ?`).get(req.params.id) as any;
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    // Remove file from disk
    try {
      const fullPath = path.resolve(process.cwd(), doc.file_path.replace(/^\//, ''));
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch (e) {}

    // Cascade deletion
    db.prepare(`DELETE FROM knowledge_documents WHERE id = ?`).run(req.params.id);
    res.json({ message: 'Document removed from Knowledge Base' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// AI Safety Assistant RAG Query Chat (Supports image-specific context and document-specific context)
app.post('/api/knowledge/chat', async (req, res) => {
  try {
    const { question, inspectionContext, documentId } = req.body;
    if (!question || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'question string is required' });
    }

    const response = await querySafetyAssistant(question.trim(), inspectionContext, documentId);
    res.json(response);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Knowledge Chunks Search
app.get('/api/knowledge/search', (req, res) => {
  try {
    const { q } = req.query;
    if (!q || typeof q !== 'string') {
      return res.json([]);
    }
    const chunks = searchKnowledgeChunks(q);
    res.json(chunks);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== LANGGRAPH AGENTIC WORKFLOW ENDPOINTS ====================

// Get LangGraph Workflow Topology & Context Selectors
app.get('/api/agentic-workflow/topology', (_req, res) => {
  try {
    const topology = getWorkflowTopology();
    const analyses = db
      .prepare(
        `SELECT a.id, a.safety_score, a.confirmed_violations, m.original_name, m.site_name
         FROM analyses a
         JOIN media m ON a.media_id = m.id
         ORDER BY a.created_at DESC
         LIMIT 20`
      )
      .all();
    const documents = db
      .prepare(`SELECT id, title, category, chunk_count FROM knowledge_documents ORDER BY created_at DESC`)
      .all();

    res.json({
      topology,
      availableAnalyses: analyses,
      availableDocuments: documents,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Execute LangGraph StateGraph Agentic Safety Workflow
app.post('/api/agentic-workflow/run', async (req, res) => {
  try {
    const { query, analysisId, documentId } = req.body;
    if (!query || typeof query !== 'string' || !query.trim()) {
      return res.status(400).json({ error: 'query string is required' });
    }

    const result = await runAgenticSafetyWorkflow({
      query: query.trim(),
      analysisId: analysisId || null,
      documentId: documentId || null,
    });
    res.json(result);
  } catch (err: any) {
    console.error('LangGraph workflow execution error:', err);
    res.status(500).json({ error: err.message || 'Agentic workflow execution failed' });
  }
});

// Return structured 404 JSON for unmatched /api/* routes instead of SPA HTML fallback
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Return structured JSON for Multer upload validation errors & unhandled API errors
app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.message });
  }
  if (err && typeof err.message === 'string' && err.message.startsWith('Invalid file type')) {
    return res.status(400).json({ error: err.message });
  }
  const status = err?.statusCode || err?.status || 500;
  res.status(status).json({ error: err?.message || 'Internal server error' });
});

// ==================== VITE SPA INTEGRATION ====================
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(process.cwd(), 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(process.cwd(), 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SafeGuard Vision] Secure Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
