export const ATTENDANCE_PHOTO_RETENTION_DAYS = 30;
export const ATTENDANCE_PHOTO_RETENTION_MS = ATTENDANCE_PHOTO_RETENTION_DAYS * 24 * 60 * 60 * 1000;
export const EXPIRED_PHOTO_PLACEHOLDER = 'Photo expired - Retention period completed';

export const NON_ATTENDANCE_MEDIA_ASSET_TYPES = [
  'company_logo',
  'profile_photo',
  'expense_receipt',
  'asset_photo',
  'onboarding_document',
  'lifecycle_attachment',
  'promotion_document',
  'announcement_attachment',
] as const;

export const NON_ATTENDANCE_MEDIA_ASSET_TYPE_SET = new Set<string>(NON_ATTENDANCE_MEDIA_ASSET_TYPES);

export type AttendancePhotoCleanupMode = 'manual' | 'scheduled_daily';

export type AttendancePhotoRetentionStatus =
  | 'Idle'
  | 'Running'
  | 'Completed'
  | 'Completed with Errors'
  | 'Failed';

export interface AttendancePhotoCleanupFailure {
  id: string;
  collection: 'attendancePhotos' | 'mediaAssets';
  employeeId?: string;
  date?: string;
  reason: string;
  failedAtIso: string;
}

export interface AttendancePhotoRetentionState {
  id: string;
  retentionDays: number;
  totalStoredPhotos: number;
  totalPunchPhotos: number;
  totalRegularizationPhotos: number;
  storageBytesUsed: number;
  deletedLastCleanup: number;
  deletedTotalLifetime: number;
  lastCleanupAtIso?: string;
  nextScheduledCleanupIso?: string;
  failedDeletionsCount: number;
  failedDeletions: AttendancePhotoCleanupFailure[];
  status: AttendancePhotoRetentionStatus;
  lastRunMode?: AttendancePhotoCleanupMode;
  lastTriggeredByUid?: string;
  lastTriggeredByName?: string;
  lastErrorMessage?: string;
  updatedAt?: unknown;
}

export interface AttendancePhotoCleanupLog {
  id: string;
  runAtIso: string;
  mode: AttendancePhotoCleanupMode;
  cutoffIso: string;
  retentionDays: number;
  scannedCount: number;
  deletedCount: number;
  failedCount: number;
  freedBytes: number;
  remainingPhotosCount: number;
  remainingStorageBytes: number;
  triggeredByUid: string;
  triggeredByName: string;
  status: AttendancePhotoRetentionStatus;
  failedItems: AttendancePhotoCleanupFailure[];
  errorSummary?: string;
  createdAt?: unknown;
}

export interface AttendancePhotoDisplayState {
  status: 'available' | 'expired' | 'none';
  dataUrl?: string;
  message: string;
}

export function parseTimestampMs(value: unknown, fallbackDate?: string): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  if (value && typeof value === 'object') {
    const obj = value as {
      toMillis?: () => number;
      seconds?: number;
      _seconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    const secs =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
        ? obj._seconds
        : undefined;
    if (typeof secs === 'number' && Number.isFinite(secs) && secs > 0) {
      return secs * 1000;
    }
  }
  if (typeof fallbackDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDate.trim())) {
    // Conservative end-of-day UTC so date-only fallback never expires a photo prematurely
    const endOfDayMs = Date.parse(`${fallbackDate.trim()}T23:59:59.999Z`);
    if (Number.isFinite(endOfDayMs) && endOfDayMs > 0) {
      return endOfDayMs;
    }
  }
  return 0;
}

export function computePhotoRetentionCutoffMs(
  nowMs: number,
  retentionDays = ATTENDANCE_PHOTO_RETENTION_DAYS
): number {
  const safeDays = Number.isFinite(retentionDays) && retentionDays >= 1 ? retentionDays : ATTENDANCE_PHOTO_RETENTION_DAYS;
  return nowMs - safeDays * 24 * 60 * 60 * 1000;
}

export function isAttendancePhotoExpired(params: {
  capturedAt: unknown;
  fallbackDate?: string;
  nowMs: number;
  retentionDays?: number;
}): boolean {
  const capturedMs = parseTimestampMs(params.capturedAt, params.fallbackDate);
  if (capturedMs <= 0) return false;
  const cutoffMs = computePhotoRetentionCutoffMs(
    params.nowMs,
    params.retentionDays ?? ATTENDANCE_PHOTO_RETENTION_DAYS
  );
  // Strictly older than 30 days (< cutoffMs)
  return capturedMs < cutoffMs;
}

