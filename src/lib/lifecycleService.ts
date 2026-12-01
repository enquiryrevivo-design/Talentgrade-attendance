import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  addDaysToIsoDate,
  CompanyId,
  computeOffboardingProgress,
  computeOnboardingProgress,
  DEFAULT_OFFBOARDING_CHECKLIST,
  DEFAULT_ONBOARDING_CHECKLIST,
  DEFAULT_ONBOARDING_DOCUMENTS,
  Employee,
  EmployeeDocumentRequest,
  EmployeeDocumentStatus,
  EmployeeDocumentType,
  EmployeeStatus,
  evaluateOffboardingClearance,
  ExitType,
  FinalSettlementStatus,
  isLifecycleTaskOverdue,
  LifecycleAssigneeRole,
  LifecycleChecklistTemplateItem,
  LifecycleTask,
  LifecycleTaskCategory,
  LifecycleTaskPriority,
  LifecycleTaskStatus,
  LifecycleWorkflowType,
  normalizeCompanyId,
  OffboardingClearanceEvaluation,
  OffboardingRecord,
  OffboardingStatus,
  OnboardingDocTemplateItem,
  OnboardingRecord,
  OnboardingStatus,
  CompanyAsset,
  AssetAssignment,
} from '../types/hr';
import { cleanObject, getTodayInTimezone, makeSafeId, writeAuditLog } from './hrService';

function timestampToMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'string') {
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof ts === 'object' && ts !== null) {
    const maybe = ts as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  }
  return 0;
}

function assertLifecycleManagerPermission(
  actor: Employee,
  canManageLifecycle: boolean,
  targetCompanyId: CompanyId
): void {
  const isSuperAdmin = actor.role === 'super_admin';
  const isAllowedLeader = actor.role === 'team_leader' && canManageLifecycle;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('Only Super Admins or authorized HR Lifecycle Managers can manage onboarding and offboarding workflows.');
  }
  if (!isSuperAdmin && normalizeCompanyId(actor.companyId) !== targetCompanyId) {
    throw new Error('Cross-company lifecycle management is restricted to Super Admin.');
  }
}

function resolveAssigneeFromRole(params: {
  role: LifecycleAssigneeRole;
  targetEmployee: Employee;
  hrCoordinatorUid: string;
  hrCoordinatorName: string;
  managerUid?: string;
  managerName?: string;
  explicitUid?: string;
  explicitName?: string;
  employees: Employee[];
}): { uid?: string; name?: string } {
  if (params.explicitUid) {
    const found = params.employees.find((e) => e.uid === params.explicitUid);
    return {
      uid: params.explicitUid,
      name: params.explicitName || found?.fullName || undefined,
    };
  }
  if (params.role === 'employee') {
    return {
      uid: params.targetEmployee.uid || undefined,
      name: params.targetEmployee.fullName,
    };
  }
  if (params.role === 'manager') {
    if (params.managerUid) {
      const mgr = params.employees.find((e) => e.uid === params.managerUid);
      return {
        uid: params.managerUid,
        name: params.managerName || mgr?.fullName || 'Reporting Manager',
      };
    }
    return {
      uid: params.hrCoordinatorUid || undefined,
      name: params.hrCoordinatorName,
    };
  }
  if (params.role === 'hr') {
    return {
      uid: params.hrCoordinatorUid || undefined,
      name: params.hrCoordinatorName,
    };
  }
  // IT / Admin / Finance: default to HR coordinator until specifically reassigned
  return {
    uid: params.hrCoordinatorUid || undefined,
    name: `${params.role.toUpperCase()} (${params.hrCoordinatorName})`,
  };
}

async function createLifecycleNotification(params: {
  id: string;
  eventType:
    | 'onboarding_task_assigned'
    | 'offboarding_task_assigned'
    | 'task_deadline_alert'
    | 'task_overdue'
    | 'document_requested'
    | 'document_rejected'
    | 'onboarding_completed'
    | 'asset_return_reminder'
    | 'clearance_pending';
  targetUid: string;
  requestId: string;
  targetEmployeeId: string;
  targetEmployeeName: string;
  department: string;
  deadlineDate?: string;
  title: string;
  message: string;
  note?: string;
  actor: Employee;
}): Promise<void> {
  if (!params.targetUid) return;
  const actorUid = auth.currentUser?.uid || params.actor.uid;
  const actorName = (params.actor.fullName || params.actor.email || 'HR').slice(0, 120);
  const safeId = params.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  try {
    await setDoc(
      doc(db, 'hrNotifications', safeId),
      cleanObject({
        category: 'lifecycle',
        eventType: params.eventType,
        audienceType: 'user',
        targetUid: params.targetUid,
        targetPage: 'lifecycle',
        requestId: params.requestId,
        employeeId: params.targetEmployeeId,
        employeeName: params.targetEmployeeName.slice(0, 120),
        department: (params.department || 'General').slice(0, 80),
        deadlineDate: params.deadlineDate,
        title: params.title.slice(0, 160),
        message: params.message.slice(0, 400),
        note: params.note ? params.note.slice(0, 300) : undefined,
        actorUid,
        actorName,
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Lifecycle notification warning:', err);
  }
}

export async function fetchOnboardingRecords(
  actor: Employee,
  canManageLifecycle: boolean
): Promise<OnboardingRecord[]> {
  try {
    const actorCompany = normalizeCompanyId(actor.companyId);
    if (actor.role === 'super_admin') {
      const snap = await getDocs(
        query(collection(db, 'onboardingRecords'), orderBy('createdAt', 'desc'), limit(300))
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OnboardingRecord, 'id'>) }));
    }
    if (actor.role === 'team_leader' && canManageLifecycle) {
      const snap = await getDocs(
        query(collection(db, 'onboardingRecords'), where('companyId', '==', actorCompany))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<OnboardingRecord, 'id'>) }))
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    }
    if (actor.role === 'team_leader') {
      const [ownSnap, mgrSnap] = await Promise.all([
        getDocs(query(collection(db, 'onboardingRecords'), where('employeeUid', '==', actor.uid))),
        getDocs(query(collection(db, 'onboardingRecords'), where('managerUid', '==', actor.uid))),
      ]);
      const map = new Map<string, OnboardingRecord>();
      for (const d of [...ownSnap.docs, ...mgrSnap.docs]) {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<OnboardingRecord, 'id'>) });
      }
      return Array.from(map.values()).sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    }
    const snap = await getDocs(
      query(collection(db, 'onboardingRecords'), where('employeeUid', '==', actor.uid))
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OnboardingRecord, 'id'>) }))
      .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'onboardingRecords');
  }
}

