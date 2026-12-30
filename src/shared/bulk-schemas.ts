import {
  BGV_STATUS_OPTIONS,
  CLIENT_ROUND_TYPES,
  CLIENT_STAGE_OPTIONS,
  DIFFICULTY_LEVEL_OPTIONS,
  EXIT_TYPES,
  FNF_STATUS_OPTIONS,
  GENDER_OPTIONS,
  HIRING_REASON_OPTIONS,
  INTERNAL_SCREENING_OPTIONS,
  INTERVIEW_ATTENDANCE_OPTIONS,
  INTERVIEW_DECISIONS,
  MAIL_ACK_OPTIONS,
  MEETING_MODE_OPTIONS,
  OFFER_ACCEPTANCE_OPTIONS,
  OPENING_STATUS_OPTIONS,
  PROFILE_CATEGORY_OPTIONS,
  ROUND_STATUSES,
  SHARED_CLIENT_OPTIONS,
  STEP1_OPTIONS,
  WORKING_MODE_OPTIONS,
  WORKING_STATUS_OPTIONS,
} from './ats.ts';
import {
  DEPLOYMENT_STATUSES,
  EXP_SLABS,
  PAYMENT_TERMS_OPTIONS,
  type ModuleKey,
} from './rbac.ts';

export type BulkModuleKey =
  | 'candidates'
  | 'openings'
  | 'internal_interviews'
  | 'client_interviews'
  | 'offers'
  | 'joined'
  | 'exits'
  | 'rate_cards'
  | 'deployments';

export type BulkColumnType = 'text' | 'number' | 'integer' | 'date' | 'datetime' | 'boolean' | 'email' | 'phone' | 'enum';

export interface BulkColumnDef {
  key: string;
  label: string;
  required?: boolean;
  type: BulkColumnType;
  width?: number;
  enumValues?: readonly string[];
  dynamicLookup?: 'clients' | 'openings' | 'employee_codes';
  allowCustomValue?: boolean;
  description: string;
  sample: string;
}

export interface BulkModuleSchema {
  key: BulkModuleKey;
  permissionModule: ModuleKey;
  label: string;
  shortLabel: string;
  category: 'Recruitment' | 'HR Operations' | 'Commercial & Accounts';
  description: string;
  duplicateRuleLabel: string;
  filePrefix: string;
  columns: BulkColumnDef[];
}

export const RESUME_SOURCE_OPTIONS = [
  'Naukri',
  'LinkedIn',
  'Reference',
  'Mass Mail',
  'Old Data',
  'Indeed',
  'Shine',
  'Foundit',
  'Direct',
  'Agency',
] as const;

export const EMPLOYEE_STATUS_OPTIONS = ['Active', 'Serving Notice', 'Exited'] as const;
export const BOOL_YES_NO = ['Yes', 'No'] as const;

