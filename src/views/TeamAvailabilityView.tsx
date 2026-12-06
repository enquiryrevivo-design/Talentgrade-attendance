import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  Clock,
  LayoutGrid,
  List,
  MessageSquare,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import {
  AVAILABILITY_STATUS_META,
  AvailabilityStatus,
  CompanyId,
  EffectiveAvailabilityStatus,
  Employee,
  EmployeeAvailabilityRecord,
  MediaAsset,
  ResolvedAvailability,
  formatAvailabilityLastUpdated,
  getCompanyShortName,
  normalizeCompanyId,
} from '../types/hr';
import { useAuth } from '../context/AuthContext';
import { useAvailability } from '../context/AvailabilityContext';
import { fetchMediaAsset } from '../lib/hrService';
import { AvailabilityBadge } from '../components/AvailabilityBadge';
import { StatusSelectorPopover } from '../components/StatusSelectorPopover';
import { CompanyBadge } from '../components/CompanyBadge';

const EFFECTIVE_FILTER_STATUSES: EffectiveAvailabilityStatus[] = [
  'Available',
  'Busy',
  'In a Meeting',
  'Do Not Disturb',
  'Working Remotely',
  'Away',
  'On Leave',
  'Offline',
  'Absent',
];

function getInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

interface TeamAvailabilityCardItem {
  employeeId: string;
  employeeUid: string;
  employeeCode: string;
  companyId: CompanyId;
  fullName: string;
  department: string;
  designation: string;
  managerUid?: string;
  managerName?: string;
  profilePhotoAssetId?: string;
  resolved: ResolvedAvailability;
}

