import { authFetch } from './firebase';
import type { DuplicateMatch, SkillEntry, SlaResult, UserProfile } from '../shared/ats';
import type { BulkCommitResponse, BulkModuleKey, BulkParseResponse } from '../shared/bulk-schemas';

export interface ClientItem {
  id: number;
  name: string;
  location: string | null;
  contactNotes: string | null;
}

export interface OpeningItem {
  id: number;
  serialNo: number | null;
  clientId: number;
  clientName: string;
  profileName: string;
  hiringManager: string | null;
  profileCategory: string | null;
  hiringReason: string | null;
  difficultyLevel: string | null;
  requiredSkills: string | null;
  mustHaveSkills: string | null;
  softwareVersions: string | null;
  keywords: string | null;
  positionLocation: string | null;
  workLocation: string | null;
  jobLocation: string | null;
  workMode: string | null;
  experienceBand: string | null;
  budgetText: string | null;
  headcount: number;
  budgetMaxLpa: number | null;
  requestDate: string | null;
  closingDate: string | null;
  statusChangeDate: string | null;
  jdLink: string | null;
  interviewQuestionsLink: string | null;
  clientDiscussionLink: string | null;
  mailFormatLink: string | null;
  sampleResumes: string | null;
  status: string;
  replacementForEmployeeId: number | null;
  candidateCount: number;
  joinedCount: number;
}

export interface ApplicationRow {
  id: number;
  candidateId: number;
  candidateName: string;
  gender: string | null;
  primaryPhone: string;
  secondaryPhone: string | null;
  email: string | null;
  totalExpYears: number | null;
  currentTotalCtc: number | null;
  currentFixedCtc: number | null;
  currentVariableCtc: number | null;
  expectedCtc: number | null;
  officialNoticeDays: number | null;
  canJoinIn: string | null;
  npBuybackDays: number | null;
  lastWorkingDay: string | null;
  reasonForChange: string | null;
  workingStatus: string | null;
  workingMode: string | null;
  currentLocation: string | null;
  hometown: string | null;
  holdingOfferRemarks: string | null;
  commSkillsRating: number | null;
  mailAckStatus: string | null;
  resumeSource: string | null;
  maxEducation: string | null;
  major: string | null;
  openingId: number;
  profileName: string;
  hiringManager: string | null;
  jobLocation: string | null;
  clientId: number;
  clientName: string;
  ownerUserId: number;
  ownerName: string;
  sourcedDate: string;
  calledDate: string | null;
  step1Status: string;
  step2Detailed: string | null;
  internalScreening: string;
  sharedWithClient: string;
  sharedWithClientDate: string | null;
  clientStageStatus: string;
  currentStage: string;
  comments: string | null;
  offerStatus: string | null;
  offeredTotalCtc: number | null;
  expectedDoj: string | null;
  employeeId: number | null;
  employeeCode: string | null;
  employeeStatus: string | null;
  phoneEditedAt: string | null;
  updatedAt: string;
  skills: SkillEntry[];
  roundsCount: number;
  assignedToInternal?: boolean;
  stageEnteredAt?: string;
  candidateSubmissionsCount?: number;
  sla?: SlaResult;
}

