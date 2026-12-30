import { eq, sql, desc } from 'drizzle-orm';
import { db } from './index.ts';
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
  users,
} from './schema.ts';
import {
  deriveCanonicalStage,
  normalizeEmail,
  normalizePhone,
  type DuplicateMatch,
} from '../shared/ats.ts';
import { consumePendingInviteIfExists } from './rbac-service.ts';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getBootstrapAdminEmails(): Set<string> {
  const configured = (process.env['INITIAL_ADMIN_EMAIL'] || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return new Set(configured);
}

async function hasExistingActiveAdmin(): Promise<boolean> {
  const res = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(users)
    .where(
      sql`${users.uid} not like 'demo-%' AND ${users.role} = 'admin' AND ${users.isActive} = true`,
    );
  return (res[0]?.cnt ?? 0) > 0;
}

export async function getOrCreateUser(uid: string, emailRaw: string, displayName?: string) {
  const email = (emailRaw || '').trim().toLowerCase();
  const fullName =
    (displayName || '').trim() ||
    email
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase()) ||
    'Recruiter';

  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const u = existing[0];
      // Never auto-promote an existing user back to admin.
      // Admin Panel / DB role is the single source of truth.
      if (email && u.email !== email) {
        const [updated] = await db
          .update(users)
          .set({
            email,
            updatedAt: new Date(),
          })
          .where(eq(users.id, u.id))
          .returning();
        return updated;
      }
      return u;
    }

    // Check if an account with the same email already exists (e.g., seeded placeholder)
    const byEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (byEmail.length > 0) {
      const u = byEmail[0];
      const [updated] = await db
        .update(users)
        .set({ uid, fullName: u.fullName || fullName, updatedAt: new Date() })
        .where(eq(users.id, u.id))
        .returning();
      await consumePendingInviteIfExists(updated.id, email);
      const [reloaded] = await db.select().from(users).where(eq(users.id, updated.id)).limit(1);
      return reloaded ?? updated;
    }

    // First-time user signup:
    // 1. Always start as 'recruiter' unless NO real active admin exists yet AND
    //    either this is the very first real user or matches INITIAL_ADMIN_EMAIL.
    // 2. If a pending Admin invite exists for this email, consumePendingInviteIfExists
    //    applies the exact invited role & permission overrides (overriding defaults).
    const countRes = await db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(users)
      .where(sql`${users.uid} not like 'demo-%'`);
    const isFirstRealUser = (countRes[0]?.cnt ?? 0) === 0;
    const adminExists = isFirstRealUser ? false : await hasExistingActiveAdmin();
    const shouldBootstrapAdmin =
      !adminExists && (isFirstRealUser || getBootstrapAdminEmails().has(email));
    const role = shouldBootstrapAdmin ? 'admin' : 'recruiter';

    const [created] = await db
      .insert(users)
      .values({ uid, email, fullName, role, isActive: true })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    await consumePendingInviteIfExists(created.id, email);
    const [reloaded] = await db.select().from(users).where(eq(users.id, created.id)).limit(1);
    return reloaded ?? created;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to verify user account right now.', { cause: error });
  }
}

export async function logActivity(params: {
  entityType: string;
  entityId: number;
  action: string;
  actorUserId: number;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(activityLogs).values({
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      actorUserId: params.actorUserId,
      summary: params.summary,
      metadataJson: params.metadata ? JSON.stringify(params.metadata) : null,
    });
  } catch (error) {
    console.error('Activity log write failed:', error);
  }
}

function maskPhone(phone: string): string {
  const norm = normalizePhone(phone);
  if (norm.length < 4) return '****';
  return `••••••${norm.slice(-4)}`;
}

function maskEmail(email: string | null): string {
  if (!email || !email.includes('@')) return '—';
  const [local, domain] = email.split('@');
  const shown = local.slice(0, Math.min(2, local.length));
  return `${shown}•••@${domain}`;
}

