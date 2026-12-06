import type { SessionUser } from '@/lib/domain/types';
import { ingestDailyEnquiry } from '@/lib/pipeline/service';
import { storeWebsiteFormSubmission } from '@/lib/cms/website-forms';
import { clampString, parseFiniteNumber } from '@/lib/security/guards';
import { CORPORATE_PIPELINE_DESKS } from './corporate-helpers';
import { activateClientPortalAccount, createCaseLogin } from './store';
import type {
  ApplicantProfile,
  CaseLoginPropertyDetails,
  CaseLoginRecord,
  ClientSafeCaseLogin,
  CoBorrowerProfile,
  OnlineApplicationConsent,
} from './types';

/** Website applications open on the Team Manager desk, so the Team Manager, Operations and the owners see them at once. */
export const WEBSITE_APPLICATION_ACTOR: SessionUser = {
  id: CORPORATE_PIPELINE_DESKS.teamManagerUserId,
  empCode: 'WEB',
  slug: 'website-applications',
  name: 'Betterway Advisory Desk',
  nameAr: 'مكتب بيترواي الاستشاري',
  email: 'hello@betterwaymortgages.com',
  phone: '',
  role: 'TEAM_MANAGER',
  tier: 'SYSTEM',
  designation: 'Website Applications',
  department: 'Advisory',
  avatarUrl: null,
  portraitUrl: null,
  initials: 'BW',
  isOwner: false,
  executiveAppTitle: null,
  privacyLaneTitle: null,
};

const TRANSACTION_TYPES: ReadonlyArray<CaseLoginPropertyDetails['transactionType']> = [
  'Resale Purchase (Secondary)',
  'Handover Payment (SOA)',
  'Equity Refinance',
  'Buy-Out (Refinance)',
  'Buy-Out + Equity',
  'Off-Plan Finance',
  'Non-Resident Purchase',
];
const PROPERTY_TYPES: ReadonlyArray<CaseLoginPropertyDetails['propertyType']> = ['Apartment', 'Villa', 'Townhouse', 'Commercial', 'Land'];
const RELATIONSHIPS: ReadonlyArray<CoBorrowerProfile['relationshipToMain']> = ['Spouse', 'Business Partner', 'Parent', 'Sibling', 'Child', 'Co-Investor'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+\d][\d\s\-()]{6,26}$/;

export interface WebsiteApplicationInput {
  applicant?: Record<string, unknown>;
  coBorrower?: Record<string, unknown> | null;
  property?: Record<string, unknown>;
  consent?: Record<string, unknown>;
  password?: unknown;
  partnerRef?: unknown;
  sourcePage?: unknown;
  locale?: unknown;
  eventId?: unknown;
}

export interface WebsiteApplicationMeta {
  ip?: string;
  userAgent?: string;
}

function str(v: unknown, max: number): string {
  return clampString(typeof v === 'string' || typeof v === 'number' ? String(v) : '', max);
}

function applicantFrom(raw: Record<string, unknown> | undefined, label: string): Partial<ApplicantProfile> {
  const r = raw ?? {};
  const email = str(r.email ?? r.workEmail, 160).toLowerCase();
  const phone = str(r.phone, 40);
  const fullName = str(r.fullName, 140);
  if (fullName.length < 2) throw new Error(`BAD_REQUEST: ${label} full name is required.`);
  if (!EMAIL_RE.test(email)) throw new Error(`BAD_REQUEST: ${label} needs a valid email address.`);
  if (!PHONE_RE.test(phone)) throw new Error(`BAD_REQUEST: ${label} needs a valid phone number.`);
  return {
    fullName,
    workEmail: email,
    personalEmail: email,
    phone,
    nationality: str(r.nationality, 80),
    ageYears: parseFiniteNumber(r.ageYears, { fallback: 35, min: 21, max: 75 }),
    residency: (['uae_national', 'expat_resident', 'non_resident'].includes(String(r.residency)) ? r.residency : 'expat_resident') as ApplicantProfile['residency'],
    employmentType: (['salaried', 'self_employed_full', 'self_employed_low_doc', 'non_resident'].includes(String(r.employmentType))
      ? r.employmentType
      : 'salaried') as ApplicantProfile['employmentType'],
    employerOrCompanyName: str(r.employerOrCompanyName, 160),
    designationOrActivity: str(r.designationOrActivity, 140),
    monthlyIncomeAed: parseFiniteNumber(r.monthlyIncomeAed, { fallback: 0, min: 0, max: 50_000_000 }),
    existingEmisAed: parseFiniteNumber(r.existingEmisAed, { fallback: 0, min: 0, max: 10_000_000 }),
    creditCardLimitsAed: parseFiniteNumber(r.creditCardLimitsAed, { fallback: 0, min: 0, max: 50_000_000 }),
    lengthOfServiceOrBusinessYears: parseFiniteNumber(r.lengthOfServiceOrBusinessYears, { fallback: 2, min: 0, max: 60 }),
  };
}

