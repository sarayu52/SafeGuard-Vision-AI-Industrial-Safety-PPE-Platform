import React, { useState, useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { UploadMedia } from './pages/UploadMedia';
import { Reports } from './pages/Reports';
import { Alerts } from './pages/Alerts';
import { ViolationMonitoring } from './pages/ViolationMonitoring';
import { DocumentIntelligence } from './pages/DocumentIntelligence';
import { AgenticWorkflows } from './pages/AgenticWorkflows';
import { AIChatbot } from './pages/AIChatbot';
import { SettingsHub, SettingsSubTab } from './pages/SettingsHub';
import { User } from './types';
import { api } from './services/api';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('safeguard_user');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    const defaultUser: User = {
      id: 'usr-admin-01',
      email: 'admin@safeguard.industrial',
      name: 'Chief Safety Officer (Admin)',
      role: 'admin',
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem('safeguard_user', JSON.stringify(defaultUser));
    if (!localStorage.getItem('safeguard_token')) {
      localStorage.setItem('safeguard_token', 'admin_token_demo');
    }
    return defaultUser;
  });

  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedInspectionReportId, setSelectedInspectionReportId] = useState<string | null>(null);
  const [selectedSite, setSelectedSite] = useState<string>('All');
  const [activeAlertCount, setActiveAlertCount] = useState<number>(0);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);

  const refreshAlertsCount = async () => {
    try {
      const res = await api.getAlerts();
      setActiveAlertCount(res.activeCount);
    } catch (err) {
      // quiet error handling
    }
  };

  // Poll alerts count periodically
  useEffect(() => {
    if (!currentUser) return;
    refreshAlertsCount();
    const interval = setInterval(refreshAlertsCount, 15000);
    return () => clearInterval(interval);
  }, [currentUser]);

  const handleLoginSuccess = (user: User, token: string) => {
    setCurrentUser(user);
    localStorage.setItem('safeguard_user', JSON.stringify(user));
    localStorage.setItem('safeguard_token', token);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch (e) {
      // ignore
    }
    setCurrentUser(null);
    localStorage.removeItem('safeguard_user');
    localStorage.removeItem('safeguard_token');
  };

  const handleNavigateToReport = (analysisId: string) => {
    setSelectedReportId(analysisId);
    setCurrentTab('report');
  };

  const handleNavigateToInspectionReport = (reportOrAnalysisId: string) => {
    setSelectedInspectionReportId(reportOrAnalysisId);
    setCurrentTab('documents');
  };

  const handleNavigateToUpload = (mode?: 'image' | 'video') => {
    if (mode === 'image') setCurrentTab('image_detection');
    else if (mode === 'video') setCurrentTab('video_detection');
    else setCurrentTab('upload');
  };

  // If not authenticated, render Login
  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  const isReportsView =
    currentTab === 'reports' ||
    currentTab === 'report' ||
    currentTab === 'gallery' ||
    currentTab === 'analytics';

  const reportsSubTab =
    currentTab === 'gallery'
      ? 'gallery'
      : currentTab === 'analytics'
      ? 'analytics'
      : 'inspection';

  const isSettingsView =
    currentTab === 'settings' ||
    currentTab === 'policy' ||
    currentTab === 'tracks' ||
    currentTab === 'users' ||
    currentTab === 'profile';

  const settingsSubTab: SettingsSubTab =
    currentTab === 'tracks'
      ? 'tracks'
      : currentTab === 'users'
      ? 'users'
      : currentTab === 'profile'
      ? 'profile'
      : 'policy';

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F4F6FA] font-sans text-slate-900 antialiased">
      {/* Left Dark Navy-Blue Enterprise Sidebar */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => {
          if ((tab === 'documents' || tab === 'document_intelligence') && !selectedInspectionReportId) {
            setSelectedInspectionReportId(null);
          }
          setCurrentTab(tab);
        }}
        activeAlertCount={activeAlertCount}
        userName={currentUser.name}
        userRole={currentUser.role}
        onLogout={handleLogout}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Header */}
        <Header
          currentTab={currentTab}
          selectedSite={selectedSite}
          onSelectSite={setSelectedSite}
          activeAlertCount={activeAlertCount}
          userName={currentUser.name}
          userRole={currentUser.role}
          onAnalyzeImage={() => handleNavigateToUpload('image')}
          onAnalyzeVideo={() => handleNavigateToUpload('video')}
          onOpenAlerts={() => setCurrentTab('alerts')}
          onOpenProfile={() => setCurrentTab('profile')}
          onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
        />

        {/* Scrollable Light-Gray Workspace */}
        <main className="flex-1 overflow-y-auto bg-[#F4F6FA] flex flex-col">
          <div className="flex-1">
            {currentTab === 'dashboard' && (
              <Dashboard
                userName={currentUser.name}
                userRole={currentUser.role}
                selectedSite={selectedSite}
                onNavigateToReport={handleNavigateToReport}
                onNavigateToUpload={handleNavigateToUpload}
                onNavigateToAlerts={() => setCurrentTab('alerts')}
                onNavigateToDocuments={() => setCurrentTab('documents')}
                onNavigateToReports={(subTab) => {
                  if (subTab === 'gallery') setCurrentTab('gallery');
                  else if (subTab === 'analytics') setCurrentTab('analytics');
                  else setCurrentTab('reports');
                }}
                onNavigateToChatbot={() => setCurrentTab('chatbot')}
              />
            )}

            {currentTab === 'image_detection' && (
              <UploadMedia
                key="mode-image"
                mediaMode="image"
                onAnalysisComplete={handleNavigateToReport}
                onNavigateToInspectionReport={handleNavigateToInspectionReport}
                onNavigateToKnowledgeAssistant={() => setCurrentTab('chatbot')}
                defaultSite={selectedSite}
              />
            )}

            {currentTab === 'video_detection' && (
              <UploadMedia
                key="mode-video"
                mediaMode="video"
                onAnalysisComplete={handleNavigateToReport}
                onNavigateToInspectionReport={handleNavigateToInspectionReport}
                onNavigateToKnowledgeAssistant={() => setCurrentTab('chatbot')}
                defaultSite={selectedSite}
              />
            )}

            {currentTab === 'upload' && (
              <UploadMedia
                key="mode-all"
                mediaMode="all"
                onAnalysisComplete={handleNavigateToReport}
                onNavigateToInspectionReport={handleNavigateToInspectionReport}
                onNavigateToKnowledgeAssistant={() => setCurrentTab('chatbot')}
                defaultSite={selectedSite}
              />
            )}

            {isReportsView && (
              <Reports
                selectedAnalysisId={selectedReportId}
                initialSubTab={reportsSubTab}
                defaultSite={selectedSite}
                onSelectAnalysis={handleNavigateToReport}
                onBackToDashboard={() => setCurrentTab('dashboard')}
                onNavigateToUpload={() => handleNavigateToUpload('image')}
                onNavigateToInspectionReport={handleNavigateToInspectionReport}
              />
            )}

            {(currentTab === 'documents' || currentTab === 'document_intelligence') && (
              <DocumentIntelligence
                initialReportId={selectedInspectionReportId}
                onNavigateToUpload={() => handleNavigateToUpload('image')}
                onNavigateToAnalysisReport={handleNavigateToReport}
              />
            )}

            {currentTab === 'chatbot' && (
              <AIChatbot
                onNavigateToReport={handleNavigateToReport}
                onOpenWorkflowTrace={() => setCurrentTab('agentic_workflows')}
                onNavigateToDocuments={() => setCurrentTab('documents')}
              />
            )}

            {currentTab === 'agentic_workflows' && (
              <AgenticWorkflows onNavigateToReport={handleNavigateToReport} />
            )}

            {currentTab === 'violation_monitoring' && (
              <ViolationMonitoring
                onNavigateToReport={handleNavigateToReport}
                defaultSite={selectedSite}
                onStatusUpdated={refreshAlertsCount}
              />
            )}

            {currentTab === 'alerts' && (
              <Alerts
                onNavigateToReport={handleNavigateToReport}
                defaultSite={selectedSite}
              />
            )}

            {isSettingsView && (
              <SettingsHub
                initialSubTab={settingsSubTab}
                userName={currentUser.name}
                userRole={currentUser.role}
                userEmail={currentUser.email}
                onLogout={handleLogout}
                onNavigateToReport={handleNavigateToReport}
              />
            )}
          </div>

          {/* Enterprise SafeGuard.AI Footer */}
          <footer className="mt-8 border-t border-slate-200/80 bg-white px-6 py-3.5 text-[11px] text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2 print:hidden">
            <div className="flex items-center gap-2 font-medium text-slate-700">
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              <span>
                <strong>SafeGuard.AI</strong> · Multimodal Workplace Safety Intelligence Platform
              </span>
            </div>
            <div className="text-slate-400 tracking-wide">
              Monitor • Detect • Analyze • Ensure Safety
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
