import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { desc, eq, inArray, and, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  activityLogs,
  applications,
  candidateSkills,
  candidates,
  clients,
  employees,
  exits,
  interviewRounds,
  offers,
  openings,
  userPermissions,
  users,
} from './src/db/schema.ts';
import {
  checkDuplicates,
  generateEmployeeCode,
  getOrCreateUser,
  HttpError,
  logActivity,
  seedSampleDataIfNeeded,
} from './src/db/service.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getUserEffectivePermissions, seedCommercialDataIfNeeded } from './src/db/rbac-service.ts';
import { registerAdminAndCommercialRoutes, assertPerm } from './src/routes/admin-commercial.ts';
import { registerInterviewRoutes, seedInterviewRoundsIfNeeded } from './src/routes/interviews.ts';
import { registerResumeParserRoute } from './src/routes/resume-parser.ts';
import { registerBulkImportRoutes } from './src/routes/bulk-import.ts';
import {
  computeSlaStatus,
  csvEscape,
  deriveCanonicalStage,
  isActiveOpeningStatus,
  normalizeEmail,
  normalizePhone,
  OPENING_STATUS_OPTIONS,
  parseSafeDate,
  parseSafeNumber,
  sanitizeSkillTypo,
  todayIso,
} from './src/shared/ats.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

// Helper to resolve DB user from verified Firebase Auth request
async function resolveCurrentUser(req: AuthRequest) {
  const tokenUser = req.user;
  if (!tokenUser) throw new HttpError(401, 'Unauthorized');
  const user = await getOrCreateUser(
    tokenUser.uid,
    tokenUser.email ?? '',
    typeof tokenUser.name === 'string' ? tokenUser.name : undefined,
  );
  if (!user.isActive) {
    throw new HttpError(403, 'Your account has been deactivated by an administrator.');
  }
  return user;
}

function handleRouteError(res: Response, error: unknown, fallback = 'Request failed.') {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: error.issues[0]?.message || 'Invalid input provided.',
    });
    return;
  }
  console.error('API route error:', error);
  res.status(500).json({ error: fallback });
}

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function toDecStr(val: unknown): string | null {
  const n = parseSafeNumber(val as string | number | null | undefined);
  return n === null ? null : String(n);
}

function parsePositiveId(raw: string | string[]): number {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n) || n <= 0) {
    throw new HttpError(400, 'Invalid record ID.');
  }
  return n;
}

// Health check (no DB probe, no secrets)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// 1. Current user profile, effective RBAC permissions & one-time safe seeds
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await resolveCurrentUser(req);
    await seedSampleDataIfNeeded(user.id);
    await seedCommercialDataIfNeeded(user.id);
    await seedInterviewRoundsIfNeeded(user.id);
    const permissions = await getUserEffectivePermissions(user.id, user.role);
    res.json({ user: { ...user, permissions } });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load user profile.');
  }
});

// Mount Admin Panel, Commercial Data, Interview Tracker & Resume Parser routes
registerAdminAndCommercialRoutes(app);
registerInterviewRoutes(app);
registerResumeParserRoute(app);
registerBulkImportRoutes(app);

// 2. Team directory & admin role management
app.get('/api/team', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    const allUsers = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(users.fullName);

    res.json({
      team: allUsers,
      isAdmin: perms.admin.canView && perms.admin.canEdit,
    });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load team members.');
  }
});

const roleSchema = z.object({
  role: z.enum(['admin', 'recruiter']),
});

app.patch('/api/team/:id/role', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'admin', 'edit');

    const targetId = parsePositiveId(req.params.id);
    const body = roleSchema.parse(req.body);

    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) throw new HttpError(404, 'Team member not found.');

    if (target.id === currentUser.id && body.role !== 'admin') {
      throw new HttpError(400, 'You cannot remove your own Admin Panel access.');
    }

    if (target.role === 'admin' && body.role !== 'admin') {
      const allAdmins = await db
        .select({ id: users.id, isActive: users.isActive })
        .from(users)
        .where(eq(users.role, 'admin'));
      if (allAdmins.filter((a) => a.id !== target.id && a.isActive).length === 0) {
        throw new HttpError(400, 'At least one active Admin account must remain in the system.');
      }
    }

    const [updated] = await db
      .update(users)
      .set({ role: body.role, updatedAt: new Date() })
      .where(eq(users.id, targetId))
      .returning();

    // Reset stale module overrides when switching preset via quick toggle
    await db.delete(userPermissions).where(eq(userPermissions.userId, targetId));

    await logActivity({
      entityType: 'rbac',
      entityId: targetId,
      action: 'access_updated',
      actorUserId: currentUser.id,
      summary: `Updated role for ${target.fullName} to ${body.role} (overrides cleared)`,
    });

    res.json({ user: updated });
  } catch (error) {
    handleRouteError(res, error, 'Unable to update role.');
  }
});

