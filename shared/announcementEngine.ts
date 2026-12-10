import { CompanyId, normalizeCompanyId } from './companyConfig.js';

export const ANNOUNCEMENT_CATEGORIES = [
  'General',
  'HR Updates',
  'Payroll Updates',
  'Attendance',
  'Holidays',
  'Company Events',
  'Important Notice',
  'Policy Updates',
  'Other',
] as const;

export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

export const ANNOUNCEMENT_EMOJI_OPTIONS = [
  { emoji: '👍', key: 'like', label: 'Like' },
  { emoji: '❤️', key: 'love', label: 'Love' },
  { emoji: '😂', key: 'funny', label: 'Haha' },
  { emoji: '🎉', key: 'celebrate', label: 'Celebrate' },
  { emoji: '👏', key: 'clap', label: 'Clap' },
  { emoji: '😮', key: 'wow', label: 'Wow' },
  { emoji: '🙏', key: 'thank_you', label: 'Thank You' },
] as const;

export type AnnouncementEmoji = (typeof ANNOUNCEMENT_EMOJI_OPTIONS)[number]['emoji'];

export const ALLOWED_ANNOUNCEMENT_EMOJIS: readonly string[] = ANNOUNCEMENT_EMOJI_OPTIONS.map(
  (o) => o.emoji
);

export function isAllowedAnnouncementEmoji(value: string): value is AnnouncementEmoji {
  return ALLOWED_ANNOUNCEMENT_EMOJIS.includes(value);
}

export type AnnouncementTargetScope =
  | 'all_company'
  | 'company'
  | 'departments'
  | 'teams'
  | 'employees';

export type AnnouncementCompanyScope = CompanyId | 'all';

export type AnnouncementStatus = 'Draft' | 'Scheduled' | 'Active' | 'Expired' | 'Archived';

export interface CompanyAnnouncement {
  id: string;
  title: string;
  message: string;
  category: AnnouncementCategory;
  companyScope: AnnouncementCompanyScope;
  publishedCompanyScopes: CompanyId[];
  targetScope: AnnouncementTargetScope;
  targetDepartments?: string[];
  targetTeamManagerUids?: string[];
  targetEmployeeIds?: string[];
  imageAssetId?: string;
  imageFileName?: string;
  attachmentAssetId?: string;
  attachmentFileName?: string;
  attachmentMimeType?: string;
  publishAtIso: string; // ISO datetime string
  expiryDate?: string; // YYYY-MM-DD
  isPinned: boolean;
  status: AnnouncementStatus;
  authorUid: string;
  authorEmployeeId: string;
  authorName: string;
  authorRole: string;
  authorDesignation: string;
  authorPhotoAssetId?: string;
  eligibleCount?: number;
  publishedAtIso?: string;
  archivedAtIso?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnnouncementReaction {
  id: string; // {announcementId}_{employeeUid}
  announcementId: string;
  companyId: CompanyId;
  employeeId: string;
  employeeUid: string;
  emoji: AnnouncementEmoji;
  updatedAt?: unknown;
}

export interface AnnouncementViewReceipt {
  id: string; // {announcementId}_{employeeUid}
  announcementId: string;
  companyId: CompanyId;
  employeeId: string;
  employeeUid: string;
  employeeName: string;
  department: string;
  viewedAtIso: string;
  viewedAt?: unknown;
}

export interface TargetableEmployeeLike {
  id: string;
  uid: string;
  companyId?: CompanyId;
  department: string;
  managerUid?: string;
  status: string;
  fullName: string;
  employeeCode: string;
  designation: string;
}

export function resolvePublishedCompanyScopes(scope: AnnouncementCompanyScope): CompanyId[] {
  if (scope === 'all') return ['talentgrade', 'mygrade'];
  return [normalizeCompanyId(scope)];
}

export function resolveEffectiveAnnouncementStatus(
  announcement: Pick<CompanyAnnouncement, 'status' | 'publishAtIso' | 'expiryDate'>,
  nowIso: string,
  todayIso: string
): AnnouncementStatus {
  if (announcement.status === 'Archived') return 'Archived';
  if (announcement.status === 'Draft') return 'Draft';
  if (announcement.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(announcement.expiryDate)) {
    if (announcement.expiryDate < todayIso) {
      return 'Expired';
    }
  }
  if (announcement.publishAtIso && announcement.publishAtIso > nowIso) {
    return 'Scheduled';
  }
  return 'Active';
}

export function isEmployeeTargetedByAnnouncement(
  announcement: Pick<
    CompanyAnnouncement,
    | 'companyScope'
    | 'publishedCompanyScopes'
    | 'targetScope'
    | 'targetDepartments'
    | 'targetTeamManagerUids'
    | 'targetEmployeeIds'
    | 'authorUid'
  >,
  emp: TargetableEmployeeLike
): boolean {
  if (emp.status !== 'Active') return false;
  const empCompany = normalizeCompanyId(emp.companyId);
  const scopes =
    Array.isArray(announcement.publishedCompanyScopes) && announcement.publishedCompanyScopes.length > 0
      ? announcement.publishedCompanyScopes
      : resolvePublishedCompanyScopes(announcement.companyScope);
  if (!scopes.includes(empCompany)) return false;

  if (announcement.targetScope === 'all_company' || announcement.targetScope === 'company') {
    return true;
  }
  if (announcement.targetScope === 'departments') {
    const depts = new Set(
      (announcement.targetDepartments || []).map((d) => d.trim().toLowerCase()).filter(Boolean)
    );
    return depts.has((emp.department || '').trim().toLowerCase());
  }
  if (announcement.targetScope === 'teams') {
    const managers = new Set((announcement.targetTeamManagerUids || []).filter(Boolean));
    return (
      (Boolean(emp.managerUid) && managers.has(emp.managerUid!)) || managers.has(emp.uid)
    );
  }
  if (announcement.targetScope === 'employees') {
    const ids = new Set((announcement.targetEmployeeIds || []).filter(Boolean));
    return ids.has(emp.id) || ids.has(emp.uid);
  }
  return true;
}

export function sortAnnouncementsForFeed<
  T extends Pick<CompanyAnnouncement, 'isPinned' | 'publishAtIso'>
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
      return a.isPinned ? -1 : 1;
    }
    return String(b.publishAtIso || '').localeCompare(String(a.publishAtIso || ''));
  });
}