export interface InterviewRoundItem {
  id: number;
  applicationId: number;
  roundType: string;
  roundNumber?: number;
  scheduledAt: string | null;
  interviewerName: string | null;
  panelEmail?: string | null;
  clientSpoc?: string | null;
  shortlistedBy?: string | null;
  meetingMode: string | null;
  meetingLink?: string | null;
  slotConfirmed?: boolean;
  attendanceStatus?: string;
  status: string;
  decision?: string | null;
  scorecardCompleted?: boolean;
  rating?: number | null;
  techSkillsScore?: string | null;
  commScore?: string | null;
  holdReason?: string | null;
  rejectionReason?: string | null;
  feedback: string | null;
  nextAction?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface OfferQueueItem {
  offerId: number | null;
  applicationId: number;
  candidateId: number;
  candidateName: string;
  primaryPhone: string;
  email: string | null;
  clientName: string;
  profileName: string;
  hiringManager: string | null;
  ownerName: string;
  ownerUserId: number;
  currentStage: string;
  clientStageStatus: string;
  expectedCtc: number | null;
  offeredTotalCtc: number | null;
  offeredFixedCtc: number | null;
  offeredVariableCtc: number | null;
  offerReleasedDate: string | null;
  acceptanceStatus: string | null;
  expectedDoj: string | null;
  actualDoj: string | null;
  docsCollected: boolean | null;
  mailAckReceived: boolean | null;
  bgvStatus: string | null;
  remarks: string | null;
  employeeId: number | null;
  employeeCode: string | null;
}

export interface EmployeeItem {
  id: number;
  employeeCode: string;
  applicationId: number;
  candidateId: number;
  candidateName: string;
  primaryPhone: string;
  email: string | null;
  clientId: number;
  clientName: string;
  openingId: number;
  designation: string;
  hiringManager: string | null;
  recruiterUserId: number;
  recruiterName: string;
  doj: string;
  finalCtc: number | null;
  workMode: string | null;
  location: string | null;
  status: 'Active' | 'Serving Notice' | 'Exited';
  exitId: number | null;
  officialLwd: string | null;
  fnfStatus: string | null;
}

export interface ExitItem {
  id: number;
  employeeId: number;
  employeeCode: string;
  candidateName: string;
  clientId: number;
  clientName: string;
  openingId: number;
  designation: string;
  hiringManager: string | null;
  recruiterUserId: number;
  recruiterName: string;
  doj: string;
  finalCtc: number | null;
  resignationDate: string;
  exitType: string;
  exitReason: string | null;
  officialLwd: string | null;
  actualLwd: string | null;
  noticeServedDays: number | null;
  assetsReturned: boolean;
  fnfStatus: string;
  handoverNotes: string | null;
  replacementOpeningId: number | null;
  employeeStatus: string;
}

export interface MonthlyPerformancePoint {
  month: string;
  label: string;
  sourced: number;
  internalPassed: number;
  clientShared: number;
  interviews: number;
  offers: number;
  joined: number;
  rejected: number;
  momSourcedDeltaPct: number | null;
  momConversionPct: number;
}

export interface DashboardData {
  role: 'admin' | 'commercial' | 'recruiting_lead' | 'recruiter' | 'viewer';
  dataScope: 'all' | 'own';
  profileName: string;
  memberSince: string;
  firstActivityDate: string | null;
  tenureDays: number;
  activeDaysCount: number;
  bestMonth: {
    month: string;
    label: string;
    sourced: number;
    joined: number;
  } | null;
  totals: {
    totalCandidates: number;
    activeOpenings: number;
    inClientRounds: number;
    pendingOffers: number;
    joinedCount: number;
    exitedCount: number;
    servingNoticeCount: number;
  };
  productivity: {
    avgSourcedPerWeek: number;
    avgSourcedPerActiveDay: number;
    internalClearedCount: number;
    clientSharedCount: number;
    clientInterviewsConducted: number;
    offersCount: number;
    joinedAllTime: number;
    rejectedCount: number;
    overdueSlaCount: number;
    avgDaysToClientShare: number | null;
    avgDaysToOffer: number | null;
  };
  conversionRates: {
    sourcedToInternalPct: number;
    internalToClientPct: number;
    clientToOfferPct: number;
    offerToJoinPct: number;
    overallHireRatePct: number;
  };
  monthlyPerformance: MonthlyPerformancePoint[];
  currentMonthVsLast: {
    current: MonthlyPerformancePoint;
    previous: MonthlyPerformancePoint | null;
    deltas: {
      sourced: number;
      clientShared: number;
      interviews: number;
      offers: number;
      joined: number;
    };
  };
  sourceEffectiveness: Array<{
    source: string;
    sourced: number;
    clientShared: number;
    offers: number;
    joined: number;
    conversionPct: number;
  }>;
  stageCounts: Record<string, number>;
  clientBreakdown: Array<{ client: string; count: number }>;
  recruiterSummary: Array<{
    recruiter: string;
    total: number;
    clientShared: number;
    offers: number;
    joined: number;
  }>;
  upcomingDojs: Array<{
    id: number;
    candidateName: string;
    clientName: string;
    profileName: string;
    expectedDoj: string;
    offerStatus: string | null;
  }>;
  recentLogs: Array<{
    id: number;
    entityType: string;
    entityId: number;
    action: string;
    summary: string;
    actorName: string | null;
    createdAt: string;
  }>;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed') as Error & {
      status?: number;
      matches?: DuplicateMatch[];
      canReuseForNewOpening?: boolean;
    };
    err.status = res.status;
    err.matches = data.matches;
    err.canReuseForNewOpening = data.canReuseForNewOpening;
    throw err;
  }
  return data as T;
}

