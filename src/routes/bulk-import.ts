import type { Express, Response } from 'express';
import ExcelJS from 'exceljs';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  applications,
  candidateSkills,
  candidates,
  clients,
  employees,
  exits,
  interviewRounds,
  itDeployments,
  offers,
  openings,
  rateCards,
} from '../db/schema.ts';
import { HttpError, generateEmployeeCode, logActivity } from '../db/service.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { assertPerm, getAuthCtx } from './admin-commercial.ts';
import {
  csvEscape,
  deriveCanonicalStage,
  normalizeEmail,
  normalizePhone,
  parseSafeDate,
  parseSafeNumber,
  sanitizeSkillTypo,
  todayIso,
} from '../shared/ats.ts';
import {
  BULK_MODULE_SCHEMAS,
  isBulkModuleKey,
  type BulkColumnDef,
  type BulkCommitResponse,
  type BulkModuleKey,
  type BulkModuleSchema,
  type BulkParseResponse,
  type BulkPreviewRow,
} from '../shared/bulk-schemas.ts';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ROWS = 500;

function handleErr(res: Response, error: unknown, fallback = 'Bulk operation failed.') {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues[0]?.message || 'Invalid request payload.' });
    return;
  }
  console.error('Bulk import route error:', error);
  res.status(500).json({ error: fallback });
}

