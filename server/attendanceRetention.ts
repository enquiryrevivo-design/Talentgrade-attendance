import {
  ATTENDANCE_PHOTO_RETENTION_DAYS,
  AttendancePhotoCleanupFailure,
  AttendancePhotoCleanupLog,
  AttendancePhotoCleanupMode,
  AttendancePhotoRetentionState,
  AttendancePhotoRetentionStatus,
  computeNextScheduledCleanupIso,
  computePhotoRetentionCutoffMs,
  estimateDataUrlBytes,
  isAttendancePhotoExpired,
  isVerifiedAttendancePhotoDoc,
  isVerifiedAttendanceRegularizationPhotoAsset,
  NON_ATTENDANCE_MEDIA_ASSET_TYPE_SET,
  parseTimestampMs,
  shouldTriggerDailyAutoCleanup,
} from '../shared/attendancePhotoRetention.js';

type FsValue = {
  nullValue?: null;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  stringValue?: string;
  arrayValue?: { values?: FsValue[] };
  mapValue?: { fields?: Record<string, FsValue> };
};

function decodeFsValue(val: FsValue | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((v) => decodeFsValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFsValue(v);
    }
    return out;
  }
  return undefined;
}

function encodeFsValue(value: unknown): FsValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { integerValue: '0' };
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => encodeFsValue(item)) } };
  }
  if (typeof value === 'object') {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFsValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function encodeFieldsMap(obj: Record<string, unknown>): Record<string, FsValue> {
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFsValue(v);
    }
  }
  return fields;
}

export interface RetentionDocRecord extends Record<string, unknown> {
  id: string;
}

export interface RetentionStoreAdapter {
  getDoc(collectionId: string, docId: string): Promise<RetentionDocRecord | null>;
  listDocs(collectionId: string, maxPages?: number): Promise<RetentionDocRecord[]>;
  queryByField?(
    collectionId: string,
    fieldPath: string,
    value: string,
    limitCount?: number
  ): Promise<RetentionDocRecord[]>;
  deleteDoc(collectionId: string, docId: string): Promise<void>;
  patchDoc(
    collectionId: string,
    docId: string,
    patch: Record<string, unknown>,
    serverTimeFields?: string[]
  ): Promise<void>;
  setDoc(
    collectionId: string,
    docId: string,
    data: Record<string, unknown>,
    serverTimeFields?: string[]
  ): Promise<void>;
}

