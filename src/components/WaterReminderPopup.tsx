import React from 'react';
import { Check, Volume2, VolumeX, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWaterReminder } from '../context/WaterReminderContext';

function WaterGlassIllustration() {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="w-8 h-8 shrink-0"
    >
      {/* Glass silhouette */}
      <path
        d="M13 10H35L32.2 38.2C32.06 39.78 30.74 41 29.15 41H18.85C17.26 41 15.94 39.78 15.8 38.2L13 10Z"
        className="fill-sky-100/80 dark:fill-sky-950/60 stroke-sky-600 dark:stroke-sky-400"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Water fill inside glass */}
      <path
        d="M15.4 22.5C18.2 21.3 21.1 23.6 24 22.5C26.9 21.4 29.8 23.4 32.6 22.5L31.4 37.3C31.3 38.4 30.35 39.2 29.25 39.2H18.75C17.65 39.2 16.7 38.4 16.6 37.3L15.4 22.5Z"
        className="fill-sky-500/85 dark:fill-sky-400/80"
      />
      {/* Rim highlight */}
      <ellipse
        cx="24"
        cy="10"
        rx="11"
        ry="2.2"
        className="fill-white/75 dark:fill-zinc-900/75 stroke-sky-600 dark:stroke-sky-400"
        strokeWidth="1.6"
      />
      {/* Subtle glass reflection */}
      <path
        d="M17.5 16L18.8 34.5"
        className="stroke-white/70 dark:stroke-sky-200/60"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {/* Water droplet */}
      <path
        d="M38.5 7.5C38.5 7.5 41.5 11.1 41.5 13.1C41.5 14.76 40.16 16.1 38.5 16.1C36.84 16.1 35.5 14.76 35.5 13.1C35.5 11.1 38.5 7.5 38.5 7.5Z"
        className="fill-sky-500 dark:fill-sky-400"
      />
    </svg>
  );
}

export function WaterReminderPopup() {
  const { employee } = useAuth();
  const {
    visible,
    popupKey,
    preferences,
    acknowledgeReminder,
    dismissReminder,
    toggleMute,
  } = useWaterReminder();

  if (!employee || !visible) return null;

  return (
    <aside
      key={popupKey}
      role="status"
      aria-live="polite"
      aria-label="Hourly water reminder"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 right-4 z-[70] w-[calc(100vw-2rem)] max-w-[356px] pointer-events-auto tg-toast-enter"
    >
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-4 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-900/60 flex items-center justify-center shrink-0">
              <WaterGlassIllustration />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 leading-snug">
                  Time to drink some water! Stay hydrated 💧
                </h3>
                <div className="flex items-center gap-0.5 shrink-0 -mt-1 -mr-1">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={
                      preferences.soundEnabled
                        ? 'Mute water reminder sound'
                        : 'Unmute water reminder sound'
                    }
                    title={
                      preferences.soundEnabled
                        ? 'Sound On · Click to mute'
                        : 'Sound Muted · Click to unmute'
                    }
                    className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {preferences.soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-zinc-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={dismissReminder}
                    aria-label="Dismiss water reminder"
                    className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                Take a quick sip and keep yourself refreshed.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-0.5">
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 font-mono tabular-nums">
              Every {preferences.intervalMinutes}m
            </span>
            <button
              type="button"
              onClick={acknowledgeReminder}
              className="min-h-[38px] px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              Done, Thanks!
            </button>
          </div>
        </div>

        {/* 15-second auto-dismiss indicator */}
        <div className="h-[3px] w-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
          <div className="h-full w-full bg-sky-500/80 dark:bg-sky-400/80 tg-water-countdown" />
        </div>
      </div>
    </aside>
  );
}
