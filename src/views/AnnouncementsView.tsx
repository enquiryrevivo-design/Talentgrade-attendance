import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BarChart2,
  CalendarClock,
  Download,
  Edit3,
  Eye,
  FileText,
  Image as ImageIcon,
  Megaphone,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAvailability } from '../context/AvailabilityContext';
import { useToast } from '../components/Toast';
import { CompanyBadge } from '../components/CompanyBadge';
import { AvailabilityBadge } from '../components/AvailabilityBadge';
import {
  ANNOUNCEMENT_CATEGORIES,
  ANNOUNCEMENT_EMOJI_OPTIONS,
  AnnouncementCategory,
  AnnouncementCompanyScope,
  AnnouncementEmoji,
  AnnouncementReaction,
  AnnouncementStatus,
  AnnouncementTargetScope,
  AnnouncementViewReceipt,
  CompanyAnnouncement,
  CompanyId,
  computeAnnouncementEngagement,
  Department,
  Employee,
  MediaAsset,
  normalizeCompanyId,
  resolveEffectiveAnnouncementStatus,
} from '../types/hr';
import {
  compressImageFile,
  fetchAllEmployees,
  fetchMediaAsset,
  getDepartments,
  getTodayInTimezone,
  uploadMediaAsset,
} from '../lib/hrService';
import {
  archiveAnnouncement,
  canPostAnnouncements,
  deleteAnnouncement,
  fetchAnnouncementReactions,
  fetchAnnouncementsForActor,
  fetchAnnouncementViewsForActor,
  recordAnnouncementView,
  saveAnnouncement,
  toggleAnnouncementPin,
  toggleAnnouncementReaction,
} from '../lib/announcementService';

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function AnnouncementsView() {
  const { employee, settings } = useAuth();
  const { getResolvedForEmployee, nowMs: availNowMs } = useAvailability();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [announcements, setAnnouncements] = useState<CompanyAnnouncement[]>([]);
  const [reactions, setReactions] = useState<AnnouncementReaction[]>([]);
  const [views, setViews] = useState<AnnouncementViewReceipt[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [assetCache, setAssetCache] = useState<Record<string, MediaAsset>>({});

  // Feed & Management Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AnnouncementCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AnnouncementStatus>('all');
  const [companyFilter, setCompanyFilter] = useState<'all' | AnnouncementCompanyScope>('all');
  const [authorFilter, setAuthorFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  // Create / Edit Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<CompanyAnnouncement | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('General');
  const [companyScope, setCompanyScope] = useState<AnnouncementCompanyScope>('talentgrade');
  const [targetScope, setTargetScope] = useState<AnnouncementTargetScope>('all_company');
  const [targetDepartments, setTargetDepartments] = useState<string[]>([]);
  const [targetTeamManagers, setTargetTeamManagers] = useState<string[]>([]);
  const [targetEmployeeIds, setTargetEmployeeIds] = useState<string[]>([]);
  const [publishMode, setPublishMode] = useState<'now' | 'schedule'>('now');
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [imageAssetId, setImageAssetId] = useState('');
  const [imageFileName, setImageFileName] = useState('');
  const [attachmentAssetId, setAttachmentAssetId] = useState('');
  const [attachmentFileName, setAttachmentFileName] = useState('');
  const [attachmentMimeType, setAttachmentMimeType] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saving, setSaving] = useState(false);

  // Engagement Analytics Modal (posters/admin only)
  const [engagementTarget, setEngagementTarget] = useState<CompanyAnnouncement | null>(null);
  const [engagementSearch, setEngagementSearch] = useState('');

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<CompanyAnnouncement | null>(null);

  // Document/Image Lightbox
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);

  const isPoster = canPostAnnouncements(employee, settings);
  const isSuperAdmin = employee?.role === 'super_admin';

  const todayIso = useMemo(
    () => getTodayInTimezone(employee?.timezone || 'Asia/Kolkata'),
    [employee?.timezone]
  );

  const loadAssetsBatch = useCallback(async (assetIds: string[]) => {
    const unique = Array.from(new Set(assetIds.filter(Boolean)));
    if (unique.length === 0) return;
    const loaded: Record<string, MediaAsset> = {};
    await Promise.all(
      unique.map(async (id) => {
        const asset = await fetchMediaAsset(id);
        if (asset) loaded[id] = asset;
      })
    );
    if (Object.keys(loaded).length > 0) {
      setAssetCache((prev) => ({ ...prev, ...loaded }));
    }
  }, []);

  const loadData = useCallback(async () => {
    if (!employee) return;
    setLoading(true);
    try {
      const [annList, reactList, viewList, empList, deptList] = await Promise.all([
        fetchAnnouncementsForActor(employee, settings),
        fetchAnnouncementReactions(),
        fetchAnnouncementViewsForActor(employee, settings),
        isPoster ? fetchAllEmployees(employee, true) : Promise.resolve([employee]),
        isPoster ? getDepartments() : Promise.resolve([]),
      ]);

      setAnnouncements(annList);
      setReactions(reactList);
      setViews(viewList);
      setEmployees(empList);
      setDepartments(deptList);

      const mediaIds: string[] = [];
      for (const a of annList) {
        if (a.authorPhotoAssetId) mediaIds.push(a.authorPhotoAssetId);
        if (a.imageAssetId) mediaIds.push(a.imageAssetId);
        if (a.attachmentAssetId) mediaIds.push(a.attachmentAssetId);
      }
      void loadAssetsBatch(mediaIds);

      // Record read receipts for active announcements displayed in employee feed
      const nowIso = new Date().toISOString();
      const recordedSet = new Set(
        viewList.filter((v) => v.employeeUid === employee.uid).map((v) => v.announcementId)
      );
      for (const ann of annList) {
        if (
          resolveEffectiveAnnouncementStatus(ann, nowIso, todayIso) === 'Active' &&
          !recordedSet.has(ann.id)
        ) {
          void recordAnnouncementView({ announcement: ann, employee });
        }
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not load announcements', 'error');
    } finally {
      setLoading(false);
    }
  }, [employee, settings, isPoster, todayIso, loadAssetsBatch, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const nowIso = new Date().toISOString();

  const annotatedAnnouncements = useMemo(
    () =>
      announcements.map((a) => ({
        ...a,
        effectiveStatus: resolveEffectiveAnnouncementStatus(a, nowIso, todayIso),
      })),
    [announcements, nowIso, todayIso]
  );

  // Poster Analytics Summary
  const posterMetrics = useMemo(() => {
    const published = annotatedAnnouncements.filter(
      (a) => a.effectiveStatus === 'Active' || a.effectiveStatus === 'Scheduled'
    ).length;
    const scheduled = annotatedAnnouncements.filter((a) => a.effectiveStatus === 'Scheduled').length;
    const active = annotatedAnnouncements.filter((a) => a.effectiveStatus === 'Active').length;
    const archived = annotatedAnnouncements.filter(
      (a) => a.effectiveStatus === 'Archived' || a.effectiveStatus === 'Expired'
    ).length;
    const totalViews = views.length;
    const totalReactions = reactions.length;
    return { published, scheduled, active, archived, totalViews, totalReactions };
  }, [annotatedAnnouncements, views.length, reactions.length]);

  const filteredFeed = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return annotatedAnnouncements.filter((a) => {
      if (!isPoster && a.effectiveStatus !== 'Active') return false;
      if (isPoster && statusFilter !== 'all' && a.effectiveStatus !== statusFilter) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (isPoster && companyFilter !== 'all' && a.companyScope !== companyFilter) return false;
      if (isPoster && authorFilter !== 'all' && a.authorUid !== authorFilter) return false;
      if (dateFilter && !String(a.publishAtIso || '').startsWith(dateFilter)) return false;
      if (
        q &&
        !a.title.toLowerCase().includes(q) &&
        !a.message.toLowerCase().includes(q) &&
        !a.authorName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    annotatedAnnouncements,
    isPoster,
    statusFilter,
    categoryFilter,
    companyFilter,
    authorFilter,
    dateFilter,
    searchQuery,
  ]);

  const scopedEmployees = useMemo(() => {
    const active = employees.filter((e) => e.status === 'Active');
    if (companyScope === 'all') return active;
    return active.filter((e) => normalizeCompanyId(e.companyId) === companyScope);
  }, [employees, companyScope]);

  const uniqueDepts = useMemo(
    () =>
      Array.from(
        new Set([
          ...departments.map((d) => d.name),
          ...scopedEmployees.map((e) => e.department).filter(Boolean),
        ])
      ).sort(),
    [departments, scopedEmployees]
  );

  const uniqueTeamLeaders = useMemo(
    () => scopedEmployees.filter((e) => e.role === 'team_leader' || e.role === 'super_admin'),
    [scopedEmployees]
  );

  const openCreateModal = () => {
    if (!employee) return;
    setEditingAnnouncement(null);
    setTitle('');
    setMessage('');
    setCategory('General');
    setCompanyScope(isSuperAdmin ? 'all' : normalizeCompanyId(employee.companyId));
    setTargetScope('all_company');
    setTargetDepartments([]);
    setTargetTeamManagers([]);
    setTargetEmployeeIds([]);
    setPublishMode('now');
    setScheduleDateTime('');
    setExpiryDate('');
    setIsPinned(false);
    setImageAssetId('');
    setImageFileName('');
    setAttachmentAssetId('');
    setAttachmentFileName('');
    setAttachmentMimeType('');
    setEditorOpen(true);
  };

  const openEditModal = (ann: CompanyAnnouncement) => {
    setEditingAnnouncement(ann);
    setTitle(ann.title);
    setMessage(ann.message);
    setCategory(ann.category);
    setCompanyScope(ann.companyScope);
    setTargetScope(ann.targetScope);
    setTargetDepartments(ann.targetDepartments || []);
    setTargetTeamManagers(ann.targetTeamManagerUids || []);
    setTargetEmployeeIds(ann.targetEmployeeIds || []);
    const isFuture = ann.publishAtIso > new Date().toISOString();
    setPublishMode(isFuture ? 'schedule' : 'now');
    setScheduleDateTime(isFuture ? ann.publishAtIso.slice(0, 16) : '');
    setExpiryDate(ann.expiryDate || '');
    setIsPinned(Boolean(ann.isPinned));
    setImageAssetId(ann.imageAssetId || '');
    setImageFileName(ann.imageFileName || '');
    setAttachmentAssetId(ann.attachmentAssetId || '');
    setAttachmentFileName(ann.attachmentFileName || '');
    setAttachmentMimeType(ann.attachmentMimeType || '');
    setEditorOpen(true);
  };

  const handleUploadImage = async (file: File) => {
    if (!employee) return;
    setUploadingMedia(true);
    try {
      const compressed = await compressImageFile(file, 960);
      const id = await uploadMediaAsset({
        ownerUid: employee.uid,
        companyId: companyScope === 'all' ? undefined : companyScope,
        assetType: 'announcement_attachment',
        fileName: file.name,
        mimeType: 'image/jpeg',
        dataUrl: compressed,
      });
      setImageAssetId(id);
      setImageFileName(file.name);
      await loadAssetsBatch([id]);
      showToast('Announcement banner image attached.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Image upload failed', 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleUploadAttachment = async (file: File) => {
    if (!employee) return;
    if (file.size > 500 * 1024) {
      showToast('Document attachment must be under 500 KB.', 'error');
      return;
    }
    setUploadingMedia(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result);
        const id = await uploadMediaAsset({
          ownerUid: employee.uid,
          companyId: companyScope === 'all' ? undefined : companyScope,
          assetType: 'announcement_attachment',
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataUrl,
        });
        setAttachmentAssetId(id);
        setAttachmentFileName(file.name);
        setAttachmentMimeType(file.type || 'application/octet-stream');
        await loadAssetsBatch([id]);
        showToast('Document attached.', 'success');
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Attachment upload failed', 'error');
      } finally {
        setUploadingMedia(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (mode: 'draft' | 'publish') => {
    if (!employee) return;
    setSaving(true);
    try {
      let publishAtIso = new Date().toISOString();
      if (mode === 'publish' && publishMode === 'schedule') {
        if (!scheduleDateTime) {
          throw new Error('Please choose a scheduled publish date and time.');
        }
        const parsed = new Date(scheduleDateTime);
        if (Number.isNaN(parsed.getTime())) {
          throw new Error('Invalid publish date/time.');
        }
        publishAtIso = parsed.toISOString();
      } else if (editingAnnouncement && mode === 'draft') {
        publishAtIso = editingAnnouncement.publishAtIso;
      }

      await saveAnnouncement({
        actor: employee,
        settings,
        employees,
        existing: editingAnnouncement,
        mode,
        input: {
          title,
          message,
          category,
          companyScope,
          targetScope,
          targetDepartments,
          targetTeamManagerUids: targetTeamManagers,
          targetEmployeeIds,
          imageAssetId,
          imageFileName,
          attachmentAssetId,
          attachmentFileName,
          attachmentMimeType,
          publishAtIso,
          expiryDate,
          isPinned,
        },
      });

      showToast(
        mode === 'draft'
          ? 'Announcement saved as draft.'
          : publishMode === 'schedule'
          ? 'Announcement scheduled.'
          : 'Announcement published!',
        'success'
      );
      setEditorOpen(false);
      await loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not save announcement', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEmojiClick = async (ann: CompanyAnnouncement, emoji: AnnouncementEmoji) => {
    if (!employee) return;
    const reactionId = `${ann.id}_${employee.uid}`;
    const prevReactions = reactions;
    const existingMine = reactions.find((r) => r.id === reactionId);

    // Optimistic UI update
    if (existingMine && existingMine.emoji === emoji) {
      setReactions((prev) => prev.filter((r) => r.id !== reactionId));
    } else if (existingMine) {
      setReactions((prev) =>
        prev.map((r) => (r.id === reactionId ? { ...r, emoji } : r))
      );
    } else {
      setReactions((prev) => [
        ...prev,
        {
          id: reactionId,
          announcementId: ann.id,
          companyId: normalizeCompanyId(employee.companyId),
          employeeId: employee.id,
          employeeUid: employee.uid,
          emoji,
        },
      ]);
    }

    try {
      await toggleAnnouncementReaction({ announcement: ann, employee, emoji });
    } catch (err: unknown) {
      setReactions(prevReactions);
      showToast(err instanceof Error ? err.message : 'Could not save reaction', 'error');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!employee || !deleteTarget) return;
    try {
      await deleteAnnouncement(deleteTarget, employee);
      showToast('Announcement deleted.', 'info');
      setDeleteTarget(null);
      await loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  if (!employee) return null;

  const uniqueAuthors = Array.from(
    new Map(announcements.map((a) => [a.authorUid, a.authorName])).entries()
  );

  const engagementReport = engagementTarget
    ? computeAnnouncementEngagement({
        announcement: engagementTarget,
        employees,
        views,
        reactions,
      })
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-semibold">Company Announcements</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Official HR notices, policy updates, holidays, and company broadcasts with quick emoji reactions
          </p>
        </div>

        {isPoster && (
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            New Announcement
          </button>
        )}
      </div>

      {/* Poster Engagement Analytics Cards */}
      {isPoster && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Published', value: posterMetrics.published, cls: 'text-zinc-950 dark:text-zinc-100' },
            { label: 'Active Now', value: posterMetrics.active, cls: 'text-emerald-700 dark:text-emerald-400' },
            { label: 'Scheduled', value: posterMetrics.scheduled, cls: 'text-blue-700 dark:text-blue-400' },
            { label: 'Archived / Expired', value: posterMetrics.archived, cls: 'text-zinc-500' },
            { label: 'Total Views', value: posterMetrics.totalViews, cls: 'text-zinc-950 dark:text-zinc-100' },
            { label: 'Total Reactions', value: posterMetrics.totalReactions, cls: 'text-[#B5121B] dark:text-red-400' },
          ].map((c) => (
            <div
              key={c.label}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 tg-card-hover"
            >
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{c.label}</div>
              {loading ? (
                <div className="h-7 w-12 rounded tg-shimmer mt-1.5" />
              ) : (
                <div className={`text-2xl font-bold font-mono tabular-nums mt-1 ${c.cls}`}>
                  {c.value}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search announcements by title, message, or author..."
              className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            />
          </div>

          {isPoster && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | AnnouncementStatus)}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
              >
                <option value="all">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Scheduled">Scheduled</option>
                <option value="Draft">Draft</option>
                <option value="Expired">Expired</option>
                <option value="Archived">Archived</option>
              </select>

              {isSuperAdmin && (
                <select
                  value={companyFilter}
                  onChange={(e) =>
                    setCompanyFilter(e.target.value as 'all' | AnnouncementCompanyScope)
                  }
                  className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                >
                  <option value="all">All Scopes</option>
                  <option value="talentgrade">TalentGrade Only</option>
                  <option value="mygrade">MyGrade Only</option>
                </select>
              )}

              <select
                value={authorFilter}
                onChange={(e) => setAuthorFilter(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
              >
                <option value="all">All Authors</option>
                {uniqueAuthors.map(([uid, name]) => (
                  <option key={uid} value={uid}>
                    {name}
                  </option>
                ))}
              </select>

              <input
                type="month"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
              />
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
              categoryFilter === 'all'
                ? 'bg-zinc-950 text-white dark:bg-white dark:text-black'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            All Categories
          </button>
          {ANNOUNCEMENT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#B5121B] text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Announcements Feed */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl tg-shimmer" />
          ))}
        </div>
      ) : filteredFeed.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-12 text-center space-y-2">
          <Megaphone className="w-9 h-9 text-zinc-300 dark:text-zinc-700 mx-auto" />
          <p className="text-sm font-semibold">No announcements to show</p>
          <p className="text-xs text-zinc-500">
            Company updates, HR notices, and broadcasts will appear here once published.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredFeed.map((ann) => {
            const isImportant = ann.category === 'Important Notice';
            const authorPhoto = ann.authorPhotoAssetId
              ? assetCache[ann.authorPhotoAssetId]?.dataUrl
              : undefined;
            const bannerAsset = ann.imageAssetId ? assetCache[ann.imageAssetId] : undefined;
            const docAsset = ann.attachmentAssetId ? assetCache[ann.attachmentAssetId] : undefined;

            const annReactions = reactions.filter((r) => r.announcementId === ann.id);
            const myReaction = annReactions.find((r) => r.employeeUid === employee.uid);
            const annViews = views.filter((v) => v.announcementId === ann.id);

            const canEditThis =
              isSuperAdmin ||
              (isPoster && normalizeCompanyId(employee.companyId) === ann.companyScope);

            return (
              <article
                key={ann.id}
                className={`bg-white dark:bg-zinc-900 rounded-2xl border p-5 sm:p-6 space-y-4 transition-all ${
                  isImportant
                    ? 'border-[#B5121B]/50 ring-1 ring-[#B5121B]/20'
                    : ann.isPinned
                    ? 'border-zinc-400 dark:border-zinc-600'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                {/* Card Header: Author & Metadata */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {authorPhoto ? (
                      <img
                        src={authorPhoto}
                        alt={ann.authorName}
                        className="w-10 h-10 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-zinc-950 text-white dark:bg-zinc-800 flex items-center justify-center text-xs font-semibold shrink-0">
                        {getInitials(ann.authorName)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                          {ann.authorName}
                        </span>
                        {(() => {
                          const authorAvail = getResolvedForEmployee({
                            id: ann.authorEmployeeId,
                            uid: ann.authorUid,
                          });
                          return authorAvail ? (
                            <AvailabilityBadge
                              resolved={authorAvail}
                              nowMs={availNowMs}
                              size="xs"
                            />
                          ) : null;
                        })()}
                        <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[10px] font-medium text-zinc-600 dark:text-zinc-300">
                          {ann.authorDesignation || ann.authorRole}
                        </span>
                        {ann.companyScope !== 'all' ? (
                          <CompanyBadge companyId={ann.companyScope} />
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-zinc-950 text-white dark:bg-white dark:text-black text-[10px] font-semibold">
                            All Companies
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono mt-0.5">
                        {new Date(ann.publishAtIso).toLocaleString()}
                        {ann.expiryDate ? ` · Expires ${ann.expiryDate}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Badges & Poster Controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ann.isPinned && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 text-[10px] font-semibold">
                        <Pin className="w-3 h-3" />
                        Pinned
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                        isImportant
                          ? 'bg-[#B5121B] text-white'
                          : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {ann.category}
                    </span>
                    {isPoster && ann.effectiveStatus !== 'Active' && (
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300 text-[10px] font-semibold">
                        {ann.effectiveStatus}
                      </span>
                    )}
                  </div>
                </div>

                {/* Announcement Title & Body */}
                <div className="space-y-2">
                  <h2 className="text-lg font-display font-semibold text-zinc-950 dark:text-zinc-100">
                    {ann.title}
                  </h2>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
                    {ann.message}
                  </p>
                </div>

                {/* Optional Image Banner */}
                {bannerAsset && (
                  <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
                    <img
                      src={bannerAsset.dataUrl}
                      alt={ann.imageFileName || ann.title}
                      onClick={() => setPreviewAsset(bannerAsset)}
                      className="w-full max-h-[360px] object-cover cursor-pointer hover:opacity-95 transition-opacity"
                    />
                  </div>
                )}

                {/* Optional Document Attachment */}
                {ann.attachmentAssetId && (
                  <div>
                    <button
                      type="button"
                      onClick={async () => {
                        const a = docAsset || (await fetchMediaAsset(ann.attachmentAssetId!));
                        if (a) setPreviewAsset(a);
                        else showToast('Attachment unavailable.', 'error');
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-medium hover:border-[#B5121B]"
                    >
                      <Paperclip className="w-3.5 h-3.5 text-[#B5121B]" />
                      <span>{ann.attachmentFileName || 'View Attachment'}</span>
                    </button>
                  </div>
                )}

                {/* STRICT EMOJI REACTION BAR ONLY (NO COMMENTS OR TEXT REPLIES) */}
                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Emoji reactions">
                    {ANNOUNCEMENT_EMOJI_OPTIONS.map((opt) => {
                      const count = annReactions.filter((r) => r.emoji === opt.emoji).length;
                      const isMine = myReaction?.emoji === opt.emoji;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          title={opt.label}
                          onClick={() => handleEmojiClick(ann, opt.emoji)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-full border text-xs inline-flex items-center gap-1.5 transition-all active:scale-95 ${
                            isMine
                              ? 'border-[#B5121B] bg-red-50 text-[#B5121B] dark:bg-red-950/40 dark:text-red-300 font-semibold shadow-sm'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-600'
                          }`}
                        >
                          <span className="text-sm leading-none">{opt.emoji}</span>
                          {count > 0 && (
                            <span className="font-mono tabular-nums text-[11px]">{count}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Poster-Only Engagement & Management Controls */}
                  {canEditThis && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setEngagementTarget(ann);
                          setEngagementSearch('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1 font-medium"
                      >
                        <BarChart2 className="w-3.5 h-3.5 text-[#B5121B]" />
                        Engagement ({annViews.length} views)
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await toggleAnnouncementPin(ann, employee);
                          await loadData();
                        }}
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        title={ann.isPinned ? 'Unpin' : 'Pin to top'}
                      >
                        {ann.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(ann)}
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        title="Edit announcement"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {ann.effectiveStatus !== 'Archived' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await archiveAnnouncement(ann, employee);
                            showToast('Announcement archived.', 'info');
                            await loadData();
                          }}
                          className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                          title="Archive"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ann)}
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[#B5121B] hover:bg-red-50 dark:hover:bg-red-950/30"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {editorOpen && isPoster && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-3xl max-h-[90dvh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden tg-modal-panel"
          >
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-display font-semibold">
                  {editingAnnouncement ? 'Edit Announcement' : 'Create Company Announcement'}
                </h2>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  One-way company broadcast. Employees can respond with emoji reactions only.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              <div>
                <label className="block font-medium mb-1">Announcement Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Updated Holiday Schedule & Payroll Cutoff"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  >
                    {ANNOUNCEMENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium mb-1">Company Scope *</label>
                  <select
                    disabled={!isSuperAdmin}
                    value={companyScope}
                    onChange={(e) => {
                      setCompanyScope(e.target.value as AnnouncementCompanyScope);
                      setTargetDepartments([]);
                      setTargetTeamManagers([]);
                      setTargetEmployeeIds([]);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 disabled:opacity-75"
                  >
                    {isSuperAdmin && <option value="all">All Companies (TalentGrade + MyGrade)</option>}
                    <option value="talentgrade">TalentGrade</option>
                    <option value="mygrade">MyGrade</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium mb-1">Message / Broadcast Content *</label>
                <textarea
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write the official company announcement clearly..."
                  className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                />
              </div>

              {/* Audience Targeting */}
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-3">
                <label className="block font-semibold">Target Audience</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'all_company', label: 'All Employees' },
                      { id: 'departments', label: 'Specific Departments' },
                      { id: 'teams', label: 'Specific Teams' },
                      { id: 'employees', label: 'Selected Employees' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTargetScope(opt.id)}
                      className={`px-3 py-2 rounded-xl border text-[11px] font-medium ${
                        targetScope === opt.id
                          ? 'border-[#B5121B] bg-red-50 text-[#B5121B] dark:bg-red-950/30 dark:text-red-300'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {targetScope === 'departments' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {uniqueDepts.map((dept) => {
                      const active = targetDepartments.includes(dept);
                      return (
                        <button
                          key={dept}
                          type="button"
                          onClick={() =>
                            setTargetDepartments((prev) =>
                              active ? prev.filter((d) => d !== dept) : [...prev, dept]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                            active
                              ? 'bg-zinc-950 text-white dark:bg-white dark:text-black border-transparent'
                              : 'border-zinc-200 dark:border-zinc-700'
                          }`}
                        >
                          {dept}
                        </button>
                      );
                    })}
                  </div>
                )}

                {targetScope === 'teams' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {uniqueTeamLeaders.map((mgr) => {
                      const active = targetTeamManagers.includes(mgr.uid);
                      return (
                        <button
                          key={mgr.uid}
                          type="button"
                          onClick={() =>
                            setTargetTeamManagers((prev) =>
                              active ? prev.filter((u) => u !== mgr.uid) : [...prev, mgr.uid]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg border text-[11px] ${
                            active
                              ? 'bg-zinc-950 text-white dark:bg-white dark:text-black border-transparent'
                              : 'border-zinc-200 dark:border-zinc-700'
                          }`}
                        >
                          {mgr.fullName} ({mgr.department})
                        </button>
                      );
                    })}
                  </div>
                )}

                {targetScope === 'employees' && (
                  <div className="max-h-36 overflow-y-auto grid sm:grid-cols-2 gap-1.5 pt-1">
                    {scopedEmployees.map((emp) => {
                      const checked = targetEmployeeIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className="flex items-center gap-2 p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setTargetEmployeeIds((prev) =>
                                e.target.checked
                                  ? [...prev, emp.id]
                                  : prev.filter((id) => id !== emp.id)
                              )
                            }
                            className="accent-[#B5121B]"
                          />
                          <span className="truncate">
                            {emp.fullName} ({emp.employeeCode})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Publishing Schedule, Expiry & Pin */}
              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium mb-1">Publish Timing</label>
                  <select
                    value={publishMode}
                    onChange={(e) => setPublishMode(e.target.value as 'now' | 'schedule')}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                  >
                    <option value="now">Publish Immediately</option>
                    <option value="schedule">Schedule Date &amp; Time</option>
                  </select>
                </div>

                {publishMode === 'schedule' ? (
                  <div>
                    <label className="block font-medium mb-1">Scheduled Date &amp; Time *</label>
                    <input
                      type="datetime-local"
                      value={scheduleDateTime}
                      onChange={(e) => setScheduleDateTime(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                    />
                  </div>
                ) : (
                  <div className="flex items-end">
                    <label className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 flex items-center justify-between cursor-pointer">
                      <span className="font-medium">Pin at Top of Feed</span>
                      <input
                        type="checkbox"
                        checked={isPinned}
                        onChange={(e) => setIsPinned(e.target.checked)}
                        className="w-4 h-4 accent-[#B5121B]"
                      />
                    </label>
                  </div>
                )}

                <div>
                  <label className="block font-medium mb-1">Expiry Date (Optional)</label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                  />
                </div>
              </div>

              {publishMode === 'schedule' && (
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                    className="w-4 h-4 accent-[#B5121B]"
                  />
                  <span>Pin announcement at top once published</span>
                </label>
              )}

              {/* Media & Document Uploads */}
              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">Banner Image (Optional)</div>
                    <div className="text-[11px] text-zinc-500 truncate">
                      {imageFileName || 'No image attached'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer inline-flex items-center gap-1 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                      <ImageIcon className="w-3.5 h-3.5" />
                      {uploadingMedia ? '...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingMedia}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadImage(f);
                        }}
                      />
                    </label>
                    {imageAssetId && (
                      <button
                        type="button"
                        onClick={() => {
                          setImageAssetId('');
                          setImageFileName('');
                        }}
                        className="p-1 text-zinc-400 hover:text-[#B5121B]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">Document Attachment (Optional)</div>
                    <div className="text-[11px] text-zinc-500 truncate">
                      {attachmentFileName || 'No file attached'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 cursor-pointer inline-flex items-center gap-1 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                      <FileText className="w-3.5 h-3.5" />
                      {uploadingMedia ? '...' : 'Attach'}
                      <input
                        type="file"
                        accept=".pdf,image/*"
                        disabled={uploadingMedia}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadAttachment(f);
                        }}
                      />
                    </label>
                    {attachmentAssetId && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttachmentAssetId('');
                          setAttachmentFileName('');
                          setAttachmentMimeType('');
                        }}
                        className="p-1 text-zinc-400 hover:text-[#B5121B]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('draft')}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('publish')}
                className="min-h-[40px] px-5 py-2 rounded-xl bg-[#B5121B] hover:bg-[#960E16] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {publishMode === 'schedule' ? (
                  <CalendarClock className="w-3.5 h-3.5" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {saving
                  ? 'Saving...'
                  : publishMode === 'schedule'
                  ? 'Schedule Announcement'
                  : 'Publish Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ENGAGEMENT ANALYTICS MODAL (AUTHORIZED POSTERS ONLY) */}
      {engagementTarget && engagementReport && isPoster && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-2xl max-h-[90dvh] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden tg-modal-panel">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-display font-semibold">Announcement Engagement Report</h2>
                <p className="text-[11px] text-zinc-500 mt-0.5 truncate max-w-md">
                  {engagementTarget.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEngagementTarget(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[10px] text-zinc-500 uppercase">Targeted</div>
                  <div className="text-xl font-bold font-mono mt-0.5">
                    {engagementReport.targetedCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[10px] text-zinc-500 uppercase">Viewed</div>
                  <div className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {engagementReport.viewedCount}{' '}
                    <span className="text-xs font-normal">({engagementReport.viewRatePercent}%)</span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[10px] text-zinc-500 uppercase">Reacted Employees</div>
                  <div className="text-xl font-bold font-mono mt-0.5">
                    {engagementReport.reactedEmployeeCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  <div className="text-[10px] text-zinc-500 uppercase">Not Viewed Yet</div>
                  <div className="text-xl font-bold font-mono text-[#B5121B] dark:text-red-400 mt-0.5">
                    {engagementReport.notViewedEmployees.length}
                  </div>
                </div>
              </div>

              {/* Reaction Breakdown */}
              <div className="space-y-2">
                <div className="font-semibold">Reaction Breakdown ({engagementReport.totalReactions})</div>
                <div className="flex flex-wrap gap-2">
                  {ANNOUNCEMENT_EMOJI_OPTIONS.map((opt) => (
                    <div
                      key={opt.key}
                      className="px-3 py-1.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 inline-flex items-center gap-2"
                    >
                      <span className="text-base">{opt.emoji}</span>
                      <span className="text-zinc-500">{opt.label}:</span>
                      <span className="font-mono font-bold">
                        {engagementReport.reactionCounts[opt.emoji] || 0}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Employees Who Have NOT Viewed Yet */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#B5121B]" />
                    Targeted Employees Who Have Not Viewed Yet ({engagementReport.notViewedEmployees.length})
                  </div>
                  <input
                    value={engagementSearch}
                    onChange={(e) => setEngagementSearch(e.target.value)}
                    placeholder="Filter name..."
                    className="min-h-[32px] px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 w-44"
                  />
                </div>
                {engagementReport.notViewedEmployees.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <Eye className="w-4 h-4" />
                    100% of targeted active employees have viewed this announcement.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl">
                    {engagementReport.notViewedEmployees
                      .filter(
                        (e) =>
                          !engagementSearch.trim() ||
                          e.fullName.toLowerCase().includes(engagementSearch.toLowerCase()) ||
                          e.department.toLowerCase().includes(engagementSearch.toLowerCase())
                      )
                      .map((emp) => (
                        <div key={emp.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-medium text-zinc-900 dark:text-zinc-100">
                              {emp.fullName}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {emp.employeeCode} · {emp.department} · {emp.designation}
                            </div>
                          </div>
                          <CompanyBadge companyId={emp.companyId} />
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setEngagementTarget(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Media Preview Modal */}
      {previewAsset && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-3xl max-h-[88dvh] bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden tg-modal-panel">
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
                  className="max-h-[72vh] rounded-lg object-contain"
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

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 tg-modal-backdrop">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 p-5 space-y-4 tg-modal-panel">
            <div className="text-sm font-semibold text-[#B5121B] dark:text-red-400">
              Delete Announcement?
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              This will permanently remove{' '}
              <span className="font-semibold">&ldquo;{deleteTarget.title}&rdquo;</span> and its attachments.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="px-4 py-2 rounded-xl bg-[#B5121B] text-white text-xs font-semibold"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