// 3. Dashboard metrics (strictly role/dataScope-scoped with Day-1 & MoM analytics)
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'dashboard', 'view');
    const isAllScope = perms.dashboard.dataScope === 'all';

    const appRows = await db
      .select({
        id: applications.id,
        openingId: applications.openingId,
        ownerUserId: applications.ownerUserId,
        ownerName: users.fullName,
        clientId: clients.id,
        clientName: clients.name,
        profileName: openings.profileName,
        resumeSource: candidates.resumeSource,
        internalScreening: applications.internalScreening,
        sharedWithClient: applications.sharedWithClient,
        sharedWithClientDate: applications.sharedWithClientDate,
        clientStageStatus: applications.clientStageStatus,
        currentStage: applications.currentStage,
        stageEnteredAt: applications.stageEnteredAt,
        sourcedDate: applications.sourcedDate,
        createdAt: applications.createdAt,
        candidateName: candidates.fullName,
        offerStatus: offers.acceptanceStatus,
        offerReleasedDate: offers.offerReleasedDate,
        expectedDoj: offers.expectedDoj,
        actualDoj: offers.actualDoj,
        offerUpdatedAt: offers.updatedAt,
      })
      .from(applications)
      .innerJoin(candidates, eq(applications.candidateId, candidates.id))
      .innerJoin(openings, eq(applications.openingId, openings.id))
      .innerJoin(clients, eq(openings.clientId, clients.id))
      .innerJoin(users, eq(applications.ownerUserId, users.id))
      .leftJoin(offers, eq(offers.applicationId, applications.id))
      .where(isAllScope ? undefined : eq(applications.ownerUserId, currentUser.id));

    const openOpenings = await db
      .select({
        id: openings.id,
        status: openings.status,
      })
      .from(openings);

    const empRows = await db
      .select({
        id: employees.id,
        applicationId: employees.applicationId,
        doj: employees.doj,
        status: employees.status,
        recruiterUserId: employees.recruiterUserId,
      })
      .from(employees)
      .where(isAllScope ? undefined : eq(employees.recruiterUserId, currentUser.id));

    const roundRows = await db
      .select({
        id: interviewRounds.id,
        applicationId: interviewRounds.applicationId,
        roundType: interviewRounds.roundType,
        status: interviewRounds.status,
        scheduledAt: interviewRounds.scheduledAt,
        createdAt: interviewRounds.createdAt,
      })
      .from(interviewRounds)
      .innerJoin(applications, eq(interviewRounds.applicationId, applications.id))
      .where(isAllScope ? undefined : eq(applications.ownerUserId, currentUser.id));

    const recentLogs = await db
      .select({
        id: activityLogs.id,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        action: activityLogs.action,
        summary: activityLogs.summary,
        actorName: users.fullName,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .leftJoin(users, eq(activityLogs.actorUserId, users.id))
      .where(isAllScope ? undefined : eq(activityLogs.actorUserId, currentUser.id))
      .orderBy(desc(activityLogs.createdAt))
      .limit(10);

    const toDateKey = (raw: string | Date | null | undefined): string | null => {
      if (!raw) return null;
      if (raw instanceof Date) {
        if (Number.isNaN(raw.getTime())) return null;
        return raw.toISOString().slice(0, 10);
      }
      const s = String(raw).trim();
      const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
      if (match) return match[1];
      const parsed = new Date(s);
      return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
    };

    const toMonthKey = (dateKey: string | null): string | null =>
      dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey.slice(0, 7) : null;

    const formatMonthLabel = (monthKey: string): string => {
      const [y, m] = monthKey.split('-').map(Number);
      const d = new Date(Date.UTC(y, (m || 1) - 1, 1));
      return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    };

    const diffDaysBetween = (startKey: string | null, endKey: string | null): number | null => {
      if (!startKey || !endKey) return null;
      const a = new Date(`${startKey}T00:00:00Z`).getTime();
      const b = new Date(`${endKey}T00:00:00Z`).getTime();
      if (Number.isNaN(a) || Number.isNaN(b) || b < a) return null;
      return Math.round((b - a) / 86400000);
    };

    const pct = (num: number, den: number): number =>
      den > 0 ? Number(((num / den) * 100).toFixed(1)) : 0;

    const stageCounts: Record<string, number> = {};
    const clientCounts: Record<string, number> = {};
    const sourceMap = new Map<
      string,
      { source: string; sourced: number; clientShared: number; offers: number; joined: number }
    >();
    const recruiterMap = new Map<
      string,
      { recruiter: string; total: number; clientShared: number; offers: number; joined: number }
    >();

    const workedOpenOpeningIds = new Set<number>();
    const openOpeningSet = new Set(
      openOpenings.filter((o) => isActiveOpeningStatus(o.status)).map((o) => o.id),
    );

    const activeDaySet = new Set<string>();
    const appSourcedMap = new Map<number, string>();
    const daysToShareArr: number[] = [];
    const daysToOfferArr: number[] = [];

    let internalClearedCount = 0;
    let clientSharedCount = 0;
    let offersCount = 0;
    let joinedAllTime = 0;
    let rejectedCount = 0;
    let overdueSlaCount = 0;

    const empDojByApp = new Map<number, string>();
    for (const e of empRows) {
      const dk = toDateKey(e.doj);
      if (dk) empDojByApp.set(e.applicationId, dk);
    }

    const CLIENT_PROGRESSED_STAGES = new Set([
      'Shared with Client',
      'Client Interview',
      'Selected',
      'Offer Stage',
      'Joined',
    ]);

    const monthlyBuckets = new Map<
      string,
      {
        sourced: number;
        internalPassed: number;
        clientShared: number;
        interviews: number;
        offers: number;
        joined: number;
        rejected: number;
      }
    >();

    const ensureMonth = (mk: string | null) => {
      if (!mk) return null;
      let b = monthlyBuckets.get(mk);
      if (!b) {
        b = {
          sourced: 0,
          internalPassed: 0,
          clientShared: 0,
          interviews: 0,
          offers: 0,
          joined: 0,
          rejected: 0,
        };
        monthlyBuckets.set(mk, b);
      }
      return b;
    };

    let earliestActivityDate: string | null = null;
    const trackEarliest = (dk: string | null) => {
      if (!dk) return;
      if (!earliestActivityDate || dk < earliestActivityDate) {
        earliestActivityDate = dk;
      }
    };

    for (const r of appRows) {
      stageCounts[r.currentStage] = (stageCounts[r.currentStage] ?? 0) + 1;
      clientCounts[r.clientName] = (clientCounts[r.clientName] ?? 0) + 1;

      if (openOpeningSet.has(r.openingId)) {
        workedOpenOpeningIds.add(r.openingId);
      }

      const srcKey = (r.resumeSource || 'Other').trim() || 'Other';
      const srcStat = sourceMap.get(srcKey) ?? {
        source: srcKey,
        sourced: 0,
        clientShared: 0,
        offers: 0,
        joined: 0,
      };
      srcStat.sourced += 1;

      const isClientShared =
        r.sharedWithClient === 'Yes' || CLIENT_PROGRESSED_STAGES.has(r.currentStage);
      const isInternalCleared =
        r.internalScreening === 'Screen Select' || isClientShared;
      const isOffer =
        Boolean(r.offerStatus && !['Declined', 'Backed Out'].includes(r.offerStatus)) ||
        r.currentStage === 'Offer Stage' ||
        r.currentStage === 'Joined';
      const isJoined = r.currentStage === 'Joined' || empDojByApp.has(r.id);
      const isRejected = r.currentStage === 'Rejected / Dropped';

      if (isInternalCleared) internalClearedCount += 1;
      if (isClientShared) {
        clientSharedCount += 1;
        srcStat.clientShared += 1;
      }
      if (isOffer) {
        offersCount += 1;
        srcStat.offers += 1;
      }
      if (isJoined) {
        joinedAllTime += 1;
        srcStat.joined += 1;
      }
      if (isRejected) rejectedCount += 1;
      sourceMap.set(srcKey, srcStat);

      const sla = computeSlaStatus({
        currentStage: r.currentStage,
        internalScreening: r.internalScreening,
        clientStageStatus: r.clientStageStatus,
        sharedWithClient: r.sharedWithClient,
        stageEnteredAt: r.stageEnteredAt,
        sourcedDate: r.sourcedDate,
      });
      if (sla.level === 'overdue') overdueSlaCount += 1;

      const sourcedDk = toDateKey(r.sourcedDate) || toDateKey(r.createdAt);
      if (sourcedDk) {
        activeDaySet.add(sourcedDk);
        appSourcedMap.set(r.id, sourcedDk);
        trackEarliest(sourcedDk);
        const mb = ensureMonth(toMonthKey(sourcedDk));
        if (mb) mb.sourced += 1;
      }

      if (isInternalCleared) {
        const refDk = toDateKey(r.sharedWithClientDate) || toDateKey(r.stageEnteredAt) || sourcedDk;
        const mb = ensureMonth(toMonthKey(refDk));
        if (mb) mb.internalPassed += 1;
      }

      if (isClientShared) {
        const shareDk = toDateKey(r.sharedWithClientDate) || toDateKey(r.stageEnteredAt) || sourcedDk;
        const mb = ensureMonth(toMonthKey(shareDk));
        if (mb) mb.clientShared += 1;
        const dShare = diffDaysBetween(sourcedDk, toDateKey(r.sharedWithClientDate));
        if (dShare !== null) daysToShareArr.push(dShare);
      }

      if (isOffer) {
        const offerDk =
          toDateKey(r.offerReleasedDate) || toDateKey(r.offerUpdatedAt) || sourcedDk;
        const mb = ensureMonth(toMonthKey(offerDk));
        if (mb) mb.offers += 1;
        const dOffer = diffDaysBetween(sourcedDk, toDateKey(r.offerReleasedDate));
        if (dOffer !== null) daysToOfferArr.push(dOffer);
      }

      if (isJoined) {
        const joinDk = empDojByApp.get(r.id) || toDateKey(r.actualDoj) || toDateKey(r.expectedDoj) || sourcedDk;
        const mb = ensureMonth(toMonthKey(joinDk));
        if (mb) mb.joined += 1;
      }

      if (isRejected) {
        const rejDk = toDateKey(r.stageEnteredAt) || sourcedDk;
        const mb = ensureMonth(toMonthKey(rejDk));
        if (mb) mb.rejected += 1;
      }

      if (isAllScope) {
        const rec = recruiterMap.get(r.ownerName) ?? {
          recruiter: r.ownerName,
          total: 0,
          clientShared: 0,
          offers: 0,
          joined: 0,
        };
        rec.total += 1;
        if (isClientShared) rec.clientShared += 1;
        if (isOffer) rec.offers += 1;
        if (isJoined) rec.joined += 1;
        recruiterMap.set(r.ownerName, rec);
      }
    }

    let clientInterviewsConducted = 0;
    for (const rd of roundRows) {
      const rDk = toDateKey(rd.scheduledAt) || toDateKey(rd.createdAt);
      if (rDk) {
        activeDaySet.add(rDk);
        trackEarliest(rDk);
      }
      if (rd.roundType !== 'Internal') {
        clientInterviewsConducted += 1;
      }
      const mb = ensureMonth(toMonthKey(rDk));
      if (mb) mb.interviews += 1;
    }

    const sortedActiveDays = [...activeDaySet].sort();
    const earliestDate: string | null = sortedActiveDays[0] ?? null;
    const userCreatedDk = toDateKey(currentUser.createdAt) || todayIso();
    const day1Date =
      earliestDate && earliestDate < userCreatedDk
        ? earliestDate
        : isAllScope && earliestDate
          ? earliestDate
          : userCreatedDk;
    const todayKey = todayIso();
    const tenureDays = Math.max(1, (diffDaysBetween(day1Date, todayKey) ?? 0) + 1);
    const tenureWeeks = Math.max(1, tenureDays / 7);

    // Build continuous month-by-month series from Day 1 month (capped to last 24 months) through current month
    const currentMonthKey = todayKey.slice(0, 7);
    const day1MonthKey = (day1Date || currentMonthKey).slice(0, 7);
    const monthKeys: string[] = [];
    {
      const [sy, sm] = day1MonthKey.split('-').map(Number);
      const [ey, em] = currentMonthKey.split('-').map(Number);
      let curY = sy || ey;
      let curM = sm || em;
      while (curY < ey || (curY === ey && curM <= em)) {
        monthKeys.push(`${curY}-${String(curM).padStart(2, '0')}`);
        curM += 1;
        if (curM > 12) {
          curM = 1;
          curY += 1;
        }
      }
    }
    const visibleMonthKeys = monthKeys.length > 24 ? monthKeys.slice(-24) : monthKeys;

    const monthlyPerformance = visibleMonthKeys.map((mk, idx) => {
      const cur = monthlyBuckets.get(mk) ?? {
        sourced: 0,
        internalPassed: 0,
        clientShared: 0,
        interviews: 0,
        offers: 0,
        joined: 0,
        rejected: 0,
      };
      const prevKey = idx > 0 ? visibleMonthKeys[idx - 1] : null;
      const prevSourced = prevKey ? (monthlyBuckets.get(prevKey)?.sourced ?? 0) : null;
      const momSourcedDeltaPct =
        prevSourced === null
          ? null
          : prevSourced === 0
            ? cur.sourced > 0
              ? 100
              : 0
            : Number((((cur.sourced - prevSourced) / prevSourced) * 100).toFixed(1));

      return {
        month: mk,
        label: formatMonthLabel(mk),
        sourced: cur.sourced,
        internalPassed: cur.internalPassed,
        clientShared: cur.clientShared,
        interviews: cur.interviews,
        offers: cur.offers,
        joined: cur.joined,
        rejected: cur.rejected,
        momSourcedDeltaPct,
        momConversionPct: pct(cur.clientShared, cur.sourced),
      };
    });

    const bestMonthRaw = monthlyPerformance.reduce<(typeof monthlyPerformance)[number] | null>(
      (best, m) => {
        if (m.sourced === 0 && m.joined === 0) return best;
        if (!best) return m;
        if (m.joined !== best.joined) return m.joined > best.joined ? m : best;
        return m.sourced > best.sourced ? m : best;
      },
      null,
    );

    const currentMonthPoint =
      monthlyPerformance[monthlyPerformance.length - 1] ?? {
        month: currentMonthKey,
        label: formatMonthLabel(currentMonthKey),
        sourced: 0,
        internalPassed: 0,
        clientShared: 0,
        interviews: 0,
        offers: 0,
        joined: 0,
        rejected: 0,
        momSourcedDeltaPct: null,
        momConversionPct: 0,
      };
    const previousMonthPoint =
      monthlyPerformance.length >= 2
        ? monthlyPerformance[monthlyPerformance.length - 2]
        : null;

    const avgOf = (nums: number[]): number | null =>
      nums.length > 0
        ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1))
        : null;

    const upcomingDojs = appRows
      .filter((r) => r.expectedDoj && r.currentStage === 'Offer Stage')
      .sort((a, b) => (a.expectedDoj || '').localeCompare(b.expectedDoj || ''))
      .slice(0, 6);

    const sourceEffectiveness = [...sourceMap.values()]
      .map((s) => ({
        ...s,
        conversionPct: pct(s.clientShared, s.sourced),
      }))
      .sort((a, b) => b.sourced - a.sourced);

    res.json({
      role: currentUser.role,
      dataScope: isAllScope ? 'all' : 'own',
      profileName: currentUser.fullName,
      memberSince: day1Date,
      firstActivityDate: earliestActivityDate,
      tenureDays,
      activeDaysCount: activeDaySet.size,
      bestMonth: bestMonthRaw
        ? {
            month: bestMonthRaw.month,
            label: bestMonthRaw.label,
            sourced: bestMonthRaw.sourced,
            joined: bestMonthRaw.joined,
          }
        : null,
      totals: {
        totalCandidates: appRows.length,
        activeOpenings: isAllScope
          ? openOpenings.filter((o) => isActiveOpeningStatus(o.status)).length
          : workedOpenOpeningIds.size,
        inClientRounds:
          (stageCounts['Shared with Client'] ?? 0) + (stageCounts['Client Interview'] ?? 0),
        pendingOffers: stageCounts['Offer Stage'] ?? 0,
        joinedCount: empRows.filter((e) => e.status === 'Active' || e.status === 'Serving Notice')
          .length,
        exitedCount: empRows.filter((e) => e.status === 'Exited').length,
        servingNoticeCount: empRows.filter((e) => e.status === 'Serving Notice').length,
      },
      productivity: {
        avgSourcedPerWeek: Number((appRows.length / tenureWeeks).toFixed(1)),
        avgSourcedPerActiveDay:
          activeDaySet.size > 0
            ? Number((appRows.length / activeDaySet.size).toFixed(1))
            : 0,
        internalClearedCount,
        clientSharedCount,
        clientInterviewsConducted,
        offersCount,
        joinedAllTime,
        rejectedCount,
        overdueSlaCount,
        avgDaysToClientShare: avgOf(daysToShareArr),
        avgDaysToOffer: avgOf(daysToOfferArr),
      },
      conversionRates: {
        sourcedToInternalPct: pct(internalClearedCount, appRows.length),
        internalToClientPct: pct(clientSharedCount, internalClearedCount),
        clientToOfferPct: pct(offersCount, clientSharedCount),
        offerToJoinPct: pct(joinedAllTime, offersCount),
        overallHireRatePct: pct(joinedAllTime, appRows.length),
      },
      monthlyPerformance,
      currentMonthVsLast: {
        current: currentMonthPoint,
        previous: previousMonthPoint,
        deltas: {
          sourced: currentMonthPoint.sourced - (previousMonthPoint?.sourced ?? 0),
          clientShared: currentMonthPoint.clientShared - (previousMonthPoint?.clientShared ?? 0),
          interviews: currentMonthPoint.interviews - (previousMonthPoint?.interviews ?? 0),
          offers: currentMonthPoint.offers - (previousMonthPoint?.offers ?? 0),
          joined: currentMonthPoint.joined - (previousMonthPoint?.joined ?? 0),
        },
      },
      sourceEffectiveness,
      stageCounts,
      clientBreakdown: Object.entries(clientCounts)
        .map(([client, count]) => ({ client, count }))
        .sort((a, b) => b.count - a.count),
      recruiterSummary: isAllScope
        ? [...recruiterMap.values()].sort((a, b) => b.total - a.total)
        : [],
      upcomingDojs,
      recentLogs,
    });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load dashboard.');
  }
});

// 4. Duplicate Checker (global ownership lookup, masked PII for other recruiters)
app.get('/api/duplicates/check', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'duplicates', 'view');
    const phone = typeof req.query.phone === 'string' ? req.query.phone : '';
    const email = typeof req.query.email === 'string' ? req.query.email : '';
    const excludeCandidateId =
      typeof req.query.excludeCandidateId === 'string' && /^\d+$/.test(req.query.excludeCandidateId.trim())
        ? (() => {
            const n = Number.parseInt(req.query.excludeCandidateId.trim(), 10);
            return Number.isInteger(n) && n > 0 ? n : undefined;
          })()
        : undefined;

    const matches = await checkDuplicates({
      phone,
      email,
      currentUserId: currentUser.id,
      isAdmin: perms.candidates.dataScope === 'all',
      excludeCandidateId,
    });

    res.json({ matches });
  } catch (error) {
    handleRouteError(res, error, 'Duplicate lookup failed.');
  }
});

// 5. Clients & Openings
app.get('/api/clients', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await resolveCurrentUser(req);
    const rows = await db.select().from(clients).orderBy(clients.name);
    res.json({ clients: rows });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load clients.');
  }
});

const clientSchema = z.object({
  name: z.string().trim().min(1, 'Client name is required.').max(120),
  location: z.string().trim().max(160).optional().nullable(),
  contactNotes: z.string().trim().max(500).optional().nullable(),
});

app.post('/api/clients', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'openings', 'edit');
    const body = clientSchema.parse(req.body);
    const [created] = await db
      .insert(clients)
      .values({
        name: body.name,
        location: body.location ?? null,
        contactNotes: body.contactNotes ?? null,
      })
      .returning();
    res.status(201).json({ client: created });
  } catch (error: unknown) {
    const pgErr = error as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({ error: 'A client with that name already exists.' });
      return;
    }
    handleRouteError(res, error, 'Unable to create client.');
  }
});

app.get('/api/openings', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'openings', 'view');
    const isAllCandScope = perms.candidates.dataScope === 'all';
    const rows = await db
      .select({
        id: openings.id,
        serialNo: openings.serialNo,
        clientId: openings.clientId,
        clientName: clients.name,
        profileName: openings.profileName,
        hiringManager: openings.hiringManager,
        profileCategory: openings.profileCategory,
        hiringReason: openings.hiringReason,
        difficultyLevel: openings.difficultyLevel,
        requiredSkills: openings.requiredSkills,
        mustHaveSkills: openings.mustHaveSkills,
        softwareVersions: openings.softwareVersions,
        keywords: openings.keywords,
        positionLocation: openings.positionLocation,
        workLocation: openings.workLocation,
        jobLocation: openings.jobLocation,
        workMode: openings.workMode,
        experienceBand: openings.experienceBand,
        budgetText: openings.budgetText,
        headcount: openings.headcount,
        budgetMaxLpa: openings.budgetMaxLpa,
        requestDate: openings.requestDate,
        closingDate: openings.closingDate,
        statusChangeDate: openings.statusChangeDate,
        jdLink: openings.jdLink,
        interviewQuestionsLink: openings.interviewQuestionsLink,
        clientDiscussionLink: openings.clientDiscussionLink,
        mailFormatLink: openings.mailFormatLink,
        sampleResumes: openings.sampleResumes,
        status: openings.status,
        replacementForEmployeeId: openings.replacementForEmployeeId,
        createdAt: openings.createdAt,
      })
      .from(openings)
      .innerJoin(clients, eq(openings.clientId, clients.id))
      .orderBy(sql`${openings.serialNo} ASC NULLS LAST`, desc(openings.createdAt));

    const appRows = await db
      .select({
        openingId: applications.openingId,
        ownerUserId: applications.ownerUserId,
        currentStage: applications.currentStage,
      })
      .from(applications)
      .where(isAllCandScope ? undefined : eq(applications.ownerUserId, currentUser.id));

    const stats = new Map<number, { count: number; joined: number }>();
    for (const a of appRows) {
      const s = stats.get(a.openingId) ?? { count: 0, joined: 0 };
      s.count += 1;
      if (a.currentStage === 'Joined') s.joined += 1;
      stats.set(a.openingId, s);
    }

    res.json({
      openings: rows.map((r) => ({
        ...r,
        budgetMaxLpa: toNumOrNull(r.budgetMaxLpa),
        candidateCount: stats.get(r.id)?.count ?? 0,
        joinedCount: stats.get(r.id)?.joined ?? 0,
      })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load openings.');
  }
});

