import {
  CompanyId,
  CompanyProfileConfig,
  DEFAULT_COMPANIES,
  SupportedCurrency,
  enforceCompanyCurrency,
  getCompanyShortName,
  normalizeCompanyId,
} from './companyConfig.js';

export interface DayScheduleOverride {
  enabled: boolean;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  halfDayMinHours?: number;
  fullDayMinHours?: number;
}

export interface CompanyLocationScheduleConfig {
  key: string;
  companyId: CompanyId;
  location: string;
  timezone: string;
  currency: SupportedCurrency;
  workingDays: number[]; // 0=Sun .. 6=Sat
  weeklyOffDays: number[]; // complement of workingDays in [0..6]
  officeStartTime: string; // HH:mm
  officeEndTime: string; // HH:mm
  gracePeriodMinutes: number;
  halfDayMinHours: number;
  fullDayMinHours: number;
  dayOverrides: Record<string, DayScheduleOverride>;
}

export interface ScheduleSettingsLike {
  officeStartTime?: string;
  officeEndTime?: string;
  gracePeriodMinutes?: number;
  halfDayMinHours?: number;
  fullDayMinHours?: number;
  workingDays?: number[];
  currency?: string;
  companies?: Partial<Record<CompanyId, Partial<CompanyProfileConfig>>>;
  locations?: Array<string | { name?: string; timezone?: string; currency?: string }>;
  locationSchedules?: Record<string, Partial<CompanyLocationScheduleConfig>>;
}

export interface ScheduleEmployeeLike {
  companyId?: CompanyId | string | null;
  location?: string | null;
  timezone?: string | null;
  currency?: string | null;
  officeStartTime?: string | null;
  officeEndTime?: string | null;
  gracePeriodMinutes?: number | null;
  halfDayMinHours?: number | null;
  fullDayMinHours?: number | null;
  workingDays?: number[] | null;
}

export type ScheduleResolutionSource =
  | 'employee_override'
  | 'company_location_day_override'
  | 'company_location_default'
  | 'global_fallback';

export interface ResolvedDaySchedule {
  companyId: CompanyId;
  companyShortName: string;
  companyLegalName: string;
  location: string;
  timezone: string;
  currency: SupportedCurrency;
  dateStr: string;
  dayOfWeek: number; // 0=Sun .. 6=Sat
  dayName: string;
  dayShortName: string;
  isWorkingDay: boolean;
  isWeeklyOff: boolean;
  isDayOverrideApplied: boolean;
  officeStartTime: string;
  officeEndTime: string;
  gracePeriodMinutes: number;
  halfDayMinHours: number;
  fullDayMinHours: number;
  baseHalfDayMinHours: number;
  baseFullDayMinHours: number;
  scheduledMinutes: number;
  scheduledHours: number;
  workingDays: number[];
  weeklyOffDays: number[];
  scheduleSource: ScheduleResolutionSource;
  formattedStartTime: string;
  formattedEndTime: string;
  formattedWindow: string;
}

export const DAY_NAMES_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const DEFAULT_INDIA_SATURDAY_OVERRIDE: DayScheduleOverride = {
  enabled: true,
  startTime: '09:30',
  endTime: '16:00',
  halfDayMinHours: 3.25,
  fullDayMinHours: 5.5,
};

export const DEFAULT_LOCATION_SCHEDULES: Record<string, CompanyLocationScheduleConfig> = {
  'talentgrade__India': {
    key: 'talentgrade__India',
    companyId: 'talentgrade',
    location: 'India',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    workingDays: [1, 2, 3, 4, 5, 6],
    weeklyOffDays: [0],
    officeStartTime: '09:30',
    officeEndTime: '18:30',
    gracePeriodMinutes: 15,
    halfDayMinHours: 4,
    fullDayMinHours: 8,
    dayOverrides: {
      '6': { ...DEFAULT_INDIA_SATURDAY_OVERRIDE },
    },
  },
  'mygrade__India': {
    key: 'mygrade__India',
    companyId: 'mygrade',
    location: 'India',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    workingDays: [1, 2, 3, 4, 5, 6],
    weeklyOffDays: [0],
    officeStartTime: '09:30',
    officeEndTime: '18:30',
    gracePeriodMinutes: 15,
    halfDayMinHours: 4,
    fullDayMinHours: 8,
    dayOverrides: {
      '6': { ...DEFAULT_INDIA_SATURDAY_OVERRIDE },
    },
  },
  'talentgrade__Dubai, UAE': {
    key: 'talentgrade__Dubai, UAE',
    companyId: 'talentgrade',
    location: 'Dubai, UAE',
    timezone: 'Asia/Dubai',
    currency: 'AED',
    workingDays: [1, 2, 3, 4, 5],
    weeklyOffDays: [0, 6],
    officeStartTime: '09:30',
    officeEndTime: '18:30',
    gracePeriodMinutes: 15,
    halfDayMinHours: 4,
    fullDayMinHours: 8,
    dayOverrides: {},
  },
};