export const api = {
  getMe: () => authFetch('/api/me').then((r) => parseJson<{ user: UserProfile }>(r)),
  getTeam: () =>
    authFetch('/api/team').then((r) => parseJson<{ team: UserProfile[]; isAdmin: boolean }>(r)),
  updateRole: (userId: number, role: 'admin' | 'recruiter') =>
    authFetch(`/api/team/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }).then((r) => parseJson<{ user: UserProfile }>(r)),

  getDashboard: () => authFetch('/api/dashboard').then((r) => parseJson<DashboardData>(r)),

  checkDuplicates: (phone: string, email: string, excludeCandidateId?: number) => {
    const qs = new URLSearchParams();
    if (phone) qs.set('phone', phone);
    if (email) qs.set('email', email);
    if (excludeCandidateId) qs.set('excludeCandidateId', String(excludeCandidateId));
    return authFetch(`/api/duplicates/check?${qs.toString()}`).then((r) =>
      parseJson<{ matches: DuplicateMatch[] }>(r),
    );
  },

  getClients: () => authFetch('/api/clients').then((r) => parseJson<{ clients: ClientItem[] }>(r)),
  createClient: (payload: { name: string; location?: string; contactNotes?: string }) =>
    authFetch('/api/clients', { method: 'POST', body: JSON.stringify(payload) }).then((r) =>
      parseJson<{ client: ClientItem }>(r),
    ),

  getOpenings: () =>
    authFetch('/api/openings').then((r) => parseJson<{ openings: OpeningItem[] }>(r)),
  createOpening: (payload: Record<string, unknown>) =>
    authFetch('/api/openings', { method: 'POST', body: JSON.stringify(payload) }).then((r) =>
      parseJson<{ opening: OpeningItem }>(r),
    ),
  updateOpening: (id: number, payload: Record<string, unknown>) =>
    authFetch(`/api/openings/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }).then((r) =>
      parseJson<{ opening: OpeningItem }>(r),
    ),

  getApplications: (filters: Record<string, string | number | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'All') qs.set(k, String(v));
    });
    return authFetch(`/api/applications?${qs.toString()}`).then((r) =>
      parseJson<{ applications: ApplicationRow[] }>(r),
    );
  },

  getApplicationDetail: (id: number) =>
    authFetch(`/api/applications/${id}`).then((r) =>
      parseJson<{
        application: ApplicationRow & {
          dob: string | null;
          dojLastCompany: string | null;
          generalRemarks: string | null;
          requiredSkills: string | null;
          ownerEmail: string;
          createdAt: string;
        };
        skills: SkillEntry[];
        rounds: InterviewRoundItem[];
        offer: {
          id: number;
          offeredTotalCtc: number | null;
          offeredFixedCtc: number | null;
          offeredVariableCtc: number | null;
          offerReleasedDate: string | null;
          acceptanceStatus: string;
          expectedDoj: string | null;
          actualDoj: string | null;
          docsCollected: boolean;
          mailAckReceived: boolean;
          bgvStatus: string;
          remarks: string | null;
        } | null;
        employee: EmployeeItem | null;
        logs: Array<{
          id: number;
          action: string;
          summary: string;
          actorName: string | null;
          createdAt: string;
        }>;
      }>(r),
    ),

  createApplication: (payload: Record<string, unknown>) =>
    authFetch('/api/applications', { method: 'POST', body: JSON.stringify(payload) }).then((r) =>
      parseJson<{ id: number }>(r),
    ),
  updateApplication: (id: number, payload: Record<string, unknown>) =>
    authFetch(`/api/applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ application: ApplicationRow }>(r)),
  deleteApplication: (id: number) =>
    authFetch(`/api/applications/${id}`, { method: 'DELETE' }).then((r) =>
      parseJson<{ ok: boolean }>(r),
    ),

  addRound: (applicationId: number, payload: Record<string, unknown>) =>
    authFetch(`/api/applications/${applicationId}/rounds`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ round: InterviewRoundItem }>(r)),
  deleteRound: (roundId: number) =>
    authFetch(`/api/rounds/${roundId}`, { method: 'DELETE' }).then((r) =>
      parseJson<{ ok: boolean }>(r),
    ),

  getOffers: () => authFetch('/api/offers').then((r) => parseJson<{ offers: OfferQueueItem[] }>(r)),
  saveOffer: (applicationId: number, payload: Record<string, unknown>) =>
    authFetch(`/api/applications/${applicationId}/offer`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ offer: unknown; currentStage: string }>(r)),
  markJoined: (applicationId: number, payload: Record<string, unknown>) =>
    authFetch(`/api/applications/${applicationId}/mark-joined`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ employee: EmployeeItem }>(r)),

  getEmployees: (status = 'All') =>
    authFetch(`/api/employees?status=${encodeURIComponent(status)}`).then((r) =>
      parseJson<{ employees: EmployeeItem[] }>(r),
    ),

  getExits: () => authFetch('/api/exits').then((r) => parseJson<{ exits: ExitItem[] }>(r)),
  initiateExit: (employeeId: number, payload: Record<string, unknown>) =>
    authFetch(`/api/employees/${employeeId}/exit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ exit: ExitItem; replacementOpeningId: number | null }>(r)),
  updateExit: (exitId: number, payload: Record<string, unknown>) =>
    authFetch(`/api/exits/${exitId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ exit: ExitItem; employeeStatus: string }>(r)),
  createReplacementFromExit: (exitId: number) =>
    authFetch(`/api/exits/${exitId}/create-replacement`, { method: 'POST' }).then((r) =>
      parseJson<{ opening: OpeningItem }>(r),
    ),

  importCsvRows: (rows: Array<Record<string, unknown>>) =>
    authFetch('/api/import/csv', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    }).then((r) =>
      parseJson<{
        imported: number;
        skippedDuplicates: number;
        skippedInvalid: number;
        duplicateNames: string[];
      }>(r),
    ),

  downloadExportCsv: async () => {
    const res = await authFetch('/api/export/csv');
    if (!res.ok) throw new Error('Unable to export CSV');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recova_hr_export_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Admin Panel (RBAC)
  getAdminUsers: () =>
    authFetch('/api/admin/users').then((r) =>
      parseJson<{ users: AdminUserItem[]; invites: AdminInviteItem[] }>(r),
    ),
  updateUserAccess: (
    userId: number,
    payload: {
      rolePreset: string;
      overrides?: Array<{
        moduleKey: string;
        canView: boolean;
        canEdit: boolean;
        canDelete: boolean;
        canExport: boolean;
        dataScope: 'own' | 'all';
      }>;
      resetOverrides?: boolean;
    },
  ) =>
    authFetch(`/api/admin/users/${userId}/access`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ user: AdminUserItem }>(r)),
  updateUserStatus: (userId: number, isActive: boolean) =>
    authFetch(`/api/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }).then((r) => parseJson<{ user: AdminUserItem }>(r)),
  createInvite: (payload: {
    email: string;
    fullName: string;
    rolePreset: string;
  }) =>
    authFetch('/api/admin/invites', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ invite: AdminInviteItem }>(r)),
  deleteInvite: (id: number) =>
    authFetch(`/api/admin/invites/${id}`, { method: 'DELETE' }).then((r) =>
      parseJson<{ ok: boolean }>(r),
    ),
  getAdminAuditLogs: () =>
    authFetch('/api/admin/audit-logs').then((r) =>
      parseJson<{ logs: AdminAuditLogItem[] }>(r),
    ),

  // Commercial Data: Rate Cards MDB
  getRateCards: () =>
    authFetch('/api/commercial/rate-cards').then((r) =>
      parseJson<{ rateCards: RateCardItem[] }>(r),
    ),
  createRateCard: (payload: Record<string, unknown>) =>
    authFetch('/api/commercial/rate-cards', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ rateCard: RateCardItem }>(r)),
  updateRateCard: (id: number, payload: Record<string, unknown>) =>
    authFetch(`/api/commercial/rate-cards/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ rateCard: RateCardItem }>(r)),
  deleteRateCard: (id: number) =>
    authFetch(`/api/commercial/rate-cards/${id}`, { method: 'DELETE' }).then((r) =>
      parseJson<{ ok: boolean }>(r),
    ),
  importRateCards: (rows: Array<Record<string, unknown>>) =>
    authFetch('/api/commercial/rate-cards/import', {
      method: 'POST',
      body: JSON.stringify({ rows }),
    }).then((r) => parseJson<{ imported: number; skipped: number }>(r)),
  downloadRateCardsCsv: async () => {
    const res = await authFetch('/api/commercial/rate-cards/export');
    if (!res.ok) throw new Error('Unable to export rate cards CSV');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recova_hr_rate_cards_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Commercial Data: IT Deployments
  getDeployments: () =>
    authFetch('/api/commercial/deployments').then((r) =>
      parseJson<{ deployments: DeploymentItem[]; summary: DeploymentSummary }>(r),
    ),
  createDeployment: (payload: Record<string, unknown>) =>
    authFetch('/api/commercial/deployments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ deployment: DeploymentItem }>(r)),
  updateDeployment: (id: number, payload: Record<string, unknown>) =>
    authFetch(`/api/commercial/deployments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ deployment: DeploymentItem }>(r)),
  deleteDeployment: (id: number) =>
    authFetch(`/api/commercial/deployments/${id}`, { method: 'DELETE' }).then((r) =>
      parseJson<{ ok: boolean }>(r),
    ),

  // Internal & Client Interview Trackers
  getInternalInterviews: (filters: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'All') qs.set(k, v);
    });
    return authFetch(`/api/interviews/internal?${qs.toString()}`).then((r) =>
      parseJson<{ items: InternalInterviewItem[]; summary: InternalInterviewSummary }>(r),
    );
  },
  getEligibleForInternal: () =>
    authFetch('/api/interviews/eligible-internal').then((r) =>
      parseJson<{ candidates: EligibleInternalCandidate[] }>(r),
    ),
  getClientInterviews: (filters: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'All') qs.set(k, v);
    });
    return authFetch(`/api/interviews/client?${qs.toString()}`).then((r) =>
      parseJson<{ items: ClientInterviewItem[]; summary: ClientInterviewSummary }>(r),
    );
  },
  scheduleInterviewRound: (payload: Record<string, unknown>) =>
    authFetch('/api/interviews/schedule', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ round: InterviewRoundItem }>(r)),
  updateInterviewRound: (roundId: number, payload: Record<string, unknown>) =>
    authFetch(`/api/interviews/${roundId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ round: InterviewRoundItem }>(r)),
  interviewHandoff: (applicationId: number, payload: Record<string, unknown>) =>
    authFetch(`/api/interviews/applications/${applicationId}/handoff`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ ok: boolean }>(r)),
  bulkAssignInternal: (applicationIds: number[], shortlistedBy?: string) =>
    authFetch('/api/applications/bulk/assign-internal', {
      method: 'POST',
      body: JSON.stringify({ applicationIds, shortlistedBy }),
    }).then((r) =>
      parseJson<{ succeeded: number; skipped: number; skippedReasons?: string[] }>(r),
    ),
  bulkUnassignInternal: (applicationIds: number[]) =>
    authFetch('/api/applications/bulk/unassign-internal', {
      method: 'POST',
      body: JSON.stringify({ applicationIds }),
    }).then((r) => parseJson<{ succeeded: number; skipped: number }>(r)),
  bulkShareClient: (applicationIds: number[]) =>
    authFetch('/api/interviews/bulk/share-client', {
      method: 'POST',
      body: JSON.stringify({ applicationIds }),
    }).then((r) => parseJson<{ succeeded: number; skipped: number }>(r)),
  bulkUpdateStage: (payload: {
    applicationIds: number[];
    clientStageStatus?: string;
    internalScreening?: string;
  }) =>
    authFetch('/api/applications/bulk/stage', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<{ succeeded: number; skipped: number }>(r)),
  downloadInternalInterviewsCsv: async () => {
    const res = await authFetch('/api/interviews/internal/export');
    if (!res.ok) throw new Error('Unable to export Internal Interview Tracker');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recova_hr_internal_interviews_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  downloadClientInterviewsCsv: async () => {
    const res = await authFetch('/api/interviews/client/export');
    if (!res.ok) throw new Error('Unable to export Client Interview Tracker');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recova_hr_client_interviews_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // AI Resume Parser
  parseResume: (payload: { fileName: string; mimeType: string; dataBase64: string }) =>
    authFetch('/api/resumes/parse', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) =>
      parseJson<{
        parsed: ParsedResumeData;
        fileName: string;
        extractedFieldsCount: number;
      }>(r),
    ),

  // Schema-mapped Bulk Template Download & Upload Engine (all 9 modules)
  downloadBulkTemplate: async (module: BulkModuleKey, format: 'xlsx' | 'csv') => {
    const res = await authFetch(`/api/bulk/${encodeURIComponent(module)}/template?format=${format}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Unable to download template.');
    }
    const blob = await res.blob();
    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const filename =
      match?.[1] || `recova_${module}_template_${new Date().toISOString().slice(0, 10)}.${format}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  parseBulkUpload: (
    module: BulkModuleKey,
    payload: { fileName: string; fileBase64: string },
  ) =>
    authFetch(`/api/bulk/${encodeURIComponent(module)}/parse`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<BulkParseResponse>(r)),

  commitBulkUpload: (
    module: BulkModuleKey,
    payload: {
      mode: 'skip' | 'update';
      rows: Array<{ rowIndex: number; data: Record<string, string> }>;
    },
  ) =>
    authFetch(`/api/bulk/${encodeURIComponent(module)}/commit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => parseJson<BulkCommitResponse>(r)),
};

