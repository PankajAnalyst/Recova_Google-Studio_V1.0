import type { Express, Response } from 'express';
import { desc, eq, asc } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  activityLogs,
  clients,
  employees,
  itDeployments,
  rateCards,
  userInvites,
  userPermissions,
  users,
} from '../db/schema.ts';
import { HttpError, logActivity, getOrCreateUser } from '../db/service.ts';
import { getUserEffectivePermissions } from '../db/rbac-service.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { csvEscape, parseSafeDate, parseSafeNumber } from '../shared/ats.ts';
import {
  DEPLOYMENT_STATUSES,
  EXP_SLABS,
  MODULE_KEYS,
  PAYMENT_TERMS_OPTIONS,
  ROLE_PRESET_KEYS,
  computeDeploymentMetrics,
  computeRateCardMetrics,
  normalizeRolePreset,
  type ModuleKey,
  type PermissionAction,
  type PermissionMap,
} from '../shared/rbac.ts';

function handleErr(res: Response, error: unknown, fallback = 'Request failed.') {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues[0]?.message || 'Invalid input.' });
    return;
  }
  console.error('Admin/Commercial route error:', error);
  res.status(500).json({ error: fallback });
}

function parseId(raw: string | string[]): number {
  const s = Array.isArray(raw) ? raw[0] : raw;
  const n = Number.parseInt(s, 10);
  if (!Number.isFinite(n) || n <= 0) throw new HttpError(400, 'Invalid record ID.');
  return n;
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export async function getAuthCtx(req: AuthRequest): Promise<{
  user: typeof users.$inferSelect;
  permissions: PermissionMap;
}> {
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
  const permissions = await getUserEffectivePermissions(user.id, user.role);
  return { user, permissions };
}

export function assertPerm(
  permissions: PermissionMap,
  moduleKey: ModuleKey,
  action: PermissionAction,
): void {
  const p = permissions[moduleKey];
  if (!p) throw new HttpError(403, `Access denied for module: ${moduleKey}`);
  const allowed =
    action === 'view'
      ? p.canView
      : action === 'edit'
        ? p.canEdit
        : action === 'delete'
          ? p.canDelete
          : p.canExport;
  if (!allowed) {
    throw new HttpError(403, `You do not have ${action} access to ${moduleKey}.`);
  }
}

const permissionOverrideSchema = z.object({
  moduleKey: z.enum(MODULE_KEYS as [ModuleKey, ...ModuleKey[]]),
  canView: z.boolean(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
  canExport: z.boolean(),
  dataScope: z.enum(['own', 'all']),
});

const updateAccessSchema = z.object({
  rolePreset: z.enum(ROLE_PRESET_KEYS as [string, ...string[]]),
  overrides: z.array(permissionOverrideSchema).optional(),
  resetOverrides: z.boolean().optional(),
});

const inviteSchema = z.object({
  email: z.string().trim().email('Valid email address is required.'),
  fullName: z.string().trim().min(1, 'Full name is required.').max(120),
  rolePreset: z.enum(ROLE_PRESET_KEYS as [string, ...string[]]),
  overrides: z.array(permissionOverrideSchema).optional(),
});

const statusSchema = z.object({
  isActive: z.boolean(),
});

const rateCardSchema = z.object({
  clientName: z.string().trim().min(1, 'Client is required.').max(100),
  skillSet: z.string().trim().min(1, 'Skill set is required.').max(400),
  expSlab: z.enum(EXP_SLABS),
  dailyRateInr: z.union([z.number(), z.string()]),
  billableDaysPerYear: z.union([z.number(), z.string()]).optional(),
  budgetLpa: z.union([z.number(), z.string()]),
  effectiveFrom: z.string().trim().max(30).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});

const deploymentSchema = z.object({
  employeeId: z.number().int().positive().optional().nullable(),
  rateCardId: z.number().int().positive().optional().nullable(),
  consultantName: z.string().trim().min(1, 'Consultant name is required.').max(150),
  clientName: z.string().trim().min(1, 'Client is required.').max(100),
  roleTitle: z.string().trim().min(1, 'Role / designation is required.').max(150),
  expSlab: z.enum(EXP_SLABS).optional(),
  dailyRateInr: z.union([z.number(), z.string()]),
  billableDaysPerMonth: z.union([z.number(), z.string()]).optional(),
  costCtcLpa: z.union([z.number(), z.string()]),
  poNumber: z.string().trim().max(80).optional().nullable(),
  poStartDate: z.string().trim().max(30).optional().nullable(),
  poEndDate: z.string().trim().max(30).optional().nullable(),
  billingStatus: z.enum(DEPLOYMENT_STATUSES).optional(),
  paymentTerms: z.enum(PAYMENT_TERMS_OPTIONS).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

const slabRank = new Map<string, number>(EXP_SLABS.map((s, i) => [s, i]));

export function registerAdminAndCommercialRoutes(app: Express): void {
  // =======================
  // ADMIN PANEL (RBAC)
  // =======================
  app.get('/api/admin/users', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'admin', 'view');

      const allUsers = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        })
        .from(users)
        .orderBy(asc(users.fullName));

      const allOverrides = await db.select().from(userPermissions);
      const ovByUser = new Map<number, typeof allOverrides>();
      for (const o of allOverrides) {
        const list = ovByUser.get(o.userId) ?? [];
        list.push(o);
        ovByUser.set(o.userId, list);
      }

      const enriched = await Promise.all(
        allUsers.map(async (u) => {
          const effective = await getUserEffectivePermissions(u.id, u.role);
          return {
            ...u,
            role: normalizeRolePreset(u.role),
            overrideCount: (ovByUser.get(u.id) ?? []).length,
            permissions: effective,
          };
        }),
      );

      const invites = await db
        .select()
        .from(userInvites)
        .orderBy(desc(userInvites.createdAt));

      res.json({ users: enriched, invites });
    } catch (error) {
      handleErr(res, error, 'Unable to load admin user directory.');
    }
  });

  app.put('/api/admin/users/:id/access', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'admin', 'edit');

      const targetId = parseId(req.params.id);
      const body = updateAccessSchema.parse(req.body);
      const targetPreset = normalizeRolePreset(body.rolePreset);

      const targetRows = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (targetRows.length === 0) throw new HttpError(404, 'User not found.');
      const target = targetRows[0];

      // Self-lockout safeguard: cannot strip own admin view/edit access
      if (target.id === ctx.user.id) {
        const adminOverride = body.overrides?.find((o) => o.moduleKey === 'admin');
        if (
          targetPreset !== 'admin' &&
          !(adminOverride && adminOverride.canView && adminOverride.canEdit)
        ) {
          throw new HttpError(400, 'You cannot remove your own Admin Panel access.');
        }
      }

      // Last-admin safeguard: ensure at least one active admin remains
      if (target.role === 'admin' && targetPreset !== 'admin') {
        const allAdmins = await db
          .select({ id: users.id, isActive: users.isActive })
          .from(users)
          .where(eq(users.role, 'admin'));
        const otherActiveAdmins = allAdmins.filter((a) => a.id !== target.id && a.isActive);
        if (otherActiveAdmins.length === 0) {
          throw new HttpError(400, 'At least one active Admin account must remain in the system.');
        }
      }

      await db
        .update(users)
        .set({ role: targetPreset, updatedAt: new Date() })
        .where(eq(users.id, targetId));

      if (body.resetOverrides) {
        await db.delete(userPermissions).where(eq(userPermissions.userId, targetId));
      } else if (body.overrides) {
        await db.delete(userPermissions).where(eq(userPermissions.userId, targetId));
        if (body.overrides.length > 0) {
          await db.insert(userPermissions).values(
            body.overrides.map((o) => ({
              userId: targetId,
              moduleKey: o.moduleKey,
              canView: o.canView,
              canEdit: o.canEdit,
              canDelete: o.canDelete,
              canExport: o.canExport,
              dataScope: o.dataScope,
              updatedByUserId: ctx.user.id,
              updatedAt: new Date(),
            })),
          );
        }
      }

      await logActivity({
        entityType: 'rbac',
        entityId: targetId,
        action: 'access_updated',
        actorUserId: ctx.user.id,
        summary: `Updated access for ${target.fullName} (preset: ${targetPreset}${
          body.resetOverrides ? ', overrides cleared' : `, ${body.overrides?.length ?? 0} overrides`
        })`,
      });

      const effective = await getUserEffectivePermissions(targetId, targetPreset);
      res.json({
        user: {
          ...target,
          role: targetPreset,
          permissions: effective,
        },
      });
    } catch (error) {
      handleErr(res, error, 'Unable to update user access.');
    }
  });

  app.patch('/api/admin/users/:id/status', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'admin', 'edit');

      const targetId = parseId(req.params.id);
      const body = statusSchema.parse(req.body);

      if (targetId === ctx.user.id && !body.isActive) {
        throw new HttpError(400, 'You cannot deactivate your own account.');
      }

      if (!body.isActive) {
        const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
        if (target?.role === 'admin' && target.isActive) {
          const allAdmins = await db
            .select({ id: users.id, isActive: users.isActive })
            .from(users)
            .where(eq(users.role, 'admin'));
          const otherActiveAdmins = allAdmins.filter((a) => a.id !== targetId && a.isActive);
          if (otherActiveAdmins.length === 0) {
            throw new HttpError(400, 'You cannot deactivate the last active Admin account.');
          }
        }
      }

      const [updated] = await db
        .update(users)
        .set({ isActive: body.isActive, updatedAt: new Date() })
        .where(eq(users.id, targetId))
        .returning();
      if (!updated) throw new HttpError(404, 'User not found.');

      await logActivity({
        entityType: 'rbac',
        entityId: targetId,
        action: body.isActive ? 'user_activated' : 'user_deactivated',
        actorUserId: ctx.user.id,
        summary: `${body.isActive ? 'Activated' : 'Deactivated'} user account ${updated.fullName} (${updated.email})`,
      });

      res.json({ user: updated });
    } catch (error) {
      handleErr(res, error, 'Unable to update user status.');
    }
  });

  app.post('/api/admin/invites', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'admin', 'edit');

      const body = inviteSchema.parse(req.body);
      const email = body.email.toLowerCase();
      const preset = normalizeRolePreset(body.rolePreset);

      const existingUser = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existingUser.length > 0) {
        throw new HttpError(
          409,
          'A user with this email already exists. Select them in the directory to edit access.',
        );
      }

      const [invite] = await db
        .insert(userInvites)
        .values({
          email,
          fullName: body.fullName,
          rolePreset: preset,
          permissionsJson: body.overrides ? JSON.stringify(body.overrides) : null,
          invitedByUserId: ctx.user.id,
        })
        .onConflictDoUpdate({
          target: userInvites.email,
          set: {
            fullName: body.fullName,
            rolePreset: preset,
            permissionsJson: body.overrides ? JSON.stringify(body.overrides) : null,
            invitedByUserId: ctx.user.id,
          },
        })
        .returning();

      await logActivity({
        entityType: 'rbac',
        entityId: invite.id,
        action: 'invite_created',
        actorUserId: ctx.user.id,
        summary: `Pre-assigned ${preset} access for ${body.fullName} (${email})`,
      });

      res.status(201).json({ invite });
    } catch (error) {
      handleErr(res, error, 'Unable to save pre-assigned access invite.');
    }
  });

  app.delete('/api/admin/invites/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'admin', 'delete');
      const id = parseId(req.params.id);
      const [deleted] = await db
        .delete(userInvites)
        .where(eq(userInvites.id, id))
        .returning();
      if (!deleted) throw new HttpError(404, 'Invite not found.');
      await logActivity({
        entityType: 'rbac',
        entityId: id,
        action: 'invite_removed',
        actorUserId: ctx.user.id,
        summary: `Removed pending invite for ${deleted.email}`,
      });
      res.json({ ok: true });
    } catch (error) {
      handleErr(res, error, 'Unable to delete invite.');
    }
  });

  app.get('/api/admin/audit-logs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'admin', 'view');

      const logs = await db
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
        .orderBy(desc(activityLogs.createdAt))
        .limit(60);

      res.json({ logs });
    } catch (error) {
      handleErr(res, error, 'Unable to load access audit logs.');
    }
  });

  // =======================
  // COMMERCIAL DATA: RATE CARDS MDB
  // =======================
  app.get('/api/commercial/rate-cards', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'view');

      const rows = await db
        .select()
        .from(rateCards)
        .orderBy(asc(rateCards.clientName), asc(rateCards.skillSet));

      const formatted = rows
        .map((r) => {
          const dailyRateInr = toNum(r.dailyRateInr);
          const budgetLpa = toNum(r.budgetLpa);
          const billableDaysPerYear = r.billableDaysPerYear || 264;
          const calc = computeRateCardMetrics(dailyRateInr, billableDaysPerYear, budgetLpa);
          return {
            id: r.id,
            clientName: r.clientName,
            clientId: r.clientId,
            skillSet: r.skillSet,
            expSlab: r.expSlab,
            dailyRateInr,
            billableDaysPerYear,
            budgetLpa,
            currency: r.currency,
            effectiveFrom: r.effectiveFrom,
            notes: r.notes,
            isActive: r.isActive,
            billAnnualLpa: calc.billAnnualLpa,
            monthlyBillingInr: calc.monthlyBillingInr,
            marginLpa: calc.marginLpa,
            marginPct: calc.marginPct,
            updatedAt: r.updatedAt,
          };
        })
        .sort((a, b) => {
          const c = a.clientName.localeCompare(b.clientName);
          if (c !== 0) return c;
          const s = a.skillSet.localeCompare(b.skillSet);
          if (s !== 0) return s;
          return (slabRank.get(a.expSlab) ?? 99) - (slabRank.get(b.expSlab) ?? 99);
        });

      res.json({ rateCards: formatted });
    } catch (error) {
      handleErr(res, error, 'Unable to load rate cards.');
    }
  });

  app.post('/api/commercial/rate-cards', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'edit');

      const body = rateCardSchema.parse(req.body);
      const dailyRateInr = parseSafeNumber(body.dailyRateInr);
      const budgetLpa = parseSafeNumber(body.budgetLpa);
      const billableDaysPerYear = Math.round(
        parseSafeNumber(body.billableDaysPerYear) ?? 264,
      );

      if (dailyRateInr === null || dailyRateInr < 0) {
        throw new HttpError(400, 'Enter a valid Daily Rate in INR.');
      }
      if (budgetLpa === null || budgetLpa < 0) {
        throw new HttpError(400, 'Enter a valid Budget in LPA.');
      }
      if (billableDaysPerYear < 1 || billableDaysPerYear > 366) {
        throw new HttpError(400, 'Billable days per year must be between 1 and 366.');
      }

      const clientMatch = await db
        .select({ id: clients.id })
        .from(clients)
        .where(eq(clients.name, body.clientName))
        .limit(1);

      const [created] = await db
        .insert(rateCards)
        .values({
          clientName: body.clientName,
          clientId: clientMatch[0]?.id ?? null,
          skillSet: body.skillSet,
          expSlab: body.expSlab,
          dailyRateInr: String(dailyRateInr),
          billableDaysPerYear,
          budgetLpa: String(budgetLpa),
          effectiveFrom: parseSafeDate(body.effectiveFrom),
          notes: body.notes ?? null,
          isActive: body.isActive ?? true,
          updatedByUserId: ctx.user.id,
        })
        .returning();

      await logActivity({
        entityType: 'commercial',
        entityId: created.id,
        action: 'rate_card_created',
        actorUserId: ctx.user.id,
        summary: `Added rate card: ${body.clientName} · ${body.expSlab} (${dailyRateInr}/day)`,
      });

      const calc = computeRateCardMetrics(dailyRateInr, billableDaysPerYear, budgetLpa);
      res.status(201).json({
        rateCard: { ...created, dailyRateInr, budgetLpa, ...calc },
      });
    } catch (error) {
      handleErr(res, error, 'Unable to create rate card.');
    }
  });

  app.patch('/api/commercial/rate-cards/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'edit');

      const id = parseId(req.params.id);
      const body = rateCardSchema.partial().parse(req.body);

      const existingRows = await db.select().from(rateCards).where(eq(rateCards.id, id)).limit(1);
      if (existingRows.length === 0) throw new HttpError(404, 'Rate card not found.');
      const cur = existingRows[0];

      const dailyRateInr =
        body.dailyRateInr !== undefined
          ? (parseSafeNumber(body.dailyRateInr) ?? toNum(cur.dailyRateInr))
          : toNum(cur.dailyRateInr);
      const budgetLpa =
        body.budgetLpa !== undefined
          ? (parseSafeNumber(body.budgetLpa) ?? toNum(cur.budgetLpa))
          : toNum(cur.budgetLpa);
      const billableDaysPerYear =
        body.billableDaysPerYear !== undefined
          ? Math.round(parseSafeNumber(body.billableDaysPerYear) ?? cur.billableDaysPerYear)
          : cur.billableDaysPerYear;

      const [updated] = await db
        .update(rateCards)
        .set({
          clientName: body.clientName ?? cur.clientName,
          skillSet: body.skillSet ?? cur.skillSet,
          expSlab: body.expSlab ?? cur.expSlab,
          dailyRateInr: String(dailyRateInr),
          billableDaysPerYear,
          budgetLpa: String(budgetLpa),
          effectiveFrom:
            body.effectiveFrom !== undefined ? parseSafeDate(body.effectiveFrom) : cur.effectiveFrom,
          notes: body.notes !== undefined ? body.notes : cur.notes,
          isActive: body.isActive !== undefined ? body.isActive : cur.isActive,
          updatedByUserId: ctx.user.id,
          updatedAt: new Date(),
        })
        .where(eq(rateCards.id, id))
        .returning();

      await logActivity({
        entityType: 'commercial',
        entityId: id,
        action: 'rate_card_updated',
        actorUserId: ctx.user.id,
        summary: `Updated rate card ${updated.clientName} · ${updated.expSlab} (${dailyRateInr}/day)`,
      });

      const calc = computeRateCardMetrics(dailyRateInr, billableDaysPerYear, budgetLpa);
      res.json({ rateCard: { ...updated, dailyRateInr, budgetLpa, ...calc } });
    } catch (error) {
      handleErr(res, error, 'Unable to update rate card.');
    }
  });

  app.delete('/api/commercial/rate-cards/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'delete');
      const id = parseId(req.params.id);
      const [deleted] = await db.delete(rateCards).where(eq(rateCards.id, id)).returning();
      if (!deleted) throw new HttpError(404, 'Rate card not found.');
      await logActivity({
        entityType: 'commercial',
        entityId: id,
        action: 'rate_card_deleted',
        actorUserId: ctx.user.id,
        summary: `Deleted rate card ${deleted.clientName} · ${deleted.expSlab}`,
      });
      res.json({ ok: true });
    } catch (error) {
      handleErr(res, error, 'Unable to delete rate card.');
    }
  });

  app.post('/api/commercial/rate-cards/import', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'edit');

      const rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rawRows.length === 0) throw new HttpError(400, 'No CSV rows provided.');

      const clientRows = await db.select({ id: clients.id, name: clients.name }).from(clients);
      const clientMap = new Map(clientRows.map((c) => [c.name.toUpperCase(), c.id]));

      let imported = 0;
      let skipped = 0;

      for (const raw of rawRows.slice(0, 500)) {
        const clientName = String(raw.clientName || '').trim();
        const skillSet = String(raw.skillSet || '').trim();
        const expSlabRaw = String(raw.expSlab || '').trim();
        const expSlab = (EXP_SLABS as readonly string[]).includes(expSlabRaw) ? expSlabRaw : '';
        const dailyRateInr = parseSafeNumber(raw.dailyRateInr);
        const budgetLpa = parseSafeNumber(raw.budgetLpa);
        const billableDaysPerYear = Math.round(parseSafeNumber(raw.billableDaysPerYear) ?? 264);

        if (!clientName || !skillSet || !expSlab || dailyRateInr === null || budgetLpa === null) {
          skipped += 1;
          continue;
        }

        await db.insert(rateCards).values({
          clientName,
          clientId: clientMap.get(clientName.toUpperCase()) ?? null,
          skillSet,
          expSlab,
          dailyRateInr: String(dailyRateInr),
          billableDaysPerYear: billableDaysPerYear > 0 ? billableDaysPerYear : 264,
          budgetLpa: String(budgetLpa),
          notes: raw.notes ? String(raw.notes).trim() : null,
          isActive: true,
          updatedByUserId: ctx.user.id,
        });
        imported += 1;
      }

      await logActivity({
        entityType: 'commercial',
        entityId: 0,
        action: 'rate_cards_imported',
        actorUserId: ctx.user.id,
        summary: `Imported ${imported} commercial rate card rows (${skipped} skipped)`,
      });

      res.json({ imported, skipped });
    } catch (error) {
      handleErr(res, error, 'Unable to import rate cards.');
    }
  });

  app.get('/api/commercial/rate-cards/export', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'export');

      const rows = await db
        .select()
        .from(rateCards)
        .orderBy(asc(rateCards.clientName), asc(rateCards.skillSet));

      const header = [
        'Client',
        'Skill Sets',
        'Exp Slab',
        'Daily Rate (INR)',
        'Billable Days/Yr',
        'Budget (LPA)',
        'Bill (Yr LPA)',
        'Margin (LPA)',
        'Margin %',
        'Notes',
      ];
      const lines = [header.join(',')];
      for (const r of rows) {
        const d = toNum(r.dailyRateInr);
        const b = toNum(r.budgetLpa);
        const days = r.billableDaysPerYear || 264;
        const calc = computeRateCardMetrics(d, days, b);
        lines.push(
          [
            r.clientName,
            r.skillSet,
            r.expSlab,
            d,
            days,
            b,
            calc.billAnnualLpa,
            calc.marginLpa,
            calc.marginPct,
            r.notes || '',
          ]
            .map(csvEscape)
            .join(','),
        );
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="recova_hr_rate_cards.csv"');
      res.send(lines.join('\n'));
    } catch (error) {
      handleErr(res, error, 'Unable to export rate cards.');
    }
  });

  // =======================
  // COMMERCIAL DATA: IT DEPLOYMENTS
  // =======================
  app.get('/api/commercial/deployments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'view');

      const rows = await db
        .select()
        .from(itDeployments)
        .orderBy(desc(itDeployments.updatedAt));

      const formatted = rows.map((r) => {
        const dailyRateInr = toNum(r.dailyRateInr);
        const costCtcLpa = toNum(r.costCtcLpa);
        const billableDaysPerMonth = r.billableDaysPerMonth || 22;
        const calc = computeDeploymentMetrics(dailyRateInr, billableDaysPerMonth, costCtcLpa);
        return {
          ...r,
          dailyRateInr,
          costCtcLpa,
          billableDaysPerMonth,
          monthlyBillingInr: calc.monthlyBillingInr,
          monthlyBillingLpa: calc.monthlyBillingLpa,
          annualBillingLpa: calc.annualBillingLpa,
          grossMarginLpa: calc.grossMarginLpa,
          monthlyMarginInr: calc.monthlyMarginInr,
          marginPct: calc.marginPct,
        };
      });

      const active = formatted.filter((d) => d.billingStatus !== 'Closed');
      const totalMonthlyBillingLpa = Number(
        active.reduce((sum, d) => sum + d.monthlyBillingLpa, 0).toFixed(2),
      );
      const totalAnnualMarginLpa = Number(
        active.reduce((sum, d) => sum + d.grossMarginLpa, 0).toFixed(2),
      );
      const avgMarginPct =
        active.length > 0
          ? Number(
              (active.reduce((sum, d) => sum + d.marginPct, 0) / active.length).toFixed(1),
            )
          : 0;

      res.json({
        deployments: formatted,
        summary: {
          activeCount: active.length,
          endingSoonCount: formatted.filter((d) => d.billingStatus === 'Ending Soon').length,
          totalMonthlyBillingLpa,
          totalAnnualMarginLpa,
          avgMarginPct,
        },
      });
    } catch (error) {
      handleErr(res, error, 'Unable to load IT deployments.');
    }
  });

  app.post('/api/commercial/deployments', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'edit');

      const body = deploymentSchema.parse(req.body);
      const dailyRateInr = parseSafeNumber(body.dailyRateInr);
      const costCtcLpa = parseSafeNumber(body.costCtcLpa);
      const billableDaysPerMonth = Math.round(parseSafeNumber(body.billableDaysPerMonth) ?? 22);

      if (dailyRateInr === null || dailyRateInr < 0) {
        throw new HttpError(400, 'Enter a valid Daily Rate.');
      }
      if (costCtcLpa === null || costCtcLpa < 0) {
        throw new HttpError(400, 'Enter a valid Cost CTC (LPA).');
      }

      const [created] = await db
        .insert(itDeployments)
        .values({
          employeeId: body.employeeId ?? null,
          rateCardId: body.rateCardId ?? null,
          consultantName: body.consultantName,
          clientName: body.clientName,
          roleTitle: body.roleTitle,
          expSlab: body.expSlab ?? '5-8',
          dailyRateInr: String(dailyRateInr),
          billableDaysPerMonth: billableDaysPerMonth > 0 ? billableDaysPerMonth : 22,
          costCtcLpa: String(costCtcLpa),
          poNumber: body.poNumber ?? null,
          poStartDate: parseSafeDate(body.poStartDate),
          poEndDate: parseSafeDate(body.poEndDate),
          billingStatus: body.billingStatus ?? 'Active',
          paymentTerms: body.paymentTerms ?? 'Net 30',
          notes: body.notes ?? null,
          updatedByUserId: ctx.user.id,
        })
        .returning();

      await logActivity({
        entityType: 'commercial',
        entityId: created.id,
        action: 'deployment_created',
        actorUserId: ctx.user.id,
        summary: `Added IT deployment for ${body.consultantName} at ${body.clientName}`,
      });

      const calc = computeDeploymentMetrics(dailyRateInr, billableDaysPerMonth, costCtcLpa);
      res.status(201).json({ deployment: { ...created, dailyRateInr, costCtcLpa, ...calc } });
    } catch (error) {
      handleErr(res, error, 'Unable to create deployment.');
    }
  });

  app.patch('/api/commercial/deployments/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'edit');

      const id = parseId(req.params.id);
      const body = deploymentSchema.partial().parse(req.body);
      const existingRows = await db
        .select()
        .from(itDeployments)
        .where(eq(itDeployments.id, id))
        .limit(1);
      if (existingRows.length === 0) throw new HttpError(404, 'Deployment not found.');
      const cur = existingRows[0];

      const dailyRateInr =
        body.dailyRateInr !== undefined
          ? (parseSafeNumber(body.dailyRateInr) ?? toNum(cur.dailyRateInr))
          : toNum(cur.dailyRateInr);
      const costCtcLpa =
        body.costCtcLpa !== undefined
          ? (parseSafeNumber(body.costCtcLpa) ?? toNum(cur.costCtcLpa))
          : toNum(cur.costCtcLpa);
      const billableDaysPerMonth =
        body.billableDaysPerMonth !== undefined
          ? Math.round(parseSafeNumber(body.billableDaysPerMonth) ?? cur.billableDaysPerMonth)
          : cur.billableDaysPerMonth;

      const [updated] = await db
        .update(itDeployments)
        .set({
          employeeId: body.employeeId !== undefined ? body.employeeId : cur.employeeId,
          rateCardId: body.rateCardId !== undefined ? body.rateCardId : cur.rateCardId,
          consultantName: body.consultantName ?? cur.consultantName,
          clientName: body.clientName ?? cur.clientName,
          roleTitle: body.roleTitle ?? cur.roleTitle,
          expSlab: body.expSlab ?? cur.expSlab,
          dailyRateInr: String(dailyRateInr),
          billableDaysPerMonth,
          costCtcLpa: String(costCtcLpa),
          poNumber: body.poNumber !== undefined ? body.poNumber : cur.poNumber,
          poStartDate:
            body.poStartDate !== undefined ? parseSafeDate(body.poStartDate) : cur.poStartDate,
          poEndDate: body.poEndDate !== undefined ? parseSafeDate(body.poEndDate) : cur.poEndDate,
          billingStatus: body.billingStatus ?? cur.billingStatus,
          paymentTerms: body.paymentTerms ?? cur.paymentTerms,
          notes: body.notes !== undefined ? body.notes : cur.notes,
          updatedByUserId: ctx.user.id,
          updatedAt: new Date(),
        })
        .where(eq(itDeployments.id, id))
        .returning();

      await logActivity({
        entityType: 'commercial',
        entityId: id,
        action: 'deployment_updated',
        actorUserId: ctx.user.id,
        summary: `Updated deployment for ${updated.consultantName} (${updated.billingStatus})`,
      });

      const calc = computeDeploymentMetrics(dailyRateInr, billableDaysPerMonth, costCtcLpa);
      res.json({ deployment: { ...updated, dailyRateInr, costCtcLpa, ...calc } });
    } catch (error) {
      handleErr(res, error, 'Unable to update deployment.');
    }
  });

  app.delete('/api/commercial/deployments/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, 'commercial', 'delete');
      const id = parseId(req.params.id);
      const [deleted] = await db
        .delete(itDeployments)
        .where(eq(itDeployments.id, id))
        .returning();
      if (!deleted) throw new HttpError(404, 'Deployment not found.');
      await logActivity({
        entityType: 'commercial',
        entityId: id,
        action: 'deployment_deleted',
        actorUserId: ctx.user.id,
        summary: `Deleted deployment for ${deleted.consultantName}`,
      });
      res.json({ ok: true });
    } catch (error) {
      handleErr(res, error, 'Unable to delete deployment.');
    }
  });
}
