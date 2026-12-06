import { CompanyId, normalizeCompanyId } from './companyConfig.js';

export type AvailabilityStatus =
  | 'Available'
  | 'Busy'
  | 'Away'
  | 'Do Not Disturb'
  | 'In a Meeting'
  | 'Working Remotely'
  | 'Offline';

export type EffectiveAvailabilityStatus = AvailabilityStatus | 'On Leave' | 'Absent';

export type AvailabilityExpiryPreset = '30m' | '1h' | '2h' | 'end_of_day' | 'manual';

export type AvailabilitySource = 'manual' | 'punch_in' | 'punch_out' | 'leave' | 'system';

export const MAX_AVAILABILITY_MESSAGE_LENGTH = 100;

export const AVAILABILITY_MANUAL_STATUSES: AvailabilityStatus[] = [
  'Available',
  'Busy',
  'Away',
  'Do Not Disturb',
  'In a Meeting',
  'Working Remotely',
  'Offline',
];

export const AVAILABILITY_EXPIRY_OPTIONS: Array<{
  value: AvailabilityExpiryPreset;
  label: string;
  shortLabel: string;
}> = [
  { value: '30m', label: '30 minutes', shortLabel: '30m' },
  { value: '1h', label: '1 hour', shortLabel: '1h' },
  { value: '2h', label: '2 hours', shortLabel: '2h' },
  { value: 'end_of_day', label: 'Until end of today', shortLabel: 'Today' },
  { value: 'manual', label: 'Until manually changed', shortLabel: 'No expiry' },
];

export interface AvailabilityStatusMeta {
  status: EffectiveAvailabilityStatus;
  label: string;
  description: string;
  dotClass: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
  ringClass: string;
  isSystemOnly?: boolean;
}

export const AVAILABILITY_STATUS_META: Record<EffectiveAvailabilityStatus, AvailabilityStatusMeta> = {
  Available: {
    status: 'Available',
    label: 'Available',
    description: 'Ready for messages, reviews, and collaboration',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 dark:bg-emerald-950/40',
    borderClass: 'border-emerald-200 dark:border-emerald-800/70',
    ringClass: 'ring-emerald-500/20',
  },
  Busy: {
    status: 'Busy',
    label: 'Busy',
    description: 'Focused work — replies may be delayed',
    dotClass: 'bg-red-500',
    textClass: 'text-[#B5121B] dark:text-red-300',
    bgClass: 'bg-red-50 dark:bg-red-950/40',
    borderClass: 'border-red-200 dark:border-red-800/70',
    ringClass: 'ring-red-500/20',
  },
  Away: {
    status: 'Away',
    label: 'Away',
    description: 'Stepped away briefly from desk',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-50 dark:bg-amber-950/40',
    borderClass: 'border-amber-200 dark:border-amber-800/70',
    ringClass: 'ring-amber-500/20',
  },
  'Do Not Disturb': {
    status: 'Do Not Disturb',
    label: 'Do Not Disturb',
    description: 'Deep focus mode — urgent pings only',
    dotClass: 'bg-purple-500',
    textClass: 'text-purple-700 dark:text-purple-300',
    bgClass: 'bg-purple-50 dark:bg-purple-950/40',
    borderClass: 'border-purple-200 dark:border-purple-800/70',
    ringClass: 'ring-purple-500/20',
  },
  'In a Meeting': {
    status: 'In a Meeting',
    label: 'In a Meeting',
    description: 'Currently in a call or meeting',
    dotClass: 'bg-orange-500',
    textClass: 'text-orange-700 dark:text-orange-300',
    bgClass: 'bg-orange-50 dark:bg-orange-950/40',
    borderClass: 'border-orange-200 dark:border-orange-800/70',
    ringClass: 'ring-orange-500/20',
  },
  'Working Remotely': {
    status: 'Working Remotely',
    label: 'Working Remotely',
    description: 'Online and working off-site',
    dotClass: 'bg-blue-500',
    textClass: 'text-blue-700 dark:text-blue-300',
    bgClass: 'bg-blue-50 dark:bg-blue-950/40',
    borderClass: 'border-blue-200 dark:border-blue-800/70',
    ringClass: 'ring-blue-500/20',
  },
  Offline: {
    status: 'Offline',
    label: 'Offline',
    description: 'Punched out or currently offline',
    dotClass: 'bg-zinc-500 dark:bg-zinc-400',
    textClass: 'text-zinc-600 dark:text-zinc-300',
    bgClass: 'bg-zinc-100 dark:bg-zinc-800/70',
    borderClass: 'border-zinc-200 dark:border-zinc-700',
    ringClass: 'ring-zinc-500/20',
  },
  'On Leave': {
    status: 'On Leave',
    label: 'On Leave',
    description: 'On approved leave today',
    dotClass: 'bg-sky-500',
    textClass: 'text-sky-700 dark:text-sky-300',
    bgClass: 'bg-sky-50 dark:bg-sky-950/40',
    borderClass: 'border-sky-200 dark:border-sky-800/70',
    ringClass: 'ring-sky-500/20',
    isSystemOnly: true,
  },
  Absent: {
    status: 'Absent',
    label: 'Absent',
    description: 'Marked absent for the day',
    dotClass: 'bg-rose-600',
    textClass: 'text-rose-700 dark:text-rose-300',
    bgClass: 'bg-rose-50 dark:bg-rose-950/40',
    borderClass: 'border-rose-200 dark:border-rose-800/70',
    ringClass: 'ring-rose-500/20',
    isSystemOnly: true,
  },
};

