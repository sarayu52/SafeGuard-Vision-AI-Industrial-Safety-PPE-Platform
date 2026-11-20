import React, { useState, useEffect } from 'react';
import { FileBarChart, Film, TrendingUp } from 'lucide-react';
import { IndividualReport } from './IndividualReport';
import { MediaGallery } from './MediaGallery';
import { Analytics } from './Analytics';

export type ReportsSubTab = 'inspection' | 'gallery' | 'analytics';

interface ReportsProps {
  selectedAnalysisId: string | null;
  initialSubTab?: ReportsSubTab;
  defaultSite: string;
  onSelectAnalysis: (analysisId: string) => void;
  onBackToDashboard: () => void;
  onNavigateToUpload: () => void;
  onNavigateToInspectionReport?: (analysisId: string) => void;
}

export const Reports: React.FC<ReportsProps> = ({
  selectedAnalysisId,
  initialSubTab = 'inspection',
  defaultSite,
  onSelectAnalysis,
  onBackToDashboard,
  onNavigateToUpload,
  onNavigateToInspectionReport,
}) => {
  const [subTab, setSubTab] = useState<ReportsSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const handlePickFromGallery = (analysisId: string) => {
    onSelectAnalysis(analysisId);
    setSubTab('inspection');
  };

  return (
    <div className="min-h-full flex flex-col">
      {/* Sub-navigation Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Safety Reports &amp; Evidence Archive
            </h2>
            <p className="text-xs text-slate-500">
              Inspect individual YOLOv8 compliance audits, media records, and historical safety metrics
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Report views"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs font-medium self-start sm:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'inspection'}
              onClick={() => setSubTab('inspection')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'inspection'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileBarChart className="w-3.5 h-3.5 text-teal-600" />
              <span>Inspection Report</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'gallery'}
              onClick={() => setSubTab('gallery')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'gallery'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Film className="w-3.5 h-3.5 text-indigo-600" />
              <span>Media Archive</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'analytics'}
              onClick={() => setSubTab('analytics')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'analytics'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>Historical Analytics</span>
            </button>
          </div>
        </div>
      </div>

      {/* Active Sub-View */}
      <div className="flex-1">
        {subTab === 'inspection' && (
          <IndividualReport
            analysisId={selectedAnalysisId}
            onBackToDashboard={onBackToDashboard}
            onBackToGallery={() => setSubTab('gallery')}
            onNavigateToInspectionReport={onNavigateToInspectionReport}
          />
        )}

        {subTab === 'gallery' && (
          <MediaGallery
            onSelectReport={handlePickFromGallery}
            onNavigateToUpload={onNavigateToUpload}
            defaultSite={defaultSite}
          />
        )}

        {subTab === 'analytics' && <Analytics defaultSite={defaultSite} />}
      </div>
    </div>
  );
};
