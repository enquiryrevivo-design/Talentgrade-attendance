import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  CompanyId,
  Employee,
  MIN_ANONYMITY_THRESHOLD,
  normalizeCompanyId,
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
  SurveyResponse,
  SurveyStatus,
  SurveyTargetScope,
  UserRole,
  isEmployeeTargetedBySurvey,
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

async function fetchWithAuthRetry(url: string, init: RequestInit = {}): Promise<Response> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');
  const send = async (forceRefresh: boolean) => {
    const token = await user.getIdToken(forceRefresh);
    return fetch(url, {
      ...init,
      headers: {
        ...(init.headers || {}),
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
  };
  let res = await send(false);
  if (res.status === 401) {
    res = await send(true);
  }
  return res;
}

export function computePublishedCompanyScopes(
  status: SurveyStatus,
  companyScope: SurveyCompanyScope
): CompanyId[] {
  if (status !== 'Active' && status !== 'Scheduled' && status !== 'Closed') {
    return [];
  }
  if (companyScope === 'all') {
    return ['talentgrade', 'mygrade'];
  }
  return [companyScope];
}

export function countEligibleEmployeesForSurvey(
  survey: Pick<
    SurveyDefinition,
    | 'companyScope'
    | 'targetScope'
    | 'targetDepartments'
    | 'targetTeamManagerUids'
    | 'targetEmployeeIds'
    | 'targetLocations'
    | 'targetRoles'
  >,
  employees: Employee[]
): number {
  return employees.filter((e) => isEmployeeTargetedBySurvey(survey, e)).length;
}

export async function fetchSurveysForActor(
  actor: Employee,
  canManageSurveys: boolean
): Promise<(SurveyDefinition & { publishedCompanyScopes?: CompanyId[] })[]> {
  try {
    const actorCompanyId = normalizeCompanyId(actor.companyId);

    if (actor.role === 'super_admin') {
      const snap = await getDocs(
        query(collection(db, 'surveys'), orderBy('createdAt', 'desc'), limit(300))
      );
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SurveyDefinition, 'id'>),
      }));
    }

    if (actor.role === 'team_leader' && canManageSurveys) {
      const [ownedSnap, publishedSnap] = await Promise.all([
        getDocs(query(collection(db, 'surveys'), where('companyScope', '==', actorCompanyId))),
        getDocs(
          query(
            collection(db, 'surveys'),
            where('publishedCompanyScopes', 'array-contains', actorCompanyId)
          )
        ),
      ]);
      const merged = new Map<string, SurveyDefinition & { publishedCompanyScopes?: CompanyId[] }>();
      for (const d of ownedSnap.docs) {
        merged.set(d.id, { id: d.id, ...(d.data() as Omit<SurveyDefinition, 'id'>) });
      }
      for (const d of publishedSnap.docs) {
        if (!merged.has(d.id)) {
          merged.set(d.id, { id: d.id, ...(d.data() as Omit<SurveyDefinition, 'id'>) });
        }
      }
      return Array.from(merged.values()).sort(
        (a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt)
      );
    }

    const snap = await getDocs(
      query(
        collection(db, 'surveys'),
        where('publishedCompanyScopes', 'array-contains', actorCompanyId)
      )
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SurveyDefinition, 'id'>) }))
      .filter((s) => isEmployeeTargetedBySurvey(s, actor))
      .sort((a, b) => timestampToMs(b.createdAt) - timestampToMs(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'surveys');
  }
}

export async function fetchMySurveyParticipations(
  actorUid: string
): Promise<SurveyParticipation[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'surveyParticipation'), where('employeeUid', '==', actorUid))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SurveyParticipation, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'surveyParticipation');
  }
}