export interface EmployeeAvailabilityRecord {
  id: string;
  employeeId: string;
  employeeUid: string;
  companyId: CompanyId;
  employeeCode: string;
  fullName: string;
  department: string;
  designation: string;
  managerUid?: string;
  managerName?: string;
  role: 'super_admin' | 'team_leader' | 'employee';
  profilePhotoAssetId?: string;
  status: AvailabilityStatus;
  customMessage: string;
  expiryPreset: AvailabilityExpiryPreset;
  expiresAtIso?: string;
  source: AvailabilitySource;
  manualOverrideActive: boolean;
  approvedLeaveFrom?: string;
  approvedLeaveTo?: string;
  updatedAtIso: string;
  lastSeenAtIso?: string;
  updatedAt?: unknown;
}

export interface AvailabilityEmployeeRef {
  id: string;
  uid: string;
  companyId?: CompanyId;
  employeeCode: string;
  fullName: string;
  department: string;
  designation: string;
  managerUid?: string;
  role: 'super_admin' | 'team_leader' | 'employee';
  status: 'Active' | 'Inactive' | 'Resigned' | 'Terminated';
  profilePhotoAssetId?: string;
  timezone?: string;
}

export interface AvailabilityAttendanceRef {
  status: string;
  punchInTime?: string;
  punchOutTime?: string;
}

export interface ResolvedAvailability {
  employeeId: string;
  effectiveStatus: EffectiveAvailabilityStatus;
  baseStatus: AvailabilityStatus;
  customMessage: string;
  expiryPreset: AvailabilityExpiryPreset;
  expiresAtIso?: string;
  updatedAtIso: string;
  lastSeenAtIso?: string;
  isSystemDerived: boolean;
  isExpiredAutoReset: boolean;
  isManualOverrideActive: boolean;
  meta: AvailabilityStatusMeta;
}

export function isValidAvailabilityStatus(value: unknown): value is AvailabilityStatus {
  return typeof value === 'string' && AVAILABILITY_MANUAL_STATUSES.includes(value as AvailabilityStatus);
}

export function isValidExpiryPreset(value: unknown): value is AvailabilityExpiryPreset {
  return (
    value === '30m' ||
    value === '1h' ||
    value === '2h' ||
    value === 'end_of_day' ||
    value === 'manual'
  );
}

