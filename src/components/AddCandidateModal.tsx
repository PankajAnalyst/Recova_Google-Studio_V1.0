import { useEffect, useState } from 'react';
import { api, type ClientItem, type OpeningItem } from '../lib/api';
import {
  RESUME_SOURCES,
  STEP1_OPTIONS,
  WORKING_MODE_OPTIONS,
  WORKING_STATUS_OPTIONS,
  formatDateShort,
  todayIso,
  type DuplicateMatch,
} from '../shared/ats';
import { AlertTriangle, Plus, Trash2, X } from 'lucide-react';

interface AddCandidateModalProps {
  open: boolean;
  clients: ClientItem[];
  openings: OpeningItem[];
  onClose: () => void;
  onCreated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function AddCandidateModal({
  open,
  clients,
  openings,
  onClose,
  onCreated,
  onNotify,
}: AddCandidateModalProps) {
  const [clientId, setClientId] = useState('');
  const [openingId, setOpeningId] = useState('');
  const [candidateName, setCandidateName] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [email, setEmail] = useState('');
  const [resumeSource, setResumeSource] = useState<string>('Naukri');
  const [sourcedDate, setSourcedDate] = useState(todayIso());
  const [step1Status, setStep1Status] = useState<string>('Interested');
  const [totalExpYears, setTotalExpYears] = useState('');
  const [currentTotalCtc, setCurrentTotalCtc] = useState('');
  const [expectedCtc, setExpectedCtc] = useState('');
  const [officialNoticeDays, setOfficialNoticeDays] = useState('');
  const [workingStatus, setWorkingStatus] = useState<string>('Working');
  const [workingMode, setWorkingMode] = useState<string>('Hybrid');
  const [currentLocation, setCurrentLocation] = useState('');
  const [comments, setComments] = useState('');
  const [skills, setSkills] = useState<Array<{ skillName: string; yearsExp: string }>>([
    { skillName: '', yearsExp: '' },
  ]);

  const [dupMatches, setDupMatches] = useState<DuplicateMatch[]>([]);
  const [checkingDup, setCheckingDup] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDupMatches([]);
    if (!openingId && openings.length > 0) {
      const firstOpen = openings.find((o) => o.status === 'Open') || openings[0];
      setClientId(String(firstOpen.clientId));
      setOpeningId(String(firstOpen.id));
    }
  }, [open, openings, openingId]);

  // Live Duplicate Ownership Guard
  useEffect(() => {
    if (!open) return;
    const digits = primaryPhone.replace(/\D/g, '');
    const emailTrim = email.trim();
    if (digits.length < 7 && !emailTrim.includes('@')) {
      setDupMatches([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      setCheckingDup(true);
      api
        .checkDuplicates(digits.length >= 7 ? primaryPhone : '', emailTrim.includes('@') ? emailTrim : '')
        .then((res) => {
          if (active) setDupMatches(res.matches);
        })
        .catch(() => {
          if (active) setDupMatches([]);
        })
        .finally(() => {
          if (active) setCheckingDup(false);
        });
    }, 320);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, primaryPhone, email]);

  if (!open) return null;

  const filteredOpenings = clientId
    ? openings.filter((o) => String(o.clientId) === clientId)
    : openings;

  const resetForm = () => {
    setCandidateName('');
    setPrimaryPhone('');
    setSecondaryPhone('');
    setEmail('');
    setTotalExpYears('');
    setCurrentTotalCtc('');
    setExpectedCtc('');
    setOfficialNoticeDays('');
    setCurrentLocation('');
    setComments('');
    setSkills([{ skillName: '', yearsExp: '' }]);
    setDupMatches([]);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (dupMatches.length > 0) {
      setError('Duplicate candidate detected. Submission blocked to protect recruiter ownership.');
      return;
    }
    if (!openingId || !candidateName.trim() || !primaryPhone.trim()) {
      setError('Opening, candidate name, and primary phone are required.');
      return;
    }
    setSubmitting(true);
    try {
      await api.createApplication({
        openingId: Number(openingId),
        candidateName: candidateName.trim(),
        primaryPhone: primaryPhone.trim(),
        secondaryPhone: secondaryPhone.trim() || null,
        email: email.trim() || null,
        resumeSource,
        sourcedDate,
        step1Status,
        totalExpYears: totalExpYears ? Number(totalExpYears) : null,
        currentTotalCtc: currentTotalCtc ? Number(currentTotalCtc) : null,
        expectedCtc: expectedCtc ? Number(expectedCtc) : null,
        officialNoticeDays: officialNoticeDays ? Number(officialNoticeDays) : null,
        workingStatus,
        workingMode,
        currentLocation: currentLocation.trim() || null,
        comments: comments.trim() || null,
        skills: skills
          .map((s) => ({
            skillName: s.skillName.trim(),
            yearsExp: s.yearsExp ? Number(s.yearsExp) : null,
          }))
          .filter((s) => s.skillName.length > 0),
      });
      onNotify(`Added ${candidateName.trim()} to pipeline.`);
      resetForm();
      onCreated();
      onClose();
    } catch (err) {
      const apiErr = err as Error & { matches?: DuplicateMatch[] };
      if (apiErr.matches && apiErr.matches.length > 0) {
        setDupMatches(apiErr.matches);
      }
      setError(apiErr.message || 'Unable to save candidate.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/30">
      <div className="w-full max-w-2xl bg-white border border-[#E2E8F0] rounded-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">Add Candidate</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Live duplicate check verifies mobile and email ownership across the entire team.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {/* Live Duplicate Alert */}
          {dupMatches.length > 0 && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-md p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#B91C1C]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Duplicate candidate already exists in the master database</span>
              </div>
              {dupMatches.map((m) => (
                <div
                  key={m.candidateId}
                  className="text-xs text-[#7F1D1D] flex flex-wrap items-center gap-x-2 gap-y-0.5"
                >
                  <span className="font-semibold">{m.candidateName}</span>
                  <span>·</span>
                  <span>
                    Owner: <strong>{m.ownerName}</strong> ({m.ownerEmail})
                  </span>
                  <span>·</span>
                  <span>
                    {m.latestClient || '—'} · {m.latestOpening || '—'} · {m.latestStage || 'Sourced'}
                  </span>
                  {m.sourcedDate && (
                    <>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {formatDateShort(m.sourcedDate)}
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">Client</label>
              <select
                value={clientId}
                onChange={(e) => {
                  const next = e.target.value;
                  setClientId(next);
                  const first = openings.find((o) => String(o.clientId) === next);
                  setOpeningId(first ? String(first.id) : '');
                }}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
              >
                {clients.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Opening / Role *
              </label>
              <select
                required
                value={openingId}
                onChange={(e) => setOpeningId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
              >
                <option value="">Select opening...</option>
                {filteredOpenings.map((o) => (
                  <option key={o.id} value={String(o.id)}>
                    {o.profileName} ({o.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Candidate Name *
              </label>
              <input
                required
                value={candidateName}
                onChange={(e) => setCandidateName(e.target.value)}
                placeholder="Full name"
                className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Primary Mobile * {checkingDup && <span className="text-[#1D4ED8]">(checking...)</span>}
              </label>
              <input
                required
                value={primaryPhone}
                onChange={(e) => setPrimaryPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full h-9 px-3 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">Email ID</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="candidate@email.com"
                className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Secondary Phone
              </label>
              <input
                value={secondaryPhone}
                onChange={(e) => setSecondaryPhone(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Resume Source
              </label>
              <select
                value={resumeSource}
                onChange={(e) => setResumeSource(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
              >
                {RESUME_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Sourced Date
              </label>
              <input
                type="date"
                value={sourcedDate}
                onChange={(e) => setSourcedDate(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Step 1 Status
              </label>
              <select
                value={step1Status}
                onChange={(e) => setStep1Status(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
              >
                {STEP1_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Current Location
              </label>
              <input
                value={currentLocation}
                onChange={(e) => setCurrentLocation(e.target.value)}
                placeholder="City"
                className="w-full h-9 px-3 text-xs border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E2E8F0]">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Total Exp (Yrs)
              </label>
              <input
                type="number"
                step="0.5"
                value={totalExpYears}
                onChange={(e) => setTotalExpYears(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Current CTC (LPA)
              </label>
              <input
                type="number"
                step="0.5"
                value={currentTotalCtc}
                onChange={(e) => setCurrentTotalCtc(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Expected CTC (LPA)
              </label>
              <input
                type="number"
                step="0.5"
                value={expectedCtc}
                onChange={(e) => setExpectedCtc(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Notice (Days)
              </label>
              <input
                type="number"
                value={officialNoticeDays}
                onChange={(e) => setOfficialNoticeDays(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Working Status
              </label>
              <select
                value={workingStatus}
                onChange={(e) => setWorkingStatus(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
              >
                {WORKING_STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Preferred Work Mode
              </label>
              <select
                value={workingMode}
                onChange={(e) => setWorkingMode(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-[#E2E8F0] rounded-md"
              >
                {WORKING_MODE_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Skills */}
          <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#64748B]">Key Skills & Years</span>
              <button
                type="button"
                onClick={() => setSkills((prev) => [...prev, { skillName: '', yearsExp: '' }])}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Skill
              </button>
            </div>
            {skills.map((s, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  value={s.skillName}
                  onChange={(e) =>
                    setSkills((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, skillName: e.target.value } : it)),
                    )
                  }
                  placeholder="Skill (e.g. Java, React, SQL)"
                  className="flex-1 h-8 px-2.5 text-xs border border-[#E2E8F0] rounded-md"
                />
                <input
                  type="number"
                  step="0.5"
                  value={s.yearsExp}
                  onChange={(e) =>
                    setSkills((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, yearsExp: e.target.value } : it)),
                    )
                  }
                  placeholder="Yrs"
                  className="w-20 h-8 px-2.5 text-xs font-mono tabular-nums border border-[#E2E8F0] rounded-md"
                />
                {skills.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSkills((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#64748B] mb-1">
              Initial Notes / Comments
            </label>
            <textarea
              rows={2}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || dupMatches.length > 0}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Candidate'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
