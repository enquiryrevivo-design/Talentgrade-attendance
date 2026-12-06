import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

interface PopoverCoordinates {
  left: number;
  width: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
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
  const [coords, setCoords] = useState<PopoverCoordinates | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setSelectedStatus(myResolved?.baseStatus || 'Available');
      setMessageInput(myRecord?.customMessage || '');
      setExpiryPreset(myRecord?.expiryPreset || 'manual');
    }
  }, [open, myResolved?.baseStatus, myRecord?.customMessage, myRecord?.expiryPreset]);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current || containerRef.current;
    if (!triggerEl || typeof window === 'undefined') return;

    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const edgeMargin = 12;
    const gap = 8;
    const isMobile = vw < 640;

    // Mobile strictly respects min(320px, calc(100vw - 24px)); desktop preserves 340px
    const width = isMobile
      ? Math.max(220, Math.min(320, vw - edgeMargin * 2))
      : Math.min(340, vw - edgeMargin * 2);

    const effectiveAlign = isMobile ? 'left' : align;
    const idealLeft = effectiveAlign === 'right' ? rect.right - width : rect.left;
    const left = Math.max(edgeMargin, Math.min(idealLeft, vw - width - edgeMargin));

    const spaceBelow = vh - rect.bottom - edgeMargin - gap;
    const spaceAbove = rect.top - edgeMargin - gap;

    const preferUp = dropdownDirection === 'up';
    const openUp = preferUp
      ? !(spaceAbove < 280 && spaceBelow > spaceAbove)
      : spaceBelow < 300 && spaceAbove > spaceBelow;

    if (openUp) {
      const bottom = Math.max(edgeMargin, vh - rect.top + gap);
      const maxHeight = Math.max(180, vh - bottom - edgeMargin);
      setCoords({ left, width, bottom, maxHeight });
    } else {
      const top = Math.max(edgeMargin, Math.min(rect.bottom + gap, vh - 200));
      const maxHeight = Math.max(180, vh - top - edgeMargin);
      setCoords({ left, width, top, maxHeight });
    }
  }, [align, dropdownDirection]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition, selectedStatus]);

  useEffect(() => {
    if (!open) return;

    const handleResizeOrScroll = (e: Event) => {
      if (e.type === 'scroll' && panelRef.current && panelRef.current.contains(e.target as Node)) {
        return;
      }
      updatePosition();
    };

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        (containerRef.current && containerRef.current.contains(target)) ||
        (panelRef.current && panelRef.current.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    window.addEventListener('keydown', handleKey);

    return () => {
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open, updatePosition]);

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

  const popoverPanel =
    open && coords && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Update availability status"
            style={{
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
            }}
            className="fixed z-[70] w-[min(320px,calc(100vw-24px))] sm:w-[340px] max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-3.5 space-y-3 tg-dropdown-enter"
          >
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-zinc-100 dark:border-zinc-800">
              <div className="min-w-0">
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
                className="min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px] -mr-1 -mt-1 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 shrink-0"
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
                    className={`w-full min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs transition-colors ${
                      isCurrent
                        ? `${meta.bgClass} ${meta.borderClass} border font-semibold`
                        : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/70 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotClass}`} />
                      <span className="text-zinc-900 dark:text-zinc-100 break-words">
                        {meta.label}
                      </span>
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
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
                  <label className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1">
                    <MessageSquare className="w-3 h-3 text-zinc-400 shrink-0" />
                    <span>Status Note (optional)</span>
                  </label>
                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    {messageInput && (
                      <button
                        type="button"
                        onClick={handleClearMessage}
                        className="text-[11px] sm:text-[10px] font-medium text-[#B5121B] dark:text-red-400 hover:underline px-1"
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
                  className="w-full min-w-0 min-h-[40px] sm:min-h-[36px] px-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm sm:text-xs text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-[#B5121B]"
                />
              </div>

              {selectedStatus !== 'Offline' && selectedStatus !== 'Available' && (
                <div className="min-w-0">
                  <label className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 inline-flex items-center gap-1 mb-1">
                    <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
                    <span>Auto-reset back to Available</span>
                  </label>
                  <select
                    value={expiryPreset}
                    onChange={(e) => setExpiryPreset(e.target.value as AvailabilityExpiryPreset)}
                    className="w-full min-w-0 max-w-full min-h-[40px] sm:min-h-[36px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm sm:text-xs text-zinc-950 dark:text-zinc-100"
                  >
                    {AVAILABILITY_EXPIRY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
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
                    className="min-h-[40px] sm:min-h-[34px] px-3 sm:px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs sm:text-[11px] font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center justify-center gap-1 whitespace-nowrap hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" />
                    Reset
                  </button>
                )}
                <button
                  type="submit"
                  disabled={updating || messageInput.trim().length > MAX_AVAILABILITY_MESSAGE_LENGTH}
                  className="flex-1 min-w-[140px] min-h-[40px] sm:min-h-[34px] px-3 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {updating ? 'Saving...' : 'Save Status'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )
      : null;

  if (variant === 'menu') {
    return (
      <div ref={containerRef} className="relative min-w-0">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((p) => !p)}
          aria-expanded={open}
          className="w-full min-w-0 min-h-[40px] sm:min-h-[34px] px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 hover:border-zinc-300 dark:hover:border-zinc-700 flex items-center justify-between gap-2 text-left transition-colors"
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
      <div ref={containerRef} className="relative inline-block max-w-full">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((p) => !p)}
          aria-expanded={open}
          className={`max-w-full min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl border ${meta.borderClass} ${meta.bgClass} inline-flex items-center gap-2.5 text-left transition-all hover:shadow-sm`}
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
    <div ref={containerRef} className="relative inline-block max-w-full">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-expanded={open}
        className="max-w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-[#B5121B] inline-flex items-center gap-2 text-xs transition-colors"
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
