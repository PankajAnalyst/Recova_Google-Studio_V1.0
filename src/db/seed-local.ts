import 'dotenv/config';
import { and, eq } from 'drizzle-orm';
import { DEV_PEER_RECRUITER, DEV_PERSONAS } from '../shared/dev-auth.ts';
import { normalizeEmail, normalizePhone } from '../shared/ats.ts';

// Hard safety stop: never allow local demo seeding in production / Cloud Run
if (
  process.env['NODE_ENV'] === 'production' ||
  process.env['K_SERVICE'] ||
  process.env['K_REVISION']
) {
  console.error('Refusing to run local demo seed in a production or Cloud Run environment.');
  process.exit(1);
}

interface SeedAppSpec {
  owner: 'recruiter' | 'peer';
  fullName: string;
  gender: string;
  phone: string;
  email: string;
  client: string;
  profile: string;
  exp: string;
  curCtc: string;
  expCtc: string;
  noticeDays: number;
  canJoinIn: string;
  workMode: string;
  location: string;
  source: string;
  sourcedDate: string;
  step1: string;
  internal: string;
  assignedInternal: boolean;
  shared: string;
  sharedDate?: string;
  clientStatus: string;
  stage: string;
  daysInStage: number;
  skills: Array<[string, string]>;
  comments: string;
  rounds?: Array<{
    roundType: string;
    roundNumber: number;
    scheduledAt: string;
    interviewerName: string;
    status: string;
    decision?: string;
    rating?: string;
    feedback?: string;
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
    ack: boolean;
    bgv: string;
    remarks: string;
  };
  employee?: {
    code: string;
    doj: string;
    finalCtc: string;
    status: 'Active' | 'Serving Notice';
    exit?: {
      resignationDate: string;
      exitType: string;
      exitReason: string;
      officialLwd: string;
      noticeServedDays: number;
      fnfStatus: string;
      handoverNotes: string;
    };
  };
}

