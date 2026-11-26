import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  ArrowUpRight,
  Filter,
  FileImage,
  FileVideo,
  FileBarChart,
  RefreshCw,
  Download,
  FileSpreadsheet,
  Printer,
  Upload,
  Eye,
  BookOpen,
  TrendingUp,
  Activity,
  CheckCircle2,
  XCircle,
  Video,
  Calendar,
  Trash2,
  Clock,
  Film,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { ImageLightboxModal } from '../components/ImageLightboxModal';
import { KpiCards } from '../components/KpiCards';
import {
  AnalysisReport,
  DashboardKPIs,
  DocIntelligenceDashboardStats,
  MediaItem,
  SafetyAlert,
} from '../types';

// Real photorealistic industrial safety assets
import liveDetectionPhoto from '../assets/images/workplace_live_detection_1795015114701.jpg';
import compliantWorkerPhoto from '../assets/images/workplace_compliant_worker_1795015098072.jpg';
import vestViolationPhoto from '../assets/images/workplace_vest_violation_1795015097271.jpg';
import bootsInspectionPhoto from '../assets/images/workplace_boots_inspection_1795015098942.jpg';

interface DashboardProps {
  userName?: string;
  userRole?: string;
  selectedSite: string;
  onNavigateToReport: (analysisId: string) => void;
  onNavigateToUpload: (mode?: 'image' | 'video') => void;
  onNavigateToAlerts: () => void;
  onNavigateToDocuments?: () => void;
  onNavigateToReports?: (subTab?: 'inspection' | 'gallery' | 'analytics') => void;
  onNavigateToChatbot?: () => void;
}

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function isVectorPlaceholder(path?: string | null): boolean {
  if (!path) return true;
  return path.toLowerCase().endsWith('.svg');
}

function getFallbackPhotoForMedia(media: MediaItem | null): string {
  const industry = (media?.industry || '').toLowerCase();
  const hasViolation = (media?.confirmed_violations ?? 0) > 0;
  if (!hasViolation) return compliantWorkerPhoto;
  if (industry.includes('warehouse')) return vestViolationPhoto;
  if (industry.includes('auto') || industry.includes('production')) return bootsInspectionPhoto;
  return liveDetectionPhoto;
}

function getPreferredMediaSrc(media: MediaItem | null): string {
  if (!media) return liveDetectionPhoto;
  return media.processed_path || media.file_path || getFallbackPhotoForMedia(media);
}

function handleMediaImageError(
  e: React.SyntheticEvent<HTMLImageElement>,
  media: MediaItem | null
) {
  const img = e.currentTarget;
  const fallback = getFallbackPhotoForMedia(media);
  const raw = media?.file_path;
  if (!img.dataset.triedRaw && raw && img.getAttribute('src') !== raw) {
    img.dataset.triedRaw = '1';
    img.src = raw;
    return;
  }
  if (!img.dataset.triedFallback) {
    img.dataset.triedFallback = '1';
    img.src = fallback;
  }
}

function resolveRealPhotoForMedia(
  media: MediaItem | null,
  fallbackType: 'compliant' | 'violation' | 'live'
): string {
  if (media) {
    const raw = media.file_path;
    const processed = media.processed_path;
    if (processed && !isVectorPlaceholder(processed)) return processed;
    if (raw && !isVectorPlaceholder(raw)) return raw;
  }
  if (fallbackType === 'compliant') return compliantWorkerPhoto;
  if (fallbackType === 'violation') return vestViolationPhoto;
  return liveDetectionPhoto;
}

function resolveRealPhotoForAlert(alert: SafetyAlert, mediaThumb?: string): string {
  if (mediaThumb && !isVectorPlaceholder(mediaThumb)) return mediaThumb;
  if (alert.evidence_img && !isVectorPlaceholder(alert.evidence_img)) return alert.evidence_img;

  const item = (alert.ppe_item || '').toLowerCase();
  if (item.includes('helmet')) return liveDetectionPhoto;
  if (item.includes('vest')) return vestViolationPhoto;
  if (item.includes('shoe') || item.includes('boot')) return bootsInspectionPhoto;
  return compliantWorkerPhoto;
}

