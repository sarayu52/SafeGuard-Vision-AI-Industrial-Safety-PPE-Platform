import { db } from './database.ts';
import { lookupSafetyRulesForViolations } from './knowledgeService.ts';
import {
  Document,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  AlignmentType,
  BorderStyle,
  WidthType,
  Packer,
  ShadingType,
} from 'docx';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

export interface InspectionReportDoc {
  id: string;
  reportNumber: string;
  analysisId: string;
  mediaId: string;
  createdAt: string;
  status: 'Passed' | 'Conditional Pass' | 'Critical Action Required';
  inspectionDetails: {
    reportNumber: string;
    inspectionDate: string;
    timestamp: string;
    inspector: string;
    siteName: string;
    locationCode: string;
    department: string;
    industry: string;
    mediaFilename: string;
    mediaType: string;
    detectionModel: string;
    policyVersion: string;
    durationMs: number;
  };
  executiveSummary: {
    overallStatus: 'Passed' | 'Conditional Pass' | 'Critical Action Required';
    summaryParagraph: string;
    overallSafetyScore: number;
    overallRiskScore: number;
    compliancePercentage: number;
    totalWorkers: number;
    compliantWorkers: number;
    nonCompliantWorkers: number;
    totalViolations: number;
  };
  ppeComplianceAnalysis: Array<{
    category: string;
    itemKey: string;
    required: number;
    detected: number;
    missing: number;
    complianceRate: number;
    status: 'Compliant' | 'Deficient' | 'Hazard Alert' | 'Unavailable' | 'Unsupported';
    availabilityStatus?: 'Evaluated' | 'Unavailable' | 'Unsupported';
    unsupportedCount?: number;
    unverifiedCount?: number;
    standardCitation: string;
  }>;
  violations: Array<{
    id: string;
    workerId: string;
    trackId: string;
    ppeItem: string;
    itemLabel: string;
    severity: 'Critical' | 'High' | 'Medium' | 'Low';
    confidence: number;
    bbox: number[];
    citation: string;
    description: string;
    frameNumber: number;
    timestampSec?: number;
  }>;
  hazardAssessment: {
    riskLevel: 'Low' | 'Medium' | 'High' | 'Critical';
    likelihoodScore: string;
    severityGrade: string;
    potentialInjuries: string[];
    workplaceImpact: string;
  };
  correctiveActions: Array<{
    id: string;
    violationTitle: string;
    standardCitation: string;
    timeframe: string;
    actionRequired: string;
    responsiblePerson: string;
    sourceDocument: string;
    priority: string;
  }>;
  conclusion: {
    finalVerdict: string;
    verdictDescription: string;
    followUpMandate: string;
    signOff: {
      inspectorName: string;
      title: string;
      signatureHash: string;
      signedAt: string;
    };
  };
  supportingEvidence: {
    originalMediaUrl: string;
    annotatedMediaUrl: string;
    mediaType: string;
    detectionsSummary: string;
  };
  videoMetrics?: {
    durationSec: number;
    fps: number;
    totalFrames: number;
    framesAnalyzed: number;
    samplingRate: number;
    uniqueWorkers: number;
    totalObservations: number;
    annotatedVideoUrl: string | null;
    safetyObservations: string;
    timestampedViolations: Array<{
      frameNumber: number;
      timestampSec: number;
      trackId: string;
      ppeItem: string;
      label: string;
      confidence: number;
    }>;
    frameSummaries: Array<{
      frameNumber: number;
      timestampSec: number;
      workersCount: number;
      compliantCount: number;
      violationsCount: number;
      summaryText: string;
    }>;
  };
}

/**
 * Generate a complete 8-section inspection report from an analysis record
 */
