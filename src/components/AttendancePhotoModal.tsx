import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Trash2, X } from 'lucide-react';
import {
  AttendancePhoto,
  AttendanceRecord,
  resolveAttendancePhotoDisplayState,
} from '../types/hr';
import { formatTimeDisplay } from '../lib/hrService';

export interface AttendancePhotoModalData {
  record: AttendanceRecord;
  inPhoto?: AttendancePhoto | null;
  outPhoto?: AttendancePhoto | null;
}

interface AttendancePhotoModalProps {
  data: AttendancePhotoModalData | null;
  fallbackTimezone: string;
  canDeleteRetainedPhoto: boolean;
  onClose: () => void;
  onDeletePhoto: (photoId: string, side: 'in' | 'out') => Promise<void>;
}

export function AttendancePhotoModal({
  data,
  fallbackTimezone,
  canDeleteRetainedPhoto,
  onClose,
  onDeletePhoto,
}: AttendancePhotoModalProps) {
  const [deletingSide, setDeletingSide] = useState<'in' | 'out' | null>(null);

  useEffect(() => {
    if (!data || typeof document === 'undefined') return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [data, onClose]);

  useEffect(() => {
    setDeletingSide(null);
  }, [data?.record.id]);

  if (!data || typeof document === 'undefined') return null;

  const handleDelete = async (photoId: string, side: 'in' | 'out') => {
    setDeletingSide(side);
    try {
      await onDeletePhoto(photoId, side);
    } finally {
      setDeletingSide(null);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="attendance-photo-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center overflow-hidden overscroll-none tg-modal-backdrop pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[calc(92dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] sm:max-h-[90dvh] tg-modal-panel"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 sm:py-3.5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <div className="min-w-0">
            <h3
              id="attendance-photo-modal-title"
              className="text-[13px] sm:text-sm font-semibold leading-snug text-zinc-950 dark:text-zinc-100"
            >
              Attendance Photographs · {data.record.employeeName} ({data.record.date})
            </h3>
            <p className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {data.record.timezone || 'Asia/Kolkata'} · Stored securely in TalentGrade
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] shrink-0 flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 sm:p-5 flex-1 min-h-0 overflow-y-auto overscroll-contain grid grid-cols-1 min-[520px]:grid-cols-2 gap-3 sm:gap-5 items-start">
          {(['in', 'out'] as const).map((side) => {
            const photo = side === 'in' ? data.inPhoto : data.outPhoto;
            const time = side === 'in' ? data.record.punchInTime : data.record.punchOutTime;
            const photoId =
              side === 'in' ? data.record.punchInPhotoId : data.record.punchOutPhotoId;
            const expiredFlag =
              side === 'in'
                ? data.record.punchInPhotoExpired
                : data.record.punchOutPhotoExpired;
            const display = resolveAttendancePhotoDisplayState({
              photoId,
              photoDataUrl: photo?.dataUrl,
              expiredFlag,
              recordDate: data.record.date,
              referenceTime: time,
            });

            return (
              <div key={side} className="flex flex-col gap-1.5 sm:gap-2 min-w-0">
                <div className="flex items-center justify-between gap-2 text-xs font-medium shrink-0">
                  <span className="text-zinc-900 dark:text-zinc-100">
                    {side === 'in' ? 'Punch-In Photo' : 'Punch-Out Photo'}
                  </span>
                  <span className="font-mono text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                    {formatTimeDisplay(time, data.record.timezone || fallbackTimezone)}
                  </span>
                </div>
                {display.status === 'available' && photo ? (
                  <div className="flex flex-col gap-1.5 sm:gap-2 min-w-0">
                    <div className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-950/70 overflow-hidden flex items-center justify-center">
                      <img
                        src={display.dataUrl}
                        alt={`${side === 'in' ? 'Punch-in' : 'Punch-out'} attendance`}
                        referrerPolicy="no-referrer"
                        className="w-full h-auto max-h-[calc(46dvh-0.5*(env(safe-area-inset-top,0px)+env(safe-area-inset-bottom,0px))-8.25rem)] min-[520px]:max-h-[calc(90dvh-11.5rem)] object-contain block"
                      />
                    </div>
                    {canDeleteRetainedPhoto && (
                      <button
                        type="button"
                        disabled={deletingSide === side}
                        onClick={() => handleDelete(photo.id, side)}
                        className="self-start inline-flex items-center gap-1.5 min-h-[32px] py-1 text-xs text-[#B5121B] dark:text-red-400 hover:underline disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{deletingSide === side ? 'Deleting...' : 'Delete Retained Photo'}</span>
                      </button>
                    )}
                  </div>
                ) : display.status === 'expired' ? (
                  <div className="w-full aspect-[4/3] max-h-[calc(46dvh-0.5*(env(safe-area-inset-top,0px)+env(safe-area-inset-bottom,0px))-8.25rem)] min-[520px]:max-h-[calc(90dvh-11.5rem)] rounded-xl border border-dashed border-amber-300 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/20 flex flex-col items-center justify-center p-4 text-center gap-2">
                    <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                      {display.message}
                    </span>
                  </div>
                ) : (
                  <div className="w-full aspect-[4/3] max-h-[calc(46dvh-0.5*(env(safe-area-inset-top,0px)+env(safe-area-inset-bottom,0px))-8.25rem)] min-[520px]:max-h-[calc(90dvh-11.5rem)] rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 flex items-center justify-center p-4 text-center text-xs text-zinc-400">
                    {display.message}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}
