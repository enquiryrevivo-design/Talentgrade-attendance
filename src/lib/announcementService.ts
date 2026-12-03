import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  AnnouncementCategory,
  AnnouncementCompanyScope,
  AnnouncementEmoji,
  AnnouncementReaction,
  AnnouncementStatus,
  AnnouncementTargetScope,
  AnnouncementViewReceipt,
  CompanyAnnouncement,
  CompanyId,
  CompanySettings,
  Employee,
  isAllowedAnnouncementEmoji,
  isEmployeeTargetedByAnnouncement,
  normalizeCompanyId,
  resolveEffectiveAnnouncementStatus,
  resolvePublishedCompanyScopes,
  sortAnnouncementsForFeed,
} from '../types/hr';
import {
  cleanObject,
  deleteMediaAsset,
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

export function canPostAnnouncements(
  employee: Employee | null | undefined,
  settings?: CompanySettings | null
): boolean {
  if (!employee) return false;
  if (employee.role === 'super_admin') return true;
  if (employee.role === 'team_leader' && settings?.teamLeaderPermissions?.canPostAnnouncements) {
    return true;
  }
  return false;
}

async function resolveClock(timezone = 'Asia/Kolkata'): Promise<{ iso: string; localDate: string }> {
  try {
    const c = await fetchServerTime(timezone);
    return { iso: c.iso, localDate: c.localDate };
  } catch {
    return { iso: new Date().toISOString(), localDate: getTodayInTimezone(timezone) };
  }
}

export async function fetchAnnouncementsForActor(
  actor: Employee,
  settings?: CompanySettings | null
): Promise<CompanyAnnouncement[]> {
  try {
    const actorCompanyId = normalizeCompanyId(actor.companyId);
    const isPoster = canPostAnnouncements(actor, settings);
    const clock = await resolveClock(actor.timezone || 'Asia/Kolkata');

    const map = new Map<string, CompanyAnnouncement>();
    if (actor.role === 'super_admin') {
      const snap = await getDocs(collection(db, 'companyAnnouncements'));
      for (const d of snap.docs) {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<CompanyAnnouncement, 'id'>) });
      }
    } else if (isPoster) {
      const [companySnap, feedSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'companyAnnouncements'),
            where('companyScope', '==', actorCompanyId)
          )
        ),
        getDocs(
          query(
            collection(db, 'companyAnnouncements'),
            where('publishedCompanyScopes', 'array-contains', actorCompanyId)
          )
        ),
      ]);
      for (const snap of [companySnap, feedSnap]) {
        for (const d of snap.docs) {
          map.set(d.id, { id: d.id, ...(d.data() as Omit<CompanyAnnouncement, 'id'>) });
        }
      }
    } else {
      const snap = await getDocs(
        query(
          collection(db, 'companyAnnouncements'),
          where('publishedCompanyScopes', 'array-contains', actorCompanyId)
        )
      );
      for (const d of snap.docs) {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<CompanyAnnouncement, 'id'>) });
      }
    }

    const list = Array.from(map.values()).filter((a) => {
      if (actor.role === 'super_admin') return true;
      const effectiveStatus = resolveEffectiveAnnouncementStatus(a, clock.iso, clock.localDate);
      if (isPoster && (a.companyScope === actorCompanyId || a.authorUid === actor.uid)) {
        return true;
      }
      return effectiveStatus === 'Active' && isEmployeeTargetedByAnnouncement(a, actor);
    });

    return sortAnnouncementsForFeed(list);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'companyAnnouncements');
  }
}

export async function fetchAnnouncementReactions(): Promise<AnnouncementReaction[]> {
  try {
    const snap = await getDocs(collection(db, 'announcementReactions'));
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AnnouncementReaction, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'announcementReactions');
  }
}

export async function fetchAnnouncementViewsForActor(
  actor: Employee,
  settings?: CompanySettings | null
): Promise<AnnouncementViewReceipt[]> {
  try {
    const isPoster = canPostAnnouncements(actor, settings);
    const q =
      actor.role === 'super_admin'
        ? collection(db, 'announcementViews')
        : isPoster
        ? query(
            collection(db, 'announcementViews'),
            where('companyId', '==', normalizeCompanyId(actor.companyId))
          )
        : query(collection(db, 'announcementViews'), where('employeeUid', '==', actor.uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AnnouncementViewReceipt, 'id'>) }))
      .sort((a, b) => timestampToMs(b.viewedAt) - timestampToMs(a.viewedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'announcementViews');
  }
}

