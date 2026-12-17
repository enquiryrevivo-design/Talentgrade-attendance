import React, { useState } from 'react';
import {
  LayoutDashboard,
  Clock,
  CalendarDays,
  Users,
  Receipt,
  BarChart3,
  Settings,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Cake,
  Wallet,
  Laptop,
  ClipboardCheck,
  MessageSquareHeart,
  Award,
  Megaphone,
  Activity,
  StickyNote,
  MessagesSquare,
} from 'lucide-react';
import { AppPage, normalizeCompanyId, resolveCompanyProfile, UserRole } from '../types/hr';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useHrNotifications } from '../context/HrNotificationContext';
import { useAvailability } from '../context/AvailabilityContext';
import { TalentGradeLogo } from './TalentGradeLogo';
import { CompanyBadge } from './CompanyBadge';
import { NotificationBell } from './NotificationBell';
import { PWAInstallButton } from './PWAInstallButton';
import { AvailabilityBadge } from './AvailabilityBadge';
import { StatusSelectorPopover } from './StatusSelectorPopover';
import { SupportChatWidget } from './SupportChatWidget';

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'team-connect', label: 'Team Connect', icon: MessagesSquare, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'attendance', label: 'Attendance', icon: Clock, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'availability', label: 'Team Availability', icon: Activity, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'leaves', label: 'Leaves', icon: CalendarDays, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'employees', label: 'Employees', icon: Users, roles: ['super_admin', 'team_leader'] },
  { id: 'expenses', label: 'Expenses', icon: Wallet, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'assets', label: 'Assets', icon: Laptop, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'lifecycle', label: 'Lifecycle', icon: ClipboardCheck, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'surveys', label: 'Surveys', icon: MessageSquareHeart, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'promotions', label: 'Promotions', icon: Award, roles: ['super_admin', 'team_leader'] },
  { id: 'payroll', label: 'Payroll', icon: Receipt, roles: ['super_admin', 'employee', 'team_leader'] },
  { id: 'announcements', label: 'Announcements', icon: Megaphone, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'celebrations', label: 'Celebrations', icon: Cake, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'notes', label: 'My Notes', icon: StickyNote, roles: ['super_admin', 'team_leader', 'employee'] },
  { id: 'reports', label: 'Reports', icon: BarChart3, roles: ['super_admin', 'team_leader'] },
  { id: 'settings', label: 'Settings', icon: Settings, roles: ['super_admin', 'team_leader', 'employee'] },
];

interface AppShellProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  children: React.ReactNode;
}

