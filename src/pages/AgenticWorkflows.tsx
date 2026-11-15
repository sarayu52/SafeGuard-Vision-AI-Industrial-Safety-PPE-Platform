import React, { useState, useEffect } from 'react';
import {
  GitBranch,
  Play,
  Sparkles,
  Search,
  Eye,
  BookOpen,
  Cpu,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Clock,
  RefreshCw,
  Layers,
  ChevronRight,
  FileText,
  HardHat,
  RotateCcw,
} from 'lucide-react';
import { api } from '../services/api';
import {
  AgenticWorkflowRunResult,
  WorkflowTopologyNode,
  WorkflowTopologyEdge,
  WorkflowExecutionStep,
} from '../types';

interface AgenticWorkflowsProps {
  onNavigateToReport?: (analysisId: string) => void;
}

const NODE_META: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; accent: string; bg: string; border: string }
> = {
  query_analysis: {
    icon: Search,
    accent: 'text-sky-600',
    bg: 'bg-sky-50',
    border: 'border-sky-200',
  },
  visual_detection_retrieval: {
    icon: Eye,
    accent: 'text-teal-600',
    bg: 'bg-teal-50',
    border: 'border-teal-200',
  },
  document_retrieval: {
    icon: BookOpen,
    accent: 'text-indigo-600',
    bg: 'bg-indigo-50',
    border: 'border-indigo-200',
  },
  ai_answer_generation: {
    icon: Cpu,
    accent: 'text-purple-600',
    bg: 'bg-purple-50',
    border: 'border-purple-200',
  },
  answer_validation: {
    icon: ShieldCheck,
    accent: 'text-emerald-600',
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
  },
};

const PRESET_QUERIES = [
  {
    label: 'Hybrid: Visual + OSHA Policy',
    routeHint: 'Query Analysis → Visual Retrieval → Document Retrieval → Generation → Validation',
    query:
      'Analyze the latest YOLOv8 workplace PPE violations, cross-reference them with OSHA 1910 standards, and recommend corrective actions.',
  },
  {
    label: 'Visual Detection Only',
    routeHint: 'Query Analysis → Visual Retrieval → Generation → Validation',
    query:
      'Show the latest detected workers, safety scores, and confirmed PPE violations from our surveillance inspections.',
  },
  {
    label: 'Document RAG Only',
    routeHint: 'Query Analysis → Document Retrieval → Generation → Validation',
    query:
      'What are the employer requirements for hand protection and cut-resistant gloves under OSHA 1910.138?',
  },
  {
    label: 'Direct General Guidance',
    routeHint: 'Query Analysis → Generation → Validation',
    query: 'Give a concise supervisor checklist for starting a safe industrial shift.',
  },
];

