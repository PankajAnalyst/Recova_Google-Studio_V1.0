import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Plus,
  Search,
  Send,
  Star,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  api,
  type ClientItem,
  type EligibleInternalCandidate,
  type InternalInterviewItem,
  type InternalInterviewSummary,
} from '../lib/api';
import { getInterviewStatusTone } from '../shared/ats';
import type { EffectiveModulePermission } from '../shared/rbac';
import { InterviewRoundModal } from './InterviewRoundModal';
import { BulkImportControls } from './BulkImportControls';

interface InternalInterviewTrackerViewProps {
  clients: ClientItem[];
  permission: EffectiveModulePermission;
  onOpenCandidate: (appId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
  onJumpToClientTracker: () => void;
}

type TrackerTab = 'active' | 'eligible' | 'history';
type GroupByMode = 'flat' | 'status' | 'position';

const EMPTY_SUMMARY: InternalInterviewSummary = {
  total: 0,
  activeCount: 0,
  eligibleCount: 0,
  historyCount: 0,
  awaitingSlot: 0,
  scheduled: 0,
  feedbackPending: 0,
  onHold: 0,
  passedReadyToShare: 0,
  sharedWithClient: 0,
  rejectedOrNoShow: 0,
  overdueCount: 0,
};

const SLA_TONE: Record<string, string> = {
  overdue: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
  warning: 'text-[#B45309] bg-[#FFFBEB] border-[#FCD34D]',
  ok: 'text-[#475569] bg-[#F8FAFC] border-[#E2E8F0]',
};

export function InternalInterviewTrackerView({
  clients,
  permission,
  onOpenCandidate,
  onNotify,
  refreshKey,
  onMutated,
  onJumpToClientTracker,
}: InternalInterviewTrackerViewProps) {
  const [tab, setTab] = useState<TrackerTab>('active');
  const [groupBy, setGroupBy] = useState<GroupByMode>('flat');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const [items, setItems] = useState<InternalInterviewItem[]>([]);
  const [summary, setSummary] = useState<InternalInterviewSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bucket, setBucket] = useState('All');
  const [clientId, setClientId] = useState('All');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [modalTarget, setModalTarget] = useState<InternalInterviewItem | null>(null);
  const [modalForceNew, setModalForceNew] = useState(false);