const LOCAL_APPS: SeedAppSpec[] = [
  // 20 entries owned by primary Dev Recruiter (spanning all 9 canonical stages)
  {
    owner: 'recruiter',
    fullName: 'Aarav Sharma',
    gender: 'Male',
    phone: '9200000101',
    email: 'aarav.sharma.local@example.test',
    client: 'CNH',
    profile: 'Sr. Software Engineer (Java)',
    exp: '6.5',
    curCtc: '18.0',
    expCtc: '24.0',
    noticeDays: 30,
    canJoinIn: '30 days',
    workMode: 'Hybrid',
    location: 'Gurgaon',
    source: 'Naukri',
    sourcedDate: '2026-12-28',
    step1: 'Interested',
    internal: 'Pending',
    assignedInternal: false,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Sourced',
    daysInStage: 2,
    skills: [['Java', '6'], ['Spring Boot', '4'], ['AWS', '3']],
    comments: 'Strong microservices background.',
  },
  {
    owner: 'recruiter',
    fullName: 'Kavya Nair',
    gender: 'Female',
    phone: '9200000102',
    email: 'kavya.nair.local@example.test',
    client: 'IWS',
    profile: '.NET Fullstack Developer',
    exp: '5.0',
    curCtc: '14.5',
    expCtc: '19.5',
    noticeDays: 15,
    canJoinIn: '15 days',
    workMode: 'Hybrid',
    location: 'Noida',
    source: 'LinkedIn',
    sourcedDate: '2026-12-24',
    step1: 'Interested',
    internal: 'Pending',
    assignedInternal: false,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Sourced',
    daysInStage: 6,
    skills: [['.NET Core', '5'], ['React', '3'], ['SQL Server', '4']],
    comments: 'Waiting for updated CV copy.',
  },
  {
    owner: 'recruiter',
    fullName: 'Ritesh Kulkarni',
    gender: 'Male',
    phone: '9200000103',
    email: 'ritesh.kulkarni.local@example.test',
    client: 'TechVista',
    profile: 'Data Engineer (Azure)',
    exp: '4.5',
    curCtc: '13.0',
    expCtc: '18.0',
    noticeDays: 0,
    canJoinIn: 'Immediate',
    workMode: 'WFH',
    location: 'Pune',
    source: 'Naukri',
    sourcedDate: '2026-12-26',
    step1: 'Interested',
    internal: 'Pending',
    assignedInternal: false,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Sourced',
    daysInStage: 4,
    skills: [['Azure Data Factory', '4'], ['PySpark', '3'], ['SQL', '4']],
    comments: 'Immediate joiner from completed contract.',
  },
  {
    owner: 'recruiter',
    fullName: 'Ananya Verma',
    gender: 'Female',
    phone: '9200000104',
    email: 'ananya.verma.local@example.test',
    client: 'CNH',
    profile: 'Sr. Software Engineer (Java)',
    exp: '7.0',
    curCtc: '20.0',
    expCtc: '27.0',
    noticeDays: 30,
    canJoinIn: '30 days',
    workMode: 'Hybrid',
    location: 'Gurgaon',
    source: 'Reference',
    sourcedDate: '2026-12-19',
    step1: 'Interested',
    internal: 'Scheduled',
    assignedInternal: true,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Internal Screening',
    daysInStage: 5,
    skills: [['Java', '7'], ['Kafka', '4'], ['Kubernetes', '3']],
    comments: 'Internal technical screen scheduled.',
    rounds: [
      {
        roundType: 'Internal',
        roundNumber: 1,
        scheduledAt: '2026-12-31 11:00',
        interviewerName: 'Vikram Mehta',
        status: 'Scheduled',
      },
    ],
  },
  {
    owner: 'recruiter',
    fullName: 'Siddharth Rao',
    gender: 'Male',
    phone: '9200000105',
    email: 'siddharth.rao.local@example.test',
    client: 'FinEdge',
    profile: 'Frontend Engineer (React)',
    exp: '4.0',
    curCtc: '12.5',
    expCtc: '17.0',
    noticeDays: 30,
    canJoinIn: '20 days',
    workMode: 'Hybrid',
    location: 'Bengaluru',
    source: 'LinkedIn',
    sourcedDate: '2026-12-16',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Internal Screening',
    daysInStage: 3,
    skills: [['React', '4'], ['TypeScript', '3'], ['Tailwind', '2']],
    comments: 'Passed internal screen; ready to share with client.',
    rounds: [
      {
        roundType: 'Internal',
        roundNumber: 1,
        scheduledAt: '2026-12-22 15:00',
        interviewerName: 'Meera Kapoor',
        status: 'Completed - Selected',
        decision: 'Yes',
        rating: '4.3',
        feedback: 'Clean React architecture and strong state management.',
      },
    ],
  },
  {
    owner: 'recruiter',
    fullName: 'Tanvi Joshi',
    gender: 'Female',
    phone: '9200000106',
    email: 'tanvi.joshi.local@example.test',
    client: 'TechVista',
    profile: 'Cloud DevOps Lead',
    exp: '8.5',
    curCtc: '24.0',
    expCtc: '32.0',
    noticeDays: 60,
    canJoinIn: '30 days',
    workMode: 'Hybrid',
    location: 'Hyderabad',
    source: 'Foundit',
    sourcedDate: '2026-12-12',
    step1: 'Interested',
    internal: 'Feedback Pending',
    assignedInternal: true,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Internal Screening',
    daysInStage: 8,
    skills: [['AWS', '7'], ['Terraform', '5'], ['Kubernetes', '5']],
    comments: 'SLA overdue — awaiting internal scorecard.',
  },
  {
    owner: 'recruiter',
    fullName: 'Pranav Malhotra',
    gender: 'Male',
    phone: '9200000107',
    email: 'pranav.malhotra.local@example.test',
    client: 'CNH',
    profile: 'QA Automation Lead',
    exp: '6.0',
    curCtc: '15.0',
    expCtc: '21.0',
    noticeDays: 30,
    canJoinIn: '15 days',
    workMode: 'Hybrid',
    location: 'Delhi NCR',
    source: 'Naukri',
    sourcedDate: '2026-12-18',
    step1: 'Interested',
    internal: 'Scheduled',
    assignedInternal: true,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Internal Screening',
    daysInStage: 2,
    skills: [['Playwright', '3'], ['Selenium', '5'], ['API Testing', '5']],
    comments: 'Good automation exposure on CI pipelines.',
  },
  {
    owner: 'recruiter',
    fullName: 'Ishita Banerjee',
    gender: 'Female',
    phone: '9200000108',
    email: 'ishita.banerjee.local@example.test',
    client: 'CNH',
    profile: 'Sr. Software Engineer (Java)',
    exp: '7.5',
    curCtc: '21.0',
    expCtc: '28.0',
    noticeDays: 30,
    canJoinIn: '30 days',
    workMode: 'Hybrid',
    location: 'Gurgaon',
    source: 'LinkedIn',
    sourcedDate: '2026-12-10',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-12-20',
    clientStatus: 'Shortlisting Pending',
    stage: 'Shared with Client',
    daysInStage: 4,
    skills: [['Java', '7'], ['Spring Cloud', '5'], ['PostgreSQL', '4']],
    comments: 'Shared profile with hiring manager.',
  },
  {
    owner: 'recruiter',
    fullName: 'Karan Gill',
    gender: 'Male',
    phone: '9200000109',
    email: 'karan.gill.local@example.test',
    client: 'IWS',
    profile: '.NET Fullstack Developer',
    exp: '6.0',
    curCtc: '16.5',
    expCtc: '22.0',
    noticeDays: 30,
    canJoinIn: '20 days',
    workMode: 'Hybrid',
    location: 'Noida',
    source: 'Naukri',
    sourcedDate: '2026-12-09',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-12-19',
    clientStatus: 'To be Interviewed',
    stage: 'Shared with Client',
    daysInStage: 7,
    skills: [['C#', '6'], ['Angular', '4'], ['Azure', '3']],
    comments: 'Client requested evening interview slot.',
  },
  // Multi-role candidate (Neha Deshmukh submitted to 2 openings for 2x badge testing)
  {
    owner: 'recruiter',
    fullName: 'Neha Deshmukh',
    gender: 'Female',
    phone: '9200000110',
    email: 'neha.deshmukh.local@example.test',
    client: 'CNH',
    profile: 'Sr. Software Engineer (Java)',
    exp: '6.8',
    curCtc: '19.0',
    expCtc: '25.5',
    noticeDays: 30,
    canJoinIn: '25 days',
    workMode: 'Hybrid',
    location: 'Gurgaon',
    source: 'LinkedIn',
    sourcedDate: '2026-11-28',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-12-05',
    clientStatus: 'L2 Scheduled',
    stage: 'Client Interview',
    daysInStage: 3,
    skills: [['Java', '6'], ['React', '3'], ['AWS', '4']],
    comments: 'Cleared L1 with Strong Yes; L2 scheduled.',
    rounds: [
      {
        roundType: 'L1',
        roundNumber: 1,
        scheduledAt: '2026-12-18 14:00',
        interviewerName: 'Kapil Dua',
        status: 'Completed - Selected',
        decision: 'Strong Yes',
        rating: '4.6',
        feedback: 'Very strong system design fundamentals.',
      },
      {
        roundType: 'L2',
        roundNumber: 2,
        scheduledAt: '2027-01-03 15:30',
        interviewerName: 'Ritu Jain',
        status: 'Scheduled',
      },
    ],
  },
  {
    owner: 'recruiter',
    fullName: 'Neha Deshmukh',
    gender: 'Female',
    phone: '9200000110',
    email: 'neha.deshmukh.local@example.test',
    client: 'IWS',
    profile: '.NET Fullstack Developer',
    exp: '6.8',
    curCtc: '19.0',
    expCtc: '25.5',
    noticeDays: 30,
    canJoinIn: '25 days',
    workMode: 'Hybrid',
    location: 'Gurgaon',
    source: 'LinkedIn',
    sourcedDate: '2026-12-04',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-12-10',
    clientStatus: 'L1 Scheduled',
    stage: 'Client Interview',
    daysInStage: 2,
    skills: [['Java', '6'], ['React', '3'], ['AWS', '4']],
    comments: 'Cross-submitted as backup fullstack fit.',
  },
  {
    owner: 'recruiter',
    fullName: 'Devansh Arora',
    gender: 'Male',
    phone: '9200000111',
    email: 'devansh.arora.local@example.test',
    client: 'TechVista',
    profile: 'Data Engineer (Azure)',
    exp: '5.5',
    curCtc: '16.0',
    expCtc: '22.0',
    noticeDays: 30,
    canJoinIn: '30 days',
    workMode: 'WFH',
    location: 'Pune',
    source: 'Naukri',
    sourcedDate: '2026-11-22',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-12-01',
    clientStatus: 'Feedback Pending',
    stage: 'Client Interview',
    daysInStage: 6,
    skills: [['Azure Synapse', '4'], ['Databricks', '3'], ['Python', '5']],
    comments: 'L1 completed; awaiting panel feedback.',
  },
  {
    owner: 'recruiter',
    fullName: 'Simran Kaur',
    gender: 'Female',
    phone: '9200000112',
    email: 'simran.kaur.local@example.test',
    client: 'FinEdge',
    profile: 'Frontend Engineer (React)',
    exp: '5.0',
    curCtc: '15.0',
    expCtc: '20.5',
    noticeDays: 15,
    canJoinIn: '15 days',
    workMode: 'Hybrid',
    location: 'Bengaluru',
    source: 'Reference',
    sourcedDate: '2026-11-18',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-11-26',
    clientStatus: 'Manager Round',
    stage: 'Client Interview',
    daysInStage: 3,
    skills: [['React', '5'], ['Next.js', '3'], ['TypeScript', '4']],
    comments: 'Strong frontend polish, manager chat next.',
  },
  {
    owner: 'recruiter',
    fullName: 'Harshit Bansal',
    gender: 'Male',
    phone: '9200000113',
    email: 'harshit.bansal.local@example.test',
    client: 'TechVista',
    profile: 'Data Engineer (Azure)',
    exp: '6.2',
    curCtc: '17.5',
    expCtc: '23.0',
    noticeDays: 30,
    canJoinIn: '30 days',
    workMode: 'WFH',
    location: 'Noida',
    source: 'Naukri',
    sourcedDate: '2026-10-25',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-11-05',
    clientStatus: 'Final Selected',
    stage: 'Selected',
    daysInStage: 2,
    skills: [['Azure', '5'], ['PySpark', '4'], ['Snowflake', '3']],
    comments: 'Selected by client; offer draft in preparation.',
  },
  {
    owner: 'recruiter',
    fullName: 'Pooja Menon',
    gender: 'Female',
    phone: '9200000114',
    email: 'pooja.menon.local@example.test',
    client: 'CNH',
    profile: 'QA Automation Lead',
    exp: '7.0',
    curCtc: '17.0',
    expCtc: '23.5',
    noticeDays: 30,
    canJoinIn: '20 days',
    workMode: 'Hybrid',
    location: 'Gurgaon',
    source: 'LinkedIn',
    sourcedDate: '2026-10-12',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-10-20',
    clientStatus: 'Offer Released',
    stage: 'Offer Stage',
    daysInStage: 3,
    skills: [['Playwright', '4'], ['Java', '5'], ['Cypress', '3']],
    comments: 'Offer released; awaiting signed acceptance.',
    offer: {
      total: '23.00',
      fixed: '21.50',
      variable: '1.50',
      released: '2026-12-26',
      acceptance: 'Released',
      expectedDoj: '2027-01-20',
      docs: true,
      ack: false,
      bgv: 'In Progress',
      remarks: 'BGV check initiated.',
    },
  },
  {
    owner: 'recruiter',
    fullName: 'Gaurav Tiwari',
    gender: 'Male',
    phone: '9200000115',
    email: 'gaurav.tiwari.local@example.test',
    client: 'TechVista',
    profile: 'Cloud DevOps Lead',
    exp: '9.0',
    curCtc: '25.0',
    expCtc: '32.5',
    noticeDays: 30,
    canJoinIn: 'Immediate',
    workMode: 'Hybrid',
    location: 'Hyderabad',
    source: 'Reference',
    sourcedDate: '2026-10-05',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-10-14',
    clientStatus: 'Offer Accepted',
    stage: 'Offer Stage',
    daysInStage: 4,
    skills: [['AWS', '8'], ['Kubernetes', '6'], ['CI/CD', '7']],
    comments: 'Accepted offer; joining in January.',
    offer: {
      total: '31.50',
      fixed: '29.00',
      variable: '2.50',
      released: '2026-12-18',
      acceptance: 'Accepted',
      expectedDoj: '2027-01-12',
      docs: true,
      ack: true,
      bgv: 'Cleared',
      remarks: 'All onboarding documents verified.',
    },
  },
  {
    owner: 'recruiter',
    fullName: 'Manish Yadav',
    gender: 'Male',
    phone: '9200000116',
    email: 'manish.yadav.local@example.test',
    client: 'CNH',
    profile: 'Sr. Software Engineer (Java)',
    exp: '8.0',
    curCtc: '21.0',
    expCtc: '27.0',
    noticeDays: 30,
    canJoinIn: 'Joined',
    workMode: 'Hybrid',
    location: 'Gurgaon',
    source: 'Naukri',
    sourcedDate: '2026-08-20',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-08-28',
    clientStatus: 'Joined',
    stage: 'Joined',
    daysInStage: 60,
    skills: [['Java', '8'], ['Spring Boot', '6'], ['Microservices', '6']],
    comments: 'Successfully onboarded.',
    offer: {
      total: '27.00',
      fixed: '25.00',
      variable: '2.00',
      released: '2026-09-25',
      acceptance: 'Accepted',
      expectedDoj: '2026-10-28',
      actualDoj: '2026-10-28',
      docs: true,
      ack: true,
      bgv: 'Cleared',
      remarks: 'Joined on time.',
    },
    employee: {
      code: 'DEV-2026-101',
      doj: '2026-10-28',
      finalCtc: '27.00',
      status: 'Active',
    },
  },
  {
    owner: 'recruiter',
    fullName: 'Shruti Patel',
    gender: 'Female',
    phone: '9200000117',
    email: 'shruti.patel.local@example.test',
    client: 'IWS',
    profile: '.NET Fullstack Developer',
    exp: '5.5',
    curCtc: '14.0',
    expCtc: '18.5',
    noticeDays: 30,
    canJoinIn: 'Joined',
    workMode: 'Hybrid',
    location: 'Noida',
    source: 'LinkedIn',
    sourcedDate: '2026-08-05',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-08-14',
    clientStatus: 'Joined',
    stage: 'Joined',
    daysInStage: 85,
    skills: [['.NET Core', '5'], ['Angular', '4'], ['Azure', '3']],
    comments: 'Currently serving notice — relocation exit.',
    offer: {
      total: '18.50',
      fixed: '17.50',
      variable: '1.00',
      released: '2026-09-05',
      acceptance: 'Accepted',
      expectedDoj: '2026-10-05',
      actualDoj: '2026-10-05',
      docs: true,
      ack: true,
      bgv: 'Cleared',
      remarks: 'Joined as planned.',
    },
    employee: {
      code: 'DEV-2026-102',
      doj: '2026-10-05',
      finalCtc: '18.50',
      status: 'Serving Notice',
      exit: {
        resignationDate: '2026-12-20',
        exitType: 'Voluntary',
        exitReason: 'Relocation to Mumbai',
        officialLwd: '2027-01-19',
        noticeServedDays: 10,
        fnfStatus: 'Pending',
        handoverNotes: 'KT in progress with backup engineer.',
      },
    },
  },
  {
    owner: 'recruiter',
    fullName: 'Vikash Kumar',
    gender: 'Male',
    phone: '9200000118',
    email: 'vikash.kumar.local@example.test',
    client: 'FinEdge',
    profile: 'Frontend Engineer (React)',
    exp: '4.5',
    curCtc: '13.5',
    expCtc: '18.0',
    noticeDays: 60,
    canJoinIn: '45 days',
    workMode: 'Hybrid',
    location: 'Bengaluru',
    source: 'Naukri',
    sourcedDate: '2026-11-12',
    step1: 'Interested',
    internal: 'On Hold',
    assignedInternal: true,
    shared: 'NA',
    clientStatus: 'Hold',
    stage: 'On Hold',
    daysInStage: 11,
    skills: [['React', '4'], ['Redux', '4'], ['JavaScript', '5']],
    comments: 'Client temporarily paused Q4 hiring for this band.',
  },
  {
    owner: 'recruiter',
    fullName: 'Deepika Joshi',
    gender: 'Female',
    phone: '9200000119',
    email: 'deepika.joshi.local@example.test',
    client: 'CNH',
    profile: 'QA Automation Lead',
    exp: '6.0',
    curCtc: '16.0',
    expCtc: '25.0',
    noticeDays: 90,
    canJoinIn: '60 days',
    workMode: 'WFH',
    location: 'Jaipur',
    source: 'Foundit',
    sourcedDate: '2026-10-15',
    step1: 'Interested',
    internal: 'Rejected',
    assignedInternal: true,
    shared: 'NA',
    clientStatus: 'Rejected',
    stage: 'Rejected / Dropped',
    daysInStage: 18,
    skills: [['Selenium', '5'], ['TestNG', '4']],
    comments: 'Budget mismatch and non-negotiable 90-day notice.',
  },

  // 4 entries owned by Peer Recruiter (hidden from primary Recruiter, visible to Admin/Viewer,
  // and testable in Duplicate Check e.g. phone 9300000201!)
  {
    owner: 'peer',
    fullName: 'Raghavendra Iyer',
    gender: 'Male',
    phone: '9300000201',
    email: 'raghav.iyer.peer@example.test',
    client: 'CNH',
    profile: 'Sr. Software Engineer (Java)',
    exp: '7.0',
    curCtc: '19.5',
    expCtc: '26.0',
    noticeDays: 30,
    canJoinIn: '30 days',
    workMode: 'Hybrid',
    location: 'Gurgaon',
    source: 'LinkedIn',
    sourcedDate: '2026-12-21',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-12-24',
    clientStatus: 'Shortlisting Pending',
    stage: 'Shared with Client',
    daysInStage: 3,
    skills: [['Java', '7'], ['Spring Boot', '6'], ['Docker', '4']],
    comments: 'Owned by Peer Recruiter (use 9300000201 in Duplicate Check!).',
  },
  {
    owner: 'peer',
    fullName: 'Sneha Chatterjee',
    gender: 'Female',
    phone: '9300000202',
    email: 'sneha.chatterjee.peer@example.test',
    client: 'TechVista',
    profile: 'Cloud DevOps Lead',
    exp: '8.0',
    curCtc: '22.0',
    expCtc: '30.0',
    noticeDays: 30,
    canJoinIn: '30 days',
    workMode: 'Hybrid',
    location: 'Hyderabad',
    source: 'Naukri',
    sourcedDate: '2026-12-15',
    step1: 'Interested',
    internal: 'Scheduled',
    assignedInternal: true,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Internal Screening',
    daysInStage: 4,
    skills: [['AWS', '7'], ['Terraform', '5'], ['Ansible', '4']],
    comments: 'Owned by Peer Recruiter — hidden from primary Recruiter.',
  },
  {
    owner: 'peer',
    fullName: 'Nikhil Malhotra',
    gender: 'Male',
    phone: '9300000203',
    email: 'nikhil.malhotra.peer@example.test',
    client: 'FinEdge',
    profile: 'Frontend Engineer (React)',
    exp: '5.0',
    curCtc: '15.0',
    expCtc: '21.0',
    noticeDays: 15,
    canJoinIn: '15 days',
    workMode: 'Hybrid',
    location: 'Bengaluru',
    source: 'Reference',
    sourcedDate: '2026-12-10',
    step1: 'Interested',
    internal: 'Completed - Selected',
    assignedInternal: true,
    shared: 'Shared',
    sharedDate: '2026-12-18',
    clientStatus: 'L1 Scheduled',
    stage: 'Client Interview',
    daysInStage: 2,
    skills: [['React', '5'], ['TypeScript', '4'], ['GraphQL', '3']],
    comments: 'Owned by Peer Recruiter.',
  },
  {
    owner: 'peer',
    fullName: 'Aditi Kulkarni',
    gender: 'Female',
    phone: '9300000204',
    email: 'aditi.kulkarni.peer@example.test',
    client: 'IWS',
    profile: '.NET Fullstack Developer',
    exp: '4.0',
    curCtc: '12.0',
    expCtc: '16.5',
    noticeDays: 0,
    canJoinIn: 'Immediate',
    workMode: 'WFH',
    location: 'Noida',
    source: 'Naukri',
    sourcedDate: '2026-12-27',
    step1: 'Interested',
    internal: 'Pending',
    assignedInternal: false,
    shared: 'NA',
    clientStatus: 'NA',
    stage: 'Sourced',
    daysInStage: 2,
    skills: [['.NET Core', '4'], ['React', '2'], ['SQL', '4']],
    comments: 'Owned by Peer Recruiter.',
  },
];

