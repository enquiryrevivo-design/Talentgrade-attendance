import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Lock,
  MessageSquareHeart,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import {
  addDaysToIsoDate,
  CompanyId,
  DEFAULT_LIKERT_OPTIONS,
  Employee,
  isEmployeeTargetedBySurvey,
  MIN_ANONYMITY_THRESHOLD,
  normalizeCompanyId,
  PULSE_CATEGORY_LABELS,
  PULSE_SURVEY_TEMPLATES,
  PulseCategory,
  resolveEffectiveSurveyStatus,
  SurveyAnalyticsReport,
  SurveyAnswerValue,
  SurveyCompanyScope,
  SurveyDefinition,
  SurveyDraft,
  SurveyParticipation,
  SurveyPulseCadence,
  SurveyQuestion,
  SurveyQuestionType,
  SurveyStatus,
  SurveyTargetScope,
  SurveyTemplateDefinition,
  SURVEY_QUESTION_TYPE_LABELS,
  UserRole,
} from '../types/hr';
import { fetchAllEmployees, getDepartments, getTodayInTimezone } from '../lib/hrService';
import {
  countEligibleEmployeesForSurvey,
  exportSurveyReportExcel,
  fetchMySurveyDrafts,
  fetchMySurveyParticipations,
  fetchSurveyAnalyticsReport,
  fetchSurveyParticipationsForAdmin,
  fetchSurveysForActor,
  saveSurveyDefinition,
  saveSurveyDraft,
  submitSurveyResponse,
  syncSurveyDeadlineNotification,
  transitionSurveyStatus,
} from '../lib/surveyService';

type SurveysTab = 'my_surveys' | 'manage' | 'pulse' | 'insights';

const QUESTION_TYPES_LIST = Object.entries(SURVEY_QUESTION_TYPE_LABELS) as [
  SurveyQuestionType,
  string,
][];

const PULSE_CATEGORIES_LIST = Object.entries(PULSE_CATEGORY_LABELS) as [
  PulseCategory,
  string,
][];

const NEEDS_OPTIONS_TYPES = new Set<SurveyQuestionType>([
  'multiple_choice',
  'single_selection',
  'multiple_selection',
  'dropdown',
]);

function statusBadgeClass(status: SurveyStatus): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900';
    case 'Scheduled':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900';
    case 'Paused':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';
    case 'Closed':
      return 'bg-zinc-100 text-zinc-700 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700';
    case 'Archived':
      return 'bg-zinc-100 text-zinc-500 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-500 dark:border-zinc-800';
    default:
      return 'bg-zinc-50 text-zinc-700 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-800';
  }
}

