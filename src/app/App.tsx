import React, { lazy, Suspense } from 'react';
import { AppProvider, useApp } from './AppContext';
import { AppLayout } from '../layouts/AppLayout';
import { OnboardingWizard } from '../features/profile/OnboardingWizard';
import { OverviewPage } from '../features/dashboard/OverviewPage';
import { AssessmentRunner } from '../features/assessment/AssessmentRunner';

const AssessmentHubPage = lazy(() =>
  import('../features/assessment/AssessmentHubPage').then((m) => ({
    default: m.AssessmentHubPage,
  }))
);
const TrainingPage = lazy(() =>
  import('../features/training/TrainingPage').then((m) => ({
    default: m.TrainingPage,
  }))
);
const PerformancePage = lazy(() =>
  import('../features/performance/PerformancePage').then((m) => ({
    default: m.PerformancePage,
  }))
);
const ReportsPage = lazy(() =>
  import('../features/reports/ReportsPage').then((m) => ({
    default: m.ReportsPage,
  }))
);
const PlayerProfilePage = lazy(() =>
  import('../features/profile/PlayerProfilePage').then((m) => ({
    default: m.PlayerProfilePage,
  }))
);
const SettingsPage = lazy(() =>
  import('../features/settings/SettingsPage').then((m) => ({
    default: m.SettingsPage,
  }))
);
const Range3DPage = lazy(() =>
  import('../features/range3d/Range3DPage').then((m) => ({
    default: m.Range3DPage,
  }))
);
const HelpPage = lazy(() =>
  import('../features/help/HelpPage').then((m) => ({
    default: m.HelpPage,
  }))
);
const GetDesktopAppPage = lazy(() =>
  import('../features/demo/GetDesktopAppPage').then((m) => ({
    default: m.GetDesktopAppPage,
  }))
);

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
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center text-xs text-[#9299A8]">
              Loading module...
            </div>
          }
        >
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
        </Suspense>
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