async function run() {
  const { db, createPool } = await import('./index.ts');
  const {
    applications,
    candidates,
    candidateSkills,
    clients,
    employees,
    exits,
    interviewRounds,
    itDeployments,
    offers,
    openings,
    rateCards,
    users,
  } = await import('./schema.ts');

  const pool = createPool();

  try {
    console.log('Seeding local multi-role Recova HR dataset...');

    // 1. Ensure 4 switcher personas + 1 peer recruiter exist
    const userByKey: Record<string, number> = {};
    for (const p of [...DEV_PERSONAS, { ...DEV_PEER_RECRUITER, key: 'peer' }]) {
      const existing = await db.select().from(users).where(eq(users.email, p.email)).limit(1);
      if (existing.length > 0) {
        userByKey[p.key] = existing[0].id;
      } else {
        const [inserted] = await db
          .insert(users)
          .values({
            uid: p.uid,
            email: p.email,
            fullName: p.fullName,
            role: p.role,
            isActive: true,
          })
          .returning();
        userByKey[p.key] = inserted.id;
      }
    }

    const adminId = userByKey['admin'];
    const recruiterId = userByKey['recruiter'];
    const peerId = userByKey['peer'];
    const commercialId = userByKey['commercial'];

    // 2. Clients
    const clientDefs = [
      { name: 'CNH', location: 'Gurgaon / Pan India', contactNotes: 'Enterprise engineering accounts' },
      { name: 'IWS', location: 'Noida / Hybrid', contactNotes: 'Fullstack & cloud modernization' },
      { name: 'TechVista', location: 'Hyderabad / Pune', contactNotes: 'Data & DevOps engagements' },
      { name: 'FinEdge', location: 'Bengaluru', contactNotes: 'Digital banking frontend team' },
    ];
    const clientMap: Record<string, number> = {};
    for (const c of clientDefs) {
      const existing = await db.select().from(clients).where(eq(clients.name, c.name)).limit(1);
      if (existing.length > 0) {
        clientMap[c.name] = existing[0].id;
      } else {
        const [inserted] = await db.insert(clients).values(c).returning();
        clientMap[c.name] = inserted.id;
      }
    }

    // 3. Openings
    const openingDefs = [
      {
        client: 'CNH',
        profileName: 'Sr. Software Engineer (Java)',
        hiringManager: 'Kapil Dua',
        requiredSkills: 'Java, Spring Boot, Microservices, AWS',
        jobLocation: 'Gurgaon (Hybrid)',
        workMode: 'Hybrid',
        headcount: 4,
        budgetMaxLpa: '28.00',
      },
      {
        client: 'CNH',
        profileName: 'QA Automation Lead',
        hiringManager: 'Ritu Jain',
        requiredSkills: 'Playwright, Selenium, Java, CI/CD',
        jobLocation: 'Gurgaon (Hybrid)',
        workMode: 'Hybrid',
        headcount: 2,
        budgetMaxLpa: '24.00',
      },
      {
        client: 'IWS',
        profileName: '.NET Fullstack Developer',
        hiringManager: 'Saurabh Garg',
        requiredSkills: '.NET Core, C#, Angular/React, SQL Server',
        jobLocation: 'Noida (Hybrid)',
        workMode: 'Hybrid',
        headcount: 3,
        budgetMaxLpa: '23.00',
      },
      {
        client: 'TechVista',
        profileName: 'Data Engineer (Azure)',
        hiringManager: 'Deepak Nair',
        requiredSkills: 'Azure Data Factory, PySpark, Databricks, SQL',
        jobLocation: 'Pune / WFH',
        workMode: 'WFH',
        headcount: 2,
        budgetMaxLpa: '25.00',
      },
      {
        client: 'TechVista',
        profileName: 'Cloud DevOps Lead',
        hiringManager: 'Anjali Menon',
        requiredSkills: 'AWS, Terraform, Kubernetes, CI/CD',
        jobLocation: 'Hyderabad (Hybrid)',
        workMode: 'Hybrid',
        headcount: 2,
        budgetMaxLpa: '34.00',
      },
      {
        client: 'FinEdge',
        profileName: 'Frontend Engineer (React)',
        hiringManager: 'Arjun Shetty',
        requiredSkills: 'React, TypeScript, Next.js, Tailwind',
        jobLocation: 'Bengaluru (Hybrid)',
        workMode: 'Hybrid',
        headcount: 2,
        budgetMaxLpa: '22.00',
      },
    ];
    const openingMap: Record<string, number> = {};
    for (const o of openingDefs) {
      const clientId = clientMap[o.client];
      const existing = await db
        .select()
        .from(openings)
        .where(and(eq(openings.clientId, clientId), eq(openings.profileName, o.profileName)))
        .limit(1);
      if (existing.length > 0) {
        openingMap[`${o.client}::${o.profileName}`] = existing[0].id;
      } else {
        const [inserted] = await db
          .insert(openings)
          .values({
            clientId,
            profileName: o.profileName,
            hiringManager: o.hiringManager,
            requiredSkills: o.requiredSkills,
            jobLocation: o.jobLocation,
            workMode: o.workMode,
            headcount: o.headcount,
            budgetMaxLpa: o.budgetMaxLpa,
            status: 'Open',
            createdByUserId: adminId,
          })
          .returning();
        openingMap[`${o.client}::${o.profileName}`] = inserted.id;
      }
    }

    // 4. Candidates + Applications + Rounds + Offers + Employees + Exits
    let createdApps = 0;
    for (const spec of LOCAL_APPS) {
      const ownerId = spec.owner === 'recruiter' ? recruiterId : peerId;
      const phoneNorm = normalizePhone(spec.phone);
      const emailNorm = normalizeEmail(spec.email);

      let candidateId: number;
      const existingCand = await db
        .select()
        .from(candidates)
        .where(eq(candidates.phoneNormalized, phoneNorm))
        .limit(1);
      if (existingCand.length > 0) {
        candidateId = existingCand[0].id;
      } else {
        const [cand] = await db
          .insert(candidates)
          .values({
            fullName: spec.fullName,
            gender: spec.gender,
            primaryPhone: spec.phone,
            phoneNormalized: phoneNorm,
            email: spec.email,
            emailNormalized: emailNorm,
            totalExpYears: spec.exp,
            currentTotalCtc: spec.curCtc,
            currentFixedCtc: String((Number(spec.curCtc) * 0.9).toFixed(2)),
            currentVariableCtc: String((Number(spec.curCtc) * 0.1).toFixed(2)),
            expectedCtc: spec.expCtc,
            officialNoticeDays: spec.noticeDays,
            canJoinIn: spec.canJoinIn,
            workingStatus: spec.noticeDays === 0 ? 'Not Working' : 'Working',
            workingMode: spec.workMode,
            currentLocation: spec.location,
            hometown: spec.location,
            commSkillsRating: '8.0',
            resumeSource: spec.source,
            ownerUserId: ownerId,
            uploadedByUserId: ownerId,
          })
          .returning();
        candidateId = cand.id;
        for (const [skillName, yearsExp] of spec.skills) {
          await db.insert(candidateSkills).values({ candidateId, skillName, yearsExp });
        }
      }

      const clientId = clientMap[spec.client];
      const openingId = openingMap[`${spec.client}::${spec.profile}`];
      const existingApp = await db
        .select()
        .from(applications)
        .where(and(eq(applications.candidateId, candidateId), eq(applications.openingId, openingId)))
        .limit(1);
      if (existingApp.length > 0) continue;

      const enteredAt = new Date(Date.now() - spec.daysInStage * 24 * 60 * 60 * 1000);
      const [appRow] = await db
        .insert(applications)
        .values({
          candidateId,
          openingId,
          ownerUserId: ownerId,
          sourcedDate: spec.sourcedDate,
          calledDate: spec.sourcedDate,
          step1Status: spec.step1,
          internalScreening: spec.internal,
          assignedToInternal: spec.assignedInternal,
          sharedWithClient: spec.shared,
          sharedWithClientDate: spec.sharedDate ?? null,
          clientStageStatus: spec.clientStatus,
          currentStage: spec.stage,
          stageEnteredAt: enteredAt,
          comments: spec.comments,
        })
        .returning();
      createdApps++;

      if (spec.rounds) {
        for (const r of spec.rounds) {
          await db.insert(interviewRounds).values({
            applicationId: appRow.id,
            roundType: r.roundType,
            roundNumber: r.roundNumber,
            scheduledAt: r.scheduledAt,
            interviewerName: r.interviewerName,
            meetingMode: 'Video Call',
            slotConfirmed: true,
            status: r.status,
            decision: r.decision ?? null,
            rating: r.rating ?? null,
            scorecardCompleted: Boolean(r.decision),
            feedback: r.feedback ?? null,
            createdByUserId: ownerId,
          });
        }
      }

      if (spec.offer) {
        await db.insert(offers).values({
          applicationId: appRow.id,
          offeredTotalCtc: spec.offer.total,
          offeredFixedCtc: spec.offer.fixed,
          offeredVariableCtc: spec.offer.variable,
          offerReleasedDate: spec.offer.released,
          acceptanceStatus: spec.offer.acceptance,
          expectedDoj: spec.offer.expectedDoj,
          actualDoj: spec.offer.actualDoj ?? null,
          docsCollected: spec.offer.docs,
          mailAckReceived: spec.offer.ack,
          bgvStatus: spec.offer.bgv,
          remarks: spec.offer.remarks,
        });
      }

      if (spec.employee) {
        const [emp] = await db
          .insert(employees)
          .values({
            employeeCode: spec.employee.code,
            applicationId: appRow.id,
            candidateId,
            clientId,
            openingId,
            recruiterUserId: ownerId,
            hiringManager: 'Kapil Dua',
            designation: spec.profile,
            doj: spec.employee.doj,
            finalCtc: spec.employee.finalCtc,
            workMode: spec.workMode,
            location: spec.location,
            status: spec.employee.status,
          })
          .onConflictDoNothing()
          .returning();
        if (emp && spec.employee.exit) {
          await db
            .insert(exits)
            .values({
              employeeId: emp.id,
              resignationDate: spec.employee.exit.resignationDate,
              exitType: spec.employee.exit.exitType,
              exitReason: spec.employee.exit.exitReason,
              officialLwd: spec.employee.exit.officialLwd,
              noticeServedDays: spec.employee.exit.noticeServedDays,
              assetsReturned: false,
              fnfStatus: spec.employee.exit.fnfStatus,
              handoverNotes: spec.employee.exit.handoverNotes,
              createdByUserId: ownerId,
            })
            .onConflictDoNothing();
        }
      }
    }

    // 5. Commercial Rate Cards MDB (idempotent by count check for local seed)
    const existingRates = await db.select().from(rateCards).limit(1);
    if (existingRates.length === 0) {
      await db.insert(rateCards).values([
        {
          clientName: 'CNH',
          clientId: clientMap['CNH'],
          skillSet: 'Java, Spring Boot, Microservices, AWS',
          expSlab: '5-8',
          dailyRateInr: '12800.00',
          billableDaysPerYear: 264,
          budgetLpa: '24.00',
          currency: 'INR',
          effectiveFrom: '2026-04-01',
          notes: 'Standard FY26-27 Java slab',
          isActive: true,
          updatedByUserId: commercialId,
        },
        {
          clientName: 'CNH',
          clientId: clientMap['CNH'],
          skillSet: 'Playwright, Selenium, QA Automation',
          expSlab: '5-8',
          dailyRateInr: '10500.00',
          billableDaysPerYear: 264,
          budgetLpa: '20.00',
          currency: 'INR',
          effectiveFrom: '2026-04-01',
          notes: 'Automation lead billing slab',
          isActive: true,
          updatedByUserId: commercialId,
        },
        {
          clientName: 'IWS',
          clientId: clientMap['IWS'],
          skillSet: '.NET Core, React/Angular, Azure',
          expSlab: '5-8',
          dailyRateInr: '11500.00',
          billableDaysPerYear: 264,
          budgetLpa: '21.00',
          currency: 'INR',
          effectiveFrom: '2026-04-01',
          notes: 'Fullstack dot-net slab',
          isActive: true,
          updatedByUserId: commercialId,
        },
        {
          clientName: 'TechVista',
          clientId: clientMap['TechVista'],
          skillSet: 'Azure Data Factory, PySpark, Databricks',
          expSlab: '5-8',
          dailyRateInr: '13200.00',
          billableDaysPerYear: 264,
          budgetLpa: '23.00',
          currency: 'INR',
          effectiveFrom: '2026-04-01',
          notes: 'Data engineering slab',
          isActive: true,
          updatedByUserId: commercialId,
        },
        {
          clientName: 'TechVista',
          clientId: clientMap['TechVista'],
          skillSet: 'AWS, Terraform, Kubernetes, DevOps',
          expSlab: '8-12',
          dailyRateInr: '16500.00',
          billableDaysPerYear: 264,
          budgetLpa: '30.00',
          currency: 'INR',
          effectiveFrom: '2026-04-01',
          notes: 'Senior DevOps lead slab',
          isActive: true,
          updatedByUserId: commercialId,
        },
        {
          clientName: 'FinEdge',
          clientId: clientMap['FinEdge'],
          skillSet: 'React, TypeScript, Next.js',
          expSlab: '2-5',
          dailyRateInr: '9800.00',
          billableDaysPerYear: 264,
          budgetLpa: '18.00',
          currency: 'INR',
          effectiveFrom: '2026-04-01',
          notes: 'Frontend engineering slab',
          isActive: true,
          updatedByUserId: commercialId,
        },
      ]);
    }

    // 6. Commercial IT Deployments
    const existingDeps = await db.select().from(itDeployments).limit(1);
    if (existingDeps.length === 0) {
      await db.insert(itDeployments).values([
        {
          consultantName: 'Manish Yadav',
          clientName: 'CNH',
          roleTitle: 'Sr. Software Engineer (Java)',
          expSlab: '5-8',
          dailyRateInr: '12800.00',
          billableDaysPerMonth: 22,
          costCtcLpa: '27.00',
          poNumber: 'PO-CNH-2026-101',
          poStartDate: '2026-10-28',
          poEndDate: '2027-10-27',
          billingStatus: 'Active',
          paymentTerms: 'Net 30',
          notes: 'Primary Java billing deployment',
          updatedByUserId: commercialId,
        },
        {
          consultantName: 'Shruti Patel',
          clientName: 'IWS',
          roleTitle: '.NET Fullstack Developer',
          expSlab: '5-8',
          dailyRateInr: '11500.00',
          billableDaysPerMonth: 22,
          costCtcLpa: '18.50',
          poNumber: 'PO-IWS-2026-102',
          poStartDate: '2026-10-05',
          poEndDate: '2027-01-19',
          billingStatus: 'Ending Soon',
          paymentTerms: 'Net 45',
          notes: 'Consultant serving notice; replacement active',
          updatedByUserId: commercialId,
        },
        {
          consultantName: 'Rohan Malhotra',
          clientName: 'TechVista',
          roleTitle: 'Cloud DevOps Architect',
          expSlab: '8-12',
          dailyRateInr: '16500.00',
          billableDaysPerMonth: 22,
          costCtcLpa: '30.00',
          poNumber: 'PO-TV-2026-205',
          poStartDate: '2026-07-01',
          poEndDate: '2027-06-30',
          billingStatus: 'Active',
          paymentTerms: 'Net 30',
          notes: 'Steady cloud migration engagement',
          updatedByUserId: commercialId,
        },
        {
          consultantName: 'Kirti Desai',
          clientName: 'FinEdge',
          roleTitle: 'Senior React Developer',
          expSlab: '2-5',
          dailyRateInr: '9800.00',
          billableDaysPerMonth: 22,
          costCtcLpa: '17.00',
          poNumber: 'PO-FE-2026-309',
          poStartDate: '2026-09-01',
          poEndDate: '2027-08-31',
          billingStatus: 'Active',
          paymentTerms: 'Net 30',
          notes: 'Digital banking UI squad',
          updatedByUserId: commercialId,
        },
      ]);
    }

    console.log(
      `Done! Seeded ${Object.keys(userByKey).length} dev users, ${clientDefs.length} clients, ${openingDefs.length} openings, ${createdApps} new applications (idempotent).`,
    );
    console.log('Dev login personas ready when ENABLE_DEV_AUTH=true & VITE_ENABLE_DEV_AUTH=true:');
    for (const p of DEV_PERSONAS) {
      console.log(`  - ${p.shortLabel.padEnd(10)} -> ${p.email}`);
    }
    console.log(`Cross-recruiter duplicate test phone: 9300000201 (${DEV_PEER_RECRUITER.fullName})`);
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Local seed failed:', err);
  process.exit(1);
});
