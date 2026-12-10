import {
  assertCurrencyAllowedForCompany,
  CompanyId,
  normalizeCompanyId,
  SupportedCurrency,
} from './companyConfig.js';
import { roundCurrency2, sumSalaryFixedEarnings } from './payrollLop.js';

export type PromotionRevisionType = 'promotion' | 'salary_increment';

export type PromotionRevisionStatus =
  | 'Draft'
  | 'Pending'
  | 'ModificationRequested'
  | 'Approved'
  | 'Scheduled'
  | 'Activated'
  | 'Rejected'
  | 'Cancelled';

export type WorkflowStageKey = 'team_leader' | 'hr_admin' | 'super_admin';

export interface PromotionWorkflowConfig {
  steps: WorkflowStageKey[];
  requireSuperAdminForPromotion: boolean;
  requireSuperAdminForIncrement: boolean;
  allowSelfApproval: boolean;
}

export const DEFAULT_PROMOTION_WORKFLOW_CONFIG: PromotionWorkflowConfig = {
  steps: ['team_leader', 'hr_admin', 'super_admin'],
  requireSuperAdminForPromotion: true,
  requireSuperAdminForIncrement: true,
  allowSelfApproval: false,
};

export const WORKFLOW_STAGE_LABELS: Record<WorkflowStageKey, string> = {
  team_leader: 'Team Leader Review',
  hr_admin: 'HR / Admin Review',
  super_admin: 'Super Admin Final Approval',
};

export type ApprovalHistoryAction =
  | 'Submitted'
  | 'ApprovedStage'
  | 'FinalApproved'
  | 'ModificationRequested'
  | 'Rejected'
  | 'Resubmitted'
  | 'Activated'
  | 'Cancelled';

export interface ApprovalHistoryEntry {
  stage: WorkflowStageKey | 'requester' | 'system';
  stageLabel: string;
  action: ApprovalHistoryAction;
  actorUid: string;
  actorName: string;
  actorRole: string;
  comment?: string;
  timestampIso: string;
}

