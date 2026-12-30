import { normalizeEmail, normalizePhone, parseSafeDate, sanitizeSkillTypo } from '../shared/ats';

export interface ParsedMasterRow {
  rowNum: number;
  client: string;
  profileName: string;
  managerName: string;
  skillCombination: string;
  resumeSource: string;
  sourcedDate: string;
  calledDate: string;
  step1Status: string;
  step2Detailed: string;
  internalScreening: string;
  sharedWithClient: string;
  clientStageStatus: string;
  sharedWithClientDate: string;
  jobLocation: string;
  gender: string;
  candidateName: string;
  primaryPhone: string;
  secondaryPhone: string;
  email: string;
  totalExpYears: string;
  totalCtc: string;
  fixedCtc: string;
  variableCtc: string;
  expectedCtc: string;
  officialNoticeDays: string;
  canJoinIn: string;
  npBuybackDays: string;
  lastWorkingDay: string;
  reasonForChange: string;
  workingStatus: string;
  workingMode: string;
  currentLocation: string;
  hometown: string;
  holdingOfferRemarks: string;
  remarks: string;
  commSkillsRating: string;
  dojLastCompany: string;
  mailAckStatus: string;
  dob: string;
  maxEducation: string;
  major: string;
  comments: string;
  skills: Array<{ skillName: string; yearsExp: string | null }>;
  warnings: string[];
  isValid: boolean;
  isIntraFileDuplicate: boolean;
}

export function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function normHeader(h: string): string {
  return (h || '').replace(/\n/g, ' ').replace(/\s+/g, ' ').replace(/[:()]/g, '').trim().toLowerCase();
}