export async function fetchOffboardingRecords(
  actor: Employee,
  canManageLifecycle: boolean
): Promise<OffboardingRecord[]> {
  try {
    const actorCompany = normalizeCompanyId(actor.companyId);
    if (actor.role === 'super_admin') {
      const snap = await getDocs(
        query(collection(db, 'offboardingRecords'), orderBy('createdAt', 'desc'), limit(300))
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OffboardingRecord, 'id'>) }));
    }
    if (actor.role === 'team_leader' && canManageLifecycle) {
      const snap = await getDocs(
        query(collection(db, 'offboardingRecords'), where('companyId', '==', actorCompany))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<OffboardingRecord, 'id'>) }))
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    }
    if (actor.role === 'team_leader') {
      const [ownSnap, mgrSnap] = await Promise.all([
        getDocs(query(collection(db, 'offboardingRecords'), where('employeeUid', '==', actor.uid))),
        getDocs(query(collection(db, 'offboardingRecords'), where('managerUid', '==', actor.uid))),
      ]);
      const map = new Map<string, OffboardingRecord>();
      for (const d of [...ownSnap.docs, ...mgrSnap.docs]) {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<OffboardingRecord, 'id'>) });
      }
      return Array.from(map.values()).sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    }
    const snap = await getDocs(
      query(collection(db, 'offboardingRecords'), where('employeeUid', '==', actor.uid))
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OffboardingRecord, 'id'>) }))
      .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'offboardingRecords');
  }
}

export async function fetchLifecycleTasks(
  actor: Employee,
  canManageLifecycle: boolean
): Promise<LifecycleTask[]> {
  try {
    const actorCompany = normalizeCompanyId(actor.companyId);
    if (actor.role === 'super_admin') {
      const snap = await getDocs(
        query(collection(db, 'lifecycleTasks'), orderBy('createdAt', 'desc'), limit(800))
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LifecycleTask, 'id'>) }));
    }
    if (actor.role === 'team_leader' && canManageLifecycle) {
      const snap = await getDocs(
        query(collection(db, 'lifecycleTasks'), where('companyId', '==', actorCompany))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LifecycleTask, 'id'>) }))
        .sort((a, b) => a.deadline.localeCompare(b.deadline));
    }
    if (actor.role === 'team_leader') {
      const [ownSnap, assignedSnap, mgrSnap] = await Promise.all([
        getDocs(query(collection(db, 'lifecycleTasks'), where('employeeUid', '==', actor.uid))),
        getDocs(query(collection(db, 'lifecycleTasks'), where('assignedToUid', '==', actor.uid))),
        getDocs(query(collection(db, 'lifecycleTasks'), where('managerUid', '==', actor.uid))),
      ]);
      const map = new Map<string, LifecycleTask>();
      for (const d of [...ownSnap.docs, ...assignedSnap.docs, ...mgrSnap.docs]) {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<LifecycleTask, 'id'>) });
      }
      return Array.from(map.values()).sort((a, b) => a.deadline.localeCompare(b.deadline));
    }
    const [ownSnap, assignedSnap] = await Promise.all([
      getDocs(query(collection(db, 'lifecycleTasks'), where('employeeUid', '==', actor.uid))),
      getDocs(query(collection(db, 'lifecycleTasks'), where('assignedToUid', '==', actor.uid))),
    ]);
    const map = new Map<string, LifecycleTask>();
    for (const d of [...ownSnap.docs, ...assignedSnap.docs]) {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<LifecycleTask, 'id'>) });
    }
    return Array.from(map.values()).sort((a, b) => a.deadline.localeCompare(b.deadline));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'lifecycleTasks');
  }
}

export async function fetchEmployeeDocuments(
  actor: Employee,
  canManageLifecycle: boolean
): Promise<EmployeeDocumentRequest[]> {
  try {
    const actorCompany = normalizeCompanyId(actor.companyId);
    if (actor.role === 'super_admin') {
      const snap = await getDocs(
        query(collection(db, 'employeeDocuments'), orderBy('createdAt', 'desc'), limit(800))
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmployeeDocumentRequest, 'id'>) }));
    }
    if (actor.role === 'team_leader' && canManageLifecycle) {
      const snap = await getDocs(
        query(collection(db, 'employeeDocuments'), where('companyId', '==', actorCompany))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<EmployeeDocumentRequest, 'id'>) }))
        .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    }
    if (actor.role === 'team_leader') {
      const [ownSnap, mgrSnap] = await Promise.all([
        getDocs(query(collection(db, 'employeeDocuments'), where('employeeUid', '==', actor.uid))),
        getDocs(query(collection(db, 'employeeDocuments'), where('managerUid', '==', actor.uid))),
      ]);
      const map = new Map<string, EmployeeDocumentRequest>();
      for (const d of [...ownSnap.docs, ...mgrSnap.docs]) {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<EmployeeDocumentRequest, 'id'>) });
      }
      return Array.from(map.values()).sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
    }
    const snap = await getDocs(
      query(collection(db, 'employeeDocuments'), where('employeeUid', '==', actor.uid))
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<EmployeeDocumentRequest, 'id'>) }))
      .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'employeeDocuments');
  }
}

