import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  FileSpreadsheet,
  Printer,
  Calendar,
  Building2,
  Download,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../services/api';
import { DashboardKPIs, SafetyAlert } from '../types';

interface AnalyticsProps {
  defaultSite?: string;
}

export const Analytics: React.FC<AnalyticsProps> = ({ defaultSite }) => {
  const [selectedSite, setSelectedSite] = useState(defaultSite || 'All');
  const [selectedIndustry, setSelectedIndustry] = useState('All');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [showReportModal, setShowReportModal] = useState(false);
  const [loading, setLoading] = useState(true);

  const [kpis, setKpis] = useState<DashboardKPIs>({
    totalImagesAnalyzed: 0,
    totalVideosAnalyzed: 0,
    totalWorkersDetected: 0,
    totalPPEDetections: 0,
    confirmedViolations: 0,
    unverifiedChecks: 0,
    overallSafetyScore: 100,
    overallRiskScore: 0,
    highRiskIncidents: 0,
    analysesCompletedToday: 0,
  });

  const [trends, setTrends] = useState<
    Array<{ day: string; safetyScore: number; riskScore: number; uploads: number; violations: number }>
  >([]);
  const [gearCompliance, setGearCompliance] = useState<
    Array<{ category: string; compliant: number; violations: number }>
  >([]);
  const [siteComparisons, setSiteComparisons] = useState<
    Array<{ site: string; avgSafety: number; violations: number; analysesCount: number }>
  >([]);
  const [alerts, setAlerts] = useState<SafetyAlert[]>([]);

  useEffect(() => {
    loadAnalyticsData();
  }, [selectedSite, selectedIndustry]);

  const loadAnalyticsData = async () => {
    setLoading(true);
    try {
      const siteParam = selectedSite === 'All' ? undefined : selectedSite;
      const industryParam = selectedIndustry === 'All' ? undefined : selectedIndustry;
      const [summaryRes, trendsRes, alertsRes] = await Promise.all([
        api.getDashboardSummary({ site: siteParam, industry: industryParam }),
        api.getDashboardTrends({ site: siteParam, industry: industryParam }),
        api.getAlerts({ site: siteParam }),
      ]);

      setKpis(summaryRes.kpis);
      setTrends(trendsRes.trends || []);
      setGearCompliance(trendsRes.gearCompliance || []);
      setSiteComparisons(trendsRes.siteComparisons || []);
      setAlerts(alertsRes.alerts || []);
    } catch (err) {
      console.error('Failed to load live analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  const totalMediaCount = kpis.totalImagesAnalyzed + kpis.totalVideosAnalyzed;

  const gearBreakdown = gearCompliance.map((g) => {
    const total = g.compliant + g.violations;
    const compliancePct = total > 0 ? Math.round((g.compliant / total) * 100) : 100;
    const primaryReason =
      g.category.includes('Helmet')
        ? 'Missing Helmet'
        : g.category.includes('Vest')
        ? 'Missing High-Vis Vest'
        : g.category.includes('Gloves')
        ? 'Missing Gloves'
        : g.category.includes('Boots')
        ? 'Missing Safety Shoes'
        : 'Missing Eye Protection';

    return {
      name: g.category,
      compliance: compliancePct,
      compliantChecks: g.compliant,
      violationsCount: g.violations,
      violation: primaryReason,
    };
  });

  const exportQuery = new URLSearchParams({
    site: selectedSite,
    industry: selectedIndustry,
  }).toString();

  const handleDownloadDailyCSV = () => {
    const headerLines = [
      `"SafeGuard.AI Consolidated Safety Audit Report - ${selectedDate}"`,
      `"Filter Site","${selectedSite}","Filter Industry","${selectedIndustry}"`,
      `"Date","Total Media Analyzed","Persons Detected","PPE Checks","Confirmed Violations","Unverified Checks","Overall Safety Score","Overall Risk Index"`,
      `"${selectedDate}",${totalMediaCount},${kpis.totalWorkersDetected},${kpis.totalPPEDetections},${kpis.confirmedViolations},${kpis.unverifiedChecks},"${kpis.overallSafetyScore}%","${kpis.overallRiskScore}%"`,
      ``,
      `"PPE Category Breakdown:"`,
      `"PPE Equipment","Compliant (%)","Non-Compliant (%)","Primary Violation Risk"`,
      ...gearBreakdown.map(
        (g) => `"${g.name}","${g.compliance}%","${100 - g.compliance}%","${g.violation}"`
      ),
      ``,
      `"Facility Safety Index Comparison:"`,
      `"Facility Name","Analyses Count","Average Safety Score","Confirmed Violations"`,
      ...siteComparisons.map(
        (s) => `"${s.site}",${s.analysesCount},"${s.avgSafety}%",${s.violations}`
      ),
    ];

    const blob = new Blob([headerLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `SafeGuard_Analytics_Audit_${selectedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const riskBadge =
    kpis.overallRiskScore >= 40
      ? { label: 'Critical Hazard', cls: 'bg-red-100 text-red-700' }
      : kpis.overallRiskScore >= 20
      ? { label: 'Moderate Hazard', cls: 'bg-amber-100 text-amber-700' }
      : { label: 'Controlled Risk', cls: 'bg-emerald-100 text-emerald-700' };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Controls Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 bg-white border border-slate-200 rounded-xl shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-teal-600" />
            Daily &amp; Longitudinal Workplace Safety Analytics
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Live aggregated cross-facility compliance intelligence, shift metrics, and audit reporting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/reports/summary/export/excel?${exportQuery}`}
            download={`SafeGuard_Analytics_${selectedDate}.xlsx`}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium shadow-xs transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </a>

          <a
            href={`/api/reports/summary/export/pdf?${exportQuery}`}
            download={`SafeGuard_Analytics_${selectedDate}.pdf`}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-medium shadow-xs transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </a>

          <button
            onClick={() => setShowReportModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium shadow-xs transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Audit Summary</span>
          </button>
        </div>
      </div>

      {/* Slicers Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white border border-slate-200 rounded-xl shadow-xs text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent border-none text-slate-700 font-medium focus:outline-none cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
            <Building2 className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={selectedSite}
              onChange={(e) => setSelectedSite(e.target.value)}
              className="bg-transparent border-none text-slate-700 font-medium focus:outline-none cursor-pointer"
            >
              <option value="All">All Facilities</option>
              <option value="Apex Construction Site B">Apex Construction Site B</option>
              <option value="Detroit Auto Works Plant 3">Detroit Auto Works Plant 3</option>
              <option value="Central Distribution Hub 1">Central Distribution Hub 1</option>
              <option value="Nova Chemical Synthesis Complex">Nova Chemical Complex</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
            <select
              value={selectedIndustry}
              onChange={(e) => setSelectedIndustry(e.target.value)}
              className="bg-transparent border-none text-slate-700 font-medium focus:outline-none cursor-pointer"
            >
              <option value="All">All Industry Sectors</option>
              <option value="Construction Sites">Construction Sites</option>
              <option value="Automobile Manufacturing">Automobile Manufacturing</option>
              <option value="Automobile Assembly Lines">Automobile Assembly Lines</option>
              <option value="Industrial Production Units">Industrial Production Units</option>
              <option value="Warehouses and Logistics Centers">Warehouses &amp; Logistics</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={loadAnalyticsData}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-teal-600' : ''}`} />
          <span>{loading ? 'Refreshing...' : 'Live Database Sync'}</span>
        </button>
      </div>

      {/* Aggregate KPI Cards (Connected to Real Database Summary) */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
          <p className="text-[11px] font-medium text-slate-500">Safety Score Average</p>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-2xl font-bold text-emerald-600">{kpis.overallSafetyScore}%</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-1">Weighted OSHA Formula</p>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
          <p className="text-[11px] font-medium text-slate-500">Aggregate Risk Index</p>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-2xl font-bold text-slate-900">{kpis.overallRiskScore}%</span>
          </div>
          <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded mt-1 ${riskBadge.cls}`}>
            {riskBadge.label}
          </span>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
          <p className="text-[11px] font-medium text-slate-500">Personnel Tracked</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{kpis.totalWorkersDetected}</p>
          <p className="text-[10px] text-slate-400 mt-1">{kpis.totalPPEDetections} Total PPE Checks</p>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs">
          <p className="text-[11px] font-medium text-slate-500">Confirmed Violations</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{kpis.confirmedViolations}</p>
          <p className="text-[10px] text-slate-400 mt-1">{kpis.highRiskIncidents} High / Critical Alerts</p>
        </div>

        <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs col-span-2 md:col-span-4 lg:col-span-1">
          <p className="text-[11px] font-medium text-slate-500">Surveillance Media</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{totalMediaCount}</p>
          <p className="text-[10px] text-slate-400 mt-1">
            {kpis.totalImagesAnalyzed} Images · {kpis.totalVideosAnalyzed} Videos
          </p>
        </div>
      </div>

      {/* Main Longitudinal Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Violation Density */}
        <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">7-Day Violation &amp; Inspection Density</h3>
            <p className="text-xs text-slate-500">Violation counts and analyzed uploads per day from SQLite</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends} barSize={24}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="day" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    color: '#0f172a',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="violations" fill="#ef4444" name="Violations Count" radius={[4, 4, 0, 0]} />
                <Bar dataKey="uploads" fill="#2563eb" name="Media Analyzed" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Historical Trend */}
        <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Historical Safety &amp; Risk Trajectory</h3>
            <p className="text-xs text-slate-500">Rolling compliance index across active surveillance cycles</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="day" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    color: '#0f172a',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="safetyScore" stroke="#0d9488" strokeWidth={2.5} name="Safety Score %" dot={{ r: 4 }} />
                <Line type="monotone" dataKey="riskScore" stroke="#ef4444" strokeWidth={2} name="Risk Score %" dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* PPE Category Compliance Table */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900 mb-1">
          Detailed PPE Gear Compliance Audit Table
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Equipment verification rates aggregated from YOLOv8 detections across{' '}
          {selectedSite === 'All' ? 'all facilities' : selectedSite}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Equipment Category</th>
                <th className="py-2.5 px-3">Compliance Rate</th>
                <th className="py-2.5 px-3">Non-Compliance Share</th>
                <th className="py-2.5 px-3">Primary Non-Compliance Reason</th>
                <th className="py-2.5 px-3">Hazard Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {gearBreakdown.map((item) => (
                <tr key={item.name} className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{item.name}</td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{item.compliance}%</span>
                      <div className="w-24 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-teal-600 h-1.5 rounded-full"
                          style={{ width: `${item.compliance}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{item.violationsCount}%</td>
                  <td className="py-2.5 px-3 text-red-600 font-medium">{item.violation}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        item.compliance >= 90
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.compliance >= 90 ? 'Compliant' : 'Requires Attention'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daily Audit Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Consolidated Daily Workplace Safety Audit Report
                </h3>
                <p className="text-xs text-slate-500">
                  Date: {selectedDate} · Filter: {selectedSite} · Standard OSHA Benchmark
                </p>
              </div>
              <button
                onClick={() => setShowReportModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs text-slate-700">
              <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                <div>
                  <p className="text-[10px] text-slate-500">Overall Safety Score</p>
                  <p className="text-xl font-bold text-emerald-600">{kpis.overallSafetyScore}%</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Surveillance Media</p>
                  <p className="text-xl font-bold text-slate-900">{totalMediaCount} Feeds</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Confirmed Violations</p>
                  <p className="text-xl font-bold text-red-600">{kpis.confirmedViolations} Events</p>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-1">Site Safety Comparison (Live Database):</h4>
                {siteComparisons.length === 0 ? (
                  <p className="text-slate-500">No facility analyses found for the current filter.</p>
                ) : (
                  <ul className="space-y-1 list-disc list-inside text-slate-600">
                    {siteComparisons.map((site) => (
                      <li key={site.site}>
                        <strong>{site.site}</strong>: {site.violations} violation(s) · Avg Safety{' '}
                        {site.avgSafety}% ({site.analysesCount} analyses)
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-1">Active Violation Summary:</h4>
                <p className="text-slate-600 bg-amber-50 p-3 rounded-lg border border-amber-200 text-[11px]">
                  {alerts.length > 0
                    ? `${alerts.filter((a) => a.status === 'Active').length} pending violation(s) out of ${alerts.length} total logged records. Prioritize high-severity PPE checks across active operational zones.`
                    : 'All monitored sites show zero recorded PPE violations for the current filter.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                onClick={handleDownloadDailyCSV}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-medium transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" />
                <span>Download CSV</span>
              </button>
              <a
                href={`/api/reports/summary/export/excel?${exportQuery}`}
                download={`SafeGuard_Consolidated_Audit_${selectedDate}.xlsx`}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Download Excel (.xlsx)</span>
              </a>
              <a
                href={`/api/reports/summary/export/pdf?${exportQuery}`}
                download={`SafeGuard_Consolidated_Audit_${selectedDate}.pdf`}
                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Official PDF</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
