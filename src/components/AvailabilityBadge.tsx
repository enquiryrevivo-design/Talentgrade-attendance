import React from 'react';
import {
  AVAILABILITY_STATUS_META,
  EffectiveAvailabilityStatus,
  ResolvedAvailability,
  formatAvailabilityExpiryRemaining,
} from '../types/hr';

interface AvailabilityBadgeProps {
  resolved?: ResolvedAvailability | null;
  status?: EffectiveAvailabilityStatus;
  customMessage?: string;
  expiresAtIso?: string;
  nowMs?: number;
  size?: 'xs' | 'sm' | 'md';
  showMessage?: boolean;
  showExpiry?: boolean;
  dotOnly?: boolean;
  className?: string;
}

export function AvailabilityBadge({
  resolved,
  status,
  customMessage,
  expiresAtIso,
  nowMs,
  size = 'sm',
  showMessage = false,
  showExpiry = false,
  dotOnly = false,
  className = '',
}: AvailabilityBadgeProps) {
  const effectiveStatus: EffectiveAvailabilityStatus =
    resolved?.effectiveStatus || status || 'Offline';
  const meta = AVAILABILITY_STATUS_META[effectiveStatus] || AVAILABILITY_STATUS_META.Offline;
  const msg = customMessage !== undefined ? customMessage : resolved?.customMessage || '';
  const expiryIso = expiresAtIso !== undefined ? expiresAtIso : resolved?.expiresAtIso || '';
  const remaining =
    showExpiry && expiryIso && effectiveStatus !== 'Available' && effectiveStatus !== 'Offline'
      ? formatAvailabilityExpiryRemaining(expiryIso, nowMs)
      : '';

  if (dotOnly) {
    const dotDim = size === 'xs' ? 'w-2 h-2' : size === 'md' ? 'w-3 h-3' : 'w-2.5 h-2.5';
    return (
      <span
        title={msg ? `${meta.label} — ${msg}` : meta.label}
        aria-label={meta.label}
        className={`inline-block rounded-full ${dotDim} ${meta.dotClass} ring-2 ring-white dark:ring-zinc-900 ${className}`}
      />
    );
  }

  const textSize =
    size === 'xs' ? 'text-[11px]' : size === 'md' ? 'text-xs' : 'text-[11px]';
  const dotSize = size === 'xs' ? 'w-1.5 h-1.5' : size === 'md' ? 'w-2.5 h-2.5' : 'w-2 h-2';

  return (
    <span
      className={`inline-flex ${showMessage ? 'items-center' : 'flex-wrap items-center'} gap-x-1.5 gap-y-0.5 min-w-0 max-w-full ${textSize} ${className}`}
      title={msg ? `${meta.label}: ${msg}` : meta.label}
    >
      <span className={`rounded-full shrink-0 ${dotSize} ${meta.dotClass}`} aria-hidden="true" />
      <span className={`font-medium ${showMessage ? 'whitespace-nowrap' : 'break-words'} ${meta.textClass}`}>
        {meta.label}
      </span>
      {remaining && (
        <span className="text-[10px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 whitespace-nowrap">
          ({remaining})
        </span>
      )}
      {showMessage && msg && (
        <span className="text-zinc-500 dark:text-zinc-400 truncate min-w-0">
          — {msg}
        </span>
      )}
    </span>
  );
}
