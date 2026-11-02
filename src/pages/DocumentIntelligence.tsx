import React, { useState, useEffect } from 'react';
import {
  FileText,
  BookOpen,
  LayoutDashboard,
  ShieldCheck,
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Printer,
  Sparkles,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  Upload,
  Trash2,
  ChevronRight,
  ExternalLink,
  Info,
  RefreshCw,
  HardHat,
  Eye,
  FileCheck,
  HelpCircle,
  Building2,
  Calendar,
  Layers,
  Award,
} from 'lucide-react';
import { api } from '../services/api';
import {
  DocIntelligenceDashboardStats,
  InspectionReportListItem,
  InspectionReportDoc,
  KnowledgeDocument,
  KnowledgeChunk,
  CitationSource,
} from '../types';

interface DocumentIntelligenceProps {
  initialReportId?: string | null;
  onNavigateToUpload?: () => void;
  onNavigateToAnalysisReport?: (analysisId: string) => void;
}

export const DocumentIntelligence: React.FC<DocumentIntelligenceProps> = ({
  initialReportId,
  onNavigateToUpload,
  onNavigateToAnalysisReport,
}) => {
  // Tabs: 'overview' | 'reports' | 'knowledge' | 'explanation'
  const [activeTab, setActiveTab] = useState<'overview' | 'reports' | 'knowledge' | 'explanation'>(
    initialReportId ? 'reports' : 'overview'
  );

  // Stats
  const [stats, setStats] = useState<DocIntelligenceDashboardStats | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(true);

  // Reports
  const [reports, setReports] = useState<InspectionReportListItem[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [reportFilterSite, setReportFilterSite] = useState<string>('All');
  const [reportFilterStatus, setReportFilterStatus] = useState<string>('All');
  const [reportSearchQuery, setReportSearchQuery] = useState<string>('');

  // Selected Report Detail (8-section document)
  const [selectedReport, setSelectedReport] = useState<InspectionReportDoc | null>(null);
  const [isLoadingReportDetail, setIsLoadingReportDetail] = useState(false);

  // Knowledge Documents
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocument[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [selectedDocCategory, setSelectedDocCategory] = useState<string>('All');
  const [docSearchQuery, setDocSearchQuery] = useState<string>('');
  const [inspectingDoc, setInspectingDoc] = useState<{ doc: KnowledgeDocument; chunks: KnowledgeChunk[] } | null>(null);

  // Upload Document Modal
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadDocTitle, setUploadDocTitle] = useState('');
  const [uploadDocCategory, setUploadDocCategory] = useState('Company Policy');
  const [uploadDocFile, setUploadDocFile] = useState<File | null>(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // AI Safety Assistant Chat
  const [chatMessages, setChatMessages] = useState<
    Array<{
      id: string;
      role: 'user' | 'assistant';
      content: string;
      citations?: CitationSource[];
      usedAI?: boolean;
      timestamp: string;
    }>
  >([
    {
      id: 'msg-welcome',
      role: 'assistant',
      content:
        'Hello! I am the **SafeGuard Vision AI Safety Assistant**, verified against OSHA federal regulations, ANSI PPE classifications, and your enterprise site safety standards. Ask me any question regarding workplace safety compliance, glove/footwear requirements, hazard escalation ladders, or corrective protocols.',
      citations: [
        {
          docId: 'doc-osha-1910-138',
          docTitle: 'OSHA 1910.138 Hand Protection',
          section: '1910.138(a)',
          standardCode: 'OSHA 1910.138',
          snippet: 'Mandatory glove evaluation for chemical and abrasion hazards.',
          relevanceScore: 95,
        },
      ],
      usedAI: false,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isAskingChat, setIsAskingChat] = useState(false);

  // AI Architecture & Workflow Explanation State
  const [explanationStage, setExplanationStage] = useState<number>(0);
  const [showPayloadExample, setShowPayloadExample] = useState<boolean>(false);

  // Load stats
  const fetchStats = async () => {
    setIsLoadingStats(true);
    try {
      const data = await api.getDocIntelligenceStats();
      setStats(data);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingStats(false);
    }
  };

  // Load reports
  const fetchReports = async () => {
    setIsLoadingReports(true);
    try {
      const data = await api.getInspectionReports({
        site: reportFilterSite,
        status: reportFilterStatus,
        search: reportSearchQuery,
      });
      setReports(data);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingReports(false);
    }
  };

  // Load documents
  const fetchKnowledgeDocs = async () => {
    setIsLoadingDocs(true);
    try {
      const data = await api.getKnowledgeDocuments({
        category: selectedDocCategory,
        search: docSearchQuery,
      });
      setKnowledgeDocs(data);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingDocs(false);
    }
  };

  useEffect(() => {
    fetchStats();
    fetchReports();
    fetchKnowledgeDocs();
  }, []);

  useEffect(() => {
    fetchReports();
  }, [reportFilterSite, reportFilterStatus, reportSearchQuery]);

  useEffect(() => {
    fetchKnowledgeDocs();
  }, [selectedDocCategory, docSearchQuery]);

  // If initialReportId provided, open it
  useEffect(() => {
    if (initialReportId) {
      handleOpenReport(initialReportId);
    }
  }, [initialReportId]);

  const handleOpenReport = async (reportIdOrAnalysisId: string) => {
    setIsLoadingReportDetail(true);
    try {
      const report = await api.getInspectionReport(reportIdOrAnalysisId);
      setSelectedReport(report);
      setActiveTab('reports');
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingReportDetail(false);
    }
  };

  const handleDocInspect = async (docId: string) => {
    try {
      const details = await api.getKnowledgeDocument(docId);
      setInspectingDoc(details);
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!confirm('Are you sure you want to remove this document from the Knowledge Base?')) return;
    try {
      await api.deleteKnowledgeDocument(docId);
      fetchKnowledgeDocs();
      fetchStats();
      if (inspectingDoc?.doc.id === docId) {
        setInspectingDoc(null);
      }
    } catch (e) {
      alert('Failed to delete document');
    }
  };

  const handleUploadDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadDocFile) {
      setUploadError('Please select a PDF, DOCX, TXT, or MD file to upload.');
      return;
    }
    setIsUploadingDoc(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append('docFile', uploadDocFile);
      formData.append('title', uploadDocTitle.trim() || uploadDocFile.name);
      formData.append('category', uploadDocCategory);

      await api.uploadKnowledgeDocument(formData);
      setIsUploadModalOpen(false);
      setUploadDocFile(null);
      setUploadDocTitle('');
      fetchKnowledgeDocs();
      fetchStats();
    } catch (err: any) {
      setUploadError(err.message || 'Upload failed');
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleSendChat = async (questionText?: string) => {
    const q = questionText || chatInput;
    if (!q.trim() || isAskingChat) return;

    const userMsg = {
      id: `usr-${Date.now()}`,
      role: 'user' as const,
      content: q.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    if (!questionText) setChatInput('');
    setIsAskingChat(true);

    try {
      const res = await api.askSafetyAssistant(q.trim());
      const botMsg = {
        id: `bot-${Date.now()}`,
        role: 'assistant' as const,
        content: res.answer,
        citations: res.citations,
        usedAI: res.usedAI,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setChatMessages((prev) => [...prev, botMsg]);
    } catch (e: any) {
      const errorMsg = {
        id: `bot-err-${Date.now()}`,
        role: 'assistant' as const,
        content: 'I encountered an error querying the safety knowledge index. Please verify your query keywords or try again.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setChatMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsAskingChat(false);
    }
  };

  // Helper for status badge
  const getStatusBadge = (status: string) => {
    if (status === 'Passed' || status === 'Compliant') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
          <CheckCircle2 className="w-3.5 h-3.5" /> Passed
        </span>
      );
    }
    if (status === 'Conditional Pass' || status === 'Deficient') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
          <AlertTriangle className="w-3.5 h-3.5" /> Conditional Pass
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30">
        <XCircle className="w-3.5 h-3.5" /> Action Required
      </span>
    );
  };

  return (
    <div className="min-h-full bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Header Banner */}
      <div className="border-b border-slate-800 bg-slate-900/80 px-6 py-5 backdrop-blur-md sticky top-0 z-20">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-teal-400 text-xs font-semibold tracking-wider uppercase mb-1">
              <Sparkles className="w-4 h-4 text-teal-400" />
              <span>SafeGuard Vision Enterprise Intelligence</span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              Document Intelligence &amp; Knowledge Base
            </h1>
            <p className="text-xs md:text-sm text-slate-400 mt-0.5">
              Consolidated 8-section AI safety inspection reporting, regulatory OSHA compliance verification, and RAG knowledge assistant.
            </p>
          </div>

          {/* Module Navigation Tabs */}
          <div className="flex items-center bg-slate-800/80 p-1 rounded-lg border border-slate-700/60 self-start md:self-auto">
            <button
              onClick={() => {
                setActiveTab('overview');
                setSelectedReport(null);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-all ${
                activeTab === 'overview'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Overview</span>
            </button>

            <button
              onClick={() => setActiveTab('reports')}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-all ${
                activeTab === 'reports'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
              }`}
            >
              <FileCheck className="w-4 h-4" />
              <span>AI Safety Report Generator</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('knowledge');
                setSelectedReport(null);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-all ${
                activeTab === 'knowledge'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Safety Knowledge Base</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('explanation');
                setSelectedReport(null);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-medium transition-all ${
                activeTab === 'explanation'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
              }`}
            >
              <HelpCircle className="w-4 h-4" />
              <span>AI Architecture &amp; Workflow Explanation</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
        {/* ==================== TAB 1: OVERVIEW ==================== */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">Total Generated Reports</span>
                  <div className="p-2 bg-teal-500/10 rounded-lg text-teal-400 border border-teal-500/20">
                    <FileText className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-white">{stats?.totalReports || 0}</span>
                  <span className="text-xs text-emerald-400 font-medium">100% Computer Vision Verified</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Full 8-section consolidated inspection documents</p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">Knowledge Base Standards</span>
                  <div className="p-2 bg-indigo-500/10 rounded-lg text-indigo-400 border border-indigo-500/20">
                    <BookOpen className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-white">{stats?.totalKnowledgeDocs || 0}</span>
                  <span className="text-xs text-indigo-300 font-medium">{stats?.totalChunks || 0} indexed chunks</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">OSHA 1910, ANSI Z89/107, &amp; Company SOPs</p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">Compliance Rate Avg</span>
                  <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-400 border border-emerald-500/20">
                    <Award className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-white">{stats?.avgCompliance || 92}%</span>
                  <span className="text-xs text-slate-400">Avg Safety: {stats?.avgScore || 88}/100</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Weighted against active PPE Policy criteria</p>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">Active Unresolved Alerts</span>
                  <div className="p-2 bg-rose-500/10 rounded-lg text-rose-400 border border-rose-500/20">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-white">{stats?.unresolvedCount || 0}</span>
                  <span className="text-xs text-rose-400 font-medium">Pending Remediation</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Awaiting supervisor digital acknowledgment</p>
              </div>
            </div>

            {/* Quick Actions & Recent Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column: Recent Inspection Reports */}
              <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <FileCheck className="w-5 h-5 text-teal-400" />
                      <h2 className="text-sm font-semibold text-white">Recent Generated Inspection Reports</h2>
                    </div>
                    <button
                      onClick={() => setActiveTab('reports')}
                      className="text-xs text-teal-400 hover:text-teal-300 font-medium flex items-center gap-1"
                    >
                      View All Reports <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="pb-2.5 font-medium">Report Ref</th>
                          <th className="pb-2.5 font-medium">Facility / Site</th>
                          <th className="pb-2.5 font-medium">Workers</th>
                          <th className="pb-2.5 font-medium">Safety Score</th>
                          <th className="pb-2.5 font-medium">Status</th>
                          <th className="pb-2.5 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {stats?.recentReports && stats.recentReports.length > 0 ? (
                          stats.recentReports.map((r) => (
                            <tr key={r.id} className="hover:bg-slate-800/40 transition-colors">
                              <td className="py-3 font-mono font-medium text-teal-300">{r.report_number}</td>
                              <td className="py-3 text-slate-300 font-medium">{r.site_name}</td>
                              <td className="py-3 text-slate-400">{r.total_workers} detected</td>
                              <td className="py-3">
                                <span className="font-semibold text-white">{r.overall_score}</span>
                                <span className="text-slate-500">/100</span>
                              </td>
                              <td className="py-3">{getStatusBadge(r.status)}</td>
                              <td className="py-3 text-right">
                                <button
                                  onClick={() => handleOpenReport(r.id)}
                                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition-colors"
                                >
                                  Open Report
                                </button>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={6} className="py-6 text-center text-slate-500">
                              No inspection reports generated yet. Upload media to auto-generate.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                  <span>Reports are automatically generated when images/videos are uploaded.</span>
                  {onNavigateToUpload && (
                    <button
                      onClick={onNavigateToUpload}
                      className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-medium transition-colors"
                    >
                      Upload New Media
                    </button>
                  )}
                </div>
              </div>

              {/* Right Column: Knowledge Base & RAG Assistant Quick Access */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-indigo-400" />
                      <h2 className="text-sm font-semibold text-white">Safety Knowledge Base</h2>
                    </div>
                    <button
                      onClick={() => setActiveTab('knowledge')}
                      className="text-xs text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1"
                    >
                      Open Assistant <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className="text-xs text-slate-400 mb-4">
                    Active OSHA &amp; Company regulatory documents indexed for real-time policy cross-referencing:
                  </p>

                  <div className="space-y-2.5">
                    {stats?.recentDocuments && stats.recentDocuments.length > 0 ? (
                      stats.recentDocuments.slice(0, 4).map((d) => (
                        <div
                          key={d.id}
                          onClick={() => {
                            setActiveTab('knowledge');
                            handleDocInspect(d.id);
                          }}
                          className="p-2.5 rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700/50 cursor-pointer transition-colors flex items-center justify-between"
                        >
                          <div className="min-w-0 pr-2">
                            <h4 className="text-xs font-medium text-slate-200 truncate">{d.title}</h4>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                              <span className="uppercase font-mono text-indigo-300">{d.file_type}</span>
                              <span>•</span>
                              <span>{d.category}</span>
                              <span>•</span>
                              <span>{d.chunk_count} chunks</span>
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-slate-500">No documents indexed.</p>
                    )}
                  </div>
                </div>

                <div className="mt-5 p-3.5 rounded-xl bg-gradient-to-r from-teal-500/10 to-indigo-500/10 border border-teal-500/20 text-xs">
                  <div className="flex items-center gap-2 text-teal-300 font-medium mb-1">
                    <Sparkles className="w-4 h-4 text-teal-400" />
                    <span>Try Safety Knowledge Assistant</span>
                  </div>
                  <p className="text-slate-400 text-[11px] mb-2.5">
                    Ask natural questions like &quot;What are the OSHA requirements for hand protection?&quot;
                  </p>
                  <button
                    onClick={() => {
                      setActiveTab('knowledge');
                      handleSendChat('What are the OSHA requirements for hand protection in heavy industrial handling?');
                    }}
                    className="w-full py-1.5 px-3 rounded-lg bg-teal-600/80 hover:bg-teal-600 text-white text-[11px] font-medium transition-colors text-center"
                  >
                    Ask Hand Protection Rules &rarr;
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: AI SAFETY REPORT GENERATOR ==================== */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            {/* If a report is selected, render the complete 8-section document view */}
            {selectedReport ? (
              <div className="space-y-6">
                {/* Back button and Export Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 p-4 rounded-xl shadow-sm">
                  <button
                    onClick={() => setSelectedReport(null)}
                    className="flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 transition-colors"
                  >
                    &larr; Back to Reports List
                  </button>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {/* View Media Analysis Link */}
                    {onNavigateToAnalysisReport && (
                      <button
                        onClick={() => onNavigateToAnalysisReport(selectedReport.analysisId)}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-teal-400" />
                        <span>Interactive Detection Grid</span>
                      </button>
                    )}

                    {/* Export as CSV */}
                    <a
                      href={`/api/reports/${selectedReport.id}/export/csv`}
                      download={`Safety_Report_${selectedReport.reportNumber}.csv`}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Export CSV</span>
                    </a>

                    {/* Download as DOCX */}
                    <a
                      href={`/api/reports/${selectedReport.id}/export/docx`}
                      download={`Safety_Report_${selectedReport.reportNumber}.docx`}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors shadow-sm"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download DOCX</span>
                    </a>

                    {/* Print / Printable PDF */}
                    <button
                      onClick={() => window.print()}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-medium transition-colors shadow-sm"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print / PDF</span>
                    </button>
                  </div>
                </div>

                {/* Printable Inspection Document Container */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-10 shadow-lg space-y-10 print:bg-white print:text-black print:border-none print:p-0">
                  {/* Document Header */}
                  <div className="border-b border-slate-800 pb-6 print:border-slate-300">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <HardHat className="w-6 h-6 text-teal-400" />
                          <span className="text-xs font-bold uppercase tracking-wider text-teal-400">
                            SafeGuard Vision • Enterprise AI PPE Inspection Platform
                          </span>
                        </div>
                        <h2 className="text-2xl font-extrabold text-white mt-1 print:text-slate-900">
                          Workplace Safety &amp; PPE Compliance Inspection Report
                        </h2>
                        <p className="text-xs text-slate-400 mt-1 font-mono">
                          Document ID: <span className="text-teal-300 font-bold">{selectedReport.reportNumber}</span> •
                          Generated: {new Date(selectedReport.createdAt).toLocaleString()}
                        </p>
                      </div>

                      <div className="text-right">
                        {getStatusBadge(selectedReport.status)}
                        <div className="mt-2 text-xs text-slate-400">
                          Safety Score: <span className="text-white font-bold text-base">{selectedReport.executiveSummary.overallSafetyScore}</span>/100
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 1: Inspection Details */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-teal-400 font-semibold text-xs tracking-wider uppercase">
                      <Building2 className="w-4 h-4" />
                      <span>Section 1: Inspection Details</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-slate-800/40 border border-slate-800 p-4 rounded-xl text-xs">
                      <div>
                        <span className="text-slate-400 block">Facility / Site:</span>
                        <span className="font-semibold text-slate-200 text-sm">
                          {selectedReport.inspectionDetails.siteName}
                        </span>
                        <span className="text-slate-400 block text-[11px]">
                          Zone: {selectedReport.inspectionDetails.locationCode} • Dept: {selectedReport.inspectionDetails.department}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-400 block">Lead Safety Auditor:</span>
                        <span className="font-semibold text-slate-200 text-sm">
                          {selectedReport.inspectionDetails.inspector}
                        </span>
                        <span className="text-slate-400 block text-[11px]">
                          EHS Directorate Certified
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-400 block">Surveillance Media:</span>
                        <span className="font-semibold text-slate-200 text-sm truncate block" title={selectedReport.inspectionDetails.mediaFilename}>
                          {selectedReport.inspectionDetails.mediaFilename}
                        </span>
                        <span className="text-slate-400 block text-[11px]">
                          Type: {selectedReport.inspectionDetails.mediaType.toUpperCase()} • Duration: {selectedReport.inspectionDetails.durationMs}ms
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-400 block">Detection Architecture:</span>
                        <span className="font-mono text-slate-300 font-medium">
                          {selectedReport.inspectionDetails.detectionModel}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-400 block">Governing Safety Policy:</span>
                        <span className="font-mono text-slate-300 font-medium">
                          {selectedReport.inspectionDetails.policyVersion}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-400 block">Inspection Date:</span>
                        <span className="text-slate-300 font-medium">
                          {selectedReport.inspectionDetails.inspectionDate}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 2: Executive Summary */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-teal-400 font-semibold text-xs tracking-wider uppercase">
                      <Info className="w-4 h-4" />
                      <span>Section 2: Executive Summary</span>
                    </div>

                    <div className="bg-slate-800/30 border border-slate-800 p-5 rounded-xl space-y-4">
                      <p className="text-sm text-slate-200 leading-relaxed">
                        {selectedReport.executiveSummary.summaryParagraph}
                      </p>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-slate-800/80">
                        <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 text-center">
                          <span className="text-[10px] text-slate-400 uppercase font-medium block">Total Workers</span>
                          <span className="text-lg font-bold text-white">{selectedReport.executiveSummary.totalWorkers}</span>
                        </div>
                        <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 text-center">
                          <span className="text-[10px] text-slate-400 uppercase font-medium block">Compliant</span>
                          <span className="text-lg font-bold text-emerald-400">{selectedReport.executiveSummary.compliantWorkers}</span>
                        </div>
                        <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 text-center">
                          <span className="text-[10px] text-slate-400 uppercase font-medium block">Violations</span>
                          <span className="text-lg font-bold text-rose-400">{selectedReport.executiveSummary.totalViolations}</span>
                        </div>
                        <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 text-center">
                          <span className="text-[10px] text-slate-400 uppercase font-medium block">Compliance %</span>
                          <span className="text-lg font-bold text-teal-300">{selectedReport.executiveSummary.compliancePercentage}%</span>
                        </div>
                        <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800 text-center col-span-2 sm:col-span-1">
                          <span className="text-[10px] text-slate-400 uppercase font-medium block">Safety Score</span>
                          <span className="text-lg font-bold text-amber-300">{selectedReport.executiveSummary.overallSafetyScore}/100</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 3: PPE Compliance Analysis (Equipment-wise table) */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-teal-400 font-semibold text-xs tracking-wider uppercase">
                      <Layers className="w-4 h-4" />
                      <span>Section 3: PPE Compliance Analysis (Equipment-Wise Breakdown)</span>
                    </div>

                    <div className="overflow-x-auto border border-slate-800 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-800 text-slate-300">
                            <th className="py-3 px-4 font-semibold">PPE Category</th>
                            <th className="py-3 px-4 font-semibold">Regulatory Standard</th>
                            <th className="py-3 px-4 font-semibold text-center">Mandated</th>
                            <th className="py-3 px-4 font-semibold text-center">Compliant</th>
                            <th className="py-3 px-4 font-semibold text-center">Missing</th>
                            <th className="py-3 px-4 font-semibold text-center">Compliance Rate</th>
                            <th className="py-3 px-4 font-semibold text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800 bg-slate-900/50">
                          {selectedReport.ppeComplianceAnalysis.map((item, idx) => (
                            <tr key={idx} className="hover:bg-slate-800/40 transition-colors">
                              <td className="py-3 px-4 font-medium text-white">{item.category}</td>
                              <td className="py-3 px-4 font-mono text-[11px] text-slate-400">{item.standardCitation}</td>
                              <td className="py-3 px-4 text-center text-slate-300">{item.required}</td>
                              <td className="py-3 px-4 text-center text-emerald-400 font-medium">{item.detected}</td>
                              <td className="py-3 px-4 text-center font-bold text-rose-400">{item.missing}</td>
                              <td className="py-3 px-4 text-center">
                                <span className={`font-semibold ${item.complianceRate >= 90 ? 'text-emerald-400' : 'text-amber-400'}`}>
                                  {item.complianceRate}%
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right">
                                {item.missing === 0 ? (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 font-medium">
                                    Compliant
                                  </span>
                                ) : (
                                  <span className="text-[11px] px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-medium">
                                    {item.missing} Deficient
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* SECTION 4: Detailed Safety Violations */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-teal-400 font-semibold text-xs tracking-wider uppercase">
                      <AlertTriangle className="w-4 h-4" />
                      <span>Section 4: Detailed Safety Violations Log</span>
                    </div>

                    {selectedReport.violations.length > 0 ? (
                      <div className="space-y-3">
                        {selectedReport.violations.map((v, idx) => (
                          <div
                            key={v.id || idx}
                            className="bg-slate-800/40 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-white text-sm">{v.workerId}</span>
                                <span className="font-mono text-[10px] text-slate-400 px-1.5 py-0.5 bg-slate-800 rounded">
                                  {v.trackId}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    v.severity === 'Critical'
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                      : v.severity === 'High'
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                      : 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30'
                                  }`}
                                >
                                  {v.severity.toUpperCase()}
                                </span>
                              </div>
                              <p className="text-slate-300">{v.description}</p>
                              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                                <span className="font-mono text-teal-300">{v.citation}</span>
                                <span>•</span>
                                <span>Confidence: {Math.round(v.confidence * 100)}%</span>
                                <span>•</span>
                                <span>Frame #{v.frameNumber}</span>
                              </div>
                            </div>

                            <div className="bg-slate-900 px-3 py-2 rounded-lg border border-slate-700/60 font-mono text-[10px] text-slate-400 shrink-0">
                              BBox: [{v.bbox.map((b) => Math.round(b)).join(', ')}]
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 text-center text-xs text-emerald-300">
                        <CheckCircle2 className="w-5 h-5 mx-auto mb-1 text-emerald-400" />
                        Zero active safety violations detected in this inspection cycle.
                      </div>
                    )}
                  </div>

                  {/* SECTION 5: Hazard and Risk Assessment */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-teal-400 font-semibold text-xs tracking-wider uppercase">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Section 5: Hazard and Occupational Risk Assessment</span>
                    </div>

                    <div className="bg-slate-800/30 border border-slate-800 p-5 rounded-xl space-y-4 text-xs">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <span className="text-slate-400 block mb-1">Risk Classification:</span>
                          <span className="text-sm font-bold text-amber-400 uppercase">
                            {selectedReport.hazardAssessment.riskLevel} Risk
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block mb-1">Likelihood of Incident:</span>
                          <span className="text-slate-200 font-medium">
                            {selectedReport.hazardAssessment.likelihoodScore}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block mb-1">Severity Rating:</span>
                          <span className="text-slate-200 font-medium">
                            {selectedReport.hazardAssessment.severityGrade}
                          </span>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-800/80">
                        <span className="text-slate-400 font-semibold block mb-1.5">Identified Potential Physiological Injuries:</span>
                        <ul className="list-disc list-inside space-y-1 text-slate-300">
                          {selectedReport.hazardAssessment.potentialInjuries.map((inj, i) => (
                            <li key={i}>{inj}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="pt-3 border-t border-slate-800/80">
                        <span className="text-slate-400 font-semibold block mb-1">Operational &amp; Regulatory Impact:</span>
                        <p className="text-slate-300 leading-relaxed">
                          {selectedReport.hazardAssessment.workplaceImpact}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 6: Corrective Actions & Regulatory Recommendations */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-teal-400 font-semibold text-xs tracking-wider uppercase">
                      <BookOpen className="w-4 h-4" />
                      <span>Section 6: Corrective Actions &amp; Regulatory Protocols (Grounded in Knowledge Base)</span>
                    </div>

                    <div className="space-y-3">
                      {selectedReport.correctiveActions.map((act) => (
                        <div
                          key={act.id}
                          className="bg-slate-800/50 border border-slate-800 p-4 rounded-xl space-y-2 text-xs"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span className="font-semibold text-white text-sm">{act.violationTitle}</span>
                            <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-mono text-[10px] font-bold self-start sm:self-auto">
                              Mandated Timeframe: {act.timeframe}
                            </span>
                          </div>

                          <p className="text-slate-200">{act.actionRequired}</p>

                          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400 pt-2 border-t border-slate-800/80">
                            <div>
                              <span className="text-slate-500">Regulatory Standard: </span>
                              <span className="font-mono text-teal-300">{act.standardCitation}</span>
                            </div>
                            <div>
                              <span className="text-slate-500">Responsible: </span>
                              <span className="text-slate-300">{act.responsiblePerson}</span>
                            </div>
                            <div>
                              <span className="text-slate-500">Source: </span>
                              <span className="text-indigo-300">{act.sourceDocument}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* SECTION 7: Overall Conclusion and Sign-off */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-teal-400 font-semibold text-xs tracking-wider uppercase">
                      <FileCheck className="w-4 h-4" />
                      <span>Section 7: Overall Conclusion &amp; Digital Audit Sign-off</span>
                    </div>

                    <div className="bg-slate-800/40 border border-slate-800 p-5 rounded-xl space-y-4 text-xs">
                      <div>
                        <span className="text-xs font-bold text-teal-400 uppercase tracking-wide block">
                          Final Inspection Verdict:
                        </span>
                        <p className="text-base font-bold text-white mt-0.5">
                          {selectedReport.conclusion.finalVerdict}
                        </p>
                        <p className="text-slate-300 mt-1">
                          {selectedReport.conclusion.verdictDescription}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-800/80">
                        <span className="text-slate-400 block font-semibold mb-1">Mandatory Follow-up Audit:</span>
                        <p className="text-slate-300">{selectedReport.conclusion.followUpMandate}</p>
                      </div>

                      <div className="pt-4 border-t border-slate-800/80 bg-slate-900/60 p-4 rounded-xl border border-slate-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">Digital Verification Sign-off:</span>
                          <span className="text-sm font-semibold text-white block mt-0.5">
                            {selectedReport.conclusion.signOff.inspectorName}
                          </span>
                          <span className="text-slate-400 text-[11px] block">
                            {selectedReport.conclusion.signOff.title}
                          </span>
                        </div>

                        <div className="text-right sm:text-right font-mono text-[10px] text-slate-400">
                          <span className="block text-teal-400">{selectedReport.conclusion.signOff.signatureHash}</span>
                          <span className="block text-slate-500 mt-0.5">Timestamp: {selectedReport.conclusion.signOff.signedAt}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 8: Supporting Visual Evidence */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-teal-400 font-semibold text-xs tracking-wider uppercase">
                      <Eye className="w-4 h-4" />
                      <span>Section 8: Supporting Visual Surveillance Evidence</span>
                    </div>

                    <div className="bg-slate-800/40 border border-slate-800 p-4 rounded-xl space-y-4 text-xs">
                      <p className="text-slate-300">
                        {selectedReport.supportingEvidence.detectionsSummary}
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <span className="text-slate-400 font-medium block">Annotated Detection Frame (Bounding Boxes &amp; PPE Labels)</span>
                          <div className="bg-slate-950 rounded-lg overflow-hidden border border-slate-700 flex items-center justify-center p-2 min-h-[220px]">
                            <img
                              src={selectedReport.supportingEvidence.annotatedMediaUrl}
                              alt="Annotated Evidence"
                              className="max-h-72 object-contain rounded"
                              onError={(e) => {
                                (e.currentTarget as any).src = selectedReport.supportingEvidence.originalMediaUrl;
                              }}
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <span className="text-slate-400 font-medium block">Raw Inspection Media Reference</span>
                          <div className="bg-slate-950 rounded-lg overflow-hidden border border-slate-700 flex items-center justify-center p-2 min-h-[220px]">
                            {selectedReport.supportingEvidence.mediaType === 'video' ? (
                              <video
                                src={selectedReport.supportingEvidence.originalMediaUrl}
                                controls
                                className="max-h-72 rounded"
                              />
                            ) : (
                              <img
                                src={selectedReport.supportingEvidence.originalMediaUrl}
                                alt="Raw Evidence"
                                className="max-h-72 object-contain rounded"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Reports Table & Search / Filter Controls */
              <div className="space-y-4">
                {/* Search & Filter Bar */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-4 rounded-xl">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search reports by ID, site name, filename..."
                      value={reportSearchQuery}
                      onChange={(e) => setReportSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-400 focus:outline-none focus:border-teal-500"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={reportFilterSite}
                      onChange={(e) => setReportFilterSite(e.target.value)}
                      aria-label="Filter reports by facility or industrial site"
                      className="bg-slate-800 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                    >
                      <option value="All">All Facilities</option>
                      <option value="Main Construction Site A">Main Construction Site A</option>
                      <option value="Apex Automotive Stamping Plant">Apex Automotive Stamping Plant</option>
                      <option value="Midwest Logistics Distribution Hub">Midwest Logistics Hub</option>
                      <option value="Nova Chemical Synthesis Complex">Nova Chemical Complex</option>
                    </select>

                    <select
                      value={reportFilterStatus}
                      onChange={(e) => setReportFilterStatus(e.target.value)}
                      aria-label="Filter reports by compliance status"
                      className="bg-slate-800 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-teal-500"
                    >
                      <option value="All">All Statuses</option>
                      <option value="Passed">Passed</option>
                      <option value="Conditional Pass">Conditional Pass</option>
                      <option value="Critical Action Required">Critical Action</option>
                    </select>

                    <button
                      onClick={fetchReports}
                      title="Refresh"
                      aria-label="Refresh reports list"
                      className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 border border-slate-700 transition-colors"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Reports List Cards / Table */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-800/80 text-slate-300 border-b border-slate-700/80">
                          <th className="py-3 px-4 font-semibold">Report Reference</th>
                          <th className="py-3 px-4 font-semibold">Site / Facility</th>
                          <th className="py-3 px-4 font-semibold">Inspection Date</th>
                          <th className="py-3 px-4 font-semibold text-center">Workers</th>
                          <th className="py-3 px-4 font-semibold text-center">Violations</th>
                          <th className="py-3 px-4 font-semibold text-center">Compliance</th>
                          <th className="py-3 px-4 font-semibold text-center">Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {isLoadingReports ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-slate-400">
                              Loading inspection reports...
                            </td>
                          </tr>
                        ) : reports.length > 0 ? (
                          reports.map((rep) => (
                            <tr key={rep.id} className="hover:bg-slate-800/50 transition-colors">
                              <td className="py-3.5 px-4 font-mono font-medium text-teal-300">
                                {rep.report_number}
                              </td>
                              <td className="py-3.5 px-4 font-medium text-white">{rep.site_name}</td>
                              <td className="py-3.5 px-4 text-slate-400">
                                {new Date(rep.created_at).toLocaleDateString()}
                              </td>
                              <td className="py-3.5 px-4 text-center text-slate-300">
                                {rep.total_workers}
                              </td>
                              <td className="py-3.5 px-4 text-center font-bold text-rose-400">
                                {rep.total_violations}
                              </td>
                              <td className="py-3.5 px-4 text-center">
                                <span className="font-semibold text-teal-300">{rep.compliance_percentage}%</span>
                              </td>
                              <td className="py-3.5 px-4 text-center">{getStatusBadge(rep.status)}</td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    onClick={() => handleOpenReport(rep.id)}
                                    className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-medium text-xs transition-colors shadow-sm"
                                  >
                                    View Document
                                  </button>
                                  <a
                                    href={`/api/reports/${rep.id}/export/docx`}
                                    title="Download DOCX"
                                    aria-label={`Download Word document for report ${rep.report_number}`}
                                    download={`Safety_Report_${rep.report_number}.docx`}
                                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </a>
                                </div>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={8} className="py-10 text-center text-slate-400">
                              No reports match the selected filters.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: SAFETY KNOWLEDGE BASE & AI ASSISTANT ==================== */}
        {activeTab === 'knowledge' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 5 Cols: Document Repository & Upload */}
            <div className="lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-indigo-400" />
                    Safety Documents &amp; Standards
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Uploaded safety guidelines, manuals, and OSHA standards
                  </p>
                </div>

                <button
                  onClick={() => setIsUploadModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors shadow-sm"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Doc</span>
                </button>
              </div>

              {/* Category Filter & Search */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search documents..."
                    value={docSearchQuery}
                    onChange={(e) => setDocSearchQuery(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <select
                  value={selectedDocCategory}
                  onChange={(e) => setSelectedDocCategory(e.target.value)}
                  aria-label="Filter knowledge documents by category"
                  className="bg-slate-900 border border-slate-800 text-xs text-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-indigo-500"
                >
                  <option value="All">All Categories</option>
                  <option value="OSHA Standards">OSHA Standards</option>
                  <option value="Company Policy">Company Policy</option>
                  <option value="PPE Specifications">PPE Specs</option>
                </select>
              </div>

              {/* Documents List */}
              <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1">
                {isLoadingDocs ? (
                  <p className="text-xs text-slate-500 py-4 text-center">Loading documents...</p>
                ) : knowledgeDocs.length > 0 ? (
                  knowledgeDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className={`p-3 rounded-xl border transition-all ${
                        inspectingDoc?.doc.id === doc.id
                          ? 'bg-slate-800 border-indigo-500/50 shadow-sm'
                          : 'bg-slate-900 hover:bg-slate-800/80 border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          onClick={() => handleDocInspect(doc.id)}
                          className="cursor-pointer flex-1 min-w-0"
                        >
                          <h4 className="text-xs font-semibold text-slate-100 hover:text-indigo-300 transition-colors">
                            {doc.title}
                          </h4>
                          <p className="text-[11px] text-slate-400 line-clamp-2 mt-1">
                            {doc.summary}
                          </p>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 mt-2">
                            <span className="uppercase font-mono text-indigo-300 font-semibold">{doc.file_type}</span>
                            <span>•</span>
                            <span>{doc.category}</span>
                            <span>•</span>
                            <span className="text-teal-300 font-medium">{doc.chunk_count} chunks indexed</span>
                          </div>
                        </div>

                        <button
                          onClick={() => handleDeleteDoc(doc.id)}
                          title="Delete document"
                          aria-label={`Delete document ${doc.title}`}
                          className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-6 bg-slate-900 border border-slate-800 rounded-xl text-center text-xs text-slate-500">
                    No documents found. Click &quot;Upload Doc&quot; to add a manual or guideline.
                  </div>
                )}
              </div>

              {/* Inspected Doc Chunks Modal / Preview */}
              {inspectingDoc && (
                <div className="bg-slate-900 border border-indigo-500/30 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-xs font-semibold text-indigo-300">
                      Indexed Chunks for: {inspectingDoc.doc.original_name}
                    </span>
                    <button
                      onClick={() => setInspectingDoc(null)}
                      className="text-xs text-slate-400 hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
                    {inspectingDoc.chunks.map((c) => (
                      <div key={c.id} className="p-2.5 rounded bg-slate-800/60 border border-slate-700/60 space-y-1">
                        <span className="font-semibold text-slate-200 block text-[11px]">{c.title}</span>
                        <p className="text-slate-400 text-[11px] leading-relaxed">{c.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right 7 Cols: AI Safety Knowledge Assistant (RAG Chat) */}
            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl flex flex-col h-[700px] shadow-sm overflow-hidden">
              {/* Chat Header */}
              <div className="p-4 border-b border-slate-800 bg-slate-900/90 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                      AI Safety Knowledge Assistant
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-teal-500/10 text-teal-300 border border-teal-500/30">
                        RAG Grounded
                      </span>
                    </h3>
                    <p className="text-[10px] text-slate-400">
                      Cross-references verified OSHA standards &amp; internal PPE protocols with source citations
                    </p>
                  </div>
                </div>

                <button
                  onClick={() =>
                    setChatMessages([
                      {
                        id: `msg-welcome-${Date.now()}`,
                        role: 'assistant',
                        content: 'Session refreshed. Ask any occupational health or PPE standard question.',
                        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                      },
                    ])
                  }
                  className="text-xs text-slate-400 hover:text-slate-200 p-1.5 rounded hover:bg-slate-800"
                  title="Clear chat"
                  aria-label="Clear chat history"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Chat Messages */}
              <div className="flex-1 p-4 overflow-y-auto space-y-4">
                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] p-3.5 rounded-2xl text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-teal-600 text-white rounded-br-none'
                          : 'bg-slate-800/90 text-slate-200 border border-slate-700/80 rounded-bl-none space-y-2.5'
                      }`}
                    >
                      <div className="whitespace-pre-line">{msg.content}</div>

                      {/* Source Citations */}
                      {msg.citations && msg.citations.length > 0 && (
                        <div className="pt-2.5 border-t border-slate-700/80 space-y-1.5">
                          <span className="text-[10px] font-bold text-teal-400 uppercase tracking-wider block">
                            Regulatory Standard Citations:
                          </span>
                          <div className="space-y-1.5">
                            {msg.citations.map((cite, i) => (
                              <div
                                key={i}
                                className="bg-slate-900/90 p-2 rounded-lg border border-slate-700 text-[11px]"
                              >
                                <div className="flex items-center justify-between font-semibold text-slate-200">
                                  <span>{cite.docTitle}</span>
                                  <span className="font-mono text-teal-300 text-[10px]">
                                    {cite.standardCode}
                                  </span>
                                </div>
                                <p className="text-slate-400 text-[10px] mt-0.5 italic">
                                  &quot;{cite.snippet}&quot;
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <span className="text-[9px] text-slate-500 mt-1 px-1">{msg.timestamp}</span>
                  </div>
                ))}

                {isAskingChat && (
                  <div className="flex items-center gap-2 text-xs text-teal-400 animate-pulse p-2">
                    <Sparkles className="w-4 h-4" />
                    <span>Cross-referencing Knowledge Base safety standards...</span>
                  </div>
                )}
              </div>

              {/* Suggested Questions Pills */}
              <div className="px-4 py-2 border-t border-slate-800/80 bg-slate-900/60 overflow-x-auto flex items-center gap-2 text-[11px]">
                <span className="text-slate-500 shrink-0 font-medium">Suggestions:</span>
                <button
                  onClick={() => handleSendChat('What are the OSHA requirements for hand protection?')}
                  className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0 transition-colors border border-slate-700"
                >
                  Hand Protection (OSHA 1910.138)
                </button>
                <button
                  onClick={() => handleSendChat('When is a Class 2 vs Class 3 safety vest required?')}
                  className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0 transition-colors border border-slate-700"
                >
                  Vest Visibility Classes (ANSI 107)
                </button>
                <button
                  onClick={() => handleSendChat('What are the head protection hard hat requirements?')}
                  className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0 transition-colors border border-slate-700"
                >
                  Hard Hat Standards (OSHA 1910.135)
                </button>
              </div>

              {/* Chat Input */}
              <div className="p-3 border-t border-slate-800 bg-slate-900 flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Ask a question about OSHA standards, PPE requirements, or corrective actions..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                  className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-teal-500"
                />
                <button
                  onClick={() => handleSendChat()}
                  disabled={!chatInput.trim() || isAskingChat}
                  aria-label="Send query to Safety Assistant"
                  className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-medium text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Ask</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: AI ARCHITECTURE & EXPLANATION ==================== */}
        {activeTab === 'explanation' && (
          <div className="space-y-8 animate-fadeIn">
            {/* Hero Header */}
            <div className="bg-gradient-to-r from-slate-900 via-slate-900/90 to-teal-950/30 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>
              <div className="relative z-10">
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-teal-500/10 text-teal-400 border border-teal-500/20 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Production AI Architecture
                  </span>
                  <span className="px-3 py-1 rounded-full text-xs font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    OSHA 1910 &amp; ANSI/ISEA 107 Compliant
                  </span>
                  <span className="px-3 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Live &amp; Verified
                  </span>
                </div>

                <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  SafeGuard Vision – Complete AI Workflow &amp; Architecture
                </h2>
                <p className="mt-2 text-sm text-slate-300 max-w-3xl leading-relaxed">
                  Learn how SafeGuard Vision combines real-time YOLOv8 Computer Vision with Document Intelligence and Retrieval-Augmented Generation (RAG) to transform raw industrial workplace imagery into audit-grade safety inspection reports and conversational compliance knowledge.
                </p>

                {/* Quick Stats Banner */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-800/80">
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block">Computer Vision</span>
                    <span className="text-lg font-bold text-teal-400 mt-0.5 block">YOLOv8 PPE Model</span>
                    <span className="text-[11px] text-slate-400">Workers, helmets, vests, gloves</span>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block">RAG Knowledge Engine</span>
                    <span className="text-lg font-bold text-indigo-400 mt-0.5 block">Hybrid Semantic Search</span>
                    <span className="text-[11px] text-slate-400">OSHA 1910 &amp; ANSI standards</span>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block">Report Synthesis</span>
                    <span className="text-lg font-bold text-emerald-400 mt-0.5 block">8-Section Audit Standard</span>
                    <span className="text-[11px] text-slate-400">DOCX, PDF &amp; CSV export</span>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold block">Interactive Advisor</span>
                    <span className="text-lg font-bold text-amber-400 mt-0.5 block">CFR Citation Engine</span>
                    <span className="text-[11px] text-slate-400">Verbatim statutory evidence</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Stage Selector Pipeline Bar */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-teal-400" />
                    The 5-Stage End-to-End AI Safety Pipeline
                  </h3>
                  <p className="text-xs text-slate-400">Select any stage to inspect its neural architecture, data inputs, algorithms, and sample outputs.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowPayloadExample(!showPayloadExample)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors flex items-center gap-1.5"
                  >
                    <span>{showPayloadExample ? 'Hide Data Payload' : 'Inspect JSON Payload'}</span>
                  </button>
                </div>
              </div>

              {/* Step Navigator Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                {[
                  {
                    stage: 0,
                    num: '1',
                    title: 'Media Ingestion',
                    badge: 'Input',
                    badgeColor: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
                    desc: 'Workplace photos, CCTV video feeds & site metadata',
                  },
                  {
                    stage: 1,
                    num: '2',
                    title: 'YOLOv8 PPE Detection',
                    badge: 'Vision AI',
                    badgeColor: 'bg-teal-500/10 text-teal-400 border-teal-500/20',
                    desc: 'Workers, helmets, vests, gloves, boots & goggles',
                  },
                  {
                    stage: 2,
                    num: '3',
                    title: 'Document Intelligence + RAG',
                    badge: 'RAG Engine',
                    badgeColor: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
                    desc: 'OSHA 1910 standard mapping & citation matching',
                  },
                  {
                    stage: 3,
                    num: '4',
                    title: '8-Section Report Generator',
                    badge: 'Synthesis',
                    badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
                    desc: 'Audit document, risk score, DOCX & PDF generation',
                  },
                  {
                    stage: 4,
                    num: '5',
                    title: 'AI Knowledge Assistant',
                    badge: 'Conversational',
                    badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                    desc: 'Interactive compliance Q&A with verbatim citations',
                  },
                ].map((item) => (
                  <button
                    key={item.stage}
                    onClick={() => setExplanationStage(item.stage)}
                    className={`text-left p-3.5 rounded-xl border transition-all relative ${
                      explanationStage === item.stage
                        ? 'bg-slate-800/90 border-teal-500 shadow-md ring-1 ring-teal-500/50'
                        : 'bg-slate-950/50 border-slate-800/80 hover:bg-slate-800/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 text-xs font-bold text-white flex items-center justify-center">
                        {item.num}
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${item.badgeColor}`}>
                        {item.badge}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white">{item.title}</div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{item.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Stage Deep-Dive Detail Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm space-y-6">
              {explanationStage === 0 && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                          STAGE 1 OF 5
                        </span>
                        <h3 className="text-base font-bold text-white">Media Ingestion &amp; Workplace Context Normalization</h3>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        High-throughput ingestion layer supporting single-frame snapshots, multi-worker facility photos, and industrial video frames.
                      </p>
                    </div>
                    {onNavigateToUpload && (
                      <button
                        onClick={onNavigateToUpload}
                        className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Workplace Media</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4">
                      <h4 className="text-xs font-bold text-slate-200 flex items-center gap-2 mb-2">
                        <FileText className="w-3.5 h-3.5 text-blue-400" />
                        Input Specifications
                      </h4>
                      <ul className="text-xs text-slate-400 space-y-1.5">
                        <li>• Formats: JPEG, PNG, WebP, MP4, WebM</li>
                        <li>• Resolution handling: Auto-rescaling while maintaining native aspect ratio</li>
                        <li>• EXIF &amp; orientation normalization to avoid skewed detections</li>
                      </ul>
                    </div>

                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4">
                      <h4 className="text-xs font-bold text-slate-200 flex items-center gap-2 mb-2">
                        <Building2 className="w-3.5 h-3.5 text-teal-400" />
                        Workplace Metadata Indexing
                      </h4>
                      <ul className="text-xs text-slate-400 space-y-1.5">
                        <li>• Facility &amp; industrial site tagging (e.g. Chemical Bay A, Rig #4)</li>
                        <li>• Shift &amp; supervisor attribution for accountability records</li>
                        <li>• High-resolution file persistence in structured local media storage</li>
                      </ul>
                    </div>

                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4">
                      <h4 className="text-xs font-bold text-slate-200 flex items-center gap-2 mb-2">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        Security &amp; Integrity
                      </h4>
                      <ul className="text-xs text-slate-400 space-y-1.5">
                        <li>• MIME type validation and file size boundary checks</li>
                        <li>• Immediate DB transaction record creation with UUID tracking</li>
                        <li>• Non-destructive processing preserving source media</li>
                      </ul>
                    </div>
                  </div>
                </div>
              )}

              {explanationStage === 1 && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-teal-500/10 text-teal-400 border border-teal-500/20">
                          STAGE 2 OF 5
                        </span>
                        <h3 className="text-base font-bold text-white">YOLOv8 Edge &amp; Server PPE Detection Model</h3>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        Ultra-fast deep neural network performing multi-class spatial localization of workers, protective gear, and explicit missing PPE items.
                      </p>
                    </div>
                    {onNavigateToUpload && (
                      <button
                        onClick={onNavigateToUpload}
                        className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                      >
                        <HardHat className="w-3.5 h-3.5" />
                        <span>Run PPE Detection</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-slate-200 flex items-center gap-2">
                        <HardHat className="w-4 h-4 text-teal-400" />
                        Supported PPE Classification Hierarchy
                      </h4>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <span className="font-semibold text-emerald-400 block">Workers / Personnel</span>
                          <span className="text-[11px] text-slate-400">Class: `person` (Conf: 0.88-0.98)</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <span className="font-semibold text-emerald-400 block">Safety Helmets / Hardhats</span>
                          <span className="text-[11px] text-slate-400">Classes: `helmet`, `no_helmet`</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <span className="font-semibold text-emerald-400 block">High-Visibility Vests</span>
                          <span className="text-[11px] text-slate-400">Classes: `vest`, `no_vest`</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <span className="font-semibold text-emerald-400 block">Safety Gloves &amp; Hands</span>
                          <span className="text-[11px] text-slate-400">Classes: `gloves`, `bare_hands`</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <span className="font-semibold text-emerald-400 block">Steel-Toe Safety Boots</span>
                          <span className="text-[11px] text-slate-400">Classes: `safety_boots`, `no_boots`</span>
                        </div>
                        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                          <span className="font-semibold text-emerald-400 block">Protective Eyewear / Goggles</span>
                          <span className="text-[11px] text-slate-400">Classes: `goggles`, `no_goggles`</span>
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
                      <h4 className="text-xs font-bold text-slate-200 flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-indigo-400" />
                        Dual-State Spatial Reasoning Engine
                      </h4>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Rather than guessing compliance from absent detections, the engine evaluates human anatomical regions (head, torso, hands, feet) and produces explicit positive detections for both compliant PPE and dangerous absences (such as bare hands in hazardous zones).
                      </p>
                      <div className="p-3 bg-teal-500/10 border border-teal-500/20 rounded-lg text-xs text-teal-300 space-y-1">
                        <span className="font-semibold block text-white">Full-Fidelity Visual Annotations:</span>
                        <span>Bounding boxes are rendered with transparent background overlays directly on the source media, preventing blackouts and preserving original image clarity.</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {explanationStage === 2 && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                          STAGE 3 OF 5
                        </span>
                        <h3 className="text-base font-bold text-white">Document Intelligence &amp; Hybrid RAG Engine</h3>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        Bridges raw computer vision with legal and regulatory codices, mapping bounding box violations directly into OSHA standards and safety manuals.
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveTab('knowledge')}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Browse Safety Standards</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
                        <Layers className="w-3.5 h-3.5" />
                        1. Semantic Document Chunking
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Uploaded safety PDFs, manuals, and seeded OSHA regulations are parsed into distinct sub-clause chunks (500–1000 characters) preserving section headers, requirement codes, and statutory penalty tiers.
                      </p>
                    </div>

                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-teal-300">
                        <Search className="w-3.5 h-3.5" />
                        2. Hybrid RAG Retrieval
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        When a violation occurs (e.g. `missing_gloves`), the query searches our indexed corpus matching `OSHA 1910.138`, `ANSI/ISEA 105`, and local site chemical protocols with high relevance scores (&gt;90%).
                      </p>
                    </div>

                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                        <Award className="w-3.5 h-3.5" />
                        3. Regulatory Evidence Pairing
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Every detected worker violation is paired with the exact regulatory citation, statutory penalty exposure (up to $16,131 per violation under OSHA), and specific PPE specifications.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {explanationStage === 3 && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          STAGE 4 OF 5
                        </span>
                        <h3 className="text-base font-bold text-white">Consolidated 8-Section AI Safety Inspection Report</h3>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        Automated compilation into an OSHA VPP and ISO 45001 compliant legal document with instant DOCX, PDF, and CSV downloads.
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveTab('reports')}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <FileCheck className="w-3.5 h-3.5" />
                      <span>View Generated Reports</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {[
                      { num: 'Sec 1', title: 'Executive Summary', desc: 'Scope, workplace location, inspection timestamp & inspector credential' },
                      { num: 'Sec 2', title: 'Personnel & PPE Inventory', desc: 'Full count of detected workers and PPE item classifications' },
                      { num: 'Sec 3', title: 'Safety Violations', desc: 'Granular violation list with worker ID, severity & confidence scores' },
                      { num: 'Sec 4', title: 'Hazard Classification', desc: 'OSHA risk assessment matrix: Critical, High, Medium, Low' },
                      { num: 'Sec 5', title: 'Regulatory Mapping', desc: 'Direct CFR standard codes and mandatory PPE requirements' },
                      { num: 'Sec 6', title: 'Root Cause Analysis', desc: 'Immediate, systemic, and organizational contributing factors' },
                      { num: 'Sec 7', title: 'Corrective Action Plan', desc: 'CAPA protocols following the OSHA Hierarchy of Controls' },
                      { num: 'Sec 8', title: 'Inspector Certification', desc: 'Audit signature sign-off, reinspection schedule & legal status' },
                    ].map((sec) => (
                      <div key={sec.num} className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-teal-400 uppercase tracking-wider">{sec.num}</span>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        </div>
                        <h5 className="text-xs font-bold text-white">{sec.title}</h5>
                        <p className="text-[11px] text-slate-400 leading-snug">{sec.desc}</p>
                      </div>
                    ))}
                  </div>

                  <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-slate-300">
                      <span className="font-bold text-white block mb-0.5">Transparent Safety Score Mathematical Formula:</span>
                      <code>Safety Score = 100 - [ (Critical × 25) + (High × 15) + (Medium × 8) + (Low × 3) ] (bounded 0–100)</code>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded bg-teal-500/10 text-teal-300 border border-teal-500/20 text-xs font-medium">
                        Deterministic &amp; Reproducible
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {explanationStage === 4 && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded text-[11px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                          STAGE 5 OF 5
                        </span>
                        <h3 className="text-base font-bold text-white">AI Safety Knowledge Assistant with Verbatim Citations</h3>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        On-demand safety compliance advisor providing instant statutory answers, citations, and risk escalation ladders.
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setActiveTab('knowledge');
                        setChatInput('What are the specific OSHA 1910.138 requirements for hand protection in chemical handling?');
                      }}
                      className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 shadow-sm"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Ask Sample Question</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-2">
                      <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5" />
                        Verbatim Citations
                      </h4>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Every answer quotes relevant regulatory clauses directly, citing Standard Code, Section Title, and Document Source so EHS officers can present citations during safety stand-downs.
                      </p>
                    </div>

                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-2">
                      <h4 className="text-xs font-bold text-teal-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        Gemini AI + Resilient Fallback
                      </h4>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Powered by Google Gemini 2.5 Flash on the server side with a strict 4000ms latency circuit breaker. If the network is delayed, a deterministic regulatory synthesizer ensures zero downtime.
                      </p>
                    </div>

                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-4 space-y-2">
                      <h4 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Hierarchy of Controls
                      </h4>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Guidance adheres to the NIOSH/OSHA Hierarchy of Controls: prioritizing Hazard Elimination and Engineering Controls before PPE, ensuring long-term systemic accident prevention.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* JSON Payload Inspector */}
              {showPayloadExample && (
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-slate-800">
                    <span className="font-mono text-teal-400">Sample Stage Data Schema (SafeGuard Vision Pipeline)</span>
                    <span className="text-[11px] text-slate-500">Live API Serialization</span>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 bg-slate-900/90 p-4 rounded-lg overflow-x-auto border border-slate-800 max-h-72">
{`{
  "workflow_id": "wf-ai-inspection-2026",
  "stage": "${explanationStage === 0 ? 'media_ingestion' : explanationStage === 1 ? 'yolov8_detection' : explanationStage === 2 ? 'document_intelligence_rag' : explanationStage === 3 ? 'inspection_report_synthesis' : 'ai_knowledge_assistant'}",
  "media_id": "med-sample-01",
  "detection_engine": {
    "model": "YOLOv8-Industrial-PPE-v2.6",
    "total_workers": 2,
    "compliant_workers": 1,
    "missing_ppe_items": ["gloves", "safety_boots"],
    "violations": [
      {
        "worker_id": "Worker #2 (Zone East)",
        "violation_type": "missing_gloves",
        "severity": "HIGH",
        "confidence": 0.94,
        "osha_citation": "OSHA 29 CFR 1910.138(a) Hand Protection"
      }
    ]
  },
  "document_intelligence_rag": {
    "retrieved_standards": [
      { "standard": "OSHA 1910.138", "relevance": 0.96 },
      { "standard": "ANSI/ISEA 105", "relevance": 0.91 }
    ],
    "applicable_penalty": "$16,131 max statutory per willful non-compliance"
  },
  "generated_artifacts": {
    "report_id": "rep-insp-2026",
    "safety_score": 85,
    "docx_url": "/api/reports/rep-insp-2026/docx",
    "csv_url": "/api/reports/rep-insp-2026/csv"
  }
}`}
                  </pre>
                </div>
              )}
            </div>

            {/* Regulatory Codex Library */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-indigo-400" />
                    Indexed Regulatory Codex &amp; Standard Reference Library
                  </h3>
                  <p className="text-xs text-slate-400">
                    These active statutory regulations and enterprise SOPs are indexed in the SafeGuard Vision Knowledge Base and queried by the RAG engine during every inspection.
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('knowledge')}
                  className="text-xs font-semibold text-teal-400 hover:text-teal-300 flex items-center gap-1 transition-colors"
                >
                  <span>Open Knowledge Base</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    code: 'OSHA 1910.138',
                    title: 'Hand Protection Standard',
                    scope: 'Chemical hazards, severe cuts, lacerations, abrasions, punctures, and thermal burns.',
                    query: 'What are the employer requirements for hazard assessment under OSHA 1910.138 hand protection?',
                    color: 'border-amber-500/30 bg-amber-500/5 text-amber-400',
                  },
                  {
                    code: 'OSHA 1910.135',
                    title: 'Head Protection Standard',
                    scope: 'Protection against falling objects, overhead electric shock, and structural impact hazards.',
                    query: 'What impact classes are mandated under OSHA 1910.135 for industrial hardhats?',
                    color: 'border-blue-500/30 bg-blue-500/5 text-blue-400',
                  },
                  {
                    code: 'ANSI/ISEA 107-2020',
                    title: 'High-Visibility Safety Apparel',
                    scope: 'Class 2 and Class 3 garment specifications for roadway, heavy equipment, and night visibility.',
                    query: 'When does ANSI/ISEA 107 require Class 3 high-visibility garments versus Class 2?',
                    color: 'border-teal-500/30 bg-teal-500/5 text-teal-400',
                  },
                  {
                    code: 'OSHA 1910.136',
                    title: 'Occupational Foot Protection',
                    scope: 'Protective footwear for falling objects, rolling hazards, and electrical shock risks (ASTM F2413).',
                    query: 'What are the ASTM F2413 testing standards referenced under OSHA 1910.136 foot protection?',
                    color: 'border-emerald-500/30 bg-emerald-500/5 text-emerald-400',
                  },
                  {
                    code: 'OSHA 1910.133',
                    title: 'Eye & Face Protection',
                    scope: 'Impact, dust, molten metal, and chemical splash protection compliant with ANSI Z87.1.',
                    query: 'What is the distinction between safety glasses and chemical splash goggles under OSHA 1910.133?',
                    color: 'border-purple-500/30 bg-purple-500/5 text-purple-400',
                  },
                  {
                    code: 'SafeGuard SOP-EHS-2026',
                    title: 'Enterprise Standard Operating Procedure',
                    scope: 'Mandatory zero-tolerance 100% PPE policy for all active operational and contractor zones.',
                    query: 'What are the mandatory PPE items required by SafeGuard SOP-EHS-2026 before entering active zones?',
                    color: 'border-rose-500/30 bg-rose-500/5 text-rose-400',
                  },
                ].map((item) => (
                  <div key={item.code} className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${item.color}`}>
                          {item.code}
                        </span>
                        <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                      </div>
                      <h4 className="text-xs font-bold text-white">{item.title}</h4>
                      <p className="text-[11px] text-slate-400 mt-1 leading-snug">{item.scope}</p>
                    </div>

                    <button
                      onClick={() => {
                        setActiveTab('knowledge');
                        setChatInput(item.query);
                      }}
                      className="mt-4 pt-3 border-t border-slate-800 text-[11px] font-semibold text-teal-400 hover:text-teal-300 flex items-center justify-between group transition-colors"
                    >
                      <span>Query in Assistant</span>
                      <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Actions Footer */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-teal-400" />
                  Ready to test the pipeline with your workplace media?
                </h4>
                <p className="text-xs text-slate-400">
                  Upload an image or video to experience the complete detection, RAG analysis, and 8-section report generation workflow.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onNavigateToUpload && (
                  <button
                    onClick={onNavigateToUpload}
                    className="px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload &amp; Analyze Media</span>
                  </button>
                )}
                <button
                  onClick={() => setActiveTab('reports')}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                >
                  <FileCheck className="w-3.5 h-3.5" />
                  <span>View All Reports</span>
                </button>
                <button
                  onClick={() => setActiveTab('knowledge')}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Knowledge Base</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ==================== UPLOAD DOCUMENT MODAL ==================== */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-indigo-400" />
                Upload Safety Manual / Guideline
              </h3>
              <button
                onClick={() => setIsUploadModalOpen(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleUploadDocSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Document Title</label>
                <input
                  type="text"
                  placeholder="e.g. Chemical Handling PPE Protocol 2026"
                  value={uploadDocTitle}
                  onChange={(e) => setUploadDocTitle(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500 text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Standard / Category</label>
                <select
                  value={uploadDocCategory}
                  onChange={(e) => setUploadDocCategory(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500 text-xs"
                >
                  <option value="Company Policy">Company Policy</option>
                  <option value="OSHA Standards">OSHA Standards</option>
                  <option value="PPE Specifications">PPE Specifications</option>
                  <option value="Audit SOP">Audit Standard Operating Procedure</option>
                  <option value="Emergency Protocol">Emergency Protocol</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Select File (PDF, DOCX, TXT, MD)</label>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    setUploadDocFile(file);
                    if (file && !uploadDocTitle) {
                      setUploadDocTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '));
                    }
                  }}
                  className="w-full text-slate-400 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
                />
              </div>

              {uploadError && (
                <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                  {uploadError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsUploadModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingDoc}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium shadow-sm"
                >
                  {isUploadingDoc ? 'Parsing & Indexing...' : 'Upload & Index'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
