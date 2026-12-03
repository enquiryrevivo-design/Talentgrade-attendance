import { auth } from './firebase';
import {
  AttendancePhotoCleanupLog,
  AttendancePhotoCleanupMode,
  AttendancePhotoRetentionState,
  shouldTriggerDailyAutoCleanup,
} from '../types/hr';

async function fetchWithAuth(url: string, init: RequestInit = {}): Promise<Response> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required.');
  }

  const send = async (forceRefresh: boolean) => {
    const token = await user.getIdToken(forceRefresh);
    return fetch(url, {
      ...init,
      headers: {
        ...(init.headers || {}),
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
  };

  let res = await send(false);
  if (res.status === 401) {
    res = await send(true);
  }
  return res;
}

export interface RetentionSummaryResponse {
  ok: boolean;
  state: AttendancePhotoRetentionState;
  recentLogs: AttendancePhotoCleanupLog[];
  serverTimeIso: string;
  cutoffIso: string;
  schedulerActive?: boolean;
}

export interface RetentionCleanupResponse {
  ok: boolean;
  skippedDueToRecentRun?: boolean;
  serverTimeIso: string;
  cutoffIso: string;
  retentionDays: number;
  scannedCount: number;
  deletedCount: number;
  failedCount: number;
  freedBytes: number;
  state: AttendancePhotoRetentionState;
  log?: AttendancePhotoCleanupLog;
}

export async function fetchAttendancePhotoRetentionSummary(): Promise<RetentionSummaryResponse> {
  const res = await fetchWithAuth('/api/attendance-photos/retention-status', {
    method: 'GET',
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load photo retention summary (HTTP ${res.status})`);
  }
  return data as RetentionSummaryResponse;
}

export async function triggerAttendancePhotoCleanup(
  mode: AttendancePhotoCleanupMode = 'manual'
): Promise<RetentionCleanupResponse> {
  const res = await fetchWithAuth('/api/attendance-photos/cleanup', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || `Attendance photo cleanup failed (HTTP ${res.status})`);
  }
  return data as RetentionCleanupResponse;
}

let inFlightDailyAutoSweep: Promise<void> | null = null;
let lastAutoAttemptEpochMs = 0;

/**
 * Triggers the idempotent daily 30-day retention cleanup once per 24h when an active
 * Super Admin session opens the portal (respects server clock + Firebase Starter Tier rules).
 */
export async function ensureDailyAttendancePhotoCleanup(): Promise<void> {
  if (inFlightDailyAutoSweep) return inFlightDailyAutoSweep;
  const nowLocal = Date.now();
  // Avoid redundant status network calls within 15 minutes in the same browser session
  if (nowLocal - lastAutoAttemptEpochMs < 15 * 60 * 1000) return;

  inFlightDailyAutoSweep = (async () => {
    lastAutoAttemptEpochMs = Date.now();
    try {
      const summary = await fetchAttendancePhotoRetentionSummary();
      const serverNowMs = Date.parse(summary.serverTimeIso) || Date.now();
      const needsSweep =
        summary.state.failedDeletionsCount > 0 ||
        shouldTriggerDailyAutoCleanup(summary.state.lastCleanupAtIso, serverNowMs, 24);
      if (needsSweep) {
        await triggerAttendancePhotoCleanup('scheduled_daily');
      }
    } catch {
      // Non-blocking background maintenance check
    } finally {
      inFlightDailyAutoSweep = null;
    }
  })();

  return inFlightDailyAutoSweep;
}