export function validateAvailabilityUpdateInput(params: {
  status: unknown;
  customMessage?: unknown;
  expiryPreset?: unknown;
}): {
  valid: boolean;
  error?: string;
  status?: AvailabilityStatus;
  customMessage: string;
  expiryPreset: AvailabilityExpiryPreset;
} {
  if (!isValidAvailabilityStatus(params.status)) {
    return {
      valid: false,
      error: 'Please choose a valid availability status.',
      customMessage: '',
      expiryPreset: 'manual',
    };
  }

  const rawMsg = typeof params.customMessage === 'string' ? params.customMessage.trim() : '';
  if (rawMsg.length > MAX_AVAILABILITY_MESSAGE_LENGTH) {
    return {
      valid: false,
      error: `Custom status message must be ${MAX_AVAILABILITY_MESSAGE_LENGTH} characters or fewer.`,
      customMessage: rawMsg,
      expiryPreset: 'manual',
    };
  }

  const preset: AvailabilityExpiryPreset = isValidExpiryPreset(params.expiryPreset)
    ? params.expiryPreset
    : 'manual';

  // Offline status should not carry an auto-reset timer back to Available.
  const effectivePreset: AvailabilityExpiryPreset = params.status === 'Offline' ? 'manual' : preset;

  return {
    valid: true,
    status: params.status,
    customMessage: rawMsg,
    expiryPreset: effectivePreset,
  };
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const safeTz = (() => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone }).format(date);
      return timeZone;
    } catch {
      return 'Asia/Kolkata';
    }
  })();

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  }).formatToParts(date);

  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value || '0');
  const asUtc = Date.UTC(
    pick('year'),
    pick('month') - 1,
    pick('day'),
    pick('hour') % 24,
    pick('minute'),
    pick('second')
  );
  return asUtc - date.getTime();
}

export function computeAvailabilityExpiresAtIso(
  preset: AvailabilityExpiryPreset,
  nowMs: number,
  timezone = 'Asia/Kolkata'
): string {
  if (preset === 'manual') return '';
  if (preset === '30m') return new Date(nowMs + 30 * 60 * 1000).toISOString();
  if (preset === '1h') return new Date(nowMs + 60 * 60 * 1000).toISOString();
  if (preset === '2h') return new Date(nowMs + 2 * 60 * 60 * 1000).toISOString();

  // 'end_of_day': 23:59:59 today in employee's configured timezone
  const nowDate = new Date(nowMs);
  const offsetMs = getTimeZoneOffsetMs(nowDate, timezone);
  const localWallClock = new Date(nowMs + offsetMs);
  const y = localWallClock.getUTCFullYear();
  const m = localWallClock.getUTCMonth();
  const d = localWallClock.getUTCDate();
  const localEndUtcApprox = Date.UTC(y, m, d, 23, 59, 59, 999);
  const endUtcMs = localEndUtcApprox - offsetMs;
  return new Date(endUtcMs).toISOString();
}

export function isApprovedLeaveOnDate(
  approvedLeaveFrom?: string,
  approvedLeaveTo?: string,
  dateStr?: string
): boolean {
  if (!approvedLeaveFrom || !approvedLeaveTo || !dateStr) return false;
  return dateStr >= approvedLeaveFrom && dateStr <= approvedLeaveTo;
}

export function hasActiveManualStatus(
  record: EmployeeAvailabilityRecord | undefined | null,
  nowMs: number
): boolean {
  if (!record) return false;
  if (!record.manualOverrideActive) return false;
  if (record.status === 'Offline' || record.status === 'Available') return false;
  if (record.expiresAtIso) {
    const expMs = Date.parse(record.expiresAtIso);
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      return false;
    }
  }
  return true;
}

