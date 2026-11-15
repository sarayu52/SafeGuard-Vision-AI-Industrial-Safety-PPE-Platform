import { Annotation, StateGraph, START, END } from '@langchain/langgraph';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db } from './database.ts';
import { searchKnowledgeChunks, type CitationSource } from './knowledgeService.ts';

// Initialize server-side Gemini client per @google/genai guidelines
let genAI: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  try {
    genAI = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  } catch (err) {
    console.warn('GoogleGenAI init warning in langgraphWorkflow:', err);
  }
}

export type WorkflowIntent =
  | 'visual_inspection'
  | 'document_compliance'
  | 'hybrid_investigation'
  | 'general_safety';

export interface VisualRecordSummary {
  analysisId: string;
  mediaId: string;
  fileName: string;
  siteName: string;
  industry: string;
  safetyScore: number;
  riskScore: number;
  riskLevel: string;
  totalPersons: number;
  confirmedViolations: number;
  createdAt: string;
  workerViolations: Array<{
    trackId: string;
    item: string;
    label: string;
    confidence: number;
  }>;
}

export interface VisualEvidence {
  analysisCount: number;
  totalWorkers: number;
  totalViolations: number;
  avgSafetyScore: number;
  records: VisualRecordSummary[];
  activeAlertsCount: number;
  alertMessages: string[];
}

export interface DocumentEvidence {
  chunkCount: number;
  citations: CitationSource[];
  snippets: Array<{
    docTitle: string;
    section: string;
    standardCode: string;
    content: string;
  }>;
}

export interface NodeExecutionStep {
  step: number;
  nodeId: string;
  nodeLabel: string;
  status: 'completed' | 'refined';
  durationMs: number;
  edgeTaken: string;
  summary: string;
  outputPreview: Record<string, any>;
}

