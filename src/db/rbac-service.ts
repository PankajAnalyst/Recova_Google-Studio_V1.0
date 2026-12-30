import { eq, sql, desc } from 'drizzle-orm';
import { db } from './index.ts';
import {
  clients,
  employees,
  itDeployments,
  rateCards,
  userInvites,
  userPermissions,
  users,
} from './schema.ts';
import {
  normalizeRolePreset,
  resolveEffectivePermissions,
  type PermissionMap,
  type PermissionOverrideRow,
} from '../shared/rbac.ts';

export async function getUserEffectivePermissions(
  userId: number,
  roleRaw: string | null | undefined,
): Promise<PermissionMap> {
  const overrides = await db
    .select({
      moduleKey: userPermissions.moduleKey,
      canView: userPermissions.canView,
      canEdit: userPermissions.canEdit,
      canDelete: userPermissions.canDelete,
      canExport: userPermissions.canExport,
      dataScope: userPermissions.dataScope,
    })
    .from(userPermissions)
    .where(eq(userPermissions.userId, userId));
  return resolveEffectivePermissions(roleRaw, overrides);
}

export async function consumePendingInviteIfExists(userId: number, emailRaw: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  if (!email) return;

  const invites = await db
    .select()
    .from(userInvites)
    .where(eq(userInvites.email, email))
    .limit(1);

  if (invites.length === 0) return;
  const invite = invites[0];
  const preset = normalizeRolePreset(invite.rolePreset);

  await db
    .update(users)
    .set({
      role: preset,
      fullName: invite.fullName || undefined,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));

  if (invite.permissionsJson) {
    try {
      const parsed = JSON.parse(invite.permissionsJson) as PermissionOverrideRow[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        await db.delete(userPermissions).where(eq(userPermissions.userId, userId));
        await db.insert(userPermissions).values(
          parsed.map((o) => ({
            userId,
            moduleKey: o.moduleKey,
            canView: Boolean(o.canView),
            canEdit: Boolean(o.canEdit),
            canDelete: Boolean(o.canDelete),
            canExport: Boolean(o.canExport),
            dataScope: o.dataScope === 'all' ? 'all' : 'own',
            updatedByUserId: invite.invitedByUserId,
          })),
        );
      }
    } catch (err) {
      console.error('Failed to apply invite permissions JSON:', err);
    }
  }

  await db.delete(userInvites).where(eq(userInvites.id, invite.id));
}