export interface AdminUserItem {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'admin' | 'commercial' | 'recruiting_lead' | 'recruiter' | 'viewer';
  isActive: boolean;
  overrideCount: number;
  permissions: import('../shared/rbac').PermissionMap;
  createdAt: string;
}

export interface AdminInviteItem {
  id: number;
  email: string;
  fullName: string;
  rolePreset: string;
  createdAt: string;
}

export interface AdminAuditLogItem {
  id: number;
  entityType: string;
  entityId: number;
  action: string;
  summary: string;
  actorName: string | null;
  createdAt: string;
}

export interface RateCardItem {
  id: number;
  clientName: string;
  clientId: number | null;
  skillSet: string;
  expSlab: string;
  dailyRateInr: number;
  billableDaysPerYear: number;
  budgetLpa: number;
  currency: string;
  effectiveFrom: string | null;
  notes: string | null;
  isActive: boolean;
  billAnnualLpa: number;
  monthlyBillingInr: number;
  marginLpa: number;
  marginPct: number;
  updatedAt: string;
}

export interface DeploymentItem {
  id: number;
  employeeId: number | null;
  rateCardId: number | null;
  consultantName: string;
  clientName: string;
  roleTitle: string;
  expSlab: string;
  dailyRateInr: number;
  billableDaysPerMonth: number;
  costCtcLpa: number;
  poNumber: string | null;
  poStartDate: string | null;
  poEndDate: string | null;
  billingStatus: 'Active' | 'Ending Soon' | 'Hold' | 'Closed';
  paymentTerms: string;
  notes: string | null;
  monthlyBillingInr: number;
  monthlyBillingLpa: number;
  annualBillingLpa: number;
  grossMarginLpa: number;
  monthlyMarginInr: number;
  marginPct: number;
  updatedAt: string;
}

