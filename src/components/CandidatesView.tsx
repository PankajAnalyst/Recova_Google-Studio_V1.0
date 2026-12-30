import { useEffect, useState } from 'react';
import {
  api,
  type ApplicationRow,
  type ClientItem,
  type OpeningItem,
} from '../lib/api';
import {
  CANONICAL_STAGES,
  CLIENT_STAGE_OPTIONS,
  RESUME_SOURCES,
  WORKING_STATUS_OPTIONS,
  formatDateShort,
  type UserProfile,
} from '../shared/ats';
import {
  AlertCircle,
  CheckSquare,
  Download,
  Plus,
  Search,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';

interface CandidatesViewProps {
  user: UserProfile;
  clients: ClientItem[];
  openings: OpeningItem[];
  team: UserProfile[];
  initialStage?: string;
  onOpenCandidate: (appId: number) => void;
  onOpenAddModal: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
}

const STAGE_TEXT_COLOR: Record<string, string> = {
  Joined: 'text-[#15803D]',
  Selected: 'text-[#15803D]',
  'Offer Stage': 'text-[#B45309]',
  'On Hold': 'text-[#B45309]',
  'Rejected / Dropped': 'text-[#B91C1C]',
  'Client Interview': 'text-[#1D4ED8]',
  'Shared with Client': 'text-[#1D4ED8]',
};

const SLA_TONE: Record<string, string> = {
  overdue: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
  warning: 'text-[#B45309] bg-[#FFFBEB] border-[#FCD34D]',
  ok: 'text-[#475569] bg-[#F8FAFC] border-[#E2E8F0]',
};

function canToggleInternal(row: ApplicationRow): boolean {
  return row.sharedWithClient !== 'Yes' && row.currentStage !== 'Joined' && !row.employeeId;
}

export function CandidatesView({
  user,
  clients,
  openings,
  team,
  initialStage = 'All',
  onOpenCandidate,
  onOpenAddModal,
  onNotify,
  refreshKey,
  onMutated,
}: CandidatesViewProps) {
  const [rows, setRows] = useState<ApplicationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [search, setSearch] = useState('');
  const [clientId, setClientId] = useState('All');
  const [openingId, setOpeningId] = useState('All');
  const [stage, setStage] = useState(initialStage || 'All');
  const [source, setSource] = useState('All');
  const [workingStatus, setWorkingStatus] = useState('All');
  const [skill, setSkill] = useState('');
  const [ownerUserId, setOwnerUserId] = useState('All');

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkClientStage, setBulkClientStage] = useState('');
  const [rowBusyId, setRowBusyId] = useState<number | null>(null);

  useEffect(() => {
    setStage(initialStage || 'All');
  }, [initialStage]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      api
        .getApplications({
          search: search.trim() || undefined,
          clientId: clientId !== 'All' ? clientId : undefined,
          openingId: openingId !== 'All' ? openingId : undefined,
          stage: stage !== 'All' ? stage : undefined,
          source: source !== 'All' ? source : undefined,
          workingStatus: workingStatus !== 'All' ? workingStatus : undefined,
          skill: skill.trim() || undefined,
          ownerUserId: user.role === 'admin' && ownerUserId !== 'All' ? ownerUserId : undefined,
        })
        .then((res) => {
          if (active) {
            setRows(res.applications);
            const visibleIds = new Set(res.applications.map((r) => r.id));
            setSelectedIds((prev) => prev.filter((id) => visibleIds.has(id)));
          }
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Unable to load candidates.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, clientId, openingId, stage, source, workingStatus, skill, ownerUserId, user.role, refreshKey]);

  const filteredOpenings =
    clientId === 'All' ? openings : openings.filter((o) => String(o.clientId) === clientId);

  const hasFilters =
    Boolean(search.trim()) ||
    clientId !== 'All' ||
    openingId !== 'All' ||
    stage !== 'All' ||
    source !== 'All' ||
    workingStatus !== 'All' ||
    Boolean(skill.trim()) ||
    ownerUserId !== 'All';

  const clearFilters = () => {
    setSearch('');
    setClientId('All');
    setOpeningId('All');
    setStage('All');
    setSource('All');
    setWorkingStatus('All');
    setSkill('');
    setOwnerUserId('All');
  };

  const allSelected = rows.length > 0 && selectedIds.length === rows.length;
  const overdueCount = rows.filter((r) => r.sla?.level === 'overdue').length;

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : rows.map((r) => r.id));
  };

  const toggleRow = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleToggleInternal = async (row: ApplicationRow) => {
    const isAssigned = Boolean(row.assignedToInternal);
    setRowBusyId(row.id);
    try {
      await api.interviewHandoff(row.id, {
        action: isAssigned ? 'unassign_internal' : 'move_to_internal',
        shortlistedBy: user.fullName,
      });
      onNotify(
        isAssigned
          ? `${row.candidateName} unassigned back to Master Database.`
          : `${row.candidateName} assigned to Internal Interviews.`,
      );
      onMutated();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to update internal assignment.',
        'error',
      );
    } finally {
      setRowBusyId(null);
    }
  };

  const handleBulkAssignInternal = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await api.bulkAssignInternal(selectedIds, user.fullName);
      onNotify(
        `Assigned ${res.succeeded} candidate${res.succeeded === 1 ? '' : 's'} to Internal Interviews${
          res.skipped > 0 ? ` (${res.skipped} skipped)` : ''
        }.`,
      );
      setSelectedIds([]);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk assign failed.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkUnassignInternal = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await api.bulkUnassignInternal(selectedIds);
      onNotify(
        `Unassigned ${res.succeeded} candidate${res.succeeded === 1 ? '' : 's'} back to Master Database${
          res.skipped > 0 ? ` (${res.skipped} skipped)` : ''
        }.`,
      );
      setSelectedIds([]);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk unassign failed.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkStageApply = async (nextClientStage: string) => {
    if (!nextClientStage || selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await api.bulkUpdateStage({
        applicationIds: selectedIds,
        clientStageStatus: nextClientStage,
      });
      onNotify(
        `Updated ${res.succeeded} record${res.succeeded === 1 ? '' : 's'} to "${nextClientStage}".`,
      );
      setBulkClientStage('');
      setSelectedIds([]);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk stage update failed.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleQuickClientStage = async (row: ApplicationRow, nextClientStage: string) => {
    try {
      await api.updateApplication(row.id, { clientStageStatus: nextClientStage });
      onNotify(`Updated ${row.candidateName} to "${nextClientStage}".`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update stage.', 'error');
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await api.downloadExportCsv();
      onNotify('CSV export downloaded.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
            {user.role === 'admin' ? 'Master Candidate Database' : 'My Candidates'}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            One row per candidate, position &amp; client. Assign candidates directly to Internal Interviews inline or in bulk.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {overdueCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md tabular-nums">
              <AlertCircle className="w-3.5 h-3.5" />
              {overdueCount} SLA overdue
            </span>
          )}
          <button
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
          <button
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Candidate</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-4 relative">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, role, or location..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
          </div>
          <select
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setOpeningId('All');
            }}
            className="md:col-span-2 h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="All">All Clients</option>
            {clients.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={openingId}
            onChange={(e) => setOpeningId(e.target.value)}
            className="md:col-span-2 h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="All">All Openings</option>
            {filteredOpenings.map((o) => (
              <option key={o.id} value={String(o.id)}>
                {o.clientName} · {o.profileName}
              </option>
            ))}
          </select>
          <select
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="md:col-span-2 h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="All">All Stages</option>
            {CANONICAL_STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="md:col-span-2 h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="All">All Sources</option>
            {RESUME_SOURCES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={workingStatus}
            onChange={(e) => setWorkingStatus(e.target.value)}
            className="h-8 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="All">All Working Status</option>
            {WORKING_STATUS_OPTIONS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={skill}
            onChange={(e) => setSkill(e.target.value)}
            placeholder="Filter skill (e.g. React, Java)"
            className="h-8 w-48 px-2.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
          />
          {user.role === 'admin' && (
            <select
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
              className="h-8 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="All">All Recruiters</option>
              {team.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.fullName}
                </option>
              ))}
            </select>
          )}
          <div className="ml-auto flex items-center gap-3 text-xs text-[#64748B]">
            <span className="font-mono tabular-nums">{rows.length} rows</span>
            {hasFilters && (
              <button
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline cursor-pointer"
              >
                <X className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bulk Action Toolbar */}
      {selectedIds.length > 0 && (
        <div className="sticky top-14 z-20 bg-[#EFF6FF] border border-[#93C5FD] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] tabular-nums">
            <CheckSquare className="w-4 h-4" />
            <span>
              {selectedIds.length} row{selectedIds.length === 1 ? '' : 's'} selected
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleBulkAssignInternal}
              disabled={bulkBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Assign to Internal</span>
            </button>
            <button
              onClick={handleBulkUnassignInternal}
              disabled={bulkBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-md cursor-pointer disabled:opacity-50"
            >
              <UserMinus className="w-3.5 h-3.5" />
              <span>Unassign Internal</span>
            </button>
            <select
              value={bulkClientStage}
              disabled={bulkBusy}
              onChange={(e) => {
                setBulkClientStage(e.target.value);
                handleBulkStageApply(e.target.value);
              }}
              className="h-8 px-2.5 text-xs bg-white border border-[#CBD5E1] rounded-md text-[#334155]"
            >
              <option value="">Bulk Set Client Stage...</option>
              {CLIENT_STAGE_OPTIONS.map((cs) => (
                <option key={cs} value={cs}>
                  {cs}
                </option>
              ))}
            </select>
            <button
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        {error ? (
          <div className="p-6 text-sm text-[#B91C1C]">{error}</div>
        ) : loading ? (
          <div className="p-6 space-y-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-9 bg-[#F8FAFC] rounded animate-pulse" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F172A]">No candidates match these filters</p>
            <p className="text-xs text-[#64748B]">
              Try clearing your filters or add a new candidate record.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <tr className="text-[11px] font-medium uppercase tracking-wide text-[#64748B]">
                  <th className="w-9 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all visible candidates"
                      className="rounded border-[#CBD5E1] cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Candidate</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Client · Position</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Contact</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Exp</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">CTC / ECTC</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">NP · Mode</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Stage &amp; SLA</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Internal Queue</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Client Status</th>
                  {user.role === 'admin' && (
                    <th className="px-3 py-2.5 whitespace-nowrap">Owner</th>
                  )}
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Sourced</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {rows.map((row) => {
                  const isSelected = selectedIds.includes(row.id);
                  const assigned = Boolean(row.assignedToInternal);
                  const toggleable = canToggleInternal(row);
                  const multiCount = row.candidateSubmissionsCount || 1;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => onOpenCandidate(row.id)}
                      className={`h-12 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#EFF6FF]/60' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td
                        className="px-3 py-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRow(row.id)}
                          aria-label={`Select ${row.candidateName}`}
                          className="rounded border-[#CBD5E1] cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-[#0F172A]">
                            {row.candidateName}
                          </span>
                          {multiCount > 1 && (
                            <span
                              className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1] tabular-nums"
                              title="Submitted to multiple positions"
                            >
                              {multiCount} roles
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {[row.currentLocation || '—', row.resumeSource || '—'].join(' · ')}
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="text-xs font-medium text-[#334155]">{row.clientName}</div>
                        <div className="text-[11px] text-[#64748B] max-w-[180px] truncate">
                          {row.profileName}
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div className="text-xs font-mono tabular-nums text-[#0F172A]">
                          {row.primaryPhone}
                        </div>
                        <div className="text-[11px] text-[#64748B] max-w-[160px] truncate">
                          {row.email || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-right text-xs font-mono tabular-nums text-[#334155]">
                        {row.totalExpYears !== null ? `${row.totalExpYears}y` : '—'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-right text-xs font-mono tabular-nums text-[#334155]">
                        {row.currentTotalCtc !== null ? row.currentTotalCtc : '—'} /{' '}
                        <span className="text-[#0F172A] font-medium">
                          {row.expectedCtc !== null ? row.expectedCtc : '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-xs text-[#475569]">
                        <span className="font-mono tabular-nums">
                          {row.officialNoticeDays !== null ? `${row.officialNoticeDays}d` : '—'}
                        </span>
                        {' · '}
                        <span>{row.workingMode || '—'}</span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <div
                          className={`text-xs font-medium ${STAGE_TEXT_COLOR[row.currentStage] || 'text-[#334155]'}`}
                        >
                          {row.currentStage}
                        </div>
                        {row.sla && row.sla.level !== 'none' && (
                          <span
                            className={`inline-flex mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium border tabular-nums ${
                              SLA_TONE[row.sla.level] || SLA_TONE.ok
                            }`}
                          >
                            {row.sla.label}
                          </span>
                        )}
                      </td>
                      <td
                        className="px-3 py-2 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {toggleable ? (
                          <button
                            onClick={() => handleToggleInternal(row)}
                            disabled={rowBusyId === row.id}
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer disabled:opacity-50 ${
                              assigned
                                ? 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7] hover:bg-[#D1FAE5]'
                                : 'bg-white text-[#1D4ED8] border-[#93C5FD] hover:bg-[#EFF6FF]'
                            }`}
                          >
                            {assigned ? (
                              <>
                                <UserMinus className="w-3 h-3" />
                                <span>Unassign</span>
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3 h-3" />
                                <span>Assign Internal</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
                            {row.sharedWithClient === 'Yes' ? 'Client Shared' : 'Completed'}
                          </span>
                        )}
                      </td>
                      <td
                        className="px-3 py-2 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={row.clientStageStatus}
                          onChange={(e) => handleQuickClientStage(row, e.target.value)}
                          className="h-7 px-1.5 text-[11px] bg-white border border-[#E2E8F0] rounded text-[#334155] focus:outline-none focus:border-[#1D4ED8]"
                        >
                          {CLIENT_STAGE_OPTIONS.map((cs) => (
                            <option key={cs} value={cs}>
                              {cs}
                            </option>
                          ))}
                        </select>
                      </td>
                      {user.role === 'admin' && (
                        <td className="px-3 py-2 whitespace-nowrap text-xs text-[#475569]">
                          {row.ownerName}
                        </td>
                      )}
                      <td className="px-3 py-2 whitespace-nowrap text-right text-xs font-mono tabular-nums text-[#64748B]">
                        {formatDateShort(row.sourcedDate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
