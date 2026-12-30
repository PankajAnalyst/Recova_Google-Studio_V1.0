import type { Express, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import { z } from 'zod';
import { HttpError } from '../db/service.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { assertPerm, getAuthCtx } from './admin-commercial.ts';
import { parseSafeDate, parseSafeNumber, sanitizeSkillTypo } from '../shared/ats.ts';

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB raw file

const parseResumeSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(120),
  dataBase64: z.string().min(1),
});

let cachedAi: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new HttpError(
      503,
      'Resume parsing service is not configured. Please check GEMINI_API_KEY in Settings > Secrets.',
    );
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

const RESUME_JSON_SCHEMA = {
  type: 'object',
  properties: {
    fullName: { type: 'string', description: 'Candidate full name as written in the resume.' },
    gender: { type: 'string', description: 'Only if explicitly stated (Male/Female/Other), else empty string.' },
    primaryPhone: { type: 'string', description: 'Primary phone/mobile number.' },
    secondaryPhone: { type: 'string', description: 'Alternate/secondary phone number if listed, else empty string.' },
    email: { type: 'string', description: 'Primary email address.' },
    dob: { type: 'string', description: 'Date of birth in YYYY-MM-DD if explicitly stated, else empty string.' },
    maxEducation: { type: 'string', description: 'Highest degree (e.g. B.Tech / B.E., MCA, MBA, M.Tech / M.E., B.Sc, BCA).' },
    major: { type: 'string', description: 'Field of study / specialization (e.g. Computer Science, IT, Finance).' },
    totalExpYears: { type: 'number', description: 'Total professional experience in years as a decimal number (e.g. 6.5).' },
    currentTotalCtc: { type: 'number', description: 'Current CTC in LPA only if explicitly stated, else null.' },
    currentFixedCtc: { type: 'number', description: 'Current fixed CTC in LPA only if explicitly stated, else null.' },
    currentVariableCtc: { type: 'number', description: 'Current variable CTC in LPA only if explicitly stated, else null.' },
    expectedCtc: { type: 'number', description: 'Expected CTC in LPA only if explicitly stated, else null.' },
    officialNoticeDays: { type: 'integer', description: 'Notice period in days only if explicitly stated (0 for immediate), else null.' },
    canJoinIn: { type: 'string', description: 'Availability (Immediate, 15 Days, 30 Days, 60 Days, 90 Days) if stated, else empty string.' },
    currentLocation: { type: 'string', description: 'Current city/location.' },
    hometown: { type: 'string', description: 'Permanent/hometown city if mentioned, else empty string.' },
    workingStatus: { type: 'string', description: 'Working, Serving NP, Not Working, or On Bench.' },
    workingMode: { type: 'string', description: 'Preferred work mode (WFO, WFH, Hybrid, Both) if stated, else empty string.' },
    dojLastCompany: { type: 'string', description: 'Start date (YYYY-MM-DD) of the most recent/current role if clear, else empty string.' },
    generalRemarks: { type: 'string', description: 'Concise 2-3 sentence recruiter summary covering current title, latest company, domain, and standout achievements.' },
    skills: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          skillName: { type: 'string', description: 'Core technical or functional skill name.' },
          yearsExp: { type: 'number', description: 'Estimated years of experience with this skill if inferable from roles, else null.' },
        },
        required: ['skillName'],
      },
      description: 'Top 6 to 15 relevant skills extracted from the resume.',
    },
  },
  required: ['fullName', 'skills'],
};

const SYSTEM_INSTRUCTION =
  'You are an expert recruitment resume parser for an IT and corporate staffing ATS. Extract candidate details accurately from the provided resume into the requested JSON schema. Never fabricate phone numbers, emails, CTC, notice period, DOB, or gender if they are not explicitly present in the resume—leave missing strings empty and missing numbers null. Compute totalExpYears carefully from the employment timeline if not explicitly stated. For skills, extract the most important technical/functional skills cleanly without duplicates. Keep generalRemarks concise and factual (latest designation, company, and core strengths).';

function isPdf(mime: string, name: string) {
  return mime === 'application/pdf' || name.toLowerCase().endsWith('.pdf');
}

function isImage(mime: string, name: string) {
  return (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    /\.(png|jpe?g|webp)$/i.test(name)
  );
}

function isDocx(mime: string, name: string) {
  return (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    name.toLowerCase().endsWith('.docx')
  );
}

function isText(mime: string, name: string) {
  return mime.startsWith('text/') || /\.(txt|md|rtf)$/i.test(name);
}

function normalizeImageMime(mime: string, name: string): string {
  if (mime === 'image/png' || name.toLowerCase().endsWith('.png')) return 'image/png';
  if (mime === 'image/webp' || name.toLowerCase().endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function cleanStr(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function handleErr(res: Response, error: unknown) {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues[0]?.message || 'Invalid resume payload.' });
    return;
  }
  const msg = error instanceof Error ? error.message : 'Unable to parse resume.';
  console.error('Resume parse error:', error);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    res.status(502).json({
      error: 'Please check your GEMINI_API_KEY in the Settings > Secrets panel.',
    });
    return;
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    res.status(429).json({
      error: 'Resume parsing quota exceeded. Please retry shortly or check your API key tier in Settings > Secrets.',
    });
    return;
  }
  res.status(500).json({ error: `Resume parsing failed: ${msg}` });
}