export function cloneDefaultLocationSchedules(): Record<string, CompanyLocationScheduleConfig> {
  const out: Record<string, CompanyLocationScheduleConfig> = {};
  for (const [key, cfg] of Object.entries(DEFAULT_LOCATION_SCHEDULES)) {
    const dayOverrides: Record<string, DayScheduleOverride> = {};
    for (const [dow, ov] of Object.entries(cfg.dayOverrides || {})) {
      dayOverrides[dow] = { ...ov };
    }
    out[key] = {
      ...cfg,
      workingDays: [...cfg.workingDays],
      weeklyOffDays: [...cfg.weeklyOffDays],
      dayOverrides,
    };
  }
  return out;
}

export function isValidHHmm(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

export function hhmmToMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatHHmm12Hour(hhmm: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim());
  if (!match) return hhmm || '09:30 AM';
  const h24 = Number(match[1]);
  const m = Number(match[2]);
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function normalizeCanonicalLocationName(
  location?: string | null,
  fallbackCurrencyOrTz?: { currency?: string | null; timezone?: string | null }
): string {
  const raw = String(location || '').trim();
  const lower = raw.toLowerCase();
  if (lower.includes('dubai') || lower.includes('uae')) {
    return 'Dubai, UAE';
  }
  if (lower.includes('india') || lower.includes('bangalore') || lower.includes('bengaluru')) {
    return 'India';
  }
  if (raw) {
    return raw;
  }
  if (
    String(fallbackCurrencyOrTz?.currency || '').toUpperCase() === 'AED' ||
    String(fallbackCurrencyOrTz?.timezone || '') === 'Asia/Dubai'
  ) {
    return 'Dubai, UAE';
  }
  return 'India';
}

export function makeLocationScheduleKey(companyId?: string | null, location?: string | null): string {
  const normalizedCompany = normalizeCompanyId(companyId);
  const canonicalLoc = normalizeCanonicalLocationName(location);
  return `${normalizedCompany}__${canonicalLoc}`;
}

export function normalizeWorkingDaysArray(input?: number[] | null, fallback: number[] = [1, 2, 3, 4, 5]): number[] {
  if (!Array.isArray(input)) return [...fallback];
  const valid = Array.from(
    new Set(
      input
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    )
  ).sort((a, b) => a - b);
  return valid.length > 0 ? valid : [...fallback];
}

export function computeWeeklyOffDays(workingDays: number[]): number[] {
  const set = new Set(workingDays);
  const off: number[] = [];
  for (let d = 0; d <= 6; d++) {
    if (!set.has(d)) off.push(d);
  }
  return off;
}

export function resolveSafeTimezoneForLocation(timezone?: string | null, location?: string | null): string {
  const candidate = String(timezone || '').trim();
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate });
      return candidate;
    } catch {
      // fall through
    }
  }
  return normalizeCanonicalLocationName(location) === 'Dubai, UAE' ? 'Asia/Dubai' : 'Asia/Kolkata';
}

