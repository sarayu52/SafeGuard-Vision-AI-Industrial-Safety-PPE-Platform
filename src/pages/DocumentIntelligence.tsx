import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  BookOpen,
  Search,
  Upload,
  CheckCircle2,
  Trash2,
  Send,
  Sparkles,
  Layers,
  ArrowRight,
  ShieldCheck,
  FileCode,
  FileCheck,
  Clock,
  RefreshCw,
  Copy,
  Check,
  HelpCircle,
  AlertTriangle,
  FolderOpen,
  Cpu,
} from 'lucide-react';
import { api } from '../services/api';
import { KnowledgeDocument, KnowledgeChunk, CitationSource } from '../types';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

interface DocumentIntelligenceProps {
  initialReportId?: string | null;
  onNavigateToUpload?: () => void;
  onNavigateToAnalysisReport?: (analysisId: string) => void;
}

interface DocChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: CitationSource[];
  timestamp: string;
}

export const DocumentIntelligence: React.FC<DocumentIntelligenceProps> = () => {
  const { theme } = useTheme();
  const { showToast } = useToast();
  const isDark = theme === 'dark';

  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [selectedDocDetails, setSelectedDocDetails] = useState<{
    doc: KnowledgeDocument;
    chunks: KnowledgeChunk[];
  } | null>(null);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  // Search / filter for documents list
  const [docSearchQuery, setDocSearchQuery] = useState('');
  const [chunkFilterQuery, setChunkFilterQuery] = useState('');

  // Upload state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('Company Policy');
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);
  const [processingStage, setProcessingStage] = useState<string>('');
  const [liveExtractedPreview, setLiveExtractedPreview] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Per-document chat history dictionary: docId -> DocChatMessage[]
  const [docConversations, setDocConversations] = useState<Record<string, DocChatMessage[]>>(() => {
    try {
      const saved = localStorage.getItem('safeguard_doc_chats');
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  const [chatInput, setChatInput] = useState('');
  const [isAskingChat, setIsAskingChat] = useState(false);
  const [copiedChunkId, setCopiedChunkId] = useState<string | null>(null);

  // Load documents on mount
  useEffect(() => {
    loadDocuments();
  }, []);

  // Save conversations to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('safeguard_doc_chats', JSON.stringify(docConversations));
    } catch (e) {}
  }, [docConversations]);

  // Load details whenever selectedDocId changes
  useEffect(() => {
    if (selectedDocId) {
      loadDocDetails(selectedDocId);
    } else {
      setSelectedDocDetails(null);
    }
  }, [selectedDocId]);

  const loadDocuments = async () => {
    setIsLoadingDocs(true);
    try {
      const docs = await api.getKnowledgeDocuments();
      setDocuments(docs);
      if (docs.length > 0 && !selectedDocId) {
        setSelectedDocId(docs[0].id);
      }
    } catch (err) {
      console.error('Failed to load knowledge documents:', err);
    } finally {
      setIsLoadingDocs(false);
    }
  };

  const loadDocDetails = async (id: string) => {
    setIsLoadingDetails(true);
    try {
      const details = await api.getKnowledgeDocument(id);
      setSelectedDocDetails(details);

      // Initialize welcome message for this document if not existing
      setDocConversations((prev) => {
        if (!prev[id] || prev[id].length === 0) {
          const initialGreeting: DocChatMessage = {
            id: `init-${id}`,
            role: 'assistant',
            content: `Hello! I am your AI Knowledge Assistant for **${details.doc.title}** (${details.chunks.length} indexed chunks).\n\nAsk me any question strictly based on the content of this document. I will cite the exact sections and clauses in my answer.`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          return { ...prev, [id]: [initialGreeting] };
        }
        return prev;
      });
    } catch (err) {
      console.error('Failed to load document details:', err);
    } finally {
      setIsLoadingDetails(false);
    }
  };

  // Live document upload & processing pipeline
  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    setIsProcessingUpload(true);
    setLiveExtractedPreview([]);
    setProcessingStage('Stage 1/4: Ingesting file and reading raw text buffer...');

    try {
      // Simulate live visual feedback while making real upload call
      setTimeout(() => {
        setProcessingStage('Stage 2/4: Parsing document structure & formatting...');
        setLiveExtractedPreview((p) => [...p, `[Ingestion]: Loaded ${uploadFile.name} (${(uploadFile.size / 1024).toFixed(1)} KB)`]);
      }, 350);

      setTimeout(() => {
        setProcessingStage('Stage 3/4: Splitting content into semantic sub-clause chunks...');
        setLiveExtractedPreview((p) => [
          ...p,
          `[Parsing]: Extracting text blocks and identifying header structures...`,
          `[Chunking]: Generating chunk boundaries (target: 600-1000 characters per sub-clause)...`,
        ]);
      }, 800);

      const formData = new FormData();
      formData.append('docFile', uploadFile);
      formData.append('title', uploadTitle || uploadFile.name.replace(/\.[^/.]+$/, ''));
      formData.append('category', uploadCategory);

      const res = await api.uploadKnowledgeDocument(formData);

      setProcessingStage('Stage 4/4: Complete! Knowledge chunks indexed into vector search table.');
      setLiveExtractedPreview((p) => [
        ...p,
        `[Index Complete]: Generated ${res.chunkCount} distinct searchable chunks. Document ID: ${res.docId}`,
      ]);

      await new Promise((r) => setTimeout(r, 600));

      setIsProcessingUpload(false);
      setIsUploadModalOpen(false);
      setUploadFile(null);
      setUploadTitle('');
      setLiveExtractedPreview([]);

      await loadDocuments();
      setSelectedDocId(res.docId);
      showToast(`Document indexed into Knowledge Base (${res.chunkCount} chunks).`, 'success');
    } catch (err: any) {
      showToast(`Document upload & processing failed: ${err.message}`, 'error');
      setIsProcessingUpload(false);
    }
  };

  const handleDeleteDocument = async (e: React.MouseEvent, docId: string) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this document and remove its chunks from the Knowledge Base?')) {
      return;
    }

    try {
      await api.deleteKnowledgeDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      if (selectedDocId === docId) {
        const remaining = documents.filter((d) => d.id !== docId);
        setSelectedDocId(remaining.length > 0 ? remaining[0].id : null);
      }
      showToast('Knowledge document deleted.', 'info');
    } catch (err: any) {
      showToast(`Deletion failed: ${err.message}`, 'error');
    }
  };

  // AI Chat for the selected document
  const handleSendChat = async (presetQuestion?: string) => {
    const question = (presetQuestion || chatInput).trim();
    if (!question || !selectedDocId || isAskingChat) return;

    const currentDoc = selectedDocDetails?.doc;
    const userMsg: DocChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setDocConversations((prev) => ({
      ...prev,
      [selectedDocId]: [...(prev[selectedDocId] || []), userMsg],
    }));
    setChatInput('');
    setIsAskingChat(true);

    try {
      // Query knowledge assistant with documentId restriction
      const res = await api.askSafetyAssistant(question, undefined, selectedDocId);

      const botMsg: DocChatMessage = {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        citations: res.citations,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setDocConversations((prev) => ({
        ...prev,
        [selectedDocId]: [...(prev[selectedDocId] || []), botMsg],
      }));
    } catch (err: any) {
      const errorMsg: DocChatMessage = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content: `Error answering from this document: ${err.message}. Please try a different query.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setDocConversations((prev) => ({
        ...prev,
        [selectedDocId]: [...(prev[selectedDocId] || []), errorMsg],
      }));
    } finally {
      setIsAskingChat(false);
    }
  };

  const handleCopyChunk = (chunkId: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedChunkId(chunkId);
    setTimeout(() => setCopiedChunkId(null), 2000);
  };

  // Filtered documents list
  const filteredDocs = documents.filter((d) => {
    if (!docSearchQuery.trim()) return true;
    const q = docSearchQuery.toLowerCase();
    return (
      d.title.toLowerCase().includes(q) ||
      d.original_name.toLowerCase().includes(q) ||
      d.category.toLowerCase().includes(q)
    );
  });

  // Filtered chunks list for selected document
  const filteredChunks = (selectedDocDetails?.chunks || []).filter((c) => {
    if (!chunkFilterQuery.trim()) return true;
    const q = chunkFilterQuery.toLowerCase();
    return c.title.toLowerCase().includes(q) || c.content.toLowerCase().includes(q);
  });

  const activeMessages = selectedDocId ? docConversations[selectedDocId] || [] : [];

  return (
    <div className={`p-6 max-w-7xl mx-auto space-y-6 ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
      {/* ==================== PAGE HEADER ==================== */}
      <div
        className={`p-6 rounded-2xl border transition-colors shadow-xs ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/10 text-teal-400 border border-teal-500/20 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                RAG Document Intelligence
              </span>
              <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {documents.length} Indexed Safety Documents
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Document Intelligence &amp; Knowledge Base
            </h1>
            <p className={`text-xs mt-1 max-w-2xl ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Upload workplace safety standards, OSHA regulations, and corporate SOPs (PDF, DOCX, TXT). Inspect extracted text chunks, vector indexing status, and conduct document-specific AI conversations.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setIsUploadModalOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Safety Document</span>
            </button>
          </div>
        </div>
      </div>

      {/* ==================== TWO-PANE MAIN WORKSPACE ==================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[640px]">
        {/* ==================== LEFT COLUMN: DOCUMENT SELECTOR (4 COLS) ==================== */}
        <div className="lg:col-span-4 space-y-4">
          <div
            className={`p-4 rounded-2xl border flex flex-col justify-between h-full space-y-4 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-teal-500" />
                  Indexed Documents ({filteredDocs.length})
                </h3>
                <span className="text-[10px] font-mono text-slate-400">Separate RAG Repos</span>
              </div>

              {/* Search Documents Input */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter safety manuals..."
                  value={docSearchQuery}
                  onChange={(e) => setDocSearchQuery(e.target.value)}
                  className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border focus:outline-none focus:border-teal-500 ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              {/* Documents List */}
              {isLoadingDocs ? (
                <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-teal-500" />
                  <span>Loading documents...</span>
                </div>
              ) : filteredDocs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400 border border-dashed rounded-xl border-slate-700/60">
                  <FileText className="w-6 h-6 mx-auto mb-2 opacity-50" />
                  <p>No documents found matching query.</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                  {filteredDocs.map((doc) => {
                    const isSelected = selectedDocId === doc.id;
                    const fileExt = doc.file_type ? doc.file_type.toUpperCase() : 'PDF';

                    return (
                      <div
                        key={doc.id}
                        onClick={() => setSelectedDocId(doc.id)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer group relative ${
                          isSelected
                            ? 'bg-teal-500/15 border-teal-500/60 shadow-sm ring-1 ring-teal-500/30'
                            : isDark
                            ? 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/50 hover:border-slate-700'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono uppercase mt-0.5 shrink-0 ${
                                fileExt === 'PDF'
                                  ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                                  : fileExt === 'DOCX'
                                  ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                                  : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              }`}
                            >
                              {fileExt}
                            </span>
                            <div className="min-w-0">
                              <h4
                                className={`text-xs font-bold truncate ${
                                  isSelected ? 'text-teal-400' : isDark ? 'text-slate-200' : 'text-slate-800'
                                }`}
                              >
                                {doc.title}
                              </h4>
                              <p className="text-[10px] text-slate-400 truncate mt-0.5">
                                {doc.original_name}
                              </p>
                            </div>
                          </div>

                          <button
                            onClick={(e) => handleDeleteDocument(e, doc.id)}
                            className="p-1 text-slate-500 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100 shrink-0"
                            title="Delete document and chunks"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-2.5 pt-2 border-t border-slate-800/60">
                          <span className="flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            <span>Indexed ({doc.chunk_count || 1} chunks)</span>
                          </span>
                          <span>{(doc.file_size / 1024).toFixed(0)} KB</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quick Upload CTA Bar */}
            <div
              onClick={() => setIsUploadModalOpen(true)}
              className={`p-3 rounded-xl border border-dashed text-center transition-all cursor-pointer ${
                isDark
                  ? 'border-slate-700/80 bg-slate-950/40 hover:border-teal-500 text-slate-400 hover:text-teal-400'
                  : 'border-slate-300 bg-slate-50 hover:border-teal-500 text-slate-600 hover:text-teal-600'
              }`}
            >
              <Upload className="w-4 h-4 mx-auto mb-1" />
              <span className="text-xs font-semibold block">Upload New Document</span>
              <span className="text-[10px] block opacity-75">PDF, DOCX, TXT supported</span>
            </div>
          </div>
        </div>

        {/* ==================== RIGHT COLUMN: EXTRACTED CHUNKS + SEPARATE AI CHAT (8 COLS) ==================== */}
        <div className="lg:col-span-8 space-y-6">
          {isLoadingDetails ? (
            <div
              className={`p-16 rounded-2xl border text-center flex flex-col items-center justify-center gap-3 min-h-[500px] ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <RefreshCw className="w-6 h-6 animate-spin text-teal-500" />
              <span className="text-xs text-slate-400">Loading document structure and vector chunks...</span>
            </div>
          ) : !selectedDocDetails ? (
            <div
              className={`p-16 rounded-2xl border text-center flex flex-col items-center justify-center gap-3 min-h-[500px] ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <FileText className="w-10 h-10 text-slate-500 opacity-60" />
              <h3 className="text-sm font-bold">Select a Document to Inspect</h3>
              <p className="text-xs text-slate-400 max-w-sm">
                Choose any uploaded safety document on the left to view its extracted text chunks and launch its dedicated AI assistant.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Selected Document Info Banner */}
              <div
                className={`p-5 rounded-2xl border ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                        {selectedDocDetails.doc.category}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        {selectedDocDetails.chunks.length} Chunks Generated
                      </span>
                    </div>
                    <h2 className="text-base font-bold mt-1 text-slate-900">{selectedDocDetails.doc.title}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      File: {selectedDocDetails.doc.original_name} · Format: {selectedDocDetails.doc.file_type.toUpperCase()} · Status: Ready for Query
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Vector Indexed
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-600 mt-3 leading-relaxed">
                  {selectedDocDetails.doc.summary}
                </p>
              </div>

              {/* Split Sub-workspace: Left Extracted Chunks Viewer vs Right AI Assistant */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* 1. EXTRACTED TEXT CHUNKS STREAM */}
                <div
                  className={`p-4 rounded-2xl border space-y-3 flex flex-col justify-between ${
                    isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-teal-500" />
                        Extracted Chunks ({filteredChunks.length})
                      </h3>
                      <span className="text-[10px] text-slate-500">Live RAG Representation</span>
                    </div>

                    {/* Search Chunks */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search within extracted chunks..."
                        value={chunkFilterQuery}
                        onChange={(e) => setChunkFilterQuery(e.target.value)}
                        className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border focus:outline-none focus:border-teal-500 ${
                          isDark
                            ? 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                        }`}
                      />
                    </div>

                    {/* Chunks List */}
                    <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                      {filteredChunks.map((chunk, i) => (
                        <div
                          key={chunk.id}
                          className={`p-3 rounded-xl border text-xs space-y-2 transition-all ${
                            isDark
                              ? 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                              : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-teal-700 text-[11px] flex items-center gap-1.5">
                              <span className="w-4 h-4 rounded-full bg-teal-100 text-teal-700 text-[9px] font-bold flex items-center justify-center">
                                {chunk.chunk_index}
                              </span>
                              <span className="truncate max-w-[180px]">{chunk.title}</span>
                            </span>

                            <button
                              onClick={() => handleCopyChunk(chunk.id, chunk.content)}
                              className="text-slate-400 hover:text-slate-700 p-1 rounded transition-colors"
                              title="Copy chunk text"
                            >
                              {copiedChunkId === chunk.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>

                          <p className="text-[11px] text-slate-700 leading-relaxed max-h-32 overflow-y-auto font-mono bg-white p-2.5 rounded-lg border border-slate-200">
                            {chunk.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 2. DOCUMENT-SPECIFIC AI ASSISTANT CHAT */}
                <div
                  className={`p-4 rounded-2xl border space-y-3 flex flex-col justify-between ${
                    isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-teal-700 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" />
                          AI Chat · {selectedDocDetails.doc.title}
                        </h3>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Grounded strictly in this document's indexed knowledge
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-teal-50 text-teal-700 border border-teal-200">
                        Isolated Session
                      </span>
                    </div>

                    {/* Preset quick questions */}
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'What are the mandatory PPE requirements in this document?',
                        'What are the key safety compliance procedures?',
                        'What corrective actions are specified for non-compliance?',
                      ].map((q) => (
                        <button
                          key={q}
                          onClick={() => handleSendChat(q)}
                          disabled={isAskingChat}
                          className={`text-left text-[10px] px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                            isDark
                              ? 'bg-slate-950/70 border-slate-800 hover:border-teal-500 text-slate-300'
                              : 'bg-slate-50 border-slate-200 hover:border-teal-500 text-slate-700'
                          }`}
                        >
                          {q}
                        </button>
                      ))}
                    </div>

                    {/* Messages Window */}
                    <div
                      className={`p-3 rounded-xl border max-h-[350px] min-h-[280px] overflow-y-auto space-y-3 text-xs ${
                        isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      {activeMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                        >
                          {msg.role === 'assistant' && (
                            <div className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-400 border border-teal-500/30 flex items-center justify-center shrink-0 mt-0.5">
                              <Sparkles className="w-3 h-3" />
                            </div>
                          )}

                          <div
                            className={`p-3 rounded-2xl max-w-sm space-y-1.5 leading-relaxed text-[11px] ${
                              msg.role === 'user'
                                ? 'bg-teal-600 text-white rounded-tr-none'
                                : isDark
                                ? 'bg-slate-900 border border-slate-800 text-slate-200 rounded-tl-none'
                                : 'bg-white border border-slate-200 text-slate-800 rounded-tl-none shadow-xs'
                            }`}
                          >
                            <div className="whitespace-pre-wrap">{msg.content}</div>

                            {/* Citations badge */}
                            {msg.citations && msg.citations.length > 0 && (
                              <div className="mt-2 pt-2 border-t border-slate-200 space-y-1">
                                <span className="text-[9px] font-bold text-teal-700 block uppercase">
                                  Document Citations:
                                </span>
                                {msg.citations.map((c, idx) => (
                                  <div key={idx} className="p-1.5 rounded bg-slate-50 border border-slate-200 text-[10px]">
                                    <span className="font-semibold text-teal-700">{c.section}</span>
                                    <p className="text-slate-600 text-[9px] line-clamp-1">{c.snippet}</p>
                                  </div>
                                ))}
                              </div>
                            )}

                            <span className="text-[8px] text-slate-400 block text-right mt-1">{msg.timestamp}</span>
                          </div>
                        </div>
                      ))}

                      {isAskingChat && (
                        <div className="flex gap-2 text-xs items-center text-teal-400">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span className="text-[11px]">Searching document chunks and formulating answer...</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Chat Input Bar */}
                  <div className="flex items-center gap-2 pt-2">
                    <input
                      type="text"
                      placeholder={`Ask about ${selectedDocDetails.doc.title}...`}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                      className={`flex-1 p-2.5 rounded-xl text-xs border focus:outline-none focus:border-teal-500 ${
                        isDark
                          ? 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                          : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                      }`}
                    />
                    <button
                      onClick={() => handleSendChat()}
                      disabled={!chatInput.trim() || isAskingChat}
                      className="px-3.5 py-2.5 bg-teal-600 hover:bg-teal-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Ask</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ==================== UPLOAD MODAL WITH LIVE EXTRACTION VIEW ==================== */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`p-6 rounded-2xl border max-w-xl w-full shadow-2xl space-y-5 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-3 border-slate-800">
              <h3 className="text-sm font-bold flex items-center gap-2 text-white">
                <Upload className="w-4 h-4 text-teal-400" />
                Upload &amp; Index Safety Document
              </h3>
              {!isProcessingUpload && (
                <button
                  onClick={() => setIsUploadModalOpen(false)}
                  className="text-slate-400 hover:text-white text-base"
                >
                  &times;
                </button>
              )}
            </div>

            {isProcessingUpload ? (
              /* Live Document Processing Animation View */
              <div className="space-y-4 py-2">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-teal-500/20 text-teal-400 border border-teal-500/30 flex items-center justify-center">
                    <Cpu className="w-4 h-4 animate-spin" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-teal-400">{processingStage}</h4>
                    <p className="text-[11px] text-slate-400">
                      Reading complete text, extracting sub-clauses, and generating RAG chunks...
                    </p>
                  </div>
                </div>

                {/* Live stream preview card */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 space-y-2 max-h-56 overflow-y-auto">
                  <span className="text-[10px] text-teal-700 font-bold block uppercase tracking-wider">
                    Live Extracted Content Stream:
                  </span>
                  {liveExtractedPreview.map((line, i) => (
                    <div key={i} className="text-[11px] text-emerald-700 flex items-start gap-1.5">
                      <span className="text-slate-400">▶</span>
                      <span>{line}</span>
                    </div>
                  ))}
                  <div className="text-[11px] text-teal-700">
                    Extracting sub-sections &amp; structuring knowledge base...
                  </div>
                </div>
              </div>
            ) : (
              /* Upload Form */
              <form onSubmit={handleFileUpload} className="space-y-4 text-xs">
                <div>
                  <label className="block font-medium mb-1 text-slate-300">Document Title</label>
                  <input
                    type="text"
                    placeholder="e.g. Hazardous Chemical PPE Protocol 2026"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border focus:outline-none focus:border-teal-500 ${
                      isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  />
                </div>

                <div>
                  <label className="block font-medium mb-1 text-slate-300">Regulatory Category</label>
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border focus:outline-none focus:border-teal-500 ${
                      isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                    }`}
                  >
                    <option value="Company Policy">Company Policy / Site SOP</option>
                    <option value="OSHA Standards">OSHA Regulatory Standard</option>
                    <option value="PPE Specifications">PPE Specification &amp; Testing Manual</option>
                    <option value="Audit Checklists">Safety Inspection Checklist</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium mb-1 text-slate-300">
                    Select File (PDF, DOCX, TXT, MD)
                  </label>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept=".pdf,.docx,.txt,.md"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-teal-600 file:text-white hover:file:bg-teal-500 cursor-pointer"
                  />
                  {uploadFile && (
                    <p className="text-[11px] text-teal-400 mt-1">
                      Ready to parse: {uploadFile.name} ({(uploadFile.size / 1024).toFixed(1)} KB)
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsUploadModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!uploadFile}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white disabled:opacity-50 cursor-pointer shadow-sm flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload &amp; Extract Chunks</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