export function AppShell({ activePage, onNavigate, children }: AppShellProps) {
  const { employee, settings, companyLogoUrl, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { canReviewRegularizations, pendingRegularizationCount } = useHrNotifications();
  const { myResolved } = useAvailability();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!employee) return null;

  const canManageAssets =
    employee.role === 'super_admin' ||
    (employee.role === 'team_leader' && Boolean(settings?.teamLeaderPermissions?.canManageAssets));

  const allowedNav = NAV_ITEMS.filter((item) => {
    if (item.id === 'payroll' && employee.role === 'team_leader' && !settings?.teamLeaderPermissions?.canViewSalary) {
      return true;
    }
    return item.roles.includes(employee.role);
  }).map((item) => {
    if (item.id === 'assets' && !canManageAssets) {
      return { ...item, label: 'My Assets' };
    }
    if (item.id === 'payroll' && employee.role !== 'super_admin') {
      return { ...item, label: 'Payslips' };
    }
    if (item.id === 'settings' && employee.role !== 'super_admin') {
      return { ...item, label: 'Preferences' };
    }
    return item;
  });

  const mobilePrimaryTabs = allowedNav.slice(0, 4);
  const mobileOverflowTabs = allowedNav.slice(4);
  const currentTitle = allowedNav.find((n) => n.id === activePage)?.label || 'Dashboard';

  const roleLabel =
    employee.role === 'super_admin'
      ? 'Super Admin'
      : employee.role === 'team_leader'
      ? 'Team Leader'
      : 'Employee';

  const activeBrandId =
    employee.role === 'super_admin' ? 'talentgrade' : normalizeCompanyId(employee.companyId);
  const resolvedBrand = resolveCompanyProfile(activeBrandId, settings);
  const companyName = resolvedBrand.shortName;

  return (
    <div className="min-h-screen overflow-x-clip bg-zinc-100 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-100 flex flex-col lg:flex-row">
      {/* Subtle Top Corporate Accent Hairline */}
      <div className="fixed top-0 inset-x-0 h-[2px] tg-gradient-accent z-40 pointer-events-none" />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 z-30">
        <div className="px-5 py-5 border-b border-zinc-200 dark:border-zinc-800">
          <TalentGradeLogo
            logoUrl={companyLogoUrl}
            companyId={activeBrandId}
            companyName={companyName}
          />
        </div>

        <nav className="tg-sidebar-scroll flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {allowedNav.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`group w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-all duration-150 ${
                  active
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-black shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-950 dark:hover:text-zinc-100 hover:translate-x-0.5'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                    active ? 'text-[#B5121B] dark:text-[#B5121B]' : ''
                  }`}
                />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'attendance' && canReviewRegularizations && pendingRegularizationCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#B5121B] text-white text-[10px] font-bold font-mono tabular-nums inline-flex items-center justify-center">
                    {pendingRegularizationCount > 99 ? '99+' : pendingRegularizationCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex items-center gap-3 px-1">
            <div className="relative shrink-0">
              <div className="w-9 h-9 rounded-full bg-black text-white dark:bg-zinc-800 dark:text-zinc-100 flex items-center justify-center text-xs font-semibold">
                {employee.fullName
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase()}
              </div>
              <span className="absolute -bottom-0.5 -right-0.5">
                <AvailabilityBadge resolved={myResolved} dotOnly size="xs" />
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium text-zinc-950 dark:text-zinc-100 truncate">{employee.fullName}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {employee.employeeCode} · {roleLabel}
              </div>
              <div className="mt-1">
                <CompanyBadge companyId={employee.companyId} />
              </div>
            </div>
          </div>

          {/* Profile Menu Personal Availability Selector */}
          <StatusSelectorPopover variant="menu" dropdownDirection="up" align="left" />

          <PWAInstallButton compact />

          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="flex-1 min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>
            <button
              onClick={logout}
              className="flex-1 min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-red-50 hover:text-[#B5121B] dark:hover:bg-red-950/40 dark:hover:text-red-300"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Sticky Header (52px + safe area) */}
      <header className="lg:hidden sticky top-0 z-30 min-h-[calc(3.25rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <TalentGradeLogo
            logoUrl={companyLogoUrl}
            companyId={activeBrandId}
            companyName={companyName}
            compact
          />
          <span className="font-display font-semibold text-sm truncate">{currentTitle}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <NotificationBell onNavigate={onNavigate} align="right" />
          <button
            onClick={toggleTheme}
            aria-label="Toggle dark mode"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 lg:pl-64 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-8">
        <div className="hidden lg:flex items-center justify-between max-w-7xl mx-auto px-8 pt-5 pb-1">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span>{resolvedBrand.legalName}</span>
            <span>·</span>
            <span className="font-medium text-zinc-900 dark:text-zinc-100">{currentTitle}</span>
            <CompanyBadge companyId={employee.companyId} />
          </div>
          <div className="flex items-center gap-2.5">
            <StatusSelectorPopover variant="compact" dropdownDirection="down" align="right" />
            <NotificationBell onNavigate={onNavigate} align="right" />
          </div>
        </div>
        <div key={activePage} className="tg-page-enter max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          {children}
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 pb-safe">
        <div
          className={`grid ${
            mobileOverflowTabs.length > 0
              ? 'grid-cols-5'
              : ({
                  1: 'grid-cols-1',
                  2: 'grid-cols-2',
                  3: 'grid-cols-3',
                  4: 'grid-cols-4',
                }[mobilePrimaryTabs.length] || 'grid-cols-4')
          } h-16 items-center`}
        >
          {mobilePrimaryTabs.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                  active ? 'text-[#B5121B] dark:text-red-400' : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[68px]">{item.label}</span>
              </button>
            );
          })}
          {mobileOverflowTabs.length > 0 && (
            <button
              onClick={() => setMobileMenuOpen(true)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                mobileOverflowTabs.some((t) => t.id === activePage)
                  ? 'text-[#B5121B] dark:text-red-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span>More</span>
            </button>
          )}
        </div>
      </nav>

      {/* Mobile Slide-Up Menu Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end tg-modal-backdrop">
          <div className="w-full max-h-[90dvh] overflow-y-auto overscroll-contain bg-white dark:bg-zinc-900 rounded-t-3xl border-t border-zinc-200 dark:border-zinc-800 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] space-y-4 tg-drawer-bottom">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-sm text-zinc-950 dark:text-zinc-100 truncate">{employee.fullName}</div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  {employee.employeeCode} · {roleLabel} · {employee.location || 'India'}
                </div>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-lg text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <StatusSelectorPopover variant="menu" dropdownDirection="down" align="left" />

            <div className="grid grid-cols-2 gap-2">
              {allowedNav.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`min-w-0 min-h-[48px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                      active
                        ? 'border-[#B5121B] bg-[#B5121B]/10 text-[#B5121B] dark:text-red-300'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <PWAInstallButton compact />

            <button
              onClick={() => {
                setMobileMenuOpen(false);
                logout();
              }}
              className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl border border-red-200 dark:border-red-900 text-[#B5121B] dark:text-red-400 text-sm font-medium"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}
      <SupportChatWidget />
    </div>
  );
}
