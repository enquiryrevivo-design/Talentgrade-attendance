import React from 'react';
import { Bell, BellOff, CheckCircle2, Clock, Droplets, Play, Volume2, VolumeX } from 'lucide-react';
import { useWaterReminder } from '../context/WaterReminderContext';
import { useToast } from './Toast';
import { WATER_REMINDER_INTERVAL_OPTIONS } from '../lib/waterReminderService';

export function WaterReminderPreferencesCard() {
  const {
    preferences,
    browserPermission,
    updatePreferences,
    triggerTestReminder,
    requestBrowserPermission,
  } = useWaterReminder();
  const { showToast } = useToast();

  const handleToggleEnabled = (checked: boolean) => {
    updatePreferences({ enabled: checked });
    showToast(
      checked ? 'Hourly Water Reminders enabled.' : 'Hourly Water Reminders paused.',
      'info'
    );
  };

  const handleToggleSound = (checked: boolean) => {
    updatePreferences({ soundEnabled: checked });
    showToast(
      checked ? 'Water reminder sound turned on.' : 'Water reminder sound muted.',
      'info'
    );
  };

  const handleIntervalChange = (minutes: number) => {
    updatePreferences({ intervalMinutes: minutes });
    showToast(`Water reminder interval set to every ${minutes} minutes.`, 'success');
  };

  const handleRequestBrowserPermission = async () => {
    const res = await requestBrowserPermission();
    if (res === 'granted') {
      showToast('Browser notifications allowed for background water reminders.', 'success');
    } else if (res === 'denied') {
      showToast(
        'Browser notifications are blocked. In-app water reminders will still appear while the portal is active.',
        'info'
      );
    }
  };

  return (
    <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-100">
              Hourly Water Reminder
            </h2>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-2xl">
            Receive a gentle hydration reminder while logged in (default every 60 minutes), with optional chime and background-tab browser alerts.
          </p>
        </div>

        <button
          type="button"
          onClick={triggerTestReminder}
          disabled={!preferences.enabled}
          className="min-h-[38px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          Preview Reminder
        </button>
      </div>

      <div className="grid sm:grid-cols-3 gap-3 pt-1 text-xs">
        <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
          <div className="min-w-0">
            <div className="font-semibold text-zinc-950 dark:text-zinc-100">
              Enable Reminders
            </div>
            <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">
              {preferences.enabled ? 'Active while logged in' : 'Currently disabled'}
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.enabled}
            onChange={(e) => handleToggleEnabled(e.target.checked)}
            className="w-4 h-4 accent-[#B5121B] shrink-0"
          />
        </label>

        <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 cursor-pointer">
          <div className="min-w-0 flex items-center gap-2.5">
            {preferences.soundEnabled ? (
              <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            ) : (
              <VolumeX className="w-4 h-4 text-zinc-400 shrink-0" />
            )}
            <div>
              <div className="font-semibold text-zinc-950 dark:text-zinc-100">
                Notification Sound
              </div>
              <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                {preferences.soundEnabled ? 'Sound On' : 'Muted'}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            disabled={!preferences.enabled}
            checked={preferences.soundEnabled}
            onChange={(e) => handleToggleSound(e.target.checked)}
            className="w-4 h-4 accent-[#B5121B] shrink-0 disabled:opacity-50"
          />
        </label>

        <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-1.5">
          <label
            htmlFor="water-reminder-interval"
            className="flex items-center gap-1.5 font-semibold text-zinc-950 dark:text-zinc-100"
          >
            <Clock className="w-3.5 h-3.5 text-zinc-500" />
            Reminder Interval
          </label>
          <select
            id="water-reminder-interval"
            disabled={!preferences.enabled}
            value={preferences.intervalMinutes}
            onChange={(e) => handleIntervalChange(Number(e.target.value))}
            className="w-full min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono text-xs disabled:opacity-50"
          >
            {WATER_REMINDER_INTERVAL_OPTIONS.map((mins) => (
              <option key={mins} value={mins}>
                Every {mins} minutes{mins === 60 ? ' (Default)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Browser background notification status (never auto-requested) */}
      <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          {browserPermission === 'granted' ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Background-tab browser notifications are active. Clicking an alert focuses this portal.</span>
            </>
          ) : browserPermission === 'denied' ? (
            <>
              <BellOff className="w-4 h-4 text-zinc-400 shrink-0" />
              <span>Browser notifications are blocked; in-app reminders continue whenever the portal tab is active.</span>
            </>
          ) : browserPermission === 'default' ? (
            <>
              <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Optional: allow browser notifications to be reminded even when this tab is in the background.</span>
            </>
          ) : (
            <>
              <Bell className="w-4 h-4 text-zinc-400 shrink-0" />
              <span>In-app popup reminders appear whenever the portal tab is active.</span>
            </>
          )}
        </div>

        {browserPermission === 'default' && (
          <button
            type="button"
            onClick={handleRequestBrowserPermission}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5" />
            Allow Browser Alerts
          </button>
        )}
      </div>
    </section>
  );
}
