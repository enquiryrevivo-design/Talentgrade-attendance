import { CompanyId, normalizeCompanyId } from './companyConfig.js';

export const MIN_ANONYMITY_THRESHOLD = 5;

export type SurveyUserRole = 'super_admin' | 'team_leader' | 'employee';

export interface SurveyTargetEmployee {
  id: string;
  uid: string;
  companyId?: CompanyId;
  department: string;
  managerUid?: string;
  location?: string;
  role: SurveyUserRole;
  status: string;
}

export type SurveyQuestionType =
  | 'multiple_choice'
  | 'single_selection'
  | 'multiple_selection'
  | 'rating_5'
  | 'rating_10'
  | 'star_rating'
  | 'yes_no'
  | 'text_feedback'
  | 'long_form'
  | 'likert'
  | 'dropdown';

export type SurveyStatus = 'Draft' | 'Scheduled' | 'Active' | 'Paused' | 'Closed' | 'Archived';

export type SurveyTargetScope =
  | 'all'
  | 'company'
  | 'departments'
  | 'teams'
  | 'groups'
  | 'locations'
  | 'roles'
  | 'custom'
  | 'employees';

export type SurveyCompanyScope = 'all' | CompanyId;

export type SurveyPulseCadence = 'one_time' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'custom';

export type PulseCategory =
  | 'general'
  | 'work_satisfaction'
  | 'team_communication'
  | 'leadership'
  | 'workload'
  | 'workplace_environment'
  | 'work_life_balance'
  | 'engagement'
  | 'motivation';

export const PULSE_CATEGORY_LABELS: Record<PulseCategory, string> = {
  general: 'General Feedback',
  work_satisfaction: 'Work Satisfaction',
  team_communication: 'Team Communication',
  leadership: 'Leadership',
  workload: 'Workload',
  workplace_environment: 'Workplace Environment',
  work_life_balance: 'Work-Life Balance',
  engagement: 'Engagement',
  motivation: 'Motivation',
};

export const SURVEY_QUESTION_TYPE_LABELS: Record<SurveyQuestionType, string> = {
  multiple_choice: 'Multiple Choice',
  single_selection: 'Single Selection',
  multiple_selection: 'Multiple Selection',
  rating_5: 'Rating Scale (1-5)',
  rating_10: 'Rating Scale (1-10)',
  star_rating: 'Star Rating (1-5)',
  yes_no: 'Yes / No',
  text_feedback: 'Text Feedback',
  long_form: 'Long-Form Response',
  likert: 'Likert Scale',
  dropdown: 'Dropdown',
};

export const DEFAULT_LIKERT_OPTIONS = [
  'Strongly Disagree',
  'Disagree',
  'Neutral',
  'Agree',
  'Strongly Agree',
];

export interface SurveyQuestion {
  id: string;
  type: SurveyQuestionType;
  title: string;
  description?: string;
  mandatory: boolean;
  options?: string[];
  categoryTag?: PulseCategory;
}

