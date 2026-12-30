import type { Express, Response } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  applications,
  candidates,
  clients,
  employees,
  interviewRounds,
  offers,
  openings,
  users,
} from '../db/schema.ts';
import { HttpError, logActivity } from '../db/service.ts';
import { assertPerm, getAuthCtx } from './admin-commercial.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import {
  CLIENT_ROUND_TYPES,
  CLIENT_STAGE_OPTIONS,
  INTERVIEW_ATTENDANCE_OPTIONS,
  INTERVIEW_DECISIONS,
  ROUND_STATUSES,
  ROUND_TYPES,
  computeSlaStatus,
  csvEscape,
  deriveCanonicalStage,
  parseSafeNumber,
  todayIso,
} from '../shared/ats.ts';

function handleErr(res: Response, error: unknown, fallback = 'Request failed.') {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues[0]?.message || 'Invalid input.' });
    return;
  }
  console.error('Interview tracker route error:', error);
  res.status(500).json({ error: fallback });
}

function parseId(raw: string | string[]): number {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n) || n <= 0) throw new HttpError(400, 'Invalid record ID.');
  return n;
}

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function safeMeetingUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

const SCORECARD_GATED_STATUSES = new Set([
  'Completed - Selected',
  'On Hold',
  'Completed - Rejected',
]);

function validateScorecardGate(params: {
  status: string;
  decision?: string | null;
  rating?: number | null;
  feedback?: string | null;
}) {
  if (!SCORECARD_GATED_STATUSES.has(params.status)) return;
  if (!params.decision) {
    throw new HttpError(
      400,
      'Scorecard gate: select a Decision (Strong Yes, Yes, Hold, No, or Strong No) before completing this interview.',
    );
  }
  if (params.rating === null || params.rating === undefined || !Number.isFinite(params.rating)) {
    throw new HttpError(
      400,
      'Scorecard gate: provide an Overall Rating (1–5) before completing this interview.',
    );
  }
  if (!params.feedback || params.feedback.trim().length < 8) {
    throw new HttpError(
      400,
      'Scorecard gate: add structured feedback notes (at least 8 characters) as evaluation evidence.',
    );
  }
}

async function syncApplicationStage(params: {
  applicationId: number;
  nextScreening?: string;
  nextAssignedToInternal?: boolean;
  nextShared?: string;
  nextSharedDate?: string | null;
  nextClientStage?: string;
}) {
  const [appRow] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, params.applicationId))
    .limit(1);
  if (!appRow) return null;

  const [offerRow] = await db
    .select()
    .from(offers)
    .where(eq(offers.applicationId, params.applicationId))
    .limit(1);
  const [empRow] = await db
    .select()
    .from(employees)
    .where(eq(employees.applicationId, params.applicationId))
    .limit(1);

  const internalScreening = params.nextScreening ?? appRow.internalScreening;
  const assignedToInternal =
    params.nextAssignedToInternal !== undefined
      ? params.nextAssignedToInternal
      : appRow.assignedToInternal;
  const sharedWithClient = params.nextShared ?? appRow.sharedWithClient;
  const sharedWithClientDate =
    params.nextSharedDate !== undefined
      ? params.nextSharedDate
      : sharedWithClient === 'Yes'
        ? appRow.sharedWithClientDate || todayIso()
        : appRow.sharedWithClientDate;
  const clientStageStatus = params.nextClientStage ?? appRow.clientStageStatus;

  const currentStage = deriveCanonicalStage({
    step1Status: appRow.step1Status,
    internalScreening,
    sharedWithClient,
    clientStageStatus,
    offerStatus: offerRow?.acceptanceStatus,
    hasEmployee: Boolean(empRow),
  });

  const stageChanged =
    currentStage !== appRow.currentStage ||
    internalScreening !== appRow.internalScreening ||
    clientStageStatus !== appRow.clientStageStatus ||
    sharedWithClient !== appRow.sharedWithClient;

  const [updated] = await db
    .update(applications)
    .set({
      internalScreening,
      assignedToInternal,
      sharedWithClient,
      sharedWithClientDate,
      clientStageStatus,
      currentStage,
      ...(stageChanged ? { stageEnteredAt: new Date() } : {}),
      updatedAt: new Date(),
    })
    .where(eq(applications.id, params.applicationId))
    .returning();

  return updated;
}

const scheduleRoundSchema = z.object({
  applicationId: z.number().int().positive(),
  roundType: z.enum(ROUND_TYPES),
  roundNumber: z.number().int().min(1).max(10).optional(),
  scheduledAt: z.string().trim().max(80).optional().nullable(),
  interviewerName: z.string().trim().max(120).optional().nullable(),
  panelEmail: z.string().trim().max(160).optional().nullable(),
  clientSpoc: z.string().trim().max(120).optional().nullable(),
  shortlistedBy: z.string().trim().max(120).optional().nullable(),
  meetingMode: z.string().trim().max(40).optional().nullable(),
  meetingLink: z.string().trim().max(500).optional().nullable(),
  slotConfirmed: z.boolean().optional(),
  attendanceStatus: z.enum(INTERVIEW_ATTENDANCE_OPTIONS).optional(),
  status: z.enum(ROUND_STATUSES).optional(),
  decision: z.enum(INTERVIEW_DECISIONS).optional().nullable(),
  rating: z.union([z.number(), z.string()]).optional().nullable(),
  techSkillsScore: z.string().trim().max(40).optional().nullable(),
  commScore: z.string().trim().max(40).optional().nullable(),
  holdReason: z.string().trim().max(400).optional().nullable(),
  rejectionReason: z.string().trim().max(400).optional().nullable(),
  feedback: z.string().trim().max(1500).optional().nullable(),
  nextAction: z.string().trim().max(120).optional().nullable(),
  shareWithClientAfter: z.boolean().optional(),
  moveToFinalSelectAfter: z.boolean().optional(),
});

const updateRoundSchema = scheduleRoundSchema.omit({ applicationId: true }).partial();

const handoffSchema = z.object({
  action: z.enum([
    'move_to_internal',
    'unassign_internal',
    'share_with_client',
    'shortlist_client',
    'client_stage_update',
    'mark_final_select',
    'mark_rejected',
  ]),
  shortlistedBy: z.string().trim().max(120).optional().nullable(),
  clientSpoc: z.string().trim().max(120).optional().nullable(),
  scheduledAt: z.string().trim().max(80).optional().nullable(),
  interviewerName: z.string().trim().max(120).optional().nullable(),
  roundType: z.enum(CLIENT_ROUND_TYPES).optional(),
  clientStageStatus: z.enum(CLIENT_STAGE_OPTIONS).optional(),
  meetingMode: z.string().trim().max(40).optional().nullable(),
  meetingLink: z.string().trim().max(500).optional().nullable(),
  reason: z.string().trim().max(600).optional().nullable(),
});