function normalizeHeader(s: string): string {
  return s
    .replace(/\*/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .toLowerCase();
}

function neutralizeFormula(val: string): string {
  if (/^[=+\-@\t\r]/.test(val)) {
    return `'${val}`;
  }
  return val;
}

function parseBoolString(raw: string | undefined): boolean | null {
  if (!raw || !raw.trim()) return null;
  const v = raw.trim().toLowerCase();
  if (['yes', 'y', 'true', '1', 'done', 'received', 'returned', 'active'].includes(v)) return true;
  if (['no', 'n', 'false', '0', 'pending', 'inactive'].includes(v)) return false;
  return null;
}

function colLetter(n: number): string {
  let s = '';
  let num = n;
  while (num > 0) {
    const rem = (num - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    num = Math.floor((num - 1) / 26);
  }
  return s;
}

function cellValueToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, '0');
    const d = String(val.getUTCDate()).padStart(2, '0');
    const hh = val.getUTCHours();
    const mm = val.getUTCMinutes();
    if (hh !== 0 || mm !== 0) {
      return `${y}-${m}-${d} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    return `${y}-${m}-${d}`;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('result' in obj && obj.result !== undefined) return cellValueToString(obj.result);
    if ('text' in obj && typeof obj.text === 'string') return obj.text.trim();
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return obj.richText.map((r) => (r as { text?: string }).text || '').join('').trim();
    }
  }
  return String(val).trim();
}

function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

function parseSkillsList(raw: string): Array<{ skillName: string; yearsExp: string | null }> {
  if (!raw.trim()) return [];
  return raw
    .split(/[,;|]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^([^:]+?)(?::\s*([0-9.]+))?$/);
      if (!m) return { skillName: sanitizeSkillTypo(part), yearsExp: null };
      const num = m[2] ? parseSafeNumber(m[2]) : null;
      return {
        skillName: sanitizeSkillTypo(m[1].trim()),
        yearsExp: num !== null ? String(num) : null,
      };
    })
    .filter((s) => s.skillName.length > 0);
}

function normalizeDateTime(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s)) {
    return s.replace('T', ' ').slice(0, 16);
  }
  const d = parseSafeDate(s);
  return d ? `${d} 10:00` : s;
}

async function fetchDynamicLookups(
  userId: number,
  canSeeAllEmployees: boolean,
): Promise<{
  clients: string[];
  openings: string[];
  employee_codes: string[];
}> {
  const [clientRows, openingRows, empRows] = await Promise.all([
    db.select({ name: clients.name }).from(clients).orderBy(asc(clients.name)),
    db.select({ name: openings.profileName }).from(openings).orderBy(asc(openings.profileName)),
    db
      .select({ code: employees.employeeCode })
      .from(employees)
      .where(canSeeAllEmployees ? undefined : eq(employees.recruiterUserId, userId))
      .orderBy(asc(employees.employeeCode)),
  ]);
  return {
    clients: [...new Set(clientRows.map((c) => c.name))],
    openings: [...new Set(openingRows.map((o) => o.name))],
    employee_codes: [...new Set(empRows.map((e) => e.code))],
  };
}

function getColumnOptions(
  col: BulkColumnDef,
  lookups: { clients: string[]; openings: string[]; employee_codes: string[] },
): string[] {
  if (col.enumValues && col.enumValues.length > 0) return [...col.enumValues];
  if (col.dynamicLookup === 'clients') return lookups.clients;
  if (col.dynamicLookup === 'openings') return lookups.openings;
  if (col.dynamicLookup === 'employee_codes') return lookups.employee_codes;
  return [];
}

function getHeaderLabel(col: BulkColumnDef): string {
  return col.required ? `${col.label} *` : col.label;
}

function matchHeaderToColumn(header: string, schema: BulkModuleSchema): BulkColumnDef | null {
  const norm = normalizeHeader(header);
  if (!norm) return null;

  for (const col of schema.columns) {
    if (normalizeHeader(col.label) === norm || normalizeHeader(col.key) === norm) {
      return col;
    }
  }
  // Helpful aliases for slightly modified user spreadsheets
  const aliases: Record<string, string[]> = {
    fullName: ['name', 'candidate', 'candidate full name', 'applicant name'],
    primaryPhone: ['phone', 'mobile', 'primary contact', 'primary contact no', 'contact number', 'mobile number'],
    secondaryPhone: ['alt phone', 'secondary contact', 'secondary contact no', 'alternate phone'],
    email: ['email', 'mail', 'email address', 'candidate email'],
    clientName: ['client', 'company', 'account'],
    profileName: ['opening', 'position', 'role', 'job title', 'profile'],
    hiringManager: ['manager', 'manager name', 'hm'],
    resumeSource: ['source', 'portal', 'channel'],
    totalExpYears: ['experience', 'total experience', 'exp', 'years of experience'],
    currentTotalCtc: ['total ctc', 'current ctc', 'ctc'],
    currentFixedCtc: ['fixed ctc', 'fixed'],
    currentVariableCtc: ['variable ctc', 'variable'],
    expectedCtc: ['ectc', 'expected ctc'],
    officialNoticeDays: ['notice period', 'official notice period', 'np', 'notice days'],
    workingMode: ['mode', 'preferred mode', 'preferred work mode'],
    currentLocation: ['location', 'city', 'current city'],
    offeredTotalCtc: ['offered ctc', 'total offered ctc'],
    doj: ['date of joining', 'joining date', 'doj'],
    employeeCode: ['emp code', 'employee id', 'emp id'],
    dailyRateInr: ['daily rate', 'day rate', 'rate inr'],
    costCtcLpa: ['cost ctc', 'ctc cost'],
    budgetLpa: ['budget', 'budget lpa'],
    poNumber: ['po', 'purchase order', 'po no'],
    poStartDate: ['start date', 'po start'],
    poEndDate: ['end date', 'po end'],
    skills: ['key skills', 'top skills', 'skill set'],
    comments: ['remarks', 'notes'],
  };

  for (const col of schema.columns) {
    const list = aliases[col.key] ?? [];
    if (list.includes(norm)) return col;
  }
  return null;
}

function buildCsvTemplate(schema: BulkModuleSchema): string {
  const header = schema.columns.map((c) => csvEscape(getHeaderLabel(c))).join(',');
  const sample = schema.columns.map((c) => csvEscape(neutralizeFormula(c.sample))).join(',');
  return `\uFEFF${header}\n${sample}\n`;
}

async function buildExcelTemplate(
  schema: BulkModuleSchema,
  lookups: { clients: string[]; openings: string[]; employee_codes: string[] },
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Recova HR';
  wb.created = new Date();

  const dataSheet = wb.addWorksheet('Data Template', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const guideSheet = wb.addWorksheet('Field Guide', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });
  const listsSheet = wb.addWorksheet('Lists');
  listsSheet.state = 'hidden';

  // Header row styling (Google Workspace crisp blue for required, tonal slate-blue for optional)
  const headerRow = dataSheet.addRow(schema.columns.map((c) => getHeaderLabel(c)));
  headerRow.height = 28;
  headerRow.eachCell((cell, colNumber) => {
    const colDef = schema.columns[colNumber - 1];
    cell.font = {
      name: 'Calibri',
      size: 10.5,
      bold: true,
      color: { argb: colDef.required ? 'FFFFFFFF' : 'FF1967D2' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: colDef.required ? 'FF1A73E8' : 'FFE8F0FE' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFDDE3EA' } },
      bottom: { style: 'medium', color: { argb: 'FF1A73E8' } },
      left: { style: 'thin', color: { argb: 'FFDDE3EA' } },
      right: { style: 'thin', color: { argb: 'FFDDE3EA' } },
    };
  });

  // Sample row (row 2)
  const sampleRow = dataSheet.addRow(schema.columns.map((c) => c.sample));
  sampleRow.height = 22;
  sampleRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF0F4F9' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFDDE3EA' } },
      left: { style: 'thin', color: { argb: 'FFE8EEF5' } },
      right: { style: 'thin', color: { argb: 'FFE8EEF5' } },
    };
  });

  // Set widths, formats, and Data Validation dropdowns
  let listColIdx = 1;
  schema.columns.forEach((col, i) => {
    const excelCol = dataSheet.getColumn(i + 1);
    excelCol.width = col.width ?? 18;
    if (col.type === 'date') excelCol.numFmt = 'yyyy-mm-dd';
    if (col.type === 'phone') excelCol.numFmt = '@';

    const opts = getColumnOptions(col, lookups).filter(Boolean);
    if (opts.length > 0) {
      const colRef = colLetter(i + 1);
      const inline = opts.join(',');
      let formula = '';
      if (inline.length <= 220 && !opts.some((o) => o.includes(',') || o.includes('"'))) {
        formula = `"${inline}"`;
      } else {
        const lCol = colLetter(listColIdx);
        opts.forEach((opt, rIdx) => {
          listsSheet.getCell(rIdx + 1, listColIdx).value = opt;
        });
        formula = `Lists!$${lCol}$1:$${lCol}$${opts.length}`;
        listColIdx += 1;
      }

      // Apply dropdown validation for rows 2..500
      for (let r = 2; r <= 500; r += 1) {
        dataSheet.getCell(`${colRef}${r}`).dataValidation = {
          type: 'list',
          allowBlank: !col.required,
          showErrorMessage: !col.allowCustomValue,
          errorStyle: col.allowCustomValue ? 'information' : 'warning',
          errorTitle: `Select ${col.label}`,
          error: `Please choose a valid value from the dropdown list for ${col.label}.`,
          formulae: [formula],
        };
      }
    }
  });

  // Companion Field Guide sheet
  guideSheet.mergeCells('A1:F1');
  const titleCell = guideSheet.getCell('A1');
  titleCell.value = `Recova HR — ${schema.label} Import Guide`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF1967D2' } };
  guideSheet.getRow(1).height = 28;

  guideSheet.mergeCells('A2:F2');
  const subCell = guideSheet.getCell('A2');
  subCell.value = `${schema.description} Duplicate Check Key: ${schema.duplicateRuleLabel}. Remember to delete or replace Row 2 (sample row) before uploading.`;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  guideSheet.getRow(2).height = 24;

  const gHeaders = guideSheet.addRow([
    'Column Header',
    'Internal Key',
    'Required',
    'Type',
    'Dropdown / Allowed Values',
    'Description & Example',
  ]);
  gHeaders.height = 24;
  gHeaders.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A73E8' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  schema.columns.forEach((col, idx) => {
    const opts = getColumnOptions(col, lookups);
    const r = guideSheet.addRow([
      getHeaderLabel(col),
      col.key,
      col.required ? 'Yes' : 'No',
      col.type.toUpperCase(),
      opts.length > 0 ? opts.join(', ') : 'Free text',
      `${col.description}${col.sample ? ` (Example: ${col.sample})` : ''}`,
    ]);
    r.height = 20;
    if (idx % 2 === 1) {
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6F8FC' } };
      });
    }
    r.eachCell((c) => {
      c.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
      c.alignment = { vertical: 'middle', wrapText: true };
    });
  });

  guideSheet.columns = [
    { width: 26 },
    { width: 22 },
    { width: 10 },
    { width: 12 },
    { width: 42 },
    { width: 48 },
  ];

  const arrBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}

async function parseUploadedFile(
  fileName: string,
  fileBase64: string,
  schema: BulkModuleSchema,
): Promise<{ headersDetected: number; rawRows: Array<{ rowIndex: number; data: Record<string, string> }> }> {
  const buf = Buffer.from(fileBase64, 'base64');
  if (buf.length === 0) throw new HttpError(400, 'Uploaded file is empty.');
  if (buf.length > MAX_FILE_BYTES) {
    throw new HttpError(400, 'File exceeds the 5 MB upload limit. Please split into smaller batches.');
  }

  let matrix: string[][] = [];
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Data Template') ?? wb.worksheets[0];
    if (!ws) throw new HttpError(400, 'Workbook does not contain any worksheet.');

    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      const maxCol = Math.max(row.cellCount, schema.columns.length);
      for (let c = 1; c <= maxCol; c += 1) {
        vals.push(cellValueToString(row.getCell(c).value));
      }
      matrix.push(vals);
    });
  } else if (lower.endsWith('.csv')) {
    matrix = parseCsvRows(buf.toString('utf8'));
  } else {
    throw new HttpError(400, 'Unsupported file type. Please upload an .xlsx or .csv file.');
  }

  if (matrix.length < 2) {
    throw new HttpError(400, 'File must include a header row and at least one data row.');
  }

  const headerCells = matrix[0];
  const colMapping: Array<BulkColumnDef | null> = headerCells.map((h) => matchHeaderToColumn(h, schema));
  const headersDetected = colMapping.filter(Boolean).length;

  if (headersDetected === 0) {
    throw new HttpError(
      400,
      `No matching columns found for ${schema.label}. Please download and use the latest module template.`,
    );
  }

  const rawRows: Array<{ rowIndex: number; data: Record<string, string> }> = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const cells = matrix[i];
    const obj: Record<string, string> = {};
    let hasAnyValue = false;
    colMapping.forEach((col, cIdx) => {
      if (!col) return;
      const val = (cells[cIdx] ?? '').trim();
      obj[col.key] = val;
      if (val) hasAnyValue = true;
    });
    if (!hasAnyValue) continue;
    rawRows.push({ rowIndex: i + 1, data: obj });
    if (rawRows.length >= MAX_ROWS) break;
  }

  return { headersDetected, rawRows };
}

function validateCellFormats(
  row: Record<string, string>,
  schema: BulkModuleSchema,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const col of schema.columns) {
    const val = (row[col.key] ?? '').trim();
    if (col.required && !val) {
      errors.push(`${col.label} is required.`);
      continue;
    }
    if (!val) continue;

    if (col.type === 'number' || col.type === 'integer') {
      const n = parseSafeNumber(val);
      if (n === null) {
        errors.push(`${col.label} must be a valid number.`);
      } else if (col.type === 'integer' && !Number.isInteger(n)) {
        warnings.push(`${col.label} will be rounded to a whole number.`);
      }
    } else if (col.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      errors.push(`Invalid email format in ${col.label}.`);
    } else if (col.type === 'phone' && normalizePhone(val).length < 7) {
      errors.push(`${col.label} must contain at least 7 digits.`);
    } else if (col.type === 'date' && !parseSafeDate(val)) {
      errors.push(`${col.label} must be a valid date (YYYY-MM-DD).`);
    } else if (col.type === 'boolean' && parseBoolString(val) === null) {
      errors.push(`${col.label} must be Yes or No.`);
    } else if (col.type === 'enum' && col.enumValues && !col.allowCustomValue) {
      const match = col.enumValues.find((e) => e.toLowerCase() === val.toLowerCase());
      if (!match) {
        errors.push(`${col.label} must be one of: ${col.enumValues.join(', ')}.`);
      } else {
        row[col.key] = match; // Normalize canonical casing
      }
    }
  }

  return { errors, warnings };
}

async function resolveAppByCandidateAndOpening(params: {
  phone?: string;
  email?: string;
  profileName?: string;
  currentUserId: number;
  isAllScope: boolean;
}): Promise<
  | { ok: true; app: typeof applications.$inferSelect; candidate: typeof candidates.$inferSelect; opening: typeof openings.$inferSelect }
  | { ok: false; error: string }
> {
  const phoneNorm = normalizePhone(params.phone);
  const emailNorm = normalizeEmail(params.email);
  if (phoneNorm.length < 7 && !emailNorm.includes('@')) {
    return { ok: false, error: 'Provide Candidate Phone or Email to match an existing profile.' };
  }
  const candRows = await db
    .select()
    .from(candidates)
    .where(
      sql`(${phoneNorm.length >= 7} AND (${candidates.phoneNormalized} = ${phoneNorm} OR ${candidates.secondaryPhoneNormalized} = ${phoneNorm}))
          OR (${emailNorm.includes('@')} AND ${candidates.emailNormalized} = ${emailNorm})`,
    )
    .limit(1);
  if (candRows.length === 0) {
    return { ok: false, error: 'No matching candidate found in database.' };
  }
  const cand = candRows[0];

  const profNorm = (params.profileName || '').trim().toLowerCase();
  if (!profNorm) return { ok: false, error: 'Opening / Profile Name is required.' };

  const appMatches = await db
    .select({
      app: applications,
      opening: openings,
    })
    .from(applications)
    .innerJoin(openings, eq(applications.openingId, openings.id))
    .where(eq(applications.candidateId, cand.id));

  const matched = appMatches.find(
    (m) => m.opening.profileName.trim().toLowerCase() === profNorm,
  );
  if (!matched) {
    return {
      ok: false,
      error: `Candidate "${cand.fullName}" has no application for opening "${params.profileName}".`,
    };
  }
  if (!params.isAllScope && matched.app.ownerUserId !== params.currentUserId) {
    return { ok: false, error: `This candidate is owned by another recruiter.` };
  }
  return { ok: true, app: matched.app, candidate: cand, opening: matched.opening };
}

async function ensureClientId(
  clientName: string,
  location?: string,
  notes?: string,
): Promise<number> {
  const clean = clientName.trim();
  const existing = await db
    .select({ id: clients.id })
    .from(clients)
    .where(sql`lower(${clients.name}) = lower(${clean})`)
    .limit(1);
  if (existing.length > 0) return existing[0].id;
  const [created] = await db
    .insert(clients)
    .values({ name: clean, location: location?.trim() || null, contactNotes: notes?.trim() || null })
    .returning();
  return created.id;
}

async function ensureOpeningId(params: {
  clientId: number;
  profileName: string;
  hiringManager?: string;
  jobLocation?: string;
  workMode?: string;
  actorUserId: number;
}): Promise<number> {
  const clean = params.profileName.trim();
  const existing = await db
    .select({ id: openings.id })
    .from(openings)
    .where(and(eq(openings.clientId, params.clientId), sql`lower(${openings.profileName}) = lower(${clean})`))
    .limit(1);
  if (existing.length > 0) return existing[0].id;
  const [created] = await db
    .insert(openings)
    .values({
      clientId: params.clientId,
      profileName: clean,
      hiringManager: params.hiringManager?.trim() || null,
      jobLocation: params.jobLocation?.trim() || null,
      workMode: params.workMode?.trim() || 'Hybrid',
      headcount: 1,
      status: 'Working',
      createdByUserId: params.actorUserId,
    })
    .returning();
  return created.id;
}

const parsePayloadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  fileBase64: z.string().min(4),
});

const commitPayloadSchema = z.object({
  mode: z.enum(['skip', 'update']),
  rows: z.array(z.object({ rowIndex: z.number().int().positive(), data: z.record(z.string(), z.string()) })).min(1).max(MAX_ROWS),
});

export function registerBulkImportRoutes(app: Express): void {
  // 1. Download schema-mapped Excel (.xlsx with dropdowns + guide) or CSV template
  app.get('/api/bulk/:module/template', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const moduleParam = String(req.params.module || '');
      if (!isBulkModuleKey(moduleParam)) throw new HttpError(404, 'Unknown import module.');
      const schema = BULK_MODULE_SCHEMAS[moduleParam];

      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, schema.permissionModule, 'view');

      const format = String(req.query.format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
      if (format === 'csv') {
        const csv = buildCsvTemplate(schema);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${schema.filePrefix}.csv"`);
        res.send(csv);
        return;
      }

      const lookups = await fetchDynamicLookups(
        ctx.user.id,
        ctx.permissions.joined.dataScope === 'all',
      );
      const buf = await buildExcelTemplate(schema, lookups);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${schema.filePrefix}.xlsx"`);
      res.send(buf);
    } catch (error) {
      handleErr(res, error, 'Unable to generate template.');
    }
  });

  // 2. Parse, validate & detect duplicates without writing to DB
  app.post('/api/bulk/:module/parse', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const moduleParam = String(req.params.module || '');
      if (!isBulkModuleKey(moduleParam)) throw new HttpError(404, 'Unknown import module.');
      const schema = BULK_MODULE_SCHEMAS[moduleParam];

      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, schema.permissionModule, 'edit');
      const isAllScope = ctx.permissions[schema.permissionModule].dataScope === 'all';

      const body = parsePayloadSchema.parse(req.body);
      const { headersDetected, rawRows } = await parseUploadedFile(
        body.fileName,
        body.fileBase64,
        schema,
      );

      // Preload existing lookup maps for fast duplicate detection
      const [allClients, allOpenings, allRateCards, allDeployments, allEmployees, allExits] =
        await Promise.all([
          db.select().from(clients),
          db.select().from(openings),
          moduleParam === 'rate_cards' ? db.select().from(rateCards) : Promise.resolve([]),
          moduleParam === 'deployments' ? db.select().from(itDeployments) : Promise.resolve([]),
          moduleParam === 'joined' || moduleParam === 'exits'
            ? db.select().from(employees)
            : Promise.resolve([]),
          moduleParam === 'exits' ? db.select().from(exits) : Promise.resolve([]),
        ]);

      const clientByLower = new Map(allClients.map((c) => [c.name.trim().toLowerCase(), c]));
      const openingKeyMap = new Map(
        allOpenings.map((o) => [`${o.clientId}::${o.profileName.trim().toLowerCase()}`, o]),
      );
      const seenKeys = new Set<string>();
      const previewRows: BulkPreviewRow[] = [];

      for (const item of rawRows) {
        const data = { ...item.data };
        const { errors, warnings } = validateCellFormats(data, schema);
        let status: 'valid' | 'duplicate' | 'error' = errors.length > 0 ? 'error' : 'valid';
        let duplicateLabel: string | undefined;
        let matchedId: number | undefined;
        let canUpdate = false;

        // Subtle warning if sample row was left untouched
        if (
          data.comments?.toLowerCase().includes('delete or replace this sample') ||
          data.feedback?.toLowerCase().includes('replace with real') ||
          data.remarks?.toLowerCase().includes('replace with real') ||
          data.fullName?.toLowerCase() === 'sample candidate name'
        ) {
          warnings.push('Looks like the sample row — remove it before importing if not needed.');
        }

        if (status !== 'error') {
          if (moduleParam === 'candidates') {
            const pNorm = normalizePhone(data.primaryPhone);
            const eNorm = normalizeEmail(data.email);
            const roleKey = `${(data.clientName || '').toLowerCase()}::${(data.profileName || '').toLowerCase()}`;
            const intraKey = `${pNorm || eNorm}::${roleKey}`;
            if (seenKeys.has(intraKey)) {
              status = 'duplicate';
              duplicateLabel = 'Repeated row inside this file';
              canUpdate = false;
            } else {
              seenKeys.add(intraKey);
              const candMatch = await db
                .select({ id: candidates.id, fullName: candidates.fullName, ownerUserId: candidates.ownerUserId })
                .from(candidates)
                .where(
                  sql`(${pNorm.length >= 7} AND (${candidates.phoneNormalized} = ${pNorm} OR ${candidates.secondaryPhoneNormalized} = ${pNorm}))
                      OR (${eNorm.includes('@')} AND ${candidates.emailNormalized} = ${eNorm})`,
                )
                .limit(1);

              if (candMatch.length > 0) {
                const c = candMatch[0];
                if (!isAllScope && c.ownerUserId !== ctx.user.id) {
                  status = 'error';
                  errors.push('Candidate already exists and is owned by another recruiter.');
                } else {
                  const cl = clientByLower.get((data.clientName || '').trim().toLowerCase());
                  const op = cl
                    ? openingKeyMap.get(`${cl.id}::${(data.profileName || '').trim().toLowerCase()}`)
                    : undefined;
                  if (op) {
                    const existingApp = await db
                      .select({ id: applications.id })
                      .from(applications)
                      .where(and(eq(applications.candidateId, c.id), eq(applications.openingId, op.id)))
                      .limit(1);
                    if (existingApp.length > 0) {
                      status = 'duplicate';
                      matchedId = existingApp[0].id;
                      duplicateLabel = `${c.fullName} already applied to ${data.clientName} · ${data.profileName}`;
                      canUpdate = true;
                    } else {
                      warnings.push(`Reuses existing profile "${c.fullName}" for a new position row.`);
                    }
                  } else {
                    warnings.push(`Reuses existing profile "${c.fullName}" for a new client/opening.`);
                  }
                }
              }
            }
          } else if (moduleParam === 'openings') {
            const key = `${(data.clientName || '').trim().toLowerCase()}::${(data.profileName || '').trim().toLowerCase()}`;
            if (seenKeys.has(key)) {
              status = 'duplicate';
              duplicateLabel = 'Repeated opening in this file';
            } else {
              seenKeys.add(key);
              const cl = clientByLower.get((data.clientName || '').trim().toLowerCase());
              const op = cl
                ? openingKeyMap.get(`${cl.id}::${(data.profileName || '').trim().toLowerCase()}`)
                : undefined;
              if (op) {
                status = 'duplicate';
                matchedId = op.id;
                duplicateLabel = `${data.clientName} · ${data.profileName} already exists`;
                canUpdate = true;
              }
            }
          } else if (moduleParam === 'internal_interviews' || moduleParam === 'client_interviews') {
            const resolved = await resolveAppByCandidateAndOpening({
              phone: data.primaryPhone,
              email: data.email,
              profileName: data.profileName,
              currentUserId: ctx.user.id,
              isAllScope,
            });
            if (!resolved.ok) {
              status = 'error';
              errors.push(resolved.error);
            } else {
              const rType = moduleParam === 'internal_interviews' ? 'Internal' : data.roundType;
              const rNum = Math.max(1, Math.round(parseSafeNumber(data.roundNumber) ?? 1));
              const dKey = `${resolved.app.id}::${rType}::${rNum}`;
              if (seenKeys.has(dKey)) {
                status = 'duplicate';
                duplicateLabel = `Repeated ${rType} Round ${rNum} in file`;
              } else {
                seenKeys.add(dKey);
                const existingRound = await db
                  .select({ id: interviewRounds.id })
                  .from(interviewRounds)
                  .where(
                    and(
                      eq(interviewRounds.applicationId, resolved.app.id),
                      eq(interviewRounds.roundType, rType),
                      eq(interviewRounds.roundNumber, rNum),
                    ),
                  )
                  .limit(1);
                if (existingRound.length > 0) {
                  status = 'duplicate';
                  matchedId = existingRound[0].id;
                  duplicateLabel = `${resolved.candidate.fullName} · ${rType} R${rNum} exists`;
                  canUpdate = true;
                }
              }
            }
          } else if (moduleParam === 'offers') {
            const resolved = await resolveAppByCandidateAndOpening({
              phone: data.primaryPhone,
              email: data.email,
              profileName: data.profileName,
              currentUserId: ctx.user.id,
              isAllScope,
            });
            if (!resolved.ok) {
              status = 'error';
              errors.push(resolved.error);
            } else {
              const dKey = `offer::${resolved.app.id}`;
              if (seenKeys.has(dKey)) {
                status = 'duplicate';
                duplicateLabel = 'Repeated offer row in file';
              } else {
                seenKeys.add(dKey);
                const existingOffer = await db
                  .select({ id: offers.id })
                  .from(offers)
                  .where(eq(offers.applicationId, resolved.app.id))
                  .limit(1);
                if (existingOffer.length > 0) {
                  status = 'duplicate';
                  matchedId = existingOffer[0].id;
                  duplicateLabel = `Offer already exists for ${resolved.candidate.fullName}`;
                  canUpdate = true;
                }
              }
            }
          } else if (moduleParam === 'joined') {
            const resolved = await resolveAppByCandidateAndOpening({
              phone: data.primaryPhone,
              email: data.email,
              profileName: data.profileName,
              currentUserId: ctx.user.id,
              isAllScope,
            });
            if (!resolved.ok) {
              status = 'error';
              errors.push(resolved.error);
            } else {
              const byApp = allEmployees.find((e) => e.applicationId === resolved.app.id);
              const byCode = data.employeeCode
                ? allEmployees.find((e) => e.employeeCode.toLowerCase() === data.employeeCode.toLowerCase())
                : undefined;
              const match = byApp ?? byCode;
              const dKey = `joined::${resolved.app.id}`;
              if (seenKeys.has(dKey)) {
                status = 'duplicate';
                duplicateLabel = 'Repeated employee row in file';
              } else {
                seenKeys.add(dKey);
                if (match) {
                  status = 'duplicate';
                  matchedId = match.id;
                  duplicateLabel = `Employee ${match.employeeCode} already exists`;
                  canUpdate = true;
                }
              }
            }
          } else if (moduleParam === 'exits') {
            const emp = allEmployees.find(
              (e) => e.employeeCode.trim().toLowerCase() === (data.employeeCode || '').trim().toLowerCase(),
            );
            if (!emp) {
              status = 'error';
              errors.push(`Employee code "${data.employeeCode}" not found.`);
            } else if (!isAllScope && emp.recruiterUserId !== ctx.user.id) {
              status = 'error';
              errors.push('This employee belongs to another recruiter.');
            } else {
              const dKey = `exit::${emp.id}`;
              if (seenKeys.has(dKey)) {
                status = 'duplicate';
                duplicateLabel = 'Repeated exit row in file';
              } else {
                seenKeys.add(dKey);
                const existingExit = allExits.find((ex) => ex.employeeId === emp.id);
                if (existingExit) {
                  status = 'duplicate';
                  matchedId = existingExit.id;
                  duplicateLabel = `Exit record already exists for ${emp.employeeCode}`;
                  canUpdate = true;
                }
              }
            }
          } else if (moduleParam === 'rate_cards') {
            const key = `${(data.clientName || '').trim().toLowerCase()}::${(data.skillSet || '').trim().toLowerCase()}::${(data.expSlab || '').trim().toLowerCase()}`;
            if (seenKeys.has(key)) {
              status = 'duplicate';
              duplicateLabel = 'Repeated rate card slab in file';
            } else {
              seenKeys.add(key);
              const existingRc = allRateCards.find(
                (rc) =>
                  `${rc.clientName.trim().toLowerCase()}::${rc.skillSet.trim().toLowerCase()}::${rc.expSlab.trim().toLowerCase()}` ===
                  key,
              );
              if (existingRc) {
                status = 'duplicate';
                matchedId = existingRc.id;
                duplicateLabel = `Rate card exists (${existingRc.clientName} · ${existingRc.expSlab})`;
                canUpdate = true;
              }
            }
          } else if (moduleParam === 'deployments') {
            const poKey = (data.poNumber || '').trim().toLowerCase();
            const compKey = `${(data.consultantName || '').trim().toLowerCase()}::${(data.clientName || '').trim().toLowerCase()}::${(data.roleTitle || '').trim().toLowerCase()}`;
            const key = poKey ? `po::${poKey}` : `comp::${compKey}`;
            if (seenKeys.has(key)) {
              status = 'duplicate';
              duplicateLabel = 'Repeated deployment in file';
            } else {
              seenKeys.add(key);
              const existingDep = allDeployments.find((d) =>
                poKey
                  ? (d.poNumber || '').trim().toLowerCase() === poKey
                  : `${d.consultantName.trim().toLowerCase()}::${d.clientName.trim().toLowerCase()}::${d.roleTitle.trim().toLowerCase()}` ===
                    compKey,
              );
              if (existingDep) {
                status = 'duplicate';
                matchedId = existingDep.id;
                duplicateLabel = `Deployment exists (${existingDep.consultantName})`;
                canUpdate = true;
              }
            }
          }
        }

        previewRows.push({
          rowIndex: item.rowIndex,
          data,
          status,
          errors,
          warnings,
          duplicateLabel,
          matchedId,
          canUpdate,
        });
      }

      const response: BulkParseResponse = {
        module: moduleParam,
        fileName: body.fileName,
        headersDetected,
        totalRows: previewRows.length,
        validCount: previewRows.filter((r) => r.status === 'valid').length,
        duplicateCount: previewRows.filter((r) => r.status === 'duplicate').length,
        errorCount: previewRows.filter((r) => r.status === 'error').length,
        warningCount: previewRows.filter((r) => r.warnings.length > 0).length,
        rows: previewRows,
      };
      res.json(response);
    } catch (error) {
      handleErr(res, error, 'Unable to parse uploaded file.');
    }
  });

  // 3. Commit validated rows (skip or update duplicates)
  app.post('/api/bulk/:module/commit', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const moduleParam = String(req.params.module || '');
      if (!isBulkModuleKey(moduleParam)) throw new HttpError(404, 'Unknown import module.');
      const schema = BULK_MODULE_SCHEMAS[moduleParam];

      const ctx = await getAuthCtx(req);
      assertPerm(ctx.permissions, schema.permissionModule, 'edit');
      const isAllScope = ctx.permissions[schema.permissionModule].dataScope === 'all';

      const body = commitPayloadSchema.parse(req.body);
      let created = 0;
      let updated = 0;
      let skipped = 0;
      let failed = 0;
      const failures: BulkCommitResponse['failures'] = [];

      const decStr = (v: string | undefined): string | null => {
        const n = parseSafeNumber(v);
        return n === null ? null : String(n);
      };
      const intVal = (v: string | undefined, fallback: number | null = null): number | null => {
        const n = parseSafeNumber(v);
        return n === null ? fallback : Math.round(n);
      };

      for (const item of body.rows) {
        const d = item.data;
        const rowLabel =
          d.fullName || d.profileName || d.employeeCode || d.consultantName || d.clientName || `Row ${item.rowIndex}`;
        try {
          const check = validateCellFormats(d, schema);
          if (check.errors.length > 0) {
            failed += 1;
            failures.push({ rowIndex: item.rowIndex, label: rowLabel, reason: check.errors[0] });
            continue;
          }

          if (moduleParam === 'openings') {
            const clientId = await ensureClientId(d.clientName, d.clientLocation, d.clientNotes);
            const serialVal = intVal(d.serialNo, null);
            const existingOp =
              serialVal && serialVal > 0
                ? await db
                    .select()
                    .from(openings)
                    .where(eq(openings.serialNo, serialVal))
                    .limit(1)
                : await db
                    .select()
                    .from(openings)
                    .where(
                      and(
                        eq(openings.clientId, clientId),
                        sql`lower(${openings.profileName}) = lower(${d.profileName.trim()})`,
                      ),
                    )
                    .limit(1);

            if (existingOp.length > 0) {
              if (body.mode === 'skip') {
                skipped += 1;
                continue;
              }
              const cur = existingOp[0];
              await db
                .update(openings)
                .set({
                  serialNo: serialVal ?? cur.serialNo,
                  clientId,
                  profileName: d.profileName.trim(),
                  hiringManager: d.hiringManager || cur.hiringManager,
                  profileCategory: d.profileCategory || cur.profileCategory,
                  hiringReason: d.hiringReason || cur.hiringReason,
                  difficultyLevel: d.difficultyLevel || cur.difficultyLevel,
                  requiredSkills: d.requiredSkills || cur.requiredSkills,
                  mustHaveSkills: d.mustHaveSkills || cur.mustHaveSkills,
                  softwareVersions: d.softwareVersions || cur.softwareVersions,
                  keywords: d.keywords || cur.keywords,
                  positionLocation: d.positionLocation || cur.positionLocation,
                  workLocation: d.workLocation || cur.workLocation,
                  jobLocation: d.jobLocation || d.workLocation || d.positionLocation || cur.jobLocation,
                  workMode: d.workMode || cur.workMode,
                  experienceBand: d.experienceBand || cur.experienceBand,
                  budgetText: d.budgetText || cur.budgetText,
                  headcount: Math.max(1, intVal(d.headcount, cur.headcount) ?? 1),
                  budgetMaxLpa: decStr(d.budgetMaxLpa) ?? cur.budgetMaxLpa,
                  requestDate: d.requestDate || cur.requestDate,
                  closingDate: d.closingDate || cur.closingDate,
                  statusChangeDate: d.statusChangeDate || cur.statusChangeDate,
                  jdLink: d.jdLink || cur.jdLink,
                  interviewQuestionsLink: d.interviewQuestionsLink || cur.interviewQuestionsLink,
                  clientDiscussionLink: d.clientDiscussionLink || cur.clientDiscussionLink,
                  mailFormatLink: d.mailFormatLink || cur.mailFormatLink,
                  sampleResumes: d.sampleResumes || cur.sampleResumes,
                  status: d.status || cur.status,
                  updatedAt: new Date(),
                })
                .where(eq(openings.id, cur.id));
              updated += 1;
            } else {
              await db.insert(openings).values({
                serialNo: serialVal,
                clientId,
                profileName: d.profileName.trim(),
                hiringManager: d.hiringManager || null,
                profileCategory: d.profileCategory || null,
                hiringReason: d.hiringReason || null,
                difficultyLevel: d.difficultyLevel || null,
                requiredSkills: d.requiredSkills || null,
                mustHaveSkills: d.mustHaveSkills || null,
                softwareVersions: d.softwareVersions || null,
                keywords: d.keywords || null,
                positionLocation: d.positionLocation || null,
                workLocation: d.workLocation || null,
                jobLocation: d.jobLocation || d.workLocation || d.positionLocation || null,
                workMode: d.workMode || 'Hybrid',
                experienceBand: d.experienceBand || null,
                budgetText: d.budgetText || null,
                headcount: Math.max(1, intVal(d.headcount, 1) ?? 1),
                budgetMaxLpa: decStr(d.budgetMaxLpa),
                requestDate: d.requestDate || null,
                closingDate: d.closingDate || null,
                statusChangeDate: d.statusChangeDate || null,
                jdLink: d.jdLink || null,
                interviewQuestionsLink: d.interviewQuestionsLink || null,
                clientDiscussionLink: d.clientDiscussionLink || null,
                mailFormatLink: d.mailFormatLink || null,
                sampleResumes: d.sampleResumes || null,
                status: d.status || 'Working',
                createdByUserId: ctx.user.id,
              });
              created += 1;
            }
          } else if (moduleParam === 'candidates') {
            const pNorm = normalizePhone(d.primaryPhone);
            const eNorm = normalizeEmail(d.email);
            const clientId = await ensureClientId(d.clientName);
            const openingId = await ensureOpeningId({
              clientId,
              profileName: d.profileName,
              hiringManager: d.hiringManager,
              workMode: d.workingMode,
              actorUserId: ctx.user.id,
            });

            const existingCandRows = await db
              .select()
              .from(candidates)
              .where(
                sql`(${pNorm.length >= 7} AND (${candidates.phoneNormalized} = ${pNorm} OR ${candidates.secondaryPhoneNormalized} = ${pNorm}))
                    OR (${eNorm.includes('@')} AND ${candidates.emailNormalized} = ${eNorm})`,
              )
              .limit(1);

            let candidateId: number;
            if (existingCandRows.length > 0) {
              const ec = existingCandRows[0];
              if (!isAllScope && ec.ownerUserId !== ctx.user.id) {
                failed += 1;
                failures.push({
                  rowIndex: item.rowIndex,
                  label: rowLabel,
                  reason: 'Candidate owned by another recruiter.',
                });
                continue;
              }
              candidateId = ec.id;
              if (body.mode === 'update') {
                await db
                  .update(candidates)
                  .set({
                    fullName: d.fullName || ec.fullName,
                    gender: d.gender || ec.gender,
                    email: d.email || ec.email,
                    emailNormalized: eNorm || ec.emailNormalized,
                    totalExpYears: decStr(d.totalExpYears) ?? ec.totalExpYears,
                    currentTotalCtc: decStr(d.currentTotalCtc) ?? ec.currentTotalCtc,
                    currentFixedCtc: decStr(d.currentFixedCtc) ?? ec.currentFixedCtc,
                    currentVariableCtc: decStr(d.currentVariableCtc) ?? ec.currentVariableCtc,
                    expectedCtc: decStr(d.expectedCtc) ?? ec.expectedCtc,
                    officialNoticeDays: intVal(d.officialNoticeDays, ec.officialNoticeDays),
                    canJoinIn: d.canJoinIn || ec.canJoinIn,
                    npBuybackDays: intVal(d.npBuybackDays, ec.npBuybackDays),
                    lastWorkingDay: parseSafeDate(d.lastWorkingDay) ?? ec.lastWorkingDay,
                    workingStatus: d.workingStatus || ec.workingStatus,
                    workingMode: d.workingMode || ec.workingMode,
                    currentLocation: d.currentLocation || ec.currentLocation,
                    hometown: d.hometown || ec.hometown,
                    reasonForChange: d.reasonForChange || ec.reasonForChange,
                    holdingOfferRemarks: d.holdingOfferRemarks || ec.holdingOfferRemarks,
                    commSkillsRating: decStr(d.commSkillsRating) ?? ec.commSkillsRating,
                    maxEducation: d.maxEducation || ec.maxEducation,
                    major: d.major || ec.major,
                    dob: parseSafeDate(d.dob) ?? ec.dob,
                    mailAckStatus: d.mailAckStatus || ec.mailAckStatus,
                    resumeSource: d.resumeSource || ec.resumeSource,
                    modifiedByUserId: ctx.user.id,
                    updatedAt: new Date(),
                  })
                  .where(eq(candidates.id, ec.id));
              }
            } else {
              const [nc] = await db
                .insert(candidates)
                .values({
                  fullName: d.fullName.trim(),
                  gender: d.gender || null,
                  primaryPhone: d.primaryPhone.trim(),
                  secondaryPhone: d.secondaryPhone || null,
                  phoneNormalized: pNorm,
                  secondaryPhoneNormalized: normalizePhone(d.secondaryPhone) || null,
                  email: d.email?.trim() || null,
                  emailNormalized: eNorm || null,
                  dob: parseSafeDate(d.dob),
                  maxEducation: d.maxEducation || null,
                  major: d.major || null,
                  totalExpYears: decStr(d.totalExpYears),
                  currentTotalCtc: decStr(d.currentTotalCtc),
                  currentFixedCtc: decStr(d.currentFixedCtc),
                  currentVariableCtc: decStr(d.currentVariableCtc),
                  expectedCtc: decStr(d.expectedCtc),
                  officialNoticeDays: intVal(d.officialNoticeDays),
                  canJoinIn: d.canJoinIn || null,
                  npBuybackDays: intVal(d.npBuybackDays),
                  lastWorkingDay: parseSafeDate(d.lastWorkingDay),
                  reasonForChange: d.reasonForChange || null,
                  workingStatus: d.workingStatus || null,
                  workingMode: d.workingMode || null,
                  currentLocation: d.currentLocation || null,
                  hometown: d.hometown || null,
                  holdingOfferRemarks: d.holdingOfferRemarks || null,
                  commSkillsRating: decStr(d.commSkillsRating),
                  mailAckStatus: d.mailAckStatus || 'Pending',
                  generalRemarks: d.comments || null,
                  resumeSource: d.resumeSource || 'Naukri',
                  ownerUserId: ctx.user.id,
                  uploadedByUserId: ctx.user.id,
                  modifiedByUserId: ctx.user.id,
                })
                .returning();
              candidateId = nc.id;
            }

            if (d.skills?.trim()) {
              const parsedSkills = parseSkillsList(d.skills);
              if (parsedSkills.length > 0 && (existingCandRows.length === 0 || body.mode === 'update')) {
                await db.delete(candidateSkills).where(eq(candidateSkills.candidateId, candidateId));
                await db.insert(candidateSkills).values(
                  parsedSkills.map((s) => ({
                    candidateId,
                    skillName: s.skillName,
                    yearsExp: s.yearsExp,
                  })),
                );
              }
            }

            const existingApp = await db
              .select()
              .from(applications)
              .where(and(eq(applications.candidateId, candidateId), eq(applications.openingId, openingId)))
              .limit(1);

            const step1 = d.step1Status || 'Interested';
            const screening = d.internalScreening || 'NA';
            const shared = d.sharedWithClient || 'NA';
            const cStage = d.clientStageStatus || 'NA';
            const assignedInternal =
              parseBoolString(d.assignedToInternal) ??
              (shared === 'Yes' ||
                ['Pending', 'Scheduled', 'On Hold', 'Screen Select', 'Screen Reject', 'Backout'].includes(
                  screening,
                ));

            const stage = deriveCanonicalStage({
              step1Status: step1,
              internalScreening: screening,
              sharedWithClient: shared,
              clientStageStatus: cStage,
            });

            if (existingApp.length > 0) {
              if (body.mode === 'skip') {
                skipped += 1;
                continue;
              }
              await db
                .update(applications)
                .set({
                  step1Status: d.step1Status || existingApp[0].step1Status,
                  internalScreening: d.internalScreening || existingApp[0].internalScreening,
                  assignedToInternal:
                    parseBoolString(d.assignedToInternal) ?? existingApp[0].assignedToInternal,
                  sharedWithClient: d.sharedWithClient || existingApp[0].sharedWithClient,
                  sharedWithClientDate:
                    parseSafeDate(d.sharedWithClientDate) ?? existingApp[0].sharedWithClientDate,
                  clientStageStatus: d.clientStageStatus || existingApp[0].clientStageStatus,
                  currentStage: deriveCanonicalStage({
                    step1Status: d.step1Status || existingApp[0].step1Status,
                    internalScreening: d.internalScreening || existingApp[0].internalScreening,
                    sharedWithClient: d.sharedWithClient || existingApp[0].sharedWithClient,
                    clientStageStatus: d.clientStageStatus || existingApp[0].clientStageStatus,
                  }),
                  comments: d.comments || existingApp[0].comments,
                  updatedAt: new Date(),
                })
                .where(eq(applications.id, existingApp[0].id));
              updated += 1;
            } else {
              await db.insert(applications).values({
                candidateId,
                openingId,
                ownerUserId: ctx.user.id,
                callByUserId: ctx.user.id,
                sourcedDate: parseSafeDate(d.sourcedDate) || todayIso(),
                calledDate: parseSafeDate(d.calledDate),
                step1Status: step1,
                internalScreening: screening,
                assignedToInternal: assignedInternal,
                sharedWithClient: shared,
                sharedWithClientDate:
                  parseSafeDate(d.sharedWithClientDate) || (shared === 'Yes' ? todayIso() : null),
                clientStageStatus: cStage,
                currentStage: stage,
                stageEnteredAt: new Date(),
                comments: d.comments || null,
              });
              created += 1;
            }
          } else if (moduleParam === 'internal_interviews' || moduleParam === 'client_interviews') {
            const resolved = await resolveAppByCandidateAndOpening({
              phone: d.primaryPhone,
              email: d.email,
              profileName: d.profileName,
              currentUserId: ctx.user.id,
              isAllScope,
            });
            if (!resolved.ok) {
              failed += 1;
              failures.push({ rowIndex: item.rowIndex, label: rowLabel, reason: resolved.error });
              continue;
            }

            const rType = moduleParam === 'internal_interviews' ? 'Internal' : d.roundType;
            const rNum = Math.max(1, intVal(d.roundNumber, 1) ?? 1);
            const existingRound = await db
              .select()
              .from(interviewRounds)
              .where(
                and(
                  eq(interviewRounds.applicationId, resolved.app.id),
                  eq(interviewRounds.roundType, rType),
                  eq(interviewRounds.roundNumber, rNum),
                ),
              )
              .limit(1);

            const roundPayload = {
              scheduledAt: d.scheduledAt ? normalizeDateTime(d.scheduledAt) : null,
              interviewerName: d.interviewerName || null,
              panelEmail: d.panelEmail || null,
              clientSpoc: d.clientSpoc || null,
              shortlistedBy: d.shortlistedBy || null,
              meetingMode: d.meetingMode || 'Video Call',
              meetingLink: d.meetingLink || null,
              slotConfirmed: parseBoolString(d.slotConfirmed) ?? false,
              attendanceStatus: d.attendanceStatus || 'Pending',
              status: d.status,
              decision: d.decision || null,
              scorecardCompleted: Boolean(d.decision || d.rating),
              rating: decStr(d.rating),
              techSkillsScore: d.techSkillsScore || null,
              commScore: d.commScore || null,
              holdReason: d.holdReason || null,
              rejectionReason: d.rejectionReason || null,
              feedback: d.feedback || null,
              nextAction: d.nextAction || null,
              updatedAt: new Date(),
            };

            if (existingRound.length > 0) {
              if (body.mode === 'skip') {
                skipped += 1;
                continue;
              }
              await db
                .update(interviewRounds)
                .set(roundPayload)
                .where(eq(interviewRounds.id, existingRound[0].id));
              updated += 1;
            } else {
              await db.insert(interviewRounds).values({
                applicationId: resolved.app.id,
                roundType: rType,
                roundNumber: rNum,
                createdByUserId: ctx.user.id,
                ...roundPayload,
              });
              created += 1;
            }

            // Sync parent application screening / client stage
            let nextScreening = resolved.app.internalScreening;
            let nextShared = resolved.app.sharedWithClient;
            let nextClientStage = resolved.app.clientStageStatus;
            if (rType === 'Internal') {
              if (d.status === 'Scheduled') nextScreening = 'Scheduled';
              else if (d.status === 'Completed - Selected') nextScreening = 'Screen Select';
              else if (d.status === 'Completed - Rejected') nextScreening = 'Screen Reject';
              else if (d.status === 'On Hold') nextScreening = 'On Hold';
            } else {
              nextShared = 'Yes';
              if (d.status === 'Scheduled') nextClientStage = 'Interview Scheduled';
              else if (d.status === 'Feedback Pending') nextClientStage = 'Interviewed - Feedback Pending';
              else if (d.status === 'On Hold') nextClientStage = 'On Hold';
              else if (d.status === 'Completed - Rejected') {
                nextClientStage = rType === 'L1' ? 'L1 Reject' : 'L2 Reject';
              } else if (d.status === 'Completed - Selected') {
                nextClientStage =
                  rType === 'L1' ? 'L1 Select' : rType === 'L2' ? 'L2 Select' : rType === 'HR' ? 'Final Select' : 'L3 / Manager Select';
              }
            }
            const nextStage = deriveCanonicalStage({
              step1Status: resolved.app.step1Status,
              internalScreening: nextScreening,
              sharedWithClient: nextShared,
              clientStageStatus: nextClientStage,
            });
            await db
              .update(applications)
              .set({
                assignedToInternal: true,
                internalScreening: nextScreening,
                sharedWithClient: nextShared,
                sharedWithClientDate: resolved.app.sharedWithClientDate || (nextShared === 'Yes' ? todayIso() : null),
                clientStageStatus: nextClientStage,
                currentStage: nextStage,
                stageEnteredAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(applications.id, resolved.app.id));
          } else if (moduleParam === 'offers') {
            const resolved = await resolveAppByCandidateAndOpening({
              phone: d.primaryPhone,
              email: d.email,
              profileName: d.profileName,
              currentUserId: ctx.user.id,
              isAllScope,
            });
            if (!resolved.ok) {
              failed += 1;
              failures.push({ rowIndex: item.rowIndex, label: rowLabel, reason: resolved.error });
              continue;
            }
            const existingOffer = await db
              .select()
              .from(offers)
              .where(eq(offers.applicationId, resolved.app.id))
              .limit(1);

            if (existingOffer.length > 0 && body.mode === 'skip') {
              skipped += 1;
              continue;
            }

            const payload = {
              offeredTotalCtc: decStr(d.offeredTotalCtc),
              offeredFixedCtc: decStr(d.offeredFixedCtc),
              offeredVariableCtc: decStr(d.offeredVariableCtc),
              offerReleasedDate: parseSafeDate(d.offerReleasedDate) || todayIso(),
              acceptanceStatus: d.acceptanceStatus,
              expectedDoj: parseSafeDate(d.expectedDoj),
              actualDoj: parseSafeDate(d.actualDoj),
              docsCollected: parseBoolString(d.docsCollected) ?? false,
              mailAckReceived: parseBoolString(d.mailAckReceived) ?? false,
              bgvStatus: d.bgvStatus || 'Pending',
              remarks: d.remarks || null,
              updatedAt: new Date(),
            };

            if (existingOffer.length > 0) {
              await db.update(offers).set(payload).where(eq(offers.id, existingOffer[0].id));
              updated += 1;
            } else {
              await db.insert(offers).values({ applicationId: resolved.app.id, ...payload });
              created += 1;
            }

            const [empRow] = await db
              .select({ id: employees.id })
              .from(employees)
              .where(eq(employees.applicationId, resolved.app.id))
              .limit(1);
            await db
              .update(applications)
              .set({
                currentStage: deriveCanonicalStage({
                  step1Status: resolved.app.step1Status,
                  internalScreening: resolved.app.internalScreening,
                  sharedWithClient: resolved.app.sharedWithClient,
                  clientStageStatus: resolved.app.clientStageStatus,
                  offerStatus: d.acceptanceStatus,
                  hasEmployee: Boolean(empRow),
                }),
                updatedAt: new Date(),
              })
              .where(eq(applications.id, resolved.app.id));
          } else if (moduleParam === 'joined') {
            const resolved = await resolveAppByCandidateAndOpening({
              phone: d.primaryPhone,
              email: d.email,
              profileName: d.profileName,
              currentUserId: ctx.user.id,
              isAllScope,
            });
            if (!resolved.ok) {
              failed += 1;
              failures.push({ rowIndex: item.rowIndex, label: rowLabel, reason: resolved.error });
              continue;
            }
            const existingEmp = await db
              .select()
              .from(employees)
              .where(eq(employees.applicationId, resolved.app.id))
              .limit(1);

            const doj = parseSafeDate(d.doj);
            if (!doj) {
              failed += 1;
              failures.push({ rowIndex: item.rowIndex, label: rowLabel, reason: 'Invalid DOJ date.' });
              continue;
            }

            if (existingEmp.length > 0) {
              if (body.mode === 'skip') {
                skipped += 1;
                continue;
              }
              await db
                .update(employees)
                .set({
                  designation: d.designation || existingEmp[0].designation,
                  doj,
                  finalCtc: decStr(d.finalCtc) ?? existingEmp[0].finalCtc,
                  workMode: d.workMode || existingEmp[0].workMode,
                  location: d.location || existingEmp[0].location,
                  status: d.status || existingEmp[0].status,
                  updatedAt: new Date(),
                })
                .where(eq(employees.id, existingEmp[0].id));
              updated += 1;
            } else {
              const code = d.employeeCode?.trim() || (await generateEmployeeCode());
              await db.insert(employees).values({
                employeeCode: code,
                applicationId: resolved.app.id,
                candidateId: resolved.candidate.id,
                clientId: resolved.opening.clientId,
                openingId: resolved.opening.id,
                recruiterUserId: resolved.app.ownerUserId,
                hiringManager: resolved.opening.hiringManager,
                designation: d.designation?.trim() || resolved.opening.profileName,
                doj,
                finalCtc: decStr(d.finalCtc),
                workMode: d.workMode || resolved.opening.workMode || 'Hybrid',
                location: d.location || resolved.opening.jobLocation || null,
                status: d.status || 'Active',
              });
              await db
                .update(applications)
                .set({ currentStage: 'Joined', updatedAt: new Date() })
                .where(eq(applications.id, resolved.app.id));
              created += 1;
            }
          } else if (moduleParam === 'exits') {
            const empRows = await db
              .select()
              .from(employees)
              .where(sql`lower(${employees.employeeCode}) = lower(${d.employeeCode.trim()})`)
              .limit(1);
            if (empRows.length === 0) {
              failed += 1;
              failures.push({ rowIndex: item.rowIndex, label: rowLabel, reason: 'Employee code not found.' });
              continue;
            }
            const emp = empRows[0];
            if (!isAllScope && emp.recruiterUserId !== ctx.user.id) {
              failed += 1;
              failures.push({ rowIndex: item.rowIndex, label: rowLabel, reason: 'Not authorized for this employee.' });
              continue;
            }
            const existingExit = await db
              .select()
              .from(exits)
              .where(eq(exits.employeeId, emp.id))
              .limit(1);
            if (existingExit.length > 0 && body.mode === 'skip') {
              skipped += 1;
              continue;
            }
            const actualLwd = parseSafeDate(d.actualLwd);
            const nextStatus = actualLwd && actualLwd <= todayIso() ? 'Exited' : 'Serving Notice';
            const payload = {
              resignationDate: parseSafeDate(d.resignationDate) || todayIso(),
              exitType: d.exitType,
              exitReason: d.exitReason || null,
              officialLwd: parseSafeDate(d.officialLwd),
              actualLwd,
              noticeServedDays: intVal(d.noticeServedDays),
              assetsReturned: parseBoolString(d.assetsReturned) ?? false,
              fnfStatus: d.fnfStatus || 'Pending',
              handoverNotes: d.handoverNotes || null,
              updatedAt: new Date(),
            };
            if (existingExit.length > 0) {
              await db.update(exits).set(payload).where(eq(exits.id, existingExit[0].id));
              updated += 1;
            } else {
              await db.insert(exits).values({ employeeId: emp.id, createdByUserId: ctx.user.id, ...payload });
              created += 1;
            }
            await db.update(employees).set({ status: nextStatus, updatedAt: new Date() }).where(eq(employees.id, emp.id));
          } else if (moduleParam === 'rate_cards') {
            const existingRc = await db
              .select()
              .from(rateCards)
              .where(
                and(
                  sql`lower(${rateCards.clientName}) = lower(${d.clientName.trim()})`,
                  sql`lower(${rateCards.skillSet}) = lower(${d.skillSet.trim()})`,
                  sql`lower(${rateCards.expSlab}) = lower(${d.expSlab.trim()})`,
                ),
              )
              .limit(1);

            const clientRows = await db
              .select({ id: clients.id })
              .from(clients)
              .where(sql`lower(${clients.name}) = lower(${d.clientName.trim()})`)
              .limit(1);

            const payload = {
              clientName: d.clientName.trim(),
              clientId: clientRows[0]?.id ?? null,
              skillSet: d.skillSet.trim(),
              expSlab: d.expSlab.trim(),
              dailyRateInr: String(parseSafeNumber(d.dailyRateInr) ?? 0),
              billableDaysPerYear: Math.max(1, intVal(d.billableDaysPerYear, 264) ?? 264),
              budgetLpa: String(parseSafeNumber(d.budgetLpa) ?? 0),
              effectiveFrom: parseSafeDate(d.effectiveFrom),
              notes: d.notes || null,
              isActive: parseBoolString(d.isActive) ?? true,
              updatedByUserId: ctx.user.id,
              updatedAt: new Date(),
            };

            if (existingRc.length > 0) {
              if (body.mode === 'skip') {
                skipped += 1;
                continue;
              }
              await db.update(rateCards).set(payload).where(eq(rateCards.id, existingRc[0].id));
              updated += 1;
            } else {
              await db.insert(rateCards).values(payload);
              created += 1;
            }
          } else if (moduleParam === 'deployments') {
            const poClean = (d.poNumber || '').trim();
            const existingDep = poClean
              ? await db
                  .select()
                  .from(itDeployments)
                  .where(sql`lower(${itDeployments.poNumber}) = lower(${poClean})`)
                  .limit(1)
              : await db
                  .select()
                  .from(itDeployments)
                  .where(
                    and(
                      sql`lower(${itDeployments.consultantName}) = lower(${d.consultantName.trim()})`,
                      sql`lower(${itDeployments.clientName}) = lower(${d.clientName.trim()})`,
                      sql`lower(${itDeployments.roleTitle}) = lower(${d.roleTitle.trim()})`,
                    ),
                  )
                  .limit(1);

            const payload = {
              consultantName: d.consultantName.trim(),
              clientName: d.clientName.trim(),
              roleTitle: d.roleTitle.trim(),
              expSlab: d.expSlab || '5-8',
              dailyRateInr: String(parseSafeNumber(d.dailyRateInr) ?? 0),
              billableDaysPerMonth: Math.max(1, intVal(d.billableDaysPerMonth, 22) ?? 22),
              costCtcLpa: String(parseSafeNumber(d.costCtcLpa) ?? 0),
              poNumber: poClean || null,
              poStartDate: parseSafeDate(d.poStartDate),
              poEndDate: parseSafeDate(d.poEndDate),
              billingStatus: d.billingStatus || 'Active',
              paymentTerms: d.paymentTerms || 'Net 30',
              notes: d.notes || null,
              updatedByUserId: ctx.user.id,
              updatedAt: new Date(),
            };

            if (existingDep.length > 0) {
              if (body.mode === 'skip') {
                skipped += 1;
                continue;
              }
              await db
                .update(itDeployments)
                .set(payload)
                .where(eq(itDeployments.id, existingDep[0].id));
              updated += 1;
            } else {
              await db.insert(itDeployments).values(payload);
              created += 1;
            }
          }
        } catch (err) {
          failed += 1;
          failures.push({
            rowIndex: item.rowIndex,
            label: rowLabel,
            reason: err instanceof Error ? err.message : 'Unable to save row.',
          });
        }
      }

      await logActivity({
        entityType: moduleParam,
        entityId: ctx.user.id,
        action: 'bulk_import',
        actorUserId: ctx.user.id,
        summary: `Bulk ${schema.label} import (${body.mode}): ${created} created, ${updated} updated, ${skipped} skipped, ${failed} failed`,
      });

      const result: BulkCommitResponse = { created, updated, skipped, failed, failures };
      res.json(result);
    } catch (error) {
      handleErr(res, error, 'Bulk import commit failed.');
    }
  });
}