export interface SurveyDefinition {
  id: string;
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
  targetRoles?: SurveyUserRole[];
  isAnonymous: boolean;
  minAnonymityThreshold: number;
  status: SurveyStatus;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  questions: SurveyQuestion[];
  eligibleCount: number;
  createdByUid: string;
  createdByName: string;
  publishedAtIso?: string;
  closedAtIso?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SurveyAnswerValue = string | number | boolean | string[];

export interface SurveyDraft {
  id: string;
  surveyId: string;
  employeeUid: string;
  companyId: CompanyId;
  answers: Record<string, SurveyAnswerValue>;
  updatedAt?: unknown;
}

export interface SurveyParticipation {
  id: string;
  surveyId: string;
  companyId: CompanyId;
  employeeId: string;
  employeeUid: string;
  employeeName: string;
  department: string;
  status: 'Completed';
  submittedDate: string; // YYYY-MM-DD
  createdAt?: unknown;
}

export interface SurveyResponse {
  id: string;
  surveyId: string;
  companyId: CompanyId;
  isAnonymous: boolean;
  answers: Record<string, SurveyAnswerValue>;
  departmentBucket?: string;
  submittedPeriod: string; // YYYY-MM (never exact timestamp for anonymous safety)
  // Non-anonymous fields ONLY (forbidden in Firestore rules when isAnonymous == true):
  employeeId?: string;
  employeeUid?: string;
  employeeName?: string;
  department?: string;
  createdAt?: unknown;
}

export interface SurveyTemplateDefinition {
  id: string;
  name: string;
  description: string;
  pulseCadence: SurveyPulseCadence;
  recommendedAnonymous: boolean;
  questions: Omit<SurveyQuestion, 'id'>[];
}

export const PULSE_SURVEY_TEMPLATES: SurveyTemplateDefinition[] = [
  {
    id: 'pulse_weekly_check',
    name: 'Weekly Engagement & Workload Pulse',
    description: 'Fast 4-question weekly pulse checking satisfaction, workload, motivation, and team blockers.',
    pulseCadence: 'weekly',
    recommendedAnonymous: true,
    questions: [
      {
        type: 'star_rating',
        title: 'How satisfied are you with your work week overall?',
        description: 'Rate from 1 (very dissatisfied) to 5 (very satisfied).',
        mandatory: true,
        categoryTag: 'work_satisfaction',
      },
      {
        type: 'likert',
        title: 'My current workload feels manageable and sustainable.',
        mandatory: true,
        options: [...DEFAULT_LIKERT_OPTIONS],
        categoryTag: 'workload',
      },
      {
        type: 'rating_5',
        title: 'How motivated and energized did you feel about your work this week?',
        mandatory: true,
        categoryTag: 'motivation',
      },
      {
        type: 'text_feedback',
        title: 'What is one thing that would improve your week next week?',
        mandatory: false,
        categoryTag: 'engagement',
      },
    ],
  },
  {
    id: 'pulse_monthly_leadership',
    name: 'Monthly Leadership & Communication Pulse',
    description: 'Monthly check-in on team communication, leadership clarity, workplace environment, and work-life balance.',
    pulseCadence: 'monthly',
    recommendedAnonymous: true,
    questions: [
      {
        type: 'likert',
        title: 'Communication within my team is clear, timely, and collaborative.',
        mandatory: true,
        options: [...DEFAULT_LIKERT_OPTIONS],
        categoryTag: 'team_communication',
      },
      {
        type: 'likert',
        title: 'Leadership provides clear direction and listens to feedback.',
        mandatory: true,
        options: [...DEFAULT_LIKERT_OPTIONS],
        categoryTag: 'leadership',
      },
      {
        type: 'rating_5',
        title: 'How healthy is your current work-life balance?',
        mandatory: true,
        categoryTag: 'work_life_balance',
      },
      {
        type: 'rating_5',
        title: 'How supportive and comfortable is your workplace environment?',
        mandatory: true,
        categoryTag: 'workplace_environment',
      },
      {
        type: 'long_form',
        title: 'Share any candid feedback or suggestions for leadership and HR.',
        mandatory: false,
        categoryTag: 'leadership',
      },
    ],
  },
  {
    id: 'pulse_8_pillar',
    name: '8-Pillar Employee Satisfaction & Engagement Survey',
    description: 'Comprehensive survey covering all 8 core employee satisfaction dimensions plus overall eNPS.',
    pulseCadence: 'quarterly',
    recommendedAnonymous: true,
    questions: [
      {
        type: 'rating_10',
        title: 'How likely are you to recommend working at this company to a friend or colleague?',
        description: '0-10 scale (Employee Net Promoter indicator).',
        mandatory: true,
        categoryTag: 'engagement',
      },
      {
        type: 'rating_5',
        title: 'Overall work satisfaction in your current role',
        mandatory: true,
        categoryTag: 'work_satisfaction',
      },
      {
        type: 'likert',
        title: 'Team communication helps me get my work done effectively.',
        mandatory: true,
        options: [...DEFAULT_LIKERT_OPTIONS],
        categoryTag: 'team_communication',
      },
      {
        type: 'likert',
        title: 'Managers and leadership support my growth and recognize contributions.',
        mandatory: true,
        options: [...DEFAULT_LIKERT_OPTIONS],
        categoryTag: 'leadership',
      },
      {
        type: 'likert',
        title: 'My workload expectations and deadlines are fair.',
        mandatory: true,
        options: [...DEFAULT_LIKERT_OPTIONS],
        categoryTag: 'workload',
      },
      {
        type: 'star_rating',
        title: 'Rate your physical/remote workplace environment and tools.',
        mandatory: true,
        categoryTag: 'workplace_environment',
      },
      {
        type: 'star_rating',
        title: 'Rate your work-life balance over the past month.',
        mandatory: true,
        categoryTag: 'work_life_balance',
      },
      {
        type: 'rating_5',
        title: 'How motivated do you feel to do your best work every day?',
        mandatory: true,
        categoryTag: 'motivation',
      },
      {
        type: 'long_form',
        title: 'What are we doing well, and what should we prioritize improving?',
        mandatory: false,
        categoryTag: 'general',
      },
    ],
  },
  {
    id: 'onboarding_30_day',
    name: 'New Joiner 30-Day Onboarding Feedback',
    description: 'Check in with newly joined employees on orientation clarity, IT readiness, and manager support.',
    pulseCadence: 'custom',
    recommendedAnonymous: false,
    questions: [
      {
        type: 'star_rating',
        title: 'How smooth was your overall onboarding experience?',
        mandatory: true,
        categoryTag: 'workplace_environment',
      },
      {
        type: 'yes_no',
        title: 'Were your laptop, email, and system accounts ready on time?',
        mandatory: true,
        categoryTag: 'workplace_environment',
      },
      {
        type: 'likert',
        title: 'My manager and HR coordinator clearly explained my role and expectations.',
        mandatory: true,
        options: [...DEFAULT_LIKERT_OPTIONS],
        categoryTag: 'leadership',
      },
      {
        type: 'long_form',
        title: 'What could have made your first 30 days even better?',
        mandatory: false,
        categoryTag: 'general',
      },
    ],
  },
];

export function resolveEffectiveSurveyStatus(
  survey: Pick<SurveyDefinition, 'status' | 'startDate' | 'endDate'>,
  todayIso: string
): SurveyStatus {
  if (
    survey.status === 'Draft' ||
    survey.status === 'Paused' ||
    survey.status === 'Closed' ||
    survey.status === 'Archived'
  ) {
    return survey.status;
  }
  if (survey.endDate && todayIso > survey.endDate) {
    return 'Closed';
  }
  if (survey.startDate && todayIso < survey.startDate) {
    return 'Scheduled';
  }
  return 'Active';
}

export function isEmployeeTargetedBySurvey(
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
  employee: SurveyTargetEmployee
): boolean {
  if (employee.status !== 'Active') return false;

  const empCompany = normalizeCompanyId(employee.companyId);
  if (survey.companyScope !== 'all' && survey.companyScope !== empCompany) {
    return false;
  }

  switch (survey.targetScope) {
    case 'all':
    case 'company':
      return true;
    case 'departments': {
      const depts = survey.targetDepartments || [];
      return depts.length === 0 || depts.includes(employee.department);
    }
    case 'teams': {
      const mgrs = survey.targetTeamManagerUids || [];
      return (
        mgrs.length === 0 ||
        (Boolean(employee.managerUid) && mgrs.includes(employee.managerUid!)) ||
        mgrs.includes(employee.uid)
      );
    }
    case 'locations': {
      const locs = survey.targetLocations || [];
      return locs.length === 0 || (Boolean(employee.location) && locs.includes(employee.location!));
    }
    case 'roles': {
      const roles = survey.targetRoles || [];
      return roles.length === 0 || roles.includes(employee.role);
    }
    case 'custom':
    case 'employees': {
      const ids = survey.targetEmployeeIds || [];
      return ids.length === 0 || ids.includes(employee.id);
    }
    case 'groups': {
      const ids = survey.targetEmployeeIds || [];
      const locs = survey.targetLocations || [];
      const roles = survey.targetRoles || [];
      const matchId = ids.length === 0 || ids.includes(employee.id);
      const matchLoc = locs.length === 0 || (Boolean(employee.location) && locs.includes(employee.location!));
      const matchRole = roles.length === 0 || roles.includes(employee.role);
      return matchId && matchLoc && matchRole;
    }
    default:
      return true;
  }
}

export type SentimentLabel = 'Positive' | 'Neutral' | 'Negative';

const POSITIVE_WORDS = new Set([
  'great', 'good', 'excellent', 'amazing', 'awesome', 'helpful', 'supportive', 'clear',
  'smooth', 'happy', 'love', 'enjoy', 'friendly', 'collaborative', 'transparent', 'fair',
  'balanced', 'flexible', 'appreciate', 'appreciated', 'motivated', 'productive', 'fantastic',
  'wonderful', 'welcoming', 'well', 'best', 'positive', 'organized', 'responsive', 'fast',
  'satisfied', 'improving', 'improved', 'strong', 'kind', 'respectful', 'trust', 'growth',
]);

const NEGATIVE_WORDS = new Set([
  'bad', 'poor', 'slow', 'confusing', 'confused', 'unclear', 'overwhelmed', 'stress',
  'stressed', 'stressful', 'burnout', 'burnt', 'toxic', 'unfair', 'broken', 'delay',
  'delayed', 'hard', 'difficult', 'lack', 'missing', 'frustrated', 'frustrating', 'tired',
  'exhausted', 'micromanage', 'micromanagement', 'ignored', 'issue', 'issues', 'problem',
  'problems', 'worst', 'terrible', 'horrible', 'disappointed', 'unhappy', 'overworked',
  'underpaid', 'communication', 'gap', 'bottleneck', 'blocker', 'blockers',
]);

export function classifyTextSentiment(text: string): SentimentLabel {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 'Neutral';

  let score = 0;
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : '';
    const negated = prev === 'not' || prev === 'no' || prev === 'never' || prev === 'hardly';
    if (POSITIVE_WORDS.has(w)) {
      score += negated ? -1 : 1;
    } else if (NEGATIVE_WORDS.has(w)) {
      score += negated ? 1 : -1;
    }
  }
  if (score > 0) return 'Positive';
  if (score < 0) return 'Negative';
  return 'Neutral';
}

