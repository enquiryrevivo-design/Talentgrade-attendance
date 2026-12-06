import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { useToast } from '../components/Toast';
import {
  AttendanceRecord,
  AvailabilityAttendanceRef,
  AvailabilityExpiryPreset,
  AvailabilityStatus,
  Employee,
  EmployeeAvailabilityRecord,
  LeaveApplication,
  ResolvedAvailability,
  filterVisibleAvailabilityRecords,
  resolveEffectiveAvailability,
  shouldPersistExpiredAvailabilityReset,
} from '../types/hr';
import {
  fetchAllEmployees,
  fetchAttendanceRecords,
  fetchLeaveApplications,
  getEffectiveSchedule,
  getTodayInTimezone,
} from '../lib/hrService';
import {
  ensureOwnAvailabilityRecord,
  persistExpiredAvailabilityReset,
  subscribeToVisibleAvailability,
  updateMyAvailabilityStatus,
} from '../lib/availabilityService';

interface AvailabilityContextValue {
  rawRecords: EmployeeAvailabilityRecord[];
  visibleRecords: EmployeeAvailabilityRecord[];
  directoryEmployees: Employee[];
  resolvedByEmployeeId: Record<string, ResolvedAvailability>;
  resolvedByUid: Record<string, ResolvedAvailability>;
  myRecord: EmployeeAvailabilityRecord | null;
  myResolved: ResolvedAvailability | null;
  loading: boolean;
  updating: boolean;
  nowMs: number;
  todayStr: string;
  updateMyStatus: (params: {
    status: AvailabilityStatus;
    customMessage?: string;
    expiryPreset?: AvailabilityExpiryPreset;
  }) => Promise<void>;
  clearMyStatusMessage: () => Promise<void>;
  refreshAttendanceOverlay: () => Promise<void>;
  getResolvedForEmployee: (emp?: Partial<Employee> & { id?: string; uid?: string } | null) => ResolvedAvailability | null;
}

const AvailabilityContext = createContext<AvailabilityContextValue | undefined>(undefined);

