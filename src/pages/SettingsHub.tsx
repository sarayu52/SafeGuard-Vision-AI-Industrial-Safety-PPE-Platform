import React, { useState, useEffect } from 'react';
import {
  Sliders,
  UserCheck,
  GitBranch,
  Users,
  User as UserIcon,
} from 'lucide-react';
import { PolicySettings } from './PolicySettings';
import { WorkerTrackAnalysis } from './WorkerTrackAnalysis';
import { AgenticWorkflows } from './AgenticWorkflows';
import { UserManagement } from './UserManagement';
import { ProfileSettings } from './ProfileSettings';
import { UserRole } from '../types';

export type SettingsSubTab = 'policy' | 'tracks' | 'workflows' | 'users' | 'profile';

interface SettingsHubProps {
  initialSubTab?: SettingsSubTab;
  userName: string;
  userRole: UserRole;
  userEmail: string;
  onLogout: () => void;
  onNavigateToReport: (analysisId: string) => void;
}

export const SettingsHub: React.FC<SettingsHubProps> = ({
  initialSubTab = 'policy',
  userName,
  userRole,
  userEmail,
  onLogout,
  onNavigateToReport,
}) => {
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const tabs: Array<{
    id: SettingsSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    adminOnly?: boolean;
  }> = [
    { id: 'policy', label: 'Safety Policy & Model', icon: Sliders },
    { id: 'tracks', label: 'Worker Tracking', icon: UserCheck },
    { id: 'workflows', label: 'LangGraph Studio', icon: GitBranch },
    { id: 'users', label: 'User Management', icon: Users, adminOnly: true },
    { id: 'profile', label: 'Account Profile', icon: UserIcon },
  ];

  const visibleTabs = tabs.filter((t) => !t.adminOnly || userRole === 'admin');

  return (
    <div className="min-h-full flex flex-col">
      {/* Sub-navigation Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              SafeGuard.AI Platform Settings &amp; Administration
            </h2>
            <p className="text-xs text-slate-500">
              Configure PPE scoring weights, track worker compliance history, inspect LangGraph nodes, and manage accounts
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Settings sections"
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-medium self-start lg:self-auto"
          >
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-blue-700 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex-1">
        {subTab === 'policy' && <PolicySettings />}
        {subTab === 'tracks' && <WorkerTrackAnalysis onNavigateToReport={onNavigateToReport} />}
        {subTab === 'workflows' && <AgenticWorkflows onNavigateToReport={onNavigateToReport} />}
        {subTab === 'users' && userRole === 'admin' && <UserManagement />}
        {subTab === 'profile' && (
          <ProfileSettings
            userName={userName}
            userRole={userRole}
            userEmail={userEmail}
            onLogout={onLogout}
          />
        )}
      </div>
    </div>
  );
};