const allowedOpeningStatuses = new Set<string>([...OPENING_STATUS_OPTIONS, 'Open', 'Filled']);

const openingSchema = z.object({
  serialNo: z.union([z.number().int().positive(), z.string()]).optional().nullable(),
  clientId: z.number().int().positive(),
  profileName: z.string().trim().min(1, 'Profile name is required.').max(220),
  hiringManager: z.string().trim().max(160).optional().nullable(),
  profileCategory: z.string().trim().max(120).optional().nullable(),
  hiringReason: z.string().trim().max(80).optional().nullable(),
  difficultyLevel: z.string().trim().max(60).optional().nullable(),
  requiredSkills: z.string().trim().max(2000).optional().nullable(),
  mustHaveSkills: z.string().trim().max(2000).optional().nullable(),
  softwareVersions: z.string().trim().max(1000).optional().nullable(),
  keywords: z.string().trim().max(1000).optional().nullable(),
  positionLocation: z.string().trim().max(200).optional().nullable(),
  workLocation: z.string().trim().max(200).optional().nullable(),
  jobLocation: z.string().trim().max(200).optional().nullable(),
  workMode: z.string().trim().max(40).optional().nullable(),
  experienceBand: z.string().trim().max(120).optional().nullable(),
  budgetText: z.string().trim().max(400).optional().nullable(),
  headcount: z.number().int().min(1).max(200).optional(),
  budgetMaxLpa: z.union([z.number(), z.string()]).optional().nullable(),
  requestDate: z.string().trim().max(80).optional().nullable(),
  closingDate: z.string().trim().max(80).optional().nullable(),
  statusChangeDate: z.string().trim().max(120).optional().nullable(),
  jdLink: z.string().trim().max(1000).optional().nullable(),
  interviewQuestionsLink: z.string().trim().max(2000).optional().nullable(),
  clientDiscussionLink: z.string().trim().max(1000).optional().nullable(),
  mailFormatLink: z.string().trim().max(1000).optional().nullable(),
  sampleResumes: z.string().trim().max(4000).optional().nullable(),
  status: z
    .string()
    .trim()
    .refine((v) => allowedOpeningStatuses.has(v), { message: 'Invalid opening status.' })
    .optional(),
});

function parseSerialOrNull(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw).trim(), 10);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
}

app.post('/api/openings', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'openings', 'edit');
    const body = openingSchema.parse(req.body);
    const [created] = await db
      .insert(openings)
      .values({
        serialNo: parseSerialOrNull(body.serialNo),
        clientId: body.clientId,
        profileName: body.profileName,
        hiringManager: body.hiringManager || null,
        profileCategory: body.profileCategory || null,
        hiringReason: body.hiringReason || null,
        difficultyLevel: body.difficultyLevel || null,
        requiredSkills: body.requiredSkills || null,
        mustHaveSkills: body.mustHaveSkills || null,
        softwareVersions: body.softwareVersions || null,
        keywords: body.keywords || null,
        positionLocation: body.positionLocation || null,
        workLocation: body.workLocation || null,
        jobLocation: body.jobLocation || body.workLocation || body.positionLocation || null,
        workMode: body.workMode || 'Hybrid',
        experienceBand: body.experienceBand || null,
        budgetText: body.budgetText || null,
        headcount: body.headcount ?? 1,
        budgetMaxLpa: toDecStr(body.budgetMaxLpa),
        requestDate: body.requestDate || null,
        closingDate: body.closingDate || null,
        statusChangeDate: body.statusChangeDate || null,
        jdLink: body.jdLink || null,
        interviewQuestionsLink: body.interviewQuestionsLink || null,
        clientDiscussionLink: body.clientDiscussionLink || null,
        mailFormatLink: body.mailFormatLink || null,
        sampleResumes: body.sampleResumes || null,
        status: body.status || 'Working',
        createdByUserId: currentUser.id,
      })
      .returning();

    await logActivity({
      entityType: 'opening',
      entityId: created.id,
      action: 'created',
      actorUserId: currentUser.id,
      summary: `Created opening "${created.profileName}"`,
    });

    res.status(201).json({ opening: created });
  } catch (error) {
    handleRouteError(res, error, 'Unable to create opening.');
  }
});

app.patch('/api/openings/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'openings', 'edit');
    const id = parsePositiveId(req.params.id);
    const body = openingSchema.partial().parse(req.body);
    const [updated] = await db
      .update(openings)
      .set({
        ...(body.serialNo !== undefined ? { serialNo: parseSerialOrNull(body.serialNo) } : {}),
        ...(body.clientId ? { clientId: body.clientId } : {}),
        ...(body.profileName ? { profileName: body.profileName } : {}),
        ...(body.hiringManager !== undefined ? { hiringManager: body.hiringManager || null } : {}),
        ...(body.profileCategory !== undefined ? { profileCategory: body.profileCategory || null } : {}),
        ...(body.hiringReason !== undefined ? { hiringReason: body.hiringReason || null } : {}),
        ...(body.difficultyLevel !== undefined ? { difficultyLevel: body.difficultyLevel || null } : {}),
        ...(body.requiredSkills !== undefined ? { requiredSkills: body.requiredSkills || null } : {}),
        ...(body.mustHaveSkills !== undefined ? { mustHaveSkills: body.mustHaveSkills || null } : {}),
        ...(body.softwareVersions !== undefined ? { softwareVersions: body.softwareVersions || null } : {}),
        ...(body.keywords !== undefined ? { keywords: body.keywords || null } : {}),
        ...(body.positionLocation !== undefined ? { positionLocation: body.positionLocation || null } : {}),
        ...(body.workLocation !== undefined ? { workLocation: body.workLocation || null } : {}),
        ...(body.jobLocation !== undefined ? { jobLocation: body.jobLocation || null } : {}),
        ...(body.workMode !== undefined ? { workMode: body.workMode || null } : {}),
        ...(body.experienceBand !== undefined ? { experienceBand: body.experienceBand || null } : {}),
        ...(body.budgetText !== undefined ? { budgetText: body.budgetText || null } : {}),
        ...(body.headcount !== undefined ? { headcount: body.headcount } : {}),
        ...(body.budgetMaxLpa !== undefined ? { budgetMaxLpa: toDecStr(body.budgetMaxLpa) } : {}),
        ...(body.requestDate !== undefined ? { requestDate: body.requestDate || null } : {}),
        ...(body.closingDate !== undefined ? { closingDate: body.closingDate || null } : {}),
        ...(body.statusChangeDate !== undefined ? { statusChangeDate: body.statusChangeDate || null } : {}),
        ...(body.jdLink !== undefined ? { jdLink: body.jdLink || null } : {}),
        ...(body.interviewQuestionsLink !== undefined ? { interviewQuestionsLink: body.interviewQuestionsLink || null } : {}),
        ...(body.clientDiscussionLink !== undefined ? { clientDiscussionLink: body.clientDiscussionLink || null } : {}),
        ...(body.mailFormatLink !== undefined ? { mailFormatLink: body.mailFormatLink || null } : {}),
        ...(body.sampleResumes !== undefined ? { sampleResumes: body.sampleResumes || null } : {}),
        ...(body.status ? { status: body.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(openings.id, id))
      .returning();
    if (!updated) throw new HttpError(404, 'Opening not found.');

    await logActivity({
      entityType: 'opening',
      entityId: id,
      action: 'updated',
      actorUserId: currentUser.id,
      summary: `Updated opening "${updated.profileName}" (${updated.status})`,
    });

    res.json({ opening: updated });
  } catch (error) {
    handleRouteError(res, error, 'Unable to update opening.');
  }
});

// 6. Applications (role-scoped Master / My Candidates view)
app.get('/api/applications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'candidates', 'view');
    const isAdmin = perms.candidates.dataScope === 'all';

    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const stageFilter = typeof req.query.stage === 'string' ? req.query.stage.trim() : '';
    const parseOptionalPositiveInt = (val: unknown): number => {
      if (typeof val !== 'string') return 0;
      const trimmed = val.trim();
      if (!/^\d+$/.test(trimmed)) return 0;
      const n = Number.parseInt(trimmed, 10);
      return Number.isInteger(n) && n > 0 ? n : 0;
    };
    const clientIdFilter = parseOptionalPositiveInt(req.query.clientId);
    const openingIdFilter = parseOptionalPositiveInt(req.query.openingId);
    const sourceFilter = typeof req.query.source === 'string' ? req.query.source.trim() : '';
    const workingStatusFilter =
      typeof req.query.workingStatus === 'string' ? req.query.workingStatus.trim() : '';
    const skillFilter =
      typeof req.query.skill === 'string' ? req.query.skill.trim().toLowerCase() : '';
    const ownerFilter = isAdmin ? parseOptionalPositiveInt(req.query.ownerUserId) : 0;

    const conditions = [];
    if (!isAdmin) conditions.push(eq(applications.ownerUserId, currentUser.id));
    if (isAdmin && ownerFilter > 0) conditions.push(eq(applications.ownerUserId, ownerFilter));
    if (stageFilter && stageFilter !== 'All') conditions.push(eq(applications.currentStage, stageFilter));
    if (clientIdFilter > 0) conditions.push(eq(clients.id, clientIdFilter));
    if (openingIdFilter > 0) conditions.push(eq(openings.id, openingIdFilter));
    if (sourceFilter && sourceFilter !== 'All') conditions.push(eq(candidates.resumeSource, sourceFilter));
    if (workingStatusFilter && workingStatusFilter !== 'All') {
      conditions.push(eq(candidates.workingStatus, workingStatusFilter));
    }

    const rows = await db
      .select({
        id: applications.id,
        candidateId: candidates.id,
        candidateName: candidates.fullName,
        gender: candidates.gender,
        primaryPhone: candidates.primaryPhone,
        secondaryPhone: candidates.secondaryPhone,
        email: candidates.email,
        totalExpYears: candidates.totalExpYears,
        currentTotalCtc: candidates.currentTotalCtc,
        currentFixedCtc: candidates.currentFixedCtc,
        currentVariableCtc: candidates.currentVariableCtc,
        expectedCtc: candidates.expectedCtc,
        officialNoticeDays: candidates.officialNoticeDays,
        canJoinIn: candidates.canJoinIn,
        npBuybackDays: candidates.npBuybackDays,
        lastWorkingDay: candidates.lastWorkingDay,
        reasonForChange: candidates.reasonForChange,
        workingStatus: candidates.workingStatus,
        workingMode: candidates.workingMode,
        currentLocation: candidates.currentLocation,
        hometown: candidates.hometown,
        holdingOfferRemarks: candidates.holdingOfferRemarks,
        commSkillsRating: candidates.commSkillsRating,
        mailAckStatus: candidates.mailAckStatus,
        resumeSource: candidates.resumeSource,
        maxEducation: candidates.maxEducation,
        major: candidates.major,
        openingId: openings.id,
        profileName: openings.profileName,
        hiringManager: openings.hiringManager,
        jobLocation: openings.jobLocation,
        clientId: clients.id,
        clientName: clients.name,
        ownerUserId: applications.ownerUserId,
        ownerName: users.fullName,
        sourcedDate: applications.sourcedDate,
        calledDate: applications.calledDate,
        step1Status: applications.step1Status,
        step2Detailed: applications.step2Detailed,
        internalScreening: applications.internalScreening,
        assignedToInternal: applications.assignedToInternal,
        sharedWithClient: applications.sharedWithClient,
        sharedWithClientDate: applications.sharedWithClientDate,
        clientStageStatus: applications.clientStageStatus,
        currentStage: applications.currentStage,
        stageEnteredAt: applications.stageEnteredAt,
        comments: applications.comments,
        offerStatus: offers.acceptanceStatus,
        offeredTotalCtc: offers.offeredTotalCtc,
        expectedDoj: offers.expectedDoj,
        employeeId: employees.id,
        employeeCode: employees.employeeCode,
        employeeStatus: employees.status,
        phoneEditedAt: candidates.phoneEditedAt,
        updatedAt: applications.updatedAt,
      })
      .from(applications)
      .innerJoin(candidates, eq(applications.candidateId, candidates.id))
      .innerJoin(openings, eq(applications.openingId, openings.id))
      .innerJoin(clients, eq(openings.clientId, clients.id))
      .innerJoin(users, eq(applications.ownerUserId, users.id))
      .leftJoin(offers, eq(offers.applicationId, applications.id))
      .leftJoin(employees, eq(employees.applicationId, applications.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(applications.updatedAt));

    // Batch fetch skills for returned candidates
    const candIds = [...new Set(rows.map((r) => r.candidateId))];
    const skillsMap = new Map<number, Array<{ id: number; skillName: string; yearsExp: number | null }>>();
    const candSubCounts = new Map<number, number>();
    if (candIds.length > 0) {
      const [skillRows, subRows] = await Promise.all([
        db.select().from(candidateSkills).where(inArray(candidateSkills.candidateId, candIds)),
        db
          .select({ candidateId: applications.candidateId })
          .from(applications)
          .where(inArray(applications.candidateId, candIds)),
      ]);
      for (const s of skillRows) {
        const list = skillsMap.get(s.candidateId) ?? [];
        list.push({ id: s.id, skillName: s.skillName, yearsExp: toNumOrNull(s.yearsExp) });
        skillsMap.set(s.candidateId, list);
      }
      for (const sr of subRows) {
        candSubCounts.set(sr.candidateId, (candSubCounts.get(sr.candidateId) ?? 0) + 1);
      }
    }

    // Batch fetch round counts
    const appIds = rows.map((r) => r.id);
    const roundCounts = new Map<number, number>();
    if (appIds.length > 0) {
      const roundRows = await db
        .select({ applicationId: interviewRounds.applicationId })
        .from(interviewRounds)
        .where(inArray(interviewRounds.applicationId, appIds));
      for (const rr of roundRows) {
        roundCounts.set(rr.applicationId, (roundCounts.get(rr.applicationId) ?? 0) + 1);
      }
    }

    let enriched = rows.map((r) => {
      const skills = skillsMap.get(r.candidateId) ?? [];
      return {
        ...r,
        totalExpYears: toNumOrNull(r.totalExpYears),
        currentTotalCtc: toNumOrNull(r.currentTotalCtc),
        currentFixedCtc: toNumOrNull(r.currentFixedCtc),
        currentVariableCtc: toNumOrNull(r.currentVariableCtc),
        expectedCtc: toNumOrNull(r.expectedCtc),
        commSkillsRating: toNumOrNull(r.commSkillsRating),
        offeredTotalCtc: toNumOrNull(r.offeredTotalCtc),
        skills,
        roundsCount: roundCounts.get(r.id) ?? 0,
        candidateSubmissionsCount: candSubCounts.get(r.candidateId) ?? 1,
        sla: computeSlaStatus({
          currentStage: r.currentStage,
          internalScreening: r.internalScreening,
          clientStageStatus: r.clientStageStatus,
          sharedWithClient: r.sharedWithClient,
          stageEnteredAt: r.stageEnteredAt,
          sourcedDate: r.sourcedDate,
        }),
      };
    });

    if (search) {
      const searchDigits = normalizePhone(search);
      enriched = enriched.filter((r) => {
        const skillMatch = r.skills.some((s) => s.skillName.toLowerCase().includes(search));
        return (
          r.candidateName.toLowerCase().includes(search) ||
          (r.email || '').toLowerCase().includes(search) ||
          r.primaryPhone.includes(search) ||
          (searchDigits.length >= 4 && normalizePhone(r.primaryPhone).includes(searchDigits)) ||
          r.profileName.toLowerCase().includes(search) ||
          r.clientName.toLowerCase().includes(search) ||
          (r.currentLocation || '').toLowerCase().includes(search) ||
          skillMatch
        );
      });
    }

    if (skillFilter) {
      enriched = enriched.filter((r) =>
        r.skills.some((s) => s.skillName.toLowerCase().includes(skillFilter)),
      );
    }

    res.json({ applications: enriched });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load candidates.');
  }
});