export const BULK_MODULE_SCHEMAS: Record<BulkModuleKey, BulkModuleSchema> = {
  candidates: {
    key: 'candidates',
    permissionModule: 'candidates',
    label: 'Master Candidates',
    shortLabel: 'Candidates',
    category: 'Recruitment',
    description:
      'Bulk add or update candidate profiles mapped to client openings, CTC, notice period, skills, and pipeline status.',
    duplicateRuleLabel: 'Candidate Phone / Email + Client & Opening',
    filePrefix: 'recova_candidates_template',
    columns: [
      { key: 'clientName', label: 'Client', required: true, type: 'text', width: 16, dynamicLookup: 'clients', allowCustomValue: true, description: 'Client account name (auto-created if new).', sample: 'CNH' },
      { key: 'profileName', label: 'Opening / Profile Name', required: true, type: 'text', width: 28, dynamicLookup: 'openings', allowCustomValue: true, description: 'Job role / requisition name (auto-created if new).', sample: 'Sr. Software Engineer (Java)' },
      { key: 'hiringManager', label: 'Hiring Manager', type: 'text', width: 18, description: 'Client hiring manager for the opening.', sample: 'Kapil Dua' },
      { key: 'fullName', label: 'Candidate Name', required: true, type: 'text', width: 22, description: 'Full name of the candidate.', sample: 'Sample Candidate Name' },
      { key: 'primaryPhone', label: 'Primary Phone', required: true, type: 'phone', width: 16, description: 'Primary mobile number (min 7 digits).', sample: '9000000001' },
      { key: 'secondaryPhone', label: 'Secondary Phone', type: 'phone', width: 16, description: 'Optional alternate contact number.', sample: '' },
      { key: 'email', label: 'Email ID', type: 'email', width: 26, description: 'Candidate email address.', sample: 'sample.candidate@example.com' },
      { key: 'gender', label: 'Gender', type: 'enum', width: 14, enumValues: GENDER_OPTIONS, description: 'Candidate gender.', sample: 'Male' },
      { key: 'resumeSource', label: 'Resume Source', type: 'enum', width: 15, enumValues: RESUME_SOURCE_OPTIONS, allowCustomValue: true, description: 'Channel where CV was sourced.', sample: 'Naukri' },
      { key: 'sourcedDate', label: 'Sourced Date', type: 'date', width: 14, description: 'Format YYYY-MM-DD (defaults to today).', sample: '2026-12-30' },
      { key: 'calledDate', label: 'Called Date', type: 'date', width: 14, description: 'Date candidate was contacted (YYYY-MM-DD).', sample: '2026-12-30' },
      { key: 'totalExpYears', label: 'Total Exp (Yrs)', type: 'number', width: 14, description: 'Total experience in years.', sample: '6.5' },
      { key: 'currentTotalCtc', label: 'Current Total CTC (LPA)', type: 'number', width: 18, description: 'Current total annual CTC in LPA.', sample: '18.0' },
      { key: 'currentFixedCtc', label: 'Current Fixed CTC (LPA)', type: 'number', width: 18, description: 'Current fixed annual CTC in LPA.', sample: '17.0' },
      { key: 'currentVariableCtc', label: 'Current Variable CTC (LPA)', type: 'number', width: 20, description: 'Current variable component in LPA.', sample: '1.0' },
      { key: 'expectedCtc', label: 'Expected CTC (LPA)', type: 'number', width: 16, description: 'Expected CTC in LPA.', sample: '24.0' },
      { key: 'officialNoticeDays', label: 'Notice Period (Days)', type: 'integer', width: 16, description: 'Official notice period in days.', sample: '30' },
      { key: 'canJoinIn', label: 'Can Join In', type: 'text', width: 14, description: 'e.g. Immediate, 15 days, 30 days.', sample: '15 days' },
      { key: 'npBuybackDays', label: 'NP Buyback Days', type: 'integer', width: 14, description: 'Buyback days if applicable.', sample: '0' },
      { key: 'lastWorkingDay', label: 'Last Working Day', type: 'date', width: 16, description: 'YYYY-MM-DD if serving notice.', sample: '' },
      { key: 'workingStatus', label: 'Working Status', type: 'enum', width: 15, enumValues: WORKING_STATUS_OPTIONS, description: 'Current employment status.', sample: 'Working' },
      { key: 'workingMode', label: 'Work Mode', type: 'enum', width: 13, enumValues: WORKING_MODE_OPTIONS, description: 'Preferred working mode.', sample: 'Hybrid' },
      { key: 'currentLocation', label: 'Current Location', type: 'text', width: 16, description: 'Candidate city.', sample: 'Gurgaon' },
      { key: 'hometown', label: 'Hometown', type: 'text', width: 14, description: 'Candidate hometown.', sample: 'Jaipur' },
      { key: 'reasonForChange', label: 'Reason for Change', type: 'text', width: 20, description: 'Why candidate is exploring roles.', sample: 'Professional Growth' },
      { key: 'holdingOfferRemarks', label: 'Holding Offer', type: 'text', width: 20, description: 'Existing offer details or No.', sample: 'No' },
      { key: 'commSkillsRating', label: 'Comm Rating (1-10)', type: 'number', width: 15, description: 'Communication score out of 10.', sample: '8' },
      { key: 'maxEducation', label: 'Max Education', type: 'text', width: 15, description: 'Highest degree (e.g. B.Tech, MCA).', sample: 'B.Tech' },
      { key: 'major', label: 'Major / Stream', type: 'text', width: 18, description: 'Field of study.', sample: 'Computer Science' },
      { key: 'dob', label: 'Date of Birth', type: 'date', width: 14, description: 'YYYY-MM-DD.', sample: '' },
      { key: 'mailAckStatus', label: 'Mail Ack', type: 'enum', width: 12, enumValues: MAIL_ACK_OPTIONS, description: 'Email acknowledgment status.', sample: 'Pending' },
      { key: 'skills', label: 'Skills (comma separated)', type: 'text', width: 28, description: 'e.g. Java:6, Spring Boot:4, AWS:3', sample: 'Java:6, Spring Boot:4, AWS:3' },
      { key: 'step1Status', label: 'Step 1 Status', type: 'enum', width: 18, enumValues: STEP1_OPTIONS, allowCustomValue: true, description: 'Initial screening call outcome.', sample: 'Interested' },
      { key: 'internalScreening', label: 'Internal Screening', type: 'enum', width: 18, enumValues: INTERNAL_SCREENING_OPTIONS, allowCustomValue: true, description: 'Internal screening status.', sample: 'Pending' },
      { key: 'assignedToInternal', label: 'Assign Internal (Yes/No)', type: 'boolean', width: 18, enumValues: BOOL_YES_NO, description: 'Send to Internal Interview queue?', sample: 'Yes' },
      { key: 'sharedWithClient', label: 'Shared with Client', type: 'enum', width: 18, enumValues: SHARED_CLIENT_OPTIONS, allowCustomValue: true, description: 'Client CV share status.', sample: 'NA' },
      { key: 'sharedWithClientDate', label: 'Shared Date', type: 'date', width: 14, description: 'YYYY-MM-DD when CV was shared.', sample: '' },
      { key: 'clientStageStatus', label: 'Client Stage Status', type: 'enum', width: 24, enumValues: CLIENT_STAGE_OPTIONS, allowCustomValue: true, description: 'Current client round status.', sample: 'NA' },
      { key: 'comments', label: 'Comments / Remarks', type: 'text', width: 28, description: 'Recruiter notes.', sample: 'Delete or replace this sample row before importing.' },
    ],
  },

  openings: {
    key: 'openings',
    permissionModule: 'openings',
    label: 'Openings & Clients',
    shortLabel: 'Openings',
    category: 'Recruitment',
    description: 'Bulk import client accounts and job requisitions with headcount, budget, skills, and hiring manager.',
    duplicateRuleLabel: 'Client + Opening Profile Name',
    filePrefix: 'recova_openings_template',
    columns: [
      { key: 'clientName', label: 'Client', required: true, type: 'text', width: 18, dynamicLookup: 'clients', allowCustomValue: true, description: 'Client account name (auto-created if new).', sample: 'CNH' },
      { key: 'profileName', label: 'Profile Name', required: true, type: 'text', width: 28, description: 'Role title / opening name.', sample: 'Sample Cloud Architect (AWS)' },
      { key: 'profileCategory', label: 'Profile Category', type: 'enum', width: 18, enumValues: PROFILE_CATEGORY_OPTIONS, allowCustomValue: true, description: 'Role family from Openings + JD sheet.', sample: 'Cloud' },
      { key: 'hiringManager', label: 'Hiring Manager', type: 'text', width: 18, description: 'Hiring manager or SPOC.', sample: 'Kapil Dua' },
      { key: 'status', label: 'Status', type: 'enum', width: 20, enumValues: OPENING_STATUS_OPTIONS, description: 'Exact 8 sheet statuses.', sample: 'Working' },
      { key: 'hiringReason', label: 'Hiring Reason', type: 'enum', width: 16, enumValues: HIRING_REASON_OPTIONS, description: 'New Hiring or Replacement.', sample: 'New Hiring' },
      { key: 'difficultyLevel', label: 'Difficulty Level', type: 'enum', width: 15, enumValues: DIFFICULTY_LEVEL_OPTIONS, description: 'Easy, Moderate, or Difficult.', sample: 'Difficult' },
      { key: 'headcount', label: 'Position Count', type: 'integer', width: 13, description: 'Number of open positions (min 1).', sample: '2' },
      { key: 'experienceBand', label: 'Experience Band', type: 'text', width: 16, description: 'e.g. 5-8 Years, 8+ Years.', sample: '5-8 Years' },
      { key: 'budgetText', label: 'Budget (Text / Slabs)', type: 'text', width: 22, description: 'Raw budget or multi-slab text.', sample: '24 LPA' },
      { key: 'budgetMaxLpa', label: 'Max Budget (LPA)', type: 'number', width: 15, description: 'Maximum annual budget in LPA.', sample: '24.0' },
      { key: 'positionLocation', label: 'Position Location', type: 'text', width: 18, description: 'Sheet position location.', sample: 'Gurgaon SEZ' },
      { key: 'workLocation', label: 'Work Location', type: 'text', width: 18, description: 'Actual work location.', sample: 'Gurgaon' },
      { key: 'jobLocation', label: 'Location Summary', type: 'text', width: 20, description: 'Target work city / region.', sample: 'Gurgaon (Hybrid)' },
      { key: 'workMode', label: 'Work Mode', type: 'enum', width: 13, enumValues: WORKING_MODE_OPTIONS, description: 'WFO, WFH, Hybrid, or Both.', sample: 'Hybrid' },
      { key: 'requestDate', label: 'Request Date', type: 'text', width: 15, description: 'YYYY-MM-DD or sheet date.', sample: '2026-12-30' },
      { key: 'closingDate', label: 'Closing Date', type: 'text', width: 15, description: 'YYYY-MM-DD if closed.', sample: '' },
      { key: 'requiredSkills', label: 'Required Skills', type: 'text', width: 32, description: 'Comma-separated key skills.', sample: 'AWS, Terraform, Kubernetes, Python' },
      { key: 'mustHaveSkills', label: 'Must Have Skills', type: 'text', width: 28, description: 'Non-negotiable skills.', sample: 'AWS, Terraform' },
      { key: 'softwareVersions', label: 'Software / Versions', type: 'text', width: 20, description: 'Specific tool versions if any.', sample: '' },
      { key: 'keywords', label: 'Any Keywords', type: 'text', width: 28, description: 'Search/Boolean keywords.', sample: 'AWS, Kubernetes, IaC' },
      { key: 'jdLink', label: 'JD Link / Filename', type: 'text', width: 26, description: 'JD URL or document title.', sample: 'JD - Cloud Architect.docx' },
      { key: 'interviewQuestionsLink', label: 'Interview Questions', type: 'text', width: 24, description: 'Questions URL or doc name.', sample: '' },
      { key: 'clientDiscussionLink', label: 'Client Discussion', type: 'text', width: 20, description: 'Discussion notes or URL.', sample: '' },
      { key: 'mailFormatLink', label: 'Mail Sharing Format', type: 'text', width: 20, description: 'Mail format URL or note.', sample: '' },
    ],
  },

  internal_interviews: {
    key: 'internal_interviews',
    permissionModule: 'internal_interviews',
    label: 'Internal Interviews',
    shortLabel: 'Internal Interviews',
    category: 'Recruitment',
    description: 'Bulk schedule or update internal screening rounds, decisions, scorecards, and panel feedback.',
    duplicateRuleLabel: 'Candidate + Opening + Internal Round #',
    filePrefix: 'recova_internal_interviews_template',
    columns: [
      { key: 'primaryPhone', label: 'Candidate Phone', type: 'phone', width: 16, description: 'Candidate phone to match existing profile (phone or email required).', sample: '9100000101' },
      { key: 'email', label: 'Candidate Email', type: 'email', width: 26, description: 'Candidate email to match existing profile.', sample: 'aarav.sharma.demo@example.in' },
      { key: 'profileName', label: 'Opening / Profile Name', required: true, type: 'text', width: 28, dynamicLookup: 'openings', description: 'Exact opening title for the application.', sample: 'Sr. Software Engineer (Java)' },
      { key: 'roundNumber', label: 'Round Number', type: 'integer', width: 13, description: 'Defaults to 1.', sample: '1' },
      { key: 'scheduledAt', label: 'Scheduled At', type: 'datetime', width: 19, description: 'YYYY-MM-DD HH:mm', sample: '2026-12-31 14:00' },
      { key: 'interviewerName', label: 'Interviewer Name', type: 'text', width: 20, description: 'Internal panel member name.', sample: 'Vikram Mehta' },
      { key: 'panelEmail', label: 'Panel Email', type: 'email', width: 24, description: 'Optional panelist email.', sample: '' },
      { key: 'shortlistedBy', label: 'Shortlisted By', type: 'text', width: 16, description: 'Recruiter or lead who shortlisted.', sample: 'Pankaj HR' },
      { key: 'meetingMode', label: 'Meeting Mode', type: 'enum', width: 15, enumValues: MEETING_MODE_OPTIONS, allowCustomValue: true, description: 'Call / video platform.', sample: 'Video Call' },
      { key: 'meetingLink', label: 'Meeting Link', type: 'text', width: 24, description: 'Optional meeting URL.', sample: '' },
      { key: 'slotConfirmed', label: 'Slot Confirmed (Yes/No)', type: 'boolean', width: 18, enumValues: BOOL_YES_NO, description: 'Whether candidate confirmed slot.', sample: 'Yes' },
      { key: 'attendanceStatus', label: 'Attendance', type: 'enum', width: 15, enumValues: INTERVIEW_ATTENDANCE_OPTIONS, description: 'Pending, Joined, No Show, etc.', sample: 'Pending' },
      { key: 'status', label: 'Round Status', required: true, type: 'enum', width: 22, enumValues: ROUND_STATUSES, description: 'Scheduled, Completed - Selected, etc.', sample: 'Scheduled' },
      { key: 'decision', label: 'Decision', type: 'enum', width: 14, enumValues: INTERVIEW_DECISIONS, description: 'Scorecard outcome gate.', sample: '' },
      { key: 'rating', label: 'Rating (1-5)', type: 'number', width: 12, description: 'Overall numeric rating.', sample: '4.2' },
      { key: 'techSkillsScore', label: 'Tech Score', type: 'text', width: 12, description: 'Technical score or band.', sample: 'Good' },
      { key: 'commScore', label: 'Comm Score', type: 'text', width: 12, description: 'Communication score or band.', sample: 'Strong' },
      { key: 'holdReason', label: 'Hold Reason', type: 'text', width: 20, description: 'Required context if put on hold.', sample: '' },
      { key: 'rejectionReason', label: 'Rejection Reason', type: 'text', width: 22, description: 'Reason if rejected.', sample: '' },
      { key: 'feedback', label: 'Feedback', type: 'text', width: 30, description: 'Detailed panel feedback.', sample: 'Replace with real candidate row before upload.' },
      { key: 'nextAction', label: 'Next Action', type: 'text', width: 22, description: 'Follow-up step.', sample: 'Collect scorecard' },
    ],
  },

  client_interviews: {
    key: 'client_interviews',
    permissionModule: 'client_interviews',
    label: 'Client Interviews',
    shortLabel: 'Client Interviews',
    category: 'Recruitment',
    description: 'Bulk log or update client interview rounds (L1, L2, L3, Manager, HR), client SPOC, and outcomes.',
    duplicateRuleLabel: 'Candidate + Opening + Round Type + Round #',
    filePrefix: 'recova_client_interviews_template',
    columns: [
      { key: 'primaryPhone', label: 'Candidate Phone', type: 'phone', width: 16, description: 'Candidate phone to match existing profile (phone or email required).', sample: '9100000110' },
      { key: 'email', label: 'Candidate Email', type: 'email', width: 26, description: 'Candidate email to match existing profile.', sample: 'neha.deshmukh.demo@example.in' },
      { key: 'profileName', label: 'Opening / Profile Name', required: true, type: 'text', width: 28, dynamicLookup: 'openings', description: 'Exact opening title for the application.', sample: 'Sr. Software Engineer (Java)' },
      { key: 'roundType', label: 'Round Type', required: true, type: 'enum', width: 14, enumValues: CLIENT_ROUND_TYPES, description: 'L1, L2, L3, Manager, or HR.', sample: 'L1' },
      { key: 'roundNumber', label: 'Round Number', type: 'integer', width: 13, description: 'Defaults to 1.', sample: '1' },
      { key: 'scheduledAt', label: 'Scheduled At', type: 'datetime', width: 19, description: 'YYYY-MM-DD HH:mm', sample: '2027-01-03 15:00' },
      { key: 'interviewerName', label: 'Client Panel Name', type: 'text', width: 20, description: 'Client interviewer name.', sample: 'Kapil Dua' },
      { key: 'clientSpoc', label: 'Client SPOC', type: 'text', width: 18, description: 'Client coordinator / TA contact.', sample: 'Ritu Jain' },
      { key: 'meetingMode', label: 'Meeting Mode', type: 'enum', width: 15, enumValues: MEETING_MODE_OPTIONS, allowCustomValue: true, description: 'Video platform or in-person.', sample: 'MS Teams' },
      { key: 'meetingLink', label: 'Meeting Link', type: 'text', width: 24, description: 'Optional invite URL.', sample: '' },
      { key: 'slotConfirmed', label: 'Slot Confirmed (Yes/No)', type: 'boolean', width: 18, enumValues: BOOL_YES_NO, description: 'Whether client/candidate confirmed slot.', sample: 'Yes' },
      { key: 'attendanceStatus', label: 'Attendance', type: 'enum', width: 15, enumValues: INTERVIEW_ATTENDANCE_OPTIONS, description: 'Pending, Joined, No Show, etc.', sample: 'Pending' },
      { key: 'status', label: 'Round Status', required: true, type: 'enum', width: 22, enumValues: ROUND_STATUSES, description: 'Scheduled, Completed - Selected, etc.', sample: 'Scheduled' },
      { key: 'decision', label: 'Decision', type: 'enum', width: 14, enumValues: INTERVIEW_DECISIONS, description: 'Strong Yes, Yes, Hold, No, Strong No.', sample: '' },
      { key: 'rating', label: 'Rating (1-5)', type: 'number', width: 12, description: 'Overall numeric rating.', sample: '' },
      { key: 'holdReason', label: 'Hold Reason', type: 'text', width: 20, description: 'Reason if placed on hold.', sample: '' },
      { key: 'rejectionReason', label: 'Rejection Reason', type: 'text', width: 22, description: 'Reason if rejected.', sample: '' },
      { key: 'feedback', label: 'Client Feedback', type: 'text', width: 30, description: 'Summary of client panel feedback.', sample: 'Replace with real client round before upload.' },
      { key: 'nextAction', label: 'Next Action', type: 'text', width: 22, description: 'Next round or offer step.', sample: 'Follow up for feedback' },
    ],
  },

  offers: {
    key: 'offers',
    permissionModule: 'offers',
    label: 'Offers & DOJ',
    shortLabel: 'Offers & DOJ',
    category: 'Recruitment',
    description: 'Bulk create or update offer letters, CTC breakup, acceptance status, BGV, and expected/actual DOJ.',
    duplicateRuleLabel: 'Candidate + Opening Application',
    filePrefix: 'recova_offers_template',
    columns: [
      { key: 'primaryPhone', label: 'Candidate Phone', type: 'phone', width: 16, description: 'Candidate phone to match application (phone or email required).', sample: '9100000113' },
      { key: 'email', label: 'Candidate Email', type: 'email', width: 26, description: 'Candidate email to match application.', sample: 'harshit.bansal.demo@example.in' },
      { key: 'profileName', label: 'Opening / Profile Name', required: true, type: 'text', width: 28, dynamicLookup: 'openings', description: 'Opening title for the candidate.', sample: 'Data Engineer (Azure)' },
      { key: 'offeredTotalCtc', label: 'Offered Total CTC (LPA)', required: true, type: 'number', width: 20, description: 'Total offered CTC in LPA.', sample: '22.50' },
      { key: 'offeredFixedCtc', label: 'Offered Fixed CTC (LPA)', type: 'number', width: 20, description: 'Fixed component in LPA.', sample: '21.00' },
      { key: 'offeredVariableCtc', label: 'Offered Variable CTC (LPA)', type: 'number', width: 22, description: 'Variable component in LPA.', sample: '1.50' },
      { key: 'offerReleasedDate', label: 'Offer Released Date', type: 'date', width: 18, description: 'YYYY-MM-DD.', sample: '2026-12-30' },
      { key: 'acceptanceStatus', label: 'Acceptance Status', required: true, type: 'enum', width: 18, enumValues: OFFER_ACCEPTANCE_OPTIONS, description: 'Draft, Released, Accepted, etc.', sample: 'Released' },
      { key: 'expectedDoj', label: 'Expected DOJ', type: 'date', width: 15, description: 'YYYY-MM-DD.', sample: '2027-01-20' },
      { key: 'actualDoj', label: 'Actual DOJ', type: 'date', width: 14, description: 'YYYY-MM-DD once joined.', sample: '' },
      { key: 'docsCollected', label: 'Docs Collected (Yes/No)', type: 'boolean', width: 18, enumValues: BOOL_YES_NO, description: 'All onboarding docs collected?', sample: 'Yes' },
      { key: 'mailAckReceived', label: 'Mail Ack Received (Yes/No)', type: 'boolean', width: 20, enumValues: BOOL_YES_NO, description: 'Signed email ack received?', sample: 'Yes' },
      { key: 'bgvStatus', label: 'BGV Status', type: 'enum', width: 14, enumValues: BGV_STATUS_OPTIONS, description: 'Pending, In Progress, Cleared, Flagged.', sample: 'In Progress' },
      { key: 'remarks', label: 'Remarks', type: 'text', width: 28, description: 'Pre-onboarding notes.', sample: 'Replace with real row before upload.' },
    ],
  },

  joined: {
    key: 'joined',
    permissionModule: 'joined',
    label: 'Joined Employees',
    shortLabel: 'Joined Employees',
    category: 'HR Operations',
    description: 'Bulk onboard joined employees from accepted applications with employee codes, DOJ, final CTC, and work mode.',
    duplicateRuleLabel: 'Employee Code or Candidate + Opening',
    filePrefix: 'recova_joined_employees_template',
    columns: [
      { key: 'employeeCode', label: 'Employee Code', type: 'text', width: 16, description: 'Unique employee code (auto-generated if blank).', sample: 'TL-2026-201' },
      { key: 'primaryPhone', label: 'Candidate Phone', type: 'phone', width: 16, description: 'Candidate phone to link application (phone or email required).', sample: '9100000115' },
      { key: 'email', label: 'Candidate Email', type: 'email', width: 26, description: 'Candidate email to link application.', sample: 'manish.yadav.demo@example.in' },
      { key: 'clientName', label: 'Client', required: true, type: 'text', width: 16, dynamicLookup: 'clients', description: 'Client name.', sample: 'CNH' },
      { key: 'profileName', label: 'Opening / Profile Name', required: true, type: 'text', width: 28, dynamicLookup: 'openings', description: 'Matched opening name.', sample: 'Sr. Software Engineer (Java)' },
      { key: 'designation', label: 'Designation', type: 'text', width: 24, description: 'Defaults to Opening name if blank.', sample: 'Sr. Software Engineer (Java)' },
      { key: 'doj', label: 'Date of Joining', required: true, type: 'date', width: 16, description: 'YYYY-MM-DD.', sample: '2027-01-11' },
      { key: 'finalCtc', label: 'Final CTC (LPA)', type: 'number', width: 15, description: 'Final joined CTC in LPA.', sample: '27.00' },
      { key: 'workMode', label: 'Work Mode', type: 'enum', width: 13, enumValues: WORKING_MODE_OPTIONS, description: 'WFO, WFH, Hybrid, or Both.', sample: 'Hybrid' },
      { key: 'location', label: 'Work Location', type: 'text', width: 18, description: 'Primary city / site.', sample: 'Gurgaon (Hybrid)' },
      { key: 'status', label: 'Employee Status', type: 'enum', width: 16, enumValues: EMPLOYEE_STATUS_OPTIONS, description: 'Active, Serving Notice, or Exited.', sample: 'Active' },
    ],
  },

  exits: {
    key: 'exits',
    permissionModule: 'exits',
    label: 'Exit Management',
    shortLabel: 'Exits',
    category: 'HR Operations',
    description: 'Bulk log or update employee resignations, official/actual LWD, asset return, and F&F settlement.',
    duplicateRuleLabel: 'Employee Code',
    filePrefix: 'recova_exits_template',
    columns: [
      { key: 'employeeCode', label: 'Employee Code', required: true, type: 'text', width: 16, dynamicLookup: 'employee_codes', description: 'Existing joined employee code.', sample: 'TL-2026-101' },
      { key: 'resignationDate', label: 'Resignation Date', required: true, type: 'date', width: 17, description: 'YYYY-MM-DD.', sample: '2026-12-30' },
      { key: 'exitType', label: 'Exit Type', required: true, type: 'enum', width: 18, enumValues: EXIT_TYPES, description: 'Voluntary, Terminated, Contract End, etc.', sample: 'Voluntary' },
      { key: 'exitReason', label: 'Exit Reason', type: 'text', width: 26, description: 'Short explanation of departure.', sample: 'Relocation' },
      { key: 'officialLwd', label: 'Official LWD', type: 'date', width: 15, description: 'YYYY-MM-DD.', sample: '2027-01-29' },
      { key: 'actualLwd', label: 'Actual LWD', type: 'date', width: 14, description: 'YYYY-MM-DD once relieved.', sample: '' },
      { key: 'noticeServedDays', label: 'Notice Served (Days)', type: 'integer', width: 18, description: 'Days of notice served.', sample: '30' },
      { key: 'assetsReturned', label: 'Assets Returned (Yes/No)', type: 'boolean', width: 20, enumValues: BOOL_YES_NO, description: 'Laptop/badge returned?', sample: 'No' },
      { key: 'fnfStatus', label: 'F&F Status', type: 'enum', width: 14, enumValues: FNF_STATUS_OPTIONS, description: 'Pending, In Progress, or Settled.', sample: 'Pending' },
      { key: 'handoverNotes', label: 'Handover Notes', type: 'text', width: 28, description: 'Knowledge transfer summary.', sample: 'Replace with real exit row before upload.' },
    ],
  },

  rate_cards: {
    key: 'rate_cards',
    permissionModule: 'commercial',
    label: 'Rate Cards MDB',
    shortLabel: 'Rate Cards',
    category: 'Commercial & Accounts',
    description: 'Bulk import client billing rate slabs, daily INR rates, billable days/year, and annual budget benchmarks.',
    duplicateRuleLabel: 'Client + Skill Set + Experience Slab',
    filePrefix: 'recova_rate_cards_template',
    columns: [
      { key: 'clientName', label: 'Client', required: true, type: 'text', width: 16, dynamicLookup: 'clients', allowCustomValue: true, description: 'Client account name.', sample: 'CNH' },
      { key: 'skillSet', label: 'Skill Set', required: true, type: 'text', width: 34, description: 'Technology stack / role band.', sample: 'Java, Spring Boot, Microservices, AWS' },
      { key: 'expSlab', label: 'Experience Slab', required: true, type: 'enum', width: 16, enumValues: EXP_SLABS, description: '0-2, 2-5, 5-8, 8-12, or 12+.', sample: '5-8' },
      { key: 'dailyRateInr', label: 'Daily Rate (INR)', required: true, type: 'number', width: 16, description: 'Billable day rate in INR.', sample: '12800' },
      { key: 'billableDaysPerYear', label: 'Billable Days / Year', type: 'integer', width: 18, description: 'Defaults to 264.', sample: '264' },
      { key: 'budgetLpa', label: 'Budget CTC (LPA)', required: true, type: 'number', width: 16, description: 'Target consultant cost in LPA.', sample: '15.00' },
      { key: 'effectiveFrom', label: 'Effective From', type: 'date', width: 15, description: 'YYYY-MM-DD.', sample: '2026-04-01' },
      { key: 'notes', label: 'Notes', type: 'text', width: 28, description: 'Optional slab notes.', sample: 'FY26-27 standard slab' },
      { key: 'isActive', label: 'Active (Yes/No)', type: 'boolean', width: 14, enumValues: BOOL_YES_NO, description: 'Defaults to Yes.', sample: 'Yes' },
    ],
  },

  deployments: {
    key: 'deployments',
    permissionModule: 'commercial',
    label: 'IT Deployments',
    shortLabel: 'IT Deployments',
    category: 'Commercial & Accounts',
    description: 'Bulk import active IT consultant deployments, PO dates, billing rates, CTC costs, and payment terms.',
    duplicateRuleLabel: 'PO Number (or Consultant + Client + Role)',
    filePrefix: 'recova_it_deployments_template',
    columns: [
      { key: 'consultantName', label: 'Consultant Name', required: true, type: 'text', width: 22, description: 'Deployed consultant full name.', sample: 'Sample Consultant' },
      { key: 'clientName', label: 'Client', required: true, type: 'text', width: 16, dynamicLookup: 'clients', allowCustomValue: true, description: 'Client account name.', sample: 'CNH' },
      { key: 'roleTitle', label: 'Role Title', required: true, type: 'text', width: 24, description: 'Billed role / designation.', sample: 'Senior Java Developer' },
      { key: 'expSlab', label: 'Experience Slab', type: 'enum', width: 16, enumValues: EXP_SLABS, description: '0-2, 2-5, 5-8, 8-12, or 12+.', sample: '5-8' },
      { key: 'dailyRateInr', label: 'Daily Rate (INR)', required: true, type: 'number', width: 16, description: 'Daily client billing rate (INR).', sample: '13000' },
      { key: 'billableDaysPerMonth', label: 'Billable Days / Month', type: 'integer', width: 19, description: 'Defaults to 22.', sample: '22' },
      { key: 'costCtcLpa', label: 'Cost CTC (LPA)', required: true, type: 'number', width: 15, description: 'Consultant annual CTC cost (LPA).', sample: '16.00' },
      { key: 'poNumber', label: 'PO Number', type: 'text', width: 20, description: 'Purchase Order reference.', sample: 'PO-CNH-2026-999' },
      { key: 'poStartDate', label: 'PO Start Date', type: 'date', width: 15, description: 'YYYY-MM-DD.', sample: '2026-10-01' },
      { key: 'poEndDate', label: 'PO End Date', type: 'date', width: 15, description: 'YYYY-MM-DD.', sample: '2027-09-30' },
      { key: 'billingStatus', label: 'Billing Status', type: 'enum', width: 15, enumValues: DEPLOYMENT_STATUSES, description: 'Active, Ending Soon, Hold, Closed.', sample: 'Active' },
      { key: 'paymentTerms', label: 'Payment Terms', type: 'enum', width: 14, enumValues: PAYMENT_TERMS_OPTIONS, description: 'Net 15, Net 30, Net 45, Net 60.', sample: 'Net 30' },
      { key: 'notes', label: 'Notes', type: 'text', width: 28, description: 'Optional deployment remarks.', sample: 'Replace with real PO row before upload.' },
    ],
  },
};