  const [pullOpen, setPullOpen] = useState(false);
  const [eligible, setEligible] = useState<EligibleInternalCandidate[]>([]);
  const [pullSearch, setPullSearch] = useState('');
  const [pullShortlistedBy, setPullShortlistedBy] = useState('Team Lead');
  const [pullInterviewer, setPullInterviewer] = useState('');
  const [pullScheduledAt, setPullScheduledAt] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getInternalInterviews({
        tab,
        search: search.trim() || undefined,
        bucket,
        clientId,
      });
      setItems(res.items);
      setSummary(res.summary);
      const visible = new Set(res.items.map((i) => i.applicationId));
      setSelectedIds((prev) => prev.filter((id) => visible.has(id)));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load internal tracker.', 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, search, bucket, clientId, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  const openPullModal = async () => {
    setPullOpen(true);
    setPullSearch('');
    setPullInterviewer('');
    setPullScheduledAt('');
    try {
      const res = await api.getEligibleForInternal();
      setEligible(res.candidates);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load candidates.', 'error');
    }
  };

  const handlePullCandidate = async (applicationId: number, name: string) => {
    setBusyId(applicationId);
    try {
      await api.interviewHandoff(applicationId, {
        action: 'move_to_internal',
        shortlistedBy: pullShortlistedBy.trim() || 'Team Lead',
        interviewerName: pullInterviewer.trim() || null,
        scheduledAt: pullScheduledAt ? pullScheduledAt.replace('T', ' ') : null,
      });
      onNotify(`${name} added to Internal Interview Tracker.`);
      setPullOpen(false);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to move candidate.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleShareWithClient = async (item: InternalInterviewItem) => {
    setBusyId(item.applicationId);
    try {
      await api.interviewHandoff(item.applicationId, { action: 'share_with_client' });
      onNotify(
        `${item.candidateName} shared with ${item.clientName} — moved to Client Interview Tracker.`,
      );
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to share with client.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkShareWithClient = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await api.bulkShareClient(selectedIds);
      onNotify(
        `Shared ${res.succeeded} candidate${res.succeeded === 1 ? '' : 's'} with clients${
          res.skipped > 0 ? ` (${res.skipped} skipped)` : ''
        }.`,
      );
      setSelectedIds([]);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk share failed.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleUnassign = async (item: InternalInterviewItem) => {
    setBusyId(item.applicationId);
    try {
      await api.interviewHandoff(item.applicationId, { action: 'unassign_internal' });
      onNotify(`${item.candidateName} moved back to Master Database.`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to unassign candidate.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleExport = async () => {
    try {
      await api.downloadInternalInterviewsCsv();
      onNotify('Exported Internal Interview Tracker CSV.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const groupedItems = useMemo(() => {
    if (groupBy === 'flat') {
      return [{ key: '__all__', label: '', items }];
    }
    const map = new Map<string, InternalInterviewItem[]>();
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

  const filteredEligible = eligible.filter((c) => {
    if (!pullSearch.trim()) return true;
    const q = pullSearch.toLowerCase();
    return (
      c.candidateName.toLowerCase().includes(q) ||
      c.clientName.toLowerCase().includes(q) ||
      c.profileName.toLowerCase().includes(q) ||
      c.primaryPhone.includes(q)
    );
  });

  const tabs: Array<{ id: TrackerTab; label: string; count: number; hint: string }> = [
    { id: 'active', label: 'Active Queue', count: summary.activeCount, hint: 'Awaiting slot, scheduled, feedback, or on hold' },
    { id: 'eligible', label: 'Eligible for Client', count: summary.eligibleCount, hint: 'Cleared internal scorecard — ready to share' },
    { id: 'history', label: 'History', count: summary.historyCount, hint: 'Already shared with client or rejected/no show' },
  ];

  const colCount = tab === 'eligible' ? 9 : 8;

  return (
    <div className="lg:h-full lg:min-h-0 flex flex-col gap-3">
      {/* Header */}
      <div className="shrink-0 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">
            Internal Interview Tracker
          </h1>
          <p className="text-xs text-[#64748B]">
            Scorecards gate progression into Eligible for Client. Group by Status or Position to clear bottlenecks fast.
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
            onClick={onJumpToClientTracker}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
          >
            <span>Client Tracker</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <BulkImportControls
            moduleKey="internal_interviews"
            canEdit={permission.canEdit}
            onImported={onMutated}
            compact
          />
          {permission.canExport && (
            <button
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
          {permission.canEdit && (
            <button
              onClick={openPullModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add to Internal Tracker</span>
            </button>
          )}
        </div>
      </div>

      {/* 3-Tab Segmented Switcher */}
      <div className="shrink-0 grid grid-cols-1 md:grid-cols-3 gap-2">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                setBucket('All');
                setSelectedIds([]);
              }}
              className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EFF6FF] border-[#93C5FD]'
                  : 'bg-white border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold ${active ? 'text-[#1D4ED8]' : 'text-[#0F172A]'}`}>
                  {t.label}
                </span>
                <span
                  className={`text-lg font-bold tabular-nums ${
                    t.id === 'eligible'
                      ? 'text-[#047857]'
                      : active
                        ? 'text-[#1D4ED8]'
                        : 'text-[#0F172A]'
                  }`}
                >
                  {t.count}
                </span>
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">{t.hint}</div>
            </button>
          );
        })}
      </div>

      {/* Filter & Group By Bar */}
      <div className="shrink-0 bg-white border border-[#E2E8F0] rounded-lg p-2.5 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate, phone, interviewer, decision..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
          />
        </div>
        <select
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
        </select>
        {tab === 'active' && (
          <select
            value={bucket}
            onChange={(e) => setBucket(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
          >
            <option value="All">All Active Statuses</option>
            <option value="Awaiting Slot">Awaiting Slot ({summary.awaitingSlot})</option>
            <option value="Scheduled">Scheduled ({summary.scheduled})</option>
            <option value="Feedback Pending">Feedback Pending ({summary.feedbackPending})</option>
            <option value="On Hold">On Hold ({summary.onHold})</option>
          </select>
        )}
        {tab === 'history' && (
          <select
            value={bucket}
            onChange={(e) => setBucket(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
          >
            <option value="All">All History</option>
            <option value="Shared with Client">Shared with Client ({summary.sharedWithClient})</option>
            <option value="Rejected / No Show">Rejected / No Show ({summary.rejectedOrNoShow})</option>
          </select>
        )}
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

      {/* Bulk Share Bar on Eligible Tab */}
      {tab === 'eligible' && selectedIds.length > 0 && permission.canEdit && (
        <div className="bg-[#ECFDF5] border border-[#6EE7B7] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-[#047857] tabular-nums">
            {selectedIds.length} cleared candidate{selectedIds.length === 1 ? '' : 's'} selected
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleBulkShareWithClient}
              disabled={bulkBusy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Share Selected with Client</span>
            </button>
            <button
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1.5 text-xs font-medium text-[#065F46] hover:underline cursor-pointer"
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
                {tab === 'eligible' && (
                  <th className="w-9 py-2.5 px-3">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all eligible candidates"
                      className="rounded border-[#CBD5E1] cursor-pointer"
                    />
                  </th>
                )}
                <th className="py-2.5 px-3">Candidate</th>
                <th className="py-2.5 px-3">Client &amp; Position</th>
                <th className="py-2.5 px-3">Status &amp; SLA</th>
                <th className="py-2.5 px-3">Slot &amp; Mode</th>
                <th className="py-2.5 px-3">Panel / Lead</th>
                <th className="py-2.5 px-3">Scorecard</th>
                <th className="py-2.5 px-3">Feedback</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={colCount} className="py-10 text-center text-[#64748B]">
                    Loading Internal Interview Tracker...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={colCount} className="py-10 text-center text-[#64748B]">
                    {tab === 'eligible'
                      ? 'No candidates awaiting client handoff yet. Complete an internal scorecard with "Completed - Selected" to move profiles here.'
                      : tab === 'history'
                        ? 'No historical internal interviews match this filter.'
                        : 'No candidates in the active internal queue. Assign them inline from Master Database or click "Add to Internal Tracker".'}
                  </td>
                </tr>
              ) : (
                groupedItems.map((group) => {
                  const isCollapsed = Boolean(collapsedGroups[group.key]);
                  const groupOverdue = group.items.filter(
                    (i) => i.tab !== 'history' && i.sla?.level === 'overdue',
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
                          const canShare =
                            permission.canEdit &&
                            item.sharedWithClient !== 'Yes' &&
                            item.tab === 'eligible';
                          const canUnassign =
                            permission.canEdit &&
                            item.sharedWithClient !== 'Yes' &&
                            !item.employeeId;
                          const checked = selectedIds.includes(item.applicationId);
                          return (
                            <tr
                              key={item.applicationId}
                              className={`transition-colors ${
                                checked ? 'bg-[#ECFDF5]/60' : 'hover:bg-[#F8FAFC]'
                              }`}
                            >
                              {tab === 'eligible' && (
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
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap ${getInterviewStatusTone(
                                      item.tab === 'eligible'
                                        ? 'Eligible for Client'
                                        : item.bucket === 'Shared with Client'
                                          ? 'L1 Select'
                                          : r?.status || item.internalScreening,
                                    )}`}
                                  >
                                    {item.bucket}
                                  </span>
                                  {item.tab !== 'history' && item.sla && item.sla.level !== 'none' && (
                                    <span
                                      className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border tabular-nums ${
                                        SLA_TONE[item.sla.level] || SLA_TONE.ok
                                      }`}
                                    >
                                      {item.sla.label}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top">
                                {r?.scheduledAt ? (
                                  <div className="tabular-nums font-medium text-[#0F172A] whitespace-nowrap">
                                    {r.scheduledAt}
                                  </div>
                                ) : (
                                  <span className="text-[#94A3B8]">Not scheduled</span>
                                )}
                                <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] mt-0.5">
                                  <span>{r?.meetingMode || 'Video Call'}</span>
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
                                  By: {r?.shortlistedBy || '—'}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top">
                                <div className="flex flex-col items-start gap-1">
                                  {r?.decision ? (
                                    <span
                                      className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold ${getInterviewStatusTone(
                                        r.decision,
                                      )}`}
                                    >
                                      {r.decision}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-[#94A3B8]">Pending</span>
                                  )}
                                  {r?.rating !== null && r?.rating !== undefined && (
                                    <div className="inline-flex items-center gap-1 font-semibold text-[#0F172A] tabular-nums text-[11px]">
                                      <Star className="w-3 h-3 text-[#B45309] fill-[#B45309]" />
                                      {Number(r.rating).toFixed(1)}/5
                                    </div>
                                  )}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top max-w-[200px]">
                                <div className="text-[11px] text-[#475569] line-clamp-2">
                                  {r?.holdReason || r?.rejectionReason || r?.feedback || item.comments || '—'}
                                </div>
                              </td>

                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                                  {permission.canEdit && (
                                    <button
                                      onClick={() => {
                                        setModalTarget(item);
                                        setModalForceNew(!r);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
                                    >
                                      <Calendar className="w-3 h-3" />
                                      {r ? 'Scorecard' : 'Schedule'}
                                    </button>
                                  )}
                                  {canShare && (
                                    <button
                                      onClick={() => handleShareWithClient(item)}
                                      disabled={busyId === item.applicationId}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-md disabled:opacity-50 cursor-pointer"
                                    >
                                      <span>Share w/ Client</span>
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  )}
                                  {canUnassign && tab !== 'history' && (
                                    <button
                                      onClick={() => handleUnassign(item)}
                                      disabled={busyId === item.applicationId}
                                      title="Unassign back to Master Database"
                                      className="inline-flex items-center p-1 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded cursor-pointer disabled:opacity-50"
                                    >
                                      <UserMinus className="w-3.5 h-3.5" />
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

      {/* Round Schedule / Scorecard Modal */}
      {modalTarget && (
        <InterviewRoundModal
          open={Boolean(modalTarget)}
          mode="internal"
          applicationId={modalTarget.applicationId}
          candidateName={modalTarget.candidateName}
          clientName={modalTarget.clientName}
          profileName={modalTarget.profileName}
          existingRound={modalTarget.latestRound}
          forceNewRound={modalForceNew}
          onClose={() => setModalTarget(null)}
          onSaved={() => {
            onMutated();
            loadData();
          }}
          onNotify={onNotify}
        />
      )}

      {/* Pull Candidate into Internal Tracker Modal */}
      {pullOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-lg w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Move Candidate to Internal Interview Tracker
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  Pick a shortlisted candidate from your database and optionally assign an internal interview slot.
                </p>
              </div>
              <button
                onClick={() => setPullOpen(false)}
                className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={pullShortlistedBy}
                onChange={(e) => setPullShortlistedBy(e.target.value)}
                placeholder="Shortlisted by (Lead)"
                className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
              />
              <input
                type="text"
                value={pullInterviewer}
                onChange={(e) => setPullInterviewer(e.target.value)}
                placeholder="Interviewer (optional)"
                className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
              />
              <input
                type="datetime-local"
                value={pullScheduledAt}
                onChange={(e) => setPullScheduledAt(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md tabular-nums"
              />
            </div>

            <div className="px-4 py-2.5 border-b border-[#F1F5F9]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pullSearch}
                  onChange={(e) => setPullSearch(e.target.value)}
                  placeholder="Filter candidates by name, phone, client, or role..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#F1F5F9]">
              {filteredEligible.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#64748B]">
                  All eligible candidates are already in the Internal Interview Tracker.
                </div>
              ) : (
                filteredEligible.map((c) => (
                  <div
                    key={c.applicationId}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] truncate">
                        {c.candidateName}
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate tabular-nums">
                        {c.clientName} · {c.profileName} · {c.primaryPhone}
                        {c.totalExpYears !== null ? ` · ${c.totalExpYears}y` : ''}
                      </div>
                    </div>
                    <button
                      onClick={() => handlePullCandidate(c.applicationId, c.candidateName)}
                      disabled={busyId === c.applicationId}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md shrink-0 disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{pullScheduledAt ? 'Shortlist & Schedule' : 'Add'}</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
