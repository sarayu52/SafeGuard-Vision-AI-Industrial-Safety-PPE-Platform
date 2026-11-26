import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Search,
  Eye,
  ArrowUpRight,
  RefreshCw,
  LayoutGrid,
  Table as TableIcon,
  Calendar,
  Building2,
  Check,
  FileSearch,
  HardHat,
  Filter,
  ArrowUpDown,
  RotateCcw,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { MediaItem, SafetyAlert } from '../types';
import { useToast } from '../context/ToastContext';
import { ImageLightboxModal } from '../components/ImageLightboxModal';

import liveDetectionPhoto from '../assets/images/workplace_live_detection_1795015114701.jpg';
import compliantWorkerPhoto from '../assets/images/workplace_compliant_worker_1795015098072.jpg';
import vestViolationPhoto from '../assets/images/workplace_vest_violation_1795015097271.jpg';
import bootsInspectionPhoto from '../assets/images/workplace_boots_inspection_1795015098942.jpg';

export type MonitoringStatus = 'Pending' | 'Reviewed' | 'Resolved';

interface ViolationMonitoringProps {
  onNavigateToReport: (analysisId: string) => void;
  defaultSite?: string;
  onStatusUpdated?: () => void;
}

function toDisplayStatus(dbStatus: SafetyAlert['status']): MonitoringStatus {
  if (dbStatus === 'Resolved') return 'Resolved';
  if (dbStatus === 'Acknowledged') return 'Reviewed';
  return 'Pending';
}

function toDbStatus(status: MonitoringStatus): SafetyAlert['status'] {
  if (status === 'Resolved') return 'Resolved';
  if (status === 'Reviewed') return 'Acknowledged';
  return 'Active';
}

function formatViolationType(ppeItem: string, message?: string): string {
  const key = (ppeItem || '').toLowerCase();
  if (key.includes('helmet') || key.includes('head')) return 'Missing Helmet';
  if (key.includes('vest') || key.includes('hi_vis')) return 'Missing Safety Vest';
  if (key.includes('glove')) return 'Missing Gloves';
  if (key.includes('shoe') || key.includes('boot') || key.includes('foot')) {
    return 'Missing Safety Shoes';
  }
  if (key.includes('goggle') || key.includes('eye') || key.includes('glass')) {
    return 'Missing Goggles';
  }
  if (key.includes('mask') || key.includes('respirator')) return 'Missing Respirator';
  if (message && message.toLowerCase().includes('missing')) return message;
  return `Missing ${ppeItem.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`;
}

function getFallbackPhotoForViolation(alert: SafetyAlert): string {
  const item = (alert.ppe_item || '').toLowerCase();
  if (item.includes('vest')) return vestViolationPhoto;
  if (item.includes('shoe') || item.includes('boot')) return bootsInspectionPhoto;
  if (item.includes('helmet')) return liveDetectionPhoto;
  return compliantWorkerPhoto;
}

function getViolationImageSrc(alert: SafetyAlert): string {
  return (
    alert.processed_path ||
    alert.evidence_img ||
    alert.file_path ||
    getFallbackPhotoForViolation(alert)
  );
}

function handleViolationImageError(
  e: React.SyntheticEvent<HTMLImageElement>,
  alert: SafetyAlert
) {
  const img = e.currentTarget;
  if (!img.dataset.triedRaw && alert.file_path && img.getAttribute('src') !== alert.file_path) {
    img.dataset.triedRaw = '1';
    img.src = alert.file_path;
    return;
  }
  if (!img.dataset.triedFallback) {
    img.dataset.triedFallback = '1';
    img.src = getFallbackPhotoForViolation(alert);
  }
}

