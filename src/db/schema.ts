import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('recruiter'), // 'admin' | 'recruiter'
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const clients = pgTable('clients', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  location: text('location'),
  contactNotes: text('contact_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const openings = pgTable(
  'openings',
  {
    id: serial('id').primaryKey(),
    serialNo: integer('serial_no'),
    clientId: integer('client_id')
      .references(() => clients.id)
      .notNull(),
    profileName: text('profile_name').notNull(),
    profileCategory: text('profile_category'),
    hiringManager: text('hiring_manager'),
    hiringReason: text('hiring_reason'),
    difficultyLevel: text('difficulty_level'),
    requiredSkills: text('required_skills'),
    mustHaveSkills: text('must_have_skills'),
    softwareVersions: text('software_versions'),
    keywords: text('keywords'),
    jobLocation: text('job_location'),
    positionLocation: text('position_location'),
    workLocation: text('work_location'),
    workMode: text('work_mode').default('Hybrid'),
    headcount: integer('headcount').notNull().default(1),
    experienceBand: text('experience_band'),
    budgetText: text('budget_text'),
    budgetMaxLpa: numeric('budget_max_lpa', { precision: 10, scale: 2 }),
    status: text('status').notNull().default('Working'), // 8 exact sheet statuses (+ legacy 'Open')
    requestDate: text('request_date'),
    closingDate: text('closing_date'),
    statusChangeDate: text('status_change_date'),
    jdLink: text('jd_link'),
    interviewQuestionsLink: text('interview_questions_link'),
    clientDiscussionLink: text('client_discussion_link'),
    mailFormatLink: text('mail_format_link'),
    sampleResumes: text('sample_resumes'),
    replacementForEmployeeId: integer('replacement_for_employee_id'),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('openings_client_idx').on(table.clientId),
    index('openings_status_idx').on(table.status),
    index('openings_category_idx').on(table.profileCategory),
  ],
);

export const candidates = pgTable(
  'candidates',
  {
    id: serial('id').primaryKey(),
    fullName: text('full_name').notNull(),
    gender: text('gender'),
    primaryPhone: text('primary_phone').notNull(),
    secondaryPhone: text('secondary_phone'),
    phoneNormalized: text('phone_normalized').notNull(),
    secondaryPhoneNormalized: text('secondary_phone_normalized'),
    email: text('email'),
    emailNormalized: text('email_normalized'),
    dob: text('dob'), // YYYY-MM-DD
    maxEducation: text('max_education'),
    major: text('major'),
    totalExpYears: numeric('total_exp_years', { precision: 6, scale: 2 }),
    currentTotalCtc: numeric('current_total_ctc', { precision: 10, scale: 2 }),
    currentFixedCtc: numeric('current_fixed_ctc', { precision: 10, scale: 2 }),
    currentVariableCtc: numeric('current_variable_ctc', { precision: 10, scale: 2 }),
    expectedCtc: numeric('expected_ctc', { precision: 10, scale: 2 }),
    officialNoticeDays: integer('official_notice_days'),
    canJoinIn: text('can_join_in'),
    npBuybackDays: integer('np_buyback_days'),
    lastWorkingDay: text('last_working_day'), // YYYY-MM-DD
    reasonForChange: text('reason_for_change'),
    workingStatus: text('working_status'), // 'Working' | 'Serving NP' | 'Not Working' | 'On Bench'
    workingMode: text('working_mode'), // 'WFH' | 'WFO' | 'Hybrid' | 'Both'
    currentLocation: text('current_location'),
    hometown: text('hometown'),
    holdingOfferRemarks: text('holding_offer_remarks'),
    commSkillsRating: numeric('comm_skills_rating', { precision: 4, scale: 1 }),
    dojLastCompany: text('doj_last_company'),
    mailAckStatus: text('mail_ack_status').default('Pending'), // 'Pending' | 'Received'
    generalRemarks: text('general_remarks'),
    resumeSource: text('resume_source'),
    ownerUserId: integer('owner_user_id')
      .references(() => users.id)
      .notNull(),
    uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id),
    modifiedByUserId: integer('modified_by_user_id').references(() => users.id),
    phoneEditedAt: timestamp('phone_edited_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('candidates_phone_norm_idx').on(table.phoneNormalized),
    index('candidates_email_norm_idx').on(table.emailNormalized),
    index('candidates_owner_idx').on(table.ownerUserId),
  ],
);

export const candidateSkills = pgTable(
  'candidate_skills',
  {
    id: serial('id').primaryKey(),
    candidateId: integer('candidate_id')
      .references(() => candidates.id, { onDelete: 'cascade' })
      .notNull(),
    skillName: text('skill_name').notNull(),
    yearsExp: numeric('years_exp', { precision: 6, scale: 2 }),
  },
  (table) => [
    index('candidate_skills_candidate_idx').on(table.candidateId),
    index('candidate_skills_name_idx').on(table.skillName),
  ],
);

export const applications = pgTable(
  'applications',
  {
    id: serial('id').primaryKey(),
    candidateId: integer('candidate_id')
      .references(() => candidates.id, { onDelete: 'cascade' })
      .notNull(),
    openingId: integer('opening_id')
      .references(() => openings.id)
      .notNull(),
    ownerUserId: integer('owner_user_id')
      .references(() => users.id)
      .notNull(),
    callByUserId: integer('call_by_user_id').references(() => users.id),
    sourcedDate: text('sourced_date').notNull(), // YYYY-MM-DD
    calledDate: text('called_date'),
    step1Status: text('step1_status').notNull().default('Interested'),
    step2Detailed: text('step2_detailed'),
    internalScreening: text('internal_screening').notNull().default('Pending'),
    assignedToInternal: boolean('assigned_to_internal').notNull().default(false),
    sharedWithClient: text('shared_with_client').notNull().default('NA'),
    sharedWithClientDate: text('shared_with_client_date'),
    clientStageStatus: text('client_stage_status').notNull().default('NA'),
    currentStage: text('current_stage').notNull().default('Sourced'),
    stageEnteredAt: timestamp('stage_entered_at').defaultNow().notNull(),
    comments: text('comments'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('applications_candidate_opening_uidx').on(table.candidateId, table.openingId),
    index('applications_owner_idx').on(table.ownerUserId),
    index('applications_opening_idx').on(table.openingId),
    index('applications_stage_idx').on(table.currentStage),
    index('applications_candidate_idx').on(table.candidateId),
    index('applications_internal_assigned_idx').on(table.assignedToInternal),
  ],
);

export const interviewRounds = pgTable(
  'interview_rounds',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .references(() => applications.id, { onDelete: 'cascade' })
      .notNull(),
    roundType: text('round_type').notNull(), // 'Internal' | 'L1' | 'L2' | 'L3' | 'Manager' | 'HR'
    roundNumber: integer('round_number').notNull().default(1),
    scheduledAt: text('scheduled_at'), // ISO string or YYYY-MM-DD HH:mm
    interviewerName: text('interviewer_name'),
    panelEmail: text('panel_email'),
    clientSpoc: text('client_spoc'),
    shortlistedBy: text('shortlisted_by'),
    meetingMode: text('meeting_mode').default('Video Call'),
    meetingLink: text('meeting_link'),
    slotConfirmed: boolean('slot_confirmed').notNull().default(false),
    attendanceStatus: text('attendance_status').notNull().default('Pending'), // 'Pending' | 'Joined' | 'No Show' | 'Rescheduled' | 'Cancelled'
    status: text('status').notNull().default('Scheduled'),
    decision: text('decision'), // 'Strong Yes' | 'Yes' | 'Hold' | 'No' | 'Strong No'
    scorecardCompleted: boolean('scorecard_completed').notNull().default(false),
    rating: numeric('rating', { precision: 3, scale: 1 }),
    techSkillsScore: text('tech_skills_score'),
    commScore: text('comm_score'),
    holdReason: text('hold_reason'),
    rejectionReason: text('rejection_reason'),
    feedback: text('feedback'),
    nextAction: text('next_action'),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('interview_rounds_app_idx').on(table.applicationId),
    index('interview_rounds_type_status_idx').on(table.roundType, table.status),
  ],
);

export const offers = pgTable(
  'offers',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id')
      .references(() => applications.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    offeredTotalCtc: numeric('offered_total_ctc', { precision: 10, scale: 2 }),
    offeredFixedCtc: numeric('offered_fixed_ctc', { precision: 10, scale: 2 }),
    offeredVariableCtc: numeric('offered_variable_ctc', { precision: 10, scale: 2 }),
    offerReleasedDate: text('offer_released_date'),
    acceptanceStatus: text('acceptance_status').notNull().default('Draft'), // 'Draft' | 'Released' | 'Accepted' | 'Declined' | 'Backed Out' | 'Counter Offer'
    expectedDoj: text('expected_doj'),
    actualDoj: text('actual_doj'),
    docsCollected: boolean('docs_collected').notNull().default(false),
    mailAckReceived: boolean('mail_ack_received').notNull().default(false),
    bgvStatus: text('bgv_status').notNull().default('Pending'), // 'Pending' | 'In Progress' | 'Cleared' | 'Flagged'
    remarks: text('remarks'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('offers_status_idx').on(table.acceptanceStatus)],
);

export const employees = pgTable(
  'employees',
  {
    id: serial('id').primaryKey(),
    employeeCode: text('employee_code').notNull().unique(),
    applicationId: integer('application_id')
      .references(() => applications.id)
      .notNull()
      .unique(),
    candidateId: integer('candidate_id')
      .references(() => candidates.id)
      .notNull(),
    clientId: integer('client_id')
      .references(() => clients.id)
      .notNull(),
    openingId: integer('opening_id')
      .references(() => openings.id)
      .notNull(),
    recruiterUserId: integer('recruiter_user_id')
      .references(() => users.id)
      .notNull(),
    hiringManager: text('hiring_manager'),
    designation: text('designation').notNull(),
    doj: text('doj').notNull(),
    finalCtc: numeric('final_ctc', { precision: 10, scale: 2 }),
    workMode: text('work_mode').default('Hybrid'),
    location: text('location'),
    status: text('status').notNull().default('Active'), // 'Active' | 'Serving Notice' | 'Exited'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('employees_recruiter_idx').on(table.recruiterUserId),
    index('employees_status_idx').on(table.status),
  ],
);

export const exits = pgTable('exits', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  resignationDate: text('resignation_date').notNull(),
  exitType: text('exit_type').notNull(), // 'Voluntary' | 'Terminated' | 'Contract End' | 'Client Ramp-Down' | 'Absconding'
  exitReason: text('exit_reason'),
  officialLwd: text('official_lwd'),
  actualLwd: text('actual_lwd'),
  noticeServedDays: integer('notice_served_days'),
  assetsReturned: boolean('assets_returned').notNull().default(false),
  fnfStatus: text('fnf_status').notNull().default('Pending'), // 'Pending' | 'In Progress' | 'Settled'
  handoverNotes: text('handover_notes'),
  replacementOpeningId: integer('replacement_opening_id').references(() => openings.id),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: serial('id').primaryKey(),
    entityType: text('entity_type').notNull(), // 'candidate' | 'application' | 'offer' | 'employee' | 'exit' | 'opening' | 'rbac' | 'commercial'
    entityId: integer('entity_id').notNull(),
    action: text('action').notNull(),
    actorUserId: integer('actor_user_id').references(() => users.id),
    summary: text('summary').notNull(),
    metadataJson: text('metadata_json'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('activity_logs_entity_idx').on(table.entityType, table.entityId)],
);

// Granular RBAC per-user overrides
export const userPermissions = pgTable(
  'user_permissions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    moduleKey: text('module_key').notNull(),
    canView: boolean('can_view').notNull().default(false),
    canEdit: boolean('can_edit').notNull().default(false),
    canDelete: boolean('can_delete').notNull().default(false),
    canExport: boolean('can_export').notNull().default(false),
    dataScope: text('data_scope').notNull().default('own'), // 'own' | 'all'
    updatedByUserId: integer('updated_by_user_id').references(() => users.id),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('user_permissions_user_module_idx').on(table.userId, table.moduleKey)],
);

// Pre-provisioned invites before a user signs in with Google
export const userInvites = pgTable('user_invites', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  rolePreset: text('role_preset').notNull().default('recruiter'),
  permissionsJson: text('permissions_json'),
  invitedByUserId: integer('invited_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Commercial Data: Rate Cards MDB
export const rateCards = pgTable(
  'rate_cards',
  {
    id: serial('id').primaryKey(),
    clientName: text('client_name').notNull(),
    clientId: integer('client_id').references(() => clients.id),
    skillSet: text('skill_set').notNull(),
    expSlab: text('exp_slab').notNull(), // '0-2' | '2-5' | '5-8' | '8-12' | '12+'
    dailyRateInr: numeric('daily_rate_inr', { precision: 12, scale: 2 }).notNull(),
    billableDaysPerYear: integer('billable_days_per_year').notNull().default(264),
    budgetLpa: numeric('budget_lpa', { precision: 10, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('INR'),
    effectiveFrom: text('effective_from'),
    notes: text('notes'),
    isActive: boolean('is_active').notNull().default(true),
    updatedByUserId: integer('updated_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('rate_cards_client_idx').on(table.clientName),
    index('rate_cards_slab_idx').on(table.expSlab),
  ],
);

// Commercial Data: IT Deployments billing & margin tracker
export const itDeployments = pgTable(
  'it_deployments',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id').references(() => employees.id),
    rateCardId: integer('rate_card_id').references(() => rateCards.id),
    consultantName: text('consultant_name').notNull(),
    clientName: text('client_name').notNull(),
    roleTitle: text('role_title').notNull(),
    expSlab: text('exp_slab').notNull().default('5-8'),
    dailyRateInr: numeric('daily_rate_inr', { precision: 12, scale: 2 }).notNull(),
    billableDaysPerMonth: integer('billable_days_per_month').notNull().default(22),
    costCtcLpa: numeric('cost_ctc_lpa', { precision: 10, scale: 2 }).notNull(),
    poNumber: text('po_number'),
    poStartDate: text('po_start_date'),
    poEndDate: text('po_end_date'),
    billingStatus: text('billing_status').notNull().default('Active'), // 'Active' | 'Ending Soon' | 'Hold' | 'Closed'
    paymentTerms: text('payment_terms').notNull().default('Net 30'),
    notes: text('notes'),
    updatedByUserId: integer('updated_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('it_deployments_client_idx').on(table.clientName),
    index('it_deployments_status_idx').on(table.billingStatus),
  ],
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  candidates: many(candidates),
  applications: many(applications),
  employees: many(employees),
}));

export const clientsRelations = relations(clients, ({ many }) => ({
  openings: many(openings),
  employees: many(employees),
}));

export const openingsRelations = relations(openings, ({ one, many }) => ({
  client: one(clients, { fields: [openings.clientId], references: [clients.id] }),
  applications: many(applications),
}));

export const candidatesRelations = relations(candidates, ({ one, many }) => ({
  owner: one(users, { fields: [candidates.ownerUserId], references: [users.id] }),
  skills: many(candidateSkills),
  applications: many(applications),
}));

export const candidateSkillsRelations = relations(candidateSkills, ({ one }) => ({
  candidate: one(candidates, {
    fields: [candidateSkills.candidateId],
    references: [candidates.id],
  }),
}));

export const applicationsRelations = relations(applications, ({ one, many }) => ({
  candidate: one(candidates, {
    fields: [applications.candidateId],
    references: [candidates.id],
  }),
  opening: one(openings, { fields: [applications.openingId], references: [openings.id] }),
  owner: one(users, { fields: [applications.ownerUserId], references: [users.id] }),
  rounds: many(interviewRounds),
  offer: one(offers, { fields: [applications.id], references: [offers.applicationId] }),
}));

export const interviewRoundsRelations = relations(interviewRounds, ({ one }) => ({
  application: one(applications, {
    fields: [interviewRounds.applicationId],
    references: [applications.id],
  }),
}));

export const employeesRelations = relations(employees, ({ one }) => ({
  candidate: one(candidates, { fields: [employees.candidateId], references: [candidates.id] }),
  client: one(clients, { fields: [employees.clientId], references: [clients.id] }),
  opening: one(openings, { fields: [employees.openingId], references: [openings.id] }),
  recruiter: one(users, { fields: [employees.recruiterUserId], references: [users.id] }),
  exit: one(exits, { fields: [employees.id], references: [exits.employeeId] }),
}));