export interface DeploymentSummary {
  activeCount: number;
  endingSoonCount: number;
  totalMonthlyBillingLpa: number;
  totalAnnualMarginLpa: number;
  avgMarginPct: number;
}

export interface InterviewTrackerBaseItem {
  applicationId: number;
  candidateId: number;
  candidateName: string;
  primaryPhone: string;
  email: string | null;
  totalExpYears: number | null;
  currentTotalCtc: number | null;
  expectedCtc: number | null;
  officialNoticeDays: number | null;
  canJoinIn: string | null;
  currentLocation: string | null;
  workingMode: string | null;
  commSkillsRating: number | null;
  openingId: number;
  profileName: string;
  hiringManager: string | null;
  clientId: number;
  clientName: string;
  ownerUserId: number;
  ownerName: string;
  sourcedDate: string;
  internalScreening: string;
  sharedWithClient: string;
  sharedWithClientDate: string | null;
  clientStageStatus: string;
  currentStage: string;
  comments: string | null;
  updatedAt: string;
  offerId: number | null;
  offerStatus: string | null;
  employeeId: number | null;
  bucket: string;
  latestRound: InterviewRoundItem | null;
  roundsCount: number;
}

export interface InternalInterviewItem extends InterviewTrackerBaseItem {
  tab: 'active' | 'eligible' | 'history';
  sla: SlaResult;
  internalRounds: InterviewRoundItem[];
}