function getTodayDateStringInTz(timezone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: resolveSafeTimezoneForLocation(timezone),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function parseDateToDayOfWeek(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return new Date().getDay();
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function utcIsoToLocalHHmm(isoString: string, timezone: string): string {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: resolveSafeTimezoneForLocation(timezone),
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(dt);
    const h = parts.find((p) => p.type === 'hour')?.value || '00';
    const m = parts.find((p) => p.type === 'minute')?.value || '00';
    return `${h === '24' ? '00' : h}:${m}`;
  } catch {
    return '';
  }
}

function normalizeDayOverridesMap(
  rawOverrides?: Record<string, Partial<DayScheduleOverride>> | null,
  defaults?: Record<string, DayScheduleOverride>
): Record<string, DayScheduleOverride> {
  const out: Record<string, DayScheduleOverride> = {};
  if (defaults) {
    for (const [k, v] of Object.entries(defaults)) {
      out[k] = { ...v };
    }
  }
  if (rawOverrides && typeof rawOverrides === 'object') {
    for (const [dowKey, raw] of Object.entries(rawOverrides)) {
      const dowNum = Number(dowKey);
      if (!Number.isInteger(dowNum) || dowNum < 0 || dowNum > 6 || !raw || typeof raw !== 'object') {
        continue;
      }
      const fallback = out[String(dowNum)];
      const enabled = raw.enabled === undefined ? Boolean(fallback?.enabled ?? true) : Boolean(raw.enabled);
      const startTime = isValidHHmm(raw.startTime)
        ? raw.startTime.trim()
        : fallback?.startTime || '09:30';
      const endTime = isValidHHmm(raw.endTime)
        ? raw.endTime.trim()
        : fallback?.endTime || '16:00';
      const normalized: DayScheduleOverride = {
        enabled,
        startTime,
        endTime,
      };
      if (typeof raw.halfDayMinHours === 'number' && Number.isFinite(raw.halfDayMinHours) && raw.halfDayMinHours > 0) {
        normalized.halfDayMinHours = Math.min(12, Math.max(0.5, Number(raw.halfDayMinHours)));
      } else if (fallback?.halfDayMinHours !== undefined) {
        normalized.halfDayMinHours = fallback.halfDayMinHours;
      }
      if (typeof raw.fullDayMinHours === 'number' && Number.isFinite(raw.fullDayMinHours) && raw.fullDayMinHours > 0) {
        normalized.fullDayMinHours = Math.min(16, Math.max(1, Number(raw.fullDayMinHours)));
      } else if (fallback?.fullDayMinHours !== undefined) {
        normalized.fullDayMinHours = fallback.fullDayMinHours;
      }
      out[String(dowNum)] = normalized;
    }
  }
  return out;
}

export function normalizeLocationSchedulesMap(
  settings?: ScheduleSettingsLike | null
): Record<string, CompanyLocationScheduleConfig> {
  const defaults = cloneDefaultLocationSchedules();
  const result: Record<string, CompanyLocationScheduleConfig> = {};

  // Ensure built-in presets always exist and hydrate cleanly
  for (const [key, def] of Object.entries(defaults)) {
    const raw = settings?.locationSchedules?.[key];
    const workingDays = normalizeWorkingDaysArray(raw?.workingDays, def.workingDays);
    const officeStartTime = isValidHHmm(raw?.officeStartTime) ? raw.officeStartTime.trim() : def.officeStartTime;
    const officeEndTime = isValidHHmm(raw?.officeEndTime) ? raw.officeEndTime.trim() : def.officeEndTime;
    const gracePeriodMinutes =
      typeof raw?.gracePeriodMinutes === 'number' && Number.isFinite(raw.gracePeriodMinutes)
        ? Math.max(0, Math.min(180, raw.gracePeriodMinutes))
        : def.gracePeriodMinutes;
    const halfDayMinHours =
      typeof raw?.halfDayMinHours === 'number' && Number.isFinite(raw.halfDayMinHours)
        ? Math.max(0.5, Math.min(12, raw.halfDayMinHours))
        : def.halfDayMinHours;
    const fullDayMinHours =
      typeof raw?.fullDayMinHours === 'number' && Number.isFinite(raw.fullDayMinHours)
        ? Math.max(1, Math.min(16, raw.fullDayMinHours))
        : def.fullDayMinHours;

    result[key] = {
      key,
      companyId: def.companyId,
      location: def.location,
      timezone: resolveSafeTimezoneForLocation(raw?.timezone || def.timezone, def.location),
      currency: enforceCompanyCurrency(def.companyId, raw?.currency || def.currency),
      workingDays,
      weeklyOffDays: computeWeeklyOffDays(workingDays),
      officeStartTime,
      officeEndTime,
      gracePeriodMinutes,
      halfDayMinHours,
      fullDayMinHours,
      dayOverrides: normalizeDayOverridesMap(raw?.dayOverrides, def.dayOverrides),
    };
  }

  // Also preserve any custom additional location keys configured by Super Admin
  if (settings?.locationSchedules && typeof settings.locationSchedules === 'object') {
    for (const [rawKey, raw] of Object.entries(settings.locationSchedules)) {
      if (!raw || typeof raw !== 'object' || result[rawKey]) continue;
      const companyId = normalizeCompanyId(raw.companyId);
      const location = normalizeCanonicalLocationName(raw.location || rawKey.split('__')[1] || 'India');
      const normalizedKey = makeLocationScheduleKey(companyId, location);
      if (result[normalizedKey]) continue;
      const fallbackDays = location === 'Dubai, UAE' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6];
      const workingDays = normalizeWorkingDaysArray(raw.workingDays, fallbackDays);
      result[normalizedKey] = {
        key: normalizedKey,
        companyId,
        location,
        timezone: resolveSafeTimezoneForLocation(raw.timezone, location),
        currency: enforceCompanyCurrency(companyId, raw.currency || (location === 'Dubai, UAE' ? 'AED' : 'INR')),
        workingDays,
        weeklyOffDays: computeWeeklyOffDays(workingDays),
        officeStartTime: isValidHHmm(raw.officeStartTime) ? raw.officeStartTime.trim() : '09:30',
        officeEndTime: isValidHHmm(raw.officeEndTime) ? raw.officeEndTime.trim() : '18:30',
        gracePeriodMinutes:
          typeof raw.gracePeriodMinutes === 'number' && Number.isFinite(raw.gracePeriodMinutes)
            ? Math.max(0, Math.min(180, raw.gracePeriodMinutes))
            : 15,
        halfDayMinHours:
          typeof raw.halfDayMinHours === 'number' && Number.isFinite(raw.halfDayMinHours)
            ? Math.max(0.5, Math.min(12, raw.halfDayMinHours))
            : 4,
        fullDayMinHours:
          typeof raw.fullDayMinHours === 'number' && Number.isFinite(raw.fullDayMinHours)
            ? Math.max(1, Math.min(16, raw.fullDayMinHours))
            : 8,
        dayOverrides: normalizeDayOverridesMap(raw.dayOverrides, {}),
      };
    }
  }

  return result;
}

