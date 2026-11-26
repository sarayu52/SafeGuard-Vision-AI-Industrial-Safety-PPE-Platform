import React from 'react';
import {
  LayoutDashboard,
  FileImage,
  FileVideo,
  FolderOpen,
  MessageSquareText,
  FileBarChart,
  Bell,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  X,
} from 'lucide-react';
import { UserRole } from '../types';

interface SidebarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  activeAlertCount: number;
  userName: string;
  userRole: UserRole;
  onLogout: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  matchTabs?: string[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  activeAlertCount,
  userName,
  userRole,
  onLogout,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}) => {
  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'image_detection', label: 'Image Detection', icon: FileImage },
    { id: 'video_detection', label: 'Video Detection', icon: FileVideo },
    {
      id: 'documents',
      label: 'Document Management',
      icon: FolderOpen,
      matchTabs: ['documents', 'document_intelligence'],
    },
    {
      id: 'chatbot',
      label: 'AI Chatbot',
      icon: MessageSquareText,
      matchTabs: ['chatbot', 'agentic_workflows'],
    },
    {
      id: 'reports',
      label: 'Violation Reports',
      icon: FileBarChart,
      matchTabs: ['reports', 'report', 'gallery', 'analytics'],
    },
    {
      id: 'violation_monitoring',
      label: 'Violation Monitoring',
      icon: ShieldAlert,
      badge: activeAlertCount,
    },
    {
      id: 'alerts',
      label: 'Alerts Queue',
      icon: Bell,
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: Settings,
      matchTabs: ['settings', 'policy', 'users', 'tracks', 'profile'],
    },
  ];

  const handleSelect = (id: string) => {
    onSelectTab(id);
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/25 backdrop-blur-xs z-40 md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary Navigation"
        className={`fixed inset-y-0 left-0 z-50 md:static flex flex-col justify-between bg-white border-r border-slate-200 text-slate-700 transition-all duration-300 select-none ${
          isMobileOpen ? 'translate-x-0 w-72 shadow-xl' : '-translate-x-full md:translate-x-0'
        } ${isCollapsed ? 'md:w-20' : 'md:w-64'}`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* SafeGuard.AI Light Minimalist Brand Header */}
          <div className="h-16 flex items-center px-4 border-b border-slate-100 justify-between shrink-0">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              {(!isCollapsed || isMobileOpen) && (
                <div className="min-w-0">
                  <div className="text-sm font-bold tracking-tight text-slate-900 flex items-center truncate">
                    SafeGuard<span className="text-blue-600">.AI</span>
                  </div>
                  <p className="text-[10px] text-slate-500 truncate">
                    Workplace Safety Intelligence
                  </p>
                </div>
              )}
            </div>

            {/* Desktop Collapse Button */}
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Toggle sidebar collapse"
              className="hidden md:flex p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            >
              {isCollapsed ? (
                <ChevronRight className="w-4 h-4" />
              ) : (
                <ChevronLeft className="w-4 h-4" />
              )}
            </button>

            {/* Mobile Close Drawer */}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="md:hidden p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {(!isCollapsed || isMobileOpen) && (
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Platform Modules
              </p>
            )}

            {navItems.map((item) => {
              const isActive = item.matchTabs
                ? item.matchTabs.includes(currentTab)
                : currentTab === item.id;
              const Icon = item.icon;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  title={isCollapsed ? item.label : undefined}
                  className={`relative w-full min-h-[42px] flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-150 cursor-pointer group ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 border border-blue-200/80 font-semibold shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                      isActive ? 'text-blue-600' : 'text-slate-400 group-hover:text-slate-700'
                    }`}
                  />
                  {(!isCollapsed || isMobileOpen) && (
                    <span className="truncate whitespace-nowrap">{item.label}</span>
                  )}
                  {(!isCollapsed || isMobileOpen) &&
                    item.badge !== undefined &&
                    item.badge > 0 && (
                      <span className="ml-auto px-1.5 py-0.5 rounded-md bg-red-50 border border-red-200 font-mono tabular-figures text-[11px] font-bold text-red-600">
                        {item.badge}
                      </span>
                    )}
                  {isCollapsed &&
                    !isMobileOpen &&
                    item.badge !== undefined &&
                    item.badge > 0 && (
                      <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-500" />
                    )}
                </button>
              );
            })}
          </nav>

          {/* Subtle Tagline Box */}
          {(!isCollapsed || isMobileOpen) && (
            <div className="px-3 py-2 mx-3 mb-2 rounded-xl bg-slate-50 border border-slate-200/70 text-[10px] text-slate-500 text-center tracking-wide">
              Monitor • Detect • Analyze • Ensure Safety
            </div>
          )}
        </div>

        {/* Light User Profile & Logout Footer */}
        <div className="p-3 border-t border-slate-100 shrink-0 space-y-2 bg-slate-50/40">
          <div className="flex items-center gap-3 px-2.5 py-2 rounded-xl bg-white border border-slate-200/80">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 text-xs font-bold shrink-0">
              {userName ? userName.charAt(0).toUpperCase() : 'A'}
            </div>
            {(!isCollapsed || isMobileOpen) && (
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {userName || 'Safety Admin'}
                </p>
                <p className="text-[11px] text-slate-500 capitalize truncate">
                  {userRole.replace('_', ' ')}
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="Logout"
            aria-label="Logout"
            className="w-full min-h-[38px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-slate-600 hover:text-red-600 text-xs font-semibold transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {(!isCollapsed || isMobileOpen) && <span>Logout</span>}
          </button>
        </div>
      </aside>
    </>
  );
};