export async function recalculateOnboardingProgress(
  recordId: string,
  actor?: Employee
): Promise<{ percentage: number; status: OnboardingStatus }> {
  const recRef = doc(db, 'onboardingRecords', recordId);
  const recSnap = await getDoc(recRef);
  if (!recSnap.exists()) {
    throw new Error('Onboarding record not found.');
  }
  const existing = { id: recSnap.id, ...(recSnap.data() as Omit<OnboardingRecord, 'id'>) };

  const [tasksSnap, docsSnap] = await Promise.all([
    getDocs(query(collection(db, 'lifecycleTasks'), where('recordId', '==', recordId))),
    getDocs(query(collection(db, 'employeeDocuments'), where('onboardingId', '==', recordId))),
  ]);

  const tasks = tasksSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LifecycleTask, 'id'>) }));
  const docs = docsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmployeeDocumentRequest, 'id'>) }));

  const percentage = computeOnboardingProgress(tasks, docs);
  let nextStatus: OnboardingStatus = existing.status;

  if (existing.status !== 'On Hold') {
    if (percentage >= 100 && (tasks.length > 0 || docs.length > 0)) {
      nextStatus = 'Completed';
    } else if (
      tasks.some((t) => t.status === 'Completed' || t.status === 'In Progress') ||
      docs.some((d) => d.status === 'Uploaded' || d.status === 'Approved')
    ) {
      nextStatus = 'In Progress';
    } else {
      nextStatus = 'Not Started';
    }
  }

  const patch: Record<string, unknown> = {
    completionPercentage: percentage,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };
  if (nextStatus === 'Completed' && !existing.completedAtIso) {
    patch.completedAtIso = new Date().toISOString();
  }

  await updateDoc(recRef, patch);

  if (nextStatus === 'Completed' && existing.status !== 'Completed' && actor) {
    await Promise.all([
      existing.employeeUid
        ? createLifecycleNotification({
            id: `hrn_ob_done_${recordId}_${existing.employeeUid}`,
            eventType: 'onboarding_completed',
            targetUid: existing.employeeUid,
            requestId: recordId,
            targetEmployeeId: existing.employeeId,
            targetEmployeeName: existing.employeeName,
            department: existing.department,
            title: 'Onboarding Completed',
            message: `Congratulations ${existing.employeeName}! All onboarding tasks and required documents are now completed.`,
            actor,
          })
        : Promise.resolve(),
      existing.hrCoordinatorUid
        ? createLifecycleNotification({
            id: `hrn_ob_done_hr_${recordId}`,
            eventType: 'onboarding_completed',
            targetUid: existing.hrCoordinatorUid,
            requestId: recordId,
            targetEmployeeId: existing.employeeId,
            targetEmployeeName: existing.employeeName,
            department: existing.department,
            title: `Onboarding Completed: ${existing.employeeName}`,
            message: `Onboarding checklist and document verification for ${existing.employeeName} (${existing.employeeCode}) reached 100%.`,
            actor,
          })
        : Promise.resolve(),
    ]);
  }

  return { percentage, status: nextStatus };
}