// 7. Single application detail with ownership guard
app.get('/api/applications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'candidates', 'view');
    const id = parsePositiveId(req.params.id);

    const rows = await db
      .select({
        id: applications.id,
        candidateId: candidates.id,
        candidateName: candidates.fullName,
        gender: candidates.gender,
        primaryPhone: candidates.primaryPhone,
        secondaryPhone: candidates.secondaryPhone,
        email: candidates.email,
        dob: candidates.dob,
        maxEducation: candidates.maxEducation,
        major: candidates.major,
        totalExpYears: candidates.totalExpYears,
        currentTotalCtc: candidates.currentTotalCtc,
        currentFixedCtc: candidates.currentFixedCtc,
        currentVariableCtc: candidates.currentVariableCtc,
        expectedCtc: candidates.expectedCtc,
        officialNoticeDays: candidates.officialNoticeDays,
        canJoinIn: candidates.canJoinIn,
        npBuybackDays: candidates.npBuybackDays,
        lastWorkingDay: candidates.lastWorkingDay,
        reasonForChange: candidates.reasonForChange,
        workingStatus: candidates.workingStatus,
        workingMode: candidates.workingMode,
        currentLocation: candidates.currentLocation,
        hometown: candidates.hometown,
        holdingOfferRemarks: candidates.holdingOfferRemarks,
        commSkillsRating: candidates.commSkillsRating,
        dojLastCompany: candidates.dojLastCompany,
        mailAckStatus: candidates.mailAckStatus,
        generalRemarks: candidates.generalRemarks,
        resumeSource: candidates.resumeSource,
        phoneEditedAt: candidates.phoneEditedAt,
        createdAt: candidates.createdAt,
        openingId: openings.id,
        profileName: openings.profileName,
        hiringManager: openings.hiringManager,
        requiredSkills: openings.requiredSkills,
        jobLocation: openings.jobLocation,
        clientId: clients.id,
        clientName: clients.name,
        ownerUserId: applications.ownerUserId,
        ownerName: users.fullName,
        ownerEmail: users.email,
        sourcedDate: applications.sourcedDate,
        calledDate: applications.calledDate,
        step1Status: applications.step1Status,
        step2Detailed: applications.step2Detailed,
        internalScreening: applications.internalScreening,
        sharedWithClient: applications.sharedWithClient,
        sharedWithClientDate: applications.sharedWithClientDate,
        clientStageStatus: applications.clientStageStatus,
        currentStage: applications.currentStage,
        comments: applications.comments,
        updatedAt: applications.updatedAt,
      })
      .from(applications)
      .innerJoin(candidates, eq(applications.candidateId, candidates.id))
      .innerJoin(openings, eq(applications.openingId, openings.id))
      .innerJoin(clients, eq(openings.clientId, clients.id))
      .innerJoin(users, eq(applications.ownerUserId, users.id))
      .where(eq(applications.id, id))
      .limit(1);

    const record = rows[0];
    if (!record) throw new HttpError(404, 'Candidate record not found.');
    if (perms.candidates.dataScope !== 'all' && record.ownerUserId !== currentUser.id) {
      throw new HttpError(403, 'You can only view candidates owned by you.');
    }

    const [skills, rounds, offerRows, empRows, logs] = await Promise.all([
      db.select().from(candidateSkills).where(eq(candidateSkills.candidateId, record.candidateId)),
      db
        .select()
        .from(interviewRounds)
        .where(eq(interviewRounds.applicationId, id))
        .orderBy(desc(interviewRounds.createdAt)),
      db.select().from(offers).where(eq(offers.applicationId, id)).limit(1),
      db.select().from(employees).where(eq(employees.applicationId, id)).limit(1),
      db
        .select({
          id: activityLogs.id,
          action: activityLogs.action,
          summary: activityLogs.summary,
          actorName: users.fullName,
          createdAt: activityLogs.createdAt,
        })
        .from(activityLogs)
        .leftJoin(users, eq(activityLogs.actorUserId, users.id))
        .where(
          sql`(${activityLogs.entityType} = 'application' AND ${activityLogs.entityId} = ${id})
            OR (${activityLogs.entityType} = 'candidate' AND ${activityLogs.entityId} = ${record.candidateId})`,
        )
        .orderBy(desc(activityLogs.createdAt))
        .limit(25),
    ]);

    res.json({
      application: {
        ...record,
        totalExpYears: toNumOrNull(record.totalExpYears),
        currentTotalCtc: toNumOrNull(record.currentTotalCtc),
        currentFixedCtc: toNumOrNull(record.currentFixedCtc),
        currentVariableCtc: toNumOrNull(record.currentVariableCtc),
        expectedCtc: toNumOrNull(record.expectedCtc),
        commSkillsRating: toNumOrNull(record.commSkillsRating),
      },
      skills: skills.map((s) => ({
        id: s.id,
        skillName: s.skillName,
        yearsExp: toNumOrNull(s.yearsExp),
      })),
      rounds,
      offer: offerRows[0]
        ? {
            ...offerRows[0],
            offeredTotalCtc: toNumOrNull(offerRows[0].offeredTotalCtc),
            offeredFixedCtc: toNumOrNull(offerRows[0].offeredFixedCtc),
            offeredVariableCtc: toNumOrNull(offerRows[0].offeredVariableCtc),
          }
        : null,
      employee: empRows[0]
        ? {
            ...empRows[0],
            finalCtc: toNumOrNull(empRows[0].finalCtc),
          }
        : null,
      logs,
    });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load candidate detail.');
  }
});

// 8. Create candidate + skills + application (with server-side duplicate check)
const skillInputSchema = z.object({
  skillName: z.string().trim().min(1).max(80),
  yearsExp: z.union([z.number(), z.string()]).optional().nullable(),
});

const createApplicationSchema = z.object({
  openingId: z.number().int().positive(),
  fullName: z.string().trim().min(1, 'Candidate name is required.').max(140),
  gender: z.string().trim().max(30).optional().nullable(),
  primaryPhone: z.string().trim().min(7, 'Valid primary phone number is required.').max(30),
  secondaryPhone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().max(160).optional().nullable(),
  dob: z.string().trim().max(30).optional().nullable(),
  maxEducation: z.string().trim().max(100).optional().nullable(),
  major: z.string().trim().max(100).optional().nullable(),
  totalExpYears: z.union([z.number(), z.string()]).optional().nullable(),
  currentTotalCtc: z.union([z.number(), z.string()]).optional().nullable(),
  currentFixedCtc: z.union([z.number(), z.string()]).optional().nullable(),
  currentVariableCtc: z.union([z.number(), z.string()]).optional().nullable(),
  expectedCtc: z.union([z.number(), z.string()]).optional().nullable(),
  officialNoticeDays: z.union([z.number(), z.string()]).optional().nullable(),
  canJoinIn: z.string().trim().max(60).optional().nullable(),
  npBuybackDays: z.union([z.number(), z.string()]).optional().nullable(),
  lastWorkingDay: z.string().trim().max(40).optional().nullable(),
  reasonForChange: z.string().trim().max(160).optional().nullable(),
  workingStatus: z.string().trim().max(40).optional().nullable(),
  workingMode: z.string().trim().max(40).optional().nullable(),
  currentLocation: z.string().trim().max(120).optional().nullable(),
  hometown: z.string().trim().max(120).optional().nullable(),
  holdingOfferRemarks: z.string().trim().max(300).optional().nullable(),
  commSkillsRating: z.union([z.number(), z.string()]).optional().nullable(),
  dojLastCompany: z.string().trim().max(40).optional().nullable(),
  mailAckStatus: z.string().trim().max(30).optional().nullable(),
  generalRemarks: z.string().trim().max(1000).optional().nullable(),
  resumeSource: z.string().trim().max(60).optional().nullable(),
  sourcedDate: z.string().trim().max(30).optional().nullable(),
  calledDate: z.string().trim().max(30).optional().nullable(),
  step1Status: z.string().trim().max(60).optional(),
  step2Detailed: z.string().trim().max(80).optional().nullable(),
  internalScreening: z.string().trim().max(60).optional(),
  sharedWithClient: z.string().trim().max(60).optional(),
  sharedWithClientDate: z.string().trim().max(30).optional().nullable(),
  clientStageStatus: z.string().trim().max(60).optional(),
  comments: z.string().trim().max(1000).optional().nullable(),
  skills: z.array(skillInputSchema).optional(),
  reuseOwnCandidateId: z.number().int().positive().optional(),
});

