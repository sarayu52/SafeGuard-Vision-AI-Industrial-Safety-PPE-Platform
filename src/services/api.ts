import {
  User,
  MediaItem,
  AnalysisReport,
  SafetyAlert,
  SafetyPolicyConfig,
  DashboardKPIs,
  WorkerTrack,
  InspectionReportDoc,
  InspectionReportListItem,
  KnowledgeDocument,
  KnowledgeChunk,
  DocIntelligenceDashboardStats,
  CitationSource,
  VideoProcessingStatus,
  VideoRagResponse,
  PersonDetection,
  VideoFrameSummary,
} from '../types';

function getAuthHeaders(isJson = true): Record<string, string> {
  let token = localStorage.getItem('safeguard_token');
  if (!token) {
    token = 'admin_token_demo';
    localStorage.setItem('safeguard_token', token);
  }
  const headers: Record<string, string> = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

export const api = {
  // Auth
  async login(email: string, password: string): Promise<{ token: string; user: User }> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Login failed');
    }
    const data = await res.json();
    if (data.token) {
      localStorage.setItem('safeguard_token', data.token);
      localStorage.setItem('safeguard_user', JSON.stringify(data.user));
    }
    return data;
  },

  async logout(): Promise<void> {
    const token = localStorage.getItem('safeguard_token');
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: getAuthHeaders(),
    }).catch(() => {});
    localStorage.removeItem('safeguard_token');
    localStorage.removeItem('safeguard_user');
  },

  async getCurrentUser(): Promise<User> {
    const res = await fetch('/api/auth/me', {
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Not authenticated');
    return res.json();
  },

  // Dashboard
  async getDashboardSummary(params?: { site?: string; industry?: string }): Promise<{
    kpis: DashboardKPIs;
    recentAlerts: SafetyAlert[];
    recentAnalyses: any[];
  }> {
    const q = new URLSearchParams();
    if (params?.site) q.set('site', params.site);
    if (params?.industry) q.set('industry', params.industry);
    const res = await fetch(`/api/dashboard/summary?${q.toString()}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to load dashboard summary');
    return res.json();
  },

  async getDashboardTrends(params?: { site?: string; industry?: string }): Promise<{
    violationDistribution: Array<{ name: string; count: number; fill: string }>;
    trends: Array<{ day: string; safetyScore: number; riskScore: number; uploads: number; violations: number }>;
    gearCompliance: Array<{ category: string; compliant: number; violations: number }>;
    siteComparisons: Array<{ site: string; avgSafety: number; violations: number; analysesCount: number }>;
  }> {
    const q = new URLSearchParams();
    if (params?.site) q.set('site', params.site);
    if (params?.industry) q.set('industry', params.industry);
    const res = await fetch(`/api/dashboard/trends?${q.toString()}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to load dashboard trends');
    return res.json();
  },

  // Media
  async uploadMedia(formData: FormData): Promise<{ mediaId: string; analysisId: string; analysisResult: any }> {
    const token = localStorage.getItem('safeguard_token');
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to upload media');
    }
    return res.json();
  },

  async getMediaList(params?: { search?: string; type?: string; site?: string; industry?: string; sort?: string }): Promise<MediaItem[]> {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.type) q.set('type', params.type);
    if (params?.site) q.set('site', params.site);
    if (params?.industry) q.set('industry', params.industry);
    if (params?.sort) q.set('sort', params.sort);
    const res = await fetch(`/api/media?${q.toString()}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch media list');
    const items: MediaItem[] = await res.json();
    const seen = new Set<string>();
    return items.filter((item) => {
      if (!item?.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  },

  async getMediaItem(id: string): Promise<{ media: MediaItem; analysis?: any }> {
    const res = await fetch(`/api/media/${id}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch media details');
    return res.json();
  },

  async deleteMedia(id: string): Promise<void> {
    const res = await fetch(`/api/media/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to delete media');
    }
  },

  // Dedicated Video Detection, Storage & RAG
  uploadVideoWithProgress(
    formData: FormData,
    onUploadProgress?: (pct: number) => void
  ): Promise<{ message: string; mediaId: string; analysisId?: string; status?: string }> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/videos/upload');
      const token = localStorage.getItem('safeguard_token') || 'admin_token_demo';
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onUploadProgress) {
          onUploadProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };

      xhr.onload = () => {
        let data: any = {};
        try {
          data = JSON.parse(xhr.responseText || '{}');
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          reject(new Error(data.error || `Video upload failed (${xhr.status})`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during video upload'));
      xhr.send(formData);
    });
  },

  async getVideoStatus(mediaId: string): Promise<VideoProcessingStatus> {
    const res = await fetch(`/api/videos/${mediaId}/status`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to read video status');
    }
    return res.json();
  },

  async getVideos(params?: { site?: string; industry?: string; status?: string }): Promise<MediaItem[]> {
    const q = new URLSearchParams();
    if (params?.site) q.set('site', params.site);
    if (params?.industry) q.set('industry', params.industry);
    if (params?.status) q.set('status', params.status);
    const res = await fetch(`/api/videos?${q.toString()}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to load analyzed videos');
    return res.json();
  },

  async getVideoDetails(id: string): Promise<{
    media: MediaItem;
    analysis: any;
    frames: VideoFrameSummary[];
    persons: PersonDetection[];
    alerts: SafetyAlert[];
  }> {
    const res = await fetch(`/api/videos/${id}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to fetch video details');
    }
    return res.json();
  },

  async getVideoDetections(
    id: string,
    params?: { timestamp?: number; frame?: number; trackId?: string; tolerance?: number }
  ): Promise<{ analysisId: string; count: number; detections: PersonDetection[] }> {
    const q = new URLSearchParams();
    if (params?.timestamp !== undefined) q.set('timestamp', String(params.timestamp));
    if (params?.frame !== undefined) q.set('frame', String(params.frame));
    if (params?.trackId) q.set('trackId', params.trackId);
    if (params?.tolerance !== undefined) q.set('tolerance', String(params.tolerance));
    const res = await fetch(`/api/videos/${id}/detections?${q.toString()}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to fetch timestamped detections');
    }
    return res.json();
  },

  async askVideoChatbot(
    analysisOrMediaId: string,
    payload: { question: string; compareAnalysisId?: string | null }
  ): Promise<VideoRagResponse> {
    const res = await fetch(`/api/videos/${analysisOrMediaId}/chat`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Video RAG query failed');
    }
    return res.json();
  },

  async deleteVideo(id: string): Promise<void> {
    const res = await fetch(`/api/videos/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to delete video');
    }
  },

  // Analyses
  async getAnalysisReport(id: string): Promise<AnalysisReport> {
    const res = await fetch(`/api/analyses/${id}/report`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch analysis report');
    return res.json();
  },

  async reanalyzeMedia(mediaId: string, options?: { confidenceThreshold?: number; requiredPPE?: string[]; samplingRate?: number }): Promise<any> {
    const res = await fetch(`/api/analyses/${mediaId}/start`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(options || {}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to trigger re-analysis');
    }
    return res.json();
  },

  // Alerts & Violation Search/Filter
  async getAlerts(params?: {
    status?: string;
    severity?: string;
    ppe?: string;
    site?: string;
    department?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
    sort?: 'newest' | 'oldest' | 'severity';
  }): Promise<{ alerts: SafetyAlert[]; activeCount: number }> {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.severity) q.set('severity', params.severity);
    if (params?.ppe) q.set('ppe', params.ppe);
    if (params?.site) q.set('site', params.site);
    if (params?.department) q.set('department', params.department);
    if (params?.search) q.set('search', params.search);
    if (params?.dateFrom) q.set('dateFrom', params.dateFrom);
    if (params?.dateTo) q.set('dateTo', params.dateTo);
    if (params?.sort) q.set('sort', params.sort);
    const res = await fetch(`/api/alerts?${q.toString()}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch alerts');
    return res.json();
  },

  async updateAlert(id: string, updates: { status: string; notes?: string }): Promise<void> {
    const res = await fetch(`/api/alerts/${id}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update alert');
    }
  },

  // Worker tracks
  async getWorkerTracks(): Promise<WorkerTrack[]> {
    const res = await fetch('/api/tracks', {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch worker tracks');
    return res.json();
  },

  // Safety Policy
  async getSafetyPolicy(): Promise<{ id: string; version: string; industryType: string; config: SafetyPolicyConfig; updatedAt: string }> {
    const res = await fetch('/api/settings/ppe-policy', {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch safety policy');
    return res.json();
  },

  async updateSafetyPolicy(data: { version: string; industryType: string; config: SafetyPolicyConfig }): Promise<void> {
    const res = await fetch('/api/settings/ppe-policy', {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update policy');
    }
  },

  // Users (Admin only)
  async getUsers(): Promise<User[]> {
    const res = await fetch('/api/users', {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to fetch users');
    }
    return res.json();
  },

  async createUser(data: { email: string; name: string; role: string; password: string }): Promise<void> {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to create user');
    }
  },

  // ==================== DOCUMENT INTELLIGENCE & KNOWLEDGE BASE ====================
  async getDocIntelligenceStats(): Promise<DocIntelligenceDashboardStats> {
    const res = await fetch('/api/reports/dashboard-stats', {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch Document Intelligence statistics');
    return res.json();
  },

  async getInspectionReports(params?: { site?: string; status?: string; search?: string; sort?: string }): Promise<InspectionReportListItem[]> {
    const q = new URLSearchParams();
    if (params?.site) q.set('site', params.site);
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.sort) q.set('sort', params.sort);

    const res = await fetch(`/api/reports?${q.toString()}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch inspection reports');
    return res.json();
  },

  async getInspectionReport(id: string): Promise<InspectionReportDoc> {
    const res = await fetch(`/api/reports/${id}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch inspection report');
    return res.json();
  },

  async generateInspectionReport(analysisId: string, inspectorName?: string): Promise<{ message: string; report: InspectionReportDoc }> {
    const res = await fetch('/api/reports/generate', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ analysisId, inspectorName }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to generate inspection report');
    }
    return res.json();
  },

  async deleteInspectionReport(id: string): Promise<void> {
    const res = await fetch(`/api/reports/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Failed to delete inspection report');
  },

  async getKnowledgeDocuments(params?: { category?: string; search?: string }): Promise<KnowledgeDocument[]> {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.search) q.set('search', params.search);

    const res = await fetch(`/api/knowledge/documents?${q.toString()}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch knowledge documents');
    return res.json();
  },

  async getKnowledgeDocument(id: string): Promise<{ doc: KnowledgeDocument; chunks: KnowledgeChunk[] }> {
    const res = await fetch(`/api/knowledge/documents/${id}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch knowledge document details');
    return res.json();
  },

  async uploadKnowledgeDocument(formData: FormData): Promise<{ message: string; docId: string; chunkCount: number }> {
    const headers = getAuthHeaders(false);
    const res = await fetch('/api/knowledge/documents', {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to upload document');
    }
    return res.json();
  },

  async deleteKnowledgeDocument(id: string): Promise<void> {
    const res = await fetch(`/api/knowledge/documents/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Failed to delete knowledge document');
  },

  async askSafetyAssistant(question: string, inspectionContext?: any, documentId?: string): Promise<{ answer: string; citations: CitationSource[]; usedAI: boolean }> {
    const res = await fetch('/api/knowledge/chat', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ question, inspectionContext, documentId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Safety Assistant query failed');
    }
    return res.json();
  },

  async searchKnowledgeChunks(q: string): Promise<any[]> {
    const res = await fetch(`/api/knowledge/search?q=${encodeURIComponent(q)}`, {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) return [];
    return res.json();
  },

  // LangGraph Agentic Workflows
  async getAgenticWorkflowTopology(): Promise<{
    topology: { nodes: any[]; edges: any[]; framework: string };
    availableAnalyses: Array<{
      id: string;
      safety_score: number;
      confirmed_violations: number;
      original_name: string;
      site_name: string;
    }>;
    availableDocuments: Array<{
      id: string;
      title: string;
      category: string;
      chunk_count: number;
    }>;
  }> {
    const res = await fetch('/api/agentic-workflow/topology', {
      headers: getAuthHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to load LangGraph workflow topology');
    return res.json();
  },

  async runAgenticWorkflow(payload: {
    query: string;
    analysisId?: string | null;
    documentId?: string | null;
  }): Promise<any> {
    const res = await fetch('/api/agentic-workflow/run', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'LangGraph agentic workflow execution failed');
    }
    return res.json();
  },
};