export function AvailabilityProvider({ children }: { children: React.ReactNode }) {
  const { employee, settings } = useAuth();
  const { showToast } = useToast();

  const [rawRecords, setRawRecords] = useState<EmployeeAvailabilityRecord[]>([]);
  const [directoryEmployees, setDirectoryEmployees] = useState<Employee[]>([]);
  const [todayAttendanceByEmpId, setTodayAttendanceByEmpId] = useState<Record<string, AttendanceRecord>>({});
  const [approvedLeaveTodayByEmpId, setApprovedLeaveTodayByEmpId] = useState<Record<string, LeaveApplication>>({});
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const seededKeyRef = useRef<string>('');
  const expiryResetLockRef = useRef<string>('');

  const canViewAllEmployees = settings?.teamLeaderPermissions?.canViewAllEmployees ?? true;
  const timezone = useMemo(() => {
    if (!employee || !settings) return employee?.timezone || 'Asia/Kolkata';
    return getEffectiveSchedule(employee, settings).timezone;
  }, [employee, settings]);

  const todayStr = useMemo(() => getTodayInTimezone(timezone), [timezone]);

  const loadAttendanceAndLeavesOverlay = useCallback(async () => {
    if (!employee) {
      setDirectoryEmployees([]);
      setTodayAttendanceByEmpId({});
      setApprovedLeaveTodayByEmpId({});
      return;
    }

    try {
      const [attList, leaveList, empList] = await Promise.all([
        fetchAttendanceRecords(employee, undefined, canViewAllEmployees).catch(() => []),
        fetchLeaveApplications(employee).catch(() => []),
        employee.role === 'employee'
          ? Promise.resolve([employee])
          : fetchAllEmployees(employee, canViewAllEmployees).catch(() => [employee]),
      ]);

      const nextAtt: Record<string, AttendanceRecord> = {};
      attList.forEach((rec) => {
        if (rec.date === todayStr) {
          nextAtt[rec.employeeId] = rec;
        }
      });

      const nextLeaves: Record<string, LeaveApplication> = {};
      leaveList.forEach((l) => {
        if (l.status === 'Approved' && todayStr >= l.startDate && todayStr <= l.endDate) {
          nextLeaves[l.employeeId] = l;
        }
      });

      setTodayAttendanceByEmpId(nextAtt);
      setApprovedLeaveTodayByEmpId(nextLeaves);
      setDirectoryEmployees(empList);
    } catch {
      // Soft fail on auxiliary overlay; real-time availability still operates cleanly
    }
  }, [employee, canViewAllEmployees, todayStr]);

  // Real-time Firestore listener on employeeAvailability
  useEffect(() => {
    if (!employee) {
      setRawRecords([]);
      setDirectoryEmployees([]);
      setTodayAttendanceByEmpId({});
      setApprovedLeaveTodayByEmpId({});
      setLoading(false);
      seededKeyRef.current = '';
      return;
    }

    setLoading(true);
    const unsubscribe = subscribeToVisibleAvailability({
      employee,
      canViewAllEmployees,
      onUpdate: (records) => {
        setRawRecords(records);
        setLoading(false);
      },
      onError: () => {
        setLoading(false);
      },
    });

    void loadAttendanceAndLeavesOverlay();

    return () => {
      unsubscribe();
    };
  }, [employee, canViewAllEmployees, loadAttendanceAndLeavesOverlay]);

  // Seed or synchronize caller's own availability profile once per authenticated session/profile update
  useEffect(() => {
    if (!employee) return;
    const syncKey = `${employee.id}|${employee.fullName}|${employee.department}|${employee.designation}|${employee.managerUid || ''}|${employee.profilePhotoAssetId || ''}|${todayStr}`;
    if (seededKeyRef.current === syncKey) return;
    seededKeyRef.current = syncKey;

    const mgr = directoryEmployees.find((e) => e.uid === employee.managerUid || e.id === employee.managerUid);
    void ensureOwnAvailabilityRecord({
      employee,
      todayAttendance: todayAttendanceByEmpId[employee.id] || null,
      approvedLeaveToday: approvedLeaveTodayByEmpId[employee.id] || null,
      managerName: mgr?.fullName,
    });
  }, [employee, directoryEmployees, todayAttendanceByEmpId, approvedLeaveTodayByEmpId, todayStr]);

  // Lightweight timer to refresh expiration countdowns and automatically enforce expiry transitions
  useEffect(() => {
    if (!employee) return;
    const tick = () => setNowMs(Date.now());
    const interval = window.setInterval(tick, 15000);
    const handleFocus = () => tick();
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [employee]);

  const visibleRecords = useMemo(() => {
    if (!employee) return [];
    return filterVisibleAvailabilityRecords({
      items: rawRecords,
      caller: {
        uid: employee.uid,
        role: employee.role,
        companyId: employee.companyId,
      },
      canViewAllCompanyEmployees: canViewAllEmployees,
    });
  }, [rawRecords, employee, canViewAllEmployees]);

  const resolvedByEmployeeId = useMemo(() => {
    const map: Record<string, ResolvedAvailability> = {};
    const recordMap = new Map<string, EmployeeAvailabilityRecord>();
    visibleRecords.forEach((rec) => {
      recordMap.set(rec.employeeId, rec);
    });

    // Resolve all real-time availability records
    recordMap.forEach((rec, empId) => {
      const att = todayAttendanceByEmpId[empId];
      const leave = approvedLeaveTodayByEmpId[empId];
      const attRef: AvailabilityAttendanceRef | null = att
        ? {
            status: att.status,
            punchInTime: att.punchInTime,
            punchOutTime: att.punchOutTime,
          }
        : null;
      map[empId] = resolveEffectiveAvailability({
        record: rec,
        todayDateStr: todayStr,
        approvedLeaveToday: Boolean(leave),
        todayAttendance: attRef,
        nowMs,
      });
    });

    // Include active directory employees who may not have opened the portal yet (e.g. Offline / On Leave / Absent)
    directoryEmployees.forEach((emp) => {
      if (emp.status !== 'Active' || map[emp.id]) return;
      const att = todayAttendanceByEmpId[emp.id];
      const leave = approvedLeaveTodayByEmpId[emp.id];
      const attRef: AvailabilityAttendanceRef | null = att
        ? {
            status: att.status,
            punchInTime: att.punchInTime,
            punchOutTime: att.punchOutTime,
          }
        : null;
      map[emp.id] = resolveEffectiveAvailability({
        record: null,
        employee: emp,
        todayDateStr: todayStr,
        approvedLeaveToday: Boolean(leave),
        todayAttendance: attRef,
        nowMs,
      });
    });

    // Always guarantee caller's own resolved status exists
    if (employee && !map[employee.id]) {
      const att = todayAttendanceByEmpId[employee.id];
      const leave = approvedLeaveTodayByEmpId[employee.id];
      map[employee.id] = resolveEffectiveAvailability({
        record: null,
        employee,
        todayDateStr: todayStr,
        approvedLeaveToday: Boolean(leave),
        todayAttendance: att
          ? {
              status: att.status,
              punchInTime: att.punchInTime,
              punchOutTime: att.punchOutTime,
            }
          : null,
        nowMs,
      });
    }

    return map;
  }, [
    visibleRecords,
    directoryEmployees,
    employee,
    todayAttendanceByEmpId,
    approvedLeaveTodayByEmpId,
    todayStr,
    nowMs,
  ]);

  const resolvedByUid = useMemo(() => {
    const map: Record<string, ResolvedAvailability> = {};
    visibleRecords.forEach((rec) => {
      if (rec.employeeUid && resolvedByEmployeeId[rec.employeeId]) {
        map[rec.employeeUid] = resolvedByEmployeeId[rec.employeeId];
      }
    });
    directoryEmployees.forEach((emp) => {
      if (emp.uid && resolvedByEmployeeId[emp.id] && !map[emp.uid]) {
        map[emp.uid] = resolvedByEmployeeId[emp.id];
      }
    });
    if (employee?.uid && resolvedByEmployeeId[employee.id]) {
      map[employee.uid] = resolvedByEmployeeId[employee.id];
    }
    return map;
  }, [visibleRecords, directoryEmployees, employee, resolvedByEmployeeId]);

  const myRecord = useMemo(() => {
    if (!employee) return null;
    return rawRecords.find((r) => r.employeeId === employee.id || r.employeeUid === employee.uid) || null;
  }, [rawRecords, employee]);

  const myResolved = useMemo(() => {
    if (!employee) return null;
    return resolvedByEmployeeId[employee.id] || resolvedByUid[employee.uid] || null;
  }, [employee, resolvedByEmployeeId, resolvedByUid]);

  // Persist automatic reset back to Available cleanly ONLY for the current owner when their own timed status expires
  useEffect(() => {
    if (!employee || !myRecord || !myResolved) return;
    if (!shouldPersistExpiredAvailabilityReset(myRecord, myResolved, nowMs)) return;
    const resetKey = `${myRecord.employeeId}_${myRecord.expiresAtIso || ''}`;
    if (expiryResetLockRef.current === resetKey) return;
    expiryResetLockRef.current = resetKey;
    void persistExpiredAvailabilityReset({
      employee,
      existingRecord: myRecord,
    });
  }, [employee, myRecord, myResolved, nowMs]);

  const updateMyStatus = useCallback(
    async (params: {
      status: AvailabilityStatus;
      customMessage?: string;
      expiryPreset?: AvailabilityExpiryPreset;
    }) => {
      if (!employee) return;
      setUpdating(true);
      try {
        const nextMsg = params.customMessage !== undefined ? params.customMessage : myRecord?.customMessage || '';
        const nextPreset = params.expiryPreset || 'manual';
        const mgr = directoryEmployees.find(
          (e) => e.uid === employee.managerUid || e.id === employee.managerUid
        );
        const updated = await updateMyAvailabilityStatus({
          employee,
          status: params.status,
          customMessage: nextMsg,
          expiryPreset: nextPreset,
          timezone,
          existingRecord: myRecord,
          managerName: mgr?.fullName,
        });
        setRawRecords((prev) => {
          const exists = prev.some((r) => r.employeeId === updated.employeeId);
          return exists
            ? prev.map((r) => (r.employeeId === updated.employeeId ? updated : r))
            : [...prev, updated];
        });
        setNowMs(Date.now());
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update availability status.', 'error');
        throw err;
      } finally {
        setUpdating(false);
      }
    },
    [employee, myRecord, directoryEmployees, timezone, showToast]
  );

  const clearMyStatusMessage = useCallback(async () => {
    if (!employee) return;
    const activeStatus = myResolved?.baseStatus || 'Available';
    const activePreset = myRecord?.expiryPreset || 'manual';
    await updateMyStatus({
      status: activeStatus,
      customMessage: '',
      expiryPreset: activePreset,
    });
  }, [employee, myResolved?.baseStatus, myRecord?.expiryPreset, updateMyStatus]);

  const getResolvedForEmployee = useCallback(
    (emp?: Partial<Employee> & { id?: string; uid?: string } | null) => {
      if (!emp) return null;
      if (emp.id && resolvedByEmployeeId[emp.id]) return resolvedByEmployeeId[emp.id];
      if (emp.uid && resolvedByUid[emp.uid]) return resolvedByUid[emp.uid];
      return null;
    },
    [resolvedByEmployeeId, resolvedByUid]
  );

  const value = useMemo<AvailabilityContextValue>(
    () => ({
      rawRecords,
      visibleRecords,
      directoryEmployees,
      resolvedByEmployeeId,
      resolvedByUid,
      myRecord,
      myResolved,
      loading,
      updating,
      nowMs,
      todayStr,
      updateMyStatus,
      clearMyStatusMessage,
      refreshAttendanceOverlay: loadAttendanceAndLeavesOverlay,
      getResolvedForEmployee,
    }),
    [
      rawRecords,
      visibleRecords,
      directoryEmployees,
      resolvedByEmployeeId,
      resolvedByUid,
      myRecord,
      myResolved,
      loading,
      updating,
      nowMs,
      todayStr,
      updateMyStatus,
      clearMyStatusMessage,
      loadAttendanceAndLeavesOverlay,
      getResolvedForEmployee,
    ]
  );

  return <AvailabilityContext.Provider value={value}>{children}</AvailabilityContext.Provider>;
}

export function useAvailability(): AvailabilityContextValue {
  const ctx = useContext(AvailabilityContext);
  if (!ctx) {
    throw new Error('useAvailability must be used within an AvailabilityProvider');
  }
  return ctx;
}
