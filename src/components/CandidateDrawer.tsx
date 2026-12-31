import { CustomSelect } from './CustomSelect';
import { useEffect, useState } from 'react';
import {
  api,
  type ApplicationRow,
  type EmployeeItem,
  type InterviewRoundItem,
} from '../lib/api';
import {
  CLIENT_STAGE_OPTIONS,
  INTERNAL_SCREENING_OPTIONS,
  REASON_FOR_CHANGE_OPTIONS,
  RESUME_SOURCES,
  ROUND_STATUSES,
  ROUND_TYPES,
  SHARED_CLIENT_OPTIONS,
  STEP1_OPTIONS,
  STEP2_OPTIONS,
  WORKING_MODE_OPTIONS,
  WORKING_STATUS_OPTIONS,
  calculateAgeFromDob,
  calculateAgeingMonths,
  formatDateShort,
  type SkillEntry,
} from '../shared/ats';
import { Plus, Trash2, X } from 'lucide-react';
import { ConfirmDialog, type ConfirmDialogState } from './ConfirmDialog';

interface CandidateDrawerProps {
  applicationId: number | null;
  onClose: () => void;
  onMutated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onJumpToOffers: () => void;
}

type DetailApp = ApplicationRow & {
  dob: string | null;
  dojLastCompany: string | null;
  generalRemarks: string | null;
  requiredSkills: string | null;
  ownerEmail: string;
  createdAt: string;
};

