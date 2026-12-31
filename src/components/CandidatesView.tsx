import { CustomSelect } from './CustomSelect';
import { useEffect, useMemo, useState } from 'react';
import {
  api,
  type ApplicationRow,
  type ClientItem,
  type OpeningItem,
} from '../lib/api';
import {
  CLIENT_STAGE_OPTIONS,
  formatDateShort,
  type UserProfile,
} from '../shared/ats';
import {
  ColumnFilterPopover,
  getColorfulChipTone,
  type FilterChipOption,
} from './ColumnFilterPopover';
import { BulkImportControls } from './BulkImportControls';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';
import { EditModeToggle } from './EditModeToggle';
import {
  AlertCircle,
  CheckSquare,
  Filter,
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

type ColFilterKey =
  | 'clientName'
  | 'profileName'
  | 'currentStage'
  | 'slaLevel'
  | 'internalQueue'
  | 'clientStageStatus'
  | 'resumeSource'
  | 'workingMode'
  | 'ownerName';

const FILTER_LABELS: Record<ColFilterKey, string> = {
  clientName: 'Client',
  profileName: 'Position',
  currentStage: 'Stage',
  slaLevel: 'SLA',
  internalQueue: 'Internal Queue',
  clientStageStatus: 'Client Status',
  resumeSource: 'Source',
  workingMode: 'Work Mode',
  ownerName: 'Owner',
};

function canToggleInternal(row: ApplicationRow): boolean {
  return row.sharedWithClient !== 'Yes' && row.currentStage !== 'Joined' && !row.employeeId;
}

function getRowColValue(row: ApplicationRow, key: ColFilterKey): string {
  switch (key) {
    case 'clientName':
      return row.clientName || '—';
    case 'profileName':
      return row.profileName || '—';
    case 'currentStage':
      return row.currentStage || 'Sourced';
    case 'slaLevel':
      if (!row.sla || row.sla.level === 'none') return 'None';
      if (row.sla.level === 'overdue') return 'Overdue';
      if (row.sla.level === 'warning') return 'Due Soon';
      return 'Healthy';
    case 'internalQueue':
      if (!canToggleInternal(row)) {
        return row.sharedWithClient === 'Yes' ? 'Client Shared' : 'Completed';
      }
      return row.assignedToInternal ? 'Assigned' : 'Unassigned';
    case 'clientStageStatus':
      return row.clientStageStatus || 'NA';
    case 'resumeSource':
      return row.resumeSource || '—';
    case 'workingMode':
      return row.workingMode || '—';
    case 'ownerName':
      return row.ownerName || '—';
  }
}

export function CandidatesView({
  user,
  initialStage = 'All',
  onOpenCandidate,
  onOpenAddModal,
  onNotify,
  refreshKey,
  onMutated,
}: CandidatesViewProps) {
  const [allRows, setAllRows] = useState<ApplicationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [skill, setSkill] = useState('');
  const [colFilters, setColFilters] = useState<Record<ColFilterKey, string[]>>({
    clientName: [],
    profileName: [],
    currentStage: initialStage && initialStage !== 'All' ? [initialStage] : [],
    slaLevel: [],
    internalQueue: [],
    clientStageStatus: [],
    resumeSource: [],
    workingMode: [],
    ownerName: [],
  });

  const [editMode, setEditMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkClientStage, setBulkClientStage] = useState('');
  const [rowBusyId, setRowBusyId] = useState<number | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const toggleEditMode = () => {
    setEditMode((prev) => {
      if (prev) {
        setSelectedIds([]);
        setBulkClientStage('');
      }
      return !prev;
    });
  };

  const runConfirm = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm();
    } finally {
      setConfirmBusy(false);
      setConfirmDialog(null);
    }
  };

  useEffect(() => {
    setColFilters((prev) => ({
      ...prev,
      currentStage: initialStage && initialStage !== 'All' ? [initialStage] : [],
    }));
  }, [initialStage]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      api
        .getApplications({
          search: search.trim() || undefined,
          skill: skill.trim() || undefined,
        })
        .then((res) => {
          if (active) {
            setAllRows(res.applications);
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
  }, [search, skill, refreshKey]);

  const setColFilter = (key: ColFilterKey, values: string[]) => {
    setColFilters((prev) => ({ ...prev, [key]: values }));
  };

  const buildOptions = useMemo(() => {
    const map: Record<ColFilterKey, FilterChipOption[]> = {
      clientName: [],
      profileName: [],
      currentStage: [],
      slaLevel: [],
      internalQueue: [],
      clientStageStatus: [],
      resumeSource: [],
      workingMode: [],
      ownerName: [],
    };
    const keys = Object.keys(map) as ColFilterKey[];
    for (const key of keys) {
      const counts = new Map<string, number>();
      for (const row of allRows) {
        const val = getRowColValue(row, key);
        counts.set(val, (counts.get(val) ?? 0) + 1);
      }
      map[key] = Array.from(counts.entries())
        .sort(([a, ca], [b, cb]) => cb - ca || a.localeCompare(b))
        .map(([value, count]) => ({
          value,
          label: value,
          count,
          toneClass: getColorfulChipTone(value),
        }));
    }
    return map;
  }, [allRows]);

  const rows = useMemo(() => {
    const keys = Object.keys(colFilters) as ColFilterKey[];
    return allRows.filter((row) =>
      keys.every((k) => {
        const allowed = colFilters[k];
        if (!allowed || allowed.length === 0) return true;
        return allowed.includes(getRowColValue(row, k));
      }),
    );
  }, [allRows, colFilters]);

  const activeFilterEntries = useMemo(() => {
    const out: Array<{ key: ColFilterKey; value: string; toneClass: string }> = [];
    (Object.keys(colFilters) as ColFilterKey[]).forEach((k) => {
      colFilters[k].forEach((val) => {
        out.push({ key: k, value: val, toneClass: getColorfulChipTone(val) });
      });
    });
    return out;
  }, [colFilters]);

  const hasFilters = Boolean(search.trim()) || Boolean(skill.trim()) || activeFilterEntries.length > 0;

  const clearAllFilters = () => {
    setSearch('');
    setSkill('');
    setColFilters({
      clientName: [],
      profileName: [],
      currentStage: [],
      slaLevel: [],
      internalQueue: [],
      clientStageStatus: [],
      resumeSource: [],
      workingMode: [],
      ownerName: [],
    });
  };

  const removeSingleFilter = (key: ColFilterKey, value: string) => {
    setColFilters((prev) => ({
      ...prev,
      [key]: prev[key].filter((v) => v !== value),
    }));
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

  const handleToggleInternal = (row: ApplicationRow) => {
    const isAssigned = Boolean(row.assignedToInternal);
    setConfirmDialog({
      title: isAssigned ? 'Unassign from Internal Queue?' : 'Assign to Internal Queue?',
      scopeLabel: `${row.candidateName} · ${row.clientName}`,
      message: isAssigned
        ? 'This candidate will be removed from the Internal Interview Tracker and returned to the Master Database.'
        : 'This candidate will be moved into the Active Internal Interview Tracker queue for screening.',
      fromValue: isAssigned ? 'Assigned (Internal)' : 'Unassigned',
      toValue: isAssigned ? 'Unassigned' : 'Assigned (Internal)',
      tone: isAssigned ? 'warning' : 'info',
      confirmLabel: isAssigned ? 'Unassign' : 'Assign Internal',
      onConfirm: async () => {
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
      },
    });
  };

  const handleBulkAssignInternal = () => {
    if (selectedIds.length === 0) return;
    const count = selectedIds.length;
    setConfirmDialog({
      title: 'Assign Selected Candidates to Internal?',
      scopeLabel: `${count} selected candidate${count === 1 ? '' : 's'}`,
      message: 'Selected eligible records will be assigned to the Internal Interview Tracker queue.',
      fromValue: 'Master Database',
      toValue: 'Internal Interviews',
      tone: 'info',
      confirmLabel: `Assign ${count}`,
      onConfirm: async () => {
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
      },
    });
  };

  const handleBulkUnassignInternal = () => {
    if (selectedIds.length === 0) return;
    const count = selectedIds.length;
    setConfirmDialog({
      title: 'Unassign Selected Candidates?',
      scopeLabel: `${count} selected candidate${count === 1 ? '' : 's'}`,
      message: 'Selected records will be removed from the Internal Interview queue back to the Master Database.',
      fromValue: 'Internal Interviews',
      toValue: 'Master Database',
      tone: 'warning',
      confirmLabel: `Unassign ${count}`,
      onConfirm: async () => {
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
      },
    });
  };

  const handleBulkStageApply = (nextClientStage: string) => {
    if (!nextClientStage || selectedIds.length === 0) return;
    const count = selectedIds.length;
    const lower = nextClientStage.toLowerCase();
    const tone =
      lower.includes('reject') || lower.includes('drop') || lower.includes('back')
        ? 'danger'
        : lower.includes('hold')
          ? 'warning'
          : 'info';
    setConfirmDialog({
      title: 'Bulk Update Client Stage?',
      scopeLabel: `${count} selected candidate${count === 1 ? '' : 's'}`,
      message: 'This will update the client stage status for all selected candidates at once.',
      fromValue: 'Multiple / Current',
      toValue: nextClientStage,
      consequence: 'All affected pipeline metrics and stage trackers will refresh immediately.',
      tone,
      confirmLabel: `Update ${count} Record${count === 1 ? '' : 's'}`,
      onConfirm: async () => {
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
      },
    });
  };

  const handleQuickClientStage = (row: ApplicationRow, nextClientStage: string) => {
    if (!nextClientStage || nextClientStage === row.clientStageStatus) return;
    const lower = nextClientStage.toLowerCase();
    const tone =
      lower.includes('reject') || lower.includes('drop') || lower.includes('back')
        ? 'danger'
        : lower.includes('hold') || lower.includes('select') || lower.includes('offer')
          ? 'warning'
          : 'info';
    setConfirmDialog({
      title: 'Confirm Client Stage Change',
      scopeLabel: `${row.candidateName} · ${row.clientName}`,
      message: `Change client stage status for ${row.candidateName}?`,
      fromValue: row.clientStageStatus || 'NA',
      toValue: nextClientStage,
      consequence:
        tone === 'danger'
          ? 'This moves the candidate into a closed/rejected status.'
          : 'This updates the active pipeline stage and dashboard counts.',
      tone,
      confirmLabel: 'Confirm Change',
      onConfirm: async () => {
        try {
          await api.updateApplication(row.id, { clientStageStatus: nextClientStage });
          onNotify(`Updated ${row.candidateName} to "${nextClientStage}".`);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Failed to update stage.', 'error');
        }
      },
    });
  };

  const handleExport = async () => {
    try {
      await api.downloadExportCsv();
      onNotify('CSV export downloaded.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const hasAllScope =
    user.permissions?.candidates?.dataScope === 'all' ||
    (!user.permissions && user.role === 'admin');
  const showOwnerCol = hasAllScope || buildOptions.ownerName.length > 1;

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-2.5">
      {/* Compact Header & Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A] whitespace-nowrap">
            {hasAllScope ? 'Master Candidate Database' : 'My Candidates'}
          </h1>
          <span className="text-xs font-mono tabular-nums text-[#64748B] whitespace-nowrap">
            {rows.length} / {allRows.length} rows
          </span>
          {overdueCount > 0 && (
            <button
              type="button"
              onClick={() => setColFilter('slaLevel', ['Overdue'])}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded tabular-nums cursor-pointer"
            >
              <AlertCircle className="w-3 h-3" />
              {overdueCount} SLA overdue
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {Boolean(user.permissions?.candidates?.canEdit) && (
            <EditModeToggle active={editMode} onToggle={toggleEditMode} />
          )}
          <BulkImportControls
            moduleKey="candidates"
            canEdit={Boolean(user.permissions?.candidates?.canEdit)}
            onImported={onMutated}
            onExportCsv={user.permissions?.candidates?.canExport !== false ? handleExport : undefined}
            compact
          />
          <button
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Candidate</span>
          </button>
        </div>
      </div>

      {/* Slim Search + Quick Colorful Filter Trigger Strip */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-2 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, role, location..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
          </div>
          <input
            type="text"
            value={skill}
            onChange={(e) => setSkill(e.target.value)}
            placeholder="Filter skill (e.g. React, Java)"
            className="h-8 w-44 px-2.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
          />

          <div className="flex items-center gap-1 text-[11px] text-[#64748B] pl-1">
            <Filter className="w-3 h-3" />
            <span className="hidden sm:inline">Source:</span>
            <ColumnFilterPopover
              title="Source"
              options={buildOptions.resumeSource}
              selected={colFilters.resumeSource}
              onChange={(next) => setColFilter('resumeSource', next)}
            />
          </div>

          <div className="ml-auto flex items-center gap-2 text-[11px] text-[#64748B]">
            <span className="hidden md:inline">
              Click any column filter icon to select colorful value boxes
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded cursor-pointer"
              >
                <X className="w-3 h-3" />
                Clear all
              </button>
            )}
          </div>
        </div>

        {/* Active Colorful Filter Boxes */}
        {activeFilterEntries.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#F1F5F9]">
            {activeFilterEntries.map((entry) => (
              <button
                key={`${entry.key}:${entry.value}`}
                type="button"
                onClick={() => removeSingleFilter(entry.key, entry.value)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer ${entry.toneClass}`}
                title={`Remove ${FILTER_LABELS[entry.key]}: ${entry.value}`}
              >
                <span className="opacity-70">{FILTER_LABELS[entry.key]}:</span>
                <span>{entry.value}</span>
                <X className="w-3 h-3 ml-0.5" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bulk Action Toolbar */}
      {editMode && selectedIds.length > 0 && (
        <div className="shrink-0 bg-[#EFF6FF] border border-[#93C5FD] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] tabular-nums">
            <CheckSquare className="w-4 h-4" />
            <span>
              {selectedIds.length} row{selectedIds.length === 1 ? '' : 's'} selected
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={handleBulkAssignInternal}
              disabled={bulkBusy}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Assign to Internal</span>
            </button>
            <button
              onClick={handleBulkUnassignInternal}
              disabled={bulkBusy}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-md cursor-pointer disabled:opacity-50"
            >
              <UserMinus className="w-3.5 h-3.5" />
              <span>Unassign</span>
            </button>
            <CustomSelect
              value={bulkClientStage}
              disabled={bulkBusy}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  setBulkClientStage('');
                  handleBulkStageApply(val);
                }
              }}
              className="h-7 px-2 text-xs bg-white border border-[#CBD5E1] rounded-md text-[#334155]"
            >
              <option value="">Bulk Client Stage...</option>
              {CLIENT_STAGE_OPTIONS.map((cs) => (
                <option key={cs} value={cs}>
                  {cs}
                </option>
              ))}
            </CustomSelect>
            <button
              onClick={() => setSelectedIds([])}
              className="px-2 py-1 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Full-Width High-Density Table with Frozen Left Columns */}
      <div className="flex-1 min-h-[260px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
        {error ? (
          <div className="p-6 text-sm text-[#B91C1C]">{error}</div>
        ) : loading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-8 bg-[#F8FAFC] rounded animate-pulse" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F172A]">No candidates match these filters</p>
            <p className="text-xs text-[#64748B]">
              Try removing a colorful filter chip or add a new candidate record.
            </p>
            {hasFilters && (
              <button
                onClick={clearAllFilters}
                className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#93C5FD] rounded-md cursor-pointer"
              >
                Reset All Filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Card List (avoids frozen-column blockage on phones) */}
            <div className="md:hidden divide-y divide-[#DDE3EA] overflow-y-auto flex-1 min-h-0">
              {rows.map((row) => {
                const isSelected = selectedIds.includes(row.id);
                const assigned = Boolean(row.assignedToInternal);
                const toggleable = canToggleInternal(row);
                const multiCount = row.candidateSubmissionsCount || 1;
                return (
                  <div
                    key={row.id}
                    onClick={() => onOpenCandidate(row.id)}
                    className={`p-3.5 space-y-2.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#EFF6FF]' : 'bg-white active:bg-[#F0F4F9]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {editMode && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleRow(row.id)}
                            aria-label={`Select ${row.candidateName}`}
                            className="mt-0.5 rounded border-[#CBD5E1] cursor-pointer"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-sm font-semibold text-[#0F172A] truncate">
                              {row.candidateName}
                            </span>
                            {multiCount > 1 && (
                              <span className="text-[10px] font-mono tabular-nums text-[#475569] shrink-0">
                                {multiCount}×
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#475569] truncate">
                            {row.clientName} · {row.profileName}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          STAGE_TEXT_COLOR[row.currentStage] || 'text-[#334155]'
                        }`}
                      >
                        {row.currentStage}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#475569]">
                      <span className="font-mono tabular-nums text-[#0F172A]">{row.primaryPhone}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {row.totalExpYears !== null ? `${row.totalExpYears}y` : '—'}
                      </span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {row.currentTotalCtc !== null ? row.currentTotalCtc : '—'}/{row.expectedCtc !== null ? row.expectedCtc : '—'}L
                      </span>
                      {row.officialNoticeDays !== null && (
                        <>
                          <span>·</span>
                          <span className="font-mono tabular-nums">{row.officialNoticeDays}d NP</span>
                        </>
                      )}
                      {row.sla && row.sla.level !== 'none' && (
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border tabular-nums ${
                            SLA_TONE[row.sla.level] || SLA_TONE.ok
                          }`}
                        >
                          {row.sla.daysInStage}d{row.sla.level === 'overdue' ? ' overdue' : ''}
                        </span>
                      )}
                    </div>

                    {row.skills.length > 0 && (
                      <div className="text-[11px] text-[#64748B] truncate">
                        {row.skills
                          .slice(0, 4)
                          .map((s) => s.skillName)
                          .join(' · ')}
                      </div>
                    )}

                    <div
                      className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#F0F4F9]"
                      onClick={editMode ? (e) => e.stopPropagation() : undefined}
                    >
                      <div className="text-[10.5px] text-[#64748B] truncate">
                        {showOwnerCol ? `${row.ownerName} · ` : ''}
                        {formatDateShort(row.sourcedDate)}
                      </div>

                      {editMode ? (
                        <div className="flex items-center gap-1.5">
                          {toggleable && (
                            <button
                              type="button"
                              onClick={() => handleToggleInternal(row)}
                              disabled={rowBusyId === row.id}
                              className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium rounded border cursor-pointer disabled:opacity-50 ${
                                assigned
                                  ? 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]'
                                  : 'bg-white text-[#1D4ED8] border-[#93C5FD]'
                              }`}
                            >
                              {assigned ? 'Unassign' : 'Assign Internal'}
                            </button>
                          )}
                          <CustomSelect
                            value={row.clientStageStatus}
                            onChange={(e) => handleQuickClientStage(row, e.target.value)}
                            className="h-7 px-2 text-[11px] bg-white border border-[#DDE3EA] rounded text-[#334155] max-w-[140px]"
                          >
                            {CLIENT_STAGE_OPTIONS.map((cs) => (
                              <option key={cs} value={cs}>
                                {cs}
                              </option>
                            ))}
                          </CustomSelect>
                        </div>
                      ) : (
                        <span className="text-[11px] font-medium text-[#334155]">
                          {row.clientStageStatus || 'NA'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Spreadsheet Table */}
            <div className="hidden md:block flex-1 min-h-0 overflow-auto">
              <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-20 bg-[#F8FAFC]">
                <tr className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B] border-b border-[#E2E8F0]">
                  {/* Frozen Checkbox (Edit Mode only) */}
                  {editMode && (
                    <th className="sticky left-0 top-0 z-40 w-[34px] min-w-[34px] max-w-[34px] bg-[#F8FAFC] px-2 py-2 border-b border-[#E2E8F0]">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        aria-label="Select all visible candidates"
                        className="rounded border-[#CBD5E1] cursor-pointer"
                      />
                    </th>
                  )}
                  {/* Frozen Candidate */}
                  <th
                    className={`sticky ${editMode ? 'left-[34px]' : 'left-0'} top-0 z-40 w-[166px] min-w-[166px] max-w-[166px] bg-[#F8FAFC] px-2 py-2 whitespace-nowrap border-b border-[#E2E8F0]`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span>Candidate</span>
                      <ColumnFilterPopover
                        title="Source"
                        options={buildOptions.resumeSource}
                        selected={colFilters.resumeSource}
                        onChange={(next) => setColFilter('resumeSource', next)}
                      />
                    </div>
                  </th>
                  {/* Frozen Client · Position (with edge shadow) */}
                  <th
                    className={`sticky ${editMode ? 'left-[200px]' : 'left-[166px]'} top-0 z-40 w-[188px] min-w-[188px] max-w-[188px] bg-[#F8FAFC] px-2 py-2 whitespace-nowrap border-b border-[#E2E8F0] border-r border-[#CBD5E1] sticky-edge-shadow`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span>Client · Position</span>
                      <div className="flex items-center gap-0.5">
                        <ColumnFilterPopover
                          title="Client"
                          options={buildOptions.clientName}
                          selected={colFilters.clientName}
                          onChange={(next) => setColFilter('clientName', next)}
                        />
                        <ColumnFilterPopover
                          title="Position"
                          options={buildOptions.profileName}
                          selected={colFilters.profileName}
                          onChange={(next) => setColFilter('profileName', next)}
                        />
                      </div>
                    </div>
                  </th>
                  {/* Scrollable Columns */}
                  <th className="px-2 py-2 whitespace-nowrap min-w-[155px]">Contact</th>
                  <th className="px-2 py-2 whitespace-nowrap text-right w-[52px]">Exp</th>
                  <th className="px-2 py-2 whitespace-nowrap text-right min-w-[82px]">CTC / ECTC</th>
                  <th className="px-2 py-2 whitespace-nowrap min-w-[96px]">
                    <div className="flex items-center justify-between gap-1">
                      <span>NP · Mode</span>
                      <ColumnFilterPopover
                        title="Work Mode"
                        options={buildOptions.workingMode}
                        selected={colFilters.workingMode}
                        onChange={(next) => setColFilter('workingMode', next)}
                      />
                    </div>
                  </th>
                  <th className="px-2 py-2 whitespace-nowrap min-w-[150px]">Skills</th>
                  <th className="px-2 py-2 whitespace-nowrap min-w-[140px]">
                    <div className="flex items-center justify-between gap-1">
                      <span>Stage &amp; SLA</span>
                      <div className="flex items-center gap-0.5">
                        <ColumnFilterPopover
                          title="Stage"
                          options={buildOptions.currentStage}
                          selected={colFilters.currentStage}
                          onChange={(next) => setColFilter('currentStage', next)}
                        />
                        <ColumnFilterPopover
                          title="SLA Status"
                          options={buildOptions.slaLevel}
                          selected={colFilters.slaLevel}
                          onChange={(next) => setColFilter('slaLevel', next)}
                        />
                      </div>
                    </div>
                  </th>
                  <th className="px-2 py-2 whitespace-nowrap min-w-[116px]">
                    <div className="flex items-center justify-between gap-1">
                      <span>Internal Queue</span>
                      <ColumnFilterPopover
                        title="Internal Queue"
                        options={buildOptions.internalQueue}
                        selected={colFilters.internalQueue}
                        onChange={(next) => setColFilter('internalQueue', next)}
                      />
                    </div>
                  </th>
                  <th className="px-2 py-2 whitespace-nowrap min-w-[142px]">
                    <div className="flex items-center justify-between gap-1">
                      <span>Client Status</span>
                      <ColumnFilterPopover
                        title="Client Status"
                        options={buildOptions.clientStageStatus}
                        selected={colFilters.clientStageStatus}
                        onChange={(next) => setColFilter('clientStageStatus', next)}
                        align="right"
                      />
                    </div>
                  </th>
                  {showOwnerCol && (
                    <th className="px-2 py-2 whitespace-nowrap min-w-[110px]">
                      <div className="flex items-center justify-between gap-1">
                        <span>Owner</span>
                        <ColumnFilterPopover
                          title="Owner"
                          options={buildOptions.ownerName}
                          selected={colFilters.ownerName}
                          onChange={(next) => setColFilter('ownerName', next)}
                          align="right"
                        />
                      </div>
                    </th>
                  )}
                  <th className="px-2.5 py-2 whitespace-nowrap text-right min-w-[84px]">Sourced</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {rows.map((row) => {
                  const isSelected = selectedIds.includes(row.id);
                  const assigned = Boolean(row.assignedToInternal);
                  const toggleable = canToggleInternal(row);
                  const multiCount = row.candidateSubmissionsCount || 1;
                  const stickyCellBg = isSelected
                    ? 'bg-[#EFF6FF]'
                    : 'bg-white group-hover:bg-[#F8FAFC]';

                  return (
                    <tr
                      key={row.id}
                      onClick={() => onOpenCandidate(row.id)}
                      className={`group h-10 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#EFF6FF]' : 'bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {/* Frozen Checkbox (Edit Mode only) */}
                      {editMode && (
                        <td
                          className={`sticky left-0 z-10 w-[34px] min-w-[34px] max-w-[34px] px-2 py-1.5 ${stickyCellBg}`}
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
                      )}
                      {/* Frozen Candidate */}
                      <td
                        className={`sticky ${editMode ? 'left-[34px]' : 'left-0'} z-10 w-[166px] min-w-[166px] max-w-[166px] px-2 py-1.5 whitespace-nowrap ${stickyCellBg}`}
                      >
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs font-medium text-[#0F172A] truncate">
                            {row.candidateName}
                          </span>
                          {multiCount > 1 && (
                            <span
                              className="inline-flex px-1 py-0 rounded text-[9px] font-medium bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1] tabular-nums shrink-0"
                              title="Submitted to multiple positions"
                            >
                              {multiCount}×
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#64748B] truncate">
                          {[row.currentLocation || '—', row.resumeSource || '—'].join(' · ')}
                        </div>
                      </td>
                      {/* Frozen Client · Position */}
                      <td
                        className={`sticky ${editMode ? 'left-[200px]' : 'left-[166px]'} z-10 w-[188px] min-w-[188px] max-w-[188px] px-2 py-1.5 whitespace-nowrap border-r border-[#CBD5E1] sticky-edge-shadow ${stickyCellBg}`}
                      >
                        <div className="text-xs font-medium text-[#334155] truncate">
                          {row.clientName}
                        </div>
                        <div className="text-[10px] text-[#64748B] truncate">
                          {row.profileName}
                        </div>
                      </td>
                      {/* Scrollable Cells */}
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <div className="text-[11px] font-mono tabular-nums text-[#0F172A]">
                          {row.primaryPhone}
                        </div>
                        <div className="text-[10px] text-[#64748B] max-w-[155px] truncate">
                          {row.email || '—'}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap text-right text-[11px] font-mono tabular-nums text-[#334155]">
                        {row.totalExpYears !== null ? `${row.totalExpYears}y` : '—'}
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap text-right text-[11px] font-mono tabular-nums text-[#334155]">
                        {row.currentTotalCtc !== null ? row.currentTotalCtc : '—'}/
                        <span className="text-[#0F172A] font-medium">
                          {row.expectedCtc !== null ? row.expectedCtc : '—'}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap text-[11px] text-[#475569]">
                        <span className="font-mono tabular-nums">
                          {row.officialNoticeDays !== null ? `${row.officialNoticeDays}d` : '—'}
                        </span>
                        {' · '}
                        <span>{row.workingMode || '—'}</span>
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap text-[11px] text-[#475569] max-w-[160px] truncate">
                        {row.skills.length > 0
                          ? row.skills
                              .slice(0, 3)
                              .map((s) => s.skillName)
                              .join(' · ')
                          : '—'}
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[11px] font-medium ${STAGE_TEXT_COLOR[row.currentStage] || 'text-[#334155]'}`}
                          >
                            {row.currentStage}
                          </span>
                          {row.sla && row.sla.level !== 'none' && (
                            <span
                              className={`inline-flex px-1 py-0 rounded text-[9px] font-medium border tabular-nums ${
                                SLA_TONE[row.sla.level] || SLA_TONE.ok
                              }`}
                            >
                              {row.sla.daysInStage}d{row.sla.level === 'overdue' ? '!' : ''}
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        className="px-2 py-1.5 whitespace-nowrap"
                        onClick={editMode ? (e) => e.stopPropagation() : undefined}
                      >
                        {toggleable ? (
                          editMode ? (
                            <button
                              onClick={() => handleToggleInternal(row)}
                              disabled={rowBusyId === row.id}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded border transition-colors cursor-pointer disabled:opacity-50 ${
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
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                assigned
                                  ? 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]'
                                  : 'bg-[#F4F6F8] text-[#64748B] border-[#E2E6EC]'
                              }`}
                            >
                              {assigned ? 'Assigned' : 'Unassigned'}
                            </span>
                          )
                        ) : (
                          <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
                            {row.sharedWithClient === 'Yes' ? 'Client Shared' : 'Completed'}
                          </span>
                        )}
                      </td>
                      <td
                        className="px-2 py-1.5 whitespace-nowrap"
                        onClick={editMode ? (e) => e.stopPropagation() : undefined}
                      >
                        {editMode ? (
                          <CustomSelect
                            value={row.clientStageStatus}
                            onChange={(e) => handleQuickClientStage(row, e.target.value)}
                            className="h-6 px-1 text-[10px] bg-white border border-[#E2E8F0] rounded text-[#334155] focus:outline-none focus:border-[#1D4ED8] max-w-[140px]"
                          >
                            {CLIENT_STAGE_OPTIONS.map((cs) => (
                              <option key={cs} value={cs}>
                                {cs}
                              </option>
                            ))}
                          </CustomSelect>
                        ) : (
                          <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F4F6F8] text-[#334155] border border-[#E2E6EC] max-w-[140px] truncate">
                            {row.clientStageStatus || 'NA'}
                          </span>
                        )}
                      </td>
                      {showOwnerCol && (
                        <td className="px-2 py-1.5 whitespace-nowrap text-[11px] text-[#475569] truncate max-w-[115px]">
                          {row.ownerName}
                        </td>
                      )}
                      <td className="px-2.5 py-1.5 whitespace-nowrap text-right text-[11px] font-mono tabular-nums text-[#64748B]">
                        {formatDateShort(row.sourcedDate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
      <ConfirmDialog
        dialog={confirmDialog}
        busy={confirmBusy}
        onCancel={() => {
          if (!confirmBusy) setConfirmDialog(null);
        }}
        onConfirm={runConfirm}
      />
    </div>
  );
}