export interface AnnouncementEngagementReport<E extends TargetableEmployeeLike> {
  targetedEmployees: E[];
  targetedCount: number;
  viewedCount: number;
  notViewedEmployees: E[];
  reactedEmployeeCount: number;
  totalReactions: number;
  reactionCounts: Record<AnnouncementEmoji, number>;
  viewRatePercent: number;
}

export function computeAnnouncementEngagement<E extends TargetableEmployeeLike>(params: {
  announcement: CompanyAnnouncement;
  employees: E[];
  views: AnnouncementViewReceipt[];
  reactions: AnnouncementReaction[];
}): AnnouncementEngagementReport<E> {
  const { announcement, employees, views, reactions } = params;
  const targetedEmployees = employees.filter((e) =>
    isEmployeeTargetedByAnnouncement(announcement, e)
  );
  const targetedUids = new Set(targetedEmployees.map((e) => e.uid).filter(Boolean));

  const viewedUids = new Set<string>();
  for (const v of views) {
    if (v.announcementId === announcement.id && v.employeeUid) {
      viewedUids.add(v.employeeUid);
    }
  }

  const notViewedEmployees = targetedEmployees.filter((e) => !viewedUids.has(e.uid));

  const reactionCounts = ANNOUNCEMENT_EMOJI_OPTIONS.reduce(
    (acc, item) => {
      acc[item.emoji] = 0;
      return acc;
    },
    {} as Record<AnnouncementEmoji, number>
  );

  const reactedUids = new Set<string>();
  let totalReactions = 0;
  for (const r of reactions) {
    if (r.announcementId !== announcement.id) continue;
    if (!isAllowedAnnouncementEmoji(r.emoji)) continue;
    reactionCounts[r.emoji] = (reactionCounts[r.emoji] || 0) + 1;
    reactedUids.add(r.employeeUid);
    totalReactions++;
  }

  const targetedCount = targetedEmployees.length;
  const viewedCount = Array.from(viewedUids).filter((u) => targetedUids.has(u) || targetedCount === 0).length;
  const viewRatePercent =
    targetedCount > 0 ? Math.min(100, Math.round((viewedCount / targetedCount) * 100)) : 0;

  return {
    targetedEmployees,
    targetedCount,
    viewedCount,
    notViewedEmployees,
    reactedEmployeeCount: reactedUids.size,
    totalReactions,
    reactionCounts,
    viewRatePercent,
  };
}
