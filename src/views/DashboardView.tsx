import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LogIn,
  LogOut,
  Clock,
  CalendarDays,
  Users,
  Receipt,
  CheckCircle2,
  AlertCircle,
  FileEdit,
  Download,
  ChevronRight,
  Settings,
  BarChart3,
  BellRing,
  Eye,
  X,
  ExternalLink,
  ClipboardCheck,
  MessageSquareHeart,
  Megaphone,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHrNotifications } from '../context/HrNotificationContext';
import { useAvailability } from '../context/AvailabilityContext';
import { useToast } from '../components/Toast';
import { CameraCaptureModal } from '../components/CameraCaptureModal';
import { CelebrationsWidget } from '../components/CelebrationsWidget';
import { WorkingHoursAnalytics } from '../components/WorkingHoursAnalytics';
import { AvailabilityBadge } from '../components/AvailabilityBadge';
import { StatusSelectorPopover } from '../components/StatusSelectorPopover';
import {
  AppPage,
  AttendanceRecord,
  CompanyAnnouncement,
  Employee,
  formatPayslipPdfFilename,
  isEmployeeTargetedByAnnouncement,
  isEmployeeTargetedBySurvey,
  LeaveApplication,
  PayrollRecord,
  REGULARIZATION_TYPE_LABELS,
  resolveEffectiveAnnouncementStatus,
  resolveEffectiveSurveyStatus,
  SalaryHistoryRecord,
  sortAnnouncementsForFeed,
} from '../types/hr';
import {
  fetchAllEmployees,
  fetchAttendanceRecords,
  fetchLeaveApplications,
  fetchPayrollRecords,
  formatDurationMinutes,
  formatMoney,
  formatTimeDisplay,
  generatePayslipPdfBlob,
  getEffectiveSchedule,
  getTodayInTimezone,
  punchIn,
  punchOut,
} from '../lib/hrService';
import { calculateCasualLeaveEligibilityDate, normalizeLeavePolicyConfig } from '../../shared/leaveAccrualEngine';
import { ReminderOverviewMetrics, syncReminderSnapshotToServer } from '../lib/pushService';
import { fetchMySurveyParticipations, fetchSurveysForActor } from '../lib/surveyService';
import { fetchLifecycleTasks } from '../lib/lifecycleService';
import { fetchAnnouncementsForActor } from '../lib/announcementService';
import { fetchSalaryHistoryForEmployee } from '../lib/promotionService';

interface DashboardViewProps {
  onNavigate: (page: AppPage) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { employee, settings } = useAuth();
  const {
    regularizations,
    pendingRegularizations,
    pendingRegularizationCount,
    canReviewRegularizations,
    refreshRegularizationState,
  } = useHrNotifications();
  const {
    visibleRecords: visibleAvailability,
    resolvedByEmployeeId,
    nowMs: availNowMs,
    refreshAttendanceOverlay,
    getResolvedForEmployee,
  } = useAvailability();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveApplication[]>([]);
  const [payrolls, setPayrolls] = useState<PayrollRecord[]>([]);
  const [punchModal, setPunchModal] = useState<'in' | 'out' | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [previewPayslip, setPreviewPayslip] = useState<PayrollRecord | null>(null);
  const [reminderOverview, setReminderOverview] = useState<ReminderOverviewMetrics | null>(null);
  const [pendingSurveysCount, setPendingSurveysCount] = useState(0);
  const [pendingLifecycleTasksCount, setPendingLifecycleTasksCount] = useState(0);
  const [activeAnnouncements, setActiveAnnouncements] = useState<CompanyAnnouncement[]>([]);
  const [myLatestRevision, setMyLatestRevision] = useState<SalaryHistoryRecord | null>(null);

  const schedule = useMemo(() => {
    if (!employee || !settings) return null;
    return getEffectiveSchedule(employee, settings);
  }, [employee, settings]);

  const todayStr = useMemo(
    () => getTodayInTimezone(schedule?.timezone || 'Asia/Kolkata'),
    [schedule?.timezone]
  );
  const currentMonth = todayStr.slice(0, 7);

