export const STEP1_OPTIONS = [
  'Interested',
  'Interested But',
  'Call Not Received',
  'Call Back',
  'Asking for JD',
  'Not Interested',
] as const;

export const STEP2_OPTIONS = [
  'Interested',
  'Switched Off / N.R',
  'Call Not Received',
  'Call Back',
  'But Long NP',
  'But Avg Comm.',
  'But Looking for WFH',
  'But Out of Budget',
  'But Less Relevant Exp',
  'But Location Issue',
  'Not Interested',
  'Not Looking for Change',
  'Recently Joined',
  'Asking for JD',
] as const;

export const INTERNAL_SCREENING_OPTIONS = [
  'NA',
  'Pending',
  'Scheduled',
  'On Hold',
  'Screen Select',
  'Screen Reject',
  'Backout',
] as const;

export const SHARED_CLIENT_OPTIONS = [
  'NA',
  'Expected Pipeline',
  'Client Pipeline',
  'Final Pipeline',
  'Position On Hold',
  'On Hold - For Now',
  'Pipeline - On Hold',
  'Yes',
] as const;

export const CLIENT_STAGE_OPTIONS = [
  'NA',
  'Shortlisting Pending',
  'To be Interviewed',
  'Interview Scheduled',
  'Interviewed - Feedback Pending',
  'On Hold',
  'L1 Select',
  'L1 Reject',
  'L2 Select',
  'L2 Reject',
  'L3 / Manager Select',
  'Final Select',
  'Screen Reject',
  'Backout/Dropped',
] as const;

export const CANONICAL_STAGES = [
  'Sourced',
  'Internal Screening',
  'Shared with Client',
  'Client Interview',
  'Selected',
  'Offer Stage',
  'Joined',
  'Rejected / Dropped',
  'On Hold',
] as const;

export const RESUME_SOURCES = [
  'Naukri',
  'LinkedIn',
  'Mass Mail',
  'Reference',
  'Old Data',
  'Direct / Portal',
  'Internal Referral',
] as const;

export const WORKING_STATUS_OPTIONS = [
  'Working',
  'Serving NP',
  'Not Working',
  'On Bench',
] as const;

export const WORKING_MODE_OPTIONS = ['WFO', 'WFH', 'Hybrid', 'Both'] as const;

export const GENDER_OPTIONS = ['Male', 'Female', 'Other', 'Prefer not to say'] as const;

export const MAIL_ACK_OPTIONS = ['Pending', 'Received'] as const;

export const CAN_JOIN_IN_OPTIONS = [
  'Immediate',
  '7 Days',
  '15 Days',
  '30 Days',
  '45 Days',
  '60 Days',
  '90 Days',
  'Serving Notice',
] as const;

export const MAX_EDUCATION_OPTIONS = [
  'B.Tech / B.E.',
  'BCA',
  'B.Sc',
  'B.Com',
  'BA',
  'MCA',
  'M.Tech / M.E.',
  'MBA',
  'M.Sc',
  'M.Com',
  'Diploma',
  'PhD',
  'Other',
] as const;

export const REASON_FOR_CHANGE_OPTIONS = [
  'Professional Growth',
  'Monetary + Profile Upgrade',
  'Monetary Benefit',
  'Profile Upgrade',
  'Project Over',
  'Project going to Wind Up',
  'Contract Over',
  'LayOff',
  'On Bench',
  'Location Constraint (Relocation)',
  'Personal Reasons (Health or Family)',
  'Workplace Issues (Salary / Unprofessional)',
  'Shift Timing Concerns (Night Shifts)',
] as const;

export const ROUND_TYPES = ['Internal', 'L1', 'L2', 'L3', 'Manager', 'HR'] as const;
export const CLIENT_ROUND_TYPES = ['L1', 'L2', 'L3', 'Manager', 'HR'] as const;

export const ROUND_STATUSES = [
  'Scheduled',
  'Completed - Selected',
  'On Hold',
  'Completed - Rejected',
  'Feedback Pending',
  'No Show',
  'Rescheduled',
] as const;

export const INTERVIEW_DECISIONS = [
  'Strong Yes',
  'Yes',
  'Hold',
  'No',
  'Strong No',
] as const;