export async function fetchSurveyParticipationsForAdmin(
  actor: Employee,
  canManageSurveys: boolean,
  surveyId?: string
): Promise<SurveyParticipation[]> {
  try {
    const actorCompanyId = normalizeCompanyId(actor.companyId);
    if (actor.role === 'super_admin') {
      const q = surveyId
        ? query(collection(db, 'surveyParticipation'), where('surveyId', '==', surveyId))
        : query(collection(db, 'surveyParticipation'), limit(1500));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SurveyParticipation, 'id'>),
      }));
    }
    if (actor.role === 'team_leader' && canManageSurveys) {
      const snap = await getDocs(
        query(collection(db, 'surveyParticipation'), where('companyId', '==', actorCompanyId))
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SurveyParticipation, 'id'>),
      }));
      return surveyId ? list.filter((p) => p.surveyId === surveyId) : list;
    }
    return [];
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'surveyParticipation');
  }
}

export async function fetchMySurveyDrafts(actorUid: string): Promise<SurveyDraft[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'surveyDrafts'), where('employeeUid', '==', actorUid))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SurveyDraft, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'surveyDrafts');
  }
}

export interface SaveSurveyInput {
  id?: string;
  actor: Employee;
  canManageSurveys: boolean;
  allEmployees: Employee[];
  title: string;
  description?: string;
  isPulse: boolean;
  pulseCadence: SurveyPulseCadence;
  isRecurring: boolean;
  recurrenceDays?: number;
  seriesId?: string;
  periodLabel?: string;
  templateId?: string;
  companyScope: SurveyCompanyScope;
  targetScope: SurveyTargetScope;
  targetDepartments?: string[];
  targetTeamManagerUids?: string[];
  targetEmployeeIds?: string[];
  targetLocations?: string[];
  targetRoles?: UserRole[];
  isAnonymous: boolean;
  minAnonymityThreshold?: number;
  status: SurveyStatus;
  startDate: string;
  endDate: string;
  questions: SurveyQuestion[];
}

function validateSurveyInput(input: SaveSurveyInput): void {
  const isSuperAdmin = input.actor.role === 'super_admin';
  const isAllowedLeader = input.actor.role === 'team_leader' && input.canManageSurveys;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('Only Super Admins or authorized HR/Survey Managers can create or edit surveys.');
  }
  const actorCompany = normalizeCompanyId(input.actor.companyId);
  if (!isSuperAdmin && input.companyScope !== actorCompany) {
    throw new Error('Company HR/Admin can only manage surveys for their assigned company.');
  }
  if (!input.title.trim() || input.title.trim().length > 160) {
    throw new Error('Survey title is required (max 160 characters).');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) {
    throw new Error('Valid start and end dates (YYYY-MM-DD) are required.');
  }
  if (input.endDate < input.startDate) {
    throw new Error('End date must be on or after the start date.');
  }
  if (!Array.isArray(input.questions) || input.questions.length === 0) {
    throw new Error('Add at least one survey question before saving.');
  }
  for (const q of input.questions) {
    if (!q.title.trim()) {
      throw new Error('All questions must have question text.');
    }
    if (
      (q.type === 'multiple_choice' ||
        q.type === 'single_selection' ||
        q.type === 'multiple_selection' ||
        q.type === 'dropdown') &&
      (!q.options || q.options.filter((o) => o.trim()).length < 2)
    ) {
      throw new Error(`Question "${q.title.slice(0, 40)}" requires at least 2 answer options.`);
    }
  }
}

