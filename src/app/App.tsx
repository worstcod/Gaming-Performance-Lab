import React from 'react';
import { AppProvider, useApp } from './AppContext';
import { AppLayout } from '../layouts/AppLayout';
import { OnboardingWizard } from '../features/profile/OnboardingWizard';
import { OverviewPage } from '../features/dashboard/OverviewPage';
import { AssessmentHubPage } from '../features/assessment/AssessmentHubPage';
import { AssessmentRunner } from '../features/assessment/AssessmentRunner';
import { TrainingPage } from '../features/training/TrainingPage';
import { PerformancePage } from '../features/performance/PerformancePage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { PlayerProfilePage } from '../features/profile/PlayerProfilePage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { Range3DPage } from '../features/range3d/Range3DPage';
import { HelpPage } from '../features/help/HelpPage';
import { GetDesktopAppPage } from '../features/demo/GetDesktopAppPage';

const AppShell: React.FC = () => {
  const { loading, error, activeNav, activeRunner, showOnboarding } = useApp();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0B0D12] text-sm text-[#9299A8]">
        Initializing Gaming Performance Lab local database...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[#0B0D12] p-6 text-center">
        <div className="max-w-md rounded-xl border border-[#F16B72]/40 bg-[#171B24] p-6">
          <h1 className="text-lg font-semibold text-[#F16B72]">Startup Error</h1>
          <p className="mt-2 text-xs text-[#9299A8]">{error}</p>
        </div>
      </div>
    );
  }

  if (showOnboarding) {
    return <OnboardingWizard />;
  }

  return (
    <>
      <AppLayout>
        {activeNav === 'overview' && <OverviewPage />}
        {activeNav === 'assessment' && <AssessmentHubPage />}
        {activeNav === 'range3d' && <Range3DPage />}
        {activeNav === 'training' && <TrainingPage />}
        {activeNav === 'performance' && <PerformancePage />}
        {activeNav === 'reports' && <ReportsPage />}
        {activeNav === 'profile' && <PlayerProfilePage />}
        {activeNav === 'help' && <HelpPage />}
        {activeNav === 'download' && <GetDesktopAppPage />}
        {activeNav === 'settings' && <SettingsPage />}
      </AppLayout>
      {activeRunner && <AssessmentRunner />}
    </>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <AppShell />
  </AppProvider>
);

export default App;
