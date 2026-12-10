import { CompanyId } from './companyConfig.js';

export type LifecycleWorkflowType = 'onboarding' | 'offboarding';

export type OnboardingStatus = 'Not Started' | 'In Progress' | 'Completed' | 'On Hold';

export type OffboardingStatus =
  | 'Initiated'
  | 'Clearance In Progress'
  | 'Pending Final Settlement'
  | 'Cleared'
  | 'Cancelled';

export const EXIT_TYPES = [
  'Resignation',
  'Termination',
  'Contract completion',
  'Retirement',
  'Other',
] as const;

export type ExitType = (typeof EXIT_TYPES)[number];

export const FINAL_SETTLEMENT_STATUSES = [
  'Pending',
  'In Review',
  'Processed',
  'Settled',
] as const;

export type FinalSettlementStatus = (typeof FINAL_SETTLEMENT_STATUSES)[number];

export const LIFECYCLE_TASK_CATEGORIES = [
  'HR',
  'IT',
  'Manager',
  'Admin',
  'Finance',
  'Employee',
] as const;

export type LifecycleTaskCategory = (typeof LIFECYCLE_TASK_CATEGORIES)[number];

export type LifecycleAssigneeRole = 'hr' | 'it' | 'manager' | 'admin' | 'finance' | 'employee';

export const LIFECYCLE_TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
export type LifecycleTaskPriority = (typeof LIFECYCLE_TASK_PRIORITIES)[number];

export const LIFECYCLE_TASK_STATUSES = [
  'Pending',
  'In Progress',
  'Completed',
  'Blocked',
] as const;
export type LifecycleTaskStatus = (typeof LIFECYCLE_TASK_STATUSES)[number];

export const EMPLOYEE_DOCUMENT_TYPES = [
  'Identity Document',
  'Educational Certificate',
  'Address Proof',
  'Photograph',
  'Signed Offer Letter',
  'Signed Employment Agreement',
  'Bank Details',
  'Other',
] as const;

export type EmployeeDocumentType = (typeof EMPLOYEE_DOCUMENT_TYPES)[number];

export type EmployeeDocumentStatus = 'Requested' | 'Uploaded' | 'Approved' | 'Rejected';