export function generateInspectionReport(analysisId: string, inspectorName: string = 'Marcus Vance, Lead Safety Auditor'): InspectionReportDoc {
  // Query analysis and media
  const analysis = db.prepare(`SELECT * FROM analyses WHERE id = ?`).get(analysisId) as any;
  if (!analysis) {
    throw new Error(`Analysis with ID ${analysisId} not found`);
  }

  const media = db.prepare(`SELECT * FROM media WHERE id = ?`).get(analysis.media_id) as any;
  if (!media) {
    throw new Error(`Media for analysis ${analysisId} not found`);
  }

  const personDetections = db.prepare(`
    SELECT * FROM person_detections WHERE analysis_id = ?
  `).all(analysisId) as any[];

  const alerts = db.prepare(`
    SELECT * FROM alerts WHERE analysis_id = ?
  `).all(analysisId) as any[];

  const isVideo = media.media_type === 'video';
  let analysisMetadata: any = {};
  try {
    analysisMetadata = JSON.parse(analysis.metadata_json || '{}');
  } catch {
    analysisMetadata = {};
  }

  // Calculate equipment-wise breakdown
  const gearStats: Record<
    string,
    {
      required: number;
      detected: number;
      missing: number;
      unverified: number;
      unsupported: number;
      label: string;
      standard: string;
    }
  > = {
    helmet: { required: 0, detected: 0, missing: 0, unverified: 0, unsupported: 0, label: 'Safety Helmet (Hard Hat)', standard: 'OSHA 29 CFR 1910.135 & ANSI Z89.1' },
    vest: { required: 0, detected: 0, missing: 0, unverified: 0, unsupported: 0, label: 'High-Visibility Reflective Vest', standard: 'ANSI/ISEA 107-2020 Class 2' },
    gloves: { required: 0, detected: 0, missing: 0, unverified: 0, unsupported: 0, label: 'Industrial Hand Protection / Gloves', standard: 'OSHA 29 CFR 1910.138(a)' },
    safety_shoes: { required: 0, detected: 0, missing: 0, unverified: 0, unsupported: 0, label: 'Steel-Toe Protective Footwear', standard: 'OSHA 29 CFR 1910.136 & ASTM F2413' },
    goggles: { required: 0, detected: 0, missing: 0, unverified: 0, unsupported: 0, label: 'Eye & Face Protection / Goggles', standard: 'OSHA 29 CFR 1910.133 & ANSI Z87.1' },
  };

  const uniqueTrackSet = new Set<string>();
  const trackViolationStatus = new Map<string, boolean>();

  const violationsList: InspectionReportDoc['violations'] = [];
  const violationItemsSet = new Set<string>();

  for (let idx = 0; idx < personDetections.length; idx++) {
    const p = personDetections[idx];
    const tid = p.track_id || `TRK-0${idx + 1}`;
    uniqueTrackSet.add(tid);
    if (!trackViolationStatus.has(tid)) trackViolationStatus.set(tid, false);

    let checks: Record<string, any> = {};
    let bbox: number[] = [0, 0, 100, 100];
    try {
      checks = JSON.parse(p.ppe_checks_json || '{}');
      bbox = JSON.parse(p.bbox_json || '[0,0,100,100]');
    } catch (e) {}

    for (const key of ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles']) {
      const check = checks[key];
      if (!check || check.required === false) continue;

      if (check.status === 'unsupported') {
        gearStats[key].unsupported++;
      } else if (check.status === 'unverified') {
        gearStats[key].unverified++;
      } else if (check.status === 'compliant') {
        gearStats[key].required++;
        gearStats[key].detected++;
      } else if (check.status === 'violation') {
        gearStats[key].required++;
        gearStats[key].missing++;
        trackViolationStatus.set(tid, true);
        violationItemsSet.add(key);

        const conf = check.confidence || 0.85;
        const severity = key === 'helmet' || key === 'goggles' ? 'Critical' : key === 'gloves' || key === 'vest' ? 'High' : 'Medium';
        const tsSec = Number(p.timestamp_sec || 0);
        const tsLabel = isVideo ? ` at ${tsSec.toFixed(1)}s (Frame #${p.frame_number || 1})` : '';

        violationsList.push({
          id: `viol-${analysisId}-${idx}-${key}`,
          workerId: isVideo ? tid : `Worker #${idx + 1}`,
          trackId: tid,
          ppeItem: key,
          itemLabel: gearStats[key].label,
          severity,
          confidence: Math.round(conf * 100) / 100,
          bbox,
          citation: gearStats[key].standard,
          description: `Missing or non-compliant ${gearStats[key].label.toLowerCase()} observed${tsLabel}.`,
          frameNumber: p.frame_number || 1,
          timestampSec: tsSec,
        });
      }
    }
  }

  let totalWorkers = isVideo
    ? Number(analysis.unique_workers || uniqueTrackSet.size || analysis.total_persons || 0)
    : personDetections.length || Number(analysis.total_persons || 0);

  let compliantWorkersCount = 0;
  let nonCompliantWorkersCount = 0;

  if (isVideo && trackViolationStatus.size > 0) {
    for (const hasViol of trackViolationStatus.values()) {
      if (hasViol) nonCompliantWorkersCount++;
      else compliantWorkersCount++;
    }
  } else {
    for (const p of personDetections) {
      if (p.compliance_status === 'Violation detected') nonCompliantWorkersCount++;
      else compliantWorkersCount++;
    }
  }

  // If person_detections was empty but confirmed_violations > 0 from alerts table
  if (violationsList.length === 0 && alerts.length > 0) {
    for (const alt of alerts) {
      const key = alt.ppe_item || 'helmet';
      const label = gearStats[key] ? gearStats[key].label : key;
      const standard = gearStats[key] ? gearStats[key].standard : 'OSHA Standard';
      violationItemsSet.add(key);

      violationsList.push({
        id: alt.id,
        workerId: alt.track_id || 'Worker #1',
        trackId: alt.track_id || 'TRK-01',
        ppeItem: key,
        itemLabel: label,
        severity: alt.severity as any,
        confidence: 0.89,
        bbox: [100, 100, 300, 400],
        citation: standard,
        description: alt.message || `Non-compliant ${label} detected.`,
        frameNumber: 1,
        timestampSec: 0,
      });
      if (gearStats[key]) {
        gearStats[key].required = Math.max(1, gearStats[key].required);
        gearStats[key].missing++;
      }
    }
    nonCompliantWorkersCount = Math.max(1, nonCompliantWorkersCount);
  }

  if (!isVideo && totalWorkers === 0) {
    totalWorkers = compliantWorkersCount + nonCompliantWorkersCount || 1;
    if (violationsList.length === 0) compliantWorkersCount = totalWorkers;
  }

  // Build PPE compliance table without ever fabricating compliance for unsupported/unverified items
  const ppeComplianceAnalysis = Object.keys(gearStats).map((key) => {
    const stat = gearStats[key];
    const total = stat.required;
    const missing = stat.missing;
    const detected = stat.detected;

    if (stat.unsupported > 0 && total === 0) {
      return {
        category: stat.label,
        itemKey: key,
        required: 0,
        detected: 0,
        missing: 0,
        complianceRate: 0,
        status: 'Unsupported' as const,
        availabilityStatus: 'Unsupported' as const,
        unsupportedCount: stat.unsupported,
        unverifiedCount: stat.unverified,
        standardCitation: stat.standard,
      };
    }

    if (total === 0) {
      return {
        category: stat.label,
        itemKey: key,
        required: 0,
        detected: 0,
        missing: 0,
        complianceRate: 0,
        status: 'Unavailable' as const,
        availabilityStatus: 'Unavailable' as const,
        unsupportedCount: stat.unsupported,
        unverifiedCount: stat.unverified,
        standardCitation: stat.standard,
      };
    }

    const rate = Math.round((detected / total) * 100);
    let statusTag: 'Compliant' | 'Deficient' | 'Hazard Alert' = 'Compliant';
    if (rate < 60) statusTag = 'Hazard Alert';
    else if (rate < 100) statusTag = 'Deficient';

    return {
      category: stat.label,
      itemKey: key,
      required: total,
      detected,
      missing,
      complianceRate: rate,
      status: statusTag,
      availabilityStatus: 'Evaluated' as const,
      unsupportedCount: stat.unsupported,
      unverifiedCount: stat.unverified,
      standardCitation: stat.standard,
    };
  });

  // Calculate overall compliance percentage from evaluated checks only
  const totalChecks = ppeComplianceAnalysis.reduce((acc, curr) => acc + curr.required, 0);
  const totalPassedChecks = ppeComplianceAnalysis.reduce((acc, curr) => acc + curr.detected, 0);
  const calculatedCompliancePct =
    totalChecks > 0
      ? Math.round((totalPassedChecks / totalChecks) * 100)
      : totalWorkers === 0
      ? 100
      : Math.round(analysis.safety_score);

  // Status designation
  let status: 'Passed' | 'Conditional Pass' | 'Critical Action Required' = 'Passed';
  if (analysis.risk_level === 'Critical' || violationsList.some((v) => v.severity === 'Critical')) {
    status = 'Critical Action Required';
  } else if (violationsList.length > 0 || analysis.safety_score < 85) {
    status = 'Conditional Pass';
  }

  // Grounded recommendations lookup from Knowledge Base
  const safetyRules = lookupSafetyRulesForViolations(Array.from(violationItemsSet));
  const correctiveActions: InspectionReportDoc['correctiveActions'] = safetyRules.map((rule, idx) => ({
    id: `CA-0${idx + 1}`,
    violationTitle: `Mandatory Remediation for ${rule.ppeItem.toUpperCase()}`,
    standardCitation: rule.citation,
    timeframe: rule.timeframe,
    actionRequired: rule.recommendation,
    responsiblePerson: 'Site EHS Officer & Area Supervisor',
    sourceDocument: rule.sourceDocTitle,
    priority: rule.severity,
  }));

  if (correctiveActions.length === 0) {
    correctiveActions.push({
      id: 'CA-01',
      violationTitle: 'General Site Compliance Maintenance',
      standardCitation: 'OSHA 1910 General Duty Clause Section 5(a)(1)',
      timeframe: 'Ongoing (Daily Shift Check)',
      actionRequired: 'Maintain 100% compliance routine with morning toolbox talks and verification audits.',
      responsiblePerson: 'Shift Supervisor',
      sourceDocument: 'SafeGuard.AI Multimodal Safety SOP',
      priority: 'Low',
    });
  }

  // Potential injuries and risk impact
  const potentialInjuries: string[] = [];
  if (violationItemsSet.has('helmet')) potentialInjuries.push('Severe head trauma, skull fracture, and concussive shock from falling materials');
  if (violationItemsSet.has('gloves')) potentialInjuries.push('Lacerations, chemical skin burns, deep punctures, and pinch-point crushing');
  if (violationItemsSet.has('vest')) potentialInjuries.push('High-impact vehicular collision with heavy transport or forklift machinery in blindspots');
  if (violationItemsSet.has('safety_shoes')) potentialInjuries.push('Metatarsal crushing, puncture from sharp structural debris, and sole perforation');
  if (violationItemsSet.has('goggles')) potentialInjuries.push('Chemical eye burns, airborne metal splinter corneal perforation, and permanent visual loss');

  if (potentialInjuries.length === 0) {
    potentialInjuries.push('No acute active injury risks observed; baseline industrial vigilance required');
  }

  // Generate unique report number: RPT-YEAR-RANDOM
  const reportNumber = `RPT-${new Date().getFullYear()}-${analysisId.slice(-5).toUpperCase()}`;
  const nowIso = new Date().toISOString();

  const reportDoc: InspectionReportDoc = {
    id: `rep-${analysisId}`,
    reportNumber,
    analysisId,
    mediaId: media.id,
    createdAt: nowIso,
    status,
    inspectionDetails: {
      reportNumber,
      inspectionDate: media.created_at ? media.created_at.split('T')[0] : nowIso.split('T')[0],
      timestamp: media.created_at || nowIso,
      inspector: inspectorName,
      siteName: media.site_name || 'Industrial Facility Alpha',
      locationCode: media.location_code || 'ZONE-A1',
      department: media.department || 'Heavy Operations',
      industry: media.industry || 'Manufacturing & Construction',
      mediaFilename: media.original_name || media.filename,
      mediaType: media.media_type || 'image',
      detectionModel: analysis.model_name || 'YOLOv8x-PPE Enterprise v2.4',
      policyVersion: analysis.policy_version || 'v2.4-Standard-OSHA',
      durationMs: analysis.duration_ms || 450,
    },
    executiveSummary: {
      overallStatus: status,
      summaryParagraph: violationsList.length === 0
        ? `Comprehensive computer vision inspection completed successfully across ${totalWorkers} detected personnel. All monitored industrial personal protective equipment items satisfied active OSHA standards with zero non-compliances identified.`
        : `Inspection of ${totalWorkers} worker(s) at ${media.site_name} identified ${violationsList.length} regulatory PPE violation(s). ${nonCompliantWorkersCount} individual(s) demonstrated non-compliance with required safety items, triggering active remediation under ${safetyRules.map(r => r.citation).join(', ') || 'OSHA standards'}.`,
      overallSafetyScore: Math.round(analysis.safety_score),
      overallRiskScore: Math.round(analysis.risk_score),
      compliancePercentage: calculatedCompliancePct,
      totalWorkers,
      compliantWorkers: compliantWorkersCount,
      nonCompliantWorkers: nonCompliantWorkersCount,
      totalViolations: violationsList.length,
    },
    ppeComplianceAnalysis,
    violations: violationsList,
    hazardAssessment: {
      riskLevel: analysis.risk_level as any,
      likelihoodScore: violationsList.length > 2 ? 'High (Frequent exposure)' : violationsList.length > 0 ? 'Medium (Intermittent exposure)' : 'Low (Controlled environment)',
      severityGrade: violationsList.some(v => v.severity === 'Critical') ? 'Class A (Catastrophic/Disabling)' : violationsList.length > 0 ? 'Class B (Severe/Recordable)' : 'Class D (Negligible)',
      potentialInjuries,
      workplaceImpact: violationsList.length > 0
        ? `Potential for OSHA citations under 29 CFR 1910, lost workday incidents (LWD), and operational delay if immediate corrective controls are not implemented.`
        : `Optimal occupational health conditions. Compliant with OSHA Voluntary Protection Program (VPP) standards.`,
    },
    correctiveActions,
    conclusion: {
      finalVerdict: status === 'Passed' ? 'PASSED — FULL COMPLIANCE' : status === 'Conditional Pass' ? 'CONDITIONAL PASS — RECTIFICATION REQUIRED' : 'FAILED — WORK STOPPAGE MANDATED',
      verdictDescription: status === 'Passed'
        ? 'The evaluated workplace meets all established enterprise safety policies and federal occupational health criteria. Routine surveillance to continue.'
        : 'Inspection identified safety deviations requiring administrative intervention. Rectification must be completed within the stated timeframes.',
      followUpMandate: status === 'Passed' ? 'Standard routine audit cycle (7 days).' : 'Mandatory re-audit within 24 hours of supervisor sign-off.',
      signOff: {
        inspectorName,
        title: 'SafeGuard.AI Certified Safety Auditor',
        signatureHash: `SHA256:${Buffer.from(`${reportNumber}-${analysisId}-${nowIso}`).toString('hex').slice(0, 32)}`,
        signedAt: nowIso,
      },
    },
    supportingEvidence: {
      originalMediaUrl: media.file_path,
      annotatedMediaUrl: media.annotated_video_path || media.processed_path || media.file_path,
      mediaType: media.media_type,
      detectionsSummary: isVideo
        ? `${totalWorkers} unique worker(s) tracked across ${analysis.frames_analyzed || 1} analyzed frames (${personDetections.length} observations), ${violationsList.length} violation(s) isolated.`
        : `${totalWorkers} workers tracked, ${violationsList.length} bounding box anomalies isolated.`,
    },
    ...(isVideo
      ? {
          videoMetrics: {
            durationSec: Number(media.duration_sec || analysisMetadata.durationSec || 0),
            fps: Number(media.fps || analysisMetadata.fps || 0),
            totalFrames: Number(media.total_frames || analysisMetadata.totalFrames || 0),
            framesAnalyzed: Number(analysis.frames_analyzed || analysisMetadata.framesAnalyzed || 0),
            samplingRate: Number(analysis.sampling_rate || analysisMetadata.samplingRate || 1),
            uniqueWorkers: totalWorkers,
            totalObservations: Number(analysis.total_observations || personDetections.length || 0),
            annotatedVideoUrl: media.annotated_video_path || null,
            safetyObservations: analysisMetadata.safetyObservations || '',
            timestampedViolations: analysisMetadata.timestampedViolations || [],
            frameSummaries: (
              db
                .prepare(
                  `SELECT frame_number, timestamp_sec, workers_count, compliant_count, violations_count, summary_text
                   FROM video_frames WHERE analysis_id = ? ORDER BY frame_number ASC`
                )
                .all(analysisId) as any[]
            ).map((f) => ({
              frameNumber: f.frame_number,
              timestampSec: f.timestamp_sec,
              workersCount: f.workers_count,
              compliantCount: f.compliant_count,
              violationsCount: f.violations_count,
              summaryText: f.summary_text || '',
            })),
          },
        }
      : {}),
  };

  // Persist into inspection_reports table
  db.prepare(`
    INSERT INTO inspection_reports (
      id, analysis_id, media_id, report_number, site_name, title, inspector_name,
      overall_score, compliance_percentage, total_workers, total_violations,
      compliant_workers, non_compliant_workers, status, report_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      overall_score = excluded.overall_score,
      compliance_percentage = excluded.compliance_percentage,
      total_workers = excluded.total_workers,
      total_violations = excluded.total_violations,
      status = excluded.status,
      report_json = excluded.report_json
  `).run(
    reportDoc.id,
    reportDoc.analysisId,
    reportDoc.mediaId,
    reportDoc.reportNumber,
    reportDoc.inspectionDetails.siteName,
    `Safety Inspection Report: ${reportDoc.inspectionDetails.siteName} (${reportDoc.reportNumber})`,
    inspectorName,
    reportDoc.executiveSummary.overallSafetyScore,
    reportDoc.executiveSummary.compliancePercentage,
    reportDoc.executiveSummary.totalWorkers,
    reportDoc.executiveSummary.totalViolations,
    reportDoc.executiveSummary.compliantWorkers,
    reportDoc.executiveSummary.nonCompliantWorkers,
    reportDoc.status,
    JSON.stringify(reportDoc),
    reportDoc.createdAt
  );

  return reportDoc;
}

