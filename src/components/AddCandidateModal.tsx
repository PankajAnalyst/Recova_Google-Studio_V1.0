import { CustomSelect } from './CustomSelect';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api, type ClientItem, type OpeningItem, type ParsedResumeData } from '../lib/api';
import {
  CAN_JOIN_IN_OPTIONS,
  CLIENT_STAGE_OPTIONS,
  GENDER_OPTIONS,
  INTERNAL_SCREENING_OPTIONS,
  MAIL_ACK_OPTIONS,
  MAX_EDUCATION_OPTIONS,
  REASON_FOR_CHANGE_OPTIONS,
  RESUME_SOURCES,
  SHARED_CLIENT_OPTIONS,
  STEP1_OPTIONS,
  STEP2_OPTIONS,
  WORKING_MODE_OPTIONS,
  WORKING_STATUS_OPTIONS,
  calculateAgeFromDob,
  formatDateShort,
  todayIso,
  type DuplicateMatch,
} from '../shared/ats';

interface AddCandidateModalProps {
  open: boolean;
  isAdmin?: boolean;
  clients: ClientItem[];
  openings: OpeningItem[];
  onClose: () => void;
  onCreated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ACCEPTED_MIME_HINT = '.pdf,.docx,.txt,.png,.jpg,.jpeg,.webp';

function matchOption<T extends readonly string[]>(raw: string, options: T): string {
  const clean = raw.trim().toLowerCase();
  if (!clean) return '';
  const exact = options.find((o) => o.toLowerCase() === clean);
  if (exact) return exact;
  const partial = options.find(
    (o) => clean.includes(o.toLowerCase()) || o.toLowerCase().includes(clean),
  );
  return partial || '';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.includes(',') ? result.split(',').pop() || '' : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export function AddCandidateModal({
  open,
  isAdmin = false,
  clients,
  openings,
  onClose,
  onCreated,
  onNotify,
}: AddCandidateModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Role & Sourcing
  const [clientId, setClientId] = useState('');
  const [openingId, setOpeningId] = useState('');
  const [resumeSource, setResumeSource] = useState<string>('Naukri');
  const [sourcedDate, setSourcedDate] = useState(todayIso());
  const [calledDate, setCalledDate] = useState(todayIso());
  const [step1Status, setStep1Status] = useState<string>('Interested');
  const [step2Detailed, setStep2Detailed] = useState<string>('');
  const [internalScreening, setInternalScreening] = useState<string>('NA');
  const [sharedWithClient, setSharedWithClient] = useState<string>('NA');
  const [sharedWithClientDate, setSharedWithClientDate] = useState('');
  const [clientStageStatus, setClientStageStatus] = useState<string>('NA');
  const [mailAckStatus, setMailAckStatus] = useState<string>('Pending');

  // Identity & Education
  const [fullName, setFullName] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState('');
  const [dob, setDob] = useState('');
  const [maxEducation, setMaxEducation] = useState('');
  const [major, setMajor] = useState('');
  const [currentLocation, setCurrentLocation] = useState('');
  const [hometown, setHometown] = useState('');

  // Experience, CTC & Notice
  const [totalExpYears, setTotalExpYears] = useState('');
  const [currentTotalCtc, setCurrentTotalCtc] = useState('');
  const [currentFixedCtc, setCurrentFixedCtc] = useState('');
  const [currentVariableCtc, setCurrentVariableCtc] = useState('');
  const [expectedCtc, setExpectedCtc] = useState('');
  const [dojLastCompany, setDojLastCompany] = useState('');
  const [officialNoticeDays, setOfficialNoticeDays] = useState('');
  const [canJoinIn, setCanJoinIn] = useState('');
  const [npBuybackDays, setNpBuybackDays] = useState('');
  const [lastWorkingDay, setLastWorkingDay] = useState('');
  const [workingStatus, setWorkingStatus] = useState<string>('Working');
  const [workingMode, setWorkingMode] = useState<string>('Hybrid');
  const [reasonForChange, setReasonForChange] = useState('');
  const [commSkillsRating, setCommSkillsRating] = useState('');
  const [holdingOfferRemarks, setHoldingOfferRemarks] = useState('');

  // Skills & Remarks
  const [skills, setSkills] = useState<Array<{ skillName: string; yearsExp: string }>>([
    { skillName: '', yearsExp: '' },
  ]);
  const [generalRemarks, setGeneralRemarks] = useState('');
  const [comments, setComments] = useState('');

  // Resume Parsing state
  const [parsing, setParsing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [parsedMeta, setParsedMeta] = useState<{ fileName: string; count: number } | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  // Duplicate check & submit state
  const [dupMatches, setDupMatches] = useState<DuplicateMatch[]>([]);
  const [reuseCandidateId, setReuseCandidateId] = useState<number | null>(null);
  const [checkingDup, setCheckingDup] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setParseError(null);
    if (!openingId && openings.length > 0) {
      const firstOpen = openings.find((o) => o.status === 'Open') || openings[0];
      setClientId(String(firstOpen.clientId));
      setOpeningId(String(firstOpen.id));
    }
  }, [open, openings, openingId]);

  // Live Duplicate Ownership Guard (triggers on typing AND resume auto-fill)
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
          if (active) {
            setDupMatches(res.matches);
            setReuseCandidateId((prev) =>
              prev && res.matches.some((m) => m.candidateId === prev) ? prev : null,
            );
          }
        })
        .catch(() => {
          if (active) {
            setDupMatches([]);
            setReuseCandidateId(null);
          }
        })
        .finally(() => {
          if (active) setCheckingDup(false);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, primaryPhone, email]);

  if (!open) return null;

  const filteredOpenings = clientId
    ? openings.filter((o) => String(o.clientId) === clientId)
    : openings;

  const computedAge = calculateAgeFromDob(dob);

  const resetForm = () => {
    setFullName('');
    setPrimaryPhone('');
    setSecondaryPhone('');
    setEmail('');
    setGender('');
    setDob('');
    setMaxEducation('');
    setMajor('');
    setCurrentLocation('');
    setHometown('');
    setTotalExpYears('');
    setCurrentTotalCtc('');
    setCurrentFixedCtc('');
    setCurrentVariableCtc('');
    setExpectedCtc('');
    setDojLastCompany('');
    setOfficialNoticeDays('');
    setCanJoinIn('');
    setNpBuybackDays('');
    setLastWorkingDay('');
    setReasonForChange('');
    setCommSkillsRating('');
    setHoldingOfferRemarks('');
    setStep1Status('Interested');
    setStep2Detailed('');
    setInternalScreening('NA');
    setSharedWithClient('NA');
    setSharedWithClientDate('');
    setClientStageStatus('NA');
    setMailAckStatus('Pending');
    setGeneralRemarks('');
    setComments('');
    setSkills([{ skillName: '', yearsExp: '' }]);
    setParsedMeta(null);
    setParseError(null);
    setDupMatches([]);
    setReuseCandidateId(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const applyParsedResume = (parsed: ParsedResumeData, fileName: string, count: number) => {
    if (parsed.fullName) setFullName(parsed.fullName);
    if (parsed.primaryPhone) setPrimaryPhone(parsed.primaryPhone);
    if (parsed.secondaryPhone) setSecondaryPhone(parsed.secondaryPhone);
    if (parsed.email) setEmail(parsed.email);
    if (parsed.gender) {
      const m = matchOption(parsed.gender, GENDER_OPTIONS);
      if (m) setGender(m);
    }
    if (parsed.dob) setDob(parsed.dob);
    if (parsed.maxEducation) {
      const m = matchOption(parsed.maxEducation, MAX_EDUCATION_OPTIONS);
      setMaxEducation(m || parsed.maxEducation);
    }
    if (parsed.major) setMajor(parsed.major);
    if (parsed.currentLocation) setCurrentLocation(parsed.currentLocation);
    if (parsed.hometown) setHometown(parsed.hometown);
    if (parsed.totalExpYears !== null) setTotalExpYears(String(parsed.totalExpYears));
    if (parsed.currentTotalCtc !== null) setCurrentTotalCtc(String(parsed.currentTotalCtc));
    if (parsed.currentFixedCtc !== null) setCurrentFixedCtc(String(parsed.currentFixedCtc));
    if (parsed.currentVariableCtc !== null) setCurrentVariableCtc(String(parsed.currentVariableCtc));
    if (parsed.expectedCtc !== null) setExpectedCtc(String(parsed.expectedCtc));
    if (parsed.officialNoticeDays !== null) setOfficialNoticeDays(String(parsed.officialNoticeDays));
    if (parsed.canJoinIn) {
      const m = matchOption(parsed.canJoinIn, CAN_JOIN_IN_OPTIONS);
      if (m) setCanJoinIn(m);
    }
    if (parsed.workingStatus) {
      const m = matchOption(parsed.workingStatus, WORKING_STATUS_OPTIONS);
      if (m) setWorkingStatus(m);
    }
    if (parsed.workingMode) {
      const m = matchOption(parsed.workingMode, WORKING_MODE_OPTIONS);
      if (m) setWorkingMode(m);
    }
    if (parsed.dojLastCompany) setDojLastCompany(parsed.dojLastCompany);
    if (parsed.generalRemarks) setGeneralRemarks(parsed.generalRemarks);
    if (parsed.skills && parsed.skills.length > 0) {
      setSkills(
        parsed.skills.map((s) => ({
          skillName: s.skillName,
          yearsExp: s.yearsExp !== null ? String(s.yearsExp) : '',
        })),
      );
    }
    setParsedMeta({ fileName, count });
  };

  const handleResumeFile = async (file: File | null | undefined) => {
    if (!file) return;
    setParseError(null);
    setParsedMeta(null);
    if (file.size > 8 * 1024 * 1024) {
      setParseError('Resume file must be 8 MB or smaller.');
      return;
    }
    setParsing(true);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await api.parseResume({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataBase64,
      });
      applyParsedResume(res.parsed, res.fileName, res.extractedFieldsCount);
      onNotify(`Parsed ${res.extractedFieldsCount} fields from ${res.fileName}.`);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Unable to parse resume.');
    } finally {
      setParsing(false);
    }
  };

  const selectedOpeningNum = openingId ? Number(openingId) : null;
  const dupEvaluation = dupMatches.map((m) => {
    const canOwn = m.isOwnRecord || isAdmin;
    const alreadyInOpening = Boolean(
      selectedOpeningNum && m.existingOpeningIds?.includes(selectedOpeningNum),
    );
    return {
      match: m,
      canReuse: canOwn && !alreadyInOpening,
      alreadyInOpening,
      isBlockedOtherOwner: !canOwn,
    };
  });
  const isBlockedByDup = dupEvaluation.some(
    (e) =>
      e.isBlockedOtherOwner ||
      e.alreadyInOpening ||
      (e.canReuse && reuseCandidateId !== e.match.candidateId),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isBlockedByDup) {
      const hasReusable = dupEvaluation.some((ev) => ev.canReuse);
      setError(
        hasReusable
          ? 'This candidate already exists under your ownership. Click "Reuse Profile for New Position" above or pick a different opening.'
          : 'Duplicate candidate detected. Submission blocked for this opening/ownership.',
      );
      return;
    }
    if (!openingId || !fullName.trim() || !primaryPhone.trim()) {
      setError('Opening, candidate name, and primary mobile are required.');
      return;
    }
    setSubmitting(true);
    try {
      await api.createApplication({
        openingId: Number(openingId),
        ...(reuseCandidateId ? { reuseOwnCandidateId: reuseCandidateId } : {}),
        fullName: fullName.trim(),
        gender: gender || null,
        primaryPhone: primaryPhone.trim(),
        secondaryPhone: secondaryPhone.trim() || null,
        email: email.trim() || null,
        dob: dob || null,
        maxEducation: maxEducation.trim() || null,
        major: major.trim() || null,
        totalExpYears: totalExpYears ? Number(totalExpYears) : null,
        currentTotalCtc: currentTotalCtc ? Number(currentTotalCtc) : null,
        currentFixedCtc: currentFixedCtc ? Number(currentFixedCtc) : null,
        currentVariableCtc: currentVariableCtc ? Number(currentVariableCtc) : null,
        expectedCtc: expectedCtc ? Number(expectedCtc) : null,
        officialNoticeDays: officialNoticeDays !== '' ? Number(officialNoticeDays) : null,
        canJoinIn: canJoinIn || null,
        npBuybackDays: npBuybackDays !== '' ? Number(npBuybackDays) : null,
        lastWorkingDay: lastWorkingDay || null,
        reasonForChange: reasonForChange || null,
        workingStatus,
        workingMode,
        currentLocation: currentLocation.trim() || null,
        hometown: hometown.trim() || null,
        holdingOfferRemarks: holdingOfferRemarks.trim() || null,
        commSkillsRating: commSkillsRating !== '' ? Number(commSkillsRating) : null,
        dojLastCompany: dojLastCompany || null,
        mailAckStatus,
        generalRemarks: generalRemarks.trim() || null,
        resumeSource,
        sourcedDate,
        calledDate: calledDate || null,
        step1Status,
        step2Detailed: step2Detailed || null,
        internalScreening,
        sharedWithClient,
        sharedWithClientDate: sharedWithClientDate || null,
        clientStageStatus,
        comments: comments.trim() || null,
        skills: skills
          .map((s) => ({
            skillName: s.skillName.trim(),
            yearsExp: s.yearsExp !== '' ? Number(s.yearsExp) : null,
          }))
          .filter((s) => s.skillName.length > 0),
      });
      onNotify(`Added ${fullName.trim()} to Recova HR.`);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/40">
      <div className="w-full max-w-4xl bg-white border border-[#E2E8F0] rounded-lg max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">Add Candidate</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Upload a resume to auto-fill all Master Database fields, or enter details manually. Live duplicate check protects team ownership.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Smart Resume Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              handleResumeFile(f);
            }}
            className={`border border-dashed rounded-lg p-4 transition-colors ${
              dragActive
                ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                : parsedMeta
                  ? 'border-[#6EE7B7] bg-[#ECFDF5]'
                  : 'border-[#CBD5E1] bg-[#F8FAFC]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_MIME_HINT}
              className="hidden"
              onChange={(e) => handleResumeFile(e.target.files?.[0])}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-md bg-white border border-[#E2E8F0] flex items-center justify-center shrink-0">
                  {parsing ? (
                    <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin" />
                  ) : parsedMeta ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                  ) : (
                    <UploadCloud className="w-4 h-4 text-[#1D4ED8]" />
                  )}
                </div>
                <div className="min-w-0">
                  {parsing ? (
                    <div className="text-xs font-semibold text-[#0F172A]">
                      Reading &amp; parsing resume details...
                    </div>
                  ) : parsedMeta ? (
                    <>
                      <div className="text-xs font-semibold text-[#047857] flex items-center gap-1.5 truncate">
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{parsedMeta.fileName}</span>
                      </div>
                      <div className="text-[11px] text-[#047857]">
                        Auto-filled {parsedMeta.count} fields. Review details, verify CTC/notice period, and pick Client/Opening.
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-[#0F172A]">
                        Upload Resume to Auto-Fill Candidate Form
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        Supports PDF, DOCX, TXT, PNG, or JPG (up to 8 MB). Extracts name, contact, skills, experience, education &amp; summary.
                      </div>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={parsing}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-white border border-[#93C5FD] hover:bg-[#EFF6FF] rounded-md shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {parsing ? 'Parsing...' : parsedMeta ? 'Upload Another' : 'Choose Resume'}
              </button>
            </div>
            {parseError && (
              <div className="mt-2.5 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded px-2.5 py-1.5">
                {parseError}
              </div>
            )}
          </div>

          {/* Live Duplicate / Multi-Position Ownership Alert */}
          {dupEvaluation.length > 0 && (
            <div className="space-y-2">
              {dupEvaluation.map(({ match: m, canReuse, alreadyInOpening }) => {
                const isReusing = reuseCandidateId === m.candidateId && canReuse;
                return (
                  <div
                    key={m.candidateId}
                    className={`rounded-md p-3.5 border space-y-2 ${
                      isReusing
                        ? 'bg-[#ECFDF5] border-[#6EE7B7]'
                        : canReuse
                          ? 'bg-[#EFF6FF] border-[#93C5FD]'
                          : 'bg-[#FEF2F2] border-[#FECACA]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div
                        className={`flex items-center gap-2 text-xs font-semibold ${
                          isReusing
                            ? 'text-[#047857]'
                            : canReuse
                              ? 'text-[#1D4ED8]'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {isReusing ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {alreadyInOpening
                            ? 'Already submitted to this exact opening'
                            : isReusing
                              ? 'Reusing candidate profile for a new position'
                              : canReuse
                                ? 'Existing candidate found — eligible for another position'
                                : 'Candidate owned by another recruiter — blocked'}
                        </span>
                      </div>
                      {canReuse && (
                        <button
                          type="button"
                          onClick={() =>
                            setReuseCandidateId(isReusing ? null : m.candidateId)
                          }
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer shrink-0 ${
                            isReusing
                              ? 'bg-white text-[#047857] border border-[#6EE7B7] hover:bg-[#F8FAFC]'
                              : 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                          }`}
                        >
                          {isReusing ? 'Cancel Reuse' : 'Reuse Profile for New Position'}
                        </button>
                      )}
                    </div>
                    <div
                      className={`text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 ${
                        isReusing
                          ? 'text-[#065F46]'
                          : canReuse
                            ? 'text-[#1E3A8A]'
                            : 'text-[#7F1D1D]'
                      }`}
                    >
                      <span className="font-semibold">{m.candidateName}</span>
                      <span>·</span>
                      <span>
                        Owner: <strong>{m.ownerName}</strong> ({m.ownerEmail})
                      </span>
                      {m.sourcedDate && (
                        <>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            Sourced {formatDateShort(m.sourcedDate)}
                          </span>
                        </>
                      )}
                    </div>
                    {m.existingSubmissions && m.existingSubmissions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {m.existingSubmissions.map((sub) => (
                          <span
                            key={sub.applicationId}
                            className="inline-flex items-center px-2 py-0.5 rounded text-[11px] bg-white/80 border border-[#CBD5E1] text-[#334155]"
                          >
                            {sub.clientName} · {sub.profileName} ({sub.stage})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <div className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
              {error}
            </div>
          )}

          {/* Section 1: Role, Sourcing & Pipeline Status */}
          <section className="rounded-xl border border-[#DCEAFE] bg-[#F0F6FF] p-4 space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#1557B0] border-b border-[#DCEAFE] pb-2">
              1. Role, Sourcing &amp; Pipeline Status
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">Client</label>
                <CustomSelect
                  value={clientId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setClientId(next);
                    const first = openings.find((o) => String(o.clientId) === next);
                    setOpeningId(first ? String(first.id) : '');
                  }}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Opening / Role *
                </label>
                <CustomSelect
                  required
                  value={openingId}
                  onChange={(e) => setOpeningId(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  <option value="">Select opening...</option>
                  {filteredOpenings.map((o) => (
                    <option key={o.id} value={String(o.id)}>
                      {o.profileName} ({o.status})
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Resume Source
                </label>
                <CustomSelect
                  value={resumeSource}
                  onChange={(e) => setResumeSource(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {RESUME_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Sourced Date
                </label>
                <input
                  type="date"
                  value={sourcedDate}
                  onChange={(e) => setSourcedDate(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Called Date
                </label>
                <input
                  type="date"
                  value={calledDate}
                  onChange={(e) => setCalledDate(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Step 1 Status
                </label>
                <CustomSelect
                  value={step1Status}
                  onChange={(e) => setStep1Status(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {STEP1_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Step 2 Detailed
                </label>
                <CustomSelect
                  value={step2Detailed}
                  onChange={(e) => setStep2Detailed(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  <option value="">Select...</option>
                  {STEP2_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Internal Screening
                </label>
                <CustomSelect
                  value={internalScreening}
                  onChange={(e) => setInternalScreening(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {INTERNAL_SCREENING_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Shared With Client
                </label>
                <CustomSelect
                  value={sharedWithClient}
                  onChange={(e) => setSharedWithClient(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {SHARED_CLIENT_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Shared Client Date
                </label>
                <input
                  type="date"
                  value={sharedWithClientDate}
                  onChange={(e) => setSharedWithClientDate(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Client Stage Status
                </label>
                <CustomSelect
                  value={clientStageStatus}
                  onChange={(e) => setClientStageStatus(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {CLIENT_STAGE_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>
            </div>
          </section>

          {/* Section 2: Candidate Identity & Education */}
          <section className="rounded-xl border border-[#CFF0F3] bg-[#EEF9FA] p-4 space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#0F5F66] border-b border-[#CFF0F3] pb-2">
              2. Candidate Identity &amp; Education
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Candidate Name *
                </label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full name"
                  className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Primary Mobile * {checkingDup && <span className="text-[#1D4ED8]">(checking...)</span>}
                </label>
                <input
                  required
                  value={primaryPhone}
                  onChange={(e) => setPrimaryPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Secondary Phone
                </label>
                <input
                  value={secondaryPhone}
                  onChange={(e) => setSecondaryPhone(e.target.value)}
                  placeholder="Alternate number"
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-[#475569] mb-1">Email ID</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="candidate@email.com"
                  className="w-full h-9 px-3 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">Gender</label>
                <CustomSelect
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  <option value="">Select...</option>
                  {GENDER_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Date of Birth {computedAge ? <span className="text-[#1D4ED8]">(Age {computedAge})</span> : ''}
                </label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Max Education
                </label>
                <input
                  list="recova-edu-options"
                  value={maxEducation}
                  onChange={(e) => setMaxEducation(e.target.value)}
                  placeholder="e.g. B.Tech / B.E., MCA"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
                <datalist id="recova-edu-options">
                  {MAX_EDUCATION_OPTIONS.map((ed) => (
                    <option key={ed} value={ed} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Major / Specialization
                </label>
                <input
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  placeholder="e.g. Computer Science"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Current Location
                </label>
                <input
                  value={currentLocation}
                  onChange={(e) => setCurrentLocation(e.target.value)}
                  placeholder="City"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Hometown
                </label>
                <input
                  value={hometown}
                  onChange={(e) => setHometown(e.target.value)}
                  placeholder="Native city"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
            </div>
          </section>

          {/* Section 3: Experience, CTC & Notice Period */}
          <section className="rounded-xl border border-[#DFE2FE] bg-[#F2F3FF] p-4 space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#3730A3] border-b border-[#DFE2FE] pb-2">
              3. Experience, CTC &amp; Availability
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Total Exp (Yrs)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={totalExpYears}
                  onChange={(e) => setTotalExpYears(e.target.value)}
                  placeholder="e.g. 6.5"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Current Total CTC
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={currentTotalCtc}
                  onChange={(e) => setCurrentTotalCtc(e.target.value)}
                  placeholder="LPA"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Fixed CTC (LPA)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={currentFixedCtc}
                  onChange={(e) => setCurrentFixedCtc(e.target.value)}
                  placeholder="LPA"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Variable CTC (LPA)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={currentVariableCtc}
                  onChange={(e) => setCurrentVariableCtc(e.target.value)}
                  placeholder="LPA"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Expected CTC (LPA)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={expectedCtc}
                  onChange={(e) => setExpectedCtc(e.target.value)}
                  placeholder="LPA"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Notice Days
                </label>
                <input
                  type="number"
                  min="0"
                  value={officialNoticeDays}
                  onChange={(e) => setOfficialNoticeDays(e.target.value)}
                  placeholder="0 = Immediate"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Can Join In
                </label>
                <CustomSelect
                  value={canJoinIn}
                  onChange={(e) => setCanJoinIn(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  <option value="">Select...</option>
                  {CAN_JOIN_IN_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  NP Buyback (Days)
                </label>
                <input
                  type="number"
                  min="0"
                  value={npBuybackDays}
                  onChange={(e) => setNpBuybackDays(e.target.value)}
                  placeholder="Optional"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Last Working Day
                </label>
                <input
                  type="date"
                  value={lastWorkingDay}
                  onChange={(e) => setLastWorkingDay(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  DOJ Last Company
                </label>
                <input
                  type="date"
                  value={dojLastCompany}
                  onChange={(e) => setDojLastCompany(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#DFE2FE] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Working Status
                </label>
                <CustomSelect
                  value={workingStatus}
                  onChange={(e) => setWorkingStatus(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {WORKING_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Preferred Work Mode
                </label>
                <CustomSelect
                  value={workingMode}
                  onChange={(e) => setWorkingMode(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {WORKING_MODE_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Comm Skills Rating (/10)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="10"
                  value={commSkillsRating}
                  onChange={(e) => setCommSkillsRating(e.target.value)}
                  placeholder="e.g. 8"
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Mail Ack Status
                </label>
                <CustomSelect
                  value={mailAckStatus}
                  onChange={(e) => setMailAckStatus(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  {MAIL_ACK_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </CustomSelect>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Reason for Change
                </label>
                <CustomSelect
                  value={reasonForChange}
                  onChange={(e) => setReasonForChange(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                >
                  <option value="">Select reason...</option>
                  {REASON_FOR_CHANGE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Holding Offer Remarks
                </label>
                <input
                  value={holdingOfferRemarks}
                  onChange={(e) => setHoldingOfferRemarks(e.target.value)}
                  placeholder="If holding another offer, mention CTC & DOJ"
                  className="w-full h-9 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
            </div>
          </section>

          {/* Section 4: Key Skills & Years */}
          <section className="rounded-xl border border-[#E2E6EC] bg-[#F4F6F8] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E2E6EC] pb-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#334155]">
                4. Key Skills &amp; Years ({skills.filter((s) => s.skillName.trim()).length})
              </h3>
              <button
                type="button"
                onClick={() => setSkills((prev) => [...prev, { skillName: '', yearsExp: '' }])}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Skill
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                    className="flex-1 h-8 px-2.5 text-xs bg-white border border-[#DDE3EA] rounded-md"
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
                    className="w-16 h-8 px-2 text-xs font-mono tabular-nums bg-white border border-[#DDE3EA] rounded-md"
                  />
                  {skills.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSkills((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Section 5: Remarks & Notes */}
          <section className="rounded-xl border border-[#DDE3EA] bg-[#F1F5F9]/85 p-4 space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] border-b border-[#DDE3EA] pb-2">
              5. Summary &amp; Recruiter Notes
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  General Remarks / Resume Summary
                </label>
                <textarea
                  rows={2}
                  value={generalRemarks}
                  onChange={(e) => setGeneralRemarks(e.target.value)}
                  placeholder="Auto-filled from resume or recruiter summary..."
                  className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Initial Call Notes / Comments
                </label>
                <textarea
                  rows={2}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Screening notes, availability, or follow-up details..."
                  className="w-full px-3 py-2 text-xs bg-white border border-[#DDE3EA] rounded-md"
                />
              </div>
            </div>
          </section>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-3 py-2 text-xs font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
            >
              Clear Form
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-[#334155] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || parsing || isBlockedByDup}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-50"
              >
                {submitting
                  ? 'Saving...'
                  : reuseCandidateId
                    ? 'Submit to New Position'
                    : 'Save Candidate'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
