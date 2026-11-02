import React, { useState } from 'react';
import { UploadCloud, Film, UserCheck } from 'lucide-react';
import { UploadMedia } from './UploadMedia';
import { MediaGallery } from './MediaGallery';
import { WorkerTrackAnalysis } from './WorkerTrackAnalysis';
import { useTheme } from '../context/ThemeContext';

interface MediaAndAnalysisProps {
  onSelectReport: (analysisId: string) => void;
  onNavigateToInspectionReport?: (analysisId: string) => void;
  onNavigateToKnowledgeAssistant?: () => void;
  defaultSite?: string;
  initialSubTab?: 'upload' | 'gallery' | 'tracks';
}

export const MediaAndAnalysis: React.FC<MediaAndAnalysisProps> = ({
  onSelectReport,
  onNavigateToInspectionReport,
  onNavigateToKnowledgeAssistant,
  defaultSite,
  initialSubTab = 'upload',
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeSubTab, setActiveSubTab] = useState<'upload' | 'gallery' | 'tracks'>(initialSubTab);

  return (
    <div className="space-y-4">
      {/* Sub-navigation bar */}
      <div
        className={`px-6 pt-4 border-b ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <h1 className="text-lg font-bold">Media &amp; Analysis</h1>
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Upload new surveillance media, inspect the media database, or track worker movements.
            </p>
          </div>

          <div
            className={`flex items-center gap-1 p-1 rounded-xl text-xs font-semibold ${
              isDark ? 'bg-slate-950 border border-slate-800' : 'bg-slate-100 border border-slate-200'
            }`}
          >
            <button
              onClick={() => setActiveSubTab('upload')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
                activeSubTab === 'upload'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload &amp; Analyze</span>
            </button>

            <button
              onClick={() => setActiveSubTab('gallery')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
                activeSubTab === 'gallery'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Media Gallery</span>
            </button>

            <button
              onClick={() => setActiveSubTab('tracks')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
                activeSubTab === 'tracks'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Worker Tracking</span>
            </button>
          </div>
        </div>
      </div>

      {/* Render selected view */}
      {activeSubTab === 'upload' && (
        <UploadMedia
          onAnalysisComplete={onSelectReport}
          onNavigateToInspectionReport={onNavigateToInspectionReport}
          onNavigateToKnowledgeAssistant={onNavigateToKnowledgeAssistant}
          defaultSite={defaultSite}
        />
      )}

      {activeSubTab === 'gallery' && (
        <MediaGallery
          onSelectReport={onSelectReport}
          onNavigateToUpload={() => setActiveSubTab('upload')}
          defaultSite={defaultSite}
        />
      )}

      {activeSubTab === 'tracks' && (
        <WorkerTrackAnalysis onNavigateToReport={onSelectReport} />
      )}
    </div>
  );
};