/** Validates a public website application into the exact shapes the Case Login store accepts. Throws BAD_REQUEST on bad input. */
export function parseWebsiteApplication(input: WebsiteApplicationInput, meta: WebsiteApplicationMeta = {}) {
  const consent = input.consent ?? {};
  if (consent.creditCheck !== true || consent.shareWithBanks !== true || consent.privacyNotice !== true) {
    throw new Error('BAD_REQUEST: All three consents are required to submit an application.');
  }
  const password = typeof input.password === 'string' ? input.password : '';
  if (password.length < 8 || password.length > 128) {
    throw new Error('BAD_REQUEST: Choose a portal password of at least 8 characters.');
  }

  const mainApplicant = applicantFrom(input.applicant, 'Main applicant');
  if (!mainApplicant.monthlyIncomeAed) throw new Error('BAD_REQUEST: Monthly income is required.');

  let coBorrower: Partial<CoBorrowerProfile> | null = null;
  if (input.coBorrower && typeof input.coBorrower === 'object' && str(input.coBorrower.fullName, 140)) {
    const rel = String(input.coBorrower.relationshipToMain);
    coBorrower = {
      ...applicantFrom(input.coBorrower, 'Co-borrower'),
      relationshipToMain: (RELATIONSHIPS.includes(rel as CoBorrowerProfile['relationshipToMain']) ? rel : 'Spouse') as CoBorrowerProfile['relationshipToMain'],
    };
  }

  const p = input.property ?? {};
  const propertyValueAed = parseFiniteNumber(p.propertyValueAed, { fallback: 0, min: 100_000, max: 500_000_000 });
  if (!propertyValueAed) throw new Error('BAD_REQUEST: Property value is required.');
  const requestedLoanAed = parseFiniteNumber(p.requestedLoanAed, { fallback: Math.round(propertyValueAed * 0.8), min: 0, max: propertyValueAed });
  const transactionType = TRANSACTION_TYPES.includes(p.transactionType as CaseLoginPropertyDetails['transactionType'])
    ? (p.transactionType as CaseLoginPropertyDetails['transactionType'])
    : 'Resale Purchase (Secondary)';
  const propertyType = PROPERTY_TYPES.includes(p.propertyType as CaseLoginPropertyDetails['propertyType'])
    ? (p.propertyType as CaseLoginPropertyDetails['propertyType'])
    : 'Apartment';
  const propertyDetails: CaseLoginPropertyDetails = {
    emirate: str(p.emirate, 60) || 'Dubai',
    community: str(p.community, 120) || 'To be confirmed',
    projectOrBuilding: str(p.projectOrBuilding, 140),
    propertyType,
    transactionType,
    isFirstHome: p.isFirstHome !== false,
    isOffPlan: p.isOffPlan === true || transactionType === 'Off-Plan Finance' || transactionType === 'Handover Payment (SOA)',
    propertyValueAed,
    requestedLoanAed,
    ltvPct: Math.round((requestedLoanAed / propertyValueAed) * 100),
    tenureYears: parseFiniteNumber(p.tenureYears, { fallback: 25, min: 1, max: 25 }),
    preferredBanks: [],
  };

  const onlineConsent: OnlineApplicationConsent = {
    creditCheck: true,
    shareWithBanks: true,
    privacyNotice: true,
    acceptedAt: new Date().toISOString(),
    ip: meta.ip ? clampString(meta.ip, 64) : undefined,
    userAgent: meta.userAgent ? clampString(meta.userAgent, 240) : undefined,
    sourcePage: str(input.sourcePage, 160) || '/apply',
  };

  return {
    mainApplicant,
    coBorrower,
    propertyDetails,
    onlineConsent,
    password,
    partnerRef: str(input.partnerRef, 20).toUpperCase().replace(/[^A-Z0-9-]/g, ''),
    locale: str(input.locale, 12) || 'en',
    eventId: str(input.eventId, 64),
  };
}

