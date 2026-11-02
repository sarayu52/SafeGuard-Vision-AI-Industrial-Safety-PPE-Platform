import React, { useState } from 'react';
import { Sun, Moon, Sliders, Users, User, ShieldCheck } from 'lucide-react';
import { PolicySettings } from './PolicySettings';
import { UserManagement } from './UserManagement';
import { ProfileSettings } from './ProfileSettings';
import { useTheme } from '../context/ThemeContext';
import { UserRole } from '../types';

interface SettingsProps {
  userName: string;
  userRole: UserRole;
  userEmail: string;
  onLogout: () => void;
  initialTab?: 'appearance' | 'policy' | 'users' | 'profile';
}

export const Settings: React.FC<SettingsProps> = ({
  userName,
  userRole,
  userEmail,
  onLogout,
  initialTab = 'appearance',
}) => {
  const { theme, toggleTheme, setTheme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'appearance' | 'policy' | 'users' | 'profile'>(initialTab);

  return (
    <div className={`p-6 max-w-7xl mx-auto space-y-6 ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
      {/* Header */}
      <div
        className={`p-6 rounded-2xl border transition-colors shadow-xs ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <h1 className="text-xl font-bold tracking-tight">System Settings &amp; Configuration</h1>
        <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          Manage display preferences, OSHA safety policies, PPE detection weights, and administrative access.
        </p>

        {/* Sub-tab navigation */}
        <div className="flex flex-wrap gap-2 mt-5 pt-4 border-t border-slate-700/40">
          <button
            onClick={() => setActiveTab('appearance')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'appearance'
                ? 'bg-teal-600 text-white shadow-xs'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {isDark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>Display &amp; Theme</span>
          </button>

          <button
            onClick={() => setActiveTab('policy')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'policy'
                ? 'bg-teal-600 text-white shadow-xs'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Safety Policy &amp; PPE Thresholds</span>
          </button>

          {userRole === 'admin' && (
            <button
              onClick={() => setActiveTab('users')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                activeTab === 'users'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>User &amp; Role Management</span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('profile')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              activeTab === 'profile'
                ? 'bg-teal-600 text-white shadow-xs'
                : isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Safety Officer Profile</span>
          </button>
        </div>
      </div>

      {/* ==================== TAB: APPEARANCE (THEME SWITCH) ==================== */}
      {activeTab === 'appearance' && (
        <div
          className={`p-6 rounded-2xl border space-y-6 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
          }`}
        >
          <div>
            <h2 className="text-base font-bold">Theme &amp; Visual Appearance</h2>
            <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Choose your preferred visual mode. SafeGuard Vision remembers your selection across browser sessions.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
            {/* Dark Mode Card */}
            <div
              onClick={() => setTheme('dark')}
              className={`p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                theme === 'dark'
                  ? 'border-teal-500 bg-slate-950 shadow-md ring-1 ring-teal-500/50'
                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="p-2 rounded-xl bg-slate-800 text-teal-400">
                    <Moon className="w-5 h-5" />
                  </div>
                  {theme === 'dark' && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-500/20 text-teal-300 border border-teal-500/40">
                      Active Theme
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Dark Mode (Industrial Default)</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Deep charcoal backgrounds designed for 24/7 industrial control room monitoring with reduced eye strain.
                  </p>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800 flex items-center gap-1.5 text-xs text-teal-400 font-semibold">
                <span>Select Dark Theme</span>
              </div>
            </div>

            {/* Light Mode Card */}
            <div
              onClick={() => setTheme('light')}
              className={`p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                theme === 'light'
                  ? 'border-teal-600 bg-white shadow-md ring-1 ring-teal-600/50'
                  : 'border-slate-300 bg-slate-50 hover:border-slate-400'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="p-2 rounded-xl bg-amber-100 text-amber-600">
                    <Sun className="w-5 h-5" />
                  </div>
                  {theme === 'light' && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-100 text-teal-800 border border-teal-300">
                      Active Theme
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Light Mode (High Contrast)</h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Crisp white background with high readability for daytime office environments and presentation audits.
                  </p>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200 flex items-center gap-1.5 text-xs text-teal-600 font-semibold">
                <span>Select Light Theme</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB: POLICY SETTINGS ==================== */}
      {activeTab === 'policy' && <PolicySettings />}

      {/* ==================== TAB: USER MANAGEMENT ==================== */}
      {activeTab === 'users' && <UserManagement />}

      {/* ==================== TAB: PROFILE ==================== */}
      {activeTab === 'profile' && (
        <ProfileSettings
          userName={userName}
          userRole={userRole}
          userEmail={userEmail}
          onLogout={onLogout}
        />
      )}
    </div>
  );
};