export function getLocationScheduleConfig(
  companyId?: string | null,
  location?: string | null,
  settings?: ScheduleSettingsLike | null
): CompanyLocationScheduleConfig {
  const normalizedCompany = normalizeCompanyId(companyId);
  const canonicalLoc = normalizeCanonicalLocationName(location);
  const key = makeLocationScheduleKey(normalizedCompany, canonicalLoc);
  const all = normalizeLocationSchedulesMap(settings);

  if (all[key]) return all[key];

  // Fallback for an unconfigured location (e.g. a non-India/non-Dubai custom branch)
  const rawLocPreset = settings?.locations?.find((l) => {
    const name = typeof l === 'string' ? l : l?.name;
    return String(name || '').trim().toLowerCase() === canonicalLoc.toLowerCase();
  });
  const locPreset = typeof rawLocPreset === 'object' && rawLocPreset !== null ? rawLocPreset : undefined;
  const tz = resolveSafeTimezoneForLocation(locPreset?.timezone, canonicalLoc);
  const fallbackDays = normalizeWorkingDaysArray(
    settings?.workingDays,
    canonicalLoc === 'Dubai, UAE' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6]
  );

  return {
    key,
    companyId: normalizedCompany,
    location: canonicalLoc,
    timezone: tz,
    currency: enforceCompanyCurrency(normalizedCompany, locPreset?.currency || settings?.currency || 'INR'),
    workingDays: fallbackDays,
    weeklyOffDays: computeWeeklyOffDays(fallbackDays),
    officeStartTime: isValidHHmm(settings?.officeStartTime) ? settings!.officeStartTime!.trim() : '09:30',
    officeEndTime: isValidHHmm(settings?.officeEndTime) ? settings!.officeEndTime!.trim() : '18:30',
    gracePeriodMinutes:
      typeof settings?.gracePeriodMinutes === 'number' ? Math.max(0, settings.gracePeriodMinutes) : 15,
    halfDayMinHours: typeof settings?.halfDayMinHours === 'number' ? Math.max(0.5, settings.halfDayMinHours) : 4,
    fullDayMinHours: typeof settings?.fullDayMinHours === 'number' ? Math.max(1, settings.fullDayMinHours) : 8,
    dayOverrides: canonicalLoc === 'India' ? { '6': { ...DEFAULT_INDIA_SATURDAY_OVERRIDE } } : {},
  };
}