async function emitAnnouncementNotifications(params: {
  announcement: CompanyAnnouncement;
  actor: Employee;
  employees: Employee[];
}): Promise<void> {
  const { announcement, actor, employees } = params;
  const isImportant = announcement.category === 'Important Notice';
  const eventType = isImportant ? 'announcement_important' : 'announcement_published';
  const titlePrefix = isImportant ? 'Important Notice: ' : 'Announcement: ';

  try {
    if (
      announcement.targetScope === 'all_company' ||
      announcement.targetScope === 'company'
    ) {
      if (announcement.companyScope === 'all') {
        await setDoc(
          doc(db, 'hrNotifications', `hrn_ann_${announcement.id}_all`),
          cleanObject({
            category: 'announcement',
            eventType,
            audienceType: 'all_active',
            targetPage: 'announcements',
            requestId: announcement.id,
            employeeId: actor.id,
            employeeCode: actor.employeeCode,
            employeeName: actor.fullName,
            department: announcement.category,
            deadlineDate: announcement.expiryDate || undefined,
            title: `${titlePrefix}${announcement.title}`.slice(0, 160),
            message: announcement.message.slice(0, 380),
            actorUid: actor.uid,
            actorName: actor.fullName,
            createdAt: serverTimestamp(),
          })
        );
      } else {
        const cid = normalizeCompanyId(announcement.companyScope);
        await setDoc(
          doc(db, 'hrNotifications', `hrn_ann_${announcement.id}_${cid}`),
          cleanObject({
            category: 'announcement',
            eventType,
            audienceType: 'company_all',
            targetCompanyId: cid,
            targetPage: 'announcements',
            requestId: announcement.id,
            employeeId: actor.id,
            employeeCode: actor.employeeCode,
            employeeName: actor.fullName,
            department: announcement.category,
            deadlineDate: announcement.expiryDate || undefined,
            title: `${titlePrefix}${announcement.title}`.slice(0, 160),
            message: announcement.message.slice(0, 380),
            actorUid: actor.uid,
            actorName: actor.fullName,
            createdAt: serverTimestamp(),
          })
        );
      }
      return;
    }

    // Targeted departments, teams, or specific employees -> deduplicated per-user notifications
    const targets = employees.filter(
      (e) => Boolean(e.uid) && isEmployeeTargetedByAnnouncement(announcement, e)
    );
    await Promise.all(
      targets.slice(0, 150).map((emp) =>
        setDoc(
          doc(db, 'hrNotifications', `hrn_ann_${announcement.id}_${emp.uid}`),
          cleanObject({
            category: 'announcement',
            eventType,
            audienceType: 'user',
            targetUid: emp.uid,
            targetCompanyId: normalizeCompanyId(emp.companyId),
            targetPage: 'announcements',
            requestId: announcement.id,
            employeeId: emp.id,
            employeeCode: emp.employeeCode,
            employeeName: emp.fullName,
            department: announcement.category,
            deadlineDate: announcement.expiryDate || undefined,
            title: `${titlePrefix}${announcement.title}`.slice(0, 160),
            message: announcement.message.slice(0, 380),
            actorUid: actor.uid,
            actorName: actor.fullName,
            createdAt: serverTimestamp(),
          })
        )
      )
    );
  } catch (err) {
    console.warn('Announcement notification warning:', err);
  }
}

export interface SaveAnnouncementInput {
  title: string;
  message: string;
  category: AnnouncementCategory;
  companyScope: AnnouncementCompanyScope;
  targetScope: AnnouncementTargetScope;
  targetDepartments?: string[];
  targetTeamManagerUids?: string[];
  targetEmployeeIds?: string[];
  imageAssetId?: string;
  imageFileName?: string;
  attachmentAssetId?: string;
  attachmentFileName?: string;
  attachmentMimeType?: string;
  publishAtIso?: string;
  expiryDate?: string;
  isPinned: boolean;
}