export type InterviewDecision = (typeof INTERVIEW_DECISIONS)[number];

export const OPENING_STATUS_OPTIONS = [
  'Will Start',
  'Working',
  'JD Awaited',
  'Offered Yet to Join',
  'On Hold',
  'Deployed',
  'Replaced',
  'Closed',
] as const;

export type OpeningStatus = (typeof OPENING_STATUS_OPTIONS)[number];

const ACTIVE_OPENING_STATUSES = new Set<string>([
  'Open',
  'Will Start',
  'Working',
  'JD Awaited',
  'Offered Yet to Join',
]);

export function isActiveOpeningStatus(status: string | null | undefined): boolean {
  return ACTIVE_OPENING_STATUSES.has((status || '').trim());
}

export function getOpeningStatusTone(status: string | null | undefined): string {
  switch ((status || '').trim()) {
    case 'Working':
    case 'Open':
      return 'bg-[#E8F0FE] text-[#1967D2] border-[#BFDBFE]';
    case 'Will Start':
      return 'bg-[#EEF2FF] text-[#4F46E5] border-[#C7D2FE]';
    case 'JD Awaited':
      return 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]';
    case 'Offered Yet to Join':
      return 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]';
    case 'On Hold':
      return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
    case 'Deployed':
    case 'Filled':
      return 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]';
    case 'Replaced':
      return 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]';
    case 'Closed':
      return 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]';
    default:
      return 'bg-[#F1F5F9] text-[#475569] border-[#DDE3EA]';
  }
}

export const PROFILE_CATEGORY_OPTIONS = [
  'Developer',
  'Data Analytics',
  'Data Engineering',
  'Cloud',
  'DevOps',
  'DBA',
  'QA',
  'L1/L2 Support',
  'IT',
  'SCCM',
  'Project Management',
  'Digital Marketing',
  'HR / Operations',
  'Other',
] as const;

export const HIRING_REASON_OPTIONS = ['New Hiring', 'Replacement'] as const;

export const DIFFICULTY_LEVEL_OPTIONS = ['Easy', 'Moderate', 'Difficult'] as const;

export function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface SlaResult {
  daysInStage: number;
  level: 'ok' | 'warning' | 'overdue' | 'none';
  label: string;
  thresholdDays: number;
}

export function computeSlaStatus(params: {
  currentStage?: string | null;
  internalScreening?: string | null;
  clientStageStatus?: string | null;
  sharedWithClient?: string | null;
  stageEnteredAt?: string | Date | null;
  sourcedDate?: string | null;
}): SlaResult {
  const stage = (params.currentStage || '').trim();
  if (stage === 'Joined' || stage === 'Rejected / Dropped' || stage === 'Selected') {
    return { daysInStage: 0, level: 'none', label: '', thresholdDays: 0 };
  }

  let refMs = Date.now();
  if (params.stageEnteredAt) {
    const t = new Date(params.stageEnteredAt).getTime();
    if (!Number.isNaN(t)) refMs = t;
  } else if (params.sourcedDate) {
    const p = parseSafeDate(params.sourcedDate);
    if (p) {
      const t = new Date(`${p}T00:00:00`).getTime();
      if (!Number.isNaN(t)) refMs = t;
    }
  }
  const daysInStage = Math.max(0, Math.floor((Date.now() - refMs) / (1000 * 60 * 60 * 24)));

  let warn = 3;
  let overdue = 5;
  if (params.internalScreening === 'Screen Select' && params.sharedWithClient !== 'Yes') {
    warn = 1;
    overdue = 2;
  } else if (stage === 'Internal Screening') {
    warn = 2;
    overdue = 4;
  } else if (stage === 'Shared with Client' || params.clientStageStatus === 'Interviewed - Feedback Pending') {
    warn = 2;
    overdue = 4;
  } else if (stage === 'Client Interview') {
    warn = 3;
    overdue = 5;
  } else if (stage === 'Offer Stage') {
    warn = 4;
    overdue = 7;
  } else if (stage === 'On Hold' || params.internalScreening === 'On Hold' || params.clientStageStatus === 'On Hold') {
    warn = 5;
    overdue = 10;
  }

  if (daysInStage >= overdue) {
    return { daysInStage, level: 'overdue', label: `${daysInStage}d · Overdue`, thresholdDays: overdue };
  }
  if (daysInStage >= warn) {
    return { daysInStage, level: 'warning', label: `${daysInStage}d · Due Soon`, thresholdDays: overdue };
  }
  return { daysInStage, level: 'ok', label: `${daysInStage}d`, thresholdDays: overdue };
}

