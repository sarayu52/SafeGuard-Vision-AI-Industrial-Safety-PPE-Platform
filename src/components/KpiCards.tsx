import React from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';

export interface KpiCardsProps {
  totalInspections: number;
  totalImages: number;
  totalVideos: number;
  totalViolations: number;
  highRiskIncidents: number;
  resolvedViolations: number;
  totalAlertCases: number;
  compliancePercentage: number;
  complianceDelta?: number;
  onOpenReports?: () => void;
  onOpenAlerts?: () => void;
}

export const KpiCards: React.FC<KpiCardsProps> = ({
  totalInspections,
  totalImages,
  totalVideos,
  totalViolations,
  highRiskIncidents,
  resolvedViolations,
  totalAlertCases,
  compliancePercentage,
  complianceDelta = 0,
  onOpenReports,
  onOpenAlerts,
}) => {
  const formattedInspections = totalInspections.toLocaleString();
  const formattedViolations = totalViolations.toLocaleString();
  const formattedResolved = resolvedViolations.toLocaleString();
  const resolutionRate =
    totalAlertCases > 0 ? Math.round((resolvedViolations / totalAlertCases) * 100) : 100;

  return (
    <section
      aria-label="Workplace Safety Key Performance Indicators"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
    >
      {/* 1. Total Inspections (Full Rich Blue) */}
      <div
        onClick={onOpenReports}
        role={onOpenReports ? 'button' : undefined}
        tabIndex={onOpenReports ? 0 : undefined}
        onKeyDown={(e) => {
          if (onOpenReports && (e.key === 'Enter' || e.key === ' ')) onOpenReports();
        }}
        className={`rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-700 border border-blue-500/40 text-white shadow-sm hover:shadow-md transition-all flex items-center gap-4 ${
          onOpenReports ? 'cursor-pointer hover:-translate-y-0.5' : ''
        }`}
      >
        <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 text-white flex items-center justify-center shrink-0 shadow-xs">
          <ClipboardCheck className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-blue-100 truncate">Total Inspections</p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-figures text-white leading-tight">
              {formattedInspections}
            </span>
          </div>
          <p className="text-[11px] font-medium text-blue-100/90 mt-1 font-mono tabular-figures truncate">
            {totalImages} Images · {totalVideos} Videos
          </p>
        </div>
      </div>

      {/* 2. Total PPE Violations (Full Rich Red / Rose) */}
      <div
        onClick={onOpenAlerts}
        role={onOpenAlerts ? 'button' : undefined}
        tabIndex={onOpenAlerts ? 0 : undefined}
        onKeyDown={(e) => {
          if (onOpenAlerts && (e.key === 'Enter' || e.key === ' ')) onOpenAlerts();
        }}
        className={`rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-red-600 via-rose-600 to-red-700 border border-red-500/40 text-white shadow-sm hover:shadow-md transition-all flex items-center gap-4 ${
          onOpenAlerts ? 'cursor-pointer hover:-translate-y-0.5' : ''
        }`}
      >
        <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 text-white flex items-center justify-center shrink-0 shadow-xs">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-rose-100 truncate">Total PPE Violations</p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-figures text-white leading-tight">
              {formattedViolations}
            </span>
          </div>
          <p className="text-[11px] font-medium text-rose-100/90 mt-1 font-mono tabular-figures truncate">
            {highRiskIncidents} High / Critical Risk
          </p>
        </div>
      </div>

      {/* 3. Resolved Violations (Full Rich Purple) */}
      <div
        onClick={onOpenAlerts}
        role={onOpenAlerts ? 'button' : undefined}
        tabIndex={onOpenAlerts ? 0 : undefined}
        onKeyDown={(e) => {
          if (onOpenAlerts && (e.key === 'Enter' || e.key === ' ')) onOpenAlerts();
        }}
        className={`rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-purple-600 via-violet-600 to-purple-700 border border-purple-500/40 text-white shadow-sm hover:shadow-md transition-all flex items-center gap-4 ${
          onOpenAlerts ? 'cursor-pointer hover:-translate-y-0.5' : ''
        }`}
      >
        <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 text-white flex items-center justify-center shrink-0 shadow-xs">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-purple-100 truncate">Resolved Violations</p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-figures text-white leading-tight">
              {formattedResolved}
            </span>
            <span className="text-[11px] font-mono font-bold text-purple-100/90">
              / {totalAlertCases}
            </span>
          </div>
          <p className="text-[11px] font-medium text-purple-100/90 mt-1 font-mono tabular-figures truncate">
            {resolutionRate}% Resolution Rate
          </p>
        </div>
      </div>

      {/* 4. Compliance Percentage (Full Rich Emerald / Green) */}
      <div
        onClick={onOpenReports}
        role={onOpenReports ? 'button' : undefined}
        tabIndex={onOpenReports ? 0 : undefined}
        onKeyDown={(e) => {
          if (onOpenReports && (e.key === 'Enter' || e.key === ' ')) onOpenReports();
        }}
        className={`rounded-2xl p-4 sm:p-5 bg-gradient-to-br from-emerald-600 via-green-600 to-teal-700 border border-emerald-500/40 text-white shadow-sm hover:shadow-md transition-all flex items-center gap-4 ${
          onOpenReports ? 'cursor-pointer hover:-translate-y-0.5' : ''
        }`}
      >
        <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/20 text-white flex items-center justify-center shrink-0 shadow-xs">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-emerald-100 truncate">
            Compliance Percentage
          </p>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-2xl sm:text-[26px] font-extrabold font-mono tabular-figures text-white leading-tight">
              {compliancePercentage}%
            </span>
            {complianceDelta !== 0 && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/15 text-[11px] font-mono font-bold text-white">
                {complianceDelta > 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                {complianceDelta > 0 ? `+${complianceDelta}%` : `${complianceDelta}%`}
              </span>
            )}
          </div>
          <div className="w-full bg-white/25 rounded-full h-1.5 mt-2 overflow-hidden">
            <div
              className="bg-white h-1.5 rounded-full transition-all duration-700"
              style={{ width: `${Math.min(100, Math.max(0, compliancePercentage))}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
