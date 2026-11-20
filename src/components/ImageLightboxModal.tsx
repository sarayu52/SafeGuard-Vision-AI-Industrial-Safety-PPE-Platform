import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  Building2,
  Calendar,
  Users,
  ExternalLink,
  Eye,
  Layers,
} from 'lucide-react';
import { api } from '../services/api';
import { AnalysisReport, MediaItem } from '../types';
import liveDetectionPhoto from '../assets/images/workplace_live_detection_1795015114701.jpg';
import compliantWorkerPhoto from '../assets/images/workplace_compliant_worker_1795015098072.jpg';
import vestViolationPhoto from '../assets/images/workplace_vest_violation_1795015097271.jpg';
import bootsInspectionPhoto from '../assets/images/workplace_boots_inspection_1795015098942.jpg';

interface ImageLightboxModalProps {
  media: MediaItem | null;
  initialReport?: AnalysisReport | null;
  onClose: () => void;
  onOpenFullReport?: (analysisId: string) => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  media,
  initialReport,
  onClose,
  onOpenFullReport,
}) => {
  const [report, setReport] = useState<AnalysisReport | null>(initialReport || null);
  const [viewMode, setViewMode] = useState<'annotated' | 'raw'>('annotated');
  const [loadingReport, setLoadingReport] = useState(false);

  useEffect(() => {
    setReport(initialReport || null);
    setViewMode('annotated');
    if (media?.analysis_id && (!initialReport || initialReport.analysis.id !== media.analysis_id)) {
      setLoadingReport(true);
      api
        .getAnalysisReport(media.analysis_id)
        .then((res) => setReport(res))
        .catch(() => {})
        .finally(() => setLoadingReport(false));
    }
  }, [media?.id, media?.analysis_id, initialReport]);

  if (!media) return null;

  const isCompliant = (media.confirmed_violations ?? 0) === 0;
  const imgSrc =
    viewMode === 'annotated'
      ? media.processed_path || media.file_path
      : media.file_path;

  const persons = report?.persons || [];

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${media.original_name}`}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide border ${
                isCompliant
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              }`}
            >
              {isCompliant ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5" />
              )}
              {isCompliant ? 'COMPLIANT' : 'VIOLATION DETECTED'}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {media.original_name}
              </h3>
              <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="w-3 h-3" />
                  {media.site_name}
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {new Date(media.created_at).toLocaleString()}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Annotated vs Raw Toggle */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs font-medium">
              <button
                type="button"
                onClick={() => setViewMode('annotated')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'annotated'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3 h-3 text-blue-600" />
                <span>Detections</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  viewMode === 'raw'
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eye className="w-3 h-3 text-slate-500" />
                <span>Original</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 bg-slate-50/70">
          {/* Enlarged Image */}
          <div className="lg:col-span-8 bg-slate-100 rounded-xl overflow-hidden border border-slate-200 flex items-center justify-center min-h-[280px] max-h-[60vh]">
            {media.media_type === 'video' && viewMode === 'raw' ? (
              <video src={media.file_path} controls className="max-h-[58vh] w-auto object-contain" />
            ) : (
              <img
                src={imgSrc}
                alt={media.original_name}
                onError={(e) => {
                  const img = e.currentTarget;
                  if (!img.dataset.triedRaw && media.file_path && img.getAttribute('src') !== media.file_path) {
                    img.dataset.triedRaw = '1';
                    img.src = media.file_path;
                    return;
                  }
                  if (!img.dataset.triedFallback) {
                    img.dataset.triedFallback = '1';
                    const ind = (media.industry || '').toLowerCase();
                    img.src =
                      (media.confirmed_violations ?? 0) === 0
                        ? compliantWorkerPhoto
                        : ind.includes('warehouse')
                        ? vestViolationPhoto
                        : ind.includes('auto') || ind.includes('production')
                        ? bootsInspectionPhoto
                        : liveDetectionPhoto;
                  }
                }}
                className="max-h-[58vh] w-auto object-contain"
              />
            )}
          </div>

          {/* Detection Breakdown */}
          <div className="lg:col-span-4 space-y-4">
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Analysis Metrics
                </span>
                <span className="font-mono tabular-figures text-xs font-bold text-slate-900">
                  {media.safety_score ?? 100}% Safety
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-[11px] text-slate-500 block">Workers Detected</span>
                  <span className="text-base font-bold font-mono tabular-figures text-slate-900 flex items-center gap-1 mt-0.5">
                    <Users className="w-3.5 h-3.5 text-teal-600" />
                    {media.total_persons ?? persons.length}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-[11px] text-slate-500 block">Violations</span>
                  <span
                    className={`text-base font-bold font-mono tabular-figures block mt-0.5 ${
                      (media.confirmed_violations ?? 0) > 0 ? 'text-red-600' : 'text-emerald-600'
                    }`}
                  >
                    {media.confirmed_violations ?? 0}
                  </span>
                </div>
              </div>
            </div>

            {/* Per-worker PPE Checks */}
            <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3 max-h-[300px] overflow-y-auto">
              <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Model PPE Predictions
              </h4>

              {loadingReport ? (
                <p className="text-xs text-slate-500 py-4 text-center">Loading worker detections...</p>
              ) : persons.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  Click "View Full Inspection Report" for complete frame-by-frame metadata.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {persons.map((p, idx) => {
                    const pCompliant = p.complianceStatus === 'Compliant';
                    return (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-slate-800">
                            Worker #{idx + 1} · {p.trackId}
                          </span>
                          <span
                            className={`text-[10px] font-bold ${
                              pCompliant ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {pCompliant ? 'COMPLIANT' : 'VIOLATION'}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {Object.entries(p.ppeChecks).map(([itemKey, chk]) => (
                            <span
                              key={itemKey}
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                                chk.status === 'compliant'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : chk.status === 'violation'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {chk.label || itemKey} · {Math.round((chk.confidence || 0) * 100)}%
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {media.analysis_id && onOpenFullReport && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFullReport(media.analysis_id!);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Open Full Inspection Report</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