app.post('/api/applications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'candidates', 'edit');
    const isAllCandScope = perms.candidates.dataScope === 'all';
    const body = createApplicationSchema.parse(req.body);

    const phoneNorm = normalizePhone(body.primaryPhone);
    if (phoneNorm.length < 7) {
      throw new HttpError(400, 'Please enter a valid phone number (at least 7 digits).');
    }
    const emailNorm = normalizeEmail(body.email);

    let candidateId: number;
    if (body.reuseOwnCandidateId) {
      const [existing] = await db
        .select()
        .from(candidates)
        .where(eq(candidates.id, body.reuseOwnCandidateId))
        .limit(1);
      if (!existing) throw new HttpError(404, 'Candidate not found.');
      if (!isAllCandScope && existing.ownerUserId !== currentUser.id) {
        throw new HttpError(403, 'This candidate belongs to another recruiter.');
      }
      // Enforce unique (candidateId, openingId)
      const [dupPair] = await db
        .select({ id: applications.id })
        .from(applications)
        .where(and(eq(applications.candidateId, existing.id), eq(applications.openingId, body.openingId)))
        .limit(1);
      if (dupPair) {
        throw new HttpError(
          409,
          'This candidate already has an active submission row for the selected Client & Opening.',
        );
      }
      candidateId = existing.id;
    } else {
      const dupes = await checkDuplicates({
        phone: body.primaryPhone,
        email: body.email ?? undefined,
        currentUserId: currentUser.id,
        isAdmin: isAllCandScope,
      });
      if (dupes.length > 0) {
        const match = dupes[0];
        const canReuse = match.isOwnRecord || isAllCandScope;
        const alreadyInOpening = (match.existingOpeningIds || []).includes(body.openingId);
        if (alreadyInOpening) {
          res.status(409).json({
            error: `${match.candidateName} is already submitted to this exact Client & Opening.`,
            matches: dupes,
          });
          return;
        }
        res.status(409).json({
          error: canReuse
            ? `${match.candidateName} already exists in your profile. Click "Reuse Profile for New Position" to add a new submission row.`
            : `Duplicate candidate already owned by ${match.ownerName}.`,
          matches: dupes,
          canReuseForNewOpening: canReuse,
        });
        return;
      }

      const [newCand] = await db
        .insert(candidates)
        .values({
          fullName: body.fullName,
          gender: body.gender ?? null,
          primaryPhone: body.primaryPhone,
          secondaryPhone: body.secondaryPhone ?? null,
          phoneNormalized: phoneNorm,
          secondaryPhoneNormalized: normalizePhone(body.secondaryPhone) || null,
          email: body.email?.trim() || null,
          emailNormalized: emailNorm || null,
          dob: parseSafeDate(body.dob),
          maxEducation: body.maxEducation ?? null,
          major: body.major ?? null,
          totalExpYears: toDecStr(body.totalExpYears),
          currentTotalCtc: toDecStr(body.currentTotalCtc),
          currentFixedCtc: toDecStr(body.currentFixedCtc),
          currentVariableCtc: toDecStr(body.currentVariableCtc),
          expectedCtc: toDecStr(body.expectedCtc),
          officialNoticeDays: (() => {
            const n = parseSafeNumber(body.officialNoticeDays);
            return n !== null ? Math.round(n) : null;
          })(),
          canJoinIn: body.canJoinIn ?? null,
          npBuybackDays: (() => {
            const n = parseSafeNumber(body.npBuybackDays);
            return n !== null ? Math.round(n) : null;
          })(),
          lastWorkingDay: parseSafeDate(body.lastWorkingDay),
          reasonForChange: body.reasonForChange ?? null,
          workingStatus: body.workingStatus ?? null,
          workingMode: body.workingMode ?? null,
          currentLocation: body.currentLocation ?? null,
          hometown: body.hometown ?? null,
          holdingOfferRemarks: body.holdingOfferRemarks ?? null,
          commSkillsRating: toDecStr(body.commSkillsRating),
          dojLastCompany: parseSafeDate(body.dojLastCompany),
          mailAckStatus: body.mailAckStatus || 'Pending',
          generalRemarks: body.generalRemarks ?? null,
          resumeSource: body.resumeSource || 'Naukri',
          ownerUserId: currentUser.id,
          uploadedByUserId: currentUser.id,
          modifiedByUserId: currentUser.id,
        })
        .returning();
      candidateId = newCand.id;

      if (body.skills?.length) {
        const cleaned = body.skills
          .filter((s) => s.skillName.trim().length > 0)
          .map((s) => ({
            candidateId,
            skillName: sanitizeSkillTypo(s.skillName),
            yearsExp: toDecStr(s.yearsExp),
          }));
        if (cleaned.length > 0) await db.insert(candidateSkills).values(cleaned);
      }
    }

    const step1Status = body.step1Status || 'Interested';
    const internalScreening = body.internalScreening || 'NA';
    const assignedToInternal = ['Pending', 'Scheduled', 'On Hold', 'Screen Select', 'Screen Reject', 'Backout'].includes(
      internalScreening,
    );
    const sharedWithClient = body.sharedWithClient || 'NA';
    const clientStageStatus = body.clientStageStatus || 'NA';

    const stage = deriveCanonicalStage({
      step1Status,
      internalScreening,
      sharedWithClient,
      clientStageStatus,
    });

    const [createdApp] = await db
      .insert(applications)
      .values({
        candidateId,
        openingId: body.openingId,
        ownerUserId: currentUser.id,
        callByUserId: currentUser.id,
        sourcedDate: parseSafeDate(body.sourcedDate) || todayIso(),
        calledDate: parseSafeDate(body.calledDate) || todayIso(),
        step1Status,
        step2Detailed: body.step2Detailed ?? null,
        internalScreening,
        assignedToInternal,
        sharedWithClient,
        sharedWithClientDate: parseSafeDate(body.sharedWithClientDate),
        clientStageStatus,
        currentStage: stage,
        stageEnteredAt: new Date(),
        comments: body.comments ?? null,
      })
      .returning();

    await logActivity({
      entityType: 'application',
      entityId: createdApp.id,
      action: body.reuseOwnCandidateId ? 'multi_position_submission' : 'created',
      actorUserId: currentUser.id,
      summary: body.reuseOwnCandidateId
        ? `Submitted existing profile ${body.fullName} to new position at stage "${stage}"`
        : `Added ${body.fullName} at stage "${stage}"`,
    });

    res.status(201).json({ id: createdApp.id, application: createdApp });
  } catch (error) {
    handleRouteError(res, error, 'Unable to save candidate.');
  }
});

// 9. Update application & candidate fields (auto phone-edit timestamp + stage derivation)
app.patch('/api/applications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'candidates', 'edit');
    const isAllCandScope = perms.candidates.dataScope === 'all';
    const id = parsePositiveId(req.params.id);

    const [existingApp] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .limit(1);
    if (!existingApp) throw new HttpError(404, 'Application not found.');
    if (!isAllCandScope && existingApp.ownerUserId !== currentUser.id) {
      throw new HttpError(403, 'You can only edit candidates owned by you.');
    }

    const [existingCand] = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, existingApp.candidateId))
      .limit(1);

    const body = createApplicationSchema.partial().parse(req.body);

    const phoneChanged =
      (body.primaryPhone !== undefined &&
        normalizePhone(body.primaryPhone) !== existingCand.phoneNormalized) ||
      (body.secondaryPhone !== undefined &&
        (normalizePhone(body.secondaryPhone) || null) !== existingCand.secondaryPhoneNormalized);

    if (phoneChanged || body.email !== undefined) {
      const dupes = await checkDuplicates({
        phone: body.primaryPhone ?? existingCand.primaryPhone,
        email: body.email !== undefined ? body.email ?? undefined : existingCand.email ?? undefined,
        currentUserId: currentUser.id,
        isAdmin: isAllCandScope,
        excludeCandidateId: existingCand.id,
      });
      if (dupes.length > 0) {
        res.status(409).json({
          error: `Updated phone/email matches an existing candidate owned by ${dupes[0].ownerName}.`,
          matches: dupes,
        });
        return;
      }
    }

    // Update candidate table if any candidate fields provided
    await db
      .update(candidates)
      .set({
        ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
        ...(body.gender !== undefined ? { gender: body.gender } : {}),
        ...(body.primaryPhone !== undefined
          ? { primaryPhone: body.primaryPhone, phoneNormalized: normalizePhone(body.primaryPhone) }
          : {}),
        ...(body.secondaryPhone !== undefined
          ? {
              secondaryPhone: body.secondaryPhone,
              secondaryPhoneNormalized: normalizePhone(body.secondaryPhone) || null,
            }
          : {}),
        ...(body.email !== undefined
          ? { email: body.email?.trim() || null, emailNormalized: normalizeEmail(body.email) || null }
          : {}),
        ...(body.dob !== undefined ? { dob: parseSafeDate(body.dob) } : {}),
        ...(body.maxEducation !== undefined ? { maxEducation: body.maxEducation } : {}),
        ...(body.major !== undefined ? { major: body.major } : {}),
        ...(body.totalExpYears !== undefined ? { totalExpYears: toDecStr(body.totalExpYears) } : {}),
        ...(body.currentTotalCtc !== undefined
          ? { currentTotalCtc: toDecStr(body.currentTotalCtc) }
          : {}),
        ...(body.currentFixedCtc !== undefined
          ? { currentFixedCtc: toDecStr(body.currentFixedCtc) }
          : {}),
        ...(body.currentVariableCtc !== undefined
          ? { currentVariableCtc: toDecStr(body.currentVariableCtc) }
          : {}),
        ...(body.expectedCtc !== undefined ? { expectedCtc: toDecStr(body.expectedCtc) } : {}),
        ...(body.officialNoticeDays !== undefined
          ? {
              officialNoticeDays:
                parseSafeNumber(body.officialNoticeDays) !== null
                  ? Math.round(parseSafeNumber(body.officialNoticeDays)!)
                  : null,
            }
          : {}),
        ...(body.canJoinIn !== undefined ? { canJoinIn: body.canJoinIn } : {}),
        ...(body.npBuybackDays !== undefined
          ? {
              npBuybackDays:
                parseSafeNumber(body.npBuybackDays) !== null
                  ? Math.round(parseSafeNumber(body.npBuybackDays)!)
                  : null,
            }
          : {}),
        ...(body.lastWorkingDay !== undefined
          ? { lastWorkingDay: parseSafeDate(body.lastWorkingDay) }
          : {}),
        ...(body.reasonForChange !== undefined ? { reasonForChange: body.reasonForChange } : {}),
        ...(body.workingStatus !== undefined ? { workingStatus: body.workingStatus } : {}),
        ...(body.workingMode !== undefined ? { workingMode: body.workingMode } : {}),
        ...(body.currentLocation !== undefined ? { currentLocation: body.currentLocation } : {}),
        ...(body.hometown !== undefined ? { hometown: body.hometown } : {}),
        ...(body.holdingOfferRemarks !== undefined
          ? { holdingOfferRemarks: body.holdingOfferRemarks }
          : {}),
        ...(body.commSkillsRating !== undefined
          ? { commSkillsRating: toDecStr(body.commSkillsRating) }
          : {}),
        ...(body.dojLastCompany !== undefined
          ? { dojLastCompany: parseSafeDate(body.dojLastCompany) }
          : {}),
        ...(body.mailAckStatus !== undefined ? { mailAckStatus: body.mailAckStatus || 'Pending' } : {}),
        ...(body.generalRemarks !== undefined ? { generalRemarks: body.generalRemarks } : {}),
        ...(body.resumeSource !== undefined ? { resumeSource: body.resumeSource } : {}),
        ...(phoneChanged ? { phoneEditedAt: new Date() } : {}),
        modifiedByUserId: currentUser.id,
        updatedAt: new Date(),
      })
      .where(eq(candidates.id, existingCand.id));

    if (body.skills) {
      await db.delete(candidateSkills).where(eq(candidateSkills.candidateId, existingCand.id));
      const cleaned = body.skills
        .filter((s) => s.skillName.trim().length > 0)
        .map((s) => ({
          candidateId: existingCand.id,
          skillName: sanitizeSkillTypo(s.skillName),
          yearsExp: toDecStr(s.yearsExp),
        }));
      if (cleaned.length > 0) await db.insert(candidateSkills).values(cleaned);
    }

    const [offerRow] = await db
      .select()
      .from(offers)
      .where(eq(offers.applicationId, id))
      .limit(1);
    const [empRow] = await db
      .select()
      .from(employees)
      .where(eq(employees.applicationId, id))
      .limit(1);

    const nextStep1 = body.step1Status ?? existingApp.step1Status;
    const nextScreening = body.internalScreening ?? existingApp.internalScreening;
    const nextShared = body.sharedWithClient ?? existingApp.sharedWithClient;
    const nextClientStage = body.clientStageStatus ?? existingApp.clientStageStatus;
    const nextSharedDate =
      body.sharedWithClientDate !== undefined
        ? parseSafeDate(body.sharedWithClientDate)
        : nextShared === 'Yes' && !existingApp.sharedWithClientDate
          ? todayIso()
          : existingApp.sharedWithClientDate;

    const nextStage = deriveCanonicalStage({
      step1Status: nextStep1,
      internalScreening: nextScreening,
      sharedWithClient: nextShared,
      clientStageStatus: nextClientStage,
      offerStatus: offerRow?.acceptanceStatus,
      hasEmployee: Boolean(empRow),
    });

    const stageChanged =
      nextStage !== existingApp.currentStage ||
      nextScreening !== existingApp.internalScreening ||
      nextClientStage !== existingApp.clientStageStatus;
    const assignedToInternal =
      nextShared === 'Yes' ||
      ['Pending', 'Scheduled', 'On Hold', 'Screen Select', 'Screen Reject', 'Backout'].includes(nextScreening)
        ? true
        : existingApp.assignedToInternal;

    const [updatedApp] = await db
      .update(applications)
      .set({
        ...(body.openingId ? { openingId: body.openingId } : {}),
        ...(body.sourcedDate !== undefined
          ? { sourcedDate: parseSafeDate(body.sourcedDate) || existingApp.sourcedDate }
          : {}),
        ...(body.calledDate !== undefined ? { calledDate: parseSafeDate(body.calledDate) } : {}),
        step1Status: nextStep1,
        ...(body.step2Detailed !== undefined ? { step2Detailed: body.step2Detailed } : {}),
        internalScreening: nextScreening,
        assignedToInternal,
        sharedWithClient: nextShared,
        sharedWithClientDate: nextSharedDate,
        clientStageStatus: nextClientStage,
        currentStage: nextStage,
        ...(stageChanged ? { stageEnteredAt: new Date() } : {}),
        ...(body.comments !== undefined ? { comments: body.comments } : {}),
        updatedAt: new Date(),
      })
      .where(eq(applications.id, id))
      .returning();

    const changeNote = phoneChanged
      ? 'Updated contact number (timestamp recorded)'
      : nextStage !== existingApp.currentStage
        ? `Moved stage from "${existingApp.currentStage}" to "${nextStage}"`
        : 'Updated candidate details';

    await logActivity({
      entityType: 'application',
      entityId: id,
      action: nextStage !== existingApp.currentStage ? 'stage_changed' : 'updated',
      actorUserId: currentUser.id,
      summary: changeNote,
    });

    res.json({ application: updatedApp });
  } catch (error) {
    handleRouteError(res, error, 'Unable to update candidate.');
  }
});

