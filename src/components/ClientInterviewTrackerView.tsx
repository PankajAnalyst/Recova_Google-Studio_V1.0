import { CustomSelect } from './CustomSelect';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  History,
  Plus,
  Search,
  Star,
} from 'lucide-react';
import {
  api,
  type ClientInterviewItem,
  type ClientInterviewSummary,
  type ClientItem,
  type InterviewRoundItem,
} from '../lib/api';
import {
  CLIENT_ROUND_TYPES,
  CLIENT_STAGE_OPTIONS,
  getInterviewStatusTone,
} from '../shared/ats';
import type { EffectiveModulePermission } from '../shared/rbac';
import { InterviewRoundModal } from './InterviewRoundModal';
import { ClientHistoryDrawer } from './ClientHistoryDrawer';
import { BulkImportControls } from './BulkImportControls';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';
import { EditModeToggle } from './EditModeToggle';

interface ClientInterviewTrackerViewProps {
  clients: ClientItem[];
  permission: EffectiveModulePermission;
  onOpenCandidate: (appId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
  onJumpToOffers: () => void;
}

type GroupByMode = 'flat' | 'status' | 'position';

const EMPTY_SUMMARY: ClientInterviewSummary = {
  total: 0,
  shortlistingPending: 0,
  toBeInterviewed: 0,
  scheduled: 0,
  feedbackPending: 0,
  onHold: 0,
  roundSelected: 0,
  finalSelected: 0,
  rejectedOrDropped: 0,
  overdueCount: 0,
};

const SLA_TONE: Record<string, string> = {
  overdue: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
  warning: 'text-[#B45309] bg-[#FFFBEB] border-[#FCD34D]',
  ok: 'text-[#475569] bg-[#F8FAFC] border-[#E2E8F0]',
};

function nextRoundTypeAfter(current?: string | null): string {
  if (!current || current === 'Internal') return 'L1';
  if (current === 'L1') return 'L2';
  if (current === 'L2') return 'L3';
  if (current === 'L3') return 'Manager';
  return 'HR';
}

export function ClientInterviewTrackerView({
  clients,
  permission,
  onOpenCandidate,
  onNotify,
  refreshKey,
  onMutated,
  onJumpToOffers,
}: ClientInterviewTrackerViewProps) {
  const [items, setItems] = useState<ClientInterviewItem[]>([]);
  const [summary, setSummary] = useState<ClientInterviewSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bucket, setBucket] = useState('All');
  const [roundType, setRoundType] = useState('All');
  const [clientId, setClientId] = useState('All');