export const Dashboard: React.FC<DashboardProps> = ({
  userName = 'Chief Safety Officer (Admin)',
  userRole = 'admin',
  selectedSite,
  onNavigateToReport,
  onNavigateToUpload,
  onNavigateToAlerts,
  onNavigateToDocuments,
  onNavigateToReports,
}) => {
  const { showToast } = useToast();
  const quickImageInputRef = useRef<HTMLInputElement>(null);

  const [selectedIndustry, setSelectedIndustry] = useState('All');
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState<DashboardKPIs | null>(null);
  const [docStats, setDocStats] = useState<DocIntelligenceDashboardStats | null>(null);
  const [recentAlerts, setRecentAlerts] = useState<SafetyAlert[]>([]);
  const [allAlerts, setAllAlerts] = useState<SafetyAlert[]>([]);
  const [recentAnalyses, setRecentAnalyses] = useState<any[]>([]);
  const [trendsData, setTrendsData] = useState<any>(null);
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);

  // Real image comparison pairs + detailed predictions
  const [compliantMedia, setCompliantMedia] = useState<MediaItem | null>(null);
  const [compliantReport, setCompliantReport] = useState<AnalysisReport | null>(null);
  const [violationMedia, setViolationMedia] = useState<MediaItem | null>(null);
  const [violationReport, setViolationReport] = useState<AnalysisReport | null>(null);

  // Quick image upload state
  const [isQuickUploading, setIsQuickUploading] = useState(false);

  // Side-by-side analyzed images filter tab
  const [imageFilter, setImageFilter] = useState<'all' | 'compliant' | 'violations'>('all');
  const [confirmDeleteVideoId, setConfirmDeleteVideoId] = useState<string | null>(null);

  // Lightbox state
  const [lightboxData, setLightboxData] = useState<{
    media: MediaItem;
    report?: AnalysisReport | null;
  } | null>(null);

  useEffect(() => {
    loadDashboardData();
  }, [selectedSite, selectedIndustry]);

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const siteParam = selectedSite === 'All' ? undefined : selectedSite;
      const industryParam = selectedIndustry === 'All' ? undefined : selectedIndustry;

      const [summaryRes, trendsRes, mediaRes, docStatsRes, alertsRes] = await Promise.all([
        api.getDashboardSummary({ site: siteParam, industry: industryParam }),
        api.getDashboardTrends({ site: siteParam, industry: industryParam }),
        api.getMediaList({ site: siteParam, industry: industryParam, sort: 'newest' }),
        api.getDocIntelligenceStats().catch(() => null),
        api.getAlerts({ site: siteParam }).catch(() => ({ alerts: [], activeCount: 0 })),
      ]);

      setKpis(summaryRes.kpis);
      setRecentAlerts(summaryRes.recentAlerts || []);
      setRecentAnalyses(summaryRes.recentAnalyses || []);
      setTrendsData(trendsRes);
      setMediaList(mediaRes || []);
      setDocStats(docStatsRes);
      setAllAlerts(alertsRes?.alerts || []);

      const analyzedImages = (mediaRes || []).filter(
        (m) => m.media_type === 'image' && m.analysis_id
      );

      // Prefer user-uploaded photographic images first if present
      const realPhotos = analyzedImages.filter(
        (m) => !isVectorPlaceholder(m.file_path) || !isVectorPlaceholder(m.processed_path)
      );
      const pool = realPhotos.length > 0 ? realPhotos : analyzedImages;

      const bestCompliant =
        pool.find((m) => (m.confirmed_violations ?? 0) === 0) ||
        [...pool].sort((a, b) => (b.safety_score ?? 0) - (a.safety_score ?? 0))[0] ||
        null;

      const bestViolation =
        pool.find((m) => (m.confirmed_violations ?? 0) > 0 && m.id !== bestCompliant?.id) ||
        analyzedImages.find((m) => (m.confirmed_violations ?? 0) > 0) ||
        null;

      setCompliantMedia(bestCompliant);
      setViolationMedia(bestViolation);

      const detailPromises: Promise<void>[] = [];
      if (bestCompliant?.analysis_id) {
        detailPromises.push(
          api
            .getAnalysisReport(bestCompliant.analysis_id)
            .then((rep) => setCompliantReport(rep))
            .catch(() => setCompliantReport(null))
        );
      } else {
        setCompliantReport(null);
      }

      if (bestViolation?.analysis_id) {
        detailPromises.push(
          api
            .getAnalysisReport(bestViolation.analysis_id)
            .then((rep) => setViolationReport(rep))
            .catch(() => setViolationReport(null))
        );
      } else {
        setViolationReport(null);
      }

      await Promise.all(detailPromises);
    } catch (err: any) {
      console.error('Failed to load dashboard:', err);
      showToast(err.message || 'Failed to load dashboard metrics', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validExt = /\.(jpe?g|png|webp|bmp|svg)$/i;
    if (!validExt.test(file.name)) {
      showToast('Please select a JPG, PNG, WEBP, BMP, or SVG image.', 'error');
      return;
    }

    setIsQuickUploading(true);
    try {
      const formData = new FormData();
      formData.append('mediaFile', file);
      formData.append(
        'siteName',
        selectedSite === 'All' ? 'Apex Construction Site B' : selectedSite
      );
      formData.append(
        'industry',
        selectedIndustry === 'All' ? 'Construction Sites' : selectedIndustry
      );
      formData.append('locationCode', 'ZONE-DASHBOARD');
      formData.append('autoAnalyze', 'true');
      formData.append('requiredPPE', 'helmet,vest,gloves,safety_shoes,goggles');
      formData.append('confidenceThreshold', '0.50');

      const res = await api.uploadMedia(formData);
      showToast('Image analyzed with YOLOv8 and saved to inspection database.', 'success');
      await loadDashboardData();
      if (res.analysisId) {
        onNavigateToReport(res.analysisId);
      }
    } catch (err: any) {
      showToast(err.message || 'Image analysis failed', 'error');
    } finally {
      setIsQuickUploading(false);
      if (quickImageInputRef.current) quickImageInputRef.current.value = '';
    }
  };

  const handleDeleteDashboardVideo = async (videoId: string) => {
    try {
      await api.deleteVideo(videoId);
      setConfirmDeleteVideoId(null);
      setMediaList((prev) => prev.filter((m) => m.id !== videoId));
      showToast('Analyzed video deleted from database.', 'success');
      loadDashboardData();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete video', 'error');
    }
  };

  // Helper to extract real PPE labels + average confidence from actual model detections
  const summarizeDetections = (rep: AnalysisReport | null) => {
    if (!rep || !rep.persons || rep.persons.length === 0) {
      return { labels: [] as Array<{ text: string; status: string; conf: number }>, avgConf: 0 };
    }

    const labelMap = new Map<string, { status: string; conf: number }>();
    let confSum = 0;
    let confCount = 0;

    rep.persons.forEach((p) => {
      Object.entries(p.ppeChecks || {}).forEach(([key, chk]) => {
        const confPct = Math.round((chk.confidence || 0) * 100);
        confSum += confPct;
        confCount++;

        const readable =
          chk.label ||
          key
            .replace('_', ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase());

        const displayText =
          chk.status === 'violation' && !readable.toLowerCase().startsWith('no ')
            ? `No ${readable}`
            : readable;

        const existing = labelMap.get(displayText);
        if (!existing || chk.status === 'violation') {
          labelMap.set(displayText, { status: chk.status, conf: confPct });
        }
      });
    });

    const labels = Array.from(labelMap.entries()).map(([text, v]) => ({
      text,
      status: v.status,
      conf: v.conf,
    }));

    return {
      labels,
      avgConf: confCount > 0 ? Math.round(confSum / confCount) : 0,
    };
  };

  const compliantDetails = summarizeDetections(compliantReport);
  const violationDetails = summarizeDetections(violationReport);

  // Derived Analytics strictly from backend data
  const totalInspections =
    (kpis?.totalImagesAnalyzed || 0) + (kpis?.totalVideosAnalyzed || 0);
  const resolvedViolationsCount = allAlerts.filter((a) => a.status === 'Resolved').length;
  const totalAlertCases = allAlerts.length;
  const latestAnalysisId =
    recentAnalyses[0]?.id || mediaList.find((m) => m.analysis_id)?.analysis_id || '';

  const trendPoints = trendsData?.trends || [];
  const safetyDelta =
    trendPoints.length >= 2
      ? Math.round((trendPoints[trendPoints.length - 1].safetyScore - trendPoints[0].safetyScore) * 10) / 10
      : 0;

  const compliancePct = kpis?.overallSafetyScore ?? 0;
  const nonCompliantPct = Math.max(0, Math.round((100 - compliancePct) * 10) / 10);

  const ppeDonutData = [
    { name: 'With PPE', value: Math.max(0, compliancePct), fill: '#16a34a' },
    { name: 'Without PPE', value: Math.max(0, nonCompliantPct), fill: '#ef4444' },
  ];

  const complianceTrendBars = (trendsData?.gearCompliance || []).map((item: any) => ({
    category: item.category,
    target: 100,
    achieved: item.compliant ?? 0,
  }));

  const mediaThumbById = new Map<string, string>();
  mediaList.forEach((m) => {
    mediaThumbById.set(m.id, m.processed_path || m.file_path);
  });

  // Live detection hero visual: prefer user's real photo if uploaded, else crisp photorealistic workplace detection photo
  const liveHeroMedia = violationMedia || compliantMedia;
  const liveHeroHasUserPhoto =
    liveHeroMedia &&
    (!isVectorPlaceholder(liveHeroMedia.file_path) ||
      !isVectorPlaceholder(liveHeroMedia.processed_path));
  const liveHeroImageSrc = liveHeroHasUserPhoto
    ? resolveRealPhotoForMedia(liveHeroMedia, 'live')
    : liveDetectionPhoto;

  const compliantPhotoSrc = resolveRealPhotoForMedia(compliantMedia, 'compliant');
  const violationPhotoSrc = resolveRealPhotoForMedia(violationMedia, 'violation');

  const todayFormatted = new Date()
    .toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
    .toUpperCase();

  const analyzedImagesList = mediaList.filter(
    (m) => m.media_type === 'image' && Boolean(m.analysis_id)
  );
  const compliantImagesCount = analyzedImagesList.filter(
    (m) => (m.confirmed_violations ?? 0) === 0
  ).length;
  const violationImagesCount = analyzedImagesList.filter(
    (m) => (m.confirmed_violations ?? 0) > 0
  ).length;
  const visibleAnalyzedImages = analyzedImagesList.filter((m) => {
    if (imageFilter === 'compliant') return (m.confirmed_violations ?? 0) === 0;
    if (imageFilter === 'violations') return (m.confirmed_violations ?? 0) > 0;
    return true;
  });
  const analyzedVideosList = mediaList.filter((m) => m.media_type === 'video');

  if (loading && !kpis) {
    return (
      <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
        <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[...Array(4)].map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          <div className="lg:col-span-4 h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          <div className="lg:col-span-3 h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-7xl mx-auto animate-fade-in">
      {/* Hidden Quick Image Upload Input */}
      <input
        ref={quickImageInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.bmp,.svg"
        onChange={handleQuickImageUpload}
        className="hidden"
      />

      {/* Light Minimalist Enterprise Hero Dashboard Header */}
      <section
        aria-label="Dashboard Welcome Header"
        className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-white via-slate-50/70 to-blue-50/60 border border-slate-200 p-5 sm:p-7 text-slate-900 shadow-xs"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148, 163, 184, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.08) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tracking-wider text-blue-700 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                {todayFormatted}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-slate-600">
                {selectedSite === 'All' ? 'All Industrial Sites' : selectedSite}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-slate-600 capitalize">
                Role: {userRole.replace('_', ' ')}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {getTimeOfDayGreeting()}, {userName}
            </h1>

            <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
              Welcome to <strong className="text-slate-900">SafeGuard.AI</strong> workplace safety
              monitoring. Current site posture holds{' '}
              <span className="font-mono font-bold text-emerald-700">{compliancePct}%</span>{' '}
              weighted PPE compliance across{' '}
              <span className="font-mono font-bold text-slate-900">{totalInspections}</span> analyzed
              feeds with{' '}
              <span className="font-mono font-bold text-red-600">
                {kpis?.confirmedViolations ?? 0}
              </span>{' '}
              recorded violation events.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateToUpload('image')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileImage className="w-4 h-4" />
              <span>Analyze Image</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateToUpload('video')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileVideo className="w-4 h-4 text-blue-600" />
              <span>Analyze Video</span>
            </button>
          </div>
        </div>

        {/* 4 Bottom Quick Action Tiles inside Light Hero Header */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
          <button
            type="button"
            onClick={() => onNavigateToUpload('image')}
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white/95 hover:bg-white border border-slate-200 hover:border-teal-300 shadow-xs hover:shadow-sm transition-all text-left cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-teal-50 border border-teal-200 text-teal-600 flex items-center justify-center shrink-0">
                <FileImage className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">Image Detection</p>
                <p className="text-[11px] text-slate-500 truncate">Static snapshot PPE audit</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-teal-600 shrink-0 transition-colors" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateToUpload('video')}
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white/95 hover:bg-white border border-slate-200 hover:border-blue-300 shadow-xs hover:shadow-sm transition-all text-left cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                <FileVideo className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">Video Detection</p>
                <p className="text-[11px] text-slate-500 truncate">CCTV stream frame sampling</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 shrink-0 transition-colors" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateToDocuments?.()}
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white/95 hover:bg-white border border-slate-200 hover:border-indigo-300 shadow-xs hover:shadow-sm transition-all text-left cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">Documents</p>
                <p className="text-[11px] text-slate-500 truncate">OSHA RAG knowledge base</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 shrink-0 transition-colors" />
          </button>

          <button
            type="button"
            onClick={() => onNavigateToReports?.('inspection')}
            className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white/95 hover:bg-white border border-slate-200 hover:border-amber-300 shadow-xs hover:shadow-sm transition-all text-left cursor-pointer group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <FileBarChart className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">Reports</p>
                <p className="text-[11px] text-slate-500 truncate">Inspection audits &amp; archive</p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 shrink-0 transition-colors" />
          </button>
        </div>
      </section>

      {/* Filter & Quick Upload Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
            <Filter className="w-3.5 h-3.5" />
            Filters
          </span>
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
            <span className="text-slate-500">Sector:</span>
            <select
              value={selectedIndustry}
              onChange={(e) => setSelectedIndustry(e.target.value)}
              aria-label="Filter by industry sector"
              className="bg-transparent text-slate-800 font-semibold focus:outline-none cursor-pointer"
            >
              <option value="All">All Sectors</option>
              <option value="Construction Sites">Construction Sites</option>
              <option value="Automobile Manufacturing">Automobile Manufacturing</option>
              <option value="Automobile Assembly Lines">Automobile Assembly Lines</option>
              <option value="Industrial Production Units">Industrial Production Units</option>
              <option value="Warehouses and Logistics Centers">Warehouses &amp; Logistics</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isQuickUploading}
            onClick={() => quickImageInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
          >
            <Upload className={`w-3.5 h-3.5 ${isQuickUploading ? 'animate-bounce' : ''}`} />
            <span>{isQuickUploading ? 'Analyzing...' : 'Upload & Analyze Image'}</span>
          </button>
          <button
            type="button"
            onClick={loadDashboardData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {/* Dedicated 4 Colorful Minimal KPI Cards Component */}
      <KpiCards
        totalInspections={totalInspections}
        totalImages={kpis?.totalImagesAnalyzed ?? 0}
        totalVideos={kpis?.totalVideosAnalyzed ?? 0}
        totalViolations={kpis?.confirmedViolations ?? 0}
        highRiskIncidents={kpis?.highRiskIncidents ?? 0}
        resolvedViolations={resolvedViolationsCount}
        totalAlertCases={totalAlertCases}
        compliancePercentage={compliancePct}
        complianceDelta={safetyDelta}
        onOpenReports={() => onNavigateToReports?.('inspection')}
        onOpenAlerts={onNavigateToAlerts}
      />

      {/* Row 1 (3-Column Grid Matching Image 1): Safety Overview | Live Detection Result | Recent Violations */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Col 1: Safety Overview Chart (5 cols) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                Safety Overview
              </h2>
              <p className="text-xs text-slate-500">Compliance Rate vs Violation Trajectory</p>
            </div>
          </div>

          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendPoints}>
                <defs>
                  <linearGradient id="sgBlueCompliance" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="sgRedRisk" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.16} />
                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="day" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    color: '#0f172a',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                <Area
                  type="monotone"
                  dataKey="safetyScore"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#sgBlueCompliance)"
                  name="Compliance Rate"
                />
                <Area
                  type="monotone"
                  dataKey="riskScore"
                  stroke="#ef4444"
                  strokeWidth={2}
                  fill="url(#sgRedRisk)"
                  name="Violations"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Col 2: Live Detection Result with Real Workplace Photo + PPE Bounding Boxes (4 cols) */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Video className="w-4 h-4 text-blue-600" />
              Live Detection Result
            </h2>
            {liveHeroMedia?.analysis_id && (
              <button
                type="button"
                onClick={() => onNavigateToReport(liveHeroMedia.analysis_id!)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Inspect</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            onClick={() => {
              if (liveHeroMedia) {
                setLightboxData({
                  media: {
                    ...liveHeroMedia,
                    file_path: liveHeroImageSrc,
                    processed_path: liveHeroHasUserPhoto
                      ? liveHeroMedia.processed_path
                      : liveHeroImageSrc,
                  },
                  report: liveHeroMedia.id === violationMedia?.id ? violationReport : compliantReport,
                });
              }
            }}
            className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-video cursor-pointer group"
          >
            <img
              src={liveHeroImageSrc}
              alt="Live workplace PPE detection preview"
              referrerPolicy="no-referrer"
              onError={(e) => handleMediaImageError(e, liveHeroMedia)}
              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
            />

            {/* Crisp YOLOv8 Bounding Box Overlays on the real photo */}
            {!liveHeroHasUserPhoto && (
              <>
                {/* Left Worker: Helmet Compliant Box */}
                <div className="absolute left-[36%] top-[16%] w-[14%] h-[58%] border-2 border-emerald-400 rounded-sm pointer-events-none">
                  <span className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold shadow-sm inline-flex items-center gap-1">
                    Helmet
                    <CheckCircle2 className="w-3 h-3" />
                  </span>
                </div>

                {/* Right Worker: No Helmet Violation Box */}
                <div className="absolute left-[50.5%] top-[19%] w-[15%] h-[55%] border-2 border-red-500 rounded-sm pointer-events-none">
                  <span className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold shadow-sm inline-flex items-center gap-1">
                    No Helmet
                    <XCircle className="w-3 h-3" />
                  </span>
                </div>
              </>
            )}

            <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent flex items-center justify-between text-[11px] text-white">
              <span className="truncate font-medium">
                {liveHeroMedia?.site_name || 'Apex Construction Site B'}
              </span>
              <span className="inline-flex items-center gap-1 text-blue-300 font-semibold shrink-0">
                <Eye className="w-3.5 h-3.5" />
                Preview
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
            <span className="font-mono tabular-figures">
              {liveHeroMedia?.total_persons ?? kpis?.totalWorkersDetected ?? 0} Workers ·{' '}
              <strong className="text-red-600">
                {liveHeroMedia?.confirmed_violations ?? 0} Violations
              </strong>
            </span>
            <button
              type="button"
              onClick={() => quickImageInputRef.current?.click()}
              className="font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              + Scan Photo
            </button>
          </div>
        </section>

        {/* Col 3: Recent Violations with Real Worker Thumbnails (3 cols) */}
        <section className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              Recent Violations
            </h2>
            <button
              type="button"
              onClick={onNavigateToAlerts}
              className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>View All</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>

          {recentAlerts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-6 text-center text-xs text-slate-500">
              <ShieldCheck className="w-7 h-7 text-emerald-500 mb-1.5" />
              <span>Zero active violations in filter</span>
            </div>
          ) : (
            <div className="space-y-2.5 flex-1">
              {recentAlerts.slice(0, 3).map((alt) => {
                const thumbSrc = resolveRealPhotoForAlert(
                  alt,
                  mediaThumbById.get(alt.media_id)
                );
                const isHigh = alt.severity === 'Critical' || alt.severity === 'High';
                const isMed = alt.severity === 'Medium';

                return (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() => onNavigateToReport(alt.analysis_id)}
                    className="w-full p-2 rounded-xl bg-slate-50/80 hover:bg-slate-100 border border-slate-200/80 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                  >
                    <img
                      src={thumbSrc}
                      alt={alt.ppe_item}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (!img.dataset.triedFallback) {
                          img.dataset.triedFallback = '1';
                          img.src = resolveRealPhotoForAlert(alt);
                        }
                      }}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        Missing {alt.ppe_item.replace('_', ' ')}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate mt-0.5">
                        {alt.site_name} ·{' '}
                        {new Date(alt.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                        isHigh
                          ? 'bg-red-100 text-red-700'
                          : isMed
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {alt.severity}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Row 2 (3-Column Grid Matching Image 1): PPE Detection Summary | Compliance Trends | Reports & Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Col 1: PPE Detection Summary Donut (4 cols) */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600" />
              PPE Detection Summary
            </h2>
            <p className="text-xs text-slate-500">Compliant vs missing PPE distribution</p>
          </div>

          <div className="grid grid-cols-2 items-center gap-3 my-2">
            <div className="h-44 relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={ppeDonutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={66}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {ppeDonutData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-base font-extrabold font-mono tabular-figures text-slate-900">
                  {compliancePct}%
                </span>
                <span className="text-[10px] text-slate-500 font-medium">Compliant</span>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-start gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 mt-1 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-800">With PPE</p>
                  <p className="font-mono tabular-figures text-slate-500 text-[11px]">
                    ({compliancePct}%)
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 mt-1 shrink-0" />
                <div>
                  <p className="font-semibold text-slate-800">Without PPE</p>
                  <p className="font-mono tabular-figures text-slate-500 text-[11px]">
                    ({nonCompliantPct}%)
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Col 2: Compliance Trends Bar Chart (4 cols) */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              Compliance Trends
            </h2>
            <p className="text-xs text-slate-500">Target vs achieved adherence by PPE class</p>
          </div>

          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={complianceTrendBars} barSize={14}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="category" stroke="#64748b" fontSize={10} tickLine={false} />
                <YAxis domain={[0, 100]} stroke="#64748b" fontSize={10} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    color: '#0f172a',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="target" fill="#2563eb" name="Target" radius={[3, 3, 0, 0]} />
                <Bar dataKey="achieved" fill="#16a34a" name="Achieved" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Col 3: Reports & Actions Card (4 cols — Matching Image 1) */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileBarChart className="w-4 h-4 text-blue-600" />
              Reports &amp; Actions
            </h2>
            <p className="text-xs text-slate-500">Download inspection &amp; compliance summaries</p>
          </div>

          <div className="space-y-2.5 flex-1 flex flex-col justify-center">
            {latestAnalysisId ? (
              <a
                href={`/api/reports/${latestAnalysisId}/export/docx`}
                download={`SafeGuard_Compliance_Report_${latestAnalysisId}.docx`}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-xs font-semibold text-slate-800 transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Download className="w-4 h-4 text-slate-500" />
                  <span>Download Compliance Report</span>
                </span>
                <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Download className="w-3.5 h-3.5" />
                </span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onNavigateToReports?.('inspection')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Download className="w-4 h-4 text-slate-500" />
                  <span>Download Compliance Report</span>
                </span>
                <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Download className="w-3.5 h-3.5" />
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                latestAnalysisId
                  ? onNavigateToReport(latestAnalysisId)
                  : onNavigateToReports?.('inspection')
              }
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <ShieldAlert className="w-4 h-4 text-slate-500" />
                <span>View Violation Report</span>
              </span>
              <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </button>

            <a
              href={
                latestAnalysisId
                  ? `/api/reports/${latestAnalysisId}/export/pdf`
                  : '/api/reports/summary/export/pdf'
              }
              download={
                latestAnalysisId
                  ? `SafeGuard_Safety_Summary_${latestAnalysisId}.pdf`
                  : 'SafeGuard_Safety_Summary.pdf'
              }
              onClick={() => showToast('Downloading PDF safety summary...', 'success')}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-xs font-semibold text-slate-800 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Printer className="w-4 h-4 text-slate-500" />
                <span>Safety Summary (PDF)</span>
              </span>
              <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Download className="w-3.5 h-3.5" />
              </span>
            </a>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
            <button
              type="button"
              onClick={() => onNavigateToReports?.('gallery')}
              className="font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Open Media Gallery &rarr;
            </button>
            <div className="flex items-center gap-3">
              <a
                href={
                  latestAnalysisId
                    ? `/api/reports/${latestAnalysisId}/export/excel`
                    : '/api/reports/summary/export/excel'
                }
                download={
                  latestAnalysisId
                    ? `SafeGuard_Report_${latestAnalysisId}.xlsx`
                    : 'SafeGuard_Report.xlsx'
                }
                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </a>
              {latestAnalysisId && (
                <a
                  href={`/api/reports/${latestAnalysisId}/export/csv`}
                  download={`SafeGuard_Analytics_${latestAnalysisId}.csv`}
                  className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:underline"
                >
                  <span>CSV</span>
                </a>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Previous Analyzed Images — Responsive Side-by-Side Inspection Grid */}
      <section
        aria-label="Previous Analyzed Images"
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileImage className="w-4 h-4 text-blue-600" />
              Previous Analyzed Images
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                {analyzedImagesList.length}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              Side-by-side history of your previously analyzed workplace inspection images and YOLOv8 detection outputs
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setImageFilter('all')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  imageFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({analyzedImagesList.length})
              </button>
              <button
                type="button"
                onClick={() => setImageFilter('compliant')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  imageFilter === 'compliant'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Compliant ({compliantImagesCount})
              </button>
              <button
                type="button"
                onClick={() => setImageFilter('violations')}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  imageFilter === 'violations'
                    ? 'bg-white text-red-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Violations ({violationImagesCount})
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigateToReports?.('gallery')}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer whitespace-nowrap px-2"
            >
              Open Gallery &rarr;
            </button>
          </div>
        </div>

        {/* Highlight Comparison Pair (Compliant vs Violation) if available */}
        {(compliantMedia || violationMedia) && imageFilter === 'all' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {compliantMedia && (
              <div className="rounded-xl border border-emerald-200/90 overflow-hidden bg-emerald-50/20 flex flex-col justify-between">
                <div className="px-4 py-2.5 bg-emerald-50/80 border-b border-emerald-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5 truncate">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    Latest Compliant Inspection · {compliantMedia.original_name}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold shrink-0">
                    COMPLIANT · {Math.round(compliantMedia.safety_score ?? 100)}%
                  </span>
                </div>

                <div
                  onClick={() =>
                    setLightboxData({
                      media: compliantMedia,
                      report: compliantReport,
                    })
                  }
                  className="relative aspect-[16/10] bg-slate-100 overflow-hidden cursor-pointer group"
                >
                  <img
                    src={compliantMedia.processed_path || compliantMedia.file_path || compliantPhotoSrc}
                    alt={compliantMedia.original_name}
                    referrerPolicy="no-referrer"
                    onError={(e) => handleMediaImageError(e, compliantMedia)}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                  <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/95 border border-slate-200 text-slate-800 text-[11px] font-semibold shadow-xs opacity-95 group-hover:opacity-100">
                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                    Preview
                  </span>
                </div>

                <div className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-2 text-xs border-t border-slate-100">
                  <div className="flex flex-wrap gap-1.5">
                    {(compliantDetails.labels.length > 0
                      ? compliantDetails.labels.slice(0, 3)
                      : [
                          { text: 'Helmet', status: 'compliant', conf: 96 },
                          { text: 'Safety Vest', status: 'compliant', conf: 94 },
                          { text: 'Safety Shoes', status: 'compliant', conf: 91 },
                        ]
                    ).map((lbl, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold"
                      >
                        {lbl.text} · {lbl.conf}%
                      </span>
                    ))}
                  </div>
                  {compliantMedia.analysis_id && (
                    <button
                      type="button"
                      onClick={() => onNavigateToReport(compliantMedia.analysis_id!)}
                      className="text-emerald-700 font-semibold hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Report &rarr;
                    </button>
                  )}
                </div>
              </div>
            )}

            {violationMedia && (
              <div className="rounded-xl border border-red-200/90 overflow-hidden bg-red-50/20 flex flex-col justify-between">
                <div className="px-4 py-2.5 bg-red-50/80 border-b border-red-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-red-900 flex items-center gap-1.5 truncate">
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                    Latest Violation Snapshot · {violationMedia.original_name}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold shrink-0">
                    {violationMedia.confirmed_violations ?? 1} VIOLATION
                    {(violationMedia.confirmed_violations ?? 1) === 1 ? '' : 'S'}
                  </span>
                </div>

                <div
                  onClick={() =>
                    setLightboxData({
                      media: violationMedia,
                      report: violationReport,
                    })
                  }
                  className="relative aspect-[16/10] bg-slate-100 overflow-hidden cursor-pointer group"
                >
                  <img
                    src={violationMedia.processed_path || violationMedia.file_path || violationPhotoSrc}
                    alt={violationMedia.original_name}
                    referrerPolicy="no-referrer"
                    onError={(e) => handleMediaImageError(e, violationMedia)}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  />
                  <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/95 border border-slate-200 text-slate-800 text-[11px] font-semibold shadow-xs opacity-95 group-hover:opacity-100">
                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                    Preview
                  </span>
                </div>

                <div className="p-3.5 bg-white flex flex-wrap items-center justify-between gap-2 text-xs border-t border-slate-100">
                  <div className="flex flex-wrap gap-1.5">
                    {(violationDetails.labels.length > 0
                      ? violationDetails.labels
                          .sort((a, b) =>
                            a.status === 'violation' ? -1 : b.status === 'violation' ? 1 : 0
                          )
                          .slice(0, 3)
                      : [
                          { text: 'No Safety Vest', status: 'violation', conf: 92 },
                          { text: 'No Helmet', status: 'violation', conf: 89 },
                        ]
                    ).map((lbl, i) => (
                      <span
                        key={i}
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          lbl.status === 'violation'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {lbl.text} · {lbl.conf}%
                      </span>
                    ))}
                  </div>
                  {violationMedia.analysis_id && (
                    <button
                      type="button"
                      onClick={() => onNavigateToReport(violationMedia.analysis_id!)}
                      className="text-red-600 font-semibold hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Inspect &rarr;
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Full Responsive Side-by-Side Grid of All Previously Analyzed Images */}
        {visibleAnalyzedImages.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60">
            <FileImage className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-700">
              No analyzed images match this filter.
            </p>
            <button
              type="button"
              onClick={() => onNavigateToUpload('image')}
              className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Analyze New Image</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
            {visibleAnalyzedImages.map((item) => {
              const violations = item.confirmed_violations ?? 0;
              const isCompliant = violations === 0;
              const score = Math.round(item.safety_score ?? (isCompliant ? 100 : 65));
              const workers = item.total_persons ?? 1;

              return (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between group"
                >
                  <div
                    onClick={() => setLightboxData({ media: item, report: null })}
                    className="relative aspect-[16/10] bg-slate-100 overflow-hidden cursor-pointer border-b border-slate-100"
                  >
                    <img
                      src={getPreferredMediaSrc(item)}
                      alt={item.original_name}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleMediaImageError(e, item)}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                    <span
                      className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-bold shadow-xs ${
                        isCompliant
                          ? 'bg-emerald-600 text-white'
                          : 'bg-red-600 text-white'
                      }`}
                    >
                      {isCompliant ? 'COMPLIANT' : `${violations} VIOLATION${violations === 1 ? '' : 'S'}`}
                    </span>
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-white/95 border border-slate-200 text-slate-900 font-mono tabular-figures text-[11px] font-bold shadow-xs">
                      {score}%
                    </span>
                  </div>

                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div>
                      <p
                        title={item.original_name}
                        className="text-xs font-bold text-slate-900 truncate"
                      >
                        {item.original_name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {item.site_name} · {new Date(item.created_at).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                      <span className="font-mono tabular-figures text-slate-600">
                        {workers} Worker{workers === 1 ? '' : 's'}
                      </span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setLightboxData({ media: item, report: null })}
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-600 font-semibold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </button>
                        {item.analysis_id && (
                          <button
                            type="button"
                            onClick={() => onNavigateToReport(item.analysis_id!)}
                            className="inline-flex items-center gap-0.5 text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                          >
                            <span>Report</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Analyzed Videos — Connected to Backend Video Detection Records */}
      <section
        aria-label="Recent Analyzed Videos"
        className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Film className="w-4 h-4 text-blue-600" />
              Recent Analyzed Videos
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                {analyzedVideosList.length}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              Frame-by-frame CCTV &amp; industrial video PPE inspections with tracked workers and RAG chat
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateToUpload('video')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
          >
            <FileVideo className="w-3.5 h-3.5" />
            <span>Analyze New Video</span>
          </button>
        </div>

        {analyzedVideosList.length === 0 ? (
          <div className="py-8 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60">
            <FileVideo className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-700">No analyzed videos yet.</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Upload an MP4, AVI, MOV, MKV, or WEBM clip to run frame-by-frame worker tracking &amp; PPE detection.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {analyzedVideosList.slice(0, 6).map((vid) => {
              const violations = vid.confirmed_violations ?? 0;
              const score = Math.round(vid.safety_score ?? 0);
              const isFailed = vid.status === 'failed';
              const isProcessing = vid.status === 'processing';

              return (
                <article
                  key={vid.id}
                  className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div className="relative aspect-[16/10] bg-slate-100 overflow-hidden border-b border-slate-100">
                    {vid.processed_path ? (
                      <img
                        src={vid.processed_path}
                        alt={vid.original_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                        <FileVideo className="w-8 h-8" />
                        <span className="text-[11px] font-semibold uppercase">{vid.status}</span>
                      </div>
                    )}
                    <span
                      className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-bold shadow-xs uppercase ${
                        isFailed
                          ? 'bg-red-600 text-white'
                          : isProcessing
                          ? 'bg-amber-500 text-white'
                          : violations === 0
                          ? 'bg-emerald-600 text-white'
                          : 'bg-red-600 text-white'
                      }`}
                    >
                      {isFailed
                        ? 'FAILED'
                        : isProcessing
                        ? 'PROCESSING'
                        : violations === 0
                        ? 'COMPLIANT'
                        : `${violations} VIOLATION${violations === 1 ? '' : 'S'}`}
                    </span>
                    {vid.duration_sec !== undefined && vid.duration_sec > 0 && (
                      <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-slate-900/80 text-white font-mono text-[10px] font-bold inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {Number(vid.duration_sec).toFixed(1)}s
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div>
                      <p title={vid.original_name} className="text-xs font-bold text-slate-900 truncate">
                        {vid.original_name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {vid.site_name} · {vid.frames_analyzed ?? 0} frames · {vid.unique_workers ?? vid.total_persons ?? 0} workers
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
                      <span className="font-mono font-bold text-slate-700">
                        {isFailed ? 'Inference Error' : `${score}% Safety`}
                      </span>
                      <div className="flex items-center gap-2">
                        {vid.analysis_id && !isFailed && (
                          <button
                            type="button"
                            onClick={() => onNavigateToReport(vid.analysis_id!)}
                            className="inline-flex items-center gap-0.5 text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                          >
                            <span>Open Video Report</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                        {confirmDeleteVideoId === vid.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteDashboardVideo(vid.id)}
                              className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteVideoId(null)}
                              className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteVideoId(vid.id)}
                            className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Delete analyzed video"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Lightbox Image Preview Modal */}
      <ImageLightboxModal
        media={lightboxData?.media || null}
        initialReport={lightboxData?.report || null}
        onClose={() => setLightboxData(null)}
        onOpenFullReport={onNavigateToReport}
      />
    </div>
  );
};