export function computeEffectiveDayThresholds(params: {
  scheduledMinutes: number;
  baseHalfDayMinHours: number;
  baseFullDayMinHours: number;
  overrideHalfDayMinHours?: number;
  overrideFullDayMinHours?: number;
}): { halfDayMinHours: number; fullDayMinHours: number } {
  const scheduledHours = Math.max(0, params.scheduledMinutes / 60);
  const baseHalf = Math.max(0.5, params.baseHalfDayMinHours);
  const baseFull = Math.max(1, params.baseFullDayMinHours);

  if (params.scheduledMinutes <= 0) {
    return { halfDayMinHours: baseHalf, fullDayMinHours: baseFull };
  }

  let effectiveHalf =
    typeof params.overrideHalfDayMinHours === 'number' && params.overrideHalfDayMinHours > 0
      ? params.overrideHalfDayMinHours
      : baseHalf;

  let effectiveFull =
    typeof params.overrideFullDayMinHours === 'number' && params.overrideFullDayMinHours > 0
      ? params.overrideFullDayMinHours
      : baseFull;

  // On shorter shifts (such as Saturday 09:30-16:00 = 6.5h), scale full/half day thresholds
  // unless an explicit override is already smaller than or fits the scheduled duration.
  if (scheduledHours < baseFull) {
    if (!(typeof params.overrideHalfDayMinHours === 'number' && params.overrideHalfDayMinHours > 0)) {
      effectiveHalf = Math.min(baseHalf, Math.max(1, Number((scheduledHours * 0.5).toFixed(2))));
    }
    if (!(typeof params.overrideFullDayMinHours === 'number' && params.overrideFullDayMinHours > 0)) {
      // Standard full-shift buffer is ~1h on a 9h day (540 - 480 = 60m); keep proportional buffer
      const bufferHours = Math.max(0.5, Math.min(1.25, 9 - baseFull));
      effectiveFull = Math.max(
        effectiveHalf + 0.5,
        Math.min(baseFull, Number((scheduledHours - bufferHours).toFixed(2)))
      );
    }
  }

  // Ensure fullDay never exceeds scheduledHours when shift itself is shorter than fullDay
  effectiveFull = Math.min(effectiveFull, Math.max(effectiveHalf, Number(scheduledHours.toFixed(2))));
  return {
    halfDayMinHours: Number(effectiveHalf.toFixed(2)),
    fullDayMinHours: Number(effectiveFull.toFixed(2)),
  };
}