export const AgenticWorkflows: React.FC<AgenticWorkflowsProps> = ({ onNavigateToReport }) => {
  const [nodes, setNodes] = useState<WorkflowTopologyNode[]>([]);
  const [edges, setEdges] = useState<WorkflowTopologyEdge[]>([]);
  const [availableAnalyses, setAvailableAnalyses] = useState<
    Array<{ id: string; safety_score: number; confirmed_violations: number; original_name: string; site_name: string }>
  >([]);
  const [availableDocuments, setAvailableDocuments] = useState<
    Array<{ id: string; title: string; category: string; chunk_count: number }>
  >([]);

  const [query, setQuery] = useState<string>(PRESET_QUERIES[0].query);
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string>('');
  const [selectedDocId, setSelectedDocId] = useState<string>('');

  const [isLoadingTopology, setIsLoadingTopology] = useState<boolean>(true);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<AgenticWorkflowRunResult | null>(null);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);

  useEffect(() => {
    loadTopology();
  }, []);

  const loadTopology = async () => {
    setIsLoadingTopology(true);
    try {
      const data = await api.getAgenticWorkflowTopology();
      setNodes(data.topology.nodes || []);
      setEdges(data.topology.edges || []);
      setAvailableAnalyses(data.availableAnalyses || []);
      setAvailableDocuments(data.availableDocuments || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load LangGraph workflow configuration');
    } finally {
      setIsLoadingTopology(false);
    }
  };

  const handleRunWorkflow = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? query).trim();
    if (!q || isRunning) return;
    if (overrideQuery) setQuery(overrideQuery);

    setIsRunning(true);
    setError(null);
    setInspectedNodeId(null);

    try {
      const res = await api.runAgenticWorkflow({
        query: q,
        analysisId: selectedAnalysisId || null,
        documentId: selectedDocId || null,
      });
      setRunResult(res);
      if (res.executionTrace && res.executionTrace.length > 0) {
        setInspectedNodeId(res.executionTrace[0].nodeId);
      }
    } catch (err: any) {
      setError(err.message || 'LangGraph workflow execution failed');
    } finally {
      setIsRunning(false);
    }
  };

  const executedNodeIds = new Set((runResult?.executionTrace || []).map((s) => s.nodeId));
  const getStepsForNode = (nodeId: string): WorkflowExecutionStep[] =>
    (runResult?.executionTrace || []).filter((s) => s.nodeId === nodeId);

  const inspectedSteps = inspectedNodeId ? getStepsForNode(inspectedNodeId) : [];
  const coreNodes = nodes.filter((n) => n.id !== 'START' && n.id !== 'END');

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Hero Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 border border-slate-800 rounded-2xl p-6 text-white shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/15 text-teal-300 border border-teal-500/30 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5" />
                @langchain/langgraph StateGraph
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                5 Nodes · Conditional Routing · Self-Correction Loop
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              LangGraph Agentic Safety Workflows
            </h1>
            <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
              Multi-step agentic orchestration graph connecting Query Analysis, YOLOv8 Visual Detection Retrieval,
              Knowledge Base Document Retrieval, Gemini AI Answer Generation, and Grounding Answer Validation with
              dynamic conditional routing.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 text-xs">
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700/70">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Compiled Nodes</span>
              <span className="text-base font-bold text-teal-300">{coreNodes.length || 5} Active</span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700/70">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Graph Edges</span>
              <span className="text-base font-bold text-indigo-300">{edges.length || 10} Configured</span>
            </div>
          </div>
        </div>
      </div>

      {/* Query Execution Console */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-600" />
            Execute Agentic Workflow Graph
          </h2>
          <span className="text-[11px] text-slate-500">
            Select optional scope or let Query Analysis route automatically
          </span>
        </div>

        {/* Scope Selectors */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Target Visual Inspection (Optional)
            </label>
            <select
              value={selectedAnalysisId}
              onChange={(e) => setSelectedAnalysisId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:border-teal-500"
            >
              <option value="">Auto-Select Latest / Query-Matched Inspections</option>
              {availableAnalyses.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.original_name} — {a.site_name} ({a.safety_score}% Safety, {a.confirmed_violations} Violations)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Target Safety Document (Optional)
            </label>
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:border-teal-500"
            >
              <option value="">Search Across All Knowledge Base Standards</option>
              {availableDocuments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.category})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Query Input */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleRunWorkflow()}
            placeholder="Ask a workplace safety, PPE inspection, or OSHA compliance question..."
            className="flex-1 px-4 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:border-teal-600"
          />
          <button
            onClick={() => handleRunWorkflow()}
            disabled={!query.trim() || isRunning}
            className="px-5 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer shrink-0"
          >
            {isRunning ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Executing Graph...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>Run LangGraph Workflow</span>
              </>
            )}
          </button>
        </div>

        {/* Quick Route Test Presets */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-slate-500 block">
            Test Conditional Routing Paths:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {PRESET_QUERIES.map((preset) => (
              <button
                key={preset.label}
                onClick={() => handleRunWorkflow(preset.query)}
                disabled={isRunning}
                className="text-left p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-teal-50/50 hover:border-teal-300 transition-colors cursor-pointer disabled:opacity-50"
              >
                <span className="text-[11px] font-bold text-slate-800 block">{preset.label}</span>
                <span className="text-[10px] text-teal-700 font-mono block mt-0.5 truncate" title={preset.routeHint}>
                  {preset.routeHint}
                </span>
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Interactive LangGraph Workflow Topology & Node Flow */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-teal-600" />
              StateGraph Nodes &amp; Conditional Routing Topology
            </h2>
            <p className="text-xs text-slate-500">
              {runResult
                ? `Completed in ${runResult.totalDurationMs}ms · Intent: "${runResult.intent}" · Click any highlighted node to inspect its execution state.`
                : 'Live representation of the compiled LangGraph nodes and edges. Run a query above to trace active execution.'}
            </p>
          </div>
          {runResult && (
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {runResult.executionTrace.length} Steps Executed
              </span>
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 text-slate-700">
                {runResult.totalDurationMs} ms
              </span>
            </div>
          )}
        </div>

        {isLoadingTopology ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading LangGraph nodes and edges...</div>
        ) : (
          <div className="space-y-4">
            {/* 5 Core Nodes Pipeline Grid */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              {coreNodes.map((node) => {
                const meta = NODE_META[node.id] || NODE_META.query_analysis;
                const Icon = meta.icon;
                const steps = getStepsForNode(node.id);
                const wasExecuted = executedNodeIds.has(node.id);
                const isInspected = inspectedNodeId === node.id;
                const wasSkipped = !!runResult && !wasExecuted;

                return (
                  <button
                    key={node.id}
                    onClick={() => setInspectedNodeId(node.id)}
                    className={`text-left p-3.5 rounded-xl border-2 transition-all relative flex flex-col justify-between cursor-pointer ${
                      isInspected
                        ? 'border-teal-600 bg-teal-50/40 shadow-sm'
                        : wasExecuted
                        ? 'border-emerald-400 bg-white shadow-xs'
                        : wasSkipped
                        ? 'border-slate-200 bg-slate-50/70 opacity-60'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-2">
                        <div className={`p-1.5 rounded-lg border ${meta.bg} ${meta.border} ${meta.accent}`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        {wasExecuted ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Step {steps.map((s) => s.step).join(', ')}
                          </span>
                        ) : wasSkipped ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-200 text-slate-600">
                            Skipped (Routed)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">
                            Ready
                          </span>
                        )}
                      </div>

                      <h3 className="text-xs font-bold text-slate-900">{node.label}</h3>
                      <span className="text-[10px] font-semibold text-slate-500 block mt-0.5">{node.role}</span>
                      <p className="text-[11px] text-slate-600 mt-1.5 leading-snug">{node.description}</p>
                    </div>

                    {wasExecuted && steps[0] && (
                      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500 font-mono">
                        <span>{steps[steps.length - 1].durationMs}ms</span>
                        <span className="text-teal-700 font-semibold flex items-center gap-0.5">
                          Inspect <ChevronRight className="w-3 h-3" />
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Configured Graph Edges Legend */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                Configured Graph Edges &amp; Conditional Routing Rules
              </span>
              <div className="flex flex-wrap gap-2">
                {edges.map((edge, idx) => {
                  const isEdgeActive =
                    runResult &&
                    runResult.executionTrace.some(
                      (s) =>
                        (s.nodeId === edge.from && s.edgeTaken.includes(edge.to)) ||
                        (edge.from === 'START' && s.step === 1)
                    );
                  return (
                    <div
                      key={idx}
                      className={`px-2.5 py-1 rounded-lg text-[10px] border flex items-center gap-1.5 ${
                        isEdgeActive
                          ? 'bg-emerald-100/80 border-emerald-300 text-emerald-900 font-semibold'
                          : edge.type === 'conditional'
                          ? 'bg-indigo-50/70 border-indigo-200 text-indigo-800'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className="font-mono">{edge.from}</span>
                      <ArrowRight className="w-3 h-3 shrink-0" />
                      <span className="font-mono">{edge.to}</span>
                      <span className="opacity-75">({edge.label})</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Results Area: Final Validated Response + Node Execution Trace */}
      {runResult && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Final Validated AI Response (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Final Validated Response</h2>
                    <p className="text-[11px] text-slate-500">
                      Intent: <span className="font-mono font-semibold text-slate-700">{runResult.intent}</span> ·
                      Generator:{' '}
                      <span className="font-semibold text-slate-700">
                        {runResult.usedAI ? 'Gemini 4 Hydrogen' : 'Grounded Safety Synthesizer'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 ${
                      runResult.validationStatus === 'passed'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Validation: {runResult.validationStatus.toUpperCase()} ({runResult.confidenceScore}%)
                  </span>
                  {runResult.retryCount > 0 && (
                    <span className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                      <RotateCcw className="w-3 h-3" />
                      Self-Refined ({runResult.retryCount}x)
                    </span>
                  )}
                </div>
              </div>

              {/* Entities Detected */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-slate-500">Extracted Entities:</span>
                {runResult.extractedEntities.map((ent) => (
                  <span
                    key={ent}
                    className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-slate-700"
                  >
                    {ent}
                  </span>
                ))}
              </div>

              {/* Final Answer Content */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                {runResult.finalAnswer}
              </div>

              {/* Validation Audit Footer */}
              <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Answer Validation Node Report: </span>
                  <span>{runResult.validationNotes}</span>
                </div>
              </div>
            </div>

            {/* Retrieved Grounding Evidence Cards */}
            {(runResult.visualEvidence || runResult.documentEvidence) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Visual Evidence Card */}
                {runResult.visualEvidence && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <HardHat className="w-4 h-4 text-teal-600" />
                        Visual Detections Retrieved ({runResult.visualEvidence.analysisCount})
                      </h3>
                      <span className="text-[11px] font-bold text-teal-700">
                        {runResult.visualEvidence.avgSafetyScore}% Avg Safety
                      </span>
                    </div>
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {runResult.visualEvidence.records.map((rec) => (
                        <div
                          key={rec.analysisId}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800 truncate">{rec.fileName}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                rec.safetyScore >= 85
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {rec.safetyScore}%
                            </span>
                          </div>
                          <p className="text-slate-500">
                            {rec.siteName} · {rec.totalPersons} Workers · {rec.confirmedViolations} Violations
                          </p>
                          {onNavigateToReport && (
                            <button
                              onClick={() => onNavigateToReport(rec.analysisId)}
                              className="text-[10px] font-semibold text-teal-700 hover:underline cursor-pointer"
                            >
                              Open Full Inspection Report →
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Document Evidence Card */}
                {runResult.documentEvidence && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-indigo-600" />
                        Document Citations Retrieved ({runResult.documentEvidence.chunkCount})
                      </h3>
                    </div>
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {runResult.documentEvidence.citations.map((cit, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-indigo-700">{cit.standardCode}</span>
                            <span className="text-[10px] font-mono text-slate-500">{cit.relevanceScore}% Match</span>
                          </div>
                          <p className="font-medium text-slate-800 truncate">
                            {cit.docTitle} ({cit.section})
                          </p>
                          <p className="text-slate-600 line-clamp-2">{cit.snippet}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Node Execution Trace & State Inspector (5 cols) */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-teal-600" />
                  LangGraph Execution Trace
                </h3>
                <p className="text-[11px] text-slate-500">Chronological node transitions &amp; edge routing</p>
              </div>
            </div>

            <div className="space-y-3">
              {runResult.executionTrace.map((step) => {
                const isSelected = inspectedNodeId === step.nodeId;
                return (
                  <div
                    key={step.step}
                    onClick={() => setInspectedNodeId(step.nodeId)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'bg-teal-50/50 border-teal-400 shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center">
                          {step.step}
                        </span>
                        {step.nodeLabel}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">{step.durationMs}ms</span>
                    </div>

                    <p className="text-[11px] text-slate-700 leading-snug">{step.summary}</p>

                    <div className="text-[10px] font-mono text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-2 py-1 rounded-md inline-block">
                      {step.edgeTaken}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* State Payload Preview for Inspected Node */}
            {inspectedSteps.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block">
                  Inspected Node State Output ({inspectedNodeId})
                </span>
                <pre className="p-3 rounded-xl bg-slate-900 text-teal-300 text-[10px] font-mono overflow-x-auto max-h-56">
                  {JSON.stringify(inspectedSteps[inspectedSteps.length - 1].outputPreview, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
