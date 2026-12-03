import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  MessageSquareWarning,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  TrendingUp,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { CompanyBadge } from '../components/CompanyBadge';
import { SalaryHistoryPanel } from '../components/SalaryHistoryPanel';
import {
  assertCurrencyAllowedForCompany,
  canActorApproveStage,
  CompanyId,
  computeIncrementMetrics,
  Department,
  Employee,
  EmployeeSalary,
  MediaAsset,
  normalizeCompanyId,
  normalizePromotionWorkflowConfig,
  PromotionRevisionRequest,
  PromotionRevisionStatus,
  PromotionRevisionType,
  SalaryHistoryRecord,
  sumSalaryFixedEarnings,
  WORKFLOW_STAGE_LABELS,
} from '../types/hr';
import {
  exportToCsv,
  fetchAllEmployees,
  fetchAllSalaries,
  fetchMediaAsset,
  formatMoney,
  getDepartments,
  getTodayInTimezone,
  uploadMediaAsset,
} from '../lib/hrService';
import {
  activateDueSalaryRevisions,
  cancelPromotionDraftOrRequest,
  createPromotionRevisionRequest,
  fetchAllSalaryHistory,
  fetchPromotionRequests,
  reviewPromotionRevisionRequest,
  updatePromotionRevisionRequest,
} from '../lib/promotionService';

function statusBadgeClass(status: PromotionRevisionStatus): string {
  switch (status) {
    case 'Activated':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'Scheduled':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300';
    case 'Approved':
      return 'bg-teal-100 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300';
    case 'ModificationRequested':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300';
    case 'Rejected':
    case 'Cancelled':
      return 'bg-red-100 text-[#B5121B] dark:bg-red-950/50 dark:text-red-300';
    case 'Draft':
      return 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';
    default:
      return 'bg-red-50 text-[#B5121B] dark:bg-red-950/30 dark:text-red-300';
  }
}

