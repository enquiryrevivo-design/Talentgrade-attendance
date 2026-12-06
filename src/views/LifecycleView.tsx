import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  Laptop,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserMinus,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import {
  AttachmentUploadField,
  MediaPreviewModal,
  UploadedAttachmentInfo,
} from '../components/ReceiptCaptureModal';
import {
  ASSET_CONDITIONS,
  AssetAssignment,
  AssetCondition,
  AssetStatus,
  CompanyAsset,
  CompanyId,
  DEFAULT_OFFBOARDING_CHECKLIST,
  DEFAULT_ONBOARDING_CHECKLIST,
  DEFAULT_ONBOARDING_DOCUMENTS,
  Employee,
  EMPLOYEE_DOCUMENT_TYPES,
  EmployeeDocumentRequest,
  EmployeeDocumentType,
  EmployeeStatus,
  evaluateOffboardingClearance,
  EXIT_TYPES,
  ExitType,
  ExpenseClaim,
  FINAL_SETTLEMENT_STATUSES,
  FinalSettlementStatus,
  isLifecycleTaskOverdue,
  LIFECYCLE_TASK_CATEGORIES,
  LIFECYCLE_TASK_PRIORITIES,
  LIFECYCLE_TASK_STATUSES,
  LifecycleAssigneeRole,
  LifecycleTask,
  LifecycleTaskCategory,
  LifecycleTaskPriority,
  LifecycleTaskStatus,
  normalizeCompanyId,
  OffboardingRecord,
  OnboardingRecord,
} from '../types/hr';
import { fetchAllEmployees, formatMoney, getDepartments, getTodayInTimezone } from '../lib/hrService';
import {
  assignAssetToEmployee,
  computeEmployeeAssetClearance,
  fetchAssetAssignments,
  fetchAssets,
  returnAssignedAsset,
} from '../lib/assetService';
import { fetchExpenses } from '../lib/expenseService';
import {
  addCustomLifecycleTask,
  completeOffboardingClearance,
  createOffboardingWorkflow,
  createOnboardingWorkflow,
  deleteLifecycleTask,
  fetchEmployeeDocuments,
  fetchLifecycleTasks,
  fetchOffboardingRecords,
  fetchOnboardingRecords,
  requestOnboardingDocument,
  reviewOnboardingDocument,
  syncLifecycleDeadlineNotifications,
  updateLifecycleTask,
  updateOffboardingMetadata,
  uploadOnboardingDocument,
} from '../lib/lifecycleService';

type LifecycleTab = 'my_hub' | 'onboarding' | 'offboarding' | 'tasks';

function priorityBadge(p: LifecycleTaskPriority): string {
  switch (p) {
    case 'Urgent':
      return 'bg-red-50 text-[#B5121B] border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900';
    case 'High':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';
    case 'Medium':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900';
    default:
      return 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700';
  }
}