export async function checkDuplicates(params: {
  phone?: string;
  email?: string;
  currentUserId: number;
  isAdmin: boolean;
  excludeCandidateId?: number;
}): Promise<DuplicateMatch[]> {
  const phoneNorm = normalizePhone(params.phone);
  const emailNorm = normalizeEmail(params.email);

  if (phoneNorm.length < 7 && !emailNorm.includes('@')) {
    return [];
  }

  try {
    const allMatches: Array<{
      id: number;
      fullName: string;
      primaryPhone: string;
      secondaryPhone: string | null;
      phoneNormalized: string;
      secondaryPhoneNormalized: string | null;
      email: string | null;
      emailNormalized: string | null;
      ownerUserId: number;
      ownerName: string;
      ownerEmail: string;
    }> = await db
      .select({
        id: candidates.id,
        fullName: candidates.fullName,
        primaryPhone: candidates.primaryPhone,
        secondaryPhone: candidates.secondaryPhone,
        phoneNormalized: candidates.phoneNormalized,
        secondaryPhoneNormalized: candidates.secondaryPhoneNormalized,
        email: candidates.email,
        emailNormalized: candidates.emailNormalized,
        ownerUserId: candidates.ownerUserId,
        ownerName: users.fullName,
        ownerEmail: users.email,
      })
      .from(candidates)
      .innerJoin(users, eq(candidates.ownerUserId, users.id))
      .where(
        sql`(
          (${phoneNorm.length >= 7} AND (
            ${candidates.phoneNormalized} = ${phoneNorm}
            OR ${candidates.secondaryPhoneNormalized} = ${phoneNorm}
          ))
          OR (${emailNorm.includes('@')} AND ${candidates.emailNormalized} = ${emailNorm})
        )`,
      );

    const filtered = params.excludeCandidateId
      ? allMatches.filter((m) => m.id !== params.excludeCandidateId)
      : allMatches;

    const results: DuplicateMatch[] = [];
    for (const m of filtered) {
      const phoneHit =
        phoneNorm.length >= 7 &&
        (m.phoneNormalized === phoneNorm || m.secondaryPhoneNormalized === phoneNorm);
      const emailHit = emailNorm.includes('@') && m.emailNormalized === emailNorm;
      const matchedOn: 'phone' | 'email' | 'both' =
        phoneHit && emailHit ? 'both' : phoneHit ? 'phone' : 'email';

      const existingAppsRows = await db
        .select({
          applicationId: applications.id,
          openingId: openings.id,
          clientName: clients.name,
          profileName: openings.profileName,
          currentStage: applications.currentStage,
          sourcedDate: applications.sourcedDate,
        })
        .from(applications)
        .innerJoin(openings, eq(applications.openingId, openings.id))
        .innerJoin(clients, eq(openings.clientId, clients.id))
        .where(eq(applications.candidateId, m.id))
        .orderBy(desc(applications.createdAt));

      const latest = existingAppsRows[0];
      const isOwnRecord = m.ownerUserId === params.currentUserId;

      results.push({
        candidateId: m.id,
        candidateName: m.fullName,
        matchedOn,
        phoneMasked: isOwnRecord || params.isAdmin ? m.primaryPhone : maskPhone(m.primaryPhone),
        emailMasked: isOwnRecord || params.isAdmin ? m.email || '—' : maskEmail(m.email),
        ownerUserId: m.ownerUserId,
        ownerName: m.ownerName,
        ownerEmail: m.ownerEmail,
        isOwnRecord,
        latestClient: latest?.clientName ?? null,
        latestOpening: latest?.profileName ?? null,
        latestStage: latest?.currentStage ?? null,
        sourcedDate: latest?.sourcedDate ?? null,
        existingOpeningIds: existingAppsRows.map((a) => a.openingId),
        existingSubmissions: existingAppsRows.map((a) => ({
          applicationId: a.applicationId,
          openingId: a.openingId,
          clientName: a.clientName,
          profileName: a.profileName,
          stage: a.currentStage,
        })),
      });
    }

    return results;
  } catch (error) {
    console.error('Duplicate check failed:', error);
    throw new Error('Unable to run duplicate check right now.', { cause: error });
  }
}

export async function generateEmployeeCode(): Promise<string> {
  const year = new Date().getFullYear();
  const rows = await db.select({ cnt: sql<number>`count(*)::int` }).from(employees);
  const next = (rows[0]?.cnt ?? 0) + 1;
  return `TL-${year}-${String(next).padStart(3, '0')}`;
}

