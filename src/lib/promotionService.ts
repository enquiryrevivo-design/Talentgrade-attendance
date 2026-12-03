import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ApprovalHistoryEntry,
  assertCurrencyAllowedForCompany,
  buildRevisedSalaryComponents,
  canActorApproveStage,
  CompanyId,
  CompanySettings,
  computeIncrementMetrics,
  Employee,
  EmployeeSalary,
  normalizeCompanyId,
  normalizePromotionWorkflowConfig,
  PromotionRevisionRequest,
  PromotionRevisionStatus,
  PromotionRevisionType,
  resolvePostApprovalStatus,
  resolveWorkflowSteps,
  SalaryHistoryRecord,
  shouldActivateRevision,
  WORKFLOW_STAGE_LABELS,
} from '../types/hr';
import {
  cleanObject,
  fetchServerTime,
  getTodayInTimezone,
  makeSafeId,
  writeAuditLog,
} from './hrService';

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

async function resolveAuthoritativeToday(timezone = 'Asia/Kolkata'): Promise<{
  iso: string;
  localDate: string;
}> {
  try {
    const clock = await fetchServerTime(timezone);
    return { iso: clock.iso, localDate: clock.localDate };
  } catch {
    return {
      iso: new Date().toISOString(),
      localDate: getTodayInTimezone(timezone),
    };
  }
}

export async function fetchPromotionRequests(
  actor: Employee,
  settings?: CompanySettings | null
): Promise<PromotionRevisionRequest[]> {
  if (actor.role === 'employee') {
    return [];
  }

  try {
    const actorCompanyId = normalizeCompanyId(actor.companyId);
    const canManagePromotions = Boolean(settings?.teamLeaderPermissions?.canManagePromotions);

    let docsMap = new Map<string, PromotionRevisionRequest>();
    if (actor.role === 'super_admin') {
      const snap = await getDocs(collection(db, 'promotionRevisionRequests'));
      for (const d of snap.docs) {
        docsMap.set(d.id, { id: d.id, ...(d.data() as Omit<PromotionRevisionRequest, 'id'>) });
      }
    } else if (actor.role === 'team_leader') {
      const queries = [
        query(
          collection(db, 'promotionRevisionRequests'),
          where('requestedByUid', '==', actor.uid)
        ),
        query(
          collection(db, 'promotionRevisionRequests'),
          where('currentManagerUid', '==', actor.uid)
        ),
      ];
      if (canManagePromotions) {
        queries.push(
          query(
            collection(db, 'promotionRevisionRequests'),
            where('companyId', '==', actorCompanyId)
          )
        );
      }
      const snaps = await Promise.all(queries.map((q) => getDocs(q)));
      for (const snap of snaps) {
        for (const d of snap.docs) {
          const item = { id: d.id, ...(d.data() as Omit<PromotionRevisionRequest, 'id'>) };
          if (normalizeCompanyId(item.companyId) === actorCompanyId) {
            docsMap.set(d.id, item);
          }
        }
      }
    }

    return Array.from(docsMap.values()).sort(
      (a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'promotionRevisionRequests');
  }
}

export async function fetchSalaryHistoryForEmployee(
  actor: Employee,
  targetEmployee: Pick<Employee, 'id' | 'uid' | 'companyId'>,
  settings?: CompanySettings | null
): Promise<SalaryHistoryRecord[]> {
  try {
    const isSelf =
      targetEmployee.id === actor.id ||
      (Boolean(targetEmployee.uid) && targetEmployee.uid === actor.uid);

    if (actor.role === 'employee' && !isSelf) {
      return [];
    }

    const canViewCompany =
      actor.role === 'super_admin' ||
      (actor.role === 'team_leader' &&
        (Boolean(settings?.teamLeaderPermissions?.canViewSalary) ||
          Boolean(settings?.teamLeaderPermissions?.canManagePromotions)) &&
        normalizeCompanyId(actor.companyId) === normalizeCompanyId(targetEmployee.companyId));

    if (!isSelf && !canViewCompany) {
      return [];
    }

    const q = isSelf
      ? query(collection(db, 'salaryHistory'), where('employeeUid', '==', actor.uid))
      : actor.role === 'super_admin'
      ? query(collection(db, 'salaryHistory'), where('employeeId', '==', targetEmployee.id))
      : query(
          collection(db, 'salaryHistory'),
          where('companyId', '==', normalizeCompanyId(actor.companyId))
        );

    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SalaryHistoryRecord, 'id'>) }))
      .filter((r) => r.employeeId === targetEmployee.id || (isSelf && r.employeeUid === actor.uid))
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'salaryHistory');
  }
}