export function resolveEffectiveAvailability(params: {
  record?: EmployeeAvailabilityRecord | null;
  employee?: AvailabilityEmployeeRef | null;
  todayDateStr: string;
  approvedLeaveToday?: boolean;
  todayAttendance?: AvailabilityAttendanceRef | null;
  nowMs: number;
}): ResolvedAvailability {
  const { record, employee, todayDateStr, approvedLeaveToday, todayAttendance, nowMs } = params;
  const employeeId = record?.employeeId || employee?.id || '';
  const baseStatus: AvailabilityStatus = record?.status || 'Offline';
  const updatedAtIso = record?.updatedAtIso || '';
  const hasPunchedInToday = Boolean(todayAttendance?.punchInTime && todayAttendance.status !== 'Leave');

  // 1. Approved leave takes precedence UNLESS the employee has already punched in upon returning today.
  const recordIndicatesLeave = isApprovedLeaveOnDate(
    record?.approvedLeaveFrom,
    record?.approvedLeaveTo,
    todayDateStr
  );
  const attendanceIndicatesLeave = todayAttendance?.status === 'Leave';
  if (!hasPunchedInToday && (approvedLeaveToday || attendanceIndicatesLeave || recordIndicatesLeave)) {
    return {
      employeeId,
      effectiveStatus: 'On Leave',
      baseStatus,
      customMessage: record?.customMessage || '',
      expiryPreset: record?.expiryPreset || 'manual',
      expiresAtIso: record?.expiresAtIso,
      updatedAtIso,
      lastSeenAtIso: record?.lastSeenAtIso,
      isSystemDerived: true,
      isExpiredAutoReset: false,
      isManualOverrideActive: false,
      meta: AVAILABILITY_STATUS_META['On Leave'],
    };
  }

  // 2. Absent for the day (marked absent and no active punch-in today).
  if (!hasPunchedInToday && todayAttendance?.status === 'Absent') {
    return {
      employeeId,
      effectiveStatus: 'Absent',
      baseStatus,
      customMessage: record?.customMessage || '',
      expiryPreset: record?.expiryPreset || 'manual',
      expiresAtIso: record?.expiresAtIso,
      updatedAtIso,
      lastSeenAtIso: record?.lastSeenAtIso,
      isSystemDerived: true,
      isExpiredAutoReset: false,
      isManualOverrideActive: false,
      meta: AVAILABILITY_STATUS_META['Absent'],
    };
  }

  // 3. Offline stays Offline — never auto-reset by expiry timer.
  if (!record || record.status === 'Offline') {
    return {
      employeeId,
      effectiveStatus: 'Offline',
      baseStatus: 'Offline',
      customMessage: record?.customMessage || '',
      expiryPreset: 'manual',
      expiresAtIso: '',
      updatedAtIso,
      lastSeenAtIso: record?.lastSeenAtIso,
      isSystemDerived: false,
      isExpiredAutoReset: false,
      isManualOverrideActive: false,
      meta: AVAILABILITY_STATUS_META['Offline'],
    };
  }

  // 4. Timed expiry: reset back to Available automatically once expiresAtIso passes.
  if (record.expiresAtIso) {
    const expMs = Date.parse(record.expiresAtIso);
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      return {
        employeeId,
        effectiveStatus: 'Available',
        baseStatus: 'Available',
        customMessage: '',
        expiryPreset: 'manual',
        expiresAtIso: '',
        updatedAtIso: record.expiresAtIso,
        lastSeenAtIso: record.lastSeenAtIso,
        isSystemDerived: false,
        isExpiredAutoReset: record.status !== 'Available',
        isManualOverrideActive: false,
        meta: AVAILABILITY_STATUS_META['Available'],
      };
    }
  }

  const effectiveStatus = record.status;
  return {
    employeeId,
    effectiveStatus,
    baseStatus: effectiveStatus,
    customMessage: record.customMessage || '',
    expiryPreset: record.expiryPreset || 'manual',
    expiresAtIso: record.expiresAtIso,
    updatedAtIso,
    lastSeenAtIso: record.lastSeenAtIso,
    isSystemDerived: false,
    isExpiredAutoReset: false,
    isManualOverrideActive: Boolean(record.manualOverrideActive),
    meta: AVAILABILITY_STATUS_META[effectiveStatus],
  };
}

export function shouldPersistExpiredAvailabilityReset(
  record: EmployeeAvailabilityRecord | undefined | null,
  resolved: ResolvedAvailability,
  nowMs: number
): boolean {
  if (!record) return false;
  if (resolved.isSystemDerived) return false;
  if (record.status === 'Offline' || record.status === 'Available') return false;
  if (!record.expiresAtIso) return false;
  const expMs = Date.parse(record.expiresAtIso);
  return Number.isFinite(expMs) && expMs <= nowMs;
}

export function buildAvailabilityRecordFromEmployee(
  employee: AvailabilityEmployeeRef,
  overrides: Partial<EmployeeAvailabilityRecord> = {},
  managerName = ''
): Omit<EmployeeAvailabilityRecord, 'id' | 'updatedAt'> {
  return {
    employeeId: employee.id,
    employeeUid: employee.uid,
    companyId: normalizeCompanyId(employee.companyId),
    employeeCode: employee.employeeCode,
    fullName: employee.fullName,
    department: employee.department,
    designation: employee.designation,
    ...(employee.managerUid ? { managerUid: employee.managerUid } : {}),
    ...(managerName ? { managerName } : {}),
    role: employee.role,
    ...(employee.profilePhotoAssetId ? { profilePhotoAssetId: employee.profilePhotoAssetId } : {}),
    status: overrides.status || 'Offline',
    customMessage: overrides.customMessage ?? '',
    expiryPreset: overrides.expiryPreset || 'manual',
    expiresAtIso: overrides.expiresAtIso ?? '',
    source: overrides.source || 'system',
    manualOverrideActive: overrides.manualOverrideActive ?? false,
    ...(overrides.approvedLeaveFrom ? { approvedLeaveFrom: overrides.approvedLeaveFrom } : {}),
    ...(overrides.approvedLeaveTo ? { approvedLeaveTo: overrides.approvedLeaveTo } : {}),
    updatedAtIso: overrides.updatedAtIso || new Date().toISOString(),
    lastSeenAtIso: overrides.lastSeenAtIso || overrides.updatedAtIso || new Date().toISOString(),
  };
}

