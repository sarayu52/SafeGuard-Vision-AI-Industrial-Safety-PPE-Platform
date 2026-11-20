import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquareText,
  Send,
  Sparkles,
  BookOpen,
  GitBranch,
  ShieldCheck,
  FileImage,
  CheckCircle2,
  User as UserIcon,
  Bot,
  Trash2,
  ExternalLink,
  Layers,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  CitationSource,
  KnowledgeDocument,
  MediaItem,
  WorkflowExecutionStep,
} from '../types';

interface AIChatbotProps {
  onNavigateToReport?: (analysisId: string) => void;
  onOpenWorkflowTrace?: () => void;
  onNavigateToDocuments?: () => void;
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  mode: 'rag' | 'langgraph';
  content: string;
  citations?: CitationSource[];
  trace?: WorkflowExecutionStep[];
  validationStatus?: 'passed' | 'needs_refinement';
  confidenceScore?: number;
  usedAI?: boolean;
  timestamp: string;
}

const SUGGESTED_QUESTIONS = [
  'What are the OSHA 1910.135 requirements for industrial head protection?',
  'Analyze the latest PPE violations across our uploaded workplace images and recommend fixes.',
  'What type of gloves are mandatory when handling sharp metal sheets or chemicals?',
  'Summarize compliant vs non-compliant worker safety trends from recent inspections.',
];

