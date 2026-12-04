import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SessionUser, StageCode } from '@/lib/domain/types';
import { buildDualApplicantChecklist, PIPELINE_STAGES } from '@/lib/domain/workflow';
import { dummyVerifyPassword, hashPassword, verifyPassword } from '@/lib/auth/password';
import { clampString, isAllowedUploadFileName, parseFiniteNumber } from '@/lib/security/guards';
import { listSettings, readSetting, writeSetting } from '@/lib/office/store';
import { markLeadCaseLoggedIn } from '@/lib/leads/store';
import { assertSingleClientAccess, sanitizeCaseLoginForClient, type ClientPortalSession } from './portal-auth';
import type {
  ApplicantProfile,
  CaseLoginDocument,
  CaseLoginRecord,
  ClientSafeCaseLogin,
  CoBorrowerProfile,
  CreateCaseLoginInput,
} from './types';

const SETTING_PREFIX = 'case_login:';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const VALID_STAGES = new Set<StageCode>(PIPELINE_STAGES.map((s) => s.code));

const LOCAL_STORE_PATH = path.join(os.tmpdir(), 'betterway-os-case-logins-v41.json');

function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

/** Current YYYY-MM-DD date in Dubai (Asia/Dubai, UTC+4). */
export function dubaiDateString(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${day}`;
}

function dubaiDaysAgo(days: number): { dateStr: string; iso: string } {
  const d = new Date(Date.now() - days * 86_400_000);
  return { dateStr: dubaiDateString(d), iso: d.toISOString() };
}

function generateTempPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i === 3) out += '-';
  }
  return `BW-${out}`;
}

function generateRefId(existingRefs: Set<string>): string {
  const year = dubaiDateString().slice(0, 4);
  for (let attempt = 0; attempt < 40; attempt++) {
    const num = crypto.randomInt(1000, 9999);
    const ref = `BW-LGN-${year}-${num}`;
    if (!existingRefs.has(ref)) return ref;
  }
  return `BW-LGN-${year}-${Date.now().toString().slice(-5)}`;
}

function buildDocumentsForLogin(
  caseLoginId: string,
  mainProfile: string,
  coProfile?: string | null,
): CaseLoginDocument[] {
  const entries = buildDualApplicantChecklist(mainProfile, coProfile ?? null);
  return entries.map((e, idx) => ({
    id: `${caseLoginId}-doc-${String(idx + 1).padStart(2, '0')}`,
    owner: e.owner,
    category: e.category,
    name: e.name,
    mandatory: e.mandatory,
    status: 'pending',
  }));
}

function buildSeedCaseLogins(): CaseLoginRecord[] {
  const d0 = dubaiDaysAgo(0);
  const d1 = dubaiDaysAgo(1);
  const d3 = dubaiDaysAgo(3);
  const d5 = dubaiDaysAgo(5);

  const makeSeed = (params: {
    id: string;
    refId: string;
    tempPass: string;
    creatorId: string;
    creatorName: string;
    creatorRole: string;
    when: { dateStr: string; iso: string };
    stage: StageCode;
    leadChannel: string;
    community: string;
    project: string;
    value: number;
    loan: number;
    banks: string[];
    main: ApplicantProfile;
    co: CoBorrowerProfile;
    activated?: boolean;
  }): CaseLoginRecord => {
    const docs = buildDocumentsForLogin(params.id, params.main.employmentType, params.co.employmentType);
    // Mark first few docs uploaded/verified for realistic progress
    docs.forEach((doc, i) => {
      if (i < 4) {
        doc.status = 'verified';
        doc.fileName = `${doc.owner}_${doc.category.toLowerCase().replace(/\s+/g, '_')}.pdf`;
        doc.uploadedAt = params.when.iso;
        doc.uploadedBy = 'staff';
      } else if (i === 4 || i === 5) {
        doc.status = 'uploaded';
        doc.fileName = `${doc.owner}_statement.pdf`;
        doc.uploadedAt = params.when.iso;
        doc.uploadedBy = 'client';
      }
    });
    return {
      id: params.id,
      refId: params.refId,
      createdByUserId: params.creatorId,
      createdByName: params.creatorName,
      createdByRole: params.creatorRole,
      createdDateDubai: params.when.dateStr,
      createdAt: params.when.iso,
      updatedAt: params.when.iso,
      leadChannel: params.leadChannel,
      lifecycleStage: 'CLIENT_CASE_LOGIN',
      pipelineStage: params.stage,
      stageHistory: [
        { stage: '04_COLLECT_PAPERS', updatedAt: params.when.iso, updatedBy: params.creatorName, note: 'Case Login created with Main + Co-Borrower & Client Portal provisioned' },
        ...(params.stage !== '04_COLLECT_PAPERS'
          ? [{ stage: params.stage, updatedAt: params.when.iso, updatedBy: params.creatorName, note: 'Pipeline milestone advanced' }]
          : []),
      ],
      propertyDetails: {
        emirate: 'Dubai',
        community: params.community,
        projectOrBuilding: params.project,
        propertyType: 'Villa',
        transactionType: 'Resale Purchase (Secondary)',
        isFirstHome: true,
        isOffPlan: false,
        propertyValueAed: params.value,
        requestedLoanAed: params.loan,
        ltvPct: Math.round((params.loan / params.value) * 100),
        tenureYears: 25,
        preferredBanks: params.banks,
      },
      mainApplicant: params.main,
      coBorrower: params.co,
      documents: docs,
      clientPortal: {
        refId: params.refId,
        activated: Boolean(params.activated),
        activatedAt: params.activated ? params.when.iso : undefined,
        tempPasswordHash: hashPassword(params.tempPass),
        tempPasswordIssuedOnce: params.activated ? undefined : params.tempPass,
        passwordHash: params.activated ? hashPassword(params.tempPass) : undefined,
      },
      notes: [
        {
          id: `${params.id}-note-1`,
          authorType: 'staff',
          authorName: params.creatorName,
          message: `Welcome to Betterway Mortgages Client Portal. Reference ID ${params.refId} is live for ${params.main.fullName} & Co-Borrower ${params.co.fullName}.`,
          createdAt: params.when.iso,
        },
      ],
    };
  };

  return [
    makeSeed({
      id: 'lgn-seed-01',
      refId: 'BW-LGN-2026-4101',
      tempPass: 'BW-DEMO-4101',
      creatorId: 'USR-08',
      creatorName: 'Reshma',
      creatorRole: 'ADVISOR',
      when: d0,
      stage: '06_PRE_APPROVAL',
      leadChannel: 'Property Finder',
      community: 'Dubai Hills Estate',
      project: 'Maple 3 Townhouse',
      value: 4_200_000,
      loan: 3_360_000,
      banks: ['Emirates NBD', 'ADIB', 'Mashreq Bank'],
      main: {
        fullName: 'Tariq Al Mansoori',
        workEmail: 'tariq.mansoori@emaar-group.ae',
        personalEmail: 'tariq.m@gmail.com',
        phone: '+971 50 482 1190',
        nationality: 'UAE Expat (UK)',
        emiratesId: '784-1988-4412098-1',
        passportNo: 'GBR9948120',
        ageYears: 38,
        residency: 'expat_resident',
        employmentType: 'salaried',
        employerOrCompanyName: 'Emaar Properties PJSC',
        designationOrActivity: 'VP Development Finance',
        companySharePct: 0,
        monthlyIncomeAed: 58_000,
        annualTurnover12mAed: 0,
        industryMarginPct: 0,
        existingEmisAed: 2_800,
        creditCardLimitsAed: 45_000,
        lengthOfServiceOrBusinessYears: 5,
      },
      co: {
        fullName: 'Nadia Al Mansoori',
        relationshipToMain: 'Spouse',
        workEmail: 'nadia.mansoori@difc-advisory.ae',
        personalEmail: 'nadia.m@gmail.com',
        phone: '+971 50 482 1191',
        nationality: 'UAE Expat (UK)',
        emiratesId: '784-1990-7712045-2',
        passportNo: 'GBR9948121',
        ageYears: 36,
        residency: 'expat_resident',
        employmentType: 'salaried',
        employerOrCompanyName: 'DIFC Legal Partners',
        designationOrActivity: 'Senior Associate',
        companySharePct: 0,
        monthlyIncomeAed: 34_000,
        annualTurnover12mAed: 0,
        industryMarginPct: 0,
        existingEmisAed: 0,
        creditCardLimitsAed: 20_000,
        lengthOfServiceOrBusinessYears: 4,
      },
    }),
    makeSeed({
      id: 'lgn-seed-02',
      refId: 'BW-LGN-2026-4102',
      tempPass: 'BW-DEMO-4102',
      creatorId: 'USR-04',
      creatorName: 'Elton Frank',
      creatorRole: 'OPERATIONS_MANAGER',
      when: d1,
      stage: '07_VALUATION',
      leadChannel: 'Bayut',
      community: 'Palm Jumeirah',
      project: 'Shoreline Residences',
      value: 6_800_000,
      loan: 4_760_000,
      banks: ['FAB', 'ADCB', 'CBD'],
      main: {
        fullName: 'Vikram Mehta',
        workEmail: 'vikram@mehtalogistics.ae',
        personalEmail: 'vikram.mehta@icloud.com',
        phone: '+971 55 771 3340',
        nationality: 'Indian',
        emiratesId: '784-1982-3398122-4',
        passportNo: 'IND7712094',
        ageYears: 44,
        residency: 'expat_resident',
        employmentType: 'self_employed_full',
        selfEmployedMethod: 'turnover_12m',
        employerOrCompanyName: 'Mehta Global Logistics LLC',
        designationOrActivity: 'Managing Partner (60% Share)',
        companySharePct: 60,
        monthlyIncomeAed: 78_000,
        annualTurnover12mAed: 13_000_000,
        industryMarginPct: 12,
        existingEmisAed: 4_500,
        creditCardLimitsAed: 80_000,
        lengthOfServiceOrBusinessYears: 7,
      },
      co: {
        fullName: 'Priya Mehta',
        relationshipToMain: 'Spouse',
        workEmail: 'priya@mehtalogistics.ae',
        personalEmail: 'priya.mehta@icloud.com',
        phone: '+971 55 771 3341',
        nationality: 'Indian',
        emiratesId: '784-1985-1102344-5',
        passportNo: 'IND7712095',
        ageYears: 41,
        residency: 'expat_resident',
        employmentType: 'self_employed_full',
        selfEmployedMethod: 'turnover_12m',
        employerOrCompanyName: 'Mehta Global Logistics LLC',
        designationOrActivity: 'Co-Founder & Director (40% Share)',
        companySharePct: 40,
        monthlyIncomeAed: 52_000,
        annualTurnover12mAed: 13_000_000,
        industryMarginPct: 12,
        existingEmisAed: 0,
        creditCardLimitsAed: 30_000,
        lengthOfServiceOrBusinessYears: 7,
      },
    }),
    makeSeed({
      id: 'lgn-seed-03',
      refId: 'BW-LGN-2026-4103',
      tempPass: 'BW-DEMO-4103',
      creatorId: 'USR-01',
      creatorName: 'Warda Kapadia',
      creatorRole: 'OWNER',
      when: d3,
      stage: '08_FOL',
      leadChannel: 'Referral',
      community: 'Downtown Dubai',
      project: 'Address Opera Tower 1',
      value: 5_200_000,
      loan: 3_120_000,
      banks: ['HSBC UAE', 'Emirates NBD', 'EIB'],
      main: {
        fullName: 'Oliver Bennett',
        workEmail: 'oliver.bennett@kensington-cap.co.uk',
        personalEmail: 'oliver.b@me.com',
        phone: '+44 7700 900412',
        nationality: 'United Kingdom',
        emiratesId: '',
        passportNo: 'UK55129041',
        ageYears: 47,
        residency: 'non_resident',
        employmentType: 'non_resident_salaried',
        employerOrCompanyName: 'Kensington Capital Partners UK',
        designationOrActivity: 'Managing Director',
        companySharePct: 0,
        monthlyIncomeAed: 92_000,
        annualTurnover12mAed: 0,
        industryMarginPct: 0,
        existingEmisAed: 8_000,
        creditCardLimitsAed: 50_000,
        lengthOfServiceOrBusinessYears: 9,
      },
      co: {
        fullName: 'Charlotte Bennett',
        relationshipToMain: 'Spouse',
        workEmail: 'charlotte.bennett@kensington-cap.co.uk',
        personalEmail: 'charlotte.b@me.com',
        phone: '+44 7700 900413',
        nationality: 'United Kingdom',
        emiratesId: '',
        passportNo: 'UK55129042',
        ageYears: 45,
        residency: 'non_resident',
        employmentType: 'non_resident_salaried',
        employerOrCompanyName: 'Kensington Capital Partners UK',
        designationOrActivity: 'Director Operations',
        companySharePct: 0,
        monthlyIncomeAed: 44_000,
        annualTurnover12mAed: 0,
        industryMarginPct: 0,
        existingEmisAed: 0,
        creditCardLimitsAed: 20_000,
        lengthOfServiceOrBusinessYears: 6,
      },
    }),
    makeSeed({
      id: 'lgn-seed-04',
      refId: 'BW-LGN-2026-4104',
      tempPass: 'BW-DEMO-4104',
      creatorId: 'USR-02',
      creatorName: 'Shabib Siraj',
      creatorRole: 'OWNER',
      when: d5,
      stage: '10_DISBURSAL',
      leadChannel: 'Website',
      community: 'Arabian Ranches 2',
      project: 'Palma Villa',
      value: 4_850_000,
      loan: 4_122_500,
      banks: ['DIB', 'ADIB', 'Emirates Islamic'],
      main: {
        fullName: 'Saeed Al Suwaidi',
        workEmail: 's.alsuwaidi@dubaiholding.ae',
        personalEmail: 'saeed.suwaidi@uae.ae',
        phone: '+971 50 901 8844',
        nationality: 'UAE National',
        emiratesId: '784-1986-9087651-1',
        passportNo: 'UAE7781204',
        ageYears: 40,
        residency: 'uae_national',
        employmentType: 'salaried',
        employerOrCompanyName: 'Dubai Holding',
        designationOrActivity: 'Executive Director Assets',
        companySharePct: 0,
        monthlyIncomeAed: 75_000,
        annualTurnover12mAed: 0,
        industryMarginPct: 0,
        existingEmisAed: 5_000,
        creditCardLimitsAed: 60_000,
        lengthOfServiceOrBusinessYears: 8,
      },
      co: {
        fullName: 'Fatima Al Suwaidi',
        relationshipToMain: 'Spouse',
        workEmail: 'f.alsuwaidi@dha.gov.ae',
        personalEmail: 'fatima.s@uae.ae',
        phone: '+971 50 901 8845',
        nationality: 'UAE National',
        emiratesId: '784-1989-2219876-2',
        passportNo: 'UAE7781205',
        ageYears: 37,
        residency: 'uae_national',
        employmentType: 'salaried',
        employerOrCompanyName: 'Dubai Health Authority',
        designationOrActivity: 'Senior Specialist',
        companySharePct: 0,
        monthlyIncomeAed: 38_000,
        annualTurnover12mAed: 0,
        industryMarginPct: 0,
        existingEmisAed: 0,
        creditCardLimitsAed: 25_000,
        lengthOfServiceOrBusinessYears: 6,
      },
    }),
  ];
}

// Local fallback store (for offline dev / Vitest when Supabase is not provisioned)
let memoryCache: CaseLoginRecord[] | null = null;

function readLocalStore(): CaseLoginRecord[] {
  if (memoryCache) return memoryCache;
  try {
    if (fs.existsSync(LOCAL_STORE_PATH)) {
      const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryCache = parsed as CaseLoginRecord[];
        return memoryCache;
      }
    }
  } catch {
    /* fall through to seed */
  }
  memoryCache = buildSeedCaseLogins();
  persistLocalStore(memoryCache);
  return memoryCache;
}

function persistLocalStore(records: CaseLoginRecord[]): void {
  memoryCache = records;
  try {
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(records, null, 2), 'utf8');
  } catch {
    /* ignore read-only tmp */
  }
}

export function resetCaseLoginsLocalStoreForTest(): void {
  memoryCache = buildSeedCaseLogins();
  try {
    if (fs.existsSync(LOCAL_STORE_PATH)) fs.unlinkSync(LOCAL_STORE_PATH);
  } catch {
    /* ignore */
  }
}

async function readAllCaseLoginsRaw(): Promise<CaseLoginRecord[]> {
  if (isSupabaseConfigured()) {
    try {
      const map = await listSettings<CaseLoginRecord>(SETTING_PREFIX);
      const rows = Object.values(map).filter((r) => Boolean(r && r.id && r.refId));
      return rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    } catch {
      return readLocalStore();
    }
  }
  return [...readLocalStore()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function readCaseLoginByIdRaw(id: string): Promise<CaseLoginRecord | null> {
  if (isSupabaseConfigured()) {
    try {
      const row = await readSetting<CaseLoginRecord | null>(`${SETTING_PREFIX}${id}`, null);
      if (row) return row;
    } catch {
      /* fallback */
    }
  }
  return readLocalStore().find((r) => r.id === id) ?? null;
}

async function writeCaseLoginRaw(record: CaseLoginRecord, updatedBy: string): Promise<void> {
  if (isSupabaseConfigured()) {
    await writeSetting(`${SETTING_PREFIX}${record.id}`, record, updatedBy);
    return;
  }
  const all = readLocalStore();
  const idx = all.findIndex((r) => r.id === record.id);
  const next = idx >= 0 ? all.map((r, i) => (i === idx ? record : r)) : [record, ...all];
  persistLocalStore(next);
}

/**
 * HARDCODED CREATOR-ONLY ISOLATION POLICY:
 * - Owner accounts (Warda Kapadia & Shabib Siraj) see ALL Case Logins across the firm.
 * - Every other staff member (Advisor, Sales, Coordinator, Ops, etc.) ONLY sees Case Logins they created.
 */
export function canUserViewCaseLogin(user: SessionUser, record: CaseLoginRecord): boolean {
  if (user.role === 'OWNER') return true;
  return record.createdByUserId === user.id;
}

export function canUserEditCaseLogin(user: SessionUser, record: CaseLoginRecord): boolean {
  if (user.role === 'OWNER') return true;
  return record.createdByUserId === user.id;
}

/** Strips password hashes before sending Case Login records to staff UI. */
export function sanitizeCaseLoginForStaff(record: CaseLoginRecord): Omit<CaseLoginRecord, 'clientPortal'> & {
  clientPortal: {
    refId: string;
    activated: boolean;
    activatedAt?: string;
    lastLoginAt?: string;
    portalUrl: string;
    tempPasswordPreview?: string;
  };
} {
  return {
    ...record,
    clientPortal: {
      refId: record.clientPortal.refId,
      activated: record.clientPortal.activated,
      activatedAt: record.clientPortal.activatedAt,
      lastLoginAt: record.clientPortal.lastLoginAt,
      portalUrl: '/portal',
      // Only show temp password to staff until the client completes signup & sets permanent password.
      tempPasswordPreview: record.clientPortal.activated ? undefined : record.clientPortal.tempPasswordIssuedOnce,
    },
  };
}

export async function listCaseLoginsForUser(user: SessionUser): Promise<CaseLoginRecord[]> {
  const all = await readAllCaseLoginsRaw();
  return all.filter((r) => canUserViewCaseLogin(user, r));
}

export async function getCaseLoginForUser(user: SessionUser, id: string): Promise<CaseLoginRecord | null> {
  const rec = await readCaseLoginByIdRaw(id);
  if (!rec) return null;
  if (!canUserViewCaseLogin(user, rec)) {
    throw new Error('FORBIDDEN: Only the Case Login creator or Owners can access this client file.');
  }
  return rec;
}

function sanitizeApplicant(raw: Partial<ApplicantProfile>, label: string): ApplicantProfile {
  const fullName = clampString(raw?.fullName, 140);
  const workEmail = clampString(raw?.workEmail, 160).toLowerCase();
  const phone = clampString(raw?.phone, 40);
  if (!fullName) throw new Error(`BAD_REQUEST: ${label} full name is required.`);
  if (!workEmail || !EMAIL_RE.test(workEmail)) {
    throw new Error(`BAD_REQUEST: ${label} official Work Email is mandatory and must be a valid email address.`);
  }
  if (!phone) throw new Error(`BAD_REQUEST: ${label} phone number is required.`);

  return {
    fullName,
    workEmail,
    personalEmail: clampString(raw?.personalEmail, 160).toLowerCase(),
    phone,
    nationality: clampString(raw?.nationality, 80) || 'UAE Expat',
    emiratesId: clampString(raw?.emiratesId, 40),
    passportNo: clampString(raw?.passportNo, 40),
    ageYears: parseFiniteNumber(raw?.ageYears, { fallback: 35, min: 21, max: 75 }),
    residency:
      raw?.residency === 'uae_national' || raw?.residency === 'non_resident' ? raw.residency : 'expat_resident',
    employmentType:
      raw?.employmentType === 'self_employed_full' ||
      raw?.employmentType === 'self_employed_low_doc' ||
      raw?.employmentType === 'non_resident' ||
      raw?.employmentType === 'non_resident_salaried' ||
      raw?.employmentType === 'non_resident_self_employed'
        ? raw.employmentType
        : 'salaried',
    selfEmployedMethod:
      raw?.selfEmployedMethod === 'audited_net_profit' || raw?.selfEmployedMethod === 'bank_credits_low_doc'
        ? raw.selfEmployedMethod
        : 'turnover_12m',
    employerOrCompanyName: clampString(raw?.employerOrCompanyName, 160),
    designationOrActivity: clampString(raw?.designationOrActivity, 140),
    companySharePct: parseFiniteNumber(raw?.companySharePct, { fallback: 0, min: 0, max: 100 }),
    monthlyIncomeAed: parseFiniteNumber(raw?.monthlyIncomeAed, { fallback: 0, min: 0, max: 50_000_000 }),
    annualTurnover12mAed: parseFiniteNumber(raw?.annualTurnover12mAed, { fallback: 0, min: 0, max: 5_000_000_000 }),
    industryMarginPct: parseFiniteNumber(raw?.industryMarginPct, { fallback: 12, min: 0, max: 60 }),
    existingEmisAed: parseFiniteNumber(raw?.existingEmisAed, { fallback: 0, min: 0, max: 10_000_000 }),
    creditCardLimitsAed: parseFiniteNumber(raw?.creditCardLimitsAed, { fallback: 0, min: 0, max: 50_000_000 }),
    lengthOfServiceOrBusinessYears: parseFiniteNumber(raw?.lengthOfServiceOrBusinessYears, {
      fallback: 2,
      min: 0,
      max: 60,
    }),
  };
}

export async function createCaseLogin(
  actor: SessionUser,
  input: CreateCaseLoginInput,
): Promise<{
  record: CaseLoginRecord;
  clientPortalProvisioned: { refId: string; tempPassword: string; portalUrl: string };
}> {
  if (!input?.mainApplicant) {
    throw new Error('BAD_REQUEST: Main Applicant details are required.');
  }

  const mainApplicant = sanitizeApplicant(input.mainApplicant, 'Main Applicant');

  // Co-Borrower is OPTIONAL and can be neglected / omitted for single-applicant Case Logins
  const rawCo = input.coBorrower;
  const coRequested =
    input.hasCoBorrower !== false &&
    Boolean(
      rawCo &&
        (String(rawCo.fullName || '').trim() ||
          String(rawCo.workEmail || '').trim() ||
          String(rawCo.phone || '').replace(/^\+971\s*50\s*$/, '').trim()),
    );

  let coBorrower: CoBorrowerProfile | null = null;
  if (coRequested && rawCo) {
    const coBase = sanitizeApplicant(rawCo, 'Co-Borrower');
    const validRels = new Set(['Spouse', 'Business Partner', 'Parent', 'Sibling', 'Child', 'Co-Investor']);
    const relationshipToMain = (
      validRels.has(String(rawCo.relationshipToMain))
        ? rawCo.relationshipToMain
        : 'Spouse'
    ) as CoBorrowerProfile['relationshipToMain'];
    coBorrower = { ...coBase, relationshipToMain };
  }

  const existing = await readAllCaseLoginsRaw();
  const existingRefs = new Set(existing.map((r) => r.refId.toUpperCase()));
  const cleanedPreferred = clampString(input.preferredRefId ?? '', 40)
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  const refId =
    cleanedPreferred && cleanedPreferred.length >= 6 && !existingRefs.has(cleanedPreferred)
      ? cleanedPreferred
      : generateRefId(existingRefs);
  const tempPassword = generateTempPassword();
  const id = `lgn-${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date();
  const nowIso = now.toISOString();
  const createdDateDubai = dubaiDateString(now);

  const propVal = parseFiniteNumber(input.propertyDetails?.propertyValueAed, { fallback: 2_500_000, min: 100_000, max: 500_000_000 });
  const reqLoan = parseFiniteNumber(input.propertyDetails?.requestedLoanAed, {
    fallback: Math.round(propVal * 0.8),
    min: 0,
    max: propVal,
  });
  const stage: StageCode =
    input.pipelineStage && VALID_STAGES.has(input.pipelineStage) ? input.pipelineStage : '04_COLLECT_PAPERS';

  const documents = buildDocumentsForLogin(id, mainApplicant.employmentType, coBorrower?.employmentType ?? null);
  const partyLabel = coBorrower
    ? `${mainApplicant.fullName} + Co-Borrower ${coBorrower.fullName}`
    : `${mainApplicant.fullName} (Single Applicant)`;

  const record: CaseLoginRecord = {
    id,
    refId,
    createdByUserId: actor.id,
    createdByName: actor.name,
    createdByRole: actor.role,
    createdDateDubai,
    createdAt: nowIso,
    updatedAt: nowIso,
    sourceLeadId: input.sourceLeadId ? clampString(input.sourceLeadId, 80) : undefined,
    leadChannel: clampString(input.leadChannel, 60) || 'Direct Advisory',
    lifecycleStage: 'CLIENT_CASE_LOGIN',
    pipelineStage: stage,
    stageHistory: [
      {
        stage,
        updatedAt: nowIso,
        updatedBy: actor.name,
        note: `Case Login ${refId} opened for ${partyLabel}; Client Portal credentials provisioned.`,
      },
    ],
    propertyDetails: {
      emirate: clampString(input.propertyDetails?.emirate, 60) || 'Dubai',
      community: clampString(input.propertyDetails?.community, 120) || 'Dubai Hills Estate',
      projectOrBuilding: clampString(input.propertyDetails?.projectOrBuilding, 140),
      propertyType: input.propertyDetails?.propertyType || 'Apartment',
      transactionType: input.propertyDetails?.transactionType || 'Resale Purchase (Secondary)',
      isFirstHome: input.propertyDetails?.isFirstHome !== false,
      isOffPlan: Boolean(input.propertyDetails?.isOffPlan),
      propertyValueAed: propVal,
      requestedLoanAed: reqLoan,
      ltvPct: propVal > 0 ? Math.round((reqLoan / propVal) * 100) : 0,
      tenureYears: parseFiniteNumber(input.propertyDetails?.tenureYears, { fallback: 25, min: 1, max: 25 }),
      preferredBanks: Array.isArray(input.propertyDetails?.preferredBanks)
        ? input.propertyDetails.preferredBanks.map((b) => clampString(b, 80)).filter(Boolean).slice(0, 5)
        : ['Emirates NBD', 'ADIB', 'Mashreq Bank'],
    },
    mainApplicant,
    coBorrower,
    documents,
    clientPortal: {
      refId,
      activated: false,
      tempPasswordHash: hashPassword(tempPassword),
      tempPasswordIssuedOnce: tempPassword,
    },
    notes: [
      {
        id: `${id}-note-init`,
        authorType: 'staff',
        authorName: actor.name,
        message:
          clampString(input.initialNote, 1200) ||
          (coBorrower
            ? `Case Login ${refId} created. Main Applicant (${mainApplicant.fullName}) and Co-Borrower (${coBorrower.fullName}) can now activate the Client Portal using this Reference ID and temporary password.`
            : `Case Login ${refId} created for ${mainApplicant.fullName} (Single Applicant). Activate the Client Portal using this Reference ID and temporary password.`),
        createdAt: nowIso,
      },
    ],
  };

  await writeCaseLoginRaw(record, actor.id);
  // If this Case Login carries a Lead's permanent Ref #, automatically sync the Lead status to "Logged In"
  if (cleanedPreferred) {
    await markLeadCaseLoggedIn(refId, actor).catch(() => null);
  }
  return {
    record,
    clientPortalProvisioned: {
      refId,
      tempPassword,
      portalUrl: '/portal',
    },
  };
}

export async function updateCaseLoginByStaff(
  actor: SessionUser,
  id: string,
  patch: {
    pipelineStage?: StageCode;
    stageNote?: string;
    documentUpdate?: {
      docId: string;
      status: CaseLoginDocument['status'];
      fileName?: string;
      notes?: string;
    };
    staffNote?: string;
  },
): Promise<CaseLoginRecord> {
  const rec = await readCaseLoginByIdRaw(id);
  if (!rec) throw new Error('NOT_FOUND: Case Login not found.');
  if (!canUserEditCaseLogin(actor, rec)) {
    throw new Error('FORBIDDEN: Only the Case Login creator or Owners can update this client file.');
  }

  const nowIso = new Date().toISOString();
  const next: CaseLoginRecord = {
    ...rec,
    updatedAt: nowIso,
    stageHistory: [...rec.stageHistory],
    documents: rec.documents.map((d) => ({ ...d })),
    notes: [...rec.notes],
  };

  if (patch.pipelineStage && VALID_STAGES.has(patch.pipelineStage) && patch.pipelineStage !== rec.pipelineStage) {
    next.pipelineStage = patch.pipelineStage;
    next.stageHistory.push({
      stage: patch.pipelineStage,
      updatedAt: nowIso,
      updatedBy: actor.name,
      note: clampString(patch.stageNote, 400) || `Stage advanced to ${patch.pipelineStage}`,
    });
  }

  if (patch.documentUpdate?.docId) {
    const targetDoc = next.documents.find((d) => d.id === patch.documentUpdate!.docId);
    if (!targetDoc) throw new Error('NOT_FOUND: Document checklist item not found.');
    targetDoc.status = patch.documentUpdate.status;
    if (patch.documentUpdate.fileName) {
      if (!isAllowedUploadFileName(patch.documentUpdate.fileName)) {
        throw new Error('BAD_REQUEST: Blocked or invalid file extension.');
      }
      targetDoc.fileName = clampString(patch.documentUpdate.fileName, 180);
      targetDoc.uploadedAt = nowIso;
      targetDoc.uploadedBy = 'staff';
    }
    if (patch.documentUpdate.notes !== undefined) {
      targetDoc.notes = clampString(patch.documentUpdate.notes, 400);
    }
  }

  if (patch.staffNote && patch.staffNote.trim()) {
    next.notes.push({
      id: `note-${crypto.randomUUID().slice(0, 10)}`,
      authorType: 'staff',
      authorName: actor.name,
      message: clampString(patch.staffNote, 1500),
      createdAt: nowIso,
    });
  }

  await writeCaseLoginRaw(next, actor.id);
  return next;
}

// ======================================================================================
// CLIENT PORTAL OPERATIONS (STRICT HARDCODED SINGLE-APPLICATION ISOLATION)
// ======================================================================================

export async function findCaseLoginByRefId(refIdRaw: string): Promise<CaseLoginRecord | null> {
  const ref = String(refIdRaw || '').trim().toUpperCase();
  if (!ref) return null;
  const all = await readAllCaseLoginsRaw();
  return all.find((r) => r.refId.toUpperCase() === ref) ?? null;
}

export async function activateClientPortalAccount(params: {
  refId: string;
  tempPassword: string;
  newPassword: string;
}): Promise<{ record: CaseLoginRecord; clientView: ClientSafeCaseLogin }> {
  const ref = clampString(params.refId, 40).toUpperCase();
  const tempPw = String(params.tempPassword || '').trim();
  const newPw = String(params.newPassword || '');

  if (!ref || !tempPw || newPw.length < 8) {
    throw new Error('BAD_REQUEST: Provide Reference ID, Temporary Password, and a new password of at least 8 characters.');
  }

  const rec = await findCaseLoginByRefId(ref);
  if (!rec) {
    dummyVerifyPassword(tempPw);
    throw new Error('UNAUTHORIZED: Invalid Reference ID or Temporary Password.');
  }
  if (rec.clientPortal.activated) {
    throw new Error('CONFLICT: Portal account is already activated. Please use Sign In with your permanent password.');
  }
  const ok = verifyPassword(tempPw, rec.clientPortal.tempPasswordHash);
  if (!ok) {
    throw new Error('UNAUTHORIZED: Invalid Reference ID or Temporary Password.');
  }

  const nowIso = new Date().toISOString();
  const updated: CaseLoginRecord = {
    ...rec,
    updatedAt: nowIso,
    clientPortal: {
      ...rec.clientPortal,
      activated: true,
      activatedAt: nowIso,
      lastLoginAt: nowIso,
      passwordHash: hashPassword(newPw),
      tempPasswordIssuedOnce: undefined, // permanently cleared upon activation
    },
  };

  await writeCaseLoginRaw(updated, `client:${ref}`);
  return { record: updated, clientView: sanitizeCaseLoginForClient(updated) };
}

export async function signInClientPortalAccount(params: {
  refId: string;
  password: string;
}): Promise<{ record: CaseLoginRecord; clientView: ClientSafeCaseLogin }> {
  const ref = clampString(params.refId, 40).toUpperCase();
  const pw = String(params.password || '');
  if (!ref || !pw) {
    throw new Error('BAD_REQUEST: Reference ID and password are required.');
  }

  const rec = await findCaseLoginByRefId(ref);
  if (!rec) {
    dummyVerifyPassword(pw);
    throw new Error('UNAUTHORIZED: Invalid Reference ID or password.');
  }
  if (!rec.clientPortal.activated || !rec.clientPortal.passwordHash) {
    // Allow checking temp password to guide first-time users cleanly without leaking account validity
    const matchesTemp = verifyPassword(pw, rec.clientPortal.tempPasswordHash);
    if (matchesTemp) {
      throw new Error('ACTIVATION_REQUIRED: First-time login detected. Switch to "First-Time Portal Signup" to set your personal password.');
    }
    throw new Error('UNAUTHORIZED: Invalid Reference ID or password.');
  }

  const ok = verifyPassword(pw, rec.clientPortal.passwordHash);
  if (!ok) {
    throw new Error('UNAUTHORIZED: Invalid Reference ID or password.');
  }

  const nowIso = new Date().toISOString();
  const updated: CaseLoginRecord = {
    ...rec,
    clientPortal: { ...rec.clientPortal, lastLoginAt: nowIso },
  };
  await writeCaseLoginRaw(updated, `client:${ref}`);
  return { record: updated, clientView: sanitizeCaseLoginForClient(updated) };
}

export async function getClientOwnApplication(session: ClientPortalSession): Promise<ClientSafeCaseLogin> {
  const rec = await readCaseLoginByIdRaw(session.caseLoginId);
  if (!rec) throw new Error('NOT_FOUND: Application record not found.');
  // HARDCODED SINGLE-APPLICATION ISOLATION GUARD
  assertSingleClientAccess(session, rec.id, rec.refId);
  return sanitizeCaseLoginForClient(rec);
}

export async function uploadDocumentFromClientPortal(
  session: ClientPortalSession,
  payload: {
    targetCaseLoginId?: string;
    docId: string;
    fileName: string;
    fileSizeBytes?: number;
    mimeType?: string;
    notes?: string;
  },
): Promise<ClientSafeCaseLogin> {
  // Even if a malicious client passes another caseLoginId in body, strictly block it!
  const targetId = payload.targetCaseLoginId ? String(payload.targetCaseLoginId) : session.caseLoginId;
  assertSingleClientAccess(session, targetId);

  const rec = await readCaseLoginByIdRaw(session.caseLoginId);
  if (!rec) throw new Error('NOT_FOUND: Application record not found.');
  assertSingleClientAccess(session, rec.id, rec.refId);

  const cleanFileName = clampString(payload.fileName, 180);
  if (!isAllowedUploadFileName(cleanFileName)) {
    throw new Error('BAD_REQUEST: File type not permitted. Please upload PDF, JPG, PNG, DOC, DOCX, or XLS/XLSX.');
  }

  const nowIso = new Date().toISOString();
  const docs = rec.documents.map((d) => ({ ...d }));
  const targetDoc = docs.find((d) => d.id === payload.docId);
  if (!targetDoc) throw new Error('NOT_FOUND: Requested document slot does not belong to your application.');

  targetDoc.status = 'uploaded';
  targetDoc.fileName = cleanFileName;
  targetDoc.fileSizeBytes = parseFiniteNumber(payload.fileSizeBytes, { fallback: 0, min: 0, max: 25_000_000 });
  targetDoc.mimeType = clampString(payload.mimeType, 100) || 'application/pdf';
  targetDoc.uploadedAt = nowIso;
  targetDoc.uploadedBy = 'client';
  if (payload.notes) targetDoc.notes = clampString(payload.notes, 400);

  const updated: CaseLoginRecord = {
    ...rec,
    updatedAt: nowIso,
    documents: docs,
  };
  await writeCaseLoginRaw(updated, `client:${rec.refId}`);
  return sanitizeCaseLoginForClient(updated);
}

export async function addNoteFromClientPortal(
  session: ClientPortalSession,
  payload: { targetCaseLoginId?: string; message: string },
): Promise<ClientSafeCaseLogin> {
  const targetId = payload.targetCaseLoginId ? String(payload.targetCaseLoginId) : session.caseLoginId;
  assertSingleClientAccess(session, targetId);

  const msg = clampString(payload.message, 1500);
  if (!msg) throw new Error('BAD_REQUEST: Message cannot be empty.');

  const rec = await readCaseLoginByIdRaw(session.caseLoginId);
  if (!rec) throw new Error('NOT_FOUND: Application record not found.');
  assertSingleClientAccess(session, rec.id, rec.refId);

  const nowIso = new Date().toISOString();
  const updated: CaseLoginRecord = {
    ...rec,
    updatedAt: nowIso,
    notes: [
      ...rec.notes,
      {
        id: `cnote-${crypto.randomUUID().slice(0, 10)}`,
        authorType: 'client',
        authorName: rec.mainApplicant.fullName,
        message: msg,
        createdAt: nowIso,
      },
    ],
  };
  await writeCaseLoginRaw(updated, `client:${rec.refId}`);
  return sanitizeCaseLoginForClient(updated);
}

export function caseLoginErrorStatus(msg: string): number {
  if (msg.startsWith('CLIENT_AUTH_REQUIRED') || msg.startsWith('UNAUTHORIZED')) return 401;
  if (msg.startsWith('CLIENT_ISOLATION_VIOLATION') || msg.startsWith('FORBIDDEN')) return 403;
  if (msg.startsWith('NOT_FOUND')) return 404;
  if (msg.startsWith('CONFLICT')) return 409;
  if (msg.startsWith('ACTIVATION_REQUIRED') || msg.startsWith('BAD_REQUEST')) return 400;
  return 500;
}