export async function recalculateOffboardingProgress(recordId: string): Promise<number> {
  const recRef = doc(db, 'offboardingRecords', recordId);
  const recSnap = await getDoc(recRef);
  if (!recSnap.exists()) throw new Error('Offboarding record not found.');
  const existing = { id: recSnap.id, ...(recSnap.data() as Omit<OffboardingRecord, 'id'>) };

  const tasksSnap = await getDocs(
    query(collection(db, 'lifecycleTasks'), where('recordId', '==', recordId))
  );
  const tasks = tasksSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LifecycleTask, 'id'>) }));
  const pct = computeOffboardingProgress(tasks);

  let nextStatus: OffboardingStatus = existing.status;
  if (existing.status !== 'Cleared' && existing.status !== 'Cancelled') {
    if (pct >= 100 && existing.finalSettlementStatus !== 'Settled') {
      nextStatus = 'Pending Final Settlement';
    } else if (tasks.some((t) => t.status === 'Completed' || t.status === 'In Progress')) {
      nextStatus = 'Clearance In Progress';
    }
  }

  await updateDoc(recRef, {
    completionPercentage: pct,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  return pct;
}

export async function createOnboardingWorkflow(params: {
  targetEmployee: Employee;
  joiningDate: string;
  department: string;
  designation: string;
  managerUid?: string;
  managerName?: string;
  hrCoordinatorUid: string;
  hrCoordinatorName: string;
  notes?: string;
  checklistItems?: LifecycleChecklistTemplateItem[];
  documentItems?: OnboardingDocTemplateItem[];
  allEmployees: Employee[];
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<OnboardingRecord> {
  const companyId = normalizeCompanyId(params.targetEmployee.companyId);
  assertLifecycleManagerPermission(params.actor, params.canManageLifecycle, companyId);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.joiningDate)) {
    throw new Error('Valid joining date (YYYY-MM-DD) is required.');
  }

  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const callerName = (params.actor.fullName || params.actor.email || 'HR').trim().slice(0, 120);
  const recordId = makeSafeId('onb');
  const nowIso = new Date().toISOString();

  const tasksTemplate = params.checklistItems ?? DEFAULT_ONBOARDING_CHECKLIST;
  const docsTemplate = params.documentItems ?? DEFAULT_ONBOARDING_DOCUMENTS;

  const recordPayload = cleanObject({
    employeeId: params.targetEmployee.id,
    employeeUid: params.targetEmployee.uid || '',
    employeeCode: (params.targetEmployee.employeeCode || 'EMP').slice(0, 40),
    employeeName: params.targetEmployee.fullName.slice(0, 120),
    employeeEmail: params.targetEmployee.email.slice(0, 160),
    companyId,
    department: (params.department || params.targetEmployee.department || 'General').slice(0, 80),
    designation: (params.designation || params.targetEmployee.designation || 'Employee').slice(0, 100),
    joiningDate: params.joiningDate,
    managerUid: params.managerUid || params.targetEmployee.managerUid || undefined,
    managerName: params.managerName || undefined,
    hrCoordinatorUid: params.hrCoordinatorUid,
    hrCoordinatorName: params.hrCoordinatorName.slice(0, 120),
    status: 'In Progress' as OnboardingStatus,
    completionPercentage: 0,
    notes: params.notes?.trim().slice(0, 500) || undefined,
    createdByUid: callerUid,
    createdByName: callerName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'onboardingRecords', recordId), recordPayload);

  const notifyMap = new Map<string, { count: number; earliestDeadline: string; roles: Set<string> }>();

  for (const item of tasksTemplate) {
    const taskId = makeSafeId('lft');
    const deadline = addDaysToIsoDate(params.joiningDate, item.offsetDays);
    const resolved = resolveAssigneeFromRole({
      role: item.assignedToRole,
      targetEmployee: params.targetEmployee,
      hrCoordinatorUid: params.hrCoordinatorUid,
      hrCoordinatorName: params.hrCoordinatorName,
      managerUid: params.managerUid || params.targetEmployee.managerUid,
      managerName: params.managerName,
      employees: params.allEmployees,
    });

    batch.set(
      doc(db, 'lifecycleTasks', taskId),
      cleanObject({
        workflowType: 'onboarding' as LifecycleWorkflowType,
        recordId,
        companyId,
        employeeId: params.targetEmployee.id,
        employeeUid: params.targetEmployee.uid || '',
        employeeName: params.targetEmployee.fullName.slice(0, 120),
        department: (params.department || params.targetEmployee.department || 'General').slice(0, 80),
        managerUid: params.managerUid || params.targetEmployee.managerUid || undefined,
        hrCoordinatorUid: params.hrCoordinatorUid,
        title: item.title.slice(0, 160),
        description: item.description?.slice(0, 500) || undefined,
        category: item.category,
        mandatory: Boolean(item.mandatory),
        assignedToRole: item.assignedToRole,
        assignedToUid: resolved.uid || undefined,
        assignedToName: resolved.name || undefined,
        deadline,
        priority: item.priority,
        status: 'Pending' as LifecycleTaskStatus,
        createdByUid: callerUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (resolved.uid) {
      const prev = notifyMap.get(resolved.uid) || {
        count: 0,
        earliestDeadline: deadline,
        roles: new Set<string>(),
      };
      prev.count += 1;
      if (deadline < prev.earliestDeadline) prev.earliestDeadline = deadline;
      prev.roles.add(item.category);
      notifyMap.set(resolved.uid, prev);
    }
  }

  for (const docItem of docsTemplate) {
    const docReqId = makeSafeId('edoc');
    batch.set(
      doc(db, 'employeeDocuments', docReqId),
      cleanObject({
        onboardingId: recordId,
        companyId,
        employeeId: params.targetEmployee.id,
        employeeUid: params.targetEmployee.uid || '',
        employeeName: params.targetEmployee.fullName.slice(0, 120),
        department: (params.department || params.targetEmployee.department || 'General').slice(0, 80),
        managerUid: params.managerUid || params.targetEmployee.managerUid || undefined,
        documentType: docItem.documentType,
        title: docItem.title.slice(0, 160),
        description: docItem.description?.slice(0, 400) || undefined,
        required: Boolean(docItem.required),
        status: 'Requested' as EmployeeDocumentStatus,
        requestedByUid: callerUid,
        requestedByName: callerName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  try {
    await batch.commit();

    const notifPromises: Promise<void>[] = [];
    for (const [uid, info] of notifyMap.entries()) {
      notifPromises.push(
        createLifecycleNotification({
          id: `hrn_ob_assign_${recordId}_${uid}`,
          eventType: 'onboarding_task_assigned',
          targetUid: uid,
          requestId: recordId,
          targetEmployeeId: params.targetEmployee.id,
          targetEmployeeName: params.targetEmployee.fullName,
          department: params.department,
          deadlineDate: info.earliestDeadline,
          title: `Onboarding Tasks Assigned (${info.count}) - ${params.targetEmployee.fullName}`,
          message: `${info.count} onboarding task${info.count === 1 ? '' : 's'} (${Array.from(info.roles).join(', ')}) assigned to you. Earliest deadline: ${info.earliestDeadline}.`,
          actor: params.actor,
        })
      );
    }

    if (params.targetEmployee.uid && docsTemplate.length > 0) {
      notifPromises.push(
        createLifecycleNotification({
          id: `hrn_ob_docs_${recordId}_${params.targetEmployee.uid}`,
          eventType: 'document_requested',
          targetUid: params.targetEmployee.uid,
          requestId: recordId,
          targetEmployeeId: params.targetEmployee.id,
          targetEmployeeName: params.targetEmployee.fullName,
          department: params.department,
          deadlineDate: params.joiningDate,
          title: `Onboarding Documents Requested (${docsTemplate.length})`,
          message: `Welcome! Please upload your ${docsTemplate.length} requested onboarding document(s) in the Lifecycle portal.`,
          actor: params.actor,
        })
      );
    }

    await Promise.all([
      ...notifPromises,
      writeAuditLog({
        actor: params.actor,
        action: 'ONBOARDING_STARTED',
        entityType: 'OnboardingRecord',
        entityId: recordId,
        updatedValues: {
          employeeName: params.targetEmployee.fullName,
          companyId,
          joiningDate: params.joiningDate,
          tasksCount: tasksTemplate.length,
          docsCount: docsTemplate.length,
        },
        summary: `Started onboarding workflow for ${params.targetEmployee.fullName} (${params.targetEmployee.employeeCode}) with ${tasksTemplate.length} tasks and ${docsTemplate.length} document requests.`,
      }),
    ]);

    return {
      id: recordId,
      ...(recordPayload as unknown as Omit<OnboardingRecord, 'id'>),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `onboardingRecords/${recordId}`);
  }
}

export async function createOffboardingWorkflow(params: {
  targetEmployee: Employee;
  exitInitiationDate: string;
  resignationDate?: string;
  lastWorkingDay: string;
  exitReason: string;
  exitType: ExitType;
  hrCoordinatorUid: string;
  hrCoordinatorName: string;
  managerUid?: string;
  managerName?: string;
  checklistItems?: LifecycleChecklistTemplateItem[];
  activeAssetCount?: number;
  allEmployees: Employee[];
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<OffboardingRecord> {
  const companyId = normalizeCompanyId(params.targetEmployee.companyId);
  assertLifecycleManagerPermission(params.actor, params.canManageLifecycle, companyId);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.exitInitiationDate) || !/^\d{4}-\d{2}-\d{2}$/.test(params.lastWorkingDay)) {
    throw new Error('Valid exit initiation date and last working day (YYYY-MM-DD) are required.');
  }
  if (!params.exitReason.trim()) {
    throw new Error('Exit reason is required.');
  }

  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const callerName = (params.actor.fullName || params.actor.email || 'HR').trim().slice(0, 120);
  const recordId = makeSafeId('off');
  const nowIso = new Date().toISOString();
  const tasksTemplate = params.checklistItems ?? DEFAULT_OFFBOARDING_CHECKLIST;

  const recordPayload = cleanObject({
    employeeId: params.targetEmployee.id,
    employeeUid: params.targetEmployee.uid || '',
    employeeCode: (params.targetEmployee.employeeCode || 'EMP').slice(0, 40),
    employeeName: params.targetEmployee.fullName.slice(0, 120),
    employeeEmail: params.targetEmployee.email.slice(0, 160),
    companyId,
    department: (params.targetEmployee.department || 'General').slice(0, 80),
    designation: (params.targetEmployee.designation || 'Employee').slice(0, 100),
    exitInitiationDate: params.exitInitiationDate,
    resignationDate: params.resignationDate?.trim() || undefined,
    lastWorkingDay: params.lastWorkingDay,
    exitReason: params.exitReason.trim().slice(0, 500),
    exitType: params.exitType,
    hrCoordinatorUid: params.hrCoordinatorUid,
    hrCoordinatorName: params.hrCoordinatorName.slice(0, 120),
    managerUid: params.managerUid || params.targetEmployee.managerUid || undefined,
    managerName: params.managerName || undefined,
    status: 'Clearance In Progress' as OffboardingStatus,
    exitInterviewCompleted: false,
    finalSettlementStatus: 'Pending' as FinalSettlementStatus,
    completionPercentage: 0,
    createdByUid: callerUid,
    createdByName: callerName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'offboardingRecords', recordId), recordPayload);

  const notifyMap = new Map<string, { count: number; earliestDeadline: string; roles: Set<string> }>();

  for (const item of tasksTemplate) {
    const taskId = makeSafeId('lft');
    const deadline = addDaysToIsoDate(params.lastWorkingDay, item.offsetDays);
    const resolved = resolveAssigneeFromRole({
      role: item.assignedToRole,
      targetEmployee: params.targetEmployee,
      hrCoordinatorUid: params.hrCoordinatorUid,
      hrCoordinatorName: params.hrCoordinatorName,
      managerUid: params.managerUid || params.targetEmployee.managerUid,
      managerName: params.managerName,
      employees: params.allEmployees,
    });

    batch.set(
      doc(db, 'lifecycleTasks', taskId),
      cleanObject({
        workflowType: 'offboarding' as LifecycleWorkflowType,
        recordId,
        companyId,
        employeeId: params.targetEmployee.id,
        employeeUid: params.targetEmployee.uid || '',
        employeeName: params.targetEmployee.fullName.slice(0, 120),
        department: (params.targetEmployee.department || 'General').slice(0, 80),
        managerUid: params.managerUid || params.targetEmployee.managerUid || undefined,
        hrCoordinatorUid: params.hrCoordinatorUid,
        title: item.title.slice(0, 160),
        description: item.description?.slice(0, 500) || undefined,
        category: item.category,
        mandatory: Boolean(item.mandatory),
        assignedToRole: item.assignedToRole,
        assignedToUid: resolved.uid || undefined,
        assignedToName: resolved.name || undefined,
        deadline,
        priority: item.priority,
        status: 'Pending' as LifecycleTaskStatus,
        createdByUid: callerUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (resolved.uid) {
      const prev = notifyMap.get(resolved.uid) || {
        count: 0,
        earliestDeadline: deadline,
        roles: new Set<string>(),
      };
      prev.count += 1;
      if (deadline < prev.earliestDeadline) prev.earliestDeadline = deadline;
      prev.roles.add(item.category);
      notifyMap.set(resolved.uid, prev);
    }
  }

  try {
    await batch.commit();

    const notifPromises: Promise<void>[] = [];
    for (const [uid, info] of notifyMap.entries()) {
      notifPromises.push(
        createLifecycleNotification({
          id: `hrn_off_assign_${recordId}_${uid}`,
          eventType: 'offboarding_task_assigned',
          targetUid: uid,
          requestId: recordId,
          targetEmployeeId: params.targetEmployee.id,
          targetEmployeeName: params.targetEmployee.fullName,
          department: params.targetEmployee.department,
          deadlineDate: info.earliestDeadline,
          title: `Exit Clearance Tasks (${info.count}) - ${params.targetEmployee.fullName}`,
          message: `${info.count} offboarding clearance task${info.count === 1 ? '' : 's'} assigned for LWD ${params.lastWorkingDay}.`,
          actor: params.actor,
        })
      );
    }

    if (params.targetEmployee.uid && (params.activeAssetCount || 0) > 0) {
      notifPromises.push(
        createLifecycleNotification({
          id: `hrn_off_asset_${recordId}_${params.targetEmployee.uid}`,
          eventType: 'asset_return_reminder',
          targetUid: params.targetEmployee.uid,
          requestId: recordId,
          targetEmployeeId: params.targetEmployee.id,
          targetEmployeeName: params.targetEmployee.fullName,
          department: params.targetEmployee.department,
          deadlineDate: params.lastWorkingDay,
          title: `Asset Return Reminder (${params.activeAssetCount} item${params.activeAssetCount === 1 ? '' : 's'})`,
          message: `Please return your ${params.activeAssetCount} assigned company asset(s) to IT/Admin on or before your last working day (${params.lastWorkingDay}).`,
          actor: params.actor,
        })
      );
    }

    await Promise.all([
      ...notifPromises,
      writeAuditLog({
        actor: params.actor,
        action: 'OFFBOARDING_INITIATED',
        entityType: 'OffboardingRecord',
        entityId: recordId,
        updatedValues: {
          employeeName: params.targetEmployee.fullName,
          companyId,
          exitType: params.exitType,
          lastWorkingDay: params.lastWorkingDay,
          tasksCount: tasksTemplate.length,
        },
        summary: `Initiated ${params.exitType} offboarding for ${params.targetEmployee.fullName} (${params.targetEmployee.employeeCode}), LWD: ${params.lastWorkingDay}.`,
      }),
    ]);

    return {
      id: recordId,
      ...(recordPayload as unknown as Omit<OffboardingRecord, 'id'>),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `offboardingRecords/${recordId}`);
  }
}

export async function addCustomLifecycleTask(params: {
  workflowType: LifecycleWorkflowType;
  recordId: string;
  companyId: CompanyId;
  employeeId: string;
  employeeUid: string;
  employeeName: string;
  department: string;
  managerUid?: string;
  hrCoordinatorUid?: string;
  title: string;
  description?: string;
  category: LifecycleTaskCategory;
  mandatory: boolean;
  assignedToRole: LifecycleAssigneeRole;
  assignedToUid?: string;
  assignedToName?: string;
  deadline: string;
  priority: LifecycleTaskPriority;
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<LifecycleTask> {
  assertLifecycleManagerPermission(params.actor, params.canManageLifecycle, params.companyId);
  if (!params.title.trim()) throw new Error('Task title is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.deadline)) throw new Error('Valid deadline date is required.');

  const id = makeSafeId('lft');
  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const payload = cleanObject({
    workflowType: params.workflowType,
    recordId: params.recordId,
    companyId: params.companyId,
    employeeId: params.employeeId,
    employeeUid: params.employeeUid,
    employeeName: params.employeeName.slice(0, 120),
    department: params.department.slice(0, 80),
    managerUid: params.managerUid || undefined,
    hrCoordinatorUid: params.hrCoordinatorUid || undefined,
    title: params.title.trim().slice(0, 160),
    description: params.description?.trim().slice(0, 500) || undefined,
    category: params.category,
    mandatory: Boolean(params.mandatory),
    assignedToRole: params.assignedToRole,
    assignedToUid: params.assignedToUid || undefined,
    assignedToName: params.assignedToName?.slice(0, 120) || undefined,
    deadline: params.deadline,
    priority: params.priority,
    status: 'Pending' as LifecycleTaskStatus,
    createdByUid: callerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'lifecycleTasks', id), payload);
    if (params.workflowType === 'onboarding') {
      await recalculateOnboardingProgress(params.recordId, params.actor);
    } else {
      await recalculateOffboardingProgress(params.recordId);
    }
    if (params.assignedToUid) {
      await createLifecycleNotification({
        id: `hrn_lft_${id}`,
        eventType:
          params.workflowType === 'onboarding' ? 'onboarding_task_assigned' : 'offboarding_task_assigned',
        targetUid: params.assignedToUid,
        requestId: params.recordId,
        targetEmployeeId: params.employeeId,
        targetEmployeeName: params.employeeName,
        department: params.department,
        deadlineDate: params.deadline,
        title: `${params.workflowType === 'onboarding' ? 'Onboarding' : 'Exit'} Task Assigned: ${params.title.trim()}`,
        message: `Task for ${params.employeeName} due ${params.deadline} (${params.priority} priority).`,
        actor: params.actor,
      });
    }
    return {
      id,
      ...(payload as unknown as Omit<LifecycleTask, 'id'>),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `lifecycleTasks/${id}`);
  }
}

export async function updateLifecycleTask(params: {
  task: LifecycleTask;
  status?: LifecycleTaskStatus;
  comments?: string;
  deadline?: string;
  priority?: LifecycleTaskPriority;
  assignedToUid?: string;
  assignedToName?: string;
  attachmentAssetId?: string;
  attachmentFileName?: string;
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<void> {
  const isAdmin =
    params.actor.role === 'super_admin' ||
    (params.actor.role === 'team_leader' &&
      params.canManageLifecycle &&
      normalizeCompanyId(params.actor.companyId) === params.task.companyId);
  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const isAssignee =
    params.task.assignedToUid === callerUid ||
    (params.task.assignedToRole === 'employee' && params.task.employeeUid === callerUid) ||
    (params.task.assignedToRole === 'manager' && params.task.managerUid === callerUid);

  if (!isAdmin && !isAssignee) {
    throw new Error('Only HR Lifecycle Managers or the assigned owner can update this task.');
  }

  const nextStatus = params.status || params.task.status;
  const today = getTodayInTimezone(params.actor.timezone || 'Asia/Kolkata');

  const patch: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };

  if (params.comments !== undefined) {
    patch.comments = params.comments.trim().slice(0, 600);
  }
  if (isAdmin && params.deadline && /^\d{4}-\d{2}-\d{2}$/.test(params.deadline)) {
    patch.deadline = params.deadline;
  }
  if (isAdmin && params.priority) {
    patch.priority = params.priority;
  }
  if (isAdmin && params.assignedToUid !== undefined) {
    patch.assignedToUid = params.assignedToUid;
    patch.assignedToName = (params.assignedToName || '').slice(0, 120);
  }
  if (params.attachmentAssetId !== undefined) {
    patch.attachmentAssetId = params.attachmentAssetId;
    patch.attachmentFileName = (params.attachmentFileName || '').slice(0, 160);
  }

  if (nextStatus === 'Completed') {
    patch.completionDate = params.task.completionDate || today;
    patch.completedByUid = callerUid;
    patch.completedByName = (params.actor.fullName || params.actor.email || 'User').slice(0, 120);
  }

  try {
    await updateDoc(doc(db, 'lifecycleTasks', params.task.id), patch);

    if (params.task.workflowType === 'onboarding') {
      await recalculateOnboardingProgress(params.task.recordId, params.actor);
    } else {
      await recalculateOffboardingProgress(params.task.recordId);
    }

    if (isAdmin && params.assignedToUid && params.assignedToUid !== params.task.assignedToUid) {
      await createLifecycleNotification({
        id: `hrn_lft_re_${params.task.id}_${params.assignedToUid}`,
        eventType:
          params.task.workflowType === 'onboarding'
            ? 'onboarding_task_assigned'
            : 'offboarding_task_assigned',
        targetUid: params.assignedToUid,
        requestId: params.task.recordId,
        targetEmployeeId: params.task.employeeId,
        targetEmployeeName: params.task.employeeName,
        department: params.task.department,
        deadlineDate: params.deadline || params.task.deadline,
        title: `Task Reassigned: ${params.task.title}`,
        message: `Assigned to you for ${params.task.employeeName} (due ${params.deadline || params.task.deadline}).`,
        actor: params.actor,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `lifecycleTasks/${params.task.id}`);
  }
}

export async function deleteLifecycleTask(params: {
  task: LifecycleTask;
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<void> {
  assertLifecycleManagerPermission(params.actor, params.canManageLifecycle, params.task.companyId);
  try {
    await deleteDoc(doc(db, 'lifecycleTasks', params.task.id));
    if (params.task.workflowType === 'onboarding') {
      await recalculateOnboardingProgress(params.task.recordId, params.actor);
    } else {
      await recalculateOffboardingProgress(params.task.recordId);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `lifecycleTasks/${params.task.id}`);
  }
}

export async function requestOnboardingDocument(params: {
  onboarding: OnboardingRecord;
  documentType: EmployeeDocumentType;
  title: string;
  description?: string;
  required: boolean;
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<EmployeeDocumentRequest> {
  assertLifecycleManagerPermission(params.actor, params.canManageLifecycle, params.onboarding.companyId);
  if (!params.title.trim()) throw new Error('Document title is required.');

  const id = makeSafeId('edoc');
  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const callerName = (params.actor.fullName || params.actor.email || 'HR').slice(0, 120);

  const payload = cleanObject({
    onboardingId: params.onboarding.id,
    companyId: params.onboarding.companyId,
    employeeId: params.onboarding.employeeId,
    employeeUid: params.onboarding.employeeUid,
    employeeName: params.onboarding.employeeName,
    department: params.onboarding.department,
    managerUid: params.onboarding.managerUid || undefined,
    documentType: params.documentType,
    title: params.title.trim().slice(0, 160),
    description: params.description?.trim().slice(0, 400) || undefined,
    required: Boolean(params.required),
    status: 'Requested' as EmployeeDocumentStatus,
    requestedByUid: callerUid,
    requestedByName: callerName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'employeeDocuments', id), payload);
    await recalculateOnboardingProgress(params.onboarding.id, params.actor);
    if (params.onboarding.employeeUid) {
      await createLifecycleNotification({
        id: `hrn_doc_req_${id}`,
        eventType: 'document_requested',
        targetUid: params.onboarding.employeeUid,
        requestId: params.onboarding.id,
        targetEmployeeId: params.onboarding.employeeId,
        targetEmployeeName: params.onboarding.employeeName,
        department: params.onboarding.department,
        deadlineDate: params.onboarding.joiningDate,
        title: `Document Requested: ${params.title.trim()}`,
        message: `HR requested "${params.title.trim()}" (${params.documentType}) for your onboarding checklist.`,
        actor: params.actor,
      });
    }
    return {
      id,
      ...(payload as unknown as Omit<EmployeeDocumentRequest, 'id'>),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `employeeDocuments/${id}`);
  }
}

export async function uploadOnboardingDocument(params: {
  documentRequest: EmployeeDocumentRequest;
  assetId: string;
  fileName: string;
  mimeType: string;
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<void> {
  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const isOwner = params.documentRequest.employeeUid === callerUid;
  const isAdmin =
    params.actor.role === 'super_admin' ||
    (params.actor.role === 'team_leader' &&
      params.canManageLifecycle &&
      normalizeCompanyId(params.actor.companyId) === params.documentRequest.companyId);

  if (!isOwner && !isAdmin) {
    throw new Error('You can only upload documents requested for your own onboarding.');
  }

  const nowIso = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'employeeDocuments', params.documentRequest.id), {
      status: 'Uploaded',
      assetId: params.assetId,
      fileName: params.fileName.slice(0, 160),
      mimeType: params.mimeType.slice(0, 80),
      uploadedAtIso: nowIso,
      reviewComment: '',
      updatedAt: serverTimestamp(),
    });
    await recalculateOnboardingProgress(params.documentRequest.onboardingId, params.actor);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employeeDocuments/${params.documentRequest.id}`);
  }
}

export async function reviewOnboardingDocument(params: {
  documentRequest: EmployeeDocumentRequest;
  decision: 'Approved' | 'Rejected';
  comment: string;
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<void> {
  assertLifecycleManagerPermission(
    params.actor,
    params.canManageLifecycle,
    params.documentRequest.companyId
  );
  if (params.decision === 'Rejected' && !params.comment.trim()) {
    throw new Error('Please provide a comment explaining why this document was rejected.');
  }
  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const callerName = (params.actor.fullName || params.actor.email || 'HR').slice(0, 120);
  const nowIso = new Date().toISOString();

  try {
    await updateDoc(doc(db, 'employeeDocuments', params.documentRequest.id), {
      status: params.decision,
      reviewedByUid: callerUid,
      reviewedByName: callerName,
      reviewedAtIso: nowIso,
      reviewComment: params.comment.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });

    await recalculateOnboardingProgress(params.documentRequest.onboardingId, params.actor);

    if (params.decision === 'Rejected' && params.documentRequest.employeeUid) {
      await createLifecycleNotification({
        id: `hrn_doc_rej_${params.documentRequest.id}_${Date.now()}`,
        eventType: 'document_rejected',
        targetUid: params.documentRequest.employeeUid,
        requestId: params.documentRequest.onboardingId,
        targetEmployeeId: params.documentRequest.employeeId,
        targetEmployeeName: params.documentRequest.employeeName,
        department: params.documentRequest.department,
        title: `Document Rejected: ${params.documentRequest.title}`,
        message: `Your uploaded "${params.documentRequest.title}" was rejected by ${callerName}. Please re-upload a valid copy.`,
        note: params.comment.trim(),
        actor: params.actor,
      });
    }

    await writeAuditLog({
      actor: params.actor,
      action: `ONBOARDING_DOC_${params.decision.toUpperCase()}`,
      entityType: 'EmployeeDocument',
      entityId: params.documentRequest.id,
      updatedValues: {
        documentType: params.documentRequest.documentType,
        decision: params.decision,
        employeeName: params.documentRequest.employeeName,
      },
      summary: `${callerName} ${params.decision.toLowerCase()} onboarding document "${params.documentRequest.title}" for ${params.documentRequest.employeeName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employeeDocuments/${params.documentRequest.id}`);
  }
}

export async function updateOffboardingMetadata(params: {
  record: OffboardingRecord;
  exitInterviewCompleted?: boolean;
  exitInterviewNotes?: string;
  finalSettlementStatus?: FinalSettlementStatus;
  lastWorkingDay?: string;
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<void> {
  assertLifecycleManagerPermission(params.actor, params.canManageLifecycle, params.record.companyId);

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (params.exitInterviewCompleted !== undefined) {
    patch.exitInterviewCompleted = Boolean(params.exitInterviewCompleted);
  }
  if (params.exitInterviewNotes !== undefined) {
    patch.exitInterviewNotes = params.exitInterviewNotes.trim().slice(0, 1200);
  }
  if (params.finalSettlementStatus !== undefined) {
    patch.finalSettlementStatus = params.finalSettlementStatus;
  }
  if (params.lastWorkingDay && /^\d{4}-\d{2}-\d{2}$/.test(params.lastWorkingDay)) {
    patch.lastWorkingDay = params.lastWorkingDay;
  }

  try {
    await updateDoc(doc(db, 'offboardingRecords', params.record.id), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `offboardingRecords/${params.record.id}`);
  }
}

export async function completeOffboardingClearance(params: {
  record: OffboardingRecord;
  tasks: LifecycleTask[];
  assignments: AssetAssignment[];
  assets: CompanyAsset[];
  overrideReason?: string;
  updateEmployeeStatusTo?: Extract<EmployeeStatus, 'Resigned' | 'Terminated' | 'Inactive'>;
  actor: Employee;
  canManageLifecycle: boolean;
}): Promise<OffboardingClearanceEvaluation> {
  assertLifecycleManagerPermission(params.actor, params.canManageLifecycle, params.record.companyId);

  const empAssignments = params.assignments.filter((a) => a.employeeId === params.record.employeeId);
  const unreturnedAssetsCount = empAssignments.filter((a) => !a.returned).length;
  const linkedIds = new Set(empAssignments.map((a) => a.assetId));
  const lostAssetsCount = params.assets.filter(
    (a) => a.status === 'Lost' && (a.assignedToEmployeeId === params.record.employeeId || linkedIds.has(a.id))
  ).length;

  const evalResult = evaluateOffboardingClearance({
    record: params.record,
    tasks: params.tasks,
    unreturnedAssetsCount,
    lostAssetsCount,
  });

  const reason = (params.overrideReason || '').trim();
  if (!evalResult.canMarkClearedNormally) {
    if (reason.length < 5) {
      throw new Error(
        `Cannot mark employee Cleared yet: ${evalResult.blockingReasons.join('; ')}. Provide an authorized HR override reason (min 5 characters) if clearance must be overridden.`
      );
    }
  }

  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const callerName = (params.actor.fullName || params.actor.email || 'HR').slice(0, 120);
  const nowIso = new Date().toISOString();

  const patch: Record<string, unknown> = {
    status: 'Cleared' as OffboardingStatus,
    completionPercentage: evalResult.canMarkClearedNormally ? 100 : params.record.completionPercentage,
    clearedAtIso: nowIso,
    updatedAt: serverTimestamp(),
  };

  if (!evalResult.canMarkClearedNormally) {
    patch.overrideCleared = true;
    patch.overrideReason = reason.slice(0, 500);
    patch.overrideByUid = callerUid;
    patch.overrideByName = callerName;
    patch.overrideAtIso = nowIso;
  }

  try {
    await updateDoc(doc(db, 'offboardingRecords', params.record.id), patch);

    if (params.updateEmployeeStatusTo && params.actor.role === 'super_admin') {
      await updateDoc(doc(db, 'employees', params.record.employeeId), {
        status: params.updateEmployeeStatusTo,
        updatedAt: serverTimestamp(),
      });
    }

    await writeAuditLog({
      actor: params.actor,
      action: evalResult.canMarkClearedNormally ? 'OFFBOARDING_CLEARED' : 'OFFBOARDING_CLEARED_OVERRIDE',
      entityType: 'OffboardingRecord',
      entityId: params.record.id,
      updatedValues: {
        employeeName: params.record.employeeName,
        overrideCleared: !evalResult.canMarkClearedNormally,
        overrideReason: !evalResult.canMarkClearedNormally ? reason : undefined,
        employeeStatusUpdated: params.updateEmployeeStatusTo || 'Unchanged',
      },
      summary: evalResult.canMarkClearedNormally
        ? `${callerName} completed exit clearance for ${params.record.employeeName} (${params.record.employeeCode}).`
        : `${callerName} cleared ${params.record.employeeName} WITH OVERRIDE (${reason}).`,
    });

    return evalResult;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `offboardingRecords/${params.record.id}`);
  }
}

export async function syncLifecycleDeadlineNotifications(params: {
  actor: Employee;
  tasks: LifecycleTask[];
  offboardings: OffboardingRecord[];
}): Promise<void> {
  const today = getTodayInTimezone(params.actor.timezone || 'Asia/Kolkata');
  const callerUid = auth.currentUser?.uid || params.actor.uid;

  for (const t of params.tasks) {
    if (t.status === 'Completed' || t.assignedToUid !== callerUid || !t.deadline) continue;
    const isOverdue = isLifecycleTaskOverdue(t, today);
    const dueMs = new Date(`${t.deadline}T00:00:00Z`).getTime();
    const todayMs = new Date(`${today}T00:00:00Z`).getTime();
    const diffDays = Math.round((dueMs - todayMs) / 86400000);

    if (isOverdue) {
      await createLifecycleNotification({
        id: `hrn_lft_od_${t.id}_${callerUid}`,
        eventType: 'task_overdue',
        targetUid: callerUid,
        requestId: t.recordId,
        targetEmployeeId: t.employeeId,
        targetEmployeeName: t.employeeName,
        department: t.department,
        deadlineDate: t.deadline,
        title: `Overdue ${t.workflowType === 'onboarding' ? 'Onboarding' : 'Exit'} Task: ${t.title}`,
        message: `Task for ${t.employeeName} was due on ${t.deadline} and is still ${t.status}.`,
        actor: params.actor,
      });
    } else if (diffDays >= 0 && diffDays <= 2) {
      await createLifecycleNotification({
        id: `hrn_lft_due_${t.id}_${callerUid}`,
        eventType: 'task_deadline_alert',
        targetUid: callerUid,
        requestId: t.recordId,
        targetEmployeeId: t.employeeId,
        targetEmployeeName: t.employeeName,
        department: t.department,
        deadlineDate: t.deadline,
        title: `Upcoming Task Deadline: ${t.title}`,
        message: `Task for ${t.employeeName} is due ${diffDays === 0 ? 'today' : `in ${diffDays} day(s)`} (${t.deadline}).`,
        actor: params.actor,
      });
    }
  }

  for (const ob of params.offboardings) {
    if (ob.status === 'Cleared' || ob.status === 'Cancelled' || ob.hrCoordinatorUid !== callerUid) continue;
    const lwdMs = new Date(`${ob.lastWorkingDay}T00:00:00Z`).getTime();
    const todayMs = new Date(`${today}T00:00:00Z`).getTime();
    const diffDays = Math.round((lwdMs - todayMs) / 86400000);
    if (diffDays <= 3) {
      await createLifecycleNotification({
        id: `hrn_off_clr_${ob.id}_${callerUid}`,
        eventType: 'clearance_pending',
        targetUid: callerUid,
        requestId: ob.id,
        targetEmployeeId: ob.employeeId,
        targetEmployeeName: ob.employeeName,
        department: ob.department,
        deadlineDate: ob.lastWorkingDay,
        title: `Exit Clearance Pending: ${ob.employeeName}`,
        message: `Last working day is ${ob.lastWorkingDay}. Progress: ${ob.completionPercentage}%.`,
        actor: params.actor,
      });
    }
  }
}