app.delete('/api/applications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'candidates', 'delete');
    const id = parsePositiveId(req.params.id);
    const [existingApp] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .limit(1);
    if (!existingApp) throw new HttpError(404, 'Application not found.');
    if (perms.candidates.dataScope !== 'all' && existingApp.ownerUserId !== currentUser.id) {
      throw new HttpError(403, 'You can only delete candidates owned by you.');
    }
    const [emp] = await db
      .select()
      .from(employees)
      .where(eq(employees.applicationId, id))
      .limit(1);
    if (emp) {
      throw new HttpError(400, 'Cannot delete a joined employee application. Use Exit Management.');
    }
    await db.delete(applications).where(eq(applications.id, id));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Unable to delete application.');
  }
});

// 10. Interview rounds
const roundSchema = z.object({
  roundType: z.enum(['Internal', 'L1', 'L2', 'L3', 'Manager', 'HR']),
  scheduledAt: z.string().trim().max(60).optional().nullable(),
  interviewerName: z.string().trim().max(120).optional().nullable(),
  meetingMode: z.string().trim().max(40).optional().nullable(),
  status: z.string().trim().min(1).max(60),
  feedback: z.string().trim().max(1500).optional().nullable(),
});

app.post('/api/applications/:id/rounds', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    const body = roundSchema.parse(req.body);
    const roundMod = body.roundType === 'Internal' ? 'internal_interviews' : 'client_interviews';
    assertPerm(perms, roundMod, 'edit');
    const id = parsePositiveId(req.params.id);
    const [existingApp] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .limit(1);
    if (!existingApp) throw new HttpError(404, 'Application not found.');
    if (perms[roundMod].dataScope !== 'all' && existingApp.ownerUserId !== currentUser.id) {
      throw new HttpError(403, 'Not authorized for this candidate.');
    }
    const [round] = await db
      .insert(interviewRounds)
      .values({
        applicationId: id,
        roundType: body.roundType,
        scheduledAt: body.scheduledAt ?? null,
        interviewerName: body.interviewerName ?? null,
        meetingMode: body.meetingMode || 'Video Call',
        status: body.status,
        feedback: body.feedback ?? null,
        createdByUserId: currentUser.id,
      })
      .returning();

    // Update parent screening / client stage status gracefully
    let nextScreening = existingApp.internalScreening;
    let nextClientStage = existingApp.clientStageStatus;
    let nextShared = existingApp.sharedWithClient;
    if (body.roundType === 'Internal') {
      if (body.status === 'Scheduled') nextScreening = 'Scheduled';
      if (body.status === 'Completed - Selected') nextScreening = 'Screen Select';
      if (body.status === 'Completed - Rejected') nextScreening = 'Screen Reject';
    } else {
      nextShared = 'Yes';
      if (body.status === 'Scheduled') nextClientStage = 'Interview Scheduled';
      else if (body.status === 'Feedback Pending') nextClientStage = 'Interviewed - Feedback Pending';
      else if (body.status === 'Completed - Rejected') {
        nextClientStage = body.roundType === 'L1' ? 'L1 Reject' : 'L2 Reject';
      } else if (body.status === 'Completed - Selected') {
        if (body.roundType === 'L1') nextClientStage = 'L1 Select';
        else if (body.roundType === 'L2') nextClientStage = 'L2 Select';
        else if (body.roundType === 'HR') nextClientStage = 'Final Select';
        else nextClientStage = 'L3 / Manager Select';
      }
    }

    const [offerRow] = await db
      .select()
      .from(offers)
      .where(eq(offers.applicationId, id))
      .limit(1);
    const [empRow] = await db
      .select()
      .from(employees)
      .where(eq(employees.applicationId, id))
      .limit(1);

    const nextStage = deriveCanonicalStage({
      step1Status: existingApp.step1Status,
      internalScreening: nextScreening,
      sharedWithClient: nextShared,
      clientStageStatus: nextClientStage,
      offerStatus: offerRow?.acceptanceStatus,
      hasEmployee: Boolean(empRow),
    });

    await db
      .update(applications)
      .set({
        internalScreening: nextScreening,
        sharedWithClient: nextShared,
        sharedWithClientDate: existingApp.sharedWithClientDate || (nextShared === 'Yes' ? todayIso() : null),
        clientStageStatus: nextClientStage,
        currentStage: nextStage,
        updatedAt: new Date(),
      })
      .where(eq(applications.id, id));

    await logActivity({
      entityType: 'application',
      entityId: id,
      action: 'round_logged',
      actorUserId: currentUser.id,
      summary: `Logged ${body.roundType} round (${body.status})`,
    });

    res.status(201).json({ round });
  } catch (error) {
    handleRouteError(res, error, 'Unable to save interview round.');
  }
});

app.delete('/api/rounds/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    const id = parsePositiveId(req.params.id);
    const [round] = await db
      .select()
      .from(interviewRounds)
      .where(eq(interviewRounds.id, id))
      .limit(1);
    if (!round) throw new HttpError(404, 'Interview round not found.');
    const roundMod = round.roundType === 'Internal' ? 'internal_interviews' : 'client_interviews';
    assertPerm(perms, roundMod, 'edit');
    const [appRow] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, round.applicationId))
      .limit(1);
    if (!appRow) throw new HttpError(404, 'Application not found.');
    if (perms[roundMod].dataScope !== 'all' && appRow.ownerUserId !== currentUser.id) {
      throw new HttpError(403, 'Not authorized.');
    }
    await db.delete(interviewRounds).where(eq(interviewRounds.id, id));
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Unable to delete round.');
  }
});

// 11. Offers & Pre-Onboarding DOJ Tracking
app.get('/api/offers', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'offers', 'view');
    const isAdmin = perms.offers.dataScope === 'all';

    const rows = await db
      .select({
        offerId: offers.id,
        applicationId: applications.id,
        candidateId: candidates.id,
        candidateName: candidates.fullName,
        primaryPhone: candidates.primaryPhone,
        email: candidates.email,
        clientName: clients.name,
        profileName: openings.profileName,
        hiringManager: openings.hiringManager,
        ownerName: users.fullName,
        ownerUserId: applications.ownerUserId,
        currentStage: applications.currentStage,
        clientStageStatus: applications.clientStageStatus,
        expectedCtc: candidates.expectedCtc,
        offeredTotalCtc: offers.offeredTotalCtc,
        offeredFixedCtc: offers.offeredFixedCtc,
        offeredVariableCtc: offers.offeredVariableCtc,
        offerReleasedDate: offers.offerReleasedDate,
        acceptanceStatus: offers.acceptanceStatus,
        expectedDoj: offers.expectedDoj,
        actualDoj: offers.actualDoj,
        docsCollected: offers.docsCollected,
        mailAckReceived: offers.mailAckReceived,
        bgvStatus: offers.bgvStatus,
        remarks: offers.remarks,
        employeeId: employees.id,
        employeeCode: employees.employeeCode,
      })
      .from(applications)
      .innerJoin(candidates, eq(applications.candidateId, candidates.id))
      .innerJoin(openings, eq(applications.openingId, openings.id))
      .innerJoin(clients, eq(openings.clientId, clients.id))
      .innerJoin(users, eq(applications.ownerUserId, users.id))
      .leftJoin(offers, eq(offers.applicationId, applications.id))
      .leftJoin(employees, eq(employees.applicationId, applications.id))
      .where(
        and(
          isAdmin ? undefined : eq(applications.ownerUserId, currentUser.id),
          sql`(${offers.id} IS NOT NULL OR ${applications.currentStage} = 'Selected' OR ${applications.currentStage} = 'Offer Stage')`,
        ),
      )
      .orderBy(desc(applications.updatedAt));

    res.json({
      offers: rows.map((r) => ({
        ...r,
        expectedCtc: toNumOrNull(r.expectedCtc),
        offeredTotalCtc: toNumOrNull(r.offeredTotalCtc),
        offeredFixedCtc: toNumOrNull(r.offeredFixedCtc),
        offeredVariableCtc: toNumOrNull(r.offeredVariableCtc),
      })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load offers queue.');
  }
});

const offerSchema = z.object({
  offeredTotalCtc: z.union([z.number(), z.string()]).optional().nullable(),
  offeredFixedCtc: z.union([z.number(), z.string()]).optional().nullable(),
  offeredVariableCtc: z.union([z.number(), z.string()]).optional().nullable(),
  offerReleasedDate: z.string().trim().max(30).optional().nullable(),
  acceptanceStatus: z.enum([
    'Draft',
    'Released',
    'Counter Offer',
    'Accepted',
    'Declined',
    'Backed Out',
  ]),
  expectedDoj: z.string().trim().max(30).optional().nullable(),
  actualDoj: z.string().trim().max(30).optional().nullable(),
  docsCollected: z.boolean().optional(),
  mailAckReceived: z.boolean().optional(),
  bgvStatus: z.enum(['Pending', 'In Progress', 'Cleared', 'Flagged']).optional(),
  remarks: z.string().trim().max(1000).optional().nullable(),
});

app.put('/api/applications/:id/offer', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'offers', 'edit');
    const id = parsePositiveId(req.params.id);
    const [existingApp] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .limit(1);
    if (!existingApp) throw new HttpError(404, 'Application not found.');
    if (perms.offers.dataScope !== 'all' && existingApp.ownerUserId !== currentUser.id) {
      throw new HttpError(403, 'Not authorized.');
    }

    const body = offerSchema.parse(req.body);

    const [saved] = await db
      .insert(offers)
      .values({
        applicationId: id,
        offeredTotalCtc: toDecStr(body.offeredTotalCtc),
        offeredFixedCtc: toDecStr(body.offeredFixedCtc),
        offeredVariableCtc: toDecStr(body.offeredVariableCtc),
        offerReleasedDate: parseSafeDate(body.offerReleasedDate) || todayIso(),
        acceptanceStatus: body.acceptanceStatus,
        expectedDoj: parseSafeDate(body.expectedDoj),
        actualDoj: parseSafeDate(body.actualDoj),
        docsCollected: body.docsCollected ?? false,
        mailAckReceived: body.mailAckReceived ?? false,
        bgvStatus: body.bgvStatus || 'Pending',
        remarks: body.remarks ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: offers.applicationId,
        set: {
          offeredTotalCtc: toDecStr(body.offeredTotalCtc),
          offeredFixedCtc: toDecStr(body.offeredFixedCtc),
          offeredVariableCtc: toDecStr(body.offeredVariableCtc),
          offerReleasedDate: parseSafeDate(body.offerReleasedDate),
          acceptanceStatus: body.acceptanceStatus,
          expectedDoj: parseSafeDate(body.expectedDoj),
          actualDoj: parseSafeDate(body.actualDoj),
          docsCollected: body.docsCollected ?? false,
          mailAckReceived: body.mailAckReceived ?? false,
          bgvStatus: body.bgvStatus || 'Pending',
          remarks: body.remarks ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    const [empRow] = await db
      .select()
      .from(employees)
      .where(eq(employees.applicationId, id))
      .limit(1);

    const nextStage = deriveCanonicalStage({
      step1Status: existingApp.step1Status,
      internalScreening: existingApp.internalScreening,
      sharedWithClient: existingApp.sharedWithClient,
      clientStageStatus: existingApp.clientStageStatus,
      offerStatus: body.acceptanceStatus,
      hasEmployee: Boolean(empRow),
    });

    await db
      .update(applications)
      .set({
        currentStage: nextStage,
        updatedAt: new Date(),
      })
      .where(eq(applications.id, id));

    await logActivity({
      entityType: 'application',
      entityId: id,
      action: 'offer_updated',
      actorUserId: currentUser.id,
      summary: `Offer status set to "${body.acceptanceStatus}"`,
    });

    res.json({ offer: saved, currentStage: nextStage });
  } catch (error) {
    handleRouteError(res, error, 'Unable to save offer.');
  }
});

// 12. Atomic convert offer -> Joined Employee
const markJoinedSchema = z.object({
  doj: z.string().trim().min(4, 'Joining date is required.'),
  finalCtc: z.union([z.number(), z.string()]).optional().nullable(),
  location: z.string().trim().max(120).optional().nullable(),
  workMode: z.string().trim().max(40).optional().nullable(),
});

app.post('/api/applications/:id/mark-joined', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'offers', 'edit');
    const id = parsePositiveId(req.params.id);
    const body = markJoinedSchema.parse(req.body);
    const doj = parseSafeDate(body.doj);
    if (!doj) throw new HttpError(400, 'Please enter a valid joining date.');

    const [existingApp] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .limit(1);
    if (!existingApp) throw new HttpError(404, 'Application not found.');
    if (perms.offers.dataScope !== 'all' && existingApp.ownerUserId !== currentUser.id) {
      throw new HttpError(403, 'Not authorized.');
    }

    const [existingEmp] = await db
      .select()
      .from(employees)
      .where(eq(employees.applicationId, id))
      .limit(1);
    if (existingEmp) {
      res.status(409).json({ error: 'Candidate is already recorded as a joined employee.' });
      return;
    }

    const [opening] = await db
      .select()
      .from(openings)
      .where(eq(openings.id, existingApp.openingId))
      .limit(1);
    const [offerRow] = await db
      .select()
      .from(offers)
      .where(eq(offers.applicationId, id))
      .limit(1);

    const code = await generateEmployeeCode();
    const finalCtc = toDecStr(body.finalCtc) ?? offerRow?.offeredTotalCtc ?? null;

    const [emp] = await db
      .insert(employees)
      .values({
        employeeCode: code,
        applicationId: id,
        candidateId: existingApp.candidateId,
        clientId: opening.clientId,
        openingId: opening.id,
        recruiterUserId: existingApp.ownerUserId,
        hiringManager: opening.hiringManager,
        designation: opening.profileName,
        doj,
        finalCtc,
        workMode: body.workMode || opening.workMode || 'Hybrid',
        location: body.location || opening.jobLocation || null,
        status: 'Active',
      })
      .returning();

    if (offerRow) {
      await db
        .update(offers)
        .set({ actualDoj: doj, acceptanceStatus: 'Accepted', updatedAt: new Date() })
        .where(eq(offers.id, offerRow.id));
    }

    await db
      .update(applications)
      .set({ currentStage: 'Joined', updatedAt: new Date() })
      .where(eq(applications.id, id));

    await logActivity({
      entityType: 'application',
      entityId: id,
      action: 'joined',
      actorUserId: currentUser.id,
      summary: `Converted to Joined Employee (${code}) with DOJ ${doj}`,
    });

    res.status(201).json({ employee: emp });
  } catch (error) {
    handleRouteError(res, error, 'Unable to mark candidate as joined.');
  }
});

