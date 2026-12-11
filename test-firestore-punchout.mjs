import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, serverTimestamp, Timestamp } from 'firebase/firestore';

const projectId = 'demo-attendance-rules';
const uid = 'employee-test-uid';
const employeeId = 'emp_1795603000975_dr133s';
const recordId = employeeId + '_2026-12-10';
const rules = await readFile(new URL('./firestore.rules', import.meta.url), 'utf8');
const env = await initializeTestEnvironment({ projectId, firestore: { rules } });

try {
  const createdAt = Timestamp.fromDate(new Date('2026-12-10T04:00:00.000Z'));
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'employees', employeeId), { uid, status: 'Active', companyId: 'talentgrade' });
    await setDoc(doc(db, 'attendanceRecords', recordId), {
      employeeId, employeeUid: uid, date: '2026-12-10',
      employeeName: 'Test Employee', department: 'Operations', managerUid: 'manager-test-uid',
      createdAt, timezone: 'Asia/Kolkata', punchInTime: '2026-12-10T04:00:00.000Z',
      punchInLat: 25.25151, punchInLng: 55.30146, punchInAccuracy: 110,
      punchInPhotoId: 'photo_test', workingMinutes: 0, scheduledEndTime: '18:30',
      expectedMinutes: 480, status: 'Present', isLate: false, lateByMinutes: 0,
      isEarlyDeparture: false, earlyDepartureMinutes: 0, updatedAt: createdAt
    });
  });
  const db = env.authenticatedContext(uid).firestore();
  await assertSucceeds(setDoc(doc(db, 'attendancePhotos', 'photo_out_test'), {
    employeeId, employeeUid: uid, attendanceRecordId: recordId, punchType: 'out',
    date: '2026-12-10', capturedAt: serverTimestamp(), mimeType: 'image/jpeg',
    dataUrl: 'data:image/jpeg;base64,abcdefghijklmnopqrstuvwxyz0123456789'
  }));
  await assertSucceeds(updateDoc(doc(db, 'attendanceRecords', recordId), {
    punchOutPhotoId: 'photo_out_test',
    punchOutTime: '2026-12-10T06:55:44.365Z', punchOutLat: 25.25151, punchOutLng: 55.30146,
    punchOutAccuracy: 110, workingMinutes: 176, scheduledEndTime: '18:30',
    expectedMinutes: 480, isEarlyDeparture: true, earlyDepartureMinutes: 304,
    status: 'Half Day', updatedAt: serverTimestamp()
  }));
  console.log('PASS: active employee can GPS-only punch out their own open record');
  await assertFails(updateDoc(doc(db, 'attendanceRecords', 'another_employee_2026-12-10'), {
    punchOutTime: '2026-12-10T06:55:44.365Z', updatedAt: serverTimestamp()
  }));
  console.log('PASS: employee cannot update another employee record');
} finally { await env.cleanup(); }