export async function fetchAllSalaryHistory(
  actor: Employee,
  settings?: CompanySettings | null
): Promise<SalaryHistoryRecord[]> {
  try {
    if (actor.role === 'employee') {
      const snap = await getDocs(
        query(collection(db, 'salaryHistory'), where('employeeUid', '==', actor.uid))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SalaryHistoryRecord, 'id'>) }))
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
    }

    const canViewCompany =
      actor.role === 'super_admin' ||
      (actor.role === 'team_leader' &&
        (Boolean(settings?.teamLeaderPermissions?.canViewSalary) ||
          Boolean(settings?.teamLeaderPermissions?.canManagePromotions)));

    if (!canViewCompany) {
      const snap = await getDocs(
        query(collection(db, 'salaryHistory'), where('employeeUid', '==', actor.uid))
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SalaryHistoryRecord, 'id'>) }))
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
    }

    const q =
      actor.role === 'super_admin'
        ? collection(db, 'salaryHistory')
        : query(
            collection(db, 'salaryHistory'),
            where('companyId', '==', normalizeCompanyId(actor.companyId))
          );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SalaryHistoryRecord, 'id'>) }))
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'salaryHistory');
  }
}

async function emitPromotionNotification(params: {
  eventType:
    | 'promotion_requested'
    | 'promotion_approved'
    | 'promotion_modification_requested'
    | 'promotion_rejected'
    | 'salary_revision_activated';
  audienceType: 'user' | 'reviewers';
  targetUid?: string;
  targetCompanyId?: CompanyId;
  targetPage: 'promotions' | 'payroll';
  request: PromotionRevisionRequest;
  title: string;
  message: string;
  note?: string;
  actor: Employee;
}): Promise<void> {
  try {
    await setDoc(
      doc(db, 'hrNotifications', makeSafeId('hrn_prom')),
      cleanObject({
        category: 'promotion_revision',
        eventType: params.eventType,
        audienceType: params.audienceType,
        targetUid: params.targetUid,
        targetCompanyId: params.targetCompanyId,
        targetPage: params.targetPage,
        requestId: params.request.id,
        employeeId: params.request.employeeId,
        employeeCode: params.request.employeeCode,
        employeeName: params.request.employeeName,
        department: params.request.proposedDepartment || params.request.currentDepartment,
        deadlineDate: params.request.effectiveDate,
        title: params.title.slice(0, 160),
        message: params.message.slice(0, 400),
        note: params.note ? params.note.slice(0, 500) : undefined,
        actorUid: params.actor.uid,
        actorName: params.actor.fullName,
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Promotion notification write warning:', err);
  }
}

export interface CreatePromotionRequestInput {
  requestType: PromotionRevisionType;
  targetEmployee: Employee;
  currentManagerName?: string;
  proposedDepartment?: string;
  proposedDesignation?: string;
  newManagerUid?: string;
  newManagerName?: string;
  currency: string;
  currentSalary: number;
  proposedSalary: number;
  reason: string;
  performanceJustification?: string;
  remarks?: string;
  effectiveDate: string;
  supportingAssetIds?: string[];
  supportingFileNames?: string[];
  submitImmediately: boolean;
}

export async function createPromotionRevisionRequest(params: {
  actor: Employee;
  settings?: CompanySettings | null;
  input: CreatePromotionRequestInput;
}): Promise<PromotionRevisionRequest> {
  const { actor, settings, input } = params;
  if (actor.role === 'employee') {
    throw new Error('Only Team Leaders, HR/Admins, or Super Admins can initiate requests.');
  }

  const companyId = normalizeCompanyId(input.targetEmployee.companyId);
  if (actor.role !== 'super_admin' && normalizeCompanyId(actor.companyId) !== companyId) {
    throw new Error('You can only initiate promotion or salary revision requests within your company.');
  }

  const currency = assertCurrencyAllowedForCompany(companyId, input.currency);
  const metrics = computeIncrementMetrics(input.currentSalary, input.proposedSalary);
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new Error('Please provide a reason (at least 3 characters).');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveDate)) {
    throw new Error('Please choose a valid effective date (YYYY-MM-DD).');
  }
  if (input.requestType === 'promotion' && !(input.proposedDesignation || '').trim()) {
    throw new Error('Please enter a proposed designation for the promotion request.');
  }

  const clock = await resolveAuthoritativeToday(actor.timezone || 'Asia/Kolkata');
  const workflowSteps = resolveWorkflowSteps(
    settings?.promotionWorkflowConfig,
    input.requestType
  );
  const initialStatus: PromotionRevisionStatus = input.submitImmediately ? 'Pending' : 'Draft';

  const id = makeSafeId('prom');
  const historyEntry: ApprovalHistoryEntry = {
    stage: 'requester',
    stageLabel: 'Request Initiated',
    action: 'Submitted',
    actorUid: actor.uid,
    actorName: actor.fullName,
    actorRole: actor.role,
    comment: input.submitImmediately ? 'Submitted for approval workflow.' : 'Saved as draft.',
    timestampIso: clock.iso,
  };

  const payload: Omit<PromotionRevisionRequest, 'id'> = cleanObject({
    requestType: input.requestType,
    employeeId: input.targetEmployee.id,
    employeeUid: input.targetEmployee.uid || '',
    employeeCode: input.targetEmployee.employeeCode,
    employeeName: input.targetEmployee.fullName,
    companyId,
    currentDepartment: input.targetEmployee.department,
    proposedDepartment:
      input.requestType === 'promotion'
        ? (input.proposedDepartment || input.targetEmployee.department).trim()
        : undefined,
    currentDesignation: input.targetEmployee.designation,
    proposedDesignation:
      input.requestType === 'promotion'
        ? (input.proposedDesignation || '').trim()
        : undefined,
    currentManagerUid: input.targetEmployee.managerUid || undefined,
    currentManagerName: input.currentManagerName || undefined,
    newManagerUid: input.requestType === 'promotion' ? input.newManagerUid || undefined : undefined,
    newManagerName: input.requestType === 'promotion' ? input.newManagerName || undefined : undefined,
    currency,
    currentSalary: metrics.currentSalary,
    proposedSalary: metrics.proposedSalary,
    incrementAmount: metrics.incrementAmount,
    incrementPercentage: metrics.incrementPercentage,
    reason,
    performanceJustification: input.performanceJustification?.trim() || undefined,
    remarks: input.remarks?.trim() || undefined,
    effectiveDate: input.effectiveDate,
    supportingAssetIds: input.supportingAssetIds?.length ? input.supportingAssetIds : undefined,
    supportingFileNames: input.supportingFileNames?.length ? input.supportingFileNames : undefined,
    requestedByUid: actor.uid,
    requestedByName: actor.fullName,
    requestedByRole: actor.role,
    requestDate: clock.localDate,
    workflowSteps,
    currentStageIndex: 0,
    status: initialStatus,
    approvalHistory: [historyEntry],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'promotionRevisionRequests', id), payload);
    const created: PromotionRevisionRequest = { id, ...payload };

    await writeAuditLog({
      actor,
      action:
        input.requestType === 'promotion' ? 'CREATE_PROMOTION_REQUEST' : 'CREATE_SALARY_INCREMENT',
      entityType: 'PromotionRevisionRequest',
      entityId: id,
      updatedValues: {
        employeeId: input.targetEmployee.id,
        employeeName: input.targetEmployee.fullName,
        requestType: input.requestType,
        currentSalary: metrics.currentSalary,
        proposedSalary: metrics.proposedSalary,
        effectiveDate: input.effectiveDate,
        status: initialStatus,
      },
      summary: `${actor.fullName} created ${
        input.requestType === 'promotion' ? 'promotion' : 'salary increment'
      } request for ${input.targetEmployee.fullName} (effective ${input.effectiveDate}).`,
    });

    if (initialStatus === 'Pending') {
      await emitPromotionNotification({
        eventType: 'promotion_requested',
        audienceType: 'reviewers',
        targetCompanyId: companyId,
        targetPage: 'promotions',
        request: created,
        title:
          input.requestType === 'promotion'
            ? `Promotion Request: ${input.targetEmployee.fullName}`
            : `Salary Revision Request: ${input.targetEmployee.fullName}`,
        message: `${actor.fullName} submitted a ${
          input.requestType === 'promotion' ? 'promotion' : 'salary increment'
        } request effective ${input.effectiveDate}.`,
        actor,
      });
    }

    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `promotionRevisionRequests/${id}`);
  }
}