  const loadData = useCallback(async () => {
    if (!employee) return;
    setLoading(true);
    try {
      const canViewAll = settings?.teamLeaderPermissions?.canViewAllEmployees ?? true;
      const canViewSalary = settings?.teamLeaderPermissions?.canViewSalary ?? false;
      const [empList, attList, leaveList, payList] = await Promise.all([
        employee.role === 'employee'
          ? Promise.resolve([employee])
          : fetchAllEmployees(employee, canViewAll),
        fetchAttendanceRecords(employee, undefined, canViewAll),
        fetchLeaveApplications(employee),
        fetchPayrollRecords(employee, canViewSalary),
      ]);
      setEmployees(empList);
      setAttendance(attList);
      setLeaves(leaveList);
      setPayrolls(payList);
      await refreshRegularizationState();
      void syncReminderSnapshotToServer({
        employee,
        settings,
        employees: empList,
        attendanceRecords: attList,
        approvedLeaves: leaveList,
      })
        .then((res) => {
          if (res.overview) setReminderOverview(res.overview);
        })
        .catch(() => {});
      void Promise.all([
        fetchSurveysForActor(employee, false).catch(() => []),
        fetchMySurveyParticipations(employee.uid).catch(() => []),
        fetchLifecycleTasks(employee, false).catch(() => []),
        fetchAnnouncementsForActor(employee, settings).catch(() => []),
        fetchSalaryHistoryForEmployee(employee, employee, settings).catch(() => []),
      ]).then(([srvList, parts, lftList, annList, ownHistory]) => {
        const partSet = new Set(parts.map((p) => p.surveyId));
        const activePending = srvList.filter(
          (s) =>
            isEmployeeTargetedBySurvey(s, employee) &&
            resolveEffectiveSurveyStatus(s, todayStr) === 'Active' &&
            !partSet.has(s.id)
        ).length;
        const myOpenTasks = lftList.filter(
          (t) =>
            t.status !== 'Completed' &&
            (t.assignedToUid === employee.uid ||
              (t.assignedToRole === 'employee' && t.employeeUid === employee.uid))
        ).length;
        const nowIso = new Date().toISOString();
        const targetedActiveAnnouncements = sortAnnouncementsForFeed(
          annList.filter(
            (a) =>
              resolveEffectiveAnnouncementStatus(a, nowIso, todayStr) === 'Active' &&
              isEmployeeTargetedByAnnouncement(a, employee)
          )
        );
        setPendingSurveysCount(activePending);
        setPendingLifecycleTasksCount(myOpenTasks);
        setActiveAnnouncements(targetedActiveAnnouncements);
        setMyLatestRevision(ownHistory[0] || null);
      });
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not load dashboard data', 'error');
    } finally {
      setLoading(false);
    }
  }, [employee, settings, showToast, refreshRegularizationState]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!employee || !settings || !schedule) return null;

  const myPersonalAttendance = attendance.filter(
    (a) => a.employeeId === employee.id || (Boolean(employee.uid) && a.employeeUid === employee.uid)
  );
  const myApprovedRegularizations = regularizations.filter(
    (r) =>
      r.status === 'Approved' &&
      (r.employeeId === employee.id || (Boolean(employee.uid) && r.employeeUid === employee.uid))
  );
  const myTodayRecord =
    myPersonalAttendance.find((a) => a.employeeId === employee.id && a.date === todayStr) ||
    myPersonalAttendance.find((a) => a.date === todayStr);
  const myMonthRecords = myPersonalAttendance.filter((a) => a.date.startsWith(currentMonth));
  const myLeaves = leaves.filter((l) => l.employeeId === employee.id);
  const myLatestPayslip = payrolls.find((p) => p.employeeId === employee.id && p.status === 'Published');

  const activeEmployees = employees.filter((e) => e.status === 'Active');
  const todayRecords = attendance.filter((a) => a.date === todayStr);
  const presentTodayCount = todayRecords.filter((a) => a.punchInTime && a.status !== 'Leave').length;
  const lateTodayCount = todayRecords.filter((a) => a.isLate).length;
  const currentlyPunchedInCount = todayRecords.filter((a) => a.punchInTime && !a.punchOutTime).length;
  const onLeaveTodayCount = todayRecords.filter((a) => a.status === 'Leave').length;
  const incompletePastCount = attendance.filter(
    (a) => a.date < todayStr && a.punchInTime && !a.punchOutTime
  ).length;
  const absentTodayCount = Math.max(0, activeEmployees.length - presentTodayCount - onLeaveTodayCount);
  const pendingLeavesCount = leaves.filter((l) => l.status === 'Pending').length;
  const recentlyApprovedRegularizations = regularizations.filter((r) => r.status === 'Approved').slice(0, 3);
  const recentlyRejectedRegularizations = regularizations.filter((r) => r.status === 'Rejected').slice(0, 3);