export async function seedCommercialDataIfNeeded(actorUserId: number): Promise<boolean> {
  try {
    const existingRates = await db.select({ cnt: sql<number>`count(*)::int` }).from(rateCards);
    if ((existingRates[0]?.cnt ?? 0) > 0) {
      return false;
    }

    const clientRows = await db.select().from(clients);
    const clientByName = new Map(clientRows.map((c) => [c.name.toUpperCase(), c.id]));

    const rateSeed: Array<{
      clientName: string;
      skillSet: string;
      expSlab: string;
      dailyRateInr: string;
      budgetLpa: string;
      notes?: string;
    }> = [
      // CNH .NET / SQL
      { clientName: 'CNH', skillSet: '.Net Framework, ASP.Net, .Net Core, C#, VB.NET, SSIS, SSRS, SQL Server /', expSlab: '0-2', dailyRateInr: '8145', budgetLpa: '7.50' },
      { clientName: 'CNH', skillSet: '.Net Framework, ASP.Net, .Net Core, C#, VB.NET, SSIS, SSRS, SQL Server /', expSlab: '2-5', dailyRateInr: '9673', budgetLpa: '10.50' },
      { clientName: 'CNH', skillSet: '.Net Framework, ASP.Net, .Net Core, C#, VB.NET, SSIS, SSRS, SQL Server /', expSlab: '5-8', dailyRateInr: '12771', budgetLpa: '14.50' },
      { clientName: 'CNH', skillSet: '.Net Framework, ASP.Net, .Net Core, C#, VB.NET, SSIS, SSRS, SQL Server /', expSlab: '8-12', dailyRateInr: '14267', budgetLpa: '19.00' },
      { clientName: 'CNH', skillSet: '.Net Framework, ASP.Net, .Net Core, C#, VB.NET, SSIS, SSRS, SQL Server /', expSlab: '12+', dailyRateInr: '18525', budgetLpa: '22.00' },

      // BCG .NET / Sharepoint / Angular
      { clientName: 'BCG', skillSet: '.Net Framework, C#, VB.NET/ Sharepoint Classic / SSIS, SSRS, SQL Server / Angular/.Net', expSlab: '0-2', dailyRateInr: '6104', budgetLpa: '7.50' },
      { clientName: 'BCG', skillSet: '.Net Framework, C#, VB.NET/ Sharepoint Classic / SSIS, SSRS, SQL Server / Angular/.Net', expSlab: '2-5', dailyRateInr: '7886', budgetLpa: '10.50' },
      { clientName: 'BCG', skillSet: '.Net Framework, C#, VB.NET/ Sharepoint Classic / SSIS, SSRS, SQL Server / Angular/.Net', expSlab: '5-8', dailyRateInr: '10122', budgetLpa: '14.50' },
      { clientName: 'BCG', skillSet: '.Net Framework, C#, VB.NET/ Sharepoint Classic / SSIS, SSRS, SQL Server / Angular/.Net', expSlab: '8-12', dailyRateInr: '11483', budgetLpa: '19.00' },
      { clientName: 'BCG', skillSet: '.Net Framework, C#, VB.NET/ Sharepoint Classic / SSIS, SSRS, SQL Server / Angular/.Net', expSlab: '12+', dailyRateInr: '12957', budgetLpa: '22.00' },

      // CNH Analyst (MIS)
      { clientName: 'CNH', skillSet: 'Analyst (MIS)', expSlab: '0-2', dailyRateInr: '8170', budgetLpa: '10.00' },
      { clientName: 'CNH', skillSet: 'Analyst (MIS)', expSlab: '2-5', dailyRateInr: '12335', budgetLpa: '14.00' },
      { clientName: 'CNH', skillSet: 'Analyst (MIS)', expSlab: '5-8', dailyRateInr: '15819', budgetLpa: '18.00' },
      { clientName: 'CNH', skillSet: 'Analyst (MIS)', expSlab: '8-12', dailyRateInr: '16500', budgetLpa: '22.00' },
      { clientName: 'CNH', skillSet: 'Analyst (MIS)', expSlab: '12+', dailyRateInr: '18087', budgetLpa: '26.00' },

      // CNH Angular / Web Services / Sharepoint / Power Apps
      { clientName: 'CNH', skillSet: 'Angular / Web Services / Sharepoint / Power Apps', expSlab: '0-2', dailyRateInr: '8145', budgetLpa: '7.50' },
      { clientName: 'CNH', skillSet: 'Angular / Web Services / Sharepoint / Power Apps', expSlab: '2-5', dailyRateInr: '9673', budgetLpa: '10.50' },
      { clientName: 'CNH', skillSet: 'Angular / Web Services / Sharepoint / Power Apps', expSlab: '5-8', dailyRateInr: '12771', budgetLpa: '14.50' },
      { clientName: 'CNH', skillSet: 'Angular / Web Services / Sharepoint / Power Apps', expSlab: '8-12', dailyRateInr: '14267', budgetLpa: '19.00' },
      { clientName: 'CNH', skillSet: 'Angular / Web Services / Sharepoint / Power Apps', expSlab: '12+', dailyRateInr: '18525', budgetLpa: '22.00' },

      // CNH Angular / React / UI/UX
      { clientName: 'CNH', skillSet: 'Angular/React JS, React Native, UI/UX design, semantic HTML, JavaScript', expSlab: '0-2', dailyRateInr: '9164', budgetLpa: '8.50' },
      { clientName: 'CNH', skillSet: 'Angular/React JS, React Native, UI/UX design, semantic HTML, JavaScript', expSlab: '2-5', dailyRateInr: '11029', budgetLpa: '12.50' },
      { clientName: 'CNH', skillSet: 'Angular/React JS, React Native, UI/UX design, semantic HTML, JavaScript', expSlab: '5-8', dailyRateInr: '14077', budgetLpa: '16.00' },
      { clientName: 'CNH', skillSet: 'Angular/React JS, React Native, UI/UX design, semantic HTML, JavaScript', expSlab: '8-12', dailyRateInr: '15756', budgetLpa: '21.00' },
      { clientName: 'CNH', skillSet: 'Angular/React JS, React Native, UI/UX design, semantic HTML, JavaScript', expSlab: '12+', dailyRateInr: '18087', budgetLpa: '26.00' },

      // CNH Azure, AWS, GCP, WEB
      { clientName: 'CNH', skillSet: 'Azure, AWS, GCP, WEB', expSlab: '0-2', dailyRateInr: '9164', budgetLpa: '11.00' },
      { clientName: 'CNH', skillSet: 'Azure, AWS, GCP, WEB', expSlab: '2-5', dailyRateInr: '11540', budgetLpa: '15.00' },
      { clientName: 'CNH', skillSet: 'Azure, AWS, GCP, WEB', expSlab: '5-8', dailyRateInr: '14850', budgetLpa: '20.00' },
      { clientName: 'CNH', skillSet: 'Azure, AWS, GCP, WEB', expSlab: '8-12', dailyRateInr: '16920', budgetLpa: '24.00' },
      { clientName: 'CNH', skillSet: 'Azure, AWS, GCP, WEB', expSlab: '12+', dailyRateInr: '19800', budgetLpa: '29.00' },

      // BCG Data & Analytics
      { clientName: 'BCG', skillSet: 'Python, Machine Learning, GenAI, Power BI, SQL', expSlab: '0-2', dailyRateInr: '7200', budgetLpa: '9.00' },
      { clientName: 'BCG', skillSet: 'Python, Machine Learning, GenAI, Power BI, SQL', expSlab: '2-5', dailyRateInr: '9450', budgetLpa: '13.00' },
      { clientName: 'BCG', skillSet: 'Python, Machine Learning, GenAI, Power BI, SQL', expSlab: '5-8', dailyRateInr: '12400', budgetLpa: '18.00' },
      { clientName: 'BCG', skillSet: 'Python, Machine Learning, GenAI, Power BI, SQL', expSlab: '8-12', dailyRateInr: '14800', budgetLpa: '23.00' },
      { clientName: 'BCG', skillSet: 'Python, Machine Learning, GenAI, Power BI, SQL', expSlab: '12+', dailyRateInr: '17200', budgetLpa: '27.00' },
    ];

    const insertedRates = await db
      .insert(rateCards)
      .values(
        rateSeed.map((r) => ({
          clientName: r.clientName,
          clientId: clientByName.get(r.clientName.toUpperCase()) ?? null,
          skillSet: r.skillSet,
          expSlab: r.expSlab,
          dailyRateInr: r.dailyRateInr,
          billableDaysPerYear: 264,
          budgetLpa: r.budgetLpa,
          currency: 'INR',
          effectiveFrom: '2026-04-01',
          notes: r.notes ?? 'FY26-27 standard billing slab (264 billable days/yr)',
          isActive: true,
          updatedByUserId: actorUserId,
        })),
      )
      .returning();

    // Seed sample IT deployments linked to existing joined employees where available
    const existingDeployments = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(itDeployments);
    if ((existingDeployments[0]?.cnt ?? 0) === 0) {
      const empRows = await db
        .select({
          id: employees.id,
          designation: employees.designation,
          doj: employees.doj,
          finalCtc: employees.finalCtc,
          status: employees.status,
          clientId: employees.clientId,
        })
        .from(employees)
        .orderBy(desc(employees.id));

      const clientIdToName = new Map(clientRows.map((c) => [c.id, c.name]));
      const cnhRate = insertedRates.find((r) => r.clientName === 'CNH' && r.expSlab === '5-8');
      const bcgRate = insertedRates.find((r) => r.clientName === 'BCG' && r.expSlab === '5-8');

      const depRows = [
        {
          employeeId: empRows[2]?.id ?? null,
          rateCardId: cnhRate?.id ?? null,
          consultantName: 'Siddharth Malhotra',
          clientName: empRows[2] ? clientIdToName.get(empRows[2].clientId) || 'Pearson' : 'Pearson',
          roleTitle: 'FCCS Consultant',
          expSlab: '8-12',
          dailyRateInr: '15400',
          billableDaysPerMonth: 22,
          costCtcLpa: '25.50',
          poNumber: 'PO-PRN-2026-412',
          poStartDate: '2026-10-05',
          poEndDate: '2027-09-30',
          billingStatus: 'Active',
          paymentTerms: 'Net 30',
          notes: 'Active T&M billing on Oracle FCCS rollout.',
          updatedByUserId: actorUserId,
        },
        {
          employeeId: empRows[0]?.id ?? null,
          rateCardId: bcgRate?.id ?? null,
          consultantName: 'Aditi Kulkarni',
          clientName: empRows[0] ? clientIdToName.get(empRows[0].clientId) || 'BCG' : 'BCG',
          roleTitle: 'Sr. Data Analyst / Scientist',
          expSlab: '5-8',
          dailyRateInr: '12400',
          billableDaysPerMonth: 22,
          costCtcLpa: '18.50',
          poNumber: 'PO-BCG-2026-188',
          poStartDate: '2026-11-02',
          poEndDate: '2027-01-19',
          billingStatus: 'Ending Soon',
          paymentTerms: 'Net 45',
          notes: 'Serving notice; billing closes on LWD.',
          updatedByUserId: actorUserId,
        },
        {
          employeeId: null,
          rateCardId: cnhRate?.id ?? null,
          consultantName: 'Rohan Deshpande',
          clientName: 'CNH',
          roleTitle: 'Senior .NET Core Developer',
          expSlab: '5-8',
          dailyRateInr: '12771',
          billableDaysPerMonth: 22,
          costCtcLpa: '14.50',
          poNumber: 'PO-CNH-2026-904',
          poStartDate: '2026-07-01',
          poEndDate: '2027-06-30',
          billingStatus: 'Active',
          paymentTerms: 'Net 30',
          notes: 'Matched to CNH 5-8 .NET Core slab.',
          updatedByUserId: actorUserId,
        },
      ];

      await db.insert(itDeployments).values(depRows);
    }

    return true;
  } catch (error) {
    console.error('Commercial data seeding failed:', error);
    return false;
  }
}