export function createFirestoreRestRetentionStore(params: {
  projectId: string;
  databaseId: string;
  bearerToken: string;
}): RetentionStoreAdapter {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    params.projectId
  )}/databases/${encodeURIComponent(params.databaseId)}/documents`;
  const docPrefix = `projects/${params.projectId}/databases/${params.databaseId}/documents`;

  const headers = {
    Authorization: `Bearer ${params.bearerToken}`,
    'Content-Type': 'application/json',
  };

  return {
    async getDoc(collectionId: string, docId: string): Promise<RetentionDocRecord | null> {
      const resp = await fetch(`${baseUrl}/${collectionId}/${encodeURIComponent(docId)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${params.bearerToken}` },
      });
      if (resp.status === 404) return null;
      if (!resp.ok) {
        throw new Error(`Firestore GET failed (${resp.status}) on ${collectionId}/${docId}`);
      }
      const json = (await resp.json()) as { name?: string; fields?: Record<string, FsValue> };
      const id = (json.name || '').split('/').pop() || docId;
      const out: RetentionDocRecord = { id };
      for (const [k, v] of Object.entries(json.fields || {})) {
        out[k] = decodeFsValue(v);
      }
      return out;
    },

    async listDocs(collectionId: string, maxPages = 20): Promise<RetentionDocRecord[]> {
      const results: RetentionDocRecord[] = [];
      let pageToken = '';
      for (let page = 0; page < maxPages; page++) {
        const qs = new URLSearchParams({ pageSize: '300' });
        if (pageToken) qs.set('pageToken', pageToken);
        const resp = await fetch(`${baseUrl}/${collectionId}?${qs.toString()}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${params.bearerToken}` },
        });
        if (resp.status === 404) break;
        if (!resp.ok) {
          if (resp.status === 403 && page === 0) {
            const queryResp = await fetch(`${baseUrl}:runQuery`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                structuredQuery: {
                  from: [{ collectionId }],
                  limit: 2000,
                },
              }),
            });
            if (queryResp.ok) {
              const rows = (await queryResp.json()) as {
                document?: { name?: string; fields?: Record<string, FsValue> };
              }[];
              for (const row of rows) {
                if (!row.document) continue;
                const id = (row.document.name || '').split('/').pop() || '';
                if (!id) continue;
                const item: RetentionDocRecord = { id };
                for (const [k, v] of Object.entries(row.document.fields || {})) {
                  item[k] = decodeFsValue(v);
                }
                results.push(item);
              }
              return results;
            }
          }
          const text = await resp.text().catch(() => '');
          throw new Error(
            `Firestore LIST failed (${resp.status}) on ${collectionId}${text ? `: ${text.slice(0, 180)}` : ''}`
          );
        }
        const json = (await resp.json()) as {
          documents?: { name?: string; fields?: Record<string, FsValue> }[];
          nextPageToken?: string;
        };
        for (const docObj of json.documents || []) {
          const id = (docObj.name || '').split('/').pop() || '';
          if (!id) continue;
          const item: RetentionDocRecord = { id };
          for (const [k, v] of Object.entries(docObj.fields || {})) {
            item[k] = decodeFsValue(v);
          }
          results.push(item);
        }
        if (!json.nextPageToken) break;
        pageToken = json.nextPageToken;
      }
      return results;
    },

    async queryByField(
      collectionId: string,
      fieldPath: string,
      value: string,
      limitCount = 2000
    ): Promise<RetentionDocRecord[]> {
      const resp = await fetch(`${baseUrl}:runQuery`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId }],
            where: {
              fieldFilter: {
                field: { fieldPath },
                op: 'EQUAL',
                value: { stringValue: value },
              },
            },
            limit: limitCount,
          },
        }),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(
          `Firestore QUERY failed (${resp.status}) on ${collectionId}${text ? `: ${text.slice(0, 180)}` : ''}`
        );
      }
      const rows = (await resp.json()) as {
        document?: { name?: string; fields?: Record<string, FsValue> };
      }[];
      const results: RetentionDocRecord[] = [];
      for (const row of rows) {
        if (!row.document) continue;
        const id = (row.document.name || '').split('/').pop() || '';
        if (!id) continue;
        const item: RetentionDocRecord = { id };
        for (const [k, v] of Object.entries(row.document.fields || {})) {
          item[k] = decodeFsValue(v);
        }
        results.push(item);
      }
      return results;
    },

    async deleteDoc(collectionId: string, docId: string): Promise<void> {
      const resp = await fetch(`${baseUrl}/${collectionId}/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${params.bearerToken}` },
      });
      if (resp.status === 404) return;
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(`Firestore DELETE failed (${resp.status}) on ${collectionId}/${docId}: ${text.slice(0, 140)}`);
      }
    },

    async patchDoc(
      collectionId: string,
      docId: string,
      patch: Record<string, unknown>,
      serverTimeFields: string[] = []
    ): Promise<void> {
      const fieldNames = Object.keys(patch).filter((k) => patch[k] !== undefined);
      const writeObj: Record<string, unknown> = {
        update: {
          name: `${docPrefix}/${collectionId}/${docId}`,
          fields: encodeFieldsMap(patch),
        },
        updateMask: {
          fieldPaths: fieldNames,
        },
        currentDocument: { exists: true },
      };
      if (serverTimeFields.length > 0) {
        writeObj.updateTransforms = serverTimeFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        }));
      }
      const resp = await fetch(`${baseUrl}:commit`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ writes: [writeObj] }),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(`Firestore PATCH failed (${resp.status}) on ${collectionId}/${docId}: ${text.slice(0, 140)}`);
      }
    },

    async setDoc(
      collectionId: string,
      docId: string,
      data: Record<string, unknown>,
      serverTimeFields: string[] = []
    ): Promise<void> {
      const writeObj: Record<string, unknown> = {
        update: {
          name: `${docPrefix}/${collectionId}/${docId}`,
          fields: encodeFieldsMap(data),
        },
      };
      if (serverTimeFields.length > 0) {
        writeObj.updateTransforms = serverTimeFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        }));
      }
      const resp = await fetch(`${baseUrl}:commit`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ writes: [writeObj] }),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(`Firestore SET failed (${resp.status}) on ${collectionId}/${docId}: ${text.slice(0, 140)}`);
      }
    },
  };
}

interface NonAttendanceSets {
  referencedCorrectionAssetIds: Set<string>;
  correctionsByAssetId: Map<string, RetentionDocRecord[]>;
  excludedNonAttendanceAssetIds: Set<string>;
}

async function buildAssetReferenceSets(store: RetentionStoreAdapter): Promise<{
  corrections: RetentionDocRecord[];
  sets: NonAttendanceSets;
}> {
  const [
    corrections,
    leaves,
    expenses,
    assets,
    employees,
    employeeDocuments,
    promotions,
    announcements,
    companySettings,
  ] = await Promise.all([
    store.listDocs('attendanceCorrections').catch(() => []),
    store.listDocs('leaveApplications').catch(() => []),
    store.listDocs('expenses').catch(() => []),
    store.listDocs('assets').catch(() => []),
    store.listDocs('employees').catch(() => []),
    store.listDocs('employeeDocuments').catch(() => []),
    store.listDocs('promotionRevisionRequests').catch(() => []),
    store.listDocs('companyAnnouncements').catch(() => []),
    store.listDocs('companySettings').catch(() => []),
  ]);

  const referencedCorrectionAssetIds = new Set<string>();
  const correctionsByAssetId = new Map<string, RetentionDocRecord[]>();
  for (const corr of corrections) {
    const assetId = typeof corr.attachmentAssetId === 'string' ? corr.attachmentAssetId.trim() : '';
    if (!assetId) continue;
    referencedCorrectionAssetIds.add(assetId);
    const list = correctionsByAssetId.get(assetId) || [];
    list.push(corr);
    correctionsByAssetId.set(assetId, list);
  }

  const excluded = new Set<string>();
  const addExcluded = (val: unknown) => {
    if (typeof val === 'string' && val.trim()) excluded.add(val.trim());
  };

  for (const leave of leaves) addExcluded(leave.attachmentAssetId);
  for (const exp of expenses) addExcluded(exp.receiptAssetId);
  for (const ast of assets) addExcluded(ast.photoAssetId);
  for (const emp of employees) addExcluded(emp.profilePhotoAssetId);
  for (const doc of employeeDocuments) addExcluded(doc.assetId);
  for (const promo of promotions) addExcluded(promo.attachmentAssetId);
  for (const ann of announcements) {
    addExcluded(ann.imageAssetId);
    addExcluded(ann.attachmentAssetId);
  }
  for (const cs of companySettings) {
    addExcluded(cs.logoAssetId);
    const companies = cs.companies as Record<string, { logoAssetId?: unknown }> | undefined;
    if (companies && typeof companies === 'object') {
      for (const profile of Object.values(companies)) {
        addExcluded(profile?.logoAssetId);
      }
    }
  }

  return {
    corrections,
    sets: {
      referencedCorrectionAssetIds,
      correctionsByAssetId,
      excludedNonAttendanceAssetIds: excluded,
    },
  };
}

async function loadCandidateRegularizationMediaAssets(params: {
  store: RetentionStoreAdapter;
  referencedCorrectionAssetIds: Set<string>;
  excludedNonAttendanceAssetIds: Set<string>;
}): Promise<RetentionDocRecord[]> {
  const { store, referencedCorrectionAssetIds, excludedNonAttendanceAssetIds } = params;
  if (!store.queryByField) {
    return store.listDocs('mediaAssets');
  }

  const byId = new Map<string, RetentionDocRecord>();
  let listError: unknown = null;

  try {
    const regAssets = await store.queryByField(
      'mediaAssets',
      'assetType',
      'attendance_regularization_photo',
      2000
    );
    for (const asset of regAssets) {
      byId.set(asset.id, asset);
    }
  } catch (queryErr) {
    try {
      const allAssets = await store.listDocs('mediaAssets');
      for (const asset of allAssets) {
        byId.set(asset.id, asset);
      }
      return Array.from(byId.values());
    } catch (err) {
      listError = err || queryErr;
    }
  }

  // Also load any legacy 'attachment' assets explicitly referenced by attendanceCorrections
  const missingReferencedIds = Array.from(referencedCorrectionAssetIds).filter(
    (id) => id && !excludedNonAttendanceAssetIds.has(id) && !byId.has(id)
  );
  const BATCH_SIZE = 10;
  for (let i = 0; i < missingReferencedIds.length; i += BATCH_SIZE) {
    const chunk = missingReferencedIds.slice(i, i + BATCH_SIZE);
    const docs = await Promise.all(
      chunk.map((assetId) => store.getDoc('mediaAssets', assetId).catch(() => null))
    );
    for (const doc of docs) {
      if (doc) {
        byId.set(doc.id, doc);
      }
    }
  }

  if (listError && byId.size === 0 && missingReferencedIds.length === 0) {
    throw listError;
  }

  return Array.from(byId.values());
}

export async function getAttendancePhotoRetentionSummary(params: {
  store: RetentionStoreAdapter;
  nowMs?: number;
}): Promise<{
  state: AttendancePhotoRetentionState;
  recentLogs: AttendancePhotoCleanupLog[];
  serverTimeIso: string;
  cutoffIso: string;
}> {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = new Date(computePhotoRetentionCutoffMs(nowMs, ATTENDANCE_PHOTO_RETENTION_DAYS)).toISOString();

  const [existingStateRaw, attendancePhotos, logsRaw, refData] = await Promise.all([
    params.store.getDoc('attendancePhotoRetention', 'main'),
    params.store.listDocs('attendancePhotos'),
    params.store.listDocs('attendancePhotoCleanupLogs', 3).catch(() => []),
    buildAssetReferenceSets(params.store),
  ]);

  const mediaAssets = await loadCandidateRegularizationMediaAssets({
    store: params.store,
    referencedCorrectionAssetIds: refData.sets.referencedCorrectionAssetIds,
    excludedNonAttendanceAssetIds: refData.sets.excludedNonAttendanceAssetIds,
  });

  let punchBytes = 0;
  let validPunchCount = 0;
  for (const photo of attendancePhotos) {
    if (!isVerifiedAttendancePhotoDoc(photo)) continue;
    validPunchCount++;
    punchBytes += estimateDataUrlBytes(photo.dataUrl);
  }

  let regBytes = 0;
  let validRegCount = 0;
  for (const asset of mediaAssets) {
    if (
      isVerifiedAttendanceRegularizationPhotoAsset({
        asset,
        referencedCorrectionAssetIds: refData.sets.referencedCorrectionAssetIds,
        excludedNonAttendanceAssetIds: refData.sets.excludedNonAttendanceAssetIds,
      })
    ) {
      validRegCount++;
      regBytes += estimateDataUrlBytes(asset.dataUrl);
    }
  }

  const totalStoredPhotos = validPunchCount + validRegCount;
  const storageBytesUsed = punchBytes + regBytes;

  const existingFailures = Array.isArray(existingStateRaw?.failedDeletions)
    ? (existingStateRaw!.failedDeletions as AttendancePhotoCleanupFailure[])
    : [];

  const nextScheduledCleanupIso = computeNextScheduledCleanupIso(nowMs);

  const state: AttendancePhotoRetentionState = {
    id: 'main',
    retentionDays: ATTENDANCE_PHOTO_RETENTION_DAYS,
    totalStoredPhotos,
    totalPunchPhotos: validPunchCount,
    totalRegularizationPhotos: validRegCount,
    storageBytesUsed,
    deletedLastCleanup: Number(existingStateRaw?.deletedLastCleanup || 0),
    deletedTotalLifetime: Number(existingStateRaw?.deletedTotalLifetime || 0),
    lastCleanupAtIso:
      typeof existingStateRaw?.lastCleanupAtIso === 'string'
        ? existingStateRaw.lastCleanupAtIso
        : undefined,
    nextScheduledCleanupIso,
    failedDeletionsCount: existingFailures.length,
    failedDeletions: existingFailures,
    status: (existingStateRaw?.status as AttendancePhotoRetentionStatus) || 'Idle',
    lastRunMode: existingStateRaw?.lastRunMode as AttendancePhotoCleanupMode | undefined,
    lastTriggeredByUid:
      typeof existingStateRaw?.lastTriggeredByUid === 'string'
        ? existingStateRaw.lastTriggeredByUid
        : undefined,
    lastTriggeredByName:
      typeof existingStateRaw?.lastTriggeredByName === 'string'
        ? existingStateRaw.lastTriggeredByName
        : undefined,
    lastErrorMessage:
      typeof existingStateRaw?.lastErrorMessage === 'string'
        ? existingStateRaw.lastErrorMessage
        : undefined,
  };

  const recentLogs = logsRaw
    .map((l) => l as unknown as AttendancePhotoCleanupLog)
    .sort((a, b) => String(b.runAtIso || '').localeCompare(String(a.runAtIso || '')))
    .slice(0, 15);

  return {
    state,
    recentLogs,
    serverTimeIso: nowIso,
    cutoffIso,
  };
}

export interface CleanupExecutionResult {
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

export async function executeAttendancePhotoRetentionCleanup(params: {
  store: RetentionStoreAdapter;
  nowMs?: number;
  mode: AttendancePhotoCleanupMode;
  actorUid: string;
  actorName: string;
  actorRole?: string;
}): Promise<CleanupExecutionResult> {
  const safeActorName = params.actorName.trim().slice(0, 120) || 'Super Admin';
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  // Authoritative server 30-day retention rule — ignores any client overrides
  const retentionDays = ATTENDANCE_PHOTO_RETENTION_DAYS;
  const cutoffMs = computePhotoRetentionCutoffMs(nowMs, retentionDays);
  const cutoffIso = new Date(cutoffMs).toISOString();

  const existingState = await params.store.getDoc('attendancePhotoRetention', 'main').catch(() => null);
  const prevLifetimeDeleted = Number(existingState?.deletedTotalLifetime || 0);
  const prevFailedCount = Number(existingState?.failedDeletionsCount || 0);
  const lastCleanupIso =
    typeof existingState?.lastCleanupAtIso === 'string' ? existingState.lastCleanupAtIso : undefined;

  // Idempotent guard for automatic daily sweeps when already run within last 24h with 0 failures
  if (
    params.mode === 'scheduled_daily' &&
    prevFailedCount === 0 &&
    !shouldTriggerDailyAutoCleanup(lastCleanupIso, nowMs, 20)
  ) {
    const summary = await getAttendancePhotoRetentionSummary({ store: params.store, nowMs });
    return {
      skippedDueToRecentRun: true,
      serverTimeIso: nowIso,
      cutoffIso,
      retentionDays,
      scannedCount: 0,
      deletedCount: 0,
      failedCount: 0,
      freedBytes: 0,
      state: summary.state,
    };
  }

  const [attendancePhotos, attendanceRecords, refData] = await Promise.all([
    params.store.listDocs('attendancePhotos'),
    params.store.listDocs('attendanceRecords'),
    buildAssetReferenceSets(params.store),
  ]);

  const mediaAssets = await loadCandidateRegularizationMediaAssets({
    store: params.store,
    referencedCorrectionAssetIds: refData.sets.referencedCorrectionAssetIds,
    excludedNonAttendanceAssetIds: refData.sets.excludedNonAttendanceAssetIds,
  });

  const recordsById = new Map<string, RetentionDocRecord>();
  const recordsByPhotoId = new Map<string, { record: RetentionDocRecord; punchType: 'in' | 'out' }>();
  for (const rec of attendanceRecords) {
    recordsById.set(rec.id, rec);
    if (typeof rec.punchInPhotoId === 'string' && rec.punchInPhotoId.trim()) {
      recordsByPhotoId.set(rec.punchInPhotoId.trim(), { record: rec, punchType: 'in' });
    }
    if (typeof rec.punchOutPhotoId === 'string' && rec.punchOutPhotoId.trim()) {
      recordsByPhotoId.set(rec.punchOutPhotoId.trim(), { record: rec, punchType: 'out' });
    }
  }

  let scannedCount = 0;
  let deletedCount = 0;
  let freedBytes = 0;
  const failedItems: AttendancePhotoCleanupFailure[] = [];

  // 1. Scan & delete verified expired punch-in / punch-out photos (>30 days)
  for (const photo of attendancePhotos) {
    if (!isVerifiedAttendancePhotoDoc(photo)) continue;
    scannedCount++;

    const expired = isAttendancePhotoExpired({
      capturedAt: photo.capturedAt,
      fallbackDate: typeof photo.date === 'string' ? photo.date : undefined,
      nowMs,
      retentionDays,
    });
    if (!expired) continue;

    const bytes = estimateDataUrlBytes(photo.dataUrl);
    try {
      await params.store.deleteDoc('attendancePhotos', photo.id);
      deletedCount++;
      freedBytes += bytes;

      // Mark parent attendance record photo reference as expired while preserving ALL attendance fields
      const parentRecId =
        typeof photo.attendanceRecordId === 'string' && photo.attendanceRecordId.trim()
          ? photo.attendanceRecordId.trim()
          : recordsByPhotoId.get(photo.id)?.record.id;
      const parentPunchType =
        photo.punchType === 'in' || photo.punchType === 'out'
          ? photo.punchType
          : recordsByPhotoId.get(photo.id)?.punchType;

      if (parentRecId && recordsById.has(parentRecId) && (parentPunchType === 'in' || parentPunchType === 'out')) {
        const patchPayload =
          parentPunchType === 'in'
            ? { punchInPhotoExpired: true, punchInPhotoExpiredAt: nowIso }
            : { punchOutPhotoExpired: true, punchOutPhotoExpiredAt: nowIso };
        await params.store
          .patchDoc('attendanceRecords', parentRecId, patchPayload, ['updatedAt'])
          .catch((patchErr) => {
            console.warn(`Non-fatal attendanceRecords expiry flag patch warning (${parentRecId}):`, patchErr);
          });
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown deletion error';
      failedItems.push({
        id: photo.id,
        collection: 'attendancePhotos',
        employeeId: typeof photo.employeeId === 'string' ? photo.employeeId : undefined,
        date: typeof photo.date === 'string' ? photo.date : undefined,
        reason: reason.slice(0, 220),
        failedAtIso: nowIso,
      });
    }
  }

  // 2. Scan & delete verified expired attendance regularization photo assets ONLY (>30 days)
  // NEVER touches profile_photo, expense_receipt, asset_photo, company_logo, onboarding/lifecycle, leave attachments, etc.
  for (const asset of mediaAssets) {
    const assetType = typeof asset.assetType === 'string' ? asset.assetType : '';
    if (NON_ATTENDANCE_MEDIA_ASSET_TYPE_SET.has(assetType)) {
      continue;
    }

    const isVerifiedRegPhoto = isVerifiedAttendanceRegularizationPhotoAsset({
      asset,
      referencedCorrectionAssetIds: refData.sets.referencedCorrectionAssetIds,
      excludedNonAttendanceAssetIds: refData.sets.excludedNonAttendanceAssetIds,
    });
    if (!isVerifiedRegPhoto) continue;

    scannedCount++;

    // Determine authoritative creation timestamp (prefer asset.createdAt; fallback to matching correction date conservatively)
    const linkedCorrs = refData.sets.correctionsByAssetId.get(asset.id) || [];
    const primaryCorrDate =
      typeof linkedCorrs[0]?.date === 'string' ? linkedCorrs[0].date : undefined;

    const expired = isAttendancePhotoExpired({
      capturedAt: asset.createdAt,
      fallbackDate: primaryCorrDate,
      nowMs,
      retentionDays,
    });
    if (!expired) continue;

    const bytes = estimateDataUrlBytes(asset.dataUrl);
    try {
      await params.store.deleteDoc('mediaAssets', asset.id);
      deletedCount++;
      freedBytes += bytes;

      for (const corr of linkedCorrs) {
        await params.store
          .patchDoc('attendanceCorrections', corr.id, {
            attachmentIsImage: true,
            attachmentExpired: true,
            attachmentExpiredAt: nowIso,
          })
          .catch((patchErr) => {
            console.warn(`Non-fatal attendanceCorrections expiry flag patch warning (${corr.id}):`, patchErr);
          });
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown deletion error';
      failedItems.push({
        id: asset.id,
        collection: 'mediaAssets',
        employeeId: typeof linkedCorrs[0]?.employeeId === 'string' ? linkedCorrs[0].employeeId : undefined,
        date: primaryCorrDate,
        reason: reason.slice(0, 220),
        failedAtIso: nowIso,
      });
    }
  }

  // 3. Recompute remaining stored attendance photos & bytes accurately after deletions
  const failedIdSet = new Set(failedItems.map((f) => `${f.collection}:${f.id}`));
  const [remainingPunchDocs, remainingAssetDocs] = await Promise.all([
    params.store.listDocs('attendancePhotos').catch(() => attendancePhotos),
    loadCandidateRegularizationMediaAssets({
      store: params.store,
      referencedCorrectionAssetIds: refData.sets.referencedCorrectionAssetIds,
      excludedNonAttendanceAssetIds: refData.sets.excludedNonAttendanceAssetIds,
    }).catch(() => mediaAssets),
  ]);

  let remainingPunchCount = 0;
  let remainingPunchBytes = 0;
  for (const photo of remainingPunchDocs) {
    if (!isVerifiedAttendancePhotoDoc(photo)) continue;
    // Exclude already-deleted if store fell back to stale list
    const stillExists =
      failedIdSet.has(`attendancePhotos:${photo.id}`) ||
      !isAttendancePhotoExpired({
        capturedAt: photo.capturedAt,
        fallbackDate: typeof photo.date === 'string' ? photo.date : undefined,
        nowMs,
        retentionDays,
      });
    if (stillExists) {
      remainingPunchCount++;
      remainingPunchBytes += estimateDataUrlBytes(photo.dataUrl);
    }
  }

  let remainingRegCount = 0;
  let remainingRegBytes = 0;
  for (const asset of remainingAssetDocs) {
    if (
      !isVerifiedAttendanceRegularizationPhotoAsset({
        asset,
        referencedCorrectionAssetIds: refData.sets.referencedCorrectionAssetIds,
        excludedNonAttendanceAssetIds: refData.sets.excludedNonAttendanceAssetIds,
      })
    ) {
      continue;
    }
    const linkedCorrs = refData.sets.correctionsByAssetId.get(asset.id) || [];
    const primaryCorrDate =
      typeof linkedCorrs[0]?.date === 'string' ? linkedCorrs[0].date : undefined;
    const stillExists =
      failedIdSet.has(`mediaAssets:${asset.id}`) ||
      !isAttendancePhotoExpired({
        capturedAt: asset.createdAt,
        fallbackDate: primaryCorrDate,
        nowMs,
        retentionDays,
      });
    if (stillExists) {
      remainingRegCount++;
      remainingRegBytes += estimateDataUrlBytes(asset.dataUrl);
    }
  }

  const remainingTotal = remainingPunchCount + remainingRegCount;
  const remainingBytes = remainingPunchBytes + remainingRegBytes;

  const status: AttendancePhotoRetentionStatus =
    failedItems.length > 0
      ? deletedCount > 0
        ? 'Completed with Errors'
        : 'Failed'
      : 'Completed';

  const errorSummary =
    failedItems.length > 0
      ? `${failedItems.length} photo deletion(s) failed and will retry on the next run.`
      : undefined;

  const nextScheduledCleanupIso = computeNextScheduledCleanupIso(nowMs);
  const newLifetimeDeleted = prevLifetimeDeleted + deletedCount;

  const nextState: AttendancePhotoRetentionState = {
    id: 'main',
    retentionDays,
    totalStoredPhotos: remainingTotal,
    totalPunchPhotos: remainingPunchCount,
    totalRegularizationPhotos: remainingRegCount,
    storageBytesUsed: remainingBytes,
    deletedLastCleanup: deletedCount,
    deletedTotalLifetime: newLifetimeDeleted,
    lastCleanupAtIso: nowIso,
    nextScheduledCleanupIso,
    failedDeletionsCount: failedItems.length,
    failedDeletions: failedItems.slice(0, 200),
    status,
    lastRunMode: params.mode,
    lastTriggeredByUid: params.actorUid,
    lastTriggeredByName: safeActorName,
    lastErrorMessage: errorSummary,
  };

  const stateDocPayload: Record<string, unknown> = {
    retentionDays,
    totalStoredPhotos: remainingTotal,
    totalPunchPhotos: remainingPunchCount,
    totalRegularizationPhotos: remainingRegCount,
    storageBytesUsed: remainingBytes,
    deletedLastCleanup: deletedCount,
    deletedTotalLifetime: newLifetimeDeleted,
    lastCleanupAtIso: nowIso,
    nextScheduledCleanupIso,
    failedDeletionsCount: failedItems.length,
    failedDeletions: failedItems.slice(0, 200),
    status,
    lastRunMode: params.mode,
    lastTriggeredByUid: params.actorUid,
    lastTriggeredByName: safeActorName,
  };
  if (errorSummary) stateDocPayload.lastErrorMessage = errorSummary;

  await params.store.setDoc('attendancePhotoRetention', 'main', stateDocPayload, ['updatedAt']);

  const logId = `cleanup_${nowMs}_${Math.random().toString(36).slice(2, 7)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  const logPayload: Record<string, unknown> = {
    runAtIso: nowIso,
    mode: params.mode,
    cutoffIso,
    retentionDays,
    scannedCount,
    deletedCount,
    failedCount: failedItems.length,
    freedBytes,
    remainingPhotosCount: remainingTotal,
    remainingStorageBytes: remainingBytes,
    triggeredByUid: params.actorUid,
    triggeredByName: safeActorName,
    status,
    failedItems: failedItems.slice(0, 200),
  };
  if (errorSummary) logPayload.errorSummary = errorSummary;

  await params.store.setDoc('attendancePhotoCleanupLogs', logId, logPayload, ['createdAt']);

  const auditId = `audit_${nowMs}_ret_${Math.random().toString(36).slice(2, 6)}`.replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  await params.store
    .setDoc(
      'auditLogs',
      auditId,
      {
        actorUid: params.actorUid,
        actorName: safeActorName,
        actorRole: params.actorRole || 'super_admin',
        action:
          params.mode === 'manual'
            ? 'ATTENDANCE_PHOTO_RETENTION_CLEANUP_MANUAL'
            : 'ATTENDANCE_PHOTO_RETENTION_CLEANUP_DAILY',
        entityType: 'AttendancePhotoRetention',
        entityId: 'main',
        updatedValues: {
          mode: params.mode,
          retentionDays,
          cutoffIso,
          deletedCount,
          failedCount: failedItems.length,
          freedBytes,
          remainingPhotosCount: remainingTotal,
        },
        summary: `Attendance photo retention cleanup (${params.mode}): deleted ${deletedCount} expired photos (>30 days), ${failedItems.length} failures, ${remainingTotal} retained.`,
      },
      ['createdAt']
    )
    .catch((auditErr) => {
      console.warn('Non-fatal retention audit log warning:', auditErr);
    });

  // Also ensure orphaned expired references on attendanceRecords with missing photo docs are cleanly flagged
  const survivingPunchIds = new Set(
    remainingPunchDocs
      .filter(
        (p) =>
          failedIdSet.has(`attendancePhotos:${p.id}`) ||
          !isAttendancePhotoExpired({
            capturedAt: p.capturedAt,
            fallbackDate: typeof p.date === 'string' ? p.date : undefined,
            nowMs,
            retentionDays,
          })
      )
      .map((p) => p.id)
  );

  for (const rec of attendanceRecords) {
    const patchNeeded: Record<string, unknown> = {};
    const recDate = typeof rec.date === 'string' ? rec.date : undefined;
    if (
      typeof rec.punchInPhotoId === 'string' &&
      rec.punchInPhotoId.trim() &&
      !rec.punchInPhotoExpired &&
      !survivingPunchIds.has(rec.punchInPhotoId.trim()) &&
      isAttendancePhotoExpired({
        capturedAt: rec.punchInTime,
        fallbackDate: recDate,
        nowMs,
        retentionDays,
      })
    ) {
      patchNeeded.punchInPhotoExpired = true;
      patchNeeded.punchInPhotoExpiredAt = nowIso;
    }
    if (
      typeof rec.punchOutPhotoId === 'string' &&
      rec.punchOutPhotoId.trim() &&
      !rec.punchOutPhotoExpired &&
      !survivingPunchIds.has(rec.punchOutPhotoId.trim()) &&
      isAttendancePhotoExpired({
        capturedAt: rec.punchOutTime,
        fallbackDate: recDate,
        nowMs,
        retentionDays,
      })
    ) {
      patchNeeded.punchOutPhotoExpired = true;
      patchNeeded.punchOutPhotoExpiredAt = nowIso;
    }
    if (Object.keys(patchNeeded).length > 0) {
      await params.store
        .patchDoc('attendanceRecords', rec.id, patchNeeded, ['updatedAt'])
        .catch(() => {});
    }
  }

  return {
    serverTimeIso: nowIso,
    cutoffIso,
    retentionDays,
    scannedCount,
    deletedCount,
    failedCount: failedItems.length,
    freedBytes,
    state: nextState,
    log: {
      id: logId,
      ...(logPayload as Omit<AttendancePhotoCleanupLog, 'id'>),
      failedItems: failedItems.slice(0, 200),
      status,
    },
  };
}

export function getPhotoAgeDaysFromMs(capturedAt: unknown, fallbackDate: string | undefined, nowMs: number): number {
  const ms = parseTimestampMs(capturedAt, fallbackDate);
  if (ms <= 0 || ms > nowMs) return 0;
  return Math.floor((nowMs - ms) / 86400_000);
}