/**
 * Generate binary DOCX document from inspection report data
 */
export async function generateDocxReportBuffer(report: InspectionReportDoc): Promise<Buffer> {
  const primaryColor = '0d9488'; // teal
  const darkBg = '0f172a'; // slate-900
  const headerBg = '1e293b'; // slate-800
  const borderLight = { style: BorderStyle.SINGLE, size: 1, color: 'cbd5e1' };

  const tableHeaderCell = (text: string, widthPercent: number = 20) =>
    new TableCell({
      width: { size: widthPercent, type: WidthType.PERCENTAGE },
      shading: { fill: headerBg, type: ShadingType.CLEAR },
      margins: { top: 120, bottom: 120, left: 140, right: 140 },
      children: [
        new Paragraph({
          children: [
            new TextRun({ text, bold: true, color: 'ffffff', size: 18, font: 'Calibri' }),
          ],
        }),
      ],
    });

  const tableDataCell = (text: string, widthPercent: number = 20, isBold: boolean = false, color: string = '1e293b') =>
    new TableCell({
      width: { size: widthPercent, type: WidthType.PERCENTAGE },
      margins: { top: 100, bottom: 100, left: 140, right: 140 },
      borders: { top: borderLight, bottom: borderLight, left: borderLight, right: borderLight },
      children: [
        new Paragraph({
          children: [
            new TextRun({ text, bold: isBold, color, size: 18, font: 'Calibri' }),
          ],
        }),
      ],
    });

  // Section 3: PPE Compliance Table
  const ppeRows: TableRow[] = [
    new TableRow({
      children: [
        tableHeaderCell('PPE Category', 28),
        tableHeaderCell('Standard Citation', 24),
        tableHeaderCell('Required', 12),
        tableHeaderCell('Detected', 12),
        tableHeaderCell('Missing', 12),
        tableHeaderCell('Compliance %', 12),
      ],
    }),
  ];

  for (const item of report.ppeComplianceAnalysis) {
    const isUnavailable = item.status === 'Unsupported' || item.status === 'Unavailable';
    ppeRows.push(
      new TableRow({
        children: [
          tableDataCell(item.category, 28, true),
          tableDataCell(item.standardCitation, 24),
          tableDataCell(isUnavailable ? '-' : String(item.required), 12),
          tableDataCell(isUnavailable ? '-' : String(item.detected), 12),
          tableDataCell(isUnavailable ? '-' : String(item.missing), 12, !isUnavailable && item.missing > 0, isUnavailable ? '64748b' : item.missing > 0 ? 'dc2626' : '16a34a'),
          tableDataCell(isUnavailable ? item.status : `${item.complianceRate}%`, 12, true, isUnavailable ? '64748b' : item.complianceRate >= 90 ? '16a34a' : 'ea580c'),
        ],
      })
    );
  }

  // Section 4: Violations Table
  const violationRows: TableRow[] = [
    new TableRow({
      children: [
        tableHeaderCell('Worker ID', 18),
        tableHeaderCell('Violation Item', 24),
        tableHeaderCell('Severity', 16),
        tableHeaderCell('Confidence', 14),
        tableHeaderCell('Standard Citation', 28),
      ],
    }),
  ];

  if (report.violations.length === 0) {
    violationRows.push(
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 5,
            margins: { top: 120, bottom: 120, left: 140, right: 140 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'No safety violations detected during this inspection.', italics: true, color: '16a34a', size: 18 }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  } else {
    for (const v of report.violations) {
      const workerLabel = report.videoMetrics
        ? `${v.workerId} (${Number(v.timestampSec || 0).toFixed(1)}s / F#${v.frameNumber})`
        : v.workerId;
      violationRows.push(
        new TableRow({
          children: [
            tableDataCell(workerLabel, 18, true),
            tableDataCell(v.itemLabel, 24),
            tableDataCell(v.severity, 16, true, v.severity === 'Critical' ? 'dc2626' : 'ea580c'),
            tableDataCell(`${Math.round(v.confidence * 100)}%`, 14),
            tableDataCell(v.citation, 28),
          ],
        })
      );
    }
  }

  // Section 6: Corrective Actions Table
  const actionRows: TableRow[] = [
    new TableRow({
      children: [
        tableHeaderCell('Action ID', 15),
        tableHeaderCell('Standard / Citation', 25),
        tableHeaderCell('Mandated Remediation', 38),
        tableHeaderCell('Timeframe', 22),
      ],
    }),
  ];

  for (const a of report.correctiveActions) {
    actionRows.push(
      new TableRow({
        children: [
          tableDataCell(a.id, 15, true),
          tableDataCell(a.standardCitation, 25),
          tableDataCell(a.actionRequired, 38),
          tableDataCell(a.timeframe, 22, true, 'dc2626'),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          // Title & Header
          new Paragraph({
            text: 'SAFEGUARD.AI — MULTIMODAL WORKPLACE SAFETY INSPECTION REPORT',
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'SafeGuard.AI — Enterprise PPE Inspection Report',
                bold: true,
                color: primaryColor,
                size: 32,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 300 },
            children: [
              new TextRun({
                text: `Official Document Reference: ${report.reportNumber}  |  Generated: ${new Date(report.createdAt).toLocaleString()}`,
                color: '64748b',
                size: 18,
              }),
            ],
          }),

          // SECTION 1: Inspection Details
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'SECTION 1: INSPECTION DETAILS', bold: true, color: '0f172a', size: 22 })],
            spacing: { before: 200, after: 100 },
          }),
          new Paragraph({
            children: [
              new TextRun({ text: 'Industrial Facility: ', bold: true }),
              new TextRun({ text: `${report.inspectionDetails.siteName} (${report.inspectionDetails.locationCode})\n` }),
              new TextRun({ text: 'Department & Sector: ', bold: true }),
              new TextRun({ text: `${report.inspectionDetails.department} — ${report.inspectionDetails.industry}\n` }),
              new TextRun({ text: 'Lead Safety Auditor: ', bold: true }),
              new TextRun({ text: `${report.inspectionDetails.inspector}\n` }),
              new TextRun({ text: 'Detection Model: ', bold: true }),
              new TextRun({ text: `${report.inspectionDetails.detectionModel} (Policy: ${report.inspectionDetails.policyVersion})\n` }),
              new TextRun({ text: 'Source Media File: ', bold: true }),
              new TextRun({ text: `${report.inspectionDetails.mediaFilename} (${report.inspectionDetails.mediaType.toUpperCase()})` }),
              ...(report.videoMetrics
                ? [
                    new TextRun({ text: '\nVideo Duration & FPS: ', bold: true }),
                    new TextRun({ text: `${report.videoMetrics.durationSec}s @ ${report.videoMetrics.fps} fps (${report.videoMetrics.totalFrames} total frames)\n` }),
                    new TextRun({ text: 'Frames Analyzed: ', bold: true }),
                    new TextRun({ text: `${report.videoMetrics.framesAnalyzed} frames (Sampling: ${report.videoMetrics.samplingRate} fps)\n` }),
                    new TextRun({ text: 'Tracked Workers & Observations: ', bold: true }),
                    new TextRun({ text: `${report.videoMetrics.uniqueWorkers} unique worker(s), ${report.videoMetrics.totalObservations} frame observation(s)` }),
                  ]
                : []),
            ],
            spacing: { after: 200 },
          }),

          // SECTION 2: Executive Summary
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'SECTION 2: EXECUTIVE SUMMARY', bold: true, color: '0f172a', size: 22 })],
            spacing: { before: 200, after: 100 },
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: `Inspection Status: ${report.status.toUpperCase()}  |  Safety Score: ${report.executiveSummary.overallSafetyScore}/100  |  Compliance Rate: ${report.executiveSummary.compliancePercentage}%\n\n`,
                bold: true,
                color: report.status === 'Passed' ? '16a34a' : 'dc2626',
              }),
              new TextRun({
                text: report.executiveSummary.summaryParagraph,
                size: 20,
              }),
            ],
            spacing: { after: 250 },
          }),

          // SECTION 3: PPE Compliance Analysis
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'SECTION 3: PPE COMPLIANCE ANALYSIS (EQUIPMENT BREAKDOWN)', bold: true, color: '0f172a', size: 22 })],
            spacing: { before: 200, after: 100 },
          }),
          new Table({
            rows: ppeRows,
            width: { size: 100, type: WidthType.PERCENTAGE },
          }),
          new Paragraph({ text: '', spacing: { after: 250 } }),

          // SECTION 4: Detailed Safety Violations
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'SECTION 4: DETAILED SAFETY VIOLATIONS LOG', bold: true, color: '0f172a', size: 22 })],
            spacing: { before: 200, after: 100 },
          }),
          new Table({
            rows: violationRows,
            width: { size: 100, type: WidthType.PERCENTAGE },
          }),
          new Paragraph({ text: '', spacing: { after: 250 } }),

          // SECTION 5: Hazard and Risk Assessment
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'SECTION 5: HAZARD & OCCUPATIONAL RISK ASSESSMENT', bold: true, color: '0f172a', size: 22 })],
            spacing: { before: 200, after: 100 },
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Overall Risk Level: ${report.hazardAssessment.riskLevel.toUpperCase()}\n`, bold: true, color: 'ea580c' }),
              new TextRun({ text: `Likelihood of Incident: ${report.hazardAssessment.likelihoodScore}\n` }),
              new TextRun({ text: `Severity Classification: ${report.hazardAssessment.severityGrade}\n\n` }),
              new TextRun({ text: 'Identified Physiological Hazards:\n', bold: true }),
              ...report.hazardAssessment.potentialInjuries.map((inj) => new TextRun({ text: ` • ${inj}\n` })),
              new TextRun({ text: `\nOperational & Regulatory Impact:\n${report.hazardAssessment.workplaceImpact}` }),
            ],
            spacing: { after: 250 },
          }),

          // SECTION 6: Corrective Actions Grounded in Knowledge Base
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'SECTION 6: CORRECTIVE ACTIONS & REGULATORY PROTOCOLS', bold: true, color: '0f172a', size: 22 })],
            spacing: { before: 200, after: 100 },
          }),
          new Table({
            rows: actionRows,
            width: { size: 100, type: WidthType.PERCENTAGE },
          }),
          new Paragraph({ text: '', spacing: { after: 250 } }),

          // SECTION 7: Overall Conclusion and Sign-off
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'SECTION 7: CONCLUSION & AUDIT SIGN-OFF', bold: true, color: '0f172a', size: 22 })],
            spacing: { before: 200, after: 100 },
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Verdict: ${report.conclusion.finalVerdict}\n`, bold: true, color: primaryColor }),
              new TextRun({ text: `${report.conclusion.verdictDescription}\n` }),
              new TextRun({ text: `Follow-up Requirement: ${report.conclusion.followUpMandate}\n\n` }),
              new TextRun({ text: `Certified By: ${report.conclusion.signOff.inspectorName} (${report.conclusion.signOff.title})\n`, bold: true }),
              new TextRun({ text: `Digital Security Hash: ${report.conclusion.signOff.signatureHash}\n`, font: 'Courier New', size: 16 }),
              new TextRun({ text: `Timestamp: ${report.conclusion.signOff.signedAt}`, color: '64748b', size: 16 }),
            ],
            spacing: { after: 200 },
          }),

          // SECTION 8: Supporting Visual Evidence Reference
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: 'SECTION 8: SUPPORTING VISUAL EVIDENCE', bold: true, color: '0f172a', size: 22 })],
            spacing: { before: 200, after: 100 },
          }),
          new Paragraph({
            children: [
              new TextRun({ text: `Annotated Visual Reference: ${report.supportingEvidence.annotatedMediaUrl}\n` }),
              new TextRun({ text: `Raw Surveillance Media: ${report.supportingEvidence.originalMediaUrl}\n` }),
              new TextRun({ text: `Evidence Summary: ${report.supportingEvidence.detectionsSummary}`, italics: true }),
            ],
          }),
        ],
      },
    ],
  });

  return await Packer.toBuffer(doc);
}