export function PromotionsView() {
  const { employee, settings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [syncingDue, setSyncingDue] = useState(false);
  const [viewTab, setViewTab] = useState<'requests' | 'history'>('requests');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [salaries, setSalaries] = useState<EmployeeSalary[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [requests, setRequests] = useState<PromotionRevisionRequest[]>([]);
  const [salaryHistory, setSalaryHistory] = useState<SalaryHistoryRecord[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState<'all' | CompanyId>('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | PromotionRevisionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PromotionRevisionStatus>('all');
  const [effectiveMonthFilter, setEffectiveMonthFilter] = useState('');

  // Create / Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<PromotionRevisionRequest | null>(null);
  const [reqType, setReqType] = useState<PromotionRevisionType>('promotion');
  const [targetEmpId, setTargetEmpId] = useState('');
  const [proposedDept, setProposedDept] = useState('');
  const [proposedDesig, setProposedDesig] = useState('');
  const [newManagerUid, setNewManagerUid] = useState('');
  const [currency, setCurrency] = useState<'INR' | 'AED'>('INR');
  const [currentSalaryInput, setCurrentSalaryInput] = useState<number>(0);
  const [proposedSalaryInput, setProposedSalaryInput] = useState<number>(0);
  const [reason, setReason] = useState('');
  const [perfJustification, setPerfJustification] = useState('');
  const [remarks, setRemarks] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [uploadedAssets, setUploadedAssets] = useState<Array<{ id: string; name: string }>>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Detail / Review Modal
  const [detailRequest, setDetailRequest] = useState<PromotionRevisionRequest | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);

  // Cancel confirmation modal (React dialog)
  const [cancelTarget, setCancelTarget] = useState<PromotionRevisionRequest | null>(null);

  const isSuperAdmin = employee?.role === 'super_admin';
  const canManagePromotions =
    isSuperAdmin ||
    (employee?.role === 'team_leader' &&
      Boolean(settings?.teamLeaderPermissions?.canManagePromotions));
  const canViewSalary =
    isSuperAdmin ||
    canManagePromotions ||
    (employee?.role === 'team_leader' && Boolean(settings?.teamLeaderPermissions?.canViewSalary));

  const todayIso = useMemo(
    () => getTodayInTimezone(employee?.timezone || 'Asia/Kolkata'),
    [employee?.timezone]
  );
  const currentMonthPrefix = todayIso.slice(0, 7);

  const loadData = useCallback(async () => {
    if (!employee || employee.role === 'employee') return;
    setLoading(true);
    try {
      const canSeeAllEmps =
        isSuperAdmin ||
        canManagePromotions ||
        Boolean(settings?.teamLeaderPermissions?.canViewAllEmployees);
      const [empList, deptList, salList] = await Promise.all([
        fetchAllEmployees(employee, canSeeAllEmps),
        getDepartments(),
        canViewSalary ? fetchAllSalaries().catch(() => []) : Promise.resolve([]),
      ]);

      // Auto-activate any approved/scheduled revisions whose effective date has arrived
      if (canManagePromotions) {
        await activateDueSalaryRevisions({ actor: employee, settings }).catch(() => 0);
      }

      const [reqList, histList] = await Promise.all([
        fetchPromotionRequests(employee, settings),
        fetchAllSalaryHistory(employee, settings).catch(() => []),
      ]);

      setEmployees(empList);
      setDepartments(deptList);
      setSalaries(salList);
      setRequests(reqList);
      setSalaryHistory(histList);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to load promotions data', 'error');
    } finally {
      setLoading(false);
    }
  }, [employee, settings, isSuperAdmin, canManagePromotions, canViewSalary, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const scopedEmployees = useMemo(() => {
    if (!employee) return [];
    const active = employees.filter((e) => e.status === 'Active');
    if (isSuperAdmin) return active;
    const callerCompany = normalizeCompanyId(employee.companyId);
    return active.filter((e) => normalizeCompanyId(e.companyId) === callerCompany);
  }, [employees, employee, isSuperAdmin]);

  const salaryByEmpId = useMemo(() => {
    const map = new Map<string, EmployeeSalary>();
    for (const s of salaries) {
      map.set(s.employeeId, s);
    }
    return map;
  }, [salaries]);

  const empByUid = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const e of employees) {
      if (e.uid) map.set(e.uid, e);
    }
    return map;
  }, [employees]);

  const selectedTargetEmp = useMemo(
    () => scopedEmployees.find((e) => e.id === targetEmpId) || null,
    [scopedEmployees, targetEmpId]
  );

  // Sync defaults when choosing employee in Create modal
  const handleTargetEmployeeChange = (empId: string) => {
    setTargetEmpId(empId);
    const emp = scopedEmployees.find((e) => e.id === empId);
    if (!emp) return;
    const cid = normalizeCompanyId(emp.companyId);
    const sal = salaryByEmpId.get(emp.id);
    const curBasis = sal
      ? sumSalaryFixedEarnings(sal.basicSalary, sal.hra, sal.otherEarnings)
      : 0;
    const safeCur = assertCurrencyAllowedForCompany(cid, sal?.currency || emp.currency || 'INR');
    setCurrency(safeCur);
    setCurrentSalaryInput(curBasis);
    setProposedSalaryInput(curBasis);
    setProposedDept(emp.department);
    setProposedDesig(emp.designation);
    setNewManagerUid(emp.managerUid || '');
  };

  const openCreateModal = (type: PromotionRevisionType) => {
    setEditingRequest(null);
    setReqType(type);
    const first = scopedEmployees[0];
    setReason('');
    setPerfJustification('');
    setRemarks('');
    setEffectiveDate(todayIso);
    setUploadedAssets([]);
    if (first) {
      handleTargetEmployeeChange(first.id);
    } else {
      setTargetEmpId('');
      setCurrentSalaryInput(0);
      setProposedSalaryInput(0);
    }
    setFormOpen(true);
  };

  const openEditModal = (req: PromotionRevisionRequest) => {
    setEditingRequest(req);
    setReqType(req.requestType);
    setTargetEmpId(req.employeeId);
    setProposedDept(req.proposedDepartment || req.currentDepartment);
    setProposedDesig(req.proposedDesignation || req.currentDesignation);
    setNewManagerUid(req.newManagerUid || '');
    setCurrency(req.currency);
    setCurrentSalaryInput(req.currentSalary);
    setProposedSalaryInput(req.proposedSalary);
    setReason(req.reason);
    setPerfJustification(req.performanceJustification || '');
    setRemarks(req.remarks || '');
    setEffectiveDate(req.effectiveDate);
    const assets: Array<{ id: string; name: string }> = (req.supportingAssetIds || []).map(
      (id, idx) => ({
        id,
        name: req.supportingFileNames?.[idx] || `Document_${idx + 1}`,
      })
    );
    setUploadedAssets(assets);
    setFormOpen(true);
  };

  const handleUploadSupportingDoc = async (file: File) => {
    if (!employee) return;
    if (file.size > 500 * 1024) {
      showToast('Supporting document must be under 500 KB.', 'error');
      return;
    }
    setUploadingDoc(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result);
        const targetCompany = selectedTargetEmp
          ? normalizeCompanyId(selectedTargetEmp.companyId)
          : normalizeCompanyId(employee.companyId);
        const assetId = await uploadMediaAsset({
          ownerUid: employee.uid,
          companyId: targetCompany,
          assetType: 'promotion_document',
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataUrl,
        });
        setUploadedAssets((prev) => [...prev.slice(0, 4), { id: assetId, name: file.name }]);
        showToast(`${file.name} uploaded.`, 'success');
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Document upload failed', 'error');
      } finally {
        setUploadingDoc(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const liveMetrics = useMemo(
    () => computeIncrementMetrics(currentSalaryInput, proposedSalaryInput),
    [currentSalaryInput, proposedSalaryInput]
  );

  const handleFormSubmit = async (submitImmediately: boolean) => {
    if (!employee) return;
    if (!selectedTargetEmp && !editingRequest) {
      showToast('Please select an employee.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const target = selectedTargetEmp || employees.find((e) => e.id === editingRequest?.employeeId);
      if (!target) throw new Error('Employee record not found.');

      const curMgrName = target.managerUid ? empByUid.get(target.managerUid)?.fullName : undefined;
      const newMgrName = newManagerUid ? empByUid.get(newManagerUid)?.fullName : undefined;

      if (editingRequest) {
        await updatePromotionRevisionRequest({
          existing: editingRequest,
          actor: employee,
          settings,
          submitForApproval: submitImmediately,
          patch: {
            proposedDepartment: proposedDept,
            proposedDesignation: proposedDesig,
            newManagerUid: newManagerUid || undefined,
            newManagerName: newMgrName,
            currency,
            currentSalary: currentSalaryInput,
            proposedSalary: proposedSalaryInput,
            reason,
            performanceJustification: perfJustification,
            remarks,
            effectiveDate,
            supportingAssetIds: uploadedAssets.map((a) => a.id),
            supportingFileNames: uploadedAssets.map((a) => a.name),
          },
        });
        showToast(
          submitImmediately ? 'Request updated and submitted.' : 'Changes saved.',
          'success'
        );
      } else {
        await createPromotionRevisionRequest({
          actor: employee,
          settings,
          input: {
            requestType: reqType,
            targetEmployee: target,
            currentManagerName: curMgrName,
            proposedDepartment: proposedDept,
            proposedDesignation: proposedDesig,
            newManagerUid: newManagerUid || undefined,
            newManagerName: newMgrName,
            currency,
            currentSalary: currentSalaryInput,
            proposedSalary: proposedSalaryInput,
            reason,
            performanceJustification: perfJustification,
            remarks,
            effectiveDate,
            supportingAssetIds: uploadedAssets.map((a) => a.id),
            supportingFileNames: uploadedAssets.map((a) => a.name),
            submitImmediately,
          },
        });
        showToast(
          submitImmediately
            ? 'Promotion / salary revision request submitted for approval.'
            : 'Saved as draft.',
          'success'
        );
      }
      setFormOpen(false);
      await loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not save request', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewAction = async (
    decision: 'approve' | 'reject' | 'request_modifications'
  ) => {
    if (!employee || !detailRequest) return;
    setReviewing(true);
    try {
      const res = await reviewPromotionRevisionRequest({
        request: detailRequest,
        actor: employee,
        settings,
        decision,
        comment: reviewComment,
      });
      if (decision === 'approve') {
        if (res.activatedNow) {
          showToast('Approved and activated immediately on employee profile & salary!', 'success');
        } else if (res.nextStatus === 'Scheduled') {
          showToast(
            `Final approved! Revision is scheduled for ${detailRequest.effectiveDate}.`,
            'success'
          );
        } else {
          showToast('Workflow stage approved and forwarded to next approver.', 'success');
        }
      } else if (decision === 'request_modifications') {
        showToast('Returned to requester for modifications.', 'info');
      } else {
        showToast('Request rejected.', 'info');
      }
      setReviewComment('');
      setDetailRequest(null);
      await loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Review action failed', 'error');
    } finally {
      setReviewing(false);
    }
  };

  const handleSyncDueRevisions = async () => {
    if (!employee) return;
    setSyncingDue(true);
    try {
      const activated = await activateDueSalaryRevisions({ actor: employee, settings });
      showToast(
        activated > 0
          ? `Activated ${activated} scheduled revision(s) effective today or earlier.`
          : 'No due scheduled revisions needed activation.',
        activated > 0 ? 'success' : 'info'
      );
      await loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not sync due revisions', 'error');
    } finally {
      setSyncingDue(false);
    }
  };

  const handleOpenAsset = async (assetId: string) => {
    const asset = await fetchMediaAsset(assetId);
    if (!asset) {
      showToast('Supporting document could not be loaded.', 'error');
      return;
    }
    setPreviewAsset(asset);
  };

  const handleConfirmCancel = async () => {
    if (!employee || !cancelTarget) return;
    try {
      await cancelPromotionDraftOrRequest(cancelTarget, employee);
      showToast('Request removed / cancelled.', 'info');
      setCancelTarget(null);
      await loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not cancel request', 'error');
    }
  };

  // Dashboard Metrics
  const metrics = useMemo(() => {
    const totalPromotion = requests.filter((r) => r.requestType === 'promotion').length;
    const pendingApprovals = requests.filter((r) => r.status === 'Pending').length;
    const approvedCount = requests.filter(
      (r) => r.status === 'Approved' || r.status === 'Scheduled' || r.status === 'Activated'
    ).length;
    const rejectedCount = requests.filter((r) => r.status === 'Rejected').length;
    const scheduledCount = requests.filter((r) => r.status === 'Scheduled').length;
    const effectiveThisMonth = requests.filter(
      (r) =>
        r.effectiveDate.startsWith(currentMonthPrefix) &&
        (r.status === 'Approved' || r.status === 'Scheduled' || r.status === 'Activated')
    ).length;
    return {
      totalPromotion,
      pendingApprovals,
      approvedCount,
      rejectedCount,
      scheduledCount,
      effectiveThisMonth,
    };
  }, [requests, currentMonthPrefix]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (companyFilter !== 'all' && normalizeCompanyId(r.companyId) !== companyFilter) return false;
      if (departmentFilter !== 'all' && r.currentDepartment !== departmentFilter) return false;
      if (employeeFilter !== 'all' && r.employeeId !== employeeFilter) return false;
      if (typeFilter !== 'all' && r.requestType !== typeFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (effectiveMonthFilter && !r.effectiveDate.startsWith(effectiveMonthFilter)) return false;
      if (
        q &&
        !r.employeeName.toLowerCase().includes(q) &&
        !r.employeeCode.toLowerCase().includes(q) &&
        !r.currentDesignation.toLowerCase().includes(q) &&
        !(r.proposedDesignation || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    requests,
    searchQuery,
    companyFilter,
    departmentFilter,
    employeeFilter,
    typeFilter,
    statusFilter,
    effectiveMonthFilter,
  ]);

  const workflowConfig = useMemo(
    () => normalizePromotionWorkflowConfig(settings?.promotionWorkflowConfig),
    [settings?.promotionWorkflowConfig]
  );

  if (!employee || employee.role === 'employee') return null;

  const uniqueDepts = Array.from(
    new Set([
      ...departments.map((d) => d.name),
      ...employees.map((e) => e.department).filter(Boolean),
    ])
  ).sort();

  const reviewPermission = detailRequest
    ? canActorApproveStage({
        request: detailRequest,
        actorUid: employee.uid,
        actorRole: employee.role,
        actorCompanyId: employee.companyId,
        canManagePromotions,
        workflowConfig,
      })
    : null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-semibold">Promotions &amp; Salary Revisions</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Initiate promotions, configure salary increments, route multi-stage approvals, and activate changes on effective dates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManagePromotions && (
            <button
              type="button"
              onClick={handleSyncDueRevisions}
              disabled={syncingDue}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingDue ? 'animate-spin' : ''}`} />
              Sync Due Revisions
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateModal('salary_increment')}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[#B5121B]"
          >
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            New Salary Increment
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('promotion')}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            New Promotion Request
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Promotions', value: metrics.totalPromotion, accent: 'text-zinc-950 dark:text-zinc-100' },
          { label: 'Pending Approvals', value: metrics.pendingApprovals, accent: 'text-[#B5121B] dark:text-red-400' },
          { label: 'Approved Requests', value: metrics.approvedCount, accent: 'text-emerald-700 dark:text-emerald-400' },
          { label: 'Rejected Requests', value: metrics.rejectedCount, accent: 'text-zinc-600 dark:text-zinc-400' },
          { label: 'Scheduled Revisions', value: metrics.scheduledCount, accent: 'text-blue-700 dark:text-blue-400' },
          { label: 'Effective This Month', value: metrics.effectiveThisMonth, accent: 'text-zinc-950 dark:text-zinc-100' },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 tg-card-hover"
          >
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{card.label}</div>
            {loading ? (
              <div className="h-7 w-12 rounded tg-shimmer mt-1.5" />
            ) : (
              <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${card.accent}`}>
                {card.value}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* View Switch Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-800 rounded-xl">
          <button
            type="button"
            onClick={() => setViewTab('requests')}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
              viewTab === 'requests'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Requests Queue ({requests.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('history')}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
              viewTab === 'history'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Activated Salary Ledger ({salaryHistory.length})
          </button>
        </div>

        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" />
          Workflow: {workflowConfig.steps.map((s) => WORKFLOW_STAGE_LABELS[s]).join(' -> ')}
          {workflowConfig.allowSelfApproval ? ' (Self-approval enabled for Super Admin)' : ' (Self-approval blocked)'}
        </div>
      </div>

      {viewTab === 'requests' && (
        <>
          {/* Filter Bar */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 grid sm:grid-cols-2 lg:grid-cols-7 gap-2.5 text-xs">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search employee name, code, role..."
                className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
              />
            </div>

            {isSuperAdmin && (
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value as 'all' | CompanyId)}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
              >
                <option value="all">All Companies</option>
                <option value="talentgrade">TalentGrade</option>
                <option value="mygrade">MyGrade</option>
              </select>
            )}

            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            >
              <option value="all">All Departments</option>
              {uniqueDepts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            >
              <option value="all">All Employees</option>
              {scopedEmployees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.employeeCode})
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | PromotionRevisionType)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            >
              <option value="all">All Types</option>
              <option value="promotion">Promotions</option>
              <option value="salary_increment">Salary Increments</option>
            </select>

            <div className="flex gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | PromotionRevisionStatus)}
                className="flex-1 min-h-[38px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
              >
                <option value="all">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Pending">Pending</option>
                <option value="ModificationRequested">Needs Revision</option>
                <option value="Scheduled">Scheduled</option>
                <option value="Activated">Activated</option>
                <option value="Rejected">Rejected</option>
                <option value="Cancelled">Cancelled</option>
              </select>
              <input
                type="month"
                value={effectiveMonthFilter}
                onChange={(e) => setEffectiveMonthFilter(e.target.value)}
                title="Filter by effective month"
                className="w-32 min-h-[38px] px-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
              />
            </div>
          </div>

          {/* Requests Table */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
            {loading ? (
              <div className="p-5 space-y-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-14 rounded-xl tg-shimmer" />
                ))}
              </div>
            ) : filteredRequests.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Award className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
                <p className="text-sm font-medium">No promotion or salary revision requests match these filters</p>
                <p className="text-xs text-zinc-500">
                  Initiate a new promotion or salary increment request to begin the approval workflow.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 uppercase">
                    <tr>
                      <th className="px-4 py-3 font-medium">Employee</th>
                      <th className="px-4 py-3 font-medium">Type &amp; Change</th>
                      <th className="px-4 py-3 font-medium">Salary Revision</th>
                      <th className="px-4 py-3 font-medium">Effective Date</th>
                      <th className="px-4 py-3 font-medium">Stage &amp; Status</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {filteredRequests.map((req) => {
                      const canEdit =
                        (req.status === 'Draft' ||
                          req.status === 'Pending' ||
                          req.status === 'ModificationRequested') &&
                        (isSuperAdmin || req.requestedByUid === employee.uid);
                      const stageName =
                        req.status === 'Pending'
                          ? WORKFLOW_STAGE_LABELS[req.workflowSteps[req.currentStageIndex]] || 'Review'
                          : req.status;

                      return (
                        <tr
                          key={req.id}
                          className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors"
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                                {req.employeeName}
                              </span>
                              <CompanyBadge companyId={req.companyId} />
                            </div>
                            <div className="text-[11px] text-zinc-500 mt-0.5 font-mono">
                              {req.employeeCode} · {req.currentDepartment}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                                req.requestType === 'promotion'
                                  ? 'bg-red-50 text-[#B5121B] dark:bg-red-950/40 dark:text-red-300'
                                  : 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200'
                              }`}
                            >
                              {req.requestType === 'promotion' ? 'Promotion' : 'Salary Increment'}
                            </span>
                            {req.requestType === 'promotion' && (
                              <div className="text-[11px] text-zinc-700 dark:text-zinc-300 mt-1">
                                {req.currentDesignation} <span className="text-zinc-400">-&gt;</span>{' '}
                                <span className="font-semibold">{req.proposedDesignation}</span>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-mono tabular-nums">
                            <div className="text-zinc-950 dark:text-zinc-100 font-semibold">
                              {formatMoney(req.currentSalary, req.currency)} -&gt;{' '}
                              {formatMoney(req.proposedSalary, req.currency)}
                            </div>
                            <div
                              className={`text-[11px] mt-0.5 ${
                                req.incrementAmount >= 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#B5121B]'
                              }`}
                            >
                              {req.incrementAmount >= 0 ? '+' : ''}
                              {formatMoney(req.incrementAmount, req.currency)} ({req.incrementPercentage}%)
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-mono">
                            <div className="text-zinc-900 dark:text-zinc-100">{req.effectiveDate}</div>
                            <div className="text-[10px] text-zinc-400 mt-0.5">
                              Req: {req.requestDate}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusBadgeClass(
                                req.status
                              )}`}
                            >
                              {req.status}
                            </span>
                            {req.status === 'Pending' && (
                              <div className="text-[10px] text-zinc-500 mt-1">{stageName}</div>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setDetailRequest(req);
                                  setReviewComment('');
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1 font-medium"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Review
                              </button>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(req)}
                                  className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                              )}
                              {(req.status === 'Draft' || req.status === 'Pending') &&
                                (isSuperAdmin || req.requestedByUid === employee.uid) && (
                                  <button
                                    type="button"
                                    onClick={() => setCancelTarget(req)}
                                    className="px-2 py-1.5 rounded-lg text-[#B5121B] hover:bg-red-50 dark:hover:bg-red-950/30"
                                    title="Cancel request"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {viewTab === 'history' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="text-xs text-zinc-500">
              Showing activated compensation records across authorized company scope.
            </div>
            {salaryHistory.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `company-salary-history-${todayIso}.csv`,
                    [
                      'Employee Code',
                      'Employee Name',
                      'Company',
                      'Type',
                      'Effective Date',
                      'Currency',
                      'Previous Salary',
                      'Revised Salary',
                      'Increment Amount',
                      'Increment %',
                      'Previous Designation',
                      'New Designation',
                      'Approved By',
                    ],
                    salaryHistory.map((h) => [
                      h.employeeCode,
                      h.employeeName,
                      h.companyId,
                      h.requestType,
                      h.effectiveDate,
                      h.currency,
                      h.previousSalary,
                      h.revisedSalary,
                      h.incrementAmount,
                      `${h.incrementPercentage}%`,
                      h.previousDesignation,
                      h.newDesignation,
                      h.approvedByName,
                    ])
                  )
                }
                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export All History CSV
              </button>
            )}
          </div>
          <SalaryHistoryPanel
            records={salaryHistory}
            loading={loading}
            allowExport={false}
            title="Activated Promotion & Salary Revision Ledger"
            subtitle="Permanent immutable history created automatically when an approved revision reaches its effective date"
          />
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-3xl max-h-[90dvh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden tg-modal-panel"
          >
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-display font-semibold">
                  {editingRequest
                    ? `Edit ${reqType === 'promotion' ? 'Promotion' : 'Salary Increment'} Request`
                    : reqType === 'promotion'
                    ? 'New Promotion & Salary Revision Request'
                    : 'New Salary Increment Request'}
                </h2>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Revisions take effect strictly on the approved effective date (future dates remain Scheduled until due).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Target Employee Selection */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium mb-1">Employee *</label>
                  <select
                    disabled={Boolean(editingRequest)}
                    value={targetEmpId}
                    onChange={(e) => handleTargetEmployeeChange(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 disabled:opacity-70"
                  >
                    {scopedEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.employeeCode}) - {emp.department}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium mb-1">Proposed Effective Date *</label>
                  <input
                    type="date"
                    required
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                  />
                </div>
              </div>

              {selectedTargetEmp && (
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 grid sm:grid-cols-4 gap-3">
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase">Company</div>
                    <div className="mt-0.5">
                      <CompanyBadge companyId={selectedTargetEmp.companyId} showLegalName />
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase">Current Dept</div>
                    <div className="font-semibold mt-0.5">{selectedTargetEmp.department}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase">Current Designation</div>
                    <div className="font-semibold mt-0.5">{selectedTargetEmp.designation}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase">Current Manager</div>
                    <div className="font-semibold mt-0.5">
                      {selectedTargetEmp.managerUid
                        ? empByUid.get(selectedTargetEmp.managerUid)?.fullName || 'Assigned'
                        : 'None'}
                    </div>
                  </div>
                </div>
              )}

              {/* Promotion Fields */}
              {reqType === 'promotion' && (
                <div className="grid sm:grid-cols-3 gap-4 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800">
                  <div>
                    <label className="block font-medium mb-1">Proposed Department *</label>
                    <input
                      list="tg-promo-depts"
                      required
                      value={proposedDept}
                      onChange={(e) => setProposedDept(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                    />
                    <datalist id="tg-promo-depts">
                      {uniqueDepts.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Proposed Designation *</label>
                    <input
                      required
                      placeholder="e.g. Senior Engineer"
                      value={proposedDesig}
                      onChange={(e) => setProposedDesig(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">New Reporting Manager</label>
                    <select
                      value={newManagerUid}
                      onChange={(e) => setNewManagerUid(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                    >
                      <option value="">Keep / No Manager</option>
                      {scopedEmployees
                        .filter((e) => e.id !== targetEmpId && (e.role === 'team_leader' || e.role === 'super_admin'))
                        .map((mgr) => (
                          <option key={mgr.uid} value={mgr.uid}>
                            {mgr.fullName} ({mgr.designation})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Salary Comparison & Auto Calculation */}
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-sm">Monthly Compensation Revision</div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-zinc-500">Currency:</span>
                    <select
                      disabled={normalizeCompanyId(selectedTargetEmp?.companyId) === 'mygrade'}
                      value={
                        normalizeCompanyId(selectedTargetEmp?.companyId) === 'mygrade'
                          ? 'INR'
                          : currency
                      }
                      onChange={(e) => setCurrency(e.target.value as 'INR' | 'AED')}
                      className="min-h-[34px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                    >
                      <option value="INR">INR (₹)</option>
                      <option
                        value="AED"
                        disabled={normalizeCompanyId(selectedTargetEmp?.companyId) === 'mygrade'}
                      >
                        AED (د.إ)
                      </option>
                    </select>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-medium mb-1">Current Monthly Salary</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={currentSalaryInput}
                      onChange={(e) => setCurrentSalaryInput(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium mb-1">Proposed Revised Monthly Salary *</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      value={proposedSalaryInput}
                      onChange={(e) => setProposedSalaryInput(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono font-semibold"
                    />
                  </div>
                </div>

                {/* Live Side-by-Side Comparison */}
                <div className="grid grid-cols-3 gap-3 bg-zinc-50 dark:bg-zinc-950 rounded-xl p-3 border border-zinc-200 dark:border-zinc-800">
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase">Current</div>
                    <div className="font-mono font-semibold mt-0.5">
                      {formatMoney(liveMetrics.currentSalary, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase">Proposed</div>
                    <div className="font-mono font-bold text-zinc-950 dark:text-zinc-100 mt-0.5">
                      {formatMoney(liveMetrics.proposedSalary, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase">Auto Increment</div>
                    <div
                      className={`font-mono font-bold mt-0.5 ${
                        liveMetrics.incrementAmount >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[#B5121B]'
                      }`}
                    >
                      {liveMetrics.incrementAmount >= 0 ? '+' : ''}
                      {formatMoney(liveMetrics.incrementAmount, currency)} ({liveMetrics.incrementPercentage}%)
                    </div>
                  </div>
                </div>
              </div>

              {/* Reason & Justification */}
              <div className="space-y-3">
                <div>
                  <label className="block font-medium mb-1">
                    {reqType === 'promotion' ? 'Promotion Reason *' : 'Increment Reason *'}
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Summarize key reason for this revision..."
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  />
                </div>

                {reqType === 'promotion' && (
                  <div>
                    <label className="block font-medium mb-1">Performance Justification</label>
                    <textarea
                      rows={3}
                      placeholder="Key achievements, leadership scope, KPIs, or appraisal highlights..."
                      value={perfJustification}
                      onChange={(e) => setPerfJustification(e.target.value)}
                      className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-medium mb-1">Remarks / HR Notes</label>
                  <input
                    placeholder="Optional internal remarks"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  />
                </div>
              </div>

              {/* Supporting Documents */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-medium">Supporting Documents / Attachments (Optional)</label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800 font-medium">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingDoc ? 'Uploading...' : 'Attach File (max 500KB)'}
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      disabled={uploadingDoc}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadSupportingDoc(f);
                      }}
                    />
                  </label>
                </div>
                {uploadedAssets.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {uploadedAssets.map((a) => (
                      <div
                        key={a.id}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px]"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span className="truncate max-w-[180px]">{a.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setUploadedAssets((prev) => prev.filter((item) => item.id !== a.id))
                          }
                          className="text-zinc-500 hover:text-[#B5121B]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleFormSubmit(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleFormSubmit(true)}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Submitting...' : 'Submit for Approval'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DETAIL / APPROVAL REVIEW MODAL */}
      {detailRequest && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-3xl max-h-[90dvh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden tg-modal-panel"
          >
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3 shrink-0">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-display font-semibold">
                    {detailRequest.requestType === 'promotion'
                      ? 'Promotion & Salary Revision Review'
                      : 'Salary Increment Review'}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusBadgeClass(
                      detailRequest.status
                    )}`}
                  >
                    {detailRequest.status}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  {detailRequest.employeeName} ({detailRequest.employeeCode}) · Requested by{' '}
                  {detailRequest.requestedByName} on {detailRequest.requestDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRequest(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Side-by-Side Comparison */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2">
                  <div className="text-[10px] font-semibold uppercase text-zinc-500">Current State</div>
                  <div>
                    <span className="text-zinc-500">Company:</span>{' '}
                    <CompanyBadge companyId={detailRequest.companyId} showLegalName />
                  </div>
                  <div>
                    <span className="text-zinc-500">Department:</span>{' '}
                    <span className="font-medium">{detailRequest.currentDepartment}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Designation:</span>{' '}
                    <span className="font-medium">{detailRequest.currentDesignation}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Monthly Salary:</span>{' '}
                    <span className="font-mono font-semibold">
                      {formatMoney(detailRequest.currentSalary, detailRequest.currency)}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-red-50/40 dark:bg-red-950/15 border border-red-200/70 dark:border-red-900/40 space-y-2">
                  <div className="text-[10px] font-semibold uppercase text-[#B5121B] dark:text-red-400">
                    Proposed Revision (Effective {detailRequest.effectiveDate})
                  </div>
                  {detailRequest.requestType === 'promotion' && (
                    <>
                      <div>
                        <span className="text-zinc-500">Department:</span>{' '}
                        <span className="font-semibold">
                          {detailRequest.proposedDepartment || detailRequest.currentDepartment}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500">Designation:</span>{' '}
                        <span className="font-semibold">{detailRequest.proposedDesignation}</span>
                      </div>
                      {detailRequest.newManagerName && (
                        <div>
                          <span className="text-zinc-500">New Manager:</span>{' '}
                          <span className="font-semibold">{detailRequest.newManagerName}</span>
                        </div>
                      )}
                    </>
                  )}
                  <div>
                    <span className="text-zinc-500">Proposed Salary:</span>{' '}
                    <span className="font-mono font-bold text-zinc-950 dark:text-zinc-100">
                      {formatMoney(detailRequest.proposedSalary, detailRequest.currency)}
                    </span>
                  </div>
                  <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    Increment: {detailRequest.incrementAmount >= 0 ? '+' : ''}
                    {formatMoney(detailRequest.incrementAmount, detailRequest.currency)} (
                    {detailRequest.incrementPercentage}%)
                  </div>
                </div>
              </div>

              {/* Reason & Justification */}
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div>
                  <div className="text-[10px] uppercase text-zinc-500 font-semibold">Reason</div>
                  <p className="text-zinc-800 dark:text-zinc-200 mt-0.5 whitespace-pre-line">
                    {detailRequest.reason}
                  </p>
                </div>
                {detailRequest.performanceJustification && (
                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <div className="text-[10px] uppercase text-zinc-500 font-semibold">
                      Performance Justification
                    </div>
                    <p className="text-zinc-800 dark:text-zinc-200 mt-0.5 whitespace-pre-line">
                      {detailRequest.performanceJustification}
                    </p>
                  </div>
                )}
                {detailRequest.remarks && (
                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                    <div className="text-[10px] uppercase text-zinc-500 font-semibold">Remarks</div>
                    <p className="text-zinc-700 dark:text-zinc-300 mt-0.5">{detailRequest.remarks}</p>
                  </div>
                )}
              </div>

              {/* Supporting Docs */}
              {detailRequest.supportingAssetIds && detailRequest.supportingAssetIds.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                    Supporting Documents
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {detailRequest.supportingAssetIds.map((assetId, idx) => (
                      <button
                        key={assetId}
                        type="button"
                        onClick={() => handleOpenAsset(assetId)}
                        className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#B5121B]" />
                        {detailRequest.supportingFileNames?.[idx] || `Attachment ${idx + 1}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Workflow Stepper */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase text-zinc-500">
                  Approval Workflow Stages
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {detailRequest.workflowSteps.map((step, idx) => {
                    const done =
                      detailRequest.status === 'Approved' ||
                      detailRequest.status === 'Scheduled' ||
                      detailRequest.status === 'Activated' ||
                      idx < detailRequest.currentStageIndex;
                    const active =
                      detailRequest.status === 'Pending' && idx === detailRequest.currentStageIndex;
                    return (
                      <React.Fragment key={`${step}_${idx}`}>
                        <div
                          className={`px-3 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 ${
                            done
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                              : active
                              ? 'border-[#B5121B] bg-red-50 text-[#B5121B] dark:bg-red-950/30 dark:text-red-300'
                              : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                          }`}
                        >
                          {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                          {WORKFLOW_STAGE_LABELS[step]}
                        </div>
                        {idx < detailRequest.workflowSteps.length - 1 && (
                          <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Chronological Approval History */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase text-zinc-500">
                  Approval &amp; Audit History
                </div>
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                  {(detailRequest.approvalHistory || []).map((entry, idx) => (
                    <div key={idx} className="p-3 bg-zinc-50/50 dark:bg-zinc-950/50 space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {entry.stageLabel} · {entry.action}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {new Date(entry.timestampIso).toLocaleString()}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                        By {entry.actorName} ({entry.actorRole})
                        {entry.comment ? ` - "${entry.comment}"` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Review Action Box */}
              {detailRequest.status === 'Pending' && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 space-y-3">
                  {reviewPermission?.allowed ? (
                    <>
                      <label className="block font-semibold">
                        Review Comment (required for modifications or rejection)
                      </label>
                      <textarea
                        rows={2}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Add approval notes or requested changes..."
                        className="w-full p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => handleReviewAction('approve')}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Approve Stage
                        </button>
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => handleReviewAction('request_modifications')}
                          className="min-h-[40px] px-4 py-2 rounded-xl border border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <MessageSquareWarning className="w-4 h-4" />
                          Request Modifications
                        </button>
                        <button
                          type="button"
                          disabled={reviewing}
                          onClick={() => handleReviewAction('reject')}
                          className="min-h-[40px] px-4 py-2 rounded-xl border border-red-300 text-[#B5121B] dark:border-red-900 dark:text-red-400 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <XCircle className="w-4 h-4" />
                          Reject
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-start gap-2.5 text-zinc-600 dark:text-zinc-300">
                      <ShieldAlert className="w-4 h-4 text-[#B5121B] shrink-0 mt-0.5" />
                      <span>{reviewPermission?.reason || 'Awaiting designated stage approver.'}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
              <span className="text-[11px] font-mono text-zinc-400">
                <Calendar className="w-3 h-3 inline mr-1" />
                Effective {detailRequest.effectiveDate}
              </span>
              <button
                type="button"
                onClick={() => setDetailRequest(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Supporting Asset Preview Modal */}
      {previewAsset && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-2xl max-h-[88dvh] bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden tg-modal-panel">
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold truncate">{previewAsset.fileName}</span>
              <div className="flex items-center gap-2">
                <a
                  href={previewAsset.dataUrl}
                  download={previewAsset.fileName}
                  className="px-3 py-1.5 rounded-lg bg-[#B5121B] text-white text-xs font-medium inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAsset(null)}
                  className="p-1.5 text-zinc-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-zinc-50 dark:bg-zinc-950">
              {previewAsset.mimeType.startsWith('image/') ? (
                <img
                  src={previewAsset.dataUrl}
                  alt={previewAsset.fileName}
                  className="max-h-[70vh] rounded-lg object-contain"
                />
              ) : (
                <iframe
                  src={previewAsset.dataUrl}
                  title={previewAsset.fileName}
                  className="w-full h-[68vh] rounded-lg border border-zinc-200 dark:border-zinc-800"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 tg-modal-panel">
            <div className="text-sm font-semibold">
              {cancelTarget.status === 'Draft' ? 'Delete Draft Request?' : 'Cancel Pending Request?'}
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              This will {cancelTarget.status === 'Draft' ? 'permanently remove the draft' : 'mark the request as Cancelled'} for{' '}
              <span className="font-semibold">{cancelTarget.employeeName}</span>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="px-4 py-2 rounded-xl bg-[#B5121B] text-white text-xs font-semibold"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