export const ViolationMonitoring: React.FC<ViolationMonitoringProps> = ({
  onNavigateToReport,
  defaultSite,
  onStatusUpdated,
}) => {
  const { showToast } = useToast();

  const [allViolations, setAllViolations] = useState<SafetyAlert[]>([]);
  const [violations, setViolations] = useState<SafetyAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Search & Multi-Facet Filters
  const [statusFilter, setStatusFilter] = useState<'all' | MonitoringStatus>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'severity'>('newest');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Status update modal & loading state
  const [editingViolation, setEditingViolation] = useState<SafetyAlert | null>(null);
  const [targetStatus, setTargetStatus] = useState<MonitoringStatus>('Reviewed');
  const [statusNotes, setStatusNotes] = useState<string>('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Lightbox preview
  const [lightboxMedia, setLightboxMedia] = useState<MediaItem | null>(null);

  // Compute effective ISO date bounds from preset or custom inputs
  const effectiveDateBounds = useMemo(() => {
    const today = new Date();
    const toYmd = (d: Date) => d.toISOString().slice(0, 10);
    if (datePreset === 'today') {
      const ymd = toYmd(today);
      return { from: ymd, to: ymd };
    }
    if (datePreset === '7d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 6);
      return { from: toYmd(start), to: toYmd(today) };
    }
    if (datePreset === '30d') {
      const start = new Date(today);
      start.setDate(start.getDate() - 29);
      return { from: toYmd(start), to: toYmd(today) };
    }
    if (datePreset === 'custom') {
      return { from: dateFrom, to: dateTo };
    }
    return { from: '', to: '' };
  }, [datePreset, dateFrom, dateTo]);

  // Initial baseline fetch for status KPI totals & dropdown options
  useEffect(() => {
    loadBaselineViolations();
  }, [defaultSite]);

  const loadBaselineViolations = async () => {
    setLoading(true);
    try {
      const res = await api.getAlerts({
        site: defaultSite === 'All' ? undefined : defaultSite,
      });
      const list = res.alerts || [];
      setAllViolations(list);
      setViolations(list);
    } catch (err: any) {
      showToast(err.message || 'Failed to load detected violations', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Server-backed Search & Filter query whenever filters change (debounced for typing)
  useEffect(() => {
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.getAlerts({
          status: statusFilter,
          severity: severityFilter,
          ppe: typeFilter,
          site: defaultSite === 'All' ? undefined : defaultSite,
          department: departmentFilter,
          search: searchQuery.trim() || undefined,
          dateFrom: effectiveDateBounds.from || undefined,
          dateTo: effectiveDateBounds.to || undefined,
          sort: sortBy,
        });
        setViolations(res.alerts || []);
      } catch {
        // Keep current client-side state if transient network error occurs
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [
    statusFilter,
    typeFilter,
    departmentFilter,
    severityFilter,
    searchQuery,
    effectiveDateBounds.from,
    effectiveDateBounds.to,
    sortBy,
    defaultSite,
  ]);

  const loadViolations = async () => {
    await loadBaselineViolations();
    const res = await api.getAlerts({
      status: statusFilter,
      severity: severityFilter,
      ppe: typeFilter,
      site: defaultSite === 'All' ? undefined : defaultSite,
      department: departmentFilter,
      search: searchQuery.trim() || undefined,
      dateFrom: effectiveDateBounds.from || undefined,
      dateTo: effectiveDateBounds.to || undefined,
      sort: sortBy,
    });
    setViolations(res.alerts || []);
  };

  // Distinct departments / locations for dropdown filter
  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    allViolations.forEach((v) => {
      const label = v.department || v.location_code || v.site_name;
      if (label) set.add(label);
    });
    return Array.from(set).sort();
  }, [allViolations]);

  // Distinct violation types present in database + standard PPE classes
  const violationTypeOptions = useMemo(() => {
    const map = new Map<string, string>([
      ['helmet', 'Missing Helmet'],
      ['vest', 'Missing Safety Vest'],
      ['gloves', 'Missing Gloves'],
      ['safety_shoes', 'Missing Safety Shoes'],
      ['goggles', 'Missing Goggles'],
    ]);
    allViolations.forEach((v) => {
      if (v.ppe_item && !map.has(v.ppe_item)) {
        map.set(v.ppe_item, formatViolationType(v.ppe_item, v.message));
      }
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [allViolations]);

  // Counts by Pending / Reviewed / Resolved across full site dataset
  const counts = useMemo(() => {
    let pending = 0;
    let reviewed = 0;
    let resolved = 0;
    allViolations.forEach((v) => {
      const st = toDisplayStatus(v.status);
      if (st === 'Pending') pending++;
      else if (st === 'Reviewed') reviewed++;
      else resolved++;
    });
    return {
      total: allViolations.length,
      pending,
      reviewed,
      resolved,
    };
  }, [allViolations]);

  // Instant client-side filter mirror so typing feels zero-latency while server sync runs
  const filteredViolations = useMemo(() => {
    const severityOrder: Record<string, number> = {
      Critical: 1,
      High: 2,
      Medium: 3,
      Low: 4,
    };

    const list = violations.filter((v) => {
      const displayStatus = toDisplayStatus(v.status);
      if (statusFilter !== 'all' && displayStatus !== statusFilter) return false;

      if (typeFilter !== 'all' && v.ppe_item !== typeFilter) return false;

      if (severityFilter !== 'all' && v.severity !== severityFilter) return false;

      if (departmentFilter !== 'all') {
        const matchesDept =
          v.department === departmentFilter ||
          v.location_code === departmentFilter ||
          v.site_name === departmentFilter;
        if (!matchesDept) return false;
      }

      if (effectiveDateBounds.from || effectiveDateBounds.to) {
        const recDate = (v.created_at || '').slice(0, 10);
        if (effectiveDateBounds.from && recDate < effectiveDateBounds.from) return false;
        if (effectiveDateBounds.to && recDate > effectiveDateBounds.to) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const vType = formatViolationType(v.ppe_item, v.message).toLowerCase();
        const match =
          v.id.toLowerCase().includes(q) ||
          vType.includes(q) ||
          v.ppe_item.toLowerCase().includes(q) ||
          v.message.toLowerCase().includes(q) ||
          v.site_name.toLowerCase().includes(q) ||
          (v.location_code || '').toLowerCase().includes(q) ||
          (v.department || '').toLowerCase().includes(q) ||
          (v.notes || '').toLowerCase().includes(q) ||
          (v.track_id || '').toLowerCase().includes(q) ||
          (v.original_name || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      if (sortBy === 'severity') {
        const diff = (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9);
        if (diff !== 0) return diff;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [
    violations,
    statusFilter,
    typeFilter,
    severityFilter,
    departmentFilter,
    effectiveDateBounds.from,
    effectiveDateBounds.to,
    searchQuery,
    sortBy,
  ]);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    departmentFilter !== 'all' ||
    severityFilter !== 'all' ||
    datePreset !== 'all' ||
    searchQuery.trim().length > 0;

  const resetAllFilters = () => {
    setStatusFilter('all');
    setTypeFilter('all');
    setDepartmentFilter('all');
    setSeverityFilter('all');
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('newest');
    setSearchQuery('');
  };

  const handleQuickStatusChange = async (
    violation: SafetyAlert,
    nextStatus: MonitoringStatus,
    notes?: string
  ) => {
    setUpdatingId(violation.id);
    try {
      const dbStatus = toDbStatus(nextStatus);
      const defaultNote =
        nextStatus === 'Resolved'
          ? 'Violation addressed and PPE compliance verified'
          : nextStatus === 'Reviewed'
          ? 'Safety team reviewed violation evidence'
          : 'Reopened for follow-up inspection';

      await api.updateAlert(violation.id, {
        status: dbStatus,
        notes: notes !== undefined ? notes : defaultNote,
      });

      const applyStatusUpdate = (list: SafetyAlert[]) =>
        list.map((item) =>
          item.id === violation.id
            ? {
                ...item,
                status: dbStatus,
                notes: notes !== undefined ? notes : defaultNote,
                resolved_at: new Date().toISOString(),
              }
            : item
        );

      setAllViolations(applyStatusUpdate);
      setViolations(applyStatusUpdate);

      setEditingViolation(null);
      setStatusNotes('');
      onStatusUpdated?.();
      showToast(`Violation status updated to ${nextStatus}.`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to update violation status', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const openLightboxForViolation = (v: SafetyAlert) => {
    setLightboxMedia({
      id: v.media_id,
      filename: v.original_name || `${v.ppe_item}_detection.jpg`,
      original_name: v.original_name || formatViolationType(v.ppe_item, v.message),
      file_path: v.file_path || getViolationImageSrc(v),
      processed_path: v.processed_path || v.evidence_img || v.file_path || null,
      mime_type: v.media_type === 'video' ? 'video/mp4' : 'image/jpeg',
      media_type: v.media_type || 'image',
      file_size: 0,
      site_name: v.site_name,
      industry: v.industry || 'Workplace Safety',
      location_code: v.location_code,
      department: v.department,
      status: 'completed',
      created_at: v.created_at,
      analysis_id: v.analysis_id,
      confirmed_violations: 1,
    });
  };

  const openStatusModal = (violation: SafetyAlert, initialTarget: MonitoringStatus) => {
    setEditingViolation(violation);
    setTargetStatus(initialTarget);
    setStatusNotes(violation.notes || '');
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5 animate-fade-in">
      {/* Light Minimalist Page Header */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                Violation Monitoring
              </h1>
              <p className="text-xs text-slate-500">
                AI-detected workplace safety violations with location, evidence snapshots, and review status tracking
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
          </div>

          <button
            type="button"
            onClick={loadViolations}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {/* Summary Status Cards */}
      <section
        aria-label="Violation Status Summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
      >
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            statusFilter === 'all'
              ? 'bg-blue-50/70 border-blue-300 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Detected</span>
            <HardHat className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-extrabold font-mono tabular-figures text-slate-900 mt-1">
            {counts.total}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">All recorded PPE violations</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('Pending')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            statusFilter === 'Pending'
              ? 'bg-red-50/80 border-red-300 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-red-700">Pending</span>
            <AlertTriangle className="w-4 h-4 text-red-600" />
          </div>
          <p className="text-2xl font-extrabold font-mono tabular-figures text-slate-900 mt-1">
            {counts.pending}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Awaiting safety inspection</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('Reviewed')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            statusFilter === 'Reviewed'
              ? 'bg-amber-50/80 border-amber-300 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-700">Reviewed</span>
            <FileSearch className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold font-mono tabular-figures text-slate-900 mt-1">
            {counts.reviewed}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Verified by safety officer</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('Resolved')}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            statusFilter === 'Resolved'
              ? 'bg-emerald-50/80 border-emerald-300 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700">Resolved</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold font-mono tabular-figures text-slate-900 mt-1">
            {counts.resolved}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Corrective action completed</p>
        </button>
      </section>

      {/* Dedicated Search & Multi-Filter Control Panel */}
      <section
        aria-label="Search and Filter Violation Records"
        className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3 text-xs"
      >
        {/* Top Row: Search Input + Date Range + Sort */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search safety violation records"
              placeholder="Search by violation type (Missing Helmet), site, department, zone, worker track ID, or notes..."
              className="w-full pl-9 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-blue-500 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search query"
                className="absolute right-2.5 top-2 p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={datePreset}
                onChange={(e) =>
                  setDatePreset(e.target.value as 'all' | 'today' | '7d' | '30d' | 'custom')
                }
                aria-label="Filter by detection date range"
                className="bg-transparent text-slate-700 font-semibold focus:outline-none cursor-pointer"
              >
                <option value="all">All Dates</option>
                <option value="today">Today</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
                <option value="custom">Custom Date Range</option>
              </select>
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'severity')}
                aria-label="Sort violation records"
                className="bg-transparent text-slate-700 font-semibold focus:outline-none cursor-pointer"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="severity">Highest Severity</option>
              </select>
            </div>
          </div>
        </div>

        {/* Custom Date Range Picker Row (shown when Custom Date Range is active) */}
        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2.5 p-2.5 rounded-xl bg-blue-50/50 border border-blue-200/70">
            <span className="text-[11px] font-semibold text-blue-800">Detection Window:</span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
              <span>From</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
              <span>To</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>
        )}

        {/* Second Row: Status Tabs + Violation Type + Location/Department + Severity */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter Tabs */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
              {(['all', 'Pending', 'Reviewed', 'Resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'All Status' : st}
                </button>
              ))}
            </div>

            {/* Violation Type Filter */}
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by violation type"
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="all">All Violation Types</option>
              {violationTypeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Department / Location Filter */}
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="Filter by location or department"
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold focus:outline-none focus:border-blue-500 cursor-pointer max-w-[210px]"
            >
              <option value="all">All Locations / Depts</option>
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            {/* Severity Filter */}
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              aria-label="Filter by severity"
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="all">All Severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>

        {/* Result Count & Active Filter Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-blue-600" />
            <span>
              Showing{' '}
              <strong className="font-mono tabular-figures text-slate-900">
                {filteredViolations.length}
              </strong>{' '}
              of{' '}
              <strong className="font-mono tabular-figures text-slate-900">
                {allViolations.length}
              </strong>{' '}
              violation records
            </span>
            {searching && (
              <span className="text-blue-600 font-medium">· Updating results...</span>
            )}
          </div>

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-1.5">
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-semibold cursor-pointer"
                >
                  <span>Search: &ldquo;{searchQuery.trim()}&rdquo;</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {statusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-semibold cursor-pointer"
                >
                  <span>Status: {statusFilter}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {typeFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setTypeFilter('all')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-semibold cursor-pointer"
                >
                  <span>Type: {formatViolationType(typeFilter)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {departmentFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setDepartmentFilter('all')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-semibold cursor-pointer"
                >
                  <span>Location: {departmentFilter}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {severityFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSeverityFilter('all')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-semibold cursor-pointer"
                >
                  <span>Severity: {severityFilter}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {datePreset !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    setDatePreset('all');
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-semibold cursor-pointer"
                >
                  <span>
                    Date:{' '}
                    {datePreset === 'today'
                      ? 'Today'
                      : datePreset === '7d'
                      ? 'Last 7 Days'
                      : datePreset === '30d'
                      ? 'Last 30 Days'
                      : `${dateFrom || 'Start'} → ${dateTo || 'Now'}`}
                  </span>
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Main Content: Loading / Empty / Cards / Table */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...Array(6)].map((_, idx) => (
            <div
              key={idx}
              className="h-80 rounded-2xl bg-white border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      ) : filteredViolations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3 shadow-xs">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900">No Matching Violations Found</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            There are no workplace violation records matching your current search or filter settings.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear All Filters</span>
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        /* Side-by-Side Violation Record Cards */
        <section
          aria-label="Detected Violation Records"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {filteredViolations.map((v) => {
            const displayStatus = toDisplayStatus(v.status);
            const violationTitle = formatViolationType(v.ppe_item, v.message);
            const imgSrc = getViolationImageSrc(v);
            const detectedDate = new Date(v.created_at);
            const locationPrimary = v.department || v.location_code || 'General Operations';
            const severityBadge =
              v.severity === 'Critical'
                ? 'bg-red-600 text-white'
                : v.severity === 'High'
                ? 'bg-orange-500 text-white'
                : v.severity === 'Medium'
                ? 'bg-amber-500 text-white'
                : 'bg-blue-600 text-white';

            const statusBadgeClass =
              displayStatus === 'Resolved'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : displayStatus === 'Reviewed'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-red-50 text-red-700 border-red-200';

            return (
              <article
                key={v.id}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between group"
              >
                {/* Detected Image Preview */}
                <div>
                  <div
                    onClick={() => openLightboxForViolation(v)}
                    className="relative aspect-[16/10] bg-slate-100 overflow-hidden cursor-pointer border-b border-slate-100"
                  >
                    <img
                      src={imgSrc}
                      alt={`${violationTitle} at ${v.site_name}`}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleViolationImageError(e, v)}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                    <span
                      className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-bold shadow-xs ${severityBadge}`}
                    >
                      {v.severity.toUpperCase()}
                    </span>
                    <span
                      className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-md border text-[11px] font-bold shadow-xs ${statusBadgeClass}`}
                    >
                      {displayStatus}
                    </span>
                    <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/95 border border-slate-200 text-slate-800 text-[11px] font-semibold shadow-xs">
                      <Eye className="w-3.5 h-3.5 text-blue-600" />
                      Preview
                    </span>
                  </div>

                  {/* Violation Metadata */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{violationTitle}</h3>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{v.message}</p>
                      </div>
                      {v.track_id && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] font-semibold text-slate-700 shrink-0">
                          {v.track_id}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-1 text-[11px] text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="font-semibold text-slate-800 truncate">{v.site_name}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">
                          Dept / Location: <strong className="text-slate-700">{locationPrimary}</strong>
                          {v.location_code && v.department ? ` (${v.location_code})` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono tabular-figures text-slate-500">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {detectedDate.toLocaleDateString()} ·{' '}
                          {detectedDate.toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    {v.notes && (
                      <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                        <strong className="text-slate-800">Notes:</strong> {v.notes}
                      </p>
                    )}
                  </div>
                </div>

                {/* Status Action Footer */}
                <div className="px-4 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5">
                    <label
                      htmlFor={`status-${v.id}`}
                      className="text-[11px] font-semibold text-slate-500"
                    >
                      Status:
                    </label>
                    <select
                      id={`status-${v.id}`}
                      disabled={updatingId === v.id}
                      value={displayStatus}
                      onChange={(e) => {
                        const next = e.target.value as MonitoringStatus;
                        if (next === 'Resolved' || next === 'Reviewed') {
                          openStatusModal(v, next);
                        } else {
                          handleQuickStatusChange(v, next);
                        }
                      }}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-bold focus:outline-none cursor-pointer ${statusBadgeClass}`}
                    >
                      <option value="Pending">Pending</option>
                      <option value="Reviewed">Reviewed</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigateToReport(v.analysis_id)}
                    className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <span>Report</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        /* Structured Data Table View */
        <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Evidence</th>
                  <th className="py-3 px-4">Violation Type</th>
                  <th className="py-3 px-4">Detection Date &amp; Time</th>
                  <th className="py-3 px-4">Location / Department</th>
                  <th className="py-3 px-4">Severity</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredViolations.map((v) => {
                  const displayStatus = toDisplayStatus(v.status);
                  const violationTitle = formatViolationType(v.ppe_item, v.message);
                  const detectedDate = new Date(v.created_at);
                  const locationPrimary = v.department || v.location_code || 'Operations Floor';

                  const statusBadgeClass =
                    displayStatus === 'Resolved'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : displayStatus === 'Reviewed'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-red-50 text-red-700 border-red-200';

                  return (
                    <tr key={v.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => openLightboxForViolation(v)}
                          className="w-16 h-11 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer block"
                          title="Preview detected image"
                        >
                          <img
                            src={getViolationImageSrc(v)}
                            alt={violationTitle}
                            referrerPolicy="no-referrer"
                            onError={(e) => handleViolationImageError(e, v)}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{violationTitle}</p>
                        <p className="text-[11px] text-slate-500 truncate max-w-[220px]">
                          {v.track_id ? `${v.track_id} · ` : ''}
                          {v.message}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-figures text-slate-600 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{detectedDate.toLocaleDateString()}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 pl-5">
                          {detectedDate.toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-800">{v.site_name}</p>
                        <p className="text-[11px] text-slate-500">
                          {locationPrimary}
                          {v.location_code && v.department ? ` · ${v.location_code}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            v.severity === 'Critical'
                              ? 'bg-red-100 text-red-700'
                              : v.severity === 'High'
                              ? 'bg-orange-100 text-orange-700'
                              : v.severity === 'Medium'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {v.severity}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          disabled={updatingId === v.id}
                          value={displayStatus}
                          onChange={(e) => {
                            const next = e.target.value as MonitoringStatus;
                            if (next === 'Resolved' || next === 'Reviewed') {
                              openStatusModal(v, next);
                            } else {
                              handleQuickStatusChange(v, next);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold focus:outline-none cursor-pointer ${statusBadgeClass}`}
                        >
                          <option value="Pending">Pending</option>
                          <option value="Reviewed">Reviewed</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigateToReport(v.analysis_id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Status Update & Notes Modal */}
      {editingViolation && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditingViolation(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4 animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Update Violation Status
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatViolationType(editingViolation.ppe_item, editingViolation.message)} ·{' '}
                  {editingViolation.site_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingViolation(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Workflow Status
              </label>
              <div className="grid grid-cols-3 gap-2 text-xs">
                {(['Pending', 'Reviewed', 'Resolved'] as MonitoringStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTargetStatus(st)}
                    className={`py-2 px-3 rounded-xl border font-semibold transition-all cursor-pointer ${
                      targetStatus === st
                        ? st === 'Resolved'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : st === 'Reviewed'
                          ? 'bg-amber-500 border-amber-500 text-white'
                          : 'bg-red-600 border-red-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Inspection / Corrective Action Notes
              </label>
              <textarea
                rows={3}
                value={statusNotes}
                onChange={(e) => setStatusNotes(e.target.value)}
                placeholder="Record safety supervisor review or corrective PPE action taken..."
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingViolation(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingId === editingViolation.id}
                onClick={() =>
                  handleQuickStatusChange(editingViolation, targetStatus, statusNotes)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{updatingId === editingViolation.id ? 'Saving...' : 'Save Status'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Detected Image Modal */}
      <ImageLightboxModal
        media={lightboxMedia}
        onClose={() => setLightboxMedia(null)}
        onOpenFullReport={onNavigateToReport}
      />
    </div>
  );
};