export async function updatePromotionRevisionRequest(params: {
  existing: PromotionRevisionRequest;
  actor: Employee;
  settings?: CompanySettings | null;
  patch: Partial<CreatePromotionRequestInput>;
  submitForApproval?: boolean;
}): Promise<void> {
  const { existing, actor, settings, patch, submitForApproval } = params;
  if (
    existing.status !== 'Draft' &&
    existing.status !== 'Pending' &&
    existing.status !== 'ModificationRequested'
  ) {
    throw new Error('Approved, scheduled, activated, or rejected requests cannot be edited.');
  }

  const companyId = normalizeCompanyId(existing.companyId);
  const currency = assertCurrencyAllowedForCompany(companyId, patch.currency || existing.currency);
  const currentSalary =
    typeof patch.currentSalary === 'number' ? patch.currentSalary : existing.currentSalary;
  const proposedSalary =
    typeof patch.proposedSalary === 'number' ? patch.proposedSalary : existing.proposedSalary;
  const metrics = computeIncrementMetrics(currentSalary, proposedSalary);

  const reason = (patch.reason ?? existing.reason).trim();
  if (reason.length < 3) {
    throw new Error('Reason must be at least 3 characters.');
  }
  const effectiveDate = patch.effectiveDate || existing.effectiveDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
    throw new Error('Please choose a valid effective date (YYYY-MM-DD).');
  }

  const clock = await resolveAuthoritativeToday(actor.timezone || 'Asia/Kolkata');
  const nextStatus: PromotionRevisionStatus = submitForApproval
    ? 'Pending'
    : existing.status === 'ModificationRequested'
    ? 'Pending'
    : existing.status;

  const history = [...(existing.approvalHistory || [])];
  if (submitForApproval || existing.status === 'ModificationRequested') {
    history.push({
      stage: 'requester',
      stageLabel: 'Request Updated',
      action: 'Resubmitted',
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      comment: 'Updated request details and resubmitted for approval.',
      timestampIso: clock.iso,
    });
  }

  const workflowSteps =
    existing.status === 'Draft' || existing.status === 'ModificationRequested'
      ? resolveWorkflowSteps(settings?.promotionWorkflowConfig, existing.requestType)
      : existing.workflowSteps;

  const nextStageIndex =
    existing.status === 'ModificationRequested' ? 0 : existing.currentStageIndex;

  try {
    await updateDoc(
      doc(db, 'promotionRevisionRequests', existing.id),
      cleanObject({
        proposedDepartment:
          existing.requestType === 'promotion'
            ? (patch.proposedDepartment ?? existing.proposedDepartment ?? existing.currentDepartment).trim()
            : undefined,
        proposedDesignation:
          existing.requestType === 'promotion'
            ? (patch.proposedDesignation ?? existing.proposedDesignation ?? '').trim()
            : undefined,
        newManagerUid:
          existing.requestType === 'promotion'
            ? patch.newManagerUid !== undefined
              ? patch.newManagerUid || undefined
              : existing.newManagerUid
            : undefined,
        newManagerName:
          existing.requestType === 'promotion'
            ? patch.newManagerName !== undefined
              ? patch.newManagerName || undefined
              : existing.newManagerName
            : undefined,
        currency,
        currentSalary: metrics.currentSalary,
        proposedSalary: metrics.proposedSalary,
        incrementAmount: metrics.incrementAmount,
        incrementPercentage: metrics.incrementPercentage,
        reason,
        performanceJustification:
          patch.performanceJustification !== undefined
            ? patch.performanceJustification.trim() || undefined
            : existing.performanceJustification,
        remarks: patch.remarks !== undefined ? patch.remarks.trim() || undefined : existing.remarks,
        effectiveDate,
        supportingAssetIds:
          patch.supportingAssetIds !== undefined
            ? patch.supportingAssetIds.length
              ? patch.supportingAssetIds
              : undefined
            : existing.supportingAssetIds,
        supportingFileNames:
          patch.supportingFileNames !== undefined
            ? patch.supportingFileNames.length
              ? patch.supportingFileNames
              : undefined
            : existing.supportingFileNames,
        workflowSteps,
        currentStageIndex: nextStageIndex,
        status: nextStatus,
        approvalHistory: history.slice(-50),
        updatedAt: serverTimestamp(),
      })
    );

    await writeAuditLog({
      actor,
      action: 'UPDATE_PROMOTION_REVISION_REQUEST',
      entityType: 'PromotionRevisionRequest',
      entityId: existing.id,
      updatedValues: {
        proposedSalary: metrics.proposedSalary,
        effectiveDate,
        status: nextStatus,
      },
      summary: `${actor.fullName} updated request ${existing.id} for ${existing.employeeName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `promotionRevisionRequests/${existing.id}`);
  }
}

export async function cancelPromotionDraftOrRequest(
  request: PromotionRevisionRequest,
  actor: Employee
): Promise<void> {
  try {
    if (request.status === 'Draft') {
      await deleteDoc(doc(db, 'promotionRevisionRequests', request.id));
    } else {
      const clock = await resolveAuthoritativeToday(actor.timezone || 'Asia/Kolkata');
      const history = [
        ...(request.approvalHistory || []),
        {
          stage: 'requester' as const,
          stageLabel: 'Cancelled',
          action: 'Cancelled' as const,
          actorUid: actor.uid,
          actorName: actor.fullName,
          actorRole: actor.role,
          comment: 'Cancelled before approval.',
          timestampIso: clock.iso,
        },
      ];
      await updateDoc(doc(db, 'promotionRevisionRequests', request.id), {
        status: 'Cancelled',
        approvalHistory: history.slice(-50),
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog({
      actor,
      action: 'CANCEL_PROMOTION_REVISION_REQUEST',
      entityType: 'PromotionRevisionRequest',
      entityId: request.id,
      summary: `${actor.fullName} cancelled promotion/revision request for ${request.employeeName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `promotionRevisionRequests/${request.id}`);
  }
}

export async function activateSingleRevisionTransaction(params: {
  requestId: string;
  actor: Employee;
  todayIso: string;
  nowIso: string;
}): Promise<{ activated: boolean; request?: PromotionRevisionRequest }> {
  const { requestId, actor, todayIso, nowIso } = params;
  const reqRef = doc(db, 'promotionRevisionRequests', requestId);
  const histId = `sh_${requestId}`;
  const histRef = doc(db, 'salaryHistory', histId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('Revision request not found.');
      }
      const req = { id: reqSnap.id, ...(reqSnap.data() as Omit<PromotionRevisionRequest, 'id'>) };

      if (!shouldActivateRevision(req, todayIso)) {
        return { activated: false, req };
      }

      const existingHistSnap = await tx.get(histRef);
      if (existingHistSnap.exists()) {
        return { activated: false, req };
      }

      const empRef = doc(db, 'employees', req.employeeId);
      const salRef = doc(db, 'employeeSalaries', req.employeeId);
      const celRef = doc(db, 'celebrationProfiles', req.employeeId);

      const [empSnap, salSnap, celSnap] = await Promise.all([
        tx.get(empRef),
        tx.get(salRef),
        tx.get(celRef),
      ]);

      if (!empSnap.exists()) {
        throw new Error(`Employee profile ${req.employeeId} not found.`);
      }

      const empData = empSnap.data() as Omit<Employee, 'id'>;
      const existingSalary = salSnap.exists()
        ? (salSnap.data() as Omit<EmployeeSalary, 'id'>)
        : null;

      const revisedBreakdown = buildRevisedSalaryComponents({
        existingSalary,
        targetMonthlySalary: req.proposedSalary,
        companyId: normalizeCompanyId(req.companyId),
        requestedCurrency: req.currency,
      });

      tx.set(salRef, {
        employeeId: req.employeeId,
        employeeUid: empData.uid || req.employeeUid || '',
        currency: revisedBreakdown.currency,
        basicSalary: revisedBreakdown.basicSalary,
        hra: revisedBreakdown.hra,
        otherEarnings: revisedBreakdown.otherEarnings,
        deductions: revisedBreakdown.deductions,
        professionalTax: revisedBreakdown.professionalTax,
        defaultBonus: revisedBreakdown.defaultBonus,
        netSalary: revisedBreakdown.netSalary,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      });

      const nextDept =
        req.requestType === 'promotion' && req.proposedDepartment
          ? req.proposedDepartment
          : empData.department;
      const nextDesig =
        req.requestType === 'promotion' && req.proposedDesignation
          ? req.proposedDesignation
          : empData.designation;
      const nextManagerUid =
        req.requestType === 'promotion' && req.newManagerUid !== undefined
          ? req.newManagerUid
          : empData.managerUid;

      if (req.requestType === 'promotion') {
        const empPatch: Record<string, unknown> = {
          department: nextDept,
          designation: nextDesig,
          updatedAt: serverTimestamp(),
        };
        if (nextManagerUid !== undefined) {
          empPatch.managerUid = nextManagerUid;
        }
        tx.update(empRef, empPatch);

        if (celSnap.exists()) {
          tx.update(celRef, {
            department: nextDept,
            designation: nextDesig,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const historyPayload = cleanObject({
        requestId: req.id,
        requestType: req.requestType,
        employeeId: req.employeeId,
        employeeUid: empData.uid || req.employeeUid || '',
        employeeCode: req.employeeCode,
        employeeName: req.employeeName,
        companyId: normalizeCompanyId(req.companyId),
        currency: revisedBreakdown.currency,
        previousSalary: req.currentSalary,
        revisedSalary: req.proposedSalary,
        incrementAmount: req.incrementAmount,
        incrementPercentage: req.incrementPercentage,
        previousDepartment: req.currentDepartment,
        newDepartment: nextDept,
        previousDesignation: req.currentDesignation,
        newDesignation: nextDesig,
        previousManagerUid: req.currentManagerUid || undefined,
        newManagerUid: nextManagerUid || undefined,
        effectiveDate: req.effectiveDate,
        activatedAtIso: nowIso,
        reason: req.reason,
        remarks: req.remarks || undefined,
        approvedByUid: req.approvedByUid || actor.uid,
        approvedByName: req.approvedByName || actor.fullName,
        requestedByUid: req.requestedByUid,
        requestedByName: req.requestedByName,
        createdAt: serverTimestamp(),
      });

      tx.set(histRef, historyPayload);

      const nextHistory: ApprovalHistoryEntry[] = [
        ...(req.approvalHistory || []),
        {
          stage: 'system' as const,
          stageLabel: 'Effective Date Activation',
          action: 'Activated' as const,
          actorUid: actor.uid,
          actorName: actor.fullName,
          actorRole: actor.role,
          comment: `Activated on effective date ${req.effectiveDate}.`,
          timestampIso: nowIso,
        },
      ].slice(-50);

      tx.update(reqRef, {
        status: 'Activated',
        activatedAtIso: nowIso,
        activatedByUid: actor.uid,
        activatedByName: actor.fullName,
        salaryHistoryId: histId,
        approvalHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });

      return {
        activated: true,
        req: {
          ...req,
          status: 'Activated' as const,
          activatedAtIso: nowIso,
          salaryHistoryId: histId,
        },
      };
    });

    if (result.activated) {
      await writeAuditLog({
        actor,
        action: 'ACTIVATE_SALARY_REVISION',
        entityType: 'SalaryHistoryRecord',
        entityId: histId,
        previousValues: {
          salary: result.req.currentSalary,
          designation: result.req.currentDesignation,
          department: result.req.currentDepartment,
        },
        updatedValues: {
          salary: result.req.proposedSalary,
          designation: result.req.proposedDesignation || result.req.currentDesignation,
          department: result.req.proposedDepartment || result.req.currentDepartment,
          effectiveDate: result.req.effectiveDate,
        },
        summary: `Activated ${
          result.req.requestType === 'promotion' ? 'promotion & salary revision' : 'salary revision'
        } for ${result.req.employeeName} effective ${result.req.effectiveDate}.`,
      });

      if (result.req.employeeUid) {
        await emitPromotionNotification({
          eventType: 'salary_revision_activated',
          audienceType: 'user',
          targetUid: result.req.employeeUid,
          targetCompanyId: normalizeCompanyId(result.req.companyId),
          targetPage: 'payroll',
          request: result.req,
          title:
            result.req.requestType === 'promotion'
              ? 'Promotion & Salary Revision Activated'
              : 'Salary Revision Activated',
          message: `Your revised compensation effective ${result.req.effectiveDate} is now active in your Salary History.`,
          actor,
        });
      }
    }

    return { activated: result.activated, request: result.req };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `promotionRevisionRequests/${requestId}`);
  }
}

export async function reviewPromotionRevisionRequest(params: {
  request: PromotionRevisionRequest;
  actor: Employee;
  settings?: CompanySettings | null;
  decision: 'approve' | 'reject' | 'request_modifications';
  comment: string;
}): Promise<{ nextStatus: PromotionRevisionStatus; activatedNow: boolean }> {
  const { request, actor, settings, decision, comment } = params;
  const trimmedComment = comment.trim();
  if ((decision === 'reject' || decision === 'request_modifications') && trimmedComment.length < 3) {
    throw new Error('Please enter a brief review comment (at least 3 characters).');
  }

  const check = canActorApproveStage({
    request,
    actorUid: actor.uid,
    actorRole: actor.role,
    actorCompanyId: actor.companyId,
    canManagePromotions: Boolean(settings?.teamLeaderPermissions?.canManagePromotions),
    workflowConfig: settings?.promotionWorkflowConfig,
  });

  if (!check.allowed || !check.currentStage) {
    throw new Error(check.reason || 'You are not authorized to review this workflow stage.');
  }

  const stageLabel = WORKFLOW_STAGE_LABELS[check.currentStage] || check.currentStage;
  const clock = await resolveAuthoritativeToday(actor.timezone || 'Asia/Kolkata');

  if (decision === 'request_modifications') {
    const history: ApprovalHistoryEntry[] = [
      ...(request.approvalHistory || []),
      {
        stage: check.currentStage,
        stageLabel,
        action: 'ModificationRequested' as const,
        actorUid: actor.uid,
        actorName: actor.fullName,
        actorRole: actor.role,
        comment: trimmedComment,
        timestampIso: clock.iso,
      },
    ].slice(-50);

    try {
      await updateDoc(
        doc(db, 'promotionRevisionRequests', request.id),
        cleanObject({
          status: 'ModificationRequested',
          lastComment: trimmedComment,
          approvalHistory: history,
          updatedAt: serverTimestamp(),
        })
      );

      await writeAuditLog({
        actor,
        action: 'REQUEST_MODIFICATION_PROMOTION_REVISION',
        entityType: 'PromotionRevisionRequest',
        entityId: request.id,
        summary: `${actor.fullName} requested modifications on ${request.employeeName}'s request at ${stageLabel}.`,
      });

      await emitPromotionNotification({
        eventType: 'promotion_modification_requested',
        audienceType: 'user',
        targetUid: request.requestedByUid,
        targetCompanyId: normalizeCompanyId(request.companyId),
        targetPage: 'promotions',
        request,
        title: `Modifications Requested: ${request.employeeName}`,
        message: `${actor.fullName} requested modifications at ${stageLabel}.`,
        note: trimmedComment,
        actor,
      });

      return { nextStatus: 'ModificationRequested', activatedNow: false };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `promotionRevisionRequests/${request.id}`);
    }
  }

  if (decision === 'reject') {
    const history: ApprovalHistoryEntry[] = [
      ...(request.approvalHistory || []),
      {
        stage: check.currentStage,
        stageLabel,
        action: 'Rejected' as const,
        actorUid: actor.uid,
        actorName: actor.fullName,
        actorRole: actor.role,
        comment: trimmedComment,
        timestampIso: clock.iso,
      },
    ].slice(-50);

    try {
      await updateDoc(
        doc(db, 'promotionRevisionRequests', request.id),
        cleanObject({
          status: 'Rejected',
          lastComment: trimmedComment,
          approvalHistory: history,
          updatedAt: serverTimestamp(),
        })
      );

      await writeAuditLog({
        actor,
        action: 'REJECT_PROMOTION_REVISION',
        entityType: 'PromotionRevisionRequest',
        entityId: request.id,
        summary: `${actor.fullName} rejected ${request.employeeName}'s request at ${stageLabel}.`,
      });

      await emitPromotionNotification({
        eventType: 'promotion_rejected',
        audienceType: 'user',
        targetUid: request.requestedByUid,
        targetCompanyId: normalizeCompanyId(request.companyId),
        targetPage: 'promotions',
        request,
        title: `Request Rejected: ${request.employeeName}`,
        message: `${actor.fullName} rejected the request at ${stageLabel}.`,
        note: trimmedComment,
        actor,
      });

      return { nextStatus: 'Rejected', activatedNow: false };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `promotionRevisionRequests/${request.id}`);
    }
  }

  // Approve current stage
  const workflowConfig = normalizePromotionWorkflowConfig(settings?.promotionWorkflowConfig);
  const nextStageIndex = request.currentStageIndex + 1;
  const isFinalApproval =
    actor.role === 'super_admin' &&
    (!request.workflowSteps[nextStageIndex] ||
      request.workflowSteps.slice(nextStageIndex).every((s) => s === 'super_admin'))
      ? true
      : nextStageIndex >= request.workflowSteps.length;

  // Enforce Super Admin requirement if configured
  if (
    isFinalApproval &&
    actor.role !== 'super_admin' &&
    ((request.requestType === 'promotion' && workflowConfig.requireSuperAdminForPromotion) ||
      (request.requestType === 'salary_increment' && workflowConfig.requireSuperAdminForIncrement))
  ) {
    throw new Error('Super Admin final approval is required by workflow policy.');
  }

  if (!isFinalApproval) {
    const history: ApprovalHistoryEntry[] = [
      ...(request.approvalHistory || []),
      {
        stage: check.currentStage,
        stageLabel,
        action: 'ApprovedStage' as const,
        actorUid: actor.uid,
        actorName: actor.fullName,
        actorRole: actor.role,
        comment: trimmedComment || 'Approved stage.',
        timestampIso: clock.iso,
      },
    ].slice(-50);

    try {
      await updateDoc(
        doc(db, 'promotionRevisionRequests', request.id),
        cleanObject({
          currentStageIndex: nextStageIndex,
          lastComment: trimmedComment || undefined,
          approvalHistory: history,
          updatedAt: serverTimestamp(),
        })
      );

      await writeAuditLog({
        actor,
        action: 'APPROVE_STAGE_PROMOTION_REVISION',
        entityType: 'PromotionRevisionRequest',
        entityId: request.id,
        summary: `${actor.fullName} approved ${stageLabel} for ${request.employeeName}.`,
      });

      await emitPromotionNotification({
        eventType: 'promotion_requested',
        audienceType: 'reviewers',
        targetCompanyId: normalizeCompanyId(request.companyId),
        targetPage: 'promotions',
        request,
        title: `Awaiting Next Approval: ${request.employeeName}`,
        message: `${stageLabel} completed by ${actor.fullName}. Next: ${
          WORKFLOW_STAGE_LABELS[request.workflowSteps[nextStageIndex]] || 'Final Review'
        }.`,
        actor,
      });

      return { nextStatus: 'Pending', activatedNow: false };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `promotionRevisionRequests/${request.id}`);
    }
  }

  // Final Approval
  const postStatus = resolvePostApprovalStatus(request.effectiveDate, clock.localDate);
  const finalHistory: ApprovalHistoryEntry[] = [
    ...(request.approvalHistory || []),
    {
      stage: check.currentStage,
      stageLabel,
      action: 'FinalApproved' as const,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRole: actor.role,
      comment:
        trimmedComment ||
        (postStatus === 'Scheduled'
          ? `Approved and scheduled for effective date ${request.effectiveDate}.`
          : 'Approved for immediate activation.'),
      timestampIso: clock.iso,
    },
  ].slice(-50);

  try {
    await updateDoc(
      doc(db, 'promotionRevisionRequests', request.id),
      cleanObject({
        currentStageIndex: request.workflowSteps.length,
        status: postStatus,
        approvedByUid: actor.uid,
        approvedByName: actor.fullName,
        approvedAtIso: clock.iso,
        lastComment: trimmedComment || undefined,
        approvalHistory: finalHistory,
        updatedAt: serverTimestamp(),
      })
    );

    await writeAuditLog({
      actor,
      action: 'FINAL_APPROVE_PROMOTION_REVISION',
      entityType: 'PromotionRevisionRequest',
      entityId: request.id,
      updatedValues: {
        status: postStatus,
        effectiveDate: request.effectiveDate,
      },
      summary: `${actor.fullName} approved ${request.employeeName}'s ${
        request.requestType === 'promotion' ? 'promotion' : 'salary revision'
      } (${postStatus} for ${request.effectiveDate}).`,
    });

    await emitPromotionNotification({
      eventType: 'promotion_approved',
      audienceType: 'user',
      targetUid: request.requestedByUid,
      targetCompanyId: normalizeCompanyId(request.companyId),
      targetPage: 'promotions',
      request,
      title: `Request Approved: ${request.employeeName}`,
      message:
        postStatus === 'Scheduled'
          ? `Approved by ${actor.fullName} and scheduled to activate on ${request.effectiveDate}.`
          : `Approved by ${actor.fullName} and activating now.`,
      actor,
    });

    if (postStatus === 'Scheduled') {
      if (request.employeeUid) {
        await emitPromotionNotification({
          eventType: 'promotion_approved',
          audienceType: 'user',
          targetUid: request.employeeUid,
          targetCompanyId: normalizeCompanyId(request.companyId),
          targetPage: 'payroll',
          request,
          title:
            request.requestType === 'promotion'
              ? 'Promotion & Salary Revision Scheduled'
              : 'Salary Revision Scheduled',
          message: `Your approved revision is scheduled to take effect on ${request.effectiveDate}.`,
          actor,
        });
      }
      return { nextStatus: 'Scheduled', activatedNow: false };
    }

    const activation = await activateSingleRevisionTransaction({
      requestId: request.id,
      actor,
      todayIso: clock.localDate,
      nowIso: clock.iso,
    });

    return {
      nextStatus: activation.activated ? 'Activated' : 'Approved',
      activatedNow: activation.activated,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `promotionRevisionRequests/${request.id}`);
  }
}