export async function saveAnnouncement(params: {
  actor: Employee;
  settings?: CompanySettings | null;
  employees: Employee[];
  existing?: CompanyAnnouncement | null;
  input: SaveAnnouncementInput;
  mode: 'draft' | 'publish';
}): Promise<CompanyAnnouncement> {
  const { actor, settings, employees, existing, input, mode } = params;
  if (!canPostAnnouncements(actor, settings)) {
    throw new Error('Only authorized administrators and Team Leaders can create or edit announcements.');
  }

  const title = input.title.trim();
  const message = input.message.trim();
  if (title.length < 2 || message.length < 2) {
    throw new Error('Title and announcement message are required.');
  }

  const actorCompanyId = normalizeCompanyId(actor.companyId);
  const companyScope: AnnouncementCompanyScope =
    actor.role === 'super_admin' ? input.companyScope : actorCompanyId;
  const publishedCompanyScopes: CompanyId[] = resolvePublishedCompanyScopes(companyScope);

  const clock = await resolveClock(actor.timezone || 'Asia/Kolkata');
  const publishAtIso = input.publishAtIso?.trim() || clock.iso;
  const expiryDate = input.expiryDate?.trim() || '';

  if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    throw new Error('Expiry date must be YYYY-MM-DD.');
  }

  const nextStatus: AnnouncementStatus =
    mode === 'draft'
      ? 'Draft'
      : publishAtIso > clock.iso
      ? 'Scheduled'
      : 'Active';

  const id = existing?.id || makeSafeId('ann');

  const draftShape: CompanyAnnouncement = {
    id,
    title,
    message,
    category: input.category,
    companyScope,
    publishedCompanyScopes,
    targetScope: input.targetScope,
    targetDepartments: input.targetDepartments?.filter(Boolean),
    targetTeamManagerUids: input.targetTeamManagerUids?.filter(Boolean),
    targetEmployeeIds: input.targetEmployeeIds?.filter(Boolean),
    imageAssetId: input.imageAssetId || undefined,
    imageFileName: input.imageFileName || undefined,
    attachmentAssetId: input.attachmentAssetId || undefined,
    attachmentFileName: input.attachmentFileName || undefined,
    attachmentMimeType: input.attachmentMimeType || undefined,
    publishAtIso,
    expiryDate: expiryDate || undefined,
    isPinned: Boolean(input.isPinned),
    status: nextStatus,
    authorUid: existing?.authorUid || actor.uid,
    authorEmployeeId: existing?.authorEmployeeId || actor.id,
    authorName: existing?.authorName || actor.fullName,
    authorRole: existing?.authorRole || actor.role,
    authorDesignation: existing?.authorDesignation || actor.designation,
    authorPhotoAssetId: existing?.authorPhotoAssetId || actor.profilePhotoAssetId || undefined,
    publishedAtIso:
      nextStatus === 'Active' ? existing?.publishedAtIso || clock.iso : existing?.publishedAtIso,
  };

  const eligibleCount = employees.filter((e) =>
    isEmployeeTargetedByAnnouncement(draftShape, e)
  ).length;

  const payload = cleanObject({
    title: draftShape.title,
    message: draftShape.message,
    category: draftShape.category,
    companyScope: draftShape.companyScope,
    publishedCompanyScopes: draftShape.publishedCompanyScopes,
    targetScope: draftShape.targetScope,
    targetDepartments: draftShape.targetDepartments?.length ? draftShape.targetDepartments : undefined,
    targetTeamManagerUids: draftShape.targetTeamManagerUids?.length
      ? draftShape.targetTeamManagerUids
      : undefined,
    targetEmployeeIds: draftShape.targetEmployeeIds?.length ? draftShape.targetEmployeeIds : undefined,
    imageAssetId: draftShape.imageAssetId,
    imageFileName: draftShape.imageFileName,
    attachmentAssetId: draftShape.attachmentAssetId,
    attachmentFileName: draftShape.attachmentFileName,
    attachmentMimeType: draftShape.attachmentMimeType,
    publishAtIso: draftShape.publishAtIso,
    expiryDate: draftShape.expiryDate,
    isPinned: draftShape.isPinned,
    status: nextStatus,
    authorUid: draftShape.authorUid,
    authorEmployeeId: draftShape.authorEmployeeId,
    authorName: draftShape.authorName,
    authorRole: draftShape.authorRole,
    authorDesignation: draftShape.authorDesignation,
    authorPhotoAssetId: draftShape.authorPhotoAssetId,
    eligibleCount,
    publishedAtIso: draftShape.publishedAtIso,
    updatedAt: serverTimestamp(),
  });

  try {
    if (existing) {
      await updateDoc(doc(db, 'companyAnnouncements', id), payload);
    } else {
      await setDoc(doc(db, 'companyAnnouncements', id), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }

    await writeAuditLog({
      actor,
      action: existing ? 'UPDATE_COMPANY_ANNOUNCEMENT' : 'CREATE_COMPANY_ANNOUNCEMENT',
      entityType: 'CompanyAnnouncement',
      entityId: id,
      updatedValues: {
        title,
        category: input.category,
        companyScope,
        status: nextStatus,
        isPinned: Boolean(input.isPinned),
      },
      summary: `${actor.fullName} ${existing ? 'updated' : 'created'} announcement "${title}" (${nextStatus}).`,
    });

    const justWentActive =
      nextStatus === 'Active' && (!existing || existing.status === 'Draft' || existing.status === 'Archived');
    if (justWentActive) {
      await emitAnnouncementNotifications({
        announcement: draftShape,
        actor,
        employees,
      });
    }

    return { ...draftShape, eligibleCount };
  } catch (err) {
    handleFirestoreError(
      err,
      existing ? OperationType.UPDATE : OperationType.CREATE,
      `companyAnnouncements/${id}`
    );
  }
}