export function LifecycleView() {
  const { employee, settings } = useAuth();
  const { showToast } = useToast();

  const canManageLifecycle = useMemo(() => {
    if (!employee) return false;
    return (
      employee.role === 'super_admin' ||
      (employee.role === 'team_leader' &&
        Boolean(settings?.teamLeaderPermissions?.canManageLifecycle))
    );
  }, [employee, settings?.teamLeaderPermissions?.canManageLifecycle]);

  const canManageAssets = useMemo(() => {
    if (!employee) return false;
    return (
      employee.role === 'super_admin' ||
      (employee.role === 'team_leader' &&
        Boolean(settings?.teamLeaderPermissions?.canManageAssets))
    );
  }, [employee, settings?.teamLeaderPermissions?.canManageAssets]);

  const [tab, setTab] = useState<LifecycleTab>('my_hub');
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [onboardings, setOnboardings] = useState<OnboardingRecord[]>([]);
  const [offboardings, setOffboardings] = useState<OffboardingRecord[]>([]);
  const [tasks, setTasks] = useState<LifecycleTask[]>([]);
  const [documents, setDocuments] = useState<EmployeeDocumentRequest[]>([]);
  const [assets, setAssets] = useState<CompanyAsset[]>([]);
  const [assignments, setAssignments] = useState<AssetAssignment[]>([]);
  const [expenses, setExpenses] = useState<ExpenseClaim[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [taskCategoryFilter, setTaskCategoryFilter] = useState('all');
  const [taskOverdueOnly, setTaskOverdueOnly] = useState(false);

  // Inspectors
  const [selectedOnboardingId, setSelectedOnboardingId] = useState<string | null>(null);
  const [selectedOffboardingId, setSelectedOffboardingId] = useState<string | null>(null);
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);

  // Start Onboarding Modal
  const [startObOpen, setStartObOpen] = useState(false);
  const [obEmpId, setObEmpId] = useState('');
  const [obJoiningDate, setObJoiningDate] = useState('');
  const [obDepartment, setObDepartment] = useState('');
  const [obDesignation, setObDesignation] = useState('');
  const [obManagerUid, setObManagerUid] = useState('');
  const [obHrUid, setObHrUid] = useState('');
  const [obNotes, setObNotes] = useState('');
  const [obSelectedChecklistIdx, setObSelectedChecklistIdx] = useState<number[]>(() =>
    DEFAULT_ONBOARDING_CHECKLIST.map((_, i) => i)
  );
  const [obSelectedDocIdx, setObSelectedDocIdx] = useState<number[]>(() =>
    DEFAULT_ONBOARDING_DOCUMENTS.map((_, i) => i)
  );
  const [savingOb, setSavingOb] = useState(false);

  // Initiate Offboarding Modal
  const [startOffOpen, setStartOffOpen] = useState(false);
  const [offEmpId, setOffEmpId] = useState('');
  const [offExitType, setOffExitType] = useState<ExitType>('Resignation');
  const [offInitDate, setOffInitDate] = useState('');
  const [offResigDate, setOffResigDate] = useState('');
  const [offLwd, setOffLwd] = useState('');
  const [offReason, setOffReason] = useState('');
  const [offHrUid, setOffHrUid] = useState('');
  const [offSelectedChecklistIdx, setOffSelectedChecklistIdx] = useState<number[]>(() =>
    DEFAULT_OFFBOARDING_CHECKLIST.map((_, i) => i)
  );
  const [savingOff, setSavingOff] = useState(false);

  // Document upload / review / request states
  const [uploadingDocTarget, setUploadingDocTarget] = useState<EmployeeDocumentRequest | null>(null);
  const [docUploadAttachment, setDocUploadAttachment] = useState<UploadedAttachmentInfo | null>(null);
  const [newDocType, setNewDocType] = useState<EmployeeDocumentType>('Other');
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocRequired, setNewDocRequired] = useState(true);
  const [rejectDocTarget, setRejectDocTarget] = useState<EmployeeDocumentRequest | null>(null);
  const [rejectDocComment, setRejectDocComment] = useState('');

  // Custom task inline state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCat, setNewTaskCat] = useState<LifecycleTaskCategory>('HR');
  const [newTaskRole, setNewTaskRole] = useState<LifecycleAssigneeRole>('hr');
  const [newTaskPriority, setNewTaskPriority] = useState<LifecycleTaskPriority>('Medium');
  const [newTaskDeadline, setNewTaskDeadline] = useState('');
  const [newTaskMandatory, setNewTaskMandatory] = useState(true);

  // Task comment edit modal
  const [editingTask, setEditingTask] = useState<LifecycleTask | null>(null);
  const [taskCommentDraft, setTaskCommentDraft] = useState('');
  const [taskStatusDraft, setTaskStatusDraft] = useState<LifecycleTaskStatus>('Pending');
  const [taskDeadlineDraft, setTaskDeadlineDraft] = useState('');
  const [taskAssigneeDraft, setTaskAssigneeDraft] = useState('');
  const [taskAttachmentDraft, setTaskAttachmentDraft] = useState<UploadedAttachmentInfo | null>(null);

  // Asset allocation / return inside inspector
  const [allocAssetId, setAllocAssetId] = useState('');
  const [allocCondition, setAllocCondition] = useState<AssetCondition>('New');
  const [allocRemarks, setAllocRemarks] = useState('');
  const [returnTargetAsg, setReturnTargetAsg] = useState<AssetAssignment | null>(null);
  const [returnCond, setReturnCond] = useState<AssetCondition>('Good');
  const [returnNextStatus, setReturnNextStatus] = useState<Exclude<AssetStatus, 'Assigned'>>('Available');
  const [returnRemarks, setReturnRemarks] = useState('');

  // Offboarding clearance / override modal
  const [clearanceModalRecord, setClearanceModalRecord] = useState<OffboardingRecord | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [updateDirStatus, setUpdateDirStatus] = useState<
    '' | Extract<EmployeeStatus, 'Resigned' | 'Terminated' | 'Inactive'>
  >('');
  const [processingClearance, setProcessingClearance] = useState(false);

  const todayIso = useMemo(
    () => getTodayInTimezone(employee?.timezone || 'Asia/Kolkata'),
    [employee?.timezone]
  );

  const loadData = useCallback(async () => {
    if (!employee) return;
    setLoading(true);
    try {
      const canViewEmps =
        employee.role === 'super_admin' ||
        canManageLifecycle ||
        Boolean(settings?.teamLeaderPermissions?.canViewAllEmployees);
      const canApproveExpenses = Boolean(settings?.teamLeaderPermissions?.canApproveExpenses);

      const [obList, offList, taskList, docList, empList, deptList, astList, asgList, expList] =
        await Promise.all([
          fetchOnboardingRecords(employee, canManageLifecycle),
          fetchOffboardingRecords(employee, canManageLifecycle),
          fetchLifecycleTasks(employee, canManageLifecycle),
          fetchEmployeeDocuments(employee, canManageLifecycle),
          employee.role === 'employee'
            ? Promise.resolve([employee])
            : fetchAllEmployees(employee, canViewEmps),
          getDepartments(),
          canManageLifecycle || canManageAssets
            ? fetchAssets(employee, canManageAssets || canManageLifecycle).catch(() => [])
            : Promise.resolve([] as CompanyAsset[]),
          fetchAssetAssignments(employee, canManageAssets || canManageLifecycle, canViewEmps).catch(
            () => [] as AssetAssignment[]
          ),
          canManageLifecycle || employee.role === 'super_admin' || canApproveExpenses
            ? fetchExpenses(employee, canApproveExpenses || canManageLifecycle).catch(() => [])
            : Promise.resolve([] as ExpenseClaim[]),
        ]);

      setOnboardings(obList);
      setOffboardings(offList);
      setTasks(taskList);
      setDocuments(docList);
      setEmployees(empList);
      setDepartments(deptList.map((d) => d.name));
      setAssets(astList);
      setAssignments(asgList);
      setExpenses(expList);

      void syncLifecycleDeadlineNotifications({
        actor: employee,
        tasks: taskList,
        offboardings: offList,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load lifecycle records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [employee, settings, canManageLifecycle, canManageAssets, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (canManageLifecycle && tab === 'my_hub') {
      // Keep My Hub available, default to Onboarding for admins only on initial mount if desired
    }
  }, [canManageLifecycle, tab]);

  const actorCompanyId = employee ? normalizeCompanyId(employee.companyId) : 'talentgrade';

  const selectedOnboarding = onboardings.find((o) => o.id === selectedOnboardingId) || null;
  const selectedOffboarding = offboardings.find((o) => o.id === selectedOffboardingId) || null;

  const myOnboarding = employee ? onboardings.find((o) => o.employeeUid === employee.uid) || null : null;
  const myOffboarding = employee ? offboardings.find((o) => o.employeeUid === employee.uid) || null : null;
  const myAssignedTasks = employee
    ? tasks.filter(
        (t) =>
          t.assignedToUid === employee.uid ||
          (t.assignedToRole === 'employee' && t.employeeUid === employee.uid)
      )
    : [];
  const myDocs = employee ? documents.filter((d) => d.employeeUid === employee.uid) : [];
  const myAssetsClearance = employee
    ? computeEmployeeAssetClearance(employee.id, assignments, assets)
    : computeEmployeeAssetClearance('', [], []);

  const overdueTasksCount = useMemo(
    () => tasks.filter((t) => isLifecycleTaskOverdue(t, todayIso)).length,
    [tasks, todayIso]
  );

  const eligibleEmployeesForAction = useMemo(() => {
    if (!employee) return [];
    return employees.filter((e) => {
      if (e.status !== 'Active') return false;
      if (employee.role !== 'super_admin' && normalizeCompanyId(e.companyId) !== actorCompanyId) {
        return false;
      }
      return true;
    });
  }, [employees, employee, actorCompanyId]);

  const coordinatorsList = useMemo(() => {
    return employees.filter(
      (e) =>
        e.status === 'Active' &&
        (e.role === 'super_admin' || e.role === 'team_leader')
    );
  }, [employees]);

  const openStartOnboardingModal = () => {
    if (!employee) return;
    const first = eligibleEmployeesForAction[0];
    setObEmpId(first?.id || '');
    setObJoiningDate(first?.joiningDate || todayIso);
    setObDepartment(first?.department || '');
    setObDesignation(first?.designation || '');
    setObManagerUid(first?.managerUid || '');
    setObHrUid(employee.uid);
    setObNotes('');
    setObSelectedChecklistIdx(DEFAULT_ONBOARDING_CHECKLIST.map((_, i) => i));
    setObSelectedDocIdx(DEFAULT_ONBOARDING_DOCUMENTS.map((_, i) => i));
    setStartObOpen(true);
  };

  const openInitiateOffboardingModal = () => {
    if (!employee) return;
    const first = eligibleEmployeesForAction[0];
    setOffEmpId(first?.id || '');
    setOffExitType('Resignation');
    setOffInitDate(todayIso);
    setOffResigDate(todayIso);
    setOffLwd(todayIso);
    setOffReason('');
    setOffHrUid(employee.uid);
    setOffSelectedChecklistIdx(DEFAULT_OFFBOARDING_CHECKLIST.map((_, i) => i));
    setStartOffOpen(true);
  };

  const handleStartOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    const target = employees.find((x) => x.id === obEmpId);
    if (!target) {
      showToast('Select an employee for onboarding.', 'error');
      return;
    }
    const hrCoord = employees.find((x) => x.uid === obHrUid) || employee;
    const mgr = employees.find((x) => x.uid === obManagerUid);
    setSavingOb(true);
    try {
      const created = await createOnboardingWorkflow({
        targetEmployee: target,
        joiningDate: obJoiningDate,
        department: obDepartment || target.department,
        designation: obDesignation || target.designation,
        managerUid: obManagerUid || target.managerUid,
        managerName: mgr?.fullName,
        hrCoordinatorUid: hrCoord.uid,
        hrCoordinatorName: hrCoord.fullName,
        notes: obNotes,
        checklistItems: obSelectedChecklistIdx.map((i) => DEFAULT_ONBOARDING_CHECKLIST[i]),
        documentItems: obSelectedDocIdx.map((i) => DEFAULT_ONBOARDING_DOCUMENTS[i]),
        allEmployees: employees,
        actor: employee,
        canManageLifecycle,
      });
      showToast(`Onboarding started for ${target.fullName}.`, 'success');
      setStartObOpen(false);
      await loadData();
      setSelectedOnboardingId(created.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create onboarding.', 'error');
    } finally {
      setSavingOb(false);
    }
  };

  const handleStartOffboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    const target = employees.find((x) => x.id === offEmpId);
    if (!target) {
      showToast('Select an employee for offboarding.', 'error');
      return;
    }
    const hrCoord = employees.find((x) => x.uid === offHrUid) || employee;
    const mgr = employees.find((x) => x.uid === target.managerUid);
    const activeAssetCount = computeEmployeeAssetClearance(target.id, assignments, assets)
      .currentlyAssigned.length;

    setSavingOff(true);
    try {
      const created = await createOffboardingWorkflow({
        targetEmployee: target,
        exitInitiationDate: offInitDate,
        resignationDate: offResigDate,
        lastWorkingDay: offLwd,
        exitReason: offReason,
        exitType: offExitType,
        hrCoordinatorUid: hrCoord.uid,
        hrCoordinatorName: hrCoord.fullName,
        managerUid: target.managerUid,
        managerName: mgr?.fullName,
        checklistItems: offSelectedChecklistIdx.map((i) => DEFAULT_OFFBOARDING_CHECKLIST[i]),
        activeAssetCount,
        allEmployees: employees,
        actor: employee,
        canManageLifecycle,
      });
      showToast(`Offboarding exit case initiated for ${target.fullName}.`, 'success');
      setStartOffOpen(false);
      await loadData();
      setSelectedOffboardingId(created.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not initiate offboarding.', 'error');
    } finally {
      setSavingOff(false);
    }
  };

  const handleQuickTaskStatus = async (task: LifecycleTask, nextStatus: LifecycleTaskStatus) => {
    if (!employee) return;
    try {
      await updateLifecycleTask({
        task,
        status: nextStatus,
        actor: employee,
        canManageLifecycle,
      });
      showToast(`Task "${task.title}" updated to ${nextStatus}.`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update task.', 'error');
    }
  };

  const openEditTaskModal = (t: LifecycleTask) => {
    setEditingTask(t);
    setTaskStatusDraft(t.status);
    setTaskCommentDraft(t.comments || '');
    setTaskDeadlineDraft(t.deadline);
    setTaskAssigneeDraft(t.assignedToUid || '');
    setTaskAttachmentDraft(
      t.attachmentAssetId
        ? {
            assetId: t.attachmentAssetId,
            fileName: t.attachmentFileName || 'Attachment',
            mimeType: 'application/octet-stream',
          }
        : null
    );
  };

  const handleSaveTaskModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask || !employee) return;
    const nextAssignee = employees.find((x) => x.uid === taskAssigneeDraft);
    try {
      await updateLifecycleTask({
        task: editingTask,
        status: taskStatusDraft,
        comments: taskCommentDraft,
        deadline: taskDeadlineDraft,
        assignedToUid: taskAssigneeDraft || undefined,
        assignedToName: nextAssignee?.fullName,
        attachmentAssetId: taskAttachmentDraft?.assetId || '',
        attachmentFileName: taskAttachmentDraft?.fileName || '',
        actor: employee,
        canManageLifecycle,
      });
      showToast('Task updated.', 'success');
      setEditingTask(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save task.', 'error');
    }
  };

  const handleAddCustomTask = async (
    workflowType: 'onboarding' | 'offboarding',
    record: OnboardingRecord | OffboardingRecord
  ) => {
    if (!employee) return;
    if (!newTaskTitle.trim() || !newTaskDeadline) {
      showToast('Provide task title and deadline.', 'error');
      return;
    }
    try {
      await addCustomLifecycleTask({
        workflowType,
        recordId: record.id,
        companyId: record.companyId,
        employeeId: record.employeeId,
        employeeUid: record.employeeUid,
        employeeName: record.employeeName,
        department: record.department,
        managerUid: record.managerUid,
        hrCoordinatorUid: record.hrCoordinatorUid,
        title: newTaskTitle,
        category: newTaskCat,
        mandatory: newTaskMandatory,
        assignedToRole: newTaskRole,
        assignedToUid:
          newTaskRole === 'employee'
            ? record.employeeUid
            : newTaskRole === 'manager'
            ? record.managerUid || record.hrCoordinatorUid
            : record.hrCoordinatorUid,
        assignedToName:
          newTaskRole === 'employee'
            ? record.employeeName
            : record.hrCoordinatorName,
        deadline: newTaskDeadline,
        priority: newTaskPriority,
        actor: employee,
        canManageLifecycle,
      });
      setNewTaskTitle('');
      showToast('Checklist task added.', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add task.', 'error');
    }
  };

  const handleSubmitUploadedDoc = async () => {
    if (!uploadingDocTarget || !docUploadAttachment?.assetId || !employee) return;
    try {
      await uploadOnboardingDocument({
        documentRequest: uploadingDocTarget,
        assetId: docUploadAttachment.assetId,
        fileName: docUploadAttachment.fileName,
        mimeType: docUploadAttachment.mimeType,
        actor: employee,
        canManageLifecycle,
      });
      showToast('Document uploaded and sent for HR verification.', 'success');
      setUploadingDocTarget(null);
      setDocUploadAttachment(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not attach document.', 'error');
    }
  };

  const handleApproveDoc = async (docReq: EmployeeDocumentRequest) => {
    if (!employee) return;
    try {
      await reviewOnboardingDocument({
        documentRequest: docReq,
        decision: 'Approved',
        comment: 'Verified by HR',
        actor: employee,
        canManageLifecycle,
      });
      showToast(`Approved "${docReq.title}".`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not approve document.', 'error');
    }
  };

  const handleRejectDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectDocTarget || !employee) return;
    try {
      await reviewOnboardingDocument({
        documentRequest: rejectDocTarget,
        decision: 'Rejected',
        comment: rejectDocComment,
        actor: employee,
        canManageLifecycle,
      });
      showToast(`Rejected "${rejectDocTarget.title}". Employee notified to re-upload.`, 'success');
      setRejectDocTarget(null);
      setRejectDocComment('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reject document.', 'error');
    }
  };

  const handleAllocateAssetInOnboarding = async (ob: OnboardingRecord) => {
    if (!employee) return;
    if (!allocAssetId) {
      showToast('Select an available asset to allocate.', 'error');
      return;
    }
    const targetEmp = employees.find((e) => e.id === ob.employeeId);
    if (!targetEmp) {
      showToast('Employee profile not found.', 'error');
      return;
    }
    try {
      await assignAssetToEmployee({
        assetId: allocAssetId,
        targetEmployee: targetEmp,
        actor: employee,
        canManageAssets,
        assignedDate: todayIso,
        conditionOnAssign: allocCondition,
        assignRemarks: allocRemarks || 'Allocated during onboarding',
      });
      showToast('Asset allocated successfully.', 'success');
      setAllocAssetId('');
      setAllocRemarks('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not allocate asset.', 'error');
    }
  };

  const handleProcessAssetReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTargetAsg || !employee) return;
    try {
      await returnAssignedAsset({
        assignmentId: returnTargetAsg.id,
        actor: employee,
        canManageAssets,
        returnDate: todayIso,
        returnCondition: returnCond,
        nextAssetStatus: returnNextStatus,
        returnRemarks: returnRemarks || 'Returned during offboarding clearance',
      });
      showToast(`Asset ${returnTargetAsg.assetTag} marked as returned.`, 'success');
      setReturnTargetAsg(null);
      setReturnRemarks('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not process asset return.', 'error');
    }
  };

  const handleCompleteClearance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clearanceModalRecord || !employee) return;
    const recTasks = tasks.filter((t) => t.recordId === clearanceModalRecord.id);
    setProcessingClearance(true);
    try {
      await completeOffboardingClearance({
        record: clearanceModalRecord,
        tasks: recTasks,
        assignments,
        assets,
        overrideReason,
        updateEmployeeStatusTo: updateDirStatus || undefined,
        actor: employee,
        canManageLifecycle,
      });
      showToast(`Exit clearance completed for ${clearanceModalRecord.employeeName}.`, 'success');
      setClearanceModalRecord(null);
      setOverrideReason('');
      setUpdateDirStatus('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not complete exit clearance.', 'error');
    } finally {
      setProcessingClearance(false);
    }
  };

  const filteredOnboardings = useMemo(() => {
    return onboardings.filter((o) => {
      if (companyFilter !== 'all' && o.companyId !== companyFilter) return false;
      if (deptFilter !== 'all' && o.department !== deptFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !o.employeeName.toLowerCase().includes(q) &&
          !o.employeeCode.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [onboardings, companyFilter, deptFilter, statusFilter, searchQuery]);

  const filteredOffboardings = useMemo(() => {
    return offboardings.filter((o) => {
      if (companyFilter !== 'all' && o.companyId !== companyFilter) return false;
      if (deptFilter !== 'all' && o.department !== deptFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !o.employeeName.toLowerCase().includes(q) &&
          !o.employeeCode.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [offboardings, companyFilter, deptFilter, statusFilter, searchQuery]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (companyFilter !== 'all' && t.companyId !== companyFilter) return false;
      if (deptFilter !== 'all' && t.department !== deptFilter) return false;
      if (taskCategoryFilter !== 'all' && t.category !== taskCategoryFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (taskOverdueOnly && !isLifecycleTaskOverdue(t, todayIso)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !t.title.toLowerCase().includes(q) &&
          !t.employeeName.toLowerCase().includes(q) &&
          !(t.assignedToName || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    tasks,
    companyFilter,
    deptFilter,
    taskCategoryFilter,
    statusFilter,
    taskOverdueOnly,
    todayIso,
    searchQuery,
  ]);

  const clearanceModalEval = useMemo(() => {
    if (!clearanceModalRecord) return null;
    const recTasks = tasks.filter((t) => t.recordId === clearanceModalRecord.id);
    const ac = computeEmployeeAssetClearance(clearanceModalRecord.employeeId, assignments, assets);
    return evaluateOffboardingClearance({
      record: clearanceModalRecord,
      tasks: recTasks,
      unreturnedAssetsCount: ac.currentlyAssigned.length,
      lostAssetsCount: ac.lostAssets.length,
    });
  }, [clearanceModalRecord, tasks, assignments, assets]);

  if (!employee) return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-semibold text-zinc-950 dark:text-zinc-100">
            Employee Onboarding &amp; Offboarding
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Structured checklists, confidential document verification, IT asset allocation, and exit clearance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canManageLifecycle && (
            <>
              <button
                type="button"
                onClick={openStartOnboardingModal}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-4 h-4" />
                Start Onboarding
              </button>
              <button
                type="button"
                onClick={openInitiateOffboardingModal}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <UserMinus className="w-4 h-4" />
                Initiate Exit
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab('my_hub')}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
            tab === 'my_hub'
              ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          My Onboarding &amp; Tasks ({myAssignedTasks.filter((t) => t.status !== 'Completed').length})
        </button>
        {canManageLifecycle && (
          <>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setTab('onboarding');
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                tab === 'onboarding'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Onboarding ({onboardings.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setTab('offboarding');
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                tab === 'offboarding'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <UserMinus className="w-3.5 h-3.5" />
              Offboarding &amp; Exit ({offboardings.length})
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setStatusFilter('all');
            setTab('tasks');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
            tab === 'tasks'
              ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
              : 'text-zinc-600 dark:text-zinc-400'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          All Tasks ({tasks.length})
          {overdueTasksCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-[#B5121B] text-white text-[10px] font-mono">
              {overdueTasksCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: EMPLOYEE / MANAGER MY HUB */}
      {tab === 'my_hub' && (
        <div className="space-y-6">
          {/* My Onboarding Progress */}
          {myOnboarding && (
            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-zinc-500 font-mono">
                    Joining Date: {myOnboarding.joiningDate} · Coordinator: {myOnboarding.hrCoordinatorName}
                  </div>
                  <h2 className="text-base font-display font-semibold mt-0.5">
                    Your Onboarding Progress ({myOnboarding.status})
                  </h2>
                </div>
                <div className="text-xl font-bold font-mono text-emerald-600">
                  {myOnboarding.completionPercentage}%
                </div>
              </div>
              <div className="h-2.5 rounded-md bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-500"
                  style={{ width: `${myOnboarding.completionPercentage}%` }}
                />
              </div>
            </section>
          )}

          {/* My Active Exit Record if any */}
          {myOffboarding && (
            <section className="bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-900 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-amber-700 dark:text-amber-300 font-semibold">
                    Active Exit &amp; Clearance ({myOffboarding.status})
                  </div>
                  <div className="text-xs text-zinc-500 font-mono mt-0.5">
                    Last Working Day: {myOffboarding.lastWorkingDay} · Settlement: {myOffboarding.finalSettlementStatus}
                  </div>
                </div>
                <div className="text-lg font-bold font-mono">
                  {myOffboarding.completionPercentage}%
                </div>
              </div>
              {myAssetsClearance.currentlyAssigned.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                  You currently have {myAssetsClearance.currentlyAssigned.length} assigned company asset(s) to return before clearance.
                </div>
              )}
            </section>
          )}

          {/* My Document Submissions */}
          {myDocs.length > 0 && (
            <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-display font-semibold">
                  Onboarding Document Checklist ({myDocs.filter((d) => d.status === 'Approved').length}/{myDocs.length} Approved)
                </h2>
                {myDocs.some((d) => d.required && (d.status === 'Requested' || d.status === 'Rejected')) && (
                  <span className="text-[11px] font-semibold text-[#B5121B]">Action Required</span>
                )}
              </div>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {myDocs.map((d) => (
                  <div
                    key={d.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-semibold flex items-center gap-2">
                        <span>{d.title}</span>
                        {d.required && <span className="text-[10px] text-[#B5121B] font-mono">Required</span>}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Type: {d.documentType}
                        {d.fileName ? ` · Uploaded: ${d.fileName}` : ''}
                      </div>
                      {d.reviewComment && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300 italic">
                          HR Note: {d.reviewComment}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                          d.status === 'Approved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : d.status === 'Rejected'
                            ? 'bg-red-50 text-[#B5121B] border-red-200 dark:bg-red-950/40 dark:text-red-300'
                            : d.status === 'Uploaded'
                            ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300'
                            : 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'
                        }`}
                      >
                        {d.status}
                      </span>
                      {d.assetId && (
                        <button
                          type="button"
                          onClick={() => setPreviewAssetId(d.assetId!)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                      )}
                      {d.status !== 'Approved' && (
                        <button
                          type="button"
                          onClick={() => {
                            setUploadingDocTarget(d);
                            setDocUploadAttachment(null);
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold"
                        >
                          {d.status === 'Rejected' ? 'Re-upload' : d.status === 'Uploaded' ? 'Replace' : 'Upload'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Tasks Assigned to Me */}
          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-display font-semibold">
              Lifecycle Tasks Assigned to You ({myAssignedTasks.length})
            </h2>
            {myAssignedTasks.length === 0 ? (
              <p className="text-xs text-zinc-500">No onboarding or exit tasks currently assigned to you.</p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {myAssignedTasks.map((t) => {
                  const overdue = isLifecycleTaskOverdue(t, todayIso);
                  return (
                    <div
                      key={t.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                            {t.title}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${priorityBadge(t.priority)}`}>
                            {t.priority}
                          </span>
                          {overdue && (
                            <span className="px-2 py-0.5 rounded-md bg-red-100 text-[#B5121B] text-[10px] font-bold">
                              Overdue
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono">
                          {t.workflowType === 'onboarding' ? 'Onboarding' : 'Offboarding'} · {t.employeeName} · Due {t.deadline}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTaskModal(t)}
                          className="min-h-[34px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
                        >
                          Details / Note
                        </button>
                        {t.status !== 'Completed' ? (
                          <button
                            type="button"
                            onClick={() => void handleQuickTaskStatus(t, 'Completed')}
                            className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Mark Complete
                          </button>
                        ) : (
                          <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                            Completed
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: ONBOARDING DASHBOARD */}
      {tab === 'onboarding' && canManageLifecycle && (
        <div className="space-y-5">
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Active Onboardings</div>
              <div className="text-2xl font-bold font-mono mt-1">
                {onboardings.filter((o) => o.status !== 'Completed').length}
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Upcoming Joiners</div>
              <div className="text-2xl font-bold font-mono text-sky-600 mt-1">
                {onboardings.filter((o) => o.joiningDate >= todayIso && o.status !== 'Completed').length}
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Overdue Tasks</div>
              <div className="text-2xl font-bold font-mono text-[#B5121B] mt-1">
                {
                  tasks.filter(
                    (t) => t.workflowType === 'onboarding' && isLifecycleTaskOverdue(t, todayIso)
                  ).length
                }
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Pending Documents</div>
              <div className="text-2xl font-bold font-mono text-amber-600 mt-1">
                {documents.filter((d) => d.status !== 'Approved').length}
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Completed</div>
              <div className="text-2xl font-bold font-mono text-emerald-600 mt-1">
                {onboardings.filter((o) => o.status === 'Completed').length}
              </div>
            </div>
          </div>

          {/* Filter bar */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employee name or code..."
                className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              />
            </div>
            {employee.role === 'super_admin' && (
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              >
                <option value="all">All Companies</option>
                <option value="talentgrade">TalentGrade</option>
                <option value="mygrade">MyGrade</option>
              </select>
            )}
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="Not Started">Not Started</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
              <option value="On Hold">On Hold</option>
            </select>
          </div>

          {/* Onboarding Records List */}
          <div className="space-y-3">
            {filteredOnboardings.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                No onboarding cases found. Click &quot;Start Onboarding&quot; to begin a new joiner workflow.
              </div>
            ) : (
              filteredOnboardings.map((ob) => {
                const obTasks = tasks.filter((t) => t.recordId === ob.id);
                const obDocs = documents.filter((d) => d.onboardingId === ob.id);
                const ac = computeEmployeeAssetClearance(ob.employeeId, assignments, assets);
                return (
                  <div
                    key={ob.id}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 tg-card-hover"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                          {ob.employeeName}
                        </span>
                        <span className="text-xs font-mono text-zinc-500">{ob.employeeCode}</span>
                        <span className="px-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-[11px]">
                          {ob.companyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                            ob.status === 'Completed'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300'
                          }`}
                        >
                          {ob.status}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500 font-mono flex flex-wrap gap-x-4 gap-y-1">
                        <span>{ob.department} · {ob.designation}</span>
                        <span>Joining: {ob.joiningDate}</span>
                        <span>
                          Tasks: {obTasks.filter((t) => t.status === 'Completed').length}/{obTasks.length}
                        </span>
                        <span>
                          Docs: {obDocs.filter((d) => d.status === 'Approved').length}/{obDocs.length}
                        </span>
                        <span>Assets: {ac.currentlyAssigned.length}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="w-28 space-y-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span>Progress</span>
                          <span className="font-bold">{ob.completionPercentage}%</span>
                        </div>
                        <div className="h-2 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600"
                            style={{ width: `${ob.completionPercentage}%` }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedOnboardingId(ob.id)}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold"
                      >
                        Manage Case
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: OFFBOARDING & EXIT DASHBOARD */}
      {tab === 'offboarding' && canManageLifecycle && (
        <div className="space-y-5">
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Active Exits</div>
              <div className="text-2xl font-bold font-mono mt-1">
                {offboardings.filter((o) => o.status !== 'Cleared' && o.status !== 'Cancelled').length}
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Pending Clearance Tasks</div>
              <div className="text-2xl font-bold font-mono text-amber-600 mt-1">
                {
                  tasks.filter(
                    (t) => t.workflowType === 'offboarding' && t.status !== 'Completed'
                  ).length
                }
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Assets Not Returned</div>
              <div className="text-2xl font-bold font-mono text-[#B5121B] mt-1">
                {offboardings
                  .filter((o) => o.status !== 'Cleared')
                  .reduce(
                    (sum, o) =>
                      sum +
                      computeEmployeeAssetClearance(o.employeeId, assignments, assets)
                        .currentlyAssigned.length,
                    0
                  )}
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Exit Interviews Pending</div>
              <div className="text-2xl font-bold font-mono mt-1">
                {offboardings.filter((o) => o.status !== 'Cleared' && !o.exitInterviewCompleted).length}
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Cleared Employees</div>
              <div className="text-2xl font-bold font-mono text-emerald-600 mt-1">
                {offboardings.filter((o) => o.status === 'Cleared').length}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search exiting employee..."
                className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              />
            </div>
            {employee.role === 'super_admin' && (
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              >
                <option value="all">All Companies</option>
                <option value="talentgrade">TalentGrade</option>
                <option value="mygrade">MyGrade</option>
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            >
              <option value="all">All Exit Statuses</option>
              <option value="Initiated">Initiated</option>
              <option value="Clearance In Progress">Clearance In Progress</option>
              <option value="Pending Final Settlement">Pending Final Settlement</option>
              <option value="Cleared">Cleared</option>
            </select>
          </div>

          {/* Offboarding Cases List */}
          <div className="space-y-3">
            {filteredOffboardings.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                No offboarding records found.
              </div>
            ) : (
              filteredOffboardings.map((ob) => {
                const obTasks = tasks.filter((t) => t.recordId === ob.id);
                const ac = computeEmployeeAssetClearance(ob.employeeId, assignments, assets);
                return (
                  <div
                    key={ob.id}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 tg-card-hover"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-zinc-950 dark:text-zinc-100">
                          {ob.employeeName}
                        </span>
                        <span className="text-xs font-mono text-zinc-500">{ob.employeeCode}</span>
                        <span className="px-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-[11px]">
                          {ob.exitType}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                            ob.status === 'Cleared'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}
                        >
                          {ob.status}
                        </span>
                      </div>
                      <div className="text-xs text-zinc-500 font-mono flex flex-wrap gap-x-4 gap-y-1">
                        <span>LWD: {ob.lastWorkingDay}</span>
                        <span>
                          Clearance Tasks: {obTasks.filter((t) => t.status === 'Completed').length}/{obTasks.length}
                        </span>
                        <span className={ac.currentlyAssigned.length > 0 ? 'text-[#B5121B] font-semibold' : ''}>
                          Unreturned Assets: {ac.currentlyAssigned.length}
                        </span>
                        <span>Settlement: {ob.finalSettlementStatus}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="w-28 space-y-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span>Clearance</span>
                          <span className="font-bold">{ob.completionPercentage}%</span>
                        </div>
                        <div className="h-2 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full bg-[#B5121B]"
                            style={{ width: `${ob.completionPercentage}%` }}
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedOffboardingId(ob.id)}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold"
                      >
                        Manage Exit
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ALL LIFECYCLE TASKS QUEUE */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search task, employee, assignee..."
                className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              />
            </div>
            <select
              value={taskCategoryFilter}
              onChange={(e) => setTaskCategoryFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            >
              <option value="all">All Categories</option>
              {LIFECYCLE_TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            >
              <option value="all">All Statuses</option>
              {LIFECYCLE_TASK_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer px-2">
              <input
                type="checkbox"
                checked={taskOverdueOnly}
                onChange={(e) => setTaskOverdueOnly(e.target.checked)}
                className="accent-[#B5121B]"
              />
              Overdue Only
            </label>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl divide-y divide-zinc-100 dark:divide-zinc-800">
            {filteredTasks.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">No tasks match current filters.</div>
            ) : (
              filteredTasks.map((t) => {
                const overdue = isLifecycleTaskOverdue(t, todayIso);
                return (
                  <div
                    key={t.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-[10px] font-mono uppercase">
                          {t.workflowType} · {t.category}
                        </span>
                        <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                          {t.title}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${priorityBadge(t.priority)}`}>
                          {t.priority}
                        </span>
                        {overdue && (
                          <span className="px-2 py-0.5 rounded-md bg-red-100 text-[#B5121B] text-[10px] font-bold">
                            Overdue
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 font-mono">
                        For: {t.employeeName} ({t.department}) · Owner: {t.assignedToName || t.assignedToRole} · Due: {t.deadline}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTaskModal(t)}
                        className="min-h-[34px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
                      >
                        Edit
                      </button>
                      {t.status !== 'Completed' ? (
                        <button
                          type="button"
                          onClick={() => void handleQuickTaskStatus(t, 'Completed')}
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          Complete
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                          Done
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ONBOARDING CASE INSPECTOR MODAL */}
      {selectedOnboarding && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-5xl bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden tg-modal-panel">
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-semibold">
                  Onboarding Case - {selectedOnboarding.employeeName} ({selectedOnboarding.employeeCode})
                </h3>
                <p className="text-xs text-zinc-500 font-mono">
                  {selectedOnboarding.department} · Joining {selectedOnboarding.joiningDate} · {selectedOnboarding.completionPercentage}% Complete
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOnboardingId(null)}
                className="p-1.5 rounded-lg text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-6 flex-1">
              {/* Checklist Tasks */}
              <section className="space-y-3">
                <h4 className="text-sm font-display font-semibold">
                  Checklist Tasks ({tasks.filter((t) => t.recordId === selectedOnboarding.id && t.status === 'Completed').length}/{tasks.filter((t) => t.recordId === selectedOnboarding.id).length})
                </h4>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                  {tasks
                    .filter((t) => t.recordId === selectedOnboarding.id)
                    .map((t) => (
                      <div key={t.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="space-y-0.5">
                          <div className="font-semibold flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 text-[10px] font-mono">
                              {t.category}
                            </span>
                            <span>{t.title}</span>
                            {isLifecycleTaskOverdue(t, todayIso) && (
                              <span className="text-[10px] text-[#B5121B] font-bold">OVERDUE</span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            Assigned: {t.assignedToName || t.assignedToRole} · Due: {t.deadline} · Status: {t.status}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditTaskModal(t)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs"
                          >
                            Edit
                          </button>
                          {t.status !== 'Completed' && (
                            <button
                              type="button"
                              onClick={() => void handleQuickTaskStatus(t, 'Completed')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                            >
                              Complete
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void deleteLifecycleTask({
                                task: t,
                                actor: employee,
                                canManageLifecycle,
                              }).then(loadData)
                            }
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-[#B5121B]"
                            title="Delete Task"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>

                {/* Add Custom Task */}
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 grid sm:grid-cols-6 gap-2 items-center">
                  <input
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Add custom task title..."
                    className="sm:col-span-2 min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  />
                  <select
                    value={newTaskCat}
                    onChange={(e) => setNewTaskCat(e.target.value as LifecycleTaskCategory)}
                    className="min-h-[36px] px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  >
                    {LIFECYCLE_TASK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    value={newTaskRole}
                    onChange={(e) => setNewTaskRole(e.target.value as LifecycleAssigneeRole)}
                    className="min-h-[36px] px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  >
                    <option value="hr">Assign HR</option>
                    <option value="it">Assign IT</option>
                    <option value="manager">Assign Manager</option>
                    <option value="admin">Assign Admin</option>
                    <option value="employee">Assign Employee</option>
                  </select>
                  <input
                    type="date"
                    value={newTaskDeadline}
                    onChange={(e) => setNewTaskDeadline(e.target.value)}
                    className="min-h-[36px] px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddCustomTask('onboarding', selectedOnboarding)}
                    className="min-h-[36px] px-3 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Task
                  </button>
                </div>
              </section>

              {/* Document Verification Panel */}
              <section className="space-y-3">
                <h4 className="text-sm font-display font-semibold">
                  Onboarding Document Collection &amp; Verification
                </h4>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                  {documents
                    .filter((d) => d.onboardingId === selectedOnboarding.id)
                    .map((d) => (
                      <div key={d.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold">
                            {d.title} ({d.documentType})
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            Status: {d.status}
                            {d.uploadedAtIso ? ` · Uploaded ${d.uploadedAtIso.slice(0, 10)}` : ''}
                            {d.reviewComment ? ` · Note: ${d.reviewComment}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {d.assetId && (
                            <button
                              type="button"
                              onClick={() => setPreviewAssetId(d.assetId!)}
                              className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Inspect
                            </button>
                          )}
                          {d.status !== 'Approved' && (
                            <button
                              type="button"
                              onClick={() => {
                                setUploadingDocTarget(d);
                                setDocUploadAttachment(null);
                              }}
                              className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700"
                            >
                              Upload
                            </button>
                          )}
                          {d.assetId && d.status !== 'Approved' && (
                            <button
                              type="button"
                              onClick={() => void handleApproveDoc(d)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
                            >
                              Approve
                            </button>
                          )}
                          {d.assetId && d.status !== 'Rejected' && (
                            <button
                              type="button"
                              onClick={() => {
                                setRejectDocTarget(d);
                                setRejectDocComment('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#B5121B] text-white font-semibold"
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                </div>

                {/* Request additional document */}
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-2 items-center">
                  <select
                    value={newDocType}
                    onChange={(e) => setNewDocType(e.target.value as EmployeeDocumentType)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  >
                    {EMPLOYEE_DOCUMENT_TYPES.map((dt) => (
                      <option key={dt} value={dt}>{dt}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newDocTitle}
                    onChange={(e) => setNewDocTitle(e.target.value)}
                    placeholder="Document request title..."
                    className="flex-1 min-w-[180px] min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  />
                  <label className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={newDocRequired}
                      onChange={(e) => setNewDocRequired(e.target.checked)}
                      className="accent-[#B5121B]"
                    />
                    Required
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      void requestOnboardingDocument({
                        onboarding: selectedOnboarding,
                        documentType: newDocType,
                        title: newDocTitle,
                        required: newDocRequired,
                        actor: employee,
                        canManageLifecycle,
                      })
                        .then(() => {
                          setNewDocTitle('');
                          showToast('Document request added.', 'success');
                          return loadData();
                        })
                        .catch((err) =>
                          showToast(err instanceof Error ? err.message : 'Error', 'error')
                        )
                    }
                    className="min-h-[36px] px-3 rounded-lg bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold"
                  >
                    Request Doc
                  </button>
                </div>
              </section>

              {/* Asset Allocation Integration */}
              <section className="space-y-3">
                <h4 className="text-sm font-display font-semibold flex items-center gap-2">
                  <Laptop className="w-4 h-4 text-[#B5121B]" />
                  Assigned Assets (Linked to Asset Management)
                </h4>
                {(() => {
                  const ac = computeEmployeeAssetClearance(
                    selectedOnboarding.employeeId,
                    assignments,
                    assets
                  );
                  const availableCompanyAssets = assets.filter(
                    (a) => a.status === 'Available' && a.companyId === selectedOnboarding.companyId
                  );
                  return (
                    <div className="space-y-3">
                      {ac.currentlyAssigned.length === 0 ? (
                        <p className="text-xs text-zinc-500">
                          No assets assigned to this joiner yet.
                        </p>
                      ) : (
                        <div className="grid sm:grid-cols-2 gap-2">
                          {ac.currentlyAssigned.map((a) => (
                            <div
                              key={a.id}
                              className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs flex items-center justify-between"
                            >
                              <div>
                                <div className="font-semibold">{a.assetName}</div>
                                <div className="text-[11px] text-zinc-500 font-mono">
                                  {a.assetTag} · {a.assetCategory} · {a.acknowledged ? 'Acknowledged' : 'Pending Receipt'}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {canManageAssets && availableCompanyAssets.length > 0 && (
                        <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-2 items-center">
                          <select
                            value={allocAssetId}
                            onChange={(e) => setAllocAssetId(e.target.value)}
                            className="flex-1 min-w-[200px] min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                          >
                            <option value="">Select available {selectedOnboarding.companyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'} asset...</option>
                            {availableCompanyAssets.map((ast) => (
                              <option key={ast.id} value={ast.id}>
                                {ast.assetTag} - {ast.name} ({ast.category})
                              </option>
                            ))}
                          </select>
                          <select
                            value={allocCondition}
                            onChange={(e) => setAllocCondition(e.target.value as AssetCondition)}
                            className="min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                          >
                            {ASSET_CONDITIONS.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleAllocateAssetInOnboarding(selectedOnboarding)}
                            className="min-h-[36px] px-3.5 rounded-lg bg-[#B5121B] text-white text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            Allocate Asset
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* OFFBOARDING CASE INSPECTOR MODAL */}
      {selectedOffboarding && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-5xl bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden tg-modal-panel">
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-semibold">
                  Offboarding Exit Case - {selectedOffboarding.employeeName} ({selectedOffboarding.employeeCode})
                </h3>
                <p className="text-xs text-zinc-500 font-mono">
                  {selectedOffboarding.exitType} · LWD {selectedOffboarding.lastWorkingDay} · Status: {selectedOffboarding.status}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selectedOffboarding.status !== 'Cleared' && (
                  <button
                    type="button"
                    onClick={() => {
                      setClearanceModalRecord(selectedOffboarding);
                      setOverrideReason('');
                      setUpdateDirStatus('');
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    Mark Exit Cleared
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedOffboardingId(null)}
                  className="p-1.5 rounded-lg text-zinc-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-6 flex-1">
              {/* Exit Interview & Final Settlement */}
              <section className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedOffboarding.exitInterviewCompleted}
                      onChange={(e) =>
                        void updateOffboardingMetadata({
                          record: selectedOffboarding,
                          exitInterviewCompleted: e.target.checked,
                          actor: employee,
                          canManageLifecycle,
                        }).then(loadData)
                      }
                      className="accent-[#B5121B]"
                    />
                    Exit Interview Completed
                  </label>
                  <textarea
                    rows={2}
                    defaultValue={selectedOffboarding.exitInterviewNotes || ''}
                    onBlur={(e) => {
                      if (e.target.value !== (selectedOffboarding.exitInterviewNotes || '')) {
                        void updateOffboardingMetadata({
                          record: selectedOffboarding,
                          exitInterviewNotes: e.target.value,
                          actor: employee,
                          canManageLifecycle,
                        }).then(loadData);
                      }
                    }}
                    placeholder="Record exit interview notes..."
                    className="w-full p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-500 mb-1">Final Settlement</label>
                      <select
                        value={selectedOffboarding.finalSettlementStatus}
                        onChange={(e) =>
                          void updateOffboardingMetadata({
                            record: selectedOffboarding,
                            finalSettlementStatus: e.target.value as FinalSettlementStatus,
                            actor: employee,
                            canManageLifecycle,
                          }).then(loadData)
                        }
                        className="w-full min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      >
                        {FINAL_SETTLEMENT_STATUSES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-500 mb-1">Last Working Day</label>
                      <input
                        type="date"
                        value={selectedOffboarding.lastWorkingDay}
                        onChange={(e) =>
                          void updateOffboardingMetadata({
                            record: selectedOffboarding,
                            lastWorkingDay: e.target.value,
                            actor: employee,
                            canManageLifecycle,
                          }).then(loadData)
                        }
                        className="w-full min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>
                  </div>
                  {(() => {
                    const openExpenses = expenses.filter(
                      (ex) =>
                        ex.employeeId === selectedOffboarding.employeeId &&
                        (ex.status === 'Pending' || ex.status === 'Approved')
                    );
                    return (
                      <div className="text-[11px] text-zinc-500 font-mono">
                        Open/Unpaid Expense Claims:{' '}
                        <span className={openExpenses.length > 0 ? 'text-amber-600 font-bold' : 'text-emerald-600'}>
                          {openExpenses.length}
                          {openExpenses.length > 0
                            ? ` (${formatMoney(
                                openExpenses.reduce((s, x) => s + x.amount, 0),
                                openExpenses[0].currency
                              )})`
                            : ' (Clear)'}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </section>

              {/* Exit Asset Recovery Integration */}
              <section className="space-y-3">
                <h4 className="text-sm font-display font-semibold flex items-center gap-2">
                  <Laptop className="w-4 h-4 text-[#B5121B]" />
                  Assigned Assets Return &amp; Clearance
                </h4>
                {(() => {
                  const ac = computeEmployeeAssetClearance(
                    selectedOffboarding.employeeId,
                    assignments,
                    assets
                  );
                  return (
                    <div className="space-y-2">
                      <div className="text-xs font-mono">
                        Asset Clearance Status:{' '}
                        <span
                          className={
                            ac.currentlyAssigned.length > 0 || ac.lostAssets.length > 0
                              ? 'text-[#B5121B] font-bold'
                              : 'text-emerald-600 font-bold'
                          }
                        >
                          {ac.clearanceStatus}
                        </span>
                      </div>
                      {ac.currentlyAssigned.map((asg) => (
                        <div
                          key={asg.id}
                          className="p-3 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/40 dark:bg-red-950/15 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-semibold">
                              {asg.assetTag} - {asg.assetName} ({asg.assetCategory})
                            </div>
                            <div className="text-[11px] text-zinc-500 font-mono">
                              Assigned {asg.assignedDate} · Condition: {asg.conditionOnAssign}
                            </div>
                          </div>
                          {canManageAssets ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReturnTargetAsg(asg);
                                setReturnCond('Good');
                                setReturnNextStatus('Available');
                                setReturnRemarks('');
                              }}
                              className="min-h-[34px] px-3 rounded-lg bg-[#B5121B] text-white text-xs font-semibold"
                            >
                              Process Return
                            </button>
                          ) : (
                            <span className="text-[11px] text-zinc-500">Requires Asset Manager permission</span>
                          )}
                        </div>
                      ))}
                      {ac.currentlyAssigned.length === 0 && ac.lostAssets.length === 0 && (
                        <p className="text-xs text-emerald-600">
                          All assigned assets returned or zero assets pending.
                        </p>
                      )}
                    </div>
                  );
                })()}
              </section>

              {/* Exit Clearance Checklist */}
              <section className="space-y-3">
                <h4 className="text-sm font-display font-semibold">Exit Clearance Checklist</h4>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                  {tasks
                    .filter((t) => t.recordId === selectedOffboarding.id)
                    .map((t) => (
                      <div key={t.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 text-[10px] font-mono">
                              {t.category}
                            </span>
                            <span>{t.title}</span>
                            {t.mandatory && (
                              <span className="text-[10px] text-[#B5121B] font-mono">Mandatory</span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            Assigned: {t.assignedToName || t.assignedToRole} · Due: {t.deadline} · Status: {t.status}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditTaskModal(t)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs"
                          >
                            Edit
                          </button>
                          {t.status !== 'Completed' && (
                            <button
                              type="button"
                              onClick={() => void handleQuickTaskStatus(t, 'Completed')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                            >
                              Complete
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* START ONBOARDING MODAL */}
      {startObOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <form
            onSubmit={handleStartOnboardingSubmit}
            className="w-full max-w-3xl bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden tg-modal-panel"
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-base font-display font-semibold">Start Employee Onboarding</h3>
              <button type="button" onClick={() => setStartObOpen(false)} className="p-1 text-zinc-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Employee *</label>
                  <select
                    value={obEmpId}
                    onChange={(e) => {
                      const emp = employees.find((x) => x.id === e.target.value);
                      setObEmpId(e.target.value);
                      if (emp) {
                        setObJoiningDate(emp.joiningDate || todayIso);
                        setObDepartment(emp.department);
                        setObDesignation(emp.designation);
                        setObManagerUid(emp.managerUid || '');
                      }
                    }}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  >
                    {eligibleEmployeesForAction.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.employeeCode} - {emp.companyId === 'mygrade' ? 'MyGrade' : 'TalentGrade'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Joining Date *</label>
                  <input
                    type="date"
                    value={obJoiningDate}
                    onChange={(e) => setObJoiningDate(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">HR Coordinator *</label>
                  <select
                    value={obHrUid}
                    onChange={(e) => setObHrUid(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  >
                    {coordinatorsList.map((c) => (
                      <option key={c.uid} value={c.uid}>{c.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Reporting Manager</label>
                  <select
                    value={obManagerUid}
                    onChange={(e) => setObManagerUid(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  >
                    <option value="">None / HR Coordinator</option>
                    {coordinatorsList.map((c) => (
                      <option key={c.uid} value={c.uid}>{c.fullName}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold">
                  Onboarding Checklist Tasks ({obSelectedChecklistIdx.length}/{DEFAULT_ONBOARDING_CHECKLIST.length} selected)
                </div>
                <div className="max-h-40 overflow-y-auto grid sm:grid-cols-2 gap-1.5 border border-zinc-200 dark:border-zinc-800 rounded-xl p-2.5">
                  {DEFAULT_ONBOARDING_CHECKLIST.map((item, idx) => {
                    const checked = obSelectedChecklistIdx.includes(idx);
                    return (
                      <label key={idx} className="flex items-center gap-2 p-1.5 rounded hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setObSelectedChecklistIdx((prev) =>
                              checked ? prev.filter((x) => x !== idx) : [...prev, idx]
                            )
                          }
                          className="accent-[#B5121B]"
                        />
                        <span className="truncate">
                          <span className="font-mono text-[10px] text-zinc-500">[{item.category}]</span> {item.title}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold">
                  Requested Onboarding Documents ({obSelectedDocIdx.length}/{DEFAULT_ONBOARDING_DOCUMENTS.length} selected)
                </div>
                <div className="grid sm:grid-cols-2 gap-1.5 border border-zinc-200 dark:border-zinc-800 rounded-xl p-2.5">
                  {DEFAULT_ONBOARDING_DOCUMENTS.map((d, idx) => {
                    const checked = obSelectedDocIdx.includes(idx);
                    return (
                      <label key={idx} className="flex items-center gap-2 p-1.5 rounded hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setObSelectedDocIdx((prev) =>
                              checked ? prev.filter((x) => x !== idx) : [...prev, idx]
                            )
                          }
                          className="accent-[#B5121B]"
                        />
                        <span className="truncate">{d.title}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 flex justify-end gap-2">
              <button type="button" onClick={() => setStartObOpen(false)} className="px-4 py-2 rounded-xl border text-xs">
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingOb}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
              >
                {savingOb ? 'Creating...' : 'Create Onboarding'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INITIATE OFFBOARDING MODAL */}
      {startOffOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <form
            onSubmit={handleStartOffboardingSubmit}
            className="w-full max-w-3xl bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden tg-modal-panel"
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-base font-display font-semibold">Initiate Offboarding / Exit</h3>
              <button type="button" onClick={() => setStartOffOpen(false)} className="p-1 text-zinc-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Employee *</label>
                  <select
                    value={offEmpId}
                    onChange={(e) => setOffEmpId(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  >
                    {eligibleEmployeesForAction.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.employeeCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Exit Type *</label>
                  <select
                    value={offExitType}
                    onChange={(e) => setOffExitType(e.target.value as ExitType)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  >
                    {EXIT_TYPES.map((et) => (
                      <option key={et} value={et}>{et}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Resignation / Notice Date</label>
                  <input
                    type="date"
                    value={offResigDate}
                    onChange={(e) => setOffResigDate(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Last Working Day *</label>
                  <input
                    type="date"
                    value={offLwd}
                    onChange={(e) => setOffLwd(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">HR Coordinator *</label>
                  <select
                    value={offHrUid}
                    onChange={(e) => setOffHrUid(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  >
                    {coordinatorsList.map((c) => (
                      <option key={c.uid} value={c.uid}>{c.fullName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Exit Reason *</label>
                  <input
                    type="text"
                    value={offReason}
                    onChange={(e) => setOffReason(e.target.value)}
                    placeholder="Reason for exit..."
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold">
                  Exit Clearance Checklist ({offSelectedChecklistIdx.length}/{DEFAULT_OFFBOARDING_CHECKLIST.length})
                </div>
                <div className="max-h-40 overflow-y-auto grid sm:grid-cols-2 gap-1.5 border border-zinc-200 dark:border-zinc-800 rounded-xl p-2.5">
                  {DEFAULT_OFFBOARDING_CHECKLIST.map((item, idx) => {
                    const checked = offSelectedChecklistIdx.includes(idx);
                    return (
                      <label key={idx} className="flex items-center gap-2 p-1.5 rounded hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setOffSelectedChecklistIdx((prev) =>
                              checked ? prev.filter((x) => x !== idx) : [...prev, idx]
                            )
                          }
                          className="accent-[#B5121B]"
                        />
                        <span className="truncate">
                          <span className="font-mono text-[10px] text-zinc-500">[{item.category}]</span> {item.title}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 flex justify-end gap-2">
              <button type="button" onClick={() => setStartOffOpen(false)} className="px-4 py-2 rounded-xl border text-xs">
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingOff}
                className="px-5 py-2 rounded-xl bg-[#B5121B] text-white text-xs font-semibold disabled:opacity-50"
              >
                {savingOff ? 'Initiating...' : 'Initiate Offboarding'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* UPLOAD DOCUMENT MODAL */}
      {uploadingDocTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 tg-modal-panel">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-semibold">
                Upload - {uploadingDocTarget.title}
              </h3>
              <button type="button" onClick={() => setUploadingDocTarget(null)} className="p-1 text-zinc-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <AttachmentUploadField
              ownerUid={uploadingDocTarget.employeeUid || employee.uid}
              companyId={uploadingDocTarget.companyId}
              assetType="onboarding_document"
              allowPdf
              label={uploadingDocTarget.documentType}
              value={docUploadAttachment}
              onChange={setDocUploadAttachment}
              onError={(msg) => showToast(msg, 'error')}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUploadingDocTarget(null)}
                className="px-4 py-2 rounded-xl border text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!docUploadAttachment?.assetId}
                onClick={() => void handleSubmitUploadedDoc()}
                className="px-4 py-2 rounded-xl bg-[#B5121B] text-white text-xs font-semibold disabled:opacity-40"
              >
                Save Uploaded Document
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECT DOCUMENT MODAL */}
      {rejectDocTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <form
            onSubmit={handleRejectDocSubmit}
            className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 tg-modal-panel"
          >
            <h3 className="text-sm font-display font-semibold">
              Reject Document - {rejectDocTarget.title}
            </h3>
            <textarea
              rows={3}
              required
              value={rejectDocComment}
              onChange={(e) => setRejectDocComment(e.target.value)}
              placeholder="Explain why the document is rejected so the employee can re-upload..."
              className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectDocTarget(null)} className="px-4 py-2 rounded-xl border text-xs">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#B5121B] text-white text-xs font-semibold">
                Reject &amp; Notify
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TASK EDIT MODAL */}
      {editingTask && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <form
            onSubmit={handleSaveTaskModal}
            className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 tg-modal-panel text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-semibold">{editingTask.title}</h3>
              <button type="button" onClick={() => setEditingTask(null)} className="p-1 text-zinc-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Status</label>
                <select
                  value={taskStatusDraft}
                  onChange={(e) => setTaskStatusDraft(e.target.value as LifecycleTaskStatus)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                >
                  {LIFECYCLE_TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              {canManageLifecycle && (
                <div>
                  <label className="block font-medium mb-1">Deadline</label>
                  <input
                    type="date"
                    value={taskDeadlineDraft}
                    onChange={(e) => setTaskDeadlineDraft(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  />
                </div>
              )}
            </div>
            {canManageLifecycle && (
              <div>
                <label className="block font-medium mb-1">Assigned Owner</label>
                <select
                  value={taskAssigneeDraft}
                  onChange={(e) => setTaskAssigneeDraft(e.target.value)}
                  className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                >
                  <option value="">Unassigned / Role Queue</option>
                  {employees
                    .filter((x) => x.companyId === editingTask.companyId || employee.role === 'super_admin')
                    .map((x) => (
                      <option key={x.uid || x.id} value={x.uid}>
                        {x.fullName} ({x.department})
                      </option>
                    ))}
                </select>
              </div>
            )}
            <div>
              <label className="block font-medium mb-1">Comments / Notes</label>
              <textarea
                rows={3}
                value={taskCommentDraft}
                onChange={(e) => setTaskCommentDraft(e.target.value)}
                className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
              />
            </div>
            <AttachmentUploadField
              ownerUid={employee.uid}
              companyId={editingTask.companyId}
              assetType="lifecycle_attachment"
              allowPdf
              label="Optional Task Attachment"
              value={taskAttachmentDraft}
              onChange={setTaskAttachmentDraft}
              onError={(msg) => showToast(msg, 'error')}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingTask(null)} className="px-4 py-2 rounded-xl border">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#B5121B] text-white font-semibold">
                Save Task
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ASSET RETURN MODAL INSIDE OFFBOARDING */}
      {returnTargetAsg && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <form
            onSubmit={handleProcessAssetReturn}
            className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 tg-modal-panel text-xs"
          >
            <h3 className="text-sm font-display font-semibold">
              Return Asset - {returnTargetAsg.assetTag} ({returnTargetAsg.assetName})
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Return Condition</label>
                <select
                  value={returnCond}
                  onChange={(e) => setReturnCond(e.target.value as AssetCondition)}
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                >
                  {ASSET_CONDITIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Next Asset Status</label>
                <select
                  value={returnNextStatus}
                  onChange={(e) =>
                    setReturnNextStatus(e.target.value as Exclude<AssetStatus, 'Assigned'>)
                  }
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                >
                  <option value="Available">Available</option>
                  <option value="Under repair">Under repair</option>
                  <option value="Lost">Lost</option>
                  <option value="Retired">Retired</option>
                </select>
              </div>
            </div>
            <textarea
              rows={2}
              value={returnRemarks}
              onChange={(e) => setReturnRemarks(e.target.value)}
              placeholder="Return inspection remarks..."
              className="w-full p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReturnTargetAsg(null)} className="px-4 py-2 rounded-xl border">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#B5121B] text-white font-semibold">
                Confirm Return
              </button>
            </div>
          </form>
        </div>
      )}

      {/* OFFBOARDING CLEARANCE / OVERRIDE MODAL */}
      {clearanceModalRecord && clearanceModalEval && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <form
            onSubmit={handleCompleteClearance}
            className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 tg-modal-panel text-xs"
          >
            <h3 className="text-base font-display font-semibold">
              Exit Clearance Check - {clearanceModalRecord.employeeName}
            </h3>

            {clearanceModalEval.canMarkClearedNormally ? (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">All Exit Requirements Satisfied</div>
                  <p className="text-[11px] mt-0.5">
                    Mandatory tasks, asset returns, and exit interview are complete.
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-[#B5121B] dark:text-red-300 space-y-2">
                <div className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  Clearance Blockers Detected
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {clearanceModalEval.blockingReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
                <div>
                  <label className="block font-semibold mt-2 mb-1">
                    Authorized HR Override Reason (required to override blockers) *
                  </label>
                  <textarea
                    rows={2}
                    required
                    minLength={5}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Explain why clearance is being overridden (recorded in Audit Log)..."
                    className="w-full p-2.5 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>
            )}

            {employee.role === 'super_admin' && (
              <div>
                <label className="block font-medium mb-1">
                  Optionally Update Directory Account Status
                </label>
                <select
                  value={updateDirStatus}
                  onChange={(e) =>
                    setUpdateDirStatus(
                      e.target.value as
                        | ''
                        | Extract<EmployeeStatus, 'Resigned' | 'Terminated' | 'Inactive'>
                    )
                  }
                  className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                >
                  <option value="">Keep Current Status</option>
                  <option value="Resigned">Mark Employee Resigned</option>
                  <option value="Terminated">Mark Employee Terminated</option>
                  <option value="Inactive">Mark Employee Inactive</option>
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearanceModalRecord(null)}
                className="px-4 py-2 rounded-xl border"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={processingClearance}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold disabled:opacity-50"
              >
                {processingClearance
                  ? 'Finalizing...'
                  : clearanceModalEval.canMarkClearedNormally
                  ? 'Mark Cleared'
                  : 'Confirm Override & Clear'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MEDIA PREVIEW MODAL */}
      <MediaPreviewModal
        assetId={previewAssetId}
        title="Document / Attachment Preview"
        onClose={() => setPreviewAssetId(null)}
      />
    </div>
  );
}