export const INTERVIEW_ATTENDANCE_OPTIONS = [
  'Pending',
  'Joined',
  'No Show',
  'Rescheduled',
  'Cancelled',
] as const;

export const INTERVIEW_SCORE_OPTIONS = ['Strong', 'Good', 'Average', 'Weak'] as const;

export const MEETING_MODE_OPTIONS = [
  'Video Call',
  'Google Meet',
  'MS Teams',
  'Zoom',
  'Phone Call',
  'In-Person',
] as const;

export function getInterviewStatusTone(status: string | null | undefined): string {
  const s = (status || '').trim();
  if (
    s === 'Screen Select' ||
    s === 'Completed - Selected' ||
    s === 'L1 Select' ||
    s === 'L2 Select' ||
    s === 'L3 / Manager Select' ||
    s === 'Final Select' ||
    s === 'Joined' ||
    s === 'Strong Yes' ||
    s === 'Yes' ||
    s === 'Eligible for Client'
  ) {
    return 'bg-[#ECFDF5] text-[#047857] border border-[#6EE7B7]';
  }
  if (s === 'Scheduled' || s === 'Interview Scheduled' || s === 'To be Interviewed') {
    return 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#93C5FD]';
  }
  if (
    s === 'Feedback Pending' ||
    s === 'Interviewed - Feedback Pending' ||
    s === 'Shortlisting Pending' ||
    s === 'Pending' ||
    s === 'Rescheduled' ||
    s === 'On Hold' ||
    s === 'Hold'
  ) {
    return 'bg-[#FFFBEB] text-[#B45309] border border-[#FCD34D]';
  }
  if (
    s === 'Screen Reject' ||
    s === 'Completed - Rejected' ||
    s === 'L1 Reject' ||
    s === 'L2 Reject' ||
    s === 'Backout' ||
    s === 'Backout/Dropped' ||
    s === 'No Show' ||
    s === 'Cancelled' ||
    s === 'No' ||
    s === 'Strong No'
  ) {
    return 'bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]';
  }
  return 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]';
}

export const OFFER_ACCEPTANCE_OPTIONS = [
  'Draft',
  'Released',
  'Counter Offer',
  'Accepted',
  'Declined',
  'Backed Out',
] as const;

export const BGV_STATUS_OPTIONS = ['Pending', 'In Progress', 'Cleared', 'Flagged'] as const;

export const EXIT_TYPES = [
  'Voluntary',
  'Terminated',
  'Contract End',
  'Client Ramp-Down',
  'Absconding',
] as const;

export const FNF_STATUS_OPTIONS = ['Pending', 'In Progress', 'Settled'] as const;

export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function normalizeEmail(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw).trim().toLowerCase().replace(/\s+/g, '');
}