const bulkIdsSchema = z.object({
  applicationIds: z.array(z.number().int().positive()).min(1, 'Select at least one candidate.').max(100),
  shortlistedBy: z.string().trim().max(120).optional().nullable(),
});

const bulkStageSchema = z.object({
  applicationIds: z.array(z.number().int().positive()).min(1, 'Select at least one candidate.').max(100),
  clientStageStatus: z.enum(CLIENT_STAGE_OPTIONS).optional(),
  internalScreening: z.string().trim().max(60).optional(),
});

function formatRound(r: typeof interviewRounds.$inferSelect) {
  return {
    id: r.id,
    applicationId: r.applicationId,
    roundType: r.roundType,
    roundNumber: r.roundNumber,
    scheduledAt: r.scheduledAt,
    interviewerName: r.interviewerName,
    panelEmail: r.panelEmail,
    clientSpoc: r.clientSpoc,
    shortlistedBy: r.shortlistedBy,
    meetingMode: r.meetingMode,
    meetingLink: r.meetingLink,
    slotConfirmed: r.slotConfirmed,
    attendanceStatus: r.attendanceStatus,
    status: r.status,
    decision: r.decision,
    scorecardCompleted: r.scorecardCompleted,
    rating: toNumOrNull(r.rating),
    techSkillsScore: r.techSkillsScore,
    commScore: r.commScore,
    holdReason: r.holdReason,
    rejectionReason: r.rejectionReason,
    feedback: r.feedback,
    nextAction: r.nextAction,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

async function fetchTrackerBaseRows(scope: 'own' | 'all', userId: number) {
  const rows = await db
    .select({
      applicationId: applications.id,
      candidateId: candidates.id,
      candidateName: candidates.fullName,
      primaryPhone: candidates.primaryPhone,
      email: candidates.email,
      totalExpYears: candidates.totalExpYears,
      currentTotalCtc: candidates.currentTotalCtc,
      expectedCtc: candidates.expectedCtc,
      officialNoticeDays: candidates.officialNoticeDays,
      canJoinIn: candidates.canJoinIn,
      currentLocation: candidates.currentLocation,
      workingMode: candidates.workingMode,
      commSkillsRating: candidates.commSkillsRating,
      openingId: openings.id,
      profileName: openings.profileName,
      hiringManager: openings.hiringManager,
      clientId: clients.id,
      clientName: clients.name,
      ownerUserId: applications.ownerUserId,
      ownerName: users.fullName,
      sourcedDate: applications.sourcedDate,
      internalScreening: applications.internalScreening,
      assignedToInternal: applications.assignedToInternal,
      sharedWithClient: applications.sharedWithClient,
      sharedWithClientDate: applications.sharedWithClientDate,
      clientStageStatus: applications.clientStageStatus,
      currentStage: applications.currentStage,
      stageEnteredAt: applications.stageEnteredAt,
      comments: applications.comments,
      updatedAt: applications.updatedAt,
      offerId: offers.id,
      offerStatus: offers.acceptanceStatus,
      employeeId: employees.id,
    })
    .from(applications)
    .innerJoin(candidates, eq(applications.candidateId, candidates.id))
    .innerJoin(openings, eq(applications.openingId, openings.id))
    .innerJoin(clients, eq(openings.clientId, clients.id))
    .innerJoin(users, eq(applications.ownerUserId, users.id))
    .leftJoin(offers, eq(offers.applicationId, applications.id))
    .leftJoin(employees, eq(employees.applicationId, applications.id))
    .where(scope === 'own' ? eq(applications.ownerUserId, userId) : undefined)
    .orderBy(desc(applications.updatedAt));

  if (rows.length === 0) {
    return { rows: [], roundsByApp: new Map<number, ReturnType<typeof formatRound>[]>() };
  }

  const appIds = rows.map((r) => r.applicationId);
  const allRounds = await db
    .select()
    .from(interviewRounds)
    .where(inArray(interviewRounds.applicationId, appIds))
    .orderBy(desc(interviewRounds.createdAt));

  const roundsByApp = new Map<number, ReturnType<typeof formatRound>[]>();
  for (const r of allRounds) {
    const formatted = formatRound(r);
    const list = roundsByApp.get(r.applicationId) || [];
    list.push(formatted);
    roundsByApp.set(r.applicationId, list);
  }

  return { rows, roundsByApp };
}

function buildInternalItems(
  rows: Awaited<ReturnType<typeof fetchTrackerBaseRows>>['rows'],
  roundsByApp: Map<number, ReturnType<typeof formatRound>[]>,
) {
  const internalStatuses = new Set(['Pending', 'Scheduled', 'On Hold', 'Screen Select', 'Screen Reject', 'Backout']);
  return rows
    .filter((row) => {
      const rounds = roundsByApp.get(row.applicationId) || [];
      const hasInternalRound = rounds.some((r) => r.roundType === 'Internal');
      return row.assignedToInternal || hasInternalRound || internalStatuses.has(row.internalScreening);
    })
    .map((row) => {
      const rounds = (roundsByApp.get(row.applicationId) || []).filter(
        (r) => r.roundType === 'Internal',
      );
      const latestRound = rounds[0] ?? null;

      let bucket: string;
      let tab: 'active' | 'eligible' | 'history';

      if (row.sharedWithClient === 'Yes') {
        bucket = 'Shared with Client';
        tab = 'history';
      } else if (
        row.internalScreening === 'Screen Reject' ||
        row.internalScreening === 'Backout' ||
        latestRound?.status === 'Completed - Rejected' ||
        latestRound?.status === 'No Show'
      ) {
        bucket = 'Rejected / No Show';
        tab = 'history';
      } else if (
        row.internalScreening === 'Screen Select' ||
        latestRound?.status === 'Completed - Selected'
      ) {
        bucket = 'Eligible for Client';
        tab = 'eligible';
      } else if (row.internalScreening === 'On Hold' || latestRound?.status === 'On Hold') {
        bucket = 'On Hold';
        tab = 'active';
      } else if (latestRound?.status === 'Feedback Pending') {
        bucket = 'Feedback Pending';
        tab = 'active';
      } else if (
        row.internalScreening === 'Scheduled' ||
        latestRound?.status === 'Scheduled' ||
        latestRound?.status === 'Rescheduled'
      ) {
        bucket = 'Scheduled';
        tab = 'active';
      } else {
        bucket = 'Awaiting Slot';
        tab = 'active';
      }

      const sla = computeSlaStatus({
        currentStage: row.currentStage,
        internalScreening: row.internalScreening,
        clientStageStatus: row.clientStageStatus,
        sharedWithClient: row.sharedWithClient,
        stageEnteredAt: row.stageEnteredAt,
        sourcedDate: row.sourcedDate,
      });

      return {
        ...row,
        totalExpYears: toNumOrNull(row.totalExpYears),
        currentTotalCtc: toNumOrNull(row.currentTotalCtc),
        expectedCtc: toNumOrNull(row.expectedCtc),
        commSkillsRating: toNumOrNull(row.commSkillsRating),
        bucket,
        tab,
        sla,
        latestRound,
        roundsCount: rounds.length,
        internalRounds: rounds,
      };
    });
}

function buildClientItems(
  rows: Awaited<ReturnType<typeof fetchTrackerBaseRows>>['rows'],
  roundsByApp: Map<number, ReturnType<typeof formatRound>[]>,
) {
  const clientActiveStages = new Set([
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
  ]);
  return rows
    .filter((row) => {
      const rounds = roundsByApp.get(row.applicationId) || [];
      const hasClientRound = rounds.some((r) => r.roundType !== 'Internal');
      return (
        hasClientRound ||
        row.sharedWithClient === 'Yes' ||
        clientActiveStages.has(row.clientStageStatus)
      );
    })
    .map((row) => {
      const allRounds = [...(roundsByApp.get(row.applicationId) || [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      const clientRounds = allRounds.filter((r) => r.roundType !== 'Internal');
      const latestRound = clientRounds[0] ?? null;

      let bucket: string;
      if (row.clientStageStatus === 'Final Select' || row.offerId || row.employeeId) {
        bucket = 'Final Selected';
      } else if (
        ['L1 Reject', 'L2 Reject', 'Screen Reject', 'Backout/Dropped'].includes(row.clientStageStatus) ||
        latestRound?.status === 'Completed - Rejected'
      ) {
        bucket = 'Rejected / Dropped';
      } else if (row.clientStageStatus === 'On Hold' || latestRound?.status === 'On Hold') {
        bucket = 'On Hold';
      } else if (['L1 Select', 'L2 Select', 'L3 / Manager Select'].includes(row.clientStageStatus)) {
        bucket = 'Round Selected';
      } else if (
        row.clientStageStatus === 'Interviewed - Feedback Pending' ||
        latestRound?.status === 'Feedback Pending'
      ) {
        bucket = 'Feedback Pending';
      } else if (
        row.clientStageStatus === 'Interview Scheduled' ||
        latestRound?.status === 'Scheduled' ||
        latestRound?.status === 'Rescheduled'
      ) {
        bucket = 'Scheduled';
      } else if (row.clientStageStatus === 'To be Interviewed') {
        bucket = 'To be Interviewed';
      } else {
        bucket = 'Shortlisting Pending';
      }

      const sla = computeSlaStatus({
        currentStage: row.currentStage,
        internalScreening: row.internalScreening,
        clientStageStatus: row.clientStageStatus,
        sharedWithClient: row.sharedWithClient,
        stageEnteredAt: row.stageEnteredAt,
        sourcedDate: row.sourcedDate,
      });

      return {
        ...row,
        totalExpYears: toNumOrNull(row.totalExpYears),
        currentTotalCtc: toNumOrNull(row.currentTotalCtc),
        expectedCtc: toNumOrNull(row.expectedCtc),
        commSkillsRating: toNumOrNull(row.commSkillsRating),
        bucket,
        sla,
        latestRound,
        roundsCount: clientRounds.length,
        clientRounds,
        allRounds,
      };
    });
}

export function registerInterviewRoutes(app: Express) {
  // 1. Internal Interview Tracker (3-tab: active | eligible | history + SLA + Scorecard)
  app.get('/api/interviews/internal', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'internal_interviews', 'view');
      const scope = permissions.internal_interviews.dataScope;

      const { rows, roundsByApp } = await fetchTrackerBaseRows(scope, user.id);
      const allItems = buildInternalItems(rows, roundsByApp);

      const summary = {
        total: allItems.length,
        activeCount: allItems.filter((i) => i.tab === 'active').length,
        eligibleCount: allItems.filter((i) => i.tab === 'eligible').length,
        historyCount: allItems.filter((i) => i.tab === 'history').length,
        awaitingSlot: allItems.filter((i) => i.bucket === 'Awaiting Slot').length,
        scheduled: allItems.filter((i) => i.bucket === 'Scheduled').length,
        feedbackPending: allItems.filter((i) => i.bucket === 'Feedback Pending').length,
        onHold: allItems.filter((i) => i.bucket === 'On Hold').length,
        passedReadyToShare: allItems.filter((i) => i.tab === 'eligible').length,
        sharedWithClient: allItems.filter((i) => i.bucket === 'Shared with Client').length,
        rejectedOrNoShow: allItems.filter((i) => i.bucket === 'Rejected / No Show').length,
        overdueCount: allItems.filter((i) => i.tab !== 'history' && i.sla.level === 'overdue').length,
      };

      const tabFilter = String(req.query.tab || 'all').trim();
      const search = String(req.query.search || '').trim().toLowerCase();
      const bucketFilter = String(req.query.bucket || 'All').trim();
      const clientId = String(req.query.clientId || 'All').trim();
      const openingId = String(req.query.openingId || 'All').trim();

      const filtered = allItems.filter((item) => {
        if (tabFilter !== 'all' && item.tab !== tabFilter) return false;
        if (bucketFilter !== 'All' && item.bucket !== bucketFilter) return false;
        if (clientId !== 'All' && String(item.clientId) !== clientId) return false;
        if (openingId !== 'All' && String(item.openingId) !== openingId) return false;
        if (search) {
          const hay = [
            item.candidateName,
            item.primaryPhone,
            item.email,
            item.clientName,
            item.profileName,
            item.ownerName,
            item.latestRound?.interviewerName,
            item.latestRound?.shortlistedBy,
            item.latestRound?.decision,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      res.json({ items: filtered, summary });
    } catch (error) {
      handleErr(res, error, 'Unable to load Internal Interview Tracker.');
    }
  });

  // 2. Eligible candidates not yet in Internal Tracker
  app.get('/api/interviews/eligible-internal', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'internal_interviews', 'view');
      const scope = permissions.internal_interviews.dataScope;

      const { rows, roundsByApp } = await fetchTrackerBaseRows(scope, user.id);
      const existingIds = new Set(buildInternalItems(rows, roundsByApp).map((i) => i.applicationId));

      const eligible = rows
        .filter((r) => !existingIds.has(r.applicationId) && !r.employeeId && r.currentStage !== 'Joined')
        .map((r) => ({
          applicationId: r.applicationId,
          candidateName: r.candidateName,
          primaryPhone: r.primaryPhone,
          clientName: r.clientName,
          profileName: r.profileName,
          ownerName: r.ownerName,
          currentStage: r.currentStage,
          totalExpYears: toNumOrNull(r.totalExpYears),
          expectedCtc: toNumOrNull(r.expectedCtc),
        }));

      res.json({ candidates: eligible });
    } catch (error) {
      handleErr(res, error, 'Unable to load eligible candidates.');
    }
  });

  // 3. Client Interview Tracker (includes full multi-round history + SLA)
  app.get('/api/interviews/client', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'client_interviews', 'view');
      const scope = permissions.client_interviews.dataScope;

      const { rows, roundsByApp } = await fetchTrackerBaseRows(scope, user.id);
      const allItems = buildClientItems(rows, roundsByApp);

      const summary = {
        total: allItems.length,
        shortlistingPending: allItems.filter((i) => i.bucket === 'Shortlisting Pending').length,
        toBeInterviewed: allItems.filter((i) => i.bucket === 'To be Interviewed').length,
        scheduled: allItems.filter((i) => i.bucket === 'Scheduled').length,
        feedbackPending: allItems.filter((i) => i.bucket === 'Feedback Pending').length,
        onHold: allItems.filter((i) => i.bucket === 'On Hold').length,
        roundSelected: allItems.filter((i) => i.bucket === 'Round Selected').length,
        finalSelected: allItems.filter((i) => i.bucket === 'Final Selected').length,
        rejectedOrDropped: allItems.filter((i) => i.bucket === 'Rejected / Dropped').length,
        overdueCount: allItems.filter(
          (i) => !['Final Selected', 'Rejected / Dropped'].includes(i.bucket) && i.sla.level === 'overdue',
        ).length,
      };

      const search = String(req.query.search || '').trim().toLowerCase();
      const bucketFilter = String(req.query.bucket || 'All').trim();
      const roundType = String(req.query.roundType || 'All').trim();
      const clientId = String(req.query.clientId || 'All').trim();

      const filtered = allItems.filter((item) => {
        if (bucketFilter !== 'All' && item.bucket !== bucketFilter) return false;
        if (clientId !== 'All' && String(item.clientId) !== clientId) return false;
        if (roundType !== 'All' && item.latestRound?.roundType !== roundType) return false;
        if (search) {
          const hay = [
            item.candidateName,
            item.primaryPhone,
            item.email,
            item.clientName,
            item.profileName,
            item.ownerName,
            item.latestRound?.interviewerName,
            item.latestRound?.clientSpoc,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      res.json({ items: filtered, summary });
    } catch (error) {
      handleErr(res, error, 'Unable to load Client Interview Tracker.');
    }
  });

  // 4. Bulk Assign to Internal Interviews from Master Database
  app.post('/api/applications/bulk/assign-internal', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'internal_interviews', 'edit');
      const body = bulkIdsSchema.parse(req.body);
      const scope = permissions.internal_interviews.dataScope;

      const rows = await db
        .select()
        .from(applications)
        .where(inArray(applications.id, body.applicationIds));

      let succeeded = 0;
      let skipped = 0;
      const skippedReasons: string[] = [];

      for (const row of rows) {
        if (scope === 'own' && row.ownerUserId !== user.id) {
          skipped += 1;
          skippedReasons.push(`#${row.id}: owned by another recruiter`);
          continue;
        }
        if (row.sharedWithClient === 'Yes' || row.currentStage === 'Joined') {
          skipped += 1;
          skippedReasons.push(`#${row.id}: already progressed past internal stage`);
          continue;
        }
        const nextScreening = row.internalScreening === 'NA' ? 'Pending' : row.internalScreening;
        await syncApplicationStage({
          applicationId: row.id,
          nextAssignedToInternal: true,
          nextScreening,
        });
        await logActivity({
          entityType: 'application',
          entityId: row.id,
          action: 'assigned_internal',
          actorUserId: user.id,
          summary: `Assigned to Internal Interviews${body.shortlistedBy ? ` by ${body.shortlistedBy}` : ''}`,
        });
        succeeded += 1;
      }

      res.json({ succeeded, skipped, skippedReasons });
    } catch (error) {
      handleErr(res, error, 'Unable to bulk assign candidates.');
    }
  });

  // 5. Bulk Unassign from Internal Interviews back to Master Database
  app.post('/api/applications/bulk/unassign-internal', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'internal_interviews', 'edit');
      const body = bulkIdsSchema.parse(req.body);
      const scope = permissions.internal_interviews.dataScope;

      const rows = await db
        .select()
        .from(applications)
        .where(inArray(applications.id, body.applicationIds));

      let succeeded = 0;
      let skipped = 0;

      for (const row of rows) {
        if (scope === 'own' && row.ownerUserId !== user.id) {
          skipped += 1;
          continue;
        }
        if (row.sharedWithClient === 'Yes' || row.currentStage === 'Joined') {
          skipped += 1;
          continue;
        }
        await syncApplicationStage({
          applicationId: row.id,
          nextAssignedToInternal: false,
          nextScreening: 'NA',
        });
        await logActivity({
          entityType: 'application',
          entityId: row.id,
          action: 'unassigned_internal',
          actorUserId: user.id,
          summary: 'Unassigned from Internal Interviews back to Master Database',
        });
        succeeded += 1;
      }

      res.json({ succeeded, skipped });
    } catch (error) {
      handleErr(res, error, 'Unable to bulk unassign candidates.');
    }
  });

  // 6. Bulk Share Eligible Internal Candidates with Client
  app.post('/api/interviews/bulk/share-client', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'internal_interviews', 'edit');
      const body = bulkIdsSchema.parse(req.body);
      const scope = permissions.internal_interviews.dataScope;

      const rows = await db
        .select()
        .from(applications)
        .where(inArray(applications.id, body.applicationIds));

      let succeeded = 0;
      let skipped = 0;
      for (const row of rows) {
        if (scope === 'own' && row.ownerUserId !== user.id) {
          skipped += 1;
          continue;
        }
        if (row.sharedWithClient === 'Yes' || row.internalScreening !== 'Screen Select') {
          skipped += 1;
          continue;
        }
        await syncApplicationStage({
          applicationId: row.id,
          nextAssignedToInternal: true,
          nextShared: 'Yes',
          nextSharedDate: todayIso(),
          nextClientStage: row.clientStageStatus === 'NA' ? 'Shortlisting Pending' : row.clientStageStatus,
        });
        await logActivity({
          entityType: 'application',
          entityId: row.id,
          action: 'shared_with_client',
          actorUserId: user.id,
          summary: 'Bulk shared passed candidate with client (Client Interview Tracker)',
        });
        succeeded += 1;
      }

      res.json({ succeeded, skipped });
    } catch (error) {
      handleErr(res, error, 'Unable to bulk share with client.');
    }
  });

  // 7. Bulk Update Stage (Master DB / Client Tracker)
  app.post('/api/applications/bulk/stage', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      const body = bulkStageSchema.parse(req.body);
      const mod = body.clientStageStatus ? 'client_interviews' : 'candidates';
      assertPerm(permissions, mod, 'edit');
      const scope = permissions[mod].dataScope;

      const rows = await db
        .select()
        .from(applications)
        .where(inArray(applications.id, body.applicationIds));

      let succeeded = 0;
      let skipped = 0;
      for (const row of rows) {
        if (scope === 'own' && row.ownerUserId !== user.id) {
          skipped += 1;
          continue;
        }
        await syncApplicationStage({
          applicationId: row.id,
          ...(body.internalScreening ? { nextScreening: body.internalScreening } : {}),
          ...(body.clientStageStatus
            ? { nextShared: 'Yes', nextClientStage: body.clientStageStatus }
            : {}),
        });
        await logActivity({
          entityType: 'application',
          entityId: row.id,
          action: 'bulk_stage_updated',
          actorUserId: user.id,
          summary: `Bulk updated stage → ${body.clientStageStatus || body.internalScreening}`,
        });
        succeeded += 1;
      }
      res.json({ succeeded, skipped });
    } catch (error) {
      handleErr(res, error, 'Unable to bulk update stages.');
    }
  });

  // 8. Schedule or log a round (enforces Scorecard Gate for Pass / Hold / Reject)
  app.post('/api/interviews/schedule', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      const body = scheduleRoundSchema.parse(req.body);
      const isInternal = body.roundType === 'Internal';
      const mod = isInternal ? 'internal_interviews' : 'client_interviews';
      assertPerm(permissions, mod, 'edit');

      const [appRow] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, body.applicationId))
        .limit(1);
      if (!appRow) throw new HttpError(404, 'Candidate application not found.');
      if (permissions[mod].dataScope === 'own' && appRow.ownerUserId !== user.id) {
        throw new HttpError(403, 'You can only schedule interviews for your own candidates.');
      }

      const status = body.status ?? 'Scheduled';
      const ratingNum = parseSafeNumber(body.rating as string | number | null | undefined);

      // Scorecard gate
      validateScorecardGate({
        status,
        decision: body.decision,
        rating: ratingNum,
        feedback: body.feedback,
      });

      const existingCountRes = await db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(interviewRounds)
        .where(
          and(
            eq(interviewRounds.applicationId, body.applicationId),
            isInternal
              ? eq(interviewRounds.roundType, 'Internal')
              : sql`${interviewRounds.roundType} <> 'Internal'`,
          ),
        );
      const nextRoundNum = body.roundNumber ?? (existingCountRes[0]?.cnt ?? 0) + 1;
      const scorecardCompleted = SCORECARD_GATED_STATUSES.has(status);

      const [round] = await db
        .insert(interviewRounds)
        .values({
          applicationId: body.applicationId,
          roundType: body.roundType,
          roundNumber: nextRoundNum,
          scheduledAt: body.scheduledAt || null,
          interviewerName: body.interviewerName || null,
          panelEmail: body.panelEmail || null,
          clientSpoc: body.clientSpoc || null,
          shortlistedBy: body.shortlistedBy || user.fullName,
          meetingMode: body.meetingMode || 'Video Call',
          meetingLink: safeMeetingUrl(body.meetingLink),
          slotConfirmed: Boolean(body.slotConfirmed),
          attendanceStatus: body.attendanceStatus || 'Pending',
          status,
          decision: body.decision || null,
          scorecardCompleted,
          rating: ratingNum !== null ? String(Math.min(5, Math.max(0, ratingNum))) : null,
          techSkillsScore: body.techSkillsScore || null,
          commScore: body.commScore || null,
          holdReason: body.holdReason || null,
          rejectionReason: body.rejectionReason || null,
          feedback: body.feedback || null,
          nextAction: body.nextAction || null,
          createdByUserId: user.id,
        })
        .returning();

      let nextScreening = appRow.internalScreening;
      let nextShared = appRow.sharedWithClient;
      let nextClientStage = appRow.clientStageStatus;

      if (isInternal) {
        if (status === 'Scheduled' || status === 'Rescheduled' || status === 'Feedback Pending') {
          nextScreening = 'Scheduled';
        } else if (status === 'On Hold') {
          nextScreening = 'On Hold';
        } else if (status === 'Completed - Selected') {
          nextScreening = 'Screen Select';
        } else if (status === 'Completed - Rejected') {
          nextScreening = 'Screen Reject';
        } else if (status === 'No Show') {
          nextScreening = 'Pending';
        }
        if (body.shareWithClientAfter && status === 'Completed - Selected') {
          nextShared = 'Yes';
          if (nextClientStage === 'NA') nextClientStage = 'Shortlisting Pending';
        }
      } else {
        nextShared = 'Yes';
        if (body.moveToFinalSelectAfter) {
          nextClientStage = 'Final Select';
        } else if (status === 'Scheduled' || status === 'Rescheduled') {
          nextClientStage = 'Interview Scheduled';
        } else if (status === 'Feedback Pending') {
          nextClientStage = 'Interviewed - Feedback Pending';
        } else if (status === 'On Hold') {
          nextClientStage = 'On Hold';
        } else if (status === 'Completed - Rejected') {
          nextClientStage = body.roundType === 'L1' ? 'L1 Reject' : 'L2 Reject';
        } else if (status === 'Completed - Selected') {
          if (body.roundType === 'L1') nextClientStage = 'L1 Select';
          else if (body.roundType === 'L2') nextClientStage = 'L2 Select';
          else if (body.roundType === 'HR') nextClientStage = 'Final Select';
          else nextClientStage = 'L3 / Manager Select';
        }
      }

      await syncApplicationStage({
        applicationId: body.applicationId,
        nextScreening,
        nextAssignedToInternal: isInternal ? true : appRow.assignedToInternal,
        nextShared,
        nextClientStage,
      });

      await logActivity({
        entityType: 'application',
        entityId: body.applicationId,
        action: isInternal ? 'internal_interview_scheduled' : 'client_interview_scheduled',
        actorUserId: user.id,
        summary: `Logged ${body.roundType} round (${status}${body.decision ? ` · ${body.decision}` : ''})`,
      });

      res.status(201).json({ round: formatRound(round) });
    } catch (error) {
      handleErr(res, error, 'Unable to schedule interview round.');
    }
  });

  // 9. Update existing round (enforces Scorecard Gate)
  app.patch('/api/interviews/:roundId', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      const roundId = parseId(req.params.roundId);
      const [existing] = await db
        .select()
        .from(interviewRounds)
        .where(eq(interviewRounds.id, roundId))
        .limit(1);
      if (!existing) throw new HttpError(404, 'Interview round not found.');

      const body = updateRoundSchema.parse(req.body);
      const isInternal = (body.roundType ?? existing.roundType) === 'Internal';
      const mod = isInternal ? 'internal_interviews' : 'client_interviews';
      assertPerm(permissions, mod, 'edit');

      const [appRow] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, existing.applicationId))
        .limit(1);
      if (!appRow) throw new HttpError(404, 'Application not found.');
      if (permissions[mod].dataScope === 'own' && appRow.ownerUserId !== user.id) {
        throw new HttpError(403, 'You can only update interviews for your own candidates.');
      }

      const nextStatus = body.status ?? existing.status;
      const nextDecision = body.decision !== undefined ? body.decision : existing.decision;
      const ratingNum =
        body.rating !== undefined
          ? parseSafeNumber(body.rating as string | number | null | undefined)
          : toNumOrNull(existing.rating);
      const nextFeedback = body.feedback !== undefined ? body.feedback : existing.feedback;

      validateScorecardGate({
        status: nextStatus,
        decision: nextDecision,
        rating: ratingNum,
        feedback: nextFeedback,
      });

      const scorecardCompleted = SCORECARD_GATED_STATUSES.has(nextStatus)
        ? true
        : existing.scorecardCompleted;

      const [updated] = await db
        .update(interviewRounds)
        .set({
          roundType: body.roundType ?? existing.roundType,
          roundNumber: body.roundNumber ?? existing.roundNumber,
          scheduledAt: body.scheduledAt !== undefined ? body.scheduledAt || null : existing.scheduledAt,
          interviewerName:
            body.interviewerName !== undefined ? body.interviewerName || null : existing.interviewerName,
          panelEmail: body.panelEmail !== undefined ? body.panelEmail || null : existing.panelEmail,
          clientSpoc: body.clientSpoc !== undefined ? body.clientSpoc || null : existing.clientSpoc,
          shortlistedBy:
            body.shortlistedBy !== undefined ? body.shortlistedBy || null : existing.shortlistedBy,
          meetingMode: body.meetingMode !== undefined ? body.meetingMode || 'Video Call' : existing.meetingMode,
          meetingLink:
            body.meetingLink !== undefined ? safeMeetingUrl(body.meetingLink) : existing.meetingLink,
          slotConfirmed: body.slotConfirmed !== undefined ? body.slotConfirmed : existing.slotConfirmed,
          attendanceStatus: body.attendanceStatus ?? existing.attendanceStatus,
          status: nextStatus,
          decision: nextDecision || null,
          scorecardCompleted,
          rating: ratingNum !== null ? String(Math.min(5, Math.max(0, ratingNum))) : null,
          techSkillsScore:
            body.techSkillsScore !== undefined ? body.techSkillsScore || null : existing.techSkillsScore,
          commScore: body.commScore !== undefined ? body.commScore || null : existing.commScore,
          holdReason: body.holdReason !== undefined ? body.holdReason || null : existing.holdReason,
          rejectionReason:
            body.rejectionReason !== undefined ? body.rejectionReason || null : existing.rejectionReason,
          feedback: nextFeedback || null,
          nextAction: body.nextAction !== undefined ? body.nextAction || null : existing.nextAction,
          updatedAt: new Date(),
        })
        .where(eq(interviewRounds.id, roundId))
        .returning();

      let nextScreening = appRow.internalScreening;
      let nextShared = appRow.sharedWithClient;
      let nextClientStage = appRow.clientStageStatus;

      if (isInternal) {
        if (nextStatus === 'Completed - Selected') nextScreening = 'Screen Select';
        else if (nextStatus === 'On Hold') nextScreening = 'On Hold';
        else if (nextStatus === 'Completed - Rejected') nextScreening = 'Screen Reject';
        else if (nextStatus === 'Scheduled' || nextStatus === 'Rescheduled' || nextStatus === 'Feedback Pending') {
          nextScreening = 'Scheduled';
        }
        if (body.shareWithClientAfter && nextStatus === 'Completed - Selected') {
          nextShared = 'Yes';
          if (nextClientStage === 'NA') nextClientStage = 'Shortlisting Pending';
        }
      } else {
        nextShared = 'Yes';
        if (body.moveToFinalSelectAfter) {
          nextClientStage = 'Final Select';
        } else if (nextStatus === 'Scheduled' || nextStatus === 'Rescheduled') {
          nextClientStage = 'Interview Scheduled';
        } else if (nextStatus === 'Feedback Pending') {
          nextClientStage = 'Interviewed - Feedback Pending';
        } else if (nextStatus === 'On Hold') {
          nextClientStage = 'On Hold';
        } else if (nextStatus === 'Completed - Rejected') {
          nextClientStage = updated.roundType === 'L1' ? 'L1 Reject' : 'L2 Reject';
        } else if (nextStatus === 'Completed - Selected') {
          if (updated.roundType === 'L1') nextClientStage = 'L1 Select';
          else if (updated.roundType === 'L2') nextClientStage = 'L2 Select';
          else if (updated.roundType === 'HR') nextClientStage = 'Final Select';
          else nextClientStage = 'L3 / Manager Select';
        }
      }

      await syncApplicationStage({
        applicationId: existing.applicationId,
        nextScreening,
        nextShared,
        nextClientStage,
      });

      await logActivity({
        entityType: 'application',
        entityId: existing.applicationId,
        action: 'interview_updated',
        actorUserId: user.id,
        summary: `Updated ${updated.roundType} → ${updated.status}${updated.decision ? ` (${updated.decision})` : ''}${body.shareWithClientAfter ? ' & shared with client' : ''}`,
      });

      res.json({ round: formatRound(updated) });
    } catch (error) {
      handleErr(res, error, 'Unable to update interview round.');
    }
  });

  // 10. Single-row handoffs & inline status transitions
  app.post(
    '/api/interviews/applications/:applicationId/handoff',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const { user, permissions } = await getAuthCtx(req);
        const applicationId = parseId(req.params.applicationId);
        const body = handoffSchema.parse(req.body);

        const mod =
          body.action === 'move_to_internal' ||
          body.action === 'unassign_internal' ||
          body.action === 'share_with_client'
            ? 'internal_interviews'
            : 'client_interviews';
        assertPerm(permissions, mod, 'edit');

        const [appRow] = await db
          .select()
          .from(applications)
          .where(eq(applications.id, applicationId))
          .limit(1);
        if (!appRow) throw new HttpError(404, 'Candidate application not found.');
        if (permissions[mod].dataScope === 'own' && appRow.ownerUserId !== user.id) {
          throw new HttpError(403, 'Not authorized for this candidate.');
        }

        if (body.action === 'move_to_internal') {
          const hasSlot = Boolean(body.scheduledAt);
          await syncApplicationStage({
            applicationId,
            nextAssignedToInternal: true,
            nextScreening: hasSlot ? 'Scheduled' : appRow.internalScreening === 'NA' ? 'Pending' : appRow.internalScreening,
          });
          if (hasSlot || body.interviewerName) {
            await db.insert(interviewRounds).values({
              applicationId,
              roundType: 'Internal',
              roundNumber: 1,
              scheduledAt: body.scheduledAt || null,
              interviewerName: body.interviewerName || null,
              shortlistedBy: body.shortlistedBy || user.fullName,
              meetingMode: body.meetingMode || 'Video Call',
              meetingLink: safeMeetingUrl(body.meetingLink),
              slotConfirmed: hasSlot,
              status: 'Scheduled',
              createdByUserId: user.id,
            });
          }
          await logActivity({
            entityType: 'application',
            entityId: applicationId,
            action: 'assigned_internal',
            actorUserId: user.id,
            summary: `Assigned candidate to Internal Interview Tracker${body.shortlistedBy ? ` (${body.shortlistedBy})` : ''}`,
          });
        } else if (body.action === 'unassign_internal') {
          if (appRow.sharedWithClient === 'Yes' || appRow.currentStage === 'Joined') {
            throw new HttpError(
              400,
              'Cannot unassign from Internal Interviews after candidate is shared with client or joined.',
            );
          }
          await syncApplicationStage({
            applicationId,
            nextAssignedToInternal: false,
            nextScreening: 'NA',
          });
          await logActivity({
            entityType: 'application',
            entityId: applicationId,
            action: 'unassigned_internal',
            actorUserId: user.id,
            summary: 'Unassigned from Internal Interviews back to Master Database',
          });
        } else if (body.action === 'share_with_client') {
          await syncApplicationStage({
            applicationId,
            nextAssignedToInternal: true,
            nextScreening:
              appRow.internalScreening === 'NA' || appRow.internalScreening === 'Pending'
                ? 'Screen Select'
                : appRow.internalScreening,
            nextShared: 'Yes',
            nextSharedDate: todayIso(),
            nextClientStage:
              appRow.clientStageStatus === 'NA' ? 'Shortlisting Pending' : appRow.clientStageStatus,
          });
          await logActivity({
            entityType: 'application',
            entityId: applicationId,
            action: 'shared_with_client',
            actorUserId: user.id,
            summary: 'Shared eligible candidate with client (Client Interview Tracker)',
          });
        } else if (body.action === 'shortlist_client') {
          const hasSlot = Boolean(body.scheduledAt);
          await syncApplicationStage({
            applicationId,
            nextShared: 'Yes',
            nextClientStage: hasSlot ? 'Interview Scheduled' : 'To be Interviewed',
          });
          if (hasSlot || body.interviewerName || body.clientSpoc) {
            await db.insert(interviewRounds).values({
              applicationId,
              roundType: body.roundType || 'L1',
              roundNumber: 1,
              scheduledAt: body.scheduledAt || null,
              interviewerName: body.interviewerName || null,
              clientSpoc: body.clientSpoc || null,
              meetingMode: body.meetingMode || 'Video Call',
              meetingLink: safeMeetingUrl(body.meetingLink),
              slotConfirmed: hasSlot,
              status: 'Scheduled',
              createdByUserId: user.id,
            });
          }
          await logActivity({
            entityType: 'application',
            entityId: applicationId,
            action: 'client_shortlisted',
            actorUserId: user.id,
            summary: hasSlot
              ? `Client shortlisted & scheduled ${body.roundType || 'L1'} interview`
              : 'Client shortlisted — awaiting interview slot timing',
          });
        } else if (body.action === 'client_stage_update' && body.clientStageStatus) {
          await syncApplicationStage({
            applicationId,
            nextShared: 'Yes',
            nextClientStage: body.clientStageStatus,
          });
          await logActivity({
            entityType: 'application',
            entityId: applicationId,
            action: 'client_stage_updated',
            actorUserId: user.id,
            summary: `Updated client stage → ${body.clientStageStatus}`,
          });
        } else if (body.action === 'mark_final_select') {
          await syncApplicationStage({
            applicationId,
            nextShared: 'Yes',
            nextClientStage: 'Final Select',
          });
          await logActivity({
            entityType: 'application',
            entityId: applicationId,
            action: 'client_final_select',
            actorUserId: user.id,
            summary: 'Marked Final Select — ready in Offers & DOJ queue',
          });
        } else if (body.action === 'mark_rejected') {
          const isClient = appRow.sharedWithClient === 'Yes';
          await syncApplicationStage({
            applicationId,
            nextScreening: isClient ? appRow.internalScreening : 'Screen Reject',
            nextClientStage: isClient ? 'Backout/Dropped' : appRow.clientStageStatus,
          });
          await logActivity({
            entityType: 'application',
            entityId: applicationId,
            action: 'interview_rejected',
            actorUserId: user.id,
            summary: `Marked rejected/dropped${body.reason ? `: ${body.reason}` : ''}`,
          });
        }

        res.json({ ok: true });
      } catch (error) {
        handleErr(res, error, 'Unable to perform interview handoff.');
      }
    },
  );

  // 11. CSV Exports
  app.get('/api/interviews/internal/export', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'internal_interviews', 'export');
      const { rows, roundsByApp } = await fetchTrackerBaseRows(
        permissions.internal_interviews.dataScope,
        user.id,
      );
      const items = buildInternalItems(rows, roundsByApp);

      const header = [
        'Candidate Name',
        'Phone',
        'Email',
        'Client',
        'Role',
        'Recruiter',
        'Total Exp (Yrs)',
        'ECTC (LPA)',
        'Tab',
        'Status',
        'SLA Aging',
        'Decision',
        'Rating (/5)',
        'Tech Score',
        'Comm Score',
        'Interviewer',
        'Slot',
        'Feedback',
        'Shared With Client',
      ];
      const csvRows = items.map((i) =>
        [
          i.candidateName,
          i.primaryPhone,
          i.email ?? '',
          i.clientName,
          i.profileName,
          i.ownerName,
          i.totalExpYears ?? '',
          i.expectedCtc ?? '',
          i.tab,
          i.bucket,
          i.sla.label,
          i.latestRound?.decision ?? '',
          i.latestRound?.rating ?? '',
          i.latestRound?.techSkillsScore ?? '',
          i.latestRound?.commScore ?? '',
          i.latestRound?.interviewerName ?? '',
          i.latestRound?.scheduledAt ?? '',
          i.latestRound?.feedback ?? '',
          i.sharedWithClient,
        ]
          .map(csvEscape)
          .join(','),
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="recova_hr_internal_interviews.csv"');
      res.send([header.join(','), ...csvRows].join('\n'));
    } catch (error) {
      handleErr(res, error, 'Unable to export Internal Interview Tracker.');
    }
  });

  app.get('/api/interviews/client/export', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { user, permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'client_interviews', 'export');
      const { rows, roundsByApp } = await fetchTrackerBaseRows(
        permissions.client_interviews.dataScope,
        user.id,
      );
      const items = buildClientItems(rows, roundsByApp);

      const header = [
        'Candidate Name',
        'Phone',
        'Email',
        'Client',
        'Role',
        'Recruiter',
        'Total Exp (Yrs)',
        'ECTC (LPA)',
        'Shared Date',
        'Client Stage',
        'SLA Aging',
        'Current Round',
        'Rounds Count',
        'Client SPOC',
        'Panel Name',
        'Slot',
        'Decision',
        'Rating (/5)',
        'Feedback',
        'Offer Status',
      ];
      const csvRows = items.map((i) =>
        [
          i.candidateName,
          i.primaryPhone,
          i.email ?? '',
          i.clientName,
          i.profileName,
          i.ownerName,
          i.totalExpYears ?? '',
          i.expectedCtc ?? '',
          i.sharedWithClientDate ?? '',
          i.clientStageStatus,
          i.sla.label,
          i.latestRound?.roundType ?? '',
          i.roundsCount,
          i.latestRound?.clientSpoc ?? '',
          i.latestRound?.interviewerName ?? '',
          i.latestRound?.scheduledAt ?? '',
          i.latestRound?.decision ?? '',
          i.latestRound?.rating ?? '',
          i.latestRound?.feedback ?? '',
          i.offerStatus ?? '',
        ]
          .map(csvEscape)
          .join(','),
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="recova_hr_client_interviews.csv"');
      res.send([header.join(','), ...csvRows].join('\n'));
    } catch (error) {
      handleErr(res, error, 'Unable to export Client Interview Tracker.');
    }
  });
}