export interface LifecycleTask {
  id: string;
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
  deadline: string; // YYYY-MM-DD
  priority: LifecycleTaskPriority;
  status: LifecycleTaskStatus;
  completionDate?: string; // YYYY-MM-DD
  completedByUid?: string;
  completedByName?: string;
  comments?: string;
  attachmentAssetId?: string;
  attachmentFileName?: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmployeeDocumentRequest {
  id: string;
  onboardingId: string;
  companyId: CompanyId;
  employeeId: string;
  employeeUid: string;
  employeeName: string;
  department: string;
  managerUid?: string;
  documentType: EmployeeDocumentType;
  title: string;
  description?: string;
  required: boolean;
  status: EmployeeDocumentStatus;
  assetId?: string;
  fileName?: string;
  mimeType?: string;
  uploadedAtIso?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAtIso?: string;
  reviewComment?: string;
  requestedByUid: string;
  requestedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OnboardingRecord {
  id: string;
  employeeId: string;
  employeeUid: string;
  employeeCode: string;
  employeeName: string;
  employeeEmail: string;
  companyId: CompanyId;
  department: string;
  designation: string;
  joiningDate: string; // YYYY-MM-DD
  managerUid?: string;
  managerName?: string;
  hrCoordinatorUid: string;
  hrCoordinatorName: string;
  status: OnboardingStatus;
  completionPercentage: number;
  notes?: string;
  completedAtIso?: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OffboardingRecord {
  id: string;
  employeeId: string;
  employeeUid: string;
  employeeCode: string;
  employeeName: string;
  employeeEmail: string;
  companyId: CompanyId;
  department: string;
  designation: string;
  exitInitiationDate: string; // YYYY-MM-DD
  resignationDate?: string; // YYYY-MM-DD
  lastWorkingDay: string; // YYYY-MM-DD
  exitReason: string;
  exitType: ExitType;
  hrCoordinatorUid: string;
  hrCoordinatorName: string;
  managerUid?: string;
  managerName?: string;
  status: OffboardingStatus;
  exitInterviewCompleted: boolean;
  exitInterviewNotes?: string;
  finalSettlementStatus: FinalSettlementStatus;
  completionPercentage: number;
  overrideCleared?: boolean;
  overrideReason?: string;
  overrideByUid?: string;
  overrideByName?: string;
  overrideAtIso?: string;
  clearedAtIso?: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LifecycleChecklistTemplateItem {
  title: string;
  description: string;
  category: LifecycleTaskCategory;
  assignedToRole: LifecycleAssigneeRole;
  priority: LifecycleTaskPriority;
  mandatory: boolean;
  offsetDays: number; // relative to joiningDate or lastWorkingDay
}

export const DEFAULT_ONBOARDING_CHECKLIST: LifecycleChecklistTemplateItem[] = [
  // HR
  { title: 'Employment documentation verification', description: 'Verify signed employment forms and background details.', category: 'HR', assignedToRole: 'hr', priority: 'High', mandatory: true, offsetDays: 0 },
  { title: 'Personal details verification', description: 'Confirm phone, address, and personal profile records.', category: 'HR', assignedToRole: 'employee', priority: 'Medium', mandatory: true, offsetDays: 1 },
  { title: 'Emergency contact registration', description: 'Collect verified emergency contact details in employee profile.', category: 'HR', assignedToRole: 'employee', priority: 'High', mandatory: true, offsetDays: 1 },
  { title: 'Employee policy acknowledgment', description: 'Review and acknowledge handbook, code of conduct, and attendance policy.', category: 'HR', assignedToRole: 'employee', priority: 'High', mandatory: true, offsetDays: 2 },
  { title: 'Contract signing & offer execution', description: 'Confirm countersigned offer letter and employment agreement.', category: 'HR', assignedToRole: 'hr', priority: 'Urgent', mandatory: true, offsetDays: 0 },
  { title: 'HR orientation session', description: 'Conduct Day-1 HR briefing on payroll, leaves, and workplace norms.', category: 'HR', assignedToRole: 'hr', priority: 'Medium', mandatory: true, offsetDays: 1 },
  // IT
  { title: 'Email account setup', description: 'Provision official workspace email and calendar access.', category: 'IT', assignedToRole: 'it', priority: 'Urgent', mandatory: true, offsetDays: -1 },
  { title: 'System & HRMS portal access', description: 'Ensure employee can sign in to TalentGrade portal and SSO.', category: 'IT', assignedToRole: 'it', priority: 'Urgent', mandatory: true, offsetDays: -1 },
  { title: 'Laptop allocation & setup', description: 'Prepare, configure, and assign laptop through Asset Management.', category: 'IT', assignedToRole: 'it', priority: 'High', mandatory: true, offsetDays: 0 },
  { title: 'Software access provisioning', description: 'Grant role-specific tools, repositories, and SaaS licenses.', category: 'IT', assignedToRole: 'it', priority: 'Medium', mandatory: true, offsetDays: 1 },
  { title: 'Account permissions & security check', description: 'Verify MFA, VPN, and least-privilege access groups.', category: 'IT', assignedToRole: 'it', priority: 'High', mandatory: true, offsetDays: 1 },
  // Manager
  { title: 'Team introduction', description: 'Introduce new joiner to peers and cross-functional stakeholders.', category: 'Manager', assignedToRole: 'manager', priority: 'Medium', mandatory: true, offsetDays: 1 },
  { title: 'Role orientation', description: 'Walk through responsibilities, workflows, and team cadences.', category: 'Manager', assignedToRole: 'manager', priority: 'High', mandatory: true, offsetDays: 2 },
  { title: '30-60-90 day goals assignment', description: 'Align on initial deliverables and success milestones.', category: 'Manager', assignedToRole: 'manager', priority: 'Medium', mandatory: true, offsetDays: 5 },
  { title: 'Role training plan', description: 'Schedule shadowing, domain training, and onboarding resources.', category: 'Manager', assignedToRole: 'manager', priority: 'Medium', mandatory: false, offsetDays: 5 },
  // Admin
  { title: 'ID card issuance', description: 'Print and activate company ID / access badge.', category: 'Admin', assignedToRole: 'admin', priority: 'High', mandatory: true, offsetDays: 1 },
  { title: 'Workspace readiness', description: 'Assign desk/seating or remote workstation setup.', category: 'Admin', assignedToRole: 'admin', priority: 'Medium', mandatory: false, offsetDays: 0 },
  { title: 'Peripheral equipment setup', description: 'Provide headset, monitor, or mobile/SIM if applicable.', category: 'Admin', assignedToRole: 'admin', priority: 'Medium', mandatory: false, offsetDays: 1 },
  { title: 'Facility & office access arrangements', description: 'Configure building entry and parking/door permissions.', category: 'Admin', assignedToRole: 'admin', priority: 'High', mandatory: true, offsetDays: 0 },
];

export interface OnboardingDocTemplateItem {
  documentType: EmployeeDocumentType;
  title: string;
  description: string;
  required: boolean;
}

export const DEFAULT_ONBOARDING_DOCUMENTS: OnboardingDocTemplateItem[] = [
  { documentType: 'Identity Document', title: 'Government Photo ID (Passport / Aadhaar / Emirates ID)', description: 'Clear scan or photo of valid government-issued ID.', required: true },
  { documentType: 'Educational Certificate', title: 'Highest Degree / Educational Certificate', description: 'Official graduation or qualification certificate.', required: true },
  { documentType: 'Address Proof', title: 'Current Residential Address Proof', description: 'Utility bill, lease agreement, or official address ID.', required: true },
  { documentType: 'Photograph', title: 'Passport-Size Photograph', description: 'Recent plain-background headshot for ID card and records.', required: true },
  { documentType: 'Signed Offer Letter', title: 'Signed Offer Letter', description: 'Accepted and signed copy of your employment offer.', required: true },
  { documentType: 'Signed Employment Agreement', title: 'Signed Employment Agreement', description: 'Executed employment contract and NDA.', required: true },
  { documentType: 'Bank Details', title: 'Bank Account / Cancelled Cheque Proof', description: 'Required for payroll salary disbursement.', required: true },
];

export const DEFAULT_OFFBOARDING_CHECKLIST: LifecycleChecklistTemplateItem[] = [
  // HR
  { title: 'Exit interview completion', description: 'Conduct structured exit interview and capture feedback.', category: 'HR', assignedToRole: 'hr', priority: 'High', mandatory: true, offsetDays: -2 },
  { title: 'Resignation acknowledgment', description: 'Issue formal written acceptance/acknowledgment of exit.', category: 'HR', assignedToRole: 'hr', priority: 'High', mandatory: true, offsetDays: -7 },
  { title: 'Final exit documentation', description: 'Prepare relieving letter, experience certificate, and NDA reminder.', category: 'HR', assignedToRole: 'hr', priority: 'High', mandatory: true, offsetDays: 0 },
  { title: 'HR exit formalities', description: 'Close benefits, insurance, and statutory HR separation records.', category: 'HR', assignedToRole: 'hr', priority: 'Medium', mandatory: true, offsetDays: 0 },
  // Manager
  { title: 'Knowledge transfer sessions', description: 'Complete documented KT sessions with successor/team.', category: 'Manager', assignedToRole: 'manager', priority: 'Urgent', mandatory: true, offsetDays: -3 },
  { title: 'Daily work handover', description: 'Transfer ongoing tasks, SOPs, and recurring responsibilities.', category: 'Manager', assignedToRole: 'manager', priority: 'High', mandatory: true, offsetDays: -2 },
  { title: 'Project handover', description: 'Hand over active client/internal project files and credentials.', category: 'Manager', assignedToRole: 'manager', priority: 'High', mandatory: true, offsetDays: -1 },
  { title: 'Team transition sign-off', description: 'Confirm team coverage and client transition completion.', category: 'Manager', assignedToRole: 'manager', priority: 'Medium', mandatory: true, offsetDays: 0 },
  // IT
  { title: 'Disable email & workspace accounts', description: 'Deactivate corporate email and set forwarding/archival on last working day.', category: 'IT', assignedToRole: 'it', priority: 'Urgent', mandatory: true, offsetDays: 0 },
  { title: 'Revoke software & SaaS access', description: 'Remove licenses from GitHub, CRM, cloud consoles, and SaaS apps.', category: 'IT', assignedToRole: 'it', priority: 'Urgent', mandatory: true, offsetDays: 0 },
  { title: 'Recover laptops & IT devices', description: 'Inspect and recover assigned devices via Asset Management.', category: 'IT', assignedToRole: 'it', priority: 'Urgent', mandatory: true, offsetDays: 0 },
  { title: 'Remove VPN & security permissions', description: 'Revoke SSH keys, VPN tokens, and portal access.', category: 'IT', assignedToRole: 'it', priority: 'Urgent', mandatory: true, offsetDays: 0 },
  // Admin
  { title: 'Return employee ID card', description: 'Collect and deactivate physical ID / access badge.', category: 'Admin', assignedToRole: 'admin', priority: 'High', mandatory: true, offsetDays: 0 },
  { title: 'Return office keys & lockers', description: 'Collect desk, cabinet, or facility keys.', category: 'Admin', assignedToRole: 'admin', priority: 'Medium', mandatory: false, offsetDays: 0 },
  { title: 'Return operational equipment', description: 'Collect SIM cards, headsets, chargers, and peripherals.', category: 'Admin', assignedToRole: 'admin', priority: 'High', mandatory: true, offsetDays: 0 },
  // Finance
  { title: 'Pending expense reimbursements review', description: 'Verify and settle all approved or pending expense claims.', category: 'Finance', assignedToRole: 'finance', priority: 'High', mandatory: true, offsetDays: 0 },
  { title: 'Salary settlement & leave encashment review', description: 'Calculate prorated final pay, notice adjustments, and deductions.', category: 'Finance', assignedToRole: 'finance', priority: 'Urgent', mandatory: true, offsetDays: 1 },
  { title: 'Outstanding advances & recovery review', description: 'Verify zero outstanding salary advances or asset recovery charges.', category: 'Finance', assignedToRole: 'finance', priority: 'High', mandatory: true, offsetDays: 1 },
  { title: 'Final settlement approval', description: 'Mark full & final settlement processed and closed.', category: 'Finance', assignedToRole: 'finance', priority: 'Urgent', mandatory: true, offsetDays: 3 },
];

export function addDaysToIsoDate(baseIso: string, deltaDays: number): string {
  const parsed = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return baseIso;
  parsed.setUTCDate(parsed.getUTCDate() + deltaDays);
  return parsed.toISOString().slice(0, 10);
}

export function isLifecycleTaskOverdue(task: Pick<LifecycleTask, 'status' | 'deadline'>, todayIso: string): boolean {
  if (task.status === 'Completed') return false;
  if (!task.deadline) return false;
  return task.deadline < todayIso;
}

export function computeOnboardingProgress(
  tasks: LifecycleTask[],
  docs: EmployeeDocumentRequest[]
): number {
  const reqDocs = docs.filter((d) => d.required);
  const totalUnits = tasks.length + reqDocs.length;
  if (totalUnits === 0) return 100;
  const doneTasks = tasks.filter((t) => t.status === 'Completed').length;
  const doneDocs = reqDocs.filter((d) => d.status === 'Approved').length;
  return Math.round(((doneTasks + doneDocs) / totalUnits) * 100);
}

export function computeOffboardingProgress(tasks: LifecycleTask[]): number {
  if (tasks.length === 0) return 100;
  const done = tasks.filter((t) => t.status === 'Completed').length;
  return Math.round((done / tasks.length) * 100);
}

export interface OffboardingClearanceEvaluation {
  canMarkClearedNormally: boolean;
  mandatoryPendingTasks: LifecycleTask[];
  unreturnedAssetsCount: number;
  lostAssetsCount: number;
  exitInterviewPending: boolean;
  blockingReasons: string[];
}

export function evaluateOffboardingClearance(params: {
  record: OffboardingRecord;
  tasks: LifecycleTask[];
  unreturnedAssetsCount: number;
  lostAssetsCount: number;
}): OffboardingClearanceEvaluation {
  const mandatoryPendingTasks = params.tasks.filter(
    (t) => t.mandatory && t.status !== 'Completed'
  );
  const exitInterviewPending = !params.record.exitInterviewCompleted;
  const blockingReasons: string[] = [];

  if (mandatoryPendingTasks.length > 0) {
    blockingReasons.push(
      `${mandatoryPendingTasks.length} mandatory clearance task${mandatoryPendingTasks.length === 1 ? '' : 's'} pending`
    );
  }
  if (params.unreturnedAssetsCount > 0) {
    blockingReasons.push(
      `${params.unreturnedAssetsCount} assigned asset${params.unreturnedAssetsCount === 1 ? '' : 's'} not yet returned`
    );
  }
  if (params.lostAssetsCount > 0) {
    blockingReasons.push(
      `${params.lostAssetsCount} asset${params.lostAssetsCount === 1 ? '' : 's'} flagged as Lost`
    );
  }
  if (exitInterviewPending) {
    blockingReasons.push('Exit interview not yet marked completed');
  }

  return {
    canMarkClearedNormally: blockingReasons.length === 0,
    mandatoryPendingTasks,
    unreturnedAssetsCount: params.unreturnedAssetsCount,
    lostAssetsCount: params.lostAssetsCount,
    exitInterviewPending,
    blockingReasons,
  };
}