// 13. Joined Employees module
app.get('/api/employees', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'joined', 'view');
    const isAdmin = perms.joined.dataScope === 'all';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const conditions = [];
    if (!isAdmin) conditions.push(eq(employees.recruiterUserId, currentUser.id));
    if (statusFilter && statusFilter !== 'All') conditions.push(eq(employees.status, statusFilter));

    const rows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        applicationId: employees.applicationId,
        candidateId: employees.candidateId,
        candidateName: candidates.fullName,
        primaryPhone: candidates.primaryPhone,
        email: candidates.email,
        clientId: employees.clientId,
        clientName: clients.name,
        openingId: employees.openingId,
        designation: employees.designation,
        hiringManager: employees.hiringManager,
        recruiterUserId: employees.recruiterUserId,
        recruiterName: users.fullName,
        doj: employees.doj,
        finalCtc: employees.finalCtc,
        workMode: employees.workMode,
        location: employees.location,
        status: employees.status,
        exitId: exits.id,
        officialLwd: exits.officialLwd,
        fnfStatus: exits.fnfStatus,
      })
      .from(employees)
      .innerJoin(candidates, eq(employees.candidateId, candidates.id))
      .innerJoin(clients, eq(employees.clientId, clients.id))
      .innerJoin(users, eq(employees.recruiterUserId, users.id))
      .leftJoin(exits, eq(exits.employeeId, employees.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(employees.doj));

    res.json({
      employees: rows.map((r) => ({
        ...r,
        finalCtc: toNumOrNull(r.finalCtc),
      })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load joined employees.');
  }
});

// 14. Exit Management module
app.get('/api/exits', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'exits', 'view');
    const isAdmin = perms.exits.dataScope === 'all';

    const rows = await db
      .select({
        id: exits.id,
        employeeId: employees.id,
        employeeCode: employees.employeeCode,
        candidateName: candidates.fullName,
        clientId: employees.clientId,
        clientName: clients.name,
        openingId: employees.openingId,
        designation: employees.designation,
        hiringManager: employees.hiringManager,
        recruiterUserId: employees.recruiterUserId,
        recruiterName: users.fullName,
        doj: employees.doj,
        finalCtc: employees.finalCtc,
        resignationDate: exits.resignationDate,
        exitType: exits.exitType,
        exitReason: exits.exitReason,
        officialLwd: exits.officialLwd,
        actualLwd: exits.actualLwd,
        noticeServedDays: exits.noticeServedDays,
        assetsReturned: exits.assetsReturned,
        fnfStatus: exits.fnfStatus,
        handoverNotes: exits.handoverNotes,
        replacementOpeningId: exits.replacementOpeningId,
        employeeStatus: employees.status,
      })
      .from(exits)
      .innerJoin(employees, eq(exits.employeeId, employees.id))
      .innerJoin(candidates, eq(employees.candidateId, candidates.id))
      .innerJoin(clients, eq(employees.clientId, clients.id))
      .innerJoin(users, eq(employees.recruiterUserId, users.id))
      .where(isAdmin ? undefined : eq(employees.recruiterUserId, currentUser.id))
      .orderBy(desc(exits.resignationDate));

    res.json({
      exits: rows.map((r) => ({ ...r, finalCtc: toNumOrNull(r.finalCtc) })),
    });
  } catch (error) {
    handleRouteError(res, error, 'Unable to load exits.');
  }
});

const exitSchema = z.object({
  resignationDate: z.string().trim().min(4),
  exitType: z.enum(['Voluntary', 'Terminated', 'Contract End', 'Client Ramp-Down', 'Absconding']),
  exitReason: z.string().trim().max(500).optional().nullable(),
  officialLwd: z.string().trim().max(30).optional().nullable(),
  actualLwd: z.string().trim().max(30).optional().nullable(),
  noticeServedDays: z.union([z.number(), z.string()]).optional().nullable(),
  assetsReturned: z.boolean().optional(),
  fnfStatus: z.enum(['Pending', 'In Progress', 'Settled']).optional(),
  handoverNotes: z.string().trim().max(1000).optional().nullable(),
  createReplacementOpening: z.boolean().optional(),
});

app.post('/api/employees/:id/exit', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'exits', 'edit');
    const empId = parsePositiveId(req.params.id);
    const body = exitSchema.parse(req.body);

    const [emp] = await db.select().from(employees).where(eq(employees.id, empId)).limit(1);
    if (!emp) throw new HttpError(404, 'Employee not found.');
    if (perms.exits.dataScope !== 'all' && emp.recruiterUserId !== currentUser.id) {
      throw new HttpError(403, 'Not authorized.');
    }

    const [cand] = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, emp.candidateId))
      .limit(1);

    let replacementOpeningId: number | null = null;
    if (body.createReplacementOpening) {
      const [origOpening] = await db
        .select()
        .from(openings)
        .where(eq(openings.id, emp.openingId))
        .limit(1);
      const firstName = (cand?.fullName || 'Employee').split(' ')[0];
      const [rep] = await db
        .insert(openings)
        .values({
          clientId: emp.clientId,
          profileName: `${emp.designation} (${firstName} Replacement)`,
          hiringManager: emp.hiringManager,
          requiredSkills: origOpening?.requiredSkills ?? null,
          jobLocation: emp.location,
          workMode: emp.workMode,
          headcount: 1,
          budgetMaxLpa: emp.finalCtc,
          status: 'Open',
          replacementForEmployeeId: emp.id,
          createdByUserId: currentUser.id,
        })
        .returning();
      replacementOpeningId = rep.id;
    }

    const actualLwd = parseSafeDate(body.actualLwd);
    const nextEmpStatus = actualLwd && actualLwd <= todayIso() ? 'Exited' : 'Serving Notice';

    const [createdExit] = await db
      .insert(exits)
      .values({
        employeeId: emp.id,
        resignationDate: parseSafeDate(body.resignationDate) || todayIso(),
        exitType: body.exitType,
        exitReason: body.exitReason ?? null,
        officialLwd: parseSafeDate(body.officialLwd),
        actualLwd,
        noticeServedDays:
          parseSafeNumber(body.noticeServedDays) !== null
            ? Math.round(parseSafeNumber(body.noticeServedDays)!)
            : null,
        assetsReturned: body.assetsReturned ?? false,
        fnfStatus: body.fnfStatus || 'Pending',
        handoverNotes: body.handoverNotes ?? null,
        replacementOpeningId,
        createdByUserId: currentUser.id,
      })
      .returning();

    await db
      .update(employees)
      .set({ status: nextEmpStatus, updatedAt: new Date() })
      .where(eq(employees.id, emp.id));

    await logActivity({
      entityType: 'exit',
      entityId: createdExit.id,
      action: 'created',
      actorUserId: currentUser.id,
      summary: `Initiated exit for ${cand?.fullName ?? emp.employeeCode} (${nextEmpStatus})`,
    });

    res.status(201).json({ exit: createdExit, replacementOpeningId });
  } catch (error: unknown) {
    const pgErr = error as { code?: string };
    if (pgErr?.code === '23505') {
      res.status(409).json({ error: 'Exit record already exists for this employee.' });
      return;
    }
    handleRouteError(res, error, 'Unable to initiate exit.');
  }
});

app.patch('/api/exits/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'exits', 'edit');
    const exitId = parsePositiveId(req.params.id);
    const body = exitSchema.partial().parse(req.body);

    const [existing] = await db.select().from(exits).where(eq(exits.id, exitId)).limit(1);
    if (!existing) throw new HttpError(404, 'Exit record not found.');
    const [emp] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, existing.employeeId))
      .limit(1);
    if (!emp) throw new HttpError(404, 'Employee not found.');
    if (perms.exits.dataScope !== 'all' && emp.recruiterUserId !== currentUser.id) {
      throw new HttpError(403, 'Not authorized.');
    }

    const nextActualLwd =
      body.actualLwd !== undefined ? parseSafeDate(body.actualLwd) : existing.actualLwd;

    const [updated] = await db
      .update(exits)
      .set({
        ...(body.resignationDate
          ? { resignationDate: parseSafeDate(body.resignationDate) || existing.resignationDate }
          : {}),
        ...(body.exitType ? { exitType: body.exitType } : {}),
        ...(body.exitReason !== undefined ? { exitReason: body.exitReason } : {}),
        ...(body.officialLwd !== undefined ? { officialLwd: parseSafeDate(body.officialLwd) } : {}),
        actualLwd: nextActualLwd,
        ...(body.noticeServedDays !== undefined
          ? {
              noticeServedDays:
                parseSafeNumber(body.noticeServedDays) !== null
                  ? Math.round(parseSafeNumber(body.noticeServedDays)!)
                  : null,
            }
          : {}),
        ...(body.assetsReturned !== undefined ? { assetsReturned: body.assetsReturned } : {}),
        ...(body.fnfStatus ? { fnfStatus: body.fnfStatus } : {}),
        ...(body.handoverNotes !== undefined ? { handoverNotes: body.handoverNotes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(exits.id, exitId))
      .returning();

    const nextEmpStatus =
      nextActualLwd && nextActualLwd <= todayIso() ? 'Exited' : 'Serving Notice';
    await db
      .update(employees)
      .set({ status: nextEmpStatus, updatedAt: new Date() })
      .where(eq(employees.id, emp.id));

    await logActivity({
      entityType: 'exit',
      entityId: exitId,
      action: 'updated',
      actorUserId: currentUser.id,
      summary: `Updated exit settlement (${updated.fnfStatus}, ${nextEmpStatus})`,
    });

    res.json({ exit: updated, employeeStatus: nextEmpStatus });
  } catch (error) {
    handleRouteError(res, error, 'Unable to update exit record.');
  }
});

app.post(
  '/api/exits/:id/create-replacement',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const currentUser = await resolveCurrentUser(req);
      const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
      assertPerm(perms, 'exits', 'edit');
      const exitId = parsePositiveId(req.params.id);
      const [exitRow] = await db.select().from(exits).where(eq(exits.id, exitId)).limit(1);
      if (!exitRow) throw new HttpError(404, 'Exit record not found.');
      if (exitRow.replacementOpeningId) {
        res.status(409).json({ error: 'Replacement opening already linked.' });
        return;
      }
      const [emp] = await db
        .select()
        .from(employees)
        .where(eq(employees.id, exitRow.employeeId))
        .limit(1);
      if (!emp) throw new HttpError(404, 'Employee not found.');
      if (perms.exits.dataScope !== 'all' && emp.recruiterUserId !== currentUser.id) {
        throw new HttpError(403, 'Not authorized.');
      }
      const [cand] = await db
        .select()
        .from(candidates)
        .where(eq(candidates.id, emp.candidateId))
        .limit(1);
      const [origOpening] = await db
        .select()
        .from(openings)
        .where(eq(openings.id, emp.openingId))
        .limit(1);

      const firstName = (cand?.fullName || 'Employee').split(' ')[0];
      const [rep] = await db
        .insert(openings)
        .values({
          clientId: emp.clientId,
          profileName: `${emp.designation} (${firstName} Replacement)`,
          hiringManager: emp.hiringManager,
          requiredSkills: origOpening?.requiredSkills ?? null,
          jobLocation: emp.location,
          workMode: emp.workMode,
          headcount: 1,
          budgetMaxLpa: emp.finalCtc,
          status: 'Open',
          replacementForEmployeeId: emp.id,
          createdByUserId: currentUser.id,
        })
        .returning();

      await db
        .update(exits)
        .set({ replacementOpeningId: rep.id, updatedAt: new Date() })
        .where(eq(exits.id, exitId));

      res.status(201).json({ opening: rep });
    } catch (error) {
      handleRouteError(res, error, 'Unable to create replacement opening.');
    }
  },
);