export interface ClientInterviewItem extends InterviewTrackerBaseItem {
  sla: SlaResult;
  clientRounds: InterviewRoundItem[];
  allRounds: InterviewRoundItem[];
}

export interface InternalInterviewSummary {
  total: number;
  activeCount: number;
  eligibleCount: number;
  historyCount: number;
  awaitingSlot: number;
  scheduled: number;
  feedbackPending: number;
  onHold: number;
  passedReadyToShare: number;
  sharedWithClient: number;
  rejectedOrNoShow: number;
  overdueCount: number;
}

export interface ClientInterviewSummary {
  total: number;
  shortlistingPending: number;
  toBeInterviewed: number;
  scheduled: number;
  feedbackPending: number;
  onHold: number;
  roundSelected: number;
  finalSelected: number;
  rejectedOrDropped: number;
  overdueCount: number;
}

export interface EligibleInternalCandidate {
  applicationId: number;
  candidateName: string;
  primaryPhone: string;
  clientName: string;
  profileName: string;
  ownerName: string;
  currentStage: string;
  totalExpYears: number | null;
  expectedCtc: number | null;
}

export interface ParsedResumeData {
  fullName: string;
  gender: string;
  primaryPhone: string;
  secondaryPhone: string;
  email: string;
  dob: string;
  maxEducation: string;
  major: string;
  totalExpYears: number | null;
  currentTotalCtc: number | null;
  currentFixedCtc: number | null;
  currentVariableCtc: number | null;
  expectedCtc: number | null;
  officialNoticeDays: number | null;
  canJoinIn: string;
  currentLocation: string;
  hometown: string;
  workingStatus: string;
  workingMode: string;
  dojLastCompany: string;
  generalRemarks: string;
  skills: Array<{ skillName: string; yearsExp: number | null }>;
}