  const monthPayrolls = payrolls.filter((p) => p.month === currentMonth);
  const publishedMonthCount = monthPayrolls.filter((p) => p.status === 'Published').length;
  const draftMonthCount = monthPayrolls.filter((p) => p.status === 'Draft').length;

  const greetingHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: schedule.timezone,
      hour: '2-digit',
      hour12: false,
    }).format(new Date())
  );
  const greeting =
    greetingHour < 12 ? 'Good morning' : greetingHour < 17 ? 'Good afternoon' : 'Good evening';

  const formattedTodayHeader = new Intl.DateTimeFormat('en-US', {
    timeZone: schedule.timezone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  const handlePunchConfirm = async (payload: {
    photoDataUrl: string;
    lat: number;
    lng: number;
    accuracy: number;
  }) => {
    if (punchModal === 'in') {
      const rec = await punchIn({
        employee,
        settings,
        ...payload,
      });
      showToast(
        rec.isLate
          ? `Punched in (${rec.lateByMinutes}m late). Have a productive day.`
          : 'Punched in on time. Attendance recorded.',
        'success'
      );
    } else if (punchModal === 'out' && myTodayRecord) {
      const rec = await punchOut({
        employee,
        settings,
        recordId: myTodayRecord.id,
        ...payload,
      });
      showToast(
        `Punched out. Total duration: ${formatDurationMinutes(rec.workingMinutes)}.`,
        'success'
      );
    }
    await Promise.all([loadData(), refreshAttendanceOverlay()]);
  };

  const handleDownloadPayslip = async (payslip: PayrollRecord) => {
    setDownloadingId(payslip.id);
    try {
      const blob = await generatePayslipPdfBlob(payslip, settings);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = formatPayslipPdfFilename(payslip);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to generate PDF.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handlePreviewPayslip = async (payslip: PayrollRecord) => {
    setPreviewingId(payslip.id);
    try {
      const blob = await generatePayslipPdfBlob(payslip, settings);
      const url = URL.createObjectURL(blob);
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
      setPdfPreviewUrl(url);
      setPreviewPayslip(payslip);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to load payslip.', 'error');
    } finally {
      setPreviewingId(null);
    }
  };

  const [yr, mo] = currentMonth.split('-').map(Number);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const firstDayOffset = new Date(yr, mo - 1, 1).getDay();

  return (
    <div className="space-y-6">
      {/* Greeting Header + Personal Availability Status Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {formattedTodayHeader} · {employee.department} · {schedule.location} ({schedule.timezone})
          </p>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold text-zinc-950 dark:text-zinc-100 mt-0.5">
            {greeting}, {employee.fullName.split(' ')[0]}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StatusSelectorPopover variant="card" dropdownDirection="down" align="right" />
          <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums hidden xl:block">
            {schedule.companyShortName} · {schedule.dayShortName}:{' '}
            {schedule.isWeeklyOff
              ? 'Weekly Off'
              : `${schedule.formattedWindow} (${schedule.gracePeriodMinutes}m grace)`}
          </div>
        </div>
      </div>

      {/* Prominent Attendance Punch Card */}
      <section className="relative overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-[2px] tg-gradient-accent" aria-hidden="true" />
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <Clock className="w-4 h-4 text-[#B5121B]" />
              <span>Today&apos;s Attendance Status</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                {myTodayRecord ? myTodayRecord.status : 'Not Punched In'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px]">
                {schedule.companyShortName} ({schedule.location}) · {schedule.dayShortName}:{' '}
                {schedule.isWeeklyOff
                  ? 'Weekly Off'
                  : `${schedule.formattedWindow}${schedule.isDayOverrideApplied ? ' (Saturday Hours)' : ''}`}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-4 sm:gap-8 pt-1">
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Punch In</div>
                {loading ? (
                  <div className="h-6 w-20 rounded-md tg-shimmer mt-1.5" />
                ) : (
                  <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-zinc-100 mt-0.5">
                    {formatTimeDisplay(myTodayRecord?.punchInTime, myTodayRecord?.timezone || schedule.timezone)}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Punch Out</div>
                {loading ? (
                  <div className="h-6 w-20 rounded-md tg-shimmer mt-1.5" />
                ) : (
                  <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-zinc-100 mt-0.5">
                    {formatTimeDisplay(myTodayRecord?.punchOutTime, myTodayRecord?.timezone || schedule.timezone)}
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Working Time</div>
                {loading ? (
                  <div className="h-6 w-20 rounded-md tg-shimmer mt-1.5" />
                ) : (
                  <div className="text-lg sm:text-xl font-semibold font-mono tabular-nums text-zinc-950 dark:text-zinc-100 mt-0.5">
                    {myTodayRecord?.workingMinutes ? formatDurationMinutes(myTodayRecord.workingMinutes) : '—'}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 lg:shrink-0">
            <button
              type="button"
              disabled={Boolean(myTodayRecord?.punchInTime)}
              onClick={() => setPunchModal('in')}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-40 transition-colors"
            >
              <LogIn className="w-4 h-4" />
              {myTodayRecord?.punchInTime ? 'Punched In' : 'Punch In Now'}
            </button>
            <button
              type="button"
              disabled={!myTodayRecord?.punchInTime || Boolean(myTodayRecord?.punchOutTime)}
              onClick={() => setPunchModal('out')}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-black dark:bg-white text-white dark:text-black hover:opacity-90 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-35 transition-opacity"
            >
              <LogOut className="w-4 h-4" />
              {myTodayRecord?.punchOutTime ? 'Punched Out' : 'Punch Out'}
            </button>
          </div>
        </div>
      </section>

      {/* PERSONAL WORKING HOURS ANALYTICS GRAPH — VISIBLE AUTOMATICALLY FOR EVERY LOGGED-IN EMPLOYEE */}
      <section aria-label="Your Working Hours">
        <WorkingHoursAnalytics
          targetEmployee={employee}
          attendanceRecords={myPersonalAttendance}
          approvedCorrections={myApprovedRegularizations}
          settings={settings}
          compact
          title="Your Working Hours"
        />
      </section>

      {/* SUPER ADMIN / TEAM LEADER WORKFORCE OVERVIEW */}
      {(employee.role === 'super_admin' || employee.role === 'team_leader') && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-100">
              {employee.role === 'super_admin' ? 'TalentGrade Operations Overview' : 'Team Operations Overview'}
            </h2>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              India: {activeEmployees.filter((e) => (e.location || 'India') === 'India').length} · Dubai:{' '}
              {activeEmployees.filter((e) => e.location === 'Dubai, UAE').length}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 tg-card-hover">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Active Employees</div>
              {loading ? (
                <div className="h-7 w-14 rounded-md tg-shimmer mt-1.5" />
              ) : (
                <div className="text-2xl font-bold font-mono tabular-nums mt-1">{activeEmployees.length}</div>
              )}
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {employees.length} total records
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 tg-card-hover">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Present Today</div>
              {loading ? (
                <div className="h-7 w-14 rounded-md tg-shimmer mt-1.5" />
              ) : (
                <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                  {presentTodayCount}
                </div>
              )}
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {currentlyPunchedInCount} currently active
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 tg-card-hover">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Late / Absent Today</div>
              {loading ? (
                <div className="h-7 w-16 rounded-md tg-shimmer mt-1.5" />
              ) : (
                <div className="text-2xl font-bold font-mono tabular-nums text-[#B5121B] dark:text-red-400 mt-1">
                  {lateTodayCount} <span className="text-zinc-400 font-normal">/</span> {absentTodayCount}
                </div>
              )}
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {onLeaveTodayCount} on approved leave
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 tg-card-hover">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Pending Reviews</div>
              {loading ? (
                <div className="h-7 w-14 rounded-md tg-shimmer mt-1.5" />
              ) : (
                <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                  {pendingLeavesCount + pendingRegularizationCount}
                </div>
              )}
              <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {pendingLeavesCount} leaves · {pendingRegularizationCount} regularizations
              </div>
            </div>
          </div>

          {/* Quick Action Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <button
              onClick={() => onNavigate('leaves')}
              className="group min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:border-[#B5121B] tg-card-hover"
            >
              <span>Review Leaves ({pendingLeavesCount})</span>
              <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
            <button
              onClick={() => onNavigate('attendance')}
              className="group min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:border-[#B5121B] tg-card-hover"
            >
              <span>Regularization ({pendingRegularizationCount})</span>
              <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
            <button
              onClick={() => onNavigate('employees')}
              className="group min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:border-[#B5121B] tg-card-hover"
            >
              <span className="inline-flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Directory</span>
              <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
            <button
              onClick={() => onNavigate('reports')}
              className="group min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:border-[#B5121B] tg-card-hover"
            >
              <span className="inline-flex items-center gap-1.5"><BarChart3 className="w-3.5 h-3.5" /> Reports</span>
              <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
            {employee.role === 'super_admin' && (
              <>
                <button
                  onClick={() => onNavigate('payroll')}
                  className="group min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:border-[#B5121B] tg-card-hover"
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Receipt className="w-3.5 h-3.5 shrink-0" /> Payroll ({publishedMonthCount} pub · {draftMonthCount} draft)
                  </span>
                  <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
                <button
                  onClick={() => onNavigate('settings')}
                  className="group min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:border-[#B5121B] tg-card-hover"
                >
                  <span className="inline-flex items-center gap-1.5"><Settings className="w-3.5 h-3.5" /> Settings</span>
                  <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
              </>
            )}
          </div>

          {incompletePastCount > 0 && (
            <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between gap-3 text-xs">
              <span className="text-amber-800 dark:text-amber-300">
                {incompletePastCount} past attendance record{incompletePastCount > 1 ? 's' : ''} missing a punch-out timestamp.
              </span>
              <button
                onClick={() => onNavigate('attendance')}
                className="font-semibold text-amber-900 dark:text-amber-200 underline shrink-0"
              >
                Inspect Attendance
              </button>
            </div>
          )}
          {canReviewRegularizations && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100">
                    Pending Attendance Regularization
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {pendingRegularizationCount === 0
                      ? 'All attendance regularization requests have been reviewed.'
                      : `${pendingRegularizationCount} request${pendingRegularizationCount === 1 ? '' : 's'} awaiting approval`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-2xl font-bold font-mono tabular-nums text-[#B5121B] dark:text-red-400">
                    {pendingRegularizationCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('attendance')}
                    className="group min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-black dark:bg-white text-white dark:text-black text-xs font-semibold hover:opacity-90"
                  >
                    <span>Open Approval Queue</span>
                    <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </button>
                </div>
              </div>

              <div className="grid md:grid-cols-3 gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800 text-xs">
                <div className="space-y-1.5">
                  <div className="font-semibold text-zinc-700 dark:text-zinc-300">
                    Pending ({pendingRegularizations.length})
                  </div>
                  {pendingRegularizations.length === 0 ? (
                    <p className="text-zinc-500 dark:text-zinc-400">No pending requests.</p>
                  ) : (
                    pendingRegularizations.slice(0, 3).map((r) => (
                      <div key={r.id} className="text-zinc-600 dark:text-zinc-300 truncate">
                        <span className="font-medium text-zinc-950 dark:text-zinc-100">{r.employeeName}</span>
                        {' · '}
                        <span className="font-mono">{r.date}</span>
                        {' · '}
                        <span>{r.requestType ? REGULARIZATION_TYPE_LABELS[r.requestType] : 'Regularization'}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Recently Approved
                  </div>
                  {recentlyApprovedRegularizations.length === 0 ? (
                    <p className="text-zinc-500 dark:text-zinc-400">No recent approvals.</p>
                  ) : (
                    recentlyApprovedRegularizations.map((r) => (
                      <div key={r.id} className="text-zinc-600 dark:text-zinc-300 truncate">
                        <span className="font-medium text-zinc-950 dark:text-zinc-100">{r.employeeName}</span>
                        {' · '}
                        <span className="font-mono">{r.date}</span>
                        {r.reviewedByName ? ` · by ${r.reviewedByName}` : ''}
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-[#B5121B] dark:text-red-400">
                    Recently Rejected
                  </div>
                  {recentlyRejectedRegularizations.length === 0 ? (
                    <p className="text-zinc-500 dark:text-zinc-400">No recent rejections.</p>
                  ) : (
                    recentlyRejectedRegularizations.map((r) => (
                      <div key={r.id} className="text-zinc-600 dark:text-zinc-300 truncate">
                        <span className="font-medium text-zinc-950 dark:text-zinc-100">{r.employeeName}</span>
                        {' · '}
                        <span className="font-mono">{r.date}</span>
                        {r.reviewedByName ? ` · by ${r.reviewedByName}` : ''}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
          {employee.role === 'super_admin' && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-[#B5121B]" />
                  <h3 className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100">
                    Smart Attendance Reminders
                  </h3>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {reminderOverview
                    ? `${reminderOverview.subscribedEmployeesCount} staff subscribed (${reminderOverview.activeDeviceSubscriptions} active devices) · ${reminderOverview.sentToday} sent today · ${reminderOverview.failedToday} failed/expired`
                    : 'Automated browser push reminders active for shift punch-in and punch-out'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="group min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:border-[#B5121B] transition-colors shrink-0"
              >
                <span>Configure &amp; View History</span>
                <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* LIVE TEAM AVAILABILITY SUMMARY (VISIBLE ON EVERY DASHBOARD) */}
      {(() => {
        const teamRoster =
          employee.role === 'team_leader'
            ? visibleAvailability.filter((r) => r.managerUid === employee.uid || r.employeeUid === employee.uid)
            : visibleAvailability;
        const rosterToDisplay = teamRoster.length > 0 ? teamRoster : visibleAvailability;
        const availCount = rosterToDisplay.filter(
          (r) => resolvedByEmployeeId[r.employeeId]?.effectiveStatus === 'Available'
        ).length;
        const busyCount = rosterToDisplay.filter((r) => {
          const st = resolvedByEmployeeId[r.employeeId]?.effectiveStatus;
          return st === 'Busy' || st === 'In a Meeting' || st === 'Do Not Disturb';
        }).length;
        const remoteCount = rosterToDisplay.filter(
          (r) => resolvedByEmployeeId[r.employeeId]?.effectiveStatus === 'Working Remotely'
        ).length;
        const previewRoster = rosterToDisplay.slice(0, 5);

        return (
          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100">
                  {employee.role === 'team_leader' ? 'Team Availability Snapshot' : 'Team Availability'}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                  {availCount} Available · {busyCount} Occupied · {remoteCount} Remote ({rosterToDisplay.length} visible)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('availability')}
                className="group min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold hover:border-[#B5121B] transition-colors"
              >
                <span>Open Team Availability</span>
                <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>

            {previewRoster.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {previewRoster.map((rec) => {
                  const res = getResolvedForEmployee({ id: rec.employeeId, uid: rec.employeeUid });
                  return (
                    <div
                      key={rec.employeeId}
                      className="px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1 min-w-0"
                    >
                      <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                        {rec.fullName}
                      </div>
                      <AvailabilityBadge
                        resolved={res}
                        nowMs={availNowMs}
                        size="xs"
                        showMessage
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}

      {/* CELEBRATIONS WIDGET */}
      <CelebrationsWidget onNavigate={onNavigate} />

      {/* EMPLOYEE ENGAGEMENT SURVEYS & LIFECYCLE SUMMARY STRIP */}
      <section className="grid sm:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('surveys')}
          className="group bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between gap-3 text-left tg-card-hover"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/40 text-[#B5121B] dark:text-red-400 flex items-center justify-center shrink-0">
              <MessageSquareHeart className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                Feedback &amp; Pulse Surveys
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {pendingSurveysCount > 0
                  ? `${pendingSurveysCount} active survey${pendingSurveysCount === 1 ? '' : 's'} awaiting response`
                  : 'All assigned surveys completed'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {pendingSurveysCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-[#B5121B] text-white text-[11px] font-mono font-bold">
                {pendingSurveysCount}
              </span>
            )}
            <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('lifecycle')}
          className="group bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between gap-3 text-left tg-card-hover"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                Onboarding &amp; Exit Tasks
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {pendingLifecycleTasksCount > 0
                  ? `${pendingLifecycleTasksCount} pending task${pendingLifecycleTasksCount === 1 ? '' : 's'} assigned to you`
                  : 'View onboarding checklists & lifecycle status'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {pendingLifecycleTasksCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[11px] font-mono font-bold">
                {pendingLifecycleTasksCount}
              </span>
            )}
            <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>
      </section>

      {/* COMPANY ANNOUNCEMENTS & MY COMPENSATION REVISION STRIP */}
      <section className="grid sm:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('announcements')}
          className="group bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between gap-3 text-left tg-card-hover"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                Company Announcements
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {activeAnnouncements.length > 0
                  ? `${activeAnnouncements[0].isPinned ? '[Pinned] ' : ''}${activeAnnouncements[0].title}`
                  : 'View company updates, notices & milestones'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeAnnouncements.length > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-amber-600 text-white text-[11px] font-mono font-bold">
                {activeAnnouncements.length}
              </span>
            )}
            <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payroll')}
          className="group bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between gap-3 text-left tg-card-hover"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 flex items-center justify-center shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                My Salary &amp; Revision History
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                {myLatestRevision
                  ? `Latest: ${formatMoney(myLatestRevision.revisedSalary, myLatestRevision.currency)} (eff. ${myLatestRevision.effectiveDate})`
                  : 'View payslips and compensation revision timeline'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform group-hover:translate-x-0.5 shrink-0" />
        </button>
      </section>

      {/* PERSONAL METRICS, CALENDAR, LEAVES & LATEST PAYSLIP */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Monthly Attendance Calendar & Summary */}
        <section className="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-100">
                My Monthly Attendance ({currentMonth})
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
                <span>Present: {myMonthRecords.filter((r) => r.status === 'Present' || r.status === 'Late').length}</span>
                <span aria-hidden="true">·</span>
                <span>Late Count: {myMonthRecords.filter((r) => r.isLate).length}</span>
                <span aria-hidden="true">·</span>
                <span>Half Day: {myMonthRecords.filter((r) => r.status === 'Half Day').length}</span>
                <span aria-hidden="true">·</span>
                <span>Leave: {myMonthRecords.filter((r) => r.status === 'Leave').length}</span>
              </div>
            </div>
            <button
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <FileEdit className="w-3.5 h-3.5" />
              Request Attendance Regularization
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          {loading ? (
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 35 }).map((_, idx) => (
                <div key={`cal_skel_${idx}`} className="h-11 rounded-lg tg-shimmer" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: firstDayOffset }).map((_, idx) => (
                <div key={`empty_${idx}`} className="h-11 rounded-lg bg-zinc-50/50 dark:bg-zinc-950/30" />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const dateKey = `${currentMonth}-${String(dayNum).padStart(2, '0')}`;
                const rec = myMonthRecords.find((r) => r.date === dateKey);
                const daySchedule = getEffectiveSchedule(employee, settings, dateKey);
                const isOff = daySchedule.isWeeklyOff;
                const isHoliday = settings.holidays?.some((h) => h.date === dateKey);

                let cellStyle = 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300';
                let shortLabel = isHoliday ? 'Hol' : isOff ? 'Off' : '';

                if (rec) {
                  if (rec.status === 'Present') {
                    cellStyle = 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300';
                    shortLabel = 'P';
                  } else if (rec.status === 'Late') {
                    cellStyle = 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300';
                    shortLabel = 'Late';
                  } else if (rec.status === 'Half Day') {
                    cellStyle = 'border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-300';
                    shortLabel = 'HD';
                  } else if (rec.status === 'Leave') {
                    cellStyle = 'border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300';
                    shortLabel = 'L';
                  }
                }

                return (
                  <div
                    key={dateKey}
                    title={`${dateKey} (${daySchedule.dayShortName}): ${isHoliday ? 'Holiday' : daySchedule.formattedWindow}`}
                    className={`h-11 rounded-lg border p-1 flex flex-col items-center justify-center text-xs tabular-nums transition-transform duration-150 hover:scale-[1.03] ${cellStyle} ${
                      dateKey === todayStr ? 'ring-2 ring-[#B5121B]' : ''
                    }`}
                  >
                    <span className="font-semibold leading-none">{dayNum}</span>
                    {shortLabel && <span className="text-[10px] mt-0.5 leading-none">{shortLabel}</span>}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Column: Leave Balances, Recent Leaves & Latest Payslip */}
        <div className="space-y-5">
          {/* Leave Balances */}
          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-semibold">Leave Balances</h2>
              <button
                onClick={() => onNavigate('leaves')}
                className="text-xs font-medium text-[#B5121B] dark:text-red-400 hover:underline"
              >
                Apply Leave
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 tg-card-hover">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Sick (SL)</div>
                <div className="text-xl font-bold font-mono tabular-nums mt-0.5">{employee.sickLeaveBalance}</div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 tg-card-hover">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Casual (CL)</div>
                <div className="text-xl font-bold font-mono tabular-nums mt-0.5">{employee.casualLeaveBalance}</div>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 tg-card-hover">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Carry Fwd</div>
                <div className="text-xl font-bold font-mono tabular-nums mt-0.5">{employee.carryForwardBalance}</div>
              </div>
            </div>

            {(() => {
              const policy = normalizeLeavePolicyConfig(settings.leavePolicy);
              const clEligDate =
                employee.clEligibilityDate ||
                calculateCasualLeaveEligibilityDate(employee.joiningDate, policy.casualLeaveEligibilityMonths);
              const isClEligible = todayStr >= clEligDate;
              const myPendingCount = myLeaves.filter((l) => l.status === 'Pending').length;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                  <span>
                    CL {isClEligible ? 'eligible since' : 'eligible on'} {clEligDate}
                  </span>
                  <span>Pending: {myPendingCount}</span>
                </div>
              );
            })()}

            <div className="space-y-2 pt-1">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Recent Leave Requests</div>
              {loading ? (
                <div className="space-y-2">
                  <div className="h-10 rounded-lg tg-shimmer" />
                  <div className="h-10 rounded-lg tg-shimmer" />
                </div>
              ) : myLeaves.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">No leave requests submitted yet.</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {myLeaves.slice(0, 3).map((l) => (
                    <div key={l.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-zinc-950 dark:text-zinc-100 truncate">
                          {l.leaveType} · {l.startDate} ({l.days}d)
                        </div>
                        <div className="text-zinc-500 dark:text-zinc-400 truncate">{l.reason}</div>
                      </div>
                      <span
                        className={`shrink-0 font-medium inline-flex items-center gap-1 ${
                          l.status === 'Approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : l.status === 'Rejected'
                            ? 'text-[#B5121B] dark:text-red-400'
                            : l.status === 'Cancelled'
                            ? 'text-zinc-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {l.status === 'Approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {l.status === 'Rejected' && <AlertCircle className="w-3.5 h-3.5" />}
                        {l.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Latest Published Payslip */}
          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-semibold">Latest Payslip</h2>
              <button
                onClick={() => onNavigate('payroll')}
                className="text-xs font-medium text-[#B5121B] dark:text-red-400 hover:underline"
              >
                View All
              </button>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                <div className="h-12 rounded-xl tg-shimmer" />
                <div className="h-10 rounded-xl tg-shimmer" />
              </div>
            ) : myLatestPayslip ? (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">{myLatestPayslip.month}</div>
                    <div className="text-xl font-bold font-mono tabular-nums mt-0.5">
                      {formatMoney(myLatestPayslip.netSalary, myLatestPayslip.currency || schedule.currency)}
                    </div>
                  </div>
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">Published</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handlePreviewPayslip(myLatestPayslip)}
                    disabled={previewingId === myLatestPayslip.id || downloadingId === myLatestPayslip.id}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50"
                  >
                    <Eye className="w-4 h-4" />
                    {previewingId === myLatestPayslip.id ? 'Loading...' : 'Preview PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPayslip(myLatestPayslip)}
                    disabled={downloadingId === myLatestPayslip.id || previewingId === myLatestPayslip.id}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-medium disabled:opacity-50"
                  >
                    <Download className="w-4 h-4" />
                    {downloadingId === myLatestPayslip.id ? 'Generating...' : 'Download'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2 py-2">
                <CalendarDays className="w-4 h-4 shrink-0" />
                <span>No published payslips available yet.</span>
              </div>
            )}
          </section>
        </div>
      </div>

      <CameraCaptureModal
        mode={punchModal || 'in'}
        isOpen={punchModal !== null}
        onClose={() => setPunchModal(null)}
        onConfirm={handlePunchConfirm}
      />

      {pdfPreviewUrl && previewPayslip && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-4xl h-[88vh] bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden tg-modal-panel">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold truncate">
                Payslip PDF Preview - {previewPayslip.employeeName} ({previewPayslip.month})
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={pdfPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in New Tab
                </a>
                <a
                  href={pdfPreviewUrl}
                  download={formatPayslipPdfFilename(previewPayslip)}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                    setPreviewPayslip(null);
                  }}
                  aria-label="Close PDF preview"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <iframe src={pdfPreviewUrl} title="Payslip PDF Preview" className="w-full flex-1 bg-zinc-100" />
          </div>
        </div>
      )}
    </div>
  );
}