/**
 * Turns a website application into a CRM lead and a Case Login on the Team Manager desk, then activates the client's
 * portal with the password they chose, so they can upload documents straight away.
 */
export async function submitWebsiteApplication(
  input: WebsiteApplicationInput,
  meta: WebsiteApplicationMeta = {},
): Promise<{ record: CaseLoginRecord; clientView: ClientSafeCaseLogin }> {
  const app = parseWebsiteApplication(input, meta);
  const main = app.mainApplicant;

  // CRM lead first, so marketing attribution and the lead ledger stay complete. Best effort: the case must still open.
  let leadId: string | undefined;
  try {
    const lead = await ingestDailyEnquiry({
      contactName: main.fullName!,
      contactPhone: main.phone!,
      contactEmail: main.workEmail,
      residency: main.residency === 'uae_national' ? 'UAE National' : main.residency === 'non_resident' ? 'Non-resident' : 'Expat resident',
      goal: app.propertyDetails.transactionType,
      propertyPriceAed: app.propertyDetails.propertyValueAed,
      downPaymentPct: 100 - app.propertyDetails.ltvPct,
      monthlyIncomeAed: main.monthlyIncomeAed,
      community: app.propertyDetails.community,
      sourceChannel: app.partnerRef ? 'Partner Hub' : 'Website Application',
      sourcePage: app.onlineConsent.sourcePage,
      notes: `Online application submitted with credit-check, bank-sharing and privacy consent.${app.partnerRef ? ` [Partner Ref: ${app.partnerRef}]` : ''}`,
      dedupeWindowMinutes: 0,
    });
    leadId = lead.id;
  } catch {
    leadId = undefined;
  }

  // Time and IP stay in record.onlineConsent for audit; the note is also shown to the client, so it stays plain.
  const consentLine = 'Consents recorded: AECB credit check, sharing with partner banks, privacy notice.';
  const { record, clientPortalProvisioned } = await createCaseLogin(WEBSITE_APPLICATION_ACTOR, {
    sourceLeadId: leadId,
    leadChannel: app.partnerRef ? 'Partner Referral (Online)' : 'Website Application',
    partnerRef: app.partnerRef || undefined,
    onlineConsent: app.onlineConsent,
    pipelineStage: '02_ELIGIBILITY',
    propertyDetails: app.propertyDetails,
    mainApplicant: main as ApplicantProfile,
    hasCoBorrower: Boolean(app.coBorrower),
    coBorrower: app.coBorrower as CoBorrowerProfile | null,
    initialNote: `Thank you, ${main.fullName!.split(/\s+/)[0]}. Your application is in. ${consentLine} Upload your documents below; your advisor will call you within one working day.`,
    teamManagerUpdateNote: `New online application${app.partnerRef ? ` referred by partner ${app.partnerRef}` : ''}. Assign an advisor and review eligibility.`,
  });

  await storeWebsiteFormSubmission({
    leadId,
    referenceCode: record.refId,
    formId: 'online-application',
    source: 'betterway-web',
    sourcePage: app.onlineConsent.sourcePage ?? '/apply',
    contactName: main.fullName!,
    contactPhone: main.phone!,
    contactEmail: main.workEmail,
    goal: app.propertyDetails.transactionType,
    community: app.propertyDetails.community,
    propertyPriceAed: app.propertyDetails.propertyValueAed,
    monthlyIncomeAed: main.monthlyIncomeAed,
    downPaymentPct: 100 - app.propertyDetails.ltvPct,
    partnerRef: app.partnerRef || undefined,
    locale: app.locale,
    consent: true,
    receivedAt: app.onlineConsent.acceptedAt,
    eventId: app.eventId || undefined,
  }).catch(() => null);

  return activateClientPortalAccount({
    refId: record.refId,
    tempPassword: clientPortalProvisioned.tempPassword,
    newPassword: app.password,
  });
}
