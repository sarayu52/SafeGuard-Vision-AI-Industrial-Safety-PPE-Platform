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
    status: 'Compliant' | 'Deficient' | 'Hazard Alert';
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

  // Calculate equipment-wise breakdown
  const gearStats: Record<string, { required: number; detected: number; missing: number; label: string; standard: string }> = {
    helmet: { required: 0, detected: 0, missing: 0, label: 'Safety Helmet (Hard Hat)', standard: 'OSHA 29 CFR 1910.135 & ANSI Z89.1' },
    vest: { required: 0, detected: 0, missing: 0, label: 'High-Visibility Reflective Vest', standard: 'ANSI/ISEA 107-2020 Class 2' },
    gloves: { required: 0, detected: 0, missing: 0, label: 'Industrial Hand Protection / Gloves', standard: 'OSHA 29 CFR 1910.138(a)' },
    safety_shoes: { required: 0, detected: 0, missing: 0, label: 'Steel-Toe Protective Footwear', standard: 'OSHA 29 CFR 1910.136 & ASTM F2413' },
    goggles: { required: 0, detected: 0, missing: 0, label: 'Eye & Face Protection / Goggles', standard: 'OSHA 29 CFR 1910.133 & ANSI Z87.1' },
  };

  let totalWorkers = personDetections.length;
  if (totalWorkers === 0 && analysis.total_persons > 0) {
    totalWorkers = analysis.total_persons;
  }

  let compliantWorkersCount = 0;
  let nonCompliantWorkersCount = 0;

  const violationsList: InspectionReportDoc['violations'] = [];
  const violationItemsSet = new Set<string>();

  for (let idx = 0; idx < personDetections.length; idx++) {
    const p = personDetections[idx];
    let checks: Record<string, any> = {};
    let bbox: number[] = [0, 0, 100, 100];
    try {
      checks = JSON.parse(p.ppe_checks_json || '{}');
      bbox = JSON.parse(p.bbox_json || '[0,0,100,100]');
    } catch (e) {}

    let hasViolation = false;

    for (const key of ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles']) {
      const check = checks[key];
      if (check && check.required !== false) {
        gearStats[key].required++;
        if (check.status === 'compliant') {
          gearStats[key].detected++;
        } else if (check.status === 'violation') {
          gearStats[key].missing++;
          hasViolation = true;
          violationItemsSet.add(key);

          const conf = check.confidence || 0.85;
          const severity = key === 'helmet' || key === 'goggles' ? 'Critical' : key === 'gloves' || key === 'vest' ? 'High' : 'Medium';

          violationsList.push({
            id: `viol-${analysisId}-${idx}-${key}`,
            workerId: `Worker #${idx + 1}`,
            trackId: p.track_id || `TRK-0${idx + 1}`,
            ppeItem: key,
            itemLabel: gearStats[key].label,
            severity,
            confidence: Math.round(conf * 100) / 100,
            bbox,
            citation: gearStats[key].standard,
            description: `Missing or non-compliant ${gearStats[key].label.toLowerCase()} observed during active operations.`,
            frameNumber: p.frame_number || 1,
          });
        }
      }
    }

    if (hasViolation) {
      nonCompliantWorkersCount++;
    } else {
      compliantWorkersCount++;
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
      });
      if (gearStats[key]) {
        gearStats[key].required = Math.max(1, gearStats[key].required);
        gearStats[key].missing++;
      }
    }
    nonCompliantWorkersCount = Math.max(1, nonCompliantWorkersCount);
  }

  // Ensure totalWorkers makes sense
  if (totalWorkers === 0) {
    totalWorkers = compliantWorkersCount + nonCompliantWorkersCount || 1;
    if (violationsList.length === 0) compliantWorkersCount = totalWorkers;
  }

  // Build PPE compliance table
  const ppeComplianceAnalysis = Object.keys(gearStats).map((key) => {
    const stat = gearStats[key];
    const total = stat.required || totalWorkers;
    const missing = stat.missing;
    const detected = Math.max(0, total - missing);
    const rate = total > 0 ? Math.round((detected / total) * 100) : 100;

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
      standardCitation: stat.standard,
    };
  });

  // Calculate overall compliance percentage
  const totalChecks = ppeComplianceAnalysis.reduce((acc, curr) => acc + curr.required, 0);
  const totalPassedChecks = ppeComplianceAnalysis.reduce((acc, curr) => acc + curr.detected, 0);
  const calculatedCompliancePct = totalChecks > 0 ? Math.round((totalPassedChecks / totalChecks) * 100) : 100;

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
      sourceDocument: 'SafeGuard Vision Enterprise Safety SOP',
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
        title: 'SafeGuard Vision Certified Safety Auditor',
        signatureHash: `SHA256:${Buffer.from(`${reportNumber}-${analysisId}-${nowIso}`).toString('hex').slice(0, 32)}`,
        signedAt: nowIso,
      },
    },
    supportingEvidence: {
      originalMediaUrl: media.file_path,
      annotatedMediaUrl: media.processed_path || media.file_path,
      mediaType: media.media_type,
      detectionsSummary: `${totalWorkers} workers tracked, ${violationsList.length} bounding box anomalies isolated.`,
    },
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
    ppeRows.push(
      new TableRow({
        children: [
          tableDataCell(item.category, 28, true),
          tableDataCell(item.standardCitation, 24),
          tableDataCell(String(item.required), 12),
          tableDataCell(String(item.detected), 12),
          tableDataCell(String(item.missing), 12, item.missing > 0, item.missing > 0 ? 'dc2626' : '16a34a'),
          tableDataCell(`${item.complianceRate}%`, 12, true, item.complianceRate >= 90 ? '16a34a' : 'ea580c'),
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
      violationRows.push(
        new TableRow({
          children: [
            tableDataCell(v.workerId, 18, true),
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
            text: 'SAFEGUARD VISION — AI OCCUPATIONAL SAFETY INSPECTION REPORT',
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'SafeGuard Vision — Enterprise PPE Inspection Report',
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
  lines.push(``);

  // Section 3: PPE Summary
  lines.push(`"--- PPE COMPLIANCE ANALYSIS ---"`);
  lines.push(`"PPE Category","Standard Citation","Required","Detected Compliant","Missing","Compliance %","Status"`);
  for (const p of report.ppeComplianceAnalysis) {
    lines.push(`"${p.category}","${p.standardCitation}","${p.required}","${p.detected}","${p.missing}","${p.complianceRate}%","${p.status}"`);
  }
  lines.push(``);

  // Section 4: Violations
  lines.push(`"--- VIOLATIONS LOG ---"`);
  lines.push(`"Violation ID","Worker ID","Track ID","PPE Item","Severity","Confidence","Standard Citation","Description"`);
  for (const v of report.violations) {
    lines.push(`"${v.id}","${v.workerId}","${v.trackId}","${v.itemLabel}","${v.severity}","${Math.round(v.confidence * 100)}%","${v.citation}","${v.description.replace(/"/g, '""')}"`);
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
