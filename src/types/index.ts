export type UserRole = 'admin' | 'safety_manager' | 'inspector';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface MediaItem {
  id: string;
  filename: string;
  original_name: string;
  file_path: string;
  processed_path: string | null;
  mime_type: string;
  media_type: 'image' | 'video';
  file_size: number;
  site_name: string;
  industry: string;
  location_code?: string;
  department?: string;
  notes?: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  created_at: string;
  analysis_id?: string;
  safety_score?: number;
  risk_score?: number;
  risk_level?: 'Low' | 'Medium' | 'High' | 'Critical';
  confirmed_violations?: number;
  total_persons?: number;
  duration_sec?: number;
  fps?: number;
  total_frames?: number;
  annotated_video_path?: string | null;
  frames_analyzed?: number;
  unique_workers?: number;
  total_observations?: number;
  sampling_rate?: number;
  model_name?: string;
  completed_at?: string;
  analysis_status?: string;
}

export interface VideoFrameSummary {
  id: string;
  frameNumber: number;
  timestampSec: number;
  frameImagePath: string | null;
  workersCount: number;
  compliantCount: number;
  violationsCount: number;
  summaryText: string;
  detections?: any[];
}

export interface VideoProcessingStatus {
  mediaId: string;
  analysisId?: string | null;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  stage: string;
  progress: number;
  framesProcessed: number;
  totalFramesToProcess: number;
  message: string;
  error?: string;
  updatedAt?: string;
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

export interface VideoRagResponse {
  answer: string;
  citations: VideoRagCitation[];
  modelUsed: string;
  embeddingModelUsed: string;
  scopedAnalysisIds: string[];
}

export interface PPECheck {
  detected: boolean;
  status: 'compliant' | 'violation' | 'unverified' | 'unsupported';
  confidence: number;
  label: string;
}

export interface PersonDetection {
  id: string;
  trackId: string;
  frameNumber: number;
  timestampSec: number;
  bbox: { x: number; y: number; width: number; height: number };
  complianceStatus: 'Compliant' | 'Violation detected' | 'Unable to verify' | 'Not supported';
  ppeChecks: Record<string, PPECheck>;
}

export interface AnalysisReport {
  analysis: {
    id: string;
    media_id: string;
    status: string;
    progress: number;
    safety_score: number;
    risk_score: number;
    risk_level: 'Low' | 'Medium' | 'High' | 'Critical';
    total_persons: number;
    confirmed_violations: number;
    unverified_checks: number;
    duration_ms: number;
    model_name: string;
    policy_version: string;
    frames_analyzed?: number;
    unique_workers?: number;
    total_observations?: number;
    sampling_rate?: number;
    metadata: {
      resolution?: string;
      samplingRate?: number;
      confidenceThreshold?: number;
      inferenceFps?: number;
      detectedWorkers?: number;
      mediaType?: string;
      [key: string]: any;
    };
    created_at: string;
    completed_at?: string;
  };
  media: MediaItem;
  persons: PersonDetection[];
  alerts: SafetyAlert[];
  videoFrames?: VideoFrameSummary[];
}

export interface SafetyAlert {
  id: string;
  analysis_id: string;
  media_id: string;
  site_name: string;
  track_id?: string;
  ppe_item: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  message: string;
  evidence_img?: string;
  status: 'Active' | 'Acknowledged' | 'Resolved';
  created_at: string;
  resolved_at?: string;
  resolved_by?: string;
  notes?: string;
  original_name?: string;
  location_code?: string;
  department?: string;
  industry?: string;
  file_path?: string;
  processed_path?: string | null;
  media_type?: 'image' | 'video';
}

export interface SafetyPolicyConfig {
  version: string;
  industryType: string;
  requiredPPE: string[];
  weights: Record<string, number>;
  riskThresholds: {
    low: number;
    medium: number;
    high: number;
    critical: number;
  };
  confidenceThreshold: number;
  frameSamplingRate: number;
  maxUploadSizeMb: number;
  modelPath: string;
  effectiveDate: string;
}

export interface DashboardKPIs {
  totalImagesAnalyzed: number;
  totalVideosAnalyzed: number;
  totalWorkersDetected: number;
  totalPPEDetections: number;
  confirmedViolations: number;
  unverifiedChecks: number;
  overallSafetyScore: number;
  overallRiskScore: number;
  highRiskIncidents: number;
  analysesCompletedToday: number;
}

export interface WorkerTrack {
  trackId: string;
  siteName: string;
  totalObservations: number;
  complianceRate: number;
  violationsCount: number;
  primaryViolation: string;
  riskLevel: 'Low' | 'Medium' | 'High' | 'Critical';
  lastSeen: string;
}

// ==================== DOCUMENT INTELLIGENCE & KNOWLEDGE BASE TYPES ====================

export interface KnowledgeDocument {
  id: string;
  title: string;
  original_name: string;
  file_type: string;
  file_size: number;
  file_path: string;
  category: string;
  uploaded_by: string;
  status: 'indexed' | 'processing' | 'failed';
  chunk_count: number;
  summary: string;
  created_at: string;
}

export interface KnowledgeChunk {
  id: string;
  document_id: string;
  chunk_index: number;
  title: string;
  content: string;
  metadata_json: string;
  created_at: string;
}

export interface CitationSource {
  docId: string;
  docTitle: string;
  section: string;
  standardCode: string;
  snippet: string;
  relevanceScore: number;
}

export interface InspectionReportListItem {
  id: string;
  analysis_id: string;
  media_id: string;
  report_number: string;
  site_name: string;
  title: string;
  inspector_name: string;
  overall_score: number;
  compliance_percentage: number;
  total_workers: number;
  total_violations: number;
  compliant_workers: number;
  non_compliant_workers: number;
  status: 'Passed' | 'Conditional Pass' | 'Critical Action Required';
  created_at: string;
  media_filename?: string;
  media_type?: string;
}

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

export interface DocIntelligenceDashboardStats {
  totalReports: number;
  totalKnowledgeDocs: number;
  totalChunks: number;
  totalViolations: number;
  avgCompliance: number;
  avgScore: number;
  frequentViolations: Array<{ ppe_item: string; count: number; severity: string }>;
  unresolvedCount: number;
  recentReports: InspectionReportListItem[];
  recentDocuments: KnowledgeDocument[];
}

// ==================== LANGGRAPH AGENTIC WORKFLOW TYPES ====================

export interface WorkflowTopologyNode {
  id: string;
  label: string;
  role: string;
  description: string;
}

export interface WorkflowTopologyEdge {
  from: string;
  to: string;
  type: 'direct' | 'conditional';
  label: string;
}

export interface WorkflowExecutionStep {
  step: number;
  nodeId: string;
  nodeLabel: string;
  status: 'completed' | 'refined';
  durationMs: number;
  edgeTaken: string;
  summary: string;
  outputPreview: Record<string, any>;
}

export interface AgenticWorkflowRunResult {
  query: string;
  intent: 'visual_inspection' | 'document_compliance' | 'hybrid_investigation' | 'general_safety';
  requiresVisualRetrieval: boolean;
  requiresDocumentRetrieval: boolean;
  extractedEntities: string[];
  visualEvidence: {
    analysisCount: number;
    totalWorkers: number;
    totalViolations: number;
    avgSafetyScore: number;
    activeAlertsCount: number;
    alertMessages: string[];
    records: Array<{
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
    }>;
  } | null;
  documentEvidence: {
    chunkCount: number;
    citations: CitationSource[];
    snippets: Array<{
      docTitle: string;
      section: string;
      standardCode: string;
      content: string;
    }>;
  } | null;
  validationStatus: 'passed' | 'needs_refinement';
  validationNotes: string;
  confidenceScore: number;
  retryCount: number;
  usedAI: boolean;
  finalAnswer: string;
  executionTrace: WorkflowExecutionStep[];
  totalDurationMs: number;
}


