import { CustomSelect } from './CustomSelect';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Pencil,
  Plus,
  Star,
  User,
  X,
} from 'lucide-react';
import type { ClientInterviewItem, InterviewRoundItem } from '../lib/api';
import { CLIENT_STAGE_OPTIONS, getInterviewStatusTone } from '../shared/ats';

interface ClientHistoryDrawerProps {
  item: ClientInterviewItem | null;
  canEdit: boolean;
  busy: boolean;
  nextRoundType: string;
  onClose: () => void;
  onOpenCandidate: (appId: number) => void;
  onStageChange: (item: ClientInterviewItem, nextStage: string) => void;
  onScheduleNext: (item: ClientInterviewItem, roundType: string) => void;
  onEditRound: (item: ClientInterviewItem, round: InterviewRoundItem) => void;
  onMarkFinalSelect: (item: ClientInterviewItem) => void;
}

const SLA_TONE: Record<string, string> = {
  overdue: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
  warning: 'text-[#B45309] bg-[#FFFBEB] border-[#FCD34D]',
  ok: 'text-[#475569] bg-[#F8FAFC] border-[#E2E8F0]',
};

export function ClientHistoryDrawer({
  item,
  canEdit,
  busy,
  nextRoundType,
  onClose,
  onOpenCandidate,
  onStageChange,
  onScheduleNext,
  onEditRound,
  onMarkFinalSelect,
}: ClientHistoryDrawerProps) {
  if (!item) return null;

  const chronologicalRounds = [...item.allRounds].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  const canFinalSelect =
    canEdit &&
    item.bucket === 'Round Selected' &&
    !item.offerId &&
    !item.employeeId;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/40">
      <div className="flex-1" onClick={onClose} />
      <aside className="w-full max-w-xl bg-white border-l border-[#E2E8F0] h-full flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-[#0F172A] truncate">
                {item.candidateName}
              </h2>
              {item.sla && item.sla.level !== 'none' && (
                <span
                  className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium border tabular-nums ${
                    SLA_TONE[item.sla.level] || SLA_TONE.ok
                  }`}
                >
                  {item.sla.label}
                </span>
              )}
            </div>
            <p className="text-xs text-[#475569] mt-0.5 truncate">
              {item.clientName} · {item.profileName}
            </p>
            <div className="text-[11px] text-[#64748B] mt-1 flex flex-wrap items-center gap-x-2 tabular-nums">
              <span>{item.primaryPhone}</span>
              {item.totalExpYears !== null && <span>· {item.totalExpYears}y exp</span>}
              {item.expectedCtc !== null && <span>· {item.expectedCtc}L ECTC</span>}
              {item.officialNoticeDays !== null && <span>· {item.officialNoticeDays}d NP</span>}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => onOpenCandidate(item.applicationId)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded-md cursor-pointer"
            >
              <User className="w-3 h-3" />
              Profile
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-white/75 rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline Status & Quick Actions */}
        <div className="px-5 py-3.5 bg-[#EEF9FA] border-b border-[#CFF0F3] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#0F5F66] mb-1">
                Client Round Status
              </label>
              <CustomSelect
                value={item.clientStageStatus}
                disabled={!canEdit || busy}
                onChange={(e) => onStageChange(item, e.target.value)}
                className="w-full h-8 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#0F172A] disabled:opacity-60"
              >
                {CLIENT_STAGE_OPTIONS.map((cs) => (
                  <option key={cs} value={cs}>
                    {cs}
                  </option>
                ))}
              </CustomSelect>
            </div>
            <div className="flex items-center gap-2 sm:justify-end flex-wrap">
              {canEdit && !item.employeeId && (
                <button
                  onClick={() => onScheduleNext(item, nextRoundType)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#93C5FD] hover:bg-[#DBEAFE] rounded-md cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Schedule {nextRoundType}
                </button>
              )}
              {canFinalSelect && (
                <button
                  onClick={() => onMarkFinalSelect(item)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Final Select
                </button>
              )}
            </div>
          </div>
          {item.sharedWithClientDate && (
            <div className="text-[11px] text-[#64748B] tabular-nums">
              Shared with {item.clientName} on {item.sharedWithClientDate} · Owner: {item.ownerName}
            </div>
          )}
        </div>

        {/* Multi-Round Timeline */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Interview Timeline ({chronologicalRounds.length} round{chronologicalRounds.length === 1 ? '' : 's'})
            </h3>
            <span className="text-[11px] text-[#64748B]">Internal → Client</span>
          </div>

          {chronologicalRounds.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center space-y-2">
              <p className="text-xs font-medium text-[#0F172A]">No interview rounds logged yet</p>
              <p className="text-[11px] text-[#64748B]">
                Schedule the first client round (L1) to record panel details, slot time, and scorecards.
              </p>
              {canEdit && (
                <button
                  onClick={() => onScheduleNext(item, 'L1')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  Schedule L1
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {chronologicalRounds.map((round, idx) => {
                const isInternal = round.roundType === 'Internal';
                return (
                  <div
                    key={round.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      isInternal
                        ? 'border-[#E2E6EC] bg-[#F4F6F8]/80'
                        : 'border-[#DCEAFE] bg-[#F0F6FF]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
                            #{idx + 1}
                          </span>
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold ${
                              isInternal
                                ? 'bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1]'
                                : 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#93C5FD]'
                            }`}
                          >
                            {isInternal ? 'Internal Round' : `Client ${round.roundType}`}
                          </span>
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-medium ${getInterviewStatusTone(
                              round.status,
                            )}`}
                          >
                            {round.status}
                          </span>
                          {round.decision && (
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold ${getInterviewStatusTone(
                                round.decision,
                              )}`}
                            >
                              {round.decision}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-x-2 tabular-nums">
                          <span>{round.scheduledAt || 'No slot recorded'}</span>
                          {round.meetingMode && <span>· {round.meetingMode}</span>}
                          {round.interviewerName && <span>· Panel: {round.interviewerName}</span>}
                          {round.clientSpoc && <span>· SPOC: {round.clientSpoc}</span>}
                          {round.meetingLink && (
                            <a
                              href={round.meetingLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[#1D4ED8] hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Link
                            </a>
                          )}
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          onClick={() => onEditRound(item, round)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#334155] bg-white border border-[#DDE3EA] hover:bg-[#F0F4F9] rounded cursor-pointer shrink-0"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      )}
                    </div>

                    {/* Scorecard Scores */}
                    {(round.rating !== null && round.rating !== undefined) ||
                    round.techSkillsScore ||
                    round.commScore ? (
                      <div className="flex flex-wrap items-center gap-3 text-[11px] pt-1 border-t border-[#F1F5F9]">
                        {round.rating !== null && round.rating !== undefined && (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A] tabular-nums">
                            <Star className="w-3 h-3 text-[#B45309] fill-[#B45309]" />
                            {Number(round.rating).toFixed(1)}/5
                          </span>
                        )}
                        {round.techSkillsScore && (
                          <span className="text-[#475569]">
                            Tech: <strong className="text-[#0F172A]">{round.techSkillsScore}</strong>
                          </span>
                        )}
                        {round.commScore && (
                          <span className="text-[#475569]">
                            Comm: <strong className="text-[#0F172A]">{round.commScore}</strong>
                          </span>
                        )}
                        {round.attendanceStatus && round.attendanceStatus !== 'Pending' && (
                          <span className="text-[#475569]">
                            Attendance: <strong className="text-[#0F172A]">{round.attendanceStatus}</strong>
                          </span>
                        )}
                      </div>
                    ) : null}

                    {/* Reasons / Feedback */}
                    {round.holdReason && (
                      <div className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FCD34D] rounded px-2.5 py-1.5">
                        <strong>Hold Reason:</strong> {round.holdReason}
                      </div>
                    )}
                    {round.rejectionReason && (
                      <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded px-2.5 py-1.5">
                        <strong>Rejection Reason:</strong> {round.rejectionReason}
                      </div>
                    )}
                    {round.feedback && (
                      <div className="text-xs text-[#334155] bg-white border border-[#DDE3EA] rounded px-2.5 py-2 whitespace-pre-wrap">
                        {round.feedback}
                      </div>
                    )}
                    {round.nextAction && (
                      <div className="text-[11px] text-[#64748B]">
                        Next action: <span className="font-medium text-[#0F172A]">{round.nextAction}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