function makeQuestionId(): string {
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

interface QuestionRendererProps {
  questions: SurveyQuestion[];
  answers: Record<string, SurveyAnswerValue>;
  onChange: (questionId: string, value: SurveyAnswerValue) => void;
  readOnly?: boolean;
}

function SurveyQuestionsRenderer({ questions, answers, onChange, readOnly }: QuestionRendererProps) {
  return (
    <div className="space-y-4">
      {questions.map((q, idx) => {
        const val = answers[q.id];
        return (
          <div
            key={q.id}
            className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                  {idx + 1}. {q.title}
                  {q.mandatory && <span className="text-[#B5121B] ml-1">*</span>}
                </div>
                {q.description && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{q.description}</p>
                )}
              </div>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-500 shrink-0">
                {q.categoryTag ? PULSE_CATEGORY_LABELS[q.categoryTag] || q.categoryTag : 'General'}
              </span>
            </div>

            {/* Multiple Choice / Single Selection */}
            {(q.type === 'multiple_choice' || q.type === 'single_selection') && (
              <div className="grid sm:grid-cols-2 gap-2">
                {(q.options || []).map((opt) => {
                  const selected = val === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={readOnly}
                      onClick={() => onChange(q.id, opt)}
                      className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors flex items-center gap-2 ${
                        selected
                          ? 'border-[#B5121B] bg-[#B5121B]/10 text-zinc-950 dark:text-white'
                          : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                          selected ? 'border-[#B5121B]' : 'border-zinc-400'
                        }`}
                      >
                        {selected && <span className="w-2 h-2 rounded-full bg-[#B5121B]" />}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Multiple Selection */}
            {q.type === 'multiple_selection' && (
              <div className="grid sm:grid-cols-2 gap-2">
                {(q.options || []).map((opt) => {
                  const arr = Array.isArray(val) ? val : [];
                  const selected = arr.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={readOnly}
                      onClick={() => {
                        const next = selected ? arr.filter((x) => x !== opt) : [...arr, opt];
                        onChange(q.id, next);
                      }}
                      className={`text-left px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors flex items-center gap-2 ${
                        selected
                          ? 'border-[#B5121B] bg-[#B5121B]/10 text-zinc-950 dark:text-white'
                          : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 text-[10px] ${
                          selected
                            ? 'border-[#B5121B] bg-[#B5121B] text-white'
                            : 'border-zinc-400'
                        }`}
                      >
                        {selected ? '✓' : ''}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Rating 1-5 */}
            {q.type === 'rating_5' && (
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={readOnly}
                    onClick={() => onChange(q.id, num)}
                    className={`min-w-[44px] h-10 px-3 rounded-xl border text-xs font-mono font-semibold transition-colors ${
                      Number(val) === num
                        ? 'bg-[#B5121B] border-[#B5121B] text-white'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            )}

            {/* Rating 1-10 */}
            {q.type === 'rating_10' && (
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={readOnly}
                    onClick={() => onChange(q.id, num)}
                    className={`h-10 rounded-xl border text-xs font-mono font-semibold transition-colors ${
                      Number(val) === num
                        ? 'bg-[#B5121B] border-[#B5121B] text-white'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            )}

            {/* Star Rating */}
            {q.type === 'star_rating' && (
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = Number(val || 0) >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      disabled={readOnly}
                      onClick={() => onChange(q.id, star)}
                      aria-label={`${star} star${star === 1 ? '' : 's'}`}
                      className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-transform hover:scale-110"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          active
                            ? 'text-amber-500 fill-amber-400'
                            : 'text-zinc-300 dark:text-zinc-700'
                        }`}
                      />
                    </button>
                  );
                })}
                {Number(val || 0) > 0 && (
                  <span className="text-xs font-mono text-zinc-500 ml-2">{val} / 5</span>
                )}
              </div>
            )}

            {/* Yes / No */}
            {q.type === 'yes_no' && (
              <div className="flex gap-2">
                {['Yes', 'No'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={readOnly}
                    onClick={() => onChange(q.id, opt)}
                    className={`min-w-[96px] min-h-[40px] px-4 rounded-xl border text-xs font-semibold transition-colors ${
                      val === opt
                        ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-black dark:border-white'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}

            {/* Likert Scale */}
            {q.type === 'likert' && (
              <div className="grid sm:grid-cols-5 gap-1.5">
                {(q.options && q.options.length > 0 ? q.options : DEFAULT_LIKERT_OPTIONS).map(
                  (opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={readOnly}
                      onClick={() => onChange(q.id, opt)}
                      className={`px-2.5 py-2.5 rounded-xl border text-[11px] font-medium text-center transition-colors ${
                        val === opt
                          ? 'border-[#B5121B] bg-[#B5121B] text-white'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                      }`}
                    >
                      {opt}
                    </button>
                  )
                )}
              </div>
            )}

            {/* Dropdown */}
            {q.type === 'dropdown' && (
              <select
                disabled={readOnly}
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => onChange(q.id, e.target.value)}
                className="w-full sm:w-80 min-h-[42px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="">Select an option...</option>
                {(q.options || []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            )}

            {/* Short Text */}
            {q.type === 'text_feedback' && (
              <input
                type="text"
                disabled={readOnly}
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => onChange(q.id, e.target.value)}
                placeholder="Write your short response..."
                maxLength={500}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              />
            )}

            {/* Long Form */}
            {q.type === 'long_form' && (
              <textarea
                rows={3}
                disabled={readOnly}
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => onChange(q.id, e.target.value)}
                placeholder="Share detailed thoughts or suggestions..."
                maxLength={3000}
                className="w-full p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function SurveysView() {
  const { employee, settings } = useAuth();
  const { showToast } = useToast();

  const canManage = useMemo(() => {
    if (!employee) return false;
    return (
      employee.role === 'super_admin' ||
      (employee.role === 'team_leader' && Boolean(settings?.teamLeaderPermissions?.canManageSurveys))
    );
  }, [employee, settings?.teamLeaderPermissions?.canManageSurveys]);

  const [tab, setTab] = useState<SurveysTab>('my_surveys');
  const [loading, setLoading] = useState(true);
  const [surveys, setSurveys] = useState<SurveyDefinition[]>([]);
  const [myParticipations, setMyParticipations] = useState<SurveyParticipation[]>([]);
  const [adminParticipations, setAdminParticipations] = useState<SurveyParticipation[]>([]);
  const [myDrafts, setMyDrafts] = useState<SurveyDraft[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departmentsList, setDepartmentsList] = useState<string[]>([]);

  // Active survey runner modal
  const [activeSurveyModal, setActiveSurveyModal] = useState<SurveyDefinition | null>(null);
  const [runnerAnswers, setRunnerAnswers] = useState<Record<string, SurveyAnswerValue>>({});
  const [savingDraft, setSavingDraft] = useState(false);
  const [submittingSurvey, setSubmittingSurvey] = useState(false);

  // Manage tab filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [anonymityFilter, setAnonymityFilter] = useState<string>('all');

  // Survey Builder Modal
  const [builderOpen, setBuilderOpen] = useState(false);
  const [previewInBuilder, setPreviewInBuilder] = useState(false);
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, SurveyAnswerValue>>({});
  const [savingBuilder, setSavingBuilder] = useState(false);
  const [editingSurveyId, setEditingSurveyId] = useState<string | undefined>(undefined);
  const [bTitle, setBTitle] = useState('');
  const [bDescription, setBDescription] = useState('');
  const [bCompanyScope, setBCompanyScope] = useState<SurveyCompanyScope>('all');
  const [bTargetScope, setBTargetScope] = useState<SurveyTargetScope>('all');
  const [bTargetDepts, setBTargetDepts] = useState<string[]>([]);
  const [bTargetManagers, setBTargetManagers] = useState<string[]>([]);
  const [bTargetEmpIds, setBTargetEmpIds] = useState<string[]>([]);
  const [bTargetLocations, setBTargetLocations] = useState<string[]>([]);
  const [bTargetRoles, setBTargetRoles] = useState<UserRole[]>([]);
  const [bIsAnonymous, setBIsAnonymous] = useState(true);
  const [bMinThreshold, setBMinThreshold] = useState(MIN_ANONYMITY_THRESHOLD);
  const [bIsPulse, setBIsPulse] = useState(false);
  const [bPulseCadence, setBPulseCadence] = useState<SurveyPulseCadence>('monthly');
  const [bIsRecurring, setBIsRecurring] = useState(false);
  const [bRecurrenceDays, setBRecurrenceDays] = useState(30);
  const [bSeriesId, setBSeriesId] = useState<string | undefined>(undefined);
  const [bPeriodLabel, setBPeriodLabel] = useState('');
  const [bTemplateId, setBTemplateId] = useState<string | undefined>(undefined);
  const [bStartDate, setBStartDate] = useState('');
  const [bEndDate, setBEndDate] = useState('');
  const [bQuestions, setBQuestions] = useState<SurveyQuestion[]>([]);

  // Non-anonymous participation drawer
  const [participationModalSurvey, setParticipationModalSurvey] = useState<SurveyDefinition | null>(null);

  useEffect(() => {
    if (!builderOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [builderOpen]);

  // HR Insights tab state
  const [selectedInsightSurveyId, setSelectedInsightSurveyId] = useState<string>('');
  const [insightCompanyFilter, setInsightCompanyFilter] = useState<string>('all');
  const [insightDeptFilter, setInsightDeptFilter] = useState<string>('all');
  const [insightDateFrom, setInsightDateFrom] = useState<string>('');
  const [insightDateTo, setInsightDateTo] = useState<string>('');
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightReport, setInsightReport] = useState<SurveyAnalyticsReport | null>(null);
  const [insightError, setInsightError] = useState<string>('');

  const todayIso = useMemo(
    () => getTodayInTimezone(employee?.timezone || 'Asia/Kolkata'),
    [employee?.timezone]
  );

  const loadData = useCallback(async () => {
    if (!employee) return;
    setLoading(true);
    try {
      const [srvList, myParts, drafts] = await Promise.all([
        fetchSurveysForActor(employee, canManage),
        fetchMySurveyParticipations(employee.uid),
        fetchMySurveyDrafts(employee.uid),
      ]);
      setSurveys(srvList);
      setMyParticipations(myParts);
      setMyDrafts(drafts);

      if (canManage) {
        const [empList, depts, admParts] = await Promise.all([
          fetchAllEmployees(employee, true),
          getDepartments(),
          fetchSurveyParticipationsForAdmin(employee, true),
        ]);
        setEmployees(empList);
        setDepartmentsList(depts.map((d) => d.name));
        setAdminParticipations(admParts);
        if (!selectedInsightSurveyId && srvList.length > 0) {
          setSelectedInsightSurveyId(srvList[0].id);
        }
      }

      // Trigger non-blocking survey deadline reminders for upcoming closing surveys
      const partIds = new Set(myParts.map((p) => p.surveyId));
      for (const s of srvList) {
        if (isEmployeeTargetedBySurvey(s, employee)) {
          void syncSurveyDeadlineNotification({
            survey: s,
            actor: employee,
            hasCompleted: partIds.has(s.id),
          });
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load surveys.', 'error');
    } finally {
      setLoading(false);
    }
  }, [employee, canManage, selectedInsightSurveyId, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadInsights = useCallback(async () => {
    if (!canManage || !selectedInsightSurveyId) {
      setInsightReport(null);
      return;
    }
    setInsightLoading(true);
    setInsightError('');
    try {
      const report = await fetchSurveyAnalyticsReport({
        surveyId: selectedInsightSurveyId,
        companyId: insightCompanyFilter,
        department: insightDeptFilter,
        dateFrom: insightDateFrom,
        dateTo: insightDateTo,
      });
      setInsightReport(report);
    } catch (err) {
      setInsightError(err instanceof Error ? err.message : 'Could not load survey analytics.');
      setInsightReport(null);
    } finally {
      setInsightLoading(false);
    }
  }, [
    canManage,
    selectedInsightSurveyId,
    insightCompanyFilter,
    insightDeptFilter,
    insightDateFrom,
    insightDateTo,
  ]);

  useEffect(() => {
    if (tab === 'insights' && canManage && selectedInsightSurveyId) {
      void loadInsights();
    }
  }, [tab, canManage, selectedInsightSurveyId, loadInsights]);

  const actorCompanyId = employee ? normalizeCompanyId(employee.companyId) : 'talentgrade';
  const myParticipationMap = new Map(myParticipations.map((p) => [p.surveyId, p]));
  const myDraftMap = new Map(myDrafts.map((d) => [d.surveyId, d]));

  const targetedSurveys = employee
    ? surveys.filter((s) => isEmployeeTargetedBySurvey(s, employee))
    : [];
  const activeForMe = targetedSurveys.filter((s) => {
    const eff = resolveEffectiveSurveyStatus(s, todayIso);
    return eff === 'Active' && !myParticipationMap.has(s.id);
  });
  const upcomingForMe = targetedSurveys.filter(
    (s) => resolveEffectiveSurveyStatus(s, todayIso) === 'Scheduled'
  );
  const completedForMe = targetedSurveys.filter((s) => myParticipationMap.has(s.id));

  const openSurveyRunner = (s: SurveyDefinition) => {
    const draft = myDraftMap.get(s.id);
    setRunnerAnswers(draft?.answers ? { ...draft.answers } : {});
    setActiveSurveyModal(s);
  };

  const handleSaveRunnerDraft = async () => {
    if (!activeSurveyModal || !employee) return;
    setSavingDraft(true);
    try {
      await saveSurveyDraft({
        survey: activeSurveyModal,
        employee,
        answers: runnerAnswers,
      });
      showToast('Survey draft saved. You can finish anytime before the deadline.', 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save draft.', 'error');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmitRunner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSurveyModal || !employee) return;
    setSubmittingSurvey(true);
    try {
      await submitSurveyResponse({
        survey: activeSurveyModal,
        employee,
        answers: runnerAnswers,
      });
      showToast(
        activeSurveyModal.isAnonymous
          ? 'Feedback submitted anonymously. Thank you for participating!'
          : 'Survey submitted successfully. Thank you!',
        'success'
      );
      setActiveSurveyModal(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit survey.', 'error');
    } finally {
      setSubmittingSurvey(false);
    }
  };

  const openNewSurveyBuilder = (template?: SurveyTemplateDefinition, cloneNextPeriod?: SurveyDefinition) => {
    const defaultStart = todayIso;
    const defaultEnd = addDaysToIsoDate(
      todayIso,
      cloneNextPeriod?.recurrenceDays || 14
    );
    setEditingSurveyId(undefined);
    setPreviewInBuilder(false);
    setPreviewAnswers({});
    setBTitle(
      cloneNextPeriod
        ? cloneNextPeriod.title
        : template
        ? template.name
        : ''
    );
    setBDescription(
      cloneNextPeriod
        ? cloneNextPeriod.description || ''
        : template
        ? template.description
        : ''
    );
    setBCompanyScope(
      employee?.role === 'super_admin'
        ? cloneNextPeriod?.companyScope || 'all'
        : actorCompanyId
    );
    setBTargetScope(cloneNextPeriod?.targetScope || 'all');
    setBTargetDepts(cloneNextPeriod?.targetDepartments || []);
    setBTargetManagers(cloneNextPeriod?.targetTeamManagerUids || []);
    setBTargetEmpIds(cloneNextPeriod?.targetEmployeeIds || []);
    setBTargetLocations(cloneNextPeriod?.targetLocations || []);
    setBTargetRoles(cloneNextPeriod?.targetRoles || []);
    setBIsAnonymous(
      cloneNextPeriod ? cloneNextPeriod.isAnonymous : template ? template.recommendedAnonymous : true
    );
    setBMinThreshold(cloneNextPeriod?.minAnonymityThreshold || MIN_ANONYMITY_THRESHOLD);
    setBIsPulse(cloneNextPeriod ? cloneNextPeriod.isPulse : Boolean(template));
    setBPulseCadence(
      cloneNextPeriod?.pulseCadence || template?.pulseCadence || 'monthly'
    );
    setBIsRecurring(cloneNextPeriod ? cloneNextPeriod.isRecurring : Boolean(template));
    setBRecurrenceDays(cloneNextPeriod?.recurrenceDays || 30);
    setBSeriesId(cloneNextPeriod?.seriesId || cloneNextPeriod?.id);
    setBPeriodLabel(todayIso.slice(0, 7));
    setBTemplateId(cloneNextPeriod?.templateId || template?.id);
    setBStartDate(defaultStart);
    setBEndDate(defaultEnd);
    setBQuestions(
      cloneNextPeriod
        ? cloneNextPeriod.questions.map((q) => ({ ...q }))
        : template
        ? template.questions.map((q) => ({ ...q, id: makeQuestionId() }))
        : [
            {
              id: makeQuestionId(),
              type: 'rating_5',
              title: 'How satisfied are you with your overall work experience?',
              mandatory: true,
              categoryTag: 'work_satisfaction',
            },
          ]
    );
    setBuilderOpen(true);
  };

  const openEditSurveyBuilder = (s: SurveyDefinition) => {
    setEditingSurveyId(s.id);
    setPreviewInBuilder(false);
    setPreviewAnswers({});
    setBTitle(s.title);
    setBDescription(s.description || '');
    setBCompanyScope(s.companyScope);
    setBTargetScope(s.targetScope);
    setBTargetDepts(s.targetDepartments || []);
    setBTargetManagers(s.targetTeamManagerUids || []);
    setBTargetEmpIds(s.targetEmployeeIds || []);
    setBTargetLocations(s.targetLocations || []);
    setBTargetRoles(s.targetRoles || []);
    setBIsAnonymous(s.isAnonymous);
    setBMinThreshold(s.minAnonymityThreshold || MIN_ANONYMITY_THRESHOLD);
    setBIsPulse(s.isPulse);
    setBPulseCadence(s.pulseCadence);
    setBIsRecurring(s.isRecurring);
    setBRecurrenceDays(s.recurrenceDays || 30);
    setBSeriesId(s.seriesId);
    setBPeriodLabel(s.periodLabel || '');
    setBTemplateId(s.templateId);
    setBStartDate(s.startDate);
    setBEndDate(s.endDate);
    setBQuestions(s.questions.map((q) => ({ ...q })));
    setBuilderOpen(true);
  };

  const addQuestionToBuilder = () => {
    setBQuestions((prev) => [
      ...prev,
      {
        id: makeQuestionId(),
        type: 'rating_5',
        title: '',
        mandatory: true,
        categoryTag: 'general',
      },
    ]);
  };

  const moveBuilderQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= bQuestions.length) return;
    const copy = [...bQuestions];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    setBQuestions(copy);
  };

  const handleSaveSurvey = async (publishNow: boolean) => {
    if (!employee) return;
    setSavingBuilder(true);
    try {
      const targetStatus: SurveyStatus = publishNow ? 'Active' : 'Draft';
      await saveSurveyDefinition({
        id: editingSurveyId,
        actor: employee,
        canManageSurveys: canManage,
        allEmployees: employees,
        title: bTitle,
        description: bDescription,
        isPulse: bIsPulse,
        pulseCadence: bPulseCadence,
        isRecurring: bIsRecurring,
        recurrenceDays: bRecurrenceDays,
        seriesId: bSeriesId,
        periodLabel: bPeriodLabel,
        templateId: bTemplateId,
        companyScope: bCompanyScope,
        targetScope: bTargetScope,
        targetDepartments: bTargetDepts,
        targetTeamManagerUids: bTargetManagers,
        targetEmployeeIds: bTargetEmpIds,
        targetLocations: bTargetLocations,
        targetRoles: bTargetRoles,
        isAnonymous: bIsAnonymous,
        minAnonymityThreshold: bMinThreshold,
        status: targetStatus,
        startDate: bStartDate,
        endDate: bEndDate,
        questions: bQuestions,
      });
      showToast(
        publishNow ? 'Survey published and employees notified.' : 'Survey saved as draft.',
        'success'
      );
      setBuilderOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save survey.', 'error');
    } finally {
      setSavingBuilder(false);
    }
  };

  const handleStatusChange = async (s: SurveyDefinition, nextStatus: SurveyStatus) => {
    if (!employee) return;
    try {
      await transitionSurveyStatus({
        survey: s,
        nextStatus,
        actor: employee,
        canManageSurveys: canManage,
        allEmployees: employees,
      });
      showToast(`Survey "${s.title}" marked as ${nextStatus}.`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update survey status.', 'error');
    }
  };

  const builderEstimatedAudience = useMemo(() => {
    if (!canManage || employees.length === 0) return 0;
    return countEligibleEmployeesForSurvey(
      {
        companyScope: bCompanyScope,
        targetScope: bTargetScope,
        targetDepartments: bTargetDepts,
        targetTeamManagerUids: bTargetManagers,
        targetEmployeeIds: bTargetEmpIds,
        targetLocations: bTargetLocations,
        targetRoles: bTargetRoles,
      },
      employees
    );
  }, [
    canManage,
    employees,
    bCompanyScope,
    bTargetScope,
    bTargetDepts,
    bTargetManagers,
    bTargetEmpIds,
    bTargetLocations,
    bTargetRoles,
  ]);

  const manageableSurveys = useMemo(() => {
    if (!employee) return [];
    if (employee.role === 'super_admin') return surveys;
    return surveys.filter((s) => s.companyScope === actorCompanyId);
  }, [surveys, employee, actorCompanyId]);

  const managedSurveys = useMemo(() => {
    return manageableSurveys.filter((s) => {
      const eff = resolveEffectiveSurveyStatus(s, todayIso);
      if (statusFilter !== 'all' && eff !== statusFilter && s.status !== statusFilter) return false;
      if (companyFilter !== 'all' && s.companyScope !== companyFilter) return false;
      if (anonymityFilter === 'anonymous' && !s.isAnonymous) return false;
      if (anonymityFilter === 'named' && s.isAnonymous) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !s.title.toLowerCase().includes(q) &&
          !(s.description || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [manageableSurveys, todayIso, statusFilter, companyFilter, anonymityFilter, searchQuery]);

  const participationCountBySurvey = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of adminParticipations) {
      map.set(p.surveyId, (map.get(p.surveyId) || 0) + 1);
    }
    return map;
  }, [adminParticipations]);

  const handleExportCsv = () => {
    if (!insightReport || insightReport.belowThreshold) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [
      ['Question', 'Type', 'Category', 'Responses', 'Satisfaction %', 'Avg / 5', 'Breakdown'].map(esc).join(','),
    ];
    for (const q of insightReport.questionAnalytics) {
      const dist = q.distribution
        .filter((d) => d.count > 0)
        .map((d) => `${d.label}: ${d.count} (${d.percentage}%)`)
        .join(' | ');
      lines.push(
        [
          q.title,
          q.type,
          q.categoryTag,
          q.responseCount,
          q.satisfactionPct !== null ? `${q.satisfactionPct}%` : 'N/A',
          q.averageScoreOutOf5 !== null ? q.averageScoreOutOf5 : 'N/A',
          dist,
        ]
          .map(esc)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${insightReport.surveyTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}_analytics.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const managersList = useMemo(() => {
    const seen = new Map<string, { uid: string; name: string }>();
    for (const e of employees) {
      if (e.role === 'team_leader' || e.role === 'super_admin') {
        if (e.uid) seen.set(e.uid, { uid: e.uid, name: e.fullName });
      }
    }
    return Array.from(seen.values());
  }, [employees]);

  const pulseSeriesLatest = useMemo(() => {
    const map = new Map<string, SurveyDefinition>();
    for (const s of manageableSurveys) {
      if (!s.isPulse) continue;
      const key = s.seriesId || s.id;
      const prev = map.get(key);
      if (!prev || s.startDate > prev.startDate) {
        map.set(key, s);
      }
    }
    return Array.from(map.values());
  }, [manageableSurveys]);

  if (!employee) return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-semibold text-zinc-950 dark:text-zinc-100">
            Employee Feedback &amp; Surveys
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Pulse check-ins, anonymous engagement surveys, and workforce satisfaction insights.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openNewSurveyBuilder()}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              New Survey
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab('my_surveys')}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
            tab === 'my_surveys'
              ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
          }`}
        >
          <MessageSquareHeart className="w-3.5 h-3.5" />
          My Surveys ({activeForMe.length})
        </button>
        {canManage && (
          <>
            <button
              type="button"
              onClick={() => setTab('manage')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                tab === 'manage'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Manage Surveys ({manageableSurveys.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('pulse')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                tab === 'pulse'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Pulse &amp; Templates
            </button>
            <button
              type="button"
              onClick={() => setTab('insights')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                tab === 'insights'
                  ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              HR Insights
            </button>
          </>
        )}
      </div>

      {/* TAB 1: EMPLOYEE SURVEY DASHBOARD */}
      {tab === 'my_surveys' && (
        <div className="space-y-6">
          {/* Active Surveys Pending Submission */}
          <section className="space-y-3">
            <h2 className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100">
              Active Surveys Waiting for Your Feedback ({activeForMe.length})
            </h2>
            {loading ? (
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="h-36 rounded-2xl tg-shimmer" />
                <div className="h-36 rounded-2xl tg-shimmer" />
              </div>
            ) : activeForMe.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>You have completed all active surveys assigned to you.</span>
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {activeForMe.map((s) => {
                  const hasDraft = myDraftMap.has(s.id);
                  return (
                    <div
                      key={s.id}
                      className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col justify-between gap-4 tg-card-hover"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {s.isAnonymous ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900 text-[11px] font-medium">
                              <ShieldCheck className="w-3 h-3" />
                              Strictly Anonymous
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-zinc-200 bg-zinc-50 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700 text-[11px] font-medium">
                              Named Feedback
                            </span>
                          )}
                          {s.isPulse && (
                            <span className="px-2 py-0.5 rounded-md border border-red-200 bg-red-50 text-[#B5121B] dark:bg-red-950/30 dark:text-red-300 dark:border-red-900 text-[11px] font-medium">
                              Pulse · {s.pulseCadence}
                            </span>
                          )}
                          {hasDraft && (
                            <span className="px-2 py-0.5 rounded-md border border-amber-200 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900 text-[11px] font-medium">
                              Draft Saved
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-100">
                          {s.title}
                        </h3>
                        {s.description && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                            {s.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                        <div className="text-[11px] text-zinc-500 font-mono">
                          {s.questions.length} questions · Due {s.endDate}
                        </div>
                        <button
                          type="button"
                          onClick={() => openSurveyRunner(s)}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          {hasDraft ? 'Resume Draft' : 'Take Survey'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Upcoming Scheduled */}
          {upcomingForMe.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100">
                Scheduled Upcoming Surveys ({upcomingForMe.length})
              </h2>
              <div className="grid md:grid-cols-2 gap-3">
                {upcomingForMe.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 truncate">
                        {s.title}
                      </div>
                      <div className="text-[11px] text-zinc-500 font-mono mt-0.5">
                        Opens {s.startDate} · Closes {s.endDate}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-md border text-[11px] font-medium bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900 shrink-0">
                      Scheduled
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Completed Participation History */}
          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-display font-semibold text-zinc-950 dark:text-zinc-100">
              My Completed Survey History ({completedForMe.length})
            </h2>
            {completedForMe.length === 0 ? (
              <p className="text-xs text-zinc-500">No surveys completed yet.</p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {completedForMe.map((s) => {
                  const p = myParticipationMap.get(s.id);
                  return (
                    <div
                      key={s.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-zinc-950 dark:text-zinc-100">
                          {s.title}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono mt-0.5">
                          Submitted {p?.submittedDate || s.endDate} ·{' '}
                          {s.isAnonymous ? 'Anonymous response recorded' : 'Response recorded'}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900 text-[11px] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Completed
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: HR SURVEY MANAGEMENT */}
      {tab === 'manage' && canManage && (
        <div className="space-y-4">
          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Total Surveys</div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-1">{manageableSurveys.length}</div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Active Now</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 mt-1">
                {manageableSurveys.filter((s) => resolveEffectiveSurveyStatus(s, todayIso) === 'Active').length}
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Anonymous Surveys</div>
              <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                {manageableSurveys.filter((s) => s.isAnonymous).length}
              </div>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
              <div className="text-xs text-zinc-500">Total Submissions</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#B5121B] mt-1">
                {adminParticipations.length}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search survey title..."
                className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Active">Active</option>
              <option value="Paused">Paused</option>
              <option value="Closed">Closed</option>
              <option value="Archived">Archived</option>
            </select>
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
              value={anonymityFilter}
              onChange={(e) => setAnonymityFilter(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
            >
              <option value="all">All Privacy Modes</option>
              <option value="anonymous">Anonymous Only</option>
              <option value="named">Non-Anonymous Only</option>
            </select>
          </div>

          {/* Survey List */}
          <div className="space-y-3">
            {managedSurveys.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                No surveys match the current filters.
              </div>
            ) : (
              managedSurveys.map((s) => {
                const effStatus = resolveEffectiveSurveyStatus(s, todayIso);
                const submitted = participationCountBySurvey.get(s.id) || 0;
                const eligible = Math.max(s.eligibleCount || 0, submitted);
                const pct = eligible > 0 ? Math.round((submitted / eligible) * 100) : 0;
                return (
                  <div
                    key={s.id}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusBadgeClass(
                            effStatus
                          )}`}
                        >
                          {effStatus}
                        </span>
                        <span className="px-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium">
                          {s.companyScope === 'all'
                            ? 'TalentGrade + MyGrade'
                            : s.companyScope === 'mygrade'
                            ? 'MyGrade'
                            : 'TalentGrade'}
                        </span>
                        {s.isAnonymous ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900 text-[11px] font-medium">
                            <Lock className="w-3 h-3" />
                            Anonymous (min {s.minAnonymityThreshold || 5})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-[11px] text-zinc-500">
                            Non-Anonymous
                          </span>
                        )}
                        {s.isPulse && (
                          <span className="px-2 py-0.5 rounded-md bg-red-50 text-[#B5121B] dark:bg-red-950/30 dark:text-red-300 text-[11px] font-medium">
                            Pulse · {s.pulseCadence}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-100">
                        {s.title}
                      </h3>
                      <div className="text-xs text-zinc-500 font-mono flex flex-wrap gap-x-4 gap-y-1">
                        <span>Window: {s.startDate} to {s.endDate}</span>
                        <span>{s.questions.length} questions</span>
                        <span>
                          Participation: {submitted}/{eligible} ({pct}%)
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(s.status === 'Draft' || s.status === 'Scheduled') && (
                        <button
                          type="button"
                          onClick={() => openEditSurveyBuilder(s)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                      )}
                      {s.status === 'Draft' || s.status === 'Paused' ? (
                        <button
                          type="button"
                          onClick={() => void handleStatusChange(s, 'Active')}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Publish
                        </button>
                      ) : null}
                      {effStatus === 'Active' && (
                        <button
                          type="button"
                          onClick={() => void handleStatusChange(s, 'Paused')}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-amber-300 text-amber-700 dark:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          Pause
                        </button>
                      )}
                      {s.status !== 'Closed' && s.status !== 'Archived' && (
                        <button
                          type="button"
                          onClick={() => void handleStatusChange(s, 'Closed')}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Close
                        </button>
                      )}
                      {s.status !== 'Archived' && (
                        <button
                          type="button"
                          onClick={() => void handleStatusChange(s, 'Archived')}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          Archive
                        </button>
                      )}
                      {!s.isAnonymous && (
                        <button
                          type="button"
                          onClick={() => setParticipationModalSurvey(s)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        >
                          <Users className="w-3.5 h-3.5" />
                          Respondents
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedInsightSurveyId(s.id);
                          setTab('insights');
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        Insights
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PULSE & TEMPLATES */}
      {tab === 'pulse' && canManage && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-display font-semibold">Predefined Pulse Survey Templates</h2>
              <p className="text-xs text-zinc-500">
                Launch weekly, monthly, or quarterly check-ins covering work satisfaction, team communication, leadership, workload, and engagement.
              </p>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {PULSE_SURVEY_TEMPLATES.map((tpl) => (
                <div
                  key={tpl.id}
                  className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col justify-between gap-4 tg-card-hover"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-red-50 text-[#B5121B] dark:bg-red-950/30 dark:text-red-300 text-[11px] font-semibold uppercase">
                        {tpl.pulseCadence} Pulse
                      </span>
                      <span className="px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 text-[11px] font-medium">
                        {tpl.recommendedAnonymous ? 'Recommended Anonymous' : 'Named'}
                      </span>
                    </div>
                    <h3 className="text-base font-display font-semibold">{tpl.name}</h3>
                    <p className="text-xs text-zinc-500">{tpl.description}</p>
                    <div className="text-[11px] text-zinc-500 font-mono">
                      {tpl.questions.length} ready questions
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNewSurveyBuilder(tpl)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-black text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Use This Template
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <h2 className="text-base font-display font-semibold">Active &amp; Past Pulse Series</h2>
            {pulseSeriesLatest.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No pulse survey series launched yet. Select a template above to launch your first recurring pulse.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {pulseSeriesLatest.map((ps) => (
                  <div
                    key={ps.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-zinc-950 dark:text-zinc-100">{ps.title}</div>
                      <div className="text-[11px] text-zinc-500 font-mono">
                        Cadence: {ps.pulseCadence} · Latest window: {ps.startDate} to {ps.endDate}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedInsightSurveyId(ps.id);
                          setTab('insights');
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                        Compare Periods
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewSurveyBuilder(undefined, ps)}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Repeat className="w-3.5 h-3.5" />
                        Launch Next Period
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: HR INSIGHTS & ANALYTICS */}
      {tab === 'insights' && canManage && (
        <div className="space-y-5">
          {/* Controls */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">Select Survey</label>
              <select
                value={selectedInsightSurveyId}
                onChange={(e) => setSelectedInsightSurveyId(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              >
                {surveys.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.startDate})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">Company</label>
              <select
                value={insightCompanyFilter}
                onChange={(e) => setInsightCompanyFilter(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              >
                <option value="all">All Allowed</option>
                <option value="talentgrade">TalentGrade</option>
                <option value="mygrade">MyGrade</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">Department</label>
              <select
                value={insightDeptFilter}
                onChange={(e) => setInsightDeptFilter(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
              >
                <option value="all">All Departments</option>
                {departmentsList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-500 mb-1">From / To (Month)</label>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={insightDateFrom}
                  onChange={(e) => setInsightDateFrom(e.target.value)}
                  className="w-1/2 min-h-[38px] px-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-[11px]"
                />
                <input
                  type="date"
                  value={insightDateTo}
                  onChange={(e) => setInsightDateTo(e.target.value)}
                  className="w-1/2 min-h-[38px] px-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-[11px]"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void loadInsights()}
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold"
              >
                Apply
              </button>
            </div>
          </div>

          {insightLoading ? (
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="h-28 rounded-2xl tg-shimmer" />
              <div className="h-28 rounded-2xl tg-shimmer" />
              <div className="h-28 rounded-2xl tg-shimmer" />
            </div>
          ) : insightError ? (
            <div className="p-5 rounded-2xl border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 text-xs text-[#B5121B] dark:text-red-300">
              {insightError}
            </div>
          ) : !insightReport ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
              Select a survey to view HR insights and analytics.
            </div>
          ) : insightReport.belowThreshold ? (
            <div className="bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-900 rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 mx-auto flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-base font-display font-semibold text-zinc-950 dark:text-zinc-100">
                {insightReport.thresholdMessage || 'Not enough responses to protect anonymity.'}
              </h3>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                This anonymous survey requires at least {insightReport.minThreshold} submissions in the selected scope before displaying aggregate scores or written feedback.
                Current responses in scope: <span className="font-mono font-semibold">{insightReport.totalResponses}</span> of{' '}
                <span className="font-mono font-semibold">{insightReport.eligibleCount}</span> eligible ({insightReport.participationRatePct}%).
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Top Export & KPI Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-zinc-500">
                  Showing analytics for <span className="font-semibold text-zinc-900 dark:text-zinc-100">{insightReport.surveyTitle}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => exportSurveyReportExcel(insightReport)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Export Excel (.xls)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
                  <div className="text-xs text-zinc-500">Overall Satisfaction</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#B5121B] mt-1">
                    {insightReport.overallSatisfactionPct !== null
                      ? `${insightReport.overallSatisfactionPct}%`
                      : 'N/A'}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    {insightReport.overallScoreOutOf5 !== null
                      ? `${insightReport.overallScoreOutOf5} / 5.0 avg`
                      : 'Open feedback only'}
                  </div>
                </div>
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
                  <div className="text-xs text-zinc-500">Participation Rate</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 mt-1">
                    {insightReport.participationRatePct}%
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    {insightReport.totalResponses} of {insightReport.eligibleCount} eligible
                  </div>
                </div>
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
                  <div className="text-xs text-zinc-500">Positive Sentiment</div>
                  <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                    {insightReport.sentimentSummary.total > 0
                      ? `${Math.round((insightReport.sentimentSummary.positive / insightReport.sentimentSummary.total) * 100)}%`
                      : 'N/A'}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    {insightReport.sentimentSummary.total} written comment(s)
                  </div>
                </div>
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
                  <div className="text-xs text-zinc-500">Privacy Mode</div>
                  <div className="text-sm font-bold mt-1.5">
                    {insightReport.isAnonymous ? 'Anonymous Enforced' : 'Named Survey'}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">
                    Min threshold: {insightReport.minThreshold}
                  </div>
                </div>
              </div>

              {/* Category Scores + Department/Company Comparison */}
              <div className="grid lg:grid-cols-2 gap-5">
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
                  <h3 className="text-sm font-display font-semibold">Category Scores &amp; Dimensions</h3>
                  {insightReport.categoryScores.length === 0 ? (
                    <p className="text-xs text-zinc-500">No scored categories available.</p>
                  ) : (
                    <div className="space-y-3">
                      {insightReport.categoryScores.map((cat) => (
                        <div key={cat.category} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium">{cat.label}</span>
                            <span className="font-mono font-semibold">{cat.satisfactionPct}%</span>
                          </div>
                          <div className="h-2.5 rounded-md bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full rounded-md bg-[#B5121B] transition-all duration-500"
                              style={{ width: `${Math.max(4, cat.satisfactionPct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
                  <h3 className="text-sm font-display font-semibold">
                    Department &amp; Company Comparisons
                  </h3>
                  <div className="space-y-2.5">
                    {insightReport.companyBreakdown.map((c) => (
                      <div
                        key={c.companyId}
                        className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-semibold">
                            {c.companyId === 'mygrade'
                              ? 'MyGrade Learning Pvt Ltd'
                              : 'TalentGrade HR Services Pvt Ltd'}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {c.suppressed ? c.suppressedReason : `${c.responseCount} responses`}
                          </div>
                        </div>
                        <div className="font-mono font-bold">
                          {c.suppressed
                            ? 'Protected'
                            : c.satisfactionPct !== null
                            ? `${c.satisfactionPct}%`
                            : 'N/A'}
                        </div>
                      </div>
                    ))}
                    {insightReport.departmentBreakdown.map((d) => (
                      <div
                        key={d.department}
                        className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-medium">{d.department}</span>
                          <span className="text-[11px] text-zinc-500 ml-2">
                            ({d.suppressed ? d.suppressedReason : `${d.responseCount} resp.`})
                          </span>
                        </div>
                        <span className="font-mono font-semibold">
                          {d.suppressed
                            ? 'Hidden'
                            : d.satisfactionPct !== null
                            ? `${d.satisfactionPct}%`
                            : 'N/A'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Satisfaction Trends */}
              {insightReport.periodTrends.length > 0 && (
                <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-display font-semibold">
                    Satisfaction &amp; Pulse Trends Across Periods
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3 pt-2">
                    {insightReport.periodTrends.map((pt) => (
                      <div
                        key={pt.period}
                        className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col items-center gap-2"
                      >
                        <div className="w-full h-24 bg-zinc-200/70 dark:bg-zinc-800 rounded-lg flex items-end overflow-hidden p-1">
                          <div
                            className="w-full rounded-md bg-gradient-to-t from-[#B5121B] to-red-500 transition-all duration-500"
                            style={{ height: `${Math.max(8, pt.satisfactionPct ?? 0)}%` }}
                          />
                        </div>
                        <div className="text-xs font-mono font-bold">
                          {pt.satisfactionPct !== null ? `${pt.satisfactionPct}%` : 'N/A'}
                        </div>
                        <div className="text-[11px] text-zinc-500 text-center truncate w-full">
                          {pt.label} ({pt.responseCount})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sentiment Summary */}
              {insightReport.sentimentSummary.total > 0 && (() => {
                const totalComments = insightReport.sentimentSummary.total;
                const posPct = Math.round((insightReport.sentimentSummary.positive / totalComments) * 100);
                const neuPct = Math.round((insightReport.sentimentSummary.neutral / totalComments) * 100);
                const negPct = Math.max(0, 100 - posPct - neuPct);
                return (
                  <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-display font-semibold">Written Feedback Sentiment Trends</h3>
                      <div className="flex items-center gap-4 text-xs font-mono">
                        <span className="text-emerald-600">
                          Positive: {insightReport.sentimentSummary.positive} ({posPct}%)
                        </span>
                        <span className="text-zinc-500">
                          Neutral: {insightReport.sentimentSummary.neutral} ({neuPct}%)
                        </span>
                        <span className="text-[#B5121B]">
                          Negative: {insightReport.sentimentSummary.negative} ({negPct}%)
                        </span>
                      </div>
                    </div>
                    <div className="h-3 w-full rounded-md overflow-hidden flex bg-zinc-100 dark:bg-zinc-800">
                      <div className="bg-emerald-500" style={{ width: `${posPct}%` }} />
                      <div className="bg-zinc-400" style={{ width: `${neuPct}%` }} />
                      <div className="bg-[#B5121B]" style={{ width: `${negPct}%` }} />
                    </div>
                  </div>
                );
              })()}

              {/* Question-by-Question Breakdown */}
              <div className="space-y-4">
                <h3 className="text-sm font-display font-semibold">Question Breakdown</h3>
                {insightReport.questionAnalytics.map((qa, idx) => (
                  <div
                    key={qa.questionId}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold">
                        {idx + 1}. {qa.title}
                      </div>
                      <div className="text-xs font-mono text-zinc-500">
                        {qa.responseCount} responses
                        {qa.satisfactionPct !== null ? ` · ${qa.satisfactionPct}% (${qa.averageScoreOutOf5}/5)` : ''}
                      </div>
                    </div>

                    {qa.distribution.length > 0 && (
                      <div className="space-y-2">
                        {qa.distribution.map((d) => (
                          <div key={d.label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span>{d.label}</span>
                              <span className="font-mono text-zinc-500">
                                {d.count} ({d.percentage}%)
                              </span>
                            </div>
                            <div className="h-2 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                              <div
                                className="h-full bg-zinc-900 dark:bg-zinc-200 rounded transition-all duration-500"
                                style={{ width: `${d.percentage}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {qa.textResponses.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                        <div className="text-xs font-semibold text-zinc-500">
                          Written Comments ({qa.textResponses.length}
                          {insightReport.isAnonymous ? ' · Shuffled to protect anonymity' : ''})
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2">
                          {qa.textResponses.map((t, i) => (
                            <div
                              key={i}
                              className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs space-y-1"
                            >
                              <p className="text-zinc-800 dark:text-zinc-200">{t.text}</p>
                              <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
                                <span
                                  className={
                                    t.sentiment === 'Positive'
                                      ? 'text-emerald-600'
                                      : t.sentiment === 'Negative'
                                      ? 'text-[#B5121B]'
                                      : 'text-zinc-500'
                                  }
                                >
                                  {t.sentiment}
                                </span>
                                {t.respondentName && (
                                  <span>
                                    {t.respondentName}
                                    {t.department ? ` (${t.department})` : ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* EMPLOYEE SURVEY RUNNER MODAL */}
      {activeSurveyModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <form
            onSubmit={handleSubmitRunner}
            className="w-full max-w-3xl bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden tg-modal-panel"
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-semibold">{activeSurveyModal.title}</h3>
                <p className="text-xs text-zinc-500 font-mono">Closes {activeSurveyModal.endDate}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSurveyModal(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {activeSurveyModal.isAnonymous ? (
                <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Genuine Anonymous Submission Guaranteed</div>
                    <p className="text-[11px] mt-0.5 opacity-90">
                      Your employee ID, name, email, and exact timestamp are never stored with your answers. Aggregate results are only shown when at least{' '}
                      {activeSurveyModal.minAnonymityThreshold || MIN_ANONYMITY_THRESHOLD} colleagues respond.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs text-zinc-600 dark:text-zinc-300">
                  This is a non-anonymous feedback survey. Your name and department will be visible to authorized HR reviewers.
                </div>
              )}

              {activeSurveyModal.description && (
                <p className="text-xs text-zinc-600 dark:text-zinc-300">{activeSurveyModal.description}</p>
              )}

              <SurveyQuestionsRenderer
                questions={activeSurveyModal.questions}
                answers={runnerAnswers}
                onChange={(qId, val) => setRunnerAnswers((prev) => ({ ...prev, [qId]: val }))}
              />
            </div>

            <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={savingDraft || submittingSurvey}
                onClick={() => void handleSaveRunnerDraft()}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold disabled:opacity-50"
              >
                {savingDraft ? 'Saving Draft...' : 'Save Draft'}
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSurveyModal(null)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingSurvey}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submittingSurvey ? 'Submitting...' : 'Submit Response'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* HR SURVEY BUILDER & PREVIEW MODAL */}
      {builderOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden overscroll-none tg-modal-backdrop">
          <div className="w-full max-w-4xl bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[calc(100dvh-16px)] sm:max-h-[90dvh] flex flex-col overflow-hidden tg-modal-panel">
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-display font-semibold">
                  {editingSurveyId ? 'Edit Survey' : 'Create New Survey'}
                </h3>
                <p className="text-xs text-zinc-500">
                  Estimated target audience: <span className="font-mono font-semibold">{builderEstimatedAudience}</span> active employee(s)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewInBuilder((p) => !p)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {previewInBuilder ? 'Back to Builder' : 'Preview Survey'}
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderOpen(false)}
                  aria-label="Close survey modal"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-5">
              {previewInBuilder ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                    <div className="text-base font-display font-semibold">{bTitle || 'Untitled Survey'}</div>
                    {bDescription && <p className="text-xs text-zinc-500 mt-1">{bDescription}</p>}
                  </div>
                  <SurveyQuestionsRenderer
                    questions={bQuestions}
                    answers={previewAnswers}
                    onChange={(qId, val) => setPreviewAnswers((prev) => ({ ...prev, [qId]: val }))}
                  />
                </div>
              ) : (
                <>
                  {/* Basic Metadata */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium mb-1">Survey Title *</label>
                      <input
                        type="text"
                        value={bTitle}
                        onChange={(e) => setBTitle(e.target.value)}
                        placeholder="e.g., Q2 Workplace Engagement & Pulse Check"
                        className="w-full min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium mb-1">Description / Instructions</label>
                      <textarea
                        rows={2}
                        value={bDescription}
                        onChange={(e) => setBDescription(e.target.value)}
                        placeholder="Brief guidance for employees taking this survey..."
                        className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium mb-1">Company Scope</label>
                      <select
                        disabled={employee.role !== 'super_admin'}
                        value={bCompanyScope}
                        onChange={(e) => setBCompanyScope(e.target.value as SurveyCompanyScope)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs disabled:opacity-60"
                      >
                        {employee.role === 'super_admin' && <option value="all">Both Companies (TalentGrade &amp; MyGrade)</option>}
                        <option value="talentgrade">TalentGrade HR Services Pvt Ltd</option>
                        <option value="mygrade">MyGrade Learning Pvt Ltd</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium mb-1">Target Audience</label>
                      <select
                        value={bTargetScope}
                        onChange={(e) => setBTargetScope(e.target.value as SurveyTargetScope)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                      >
                        <option value="all">All Active Employees</option>
                        <option value="company">By Company Scope</option>
                        <option value="departments">Specific Departments</option>
                        <option value="teams">Specific Reporting Teams / Managers</option>
                        <option value="locations">Specific Locations (India / Dubai)</option>
                        <option value="roles">Specific Roles</option>
                        <option value="custom">Specific Employee Group</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium mb-1">Start Date</label>
                      <input
                        type="date"
                        value={bStartDate}
                        onChange={(e) => setBStartDate(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Deadline / End Date</label>
                      <input
                        type="date"
                        value={bEndDate}
                        onChange={(e) => setBEndDate(e.target.value)}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                      />
                    </div>
                  </div>

                  {/* Conditional Target Multi-Selectors */}
                  {bTargetScope === 'departments' && (
                    <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                      <div className="text-xs font-semibold">Select Target Departments</div>
                      <div className="flex flex-wrap gap-2">
                        {departmentsList.map((dept) => {
                          const active = bTargetDepts.includes(dept);
                          return (
                            <button
                              key={dept}
                              type="button"
                              onClick={() =>
                                setBTargetDepts((prev) =>
                                  active ? prev.filter((d) => d !== dept) : [...prev, dept]
                                )
                              }
                              className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                                active
                                  ? 'bg-[#B5121B] text-white border-[#B5121B]'
                                  : 'border-zinc-200 dark:border-zinc-700'
                              }`}
                            >
                              {dept}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {bTargetScope === 'teams' && (
                    <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                      <div className="text-xs font-semibold">Select Team Managers</div>
                      <div className="flex flex-wrap gap-2">
                        {managersList.map((m) => {
                          const active = bTargetManagers.includes(m.uid);
                          return (
                            <button
                              key={m.uid}
                              type="button"
                              onClick={() =>
                                setBTargetManagers((prev) =>
                                  active ? prev.filter((x) => x !== m.uid) : [...prev, m.uid]
                                )
                              }
                              className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                                active
                                  ? 'bg-[#B5121B] text-white border-[#B5121B]'
                                  : 'border-zinc-200 dark:border-zinc-700'
                              }`}
                            >
                              {m.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {bTargetScope === 'locations' && (
                    <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                      <div className="text-xs font-semibold">Select Locations</div>
                      <div className="flex flex-wrap gap-2">
                        {(settings?.locations || ['India', 'Dubai, UAE']).map((loc) => {
                          const active = bTargetLocations.includes(loc);
                          return (
                            <button
                              key={loc}
                              type="button"
                              onClick={() =>
                                setBTargetLocations((prev) =>
                                  active ? prev.filter((x) => x !== loc) : [...prev, loc]
                                )
                              }
                              className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                                active
                                  ? 'bg-[#B5121B] text-white border-[#B5121B]'
                                  : 'border-zinc-200 dark:border-zinc-700'
                              }`}
                            >
                              {loc}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {bTargetScope === 'roles' && (
                    <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                      <div className="text-xs font-semibold">Select Roles</div>
                      <div className="flex flex-wrap gap-2">
                        {(['employee', 'team_leader', 'super_admin'] as UserRole[]).map((role) => {
                          const active = bTargetRoles.includes(role);
                          return (
                            <button
                              key={role}
                              type="button"
                              onClick={() =>
                                setBTargetRoles((prev) =>
                                  active ? prev.filter((x) => x !== role) : [...prev, role]
                                )
                              }
                              className={`px-3 py-1.5 rounded-lg border text-xs font-medium ${
                                active
                                  ? 'bg-[#B5121B] text-white border-[#B5121B]'
                                  : 'border-zinc-200 dark:border-zinc-700'
                              }`}
                            >
                              {role}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {bTargetScope === 'custom' && (
                    <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
                      <div className="text-xs font-semibold">
                        Select Employees ({bTargetEmpIds.length} selected)
                      </div>
                      <div className="grid sm:grid-cols-2 gap-1.5">
                        {employees
                          .filter((e) => e.status === 'Active')
                          .map((emp) => {
                            const active = bTargetEmpIds.includes(emp.id);
                            return (
                              <label
                                key={emp.id}
                                className="flex items-center gap-2 p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={active}
                                  onChange={() =>
                                    setBTargetEmpIds((prev) =>
                                      active ? prev.filter((x) => x !== emp.id) : [...prev, emp.id]
                                    )
                                  }
                                  className="accent-[#B5121B]"
                                />
                                <span className="truncate">
                                  {emp.fullName} ({emp.department})
                                </span>
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Privacy & Pulse Settings */}
                  <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                    <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bIsAnonymous}
                        onChange={(e) => setBIsAnonymous(e.target.checked)}
                        className="mt-0.5 accent-[#B5121B]"
                      />
                      <div>
                        <div className="font-semibold">Anonymous Survey (Privacy Protected)</div>
                        <p className="text-[11px] text-zinc-500">
                          Hides identity &amp; blocks results below threshold.
                        </p>
                      </div>
                    </label>

                    {bIsAnonymous && (
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Min Anonymity Threshold (min 5)
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={50}
                          value={bMinThreshold}
                          onChange={(e) => setBMinThreshold(Math.max(5, Number(e.target.value) || 5))}
                          className="w-32 min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                        />
                      </div>
                    )}

                    <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bIsPulse}
                        onChange={(e) => setBIsPulse(e.target.checked)}
                        className="mt-0.5 accent-[#B5121B]"
                      />
                      <div>
                        <div className="font-semibold">Pulse Check-In Survey</div>
                        <p className="text-[11px] text-zinc-500">
                          Enables recurring cadence &amp; period-over-period comparisons.
                        </p>
                      </div>
                    </label>

                    {bIsPulse && (
                      <div className="flex flex-wrap gap-2 items-center">
                        <select
                          value={bPulseCadence}
                          onChange={(e) => setBPulseCadence(e.target.value as SurveyPulseCadence)}
                          className="min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                        >
                          <option value="weekly">Weekly</option>
                          <option value="monthly">Monthly</option>
                          <option value="quarterly">Quarterly</option>
                          <option value="custom">Custom</option>
                        </select>
                        <input
                          type="text"
                          value={bPeriodLabel}
                          onChange={(e) => setBPeriodLabel(e.target.value)}
                          placeholder="Period e.g. 2026-11"
                          className="w-32 min-h-[36px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                        />
                      </div>
                    )}
                  </div>

                  {/* Question Builder */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-display font-semibold">
                        Questions ({bQuestions.length})
                      </h4>
                      <button
                        type="button"
                        onClick={addQuestionToBuilder}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-black text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Question
                      </button>
                    </div>

                    {bQuestions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-mono font-bold text-zinc-500">
                            Question #{idx + 1}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => moveBuilderQuestion(idx, -1)}
                              disabled={idx === 0}
                              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-30"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveBuilderQuestion(idx, 1)}
                              disabled={idx === bQuestions.length - 1}
                              className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 disabled:opacity-30"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setBQuestions((prev) => prev.filter((item) => item.id !== q.id))
                              }
                              disabled={bQuestions.length <= 1}
                              className="p-1.5 rounded-lg border border-red-200 text-[#B5121B] disabled:opacity-30"
                              title="Remove Question"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              value={q.title}
                              onChange={(e) =>
                                setBQuestions((prev) =>
                                  prev.map((item) =>
                                    item.id === q.id ? { ...item, title: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Enter question prompt..."
                              className="w-full min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                            />
                          </div>
                          <select
                            value={q.type}
                            onChange={(e) => {
                              const nextType = e.target.value as SurveyQuestionType;
                              setBQuestions((prev) =>
                                prev.map((item) => {
                                  if (item.id !== q.id) return item;
                                  const nextOpts =
                                    nextType === 'likert'
                                      ? [...DEFAULT_LIKERT_OPTIONS]
                                      : NEEDS_OPTIONS_TYPES.has(nextType) &&
                                        (!item.options || item.options.length < 2)
                                      ? ['Option 1', 'Option 2']
                                      : item.options;
                                  return { ...item, type: nextType, options: nextOpts };
                                })
                              );
                            }}
                            className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                          >
                            {QUESTION_TYPES_LIST.map(([typeKey, label]) => (
                              <option key={typeKey} value={typeKey}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="grid sm:grid-cols-3 gap-3 items-center">
                          <input
                            type="text"
                            value={q.description || ''}
                            onChange={(e) =>
                              setBQuestions((prev) =>
                                prev.map((item) =>
                                  item.id === q.id ? { ...item, description: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Optional helper text..."
                            className="sm:col-span-1 min-h-[36px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                          />
                          <select
                            value={q.categoryTag}
                            onChange={(e) =>
                              setBQuestions((prev) =>
                                prev.map((item) =>
                                  item.id === q.id
                                    ? { ...item, categoryTag: e.target.value as PulseCategory }
                                    : item
                                )
                              )
                            }
                            className="min-h-[36px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                          >
                            {PULSE_CATEGORIES_LIST.map(([catKey, catLabel]) => (
                              <option key={catKey} value={catKey}>
                                {catLabel}
                              </option>
                            ))}
                          </select>
                          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              checked={q.mandatory}
                              onChange={(e) =>
                                setBQuestions((prev) =>
                                  prev.map((item) =>
                                    item.id === q.id ? { ...item, mandatory: e.target.checked } : item
                                  )
                                )
                              }
                              className="accent-[#B5121B]"
                            />
                            Mandatory Question
                          </label>
                        </div>

                        {(NEEDS_OPTIONS_TYPES.has(q.type) || q.type === 'likert') && (
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-medium text-zinc-500">
                              Options (comma-separated)
                            </label>
                            <input
                              type="text"
                              value={(q.options || []).join(', ')}
                              onChange={(e) =>
                                setBQuestions((prev) =>
                                  prev.map((item) =>
                                    item.id === q.id
                                      ? {
                                          ...item,
                                          options: e.target.value
                                            .split(',')
                                            .map((x) => x.trimStart()),
                                        }
                                      : item
                                  )
                                )
                              }
                              placeholder="Option 1, Option 2, Option 3"
                              className="w-full min-h-[36px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingBuilder}
                onClick={() => void handleSaveSurvey(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={savingBuilder}
                onClick={() => void handleSaveSurvey(true)}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {savingBuilder ? 'Publishing...' : 'Publish Survey'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* NON-ANONYMOUS RESPONDENTS PARTICIPATION MODAL */}
      {participationModalSurvey && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-2xl bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[85vh] flex flex-col overflow-hidden tg-modal-panel">
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-display font-semibold">
                  Participation Tracker - {participationModalSurvey.title}
                </h3>
                <p className="text-xs text-zinc-500">Non-anonymous participation log</p>
              </div>
              <button
                type="button"
                onClick={() => setParticipationModalSurvey(null)}
                className="p-1.5 rounded-lg text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
              {adminParticipations
                .filter((p) => p.surveyId === participationModalSurvey.id)
                .map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-semibold">{p.employeeName}</div>
                      <div className="text-[11px] text-zinc-500">{p.department}</div>
                    </div>
                    <div className="font-mono text-emerald-600">{p.submittedDate}</div>
                  </div>
                ))}
              {adminParticipations.filter((p) => p.surveyId === participationModalSurvey.id).length ===
                0 && <p className="text-zinc-500 py-4 text-center">No submissions yet.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