export function resolveEmployeeScheduleForDate(
  employee?: ScheduleEmployeeLike | null,
  settings?: ScheduleSettingsLike | null,
  dateStrOrDow?: string | number | Date | null
): ResolvedDaySchedule {
  const companyId = normalizeCompanyId(employee?.companyId);
  const location = normalizeCanonicalLocationName(employee?.location, {
    currency: employee?.currency,
    timezone: employee?.timezone,
  });
  const locConfig = getLocationScheduleConfig(companyId, location, settings);

  const timezone = resolveSafeTimezoneForLocation(employee?.timezone || locConfig.timezone, location);
  const currency = enforceCompanyCurrency(companyId, employee?.currency || locConfig.currency);

  let dateStr = '';
  let dayOfWeek = 1;
  if (typeof dateStrOrDow === 'number' && Number.isInteger(dateStrOrDow) && dateStrOrDow >= 0 && dateStrOrDow <= 6) {
    dayOfWeek = dateStrOrDow;
    dateStr = getTodayDateStringInTz(timezone);
  } else if (dateStrOrDow instanceof Date) {
    dateStr = getTodayDateStringInTz(timezone, dateStrOrDow);
    dayOfWeek = parseDateToDayOfWeek(dateStr);
  } else if (typeof dateStrOrDow === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStrOrDow.trim())) {
    dateStr = dateStrOrDow.trim();
    dayOfWeek = parseDateToDayOfWeek(dateStr);
  } else {
    dateStr = getTodayDateStringInTz(timezone);
    dayOfWeek = parseDateToDayOfWeek(dateStr);
  }

  const workingDays =
    Array.isArray(employee?.workingDays) && employee!.workingDays!.length > 0
      ? normalizeWorkingDaysArray(employee!.workingDays!, locConfig.workingDays)
      : [...locConfig.workingDays];
  const weeklyOffDays = computeWeeklyOffDays(workingDays);
  const isWorkingDay = workingDays.includes(dayOfWeek);
  const isWeeklyOff = !isWorkingDay;

  const hasEmpStartOverride = isValidHHmm(employee?.officeStartTime);
  const hasEmpEndOverride = isValidHHmm(employee?.officeEndTime);
  const hasEmpGraceOverride =
    typeof employee?.gracePeriodMinutes === 'number' && Number.isFinite(employee.gracePeriodMinutes);
  const hasEmpHalfOverride =
    typeof employee?.halfDayMinHours === 'number' && Number.isFinite(employee.halfDayMinHours);
  const hasEmpFullOverride =
    typeof employee?.fullDayMinHours === 'number' && Number.isFinite(employee.fullDayMinHours);

  const dayOverride = locConfig.dayOverrides?.[String(dayOfWeek)];
  const useDayOverride = Boolean(
    isWorkingDay &&
      dayOverride?.enabled &&
      !hasEmpStartOverride &&
      !hasEmpEndOverride
  );

  const officeStartTime = hasEmpStartOverride
    ? employee!.officeStartTime!.trim()
    : useDayOverride && isValidHHmm(dayOverride?.startTime)
      ? dayOverride!.startTime.trim()
      : locConfig.officeStartTime;

  const officeEndTime = hasEmpEndOverride
    ? employee!.officeEndTime!.trim()
    : useDayOverride && isValidHHmm(dayOverride?.endTime)
      ? dayOverride!.endTime.trim()
      : locConfig.officeEndTime;

  const gracePeriodMinutes = hasEmpGraceOverride
    ? Math.max(0, Number(employee!.gracePeriodMinutes))
    : locConfig.gracePeriodMinutes;

  const baseHalfDayMinHours = hasEmpHalfOverride
    ? Math.max(0.5, Number(employee!.halfDayMinHours))
    : locConfig.halfDayMinHours;

  const baseFullDayMinHours = hasEmpFullOverride
    ? Math.max(1, Number(employee!.fullDayMinHours))
    : locConfig.fullDayMinHours;

  const startMins = hhmmToMinutes(officeStartTime);
  const endMins = hhmmToMinutes(officeEndTime);
  const rawScheduledMinutes = isWorkingDay && endMins > startMins ? endMins - startMins : 0;

  const { halfDayMinHours, fullDayMinHours } = computeEffectiveDayThresholds({
    scheduledMinutes: rawScheduledMinutes,
    baseHalfDayMinHours,
    baseFullDayMinHours,
    overrideHalfDayMinHours: useDayOverride ? dayOverride?.halfDayMinHours : undefined,
    overrideFullDayMinHours: useDayOverride ? dayOverride?.fullDayMinHours : undefined,
  });

  const scheduleSource: ScheduleResolutionSource =
    hasEmpStartOverride || hasEmpEndOverride
      ? 'employee_override'
      : useDayOverride
        ? 'company_location_day_override'
        : 'company_location_default';

  const companyLegalName =
    settings?.companies?.[companyId]?.legalName?.trim() || DEFAULT_COMPANIES[companyId].legalName;
  const formattedStartTime = formatHHmm12Hour(officeStartTime);
  const formattedEndTime = formatHHmm12Hour(officeEndTime);

  return {
    companyId,
    companyShortName: getCompanyShortName(companyId),
    companyLegalName,
    location: locConfig.location,
    timezone,
    currency,
    dateStr,
    dayOfWeek,
    dayName: DAY_NAMES_FULL[dayOfWeek] || 'Day',
    dayShortName: DAY_NAMES_SHORT[dayOfWeek] || 'Day',
    isWorkingDay,
    isWeeklyOff,
    isDayOverrideApplied: useDayOverride,
    officeStartTime,
    officeEndTime,
    gracePeriodMinutes,
    halfDayMinHours,
    fullDayMinHours,
    baseHalfDayMinHours,
    baseFullDayMinHours,
    scheduledMinutes: rawScheduledMinutes,
    scheduledHours: Number((rawScheduledMinutes / 60).toFixed(2)),
    workingDays,
    weeklyOffDays,
    scheduleSource,
    formattedStartTime,
    formattedEndTime,
    formattedWindow: isWorkingDay ? `${formattedStartTime} – ${formattedEndTime}` : 'Weekly Off',
  };
}