export async function saveSurveyDefinition(input: SaveSurveyInput): Promise<SurveyDefinition> {
  validateSurveyInput(input);
  const callerUid = auth.currentUser?.uid || input.actor.uid;
  const callerName = (input.actor.fullName || input.actor.email || 'HR Admin').trim().slice(0, 120);
  const id = input.id || makeSafeId('srv');
  const today = getTodayInTimezone('Asia/Kolkata');

  let finalStatus = input.status;
  if (finalStatus === 'Active' && input.startDate > today) {
    finalStatus = 'Scheduled';
  }

  const sanitizedQuestions: SurveyQuestion[] = input.questions.map((q, idx) =>
    cleanObject({
      id: q.id || `q_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      type: q.type,
      title: q.title.trim().slice(0, 300),
      description: q.description?.trim() ? q.description.trim().slice(0, 400) : undefined,
      mandatory: Boolean(q.mandatory),
      options: q.options ? q.options.map((o) => o.trim()).filter(Boolean).slice(0, 20) : undefined,
      categoryTag: (q.categoryTag || 'general') as PulseCategory,
    })
  );

  const minThresh = input.isAnonymous
    ? Math.max(MIN_ANONYMITY_THRESHOLD, Number(input.minAnonymityThreshold || MIN_ANONYMITY_THRESHOLD))
    : 1;

  const eligibleCount = countEligibleEmployeesForSurvey(
    {
      companyScope: input.companyScope,
      targetScope: input.targetScope,
      targetDepartments: input.targetDepartments,
      targetTeamManagerUids: input.targetTeamManagerUids,
      targetEmployeeIds: input.targetEmployeeIds,
      targetLocations: input.targetLocations,
      targetRoles: input.targetRoles,
    },
    input.allEmployees
  );

  const publishedCompanyScopes = computePublishedCompanyScopes(finalStatus, input.companyScope);
  const nowIso = new Date().toISOString();

  const payload = cleanObject({
    title: input.title.trim().slice(0, 160),
    description: input.description?.trim() ? input.description.trim().slice(0, 1000) : undefined,
    isPulse: Boolean(input.isPulse),
    pulseCadence: input.pulseCadence,
    isRecurring: Boolean(input.isRecurring),
    recurrenceDays:
      input.isRecurring && input.recurrenceDays ? Math.max(1, Math.min(365, input.recurrenceDays)) : undefined,
    seriesId: input.seriesId?.trim() || (input.isPulse ? id : undefined),
    periodLabel: input.periodLabel?.trim().slice(0, 60) || undefined,
    templateId: input.templateId?.trim().slice(0, 80) || undefined,
    companyScope: input.companyScope,
    publishedCompanyScopes,
    targetScope: input.targetScope,
    targetDepartments: input.targetDepartments?.length ? input.targetDepartments.slice(0, 40) : undefined,
    targetTeamManagerUids: input.targetTeamManagerUids?.length ? input.targetTeamManagerUids.slice(0, 60) : undefined,
    targetEmployeeIds: input.targetEmployeeIds?.length ? input.targetEmployeeIds.slice(0, 200) : undefined,
    targetLocations: input.targetLocations?.length ? input.targetLocations.slice(0, 20) : undefined,
    targetRoles: input.targetRoles?.length ? input.targetRoles.slice(0, 5) : undefined,
    isAnonymous: Boolean(input.isAnonymous),
    minAnonymityThreshold: minThresh,
    status: finalStatus,
    startDate: input.startDate,
    endDate: input.endDate,
    questions: sanitizedQuestions,
    eligibleCount,
    createdByUid: callerUid,
    createdByName: callerName,
    publishedAtIso: finalStatus === 'Active' || finalStatus === 'Scheduled' ? nowIso : undefined,
    updatedAt: serverTimestamp(),
  });

  try {
    const ref = doc(db, 'surveys', id);
    if (input.id) {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Survey not found.');
        const existing = snap.data() as SurveyDefinition;
        if (existing.status !== 'Draft' && existing.status !== 'Scheduled') {
          throw new Error('Only Draft or Scheduled surveys can have their questions or anonymity modified.');
        }
        tx.update(ref, payload);
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }

    if (finalStatus === 'Active' || finalStatus === 'Scheduled') {
      await dispatchSurveyLaunchNotifications({
        surveyId: id,
        title: input.title.trim(),
        isAnonymous: Boolean(input.isAnonymous),
        companyScope: input.companyScope,
        endDate: input.endDate,
        actor: input.actor,
      });
    }

    await writeAuditLog({
      actor: input.actor,
      action: input.id ? 'SURVEY_UPDATED' : 'SURVEY_CREATED',
      entityType: 'Survey',
      entityId: id,
      updatedValues: {
        title: input.title.trim(),
        status: finalStatus,
        companyScope: input.companyScope,
        isAnonymous: Boolean(input.isAnonymous),
        isPulse: Boolean(input.isPulse),
      },
      summary: `${input.id ? 'Updated' : 'Created'} ${input.isAnonymous ? 'anonymous ' : ''}survey "${input.title.trim()}" (${finalStatus}).`,
    });

    return {
      id,
      ...(payload as unknown as Omit<SurveyDefinition, 'id'>),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Draft') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, `surveys/${id}`);
  }
}

export async function transitionSurveyStatus(params: {
  survey: SurveyDefinition;
  nextStatus: SurveyStatus;
  actor: Employee;
  canManageSurveys: boolean;
  allEmployees?: Employee[];
}): Promise<void> {
  const isSuperAdmin = params.actor.role === 'super_admin';
  const isAllowedLeader = params.actor.role === 'team_leader' && params.canManageSurveys;
  if (!isSuperAdmin && !isAllowedLeader) {
    throw new Error('You do not have permission to change survey status.');
  }
  const actorCompany = normalizeCompanyId(params.actor.companyId);
  if (!isSuperAdmin && params.survey.companyScope !== actorCompany) {
    throw new Error('Cross-company survey management is restricted to Super Admin.');
  }

  const today = getTodayInTimezone('Asia/Kolkata');
  let resolvedNext = params.nextStatus;
  if (resolvedNext === 'Active' && params.survey.startDate > today) {
    resolvedNext = 'Scheduled';
  }

  const publishedCompanyScopes = computePublishedCompanyScopes(resolvedNext, params.survey.companyScope);
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: resolvedNext,
    publishedCompanyScopes,
    updatedAt: serverTimestamp(),
  };

  if (resolvedNext === 'Active' || resolvedNext === 'Scheduled') {
    patch.publishedAtIso = params.survey.publishedAtIso || nowIso;
    if (params.allEmployees) {
      patch.eligibleCount = countEligibleEmployeesForSurvey(params.survey, params.allEmployees);
    }
  }
  if (resolvedNext === 'Closed') {
    patch.closedAtIso = nowIso;
  }

  try {
    await updateDoc(doc(db, 'surveys', params.survey.id), patch);

    if (
      (resolvedNext === 'Active' || resolvedNext === 'Scheduled') &&
      params.survey.status !== 'Active' &&
      params.survey.status !== 'Scheduled'
    ) {
      await dispatchSurveyLaunchNotifications({
        surveyId: params.survey.id,
        title: params.survey.title,
        isAnonymous: params.survey.isAnonymous,
        companyScope: params.survey.companyScope,
        endDate: params.survey.endDate,
        actor: params.actor,
      });
    }

    await writeAuditLog({
      actor: params.actor,
      action: 'SURVEY_STATUS_CHANGED',
      entityType: 'Survey',
      entityId: params.survey.id,
      previousValues: { status: params.survey.status },
      updatedValues: { status: resolvedNext },
      summary: `Changed survey "${params.survey.title}" status from ${params.survey.status} to ${resolvedNext}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `surveys/${params.survey.id}`);
  }
}

export async function dispatchSurveyLaunchNotifications(params: {
  surveyId: string;
  title: string;
  isAnonymous: boolean;
  companyScope: SurveyCompanyScope;
  endDate: string;
  actor: Employee;
}): Promise<void> {
  const actorUid = auth.currentUser?.uid || params.actor.uid;
  const actorName = (params.actor.fullName || params.actor.email || 'HR Admin').slice(0, 120);
  const notifId = `hrn_srv_${params.surveyId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);

  const audienceType = params.companyScope === 'all' ? 'all_active' : 'company_all';
  try {
    await setDoc(
      doc(db, 'hrNotifications', notifId),
      cleanObject({
        category: 'survey',
        eventType: 'survey_launched',
        audienceType,
        targetCompanyId: params.companyScope === 'all' ? undefined : params.companyScope,
        targetPage: 'surveys',
        requestId: params.surveyId,
        employeeId: params.actor.id,
        employeeName: actorName,
        department: params.actor.department || 'HR',
        deadlineDate: params.endDate,
        title: params.isAnonymous ? `New Anonymous Survey: ${params.title.slice(0, 110)}` : `New Survey: ${params.title.slice(0, 120)}`,
        message: `Please complete "${params.title}" before ${params.endDate}.${params.isAnonymous ? ' Your responses are strictly anonymous.' : ''}`.slice(0, 400),
        actorUid,
        actorName,
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Survey launch notification warning:', err);
  }
}

export async function syncSurveyDeadlineNotification(params: {
  survey: SurveyDefinition;
  actor: Employee;
  hasCompleted: boolean;
}): Promise<void> {
  if (params.hasCompleted) return;
  const today = getTodayInTimezone('Asia/Kolkata');
  const effective = resolveEffectiveSurveyStatus(params.survey, today);
  if (effective !== 'Active' || !params.survey.endDate) return;

  const endMs = new Date(`${params.survey.endDate}T00:00:00Z`).getTime();
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();
  const diffDays = Math.round((endMs - todayMs) / 86400000);
  if (diffDays < 0 || diffDays > 2) return;

  const callerUid = auth.currentUser?.uid || params.actor.uid;
  const notifId = `hrn_srv_due_${params.survey.id}_${callerUid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const safeActorName = (params.actor.fullName || params.actor.email || 'Employee').slice(0, 120);
  const safeDepartment = (params.actor.department || 'General').slice(0, 80);
  try {
    await setDoc(
      doc(db, 'hrNotifications', notifId),
      cleanObject({
        category: 'survey',
        eventType: 'survey_deadline',
        audienceType: 'user',
        targetUid: callerUid,
        targetPage: 'surveys',
        requestId: params.survey.id,
        employeeId: params.actor.id,
        employeeName: safeActorName,
        department: safeDepartment,
        deadlineDate: params.survey.endDate,
        title: `Survey Deadline Reminder: ${params.survey.title.slice(0, 100)}`,
        message:
          diffDays === 0
            ? `Survey "${params.survey.title}" closes today (${params.survey.endDate}). Submit your feedback before closing.`
            : `Survey "${params.survey.title}" closes in ${diffDays} day${diffDays === 1 ? '' : 's'} (${params.survey.endDate}).`,
        actorUid: callerUid,
        actorName: safeActorName,
        createdAt: serverTimestamp(),
      })
    );
  } catch {
    // Deduped or safely ignored
  }
}

export async function saveSurveyDraft(params: {
  survey: SurveyDefinition;
  employee: Employee;
  answers: Record<string, SurveyAnswerValue>;
}): Promise<void> {
  const callerUid = auth.currentUser?.uid || params.employee.uid;
  const draftId = `${params.survey.id}_${callerUid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const companyId = normalizeCompanyId(params.employee.companyId);

  try {
    await setDoc(doc(db, 'surveyDrafts', draftId), {
      surveyId: params.survey.id,
      employeeUid: callerUid,
      companyId,
      answers: params.answers,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `surveyDrafts/${draftId}`);
  }
}

export async function submitSurveyResponse(params: {
  survey: SurveyDefinition;
  employee: Employee;
  answers: Record<string, SurveyAnswerValue>;
}): Promise<void> {
  const today = getTodayInTimezone(params.employee.timezone || 'Asia/Kolkata');
  const effectiveStatus = resolveEffectiveSurveyStatus(params.survey, today);
  if (effectiveStatus !== 'Active') {
    throw new Error(`This survey is currently ${effectiveStatus} and is not accepting submissions.`);
  }
  if (!isEmployeeTargetedBySurvey(params.survey, params.employee)) {
    throw new Error('You are not in the target audience for this survey.');
  }

  for (const q of params.survey.questions) {
    if (!q.mandatory) continue;
    const val = params.answers[q.id];
    const empty =
      val === undefined ||
      val === null ||
      val === '' ||
      (Array.isArray(val) && val.length === 0);
    if (empty) {
      throw new Error(`Please answer the mandatory question: "${q.title}"`);
    }
  }

  const callerUid = auth.currentUser?.uid || params.employee.uid;
  const companyId = normalizeCompanyId(params.employee.companyId);
  const participationId = `${params.survey.id}_${callerUid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const draftId = participationId;
  const submittedPeriod = today.slice(0, 7);

  // Random non-identifying ID for anonymous responses (contains NO uid or employeeId!)
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
  const responseId = params.survey.isAnonymous
    ? `resp_anon_${randomSuffix}`.slice(0, 128)
    : makeSafeId('resp_id');

  // Clean empty answers
  const cleanedAnswers: Record<string, SurveyAnswerValue> = {};
  for (const [k, v] of Object.entries(params.answers)) {
    if (v !== undefined && v !== null && v !== '' && (!Array.isArray(v) || v.length > 0)) {
      cleanedAnswers[k] = typeof v === 'string' ? v.trim().slice(0, 3000) : v;
    }
  }

  try {
    await runTransaction(db, async (tx) => {
      const partRef = doc(db, 'surveyParticipation', participationId);
      const partSnap = await tx.get(partRef);
      if (partSnap.exists()) {
        throw new Error('You have already submitted a response to this survey.');
      }

      const respRef = doc(db, 'surveyResponses', responseId);

      // Separate participation tracking (who submitted) from response content (what was answered).
      // For anonymous surveys: ZERO employeeId, employeeUid, employeeName, email, or exact timestamp!
      if (params.survey.isAnonymous) {
        tx.set(
          respRef,
          cleanObject({
            surveyId: params.survey.id,
            companyId,
            isAnonymous: true,
            answers: cleanedAnswers,
            departmentBucket: (params.employee.department || 'General').slice(0, 80),
            submittedPeriod,
          })
        );
      } else {
        tx.set(
          respRef,
          cleanObject({
            surveyId: params.survey.id,
            companyId,
            isAnonymous: false,
            answers: cleanedAnswers,
            departmentBucket: (params.employee.department || 'General').slice(0, 80),
            submittedPeriod,
            employeeId: params.employee.id,
            employeeUid: callerUid,
            employeeName: params.employee.fullName.slice(0, 120),
            department: (params.employee.department || 'General').slice(0, 80),
            createdAt: serverTimestamp(),
          })
        );
      }

      tx.set(partRef, {
        surveyId: params.survey.id,
        companyId,
        employeeId: params.employee.id,
        employeeUid: callerUid,
        employeeName: params.employee.fullName.slice(0, 120),
        department: (params.employee.department || 'General').slice(0, 80),
        status: 'Completed',
        submittedDate: today,
        createdAt: serverTimestamp(),
      });
    });

    // Clean up saved draft if present
    await deleteDoc(doc(db, 'surveyDrafts', draftId)).catch(() => {});

    // Note: Do NOT log anonymous survey submissions with responseId in auditLogs
    if (!params.survey.isAnonymous) {
      await writeAuditLog({
        actor: params.employee,
        action: 'SURVEY_SUBMITTED',
        entityType: 'SurveyParticipation',
        entityId: params.survey.id,
        updatedValues: { surveyTitle: params.survey.title },
        summary: `${params.employee.fullName} submitted survey "${params.survey.title}".`,
      });
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already submitted')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `surveyParticipation/${participationId}`);
  }
}

export async function fetchSurveyAnalyticsReport(params: {
  surveyId: string;
  companyId?: string;
  department?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<SurveyAnalyticsReport> {
  const res = await fetchWithAuthRetry('/api/surveys/analytics', {
    method: 'POST',
    body: JSON.stringify({
      surveyId: params.surveyId,
      companyId: params.companyId || 'all',
      department: params.department || 'all',
      dateFrom: params.dateFrom || '',
      dateTo: params.dateTo || '',
    }),
  });
  const ct = res.headers.get('content-type') || '';
  const body = ct.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok || !body?.report) {
    throw new Error(body?.error || `Could not load survey analytics (HTTP ${res.status}).`);
  }
  return body.report as SurveyAnalyticsReport;
}

export function exportSurveyReportExcel(report: SurveyAnalyticsReport): void {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const rowsHtml: string[] = [];
  rowsHtml.push(`<tr><th colspan="5" style="background:#111827;color:#ffffff;font-size:14px;">${esc(report.surveyTitle)} - Analytics Summary</th></tr>`);
  rowsHtml.push(`<tr><td><b>Total Responses</b></td><td>${report.totalResponses}</td><td><b>Participation Rate</b></td><td colspan="2">${report.participationRatePct}% (${report.totalResponses}/${report.eligibleCount})</td></tr>`);
  rowsHtml.push(`<tr><td><b>Anonymity Mode</b></td><td>${report.isAnonymous ? `Anonymous (min ${report.minThreshold})` : 'Named'}</td><td><b>Overall Satisfaction</b></td><td colspan="2">${report.belowThreshold ? esc(report.thresholdMessage) : report.overallSatisfactionPct !== null ? `${report.overallSatisfactionPct}% (${report.overallScoreOutOf5}/5)` : 'N/A'}</td></tr>`);

  if (!report.belowThreshold) {
    rowsHtml.push('<tr><td colspan="5"></td></tr>');
    rowsHtml.push('<tr style="background:#f3f4f6;"><th>Question</th><th>Type</th><th>Category</th><th>Responses</th><th>Score / Breakdown</th></tr>');
    for (const q of report.questionAnalytics) {
      const distText = q.distribution
        .filter((d) => d.count > 0)
        .map((d) => `${d.label}: ${d.count} (${d.percentage}%)`)
        .join(' | ');
      const scoreText =
        q.satisfactionPct !== null
          ? `${q.satisfactionPct}% (${q.averageScoreOutOf5}/5) - ${distText}`
          : distText || `${q.textResponses.length} written responses`;
      rowsHtml.push(
        `<tr><td>${esc(q.title)}</td><td>${esc(q.type)}</td><td>${esc(q.categoryTag)}</td><td>${q.responseCount}</td><td>${esc(scoreText)}</td></tr>`
      );
    }

    if (report.departmentBreakdown.length > 0) {
      rowsHtml.push('<tr><td colspan="5"></td></tr>');
      rowsHtml.push('<tr style="background:#f3f4f6;"><th>Department</th><th>Responses</th><th>Status</th><th colspan="2">Satisfaction %</th></tr>');
      for (const d of report.departmentBreakdown) {
        rowsHtml.push(
          `<tr><td>${esc(d.department)}</td><td>${d.suppressed ? `< ${report.minThreshold}` : d.responseCount}</td><td>${d.suppressed ? esc(d.suppressedReason) : 'Visible'}</td><td colspan="2">${d.suppressed ? 'Hidden for anonymity' : d.satisfactionPct !== null ? `${d.satisfactionPct}%` : 'N/A'}</td></tr>`
        );
      }
    }
  }

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /></head><body><table border="1" cellspacing="0" cellpadding="6">${rowsHtml.join('')}</table></body></html>`;
  const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${report.surveyTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}_analytics.xls`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