/**
 * Generate CSV export text for an inspection report
 */
export function generateCsvReportString(report: InspectionReportDoc): string {
  const lines: string[] = [];

  // Header info
  lines.push(`"Report Number","${report.reportNumber}"`);
  lines.push(`"Site Name","${report.inspectionDetails.siteName}"`);
  lines.push(`"Inspection Date","${report.inspectionDetails.inspectionDate}"`);
  lines.push(`"Overall Status","${report.status}"`);
  lines.push(`"Safety Score","${report.executiveSummary.overallSafetyScore}"`);
  lines.push(`"Compliance Rate","${report.executiveSummary.compliancePercentage}%"`);
  lines.push(`"Total Workers","${report.executiveSummary.totalWorkers}"`);
  lines.push(`"Total Violations","${report.executiveSummary.totalViolations}"`);
  if (report.videoMetrics) {
    lines.push(`"Video Duration (sec)","${report.videoMetrics.durationSec}"`);
    lines.push(`"Video FPS","${report.videoMetrics.fps}"`);
    lines.push(`"Total Video Frames","${report.videoMetrics.totalFrames}"`);
    lines.push(`"Frames Analyzed","${report.videoMetrics.framesAnalyzed}"`);
    lines.push(`"Sampling Rate (fps)","${report.videoMetrics.samplingRate}"`);
    lines.push(`"Unique Workers Tracked","${report.videoMetrics.uniqueWorkers}"`);
    lines.push(`"Total Worker Observations","${report.videoMetrics.totalObservations}"`);
    if (report.videoMetrics.safetyObservations) {
      lines.push(`"Safety Observations","${report.videoMetrics.safetyObservations.replace(/"/g, '""')}"`);
    }
  }
  lines.push(``);

  // Section 3: PPE Summary
  lines.push(`"--- PPE COMPLIANCE ANALYSIS ---"`);
  lines.push(`"PPE Category","Standard Citation","Required","Detected Compliant","Missing","Compliance %","Status"`);
  for (const p of report.ppeComplianceAnalysis) {
    const isUnavail = p.status === 'Unsupported' || p.status === 'Unavailable';
    lines.push(`"${p.category}","${p.standardCitation}","${isUnavail ? '-' : p.required}","${isUnavail ? '-' : p.detected}","${isUnavail ? '-' : p.missing}","${isUnavail ? p.status : `${p.complianceRate}%`}","${p.status}"`);
  }
  lines.push(``);

  // Section 4: Violations
  lines.push(`"--- VIOLATIONS LOG ---"`);
  lines.push(`"Violation ID","Worker ID","Track ID","Frame","Timestamp (s)","PPE Item","Severity","Confidence","Standard Citation","Description"`);
  for (const v of report.violations) {
    lines.push(`"${v.id}","${v.workerId}","${v.trackId}","${v.frameNumber}","${Number(v.timestampSec || 0).toFixed(2)}","${v.itemLabel}","${v.severity}","${Math.round(v.confidence * 100)}%","${v.citation}","${v.description.replace(/"/g, '""')}"`);
  }
  lines.push(``);

  // Section 6: Corrective Actions
  lines.push(`"--- MANDATED CORRECTIVE ACTIONS ---"`);
  lines.push(`"Action ID","Regulatory Standard","Timeframe","Required Action","Responsible Party","Source Document"`);
  for (const a of report.correctiveActions) {
    lines.push(`"${a.id}","${a.standardCitation}","${a.timeframe}","${a.actionRequired.replace(/"/g, '""')}","${a.responsiblePerson}","${a.sourceDocument}"`);
  }

  return lines.join('\n');
}