export function normalizeAnswerToPercent(
  question: SurveyQuestion,
  answer: SurveyAnswerValue | undefined
): number | null {
  if (answer === undefined || answer === null || answer === '') return null;
  if (question.type === 'rating_5' || question.type === 'star_rating') {
    const n = Number(answer);
    if (!Number.isFinite(n) || n < 1 || n > 5) return null;
    return ((n - 1) / 4) * 100;
  }
  if (question.type === 'rating_10') {
    const n = Number(answer);
    if (!Number.isFinite(n) || n < 0 || n > 10) return null;
    return (n / 10) * 100;
  }
  if (question.type === 'yes_no') {
    if (answer === true || answer === 'Yes' || answer === 'yes') return 100;
    if (answer === false || answer === 'No' || answer === 'no') return 0;
    return null;
  }
  if (question.type === 'likert') {
    const opts = question.options && question.options.length > 1 ? question.options : DEFAULT_LIKERT_OPTIONS;
    const idx = opts.findIndex((o) => o === String(answer));
    if (idx >= 0) {
      return (idx / (opts.length - 1)) * 100;
    }
  }
  return null;
}

export interface QuestionOptionStat {
  label: string;
  count: number;
  percentage: number;
}

export interface QuestionAnalyticsItem {
  questionId: string;
  title: string;
  type: SurveyQuestionType;
  categoryTag: PulseCategory;
  responseCount: number;
  averageScoreOutOf5: number | null;
  satisfactionPct: number | null;
  distribution: QuestionOptionStat[];
  textResponses: {
    text: string;
    sentiment: SentimentLabel;
    respondentName?: string;
    department?: string;
  }[];
}