export interface PromotionRevisionRequest {
  id: string;
  requestType: PromotionRevisionType;
  employeeId: string;
  employeeUid: string;
  employeeCode: string;
  employeeName: string;
  companyId: CompanyId;
  currentDepartment: string;
  proposedDepartment?: string;
  currentDesignation: string;
  proposedDesignation?: string;
  currentManagerUid?: string;
  currentManagerName?: string;
  newManagerUid?: string;
  newManagerName?: string;
  currency: SupportedCurrency;
  currentSalary: number;
  proposedSalary: number;
  incrementAmount: number;
  incrementPercentage: number;
  reason: string;
  performanceJustification?: string;
  remarks?: string;
  effectiveDate: string; // YYYY-MM-DD
  supportingAssetIds?: string[];
  supportingFileNames?: string[];
  requestedByUid: string;
  requestedByName: string;
  requestedByRole: string;
  requestDate: string; // YYYY-MM-DD
  workflowSteps: WorkflowStageKey[];
  currentStageIndex: number;
  status: PromotionRevisionStatus;
  approvalHistory: ApprovalHistoryEntry[];
  lastComment?: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAtIso?: string;
  activatedAtIso?: string;
  activatedByUid?: string;
  activatedByName?: string;
  salaryHistoryId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SalaryHistoryRecord {
  id: string;
  requestId: string;
  requestType: PromotionRevisionType;
  employeeId: string;
  employeeUid: string;
  employeeCode: string;
  employeeName: string;
  companyId: CompanyId;
  currency: SupportedCurrency;
  previousSalary: number;
  revisedSalary: number;
  incrementAmount: number;
  incrementPercentage: number;
  previousDepartment: string;
  newDepartment: string;
  previousDesignation: string;
  newDesignation: string;
  previousManagerUid?: string;
  newManagerUid?: string;
  effectiveDate: string; // YYYY-MM-DD
  activatedAtIso: string;
  reason: string;
  remarks?: string;
  approvedByUid: string;
  approvedByName: string;
  requestedByUid: string;
  requestedByName: string;
  createdAt?: unknown;
}

export interface IncrementMetrics {
  currentSalary: number;
  proposedSalary: number;
  incrementAmount: number;
  incrementPercentage: number;
}

export function normalizePromotionWorkflowConfig(
  raw?: Partial<PromotionWorkflowConfig> | null
): PromotionWorkflowConfig {
  const validSteps: WorkflowStageKey[] = Array.isArray(raw?.steps)
    ? raw.steps.filter(
        (s): s is WorkflowStageKey =>
          s === 'team_leader' || s === 'hr_admin' || s === 'super_admin'
      )
    : [];
  const deduped = Array.from(new Set(validSteps));
  const steps: WorkflowStageKey[] =
    deduped.length > 0 ? deduped : [...DEFAULT_PROMOTION_WORKFLOW_CONFIG.steps];
  return {
    steps,
    requireSuperAdminForPromotion:
      typeof raw?.requireSuperAdminForPromotion === 'boolean'
        ? raw.requireSuperAdminForPromotion
        : DEFAULT_PROMOTION_WORKFLOW_CONFIG.requireSuperAdminForPromotion,
    requireSuperAdminForIncrement:
      typeof raw?.requireSuperAdminForIncrement === 'boolean'
        ? raw.requireSuperAdminForIncrement
        : DEFAULT_PROMOTION_WORKFLOW_CONFIG.requireSuperAdminForIncrement,
    allowSelfApproval: Boolean(raw?.allowSelfApproval),
  };
}

export function computeIncrementMetrics(
  currentSalary: number,
  proposedSalary: number
): IncrementMetrics {
  const safeCurrent =
    Number.isFinite(currentSalary) && currentSalary >= 0 ? roundCurrency2(currentSalary) : 0;
  const safeProposed =
    Number.isFinite(proposedSalary) && proposedSalary >= 0 ? roundCurrency2(proposedSalary) : 0;
  const incrementAmount = roundCurrency2(safeProposed - safeCurrent);
  const incrementPercentage =
    safeCurrent > 0 ? roundCurrency2((incrementAmount / safeCurrent) * 100) : 0;
  return {
    currentSalary: safeCurrent,
    proposedSalary: safeProposed,
    incrementAmount,
    incrementPercentage,
  };
}

export function resolveWorkflowSteps(
  rawConfig: Partial<PromotionWorkflowConfig> | null | undefined,
  requestType: PromotionRevisionType
): WorkflowStageKey[] {
  const config = normalizePromotionWorkflowConfig(rawConfig);
  const base = [...config.steps];
  const needsSuperAdmin =
    requestType === 'promotion'
      ? config.requireSuperAdminForPromotion
      : config.requireSuperAdminForIncrement;
  if (needsSuperAdmin && !base.includes('super_admin')) {
    base.push('super_admin');
  }
  return base;
}

export interface StageApprovalPermissionResult {
  allowed: boolean;
  reason?: string;
  currentStage?: WorkflowStageKey;
}

export function canActorApproveStage(params: {
  request: Pick<
    PromotionRevisionRequest,
    'status' | 'workflowSteps' | 'currentStageIndex' | 'requestedByUid' | 'employeeUid' | 'companyId'
  >;
  actorUid: string;
  actorRole: 'super_admin' | 'team_leader' | 'employee';
  actorCompanyId?: string;
  canManagePromotions?: boolean;
  workflowConfig?: Partial<PromotionWorkflowConfig> | null;
}): StageApprovalPermissionResult {
  const { request, actorUid, actorRole, actorCompanyId, canManagePromotions, workflowConfig } = params;
  if (request.status !== 'Pending') {
    return { allowed: false, reason: 'Only pending requests can be approved or reviewed.' };
  }

  const stage = request.workflowSteps[request.currentStageIndex];
  if (!stage) {
    return { allowed: false, reason: 'No pending approval stage remains on this request.' };
  }

  const config = normalizePromotionWorkflowConfig(workflowConfig);
  const isSelfInitiatedOrTarget =
    actorUid === request.requestedByUid || (Boolean(request.employeeUid) && actorUid === request.employeeUid);

  if (isSelfInitiatedOrTarget && !(config.allowSelfApproval && actorRole === 'super_admin')) {
    return {
      allowed: false,
      reason: 'Self-approval is disabled for promotion and salary revision requests.',
      currentStage: stage,
    };
  }

  if (actorRole === 'super_admin') {
    return { allowed: true, currentStage: stage };
  }

  if (actorRole === 'team_leader') {
    if (normalizeCompanyId(actorCompanyId) !== normalizeCompanyId(request.companyId)) {
      return {
        allowed: false,
        reason: 'Cross-company promotion or salary revision approvals are restricted.',
        currentStage: stage,
      };
    }
    if (stage === 'team_leader') {
      return { allowed: true, currentStage: stage };
    }
    if (stage === 'hr_admin' && canManagePromotions) {
      return { allowed: true, currentStage: stage };
    }
    return {
      allowed: false,
      reason: `Current stage (${WORKFLOW_STAGE_LABELS[stage]}) requires higher authorization.`,
      currentStage: stage,
    };
  }

  return {
    allowed: false,
    reason: 'Employees cannot approve promotion or salary revision requests.',
    currentStage: stage,
  };
}

export function isIsoDateString(value?: string): boolean {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Strictly enforces that a salary revision NEVER activates prematurely:
 * - Must be Approved or Scheduled (NEVER Pending, ModificationRequested, Draft, Rejected, Cancelled)
 * - Must NOT already have activatedAtIso
 * - effectiveDate must be <= todayIso
 */
export function shouldActivateRevision(
  request: Pick<PromotionRevisionRequest, 'status' | 'effectiveDate' | 'activatedAtIso'>,
  todayIso: string
): boolean {
  if (request.status !== 'Approved' && request.status !== 'Scheduled') {
    return false;
  }
  if (request.activatedAtIso) {
    return false;
  }
  if (!isIsoDateString(request.effectiveDate) || !isIsoDateString(todayIso)) {
    return false;
  }
  return request.effectiveDate <= todayIso;
}

export function resolvePostApprovalStatus(
  effectiveDate: string,
  todayIso: string
): 'Scheduled' | 'Approved' {
  if (isIsoDateString(effectiveDate) && isIsoDateString(todayIso) && effectiveDate > todayIso) {
    return 'Scheduled';
  }
  return 'Approved';
}

export interface SalaryConfigShapeLike {
  basicSalary: number;
  hra: number;
  otherEarnings: Array<{ label: string; amount: number }>;
  deductions: Array<{ label: string; amount: number }>;
  professionalTax: number;
  defaultBonus: number;
}

export interface RevisedSalaryBreakdown {
  currency: SupportedCurrency;
  basicSalary: number;
  hra: number;
  otherEarnings: Array<{ label: string; amount: number }>;
  deductions: Array<{ label: string; amount: number }>;
  professionalTax: number;
  defaultBonus: number;
  netSalary: number;
  configuredMonthlyGross: number;
}

/**
 * Computes updated EmployeeSalary components so that the fixed monthly salary basis
 * (Basic + HRA + Other Allowances) exactly equals `targetMonthlySalary`, while
 * preserving deductions, professionalTax, defaultBonus, and valid allowances cleanly.
 */
export function buildRevisedSalaryComponents(params: {
  existingSalary?: SalaryConfigShapeLike | null;
  targetMonthlySalary: number;
  companyId: CompanyId;
  requestedCurrency?: string;
}): RevisedSalaryBreakdown {
  const currency = assertCurrencyAllowedForCompany(
    normalizeCompanyId(params.companyId),
    params.requestedCurrency || 'INR'
  );
  const target = roundCurrency2(Math.max(0, Number(params.targetMonthlySalary) || 0));

  const existing = params.existingSalary;
  const existingBasic = existing ? Math.max(0, Number(existing.basicSalary) || 0) : 0;
  const existingHra = existing ? Math.max(0, Number(existing.hra) || 0) : 0;
  const existingOther = Array.isArray(existing?.otherEarnings)
    ? existing.otherEarnings.map((item) => ({
        label: String(item.label || '').trim().slice(0, 80),
        amount: Math.max(0, roundCurrency2(Number(item.amount) || 0)),
      }))
    : [];
  const existingDed = Array.isArray(existing?.deductions)
    ? existing.deductions.map((item) => ({
        label: String(item.label || '').trim().slice(0, 80),
        amount: Math.max(0, roundCurrency2(Number(item.amount) || 0)),
      }))
    : [];
  const professionalTax = existing ? Math.max(0, roundCurrency2(Number(existing.professionalTax) || 0)) : 0;
  const defaultBonus = existing ? Math.max(0, roundCurrency2(Number(existing.defaultBonus) || 0)) : 0;

  const existingOtherSum = roundCurrency2(
    existingOther.reduce((sum, item) => sum + item.amount, 0)
  );

  let newBasic = 0;
  let newHra = 0;
  let nextOther = existingOther;

  if (target >= existingOtherSum) {
    const remainingForBasicHra = roundCurrency2(target - existingOtherSum);
    const prevBasicHra = existingBasic + existingHra;
    if (prevBasicHra > 0) {
      const basicRatio = existingBasic / prevBasicHra;
      newBasic = roundCurrency2(remainingForBasicHra * basicRatio);
      newHra = roundCurrency2(remainingForBasicHra - newBasic);
    } else {
      newBasic = roundCurrency2(remainingForBasicHra * 0.7);
      newHra = roundCurrency2(remainingForBasicHra - newBasic);
    }
  } else {
    nextOther = [];
    newBasic = roundCurrency2(target * 0.7);
    newHra = roundCurrency2(target - newBasic);
  }

  const configuredMonthlyGross = sumSalaryFixedEarnings(newBasic, newHra, nextOther);
  const dedSum = roundCurrency2(existingDed.reduce((sum, item) => sum + item.amount, 0));
  const netSalary = roundCurrency2(configuredMonthlyGross + defaultBonus - professionalTax - dedSum);

  return {
    currency,
    basicSalary: newBasic,
    hra: newHra,
    otherEarnings: nextOther,
    deductions: existingDed,
    professionalTax,
    defaultBonus,
    netSalary,
    configuredMonthlyGross,
  };
}