export function isVerifiedAttendancePhotoDoc(doc: Record<string, unknown> | null | undefined): boolean {
  if (!doc || typeof doc !== 'object') return false;
  const recordId = typeof doc.attendanceRecordId === 'string' ? doc.attendanceRecordId.trim() : '';
  const empId = typeof doc.employeeId === 'string' ? doc.employeeId.trim() : '';
  const punchType = doc.punchType;
  const mimeType = typeof doc.mimeType === 'string' ? doc.mimeType : '';
  const dataUrl = typeof doc.dataUrl === 'string' ? doc.dataUrl : '';
  if (!recordId || !empId) return false;
  if (punchType !== 'in' && punchType !== 'out') return false;
  if (!mimeType.startsWith('image/') && !dataUrl.startsWith('data:image/')) return false;
  return true;
}

export function isVerifiedAttendanceRegularizationPhotoAsset(params: {
  asset: Record<string, unknown> | null | undefined;
  referencedCorrectionAssetIds: Set<string>;
  excludedNonAttendanceAssetIds: Set<string>;
}): boolean {
  const { asset, referencedCorrectionAssetIds, excludedNonAttendanceAssetIds } = params;
  if (!asset || typeof asset !== 'object') return false;
  const id = typeof asset.id === 'string' ? asset.id.trim() : '';
  const assetType = typeof asset.assetType === 'string' ? asset.assetType : '';
  const mimeType = typeof asset.mimeType === 'string' ? asset.mimeType.toLowerCase() : '';
  const dataUrl = typeof asset.dataUrl === 'string' ? asset.dataUrl : '';

  if (NON_ATTENDANCE_MEDIA_ASSET_TYPE_SET.has(assetType)) {
    return false;
  }
  if (id && excludedNonAttendanceAssetIds.has(id)) {
    return false;
  }

  const isImage = mimeType.startsWith('image/') || dataUrl.startsWith('data:image/');
  if (!isImage) return false;

  if (assetType === 'attendance_regularization_photo') {
    return true;
  }

  // Backward compatibility: older regularization photos used assetType === 'attachment'.
  // Never guess by filename — delete ONLY if explicitly referenced by attendanceCorrections
  // AND verified not in excludedNonAttendanceAssetIds (e.g., leaveApplications).
  if (assetType === 'attachment' && id && referencedCorrectionAssetIds.has(id)) {
    return true;
  }

  return false;
}

export function estimateDataUrlBytes(dataUrl: unknown): number {
  if (typeof dataUrl !== 'string' || !dataUrl) return 0;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx !== -1 && dataUrl.slice(0, commaIdx).includes(';base64')) {
    const b64 = dataUrl.slice(commaIdx + 1).trim();
    if (!b64) return 0;
    const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
  }
  return new TextEncoder().encode(dataUrl).length;
}

export function formatStorageBytes(bytes: number): string {
  const val = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (val < 1024) return `${val} B`;
  const kb = val / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function computeNextScheduledCleanupIso(nowMs: number): string {
  const now = new Date(nowMs);
  const candidate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 2, 0, 0, 0)
  );
  if (candidate.getTime() <= nowMs) {
    candidate.setUTCDate(candidate.getUTCDate() + 1);
  }
  return candidate.toISOString();
}

export function shouldTriggerDailyAutoCleanup(
  lastCleanupAtIso: string | undefined,
  nowMs: number,
  minIntervalHours = 24
): boolean {
  if (!lastCleanupAtIso) return true;
  const lastMs = Date.parse(lastCleanupAtIso);
  if (!Number.isFinite(lastMs) || lastMs <= 0) return true;
  return nowMs - lastMs >= minIntervalHours * 60 * 60 * 1000;
}

export function resolveAttendancePhotoDisplayState(params: {
  photoId?: string;
  photoDataUrl?: string;
  expiredFlag?: boolean;
  recordDate?: string;
  referenceTime?: unknown;
  nowMs?: number;
}): AttendancePhotoDisplayState {
  if (typeof params.photoDataUrl === 'string' && params.photoDataUrl.trim()) {
    return {
      status: 'available',
      dataUrl: params.photoDataUrl,
      message: '',
    };
  }
  if (params.expiredFlag) {
    return {
      status: 'expired',
      message: EXPIRED_PHOTO_PLACEHOLDER,
    };
  }
  if (params.photoId && params.photoId.trim()) {
    const nowMs = params.nowMs ?? Date.now();
    if (
      isAttendancePhotoExpired({
        capturedAt: params.referenceTime,
        fallbackDate: params.recordDate,
        nowMs,
      })
    ) {
      return {
        status: 'expired',
        message: EXPIRED_PHOTO_PLACEHOLDER,
      };
    }
    // Photo ID was recorded on the attendance row, yet the underlying photo document is absent
    return {
      status: 'expired',
      message: EXPIRED_PHOTO_PLACEHOLDER,
    };
  }
  return {
    status: 'none',
    message: 'No photo recorded',
  };
}
