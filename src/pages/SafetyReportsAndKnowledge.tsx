import React, { useState, useEffect } from 'react';
import {
  FileText,
  BookOpen,
  Search,
  Filter,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Calendar,
  Building2,
  HardHat,
  ChevronRight,
  Upload,
  Download,
  Trash2,
  RefreshCw,
  Sparkles,
  FileSpreadsheet,
  CheckCircle2,
  FileVideo,
  FileImage,
} from 'lucide-react';
import { api } from '../services/api';
import { MediaItem, KnowledgeDocument } from '../types';
import { useTheme } from '../context/ThemeContext';

interface SafetyReportsAndKnowledgeProps {
  onSelectReport: (analysisId: string) => void;
  onNavigateToUpload: () => void;
  defaultSite?: string;
}

export const SafetyReportsAndKnowledge: React.FC<SafetyReportsAndKnowledgeProps> = ({
  onSelectReport,
  onNavigateToUpload,
  defaultSite = 'All',
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeSubTab, setActiveSubTab] = useState<'images' | 'standards'>('images');
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [siteFilter, setSiteFilter] = useState(defaultSite);
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState('newest');

  // Document upload modal
  const [isUploadDocOpen, setIsUploadDocOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('Company Policy');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  useEffect(() => {
    loadData();
  }, [siteFilter, sortOrder]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [mediaRes, docsRes] = await Promise.all([
        api.getMediaList({
          search: searchQuery || undefined,
          site: siteFilter === 'All' ? undefined : siteFilter,
          sort: sortOrder,
        }),
        api.getKnowledgeDocuments(),
      ]);
      setMediaList(mediaRes);
      setKnowledgeDocs(docsRes);
    } catch (err) {
      console.error('Failed to load safety reports & knowledge base:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) return;
    setIsUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append('docFile', docFile);
      fd.append('title', docTitle || docFile.name);
      fd.append('category', docCategory);
      await api.uploadKnowledgeDocument(fd);
      setIsUploadDocOpen(false);
      setDocFile(null);
      setDocTitle('');
      await loadData();
    } catch (err: any) {
      alert(`Upload failed: ${err.message}`);
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!confirm('Are you sure you want to remove this document from the knowledge base?')) return;
    try {
      await api.deleteKnowledgeDocument(docId);
      await loadData();
    } catch (err: any) {
      alert(`Delete failed: ${err.message}`);
    }
  };

  // Filtered media items
  const filteredMedia = mediaList.filter((m) => {
    if (!m.analysis_id) return false; // Show analyzed images
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = m.original_name.toLowerCase().includes(q);
      const matchSite = (m.site_name || '').toLowerCase().includes(q);
      if (!matchName && !matchSite) return false;
    }
    if (statusFilter === 'Compliant') {
      return (m.confirmed_violations ?? 0) === 0;
    }
    if (statusFilter === 'Violations') {
      return (m.confirmed_violations ?? 0) > 0;
    }
    if (statusFilter === 'Critical') {
      return (m.safety_score ?? 100) < 75;
    }
    return true;
  });

  // Aggregate stats
  const totalAnalyzed = mediaList.filter((m) => m.analysis_id).length;
  const totalViolations = mediaList.reduce((acc, m) => acc + (m.confirmed_violations || 0), 0);
  const avgScore = totalAnalyzed > 0
    ? Math.round(mediaList.filter((m) => m.analysis_id).reduce((acc, m) => acc + (m.safety_score || 0), 0) / totalAnalyzed)
    : 100;

  return (
    <div className={`p-6 max-w-7xl mx-auto space-y-6 ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
      {/* Header Banner */}
      <div
        className={`p-6 rounded-2xl border transition-colors shadow-xs ${
          isDark
            ? 'bg-slate-900 border-slate-800'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/10 text-teal-400 border border-teal-500/20">
                Image-Wise Safety Intelligence
              </span>
              <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {totalAnalyzed} Analyzed Inspections
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Safety Reports &amp; Knowledge Base
            </h1>
            <p className={`text-xs mt-1 max-w-2xl ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Browse all analyzed workplace surveillance images. Select any image to inspect its YOLOv8 detections, compliance charts, risk analysis, and converse with the AI Safety Assistant.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onNavigateToUpload}
              className="flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload &amp; Analyze New Media</span>
            </button>
          </div>
        </div>

        {/* Aggregate KPI Strip */}
        <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
          <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
            <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Analyzed Images
            </span>
            <p className="text-xl font-bold mt-0.5 text-teal-400">{totalAnalyzed}</p>
          </div>

          <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
            <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Avg Safety Score
            </span>
            <p className={`text-xl font-bold mt-0.5 ${avgScore >= 85 ? 'text-emerald-400' : avgScore >= 70 ? 'text-amber-400' : 'text-red-400'}`}>
              {avgScore}%
            </p>
          </div>

          <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
            <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Total Violations
            </span>
            <p className={`text-xl font-bold mt-0.5 ${totalViolations > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
              {totalViolations}
            </p>
          </div>

          <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
            <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Active Standards
            </span>
            <p className="text-xl font-bold mt-0.5 text-indigo-400">{knowledgeDocs.length} Indexed</p>
          </div>
        </div>
      </div>

      {/* Sub-tab Navigation: Analyzed Images vs Standards Documents */}
      <div className="flex items-center justify-between border-b border-slate-700/40 pb-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveSubTab('images')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeSubTab === 'images'
                ? 'bg-teal-600 text-white shadow-sm'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
          >
            <FileImage className="w-4 h-4" />
            <span>Analyzed Images &amp; Safety Reports ({filteredMedia.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('standards')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeSubTab === 'standards'
                ? 'bg-teal-600 text-white shadow-sm'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Safety Knowledge Documents &amp; OSHA Standards ({knowledgeDocs.length})</span>
          </button>
        </div>

        {activeSubTab === 'standards' && (
          <button
            onClick={() => setIsUploadDocOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Safety Manual</span>
          </button>
        )}
      </div>

      {/* ==================== TAB 1: ANALYZED IMAGES & REPORTS ==================== */}
      {activeSubTab === 'images' && (
        <div className="space-y-5">
          {/* Filters Bar */}
          <div
            className={`p-4 rounded-xl border flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex flex-1 items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by file name, site, or location..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={`w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-teal-500 ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border focus:outline-none ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-200'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="All">All Statuses</option>
                <option value="Compliant">100% Compliant Only</option>
                <option value="Violations">Violations Detected</option>
                <option value="Critical">Critical Risk (&lt;75%)</option>
              </select>

              {/* Site Filter */}
              <select
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border focus:outline-none ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-200'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="All">All Sites</option>
                <option value="Apex Construction Site B">Apex Construction Site B</option>
                <option value="Detroit Auto Works Plant 3">Detroit Auto Works Plant 3</option>
                <option value="Central Distribution Hub 1">Central Distribution Hub 1</option>
                <option value="Nova Chemical Synthesis Complex">Nova Chemical Complex</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Sort:</span>
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border focus:outline-none ${
                  isDark
                    ? 'bg-slate-950 border-slate-800 text-slate-200'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="highest_risk">Highest Risk</option>
                <option value="lowest_safety">Lowest Safety Score</option>
              </select>
            </div>
          </div>

          {/* Gallery Grid */}
          {loading ? (
            <div className="p-12 text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-2">
              <RefreshCw className="w-5 h-5 animate-spin text-teal-500" />
              <span>Loading analyzed images...</span>
            </div>
          ) : filteredMedia.length === 0 ? (
            <div
              className={`p-12 text-center rounded-2xl border space-y-3 ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <FileImage className="w-10 h-10 mx-auto text-slate-400" />
              <h3 className="text-sm font-semibold">No Analyzed Images Found</h3>
              <p className={`text-xs max-w-sm mx-auto ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {searchQuery
                  ? 'No images matched your search criteria. Clear filters to see all inspections.'
                  : 'Upload an industrial image or video surveillance feed to run YOLOv8 analysis.'}
              </p>
              <button
                onClick={onNavigateToUpload}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-medium cursor-pointer"
              >
                Upload First Media File
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredMedia.map((item) => {
                const violations = item.confirmed_violations ?? 0;
                const score = item.safety_score ?? 100;
                const totalWorkers = item.total_persons ?? 0;
                const isVideo = item.media_type === 'video';

                let statusBadge = {
                  text: 'Passed',
                  bg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
                };
                if (violations > 0 && score >= 75) {
                  statusBadge = {
                    text: 'Conditional Pass',
                    bg: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
                  };
                } else if (violations > 0 && score < 75) {
                  statusBadge = {
                    text: 'Critical Action Required',
                    bg: 'bg-red-500/15 text-red-400 border-red-500/30',
                  };
                }

                // Short safety summary description
                let summaryText = 'All visible workers are compliant with mandated PPE safety policies.';
                if (violations > 0) {
                  summaryText = `${violations} safety violation${violations > 1 ? 's' : ''} detected across ${totalWorkers} worker${totalWorkers > 1 ? 's' : ''}. Requires protective gear issuance.`;
                }

                return (
                  <div
                    key={item.id}
                    onClick={() => item.analysis_id && onSelectReport(item.analysis_id)}
                    className={`rounded-2xl border overflow-hidden transition-all duration-200 cursor-pointer group flex flex-col justify-between ${
                      isDark
                        ? 'bg-slate-900 border-slate-800 hover:border-teal-500/60 hover:shadow-lg hover:shadow-teal-950/20'
                        : 'bg-white border-slate-200 hover:border-teal-500/60 hover:shadow-md'
                    }`}
                  >
                    <div>
                      {/* Image Thumbnail with Overlay */}
                      <div className={`relative h-44 overflow-hidden flex items-center justify-center ${isDark ? 'bg-slate-950' : 'bg-slate-100'}`}>
                        <img
                          src={item.processed_path || item.file_path}
                          alt={item.original_name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />

                        {/* Top Badges */}
                        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white/95 text-slate-800 border border-slate-200 shadow-xs">
                            {isVideo ? 'VIDEO SURVEILLANCE' : 'SURVEILLANCE IMAGE'}
                          </span>
                        </div>

                        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold backdrop-blur-xs ${
                              score >= 85
                                ? 'bg-emerald-500/90 text-white'
                                : score >= 70
                                ? 'bg-amber-500/90 text-white'
                                : 'bg-red-500/90 text-white'
                            }`}
                          >
                            {score}% Score
                          </span>
                        </div>
                      </div>

                      {/* Card Body */}
                      <div className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-xs font-bold truncate group-hover:text-teal-400 transition-colors">
                              {item.original_name}
                            </h3>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                              <Building2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{item.site_name}</span>
                            </div>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${statusBadge.bg}`}>
                            {statusBadge.text}
                          </span>
                        </div>

                        {/* Short Safety Summary */}
                        <p className={`text-[11px] line-clamp-2 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {summaryText}
                        </p>

                        {/* Stats Row */}
                        <div className={`grid grid-cols-2 gap-2 p-2 rounded-xl text-[11px] ${isDark ? 'bg-slate-950/60 border border-slate-800/80' : 'bg-slate-50 border border-slate-100'}`}>
                          <div>
                            <span className="text-[10px] text-slate-400 uppercase">Workers Detected</span>
                            <p className="font-bold">{totalWorkers} Personnel</p>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 uppercase">Violations</span>
                            <p className={`font-bold ${violations > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                              {violations} Issue{violations === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Card Footer Action */}
                    <div className={`p-3 border-t flex items-center justify-between text-xs ${isDark ? 'bg-slate-950/40 border-slate-800' : 'bg-slate-50/80 border-slate-100'}`}>
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(item.created_at).toLocaleDateString()}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-teal-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                          <span>Inspect &amp; Ask AI</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: REGULATORY STANDARDS & KNOWLEDGE BASE ==================== */}
      {activeSubTab === 'standards' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {knowledgeDocs.map((doc) => (
              <div
                key={doc.id}
                className={`p-5 rounded-2xl border flex flex-col justify-between ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                      {doc.category}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {doc.chunk_count || 1} Chunks
                    </span>
                  </div>

                  <h3 className="text-xs font-bold leading-snug">{doc.title}</h3>
                  <p className={`text-[11px] mt-2 line-clamp-3 leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {doc.summary || 'Official regulatory standard indexed in the SafeGuard Vision Knowledge Base.'}
                  </p>
                </div>

                <div className={`mt-4 pt-3 border-t flex items-center justify-between text-xs ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
                  <span className="text-[10px] text-slate-400">
                    {doc.original_name}
                  </span>

                  {doc.category === 'Company Policy' && (
                    <button
                      onClick={() => handleDeleteDoc(doc.id)}
                      className="p-1 text-slate-400 hover:text-red-400 transition-colors"
                      title="Delete custom policy"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Upload Knowledge Document */}
      {isUploadDocOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`p-6 rounded-2xl border max-w-md w-full shadow-2xl space-y-4 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-3 border-slate-700/50">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Upload className="w-4 h-4 text-teal-400" />
                Upload Safety Manual or Policy Document
              </h3>
              <button
                onClick={() => setIsUploadDocOpen(false)}
                className="text-slate-400 hover:text-white text-base"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleUploadDoc} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium mb-1">Document Title</label>
                <input
                  type="text"
                  placeholder="e.g. Chemical Handling Hand Protection Policy 2026"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className={`w-full p-2.5 rounded-xl border focus:outline-none focus:border-teal-500 ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block font-medium mb-1">Standard / Category</label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  className={`w-full p-2.5 rounded-xl border focus:outline-none focus:border-teal-500 ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                >
                  <option value="Company Policy">Company Policy / Site SOP</option>
                  <option value="OSHA Standards">OSHA Regulatory Standard</option>
                  <option value="PPE Specifications">PPE Technical Specification</option>
                  <option value="Audit Checklists">Safety Audit Checklist</option>
                </select>
              </div>

              <div>
                <label className="block font-medium mb-1">Select File (PDF, DOCX, TXT, MD)</label>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-teal-600 file:text-white hover:file:bg-teal-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-700/50">
                <button
                  type="button"
                  onClick={() => setIsUploadDocOpen(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!docFile || isUploadingDoc}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {isUploadingDoc ? 'Indexing...' : 'Upload & Index'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