export const AIChatbot: React.FC<AIChatbotProps> = ({
  onNavigateToReport,
  onOpenWorkflowTrace,
  onNavigateToDocuments,
}) => {
  const { showToast } = useToast();
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [chatMode, setChatMode] = useState<'rag' | 'langgraph'>('langgraph');
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [analyses, setAnalyses] = useState<MediaItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string>('');
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome-sg-chat',
      role: 'assistant',
      mode: 'langgraph',
      content:
        'Welcome to the **SafeGuard.AI Safety Intelligence Assistant**. You can ask questions grounded in your uploaded OSHA & company safety documents (Document RAG) or run the **LangGraph Multi-Node Agent** to combine live YOLOv8 visual detections with regulatory citations.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  useEffect(() => {
    Promise.all([api.getKnowledgeDocuments(), api.getMediaList()])
      .then(([docs, media]) => {
        setDocuments(docs || []);
        setAnalyses((media || []).filter((m) => !!m.analysis_id));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSend = async (preset?: string) => {
    const query = (preset ?? input).trim();
    if (!query || isSending) return;

    const userMsg: ChatEntry = {
      id: `user-${Date.now()}`,
      role: 'user',
      mode: chatMode,
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!preset) setInput('');
    setIsSending(true);

    try {
      if (chatMode === 'langgraph') {
        const res = await api.runAgenticWorkflow({
          query,
          analysisId: selectedAnalysisId || null,
          documentId: selectedDocId || null,
        });

        const citations: CitationSource[] = res.documentEvidence?.citations || [];
        const botMsg: ChatEntry = {
          id: `bot-${Date.now()}`,
          role: 'assistant',
          mode: 'langgraph',
          content: res.finalAnswer,
          citations,
          trace: res.executionTrace,
          validationStatus: res.validationStatus,
          confidenceScore: res.confidenceScore,
          usedAI: res.usedAI,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, botMsg]);
      } else {
        let inspectionContext: any = undefined;
        if (selectedAnalysisId) {
          try {
            const rep = await api.getAnalysisReport(selectedAnalysisId);
            inspectionContext = {
              analysisId: rep.analysis.id,
              mediaName: rep.media.original_name,
              siteName: rep.media.site_name,
              industry: rep.media.industry,
              totalPersons: rep.persons.length,
              safetyScore: rep.analysis.safety_score,
              riskLevel: rep.analysis.risk_level,
            };
          } catch {}
        }

        const res = await api.askSafetyAssistant(
          query,
          inspectionContext,
          selectedDocId || undefined
        );

        const botMsg: ChatEntry = {
          id: `bot-${Date.now()}`,
          role: 'assistant',
          mode: 'rag',
          content: res.answer,
          citations: res.citations,
          usedAI: res.usedAI,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, botMsg]);
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to process AI request.';
      showToast(msg, 'error');
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          mode: chatMode,
          content: `Request error: ${msg}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        mode: chatMode,
        content:
          'Conversation cleared. Ask any question about workplace PPE compliance, OSHA safety policies, or recent YOLOv8 inspections.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    showToast('Chat session reset.', 'info');
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-5">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
              <MessageSquareText className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900">
                SafeGuard.AI Conversational Safety Intelligence
              </h1>
              <p className="text-xs text-slate-500">
                Real-time Document RAG + LangGraph Agentic reasoning grounded in your inspections &amp; OSHA knowledge base
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Switcher */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-medium">
            <button
              type="button"
              onClick={() => setChatMode('langgraph')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                chatMode === 'langgraph'
                  ? 'bg-white text-blue-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>LangGraph Agent</span>
            </button>
            <button
              type="button"
              onClick={() => setChatMode('rag')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                chatMode === 'rag'
                  ? 'bg-white text-emerald-700 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Document RAG</span>
            </button>
          </div>

          {onOpenWorkflowTrace && (
            <button
              type="button"
              onClick={onOpenWorkflowTrace}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-purple-600" />
              <span>Graph Trace Studio</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Grounding Controls (4 cols) + Chat Workspace (8 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Context Panel */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Grounding &amp; Data Scope
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Knowledge Base Document
              </label>
              <select
                value={selectedDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-blue-500"
              >
                <option value="">All Indexed Safety Documents ({documents.length})</option>
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title} ({doc.chunk_count} chunks)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Attach Visual Inspection Record (Optional)
              </label>
              <select
                value={selectedAnalysisId}
                onChange={(e) => setSelectedAnalysisId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-blue-500"
              >
                <option value="">Auto-Retrieve Latest Inspections</option>
                {analyses.map((m) => (
                  <option key={m.id} value={m.analysis_id || ''}>
                    {m.original_name} ({m.safety_score ?? 100}% · {m.confirmed_violations ?? 0} violations)
                  </option>
                ))}
              </select>

              {selectedAnalysisId && onNavigateToReport && (
                <button
                  type="button"
                  onClick={() => onNavigateToReport(selectedAnalysisId)}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <FileImage className="w-3 h-3" />
                  <span>Open Selected Inspection Report</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            {onNavigateToDocuments && (
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onNavigateToDocuments}
                  className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                  <span>Upload / Manage Safety Documents</span>
                </button>
              </div>
            )}
          </div>

          {/* Suggested Prompts */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Quick Safety Prompts
            </h2>
            <div className="space-y-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isSending}
                  onClick={() => handleSend(q)}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-xs text-slate-700 hover:text-blue-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Chat Window */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl shadow-xs flex flex-col h-[640px] overflow-hidden">
          {/* Chat Toolbar */}
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`w-2 h-2 rounded-full ${
                  chatMode === 'langgraph' ? 'bg-blue-600' : 'bg-emerald-600'
                }`}
              />
              <span className="font-semibold text-slate-800">
                {chatMode === 'langgraph'
                  ? 'Mode: LangGraph Agentic Workflow (Visual + Document Retrieval + Validation)'
                  : 'Mode: Document Intelligence RAG'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#F4F6FA]/60">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`max-w-2xl rounded-2xl p-4 text-xs leading-relaxed space-y-2.5 ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white rounded-tr-none shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-800 rounded-tl-none shadow-xs'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex flex-wrap items-center gap-2 pb-1.5 border-b border-slate-100">
                      <span className="text-[11px] font-bold text-slate-900">SafeGuard.AI</span>
                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold">
                        {msg.mode === 'langgraph' ? 'LangGraph Verified' : 'Document RAG'}
                      </span>
                      {msg.confidenceScore !== undefined && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-mono font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          {msg.confidenceScore}% Confidence
                        </span>
                      )}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap">{msg.content}</div>

                  {/* Execution Trace Pills */}
                  {msg.trace && msg.trace.length > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                        Agent Execution Path
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {msg.trace.map((step, i) => (
                          <span
                            key={`${step.nodeId}-${i}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[10px] font-medium text-slate-700"
                          >
                            <ShieldCheck className="w-3 h-3 text-emerald-600" />
                            {step.nodeLabel} ({step.durationMs}ms)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Regulatory Citations */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                        Grounded Regulatory &amp; Policy Citations
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {msg.citations.slice(0, 4).map((c, idx) => (
                          <div
                            key={idx}
                            className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px]"
                          >
                            <div className="flex items-center justify-between font-semibold text-slate-800">
                              <span className="truncate">{c.docTitle}</span>
                              <span className="font-mono text-[10px] text-emerald-700 shrink-0 ml-1">
                                {c.relevanceScore}%
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 truncate">
                              {c.standardCode} · {c.section}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div
                    className={`text-[10px] text-right ${
                      msg.role === 'user' ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {msg.timestamp}
                  </div>
                </div>

                {msg.role === 'user' && (
                  <div className="w-8 h-8 rounded-xl bg-blue-100 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                    <UserIcon className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))}

            {isSending && (
              <div className="flex items-center gap-3 text-xs text-blue-700">
                <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 animate-spin" />
                </div>
                <span className="font-medium">
                  {chatMode === 'langgraph'
                    ? 'Executing LangGraph nodes (Query Analysis → Visual & Document Retrieval → Answer Validation)...'
                    : 'Retrieving OSHA & company document chunks...'}
                </span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-4 border-t border-slate-200 bg-white flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask SafeGuard.AI about PPE violations, OSHA 1910 standards, or corrective actions..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