export function CandidateDrawer({
  applicationId,
  onClose,
  onMutated,
  onNotify,
  onJumpToOffers,
}: CandidateDrawerProps) {
  const [tab, setTab] = useState<'profile' | 'skills' | 'rounds' | 'activity'>('profile');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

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

  const [detail, setDetail] = useState<DetailApp | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [skills, setSkills] = useState<SkillEntry[]>([]);
  const [rounds, setRounds] = useState<InterviewRoundItem[]>([]);
  const [employee, setEmployee] = useState<EmployeeItem | null>(null);
  const [logs, setLogs] = useState<
    Array<{ id: number; action: string; summary: string; actorName: string | null; createdAt: string }>
  >([]);

  // New round state
  const [newRoundType, setNewRoundType] = useState<string>('L1');
  const [newRoundDate, setNewRoundDate] = useState('');
  const [newRoundInterviewer, setNewRoundInterviewer] = useState('');
  const [newRoundMode, setNewRoundMode] = useState('Video');
  const [newRoundStatus, setNewRoundStatus] = useState('Scheduled');
  const [newRoundFeedback, setNewRoundFeedback] = useState('');

  const load = async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getApplicationDetail(id);
      setDetail(res.application);
      setSkills(res.skills.length > 0 ? res.skills : [{ skillName: '', yearsExp: null }]);
      setRounds(res.rounds);
      setEmployee(res.employee);
      setLogs(res.logs);
      const a = res.application;
      setForm({
        candidateName: a.candidateName || '',
        primaryPhone: a.primaryPhone || '',
        secondaryPhone: a.secondaryPhone || '',
        email: a.email || '',
        gender: a.gender || '',
        dob: a.dob || '',
        dojLastCompany: a.dojLastCompany || '',
        totalExpYears: a.totalExpYears !== null ? String(a.totalExpYears) : '',
        currentTotalCtc: a.currentTotalCtc !== null ? String(a.currentTotalCtc) : '',
        currentFixedCtc: a.currentFixedCtc !== null ? String(a.currentFixedCtc) : '',
        currentVariableCtc: a.currentVariableCtc !== null ? String(a.currentVariableCtc) : '',
        expectedCtc: a.expectedCtc !== null ? String(a.expectedCtc) : '',
        officialNoticeDays: a.officialNoticeDays !== null ? String(a.officialNoticeDays) : '',
        canJoinIn: a.canJoinIn || '',
        npBuybackDays: a.npBuybackDays !== null ? String(a.npBuybackDays) : '',
        lastWorkingDay: a.lastWorkingDay || '',
        reasonForChange: a.reasonForChange || '',
        workingStatus: a.workingStatus || '',
        workingMode: a.workingMode || '',
        currentLocation: a.currentLocation || '',
        hometown: a.hometown || '',
        holdingOfferRemarks: a.holdingOfferRemarks || '',
        generalRemarks: a.generalRemarks || '',
        commSkillsRating: a.commSkillsRating !== null ? String(a.commSkillsRating) : '',
        mailAckStatus: a.mailAckStatus || '',
        resumeSource: a.resumeSource || 'Naukri',
        maxEducation: a.maxEducation || '',
        major: a.major || '',
        sourcedDate: a.sourcedDate || '',
        calledDate: a.calledDate || '',
        step1Status: a.step1Status || 'Interested',
        step2Detailed: a.step2Detailed || '',
        internalScreening: a.internalScreening || 'NA',
        sharedWithClient: a.sharedWithClient || 'NA',
        sharedWithClientDate: a.sharedWithClientDate || '',
        clientStageStatus: a.clientStageStatus || 'NA',
        comments: a.comments || '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load candidate.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (applicationId) {
      setTab('profile');
      load(applicationId);
    }
  }, [applicationId]);

  if (!applicationId) return null;

  const setField = (key: string, val: string) => setForm((prev) => ({ ...prev, [key]: val }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleanedSkills = skills
        .map((s) => ({
          skillName: s.skillName.trim(),
          yearsExp: s.yearsExp,
        }))
        .filter((s) => s.skillName.length > 0);
      await api.updateApplication(applicationId, {
        ...form,
        skills: cleanedSkills,
      });
      onNotify('Candidate record saved.');
      onMutated();
      await load(applicationId);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRound = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.addRound(applicationId, {
        roundType: newRoundType,
        scheduledAt: newRoundDate || null,
        interviewerName: newRoundInterviewer.trim() || null,
        meetingMode: newRoundMode,
        status: newRoundStatus,
        feedback: newRoundFeedback.trim() || null,
      });
      setNewRoundDate('');
      setNewRoundInterviewer('');
      setNewRoundFeedback('');
      onNotify('Interview round added.');
      onMutated();
      await load(applicationId);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to add round.', 'error');
    }
  };

  const handleDeleteRound = (roundId: number, roundType: string) => {
    setConfirmDialog({
      title: 'Delete Interview Round?',
      scopeLabel: detail ? `${detail.candidateName} · ${roundType}` : roundType,
      message: 'This interview round record and scorecard feedback will be removed permanently.',
      fromValue: roundType,
      toValue: 'Deleted',
      tone: 'danger',
      confirmLabel: 'Delete Round',
      onConfirm: async () => {
        try {
          await api.deleteRound(roundId);
          onNotify('Round deleted.');
          onMutated();
          await load(applicationId);
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Unable to delete round.', 'error');
        }
      },
    });
  };

  const handleDeleteApp = () => {
    if (!detail) return;
    setConfirmDialog({
      title: 'Remove Candidate Application?',
      scopeLabel: `${detail.candidateName} · ${detail.clientName}`,
      message: `Remove the application for ${detail.candidateName}? Joined employee records remain protected.`,
      fromValue: detail.currentStage || 'Active Record',
      toValue: 'Removed',
      consequence: 'This deletes the candidate submission from active pipeline trackers.',
      tone: 'danger',
      confirmLabel: 'Remove Record',
      onConfirm: async () => {
        try {
          await api.deleteApplication(applicationId);
          onNotify(`Removed ${detail.candidateName}.`);
          onMutated();
          onClose();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
        }
      },
    });
  };

  const computedAge = calculateAgeFromDob(form.dob);
  const ageingMonths = calculateAgeingMonths(form.sourcedDate);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/25">
      <div className="w-full max-w-2xl bg-white border-l border-[#E2E8F0] h-full flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 bg-[#F0F6FF] border-b border-[#DCEAFE] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#0F172A] truncate">
              {detail?.candidateName || 'Candidate Record'}
            </h2>
            {detail && (
              <p className="text-xs text-[#64748B] mt-0.5 truncate">
                {detail.clientName} · {detail.profileName} · Owner: {detail.ownerName}
                {employee ? ` · ${employee.employeeCode}` : ''}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary meta strip */}
        {detail && (
          <div className="px-4 sm:px-6 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#475569]">
              <span className="font-semibold text-[#0F172A]">{detail.currentStage}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">Ageing: {ageingMonths} mo</span>
              {computedAge && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums">Age: {computedAge}</span>
                </>
              )}
              {detail.phoneEditedAt && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums text-[#B45309]">
                    Phone edited {formatDateShort(detail.phoneEditedAt.slice(0, 10))}
                  </span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {detail.internalScreening === 'NA' && detail.sharedWithClient !== 'Yes' && (
                <button
                  onClick={() =>
                    setConfirmDialog({
                      title: 'Move to Internal Interview Tracker?',
                      scopeLabel: `${detail.candidateName} · ${detail.clientName}`,
                      message: `Assign ${detail.candidateName} to the internal screening queue?`,
                      fromValue: 'Master Database',
                      toValue: 'Internal Interviews',
                      tone: 'info',
                      confirmLabel: 'Move to Internal',
                      onConfirm: async () => {
                        try {
                          await api.interviewHandoff(applicationId, {
                            action: 'move_to_internal',
                            shortlistedBy: 'Team Lead',
                          });
                          onNotify(`Moved ${detail.candidateName} to Internal Interview Tracker.`);
                          onMutated();
                          await load(applicationId);
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Move failed.', 'error');
                        }
                      },
                    })
                  }
                  className="px-2 py-1 text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#93C5FD] rounded hover:bg-[#DBEAFE] whitespace-nowrap cursor-pointer"
                >
                  → Internal Tracker
                </button>
              )}
              {detail.internalScreening === 'Screen Select' && detail.sharedWithClient !== 'Yes' && (
                <button
                  onClick={() =>
                    setConfirmDialog({
                      title: 'Share Candidate with Client?',
                      scopeLabel: `${detail.candidateName} · ${detail.clientName}`,
                      message: `Share ${detail.candidateName} with ${detail.clientName} and move to Client Interview Tracker?`,
                      fromValue: 'Screen Select (Internal)',
                      toValue: 'Shared with Client',
                      tone: 'info',
                      confirmLabel: 'Share w/ Client',
                      onConfirm: async () => {
                        try {
                          await api.interviewHandoff(applicationId, {
                            action: 'share_with_client',
                          });
                          onNotify(`Shared ${detail.candidateName} with client — moved to Client Tracker.`);
                          onMutated();
                          await load(applicationId);
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Share failed.', 'error');
                        }
                      },
                    })
                  }
                  className="px-2 py-1 text-[11px] font-medium text-white bg-[#15803D] rounded hover:bg-[#166534] whitespace-nowrap cursor-pointer"
                >
                  Share w/ Client →
                </button>
              )}
              <button
                onClick={() => {
                  onClose();
                  onJumpToOffers();
                }}
                className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Manage Offer / DOJ →
              </button>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="px-6 border-b border-[#E2E8F0] flex gap-6 text-xs font-medium">
          {(
            [
              ['profile', 'Profile & CTC'],
              ['skills', `Skills & Bio (${skills.filter((s) => s.skillName.trim()).length})`],
              ['rounds', `Interview Rounds (${rounds.length})`],
              ['activity', `Activity (${logs.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`py-3 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === id
                  ? 'border-[#1D4ED8] text-[#1D4ED8]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-9 bg-[#F8FAFC] rounded animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <div className="text-sm text-[#B91C1C]">{error}</div>
          ) : tab === 'profile' ? (
            <div className="space-y-4">
              {/* Stage Progression */}
              <div className="rounded-xl bg-[#F0F6FF] border border-[#DCEAFE] p-4">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#1557B0] mb-3">
                  Stage Progression
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <FieldSelect label="Step 1 Status" value={form.step1Status || ''} options={STEP1_OPTIONS} onChange={(v) => setField('step1Status', v)} />
                  <FieldSelect label="Step 2 Detailed" value={form.step2Detailed || ''} options={['', ...STEP2_OPTIONS]} onChange={(v) => setField('step2Detailed', v)} />
                  <FieldSelect label="Internal Screening" value={form.internalScreening || ''} options={INTERNAL_SCREENING_OPTIONS} onChange={(v) => setField('internalScreening', v)} />
                  <FieldSelect label="Shared with Client" value={form.sharedWithClient || ''} options={SHARED_CLIENT_OPTIONS} onChange={(v) => setField('sharedWithClient', v)} />
                  <FieldSelect label="Client Stage Status" value={form.clientStageStatus || ''} options={CLIENT_STAGE_OPTIONS} onChange={(v) => setField('clientStageStatus', v)} />
                  <FieldInput label="Shared Date" type="date" value={form.sharedWithClientDate || ''} onChange={(v) => setField('sharedWithClientDate', v)} mono />
                  <FieldInput label="Sourced Date" type="date" value={form.sourcedDate || ''} onChange={(v) => setField('sourcedDate', v)} mono />
                  <FieldInput label="Called Date" type="date" value={form.calledDate || ''} onChange={(v) => setField('calledDate', v)} mono />
                </div>
              </div>

              {/* Contact */}
              <div className="rounded-xl bg-[#EEF9FA] border border-[#CFF0F3] p-4">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#0F5F66] mb-3">
                  Identity &amp; Contact
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <FieldInput label="Candidate Name" value={form.candidateName || ''} onChange={(v) => setField('candidateName', v)} />
                  <FieldSelect label="Resume Source" value={form.resumeSource || ''} options={RESUME_SOURCES} onChange={(v) => setField('resumeSource', v)} />
                  <FieldInput label="Primary Phone" value={form.primaryPhone || ''} onChange={(v) => setField('primaryPhone', v)} mono />
                  <FieldInput label="Secondary Phone" value={form.secondaryPhone || ''} onChange={(v) => setField('secondaryPhone', v)} mono />
                  <FieldInput label="Email ID" type="email" value={form.email || ''} onChange={(v) => setField('email', v)} />
                  <FieldInput label="Gender" value={form.gender || ''} onChange={(v) => setField('gender', v)} />
                  <FieldInput label="Current Location" value={form.currentLocation || ''} onChange={(v) => setField('currentLocation', v)} />
                  <FieldInput label="Hometown" value={form.hometown || ''} onChange={(v) => setField('hometown', v)} />
                </div>
              </div>

              {/* CTC & Notice */}
              <div className="rounded-xl bg-[#F2F3FF] border border-[#DFE2FE] p-4">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#3730A3] mb-3">
                  Compensation &amp; Availability
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <FieldInput label="Total Exp (Yrs)" value={form.totalExpYears || ''} onChange={(v) => setField('totalExpYears', v)} mono />
                  <FieldInput label="Current CTC (LPA)" value={form.currentTotalCtc || ''} onChange={(v) => setField('currentTotalCtc', v)} mono />
                  <FieldInput label="Expected CTC (LPA)" value={form.expectedCtc || ''} onChange={(v) => setField('expectedCtc', v)} mono />
                  <FieldInput label="Fixed CTC" value={form.currentFixedCtc || ''} onChange={(v) => setField('currentFixedCtc', v)} mono />
                  <FieldInput label="Variable CTC" value={form.currentVariableCtc || ''} onChange={(v) => setField('currentVariableCtc', v)} mono />
                  <FieldInput label="Official NP (Days)" value={form.officialNoticeDays || ''} onChange={(v) => setField('officialNoticeDays', v)} mono />
                  <FieldInput label="Can Join In" value={form.canJoinIn || ''} onChange={(v) => setField('canJoinIn', v)} />
                  <FieldInput label="NP Buyback (Days)" value={form.npBuybackDays || ''} onChange={(v) => setField('npBuybackDays', v)} mono />
                  <FieldInput label="Last Working Day" type="date" value={form.lastWorkingDay || ''} onChange={(v) => setField('lastWorkingDay', v)} mono />
                  <FieldSelect label="Working Status" value={form.workingStatus || ''} options={['', ...WORKING_STATUS_OPTIONS]} onChange={(v) => setField('workingStatus', v)} />
                  <FieldSelect label="Working Mode" value={form.workingMode || ''} options={['', ...WORKING_MODE_OPTIONS]} onChange={(v) => setField('workingMode', v)} />
                  <FieldInput label="Comm Rating (1-5)" value={form.commSkillsRating || ''} onChange={(v) => setField('commSkillsRating', v)} mono />
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3">
                  <FieldSelect label="Reason for Change" value={form.reasonForChange || ''} options={['', ...REASON_FOR_CHANGE_OPTIONS]} onChange={(v) => setField('reasonForChange', v)} />
                  <FieldInput label="Holding Offer Remarks" value={form.holdingOfferRemarks || ''} onChange={(v) => setField('holdingOfferRemarks', v)} />
                  <div>
                    <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                      Recruiter Comments
                    </label>
                    <textarea
                      rows={3}
                      value={form.comments || ''}
                      onChange={(e) => setField('comments', e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : tab === 'skills' ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-[#EEF9FA] border border-[#CFF0F3] p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[#0F5F66]">
                    Structured Skill Matrix
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSkills((prev) => [...prev, { skillName: '', yearsExp: null }])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Skill
                  </button>
                </div>
                <div className="space-y-2">
                  {skills.map((s, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Skill name (e.g. React, PostgreSQL)"
                        value={s.skillName}
                        onChange={(e) =>
                          setSkills((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, skillName: e.target.value } : item,
                            ),
                          )
                        }
                        className="flex-1 h-9 px-3 text-xs bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <input
                        type="text"
                        placeholder="Years"
                        value={s.yearsExp ?? ''}
                        onChange={(e) =>
                          setSkills((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    yearsExp: e.target.value === '' ? null : Number(e.target.value),
                                  }
                                : item,
                            ),
                          )
                        }
                        className="w-24 h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                      />
                      <button
                        type="button"
                        onClick={() => setSkills((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-[#F4F6F8] border border-[#E2E6EC] p-4 grid grid-cols-2 gap-3">
                <FieldInput label="Maximum Education" value={form.maxEducation || ''} onChange={(v) => setField('maxEducation', v)} />
                <FieldInput label="Major / Specialization" value={form.major || ''} onChange={(v) => setField('major', v)} />
                <FieldInput label="Date of Birth" type="date" value={form.dob || ''} onChange={(v) => setField('dob', v)} mono />
                <FieldInput label="DOJ in Last Company" type="date" value={form.dojLastCompany || ''} onChange={(v) => setField('dojLastCompany', v)} mono />
                <FieldInput label="Mail Acknowledgement" value={form.mailAckStatus || ''} onChange={(v) => setField('mailAckStatus', v)} />
                <FieldInput label="General Remarks" value={form.generalRemarks || ''} onChange={(v) => setField('generalRemarks', v)} />
              </div>
            </div>
          ) : tab === 'rounds' ? (
            <div className="space-y-5">
              <form
                onSubmit={handleAddRound}
                className="bg-[#F0F6FF] border border-[#DCEAFE] rounded-xl p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-[#0F172A]">Schedule / Log Interview Round</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <FieldSelect label="Round Type" value={newRoundType} options={ROUND_TYPES} onChange={setNewRoundType} />
                  <FieldSelect label="Status" value={newRoundStatus} options={ROUND_STATUSES} onChange={setNewRoundStatus} />
                  <FieldInput label="Date & Time" type="datetime-local" value={newRoundDate} onChange={setNewRoundDate} mono />
                  <FieldInput label="Interviewer Name" value={newRoundInterviewer} onChange={setNewRoundInterviewer} />
                  <FieldSelect label="Meeting Mode" value={newRoundMode} options={['Video', 'In-Person', 'Phone']} onChange={setNewRoundMode} />
                  <FieldInput label="Feedback Summary" value={newRoundFeedback} onChange={setNewRoundFeedback} />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                >
                  Add Round
                </button>
              </form>

              {rounds.length === 0 ? (
                <p className="text-xs text-[#64748B]">No interview rounds logged yet.</p>
              ) : (
                <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg">
                  {rounds.map((r) => (
                    <div key={r.id} className="p-4 flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-xs font-semibold text-[#0F172A]">
                          {r.roundType} · {r.status}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {[
                            r.interviewerName || 'Panel TBD',
                            r.meetingMode || 'Video',
                            r.scheduledAt ? r.scheduledAt.replace('T', ' ').slice(0, 16) : 'Unscheduled',
                          ].join(' · ')}
                        </div>
                        {r.feedback && <p className="text-xs text-[#334155] pt-1">{r.feedback}</p>}
                      </div>
                      <button
                        onClick={() => handleDeleteRound(r.id, r.roundType)}
                        className="p-1.5 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                        title="Delete round"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 divide-y divide-[#E2E8F0]">
              {logs.length === 0 ? (
                <p className="text-xs text-[#64748B]">No audit activity recorded yet.</p>
              ) : (
                logs.map((l) => (
                  <div key={l.id} className="py-3 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#0F172A]">{l.summary}</div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">
                        {l.actorName || 'System'} · {l.action}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-[#64748B] shrink-0">
                      {formatDateShort(l.createdAt.slice(0, 10))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleDeleteApp}
            className="text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
          >
            Remove Record
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
            >
              Close
            </button>
            {(tab === 'profile' || tab === 'skills') && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            )}
          </div>
        </div>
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

function FieldInput({
  label,
  value,
  onChange,
  type = 'text',
  mono = false,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  type?: string;
  mono?: boolean;
}) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[#64748B] mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8] ${
          mono ? 'font-mono tabular-nums' : ''
        }`}
      />
    </div>
  );
}

function FieldSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (val: string) => void;
}) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[#64748B] mb-1">{label}</label>
      <CustomSelect
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-9 px-2 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#334155] focus:outline-none focus:border-[#1D4ED8]"
      >
        {options.map((opt) => (
          <option key={opt || '__blank'} value={opt}>
            {opt || '—'}
          </option>
        ))}
      </CustomSelect>
    </div>
  );
}