export async function activateDueSalaryRevisions(params: {
  actor: Employee;
  settings?: CompanySettings | null;
}): Promise<number> {
  const { actor, settings } = params;
  const canActivate =
    actor.role === 'super_admin' ||
    (actor.role === 'team_leader' && Boolean(settings?.teamLeaderPermissions?.canManagePromotions));
  if (!canActivate) return 0;

  try {
    const clock = await resolveAuthoritativeToday(actor.timezone || 'Asia/Kolkata');
    const q =
      actor.role === 'super_admin'
        ? query(
            collection(db, 'promotionRevisionRequests'),
            where('status', 'in', ['Approved', 'Scheduled'])
          )
        : query(
            collection(db, 'promotionRevisionRequests'),
            where('companyId', '==', normalizeCompanyId(actor.companyId)),
            where('status', 'in', ['Approved', 'Scheduled'])
          );
    const snap = await getDocs(q);
    let count = 0;
    for (const d of snap.docs) {
      const req = { id: d.id, ...(d.data() as Omit<PromotionRevisionRequest, 'id'>) };
      if (shouldActivateRevision(req, clock.localDate)) {
        const res = await activateSingleRevisionTransaction({
          requestId: req.id,
          actor,
          todayIso: clock.localDate,
          nowIso: clock.iso,
        });
        if (res.activated) count++;
      }
    }
    return count;
  } catch (err) {
    console.warn('Scheduled revision activation sweep warning:', err);
    return 0;
  }
}