export async function seedSampleDataIfNeeded(actorUserId: number): Promise<boolean> {
  try {
    const existingClients = await db.select({ cnt: sql<number>`count(*)::int` }).from(clients);
    if ((existingClients[0]?.cnt ?? 0) > 0) {
      return false;
    }

    // Create two realistic demo recruiter accounts so cross-owner duplicate checking works out of the box
    const [recTejaswi] = await db
      .insert(users)
      .values({
        uid: 'demo-tejaswi-rao',
        email: 'tejaswi.rao@talentledger.example',
        fullName: 'Tejaswi Rao',
        role: 'recruiter',
        isActive: true,
      })
      .onConflictDoNothing()
      .returning();

    const [recDebee] = await db
      .insert(users)
      .values({
        uid: 'demo-debeedutta-nayak',
        email: 'debeedutta@talentledger.example',
        fullName: 'Debeedutta Nayak',
        role: 'recruiter',
        isActive: true,
      })
      .onConflictDoNothing()
      .returning();

    const tejaswiId =
      recTejaswi?.id ??
      (
        await db
          .select()
          .from(users)
          .where(eq(users.uid, 'demo-tejaswi-rao'))
          .limit(1)
      )[0]?.id ??
      actorUserId;
    const debeeId =
      recDebee?.id ??
      (
        await db
          .select()
          .from(users)
          .where(eq(users.uid, 'demo-debeedutta-nayak'))
          .limit(1)
      )[0]?.id ??
      actorUserId;

    // Seed clients
    const clientDefs = [
      { name: 'CNH', location: 'Gurgaon / Pan India', contactNotes: 'Enterprise engineering & data hiring' },
      { name: 'BCG', location: 'Gurgaon (Hybrid)', contactNotes: 'Analytics, SAP, and operations roles' },
      { name: 'IWS', location: 'Noida (Hybrid)', contactNotes: 'Internal .NET, HR & compliance staffing' },
      { name: 'Orange', location: 'Gurgaon / Mumbai', contactNotes: 'Network security and telecom engineering' },
      { name: 'Pearson', location: 'Pan India', contactNotes: 'Hyperion, FCCS, and Oracle finance IT' },
      { name: 'London Marathon', location: 'Pan India', contactNotes: 'Power Platform and Dynamics 365 roles' },
    ];

    const insertedClients = await db.insert(clients).values(clientDefs).returning();
    const clientMap = new Map(insertedClients.map((c) => [c.name, c.id]));

    // Seed openings
    const openingDefs = [
      {
        clientId: clientMap.get('CNH')!,
        profileName: 'Sr. Software Engineer (Java)',
        hiringManager: 'Kapil Dua',
        requiredSkills: 'Java, Spring Boot, Microservices, Kubernetes, AWS',
        jobLocation: 'Gurgaon (Hybrid)',
        workMode: 'Hybrid',
        headcount: 2,
        budgetMaxLpa: '36.00',
        status: 'Open',
      },
      {
        clientId: clientMap.get('CNH')!,
        profileName: 'Data Engineer (Azure)',
        hiringManager: 'Shubham Bansal',
        requiredSkills: 'Azure Databricks, ADF, Data Lake, SQL, Python',
        jobLocation: 'Gurgaon (Hybrid)',
        workMode: 'Hybrid',
        headcount: 2,
        budgetMaxLpa: '24.00',
        status: 'Open',
      },
      {
        clientId: clientMap.get('BCG')!,
        profileName: 'Sr. Data Analyst / Scientist',
        hiringManager: 'Damanjeet Singh',
        requiredSkills: 'Python, Machine Learning, GenAI, Power BI, SQL',
        jobLocation: 'Gurgaon (Hybrid)',
        workMode: 'Hybrid',
        headcount: 1,
        budgetMaxLpa: '30.00',
        status: 'Open',
      },
      {
        clientId: clientMap.get('BCG')!,
        profileName: 'Operations Engineering Manager',
        hiringManager: 'Deep Kohli',
        requiredSkills: 'IT Operations, ServiceNow, Incident Mgmt, ITIL',
        jobLocation: 'Gurgaon (Hybrid)',
        workMode: 'Hybrid',
        headcount: 1,
        budgetMaxLpa: '26.00',
        status: 'On Hold',
      },
      {
        clientId: clientMap.get('IWS')!,
        profileName: '.NET Fullstack Developer',
        hiringManager: 'Vipul Khurana',
        requiredSkills: '.NET Core, Angular, React, REST APIs, Microservices',
        jobLocation: 'Noida (Hybrid)',
        workMode: 'Hybrid',
        headcount: 3,
        budgetMaxLpa: '22.00',
        status: 'Open',
      },
      {
        clientId: clientMap.get('Orange')!,
        profileName: 'Network Security Engineer',
        hiringManager: 'Chris Thomas',
        requiredSkills: 'Palo Alto, IDS/IPS, Proxy, Zscaler, CCNP',
        jobLocation: 'Mumbai (WFO)',
        workMode: 'WFO',
        headcount: 1,
        budgetMaxLpa: '24.00',
        status: 'Open',
      },
      {
        clientId: clientMap.get('Pearson')!,
        profileName: 'FCCS Consultant',
        hiringManager: 'Mahesh Bulle',
        requiredSkills: 'Oracle FCCS, HFM, Financial Consolidation',
        jobLocation: 'Pan India (Hybrid)',
        workMode: 'Hybrid',
        headcount: 1,
        budgetMaxLpa: '30.00',
        status: 'Filled',
      },
      {
        clientId: clientMap.get('London Marathon')!,
        profileName: 'Power Platform Specialist',
        hiringManager: 'David Clarke',
        requiredSkills: 'Power Platform, Power Automate, Copilot Studio, D365',
        jobLocation: 'Pan India (WFH)',
        workMode: 'WFH',
        headcount: 1,
        budgetMaxLpa: '23.00',
        status: 'Open',
      },
    ];

    const insertedOpenings = await db
      .insert(openings)
      .values(openingDefs.map((o) => ({ ...o, createdByUserId: actorUserId })))
      .returning();

    const opByName = new Map(insertedOpenings.map((o) => [o.profileName, o]));

    // Seed sample candidates spanning full sourcing -> screening -> client interview -> offer -> joined -> exit
    type SeedCand = {
      name: string;
      gender: string;
      phone: string;
      email: string;
      exp: string;
      ctc: string;
      fixed: string;
      variable: string;
      ectc: string;
      np: number;
      joinIn: string;
      buyback: number;
      lwd: string | null;
      reason: string;
      workingStatus: string;
      workingMode: string;
      location: string;
      hometown: string;
      holding: string;
      comm: string;
      source: string;
      edu: string;
      major: string;
      dob: string;
      ownerId: number;
      opening: string;
      sourcedDate: string;
      calledDate: string;
      step1: string;
      step2: string;
      screening: string;
      shared: string;
      sharedDate: string | null;
      clientStage: string;
      skills: Array<[string, number]>;
      rounds?: Array<{
        roundType: string;
        scheduledAt: string;
        interviewerName: string;
        status: string;
        feedback: string;
      }>;
      offer?: {
        total: string;
        fixed: string;
        variable: string;
        released: string;
        acceptance: string;
        expectedDoj: string;
        actualDoj?: string;
        docs: boolean;
        mailAck: boolean;
        bgv: string;
        remarks: string;
      };
      employee?: {
        code: string;
        doj: string;
        finalCtc: string;
        status: 'Active' | 'Serving Notice' | 'Exited';
      };
      exit?: {
        resignationDate: string;
        exitType: string;
        exitReason: string;
        officialLwd: string;
        actualLwd: string | null;
        noticeDays: number;
        assetsReturned: boolean;
        fnfStatus: string;
        handoverNotes: string;
      };
      remarks: string;
    };

    const seedRows: SeedCand[] = [
      {
        name: 'Raghavendra Kulkarni',
        gender: 'Male',
        phone: '9820112233',
        email: 'raghav.kulkarni@example.com',
        exp: '8.5',
        ctc: '26.0',
        fixed: '24.5',
        variable: '1.5',
        ectc: '33.0',
        np: 30,
        joinIn: '15 days',
        buyback: 0,
        lwd: '2026-12-20',
        reason: 'Professional Growth',
        workingStatus: 'Serving NP',
        workingMode: 'Hybrid',
        location: 'Pune',
        hometown: 'Pune',
        holding: 'No',
        comm: '8.0',
        source: 'Naukri',
        edu: 'B.Tech',
        major: 'Computer Science',
        dob: '1994-06-14',
        ownerId: tejaswiId,
        opening: 'Sr. Software Engineer (Java)',
        sourcedDate: '2026-11-18',
        calledDate: '2026-11-18',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-11-22',
        clientStage: 'L2 Select',
        skills: [
          ['Java', 8.5],
          ['Spring Boot', 6.5],
          ['Microservices', 6],
          ['Kubernetes', 3],
          ['AWS', 4],
        ],
        rounds: [
          {
            roundType: 'Internal',
            scheduledAt: '2026-11-20 11:00',
            interviewerName: 'Vikram Mehta',
            status: 'Completed - Selected',
            feedback: 'Strong distributed systems fundamentals and clean API design.',
          },
          {
            roundType: 'L1',
            scheduledAt: '2026-11-27 15:00',
            interviewerName: 'Kapil Dua',
            status: 'Completed - Selected',
            feedback: 'Cleared coding round; solid Spring Boot & Kafka production examples.',
          },
          {
            roundType: 'L2',
            scheduledAt: '2026-12-04 16:30',
            interviewerName: 'Arvind Nair',
            status: 'Completed - Selected',
            feedback: 'Recommended for final managerial discussion and offer band.',
          },
        ],
        remarks: 'Can relocate to Gurgaon with 2 weeks notice. Try searching 9820112233 in Duplicate Check!',
      },
      {
        name: 'Meenakshi Iyer',
        gender: 'Female',
        phone: '9845004455',
        email: 'meenakshi.iyer@example.com',
        exp: '6.2',
        ctc: '16.5',
        fixed: '15.5',
        variable: '1.0',
        ectc: '22.0',
        np: 60,
        joinIn: '20 days',
        buyback: 30,
        lwd: '2027-01-12',
        reason: 'Monetary + Profile Upgrade',
        workingStatus: 'Serving NP',
        workingMode: 'Hybrid',
        location: 'Gurgaon',
        hometown: 'Chennai',
        holding: 'Yes, 21 LPA (Hybrid)',
        comm: '7.5',
        source: 'LinkedIn',
        edu: 'M.Tech',
        major: 'Data Engineering',
        dob: '1996-03-22',
        ownerId: tejaswiId,
        opening: 'Data Engineer (Azure)',
        sourcedDate: '2026-11-10',
        calledDate: '2026-11-11',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-11-15',
        clientStage: 'Final Select',
        skills: [
          ['Azure Databricks', 5],
          ['Azure Data Factory', 5],
          ['Data Lake', 4],
          ['SQL', 6],
          ['Python', 5],
        ],
        rounds: [
          {
            roundType: 'L1',
            scheduledAt: '2026-11-21 14:00',
            interviewerName: 'Shubham Bansal',
            status: 'Completed - Selected',
            feedback: 'Hands-on PySpark optimization and Delta Lake architecture.',
          },
          {
            roundType: 'Manager',
            scheduledAt: '2026-11-28 17:00',
            interviewerName: 'Shubham Bansal',
            status: 'Completed - Selected',
            feedback: 'Approved for offer at 22.5 LPA fixed + joining bonus.',
          },
        ],
        offer: {
          total: '23.00',
          fixed: '21.50',
          variable: '1.50',
          released: '2026-12-03',
          acceptance: 'Accepted',
          expectedDoj: '2027-01-18',
          docs: true,
          mailAck: true,
          bgv: 'In Progress',
          remarks: 'Counter-offer declined; signed acceptance returned over email.',
        },
        remarks: 'High-priority upcoming joiner for CNH data platform migration.',
      },
      {
        name: 'Anirudh Deshmukh',
        gender: 'Male',
        phone: '9765448899',
        email: 'anirudh.d@example.com',
        exp: '10.0',
        ctc: '21.0',
        fixed: '20.0',
        variable: '1.0',
        ectc: '28.0',
        np: 0,
        joinIn: 'Immediate',
        buyback: 0,
        lwd: '2026-10-31',
        reason: 'Project Over',
        workingStatus: 'Not Working',
        workingMode: 'Hybrid',
        location: 'Noida',
        hometown: 'Nagpur',
        holding: 'No',
        comm: '8.0',
        source: 'Reference',
        edu: 'B.E.',
        major: 'Information Technology',
        dob: '1992-11-08',
        ownerId: actorUserId,
        opening: '.NET Fullstack Developer',
        sourcedDate: '2026-11-29',
        calledDate: '2026-11-29',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-12-02',
        clientStage: 'Interview Scheduled',
        skills: [
          ['.NET Core', 9],
          ['Angular', 5],
          ['React', 3],
          ['Microservices', 4],
          ['REST APIs', 8],
        ],
        rounds: [
          {
            roundType: 'Internal',
            scheduledAt: '2026-12-01 10:30',
            interviewerName: 'Vipul Khurana',
            status: 'Completed - Selected',
            feedback: 'Clear communication and strong ownership of .NET 8 migration.',
          },
          {
            roundType: 'L1',
            scheduledAt: '2026-12-31 15:00',
            interviewerName: 'Rohan Kapoor',
            status: 'Scheduled',
            feedback: 'Technical panel scheduled via Microsoft Teams.',
          },
        ],
        remarks: 'Immediate joiner with verified relieving letter.',
      },
      {
        name: 'Kavya Subramanian',
        gender: 'Female',
        phone: '9910334477',
        email: 'kavya.subramanian@example.com',
        exp: '7.4',
        ctc: '19.0',
        fixed: '18.0',
        variable: '1.0',
        ectc: '25.0',
        np: 30,
        joinIn: '15 days',
        buyback: 0,
        lwd: '2026-12-22',
        reason: 'Profile Upgrade',
        workingStatus: 'Serving NP',
        workingMode: 'Hybrid',
        location: 'Bengaluru',
        hometown: 'Bengaluru',
        holding: 'In pipeline',
        comm: '8.5',
        source: 'LinkedIn',
        edu: 'M.Sc.',
        major: 'Statistics',
        dob: '1995-01-19',
        ownerId: actorUserId,
        opening: 'Sr. Data Analyst / Scientist',
        sourcedDate: '2026-12-01',
        calledDate: '2026-12-02',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-12-06',
        clientStage: 'Shortlisting Pending',
        skills: [
          ['Python', 7],
          ['Machine Learning', 5.5],
          ['GenAI', 2],
          ['Power BI', 4],
          ['SQL', 7],
        ],
        remarks: 'Strong GenAI RAG case study shared with Damanjeet.',
      },
      {
        name: 'Siddharth Malhotra',
        gender: 'Male',
        phone: '9811990022',
        email: 'siddharth.m@example.com',
        exp: '9.5',
        ctc: '20.5',
        fixed: '19.0',
        variable: '1.5',
        ectc: '26.0',
        np: 0,
        joinIn: 'Immediate',
        buyback: 0,
        lwd: '2026-08-30',
        reason: 'Contract Over',
        workingStatus: 'Not Working',
        workingMode: 'WFH',
        location: 'Hyderabad',
        hometown: 'Jaipur',
        holding: 'No',
        comm: '7.5',
        source: 'Naukri',
        edu: 'MBA',
        major: 'Finance',
        dob: '1993-08-11',
        ownerId: actorUserId,
        opening: 'FCCS Consultant',
        sourcedDate: '2026-09-02',
        calledDate: '2026-09-03',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-09-08',
        clientStage: 'Final Select',
        skills: [
          ['Oracle FCCS', 6],
          ['HFM', 7],
          ['Financial Consolidation', 8],
        ],
        offer: {
          total: '25.50',
          fixed: '24.00',
          variable: '1.50',
          released: '2026-09-20',
          acceptance: 'Accepted',
          expectedDoj: '2026-10-05',
          actualDoj: '2026-10-05',
          docs: true,
          mailAck: true,
          bgv: 'Cleared',
          remarks: 'Smooth onboarding; laptop dispatched.',
        },
        employee: {
          code: 'TL-2026-001',
          doj: '2026-10-05',
          finalCtc: '25.50',
          status: 'Active',
        },
        remarks: 'Billing started from Day 1 with Pearson finance team.',
      },
      {
        name: 'Prashant Chatterjee',
        gender: 'Male',
        phone: '9830115599',
        email: 'prashant.c@example.com',
        exp: '11.2',
        ctc: '18.0',
        fixed: '18.0',
        variable: '0',
        ectc: '23.0',
        np: 30,
        joinIn: '30 days',
        buyback: 0,
        lwd: '2026-05-15',
        reason: 'Location Constraint (Relocation)',
        workingStatus: 'Working',
        workingMode: 'Hybrid',
        location: 'Mumbai',
        hometown: 'Kolkata',
        holding: 'No',
        comm: '7.5',
        source: 'Naukri',
        edu: 'B.Tech',
        major: 'Electronics',
        dob: '1991-04-02',
        ownerId: debeeId,
        opening: 'Network Security Engineer',
        sourcedDate: '2026-05-20',
        calledDate: '2026-05-21',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-05-26',
        clientStage: 'Final Select',
        skills: [
          ['Palo Alto', 8],
          ['Network Security', 10],
          ['IDS/IPS', 6],
          ['Zscaler', 3],
        ],
        offer: {
          total: '22.00',
          fixed: '22.00',
          variable: '0.00',
          released: '2026-06-05',
          acceptance: 'Accepted',
          expectedDoj: '2026-06-22',
          actualDoj: '2026-06-22',
          docs: true,
          mailAck: true,
          bgv: 'Cleared',
          remarks: 'Joined Orange Mumbai SOC shift.',
        },
        employee: {
          code: 'TL-2026-002',
          doj: '2026-06-22',
          finalCtc: '22.00',
          status: 'Exited',
        },
        exit: {
          resignationDate: '2026-11-01',
          exitType: 'Voluntary',
          exitReason: 'Relocating abroad with family',
          officialLwd: '2026-11-30',
          actualLwd: '2026-11-30',
          noticeDays: 30,
          assetsReturned: true,
          fnfStatus: 'Settled',
          handoverNotes: 'Firewall runbooks handed over to SOC lead Chris Thomas.',
        },
        remarks: 'Exited cleanly; eligible for rehire. Replacement opening can be tracked.',
      },
      {
        name: 'Shreya Nair',
        gender: 'Female',
        phone: '9886776611',
        email: 'shreya.nair@example.com',
        exp: '5.5',
        ctc: '14.0',
        fixed: '13.5',
        variable: '0.5',
        ectc: '19.5',
        np: 30,
        joinIn: '15 days',
        buyback: 0,
        lwd: null,
        reason: 'Professional Growth',
        workingStatus: 'Working',
        workingMode: 'WFH',
        location: 'Bengaluru',
        hometown: 'Kochi',
        holding: 'No',
        comm: '8.0',
        source: 'Mass Mail',
        edu: 'BCA',
        major: 'Computer Applications',
        dob: '1997-09-25',
        ownerId: actorUserId,
        opening: 'Power Platform Specialist',
        sourcedDate: '2026-12-08',
        calledDate: '2026-12-09',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Scheduled',
        shared: 'Expected Pipeline',
        sharedDate: null,
        clientStage: 'NA',
        skills: [
          ['Power Platform', 4.5],
          ['Power Automate', 4],
          ['Copilot Studio', 1.5],
          ['D365', 3.5],
        ],
        remarks: 'PL-900 and PL-200 certified.',
      },
      {
        name: 'Nikhil Verma',
        gender: 'Male',
        phone: '9650119988',
        email: 'nikhil.verma@example.com',
        exp: '12.5',
        ctc: '24.0',
        fixed: '22.0',
        variable: '2.0',
        ectc: '29.0',
        np: 60,
        joinIn: '30 days',
        buyback: 30,
        lwd: null,
        reason: 'Project going to Wind Up',
        workingStatus: 'On Bench',
        workingMode: 'Hybrid',
        location: 'Noida',
        hometown: 'Lucknow',
        holding: 'No',
        comm: '7.0',
        source: 'Naukri',
        edu: 'B.Tech',
        major: 'Computer Science',
        dob: '1990-02-17',
        ownerId: actorUserId,
        opening: 'Operations Engineering Manager',
        sourcedDate: '2026-12-04',
        calledDate: '2026-12-04',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Position On Hold',
        sharedDate: null,
        clientStage: 'NA',
        skills: [
          ['IT Operations', 11],
          ['ServiceNow', 7],
          ['ITIL', 10],
        ],
        remarks: 'Client paused position temporarily for Q1 budget sign-off.',
      },
      {
        name: 'Farhan Siddiqui',
        gender: 'Male',
        phone: '9971443322',
        email: 'farhan.s@example.com',
        exp: '6.8',
        ctc: '15.0',
        fixed: '14.0',
        variable: '1.0',
        ectc: '21.0',
        np: 15,
        joinIn: '15 days',
        buyback: 0,
        lwd: '2026-12-18',
        reason: 'Professional Growth',
        workingStatus: 'Serving NP',
        workingMode: 'Hybrid',
        location: 'Delhi',
        hometown: 'Aligarh',
        holding: 'Yes, 19 LPA (WFO)',
        comm: '7.5',
        source: 'Naukri',
        edu: 'MCA',
        major: 'Software Engineering',
        dob: '1995-12-03',
        ownerId: actorUserId,
        opening: '.NET Fullstack Developer',
        sourcedDate: '2026-11-26',
        calledDate: '2026-11-27',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-11-30',
        clientStage: 'Final Select',
        skills: [
          ['.NET Core', 6],
          ['React', 4],
          ['REST APIs', 5],
        ],
        offer: {
          total: '20.50',
          fixed: '19.50',
          variable: '1.00',
          released: '2026-12-10',
          acceptance: 'Released',
          expectedDoj: '2027-01-06',
          docs: false,
          mailAck: true,
          bgv: 'Pending',
          remarks: 'Awaiting signed offer letter; follow-up scheduled.',
        },
        remarks: 'Prefers Noida Hybrid over existing WFO offer.',
      },
      {
        name: 'Pooja Bhandari',
        gender: 'Female',
        phone: '9004556677',
        email: 'pooja.bhandari@example.com',
        exp: '4.8',
        ctc: '9.5',
        fixed: '9.5',
        variable: '0',
        ectc: '14.5',
        np: 90,
        joinIn: '45 days',
        buyback: 0,
        lwd: null,
        reason: 'Monetary Benefit',
        workingStatus: 'Working',
        workingMode: 'Hybrid',
        location: 'Gurgaon',
        hometown: 'Dehradun',
        holding: 'No',
        comm: '7.0',
        source: 'Old Data',
        edu: 'B.Tech',
        major: 'IT',
        dob: '1998-05-14',
        ownerId: debeeId,
        opening: 'Data Engineer (Azure)',
        sourcedDate: '2026-12-11',
        calledDate: '2026-12-12',
        step1: 'Interested But',
        step2: 'But Long NP',
        screening: 'NA',
        shared: 'NA',
        sharedDate: null,
        clientStage: 'NA',
        skills: [
          ['SQL', 4.5],
          ['Python', 4],
          ['Azure Data Factory', 2.5],
        ],
        remarks: 'Re-engage when she submits resignation or notice drops to 30 days.',
      },
      {
        name: 'Vikash Tiwari',
        gender: 'Male',
        phone: '9415223344',
        email: 'vikash.tiwari@example.com',
        exp: '7.0',
        ctc: '21.0',
        fixed: '20.0',
        variable: '1.0',
        ectc: '29.0',
        np: 0,
        joinIn: 'Immediate',
        buyback: 0,
        lwd: '2026-11-15',
        reason: 'LayOff',
        workingStatus: 'Not Working',
        workingMode: 'Hybrid',
        location: 'Noida',
        hometown: 'Kanpur',
        holding: 'No',
        comm: '6.5',
        source: 'Naukri',
        edu: 'B.Tech',
        major: 'CSE',
        dob: '1995-07-07',
        ownerId: actorUserId,
        opening: 'Sr. Software Engineer (Java)',
        sourcedDate: '2026-11-22',
        calledDate: '2026-11-23',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-11-25',
        clientStage: 'L1 Reject',
        skills: [
          ['Java', 7],
          ['Spring Boot', 5],
          ['Docker', 3],
        ],
        rounds: [
          {
            roundType: 'L1',
            scheduledAt: '2026-12-01 11:30',
            interviewerName: 'Kapil Dua',
            status: 'Completed - Rejected',
            feedback: 'Needs deeper hands-on Kubernetes debugging experience.',
          },
        ],
        remarks: 'Good fit for mid-level Java backend roles.',
      },
      {
        name: 'Aditi Kulkarni',
        gender: 'Female',
        phone: '9552008811',
        email: 'aditi.k@example.com',
        exp: '6.0',
        ctc: '14.5',
        fixed: '14.0',
        variable: '0.5',
        ectc: '19.0',
        np: 0,
        joinIn: 'Immediate',
        buyback: 0,
        lwd: '2026-09-25',
        reason: 'Professional Growth',
        workingStatus: 'Not Working',
        workingMode: 'Hybrid',
        location: 'Gurgaon',
        hometown: 'Pune',
        holding: 'No',
        comm: '8.0',
        source: 'LinkedIn',
        edu: 'B.E.',
        major: 'Computer Science',
        dob: '1996-10-30',
        ownerId: actorUserId,
        opening: 'Sr. Data Analyst / Scientist',
        sourcedDate: '2026-10-01',
        calledDate: '2026-10-02',
        step1: 'Interested',
        step2: 'Interested',
        screening: 'Screen Select',
        shared: 'Yes',
        sharedDate: '2026-10-06',
        clientStage: 'Final Select',
        skills: [
          ['Python', 6],
          ['Power BI', 5],
          ['SQL', 6],
          ['Machine Learning', 4],
        ],
        offer: {
          total: '18.50',
          fixed: '18.00',
          variable: '0.50',
          released: '2026-10-16',
          acceptance: 'Accepted',
          expectedDoj: '2026-11-02',
          actualDoj: '2026-11-02',
          docs: true,
          mailAck: true,
          bgv: 'Cleared',
          remarks: 'Joined on time.',
        },
        employee: {
          code: 'TL-2026-003',
          doj: '2026-11-02',
          finalCtc: '18.50',
          status: 'Serving Notice',
        },
        exit: {
          resignationDate: '2026-12-20',
          exitType: 'Voluntary',
          exitReason: 'Higher education fellowship',
          officialLwd: '2027-01-19',
          actualLwd: null,
          noticeDays: 30,
          assetsReturned: false,
          fnfStatus: 'Pending',
          handoverNotes: 'KT started with analytics pod.',
        },
        remarks: 'Currently serving notice; create replacement opening if needed.',
      },
    ];

    for (const row of seedRows) {
      const opening = opByName.get(row.opening);
      if (!opening) continue;

      const [cand] = await db
        .insert(candidates)
        .values({
          fullName: row.name,
          gender: row.gender,
          primaryPhone: row.phone,
          phoneNormalized: normalizePhone(row.phone),
          email: row.email,
          emailNormalized: normalizeEmail(row.email),
          dob: row.dob,
          maxEducation: row.edu,
          major: row.major,
          totalExpYears: row.exp,
          currentTotalCtc: row.ctc,
          currentFixedCtc: row.fixed,
          currentVariableCtc: row.variable,
          expectedCtc: row.ectc,
          officialNoticeDays: row.np,
          canJoinIn: row.joinIn,
          npBuybackDays: row.buyback,
          lastWorkingDay: row.lwd,
          reasonForChange: row.reason,
          workingStatus: row.workingStatus,
          workingMode: row.workingMode,
          currentLocation: row.location,
          hometown: row.hometown,
          holdingOfferRemarks: row.holding,
          commSkillsRating: row.comm,
          mailAckStatus: row.offer?.mailAck ? 'Received' : 'Pending',
          generalRemarks: row.remarks,
          resumeSource: row.source,
          ownerUserId: row.ownerId,
          uploadedByUserId: row.ownerId,
          modifiedByUserId: row.ownerId,
        })
        .returning();

      if (row.skills.length > 0) {
        await db.insert(candidateSkills).values(
          row.skills.map(([skillName, yearsExp]) => ({
            candidateId: cand.id,
            skillName,
            yearsExp: String(yearsExp),
          })),
        );
      }

      const stage = deriveCanonicalStage({
        step1Status: row.step1,
        internalScreening: row.screening,
        sharedWithClient: row.shared,
        clientStageStatus: row.clientStage,
        offerStatus: row.offer?.acceptance,
        hasEmployee: Boolean(row.employee),
      });

      const [appRow] = await db
        .insert(applications)
        .values({
          candidateId: cand.id,
          openingId: opening.id,
          ownerUserId: row.ownerId,
          callByUserId: row.ownerId,
          sourcedDate: row.sourcedDate,
          calledDate: row.calledDate,
          step1Status: row.step1,
          step2Detailed: row.step2,
          internalScreening: row.screening,
          sharedWithClient: row.shared,
          sharedWithClientDate: row.sharedDate,
          clientStageStatus: row.clientStage,
          currentStage: stage,
          comments: row.remarks,
        })
        .returning();

      if (row.rounds?.length) {
        await db.insert(interviewRounds).values(
          row.rounds.map((r) => ({
            applicationId: appRow.id,
            roundType: r.roundType,
            scheduledAt: r.scheduledAt,
            interviewerName: r.interviewerName,
            meetingMode: 'Video Call',
            status: r.status,
            feedback: r.feedback,
            createdByUserId: row.ownerId,
          })),
        );
      }

      if (row.offer) {
        await db.insert(offers).values({
          applicationId: appRow.id,
          offeredTotalCtc: row.offer.total,
          offeredFixedCtc: row.offer.fixed,
          offeredVariableCtc: row.offer.variable,
          offerReleasedDate: row.offer.released,
          acceptanceStatus: row.offer.acceptance,
          expectedDoj: row.offer.expectedDoj,
          actualDoj: row.offer.actualDoj ?? null,
          docsCollected: row.offer.docs,
          mailAckReceived: row.offer.mailAck,
          bgvStatus: row.offer.bgv,
          remarks: row.offer.remarks,
        });
      }

      if (row.employee) {
        const [emp] = await db
          .insert(employees)
          .values({
            employeeCode: row.employee.code,
            applicationId: appRow.id,
            candidateId: cand.id,
            clientId: opening.clientId,
            openingId: opening.id,
            recruiterUserId: row.ownerId,
            hiringManager: opening.hiringManager,
            designation: opening.profileName,
            doj: row.employee.doj,
            finalCtc: row.employee.finalCtc,
            workMode: opening.workMode,
            location: opening.jobLocation,
            status: row.employee.status,
          })
          .returning();

        if (row.exit) {
          await db.insert(exits).values({
            employeeId: emp.id,
            resignationDate: row.exit.resignationDate,
            exitType: row.exit.exitType,
            exitReason: row.exit.exitReason,
            officialLwd: row.exit.officialLwd,
            actualLwd: row.exit.actualLwd,
            noticeServedDays: row.exit.noticeDays,
            assetsReturned: row.exit.assetsReturned,
            fnfStatus: row.exit.fnfStatus,
            handoverNotes: row.exit.handoverNotes,
            createdByUserId: row.ownerId,
          });
        }
      }

      await logActivity({
        entityType: 'application',
        entityId: appRow.id,
        action: 'seeded',
        actorUserId: row.ownerId,
        summary: `Initial record loaded at stage "${stage}" for ${opening.profileName}`,
      });
    }

    return true;
  } catch (error) {
    console.error('Sample data seeding failed:', error);
    return false;
  }
}
