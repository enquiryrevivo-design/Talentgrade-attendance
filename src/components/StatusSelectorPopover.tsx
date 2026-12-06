import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Clock, MessageSquare, RotateCcw, X } from 'lucide-react';
import {
  AVAILABILITY_EXPIRY_OPTIONS,
  AVAILABILITY_MANUAL_STATUSES,
  AVAILABILITY_STATUS_META,
  AvailabilityExpiryPreset,
  AvailabilityStatus,
  MAX_AVAILABILITY_MESSAGE_LENGTH,
  formatAvailabilityExpiryRemaining,
} from '../types/hr';
import { useAvailability } from '../context/AvailabilityContext';
import { useToast } from './Toast';
import { AvailabilityBadge } from './AvailabilityBadge';

interface StatusSelectorPopoverProps {
  variant?: 'card' | 'compact' | 'menu';
  dropdownDirection?: 'up' | 'down';
  align?: 'left' | 'right';
  onStatusSaved?: () => void;
}

export function StatusSelectorPopover({
  variant = 'compact',
  dropdownDirection = 'down',
  align = 'left',
  onStatusSaved,
}: StatusSelectorPopoverProps) {
  const {
    myRecord,
    myResolved,
    updating,
    nowMs,
    updateMyStatus,
    clearMyStatusMessage,
  } = useAvailability();
  const { showToast } = useToast();

  const [open, setOpen] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<AvailabilityStatus>(
    myResolved?.baseStatus || 'Available'
  );
  const [messageInput, setMessageInput] = useState<string>(myRecord?.customMessage || '');
  const [expiryPreset, setExpiryPreset] = useState<AvailabilityExpiryPreset>(
    myRecord?.expiryPreset || 'manual'
  );

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setSelectedStatus(myResolved?.baseStatus || 'Available');
      setMessageInput(myRecord?.customMessage || '');
      setExpiryPreset(myRecord?.expiryPreset || 'manual');
    }
  }, [open, myResolved?.baseStatus, myRecord?.customMessage, myRecord?.expiryPreset]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const effectiveStatus = myResolved?.effectiveStatus || 'Available';
  const activeMessage = myResolved?.customMessage || '';
  const remainingLabel =
    myResolved?.expiresAtIso && effectiveStatus !== 'Available' && effectiveStatus !== 'Offline'
      ? formatAvailabilityExpiryRemaining(myResolved.expiresAtIso, nowMs)
      : '';

  const handleQuickStatusPick = async (nextStatus: AvailabilityStatus) => {
    setSelectedStatus(nextStatus);
    const nextPreset: AvailabilityExpiryPreset = nextStatus === 'Offline' ? 'manual' : expiryPreset;
    try {
      await updateMyStatus({
        status: nextStatus,
        customMessage: messageInput.trim().slice(0, MAX_AVAILABILITY_MESSAGE_LENGTH),
        expiryPreset: nextPreset,
      });
      showToast(`Status set to ${nextStatus}`, 'success');
      onStatusSaved?.();
      setOpen(false);
    } catch {
      // Toast handled inside context
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = messageInput.trim();
    if (trimmed.length > MAX_AVAILABILITY_MESSAGE_LENGTH) {
      showToast(
        `Status message must be ${MAX_AVAILABILITY_MESSAGE_LENGTH} characters or less.`,
        'error'
      );
      return;
    }
    try {
      await updateMyStatus({
        status: selectedStatus,
        customMessage: trimmed,
        expiryPreset: selectedStatus === 'Offline' ? 'manual' : expiryPreset,
      });
      showToast('Availability status updated.', 'success');
      onStatusSaved?.();
      setOpen(false);
    } catch {
      // Toast handled inside context
    }
  };

  const handleClearMessage = async () => {
    setMessageInput('');
    if (myRecord?.customMessage) {
      try {
        await clearMyStatusMessage();
        showToast('Status message cleared.', 'info');
        onStatusSaved?.();
      } catch {
        // Toast handled inside context
      }
    }
  };

  const panelPositionClass =
    dropdownDirection === 'up'
      ? 'bottom-full mb-2'
      : 'top-full mt-2';
  const alignClass = align === 'right' ? 'right-0' : 'left-0';

  const popoverPanel = open ? (
    <div
      role="dialog"
      aria-label="Update availability status"
      className={`absolute z-50 ${panelPositionClass} ${alignClass} w-[310px] sm:w-[340px] max-w-[calc(100vw-2rem)] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl p-3.5 space-y-3 tg-dropdown-panel`}
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-100 dark:border-zinc-800">
        <div>
          <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100">
            Set Your Availability
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Instant update visible to your authorized team
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close status menu"
          className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {myResolved?.isSystemDerived && (
        <div className="px-2.5 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/70 text-[11px] text-sky-800 dark:text-sky-300">
          System status is currently <span className="font-semibold">{effectiveStatus}</span>.
          {effectiveStatus === 'On Leave'
            ? ' Normal availability restores automatically when you punch in upon return.'
            : ''}
        </div>
      )}

      {/* 7 Personal Statuses */}
      <div className="grid grid-cols-1 gap-1" role="listbox" aria-label="Availability options">
        {AVAILABILITY_MANUAL_STATUSES.map((st) => {
          const meta = AVAILABILITY_STATUS_META[st];
          const isCurrent = selectedStatus === st;
          return (
            <button
              key={st}
              type="button"
              disabled={updating}
              onClick={() => handleQuickStatusPick(st)}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition-colors ${
                isCurrent
                  ? `${meta.bgClass} ${meta.borderClass} border font-semibold`
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/70 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotClass}`} />
                <span className="truncate text-zinc-900 dark:text-zinc-100">{meta.label}</span>
              </span>
              {isCurrent && <Check className={`w-3.5 h-3.5 shrink-0 ${meta.textClass}`} />}
            </button>
          );
        })}
      </div>

      {/* Custom Message + Expiry Form */}
      <form
        onSubmit={handleSaveDetails}
        className="pt-2.5 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5"
      >
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1">
              <MessageSquare className="w-3 h-3 text-zinc-400" />
              Status Note (optional)
            </label>
            <div className="flex items-center gap-2">
              {messageInput && (
                <button
                  type="button"
                  onClick={handleClearMessage}
                  className="text-[10px] font-medium text-[#B5121B] dark:text-red-400 hover:underline"
                >
                  Clear
                </button>
              )}
              <span
                className={`text-[10px] font-mono tabular-nums ${
                  messageInput.length > MAX_AVAILABILITY_MESSAGE_LENGTH
                    ? 'text-[#B5121B] font-semibold'
                    : 'text-zinc-400'
                }`}
              >
                {messageInput.length}/{MAX_AVAILABILITY_MESSAGE_LENGTH}
              </span>
            </div>
          </div>
          <input
            type="text"
            maxLength={MAX_AVAILABILITY_MESSAGE_LENGTH}
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            placeholder="e.g. Working on payroll, In client call..."
            className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:border-[#B5121B]"
          />
        </div>

        {selectedStatus !== 'Offline' && selectedStatus !== 'Available' && (
          <div>
            <label className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1 mb-1">
              <Clock className="w-3 h-3 text-zinc-400" />
              Auto-reset back to Available
            </label>
            <select
              value={expiryPreset}
              onChange={(e) => setExpiryPreset(e.target.value as AvailabilityExpiryPreset)}
              className="w-full min-h-[36px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            >
              {AVAILABILITY_EXPIRY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-2 pt-0.5">
          {selectedStatus !== 'Available' && (
            <button
              type="button"
              disabled={updating}
              onClick={() => {
                setMessageInput('');
                setExpiryPreset('manual');
                void updateMyStatus({
                  status: 'Available',
                  customMessage: '',
                  expiryPreset: 'manual',
                }).then(() => {
                  showToast('Reset to Available', 'success');
                  onStatusSaved?.();
                  setOpen(false);
                });
              }}
              className="min-h-[34px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
          <button
            type="submit"
            disabled={updating || messageInput.trim().length > MAX_AVAILABILITY_MESSAGE_LENGTH}
            className="flex-1 min-h-[34px] px-3 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold disabled:opacity-50 transition-colors"
          >
            {updating ? 'Saving...' : 'Save Status'}
          </button>
        </div>
      </form>
    </div>
  ) : null;

  if (variant === 'menu') {
    return (
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((p) => !p)}
          aria-expanded={open}
          className="w-full min-h-[34px] px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 hover:border-zinc-300 dark:hover:border-zinc-700 flex items-center justify-between gap-2 text-left transition-colors"
        >
          <AvailabilityBadge
            resolved={myResolved}
            nowMs={nowMs}
            size="xs"
            showMessage
          />
          <ChevronDown
            className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
        {popoverPanel}
      </div>
    );
  }

  if (variant === 'card') {
    const meta = myResolved?.meta || AVAILABILITY_STATUS_META.Available;
    return (
      <div ref={containerRef} className="relative inline-block">
        <button
          type="button"
          onClick={() => setOpen((p) => !p)}
          aria-expanded={open}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl border ${meta.borderClass} ${meta.bgClass} inline-flex items-center gap-2.5 text-left transition-all hover:shadow-sm`}
        >
          <AvailabilityBadge
            resolved={myResolved}
            nowMs={nowMs}
            size="md"
            showExpiry
          />
          {activeMessage && (
            <span className="hidden sm:inline text-xs text-zinc-600 dark:text-zinc-300 max-w-[200px] truncate">
              · {activeMessage}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
        {remainingLabel && (
          <span className="sr-only">{remainingLabel}</span>
        )}
        {popoverPanel}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-expanded={open}
        className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-[#B5121B] inline-flex items-center gap-2 text-xs transition-colors"
      >
        <AvailabilityBadge resolved={myResolved} nowMs={nowMs} size="sm" showExpiry />
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {popoverPanel}
    </div>
  );
}
