import React, { useState, useEffect } from 'react';
import {
  Bell,
  Building2,
  Menu,
  ShieldCheck,
  FileImage,
  FileVideo,
  Calendar,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { UserRole } from '../types';

interface HeaderProps {
  currentTab: string;
  selectedSite: string;
  onSelectSite: (site: string) => void;
  activeAlertCount: number;
  userName: string;
  userRole: UserRole;
  onAnalyzeImage: () => void;
  onAnalyzeVideo: () => void;
  onOpenAlerts: () => void;
  onOpenProfile: () => void;
  onOpenMobileMenu: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  selectedSite,
  onSelectSite,
  activeAlertCount,
  userName,
  userRole,
  onAnalyzeImage,
  onAnalyzeVideo,
  onOpenAlerts,
  onOpenProfile,
  onOpenMobileMenu,
}) => {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const currentDateStr = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const sectionLabels: Record<string, string> = {
    dashboard: 'Dashboard',
    image_detection: 'Image Detection',
    video_detection: 'Video Detection',
    upload: 'Media Analysis',
    documents: 'Document Management',
    document_intelligence: 'Document Management',
    chatbot: 'AI Chatbot',
    agentic_workflows: 'AI Chatbot',
    reports: 'Violation Reports',
    report: 'Inspection Report',
    violation_monitoring: 'Violation Monitoring',
    gallery: 'Image Gallery',
    analytics: 'Safety Analytics',
    alerts: 'Alerts Queue',
    settings: 'Settings',
    policy: 'Safety Policy Settings',
    users: 'User Management',
    tracks: 'Worker Tracking',
    profile: 'Account Profile',
  };

  const activeSection = sectionLabels[currentTab] || 'Dashboard';

  return (
    <header className="min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 z-20">
      {/* Left: Mobile Menu + Brand Title + Subtitle + Date */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden inline-flex items-center justify-center w-10 h-10 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <div className="hidden sm:flex items-center justify-center w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
                SafeGuard<span className="text-blue-600">.AI</span>
              </span>
              <span className="hidden lg:inline text-slate-300">/</span>
              <span className="hidden lg:inline text-xs font-semibold text-blue-700 truncate">
                {activeSection}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="hidden md:inline truncate">
                Multimodal Workplace Safety Intelligence Platform
              </span>
              <span className="hidden xl:inline text-slate-300">·</span>
              <span className="hidden xl:inline-flex items-center gap-1 font-mono tabular-figures text-slate-500 whitespace-nowrap">
                <Calendar className="w-3 h-3" />
                {currentDateStr}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Online Status, Site Selector, Admin Profile, Alerts, Analyze Image & Video */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Online / Offline Indicator */}
        <div
          className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${
            isOnline
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
          title={isOnline ? 'System Connected' : 'Connection Offline'}
        >
          {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span>{isOnline ? 'Online' : 'Offline'}</span>
        </div>

        {/* Site Selector */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <select
            value={selectedSite}
            onChange={(e) => onSelectSite(e.target.value)}
            aria-label="Selected industrial site"
            className="bg-transparent border-none text-slate-700 text-xs font-medium focus:outline-none cursor-pointer max-w-[155px]"
          >
            <option value="All">All Industrial Sites</option>
            <option value="Apex Construction Site B">Apex Construction Site B</option>
            <option value="Detroit Auto Works Plant 3">Detroit Auto Works Plant 3</option>
            <option value="Central Distribution Hub 1">Central Distribution Hub 1</option>
            <option value="Nova Chemical Synthesis Complex">Nova Chemical Complex</option>
          </select>
        </div>

        {/* Alerts Bell */}
        <button
          type="button"
          onClick={onOpenAlerts}
          className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80 transition-colors cursor-pointer shrink-0"
          title="View active safety alerts"
          aria-label="View active safety alerts"
        >
          <Bell className="w-4 h-4" />
          {activeAlertCount > 0 && (
            <span className="absolute -top-1 -right-1 flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-red-600 text-white font-mono tabular-figures text-[10px] font-bold ring-2 ring-white">
              {activeAlertCount}
            </span>
          )}
        </button>

        {/* Admin Profile Chip */}
        <button
          type="button"
          onClick={onOpenProfile}
          className="hidden lg:inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
          title="Account & Settings"
        >
          <div className="w-6 h-6 rounded-md bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">
            {userName ? userName.charAt(0).toUpperCase() : 'A'}
          </div>
          <div className="text-left leading-tight">
            <p className="text-[11px] font-semibold text-slate-800 max-w-[110px] truncate">
              {userName}
            </p>
            <p className="text-[10px] text-slate-500 capitalize">
              {userRole.replace('_', ' ')}
            </p>
          </div>
        </button>

        {/* Analyze Image Button */}
        <button
          type="button"
          onClick={onAnalyzeImage}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <FileImage className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Analyze Image</span>
          <span className="sm:hidden">Image</span>
        </button>

        {/* Analyze Video Button */}
        <button
          type="button"
          onClick={onAnalyzeVideo}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <FileVideo className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Analyze Video</span>
          <span className="sm:hidden">Video</span>
        </button>
      </div>
    </header>
  );
};
