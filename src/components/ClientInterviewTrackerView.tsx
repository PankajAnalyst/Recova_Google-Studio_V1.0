import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  Plus,
  Search,
  Star,
} from 'lucide-react';
import {
  api,
  type ClientInterviewItem,
  type ClientInterviewSummary,
  type ClientItem,
} from '../lib/api';
import { CLIENT_ROUND_TYPES, getInterviewStatusTone } from '../shared/ats';
import type { EffectiveModulePermission } from '../shared/rbac';
import { InterviewRoundModal } from './InterviewRoundModal';

interface ClientInterviewTrackerViewProps {
  clients: ClientItem[];
  permission: EffectiveModulePermission;
  onOpenCandidate: (appId: number) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  refreshKey: number;
  onMutated: () => void;
  onJumpToOffers: () => void;
}

const EMPTY_SUMMARY: ClientInterviewSummary = {
  total: 0,
  shortlistingPending: 0,
  toBeInterviewed: 0,
  scheduled: 0,
  feedbackPending: 0,
  roundSelected: 0,
  finalSelected: 0,
  rejectedOrDropped: 0,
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

  const [modalTarget, setModalTarget] = useState<ClientInterviewItem | null>(null);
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
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load client tracker.', 'error');
    } finally {
      setLoading(false);
    }
  }, [search, bucket, roundType, clientId, onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshKey]);

  const handleMarkFinalSelect = async (item: ClientInterviewItem) => {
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
  };

  const handleExport = async () => {
    try {
      await api.downloadClientInterviewsCsv();
      onNotify('Exported Client Interview Tracker CSV.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const kpis = [
    { label: 'Total Shared', value: summary.total, filter: 'All', tone: 'text-[#0F172A]' },
    { label: 'Shortlist Pending', value: summary.shortlistingPending, filter: 'Shortlisting Pending', tone: 'text-[#B45309]' },
    { label: 'To Be Interviewed', value: summary.toBeInterviewed, filter: 'To be Interviewed', tone: 'text-[#1D4ED8]' },
    { label: 'Scheduled', value: summary.scheduled, filter: 'Scheduled', tone: 'text-[#1D4ED8]' },
    { label: 'Feedback Pending', value: summary.feedbackPending, filter: 'Feedback Pending', tone: 'text-[#B45309]' },
    { label: 'Round Selected', value: summary.roundSelected, filter: 'Round Selected', tone: 'text-[#15803D]' },
    { label: 'Final Selected', value: summary.finalSelected, filter: 'Final Selected', tone: 'text-[#15803D]' },
    { label: 'Rejected / Dropped', value: summary.rejectedOrDropped, filter: 'Rejected / Dropped', tone: 'text-[#B91C1C]' },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#0F172A]">
            Client Interview Tracker
          </h1>
          <p className="text-xs text-[#64748B]">
            Track profiles shared with clients through shortlisting, L1/L2/L3/Manager/HR slots, panel feedback, and handoff to Offers &amp; DOJ.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onJumpToOffers}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
          >
            <span>Offers &amp; DOJ</span>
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
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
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
            placeholder="Search candidate, client, panel, SPOC..."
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
        </select>
        <select
          value={bucket}
          onChange={(e) => setBucket(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-[#E2E8F0] rounded-md"
        >
          <option value="All">All Statuses</option>
          <option value="Shortlisting Pending">Shortlisting Pending</option>
          <option value="To be Interviewed">To be Interviewed</option>
          <option value="Scheduled">Scheduled</option>
          <option value="Feedback Pending">Feedback Pending</option>
          <option value="Round Selected">Round Selected</option>
          <option value="Final Selected">Final Selected</option>
          <option value="Rejected / Dropped">Rejected / Dropped</option>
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
                <th className="py-2.5 px-3">Stage / Status</th>
                <th className="py-2.5 px-3">Rounds History</th>
                <th className="py-2.5 px-3">Latest Slot &amp; Mode</th>
                <th className="py-2.5 px-3">Panel / SPOC</th>
                <th className="py-2.5 px-3">Rating &amp; Feedback</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#64748B]">
                    Loading Client Interview Tracker...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#64748B]">
                    No client-shared candidates match this filter. Share passed profiles from the Internal Interview Tracker to track them here.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const r = item.latestRound;
                  const canAdvanceRound =
                    permission.canEdit &&
                    ['Round Selected', 'Scheduled', 'Feedback Pending'].includes(item.bucket) &&
                    !item.offerId &&
                    !item.employeeId;
                  const canFinalSelect =
                    permission.canEdit &&
                    item.bucket === 'Round Selected' &&
                    !item.offerId &&
                    !item.employeeId;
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
                        <div className="text-[10px] text-[#94A3B8]">Owner: {item.ownerName}</div>
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap ${getInterviewStatusTone(
                            item.clientStageStatus !== 'NA' ? item.clientStageStatus : item.bucket,
                          )}`}
                        >
                          {item.clientStageStatus !== 'NA' ? item.clientStageStatus : item.bucket}
                        </span>
                        {item.offerStatus && (
                          <div className="text-[10px] text-[#15803D] font-medium mt-1">
                            Offer: {item.offerStatus}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 align-top">
                        {item.clientRounds.length === 0 ? (
                          <span className="text-[11px] text-[#94A3B8]">Awaiting L1 slot</span>
                        ) : (
                          <div className="flex flex-wrap gap-1 max-w-[150px]">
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

                      <td className="py-2.5 px-3 align-top max-w-[200px]">
                        {r?.rating !== null && r?.rating !== undefined && (
                          <div className="inline-flex items-center gap-1 font-semibold text-[#0F172A] tabular-nums mb-0.5">
                            <Star className="w-3 h-3 text-[#B45309] fill-[#B45309]" />
                            {Number(r.rating).toFixed(1)}/5
                          </div>
                        )}
                        <div className="text-[11px] text-[#475569] line-clamp-2">
                          {r?.feedback || r?.nextAction || item.comments || '—'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                          {permission.canEdit && (
                            <button
                              onClick={() => {
                                setModalTarget(item);
                                setModalForceNew(!r);
                                setModalDefaultRound(r?.roundType || 'L1');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#334155] border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
                            >
                              <Calendar className="w-3 h-3" />
                              {r ? 'Update' : 'Assign Slot'}
                            </button>
                          )}
                          {canAdvanceRound && item.bucket === 'Round Selected' && (
                            <button
                              onClick={() => {
                                setModalTarget(item);
                                setModalForceNew(true);
                                setModalDefaultRound(nextRoundTypeAfter(r?.roundType));
                              }}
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
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Round Modal */}
      {modalTarget && (
        <InterviewRoundModal
          open={Boolean(modalTarget)}
          mode="client"
          applicationId={modalTarget.applicationId}
          candidateName={modalTarget.candidateName}
          clientName={modalTarget.clientName}
          profileName={modalTarget.profileName}
          existingRound={modalTarget.latestRound}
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
    </div>
  );
}