export async function toggleAnnouncementPin(
  announcement: CompanyAnnouncement,
  actor: Employee
): Promise<void> {
  try {
    const nextPinned = !announcement.isPinned;
    await updateDoc(doc(db, 'companyAnnouncements', announcement.id), {
      isPinned: nextPinned,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actor,
      action: nextPinned ? 'PIN_ANNOUNCEMENT' : 'UNPIN_ANNOUNCEMENT',
      entityType: 'CompanyAnnouncement',
      entityId: announcement.id,
      summary: `${actor.fullName} ${nextPinned ? 'pinned' : 'unpinned'} "${announcement.title}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `companyAnnouncements/${announcement.id}`);
  }
}

export async function archiveAnnouncement(
  announcement: CompanyAnnouncement,
  actor: Employee
): Promise<void> {
  try {
    const clock = await resolveClock(actor.timezone || 'Asia/Kolkata');
    await updateDoc(doc(db, 'companyAnnouncements', announcement.id), {
      status: 'Archived',
      isPinned: false,
      archivedAtIso: clock.iso,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actor,
      action: 'ARCHIVE_ANNOUNCEMENT',
      entityType: 'CompanyAnnouncement',
      entityId: announcement.id,
      summary: `${actor.fullName} archived announcement "${announcement.title}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `companyAnnouncements/${announcement.id}`);
  }
}

export async function deleteAnnouncement(
  announcement: CompanyAnnouncement,
  actor: Employee
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'companyAnnouncements', announcement.id));
    if (announcement.imageAssetId) {
      await deleteMediaAsset(announcement.imageAssetId);
    }
    if (announcement.attachmentAssetId) {
      await deleteMediaAsset(announcement.attachmentAssetId);
    }
    await writeAuditLog({
      actor,
      action: 'DELETE_ANNOUNCEMENT',
      entityType: 'CompanyAnnouncement',
      entityId: announcement.id,
      summary: `${actor.fullName} permanently deleted announcement "${announcement.title}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `companyAnnouncements/${announcement.id}`);
  }
}

/**
 * Strictly toggles or updates a single emoji reaction per (announcementId, employeeUid).
 * Only the 7 allowed emojis are accepted. No comments or text replies are supported.
 */
export async function toggleAnnouncementReaction(params: {
  announcement: CompanyAnnouncement;
  employee: Employee;
  emoji: AnnouncementEmoji;
}): Promise<'added' | 'changed' | 'removed'> {
  const { announcement, employee, emoji } = params;
  if (!isAllowedAnnouncementEmoji(emoji)) {
    throw new Error('Selected emoji reaction is not supported.');
  }

  const reactionId = `${announcement.id}_${employee.uid}`;
  const ref = doc(db, 'announcementReactions', reactionId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const prev = snap.data() as Omit<AnnouncementReaction, 'id'>;
      if (prev.emoji === emoji) {
        await deleteDoc(ref);
        return 'removed';
      }
      await setDoc(ref, {
        announcementId: announcement.id,
        companyId: normalizeCompanyId(employee.companyId),
        employeeId: employee.id,
        employeeUid: employee.uid,
        emoji,
        updatedAt: serverTimestamp(),
      });
      return 'changed';
    }

    await setDoc(ref, {
      announcementId: announcement.id,
      companyId: normalizeCompanyId(employee.companyId),
      employeeId: employee.id,
      employeeUid: employee.uid,
      emoji,
      updatedAt: serverTimestamp(),
    });
    return 'added';
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `announcementReactions/${reactionId}`);
  }
}

export async function recordAnnouncementView(params: {
  announcement: CompanyAnnouncement;
  employee: Employee;
}): Promise<void> {
  const { announcement, employee } = params;
  if (!employee.uid) return;
  const viewId = `${announcement.id}_${employee.uid}`;
  const ref = doc(db, 'announcementViews', viewId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    await setDoc(ref, {
      announcementId: announcement.id,
      companyId: normalizeCompanyId(employee.companyId),
      employeeId: employee.id,
      employeeUid: employee.uid,
      employeeName: employee.fullName,
      department: employee.department,
      viewedAtIso: new Date().toISOString(),
      viewedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Announcement view receipt warning:', err);
  }
}
