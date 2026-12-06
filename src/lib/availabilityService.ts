import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  AttendanceRecord,
  AvailabilityExpiryPreset,
  AvailabilityStatus,
  buildAvailabilityRecordFromEmployee,
  computeAvailabilityExpiresAtIso,
  computePunchInAvailabilityState,
  computePunchOutAvailabilityState,
  Employee,
  EmployeeAvailabilityRecord,
  LeaveApplication,
  normalizeCompanyId,
  validateAvailabilityUpdateInput,
} from '../types/hr';

function cleanAvailObj<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export interface ValidatedAvailabilityPayload {
  status: AvailabilityStatus;
  customMessage: string;
  expiryPreset: AvailabilityExpiryPreset;
  expiresAtIso: string;
  updatedAtIso: string;
  serverEpochMs: number;
}

export async function validateAvailabilityOnServer(params: {
  status: AvailabilityStatus;
  customMessage: string;
  expiryPreset: AvailabilityExpiryPreset;
  timezone: string;
}): Promise<ValidatedAvailabilityPayload> {
  const localCheck = validateAvailabilityUpdateInput(params);
  if (!localCheck.valid || !localCheck.status) {
    throw new Error(localCheck.error || 'Invalid availability status.');
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required to update availability.');
  }

  const sendRequest = async (forceRefresh: boolean) => {
    const token = await user.getIdToken(forceRefresh);
    return fetch('/api/availability/validate', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        status: localCheck.status,
        customMessage: localCheck.customMessage,
        expiryPreset: localCheck.expiryPreset,
        timezone: params.timezone || 'Asia/Kolkata',
      }),
    });
  };

  try {
    let res = await sendRequest(false);
    if (res.status === 401) {
      res = await sendRequest(true);
    }
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      if (res.status === 400 && contentType.includes('application/json')) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || 'Invalid availability status input.');
      }
      if (res.status === 401 || res.status === 403) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || 'Session expired. Please sign in again.');
      }
      throw new Error(`HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      valid: boolean;
      status: AvailabilityStatus;
      customMessage: string;
      expiryPreset: AvailabilityExpiryPreset;
      expiresAtIso: string;
      updatedAtIso: string;
      serverEpochMs: number;
    };
    return {
      status: body.status,
      customMessage: body.customMessage || '',
      expiryPreset: body.expiryPreset,
      expiresAtIso: body.expiresAtIso || '',
      updatedAtIso: body.updatedAtIso || new Date().toISOString(),
      serverEpochMs: Number(body.serverEpochMs) || Date.now(),
    };
  } catch (err) {
    // Re-throw explicit validation or auth errors directly; only fall back cleanly on transient network errors.
    if (
      err instanceof Error &&
      (err.message.includes('characters') ||
        err.message.includes('valid availability') ||
        err.message.includes('Session') ||
        err.message.includes('Authentication'))
    ) {
      throw err;
    }
    const nowMs = Date.now();
    return {
      status: localCheck.status,
      customMessage: localCheck.customMessage,
      expiryPreset: localCheck.expiryPreset,
      expiresAtIso: computeAvailabilityExpiresAtIso(
        localCheck.expiryPreset,
        nowMs,
        params.timezone || 'Asia/Kolkata'
      ),
      updatedAtIso: new Date(nowMs).toISOString(),
      serverEpochMs: nowMs,
    };
  }
}

export async function ensureOwnAvailabilityRecord(params: {
  employee: Employee;
  todayAttendance?: AttendanceRecord | null;
  approvedLeaveToday?: LeaveApplication | null;
  managerName?: string;
}): Promise<void> {
  const { employee, todayAttendance, approvedLeaveToday, managerName } = params;
  if (!employee.id || !employee.uid) return;
  const ref = doc(db, 'employeeAvailability', employee.id);

  try {
    const snap = await getDoc(ref);
    const nowIso = new Date().toISOString();

    if (!snap.exists()) {
      const punchedInActive = Boolean(
        todayAttendance?.punchInTime && !todayAttendance?.punchOutTime && todayAttendance.status !== 'Leave'
      );
      const initialRecord = buildAvailabilityRecordFromEmployee(
        employee,
        {
          status: punchedInActive ? 'Available' : 'Offline',
          source: punchedInActive ? 'punch_in' : 'system',
          manualOverrideActive: false,
          customMessage: '',
          expiryPreset: 'manual',
          expiresAtIso: '',
          ...(approvedLeaveToday
            ? {
                approvedLeaveFrom: approvedLeaveToday.startDate,
                approvedLeaveTo: approvedLeaveToday.endDate,
              }
            : {}),
          updatedAtIso: nowIso,
          lastSeenAtIso: nowIso,
        },
        managerName
      );
      await setDoc(ref, cleanAvailObj({ ...initialRecord, updatedAt: serverTimestamp() }));
      return;
    }

    const existing = snap.data() as EmployeeAvailabilityRecord;
    const targetCompany = normalizeCompanyId(employee.companyId);
    const needsProfileSync =
      existing.fullName !== employee.fullName ||
      existing.department !== employee.department ||
      existing.designation !== employee.designation ||
      existing.role !== employee.role ||
      existing.companyId !== targetCompany ||
      (existing.managerUid || '') !== (employee.managerUid || '') ||
      (existing.profilePhotoAssetId || '') !== (employee.profilePhotoAssetId || '');

    if (needsProfileSync) {
      const merged = buildAvailabilityRecordFromEmployee(
        employee,
        {
          status: existing.status,
          customMessage: existing.customMessage || '',
          expiryPreset: existing.expiryPreset || 'manual',
          expiresAtIso: existing.expiresAtIso || '',
          source: existing.source || 'system',
          manualOverrideActive: Boolean(existing.manualOverrideActive),
          approvedLeaveFrom: existing.approvedLeaveFrom,
          approvedLeaveTo: existing.approvedLeaveTo,
          updatedAtIso: existing.updatedAtIso || nowIso,
          lastSeenAtIso: nowIso,
        },
        managerName || existing.managerName
      );
      await setDoc(ref, cleanAvailObj({ ...merged, updatedAt: serverTimestamp() }));
    }
  } catch (err) {
    console.warn('Availability initialization skipped:', err);
  }
}

export async function updateMyAvailabilityStatus(params: {
  employee: Employee;
  status: AvailabilityStatus;
  customMessage: string;
  expiryPreset: AvailabilityExpiryPreset;
  timezone: string;
  existingRecord?: EmployeeAvailabilityRecord | null;
  managerName?: string;
}): Promise<EmployeeAvailabilityRecord> {
  const { employee, status, customMessage, expiryPreset, timezone, existingRecord, managerName } = params;
  const validated = await validateAvailabilityOnServer({
    status,
    customMessage,
    expiryPreset,
    timezone,
  });

  const payload = buildAvailabilityRecordFromEmployee(
    employee,
    {
      status: validated.status,
      customMessage: validated.customMessage,
      expiryPreset: validated.expiryPreset,
      expiresAtIso: validated.expiresAtIso,
      source: 'manual',
      manualOverrideActive: validated.status !== 'Available' && validated.status !== 'Offline',
      approvedLeaveFrom: existingRecord?.approvedLeaveFrom,
      approvedLeaveTo: existingRecord?.approvedLeaveTo,
      updatedAtIso: validated.updatedAtIso,
      lastSeenAtIso: validated.updatedAtIso,
    },
    managerName || existingRecord?.managerName
  );

  const ref = doc(db, 'employeeAvailability', employee.id);
  try {
    await setDoc(ref, cleanAvailObj({ ...payload, updatedAt: serverTimestamp() }));
    return { id: employee.id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `employeeAvailability/${employee.id}`);
  }
}

export async function persistExpiredAvailabilityReset(params: {
  employee: Employee;
  existingRecord: EmployeeAvailabilityRecord;
}): Promise<void> {
  const { employee, existingRecord } = params;
  const nowIso = new Date().toISOString();
  const payload = buildAvailabilityRecordFromEmployee(
    employee,
    {
      status: 'Available',
      customMessage: '',
      expiryPreset: 'manual',
      expiresAtIso: '',
      source: 'system',
      manualOverrideActive: false,
      approvedLeaveFrom: existingRecord.approvedLeaveFrom,
      approvedLeaveTo: existingRecord.approvedLeaveTo,
      updatedAtIso: nowIso,
      lastSeenAtIso: nowIso,
    },
    existingRecord.managerName
  );
  try {
    await setDoc(
      doc(db, 'employeeAvailability', employee.id),
      cleanAvailObj({ ...payload, updatedAt: serverTimestamp() })
    );
  } catch (err) {
    console.warn('Auto-reset availability skipped:', err);
  }
}

export async function syncPunchInAvailability(params: {
  employee: Employee;
  nowMs: number;
  nowIso: string;
}): Promise<void> {
  const { employee, nowMs, nowIso } = params;
  const ref = doc(db, 'employeeAvailability', employee.id);
  try {
    const snap = await getDoc(ref);
    const existing = snap.exists() ? (snap.data() as EmployeeAvailabilityRecord) : null;
    const nextState = computePunchInAvailabilityState({
      existingRecord: existing,
      nowMs,
      nowIso,
    });
    const payload = buildAvailabilityRecordFromEmployee(
      employee,
      {
        ...nextState,
        approvedLeaveFrom: existing?.approvedLeaveFrom,
        approvedLeaveTo: existing?.approvedLeaveTo,
      },
      existing?.managerName
    );
    await setDoc(ref, cleanAvailObj({ ...payload, updatedAt: serverTimestamp() }));
  } catch (err) {
    console.warn('Punch-in availability sync skipped:', err);
  }
}

export async function syncPunchOutAvailability(params: {
  employee: Employee;
  nowIso: string;
}): Promise<void> {
  const { employee, nowIso } = params;
  const ref = doc(db, 'employeeAvailability', employee.id);
  try {
    const snap = await getDoc(ref);
    const existing = snap.exists() ? (snap.data() as EmployeeAvailabilityRecord) : null;
    const nextState = computePunchOutAvailabilityState(nowIso);
    const payload = buildAvailabilityRecordFromEmployee(
      employee,
      {
        ...nextState,
        approvedLeaveFrom: existing?.approvedLeaveFrom,
        approvedLeaveTo: existing?.approvedLeaveTo,
      },
      existing?.managerName
    );
    await setDoc(ref, cleanAvailObj({ ...payload, updatedAt: serverTimestamp() }));
  } catch (err) {
    console.warn('Punch-out availability sync skipped:', err);
  }
}

export async function syncApprovedLeaveDatesOnAvailability(params: {
  targetEmployee: Employee;
  approvedLeaveFrom: string;
  approvedLeaveTo: string;
}): Promise<void> {
  const { targetEmployee, approvedLeaveFrom, approvedLeaveTo } = params;
  const ref = doc(db, 'employeeAvailability', targetEmployee.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const nowIso = new Date().toISOString();
      const base = buildAvailabilityRecordFromEmployee(targetEmployee, {
        status: 'Offline',
        customMessage: '',
        expiryPreset: 'manual',
        expiresAtIso: '',
        source: 'leave',
        manualOverrideActive: false,
        approvedLeaveFrom,
        approvedLeaveTo,
        updatedAtIso: nowIso,
        lastSeenAtIso: nowIso,
      });
      await setDoc(ref, cleanAvailObj({ ...base, updatedAt: serverTimestamp() }));
      return;
    }

    await updateDoc(ref, {
      approvedLeaveFrom,
      approvedLeaveTo,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Approved leave marker sync on availability skipped:', err);
  }
}

export function subscribeToVisibleAvailability(params: {
  employee: Employee;
  canViewAllEmployees: boolean;
  onUpdate: (records: EmployeeAvailabilityRecord[]) => void;
  onError?: (err: Error) => void;
}): Unsubscribe {
  const { employee, canViewAllEmployees, onUpdate, onError } = params;
  const colRef = collection(db, 'employeeAvailability');
  const callerCompany = normalizeCompanyId(employee.companyId);

  if (employee.role === 'super_admin') {
    return onSnapshot(
      colRef,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<EmployeeAvailabilityRecord, 'id'>),
        }));
        onUpdate(list);
      },
      (err) => onError?.(err)
    );
  }

  if (employee.role === 'team_leader' && !canViewAllEmployees) {
    const byId = new Map<string, EmployeeAvailabilityRecord>();
    const emit = () => onUpdate(Array.from(byId.values()));

    const unsubSelf = onSnapshot(
      query(colRef, where('employeeUid', '==', employee.uid)),
      (snap) => {
        snap.docs.forEach((d) => {
          byId.set(d.id, { id: d.id, ...(d.data() as Omit<EmployeeAvailabilityRecord, 'id'>) });
        });
        emit();
      },
      (err) => onError?.(err)
    );

    const unsubTeam = onSnapshot(
      query(
        colRef,
        where('companyId', '==', callerCompany),
        where('managerUid', '==', employee.uid)
      ),
      (snap) => {
        const nextIds = new Set(snap.docs.map((d) => d.id));
        Array.from(byId.entries()).forEach(([id, rec]) => {
          if (rec.employeeUid !== employee.uid && !nextIds.has(id)) {
            byId.delete(id);
          }
        });
        snap.docs.forEach((d) => {
          byId.set(d.id, { id: d.id, ...(d.data() as Omit<EmployeeAvailabilityRecord, 'id'>) });
        });
        emit();
      },
      (err) => onError?.(err)
    );

    return () => {
      unsubSelf();
      unsubTeam();
    };
  }

  // Regular employees and company-wide Team Leaders see strictly within their authorized company.
  return onSnapshot(
    query(colRef, where('companyId', '==', callerCompany)),
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<EmployeeAvailabilityRecord, 'id'>),
      }));
      onUpdate(list);
    },
    (err) => onError?.(err)
  );
}
