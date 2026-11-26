import React, { useState, useEffect } from 'react';
import {
  FileBarChart,
  ShieldCheck,
  ShieldAlert,
  Users,
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Clock,
  ArrowLeft,
  Eye,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Sparkles,
  Sliders,
  ChevronRight,
  HardHat,
  Layers,
  Send,
  Building2,
  Calendar,
  Award,
  FileText,
  FileCheck,
  FileVideo,
  Play,
  Film,
  GitCompare,
  MapPin,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../services/api';
import {
  AnalysisReport,
  PersonDetection,
  SafetyAlert,
  CitationSource,
  VideoRagCitation,
  MediaItem,
} from '../types';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

interface IndividualReportProps {
  analysisId: string | null;
  onBackToDashboard: () => void;
  onBackToGallery: () => void;
  onNavigateToInspectionReport?: (analysisId: string) => void;
}

export const IndividualReport: React.FC<IndividualReportProps> = ({
  analysisId,
  onBackToDashboard,
  onBackToGallery,
  onNavigateToInspectionReport,
}) => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const isDark = theme === 'dark';

  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // View controls
  const [viewMode, setViewMode] = useState<'overlay' | 'raw' | 'split'>('overlay');
  const [overlayOpacity, setOverlayOpacity] = useState<number>(0.95);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [customConf, setCustomConf] = useState(0.5);

  // Video player & frame timeline controls
  const originalVideoRef = React.useRef<HTMLVideoElement>(null);
  const annotatedVideoRef = React.useRef<HTMLVideoElement>(null);
  const [selectedFrameNumber, setSelectedFrameNumber] = useState<number | null>(null);
  const [frameDetections, setFrameDetections] = useState<PersonDetection[]>([]);
  const [loadingFrameDetections, setLoadingFrameDetections] = useState(false);
  const [otherVideos, setOtherVideos] = useState<MediaItem[]>([]);
  const [compareAnalysisId, setCompareAnalysisId] = useState<string>('');

  // AI Conversation State (strictly scoped to this image / video inspection)
  const [chatMessages, setChatMessages] = useState<
    Array<{
      id: string;
      role: 'user' | 'assistant';
      content: string;
      citations?: CitationSource[];
      videoCitations?: VideoRagCitation[];
      embeddingModelUsed?: string;
      usedAI?: boolean;
      isError?: boolean;
      timestamp: string;
    }>
  >([]);
  const [chatInput, setChatInput] = useState('');
  const [isAskingChat, setIsAskingChat] = useState(false);

  const formatVideoTs = (seconds: number) => {
    const s = Math.max(0, Math.round(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };

  const seekVideosTo = (seconds: number) => {
    const ts = Math.max(0, seconds);
    if (originalVideoRef.current) {
      originalVideoRef.current.currentTime = ts;
    }
    if (annotatedVideoRef.current) {
      annotatedVideoRef.current.currentTime = ts;
    }
  };

  const handleSelectFrame = async (frameNum: number, timestampSec: number) => {
    setSelectedFrameNumber(frameNum);
    seekVideosTo(timestampSec);
    if (!report) return;
    setLoadingFrameDetections(true);
    try {
      const res = await api.getVideoDetections(report.analysis.id, { frame: frameNum });
      setFrameDetections(res.detections || []);
    } catch {
      setFrameDetections(report.persons.filter((p) => p.frameNumber === frameNum));
    } finally {
      setLoadingFrameDetections(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [analysisId]);

  const loadReport = async () => {
    if (!analysisId) {
      try {
        const mediaList = await api.getMediaList();
        if (mediaList.length > 0 && mediaList[0].analysis_id) {
          const rep = await api.getAnalysisReport(mediaList[0].analysis_id);
          setReport(rep);
          if (rep.persons.length > 0) setSelectedWorkerId(rep.persons[0].id);
        } else {
          setError('No inspection records available. Please upload a workplace media file first.');
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load report');
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const rep = await api.getAnalysisReport(analysisId);
      setReport(rep);
      if (rep.persons.length > 0) setSelectedWorkerId(rep.persons[0].id);
      if (rep.media?.media_type === 'video') {
        setViewMode('split');
        if (rep.videoFrames && rep.videoFrames.length > 0) {
          setSelectedFrameNumber(rep.videoFrames[0].frameNumber);
          setFrameDetections(
            rep.persons.filter((p) => p.frameNumber === rep.videoFrames![0].frameNumber)
          );
        }
        api
          .getVideos({ status: 'completed' })
          .then((list) =>
            setOtherVideos((list || []).filter((v) => v.analysis_id && v.analysis_id !== rep.analysis.id))
          )
          .catch(() => setOtherVideos([]));
      }
    } catch (err: any) {
      setError(err.message || 'Report not found');
    } finally {
      setLoading(false);
    }
  };

  // Initialize image-specific or video-specific AI conversation when report loads
  useEffect(() => {
    if (report) {
      const isVid = report.media.media_type === 'video';
      const totalW = isVid
        ? report.analysis.unique_workers || report.analysis.total_persons || 0
        : report.persons.length;
      const violationsCount = report.analysis.confirmed_violations;
      const score = report.analysis.safety_score;

      const initialWelcome = isVid
        ? `Hello! I am the **SafeGuard.AI Video Analysis RAG Chatbot** for **${report.media.original_name}** (${report.media.site_name}).

This video was analyzed across **${report.analysis.frames_analyzed || report.videoFrames?.length || 0} frames** (${Number(report.media.duration_sec || 0).toFixed(1)}s duration) with **${totalW} tracked worker(s)**, **${violationsCount} violation(s)**, and a **${score}% Safety Score**.

Ask any question about timestamps, tracked workers, PPE categories, or compare against another analyzed video. Every answer is retrieved strictly from this video's vector-indexed analysis report.`
        : `Hello! I am the **SafeGuard.AI Safety Assistant** for **${report.media.original_name}** at ${report.media.site_name}.

This image was evaluated with a **${score}% Overall Safety Score** and **${violationsCount} confirmed violation${violationsCount === 1 ? '' : 's'}** across ${totalW} detected worker${totalW === 1 ? '' : 's'}.

I am grounded in this specific image's analysis and official OSHA regulations (including OSHA 1910.138 for gloves and OSHA 1910.135 for helmets). Ask me anything about this inspection!`;

      setChatMessages([
        {
          id: `welcome-${report.analysis.id}`,
          role: 'assistant',
          content: initialWelcome,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }
  }, [report?.analysis.id]);

  const handleSendChat = async (questionText?: string) => {
    const query = (questionText || chatInput).trim();
    if (!query || !report) return;

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user' as const,
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setIsAskingChat(true);

    if (report.media.media_type === 'video') {
      try {
        const res = await api.askVideoChatbot(report.analysis.id, {
          question: query,
          compareAnalysisId: compareAnalysisId || null,
        });
        setChatMessages((prev) => [
          ...prev,
          {
            id: `bot-${Date.now()}`,
            role: 'assistant' as const,
            content: res.answer,
            videoCitations: res.citations,
            embeddingModelUsed: res.embeddingModelUsed,
            usedAI: true,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } catch (err: any) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `bot-${Date.now()}`,
            role: 'assistant' as const,
            content: `Video RAG Error: ${err.message}. Configure GEMINI_API_KEY on the backend to enable vector RAG responses.`,
            isError: true,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      } finally {
        setIsAskingChat(false);
      }
      return;
    }

    try {
      const violationItems: any[] = [];
      report.persons.forEach((w) => {
        Object.entries(w.ppeChecks).forEach(([item, check]) => {
          if (check.status === 'violation') {
            violationItems.push({
              workerTrackId: w.trackId,
              item,
              severity: item === 'helmet' ? 'Critical' : item === 'vest' ? 'High' : 'Medium',
              status: check.status,
              label: check.label,
              confidence: check.confidence,
            });
          }
        });
      });

      const compliantCount = report.persons.filter((p) => p.complianceStatus === 'Compliant').length;

      const inspectionContext = {
        analysisId: report.analysis.id,
        mediaName: report.media.original_name,
        siteName: report.media.site_name,
        industry: report.media.industry,
        totalPersons: report.persons.length,
        compliantPersons: compliantCount,
        safetyScore: report.analysis.safety_score,
        riskScore: report.analysis.risk_score,
        riskLevel: report.analysis.risk_level,
        violations: violationItems,
      };

      const res = await api.askSafetyAssistant(query, inspectionContext);

      const botMsg = {
        id: `bot-${Date.now()}`,
        role: 'assistant' as const,
        content: res.answer,
        citations: res.citations,
        usedAI: res.usedAI,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setChatMessages((prev) => [...prev, botMsg]);
    } catch (err: any) {
      const errorMsg = {
        id: `bot-${Date.now()}`,
        role: 'assistant' as const,
        content: `Could not process query: ${err.message}. Please try again.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setChatMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsAskingChat(false);
    }
  };

  const handleReanalyze = async () => {
    if (!report) return;
    setIsReanalyzing(true);
    try {
      await api.reanalyzeMedia(report.media.id, {
        confidenceThreshold: customConf,
      });
      await loadReport();
      showToast('Re-analysis complete. Metrics refreshed.', 'success');
    } catch (err: any) {
      showToast(`Re-analysis failed: ${err.message}`, 'error');
    } finally {
      setIsReanalyzing(false);
    }
  };

  const handleExportCSV = () => {
    if (!report) return;
    const headers = [
      'Analysis ID',
      'Media Name',
      'Site Name',
      'Industry',
      'Worker Track ID',
      'Compliance Status',
      'PPE Item',
      'PPE Status',
      'Model Confidence',
      'Overall Safety Score',
      'Timestamp',
    ];

    const rows: string[][] = [];
    report.persons.forEach((w) => {
      Object.entries(w.ppeChecks).forEach(([item, check]) => {
        rows.push([
          report.analysis.id,
          `"${report.media.original_name}"`,
          `"${report.media.site_name}"`,
          `"${report.media.industry}"`,
          w.trackId,
          w.complianceStatus,
          item,
          check.status,
          `${Math.round(check.confidence * 100)}%`,
          `${report.analysis.safety_score}%`,
          report.analysis.created_at,
        ]);
      });
    });

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `SafeGuardAI_Inspection_${report.analysis.id}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Inspection report CSV exported.', 'success');
  };

  const handlePrintPDF = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="p-12 flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <div className="w-10 h-10 border-3 border-teal-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium text-slate-400">Loading Inspection &amp; YOLOv8 Detection Records...</p>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="p-8 max-w-xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-full bg-red-500/10 text-red-500 border border-red-500/20 flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-semibold">Report Unavailable</h3>
        <p className="text-xs text-slate-400">{error || 'Could not locate analysis records.'}</p>
        <button
          onClick={onBackToGallery}
          className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-medium cursor-pointer"
        >
          Return to Reports Gallery
        </button>
      </div>
    );
  }

  const { analysis, media, persons, alerts, videoFrames = [] } = report;
  const isVideoReport = media.media_type === 'video';
  const selectedWorker = persons.find((p) => p.id === selectedWorkerId) || persons[0];

  // Compliant vs Non-compliant calculation (track-level for video, person-level for image)
  const uniqueTracksMap = new Map<string, boolean>();
  if (isVideoReport) {
    persons.forEach((p) => {
      const tid = p.trackId || p.id;
      const hasViol = p.complianceStatus === 'Violation detected';
      uniqueTracksMap.set(tid, Boolean(uniqueTracksMap.get(tid)) || hasViol);
    });
  }

  const totalWorkers = isVideoReport
    ? Number(analysis.unique_workers || uniqueTracksMap.size || analysis.total_persons || 0)
    : persons.length;
  const nonCompliantWorkers = isVideoReport
    ? Array.from(uniqueTracksMap.values()).filter(Boolean).length
    : persons.filter((p) => p.complianceStatus === 'Violation detected').length;
  const compliantWorkers = Math.max(0, totalWorkers - nonCompliantWorkers);

  // Exact PPE Category Counts (never defaulting unsupported/unavailable classes to 100%)
  const ppeCategories = [
    { key: 'helmet', label: 'Helmet' },
    { key: 'vest', label: 'Safety Vest' },
    { key: 'gloves', label: 'Gloves' },
    { key: 'safety_shoes', label: 'Safety Shoes' },
    { key: 'goggles', label: 'Goggles' },
  ];

  const categoryComplianceData = ppeCategories.map((cat) => {
    let checked = 0;
    let compliant = 0;
    let violations = 0;
    let unverified = 0;
    let unsupported = 0;
    persons.forEach((p) => {
      const check = p.ppeChecks[cat.key];
      if (!check) return;
      if (check.status === 'unsupported') {
        unsupported++;
      } else if (check.status === 'unverified') {
        unverified++;
      } else if (check.status === 'compliant') {
        checked++;
        compliant++;
      } else if (check.status === 'violation') {
        checked++;
        violations++;
      }
    });
    const availability: 'Evaluated' | 'Unsupported' | 'Unavailable' =
      checked > 0 ? 'Evaluated' : unsupported > 0 ? 'Unsupported' : 'Unavailable';
    const complianceRate = checked > 0 ? Math.round((compliant / checked) * 100) : 0;
    return {
      key: cat.key,
      category: cat.label,
      compliant,
      violations,
      unverified,
      unsupported,
      availability,
      complianceRate,
    };
  });

  // Compliance Donut Data
  const totalEvaluatedChecks = categoryComplianceData.reduce(
    (sum, c) => sum + c.compliant + c.violations,
    0
  );
  const totalCompliantChecks = categoryComplianceData.reduce((sum, c) => sum + c.compliant, 0);
  const complianceRate =
    totalEvaluatedChecks > 0
      ? Math.round((totalCompliantChecks / totalEvaluatedChecks) * 100)
      : analysis.metadata?.totalApplicableChecks
      ? Math.round(
          ((analysis.metadata.totalApplicableChecks - analysis.confirmed_violations) /
            analysis.metadata.totalApplicableChecks) *
            100
        )
      : analysis.safety_score;

  const complianceDonutData = [
    { name: 'Compliant Checks', value: Math.max(0, complianceRate) },
    { name: 'Violations', value: Math.max(0, 100 - complianceRate) },
  ];

  // Worker Pie Data
  const workerPieData = [
    { name: 'Compliant Workers', value: compliantWorkers },
    { name: 'Non-Compliant Workers', value: nonCompliantWorkers },
  ];

  // List of all detected violations for Risk Table
  const detectedIssuesList: Array<{
    id: string;
    worker: string;
    trackId: string;
    frameNumber: number;
    timestampSec: number;
    ppeCategory: string;
    severity: string;
    riskExplanation: string;
    confidence: number;
    correctiveAction: string;
  }> = [];

  persons.forEach((w, idx) => {
    Object.entries(w.ppeChecks).forEach(([item, check]) => {
      if (check.status === 'violation') {
        let explanation = 'Exposure to potential industrial hazard without mandatory protective equipment.';
        let action = 'Issue compliant PPE and halt work in active zone.';
        let sev = 'High';

        if (item === 'gloves') {
          sev = 'High';
          explanation = 'Bare hands detected. High risk of skin lacerations, chemical exposure, or thermal burns during handling.';
          action = 'Immediately provide ANSI/ISEA 105 certified cut or chemical-resistant safety gloves.';
        } else if (item === 'helmet') {
          sev = 'Critical';
          explanation = 'Unshielded head in designated hardhat zone. Risk of trauma from falling debris or structural impact.';
          action = 'Halt task immediately. Issue ANSI Z89.1 certified Type I/II protective helmet before re-entry.';
        } else if (item === 'vest') {
          sev = 'High';
          explanation = 'Absence of high-visibility safety garment. Operator blind spots and vehicle collision hazards.';
          action = 'Equip worker with ANSI/ISEA 107 Class 2 or Class 3 reflective apparel.';
        } else if (item === 'safety_shoes') {
          sev = 'Medium';
          explanation = 'Worker wearing standard non-reinforced footwear. Crushing injury hazards from falling/rolling stock.';
          action = 'Mandate ASTM F2413 compliant steel-toe or composite safety boots.';
        } else if (item === 'goggles') {
          sev = 'Critical';
          explanation = 'Unprotected eyes in proximity to flying fragments, dust, or fluid chemical splashes.';
          action = 'Provide ANSI Z87.1 certified impact glasses or chemical splash goggles.';
        }

        detectedIssuesList.push({
          id: `${w.id}-${item}-${w.frameNumber}`,
          worker: isVideoReport ? w.trackId : `Worker #${idx + 1} (${w.trackId})`,
          trackId: w.trackId,
          frameNumber: w.frameNumber || 1,
          timestampSec: Number(w.timestampSec || 0),
          ppeCategory: item.replace('_', ' ').toUpperCase(),
          severity: sev,
          riskExplanation: explanation,
          confidence: Math.round(check.confidence * 100),
          correctiveAction: action,
        });
      }
    });
  });

  return (
    <div className={`p-6 max-w-7xl mx-auto space-y-8 ${isDark ? 'text-slate-100' : 'text-slate-900'} print:p-0 print:space-y-4`}>
      {/* ==================== TOP NAVIGATION BAR ==================== */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl border transition-colors shadow-xs print:hidden ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToGallery}
            className={`p-2 rounded-xl border transition-colors flex items-center gap-1.5 text-xs font-semibold ${
              isDark
                ? 'border-slate-800 hover:bg-slate-800 text-slate-300'
                : 'border-slate-200 hover:bg-slate-100 text-slate-700'
            }`}
            title="Return to Reports Gallery"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to All Reports</span>
          </button>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold font-mono px-2.5 py-0.5 rounded bg-teal-500/10 text-teal-400 border border-teal-500/20">
                {analysis.id}
              </span>
              <span className="text-xs font-bold truncate max-w-xs">{media.original_name}</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
              <span>{media.site_name}</span>
              <span>·</span>
              <span>{media.industry}</span>
              <span>·</span>
              <span>{new Date(analysis.created_at).toLocaleString()}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigateToInspectionReport && (
            <button
              onClick={() => onNavigateToInspectionReport(analysis.id)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-teal-600 to-indigo-600 hover:from-teal-500 hover:to-indigo-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-all cursor-pointer"
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Full 8-Section Audit Doc</span>
            </button>
          )}

          <a
            href={`/api/reports/${analysis.id}/export/pdf`}
            download={`SafeGuardAI_Inspection_${analysis.id}.pdf`}
            onClick={() => showToast('Downloading PDF inspection report...', 'success')}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Report (PDF)</span>
          </a>

          <a
            href={`/api/reports/${analysis.id}/export/excel`}
            download={`SafeGuardAI_Inspection_${analysis.id}.xlsx`}
            onClick={() => showToast('Downloading Excel (.xlsx) inspection report...', 'success')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
              isDark ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel</span>
          </a>

          <button
            onClick={handleExportCSV}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
              isDark ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            <span>CSV</span>
          </button>

          <button
            onClick={handlePrintPDF}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
              isDark ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
            title="Print view"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          <button
            onClick={handleReanalyze}
            disabled={isReanalyzing}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
              isDark ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700' : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isReanalyzing ? 'animate-spin' : ''}`} />
            <span>{isReanalyzing ? 'Re-running...' : 'Reanalyze'}</span>
          </button>
        </div>
      </div>

      {/* ==================== A. MEDIA OVERVIEW & VISUALIZER ==================== */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-teal-500/20 text-teal-600 font-bold text-xs flex items-center justify-center">
              A
            </span>
            <h2 className="text-base font-bold">
              {isVideoReport
                ? 'Video Overview & Annotated Detection Stream'
                : 'Image Overview & Visual Detections'}
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            {isVideoReport ? `${analysis.model_name} · Frame-by-Frame Tracking` : 'YOLOv8 Edge Detections Overlay'}
          </span>
        </div>

        <div
          className={`rounded-2xl border p-5 shadow-xs space-y-4 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                {isVideoReport ? (
                  <FileVideo className="w-4 h-4 text-blue-600" />
                ) : (
                  <Eye className="w-4 h-4 text-teal-500" />
                )}
                Workplace Surveillance Feed · {media.original_name}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Uploaded: {new Date(media.created_at).toLocaleString()} · Analyzed: {new Date(analysis.created_at).toLocaleString()}
                {isVideoReport && media.duration_sec
                  ? ` · Duration: ${Number(media.duration_sec).toFixed(1)}s @ ${Number(media.fps || 0).toFixed(1)} fps`
                  : ''}
              </p>
            </div>

            {/* View Mode Switcher */}
            <div className={`flex items-center gap-1 p-1 rounded-xl text-xs font-medium ${isDark ? 'bg-slate-950 border border-slate-800' : 'bg-slate-100'}`}>
              <button
                onClick={() => setViewMode('split')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'split' ? 'bg-teal-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Side-by-Side
              </button>
              <button
                onClick={() => setViewMode('overlay')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'overlay' ? 'bg-teal-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isVideoReport ? 'Annotated Video' : 'Annotated Overlay'}
              </button>
              <button
                onClick={() => setViewMode('raw')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'raw' ? 'bg-teal-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isVideoReport ? 'Original Video' : 'Clean Raw Image'}
              </button>
            </div>
          </div>

          {isVideoReport ? (
            <div className="space-y-4">
              {viewMode === 'split' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-200 flex flex-col">
                    <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-700">
                      <span>ORIGINAL UPLOADED VIDEO</span>
                      <span className="font-mono text-slate-500">{Number(media.duration_sec || 0).toFixed(1)}s</span>
                    </div>
                    <video
                      ref={originalVideoRef}
                      src={media.file_path}
                      controls
                      className="w-full aspect-video object-contain bg-black"
                    />
                  </div>
                  <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-teal-200 flex flex-col">
                    <div className="px-3 py-2 bg-teal-50 border-b border-teal-200 flex items-center justify-between text-[11px] font-bold text-teal-800">
                      <span>AI ANNOTATED VIDEO (BOUNDING BOXES)</span>
                      <span className="font-mono text-teal-700">{analysis.frames_analyzed || videoFrames.length} Frames</span>
                    </div>
                    {media.annotated_video_path ? (
                      <video
                        ref={annotatedVideoRef}
                        src={media.annotated_video_path}
                        controls
                        className="w-full aspect-video object-contain bg-black"
                      />
                    ) : media.processed_path ? (
                      <img
                        src={media.processed_path}
                        alt="Annotated preview frame"
                        className="w-full aspect-video object-contain bg-slate-900"
                      />
                    ) : (
                      <div className="w-full aspect-video flex items-center justify-center text-xs text-slate-400">
                        Annotated stream unavailable
                      </div>
                    )}
                  </div>
                </div>
              ) : viewMode === 'overlay' ? (
                <div className="relative rounded-xl overflow-hidden bg-black border border-teal-200">
                  {media.annotated_video_path ? (
                    <video
                      ref={annotatedVideoRef}
                      src={media.annotated_video_path}
                      controls
                      className="w-full max-h-[500px] object-contain mx-auto"
                    />
                  ) : (
                    <img
                      src={media.processed_path || media.file_path}
                      alt="Annotated preview frame"
                      className="w-full max-h-[500px] object-contain mx-auto"
                    />
                  )}
                </div>
              ) : (
                <div className="relative rounded-xl overflow-hidden bg-black border border-slate-200">
                  <video
                    ref={originalVideoRef}
                    src={media.file_path}
                    controls
                    className="w-full max-h-[500px] object-contain mx-auto"
                  />
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Opacity slider */}
              {viewMode === 'overlay' && (
                <div className={`flex items-center justify-between px-3.5 py-2 rounded-xl text-xs ${isDark ? 'bg-slate-950/70 border border-slate-800' : 'bg-slate-50 border border-slate-200'}`}>
                  <span className="text-slate-500 font-medium">YOLOv8 Detection Overlay Opacity:</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="0.3"
                      max="1.0"
                      step="0.05"
                      value={overlayOpacity}
                      onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                      className="w-28 accent-teal-500 cursor-pointer"
                    />
                    <span className="font-mono font-bold">{Math.round(overlayOpacity * 100)}%</span>
                  </div>
                </div>
              )}

              {/* Full Color Original Image Display (never blacked out) */}
              {viewMode === 'split' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className={`relative rounded-xl overflow-hidden flex items-center justify-center border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
                    <img src={media.file_path} alt="Raw surveillance feed" className="w-full h-auto object-contain max-h-[460px]" />
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded text-[10px] font-bold bg-white/95 text-slate-800 border border-slate-200 shadow-xs">
                      RAW ORIGINAL IMAGE
                    </span>
                  </div>
                  <div className={`relative rounded-xl overflow-hidden flex items-center justify-center border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
                    <img src={media.processed_path || media.file_path} alt="YOLOv8 Annotated" className="w-full h-auto object-contain max-h-[460px]" />
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded text-[10px] font-bold bg-teal-600 text-white shadow-xs">
                      YOLOv8 ANNOTATED
                    </span>
                  </div>
                </div>
              ) : (
                <div className={`relative rounded-xl overflow-hidden border min-h-[380px] flex items-center justify-center ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'}`}>
                  <img
                    src={media.file_path}
                    alt="Workplace Surveillance Feed"
                    className="w-full h-auto max-h-[500px] object-contain"
                  />

                  {viewMode === 'overlay' && (
                    <svg
                      viewBox="0 0 1280 720"
                      className="absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-200"
                      style={{ opacity: overlayOpacity }}
                    >
                      <rect x="16" y="16" width="380" height="38" fill="rgba(15, 23, 42, 0.90)" rx="6" stroke="#334155" strokeWidth="1" />
                      <circle cx="34" cy="35" r="5" fill="#10b981" />
                      <text x="48" y="32" fill="#f8fafc" fontFamily="system-ui, sans-serif" fontSize="11" fontWeight="bold">
                        YOLOv8 PPE ANALYZER · REAL-TIME DETECTION
                      </text>
                      <text x="48" y="45" fill="#94a3b8" fontFamily="system-ui, sans-serif" fontSize="9">
                        {media.site_name} · {persons.length} Visible Personnel
                      </text>

                      {persons.map((w, idx) => {
                        const isSelected = selectedWorker?.id === w.id;
                        const { x, y, width: bw, height: bh } = w.bbox;
                        const isViolation = w.complianceStatus === 'Violation detected';
                        const isCompliant = w.complianceStatus === 'Compliant';
                        const borderColor = isSelected
                          ? '#38bdf8'
                          : isViolation
                          ? '#ef4444'
                          : isCompliant
                          ? '#10b981'
                          : '#f59e0b';
                        const bgHeader = isViolation
                          ? 'rgba(239, 68, 68, 0.92)'
                          : isCompliant
                          ? 'rgba(16, 185, 129, 0.92)'
                          : 'rgba(245, 158, 11, 0.92)';

                        return (
                          <g key={w.id}>
                            <rect
                              x={x}
                              y={y}
                              width={bw}
                              height={bh}
                              fill={isSelected ? 'rgba(56, 189, 248, 0.12)' : 'rgba(15, 23, 42, 0.05)'}
                              stroke={borderColor}
                              strokeWidth={isSelected ? 4 : 3}
                              rx="4"
                            />
                            <rect
                              x={x}
                              y={Math.max(10, y - 26)}
                              width={Math.max(220, bw)}
                              height={24}
                              fill={bgHeader}
                              rx="4"
                            />
                            <text
                              x={x + 6}
                              y={Math.max(10, y - 26) + 16}
                              fill="#ffffff"
                              fontFamily="system-ui, sans-serif"
                              fontSize="10"
                              fontWeight="bold"
                            >
                              Worker #{idx + 1} [{w.trackId}] · {w.complianceStatus}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}
                </div>
              )}
            </>
          )}

          {/* Legend Strip */}
          <div className={`flex flex-wrap items-center justify-between text-xs p-3 rounded-xl border ${isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
            <span className="font-semibold">Detection Legend:</span>
            <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
              <span className="w-3 h-3 rounded-sm bg-emerald-500" /> Compliant PPE (Verified)
            </span>
            <span className="flex items-center gap-1.5 text-red-600 font-medium">
              <span className="w-3 h-3 rounded-sm bg-red-500" /> Confirmed Violation (Alert)
            </span>
            <span className="flex items-center gap-1.5 text-amber-600 font-medium">
              <span className="w-3 h-3 rounded-sm bg-amber-500" /> Unable to Verify (Occluded)
            </span>
          </div>
        </div>
      </section>

      {/* ==================== B. SAFETY ANALYSIS METRICS ==================== */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-teal-500/20 text-teal-600 font-bold text-xs flex items-center justify-center">
              B
            </span>
            <h2 className="text-base font-bold">Safety Analysis &amp; Compliance Audit</h2>
          </div>
          <span className="text-xs text-slate-500">Exact Database Calculation Values</span>
        </div>

        <div className={`grid grid-cols-2 ${isVideoReport ? 'md:grid-cols-3 lg:grid-cols-6' : 'md:grid-cols-4'} gap-4`}>
          {/* Overall Safety Score */}
          <div className={`p-5 rounded-2xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Overall Safety Score</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span
                className={`text-3xl font-extrabold ${
                  analysis.safety_score >= 85
                    ? 'text-emerald-600'
                    : analysis.safety_score >= 70
                    ? 'text-amber-600'
                    : 'text-red-600'
                }`}
              >
                {analysis.safety_score}%
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">OSHA Weighted Algorithm</p>
          </div>

          {/* Compliance Percentage */}
          <div className={`p-5 rounded-2xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">PPE Compliance %</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-extrabold text-teal-600">{complianceRate}%</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Evaluated PPE checks</p>
          </div>

          {/* Compliant vs Non-Compliant Workers */}
          <div className={`p-5 rounded-2xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isVideoReport ? 'Unique Workers' : 'Workers Status'}
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-extrabold text-emerald-600">{compliantWorkers}</span>
              <span className="text-xs text-slate-500">/ {totalWorkers} Compliant</span>
            </div>
            <p className={`text-[11px] mt-1 ${nonCompliantWorkers > 0 ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
              {nonCompliantWorkers > 0 ? `${nonCompliantWorkers} non-compliant worker(s)` : '100% compliant personnel'}
            </p>
          </div>

          {/* Confirmed Violations & Risk Level */}
          <div className={`p-5 rounded-2xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Violations &amp; Risk</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className={`text-3xl font-extrabold ${analysis.confirmed_violations > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                {analysis.confirmed_violations}
              </span>
              <span className="text-xs font-bold text-slate-500">({analysis.risk_level} Risk)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">{analysis.risk_score}% Workplace Risk Index</p>
          </div>

          {isVideoReport && (
            <>
              <div className="p-5 rounded-2xl border bg-white border-slate-200 shadow-xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Frames Analyzed</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-3xl font-extrabold text-blue-600">
                    {analysis.frames_analyzed || videoFrames.length}
                  </span>
                  <span className="text-xs text-slate-500">/ {media.total_frames || analysis.frames_analyzed || 0}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Sampling: {analysis.sampling_rate || analysis.metadata?.samplingRate || 1} fps
                </p>
              </div>

              <div className="p-5 rounded-2xl border bg-white border-slate-200 shadow-xs">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Video Duration</span>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-3xl font-extrabold text-slate-900">
                    {Number(media.duration_sec || 0).toFixed(1)}s
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {analysis.total_observations || persons.length} worker observations
                </p>
              </div>
            </>
          )}
        </div>

        {/* PPE Category-Wise Statistics Table (explicitly shows Unsupported/Unavailable if not detected) */}
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              PPE Category-Wise Statistics
            </h3>
            <span className="text-[11px] text-slate-500">
              Categories without reliable detections are marked Unavailable / Unsupported
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-white">
                  <th className="py-2.5 px-4 font-semibold">PPE Category</th>
                  <th className="py-2.5 px-4 font-semibold text-center">Compliant</th>
                  <th className="py-2.5 px-4 font-semibold text-center">Violations</th>
                  <th className="py-2.5 px-4 font-semibold text-center">Unverified</th>
                  <th className="py-2.5 px-4 font-semibold text-center">Compliance %</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Detection Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categoryComplianceData.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{row.category}</td>
                    <td className="py-2.5 px-4 text-center font-mono text-emerald-700 font-semibold">
                      {row.availability === 'Evaluated' ? row.compliant : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono text-red-600 font-semibold">
                      {row.availability === 'Evaluated' ? row.violations : '-'}
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono text-amber-600">
                      {row.unverified}
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono font-bold text-slate-900">
                      {row.availability === 'Evaluated' ? `${row.complianceRate}%` : 'N/A'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {row.availability === 'Evaluated' ? (
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            row.violations === 0
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                        >
                          {row.violations === 0 ? 'Compliant' : 'Violation Detected'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                          {row.availability}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ==================== C. VISUAL CHARTS ==================== */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-teal-500/20 text-teal-400 font-bold text-xs flex items-center justify-center">
              C
            </span>
            <h2 className="text-base font-bold">Visual Analytics &amp; Compliance Charts</h2>
          </div>
          <span className="text-xs text-slate-400">Categorical Breakdown</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Chart 1: Donut Chart - Overall PPE Compliance */}
          <div
            className={`p-5 rounded-2xl border space-y-3 flex flex-col justify-between ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">PPE Compliance Ratio</h3>
              <p className="text-xs text-slate-400 mt-0.5">Compliant gear checks vs. identified non-compliance</p>
            </div>

            <div className="h-56 relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={complianceDonutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    <Cell fill="#14b8a6" />
                    <Cell fill="#ef4444" />
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute text-center">
                <span className="text-2xl font-bold block">{complianceRate}%</span>
                <span className="text-[10px] text-slate-400 uppercase tracking-wider">Compliance</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-teal-400 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-500" /> Compliant: {complianceRate}%
              </span>
              <span className="flex items-center gap-1.5 text-red-400 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Violations: {100 - complianceRate}%
              </span>
            </div>
          </div>

          {/* Chart 2: Worker Compliance Status */}
          <div
            className={`p-5 rounded-2xl border space-y-3 flex flex-col justify-between ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Worker Safety Audit</h3>
              <p className="text-xs text-slate-400 mt-0.5">Compliant versus non-compliant workforce distribution</p>
            </div>

            <div className="h-56 relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={workerPieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={72}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    <Cell fill="#10b981" />
                    <Cell fill="#f43f5e" />
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute text-center">
                <span className="text-2xl font-bold block">{totalWorkers}</span>
                <span className="text-[10px] text-slate-400 uppercase tracking-wider">Total Workers</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> {compliantWorkers} Compliant
              </span>
              <span className="flex items-center gap-1.5 text-rose-400 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> {nonCompliantWorkers} Missing PPE
              </span>
            </div>
          </div>

          {/* Chart 3: Category-wise Compliance Bar Chart */}
          <div
            className={`p-5 rounded-2xl border space-y-3 flex flex-col justify-between md:col-span-2 lg:col-span-1 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Category Compliance Rates</h3>
              <p className="text-xs text-slate-400 mt-0.5">Compliance rate by mandatory gear category</p>
            </div>

            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryComplianceData} layout="vertical" margin={{ top: 5, right: 15, left: 10, bottom: 5 }}>
                  <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="category" width={85} tick={{ fontSize: 10 }} />
                  <Tooltip formatter={(value: any) => [`${value}% Compliance`, 'Rate']} />
                  <Bar dataKey="complianceRate" fill="#0d9488" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-700/40">
              <span>Low Compliance (&lt;80%): Alert</span>
              <span className="text-emerald-400 font-semibold">Goal: 100% Zero Harm</span>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== C.5 VIDEO FRAME TIMELINE GALLERY ==================== */}
      {isVideoReport && videoFrames.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                F
              </span>
              <h2 className="text-base font-bold">Frame-by-Frame Video Timeline &amp; Detections</h2>
            </div>
            <span className="text-xs text-slate-500">
              Click any analyzed frame to jump the video players &amp; inspect detections
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 max-h-80 overflow-y-auto pr-1">
              {videoFrames.map((f) => {
                const isSelected = selectedFrameNumber === f.frameNumber;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleSelectFrame(f.frameNumber, f.timestampSec)}
                    className={`rounded-xl border overflow-hidden text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/40'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="relative aspect-video bg-slate-100 overflow-hidden">
                      {f.frameImagePath ? (
                        <img
                          src={f.frameImagePath}
                          alt={`Frame ${f.frameNumber}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400 text-[10px]">
                          Frame #{f.frameNumber}
                        </div>
                      )}
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/85 text-white font-mono text-[10px] font-bold">
                        {formatVideoTs(f.timestampSec)}
                      </span>
                      <span
                        className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          f.violationsCount > 0
                            ? 'bg-red-600 text-white'
                            : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {f.violationsCount > 0 ? `${f.violationsCount} Viol` : 'OK'}
                      </span>
                    </div>
                    <div className="p-2 text-[10px]">
                      <div className="flex items-center justify-between font-semibold text-slate-800">
                        <span>Frame #{f.frameNumber}</span>
                        <span className="font-mono text-slate-500">{f.workersCount} W</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedFrameNumber !== null && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-900">
                    Detections at Frame #{selectedFrameNumber} (
                    {formatVideoTs(
                      videoFrames.find((vf) => vf.frameNumber === selectedFrameNumber)?.timestampSec || 0
                    )}
                    )
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {loadingFrameDetections
                      ? 'Querying database...'
                      : `${frameDetections.length} tracked worker(s)`}
                  </span>
                </div>
                {frameDetections.length === 0 ? (
                  <p className="text-xs text-slate-500">No workers detected in this sampled frame.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {frameDetections.map((det) => (
                      <div
                        key={det.id}
                        className={`px-3 py-2 rounded-lg border text-[11px] space-y-1 bg-white ${
                          det.complianceStatus === 'Violation detected'
                            ? 'border-red-200'
                            : 'border-emerald-200'
                        }`}
                      >
                        <div className="font-bold text-slate-900 flex items-center gap-2">
                          <span className="font-mono text-teal-700">{det.trackId}</span>
                          <span
                            className={`text-[10px] font-bold ${
                              det.complianceStatus === 'Violation detected'
                                ? 'text-red-600'
                                : 'text-emerald-700'
                            }`}
                          >
                            {det.complianceStatus}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(det.ppeChecks || {}).map(([k, chk]) => (
                            <span
                              key={k}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                chk.status === 'violation'
                                  ? 'bg-red-50 text-red-700'
                                  : chk.status === 'compliant'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {k}: {chk.status} ({Math.round((chk.confidence || 0) * 100)}%)
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ==================== D. RISK ANALYSIS TABLE ==================== */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-teal-500/20 text-teal-600 font-bold text-xs flex items-center justify-center">
              D
            </span>
            <h2 className="text-base font-bold">Risk Analysis &amp; Detected Safety Issues</h2>
          </div>
          <span className="text-xs text-slate-500">{detectedIssuesList.length} Active Non-Compliance Items</span>
        </div>

        <div
          className={`rounded-2xl border overflow-hidden shadow-xs ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          {detectedIssuesList.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <h4 className="text-sm font-semibold">Zero Safety Violations Detected</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                All personnel observed in this {isVideoReport ? 'video' : 'image'} complied with evaluated PPE protocols.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className={`border-b ${isDark ? 'bg-slate-950/70 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                    <th className="py-3 px-4 font-semibold">Personnel</th>
                    {isVideoReport && <th className="py-3 px-4 font-semibold">Timestamp / Frame</th>}
                    <th className="py-3 px-4 font-semibold">Safety Issue / PPE</th>
                    <th className="py-3 px-4 font-semibold">Severity</th>
                    <th className="py-3 px-4 font-semibold">Risk Explanation</th>
                    <th className="py-3 px-4 font-semibold text-center">Confidence</th>
                    <th className="py-3 px-4 font-semibold">Recommended Corrective Action</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200'}`}>
                  {detectedIssuesList.map((issue) => (
                    <tr key={issue.id} className={`${isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/80'} transition-colors`}>
                      <td className="py-3 px-4 font-medium whitespace-nowrap">
                        <span className="font-mono text-teal-700">{issue.worker}</span>
                      </td>
                      {isVideoReport && (
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleSelectFrame(issue.frameNumber, issue.timestampSec)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-mono text-[11px] font-semibold cursor-pointer"
                            title="Jump video to this violation timestamp"
                          >
                            <Play className="w-3 h-3" />
                            <span>
                              {formatVideoTs(issue.timestampSec)} · F#{issue.frameNumber}
                            </span>
                          </button>
                        </td>
                      )}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                          {issue.ppeCategory}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            issue.severity === 'Critical'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {issue.severity}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-xs text-slate-700 leading-snug">
                        {issue.riskExplanation}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-teal-600">
                        {issue.confidence}%
                      </td>
                      <td className="py-3 px-4 max-w-sm text-slate-600 leading-snug">
                        {issue.correctiveAction}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* ==================== E. VIDEO / IMAGE RAG ASSISTANT ==================== */}
      <section className="space-y-4 print:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-teal-500/20 text-teal-600 font-bold text-xs flex items-center justify-center">
              E
            </span>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-600" />
              {isVideoReport ? 'Video Analysis RAG Chatbot' : 'Ask AI About This Inspection'}
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            {isVideoReport
              ? 'Vector-Indexed SQLite Chunks · Grounded in Video Report'
              : 'Grounded in this Image & OSHA Standards'}
          </span>
        </div>

        <div
          className={`rounded-2xl border p-5 shadow-xs space-y-4 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          {/* Header Explanation + Optional Video Comparison Selector */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <p className="text-xs text-slate-600">
              {isVideoReport ? (
                <>
                  Ask natural-language questions about <strong>{media.original_name}</strong>. Responses use vector embeddings &amp; similarity retrieval strictly scoped to this video&apos;s extracted frames, worker tracks, and PPE breakdown.
                </>
              ) : (
                <>
                  This conversational safety advisor is directly connected to <strong>{media.original_name}</strong>. It analyzes the detected workers, missing PPE, and cross-references your knowledge base and OSHA regulations.
                </>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isVideoReport && otherVideos.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs">
                  <GitCompare className="w-3.5 h-3.5 text-blue-600" />
                  <select
                    value={compareAnalysisId}
                    onChange={(e) => setCompareAnalysisId(e.target.value)}
                    aria-label="Compare with another analyzed video"
                    className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 font-medium focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Single Video Scope</option>
                    {otherVideos.map((ov) => (
                      <option key={ov.analysis_id} value={ov.analysis_id!}>
                        Compare: {ov.original_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <span className="px-2.5 py-1 rounded text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                {isVideoReport ? 'Video Vector RAG' : 'Live RAG Assistant'}
              </span>
            </div>
          </div>

          {/* Quick Suggested Questions */}
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block mb-2">Suggested Inquiries:</span>
            <div className="flex flex-wrap gap-2">
              {(isVideoReport
                ? [
                    'What PPE violations occurred in this video and at what timestamps?',
                    'How many unique workers were tracked and which Track IDs were non-compliant?',
                    'Which PPE categories were compliant, violated, or unsupported/unavailable?',
                    'Summarize the highest-risk frames and required corrective actions.',
                  ]
                : [
                    'What safety problems were identified in this image?',
                    'Why is this worker marked as non-compliant?',
                    'What are the risks of missing safety gloves?',
                    'Which safety policy applies to this particular violation?',
                    'What corrective actions should be taken?',
                  ]
              ).map((q) => (
                <button
                  key={q}
                  onClick={() => handleSendChat(q)}
                  disabled={isAskingChat}
                  className={`text-left text-xs px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
                    isDark
                      ? 'bg-slate-950/70 border-slate-800 hover:border-teal-500 text-slate-300 hover:text-white'
                      : 'bg-slate-50 border-slate-200 hover:border-teal-500 text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Chat Messages Log */}
          <div
            className={`p-4 rounded-xl border max-h-96 overflow-y-auto space-y-4 ${
              isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 text-xs ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border ${
                      msg.isError
                        ? 'bg-red-50 text-red-600 border-red-200'
                        : 'bg-teal-50 text-teal-600 border-teal-200'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                  </div>
                )}

                <div
                  className={`p-3.5 rounded-2xl max-w-2xl space-y-2 leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-teal-600 text-white rounded-tr-none'
                      : msg.isError
                      ? 'bg-red-50 border border-red-200 text-red-800 rounded-tl-none'
                      : isDark
                      ? 'bg-slate-900 border border-slate-800 text-slate-200 rounded-tl-none'
                      : 'bg-white border border-slate-200 text-slate-800 rounded-tl-none shadow-xs'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{msg.content}</div>

                  {/* Video RAG Timestamp & Section Citations */}
                  {msg.videoCitations && msg.videoCitations.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-1.5">
                      <span className="text-[10px] font-bold text-blue-700 uppercase tracking-wider block">
                        Retrieved Video Report Sources ({msg.embeddingModelUsed || 'vector-rag'}):
                      </span>
                      <div className="space-y-1.5">
                        {msg.videoCitations.map((vc) => {
                          const tsMatch = vc.timestampRange?.match(/(\d{2}):(\d{2})/);
                          const jumpSec = tsMatch ? Number(tsMatch[1]) * 60 + Number(tsMatch[2]) : null;
                          return (
                            <div
                              key={vc.chunkId}
                              className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-0.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-blue-700 font-semibold">
                                <span>
                                  {vc.sectionTitle} · {vc.videoName}
                                </span>
                                <div className="flex items-center gap-2">
                                  {vc.timestampRange && (
                                    <button
                                      type="button"
                                      onClick={() => jumpSec !== null && seekVideosTo(jumpSec)}
                                      className="px-1.5 py-0.5 rounded bg-blue-100 hover:bg-blue-200 text-blue-800 font-mono text-[10px] cursor-pointer"
                                    >
                                      @ {vc.timestampRange}
                                    </button>
                                  )}
                                  <span className="text-[10px] text-slate-500 font-mono">
                                    {vc.similarityScore}% Match
                                  </span>
                                </div>
                              </div>
                              <p className="text-slate-600 text-[10px] line-clamp-2">{vc.snippet}</p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Regulatory Citations (Images) */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-1.5">
                      <span className="text-[10px] font-bold text-teal-700 uppercase tracking-wider block">
                        Official Regulatory Citations:
                      </span>
                      <div className="space-y-1">
                        {msg.citations.map((c, i) => (
                          <div key={i} className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-0.5">
                            <div className="flex items-center justify-between text-teal-700 font-semibold">
                              <span>{c.standardCode} ({c.section})</span>
                              <span className="text-[10px] text-slate-500 font-mono">{c.relevanceScore}% Match</span>
                            </div>
                            <p className="text-slate-600 text-[10px] line-clamp-2">{c.snippet}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <span className="text-[9px] text-slate-400 block text-right mt-1">{msg.timestamp}</span>
                </div>

                {msg.role === 'user' && (
                  <div className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0 mt-0.5">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>
            ))}

            {isAskingChat && (
              <div className="flex gap-3 text-xs items-center text-teal-600">
                <div className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center">
                  <Sparkles className="w-3.5 h-3.5 animate-spin" />
                </div>
                <span>
                  {isVideoReport
                    ? 'Searching vector-indexed video chunks and generating grounded response...'
                    : 'Analyzing image findings and cross-referencing OSHA knowledge base...'}
                </span>
              </div>
            )}
          </div>

          {/* Chat Input */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder={
                isVideoReport
                  ? `Ask about ${media.original_name} (e.g. which violations occurred and at what timestamp?)...`
                  : `Ask a question about ${media.original_name} (e.g. why is this worker non-compliant?)...`
              }
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
              className={`flex-1 p-3 rounded-xl text-xs border focus:outline-none focus:border-teal-500 ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
              }`}
            />
            <button
              onClick={() => handleSendChat()}
              disabled={!chatInput.trim() || isAskingChat}
              className="px-5 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Ask</span>
            </button>
          </div>
        </div>
      </section>

      {/* ==================== F. DOWNLOAD REPORT OPTION (BOTTOM) ==================== */}
      <section className="space-y-4 pt-4 border-t border-slate-700/50 print:border-none">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-teal-500/20 text-teal-400 font-bold text-xs flex items-center justify-center">
              F
            </span>
            <h2 className="text-base font-bold">Download Complete Safety Report</h2>
          </div>
          <span className="text-xs text-slate-400">Formal Audit Documentation</span>
        </div>

        <div
          className={`p-6 rounded-2xl border transition-colors shadow-xs ${
            isDark ? 'bg-gradient-to-r from-slate-900 via-slate-900 to-teal-950/30 border-slate-800' : 'bg-gradient-to-r from-white via-slate-50 to-teal-50 border-slate-200'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h3 className="text-base font-bold flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-teal-400" />
                Audit-Ready Comprehensive Safety Report
              </h3>
              <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-600'} leading-relaxed`}>
                The exported report includes the original analyzed surveillance image, executive summary, verified safety score ({analysis.safety_score}%), full PPE detection breakdown, detected violation records, visual charts, corrective actions, and official OSHA standard citations.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={`/api/reports/${analysis.id}/export/pdf`}
                download={`SafeGuardAI_Inspection_${analysis.id}.pdf`}
                onClick={() => showToast('Downloading PDF inspection report...', 'success')}
                className="flex items-center gap-2 px-5 py-3 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Report (PDF)</span>
              </a>

              <a
                href={`/api/reports/${analysis.id}/export/excel`}
                download={`SafeGuardAI_Inspection_${analysis.id}.xlsx`}
                onClick={() => showToast('Downloading Excel (.xlsx) workbook...', 'success')}
                className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200 shadow-xs'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Excel (.xlsx)</span>
              </a>

              <a
                href={`/api/reports/${analysis.id}/export/docx`}
                download
                className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300 shadow-xs'
                }`}
              >
                <FileText className="w-4 h-4 text-indigo-500" />
                <span>Word (DOCX)</span>
              </a>

              <button
                onClick={handleExportCSV}
                className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300 shadow-xs'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 text-slate-500" />
                <span>Data (CSV)</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