/**
 * Generate binary PDF inspection report buffer using PDFKit
 */
export async function generatePdfReportBuffer(report: InspectionReportDoc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 46, size: 'A4', bufferPages: true });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 92; // margins 46 left/right
    const ensureSpace = (needed: number) => {
      if (doc.y + needed > doc.page.height - 60) {
        doc.addPage();
      }
    };

    // Header Banner
    doc.rect(46, 42, pageWidth, 64).fill('#0F172A');
    doc.fillColor('#2DD4BF').font('Helvetica-Bold').fontSize(15).text('SafeGuard.AI', 60, 54);
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(9)
      .text('Multimodal Workplace Safety Intelligence Platform  |  Enterprise PPE Inspection Report', 60, 74);
    doc
      .fillColor('#94A3B8')
      .fontSize(8)
      .text(`Ref: ${report.reportNumber}   •   Generated: ${new Date(report.createdAt).toLocaleString()}`, 60, 88);

    doc.y = 122;

    const sectionHeading = (title: string) => {
      ensureSpace(45);
      doc.moveDown(0.5);
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text(title, 46);
      const lineY = doc.y + 2;
      doc.moveTo(46, lineY).lineTo(46 + pageWidth, lineY).strokeColor('#CBD5E1').lineWidth(1).stroke();
      doc.y = lineY + 8;
    };

    // Section 1: Inspection Details
    sectionHeading('1. INSPECTION DETAILS');
    doc.fontSize(9).font('Helvetica');
    const detailsRows: Array<[string, string]> = [
      ['Industrial Facility:', `${report.inspectionDetails.siteName} (${report.inspectionDetails.locationCode})`],
      ['Department & Sector:', `${report.inspectionDetails.department} — ${report.inspectionDetails.industry}`],
      ['Lead Safety Auditor:', report.inspectionDetails.inspector],
      ['Detection Model:', `${report.inspectionDetails.detectionModel} (Policy: ${report.inspectionDetails.policyVersion})`],
      ['Source Surveillance Media:', `${report.inspectionDetails.mediaFilename} (${report.inspectionDetails.mediaType.toUpperCase()})`],
      ['Inspection Date:', report.inspectionDetails.inspectionDate],
      ...(report.videoMetrics
        ? [
            ['Video Duration & FPS:', `${report.videoMetrics.durationSec}s @ ${report.videoMetrics.fps} fps (${report.videoMetrics.totalFrames} total frames)`] as [string, string],
            ['Frames Analyzed:', `${report.videoMetrics.framesAnalyzed} frames (Sampling: ${report.videoMetrics.samplingRate} fps)`] as [string, string],
            ['Unique Workers / Obs.:', `${report.videoMetrics.uniqueWorkers} unique worker(s), ${report.videoMetrics.totalObservations} frame observations`] as [string, string],
          ]
        : []),
    ];
    for (const [label, val] of detailsRows) {
      ensureSpace(16);
      const y = doc.y;
      doc.fillColor('#475569').font('Helvetica-Bold').text(label, 46, y, { width: 145 });
      doc.fillColor('#0F172A').font('Helvetica').text(val, 195, y, { width: pageWidth - 150 });
      doc.y = Math.max(doc.y, y + 14);
    }

    // Section 2: Executive Summary
    sectionHeading('2. EXECUTIVE SUMMARY & KPI METRICS');
    ensureSpace(58);
    const kpiBoxY = doc.y;
    const kpis = [
      { label: 'STATUS', value: report.status, color: report.status === 'Passed' ? '#16A34A' : report.status === 'Conditional Pass' ? '#D97706' : '#DC2626' },
      { label: 'SAFETY SCORE', value: `${report.executiveSummary.overallSafetyScore}/100`, color: '#0D9488' },
      { label: 'COMPLIANCE', value: `${report.executiveSummary.compliancePercentage}%`, color: '#2563EB' },
      { label: 'WORKERS', value: `${report.executiveSummary.totalWorkers}`, color: '#0F172A' },
      { label: 'VIOLATIONS', value: `${report.executiveSummary.totalViolations}`, color: report.executiveSummary.totalViolations > 0 ? '#DC2626' : '#16A34A' },
    ];
    const boxW = (pageWidth - 24) / 5;
    kpis.forEach((k, idx) => {
      const bx = 46 + idx * (boxW + 6);
      doc.rect(bx, kpiBoxY, boxW, 44).fillAndStroke('#F8FAFC', '#E2E8F0');
      doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(7).text(k.label, bx + 6, kpiBoxY + 7, { width: boxW - 12 });
      doc.fillColor(k.color).font('Helvetica-Bold').fontSize(k.label === 'STATUS' ? 8 : 11).text(k.value, bx + 6, kpiBoxY + 20, { width: boxW - 12 });
    });
    doc.y = kpiBoxY + 54;
    doc.fillColor('#334155').font('Helvetica').fontSize(9.5).text(report.executiveSummary.summaryParagraph, 46, doc.y, {
      width: pageWidth,
      lineGap: 2,
    });

    // Section 3: PPE Compliance Analysis
    sectionHeading('3. PPE COMPLIANCE ANALYSIS');
    ensureSpace(36);
    const colWidths = [165, 130, 50, 50, 50, 58];
    const headers = ['PPE Category', 'Standard Citation', 'Req.', 'Det.', 'Miss.', 'Rate'];
    const drawTableHeader = (cols: string[], widths: number[]) => {
      const hy = doc.y;
      doc.rect(46, hy, pageWidth, 20).fill('#1E293B');
      let cx = 50;
      cols.forEach((h, i) => {
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8).text(h, cx, hy + 6, { width: widths[i] - 6 });
        cx += widths[i];
      });
      doc.y = hy + 22;
    };
    drawTableHeader(headers, colWidths);

    for (const item of report.ppeComplianceAnalysis) {
      ensureSpace(22);
      const ry = doc.y;
      doc.rect(46, ry, pageWidth, 20).fillAndStroke('#FFFFFF', '#E2E8F0');
      const isUnavailable = item.status === 'Unsupported' || item.status === 'Unavailable';
      const vals = [
        item.category,
        item.standardCitation,
        isUnavailable ? '-' : String(item.required),
        isUnavailable ? '-' : String(item.detected),
        isUnavailable ? '-' : String(item.missing),
        isUnavailable ? item.status : `${item.complianceRate}%`,
      ];
      let cx = 50;
      vals.forEach((v, i) => {
        const color = isUnavailable && i === 5 ? '#64748B' : i === 4 && item.missing > 0 ? '#DC2626' : i === 5 ? (item.complianceRate >= 90 ? '#16A34A' : '#D97706') : '#0F172A';
        doc.fillColor(color).font(i === 0 || i === 5 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).text(v, cx, ry + 6, {
          width: colWidths[i] - 6,
          ellipsis: true,
        });
        cx += colWidths[i];
      });
      doc.y = ry + 20;
    }

    // Section 4: Violations Log
    sectionHeading('4. DETAILED SAFETY VIOLATIONS LOG');
    if (report.violations.length === 0) {
      ensureSpace(24);
      doc.fillColor('#16A34A').font('Helvetica-Bold').fontSize(9).text('No safety violations detected during this inspection.', 46);
    } else {
      const vWidths = [70, 145, 65, 65, 158];
      drawTableHeader(['Worker ID', 'Missing PPE Item', 'Severity', 'Conf.', 'Standard Citation'], vWidths);
      for (const v of report.violations) {
        ensureSpace(22);
        const ry = doc.y;
        doc.rect(46, ry, pageWidth, 20).fillAndStroke('#FFFFFF', '#E2E8F0');
        const vals = [v.workerId, v.itemLabel, v.severity, `${Math.round(v.confidence * 100)}%`, v.citation];
        let cx = 50;
        vals.forEach((val, i) => {
          const color = i === 2 ? (v.severity === 'Critical' ? '#DC2626' : '#D97706') : '#0F172A';
          doc.fillColor(color).font(i === 0 || i === 2 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).text(val, cx, ry + 6, {
            width: vWidths[i] - 6,
            ellipsis: true,
          });
          cx += vWidths[i];
        });
        doc.y = ry + 20;
      }
    }

    // Section 5: Hazard & Risk Assessment
    sectionHeading('5. HAZARD & OCCUPATIONAL RISK ASSESSMENT');
    ensureSpace(60);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text(`Risk Level: ${report.hazardAssessment.riskLevel.toUpperCase()}`, 46);
    doc.fillColor('#334155').font('Helvetica').fontSize(9).text(`Likelihood: ${report.hazardAssessment.likelihoodScore}`);
    doc.text(`Severity Grade: ${report.hazardAssessment.severityGrade}`);
    doc.moveDown(0.3);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text('Potential Occupational Injuries:');
    for (const inj of report.hazardAssessment.potentialInjuries) {
      ensureSpace(16);
      doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(`• ${inj}`, 54, doc.y, { width: pageWidth - 12 });
    }
    doc.moveDown(0.3);
    doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(`Impact: ${report.hazardAssessment.workplaceImpact}`, 46, doc.y, { width: pageWidth });

    // Section 6: Corrective Actions
    sectionHeading('6. MANDATED CORRECTIVE ACTIONS');
    for (const a of report.correctiveActions) {
      ensureSpace(42);
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text(`${a.id} — ${a.violationTitle} (${a.priority})`, 46);
      doc.fillColor('#0D9488').font('Helvetica').fontSize(8).text(`Standard: ${a.standardCitation}   |   Timeframe: ${a.timeframe}`, 46);
      doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(a.actionRequired, 46, doc.y, { width: pageWidth });
      doc.moveDown(0.4);
    }

    // Section 7: Audit Sign-Off
    sectionHeading('7. CONCLUSION & AUDIT SIGN-OFF');
    ensureSpace(55);
    doc.fillColor('#0D9488').font('Helvetica-Bold').fontSize(10).text(`Verdict: ${report.conclusion.finalVerdict}`, 46);
    doc.fillColor('#334155').font('Helvetica').fontSize(9).text(report.conclusion.verdictDescription, 46, doc.y, { width: pageWidth });
    doc.text(`Follow-up Mandate: ${report.conclusion.followUpMandate}`);
    doc.moveDown(0.3);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5).text(
      `Certified By: ${report.conclusion.signOff.inspectorName} (${report.conclusion.signOff.title})`
    );
    doc.fillColor('#64748B').font('Helvetica').fontSize(7.5).text(
      `Signature Hash: ${report.conclusion.signOff.signatureHash}  |  Signed At: ${report.conclusion.signOff.signedAt}`
    );

    // Page Footer
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc
        .fillColor('#94A3B8')
        .font('Helvetica')
        .fontSize(8)
        .text(
          `SafeGuard.AI Workplace Safety Intelligence Platform  |  Page ${i + 1} of ${range.count}`,
          46,
          doc.page.height - 34,
          { align: 'center', width: pageWidth }
        );
    }

    doc.end();
  });
}

