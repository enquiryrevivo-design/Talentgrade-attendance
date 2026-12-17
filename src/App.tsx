/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './components/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { LoginView } from './views/LoginView';
import { DashboardView } from './views/DashboardView';
import { AttendanceView } from './views/AttendanceView';
import { LeavesView } from './views/LeavesView';
import { EmployeesView } from './views/EmployeesView';
import { PayrollView } from './views/PayrollView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { CelebrationsView } from './views/CelebrationsView';
import { ExpensesView } from './views/ExpensesView';
import { AssetsView } from './views/AssetsView';
import { LifecycleView } from './views/LifecycleView';
import { SurveysView } from './views/SurveysView';
import { PromotionsView } from './views/PromotionsView';
import { AnnouncementsView } from './views/AnnouncementsView';
import { TeamAvailabilityView } from './views/TeamAvailabilityView';
import { MyNotesView } from './views/MyNotesView';
import { TeamConnectView } from './views/TeamConnectView';
import { AvailabilityProvider } from './context/AvailabilityContext';
import { CelebrationProvider } from './context/CelebrationContext';
import { HrNotificationProvider } from './context/HrNotificationContext';
import { WaterReminderProvider } from './context/WaterReminderContext';
import { CelebrationWishModal } from './components/CelebrationWishModal';
import { WaterReminderPopup } from './components/WaterReminderPopup';
import { ensureDailyAttendancePhotoCleanup } from './lib/attendanceRetentionService';
import { AppPage } from './types/hr';

const VALID_PAGES = new Set<AppPage>([
  'dashboard',
  'attendance',
  'availability',
  'leaves',
  'expenses',
  'assets',
  'lifecycle',
  'surveys',
  'promotions',
  'announcements',
  'employees',
  'payroll',
  'celebrations',
  'notes',
  'reports',
  'settings',
  'team-connect',
]);

function resolveInitialPage(): AppPage {
  if (typeof window === 'undefined') return 'dashboard';
  const param = new URLSearchParams(window.location.search).get('page') as AppPage | null;
  if (param && VALID_PAGES.has(param)) {
    return param;
  }
  return 'dashboard';
}

function WorkspaceSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading TalentGrade workspace"
      className="min-h-screen bg-zinc-100 dark:bg-zinc-950 flex flex-col lg:flex-row"
    >
      <div className="fixed top-0 inset-x-0 h-[2px] tg-gradient-accent z-40" />

      {/* Desktop Sidebar Skeleton */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 p-5 gap-6">
        <div className="flex items-center gap-2.5 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="w-8 h-8 rounded-lg tg-shimmer shrink-0" />
          <div className="h-4 w-28 rounded-md tg-shimmer" />
        </div>
        <div className="space-y-2 flex-1">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-10 rounded-xl tg-shimmer" />
          ))}
        </div>
        <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full tg-shimmer shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-28 rounded tg-shimmer" />
              <div className="h-3 w-20 rounded tg-shimmer" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="h-9 rounded-lg tg-shimmer" />
            <div className="h-9 rounded-lg tg-shimmer" />
          </div>
        </div>
      </aside>

      {/* Main Content Skeleton */}
      <main className="flex-1 lg:pl-64 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto w-full space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-3 w-52 rounded tg-shimmer" />
            <div className="h-7 w-64 rounded-lg tg-shimmer" />
          </div>
          <div className="hidden sm:block h-4 w-44 rounded tg-shimmer" />
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-3 flex-1">
              <div className="h-3.5 w-44 rounded tg-shimmer" />
              <div className="grid grid-cols-3 gap-4 max-w-md">
                <div className="h-10 rounded-lg tg-shimmer" />
                <div className="h-10 rounded-lg tg-shimmer" />
                <div className="h-10 rounded-lg tg-shimmer" />
              </div>
            </div>
            <div className="flex gap-3">
              <div className="h-12 w-36 rounded-xl tg-shimmer" />
              <div className="h-12 w-32 rounded-xl tg-shimmer" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-2"
            >
              <div className="h-3 w-20 rounded tg-shimmer" />
              <div className="h-7 w-14 rounded tg-shimmer" />
            </div>
          ))}
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-4 w-48 rounded tg-shimmer" />
            <div className="h-8 w-40 rounded-xl tg-shimmer" />
          </div>
          <div className="h-52 rounded-xl tg-shimmer" />
        </div>
      </main>
    </div>
  );
}

function AppRouter() {
  const { employee, loading } = useAuth();
  const [activePage, setActivePage] = useState<AppPage>(() => resolveInitialPage());

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'NAVIGATE_ATTENDANCE') {
        setActivePage('attendance');
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  useEffect(() => {
    if (employee?.role === 'super_admin') {
      void ensureDailyAttendancePhotoCleanup();
    }
  }, [employee?.role, employee?.uid]);

  if (loading) {
    return <WorkspaceSkeleton />;
  }

  if (!employee) {
    return <LoginView />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardView onNavigate={setActivePage} />;
      case 'attendance':
        return <AttendanceView onNavigate={setActivePage} />;
      case 'availability':
        return <TeamAvailabilityView />;
      case 'leaves':
        return <LeavesView />;
      case 'expenses':
        return <ExpensesView />;
      case 'assets':
        return <AssetsView />;
      case 'lifecycle':
        return <LifecycleView />;
      case 'surveys':
        return <SurveysView />;
      case 'promotions':
        return employee.role === 'employee' ? <DashboardView onNavigate={setActivePage} /> : <PromotionsView />;
      case 'announcements':
        return <AnnouncementsView />;
      case 'employees':
        return employee.role === 'employee' ? <DashboardView onNavigate={setActivePage} /> : <EmployeesView />;
      case 'payroll':
        return <PayrollView />;
      case 'celebrations':
        return <CelebrationsView />;
      case 'notes':
        return <MyNotesView />;
      case 'reports':
        return employee.role === 'employee' ? <DashboardView onNavigate={setActivePage} /> : <ReportsView />;
      case 'settings':
        return <SettingsView />;
      case 'team-connect':
        return <TeamConnectView />;
      default:
        return <DashboardView onNavigate={setActivePage} />;
    }
  };

  return (
    <>
      <CelebrationWishModal />
      <WaterReminderPopup />
      <AppShell activePage={activePage} onNavigate={setActivePage}>
        {renderPage()}
      </AppShell>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AvailabilityProvider>
              <CelebrationProvider>
                <HrNotificationProvider>
                  <WaterReminderProvider>
                    <AppRouter />
                  </WaterReminderProvider>
                </HrNotificationProvider>
              </CelebrationProvider>
            </AvailabilityProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