export interface DepartmentBreakdownItem {
  department: string;
  responseCount: number;
  suppressed: boolean;
  suppressedReason?: string;
  satisfactionPct: number | null;
}

export interface CompanyBreakdownItem {
  companyId: CompanyId;
  responseCount: number;
  suppressed: boolean;
  suppressedReason?: string;
  satisfactionPct: number | null;
}

export interface CategoryScoreItem {
  category: PulseCategory;
  label: string;
  satisfactionPct: number;
  responseCount: number;
}

export interface SentimentTrendItem {
  period: string;
  positive: number;
  neutral: number;
  negative: number;
  total: number;
}

export interface SatisfactionTrendPoint {
  period: string;
  label: string;
  satisfactionPct: number;
  responseCount: number;
}

export interface SurveyAnalyticsReport {
  surveyId: string;
  surveyTitle: string;
  isAnonymous: boolean;
  minThreshold: number;
  belowThreshold: boolean;
  thresholdMessage?: string;
  totalResponses: number;
  eligibleCount: number;
  participationRatePct: number;
  overallSatisfactionPct: number | null;
  overallScoreOutOf5: number | null;
  sentimentSummary: {
    positive: number;
    neutral: number;
    negative: number;
    total: number;
  };
  sentimentTrends: SentimentTrendItem[];
  categoryScores: CategoryScoreItem[];
  questionAnalytics: QuestionAnalyticsItem[];
  departmentBreakdown: DepartmentBreakdownItem[];
  companyBreakdown: CompanyBreakdownItem[];
  periodTrends: SatisfactionTrendPoint[];
}