// Idempotent helper to populate rich sample interview rounds if table is empty
export async function seedInterviewRoundsIfNeeded(actorUserId: number): Promise<void> {
  try {
    const cntRes = await db.select({ cnt: sql<number>`count(*)::int` }).from(interviewRounds);
    if ((cntRes[0]?.cnt ?? 0) > 0) return;

    const appRows = await db
      .select({
        id: applications.id,
        internalScreening: applications.internalScreening,
        sharedWithClient: applications.sharedWithClient,
        clientStageStatus: applications.clientStageStatus,
      })
      .from(applications)
      .orderBy(desc(applications.id))
      .limit(20);

    const inserts: Array<typeof interviewRounds.$inferInsert> = [];
    for (const a of appRows) {
      if (['Scheduled', 'Screen Select', 'Screen Reject'].includes(a.internalScreening)) {
        inserts.push({
          applicationId: a.id,
          roundType: 'Internal',
          roundNumber: 1,
          scheduledAt: a.internalScreening === 'Scheduled' ? '2026-12-31 11:30' : '2026-12-26 15:00',
          interviewerName: 'Pankaj Dhankhar',
          shortlistedBy: 'Team Lead',
          meetingMode: 'Google Meet',
          slotConfirmed: true,
          attendanceStatus: a.internalScreening === 'Scheduled' ? 'Pending' : 'Joined',
          status:
            a.internalScreening === 'Screen Select'
              ? 'Completed - Selected'
              : a.internalScreening === 'Screen Reject'
                ? 'Completed - Rejected'
                : 'Scheduled',
          decision:
            a.internalScreening === 'Screen Select'
              ? 'Yes'
              : a.internalScreening === 'Screen Reject'
                ? 'No'
                : null,
          scorecardCompleted: a.internalScreening !== 'Scheduled',
          rating: a.internalScreening === 'Screen Select' ? '4.2' : a.internalScreening === 'Screen Reject' ? '2.4' : null,
          techSkillsScore: a.internalScreening === 'Screen Select' ? 'Strong' : a.internalScreening === 'Screen Reject' ? 'Weak' : null,
          commScore: a.internalScreening === 'Screen Select' ? 'Good' : null,
          feedback:
            a.internalScreening === 'Screen Select'
              ? 'Solid hands-on experience and clear communication. Recommended to share with client.'
              : a.internalScreening === 'Screen Reject'
                ? 'Core fundamentals below role expectation.'
                : 'Slot confirmed with candidate and internal panel.',
          nextAction: a.internalScreening === 'Screen Select' ? 'Share with Client' : null,
          createdByUserId: actorUserId,
        });
      }
      if (
        ['Interview Scheduled', 'Interviewed - Feedback Pending', 'L1 Select', 'L2 Select', 'Final Select'].includes(
          a.clientStageStatus,
        )
      ) {
        inserts.push({
          applicationId: a.id,
          roundType: a.clientStageStatus === 'L2 Select' || a.clientStageStatus === 'Final Select' ? 'L2' : 'L1',
          roundNumber: a.clientStageStatus === 'L2 Select' || a.clientStageStatus === 'Final Select' ? 2 : 1,
          scheduledAt: a.clientStageStatus === 'Interview Scheduled' ? '2027-01-02 15:30' : '2026-12-27 16:00',
          interviewerName: 'Hiring Panel',
          clientSpoc: 'Client Talent Team',
          meetingMode: 'MS Teams',
          slotConfirmed: true,
          attendanceStatus: a.clientStageStatus === 'Interview Scheduled' ? 'Pending' : 'Joined',
          status:
            a.clientStageStatus === 'Interview Scheduled'
              ? 'Scheduled'
              : a.clientStageStatus === 'Interviewed - Feedback Pending'
                ? 'Feedback Pending'
                : 'Completed - Selected',
          decision: a.clientStageStatus.includes('Select') ? 'Strong Yes' : null,
          scorecardCompleted: a.clientStageStatus.includes('Select'),
          rating: a.clientStageStatus.includes('Select') ? '4.5' : null,
          feedback:
            a.clientStageStatus === 'Final Select'
              ? 'Client confirmed final selection. Proceed to offer release.'
              : a.clientStageStatus === 'L1 Select'
                ? 'Cleared L1 technical discussion. Schedule L2 round.'
                : null,
          nextAction:
            a.clientStageStatus === 'Final Select'
              ? 'Release Offer'
              : a.clientStageStatus === 'L1 Select'
                ? 'Schedule L2'
                : null,
          createdByUserId: actorUserId,
        });
      }
    }

    if (inserts.length > 0) {
      await db.insert(interviewRounds).values(inserts);
    }
  } catch (err) {
    console.error('Interview seed skipped:', err);
  }
}