export function computePunchInAvailabilityState(params: {
  existingRecord?: EmployeeAvailabilityRecord | null;
  nowMs: number;
  nowIso: string;
}): {
  status: AvailabilityStatus;
  customMessage: string;
  expiryPreset: AvailabilityExpiryPreset;
  expiresAtIso: string;
  source: AvailabilitySource;
  manualOverrideActive: boolean;
  updatedAtIso: string;
  lastSeenAtIso: string;
} {
  const { existingRecord, nowMs, nowIso } = params;
  // Preserve active manual status (e.g., Working Remotely, Busy, In a Meeting) if still valid;
  // otherwise restore Available (including returning from leave, Offline, Absent, or expired timer).
  if (hasActiveManualStatus(existingRecord, nowMs) && existingRecord) {
    return {
      status: existingRecord.status,
      customMessage: existingRecord.customMessage || '',
      expiryPreset: existingRecord.expiryPreset || 'manual',
      expiresAtIso: existingRecord.expiresAtIso || '',
      source: existingRecord.source || 'manual',
      manualOverrideActive: true,
      updatedAtIso: existingRecord.updatedAtIso || nowIso,
      lastSeenAtIso: nowIso,
    };
  }

  return {
    status: 'Available',
    customMessage: '',
    expiryPreset: 'manual',
    expiresAtIso: '',
    source: 'punch_in',
    manualOverrideActive: false,
    updatedAtIso: nowIso,
    lastSeenAtIso: nowIso,
  };
}

export function computePunchOutAvailabilityState(nowIso: string): {
  status: AvailabilityStatus;
  customMessage: string;
  expiryPreset: AvailabilityExpiryPreset;
  expiresAtIso: string;
  source: AvailabilitySource;
  manualOverrideActive: boolean;
  updatedAtIso: string;
  lastSeenAtIso: string;
} {
  return {
    status: 'Offline',
    customMessage: '',
    expiryPreset: 'manual',
    expiresAtIso: '',
    source: 'punch_out',
    manualOverrideActive: false,
    updatedAtIso: nowIso,
    lastSeenAtIso: nowIso,
  };
}

export function filterVisibleAvailabilityRecords<
  T extends {
    employeeId: string;
    employeeUid: string;
    companyId?: CompanyId;
    managerUid?: string;
  },
>(params: {
  items: T[];
  caller: { uid: string; role: 'super_admin' | 'team_leader' | 'employee'; companyId?: CompanyId };
  canViewAllCompanyEmployees?: boolean;
}): T[] {
  const { items, caller, canViewAllCompanyEmployees = false } = params;
  if (caller.role === 'super_admin') {
    return items;
  }

  const callerCompany = normalizeCompanyId(caller.companyId);
  if (caller.role === 'team_leader') {
    return items.filter((item) => {
      if (normalizeCompanyId(item.companyId) !== callerCompany) return false;
      if (canViewAllCompanyEmployees) return true;
      return item.employeeUid === caller.uid || item.managerUid === caller.uid;
    });
  }

  // Standard employees only see colleagues inside their own company.
  return items.filter((item) => normalizeCompanyId(item.companyId) === callerCompany);
}

export function formatAvailabilityLastUpdated(updatedAtIso: string, nowMs = Date.now()): string {
  if (!updatedAtIso) return 'Not updated yet';
  const ts = Date.parse(updatedAtIso);
  if (!Number.isFinite(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatAvailabilityExpiryRemaining(expiresAtIso?: string, nowMs = Date.now()): string {
  if (!expiresAtIso) return '';
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return '';
  const diffMs = expMs - nowMs;
  if (diffMs <= 0) return 'Expiring';
  const mins = Math.ceil(diffMs / 60000);
  if (mins < 60) return `Resets in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `Resets in ${hrs}h ${remMins}m` : `Resets in ${hrs}h`;
}