// 15. Bulk Master CSV Import (supports 81-column New_ALL Master Sourcing format)
const importRowSchema = z.object({
  client: z.string().trim().optional(),
  profileName: z.string().trim().optional(),
  managerName: z.string().trim().optional(),
  skillCombination: z.string().trim().optional(),
  resumeSource: z.string().trim().optional(),
  sourcedDate: z.string().trim().optional(),
  calledDate: z.string().trim().optional(),
  step1Status: z.string().trim().optional(),
  step2Detailed: z.string().trim().optional(),
  internalScreening: z.string().trim().optional(),
  sharedWithClient: z.string().trim().optional(),
  clientStageStatus: z.string().trim().optional(),
  sharedWithClientDate: z.string().trim().optional(),
  jobLocation: z.string().trim().optional(),
  gender: z.string().trim().optional(),
  candidateName: z.string().trim().min(1),
  primaryPhone: z.string().trim(),
  secondaryPhone: z.string().trim().optional(),
  email: z.string().trim().optional(),
  totalExpYears: z.string().trim().optional(),
  totalCtc: z.string().trim().optional(),
  fixedCtc: z.string().trim().optional(),
  variableCtc: z.string().trim().optional(),
  expectedCtc: z.string().trim().optional(),
  officialNoticeDays: z.string().trim().optional(),
  canJoinIn: z.string().trim().optional(),
  npBuybackDays: z.string().trim().optional(),
  lastWorkingDay: z.string().trim().optional(),
  reasonForChange: z.string().trim().optional(),
  workingStatus: z.string().trim().optional(),
  workingMode: z.string().trim().optional(),
  currentLocation: z.string().trim().optional(),
  hometown: z.string().trim().optional(),
  holdingOfferRemarks: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
  commSkillsRating: z.string().trim().optional(),
  dojLastCompany: z.string().trim().optional(),
  mailAckStatus: z.string().trim().optional(),
  dob: z.string().trim().optional(),
  maxEducation: z.string().trim().optional(),
  major: z.string().trim().optional(),
  comments: z.string().trim().optional(),
  skills: z
    .array(
      z.object({
        skillName: z.string().trim(),
        yearsExp: z.string().trim().optional().nullable(),
      }),
    )
    .optional(),
});

app.post('/api/import/csv', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'import', 'edit');
    const parsed = z.object({ rows: z.array(importRowSchema).min(1).max(500) }).parse(req.body);

    const existingClients = await db.select().from(clients);
    const clientCache = new Map(existingClients.map((c) => [c.name.toLowerCase(), c.id]));

    const existingOpenings = await db.select().from(openings);
    const openingCache = new Map(
      existingOpenings.map((o) => [`${o.clientId}::${o.profileName.toLowerCase()}`, o.id]),
    );

    const existingPhones = new Set<string>();
    const existingEmails = new Set<string>();
    const existingCandContacts = await db
      .select({
        phoneNormalized: candidates.phoneNormalized,
        emailNormalized: candidates.emailNormalized,
      })
      .from(candidates);
    for (const c of existingCandContacts) {
      if (c.phoneNormalized) existingPhones.add(c.phoneNormalized);
      if (c.emailNormalized) existingEmails.add(c.emailNormalized);
    }

    let imported = 0;
    let skippedDuplicates = 0;
    let skippedInvalid = 0;
    const duplicateNames: string[] = [];

    for (const row of parsed.rows) {
      const phoneNorm = normalizePhone(row.primaryPhone);
      const emailNorm = normalizeEmail(row.email);
      if (phoneNorm.length < 7 && !emailNorm.includes('@')) {
        skippedInvalid += 1;
        continue;
      }

      if (
        (phoneNorm.length >= 7 && existingPhones.has(phoneNorm)) ||
        (emailNorm.includes('@') && existingEmails.has(emailNorm))
      ) {
        skippedDuplicates += 1;
        if (duplicateNames.length < 15) duplicateNames.push(row.candidateName);
        continue;
      }

      const clientName = (row.client || 'Unassigned').replace(/\s+/g, ' ').trim();
      let clientId = clientCache.get(clientName.toLowerCase());
      if (!clientId) {
        const [newClient] = await db
          .insert(clients)
          .values({ name: clientName, location: row.jobLocation || null })
          .onConflictDoNothing()
          .returning();
        if (newClient) {
          clientId = newClient.id;
        } else {
          const [found] = await db
            .select()
            .from(clients)
            .where(eq(clients.name, clientName))
            .limit(1);
          clientId = found.id;
        }
        clientCache.set(clientName.toLowerCase(), clientId);
      }

      const profileName = (row.profileName || 'General Sourcing Profile')
        .replace(/\n/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const opKey = `${clientId}::${profileName.toLowerCase()}`;
      let openingId = openingCache.get(opKey);
      if (!openingId) {
        const [newOp] = await db
          .insert(openings)
          .values({
            clientId,
            profileName,
            hiringManager: row.managerName || null,
            requiredSkills: row.skillCombination || null,
            jobLocation: row.jobLocation || null,
            workMode: 'Hybrid',
            headcount: 1,
            status: 'Open',
            createdByUserId: currentUser.id,
          })
          .returning();
        openingId = newOp.id;
        openingCache.set(opKey, openingId);
      }

      const [newCand] = await db
        .insert(candidates)
        .values({
          fullName: row.candidateName.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim(),
          gender: row.gender || null,
          primaryPhone: row.primaryPhone || '—',
          secondaryPhone: row.secondaryPhone || null,
          phoneNormalized: phoneNorm || `EMAIL-${Date.now()}-${imported}`,
          secondaryPhoneNormalized: normalizePhone(row.secondaryPhone) || null,
          email: row.email?.trim() || null,
          emailNormalized: emailNorm || null,
          dob: parseSafeDate(row.dob),
          maxEducation: row.maxEducation || null,
          major: row.major || null,
          totalExpYears: toDecStr(row.totalExpYears),
          currentTotalCtc: toDecStr(row.totalCtc),
          currentFixedCtc: toDecStr(row.fixedCtc),
          currentVariableCtc: toDecStr(row.variableCtc),
          expectedCtc: toDecStr(row.expectedCtc),
          officialNoticeDays:
            parseSafeNumber(row.officialNoticeDays) !== null
              ? Math.round(parseSafeNumber(row.officialNoticeDays)!)
              : null,
          canJoinIn: row.canJoinIn || null,
          npBuybackDays:
            parseSafeNumber(row.npBuybackDays) !== null
              ? Math.round(parseSafeNumber(row.npBuybackDays)!)
              : null,
          lastWorkingDay: parseSafeDate(row.lastWorkingDay),
          reasonForChange: row.reasonForChange?.replace(/\n/g, ' ').trim() || null,
          workingStatus: row.workingStatus || null,
          workingMode: row.workingMode || null,
          currentLocation: row.currentLocation || null,
          hometown: row.hometown || null,
          holdingOfferRemarks: row.holdingOfferRemarks || null,
          commSkillsRating: toDecStr(row.commSkillsRating),
          dojLastCompany: parseSafeDate(row.dojLastCompany),
          mailAckStatus: row.mailAckStatus || 'Pending',
          generalRemarks: row.remarks || null,
          resumeSource: row.resumeSource || 'Old Data',
          ownerUserId: currentUser.id,
          uploadedByUserId: currentUser.id,
          modifiedByUserId: currentUser.id,
        })
        .returning();

      if (phoneNorm.length >= 7) existingPhones.add(phoneNorm);
      if (emailNorm.includes('@')) existingEmails.add(emailNorm);

      if (row.skills?.length) {
        const cleanedSkills = row.skills
          .filter((s) => s.skillName.trim().length > 0)
          .map((s) => ({
            candidateId: newCand.id,
            skillName: sanitizeSkillTypo(s.skillName),
            yearsExp: toDecStr(s.yearsExp),
          }));
        if (cleanedSkills.length > 0) await db.insert(candidateSkills).values(cleanedSkills);
      }

      const step1 = row.step1Status || 'Interested';
      const scr = row.internalScreening || 'NA';
      const shared = row.sharedWithClient || 'NA';
      const cs = row.clientStageStatus || 'NA';

      const stage = deriveCanonicalStage({
        step1Status: step1,
        internalScreening: scr,
        sharedWithClient: shared,
        clientStageStatus: cs,
      });

      await db.insert(applications).values({
        candidateId: newCand.id,
        openingId,
        ownerUserId: currentUser.id,
        callByUserId: currentUser.id,
        sourcedDate: parseSafeDate(row.sourcedDate) || todayIso(),
        calledDate: parseSafeDate(row.calledDate),
        step1Status: step1,
        step2Detailed: row.step2Detailed || null,
        internalScreening: scr,
        sharedWithClient: shared,
        sharedWithClientDate: parseSafeDate(row.sharedWithClientDate),
        clientStageStatus: cs,
        currentStage: stage,
        comments: row.comments || null,
      });

      imported += 1;
    }

    res.json({
      imported,
      skippedDuplicates,
      skippedInvalid,
      duplicateNames,
    });
  } catch (error) {
    handleRouteError(res, error, 'Bulk CSV import failed.');
  }
});

// 16. Export role-scoped Master CSV matching New_ALL Master Sourcing
app.get('/api/export/csv', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const currentUser = await resolveCurrentUser(req);
    const perms = await getUserEffectivePermissions(currentUser.id, currentUser.role);
    assertPerm(perms, 'candidates', 'export');
    const isAdmin = perms.candidates.dataScope === 'all';

    const rows = await db
      .select({
        candidateId: candidates.id,
        clientName: clients.name,
        profileName: openings.profileName,
        hiringManager: openings.hiringManager,
        resumeSource: candidates.resumeSource,
        sourcedDate: applications.sourcedDate,
        calledDate: applications.calledDate,
        ownerName: users.fullName,
        step1Status: applications.step1Status,
        step2Detailed: applications.step2Detailed,
        internalScreening: applications.internalScreening,
        sharedWithClient: applications.sharedWithClient,
        clientStageStatus: applications.clientStageStatus,
        sharedWithClientDate: applications.sharedWithClientDate,
        currentStage: applications.currentStage,
        jobLocation: openings.jobLocation,
        gender: candidates.gender,
        candidateName: candidates.fullName,
        primaryPhone: candidates.primaryPhone,
        secondaryPhone: candidates.secondaryPhone,
        email: candidates.email,
        totalExpYears: candidates.totalExpYears,
        totalCtc: candidates.currentTotalCtc,
        fixedCtc: candidates.currentFixedCtc,
        variableCtc: candidates.currentVariableCtc,
        expectedCtc: candidates.expectedCtc,
        officialNoticeDays: candidates.officialNoticeDays,
        canJoinIn: candidates.canJoinIn,
        npBuybackDays: candidates.npBuybackDays,
        lastWorkingDay: candidates.lastWorkingDay,
        reasonForChange: candidates.reasonForChange,
        workingStatus: candidates.workingStatus,
        workingMode: candidates.workingMode,
        currentLocation: candidates.currentLocation,
        hometown: candidates.hometown,
        holdingOfferRemarks: candidates.holdingOfferRemarks,
        generalRemarks: candidates.generalRemarks,
        commSkillsRating: candidates.commSkillsRating,
        mailAckStatus: candidates.mailAckStatus,
        dob: candidates.dob,
        maxEducation: candidates.maxEducation,
        major: candidates.major,
        comments: applications.comments,
      })
      .from(applications)
      .innerJoin(candidates, eq(applications.candidateId, candidates.id))
      .innerJoin(openings, eq(applications.openingId, openings.id))
      .innerJoin(clients, eq(openings.clientId, clients.id))
      .innerJoin(users, eq(applications.ownerUserId, users.id))
      .where(isAdmin ? undefined : eq(applications.ownerUserId, currentUser.id))
      .orderBy(desc(applications.updatedAt));

    const header = [
      'Client',
      'Profile Name',
      'Manager Name',
      'Resume Source',
      'Date of Sourcing',
      'Date of Calling',
      'Sourced By',
      'Step 1 Status',
      'Step 2 Detailed',
      'Internal Screening',
      'Shared with Client',
      'Client Stage Status',
      'Shared with Client Date',
      'Pipeline Stage',
      'Job Location',
      'Gender',
      'Candidate Name',
      'Primary Contact No',
      'Secondary Contact No',
      'Email ID',
      'Total Experience',
      'Total CTC',
      'Fixed CTC',
      'Variable CTC',
      'Expected CTC',
      'Official Notice Period',
      'Can Join In',
      'NP Buyback Days',
      'Last Working Day',
      'Reason for Change',
      'Working Status',
      'Working Mode',
      'Current Location',
      'Hometown',
      'Holding Offer',
      'Remarks',
      'Comm Rating',
      'Mail Ack',
      'DOB',
      'Max Education',
      'Major',
      'Comments',
    ];

    const lines = [header.map(csvEscape).join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.clientName,
          r.profileName,
          r.hiringManager,
          r.resumeSource,
          r.sourcedDate,
          r.calledDate,
          r.ownerName,
          r.step1Status,
          r.step2Detailed,
          r.internalScreening,
          r.sharedWithClient,
          r.clientStageStatus,
          r.sharedWithClientDate,
          r.currentStage,
          r.jobLocation,
          r.gender,
          r.candidateName,
          r.primaryPhone,
          r.secondaryPhone,
          r.email,
          r.totalExpYears,
          r.totalCtc,
          r.fixedCtc,
          r.variableCtc,
          r.expectedCtc,
          r.officialNoticeDays,
          r.canJoinIn,
          r.npBuybackDays,
          r.lastWorkingDay,
          r.reasonForChange,
          r.workingStatus,
          r.workingMode,
          r.currentLocation,
          r.hometown,
          r.holdingOfferRemarks,
          r.generalRemarks,
          r.commSkillsRating,
          r.mailAckStatus,
          r.dob,
          r.maxEducation,
          r.major,
          r.comments,
        ]
          .map(csvEscape)
          .join(','),
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="recova_hr_export.csv"');
    res.send(lines.join('\n'));
  } catch (error) {
    handleRouteError(res, error, 'Unable to export CSV.');
  }
});

// Setup Vite in development or static dist in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Recova HR server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