export interface EvaluatedAttendanceTimings {
  isLate: boolean;
  lateByMinutes: number;
  isEarlyDeparture: boolean;
  earlyDepartureMinutes: number;
  workingMinutes: number;
  expectedMinutes: number;
  scheduledEndTime: string;
  status: 'Present' | 'Late' | 'Half Day' | 'Incomplete Attendance';
}

export function evaluateAttendanceTimings(params: {
  punchInHHmm?: string;
  punchOutHHmm?: string;
  punchInIso?: string;
  punchOutIso?: string;
  schedule: Pick<
    ResolvedDaySchedule,
    | 'timezone'
    | 'officeStartTime'
    | 'officeEndTime'
    | 'gracePeriodMinutes'
    | 'fullDayMinHours'
    | 'scheduledMinutes'
  >;
}): EvaluatedAttendanceTimings {
  const tz = resolveSafeTimezoneForLocation(params.schedule.timezone);
  const inHHmm = isValidHHmm(params.punchInHHmm)
    ? params.punchInHHmm.trim()
    : params.punchInIso
      ? utcIsoToLocalHHmm(params.punchInIso, tz)
      : '';
  const outHHmm = isValidHHmm(params.punchOutHHmm)
    ? params.punchOutHHmm.trim()
    : params.punchOutIso
      ? utcIsoToLocalHHmm(params.punchOutIso, tz)
      : '';

  const startMins = hhmmToMinutes(params.schedule.officeStartTime);
  const endMins = hhmmToMinutes(params.schedule.officeEndTime);
  const grace = Math.max(0, Number(params.schedule.gracePeriodMinutes || 0));

  let isLate = false;
  let lateByMinutes = 0;
  if (inHHmm) {
    const actualInMins = hhmmToMinutes(inHHmm);
    const diff = actualInMins - startMins;
    if (diff > grace) {
      isLate = true;
      lateByMinutes = diff;
    }
  }

  let workingMinutes = 0;
  if (params.punchInIso && params.punchOutIso) {
    const startMs = new Date(params.punchInIso).getTime();
    const endMs = new Date(params.punchOutIso).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
      workingMinutes = Math.max(0, Math.round((endMs - startMs) / 60000));
    }
  } else if (inHHmm && outHHmm) {
    const diffMins = hhmmToMinutes(outHHmm) - hhmmToMinutes(inHHmm);
    if (diffMins >= 0) {
      workingMinutes = diffMins;
    }
  }

  let isEarlyDeparture = false;
  let earlyDepartureMinutes = 0;
  if (outHHmm && endMins > 0) {
    const actualOutMins = hhmmToMinutes(outHHmm);
    if (actualOutMins < endMins) {
      isEarlyDeparture = true;
      earlyDepartureMinutes = endMins - actualOutMins;
    }
  }

  const fullDayMinMinutes = Math.round(Math.max(1, params.schedule.fullDayMinHours) * 60);
  let status: EvaluatedAttendanceTimings['status'] = 'Incomplete Attendance';
  if (inHHmm && outHHmm) {
    if (workingMinutes < fullDayMinMinutes) {
      status = 'Half Day';
    } else if (isLate) {
      status = 'Late';
    } else {
      status = 'Present';
    }
  } else if (inHHmm) {
    status = isLate ? 'Late' : 'Present';
  }

  return {
    isLate,
    lateByMinutes,
    isEarlyDeparture,
    earlyDepartureMinutes,
    workingMinutes,
    expectedMinutes: params.schedule.scheduledMinutes,
    scheduledEndTime: params.schedule.officeEndTime,
    status,
  };
}
