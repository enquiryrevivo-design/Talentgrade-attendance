export type AttendanceRuleAction = 'punch_in' | 'punch_out';

export const ALLOWED_ATTENDANCE_STATUSES = [
  'Present',
  'Late',
  'Half Day',
  'Absent',
  'Leave',
  'Incomplete Attendance',
  'Holiday',
  'Weekly Off',
] as const;

export const ALLOWED_PUNCH_IN_UPDATE_SAME_UID_KEYS = [
  'employeeName',
  'department',
  'timezone',
  'punchInTime',
  'punchInLat',
  'punchInLng',
  'punchInAccuracy',
  'punchInPhotoId',
  'workingMinutes',
  'scheduledEndTime',
  'expectedMinutes',
  'status',
  'isLate',
  'lateByMinutes',
  'isEarlyDeparture',
  'earlyDepartureMinutes',
  'createdAt',
  'updatedAt',
] as const;

export const ALLOWED_PUNCH_IN_UPDATE_RELINK_UID_KEYS = [
  'employeeUid',
  ...ALLOWED_PUNCH_IN_UPDATE_SAME_UID_KEYS,
] as const;

export const ALLOWED_PUNCH_OUT_UPDATE_SAME_UID_KEYS = [
  'employeeName',
  'department',
  'isLate',
  'lateByMinutes',
  'punchOutTime',
  'punchOutLat',
  'punchOutLng',
  'punchOutAccuracy',
  'punchOutPhotoId',
  'workingMinutes',
  'scheduledEndTime',
  'expectedMinutes',
  'isEarlyDeparture',
  'earlyDepartureMinutes',
  'status',
  'createdAt',
  'updatedAt',
] as const;

export const ALLOWED_PUNCH_OUT_UPDATE_RELINK_UID_KEYS = [
  'employeeUid',
  ...ALLOWED_PUNCH_OUT_UPDATE_SAME_UID_KEYS,
] as const;

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function isValidFirestoreDocId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_REGEX.test(id);
}

export function isFirestoreTimestampLike(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  return 'toMillis' in val || 'seconds' in val || '_seconds' in val;
}

export function isFirestoreFieldValueSentinel(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  if (isFirestoreTimestampLike(val)) return false;
  // Firebase v9/v13 FieldValue sentinels expose _methodName or toString/isEqual without timestamp fields
  const rec = val as Record<string, unknown>;
  return typeof rec._methodName === 'string' || typeof rec.isEqual === 'function';
}

function isStringSize(val: unknown, minLen: number, maxLen: number): boolean {
  return typeof val === 'string' && val.length >= minLen && val.length <= maxLen;
}

function isNullableStringSize(data: Record<string, unknown>, field: string, maxLen: number): boolean {
  if (!(field in data) || data[field] === undefined) return true;
  if (data[field] === null) return true;
  return typeof data[field] === 'string' && (data[field] as string).length <= maxLen;
}

function isOptionalNullableNumber(data: Record<string, unknown>, field: string): boolean {
  if (!(field in data) || data[field] === undefined || data[field] === null) return true;
  return typeof data[field] === 'number' && Number.isFinite(data[field] as number);
}

function isOptionalNullableBool(data: Record<string, unknown>, field: string): boolean {
  if (!(field in data) || data[field] === undefined || data[field] === null) return true;
  return typeof data[field] === 'boolean';
}

