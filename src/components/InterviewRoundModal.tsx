import { CustomSelect } from './CustomSelect';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api, type InterviewRoundItem } from '../lib/api';
import {
  CLIENT_ROUND_TYPES,
  INTERVIEW_ATTENDANCE_OPTIONS,
  INTERVIEW_DECISIONS,
  INTERVIEW_SCORE_OPTIONS,
  MEETING_MODE_OPTIONS,
  ROUND_STATUSES,
  getInterviewStatusTone,
} from '../shared/ats';

const SCORECARD_GATED = new Set(['Completed - Selected', 'On Hold', 'Completed - Rejected']);

interface InterviewRoundModalProps {
  open: boolean;
  mode: 'internal' | 'client';
  applicationId: number;
  candidateName: string;
  clientName: string;
  profileName: string;
  existingRound?: InterviewRoundItem | null;
  defaultRoundType?: string;
  forceNewRound?: boolean;
  onClose: () => void;
  onSaved: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function InterviewRoundModal({
  open,
  mode,
  applicationId,
  candidateName,
  clientName,
  profileName,
  existingRound,
  defaultRoundType,
  forceNewRound = false,
  onClose,
  onSaved,
  onNotify,
}: InterviewRoundModalProps) {
  const isEdit = Boolean(existingRound) && !forceNewRound;
  const isInternal = mode === 'internal';

  const [roundType, setRoundType] = useState<string>(isInternal ? 'Internal' : defaultRoundType || 'L1');
  const [scheduledAt, setScheduledAt] = useState('');
  const [interviewerName, setInterviewerName] = useState('');
  const [panelEmail, setPanelEmail] = useState('');
  const [clientSpoc, setClientSpoc] = useState('');
  const [shortlistedBy, setShortlistedBy] = useState('');
  const [meetingMode, setMeetingMode] = useState('Google Meet');
  const [meetingLink, setMeetingLink] = useState('');
  const [slotConfirmed, setSlotConfirmed] = useState(false);
  const [attendanceStatus, setAttendanceStatus] = useState('Pending');
  const [status, setStatus] = useState('Scheduled');
  const [decision, setDecision] = useState('');
  const [rating, setRating] = useState('');
  const [techSkillsScore, setTechSkillsScore] = useState('');
  const [commScore, setCommScore] = useState('');
  const [holdReason, setHoldReason] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [feedback, setFeedback] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [shareWithClientAfter, setShareWithClientAfter] = useState(false);
  const [moveToFinalSelectAfter, setMoveToFinalSelectAfter] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    if (!open) return;
    if (isEdit && existingRound) {
      setRoundType(existingRound.roundType);
      setScheduledAt(existingRound.scheduledAt || '');
      setInterviewerName(existingRound.interviewerName || '');
      setPanelEmail(existingRound.panelEmail || '');
      setClientSpoc(existingRound.clientSpoc || '');
      setShortlistedBy(existingRound.shortlistedBy || '');
      setMeetingMode(existingRound.meetingMode || 'Google Meet');
      setMeetingLink(existingRound.meetingLink || '');
      setSlotConfirmed(Boolean(existingRound.slotConfirmed));
      setAttendanceStatus(existingRound.attendanceStatus || 'Pending');
      setStatus(existingRound.status || 'Scheduled');
      setDecision(existingRound.decision || '');
      setRating(existingRound.rating !== null && existingRound.rating !== undefined ? String(existingRound.rating) : '');
      setTechSkillsScore(existingRound.techSkillsScore || '');
      setCommScore(existingRound.commScore || '');
      setHoldReason(existingRound.holdReason || '');
      setRejectionReason(existingRound.rejectionReason || '');
      setFeedback(existingRound.feedback || '');
      setNextAction(existingRound.nextAction || '');
    } else {
      setRoundType(isInternal ? 'Internal' : defaultRoundType || 'L1');
      setScheduledAt('');
      setInterviewerName('');
      setPanelEmail('');
      setClientSpoc(existingRound?.clientSpoc || '');
      setShortlistedBy(isInternal ? 'Team Lead' : '');
      setMeetingMode(isInternal ? 'Google Meet' : 'MS Teams');
      setMeetingLink('');
      setSlotConfirmed(false);
      setAttendanceStatus('Pending');
      setStatus('Scheduled');
      setDecision('');
      setRating('');
      setTechSkillsScore('');
      setCommScore('');
      setHoldReason('');
      setRejectionReason('');
      setFeedback('');
      setNextAction('');
    }
    setFormError(null);
    setShareWithClientAfter(false);
    setMoveToFinalSelectAfter(false);
  }, [open, isEdit, existingRound, isInternal, defaultRoundType]);

  if (!open) return null;

  const requiresScorecard = SCORECARD_GATED.has(status);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (requiresScorecard) {
      if (!decision) {
        setFormError('Scorecard gate: select a Hiring Decision before completing this round.');
        return;
      }
      if (!rating || Number.isNaN(Number(rating)) || Number(rating) < 1 || Number(rating) > 5) {
        setFormError('Scorecard gate: enter an Overall Rating between 1 and 5.');
        return;
      }
      if (feedback.trim().length < 8) {
        setFormError('Scorecard gate: add structured evaluation feedback (at least 8 characters).');
        return;
      }
    }

    const executeSave = async () => {
      setSaving(true);
      try {
        const payload = {
          roundType,
          scheduledAt: scheduledAt.trim() || null,
          interviewerName: interviewerName.trim() || null,
          panelEmail: panelEmail.trim() || null,
          clientSpoc: clientSpoc.trim() || null,
          shortlistedBy: shortlistedBy.trim() || null,
          meetingMode,
          meetingLink: meetingLink.trim() || null,
          slotConfirmed,
          attendanceStatus,
          status,
          decision: decision || null,
          rating: rating ? Number(rating) : null,
          techSkillsScore: techSkillsScore || null,
          commScore: commScore || null,
          holdReason: status === 'On Hold' ? holdReason.trim() || null : null,
          rejectionReason: status === 'Completed - Rejected' ? rejectionReason.trim() || null : null,
          feedback: feedback.trim() || null,
          nextAction: nextAction.trim() || null,
          shareWithClientAfter: isInternal && status === 'Completed - Selected' && shareWithClientAfter,
          moveToFinalSelectAfter: !isInternal && status === 'Completed - Selected' && moveToFinalSelectAfter,
        };

        if (isEdit && existingRound) {
          await api.updateInterviewRound(existingRound.id, payload);
          onNotify(
            payload.shareWithClientAfter
              ? `${candidateName} passed internal round & moved to Client Interview Tracker.`
              : payload.moveToFinalSelectAfter
                ? `${candidateName} marked Final Select — ready in Offers & DOJ.`
                : `Updated ${roundType} interview for ${candidateName}.`,
          );
        } else {
          await api.scheduleInterviewRound({ applicationId, ...payload });
          onNotify(
            payload.shareWithClientAfter
              ? `${candidateName} passed internal round & moved to Client Interview Tracker.`
              : `Scheduled ${roundType} interview for ${candidateName}.`,
          );
        }
        setConfirmState(null);
        onSaved();
        onClose();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to save interview round.';
        setFormError(msg);
        onNotify(msg, 'error');
        setConfirmState(null);
      } finally {
        setSaving(false);
      }
    };

    const previousStatus = isEdit && existingRound ? existingRound.status : 'New Round';
    const triggersHandoff =
      (isInternal && status === 'Completed - Selected' && shareWithClientAfter) ||
      (!isInternal && status === 'Completed - Selected' && moveToFinalSelectAfter);

    if (requiresScorecard || triggersHandoff) {
      const tone =
        status === 'Completed - Rejected'
          ? 'danger'
          : status === 'On Hold'
            ? 'warning'
            : 'info';
      const consequence = triggersHandoff
        ? isInternal
          ? `${candidateName} will immediately move into the Client Interview Tracker (Shortlisting Pending).`
          : `${candidateName} will be marked Final Select and queued inside Offers & DOJ.`
        : status === 'Completed - Rejected'
          ? 'This rejection decision and scorecard feedback will be recorded on the candidate timeline.'
          : status === 'On Hold'
            ? 'This round will be placed on hold until updated.'
            : 'This scorecard outcome will be recorded on the candidate interview timeline.';

      setConfirmState({
        title: triggersHandoff
          ? isInternal
            ? 'Save Scorecard & Share with Client?'
            : 'Save Scorecard & Mark Final Select?'
          : `Confirm Interview Outcome: ${status}`,
        message: `Please double-check this ${roundType} round decision for ${candidateName} before saving.`,
        scopeLabel: `${clientName} — ${profileName}`,
        fromValue: previousStatus,
        toValue: status,
        consequence,
        confirmLabel: triggersHandoff ? 'Confirm & Advance' : 'Confirm Outcome',
        tone,
        onConfirm: executeSave,
      });
      return;
    }

    await executeSave();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
      <div className="bg-white border border-[#DDE3EA] rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A] truncate">
              {isEdit
                ? `Update ${isInternal ? 'Internal' : 'Client'} Interview`
                : `Schedule ${isInternal ? 'Internal' : 'Client'} Interview`}
            </h2>
            <p className="text-[11px] text-[#475569] truncate">
              {candidateName} · {clientName} — {profileName}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#64748B] hover:text-[#0F172A] hover:bg-white/75 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Section 1: Scheduling & Panel Details */}
          <div className="rounded-xl bg-[#F0F6FF] border border-[#DCEAFE] p-3.5 space-y-3">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#1557B0] border-b border-[#DCEAFE] pb-1.5">
              1. Schedule &amp; Panel Details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">Round Type</label>
                {isInternal ? (
                  <input
                    value="Internal"
                    disabled
                    className="w-full px-2.5 py-1.5 text-xs border border-[#DDE3EA] rounded-md bg-[#F4F6F8] text-[#475569]"
                  />
                ) : (
                  <CustomSelect
                    value={roundType}
                    onChange={(e) => setRoundType(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  >
                    {CLIENT_ROUND_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </CustomSelect>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Slot Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={scheduledAt.replace(' ', 'T').slice(0, 16)}
                  onChange={(e) => setScheduledAt(e.target.value.replace('T', ' '))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">Meeting Mode</label>
                <CustomSelect
                  value={meetingMode}
                  onChange={(e) => setMeetingMode(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {MEETING_MODE_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </CustomSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  {isInternal ? 'Internal Interviewer / Panel' : 'Client Panel Name'}
                </label>
                <input
                  type="text"
                  value={interviewerName}
                  onChange={(e) => setInterviewerName(e.target.value)}
                  placeholder={isInternal ? 'e.g. Tech Lead Name' : 'e.g. Hiring Manager / Architect'}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  {isInternal ? 'Shortlisted By (Lead / Recruiter)' : 'Client SPOC / Coordinator'}
                </label>
                {isInternal ? (
                  <input
                    type="text"
                    value={shortlistedBy}
                    onChange={(e) => setShortlistedBy(e.target.value)}
                    placeholder="e.g. Team Lead"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                ) : (
                  <input
                    type="text"
                    value={clientSpoc}
                    onChange={(e) => setClientSpoc(e.target.value)}
                    placeholder="e.g. Client TA Coordinator"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Panel Email (Optional)
                </label>
                <input
                  type="email"
                  value={panelEmail}
                  onChange={(e) => setPanelEmail(e.target.value)}
                  placeholder="panel@company.com"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Meeting Link (https://...)
                </label>
                <input
                  type="url"
                  value={meetingLink}
                  onChange={(e) => setMeetingLink(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Status, Attendance & Scores */}
          <div className="rounded-xl bg-[#EEF9FA] border border-[#CFF0F3] p-3.5 space-y-3">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#0F5F66] border-b border-[#CFF0F3] pb-1.5">
              2. Attendance, Status &amp; Ratings
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Round Status
                </label>
                <CustomSelect
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {ROUND_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">Attendance</label>
                <CustomSelect
                  value={attendanceStatus}
                  onChange={(e) => setAttendanceStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {INTERVIEW_ATTENDANCE_OPTIONS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Rating (0–5)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step="0.5"
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  placeholder="e.g. 4.0"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md tabular-nums"
                />
              </div>

              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-xs text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slotConfirmed}
                    onChange={(e) => setSlotConfirmed(e.target.checked)}
                    className="rounded border-[#CBD5E1]"
                  />
                  <span>Slot Confirmed</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Tech Skills Score
                </label>
                <CustomSelect
                  value={techSkillsScore}
                  onChange={(e) => setTechSkillsScore(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  <option value="">Not rated</option>
                  {INTERVIEW_SCORE_OPTIONS.map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Communication Score
                </label>
                <CustomSelect
                  value={commScore}
                  onChange={(e) => setCommScore(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  <option value="">Not rated</option>
                  {INTERVIEW_SCORE_OPTIONS.map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Next Action
                </label>
                <input
                  type="text"
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                  placeholder={isInternal ? 'Share with Client' : 'Schedule L2 / Offer'}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Structured Scorecard Gate */}
          <div className="rounded-xl border border-[#DFE2FE] bg-[#F2F3FF] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE2FE] pb-1.5">
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#3730A3]">
                3. Structured Scorecard {requiresScorecard && <span className="text-[#B45309]">· Required for {status}</span>}
              </div>
              {decision && (
                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getInterviewStatusTone(decision)}`}>
                  {decision}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {INTERVIEW_DECISIONS.map((d) => {
                const active = decision === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDecision(active ? '' : d)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                      active
                        ? getInterviewStatusTone(d)
                        : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>

            {status === 'On Hold' && (
              <div>
                <label className="block text-[11px] font-medium text-[#B45309] mb-1">
                  Hold Reason
                </label>
                <input
                  type="text"
                  value={holdReason}
                  onChange={(e) => setHoldReason(e.target.value)}
                  placeholder="e.g. Budget approval pending, comparing with backup panelist"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#FCD34D] rounded-md"
                />
              </div>
            )}

            {status === 'Completed - Rejected' && (
              <div>
                <label className="block text-[11px] font-medium text-[#B91C1C] mb-1">
                  Rejection Reason
                </label>
                <input
                  type="text"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g. Lack of hands-on Kubernetes/Azure experience"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#FECACA] rounded-md"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-[#475569] mb-1">
                Interview Feedback &amp; Remarks {requiresScorecard && <span className="text-[#B91C1C]">*</span>}
              </label>
              <textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Strengths, gaps, compensation alignment, or panel recommendations (min 8 chars to complete)..."
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-md resize-y"
              />
            </div>

            {formError && (
              <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                {formError}
              </div>
            )}
          </div>

          {isInternal && status === 'Completed - Selected' && (
            <label className="flex items-start gap-2.5 p-3 rounded-md bg-[#ECFDF5] border border-[#6EE7B7] text-xs text-[#047857] cursor-pointer">
              <input
                type="checkbox"
                checked={shareWithClientAfter}
                onChange={(e) => setShareWithClientAfter(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Share with Client now</strong> — immediately move {candidateName} to the{' '}
                <strong>Client Interview Tracker</strong> (Shortlisting Pending).
              </span>
            </label>
          )}

          {!isInternal && status === 'Completed - Selected' && (
            <label className="flex items-start gap-2.5 p-3 rounded-md bg-[#ECFDF5] border border-[#6EE7B7] text-xs text-[#047857] cursor-pointer">
              <input
                type="checkbox"
                checked={moveToFinalSelectAfter}
                onChange={(e) => setMoveToFinalSelectAfter(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Mark as Final Select</strong> — move {candidateName} straight to the{' '}
                <strong>Offers &amp; DOJ</strong> queue.
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#DDE3EA]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#DDE3EA] rounded-md hover:bg-[#F0F4F9] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : isEdit ? 'Save Update' : 'Schedule Round'}
            </button>
          </div>
        </form>
      </div>
      <ConfirmDialog
        dialog={confirmState}
        busy={saving}
        onCancel={() => {
          if (!saving) setConfirmState(null);
        }}
        onConfirm={() => {
          if (confirmState) void confirmState.onConfirm();
        }}
      />
    </div>
  );
}