export function TeamAvailabilityView() {
  const { employee, settings } = useAuth();
  const {
    visibleRecords,
    directoryEmployees,
    resolvedByEmployeeId,
    myResolved,
    myRecord,
    clearMyStatusMessage,
    loading,
    nowMs,
  } = useAvailability();

  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState<'all' | CompanyId>('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [designationFilter, setDesignationFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | EffectiveAvailabilityStatus>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [photoCache, setPhotoCache] = useState<Record<string, MediaAsset>>({});
  const fetchedPhotoIdsRef = useRef<Set<string>>(new Set());

  const isSuperAdmin = employee?.role === 'super_admin';
  const isTeamLeader = employee?.role === 'team_leader';

  // Combine real-time employeeAvailability records with active visible directory employees
  const items = useMemo<TeamAvailabilityCardItem[]>(() => {
    const byEmpId = new Map<string, TeamAvailabilityCardItem>();
    const managerNamesByUid = new Map<string, string>();

    visibleRecords.forEach((rec) => {
      if (rec.role === 'team_leader' || rec.role === 'super_admin') {
        managerNamesByUid.set(rec.employeeUid, rec.fullName);
      }
      if (rec.managerUid && rec.managerName) {
        managerNamesByUid.set(rec.managerUid, rec.managerName);
      }
    });
    directoryEmployees.forEach((emp) => {
      if (emp.role === 'team_leader' || emp.role === 'super_admin') {
        managerNamesByUid.set(emp.uid, emp.fullName);
      }
    });

    const empById = new Map<string, Employee>();
    directoryEmployees.forEach((emp) => empById.set(emp.id, emp));

    visibleRecords.forEach((rec: EmployeeAvailabilityRecord) => {
      const empMeta = empById.get(rec.employeeId);
      if (empMeta && empMeta.status !== 'Active') return;
      const resolved = resolvedByEmployeeId[rec.employeeId];
      if (!resolved) return;
      const mUid = rec.managerUid || empMeta?.managerUid;
      byEmpId.set(rec.employeeId, {
        employeeId: rec.employeeId,
        employeeUid: rec.employeeUid,
        employeeCode: rec.employeeCode,
        companyId: normalizeCompanyId(rec.companyId),
        fullName: rec.fullName,
        department: rec.department,
        designation: rec.designation,
        managerUid: mUid,
        managerName: rec.managerName || (mUid ? managerNamesByUid.get(mUid) : undefined),
        profilePhotoAssetId: rec.profilePhotoAssetId || empMeta?.profilePhotoAssetId,
        resolved,
      });
    });

    directoryEmployees.forEach((emp) => {
      if (emp.status !== 'Active' || byEmpId.has(emp.id)) return;
      const resolved = resolvedByEmployeeId[emp.id];
      if (!resolved) return;
      byEmpId.set(emp.id, {
        employeeId: emp.id,
        employeeUid: emp.uid,
        employeeCode: emp.employeeCode,
        companyId: normalizeCompanyId(emp.companyId),
        fullName: emp.fullName,
        department: emp.department,
        designation: emp.designation,
        managerUid: emp.managerUid,
        managerName: emp.managerUid ? managerNamesByUid.get(emp.managerUid) : undefined,
        profilePhotoAssetId: emp.profilePhotoAssetId,
        resolved,
      });
    });

    const statusOrder: Record<EffectiveAvailabilityStatus, number> = {
      Available: 0,
      'Working Remotely': 1,
      'In a Meeting': 2,
      Busy: 3,
      'Do Not Disturb': 4,
      Away: 5,
      'On Leave': 6,
      Offline: 7,
      Absent: 8,
    };

    return Array.from(byEmpId.values()).sort((a, b) => {
      // Pin caller first, then sort by status order and name
      if (employee && a.employeeId === employee.id) return -1;
      if (employee && b.employeeId === employee.id) return 1;
      const sDiff =
        (statusOrder[a.resolved.effectiveStatus] ?? 9) -
        (statusOrder[b.resolved.effectiveStatus] ?? 9);
      if (sDiff !== 0) return sDiff;
      return a.fullName.localeCompare(b.fullName);
    });
  }, [visibleRecords, directoryEmployees, resolvedByEmployeeId, employee]);

  // Lazy-fetch missing profile photo assets in batches
  useEffect(() => {
    const missing = items
      .map((i) => i.profilePhotoAssetId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .filter((id) => !fetchedPhotoIdsRef.current.has(id));
    if (missing.length === 0) return;

    missing.forEach((id) => fetchedPhotoIdsRef.current.add(id));
    let cancelled = false;
    void Promise.all(
      missing.slice(0, 40).map(async (id) => {
        const asset = await fetchMediaAsset(id);
        return asset ? ([id, asset] as const) : null;
      })
    ).then((loaded) => {
      if (cancelled) return;
      const patch: Record<string, MediaAsset> = {};
      loaded.forEach((entry) => {
        if (entry) patch[entry[0]] = entry[1];
      });
      if (Object.keys(patch).length > 0) {
        setPhotoCache((prev) => ({ ...prev, ...patch }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [items]);

  const filterOptions = useMemo(() => {
    const depts = new Set<string>();
    const designations = new Set<string>();
    const teams = new Map<string, string>();
    items.forEach((item) => {
      if (item.department) depts.add(item.department);
      if (item.designation) designations.add(item.designation);
      if (item.managerUid) {
        teams.set(item.managerUid, item.managerName || item.managerUid);
      }
    });
    return {
      departments: Array.from(depts).sort(),
      designations: Array.from(designations).sort(),
      teams: Array.from(teams.entries()).sort((a, b) => a[1].localeCompare(b[1])),
    };
  }, [items]);

  const companyScopedItems = useMemo(() => {
    if (!isSuperAdmin || companyFilter === 'all') return items;
    return items.filter((item) => item.companyId === companyFilter);
  }, [items, isSuperAdmin, companyFilter]);

  const summaryCounts = useMemo(() => {
    const counts = {
      total: companyScopedItems.length,
      available: 0,
      occupied: 0,
      remote: 0,
      away: 0,
      leaveOrOffline: 0,
    };
    companyScopedItems.forEach((item) => {
      const st = item.resolved.effectiveStatus;
      if (st === 'Available') counts.available += 1;
      else if (st === 'Busy' || st === 'In a Meeting' || st === 'Do Not Disturb') counts.occupied += 1;
      else if (st === 'Working Remotely') counts.remote += 1;
      else if (st === 'Away') counts.away += 1;
      else counts.leaveOrOffline += 1;
    });
    return counts;
  }, [companyScopedItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companyScopedItems.filter((item) => {
      if (deptFilter !== 'all' && item.department !== deptFilter) return false;
      if (designationFilter !== 'all' && item.designation !== designationFilter) return false;
      if (teamFilter === 'my_team' && employee) {
        if (item.managerUid !== employee.uid && item.employeeUid !== employee.uid) return false;
      } else if (teamFilter !== 'all' && item.managerUid !== teamFilter) {
        return false;
      }
      if (statusFilter !== 'all' && item.resolved.effectiveStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        item.fullName.toLowerCase().includes(q) ||
        item.employeeCode.toLowerCase().includes(q) ||
        item.designation.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q) ||
        (item.managerName || '').toLowerCase().includes(q) ||
        item.resolved.customMessage.toLowerCase().includes(q)
      );
    });
  }, [
    companyScopedItems,
    deptFilter,
    designationFilter,
    teamFilter,
    statusFilter,
    search,
    employee,
  ]);

  const hasActiveFilters =
    search.trim() !== '' ||
    companyFilter !== 'all' ||
    deptFilter !== 'all' ||
    teamFilter !== 'all' ||
    designationFilter !== 'all' ||
    statusFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setCompanyFilter('all');
    setDeptFilter('all');
    setTeamFilter('all');
    setDesignationFilter('all');
    setStatusFilter('all');
  };

  if (!employee) return null;

  return (
    <div className="space-y-6">
      {/* Header & Quick Personal Status Bar */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#B5121B] shrink-0" />
            <h1 className="text-xl sm:text-2xl font-display font-semibold text-zinc-950 dark:text-zinc-100">
              Team Availability
            </h1>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 break-words">
            Live availability across {isSuperAdmin ? 'TalentGrade & MyGrade' : getCompanyShortName(employee.companyId)} — updates instantly in real time
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="text-left sm:text-right min-w-0">
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Your current status</div>
            <div className="text-[11px] font-mono text-zinc-400 tabular-nums">
              {myResolved?.updatedAtIso
                ? `Updated ${formatAvailabilityLastUpdated(myResolved.updatedAtIso, nowMs)}`
                : 'Ready to update'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <StatusSelectorPopover variant="card" dropdownDirection="down" align="right" />
            {myRecord?.customMessage && (
              <button
                type="button"
                onClick={() => void clearMyStatusMessage()}
                className="min-h-[40px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300 hover:border-[#B5121B]"
              >
                Clear note
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Workforce Presence Summary Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`min-w-0 text-left bg-white dark:bg-zinc-900 border rounded-xl p-3 sm:p-3.5 tg-card-hover transition-colors ${
            statusFilter === 'all'
              ? 'border-[#B5121B] ring-1 ring-[#B5121B]/20'
              : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Visible Team</div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-zinc-950 dark:text-zinc-100">
            {summaryCounts.total}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'Available' ? 'all' : 'Available')}
          className={`min-w-0 text-left bg-white dark:bg-zinc-900 border rounded-xl p-3 sm:p-3.5 tg-card-hover transition-colors ${
            statusFilter === 'Available'
              ? 'border-emerald-500 ring-1 ring-emerald-500/20'
              : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span>Available</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
            {summaryCounts.available}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'Busy' ? 'all' : 'Busy')}
          className={`min-w-0 text-left bg-white dark:bg-zinc-900 border rounded-xl p-3 sm:p-3.5 tg-card-hover transition-colors ${
            statusFilter === 'Busy'
              ? 'border-red-500 ring-1 ring-red-500/20'
              : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
            <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
            <span>Busy / Meeting / DND</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#B5121B] dark:text-red-400">
            {summaryCounts.occupied}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter(statusFilter === 'Working Remotely' ? 'all' : 'Working Remotely')
          }
          className={`min-w-0 text-left bg-white dark:bg-zinc-900 border rounded-xl p-3 sm:p-3.5 tg-card-hover transition-colors ${
            statusFilter === 'Working Remotely'
              ? 'border-blue-500 ring-1 ring-blue-500/20'
              : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
            <span>Working Remotely</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-blue-700 dark:text-blue-400">
            {summaryCounts.remote}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'Away' ? 'all' : 'Away')}
          className={`min-w-0 text-left bg-white dark:bg-zinc-900 border rounded-xl p-3 sm:p-3.5 tg-card-hover transition-colors ${
            statusFilter === 'Away'
              ? 'border-amber-500 ring-1 ring-amber-500/20'
              : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            <span>Away</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-amber-700 dark:text-amber-400">
            {summaryCounts.away}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'On Leave' ? 'all' : 'On Leave')}
          className={`min-w-0 text-left bg-white dark:bg-zinc-900 border rounded-xl p-3 sm:p-3.5 tg-card-hover transition-colors ${
            statusFilter === 'On Leave'
              ? 'border-sky-500 ring-1 ring-sky-500/20'
              : 'border-zinc-200 dark:border-zinc-800'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
            <span className="w-2 h-2 rounded-full bg-zinc-400 shrink-0" />
            <span>Leave / Offline</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-zinc-700 dark:text-zinc-300">
            {summaryCounts.leaveOrOffline}
          </div>
        </button>
      </section>

      {/* Search & Multi-Facet Filter Bar */}
      <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3.5 sm:p-4 space-y-3 text-xs">
        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2.5">
          <div className="relative col-span-full sm:flex-1 sm:min-w-[220px] min-w-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee name, ID, designation, or status note..."
              className="w-full min-w-0 min-h-[40px] sm:min-h-[38px] pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
            />
          </div>

          {isSuperAdmin && (
            <select
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value as 'all' | CompanyId)}
              aria-label="Filter by company"
              className="w-full sm:w-auto min-w-0 max-w-full min-h-[40px] sm:min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-medium"
            >
              <option value="all">All Companies</option>
              <option value="talentgrade">{settings?.companies?.talentgrade?.shortName || 'TalentGrade'}</option>
              <option value="mygrade">{settings?.companies?.mygrade?.shortName || 'MyGrade'}</option>
            </select>
          )}

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="w-full sm:w-auto min-w-0 max-w-full min-h-[40px] sm:min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
          >
            <option value="all">All Departments</option>
            {filterOptions.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="Filter by team"
            className="w-full sm:w-auto min-w-0 max-w-full min-h-[40px] sm:min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
          >
            <option value="all">All Teams</option>
            {(isTeamLeader || isSuperAdmin) && (
              <option value="my_team">My Direct Team</option>
            )}
            {filterOptions.teams.map(([uid, name]) => (
              <option key={uid} value={uid}>
                Team: {name}
              </option>
            ))}
          </select>

          <select
            value={designationFilter}
            onChange={(e) => setDesignationFilter(e.target.value)}
            aria-label="Filter by designation"
            className="w-full sm:w-auto min-w-0 max-w-full min-h-[40px] sm:min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
          >
            <option value="all">All Designations</option>
            {filterOptions.designations.map((desig) => (
              <option key={desig} value={desig}>
                {desig}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | EffectiveAvailabilityStatus)}
            aria-label="Filter by availability status"
            className="w-full sm:w-auto min-w-0 max-w-full min-h-[40px] sm:min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-medium"
          >
            <option value="all">All Statuses</option>
            {EFFECTIVE_FILTER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <div className="col-span-full sm:col-auto flex items-center justify-between sm:justify-end sm:ml-auto gap-2">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 sm:hidden">
              {filteredItems.length} member{filteredItems.length === 1 ? '' : 's'}
            </span>
            <div className="inline-flex rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Card grid view"
                className={`min-h-[34px] sm:min-h-[32px] px-2.5 rounded-lg inline-flex items-center gap-1 ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-sm font-medium'
                    : 'text-zinc-500'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="Compact list view"
                className={`min-h-[34px] sm:min-h-[32px] px-2.5 rounded-lg inline-flex items-center gap-1 ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-zinc-100 shadow-sm font-medium'
                    : 'text-zinc-500'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 pt-1">
            <span>
              Showing {filteredItems.length} of {companyScopedItems.length} team members
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-medium text-[#B5121B] dark:text-red-400 hover:underline"
            >
              <RotateCcw className="w-3 h-3" />
              Reset filters
            </button>
          </div>
        )}
      </section>

      {/* Availability Cards / List */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 h-36 tg-shimmer"
            />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 sm:p-12 text-center space-y-2.5">
          <Users className="w-9 h-9 text-zinc-300 dark:text-zinc-700 mx-auto" />
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            No matching team members found
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Try clearing or adjusting your department, team, or availability filters.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 min-h-[38px] px-4 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-medium hover:border-[#B5121B]"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {filteredItems.map((item) => {
            const photoUrl = item.profilePhotoAssetId
              ? photoCache[item.profilePhotoAssetId]?.dataUrl
              : undefined;
            const isSelf = item.employeeId === employee.id;
            const meta =
              AVAILABILITY_STATUS_META[item.resolved.effectiveStatus] ||
              AVAILABILITY_STATUS_META.Offline;

            return (
              <article
                key={item.employeeId}
                className={`min-w-0 bg-white dark:bg-zinc-900 border rounded-2xl p-4 sm:p-5 space-y-3.5 tg-card-hover transition-colors ${
                  isSelf
                    ? 'border-zinc-400 dark:border-zinc-600'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="relative shrink-0">
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={item.fullName}
                          className="w-11 h-11 rounded-full object-cover border border-zinc-200 dark:border-zinc-700"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-zinc-900 dark:bg-zinc-800 text-white flex items-center justify-center text-xs font-semibold">
                          {getInitials(item.fullName)}
                        </div>
                      )}
                      <span className="absolute -bottom-0.5 -right-0.5">
                        <AvailabilityBadge resolved={item.resolved} dotOnly size="sm" />
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                        <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 break-words leading-snug">
                          {item.fullName}
                        </h2>
                        {isSelf && (
                          <span className="text-[10px] font-medium text-[#B5121B] dark:text-red-400 shrink-0">
                            (You)
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 break-words leading-snug mt-0.5">
                        {item.designation} · {item.department}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-zinc-400">
                        <span className="font-mono">{item.employeeCode}</span>
                        {item.managerName && (
                          <span className="break-words">· Team {item.managerName.split(' ')[0]}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isSuperAdmin && (
                    <div className="shrink-0">
                      <CompanyBadge companyId={item.companyId} />
                    </div>
                  )}
                </div>

                {/* Status Row */}
                <div
                  className={`px-3 py-2 rounded-xl border ${meta.borderClass} ${meta.bgClass} flex flex-wrap items-center justify-between gap-x-2 gap-y-1`}
                >
                  <AvailabilityBadge resolved={item.resolved} nowMs={nowMs} size="sm" showExpiry />
                  <span
                    className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0 inline-flex items-center gap-1"
                    title={
                      item.resolved.updatedAtIso
                        ? new Date(item.resolved.updatedAtIso).toLocaleString()
                        : undefined
                    }
                  >
                    <Clock className="w-3 h-3 shrink-0" />
                    {formatAvailabilityLastUpdated(item.resolved.updatedAtIso, nowMs)}
                  </span>
                </div>

                {/* Optional Custom Status Message */}
                {item.resolved.customMessage ? (
                  <div className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-950/70 rounded-xl px-3 py-2 border border-zinc-100 dark:border-zinc-800/80">
                    <MessageSquare className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                    <p className="break-words whitespace-pre-wrap leading-relaxed min-w-0 flex-1">
                      {item.resolved.customMessage}
                    </p>
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500 px-1 break-words">
                    {meta.description}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
          {/* Mobile Compact List (zero horizontal scroll) */}
          <div className="sm:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
            {filteredItems.map((item) => {
              const photoUrl = item.profilePhotoAssetId
                ? photoCache[item.profilePhotoAssetId]?.dataUrl
                : undefined;
              const isSelf = item.employeeId === employee.id;
              const meta =
                AVAILABILITY_STATUS_META[item.resolved.effectiveStatus] ||
                AVAILABILITY_STATUS_META.Offline;

              return (
                <div key={item.employeeId} className="p-3.5 space-y-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        {photoUrl ? (
                          <img
                            src={photoUrl}
                            alt={item.fullName}
                            className="w-9 h-9 rounded-full object-cover border border-zinc-200 dark:border-zinc-700"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-zinc-900 dark:bg-zinc-800 text-white flex items-center justify-center text-[11px] font-semibold">
                            {getInitials(item.fullName)}
                          </div>
                        )}
                        <span className="absolute -bottom-0.5 -right-0.5">
                          <AvailabilityBadge resolved={item.resolved} dotOnly size="xs" />
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-1.5">
                          <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 break-words">
                            {item.fullName}
                          </span>
                          {isSelf && (
                            <span className="text-[10px] font-medium text-[#B5121B] dark:text-red-400">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 break-words">
                          {item.department} · {item.designation}
                        </div>
                        <div className="text-[10px] text-zinc-400 font-mono">
                          {item.employeeCode}
                          {item.managerName ? ` · Team ${item.managerName.split(' ')[0]}` : ''}
                        </div>
                      </div>
                    </div>
                    {isSuperAdmin && (
                      <div className="shrink-0">
                        <CompanyBadge companyId={item.companyId} />
                      </div>
                    )}
                  </div>

                  <div
                    className={`px-2.5 py-1.5 rounded-xl border ${meta.borderClass} ${meta.bgClass} flex flex-wrap items-center justify-between gap-x-2 gap-y-1`}
                  >
                    <AvailabilityBadge resolved={item.resolved} nowMs={nowMs} size="xs" showExpiry />
                    <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {formatAvailabilityLastUpdated(item.resolved.updatedAtIso, nowMs)}
                    </span>
                  </div>

                  {item.resolved.customMessage && (
                    <p className="text-[11px] text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-950/70 rounded-xl px-2.5 py-1.5 border border-zinc-100 dark:border-zinc-800/80 break-words whitespace-pre-wrap">
                      {item.resolved.customMessage}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Tablet / Desktop Table View */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-zinc-500">
                  <th className="py-3 px-4 font-medium">Employee</th>
                  {isSuperAdmin && <th className="py-3 px-4 font-medium">Company</th>}
                  <th className="py-3 px-4 font-medium">Department &amp; Role</th>
                  <th className="py-3 px-4 font-medium">Team</th>
                  <th className="py-3 px-4 font-medium">Availability</th>
                  <th className="py-3 px-4 font-medium">Status Message</th>
                  <th className="py-3 px-4 font-medium text-right">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {filteredItems.map((item) => {
                  const photoUrl = item.profilePhotoAssetId
                    ? photoCache[item.profilePhotoAssetId]?.dataUrl
                    : undefined;
                  return (
                    <tr
                      key={item.employeeId}
                      className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {photoUrl ? (
                            <img
                              src={photoUrl}
                              alt={item.fullName}
                              className="w-8 h-8 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-zinc-900 dark:bg-zinc-800 text-white flex items-center justify-center text-[11px] font-semibold shrink-0">
                              {getInitials(item.fullName)}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-zinc-950 dark:text-zinc-100">
                              {item.fullName}
                              {item.employeeId === employee.id ? ' (You)' : ''}
                            </div>
                            <div className="text-[11px] text-zinc-400 font-mono">
                              {item.employeeCode}
                            </div>
                          </div>
                        </div>
                      </td>
                      {isSuperAdmin && (
                        <td className="py-3 px-4 whitespace-nowrap">
                          <CompanyBadge companyId={item.companyId} />
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <div className="text-zinc-900 dark:text-zinc-100">{item.department}</div>
                        <div className="text-[11px] text-zinc-500">{item.designation}</div>
                      </td>
                      <td className="py-3 px-4 text-zinc-600 dark:text-zinc-300">
                        {item.managerName || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <AvailabilityBadge
                          resolved={item.resolved}
                          nowMs={nowMs}
                          size="sm"
                          showExpiry
                        />
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        {item.resolved.customMessage ? (
                          <span className="text-zinc-700 dark:text-zinc-300 truncate block">
                            {item.resolved.customMessage}
                          </span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {formatAvailabilityLastUpdated(item.resolved.updatedAtIso, nowMs)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
