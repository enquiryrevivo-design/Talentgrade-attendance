import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import {
  bindWaterReminderAudioUnlock,
  playWaterReminderChime,
} from '../lib/waterReminderAudio';
import {
  DEFAULT_WATER_REMINDER_PREFERENCES,
  evaluateWaterReminderTrigger,
  loadWaterReminderPreferences,
  saveWaterReminderPreferences,
  WATER_REMINDER_AUTO_DISMISS_MS,
  WaterReminderPreferences,
} from '../lib/waterReminderService';

export type BrowserNotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

interface WaterReminderContextValue {
  preferences: WaterReminderPreferences;
  visible: boolean;
  popupKey: number;
  browserPermission: BrowserNotificationPermissionState;
  updatePreferences: (patch: Partial<WaterReminderPreferences>) => void;
  toggleMute: () => void;
  acknowledgeReminder: () => void;
  dismissReminder: () => void;
  triggerTestReminder: () => void;
  requestBrowserPermission: () => Promise<BrowserNotificationPermissionState>;
}

const WaterReminderContext = createContext<WaterReminderContextValue | undefined>(undefined);

function getBrowserPermissionState(): BrowserNotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as BrowserNotificationPermissionState;
}

export function WaterReminderProvider({ children }: { children: React.ReactNode }) {
  const { employee } = useAuth();
  const userKey = employee?.uid || employee?.id || '';

  const [preferences, setPreferences] = useState<WaterReminderPreferences>(() =>
    userKey ? loadWaterReminderPreferences(userKey) : { ...DEFAULT_WATER_REMINDER_PREFERENCES }
  );
  const [visible, setVisible] = useState(false);
  const [popupKey, setPopupKey] = useState(0);
  const [browserPermission, setBrowserPermission] = useState<BrowserNotificationPermissionState>(() =>
    getBrowserPermissionState()
  );

  const mainTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeBrowserNotifRef = useRef<Notification | null>(null);

  const dueAtMsRef = useRef<number>(0);
  const lastFiredDueAtMsRef = useRef<number | null>(null);
  const visibleRef = useRef<boolean>(false);
  const prefsRef = useRef<WaterReminderPreferences>(preferences);
  const userKeyRef = useRef<string>(userKey);

  prefsRef.current = preferences;
  visibleRef.current = visible;
  userKeyRef.current = userKey;

  const clearMainTimer = useCallback(() => {
    if (mainTimerRef.current !== null) {
      clearTimeout(mainTimerRef.current);
      mainTimerRef.current = null;
    }
  }, []);

  const clearAutoDismissTimer = useCallback(() => {
    if (autoDismissTimerRef.current !== null) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
  }, []);

  const closeActiveBrowserNotification = useCallback(() => {
    if (activeBrowserNotifRef.current) {
      try {
        activeBrowserNotifRef.current.close();
      } catch {
        // Ignore browser notification close errors
      }
      activeBrowserNotifRef.current = null;
    }
  }, []);

  const scheduleTimeoutForDueAt = useCallback(
    (dueAtMs: number, checkFn: () => void) => {
      clearMainTimer();
      if (!userKeyRef.current || !prefsRef.current.enabled || dueAtMs <= 0) return;
      const delayMs = Math.max(1000, dueAtMs - Date.now());
      mainTimerRef.current = setTimeout(() => {
        mainTimerRef.current = null;
        checkFn();
      }, delayMs);
    },
    [clearMainTimer]
  );

  const showInAppPopup = useCallback(() => {
    clearAutoDismissTimer();
    visibleRef.current = true;
    setVisible(true);
    setPopupKey((k) => k + 1);
    void playWaterReminderChime(prefsRef.current.soundEnabled);

    autoDismissTimerRef.current = setTimeout(() => {
      autoDismissTimerRef.current = null;
      visibleRef.current = false;
      setVisible(false);
    }, WATER_REMINDER_AUTO_DISMISS_MS);
  }, [clearAutoDismissTimer]);

  const showBackgroundNotification = useCallback(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    closeActiveBrowserNotification();
    try {
      const notif = new Notification('Time to drink some water! Stay hydrated 💧', {
        body: 'Take a quick sip and keep yourself refreshed.',
        icon: '/pwa-192x192.png',
        badge: '/badge-72x72.png',
        tag: 'talentgrade-water-reminder',
      });
      notif.onclick = () => {
        try {
          window.focus();
          notif.close();
        } catch {
          // Ignore focus errors
        }
      };
      activeBrowserNotifRef.current = notif;
      void playWaterReminderChime(prefsRef.current.soundEnabled);
    } catch {
      // Fallback safely if browser blocks Notification constructor
    }
  }, [closeActiveBrowserNotification]);

  const checkDueAndDispatch = useCallback(() => {
    if (!userKeyRef.current || !prefsRef.current.enabled) {
      clearMainTimer();
      return;
    }

    const nowMs = Date.now();
    const isHidden =
      typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false;
    const notifGranted =
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted';

    const evaluation = evaluateWaterReminderTrigger({
      enabled: prefsRef.current.enabled,
      nowMs,
      dueAtMs: dueAtMsRef.current,
      lastFiredDueAtMs: lastFiredDueAtMsRef.current,
      popupAlreadyVisible: visibleRef.current,
      intervalMinutes: prefsRef.current.intervalMinutes,
      isDocumentHidden: isHidden,
      browserNotificationGranted: notifGranted,
    });

    if (evaluation.mode === 'disabled') {
      clearMainTimer();
      return;
    }

    if (evaluation.mode === 'browser_notification') {
      lastFiredDueAtMsRef.current = evaluation.markCycleFired;
      dueAtMsRef.current = evaluation.nextDueAtMs;
      showBackgroundNotification();
      scheduleTimeoutForDueAt(evaluation.nextDueAtMs, checkDueAndDispatch);
      return;
    }

    if (evaluation.mode === 'in_app_popup') {
      lastFiredDueAtMsRef.current = evaluation.markCycleFired;
      dueAtMsRef.current = evaluation.nextDueAtMs;
      showInAppPopup();
      scheduleTimeoutForDueAt(evaluation.nextDueAtMs, checkDueAndDispatch);
      return;
    }

    // skip_duplicate: if still waiting for future dueAtMs, ensure single timer is armed
    if (nowMs < dueAtMsRef.current && mainTimerRef.current === null) {
      scheduleTimeoutForDueAt(dueAtMsRef.current, checkDueAndDispatch);
    }
  }, [clearMainTimer, scheduleTimeoutForDueAt, showBackgroundNotification, showInAppPopup]);

  const resetCycleTimer = useCallback(
    (intervalMinutes: number) => {
      const intervalMs = Math.max(1, intervalMinutes) * 60_000;
      const nextDue = Date.now() + intervalMs;
      dueAtMsRef.current = nextDue;
      lastFiredDueAtMsRef.current = null;
      scheduleTimeoutForDueAt(nextDue, checkDueAndDispatch);
    },
    [checkDueAndDispatch, scheduleTimeoutForDueAt]
  );

  // Sync user preferences on login/logout
  useEffect(() => {
    if (!userKey) {
      clearMainTimer();
      clearAutoDismissTimer();
      closeActiveBrowserNotification();
      dueAtMsRef.current = 0;
      lastFiredDueAtMsRef.current = null;
      visibleRef.current = false;
      setVisible(false);
      setPreferences({ ...DEFAULT_WATER_REMINDER_PREFERENCES });
      return;
    }

    const loaded = loadWaterReminderPreferences(userKey);
    prefsRef.current = loaded;
    setPreferences(loaded);
    setBrowserPermission(getBrowserPermissionState());
  }, [userKey, clearMainTimer, clearAutoDismissTimer, closeActiveBrowserNotification]);

  // Bind audio unlock after first user gesture while logged in
  useEffect(() => {
    if (!userKey) return;
    return bindWaterReminderAudioUnlock();
  }, [userKey]);

  // Manage single active timer & visibility listener per logged-in user session
  useEffect(() => {
    if (!userKey || !preferences.enabled) {
      clearMainTimer();
      clearAutoDismissTimer();
      closeActiveBrowserNotification();
      if (visibleRef.current) {
        visibleRef.current = false;
        setVisible(false);
      }
      return;
    }

    resetCycleTimer(preferences.intervalMinutes);

    const handleVisibilityOrFocus = () => {
      setBrowserPermission(getBrowserPermissionState());
      checkDueAndDispatch();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      clearMainTimer();
      clearAutoDismissTimer();
      closeActiveBrowserNotification();
    };
  }, [
    userKey,
    preferences.enabled,
    preferences.intervalMinutes,
    resetCycleTimer,
    checkDueAndDispatch,
    clearMainTimer,
    clearAutoDismissTimer,
    closeActiveBrowserNotification,
  ]);

  const updatePreferences = useCallback(
    (patch: Partial<WaterReminderPreferences>) => {
      const targetKey = userKeyRef.current;
      const next = targetKey
        ? saveWaterReminderPreferences(targetKey, patch)
        : { ...prefsRef.current, ...patch };
      prefsRef.current = next;
      setPreferences(next);
    },
    []
  );

  const toggleMute = useCallback(() => {
    updatePreferences({ soundEnabled: !prefsRef.current.soundEnabled });
  }, [updatePreferences]);

  const acknowledgeReminder = useCallback(() => {
    clearAutoDismissTimer();
    closeActiveBrowserNotification();
    visibleRef.current = false;
    setVisible(false);
    if (userKeyRef.current && prefsRef.current.enabled) {
      resetCycleTimer(prefsRef.current.intervalMinutes);
    }
  }, [clearAutoDismissTimer, closeActiveBrowserNotification, resetCycleTimer]);

  const dismissReminder = useCallback(() => {
    clearAutoDismissTimer();
    closeActiveBrowserNotification();
    visibleRef.current = false;
    setVisible(false);
  }, [clearAutoDismissTimer, closeActiveBrowserNotification]);

  const triggerTestReminder = useCallback(() => {
    if (!userKeyRef.current) return;
    showInAppPopup();
  }, [showInAppPopup]);

  const requestBrowserPermission = useCallback(async (): Promise<BrowserNotificationPermissionState> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      return 'unsupported';
    }
    if (Notification.permission === 'granted' || Notification.permission === 'denied') {
      const current = Notification.permission as BrowserNotificationPermissionState;
      setBrowserPermission(current);
      return current;
    }
    try {
      const result = (await Notification.requestPermission()) as BrowserNotificationPermissionState;
      setBrowserPermission(result);
      return result;
    } catch {
      const fallback = getBrowserPermissionState();
      setBrowserPermission(fallback);
      return fallback;
    }
  }, []);

  return (
    <WaterReminderContext.Provider
      value={{
        preferences,
        visible,
        popupKey,
        browserPermission,
        updatePreferences,
        toggleMute,
        acknowledgeReminder,
        dismissReminder,
        triggerTestReminder,
        requestBrowserPermission,
      }}
    >
      {children}
    </WaterReminderContext.Provider>
  );
}

export function useWaterReminder() {
  const ctx = useContext(WaterReminderContext);
  if (!ctx) {
    throw new Error('useWaterReminder must be used within WaterReminderProvider');
  }
  return ctx;
}