export function registerResumeParserRoute(app: Express) {
  app.post('/api/resumes/parse', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { permissions } = await getAuthCtx(req);
      assertPerm(permissions, 'candidates', 'edit');

      const body = parseResumeSchema.parse(req.body);
      const rawBase64 = body.dataBase64.includes(',')
        ? body.dataBase64.split(',').pop() || ''
        : body.dataBase64;
      const buffer = Buffer.from(rawBase64, 'base64');

      if (buffer.length === 0) {
        throw new HttpError(400, 'Uploaded resume file appears to be empty.');
      }
      if (buffer.length > MAX_FILE_BYTES) {
        throw new HttpError(400, 'Resume file must be 8 MB or smaller.');
      }

      const ai = getGeminiClient();
      const lowerMime = body.mimeType.toLowerCase();

      let inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'document'; mime_type: string; data: string }
        | { type: 'image'; mime_type: string; data: string }
      >;

      if (isPdf(lowerMime, body.fileName)) {
        inputBlocks = [
          { type: 'document', mime_type: 'application/pdf', data: rawBase64 },
          { type: 'text', text: `Parse this candidate resume (${body.fileName}) into JSON.` },
        ];
      } else if (isImage(lowerMime, body.fileName)) {
        inputBlocks = [
          {
            type: 'image',
            mime_type: normalizeImageMime(lowerMime, body.fileName),
            data: rawBase64,
          },
          { type: 'text', text: `Parse this candidate resume image (${body.fileName}) into JSON.` },
        ];
      } else if (isDocx(lowerMime, body.fileName)) {
        const result = await mammoth.extractRawText({ buffer });
        const extractedText = (result.value || '').trim();
        if (!extractedText) {
          throw new HttpError(
            400,
            'Could not read text from this .docx file. Please try uploading a PDF version.',
          );
        }
        inputBlocks = [
          {
            type: 'text',
            text: `Resume filename: ${body.fileName}\n\nResume content:\n${extractedText.slice(0, 45000)}`,
          },
        ];
      } else if (isText(lowerMime, body.fileName)) {
        const extractedText = buffer.toString('utf8').trim();
        if (!extractedText) {
          throw new HttpError(400, 'Uploaded text resume is empty.');
        }
        inputBlocks = [
          {
            type: 'text',
            text: `Resume filename: ${body.fileName}\n\nResume content:\n${extractedText.slice(0, 45000)}`,
          },
        ];
      } else {
        throw new HttpError(
          400,
          'Unsupported file type. Please upload a PDF, DOCX, TXT, PNG, or JPG resume.',
        );
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: SYSTEM_INSTRUCTION,
        input: inputBlocks,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESUME_JSON_SCHEMA,
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new HttpError(502, 'The resume parser did not return any structured data. Please try again.');
      }

      const raw = JSON.parse(rawJson) as Record<string, unknown>;
      const rawSkills = Array.isArray(raw.skills) ? raw.skills : [];
      const seenSkills = new Set<string>();
      const skills: Array<{ skillName: string; yearsExp: number | null }> = [];
      for (const s of rawSkills) {
        if (!s || typeof s !== 'object') continue;
        const obj = s as { skillName?: unknown; yearsExp?: unknown };
        const skillName = sanitizeSkillTypo(cleanStr(obj.skillName));
        if (!skillName) continue;
        const key = skillName.toLowerCase();
        if (seenSkills.has(key)) continue;
        seenSkills.add(key);
        const yrs = parseSafeNumber(obj.yearsExp as number | string | null | undefined);
        skills.push({ skillName, yearsExp: yrs !== null && yrs >= 0 && yrs <= 50 ? yrs : null });
      }

      const noticeNum = parseSafeNumber(raw.officialNoticeDays as number | string | null | undefined);
      const parsed = {
        fullName: cleanStr(raw.fullName),
        gender: cleanStr(raw.gender),
        primaryPhone: cleanStr(raw.primaryPhone),
        secondaryPhone: cleanStr(raw.secondaryPhone),
        email: cleanStr(raw.email),
        dob: parseSafeDate(cleanStr(raw.dob)) || '',
        maxEducation: cleanStr(raw.maxEducation),
        major: cleanStr(raw.major),
        totalExpYears: parseSafeNumber(raw.totalExpYears as number | string | null | undefined),
        currentTotalCtc: parseSafeNumber(raw.currentTotalCtc as number | string | null | undefined),
        currentFixedCtc: parseSafeNumber(raw.currentFixedCtc as number | string | null | undefined),
        currentVariableCtc: parseSafeNumber(raw.currentVariableCtc as number | string | null | undefined),
        expectedCtc: parseSafeNumber(raw.expectedCtc as number | string | null | undefined),
        officialNoticeDays:
          noticeNum !== null && noticeNum >= 0 && noticeNum <= 180 ? Math.round(noticeNum) : null,
        canJoinIn: cleanStr(raw.canJoinIn),
        currentLocation: cleanStr(raw.currentLocation),
        hometown: cleanStr(raw.hometown),
        workingStatus: cleanStr(raw.workingStatus),
        workingMode: cleanStr(raw.workingMode),
        dojLastCompany: parseSafeDate(cleanStr(raw.dojLastCompany)) || '',
        generalRemarks: cleanStr(raw.generalRemarks),
        skills: skills.slice(0, 15),
      };

      const extractedFieldsCount = [
        parsed.fullName,
        parsed.primaryPhone,
        parsed.email,
        parsed.dob,
        parsed.maxEducation,
        parsed.major,
        parsed.totalExpYears !== null ? '1' : '',
        parsed.currentTotalCtc !== null ? '1' : '',
        parsed.expectedCtc !== null ? '1' : '',
        parsed.officialNoticeDays !== null ? '1' : '',
        parsed.currentLocation,
        parsed.hometown,
        parsed.dojLastCompany,
        parsed.generalRemarks,
        parsed.skills.length > 0 ? '1' : '',
      ].filter(Boolean).length;

      res.json({ parsed, fileName: body.fileName, extractedFieldsCount });
    } catch (error) {
      handleErr(res, error);
    }
  });
}
