export interface WaterReminderPreferences {
  enabled: boolean;
  soundEnabled: boolean;
  intervalMinutes: number;
}

export const DEFAULT_WATER_REMINDER_INTERVAL_MINUTES = 60;
export const WATER_REMINDER_AUTO_DISMISS_MS = 15_000;
export const WATER_REMINDER_INTERVAL_OPTIONS = [15, 30, 45, 60, 90, 120] as const;

export const DEFAULT_WATER_REMINDER_PREFERENCES: WaterReminderPreferences = {
  enabled: true,
  soundEnabled: true,
  intervalMinutes: DEFAULT_WATER_REMINDER_INTERVAL_MINUTES,
};

const STORAGE_KEY_PREFIX = 'talentgrade_water_reminder_prefs_v1_';

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function getWaterReminderStorageKey(userKey: string): string {
  return `${STORAGE_KEY_PREFIX}${userKey.trim() || 'default'}`;
}

export function normalizeWaterReminderPreferences(
  raw?: Partial<WaterReminderPreferences> | null
): WaterReminderPreferences {
  const intervalRaw = Number(raw?.intervalMinutes);
  const validInterval =
    Number.isFinite(intervalRaw) && intervalRaw >= 1 && intervalRaw <= 240
      ? Math.round(intervalRaw)
      : DEFAULT_WATER_REMINDER_INTERVAL_MINUTES;

  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : true,
    soundEnabled: typeof raw?.soundEnabled === 'boolean' ? raw.soundEnabled : true,
    intervalMinutes: validInterval,
  };
}

export function loadWaterReminderPreferences(userKey: string): WaterReminderPreferences {
  if (!hasStorage() || !userKey.trim()) {
    return { ...DEFAULT_WATER_REMINDER_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(getWaterReminderStorageKey(userKey));
    if (!raw) return { ...DEFAULT_WATER_REMINDER_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<WaterReminderPreferences>;
    return normalizeWaterReminderPreferences(parsed);
  } catch {
    return { ...DEFAULT_WATER_REMINDER_PREFERENCES };
  }
}

export function saveWaterReminderPreferences(
  userKey: string,
  preferences: Partial<WaterReminderPreferences>
): WaterReminderPreferences {
  const current = loadWaterReminderPreferences(userKey);
  const next = normalizeWaterReminderPreferences({
    ...current,
    ...preferences,
  });
  if (hasStorage() && userKey.trim()) {
    try {
      window.localStorage.setItem(getWaterReminderStorageKey(userKey), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
  return next;
}

export type ReminderDispatchMode = 'in_app_popup' | 'browser_notification' | 'skip_duplicate' | 'disabled';

export interface ReminderCycleEvaluation {
  mode: ReminderDispatchMode;
  nextDueAtMs: number;
  markCycleFired: number | null;
}

/**
 * Pure state evaluation used by WaterReminderProvider to decide whether a due cycle
 * should trigger an in-app popup, a background browser notification, or be skipped to
 * avoid duplicate alerts on tab switches.
 */
export function evaluateWaterReminderTrigger(params: {
  enabled: boolean;
  nowMs: number;
  dueAtMs: number;
  lastFiredDueAtMs: number | null;
  popupAlreadyVisible: boolean;
  intervalMinutes: number;
  isDocumentHidden: boolean;
  browserNotificationGranted: boolean;
}): ReminderCycleEvaluation {
  if (!params.enabled) {
    return { mode: 'disabled', nextDueAtMs: 0, markCycleFired: null };
  }

  const intervalMs = Math.max(1, params.intervalMinutes) * 60_000;

  if (params.nowMs < params.dueAtMs) {
    return { mode: 'skip_duplicate', nextDueAtMs: params.dueAtMs, markCycleFired: null };
  }

  if (params.popupAlreadyVisible || params.lastFiredDueAtMs === params.dueAtMs) {
    return { mode: 'skip_duplicate', nextDueAtMs: params.dueAtMs, markCycleFired: null };
  }

  const nextDueAtMs = params.nowMs + intervalMs;

  if (params.isDocumentHidden && params.browserNotificationGranted) {
    return {
      mode: 'browser_notification',
      nextDueAtMs,
      markCycleFired: params.dueAtMs,
    };
  }

  if (params.isDocumentHidden && !params.browserNotificationGranted) {
    // Wait until user brings the HRMS tab back to foreground so the 15s popup isn't missed
    return {
      mode: 'skip_duplicate',
      nextDueAtMs: params.dueAtMs,
      markCycleFired: null,
    };
  }

  return {
    mode: 'in_app_popup',
    nextDueAtMs,
    markCycleFired: params.dueAtMs,
  };
}
