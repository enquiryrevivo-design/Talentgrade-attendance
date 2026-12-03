import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  HardDrive,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import {
  ATTENDANCE_PHOTO_RETENTION_DAYS,
  AttendancePhotoCleanupLog,
  AttendancePhotoRetentionState,
  formatStorageBytes,
} from '../types/hr';
import {
  fetchAttendancePhotoRetentionSummary,
  triggerAttendancePhotoCleanup,
} from '../lib/attendanceRetentionService';
import { useToast } from './Toast';

function formatDateTime(iso?: string): string {
  if (!iso) return 'Not yet executed';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function AttendancePhotoRetentionPanel() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<AttendancePhotoRetentionState | null>(null);
  const [logs, setLogs] = useState<AttendancePhotoCleanupLog[]>([]);
  const [cutoffIso, setCutoffIso] = useState<string>('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAttendancePhotoRetentionSummary();
      setState(res.state);
      setLogs(res.recentLogs || []);
      setCutoffIso(res.cutoffIso);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load retention metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleRunCleanupNow = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const result = await triggerAttendancePhotoCleanup('manual');
      setState(result.state);
      setCutoffIso(result.cutoffIso);
      await loadSummary();
      if (result.failedCount > 0) {
        showToast(
          `Cleanup finished with ${result.failedCount} failed deletion(s). Deleted ${result.deletedCount} expired photos (${formatStorageBytes(result.freedBytes)} freed).`,
          'error'
        );
      } else {
        showToast(
          `Retention cleanup completed: ${result.deletedCount} expired photo(s) deleted, ${formatStorageBytes(result.freedBytes)} freed.`,
          'success'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to run attendance photo cleanup.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setRunning(false);
    }
  };

  const statusTone =
    state?.status === 'Completed'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900'
      : state?.status === 'Completed with Errors' || state?.status === 'Failed'
      ? 'bg-red-50 text-[#B5121B] border-red-200 dark:bg-red-950/30 dark:text-red-300 dark:border-red-900'
      : 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700';

  return (
    <div className="space-y-5 max-w-5xl text-xs">
      {/* Header Card */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Camera className="w-4 h-4 text-[#B5121B]" />
              <h2 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-100">
                Attendance Photo Retention
              </h2>
              <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${statusTone}`}>
                {running ? 'Running' : state?.status || 'Idle'}
              </span>
            </div>
            <p className="text-zinc-500 dark:text-zinc-400">
              Mandatory {ATTENDANCE_PHOTO_RETENTION_DAYS}-day retention policy across all companies and employees. Punch-in, punch-out, and regularization verification photos older than {ATTENDANCE_PHOTO_RETENTION_DAYS} days are permanently removed automatically once per day while attendance logs, hours, GPS, and payroll remain intact.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadSummary}
              disabled={loading || running}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleRunCleanupNow}
              disabled={running || loading}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {running ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {running ? 'Running Cleanup...' : 'Run Cleanup Now'}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-[#B5121B] dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Primary Metrics Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Retention Policy</div>
            <div className="text-lg font-mono font-bold text-zinc-950 dark:text-zinc-100">
              {state?.retentionDays ?? ATTENDANCE_PHOTO_RETENTION_DAYS} days
            </div>
            <div className="text-[11px] text-zinc-500">Enforced via server clock</div>
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Total Attendance Photos Stored</div>
            <div className="text-lg font-mono font-bold tabular-nums text-zinc-950 dark:text-zinc-100">
              {loading && !state ? '—' : state?.totalStoredPhotos ?? 0}
            </div>
            <div className="text-[11px] text-zinc-500">
              {state
                ? `${state.totalPunchPhotos} punch · ${state.totalRegularizationPhotos} regularization`
                : 'Scanning...'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
              <HardDrive className="w-3 h-3" />
              Storage Space Used
            </div>
            <div className="text-lg font-mono font-bold tabular-nums text-zinc-950 dark:text-zinc-100">
              {loading && !state ? '—' : formatStorageBytes(state?.storageBytesUsed ?? 0)}
            </div>
            <div className="text-[11px] text-zinc-500">Attendance photo payload</div>
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-1">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
              <Trash2 className="w-3 h-3" />
              Deleted in Last Cleanup
            </div>
            <div className="text-lg font-mono font-bold tabular-nums text-zinc-950 dark:text-zinc-100">
              {loading && !state ? '—' : state?.deletedLastCleanup ?? 0}
            </div>
            <div className="text-[11px] text-zinc-500">
              Lifetime removed: {state?.deletedTotalLifetime ?? 0}
            </div>
          </div>
        </div>

        {/* Schedule & Status Details */}
        <div className="grid sm:grid-cols-3 gap-3.5">
          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-1">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Last Cleanup Date &amp; Time
            </div>
            <div className="font-mono font-semibold text-zinc-950 dark:text-zinc-100">
              {formatDateTime(state?.lastCleanupAtIso)}
            </div>
            {state?.lastRunMode && (
              <div className="text-[11px] text-zinc-500">
                Mode: {state.lastRunMode === 'manual' ? 'Manual (Super Admin)' : 'Scheduled Daily'}
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-1">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              Next Scheduled Cleanup
            </div>
            <div className="font-mono font-semibold text-zinc-950 dark:text-zinc-100">
              {formatDateTime(state?.nextScheduledCleanupIso)}
            </div>
            <div className="text-[11px] text-zinc-500">
              Cutoff: {cutoffIso ? formatDateTime(cutoffIso) : 'Server time - 30 days'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-1">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Failed Deletions</div>
            <div
              className={`font-mono font-semibold text-sm ${
                (state?.failedDeletionsCount ?? 0) > 0
                  ? 'text-[#B5121B] dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {state?.failedDeletionsCount ?? 0} failed item(s)
            </div>
            <div className="text-[11px] text-zinc-500">
              {(state?.failedDeletionsCount ?? 0) > 0
                ? 'Automatically retried on next cleanup run'
                : 'No pending deletion failures'}
            </div>
          </div>
        </div>

        {/* Protection Guarantee Notice */}
        <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="text-[11px] text-zinc-600 dark:text-zinc-300 space-y-0.5">
            <div className="font-semibold text-zinc-950 dark:text-zinc-100">
              Protected Files &amp; Attendance Data Integrity
            </div>
            <p>
              Manual and automatic cleanups strictly verify attendance-photo metadata and age (&gt;30 days via server clock). Employee profile photos, expense receipts, asset photos, company logos, onboarding/lifecycle files, announcement attachments, leave attachments, and all attendance timestamps/hours/payroll records are never modified or deleted.
            </p>
          </div>
        </div>

        {/* Failed Deletions Details (if any) */}
        {state && state.failedDeletions.length > 0 && (
          <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/20 space-y-2">
            <div className="font-semibold text-[#B5121B] dark:text-red-400">
              Pending Retry Queue ({state.failedDeletions.length})
            </div>
            <div className="space-y-1 max-h-40 overflow-y-auto font-mono text-[11px]">
              {state.failedDeletions.map((f, idx) => (
                <div key={`${f.id}_${idx}`} className="flex flex-wrap justify-between gap-2">
                  <span>
                    {f.collection}/{f.id} {f.date ? `(${f.date})` : ''}
                  </span>
                  <span className="text-[#B5121B] dark:text-red-300">{f.reason}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Recent Cleanup Runs */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <h3 className="font-semibold text-sm text-zinc-950 dark:text-zinc-100">
            Recent Retention Cleanup Runs
          </h3>
          <span className="text-[11px] text-zinc-500">{logs.length} recorded run(s)</span>
        </div>

        {logs.length === 0 ? (
          <div className="p-6 text-center text-zinc-500 dark:text-zinc-400">
            No cleanup executions recorded yet. Click &ldquo;Run Cleanup Now&rdquo; or wait for the automatic daily schedule.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4 font-medium">Run Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Trigger</th>
                  <th className="py-2.5 px-4 font-medium text-right">Scanned</th>
                  <th className="py-2.5 px-4 font-medium text-right">Deleted</th>
                  <th className="py-2.5 px-4 font-medium text-right">Failed</th>
                  <th className="py-2.5 px-4 font-medium text-right">Freed</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                      {formatDateTime(log.runAtIso)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">
                        {log.mode === 'manual' ? 'Manual' : 'Daily Auto'}
                      </div>
                      <div className="text-[11px] text-zinc-500">{log.triggeredByName}</div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{log.scannedCount}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-zinc-950 dark:text-zinc-100">
                      {log.deletedCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      <span className={log.failedCount > 0 ? 'text-[#B5121B] font-semibold' : 'text-zinc-500'}>
                        {log.failedCount}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatStorageBytes(log.freedBytes)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-medium">
                      <span
                        className={
                          log.status === 'Completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-[#B5121B] dark:text-red-400'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