  const [groupBy, setGroupBy] = useState<GroupByMode>('flat');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editMode, setEditMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkStageValue, setBulkStageValue] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const toggleEditMode = () => {
    setEditMode((prev) => {
      if (prev) {
        setSelectedIds([]);
        setBulkStageValue('');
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

  const [drawerAppId, setDrawerAppId] = useState<number | null>(null);

  const [modalTarget, setModalTarget] = useState<ClientInterviewItem | null>(null);
  const [modalExistingRound, setModalExistingRound] = useState<InterviewRoundItem | null>(null);
  const [modalForceNew, setModalForceNew] = useState(false);
  const [modalDefaultRound, setModalDefaultRound] = useState('L1');
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getClientInterviews({
        search: search.trim() || undefined,
        bucket,
        roundType,
        clientId,
      });
      setItems(res.items);
      setSummary(res.summary);
      const visible = new Set(res.items.map((i) => i.applicationId));
      setSelectedIds((prev) => prev.filter((id) => visible.has(id)));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load client tracker.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, bucket, roundType, clientId, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  const drawerItem = useMemo(
    () => (drawerAppId ? items.find((i) => i.applicationId === drawerAppId) || null : null),
    [drawerAppId, items],
  );

  const handleStageUpdate = (item: ClientInterviewItem, nextStage: string) => {
    if (!nextStage || nextStage === item.clientStageStatus) return;
    const lower = nextStage.toLowerCase();
    const tone =
      lower.includes('reject') || lower.includes('drop') || lower.includes('back')
        ? 'danger'
        : lower.includes('hold') || lower.includes('select') || lower.includes('offer')
          ? 'warning'
          : 'info';
    setConfirmDialog({
      title: 'Confirm Client Stage Change',
      scopeLabel: `${item.candidateName} · ${item.clientName}`,
      message: `Update client interview stage for ${item.candidateName}?`,
      fromValue: item.clientStageStatus || 'NA',
      toValue: nextStage,
      consequence:
        tone === 'danger'
          ? 'This moves the candidate out of active client consideration.'
          : 'Pipeline metrics and SLA timers will update to reflect this stage.',
      tone,
      confirmLabel: 'Update Stage',
      onConfirm: async () => {
        setBusyId(item.applicationId);
        try {
          await api.interviewHandoff(item.applicationId, {
            action: 'client_stage_update',
            clientStageStatus: nextStage,
          });
          onNotify(`Updated ${item.candidateName} to "${nextStage}".`);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to update client stage.', 'error');
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleMarkFinalSelect = (item: ClientInterviewItem) => {
    setConfirmDialog({
      title: 'Mark Candidate Final Select?',
      scopeLabel: `${item.candidateName} · ${item.clientName}`,
      message: `Confirm Final Select for ${item.candidateName} and move them into Offers & DOJ?`,
      fromValue: item.clientStageStatus || item.bucket,
      toValue: 'Final Selected',
      consequence: 'An offer record handoff will be initiated in Offers & DOJ.',
      tone: 'info',
      confirmLabel: 'Mark Final Select',
      onConfirm: async () => {
        setBusyId(item.applicationId);
        try {
          await api.interviewHandoff(item.applicationId, { action: 'mark_final_select' });
          onNotify(`${item.candidateName} marked Final Select — moved to Offers & DOJ.`);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to update status.', 'error');
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleBulkStageUpdate = (nextStage: string) => {
    if (!nextStage || selectedIds.length === 0) return;
    const count = selectedIds.length;
    const lower = nextStage.toLowerCase();
    const tone =
      lower.includes('reject') || lower.includes('drop') || lower.includes('back')
        ? 'danger'
        : lower.includes('hold')
          ? 'warning'
          : 'info';
    setConfirmDialog({
      title: 'Bulk Update Client Status?',
      scopeLabel: `${count} selected candidate${count === 1 ? '' : 's'}`,
      message: 'All selected records in the Client Interview Tracker will move to this status.',
      fromValue: 'Multiple / Current',
      toValue: nextStage,
      tone,
      confirmLabel: `Update ${count} Candidate${count === 1 ? '' : 's'}`,
      onConfirm: async () => {
        setBulkBusy(true);
        try {
          const res = await api.bulkUpdateStage({
            applicationIds: selectedIds,
            clientStageStatus: nextStage,
          });
          onNotify(
            `Updated ${res.succeeded} candidate${res.succeeded === 1 ? '' : 's'} to "${nextStage}".`,
          );
          setBulkStageValue('');
          setSelectedIds([]);
          onMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Bulk status update failed.', 'error');
        } finally {
          setBulkBusy(false);
        }
      },
    });
  };

  const handleExport = async () => {
    try {
      await api.downloadClientInterviewsCsv();
      onNotify('Exported Client Interview Tracker CSV.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const groupedItems = useMemo(() => {
    if (groupBy === 'flat') {
      return [{ key: '__all__', label: '', items }];
    }
    const map = new Map<string, ClientInterviewItem[]>();
    for (const item of items) {
      const gKey =
        groupBy === 'status'
          ? item.bucket
          : `${item.clientName} · ${item.profileName}`;
      const list = map.get(gKey) ?? [];
      list.push(item);
      map.set(gKey, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, list]) => ({ key, label: key, items: list }));
  }, [items, groupBy]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSelect = (appId: number) => {
    setSelectedIds((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId],
    );
  };

  const allSelected = items.length > 0 && selectedIds.length === items.length;
  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : items.map((i) => i.applicationId));
  };

  const openScheduleModal = (
    item: ClientInterviewItem,
    round: InterviewRoundItem | null,
    forceNew: boolean,
    defaultRt: string,
  ) => {
    setModalTarget(item);
    setModalExistingRound(round);
    setModalForceNew(forceNew);
    setModalDefaultRound(defaultRt);
  };

  const kpis = [
    { label: 'Total Shared', value: summary.total, filter: 'All', tone: 'text-[#0F172A]' },
    { label: 'Shortlist Pending', value: summary.shortlistingPending, filter: 'Shortlisting Pending', tone: 'text-[#B45309]' },
    { label: 'To Be Interviewed', value: summary.toBeInterviewed, filter: 'To be Interviewed', tone: 'text-[#1D4ED8]' },
    { label: 'Scheduled', value: summary.scheduled, filter: 'Scheduled', tone: 'text-[#1D4ED8]' },
    { label: 'Feedback Pending', value: summary.feedbackPending, filter: 'Feedback Pending', tone: 'text-[#B45309]' },
    { label: 'On Hold', value: summary.onHold, filter: 'On Hold', tone: 'text-[#B45309]' },
    { label: 'Round Selected', value: summary.roundSelected, filter: 'Round Selected', tone: 'text-[#15803D]' },
    { label: 'Final Selected', value: summary.finalSelected, filter: 'Final Selected', tone: 'text-[#15803D]' },
    { label: 'Rejected / Dropped', value: summary.rejectedOrDropped, filter: 'Rejected / Dropped', tone: 'text-[#B91C1C]' },
  ];

  const showCheckboxes = editMode && permission.canEdit;
  const colCount = showCheckboxes ? 9 : 8;

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-2.5">
      {/* Header */}
      <div className="shrink-0 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">
            Client Interview Tracker
          </h1>
          <p className="text-xs text-[#64748B]">
            Update client round stages inline, group by Status or Position, and inspect full multi-round scorecards in the History Drawer.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {summary.overdueCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md tabular-nums">
              <AlertCircle className="w-3.5 h-3.5" />
              {summary.overdueCount} SLA overdue
            </span>
          )}
          <button
            onClick={onJumpToOffers}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
          >
            <span>Offers &amp; DOJ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          {permission.canEdit && (
            <EditModeToggle active={editMode} onToggle={toggleEditMode} />
          )}
          <BulkImportControls
            moduleKey="client_interviews"
            canEdit={permission.canEdit}
            onImported={onMutated}
            onExportCsv={permission.canExport ? handleExport : undefined}
            compact
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="shrink-0 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-9 gap-2">
        {kpis.map((k) => {
          const active = bucket === k.filter;
          return (
            <button
              key={k.label}
              onClick={() => setBucket(k.filter)}
              className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EFF6FF] border-[#93C5FD]'
                  : 'bg-white border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              <div className="text-[10px] font-medium text-[#64748B] truncate">{k.label}</div>
              <div className={`text-lg font-bold tabular-nums mt-0.5 ${k.tone}`}>{k.value}</div>
            </button>
          );
        })}
      </div>

      {/* Filter & Group By Bar */}
      <div className="shrink-0 bg-white border border-[#E2E8F0] rounded-lg p-2.5 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate, client, panel, SPOC..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
          />
        </div>
        <CustomSelect
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Clients</option>
          {clients.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
        </CustomSelect>
        <CustomSelect
          value={roundType}
          onChange={(e) => setRoundType(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Rounds</option>
          {CLIENT_ROUND_TYPES.map((rt) => (
            <option key={rt} value={rt}>
              {rt}
            </option>
          ))}
        </CustomSelect>
        <CustomSelect
          value={bucket}
          onChange={(e) => setBucket(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Statuses</option>
          <option value="Shortlisting Pending">Shortlisting Pending</option>
          <option value="To be Interviewed">To be Interviewed</option>
          <option value="Scheduled">Scheduled</option>
          <option value="Feedback Pending">Feedback Pending</option>
          <option value="On Hold">On Hold</option>
          <option value="Round Selected">Round Selected</option>
          <option value="Final Selected">Final Selected</option>
          <option value="Rejected / Dropped">Rejected / Dropped</option>
        </CustomSelect>
        <div className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 ml-auto">
          {(['flat', 'status', 'position'] as GroupByMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setGroupBy(mode)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded capitalize cursor-pointer ${
                groupBy === mode
                  ? 'bg-white text-[#1D4ED8] border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {mode === 'flat' ? 'Flat' : `By ${mode}`}
            </button>
          ))}
        </div>
      </div>

      {/* Bulk Status Toolbar */}
      {showCheckboxes && selectedIds.length > 0 && (
        <div className="shrink-0 bg-[#EFF6FF] border border-[#93C5FD] rounded-lg px-4 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] tabular-nums">
            <CheckSquare className="w-4 h-4" />
            <span>
              {selectedIds.length} candidate{selectedIds.length === 1 ? '' : 's'} selected
            </span>
          </div>
          <div className="flex items-center gap-2">
            <CustomSelect
              value={bulkStageValue}
              disabled={bulkBusy}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  setBulkStageValue('');
                  handleBulkStageUpdate(val);
                }
              }}
              className="h-8 px-2.5 text-xs bg-white border border-[#CBD5E1] rounded-md text-[#334155]"
            >
              <option value="">Bulk Set Client Status...</option>
              {CLIENT_STAGE_OPTIONS.map((cs) => (
                <option key={cs} value={cs}>
                  {cs}
                </option>
              ))}
            </CustomSelect>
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
      <div className="flex-1 min-h-[260px] lg:min-h-0 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[#F0F4F9]">
              <tr className="border-b border-[#DDE3EA] text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                {showCheckboxes && (
                  <th className="w-9 py-2.5 px-3">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all client tracker rows"
                      className="rounded border-[#CBD5E1] cursor-pointer"
                    />
                  </th>
                )}
                <th className="py-2.5 px-3">Candidate</th>
                <th className="py-2.5 px-3">Client &amp; Position</th>
                <th className="py-2.5 px-3">Client Stage &amp; SLA</th>
                <th className="py-2.5 px-3">Rounds History</th>
                <th className="py-2.5 px-3">Latest Slot &amp; Mode</th>
                <th className="py-2.5 px-3">Panel / SPOC</th>
                <th className="py-2.5 px-3">Scorecard</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={colCount} className="py-10 text-center text-[#64748B]">
                    Loading Client Interview Tracker...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={colCount} className="py-10 text-center text-[#64748B]">
                    No client-shared candidates match this filter. Share cleared profiles from the Internal Interview Tracker to track them here.
                  </td>
                </tr>
              ) : (
                groupedItems.map((group) => {
                  const isCollapsed = Boolean(collapsedGroups[group.key]);
                  const groupOverdue = group.items.filter(
                    (i) =>
                      !['Final Selected', 'Rejected / Dropped'].includes(i.bucket) &&
                      i.sla?.level === 'overdue',
                  ).length;
                  return (
                    <Fragment key={group.key}>
                      {groupBy !== 'flat' && (
                        <tr className="bg-[#F8FAFC] border-y border-[#E2E8F0]">
                          <td colSpan={colCount} className="py-2 px-3">
                            <button
                              type="button"
                              onClick={() => toggleGroup(group.key)}
                              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2">
                                {isCollapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
                                )}
                                <span className="text-xs font-semibold text-[#0F172A]">
                                  {group.label}
                                </span>
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-white border border-[#CBD5E1] text-[#475569] tabular-nums">
                                  {group.items.length}
                                </span>
                              </div>
                              {groupOverdue > 0 && (
                                <span className="text-[10px] font-medium text-[#B91C1C] tabular-nums">
                                  {groupOverdue} overdue
                                </span>
                              )}
                            </button>
                          </td>
                        </tr>
                      )}
                      {!isCollapsed &&
                        group.items.map((item) => {
                          const r = item.latestRound;
                          const checked = selectedIds.includes(item.applicationId);
                          const canAdvanceRound =
                            permission.canEdit &&
                            ['Round Selected', 'Scheduled', 'Feedback Pending'].includes(
                              item.bucket,
                            ) &&
                            !item.offerId &&
                            !item.employeeId;
                          const canFinalSelect =
                            permission.canEdit &&
                            item.bucket === 'Round Selected' &&
                            !item.offerId &&
                            !item.employeeId;
                          return (
                            <tr
                              key={item.applicationId}
                              className={`transition-colors ${
                                checked ? 'bg-[#EFF6FF]/60' : 'hover:bg-[#F8FAFC]'
                              }`}
                            >
                              {showCheckboxes && (
                                <td className="py-2.5 px-3 align-top">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSelect(item.applicationId)}
                                    aria-label={`Select ${item.candidateName}`}
                                    className="rounded border-[#CBD5E1] cursor-pointer mt-0.5"
                                  />
                                </td>
                              )}
                              <td className="py-2.5 px-3 align-top">
                                <button
                                  onClick={() => onOpenCandidate(item.applicationId)}
                                  className="font-semibold text-[#0F172A] hover:text-[#1D4ED8] text-left cursor-pointer"
                                >
                                  {item.candidateName}
                                </button>
                                <div className="text-[11px] text-[#64748B] tabular-nums">
                                  {item.primaryPhone}
                                  {item.totalExpYears !== null ? ` · ${item.totalExpYears}y` : ''}
                                  {item.expectedCtc !== null ? ` · ${item.expectedCtc}L` : ''}
                                </div>
                                {item.sharedWithClientDate && (
                                  <div className="text-[10px] text-[#94A3B8] tabular-nums">
                                    Shared: {item.sharedWithClientDate}
                                  </div>
                                )}
                              </td>

                              <td className="py-2.5 px-3 align-top">
                                <div className="font-medium text-[#0F172A]">{item.clientName}</div>
                                <div className="text-[11px] text-[#64748B] max-w-[180px] truncate">
                                  {item.profileName}
                                </div>
                                <div className="text-[10px] text-[#94A3B8]">
                                  Owner: {item.ownerName}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top">
                                <div className="flex flex-col items-start gap-1">
                                  {showCheckboxes ? (
                                    <CustomSelect
                                      value={item.clientStageStatus}
                                      disabled={busyId === item.applicationId}
                                      onChange={(e) => handleStageUpdate(item, e.target.value)}
                                      className="h-7 px-1.5 text-[11px] bg-white border border-[#E2E8F0] rounded text-[#0F172A] focus:outline-none focus:border-[#1D4ED8] disabled:opacity-60"
                                    >
                                      {CLIENT_STAGE_OPTIONS.map((cs) => (
                                        <option key={cs} value={cs}>
                                          {cs}
                                        </option>
                                      ))}
                                    </CustomSelect>
                                  ) : (
                                    <span
                                      className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap ${getInterviewStatusTone(
                                        item.clientStageStatus || item.bucket,
                                      )}`}
                                    >
                                      {item.clientStageStatus || 'NA'}
                                    </span>
                                  )}
                                  {item.sla && item.sla.level !== 'none' && (
                                    <span
                                      className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border tabular-nums ${
                                        SLA_TONE[item.sla.level] || SLA_TONE.ok
                                      }`}
                                    >
                                      {item.sla.label}
                                    </span>
                                  )}
                                  {item.offerStatus && (
                                    <div className="text-[10px] text-[#15803D] font-medium">
                                      Offer: {item.offerStatus}
                                    </div>
                                  )}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top">
                                {item.clientRounds.length === 0 ? (
                                  <span className="text-[11px] text-[#94A3B8]">Awaiting L1</span>
                                ) : (
                                  <div className="flex flex-wrap gap-1 max-w-[140px]">
                                    {[...item.clientRounds].reverse().map((cr) => (
                                      <span
                                        key={cr.id}
                                        className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium ${getInterviewStatusTone(
                                          cr.status,
                                        )}`}
                                        title={`${cr.roundType}: ${cr.status}`}
                                      >
                                        {cr.roundType}
                                        {cr.status === 'Completed - Selected'
                                          ? ' ✓'
                                          : cr.status === 'Completed - Rejected'
                                            ? ' ✕'
                                            : ''}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setDrawerAppId(item.applicationId)}
                                  className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                                >
                                  <History className="w-3 h-3" />
                                  <span>
                                    Rounds &amp; History ({item.allRounds.length})
                                  </span>
                                </button>
                              </td>

                              <td className="py-2.5 px-3 align-top">
                                {r?.scheduledAt ? (
                                  <div className="tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                                    {r.scheduledAt}
                                  </div>
                                ) : (
                                  <span className="text-[#94A3B8]">Slot pending</span>
                                )}
                                <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] mt-0.5">
                                  <span>{r?.meetingMode || 'MS Teams'}</span>
                                  {r?.meetingLink && (
                                    <a
                                      href={r.meetingLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-0.5 text-[#1D4ED8] hover:underline"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      Join
                                    </a>
                                  )}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top">
                                <div className="text-[#0F172A] font-medium">
                                  {r?.interviewerName || '—'}
                                </div>
                                <div className="text-[11px] text-[#64748B]">
                                  SPOC: {r?.clientSpoc || item.hiringManager || '—'}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top max-w-[180px]">
                                <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                                  {r?.decision && (
                                    <span
                                      className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold ${getInterviewStatusTone(
                                        r.decision,
                                      )}`}
                                    >
                                      {r.decision}
                                    </span>
                                  )}
                                  {r?.rating !== null && r?.rating !== undefined && (
                                    <span className="inline-flex items-center gap-0.5 font-semibold text-[#0F172A] tabular-nums text-[11px]">
                                      <Star className="w-3 h-3 text-[#B45309] fill-[#B45309]" />
                                      {Number(r.rating).toFixed(1)}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#475569] line-clamp-2">
                                  {r?.holdReason || r?.rejectionReason || r?.feedback || r?.nextAction || item.comments || '—'}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                                  {permission.canEdit && (
                                    <button
                                      onClick={() =>
                                        openScheduleModal(
                                          item,
                                          r,
                                          !r,
                                          r?.roundType || 'L1',
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
                                    >
                                      <Calendar className="w-3 h-3" />
                                      {r ? 'Scorecard' : 'Assign Slot'}
                                    </button>
                                  )}
                                  {canAdvanceRound && item.bucket === 'Round Selected' && (
                                    <button
                                      onClick={() =>
                                        openScheduleModal(
                                          item,
                                          r,
                                          true,
                                          nextRoundTypeAfter(r?.roundType),
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#93C5FD] hover:bg-[#DBEAFE] rounded-md cursor-pointer"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>{nextRoundTypeAfter(r?.roundType)}</span>
                                    </button>
                                  )}
                                  {canFinalSelect && (
                                    <button
                                      onClick={() => handleMarkFinalSelect(item)}
                                      disabled={busyId === item.applicationId}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-md disabled:opacity-50 cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Final Select</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-Round History Drawer */}
      <ClientHistoryDrawer
        item={drawerItem}
        canEdit={permission.canEdit}
        busy={Boolean(drawerItem && busyId === drawerItem.applicationId)}
        nextRoundType={nextRoundTypeAfter(drawerItem?.latestRound?.roundType)}
        onClose={() => setDrawerAppId(null)}
        onOpenCandidate={onOpenCandidate}
        onStageChange={handleStageUpdate}
        onScheduleNext={(target, rt) => openScheduleModal(target, target.latestRound, true, rt)}
        onEditRound={(target, round) => openScheduleModal(target, round, false, round.roundType)}
        onMarkFinalSelect={handleMarkFinalSelect}
      />

      {/* Round Modal */}
      {modalTarget && (
        <InterviewRoundModal
          open={Boolean(modalTarget)}
          mode={modalExistingRound?.roundType === 'Internal' && !modalForceNew ? 'internal' : 'client'}
          applicationId={modalTarget.applicationId}
          candidateName={modalTarget.candidateName}
          clientName={modalTarget.clientName}
          profileName={modalTarget.profileName}
          existingRound={modalExistingRound}
          defaultRoundType={modalDefaultRound}
          forceNewRound={modalForceNew}
          onClose={() => setModalTarget(null)}
          onSaved={() => {
            onMutated();
            loadData();
          }}
          onNotify={onNotify}
        />
      )}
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