export function createAttendanceCorrelationId(prefix = 'att_corr'): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${ts}_${rand}`;
}

export function validateAttendanceCaptureInputs(params: {
  lat: number;
  lng: number;
  accuracy: number;
  photoDataUrl: string;
}): { valid: boolean; reason?: string } {
  if (
    typeof params.lat !== 'number' ||
    !Number.isFinite(params.lat) ||
    params.lat < -90 ||
    params.lat > 90 ||
    typeof params.lng !== 'number' ||
    !Number.isFinite(params.lng) ||
    params.lng < -180 ||
    params.lng > 180
  ) {
    return { valid: false, reason: 'Invalid GPS coordinates. Please refresh GPS and try again.' };
  }
  if (
    typeof params.accuracy !== 'number' ||
    !Number.isFinite(params.accuracy) ||
    params.accuracy < 0 ||
    params.accuracy > 5000000
  ) {
    return { valid: false, reason: 'Invalid GPS accuracy reading. Please refresh GPS and try again.' };
  }
  if (
    typeof params.photoDataUrl !== 'string' ||
    !params.photoDataUrl.startsWith('data:image/') ||
    params.photoDataUrl.length < 30 ||
    params.photoDataUrl.length > 750000
  ) {
    return {
      valid: false,
      reason: 'Captured selfie photo is missing or exceeds size limits. Please retake your photo.',
    };
  }
  return { valid: true };
}

export interface AttendancePrecheckResult {
  valid: boolean;
  failures: string[];
}

export function validateAttendanceUpdatePrecheck(params: {
  action: AttendanceRuleAction;
  recordId: string;
  actorUid: string;
  prev: Record<string, unknown>;
  updatePayload: Record<string, unknown>;
}): AttendancePrecheckResult {
  const { action, recordId, actorUid, prev, updatePayload } = params;
  const failures: string[] = [];

  if (!isValidFirestoreDocId(recordId)) {
    failures.push('invalid_record_id');
  }
  if (!isStringSize(actorUid, 1, 128)) {
    failures.push('invalid_actor_uid');
  }

  const incoming: Record<string, unknown> = { ...prev, ...updatePayload };
  for (const [k, v] of Object.entries(incoming)) {
    if (v === undefined) delete incoming[k];
  }

  // 1. Validate isValidAttendanceRecord(incoming)
  const requiredKeys = [
    'employeeId',
    'employeeUid',
    'employeeName',
    'department',
    'date',
    'workingMinutes',
    'status',
    'isLate',
    'lateByMinutes',
    'createdAt',
    'updatedAt',
  ];
  for (const reqKey of requiredKeys) {
    if (!(reqKey in incoming)) {
      failures.push(`missing_required:${reqKey}`);
    }
  }

  const allowedIncomingKeys = new Set([
    'employeeId',
    'employeeUid',
    'employeeName',
    'department',
    'managerUid',
    'date',
    'timezone',
    'punchInTime',
    'punchInLat',
    'punchInLng',
    'punchInAccuracy',
    'punchInPhotoId',
    'punchInPhotoExpired',
    'punchInPhotoExpiredAt',
    'punchOutTime',
    'punchOutLat',
    'punchOutLng',
    'punchOutAccuracy',
    'punchOutPhotoId',
    'punchOutPhotoExpired',
    'punchOutPhotoExpiredAt',
    'workingMinutes',
    'scheduledEndTime',
    'expectedMinutes',
    'status',
    'isLate',
    'lateByMinutes',
    'isEarlyDeparture',
    'earlyDepartureMinutes',
    'notes',
    'createdAt',
    'updatedAt',
  ]);
  for (const key of Object.keys(incoming)) {
    if (!allowedIncomingKeys.has(key)) {
      failures.push(`unexpected_incoming_key:${key}`);
    }
  }

  if (!isStringSize(incoming.employeeId, 1, 128)) failures.push('employeeId_invalid');
  if (!isStringSize(incoming.employeeUid, 1, 128)) failures.push('employeeUid_invalid');
  if (!isStringSize(incoming.employeeName, 1, 120)) failures.push('employeeName_invalid');
  if (!isStringSize(incoming.department, 1, 80)) failures.push('department_invalid');
  if (!isNullableStringSize(incoming, 'managerUid', 128)) failures.push('managerUid_invalid');
  if (!isStringSize(incoming.date, 10, 10)) failures.push('date_invalid');
  if (!isNullableStringSize(incoming, 'timezone', 80)) failures.push('timezone_invalid');
  if (!isNullableStringSize(incoming, 'punchInTime', 64)) failures.push('punchInTime_too_long_or_type');
  if (!isOptionalNullableNumber(incoming, 'punchInLat')) failures.push('punchInLat_invalid');
  if (!isOptionalNullableNumber(incoming, 'punchInLng')) failures.push('punchInLng_invalid');
  if (!isOptionalNullableNumber(incoming, 'punchInAccuracy')) failures.push('punchInAccuracy_invalid');
  if (!isNullableStringSize(incoming, 'punchInPhotoId', 128)) failures.push('punchInPhotoId_invalid');
  if (!isOptionalNullableBool(incoming, 'punchInPhotoExpired')) failures.push('punchInPhotoExpired_invalid');
  if (!isNullableStringSize(incoming, 'punchInPhotoExpiredAt', 40)) failures.push('punchInPhotoExpiredAt_invalid');
  if (!isNullableStringSize(incoming, 'punchOutTime', 40)) failures.push('punchOutTime_invalid');
  if (!isOptionalNullableNumber(incoming, 'punchOutLat')) failures.push('punchOutLat_invalid');
  if (!isOptionalNullableNumber(incoming, 'punchOutLng')) failures.push('punchOutLng_invalid');
  if (!isOptionalNullableNumber(incoming, 'punchOutAccuracy')) failures.push('punchOutAccuracy_invalid');
  if (!isNullableStringSize(incoming, 'punchOutPhotoId', 128)) failures.push('punchOutPhotoId_invalid');
  if (!isOptionalNullableBool(incoming, 'punchOutPhotoExpired')) failures.push('punchOutPhotoExpired_invalid');
  if (!isNullableStringSize(incoming, 'punchOutPhotoExpiredAt', 40)) failures.push('punchOutPhotoExpiredAt_invalid');

  if (
    typeof incoming.workingMinutes !== 'number' ||
    !Number.isFinite(incoming.workingMinutes) ||
    incoming.workingMinutes < 0 ||
    incoming.workingMinutes > 1440
  ) {
    failures.push('workingMinutes_out_of_range');
  }
  if (!isNullableStringSize(incoming, 'scheduledEndTime', 5)) failures.push('scheduledEndTime_invalid');
  if (
    'expectedMinutes' in incoming &&
    incoming.expectedMinutes !== null &&
    (typeof incoming.expectedMinutes !== 'number' ||
      !Number.isFinite(incoming.expectedMinutes) ||
      incoming.expectedMinutes < 0 ||
      incoming.expectedMinutes > 1440)
  ) {
    failures.push('expectedMinutes_out_of_range');
  }
  if (
    typeof incoming.status !== 'string' ||
    !ALLOWED_ATTENDANCE_STATUSES.includes(incoming.status as (typeof ALLOWED_ATTENDANCE_STATUSES)[number])
  ) {
    failures.push('status_invalid');
  }
  if (typeof incoming.isLate !== 'boolean') failures.push('isLate_not_boolean');
  if (
    typeof incoming.lateByMinutes !== 'number' ||
    !Number.isFinite(incoming.lateByMinutes) ||
    incoming.lateByMinutes < 0 ||
    incoming.lateByMinutes > 1440
  ) {
    failures.push('lateByMinutes_out_of_range');
  }
  if (!isOptionalNullableBool(incoming, 'isEarlyDeparture')) failures.push('isEarlyDeparture_invalid');
  if (
    'earlyDepartureMinutes' in incoming &&
    incoming.earlyDepartureMinutes !== null &&
    (typeof incoming.earlyDepartureMinutes !== 'number' ||
      !Number.isFinite(incoming.earlyDepartureMinutes) ||
      incoming.earlyDepartureMinutes < 0 ||
      incoming.earlyDepartureMinutes > 1440)
  ) {
    failures.push('earlyDepartureMinutes_out_of_range');
  }
  if (!isNullableStringSize(incoming, 'notes', 500)) failures.push('notes_invalid');

  // 2. createdAt / updatedAt serverTimestamp invariants
  const prevHasTimestampCreatedAt = isFirestoreTimestampLike(prev.createdAt);
  if (prevHasTimestampCreatedAt) {
    if ('createdAt' in updatePayload) {
      failures.push('createdAt_modified_when_already_timestamp');
    }
  } else if (!isFirestoreFieldValueSentinel(updatePayload.createdAt) && !isFirestoreTimestampLike(updatePayload.createdAt)) {
    failures.push('createdAt_heal_missing_server_timestamp');
  }
  if (!isFirestoreFieldValueSentinel(updatePayload.updatedAt) && !isFirestoreTimestampLike(updatePayload.updatedAt)) {
    failures.push('updatedAt_missing_server_timestamp');
  }

  // 3. Employee ownership & immutable record identity constraints
  const prevEmpId = typeof prev.employeeId === 'string' ? prev.employeeId : '';
  const prevDate = typeof prev.date === 'string' ? prev.date : '';
  if (incoming.employeeUid !== actorUid) failures.push('incoming_employeeUid_mismatch');
  if (incoming.employeeId !== prevEmpId) failures.push('incoming_employeeId_changed');
  if (incoming.date !== prevDate) failures.push('incoming_date_changed');
  if (recordId !== `${prevEmpId}_${prevDate}`) failures.push('recordId_mismatch_emp_date');

  const prevNameCanHeal =
    typeof prev.employeeName !== 'string' ||
    prev.employeeName.trim().length === 0 ||
    prev.employeeName.length > 120;
  if (!prevNameCanHeal && incoming.employeeName !== prev.employeeName) {
    failures.push('employeeName_modified_when_non_empty');
  }
  const prevDeptCanHeal =
    typeof prev.department !== 'string' ||
    prev.department.trim().length === 0 ||
    prev.department.length > 80;
  if (!prevDeptCanHeal && incoming.department !== prev.department) {
    failures.push('department_modified_when_non_empty');
  }

  // 4. Transition branch checks
  const prevUidMatches = prev.employeeUid === actorUid;
  const updateKeys = Object.keys(updatePayload);

  if (action === 'punch_in') {
    if (typeof prev.punchInTime === 'string' && prev.punchInTime.length > 0) {
      failures.push('punch_in_already_present');
    }
    const allowedSet = new Set<string>(
      prevUidMatches ? ALLOWED_PUNCH_IN_UPDATE_SAME_UID_KEYS : ALLOWED_PUNCH_IN_UPDATE_RELINK_UID_KEYS
    );
    for (const k of updateKeys) {
      if (!allowedSet.has(k)) failures.push(`disallowed_update_key:${k}`);
    }
  } else {
    if (typeof prev.punchInTime !== 'string' || prev.punchInTime.length === 0) {
      failures.push('punch_out_requires_non_empty_punchInTime');
    }
    if (typeof prev.punchOutTime === 'string' && prev.punchOutTime.length > 0) {
      failures.push('punch_out_already_present');
    }
    if (!isStringSize(incoming.punchOutTime, 10, 40)) {
      failures.push('punchOutTime_required_10_40');
    }
    if (!isStringSize(incoming.punchOutPhotoId, 1, 128)) {
      failures.push('punchOutPhotoId_required_1_128');
    }
    if (
      typeof incoming.punchOutLat !== 'number' ||
      !Number.isFinite(incoming.punchOutLat) ||
      incoming.punchOutLat < -90 ||
      incoming.punchOutLat > 90
    ) {
      failures.push('punchOutLat_out_of_range');
    }
    if (
      typeof incoming.punchOutLng !== 'number' ||
      !Number.isFinite(incoming.punchOutLng) ||
      incoming.punchOutLng < -180 ||
      incoming.punchOutLng > 180
    ) {
      failures.push('punchOutLng_out_of_range');
    }
    if (
      typeof incoming.punchOutAccuracy !== 'number' ||
      !Number.isFinite(incoming.punchOutAccuracy) ||
      incoming.punchOutAccuracy < 0 ||
      incoming.punchOutAccuracy > 5000000
    ) {
      failures.push('punchOutAccuracy_out_of_range');
    }
    if (
      typeof incoming.status !== 'string' ||
      !['Present', 'Late', 'Half Day'].includes(incoming.status)
    ) {
      failures.push('punchOut_status_invalid');
    }
    if (typeof incoming.isEarlyDeparture !== 'boolean') {
      failures.push('punchOut_isEarlyDeparture_required_bool');
    }
    if (
      typeof incoming.earlyDepartureMinutes !== 'number' ||
      !Number.isFinite(incoming.earlyDepartureMinutes) ||
      incoming.earlyDepartureMinutes < 0 ||
      incoming.earlyDepartureMinutes > 1440
    ) {
      failures.push('punchOut_earlyDepartureMinutes_required');
    }
    if (
      typeof incoming.expectedMinutes !== 'number' ||
      !Number.isFinite(incoming.expectedMinutes) ||
      incoming.expectedMinutes < 0 ||
      incoming.expectedMinutes > 1440
    ) {
      failures.push('punchOut_expectedMinutes_required');
    }
    if (typeof prev.isLate === 'boolean' && incoming.isLate !== prev.isLate) {
      failures.push('isLate_modified_when_already_boolean');
    }
    if (
      typeof prev.lateByMinutes === 'number' &&
      Number.isFinite(prev.lateByMinutes) &&
      prev.lateByMinutes >= 0 &&
      prev.lateByMinutes <= 1440 &&
      incoming.lateByMinutes !== prev.lateByMinutes
    ) {
      failures.push('lateByMinutes_modified_when_already_valid');
    }
    const allowedSet = new Set<string>(
      prevUidMatches ? ALLOWED_PUNCH_OUT_UPDATE_SAME_UID_KEYS : ALLOWED_PUNCH_OUT_UPDATE_RELINK_UID_KEYS
    );
    for (const k of updateKeys) {
      if (!allowedSet.has(k)) failures.push(`disallowed_update_key:${k}`);
    }
  }

  return {
    valid: failures.length === 0,
    failures,
  };
}