export function deriveCanonicalStage(params: {
  step1Status?: string | null;
  internalScreening?: string | null;
  sharedWithClient?: string | null;
  clientStageStatus?: string | null;
  offerStatus?: string | null;
  hasEmployee?: boolean;
}): string {
  if (params.hasEmployee) return 'Joined';

  const offer = (params.offerStatus || '').trim();
  if (offer && ['Draft', 'Released', 'Counter Offer', 'Accepted'].includes(offer)) {
    return 'Offer Stage';
  }
  if (offer && ['Declined', 'Backed Out'].includes(offer)) {
    return 'Rejected / Dropped';
  }

  const cs = (params.clientStageStatus || '').trim();
  if (cs === 'Final Select') return 'Selected';
  if (['L1 Reject', 'L2 Reject', 'Screen Reject', 'Backout/Dropped'].includes(cs)) {
    return 'Rejected / Dropped';
  }
  if (cs === 'On Hold') return 'On Hold';
  if (
    [
      'Interview Scheduled',
      'Interviewed - Feedback Pending',
      'To be Interviewed',
      'L1 Select',
      'L2 Select',
      'L3 / Manager Select',
    ].includes(cs)
  ) {
    return 'Client Interview';
  }

  const shared = (params.sharedWithClient || '').trim();
  if (['Position On Hold', 'On Hold - For Now', 'Pipeline - On Hold'].includes(shared)) {
    return 'On Hold';
  }
  if (shared === 'Yes' || cs === 'Shortlisting Pending') {
    return 'Shared with Client';
  }

  const scr = (params.internalScreening || '').trim();
  if (['Screen Reject', 'Backout'].includes(scr)) return 'Rejected / Dropped';
  if (scr === 'On Hold') return 'On Hold';
  if (['Pending', 'Scheduled', 'Screen Select'].includes(scr)) return 'Internal Screening';

  const s1 = (params.step1Status || '').trim();
  if (s1 === 'Not Interested') return 'Rejected / Dropped';

  return 'Sourced';
}

export function parseSafeDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim();
  if (!cleaned || cleaned === '0' || cleaned.toUpperCase() === 'NA') return null;

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    const year = parseInt(cleaned.slice(0, 4), 10);
    if (year < 1940 || year > 2040) return null;
    return cleaned;
  }

  // Handle DD-MMM-YYYY or DD MMM YYYY or MM/DD/YYYY
  const d = new Date(cleaned);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    if (y < 1940 || y > 2040) return null;
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return null;
}

export function parseSafeNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const s = String(raw).trim();
  if (!s || s.toUpperCase() === 'NA') return null;
  const match = s.match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const n = parseFloat(match[0]);
  return Number.isFinite(n) ? n : null;
}

export function calculateAgeFromDob(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const parsed = parseSafeDate(dob);
  if (!parsed) return null;
  const birth = new Date(`${parsed}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age >= 16 && age <= 85 ? age : null;
}

export function calculateAgeingMonths(dateStr: string | null | undefined): number {
  if (!dateStr) return 0;
  const parsed = parseSafeDate(dateStr);
  if (!parsed) return 0;
  const start = new Date(`${parsed}T00:00:00`).getTime();
  const diffDays = Math.max(0, (Date.now() - start) / (1000 * 60 * 60 * 24));
  return Number((diffDays / 30.44).toFixed(1));
}

export function calculateDaysSince(dateStr: string | null | undefined): number {
  if (!dateStr) return 0;
  const parsed = parseSafeDate(dateStr);
  if (!parsed) return 0;
  const start = new Date(`${parsed}T00:00:00`).getTime();
  return Math.max(0, Math.floor((Date.now() - start) / (1000 * 60 * 60 * 24)));
}

export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = parseSafeDate(dateStr);
  if (!parsed) return dateStr;
  const d = new Date(`${parsed}T00:00:00`);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function sanitizeSkillTypo(skill: string): string {
  const s = skill.trim().replace(/\s+/g, ' ');
  return s
    .replace(/\bMicsoervices\b/gi, 'Microservices')
    .replace(/\bWatefall\b/gi, 'Waterfall')
    .replace(/\bCertfication\b/gi, 'Certification');
}

export function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'admin' | 'commercial' | 'recruiting_lead' | 'recruiter' | 'viewer';
  isActive: boolean;
  permissions?: import('./rbac.ts').PermissionMap;
}

export interface SkillEntry {
  id?: number;
  skillName: string;
  yearsExp: number | null;
}

export interface DuplicateMatch {
  candidateId: number;
  candidateName: string;
  matchedOn: 'phone' | 'email' | 'both';
  phoneMasked: string;
  emailMasked: string;
  ownerUserId: number;
  ownerName: string;
  ownerEmail: string;
  isOwnRecord: boolean;
  latestClient: string | null;
  latestOpening: string | null;
  latestStage: string | null;
  sourcedDate: string | null;
  existingOpeningIds?: number[];
  existingSubmissions?: Array<{
    applicationId: number;
    openingId: number;
    clientName: string;
    profileName: string;
    stage: string;
  }>;
}
