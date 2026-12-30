import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Download,
  ExternalLink,
  Plus,
  Search,
  Star,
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

interface InternalInterviewTrackerViewProps {
  clients: ClientItem[];
  permission: EffectiveModulePermission;
  onOpenCandidate: (appId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
  onJumpToClientTracker: () => void;
}

const EMPTY_SUMMARY: InternalInterviewSummary = {
  total: 0,
  awaitingSlot: 0,
  scheduled: 0,
  feedbackPending: 0,
  passedReadyToShare: 0,
  sharedWithClient: 0,
  rejectedOrNoShow: 0,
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
  const [items, setItems] = useState<InternalInterviewItem[]>([]);
  const [summary, setSummary] = useState<InternalInterviewSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [bucket, setBucket] = useState('All');
  const [clientId, setClientId] = useState('All');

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
        search: search.trim() || undefined,
        bucket,
        clientId,
      });
      setItems(res.items);
      setSummary(res.summary);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load internal tracker.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, bucket, clientId, onNotify]);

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
      onNotify(`${item.candidateName} shared with ${item.clientName} — moved to Client Interview Tracker.`);
      onMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to share with client.', 'error');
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

  const kpis = [
    { label: 'Total Tracked', value: summary.total, filter: 'All', tone: 'text-[#0F172A]' },
    { label: 'Awaiting Slot', value: summary.awaitingSlot, filter: 'Awaiting Slot', tone: 'text-[#B45309]' },
    { label: 'Scheduled', value: summary.scheduled, filter: 'Scheduled', tone: 'text-[#1D4ED8]' },
    { label: 'Feedback Pending', value: summary.feedbackPending, filter: 'Feedback Pending', tone: 'text-[#B45309]' },
    { label: 'Passed · Ready', value: summary.passedReadyToShare, filter: 'Passed', tone: 'text-[#15803D]' },
    { label: 'Shared w/ Client', value: summary.sharedWithClient, filter: 'Shared with Client', tone: 'text-[#6D28D9]' },
    { label: 'Rejected / No Show', value: summary.rejectedOrNoShow, filter: 'Rejected / No Show', tone: 'text-[#B91C1C]' },
  ];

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

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">
            Internal Interview Tracker
          </h1>
          <p className="text-xs text-[#64748B]">
            Candidates shortlisted by team leads or scheduled for internal screening. Passed profiles move to Client Interview Tracker in one click.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onJumpToClientTracker}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
          >
            <span>Client Tracker</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          {permission.canExport && (
            <button
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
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

      {/* KPI Strip (click to filter) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {kpis.map((k) => {
          const active = bucket === k.filter;
          return (
            <button
              key={k.label}
              onClick={() => setBucket(k.filter)}
              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#EFF6FF] border-[#93C5FD]'
                  : 'bg-white border-[#E2E8F0] hover:bg-[#F8FAFC]'
              }`}
            >
              <div className="text-[11px] font-medium text-[#64748B] truncate">{k.label}</div>
              <div className={`text-xl font-bold tabular-nums mt-0.5 ${k.tone}`}>{k.value}</div>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate, phone, interviewer, client..."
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
        <select
          value={bucket}
          onChange={(e) => setBucket(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Statuses</option>
          <option value="Awaiting Slot">Awaiting Slot</option>
          <option value="Scheduled">Scheduled</option>
          <option value="Feedback Pending">Feedback Pending</option>
          <option value="Passed">Passed (Ready to Share)</option>
          <option value="Shared with Client">Shared with Client</option>
          <option value="Rejected / No Show">Rejected / No Show</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 px-3">Candidate</th>
                <th className="py-2.5 px-3">Client &amp; Role</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Slot &amp; Mode</th>
                <th className="py-2.5 px-3">Panel / Lead</th>
                <th className="py-2.5 px-3">Score &amp; Rating</th>
                <th className="py-2.5 px-3">Feedback</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#64748B]">
                    Loading Internal Interview Tracker...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#64748B]">
                    No candidates match this filter. Use &ldquo;Add to Internal Tracker&rdquo; to shortlist a candidate for internal interview.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const r = item.latestRound;
                  const canShare =
                    permission.canEdit &&
                    item.sharedWithClient !== 'Yes' &&
                    item.bucket === 'Passed';
                  return (
                    <tr key={item.applicationId} className="hover:bg-[#F8FAFC] transition-colors">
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
                        <div className="text-[10px] text-[#94A3B8]">Owner: {item.ownerName}</div>
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap ${getInterviewStatusTone(
                            item.bucket === 'Passed'
                              ? 'Screen Select'
                              : item.bucket === 'Shared with Client'
                                ? 'L1 Select'
                                : r?.status || item.internalScreening,
                          )}`}
                        >
                          {item.bucket}
                        </span>
                        {r?.attendanceStatus && r.attendanceStatus !== 'Pending' && (
                          <div className="text-[10px] text-[#64748B] mt-1">
                            Attendance: {r.attendanceStatus}
                          </div>
                        )}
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
                        {r?.rating !== null && r?.rating !== undefined ? (
                          <div className="inline-flex items-center gap-1 font-semibold text-[#0F172A] tabular-nums">
                            <Star className="w-3 h-3 text-[#B45309] fill-[#B45309]" />
                            {Number(r.rating).toFixed(1)}/5
                          </div>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                        {(r?.techSkillsScore || r?.commScore) && (
                          <div className="text-[10px] text-[#64748B] mt-0.5">
                            {r.techSkillsScore ? `Tech: ${r.techSkillsScore}` : ''}
                            {r.techSkillsScore && r.commScore ? ' · ' : ''}
                            {r.commScore ? `Comm: ${r.commScore}` : ''}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top max-w-[210px]">
                        <div className="text-[11px] text-[#475569] line-clamp-2">
                          {r?.feedback || item.comments || '—'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          {permission.canEdit && (
                            <button
                              onClick={() => {
                                setModalTarget(item);
                                setModalForceNew(!r);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
                            >
                              <Calendar className="w-3 h-3" />
                              {r ? 'Update' : 'Schedule'}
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
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Round Schedule / Update Modal */}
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