function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function computeSurveyAnalyticsReport(params: {
  survey: SurveyDefinition;
  responses: SurveyResponse[];
  participationsCount: number;
  historicalSeriesSurveys?: { survey: SurveyDefinition; responses: SurveyResponse[] }[];
}): SurveyAnalyticsReport {
  const { survey, responses, participationsCount, historicalSeriesSurveys } = params;
  const minThreshold = survey.isAnonymous
    ? Math.max(MIN_ANONYMITY_THRESHOLD, Number(survey.minAnonymityThreshold || MIN_ANONYMITY_THRESHOLD))
    : 1;

  const totalResponses = responses.length;
  const eligibleCount = Math.max(0, Number(survey.eligibleCount || 0));
  const participationBase = Math.max(participationsCount, totalResponses);
  const participationRatePct =
    eligibleCount > 0 ? Math.min(100, Math.round((participationBase / eligibleCount) * 1000) / 10) : 0;

  if (survey.isAnonymous && totalResponses < minThreshold) {
    return {
      surveyId: survey.id,
      surveyTitle: survey.title,
      isAnonymous: true,
      minThreshold,
      belowThreshold: true,
      thresholdMessage: 'Not enough responses to protect anonymity.',
      totalResponses,
      eligibleCount,
      participationRatePct,
      overallSatisfactionPct: null,
      overallScoreOutOf5: null,
      sentimentSummary: { positive: 0, neutral: 0, negative: 0, total: 0 },
      sentimentTrends: [],
      categoryScores: [],
      questionAnalytics: [],
      departmentBreakdown: [],
      companyBreakdown: [],
      periodTrends: [],
    };
  }

  const allScores: number[] = [];
  const categoryAccumulator = new Map<PulseCategory, number[]>();
  const sentimentCounts = { positive: 0, neutral: 0, negative: 0, total: 0 };
  const sentimentByPeriod = new Map<string, { positive: number; neutral: number; negative: number }>();

  const questionAnalytics: QuestionAnalyticsItem[] = survey.questions.map((q) => {
    const qCategory: PulseCategory = q.categoryTag || 'general';
    const qScores: number[] = [];
    const optionCounts = new Map<string, number>();
    const rawTexts: {
      text: string;
      sentiment: SentimentLabel;
      respondentName?: string;
      department?: string;
    }[] = [];

    if (q.type === 'rating_5' || q.type === 'star_rating') {
      for (const n of ['1', '2', '3', '4', '5']) optionCounts.set(n, 0);
    } else if (q.type === 'rating_10') {
      for (let i = 1; i <= 10; i++) optionCounts.set(String(i), 0);
    } else if (q.type === 'yes_no') {
      optionCounts.set('Yes', 0);
      optionCounts.set('No', 0);
    } else if (q.type === 'likert') {
      const opts = q.options && q.options.length > 0 ? q.options : DEFAULT_LIKERT_OPTIONS;
      opts.forEach((o) => optionCounts.set(o, 0));
    } else if (q.options) {
      q.options.forEach((o) => optionCounts.set(o, 0));
    }

    let qResponseCount = 0;

    for (const r of responses) {
      const val = r.answers?.[q.id];
      if (val === undefined || val === null || val === '' || (Array.isArray(val) && val.length === 0)) {
        continue;
      }
      qResponseCount++;

      const pct = normalizeAnswerToPercent(q, val);
      if (pct !== null) {
        qScores.push(pct);
        allScores.push(pct);
        const bucket = categoryAccumulator.get(qCategory) || [];
        bucket.push(pct);
        categoryAccumulator.set(qCategory, bucket);
      }

      if (q.type === 'text_feedback' || q.type === 'long_form') {
        const text = String(val).trim();
        if (text) {
          const sent = classifyTextSentiment(text);
          sentimentCounts.total++;
          if (sent === 'Positive') sentimentCounts.positive++;
          else if (sent === 'Negative') sentimentCounts.negative++;
          else sentimentCounts.neutral++;

          const periodKey = r.submittedPeriod || survey.startDate.slice(0, 7);
          const pEntry = sentimentByPeriod.get(periodKey) || { positive: 0, neutral: 0, negative: 0 };
          if (sent === 'Positive') pEntry.positive++;
          else if (sent === 'Negative') pEntry.negative++;
          else pEntry.neutral++;
          sentimentByPeriod.set(periodKey, pEntry);

          rawTexts.push({
            text,
            sentiment: sent,
            respondentName: survey.isAnonymous ? undefined : r.employeeName,
            department: survey.isAnonymous ? undefined : r.department,
          });
        }
      } else if (Array.isArray(val)) {
        for (const item of val) {
          const key = String(item);
          optionCounts.set(key, (optionCounts.get(key) || 0) + 1);
        }
      } else if (q.type === 'yes_no') {
        const key = val === true || val === 'Yes' || val === 'yes' ? 'Yes' : 'No';
        optionCounts.set(key, (optionCounts.get(key) || 0) + 1);
      } else {
        const key = String(val);
        optionCounts.set(key, (optionCounts.get(key) || 0) + 1);
      }
    }

    const distTotal = q.type === 'multiple_selection' ? Math.max(1, qResponseCount) : Math.max(1, qResponseCount);
    const distribution: QuestionOptionStat[] = Array.from(optionCounts.entries()).map(([label, count]) => ({
      label,
      count,
      percentage: qResponseCount > 0 ? Math.round((count / distTotal) * 1000) / 10 : 0,
    }));

    const avgPct =
      qScores.length > 0 ? Math.round((qScores.reduce((a, b) => a + b, 0) / qScores.length) * 10) / 10 : null;
    const avgOutOf5 = avgPct !== null ? Math.round(((avgPct / 100) * 4 + 1) * 100) / 100 : null;

    return {
      questionId: q.id,
      title: q.title,
      type: q.type,
      categoryTag: qCategory,
      responseCount: qResponseCount,
      averageScoreOutOf5: avgOutOf5,
      satisfactionPct: avgPct,
      distribution,
      textResponses: survey.isAnonymous
        ? deterministicShuffle(rawTexts, `${survey.id}_${q.id}_${totalResponses}`)
        : rawTexts,
    };
  });

  const overallSatisfactionPct =
    allScores.length > 0 ? Math.round((allScores.reduce((a, b) => a + b, 0) / allScores.length) * 10) / 10 : null;
  const overallScoreOutOf5 =
    overallSatisfactionPct !== null
      ? Math.round(((overallSatisfactionPct / 100) * 4 + 1) * 100) / 100
      : null;

  const categoryScores: CategoryScoreItem[] = Array.from(categoryAccumulator.entries()).map(([cat, vals]) => ({
    category: cat,
    label: PULSE_CATEGORY_LABELS[cat] || cat,
    satisfactionPct: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
    responseCount: vals.length,
  }));

  // Department-level breakdown (suppress small groups for anonymous surveys!)
  const byDept = new Map<string, SurveyResponse[]>();
  for (const r of responses) {
    const dept = (r.department || r.departmentBucket || 'General').trim() || 'General';
    const list = byDept.get(dept) || [];
    list.push(r);
    byDept.set(dept, list);
  }
  const departmentBreakdown: DepartmentBreakdownItem[] = Array.from(byDept.entries())
    .map(([department, list]) => {
      if (survey.isAnonymous && list.length < minThreshold) {
        return {
          department,
          responseCount: list.length,
          suppressed: true,
          suppressedReason: `Hidden (< ${minThreshold} responses to protect anonymity)`,
          satisfactionPct: null,
        };
      }
      const scores: number[] = [];
      for (const r of list) {
        for (const q of survey.questions) {
          const pct = normalizeAnswerToPercent(q, r.answers?.[q.id]);
          if (pct !== null) scores.push(pct);
        }
      }
      return {
        department,
        responseCount: list.length,
        suppressed: false,
        satisfactionPct:
          scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
      };
    })
    .sort((a, b) => b.responseCount - a.responseCount);

  // Company-level breakdown (suppress small company groups for anonymous surveys!)
  const byCompany = new Map<CompanyId, SurveyResponse[]>();
  for (const r of responses) {
    const cid = normalizeCompanyId(r.companyId);
    const list = byCompany.get(cid) || [];
    list.push(r);
    byCompany.set(cid, list);
  }
  const companyBreakdown: CompanyBreakdownItem[] = Array.from(byCompany.entries()).map(([companyId, list]) => {
    if (survey.isAnonymous && list.length < minThreshold) {
      return {
        companyId,
        responseCount: list.length,
        suppressed: true,
        suppressedReason: `Hidden (< ${minThreshold} responses to protect anonymity)`,
        satisfactionPct: null,
      };
    }
    const scores: number[] = [];
    for (const r of list) {
      for (const q of survey.questions) {
        const pct = normalizeAnswerToPercent(q, r.answers?.[q.id]);
        if (pct !== null) scores.push(pct);
      }
    }
    return {
      companyId,
      responseCount: list.length,
      suppressed: false,
      satisfactionPct:
        scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
    };
  });

  const sentimentTrends: SentimentTrendItem[] = Array.from(sentimentByPeriod.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, counts]) => ({
      period,
      ...counts,
      total: counts.positive + counts.neutral + counts.negative,
    }));

  // Period trends across recurring pulse surveys OR submission periods
  const periodTrends: SatisfactionTrendPoint[] = [];
  if (historicalSeriesSurveys && historicalSeriesSurveys.length > 0) {
    const sorted = [...historicalSeriesSurveys].sort((a, b) =>
      a.survey.startDate.localeCompare(b.survey.startDate)
    );
    for (const item of sorted) {
      const thresh = item.survey.isAnonymous
        ? Math.max(MIN_ANONYMITY_THRESHOLD, item.survey.minAnonymityThreshold || MIN_ANONYMITY_THRESHOLD)
        : 1;
      if (item.responses.length < thresh) continue;
      const sc: number[] = [];
      for (const r of item.responses) {
        for (const q of item.survey.questions) {
          const pct = normalizeAnswerToPercent(q, r.answers?.[q.id]);
          if (pct !== null) sc.push(pct);
        }
      }
      if (sc.length > 0) {
        periodTrends.push({
          period: item.survey.startDate.slice(0, 7),
          label: item.survey.periodLabel || item.survey.startDate,
          satisfactionPct: Math.round((sc.reduce((a, b) => a + b, 0) / sc.length) * 10) / 10,
          responseCount: item.responses.length,
        });
      }
    }
  } else {
    const byPeriod = new Map<string, number[]>();
    const countByPeriod = new Map<string, number>();
    for (const r of responses) {
      const p = r.submittedPeriod || survey.startDate.slice(0, 7);
      countByPeriod.set(p, (countByPeriod.get(p) || 0) + 1);
      const list = byPeriod.get(p) || [];
      for (const q of survey.questions) {
        const pct = normalizeAnswerToPercent(q, r.answers?.[q.id]);
        if (pct !== null) list.push(pct);
      }
      byPeriod.set(p, list);
    }
    for (const [period, sc] of Array.from(byPeriod.entries()).sort(([a], [b]) => a.localeCompare(b))) {
      const cnt = countByPeriod.get(period) || 0;
      if (survey.isAnonymous && cnt < minThreshold) continue;
      if (sc.length > 0) {
        periodTrends.push({
          period,
          label: period,
          satisfactionPct: Math.round((sc.reduce((a, b) => a + b, 0) / sc.length) * 10) / 10,
          responseCount: cnt,
        });
      }
    }
  }

  return {
    surveyId: survey.id,
    surveyTitle: survey.title,
    isAnonymous: survey.isAnonymous,
    minThreshold,
    belowThreshold: false,
    totalResponses,
    eligibleCount,
    participationRatePct,
    overallSatisfactionPct,
    overallScoreOutOf5,
    sentimentSummary: sentimentCounts,
    sentimentTrends,
    categoryScores,
    questionAnalytics,
    departmentBreakdown,
    companyBreakdown,
    periodTrends,
  };
}