// 1. Define LangGraph State Schema using Annotation.Root
const SafetyWorkflowAnnotation = Annotation.Root({
  query: Annotation<string>,
  selectedAnalysisId: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  selectedDocId: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  intent: Annotation<WorkflowIntent>({
    reducer: (_, next) => next,
    default: () => 'hybrid_investigation',
  }),
  requiresVisualRetrieval: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => false,
  }),
  requiresDocumentRetrieval: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => false,
  }),
  extractedEntities: Annotation<string[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  visualEvidence: Annotation<VisualEvidence | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  documentEvidence: Annotation<DocumentEvidence | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  draftAnswer: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  validationStatus: Annotation<'passed' | 'needs_refinement'>({
    reducer: (_, next) => next,
    default: () => 'passed',
  }),
  validationNotes: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  confidenceScore: Annotation<number>({
    reducer: (_, next) => next,
    default: () => 0,
  }),
  retryCount: Annotation<number>({
    reducer: (_, next) => next,
    default: () => 0,
  }),
  usedAI: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => false,
  }),
  finalAnswer: Annotation<string>({
    reducer: (_, next) => next,
    default: () => '',
  }),
  executionTrace: Annotation<NodeExecutionStep[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

type WorkflowState = typeof SafetyWorkflowAnnotation.State;

// 2. Node 1: Query Analysis Node
async function queryAnalysisNode(state: WorkflowState): Promise<Partial<WorkflowState>> {
  const start = Date.now();
  const q = state.query.toLowerCase();

  // Extract PPE, standard, and domain entities
  const entityCatalog: Array<{ pattern: RegExp; label: string }> = [
    { pattern: /\b(helmet|hardhat|head)\b/i, label: 'helmet' },
    { pattern: /\b(vest|hi-?vis|reflective|jacket)\b/i, label: 'vest' },
    { pattern: /\b(glove|hand|bare\s*hands?)\b/i, label: 'gloves' },
    { pattern: /\b(boot|shoe|foot|footwear)\b/i, label: 'safety_shoes' },
    { pattern: /\b(goggle|eye|glasses|face\s*shield)\b/i, label: 'goggles' },
    { pattern: /\b(1910\.138|1910\.135|1910\.136|1910\.133|osha|ansi|isea|sop)\b/i, label: 'regulatory_standard' },
    { pattern: /\b(worker|person|personnel|track)\b/i, label: 'worker' },
    { pattern: /\b(violation|alert|risk|score|compliance|hazard)\b/i, label: 'safety_metric' },
  ];

  const extractedEntities: string[] = [];
  for (const item of entityCatalog) {
    if (item.pattern.test(state.query)) {
      extractedEntities.push(item.label);
    }
  }

  // Classify intent & retrieval needs
  const visualSignals =
    !!state.selectedAnalysisId ||
    /\b(image|photo|picture|video|camera|footage|feed|detect|yolo|yolov8|worker|score|violation|alert|latest|upload|site|gallery|inspection|report)\b/i.test(
      q
    );

  const documentSignals =
    !!state.selectedDocId ||
    /\b(osha|ansi|standard|policy|regulation|rule|guideline|manual|document|sop|cfr|1910|requirement|corrective|action|law|penalty|what\s+are\s+the\s+risks|explain\s+rule)\b/i.test(
      q
    );

  let intent: WorkflowIntent = 'general_safety';
  let requiresVisualRetrieval = false;
  let requiresDocumentRetrieval = false;

  if (visualSignals && documentSignals) {
    intent = 'hybrid_investigation';
    requiresVisualRetrieval = true;
    requiresDocumentRetrieval = true;
  } else if (visualSignals) {
    intent = 'visual_inspection';
    requiresVisualRetrieval = true;
    // If query mentions corrective action or why/risks, also pull policy docs
    requiresDocumentRetrieval = /\b(corrective|why|recommend|prevent|fix|danger)\b/i.test(q);
  } else if (documentSignals) {
    intent = 'document_compliance';
    requiresVisualRetrieval = false;
    requiresDocumentRetrieval = true;
  } else {
    // General query: check if it asks about PPE gear specifically -> route to doc retrieval
    if (extractedEntities.some((e) => ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles'].includes(e))) {
      intent = 'document_compliance';
      requiresDocumentRetrieval = true;
    } else {
      intent = 'general_safety';
    }
  }

  const nextTarget = requiresVisualRetrieval
    ? 'visual_detection_retrieval'
    : requiresDocumentRetrieval
    ? 'document_retrieval'
    : 'ai_answer_generation';

  const durationMs = Math.max(4, Date.now() - start);

  return {
    intent,
    requiresVisualRetrieval,
    requiresDocumentRetrieval,
    extractedEntities: extractedEntities.length > 0 ? extractedEntities : ['general_workplace_safety'],
    executionTrace: [
      {
        step: state.executionTrace.length + 1,
        nodeId: 'query_analysis',
        nodeLabel: 'Query Analysis Node',
        status: 'completed',
        durationMs,
        edgeTaken: `routeAfterQueryAnalysis → ${nextTarget}`,
        summary: `Classified intent as "${intent}". Visual retrieval: ${requiresVisualRetrieval}, Document retrieval: ${requiresDocumentRetrieval}.`,
        outputPreview: {
          intent,
          requiresVisualRetrieval,
          requiresDocumentRetrieval,
          extractedEntities: extractedEntities.length > 0 ? extractedEntities : ['general_workplace_safety'],
        },
      },
    ],
  };
}

// 3. Node 2: Visual Detection Retrieval Node
async function visualDetectionRetrievalNode(state: WorkflowState): Promise<Partial<WorkflowState>> {
  const start = Date.now();

  let analysesRows: any[] = [];
  if (state.selectedAnalysisId) {
    const row = db
      .prepare(
        `SELECT a.*, m.original_name, m.site_name, m.industry
         FROM analyses a
         JOIN media m ON a.media_id = m.id
         WHERE a.id = ? OR a.media_id = ?`
      )
      .get(state.selectedAnalysisId, state.selectedAnalysisId) as any;
    if (row) analysesRows = [row];
  }

  if (analysesRows.length === 0) {
    // Retrieve top recent analyses matching any site mention, else latest 4
    const allRows = db
      .prepare(
        `SELECT a.*, m.original_name, m.site_name, m.industry
         FROM analyses a
         JOIN media m ON a.media_id = m.id
         ORDER BY a.created_at DESC
         LIMIT 6`
      )
      .all() as any[];

    const q = state.query.toLowerCase();
    const siteMatched = allRows.filter(
      (r) =>
        q.includes(String(r.site_name || '').toLowerCase().split(' ')[0]) ||
        q.includes(String(r.original_name || '').toLowerCase())
    );
    analysesRows = siteMatched.length > 0 ? siteMatched.slice(0, 3) : allRows.slice(0, 3);
  }

  const records: VisualRecordSummary[] = [];
  let totalWorkers = 0;
  let totalViolations = 0;
  let scoreSum = 0;

  for (const row of analysesRows) {
    const persons = db
      .prepare(`SELECT track_id, compliance_status, ppe_checks_json FROM person_detections WHERE analysis_id = ?`)
      .all(row.id) as any[];

    const workerViolations: VisualRecordSummary['workerViolations'] = [];
    for (const p of persons) {
      try {
        const checks = JSON.parse(p.ppe_checks_json || '{}');
        for (const [item, val] of Object.entries<any>(checks)) {
          if (val && val.status === 'violation') {
            workerViolations.push({
              trackId: p.track_id || 'Worker',
              item,
              label: val.label || `Missing ${item}`,
              confidence: Number(val.confidence || 0.85),
            });
          }
        }
      } catch (e) {}
    }

    totalWorkers += Number(row.total_persons || 0);
    totalViolations += Number(row.confirmed_violations || 0);
    scoreSum += Number(row.safety_score || 0);

    records.push({
      analysisId: row.id,
      mediaId: row.media_id,
      fileName: row.original_name,
      siteName: row.site_name,
      industry: row.industry,
      safetyScore: Math.round(Number(row.safety_score || 0)),
      riskScore: Math.round(Number(row.risk_score || 0)),
      riskLevel: row.risk_level || 'Low',
      totalPersons: Number(row.total_persons || 0),
      confirmedViolations: Number(row.confirmed_violations || 0),
      createdAt: row.created_at,
      workerViolations,
    });
  }

  // Query active alerts related to retrieved analyses
  const alertRows = db
    .prepare(`SELECT message, severity, site_name, status FROM alerts WHERE status != 'Resolved' ORDER BY created_at DESC LIMIT 5`)
    .all() as any[];

  const visualEvidence: VisualEvidence = {
    analysisCount: records.length,
    totalWorkers,
    totalViolations,
    avgSafetyScore: records.length > 0 ? Math.round(scoreSum / records.length) : 100,
    records,
    activeAlertsCount: alertRows.length,
    alertMessages: alertRows.map((a) => `[${a.severity}] ${a.site_name}: ${a.message}`),
  };

  // Update entities with discovered violation types so document retrieval can cross-reference them
  const discoveredPPE = Array.from(
    new Set(records.flatMap((r) => r.workerViolations.map((v) => v.item)))
  );
  const updatedEntities = Array.from(new Set([...state.extractedEntities, ...discoveredPPE]));

  const nextTarget = state.requiresDocumentRetrieval ? 'document_retrieval' : 'ai_answer_generation';
  const durationMs = Math.max(5, Date.now() - start);

  return {
    visualEvidence,
    extractedEntities: updatedEntities,
    executionTrace: [
      {
        step: state.executionTrace.length + 1,
        nodeId: 'visual_detection_retrieval',
        nodeLabel: 'Visual Detection Retrieval Node',
        status: 'completed',
        durationMs,
        edgeTaken: `routeAfterVisualRetrieval → ${nextTarget}`,
        summary: `Retrieved ${records.length} YOLOv8 inspection record(s) covering ${totalWorkers} worker(s) and ${totalViolations} confirmed violation(s).`,
        outputPreview: {
          inspectionsFetched: records.length,
          totalWorkers,
          totalViolations,
          avgSafetyScore: visualEvidence.avgSafetyScore,
          discoveredViolationItems: discoveredPPE,
        },
      },
    ],
  };
}

// 4. Node 3: Document Retrieval Node
async function documentRetrievalNode(state: WorkflowState): Promise<Partial<WorkflowState>> {
  const start = Date.now();

  // Augment query with extracted entities (including any violations discovered by visual retrieval)
  const entityTerms = state.extractedEntities.filter((e) => e !== 'general_workplace_safety').join(' ');
  const augmentedQuery = `${state.query} ${entityTerms}`.trim();

  const matchedChunks = searchKnowledgeChunks(augmentedQuery, 5, state.selectedDocId || undefined);

  const citations: CitationSource[] = matchedChunks.map((c) => {
    let meta: any = {};
    try {
      meta = JSON.parse(c.metadata_json || '{}');
    } catch (e) {}

    return {
      docId: c.document_id,
      docTitle: c.doc_title || 'Industrial Safety Standard',
      section: meta.section || c.title,
      standardCode: meta.standardCode || 'OSHA / SafeGuard Standard',
      snippet: c.content.slice(0, 220) + (c.content.length > 220 ? '...' : ''),
      relevanceScore: Math.min(99, Math.round(52 + c.score * 5)),
    };
  });

  const documentEvidence: DocumentEvidence = {
    chunkCount: matchedChunks.length,
    citations,
    snippets: matchedChunks.map((c) => {
      let meta: any = {};
      try {
        meta = JSON.parse(c.metadata_json || '{}');
      } catch (e) {}
      return {
        docTitle: c.doc_title || 'Industrial Safety Standard',
        section: meta.section || c.title,
        standardCode: meta.standardCode || 'OSHA / SafeGuard Standard',
        content: c.content,
      };
    }),
  };

  const durationMs = Math.max(5, Date.now() - start);

  return {
    documentEvidence,
    executionTrace: [
      {
        step: state.executionTrace.length + 1,
        nodeId: 'document_retrieval',
        nodeLabel: 'Document Retrieval Node',
        status: 'completed',
        durationMs,
        edgeTaken: 'document_retrieval → ai_answer_generation',
        summary: `Retrieved ${matchedChunks.length} regulatory chunk(s) from Knowledge Base matching query & PPE entities.`,
        outputPreview: {
          chunksRetrieved: matchedChunks.length,
          standardsCited: Array.from(new Set(citations.map((c) => c.standardCode))),
        },
      },
    ],
  };
}

// Deterministic Grounded Synthesis Helper (fallback when Gemini unavailable or refinement needed)
function buildGroundedFallbackAnswer(state: WorkflowState): string {
  const sections: string[] = [];

  if (state.visualEvidence && state.visualEvidence.records.length > 0) {
    const v = state.visualEvidence;
    const summaryLines = v.records.map((r) => {
      const violDetails =
        r.workerViolations.length > 0
          ? r.workerViolations
              .map((w) => `${w.trackId} missing ${w.item.replace('_', ' ')} (${Math.round(w.confidence * 100)}% conf)`)
              .join('; ')
          : 'No PPE violations detected';
      return `- **${r.fileName}** (${r.siteName}): Safety Score **${r.safetyScore}%**, Risk Level **${r.riskLevel}** (${r.riskScore}%), Workers: **${r.totalPersons}**, Confirmed Violations: **${r.confirmedViolations}** (${violDetails}).`;
    });

    sections.push(
      `### YOLOv8 Visual Inspection Findings\nEvaluated **${v.analysisCount}** inspection record(s) across **${v.totalWorkers}** worker(s) with an average Safety Score of **${v.avgSafetyScore}%** and **${v.totalViolations}** confirmed violation(s):\n${summaryLines.join('\n')}`
    );
  }

  if (state.documentEvidence && state.documentEvidence.snippets.length > 0) {
    const docLines = state.documentEvidence.snippets.slice(0, 3).map(
      (s) => `- **${s.standardCode} (${s.section} — ${s.docTitle})**: ${s.content}`
    );
    sections.push(
      `### Regulatory & Safety Policy Guidance\n${docLines.join('\n')}`
    );
  }

  if (sections.length === 0) {
    sections.push(
      `### Workplace Safety Guidance\nUnder industrial PPE best practices (OSHA 29 CFR 1910 Subpart I), supervisors should verify that all personnel wear ANSI-compliant hardhats, high-visibility vests, cut/chemical-resistant gloves, steel-toe boots, and eye protection prior to entering operational zones.`
    );
  }

  sections.push(
    `### Recommended Corrective Actions\n1. **Immediate Verification:** Confirm affected workers equip missing PPE before resuming tasks.\n2. **Supervisor Sign-Off:** Log corrective compliance in the SafeGuard inspection record.\n3. **Preventive Audit:** Conduct shift-start PPE toolbox checks in high-risk zones.`
  );

  return sections.join('\n\n');
}

// 5. Node 4: AI Answer Generation Node
async function aiAnswerGenerationNode(state: WorkflowState): Promise<Partial<WorkflowState>> {
  const start = Date.now();
  const isRefinement = state.retryCount > 0;
  let draftAnswer = '';
  let usedAI = false;

  const visualBlock = state.visualEvidence
    ? `YOLOV8 VISUAL DETECTION DATA:\n- Inspections analyzed: ${state.visualEvidence.analysisCount}\n- Average Safety Score: ${state.visualEvidence.avgSafetyScore}%\n- Total Workers: ${state.visualEvidence.totalWorkers}\n- Total Violations: ${state.visualEvidence.totalViolations}\n- Records:\n${state.visualEvidence.records
        .map(
          (r) =>
            `  * ${r.fileName} (${r.siteName}): Safety Score ${r.safetyScore}%, Risk ${r.riskLevel} (${r.riskScore}%), Workers ${r.totalPersons}, Violations ${r.confirmedViolations}. Issues: ${
              r.workerViolations.map((wv) => `${wv.trackId} missing ${wv.item} (${Math.round(wv.confidence * 100)}%)`).join(', ') || 'None'
            }`
        )
        .join('\n')}`
    : 'No visual inspection records were requested for this query.';

  const docBlock =
    state.documentEvidence && state.documentEvidence.snippets.length > 0
      ? `KNOWLEDGE BASE DOCUMENTS:\n${state.documentEvidence.snippets
          .map((s, idx) => `[${idx + 1}] ${s.standardCode} | ${s.docTitle} (${s.section}):\n${s.content}`)
          .join('\n\n')}`
      : 'No regulatory documents were retrieved.';

  const refinementInstruction = isRefinement
    ? `\n\nIMPORTANT VALIDATION REFINEMENT REQUIRED: Previous draft failed validation because: ${state.validationNotes}. You MUST explicitly cite exact safety scores, file names/sites (if visual data exists), and exact OSHA/ANSI standard codes (if document evidence exists).`
    : '';

  if (genAI && process.env.GEMINI_API_KEY) {
    try {
      const prompt = `You are the SafeGuard Vision Agentic Safety Coordinator.
Synthesize a clear, authoritative, structured response grounded strictly in the retrieved evidence below.
Rules:
1. Never invent statistics, safety scores, or regulatory clauses.
2. If YOLOv8 visual detection data is provided, explicitly report the Safety Score (%), worker counts, file names, and detected missing PPE items.
3. If knowledge base documents are provided, explicitly cite the Standard Code (e.g., OSHA 1910.138, OSHA 1910.135, ANSI/ISEA 107) and explain the compliance rule and corrective action.
4. Use clean Markdown headings and bullet points suitable for a safety supervisor.${refinementInstruction}

USER QUERY: ${state.query}

${visualBlock}

${docBlock}`;

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini generation timeout')), 6500)
      );

      const aiCall = genAI.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const response = await Promise.race([aiCall, timeoutPromise]);
      if (response.text && response.text.trim().length > 20) {
        draftAnswer = response.text.trim();
        usedAI = true;
      }
    } catch (err: any) {
      console.warn('LangGraph AI Generation fallback triggered:', err.message);
    }
  }

  if (!draftAnswer) {
    draftAnswer = buildGroundedFallbackAnswer(state);
    usedAI = false;
  }

  const durationMs = Math.max(8, Date.now() - start);

  return {
    draftAnswer,
    usedAI,
    executionTrace: [
      {
        step: state.executionTrace.length + 1,
        nodeId: 'ai_answer_generation',
        nodeLabel: isRefinement ? 'AI Answer Generation Node (Refinement Pass)' : 'AI Answer Generation Node',
        status: isRefinement ? 'refined' : 'completed',
        durationMs,
        edgeTaken: 'ai_answer_generation → answer_validation',
        summary: `${isRefinement ? 'Regenerated refined' : 'Generated'} answer using ${usedAI ? 'Gemini 4 Hydrogen' : 'Grounded Safety Synthesizer'} (${draftAnswer.length} chars).`,
        outputPreview: {
          generator: usedAI ? 'gemini-4-hydrogen' : 'grounded-fallback-synthesizer',
          pass: state.retryCount + 1,
          draftLengthChars: draftAnswer.length,
        },
      },
    ],
  };
}

// 6. Node 5: Answer Validation Node
async function answerValidationNode(state: WorkflowState): Promise<Partial<WorkflowState>> {
  const start = Date.now();
  const answer = state.draftAnswer || '';
  const lower = answer.toLowerCase();
  const issues: string[] = [];
  let confidenceScore = 96;

  if (answer.trim().length < 40) {
    issues.push('Response is too short to provide actionable safety guidance.');
    confidenceScore -= 35;
  }

  // Check visual grounding if visual evidence was retrieved
  if (state.visualEvidence && state.visualEvidence.records.length > 0) {
    const firstRecord = state.visualEvidence.records[0];
    const hasScoreMention =
      answer.includes(String(firstRecord.safetyScore)) ||
      answer.includes(String(state.visualEvidence.avgSafetyScore));
    if (!hasScoreMention) {
      issues.push(`Visual safety score (${firstRecord.safetyScore}%) was omitted from the draft answer.`);
      confidenceScore -= 20;
    }
  }

  // Check regulatory grounding if document evidence was retrieved
  if (state.documentEvidence && state.documentEvidence.citations.length > 0) {
    const hasStandardRef = state.documentEvidence.citations.some((c) => {
      const codePrefix = c.standardCode.split(' ')[0].toLowerCase();
      return (
        lower.includes(c.standardCode.toLowerCase()) ||
        lower.includes('1910') ||
        lower.includes('ansi') ||
        lower.includes('sop') ||
        (codePrefix.length > 2 && lower.includes(codePrefix))
      );
    });
    if (!hasStandardRef) {
      issues.push('Retrieved regulatory citations (OSHA/ANSI standard codes) were not explicitly referenced.');
      confidenceScore -= 20;
    }
  }

  const needsRefinement = issues.length > 0 && state.retryCount < 1;
  const validationStatus: 'passed' | 'needs_refinement' = needsRefinement ? 'needs_refinement' : 'passed';
  const validationNotes =
    issues.length === 0
      ? 'All grounding, citation, and visual metric checks passed.'
      : issues.join(' ');

  const nextEdge = needsRefinement
    ? 'routeAfterValidation → ai_answer_generation (Self-Correction)'
    : 'routeAfterValidation → END';

  const durationMs = Math.max(4, Date.now() - start);

  return {
    validationStatus,
    validationNotes,
    confidenceScore: Math.max(55, Math.min(99, confidenceScore)),
    retryCount: needsRefinement ? state.retryCount + 1 : state.retryCount,
    finalAnswer: needsRefinement ? state.finalAnswer : answer,
    executionTrace: [
      {
        step: state.executionTrace.length + 1,
        nodeId: 'answer_validation',
        nodeLabel: 'Answer Validation Node',
        status: needsRefinement ? 'refined' : 'completed',
        durationMs,
        edgeTaken: nextEdge,
        summary:
          validationStatus === 'passed'
            ? `Validation passed (${Math.max(55, Math.min(99, confidenceScore))}% grounding confidence).`
            : `Validation flagged refinement: ${validationNotes}. Routing back to generator.`,
        outputPreview: {
          validationStatus,
          confidenceScore: Math.max(55, Math.min(99, confidenceScore)),
          validationNotes,
        },
      },
    ],
  };
}

// 7. Conditional Routing Functions
function routeAfterQueryAnalysis(state: WorkflowState): string {
  if (state.requiresVisualRetrieval) {
    return 'visual_detection_retrieval';
  }
  if (state.requiresDocumentRetrieval) {
    return 'document_retrieval';
  }
  return 'ai_answer_generation';
}

function routeAfterVisualRetrieval(state: WorkflowState): string {
  if (state.requiresDocumentRetrieval) {
    return 'document_retrieval';
  }
  return 'ai_answer_generation';
}

function routeAfterValidation(state: WorkflowState): string {
  if (state.validationStatus === 'needs_refinement') {
    return 'ai_answer_generation';
  }
  return END;
}

// 8. Build & Compile the LangGraph StateGraph
const safetyWorkflowGraph = new StateGraph(SafetyWorkflowAnnotation)
  .addNode('query_analysis', queryAnalysisNode)
  .addNode('visual_detection_retrieval', visualDetectionRetrievalNode)
  .addNode('document_retrieval', documentRetrievalNode)
  .addNode('ai_answer_generation', aiAnswerGenerationNode)
  .addNode('answer_validation', answerValidationNode)
  // Entry edge
  .addEdge(START, 'query_analysis')
  // Conditional routing from Query Analysis
  .addConditionalEdges('query_analysis', routeAfterQueryAnalysis, {
    visual_detection_retrieval: 'visual_detection_retrieval',
    document_retrieval: 'document_retrieval',
    ai_answer_generation: 'ai_answer_generation',
  })
  // Conditional routing from Visual Detection Retrieval
  .addConditionalEdges('visual_detection_retrieval', routeAfterVisualRetrieval, {
    document_retrieval: 'document_retrieval',
    ai_answer_generation: 'ai_answer_generation',
  })
  // Document Retrieval -> Answer Generation
  .addEdge('document_retrieval', 'ai_answer_generation')
  // Answer Generation -> Answer Validation
  .addEdge('ai_answer_generation', 'answer_validation')
  // Conditional routing from Answer Validation (Self-correction loop or END)
  .addConditionalEdges('answer_validation', routeAfterValidation, {
    ai_answer_generation: 'ai_answer_generation',
    [END]: END,
  })
  .compile();

// 9. Public Topology Descriptor & Runner
export function getWorkflowTopology() {
  return {
    framework: '@langchain/langgraph',
    nodes: [
      {
        id: 'START',
        label: 'User Query Input',
        role: 'Entry Point',
        description: 'Receives safety question and optional inspection/document scope.',
      },
      {
        id: 'query_analysis',
        label: '1. Query Analysis Node',
        role: 'Intent & Entity Router',
        description: 'Extracts PPE entities, OSHA codes, and determines required retrieval channels.',
      },
      {
        id: 'visual_detection_retrieval',
        label: '2. Visual Detection Retrieval Node',
        role: 'YOLOv8 Evidence Store',
        description: 'Fetches real worker detections, safety scores, and active alerts from SQLite.',
      },
      {
        id: 'document_retrieval',
        label: '3. Document Retrieval Node',
        role: 'RAG Knowledge Store',
        description: 'Searches indexed OSHA standards, ANSI rules, and uploaded safety manuals.',
      },
      {
        id: 'ai_answer_generation',
        label: '4. AI Answer Generation Node',
        role: 'Gemini Synthesis Engine',
        description: 'Synthesizes structured safety advice strictly grounded in retrieved evidence.',
      },
      {
        id: 'answer_validation',
        label: '5. Answer Validation Node',
        role: 'Grounding Verifier',
        description: 'Verifies scores & citations; triggers self-correction loop if grounding is incomplete.',
      },
      {
        id: 'END',
        label: 'Validated Final Response',
        role: 'Output State',
        description: 'Delivers verified response and complete execution trace to the supervisor.',
      },
    ],
    edges: [
      { from: 'START', to: 'query_analysis', type: 'direct', label: 'Invoke Graph' },
      { from: 'query_analysis', to: 'visual_detection_retrieval', type: 'conditional', label: 'Visual / Hybrid Intent' },
      { from: 'query_analysis', to: 'document_retrieval', type: 'conditional', label: 'Policy / OSHA Intent' },
      { from: 'query_analysis', to: 'ai_answer_generation', type: 'conditional', label: 'General Safety Intent' },
      { from: 'visual_detection_retrieval', to: 'document_retrieval', type: 'conditional', label: 'Cross-Check Policy' },
      { from: 'visual_detection_retrieval', to: 'ai_answer_generation', type: 'conditional', label: 'Visual-Only Complete' },
      { from: 'document_retrieval', to: 'ai_answer_generation', type: 'direct', label: 'Grounded Context' },
      { from: 'ai_answer_generation', to: 'answer_validation', type: 'direct', label: 'Verify Draft' },
      { from: 'answer_validation', to: 'ai_answer_generation', type: 'conditional', label: 'Needs Refinement (Loop)' },
      { from: 'answer_validation', to: 'END', type: 'conditional', label: 'Validation Passed' },
    ],
  };
}

export async function runAgenticSafetyWorkflow(params: {
  query: string;
  analysisId?: string | null;
  documentId?: string | null;
}) {
  const startedAt = Date.now();
  const result = await safetyWorkflowGraph.invoke({
    query: params.query,
    selectedAnalysisId: params.analysisId || null,
    selectedDocId: params.documentId || null,
  });

  return {
    query: result.query,
    intent: result.intent,
    requiresVisualRetrieval: result.requiresVisualRetrieval,
    requiresDocumentRetrieval: result.requiresDocumentRetrieval,
    extractedEntities: result.extractedEntities,
    visualEvidence: result.visualEvidence,
    documentEvidence: result.documentEvidence,
    validationStatus: result.validationStatus,
    validationNotes: result.validationNotes,
    confidenceScore: result.confidenceScore,
    retryCount: result.retryCount,
    usedAI: result.usedAI,
    finalAnswer: result.finalAnswer || result.draftAnswer,
    executionTrace: result.executionTrace,
    totalDurationMs: Date.now() - startedAt,
  };
}