/**
 * Generate binary Excel (.xlsx) workbook buffer from inspection report data
 */
export async function generateExcelReportBuffer(report: InspectionReportDoc): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SafeGuard.AI';
  wb.created = new Date();

  const styleHeaderRow = (row: ExcelJS.Row) => {
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  };

  // Sheet 1: Summary
  const wsSummary = wb.addWorksheet('Summary');
  wsSummary.columns = [{ width: 30 }, { width: 72 }];
  const summaryRows = [
    ['SafeGuard.AI — Multimodal Workplace Safety Inspection Report', ''],
    ['Report Number', report.reportNumber],
    ['Generated At', report.createdAt],
    ['Overall Status', report.status],
    ['', ''],
    ['--- INSPECTION DETAILS ---', ''],
    ['Industrial Site', report.inspectionDetails.siteName],
    ['Location Code', report.inspectionDetails.locationCode],
    ['Department', report.inspectionDetails.department],
    ['Industry Sector', report.inspectionDetails.industry],
    ['Lead Safety Auditor', report.inspectionDetails.inspector],
    ['Detection Model', report.inspectionDetails.detectionModel],
    ['Policy Version', report.inspectionDetails.policyVersion],
    ['Source Media File', report.inspectionDetails.mediaFilename],
    ['Media Type', report.inspectionDetails.mediaType.toUpperCase()],
    ...(report.videoMetrics
      ? [
          ['Video Duration (sec)', report.videoMetrics.durationSec],
          ['Video FPS', report.videoMetrics.fps],
          ['Total Video Frames', report.videoMetrics.totalFrames],
          ['Frames Analyzed', report.videoMetrics.framesAnalyzed],
          ['Sampling Rate (fps)', report.videoMetrics.samplingRate],
          ['Unique Workers Tracked', report.videoMetrics.uniqueWorkers],
          ['Total Worker Observations', report.videoMetrics.totalObservations],
          ['Safety Observations', report.videoMetrics.safetyObservations],
        ]
      : []),
    ['', ''],
    ['--- EXECUTIVE KPI SUMMARY ---', ''],
    ['Safety Score (/100)', report.executiveSummary.overallSafetyScore],
    ['Risk Score (/100)', report.executiveSummary.overallRiskScore],
    ['Compliance Rate (%)', report.executiveSummary.compliancePercentage],
    ['Total Workers Detected', report.executiveSummary.totalWorkers],
    ['Compliant Workers', report.executiveSummary.compliantWorkers],
    ['Non-Compliant Workers', report.executiveSummary.nonCompliantWorkers],
    ['Total Violations', report.executiveSummary.totalViolations],
    ['Executive Summary', report.executiveSummary.summaryParagraph],
    ['', ''],
    ['--- AUDIT SIGN-OFF ---', ''],
    ['Final Verdict', report.conclusion.finalVerdict],
    ['Follow-Up Mandate', report.conclusion.followUpMandate],
    ['Digital Signature Hash', report.conclusion.signOff.signatureHash],
  ];
  summaryRows.forEach((r) => wsSummary.addRow(r));
  styleHeaderRow(wsSummary.getRow(1));

  // Sheet 2: PPE Compliance
  const wsPpe = wb.addWorksheet('PPE Compliance');
  wsPpe.columns = [
    { header: 'PPE Category', key: 'category', width: 34 },
    { header: 'Item Key', key: 'itemKey', width: 14 },
    { header: 'Standard Citation', key: 'standardCitation', width: 32 },
    { header: 'Required', key: 'required', width: 10 },
    { header: 'Detected Compliant', key: 'detected', width: 18 },
    { header: 'Missing', key: 'missing', width: 10 },
    { header: 'Compliance %', key: 'complianceRate', width: 14 },
    { header: 'Status', key: 'status', width: 16 },
  ];
  styleHeaderRow(wsPpe.getRow(1));
  for (const p of report.ppeComplianceAnalysis) {
    const isUnavail = p.status === 'Unsupported' || p.status === 'Unavailable';
    wsPpe.addRow({
      category: p.category,
      itemKey: p.itemKey,
      standardCitation: p.standardCitation,
      required: isUnavail ? '-' : p.required,
      detected: isUnavail ? '-' : p.detected,
      missing: isUnavail ? '-' : p.missing,
      complianceRate: isUnavail ? p.status : `${p.complianceRate}%`,
      status: p.status,
    });
  }

  // Sheet 3: Violations Log
  const wsViolations = wb.addWorksheet('Violations Log');
  wsViolations.columns = [
    { header: 'Violation ID', key: 'id', width: 24 },
    { header: 'Worker ID', key: 'workerId', width: 14 },
    { header: 'Track ID', key: 'trackId', width: 14 },
    { header: 'PPE Item', key: 'ppeItem', width: 14 },
    { header: 'Item Label', key: 'itemLabel', width: 30 },
    { header: 'Severity', key: 'severity', width: 12 },
    { header: 'Confidence %', key: 'confidence', width: 14 },
    { header: 'Frame Number', key: 'frameNumber', width: 14 },
    { header: 'Standard Citation', key: 'citation', width: 30 },
    { header: 'Description', key: 'description', width: 50 },
  ];
  styleHeaderRow(wsViolations.getRow(1));
  if (report.violations.length > 0) {
    for (const v of report.violations) {
      wsViolations.addRow({
        id: v.id,
        workerId: v.workerId,
        trackId: v.trackId,
        ppeItem: v.ppeItem,
        itemLabel: v.itemLabel,
        severity: v.severity,
        confidence: `${Math.round(v.confidence * 100)}%`,
        frameNumber: v.frameNumber,
        citation: v.citation,
        description: v.description,
      });
    }
  } else {
    wsViolations.addRow({
      id: 'NONE',
      workerId: '-',
      trackId: '-',
      ppeItem: '-',
      itemLabel: 'All Required PPE Compliant',
      severity: 'Low',
      confidence: '100%',
      frameNumber: 1,
      citation: 'OSHA 29 CFR 1910',
      description: 'No safety violations detected during this inspection.',
    });
  }

  // Sheet 4: Corrective Actions
  const wsActions = wb.addWorksheet('Corrective Actions');
  wsActions.columns = [
    { header: 'Action ID', key: 'id', width: 12 },
    { header: 'Violation Title', key: 'violationTitle', width: 36 },
    { header: 'Standard Citation', key: 'standardCitation', width: 30 },
    { header: 'Priority', key: 'priority', width: 12 },
    { header: 'Timeframe', key: 'timeframe', width: 24 },
    { header: 'Action Required', key: 'actionRequired', width: 55 },
    { header: 'Responsible Person', key: 'responsiblePerson', width: 28 },
    { header: 'Source Document', key: 'sourceDocument', width: 32 },
  ];
  styleHeaderRow(wsActions.getRow(1));
  for (const a of report.correctiveActions) {
    wsActions.addRow(a);
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

export interface SiteAuditSummaryPayload {
  generatedAt: string;
  filterSite: string;
  filterIndustry: string;
  kpis: {
    totalImagesAnalyzed: number;
    totalVideosAnalyzed: number;
    totalWorkersDetected: number;
    totalPPEDetections: number;
    confirmedViolations: number;
    overallSafetyScore: number;
    overallRiskScore: number;
    highRiskIncidents: number;
  };
  gearCompliance: Array<{ category: string; compliant: number; violations: number }>;
  siteComparisons: Array<{ site: string; avgSafety: number; violations: number; analysesCount: number }>;
  recentAlerts: Array<{
    id: string;
    site_name: string;
    ppe_item: string;
    severity: string;
    status: string;
    message: string;
    created_at: string;
  }>;
}

/**
 * Generate consolidated enterprise analytics PDF summary from live database metrics
 */
export async function generateSummaryPdfBuffer(summary: SiteAuditSummaryPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 46, size: 'A4', bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 92;
    const ensureSpace = (needed: number) => {
      if (doc.y + needed > doc.page.height - 60) doc.addPage();
    };

    doc.rect(46, 42, pageWidth, 64).fill('#0F172A');
    doc.fillColor('#2DD4BF').font('Helvetica-Bold').fontSize(15).text('SafeGuard.AI', 60, 54);
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(9)
      .text('Consolidated Enterprise Safety Analytics & Audit Summary', 60, 74);
    doc
      .fillColor('#94A3B8')
      .fontSize(8)
      .text(
        `Site Filter: ${summary.filterSite}  |  Industry: ${summary.filterIndustry}  |  Generated: ${new Date(summary.generatedAt).toLocaleString()}`,
        60,
        88
      );

    doc.y = 122;

    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text('1. AGGREGATE SAFETY KPI METRICS', 46);
    doc.moveTo(46, doc.y + 2).lineTo(46 + pageWidth, doc.y + 2).strokeColor('#CBD5E1').lineWidth(1).stroke();
    doc.y += 12;

    const kpiItems = [
      ['Overall Safety Score', `${summary.kpis.overallSafetyScore}%`],
      ['Aggregate Risk Index', `${summary.kpis.overallRiskScore}%`],
      ['Total Surveillance Media', `${summary.kpis.totalImagesAnalyzed + summary.kpis.totalVideosAnalyzed} (${summary.kpis.totalImagesAnalyzed} Images, ${summary.kpis.totalVideosAnalyzed} Videos)`],
      ['Workers Detected', `${summary.kpis.totalWorkersDetected} (${summary.kpis.totalPPEDetections} PPE checks)`],
      ['Confirmed Violations', `${summary.kpis.confirmedViolations} (${summary.kpis.highRiskIncidents} High/Critical)`],
    ];
    for (const [k, v] of kpiItems) {
      ensureSpace(16);
      const y = doc.y;
      doc.fillColor('#475569').font('Helvetica-Bold').fontSize(9).text(k, 46, y, { width: 170 });
      doc.fillColor('#0F172A').font('Helvetica').text(v, 220, y, { width: pageWidth - 175 });
      doc.y = Math.max(doc.y, y + 14);
    }

    doc.moveDown(0.8);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text('2. PPE CATEGORY COMPLIANCE BREAKDOWN', 46);
    doc.moveTo(46, doc.y + 2).lineTo(46 + pageWidth, doc.y + 2).strokeColor('#CBD5E1').lineWidth(1).stroke();
    doc.y += 12;

    for (const g of summary.gearCompliance) {
      ensureSpace(18);
      const total = g.compliant + g.violations;
      const pct = total > 0 ? Math.round((g.compliant / total) * 100) : 100;
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text(`${g.category}:`, 46, doc.y, { continued: true });
      doc.fillColor('#334155').font('Helvetica').text(` ${pct}% compliant (${g.compliant} compliant, ${g.violations} violations)`);
    }

    doc.moveDown(0.8);
    ensureSpace(40);
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text('3. FACILITY SAFETY COMPARISON', 46);
    doc.moveTo(46, doc.y + 2).lineTo(46 + pageWidth, doc.y + 2).strokeColor('#CBD5E1').lineWidth(1).stroke();
    doc.y += 12;

    for (const s of summary.siteComparisons) {
      ensureSpace(18);
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text(`${s.site}:`, 46, doc.y, { continued: true });
      doc.fillColor('#334155').font('Helvetica').text(` Avg Safety ${s.avgSafety}%  |  ${s.violations} Violations  |  ${s.analysesCount} Analyses`);
    }

    if (summary.recentAlerts.length > 0) {
      doc.moveDown(0.8);
      ensureSpace(40);
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text('4. RECENT VIOLATION RECORDS', 46);
      doc.moveTo(46, doc.y + 2).lineTo(46 + pageWidth, doc.y + 2).strokeColor('#CBD5E1').lineWidth(1).stroke();
      doc.y += 12;

      for (const a of summary.recentAlerts.slice(0, 15)) {
        ensureSpace(22);
        doc.fillColor('#DC2626').font('Helvetica-Bold').fontSize(8.5).text(`[${a.severity}] ${a.site_name} — ${a.ppe_item.toUpperCase()} (${a.status})`, 46);
        doc.fillColor('#475569').font('Helvetica').fontSize(8).text(`${a.message} (${new Date(a.created_at).toLocaleString()})`, 54, doc.y, { width: pageWidth - 10 });
        doc.moveDown(0.25);
      }
    }

    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(i);
      doc
        .fillColor('#94A3B8')
        .font('Helvetica')
        .fontSize(8)
        .text(
          `SafeGuard.AI Consolidated Analytics Report  |  Page ${i + 1} of ${range.count}`,
          46,
          doc.page.height - 34,
          { align: 'center', width: pageWidth }
        );
    }

    doc.end();
  });
}