export const BULK_MODULE_LIST: BulkModuleSchema[] = [
  BULK_MODULE_SCHEMAS.openings,
  BULK_MODULE_SCHEMAS.candidates,
  BULK_MODULE_SCHEMAS.internal_interviews,
  BULK_MODULE_SCHEMAS.client_interviews,
  BULK_MODULE_SCHEMAS.offers,
  BULK_MODULE_SCHEMAS.joined,
  BULK_MODULE_SCHEMAS.exits,
  BULK_MODULE_SCHEMAS.rate_cards,
  BULK_MODULE_SCHEMAS.deployments,
];

export function isBulkModuleKey(raw: string): raw is BulkModuleKey {
  return raw in BULK_MODULE_SCHEMAS;
}

export interface BulkPreviewRow {
  rowIndex: number; // 1-based Excel row (header is row 1)
  data: Record<string, string>;
  status: 'valid' | 'duplicate' | 'error';
  errors: string[];
  warnings: string[];
  duplicateLabel?: string;
  matchedId?: number;
  canUpdate?: boolean;
}

export interface BulkParseResponse {
  module: BulkModuleKey;
  fileName: string;
  headersDetected: number;
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  warningCount: number;
  rows: BulkPreviewRow[];
}

export interface BulkCommitResponse {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  failures: Array<{ rowIndex: number; label: string; reason: string }>;
}