export function parseMasterSourcingCsv(csvText: string): {
  rows: ParsedMasterRow[];
  detectedColumns: number;
} {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) return { rows: [], detectedColumns: 0 };

  const headers = matrix[0].map(normHeader);
  const idxOf = (...aliases: string[]) => {
    for (const a of aliases) {
      const target = a.toLowerCase();
      const idx = headers.findIndex((h) => h === target || h.includes(target));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const cMap = {
    openings: idxOf('openings'),
    skillCombo: idxOf('skill sets combination', 'required skills'),
    client: idxOf('client'),
    manager: idxOf('manager name', 'hiring manager'),
    source: idxOf('resume source', 'source'),
    sourcedDate: idxOf('date of sourcing', 'sourced date'),
    calledDate: idxOf('date of calling', 'called date'),
    step1: idxOf('step 1 status', 'step 1'),
    step2: idxOf('step 2 detailed', 'step 2'),
    screening: idxOf('internal screening'),
    shared: idxOf('shared with client'),
    clientStage: idxOf('client stage status', 'client stage'),
    sharedDate: idxOf('shared with client date'),
    jobLocation: idxOf('job location'),
    gender: idxOf('gender'),
    profile: idxOf('profile name', 'role'),
    name: idxOf('candidate name', 'full name'),
    phone1: idxOf('primary contact no', 'primary phone', 'mobile', 'phone'),
    phone2: idxOf('secondary contact no', 'secondary phone'),
    email: idxOf('email id', 'email'),
    totalExp: idxOf('total experience', 'exp'),
    totalCtc: idxOf('total ctc'),
    fixedCtc: idxOf('fixed ctc'),
    variableCtc: idxOf('variable ctc'),
    expectedCtc: idxOf('expected ctc', 'ectc'),
    np: idxOf('official notice period', 'notice period'),
    joinIn: idxOf('can join in'),
    buyback: idxOf('np buy back days', 'buyback'),
    lwd: idxOf('last working day', 'lwd'),
    reason: idxOf('reason for change'),
    workingStatus: idxOf('working status'),
    workingMode: idxOf('working mode'),
    currLoc: idxOf('current location'),
    hometown: idxOf('hometown'),
    holdingOffer: idxOf('holding offer'),
    remarks: idxOf('remarks'),
    comm: idxOf('communication skills', 'comm'),
    dojLast: idxOf('doj in last company'),
    mailAck: idxOf('mail acknowledgement', 'mail ack'),
    dob: idxOf('dob'),
    edu: idxOf('maximum education', 'education'),
    major: idxOf('major'),
    comments: idxOf('comments'),
  };

  // Detect Skill 1..14 + Exp 1..14 pairs dynamically
  const skillPairs: Array<{ sIdx: number; eIdx: number }> = [];
  for (let n = 1; n <= 14; n++) {
    const sIdx = headers.findIndex((h) => h === `skill ${n}`);
    const eIdx = headers.findIndex((h) => h === `exp ${n}`);
    if (sIdx !== -1) skillPairs.push({ sIdx, eIdx });
  }

  const get = (row: string[], idx: number) =>
    idx >= 0 && idx < row.length ? (row[idx] || '').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim() : '';

  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();
  const parsed: ParsedMasterRow[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const raw = matrix[r];
    if (!raw.some((c) => c && c.trim())) continue;

    const candidateName = get(raw, cMap.name);
    const primaryPhone = get(raw, cMap.phone1);
    const email = get(raw, cMap.email);
    if (!candidateName && !primaryPhone && !email) continue;

    const warnings: string[] = [];
    const phoneNorm = normalizePhone(primaryPhone);
    const emailNorm = normalizeEmail(email);

    if (primaryPhone && phoneNorm.length < 10) {
      warnings.push('Short phone');
    }
    const rawLwd = get(raw, cMap.lwd);
    if (rawLwd && rawLwd !== '0' && !parseSafeDate(rawLwd)) {
      warnings.push(`Cleaned invalid LWD (${rawLwd})`);
    }
    const rawDob = get(raw, cMap.dob);
    if (rawDob && !parseSafeDate(rawDob)) {
      warnings.push('Cleaned invalid DOB');
    }

    const isIntraFileDuplicate =
      (phoneNorm.length >= 10 && seenPhones.has(phoneNorm)) ||
      (emailNorm.includes('@') && seenEmails.has(emailNorm));
    if (phoneNorm.length >= 10) seenPhones.add(phoneNorm);
    if (emailNorm.includes('@')) seenEmails.add(emailNorm);

    const skills: Array<{ skillName: string; yearsExp: string | null }> = [];
    for (const pair of skillPairs) {
      const sName = get(raw, pair.sIdx);
      if (sName) {
        const yExp = pair.eIdx >= 0 ? get(raw, pair.eIdx) : '';
        skills.push({
          skillName: sanitizeSkillTypo(sName),
          yearsExp: yExp || null,
        });
      }
    }

    parsed.push({
      rowNum: r + 1,
      client: get(raw, cMap.client) || 'Unassigned',
      profileName: get(raw, cMap.profile) || get(raw, cMap.openings) || 'General Sourcing Profile',
      managerName: get(raw, cMap.manager),
      skillCombination: get(raw, cMap.skillCombo),
      resumeSource: get(raw, cMap.source) || 'Naukri',
      sourcedDate: get(raw, cMap.sourcedDate),
      calledDate: get(raw, cMap.calledDate),
      step1Status: get(raw, cMap.step1) || 'Interested',
      step2Detailed: get(raw, cMap.step2),
      internalScreening: get(raw, cMap.screening) || 'NA',
      sharedWithClient: get(raw, cMap.shared) || 'NA',
      clientStageStatus: get(raw, cMap.clientStage) || 'NA',
      sharedWithClientDate: get(raw, cMap.sharedDate),
      jobLocation: get(raw, cMap.jobLocation),
      gender: get(raw, cMap.gender),
      candidateName: candidateName || 'Unnamed Candidate',
      primaryPhone,
      secondaryPhone: get(raw, cMap.phone2),
      email,
      totalExpYears: get(raw, cMap.totalExp),
      totalCtc: get(raw, cMap.totalCtc),
      fixedCtc: get(raw, cMap.fixedCtc),
      variableCtc: get(raw, cMap.variableCtc),
      expectedCtc: get(raw, cMap.expectedCtc),
      officialNoticeDays: get(raw, cMap.np),
      canJoinIn: get(raw, cMap.joinIn),
      npBuybackDays: get(raw, cMap.buyback),
      lastWorkingDay: rawLwd,
      reasonForChange: get(raw, cMap.reason),
      workingStatus: get(raw, cMap.workingStatus),
      workingMode: get(raw, cMap.workingMode),
      currentLocation: get(raw, cMap.currLoc),
      hometown: get(raw, cMap.hometown),
      holdingOfferRemarks: get(raw, cMap.holdingOffer),
      remarks: get(raw, cMap.remarks),
      commSkillsRating: get(raw, cMap.comm),
      dojLastCompany: get(raw, cMap.dojLast),
      mailAckStatus: get(raw, cMap.mailAck),
      dob: rawDob,
      maxEducation: get(raw, cMap.edu),
      major: get(raw, cMap.major),
      comments: get(raw, cMap.comments),
      skills,
      warnings,
      isValid: Boolean(candidateName) && (phoneNorm.length >= 7 || emailNorm.includes('@')),
      isIntraFileDuplicate,
    });
  }

  return { rows: parsed, detectedColumns: headers.length };
}