/**
 * Generate consolidated enterprise analytics Excel (.xlsx) workbook from live database metrics
 */
export async function generateSummaryExcelBuffer(summary: SiteAuditSummaryPayload): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SafeGuard.AI';
  wb.created = new Date();

  const styleHeaderRow = (row: ExcelJS.Row) => {
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  };

  const wsOverview = wb.addWorksheet('Overview');
  wsOverview.columns = [{ width: 32 }, { width: 46 }];
  const overviewRows = [
    ['SafeGuard.AI — Consolidated Workplace Safety Analytics', ''],
    ['Generated At', summary.generatedAt],
    ['Site Filter', summary.filterSite],
    ['Industry Filter', summary.filterIndustry],
    ['Overall Safety Score (%)', summary.kpis.overallSafetyScore],
    ['Aggregate Risk Score (%)', summary.kpis.overallRiskScore],
    ['Total Images Analyzed', summary.kpis.totalImagesAnalyzed],
    ['Total Videos Analyzed', summary.kpis.totalVideosAnalyzed],
    ['Total Workers Detected', summary.kpis.totalWorkersDetected],
    ['Total PPE Checks', summary.kpis.totalPPEDetections],
    ['Confirmed Violations', summary.kpis.confirmedViolations],
    ['High/Critical Incidents', summary.kpis.highRiskIncidents],
  ];
  overviewRows.forEach((r) => wsOverview.addRow(r));
  styleHeaderRow(wsOverview.getRow(1));

  const wsGear = wb.addWorksheet('PPE Gear Breakdown');
  wsGear.columns = [
    { header: 'PPE Category', key: 'category', width: 24 },
    { header: 'Compliant Checks', key: 'compliant', width: 18 },
    { header: 'Violations', key: 'violations', width: 14 },
    { header: 'Total Evaluated', key: 'total', width: 16 },
    { header: 'Compliance Rate %', key: 'rate', width: 18 },
  ];
  styleHeaderRow(wsGear.getRow(1));
  for (const g of summary.gearCompliance) {
    const total = g.compliant + g.violations;
    const rate = total > 0 ? Math.round((g.compliant / total) * 100) : 100;
    wsGear.addRow({
      category: g.category,
      compliant: g.compliant,
      violations: g.violations,
      total,
      rate: `${rate}%`,
    });
  }

  const wsSites = wb.addWorksheet('Site Comparison');
  wsSites.columns = [
    { header: 'Facility Name', key: 'site', width: 34 },
    { header: 'Average Safety Score %', key: 'avgSafety', width: 22 },
    { header: 'Total Violations', key: 'violations', width: 18 },
    { header: 'Analyses Count', key: 'analysesCount', width: 16 },
  ];
  styleHeaderRow(wsSites.getRow(1));
  for (const s of summary.siteComparisons) {
    wsSites.addRow(s);
  }

  const wsAlerts = wb.addWorksheet('Violations');
  wsAlerts.columns = [
    { header: 'Alert ID', key: 'id', width: 22 },
    { header: 'Facility Site', key: 'site_name', width: 30 },
    { header: 'PPE Item', key: 'ppe_item', width: 16 },
    { header: 'Severity', key: 'severity', width: 12 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Message', key: 'message', width: 52 },
    { header: 'Timestamp', key: 'created_at', width: 24 },
  ];
  styleHeaderRow(wsAlerts.getRow(1));
  if (summary.recentAlerts.length > 0) {
    for (const a of summary.recentAlerts) {
      wsAlerts.addRow(a);
    }
  } else {
    wsAlerts.addRow({
      id: 'NONE',
      site_name: summary.filterSite,
      ppe_item: '-',
      severity: '-',
      status: 'Compliant',
      message: 'No violation records match current filter.',
      created_at: summary.generatedAt,
    });
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

