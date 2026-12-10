import crypto from 'node:crypto';
import type { SessionUser } from '@/lib/domain/types';
import { calculateAssessedMonthlyIncome, calculateCbuaeEligibility } from '@/lib/domain/cbuae-math';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { clampString } from '@/lib/security/guards';
import {
  analyzeBankMailMessage,
  canonicalBankKey,
  isDocRequestForDeclinedOnlyBank,
  resolveDefaultBankEmail,
  summarizeCaseBankConversation,
} from './mail-analyzer';
import type {
  BankAdditionalDocRequest,
  BankLoginApplication,
  BankLoginStatus,
  BankMailMessage,
  CaseHandoffAlert,
  CaseHandoffAlertSnapshot,
  CaseHandoffEventType,
  CaseInformationSheet,
  CaseLoginDocument,
  CaseLoginRecord,
  CorporatePipelineStage,
  OpsHandoffState,
} from './types';

export const CORPORATE_PIPELINE_DESKS = {
  teamManagerUserId: 'USR-03',
  teamManagerName: 'Daniel Xavier',
  teamManagerTitle: 'Team Manager',
  teamManagerEmail: 'daniel@betterwaymortgages.com',
  operationsManagerId: 'USR-04',
  operationsManagerName: 'Elton Frank',
  operationsManagerTitle: 'Operations Manager / Coordinator Desk',
  operationsManagerEmail: 'elton@betterwaymortgages.com',
  owners: [
    { id: 'USR-01', name: 'Warda Kapadia', email: 'warda@betterwaymortgages.com' },
    { id: 'USR-02', name: 'Shabib Siraj', email: 'shabib@betterwaymortgages.com' },
  ],
} as const;

const VALID_CORPORATE_STAGES = new Set<CorporatePipelineStage>([
  'CASE_LOGIN_OPENED',
  'DOCS_UPDATED_TO_OPS',
  'OPS_REVIEWING',
  'DOCS_QUERY_TO_TEAM_MANAGER',
  'READY_FOR_BANK_LOGIN',
  'BANK_LOGIN_EMAILED',
  'BANK_REVERT_DOCS_REQUESTED',
  'BANK_REVERT_REPLIED',
  'BANK_APPROVED_STAGE',
]);

const LEGACY_CORPORATE_STAGE_MAP: Record<string, CorporatePipelineStage> = {
  DOCS_UPDATED_TO_ELTON: 'DOCS_UPDATED_TO_OPS',
  ELTON_REVIEWING: 'OPS_REVIEWING',
  DOCS_QUERY_TO_DANIEL: 'DOCS_QUERY_TO_TEAM_MANAGER',
  BANK_LOGIN_SUBMITTED: 'BANK_LOGIN_EMAILED',
};

const VALID_BANK_LOGIN_STATUSES = new Set<BankLoginStatus>([
  'Emailed to Bank',
  'Bank Revert — Docs Requested',
  'Underwriting',
  'Pre-Approved',
  'Valuation',
  'FOL Issued',
  'Disbursed',
  'Declined',
]);

export const APPROVED_BANK_STATUSES = new Set<BankLoginStatus>([
  'Pre-Approved',
  'Valuation',
  'FOL Issued',
  'Disbursed',
]);

const VALID_OPS_HANDOFF_STATUSES = new Set<OpsHandoffState['status']>([
  'ALERTED_TO_OPS',
  'UNDER_OPS_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED_FOR_BANK_LOGIN',
  'BANK_LOGGED_IN',
  'BANK_REVERT_ACTION_REQUIRED',
]);

const LEGACY_OPS_HANDOFF_STATUS_MAP: Record<string, OpsHandoffState['status']> = {
  ALERTED_TO_ELTON: 'ALERTED_TO_OPS',
  UNDER_ELTON_REVIEW: 'UNDER_OPS_REVIEW',
};

const VALID_OPS_REVIEW_STATUSES = new Set<OpsHandoffState['opsReviewStatus']>([
  'PENDING',
  'IN_REVIEW',
  'NEEDS_DOCS',
  'APPROVED',
]);

function hasUnansweredClarificationOnActiveBank(
  activeBanks: BankLoginApplication[],
  msgs: BankMailMessage[],
): boolean {
  for (const bl of activeBanks) {
    const latestForBank = msgs.find(
      (m) =>
        m.bankLoginId === bl.id ||
        (!m.bankLoginId && canonicalBankKey(m.bankName) === canonicalBankKey(bl.bankName)),
    );
    if (
      latestForBank &&
      latestForBank.direction === 'INBOUND_FROM_BANK' &&
      latestForBank.analysis?.intent === 'CLARIFICATION_QUERY'
    ) {
      return true;
    }
  }
  return false;
}

export function deriveCorporateStageFromBanks(
  record: Pick<CaseLoginRecord, 'bankLogins' | 'bankMailThread' | 'bankAdditionalDocRequests'>,
): CorporatePipelineStage {
  const bankLogins = Array.isArray(record.bankLogins) ? record.bankLogins : [];
  const msgs = Array.isArray(record.bankMailThread) ? record.bankMailThread : [];
  const docReqs = Array.isArray(record.bankAdditionalDocRequests) ? record.bankAdditionalDocRequests : [];

  if (bankLogins.length === 0) return 'READY_FOR_BANK_LOGIN';
  if (bankLogins.some((b) => APPROVED_BANK_STATUSES.has(b.status))) {
    return 'BANK_APPROVED_STAGE';
  }

  const activeBanks = bankLogins.filter((b) => b.status !== 'Declined');
  if (activeBanks.length === 0) {
    return 'BANK_REVERT_DOCS_REQUESTED';
  }
  const activeOpenDocs = docReqs.filter(
    (d) => d.status !== 'SENT_TO_BANK' && !isDocRequestForDeclinedOnlyBank(d, bankLogins),
  );

  if (
    activeBanks.some((b) => b.status === 'Bank Revert — Docs Requested') ||
    activeOpenDocs.length > 0 ||
    hasUnansweredClarificationOnActiveBank(activeBanks, msgs)
  ) {
    return 'BANK_REVERT_DOCS_REQUESTED';
  }

  const hasActiveReply = msgs.some(
    (m) =>
      m.direction === 'OUTBOUND_TO_BANK' &&
      m.analysis?.intent === 'OPS_REPLY_SENT' &&
      (m.bankLoginId
        ? activeBanks.some((b) => b.id === m.bankLoginId)
        : activeBanks.some((b) => canonicalBankKey(b.bankName) === canonicalBankKey(m.bankName))),
  );
  if (activeBanks.some((b) => b.status === 'Underwriting') || hasActiveReply) {
    return 'BANK_REVERT_REPLIED';
  }

  return 'BANK_LOGIN_EMAILED';
}

export function deriveOpsHandoffStatusFromBanks(
  record: Pick<CaseLoginRecord, 'bankLogins' | 'bankMailThread' | 'bankAdditionalDocRequests'>,
): OpsHandoffState['status'] {
  const bankLogins = Array.isArray(record.bankLogins) ? record.bankLogins : [];
  const msgs = Array.isArray(record.bankMailThread) ? record.bankMailThread : [];
  const docReqs = Array.isArray(record.bankAdditionalDocRequests) ? record.bankAdditionalDocRequests : [];

  const activeBanks = bankLogins.filter((b) => b.status !== 'Declined');
  if (bankLogins.length > 0 && activeBanks.length === 0) {
    return 'BANK_REVERT_ACTION_REQUIRED';
  }

  const activeOpenDocs = docReqs.filter(
    (d) => d.status !== 'SENT_TO_BANK' && !isDocRequestForDeclinedOnlyBank(d, bankLogins),
  );

  if (
    activeBanks.some((b) => b.status === 'Bank Revert — Docs Requested') ||
    activeOpenDocs.length > 0 ||
    hasUnansweredClarificationOnActiveBank(activeBanks, msgs)
  ) {
    return 'BANK_REVERT_ACTION_REQUIRED';
  }

  return 'BANK_LOGGED_IN';
}

export function normalizeCorporateStage(
  rawStage: unknown,
  bankLogins: BankLoginApplication[] = [],
  bankAdditionalDocRequests: BankAdditionalDocRequest[] = [],
): CorporatePipelineStage {
  if (typeof rawStage === 'string') {
    const trimmed = rawStage.trim();
    if (VALID_CORPORATE_STAGES.has(trimmed as CorporatePipelineStage)) {
      return trimmed as CorporatePipelineStage;
    }
    if (trimmed in LEGACY_CORPORATE_STAGE_MAP) {
      return LEGACY_CORPORATE_STAGE_MAP[trimmed];
    }
  }
  if (bankLogins.length > 0) {
    return deriveCorporateStageFromBanks({
      bankLogins,
      bankAdditionalDocRequests,
      bankMailThread: [],
    });
  }
  return 'CASE_LOGIN_OPENED';
}

function normalizeBankLoginStatus(rawStatus: unknown): BankLoginStatus {
  if (typeof rawStatus === 'string') {
    const trimmed = rawStatus.trim();
    if (VALID_BANK_LOGIN_STATUSES.has(trimmed as BankLoginStatus)) {
      return trimmed as BankLoginStatus;
    }
    if (trimmed === 'Submitted to Bank') return 'Emailed to Bank';
  }
  return 'Emailed to Bank';
}

/** Operations Manager (Elton Frank), Coordinator / Office Admin team, and Owners may review cases & operate the Bank Mail Login desk. */
export function isOperationsTeamReviewer(user: SessionUser): boolean {
  return (
    user.role === 'OWNER' ||
    user.role === 'OPERATIONS_MANAGER' ||
    user.role === 'OFFICE_ADMIN' ||
    user.id === CORPORATE_PIPELINE_DESKS.operationsManagerId
  );
}

export function isTeamManagerUser(user: SessionUser): boolean {
  return user.role === 'TEAM_MANAGER' || user.id === CORPORATE_PIPELINE_DESKS.teamManagerUserId;
}

export function summarizeDocuments(docs: CaseLoginDocument[] | undefined | null) {
  const safeDocs = Array.isArray(docs) ? docs : [];
  const verified = safeDocs.filter((d) => d && d.status === 'verified').length;
  const uploaded = safeDocs.filter((d) => d && d.status === 'uploaded').length;
  const pending = safeDocs.filter((d) => d && (d.status === 'pending' || d.status === 'rejected')).length;
  const missingMandatoryDocs = safeDocs
    .filter((d) => d && d.mandatory && d.status !== 'verified' && d.status !== 'uploaded')
    .map((d) => d.name);
  const summary = `${verified} verified · ${uploaded} uploaded · ${pending} pending (${safeDocs.length} total)`;
  return { verified, uploaded, pending, total: safeDocs.length, missingMandatoryDocs, summary };
}

export function buildInformationSheet(
  record: CaseLoginRecord,
  overrides?: {
    liabilitiesBreakdown?: string;
    bankingRelationship?: string;
    sourceOfDownPayment?: string;
    specialConditions?: string;
    signedByClient?: boolean;
    informationSheetReady?: boolean;
  },
): CaseInformationSheet {
  const existing = record.informationSheet as (Partial<CaseInformationSheet> & {
    reviewedByElton?: boolean;
    eltonReviewNotes?: string;
  }) | undefined;
  const main = record.mainApplicant;
  const co = record.coBorrower;
  const prop = record.propertyDetails;
  const nowIso = new Date().toISOString();

  const mainEmployment = String(main?.employmentType || 'salaried') as CaseLoginRecord['mainApplicant']['employmentType'];
  const mainResidency = String(main?.residency || 'expat_resident') as CaseLoginRecord['mainApplicant']['residency'];
  const mainMonthlyIncome = Number(main?.monthlyIncomeAed || 0);
  const mainAnnualTurnover = Number(main?.annualTurnover12mAed || 0);
  const mainIndustryMargin = Number(main?.industryMarginPct || 12);
  const mainCompanyShare = Number(main?.companySharePct || 100);
  const mainExistingEmis = Number(main?.existingEmisAed || 0);
  const mainCreditCards = Number(main?.creditCardLimitsAed || 0);
  const mainAge = Number(main?.ageYears || 35);

  const mainAssessed = calculateAssessedMonthlyIncome({
    residency: mainResidency,
    borrowerProfile: mainEmployment,
    selfEmployedMethod: main?.selfEmployedMethod,
    monthlyIncomeAed: mainMonthlyIncome,
    annualCompanyTurnover12mAed: mainAnnualTurnover,
    industryMarginPct: mainIndustryMargin,
    companySharePct: mainCompanyShare,
  });
  const coResidency = co
    ? ((co.residency || 'expat_resident') as CaseLoginRecord['mainApplicant']['residency'])
    : null;
  const coEmployment = co
    ? ((co.employmentType || 'salaried') as CaseLoginRecord['mainApplicant']['employmentType'])
    : null;
  const coAssessed = co
    ? calculateAssessedMonthlyIncome({
        residency: coResidency!,
        borrowerProfile: coEmployment!,
        selfEmployedMethod: co.selfEmployedMethod,
        monthlyIncomeAed: Number(co.monthlyIncomeAed || 0),
        annualCompanyTurnover12mAed: Number(co.annualTurnover12mAed || 0),
        industryMarginPct: Number(co.industryMarginPct || 12),
        companySharePct: Number(co.companySharePct || 100),
      })
    : { assessedMonthlyIncomeAed: 0 };

  const assessedMonthlyIncomeAed = mainAssessed.assessedMonthlyIncomeAed + coAssessed.assessedMonthlyIncomeAed;
  const existingEmisAed = mainExistingEmis + (co ? Number(co.existingEmisAed || 0) : 0);
  const totalCardLimits = mainCreditCards + (co ? Number(co.creditCardLimitsAed || 0) : 0);
  const propValue = Number(prop?.propertyValueAed || 0);
  const reqLoan = Number(prop?.requestedLoanAed || 0);
  const prefBanks = Array.isArray(prop?.preferredBanks) ? prop.preferredBanks : [];

  const mainMaxAge = mainEmployment.includes('self_employed') || mainResidency === 'uae_national' ? 70 : 65;
  const mainRemYears = mainMaxAge - mainAge;
  const coAge = co ? Number(co.ageYears || 35) : mainAge;
  const coMaxAge =
    co && coEmployment && coResidency
      ? coEmployment.includes('self_employed') || coResidency === 'uae_national'
        ? 70
        : 65
      : mainMaxAge;
  const coRemYears = co ? coMaxAge - coAge : mainRemYears;
  const requestedTenure = Math.max(1, Math.min(25, Number(prop?.tenureYears || 25)));
  const minRemainingYears = Math.min(mainRemYears, coRemYears, requestedTenure);
  const syntheticAgeForTenure = mainMaxAge - minRemainingYears;
  const effectiveResidency: CaseLoginRecord['mainApplicant']['residency'] =
    mainResidency === 'non_resident' || coResidency === 'non_resident' ? 'non_resident' : mainResidency;

  const math = calculateCbuaeEligibility({
    propertyPriceAed: propValue,
    monthlyIncomeAed: assessedMonthlyIncomeAed,
    existingEmisAed,
    creditCardLimitsAed: totalCardLimits,
    residency: effectiveResidency,
    borrowerProfile: mainEmployment,
    selfEmployedMethod: main?.selfEmployedMethod,
    ageYears: syntheticAgeForTenure,
    isFirstHome: prop?.isFirstHome !== false,
    isOffPlan: Boolean(prop?.isOffPlan),
    requestedLoanAed: reqLoan > 0 ? reqLoan : undefined,
    interestRatePct: effectiveResidency === 'non_resident' ? 4.99 : 3.99,
  });

  const clientSummary = `${main?.fullName || 'Client'} · ${mainEmployment.replace(/_/g, ' ')} (${mainResidency.replace(/_/g, ' ')}) · ${main?.employerOrCompanyName || 'Employer TBC'} (${main?.designationOrActivity || 'Role TBC'}) · Work Email: ${main?.workEmail || '—'} · Mobile: ${main?.phone || '—'}`;
  const coBorrowerSummary = co
    ? `${co.fullName || 'Co-Borrower'} (${co.relationshipToMain || 'Joint'}) · ${String(co.employmentType || 'salaried').replace(/_/g, ' ')} · ${co.employerOrCompanyName || 'Employer TBC'} · Work Email: ${co.workEmail || '—'} · Income AED ${Number(co.monthlyIncomeAed || 0).toLocaleString()}/mo`
    : 'Single Applicant (No Co-Borrower)';
  const propertySummary = `${prop?.transactionType || 'Resale Purchase (Secondary)'} · ${prop?.propertyType || 'Villa'} in ${prop?.community || 'Dubai'}, ${prop?.emirate || 'Dubai'}${prop?.projectOrBuilding ? ` (${prop.projectOrBuilding})` : ''} · Value AED ${propValue.toLocaleString()} · Loan AED ${reqLoan.toLocaleString()} (${Number(prop?.ltvPct || 0)}% LTV · ${Number(prop?.tenureYears || 25)} yrs)`;

  return {
    caseRefId: record.refId,
    preparedBy: existing?.preparedBy || record.teamManagerName || record.createdByName || 'Team Manager',
    preparedAt: existing?.preparedAt || record.createdAt || nowIso,
    updatedAt: nowIso,
    clientSummary,
    coBorrowerSummary,
    propertySummary,
    cbuaeMetrics: {
      assessedMonthlyIncomeAed: Math.round(assessedMonthlyIncomeAed),
      existingEmisAed: Math.round(existingEmisAed),
      cardMonthly5PctAed: Math.round(totalCardLimits * 0.05),
      stressedRatePct: math.stressRatePct,
      stressedMonthlyEmiAed: Math.round(math.monthlyEmiAtStressAed || math.targetLoanEmiAtStressAed),
      stressedDbrPct: math.stressedDbrPct,
      maxLtvPct: math.maxLtvPct,
      actualLtvPct: math.actualLtvPct,
      eligible: math.eligible,
    },
    liabilitiesBreakdown:
      overrides?.liabilitiesBreakdown !== undefined
        ? clampString(overrides.liabilitiesBreakdown, 600)
        : existing?.liabilitiesBreakdown ??
          `Existing EMIs: AED ${existingEmisAed.toLocaleString()}/mo · Credit Card Limits: AED ${totalCardLimits.toLocaleString()} (5% CBUAE = AED ${Math.round(totalCardLimits * 0.05).toLocaleString()}/mo)`,
    bankingRelationship:
      overrides?.bankingRelationship !== undefined
        ? clampString(overrides.bankingRelationship, 400)
        : existing?.bankingRelationship ?? `Preferred Banks: ${prefBanks.join(', ') || 'Emirates NBD'}`,
    sourceOfDownPayment:
      overrides?.sourceOfDownPayment !== undefined
        ? clampString(overrides.sourceOfDownPayment, 400)
        : existing?.sourceOfDownPayment ?? 'Personal UAE Bank Savings / Verified Liquid Equity',
    targetBanks: [...prefBanks],
    specialConditions:
      overrides?.specialConditions !== undefined
        ? clampString(overrides.specialConditions, 800)
        : existing?.specialConditions ?? '',
    signedByClient:
      overrides?.signedByClient !== undefined ? Boolean(overrides.signedByClient) : Boolean(existing?.signedByClient),
    informationSheetReady:
      overrides?.informationSheetReady !== undefined
        ? Boolean(overrides.informationSheetReady)
        : existing?.informationSheetReady !== false,
    reviewedByOps: Boolean(existing?.reviewedByOps ?? existing?.reviewedByElton),
    reviewedByName: existing?.reviewedByName,
    reviewedAt: existing?.reviewedAt,
    opsReviewNotes: existing?.opsReviewNotes ?? existing?.eltonReviewNotes,
  };
}

export function buildFullCaseAlertSnapshot(record: CaseLoginRecord, latestChange: string): CaseHandoffAlertSnapshot {
  const docStats = summarizeDocuments(record.documents);
  const info = record.informationSheet?.cbuaeMetrics ? record.informationSheet : buildInformationSheet(record);
  return {
    caseRefId: record.refId,
    applicantName: record.mainApplicant?.fullName || 'Client',
    coBorrowerName: record.coBorrower?.fullName ?? null,
    workEmail: record.mainApplicant?.workEmail || '',
    phone: record.mainApplicant?.phone || '',
    community: record.propertyDetails?.community || 'Dubai',
    propertyValueAed: Number(record.propertyDetails?.propertyValueAed || 0),
    requestedLoanAed: Number(record.propertyDetails?.requestedLoanAed || 0),
    ltvPct: Number(record.propertyDetails?.ltvPct || 0),
    stressedDbrPct: Number(info.cbuaeMetrics?.stressedDbrPct || 0),
    preferredBanks: Array.isArray(record.propertyDetails?.preferredBanks) ? [...record.propertyDetails.preferredBanks] : [],
    docsVerifiedCount: docStats.verified,
    docsUploadedCount: docStats.uploaded,
    docsPendingCount: docStats.pending,
    docsTotalCount: docStats.total,
    missingMandatoryDocs: docStats.missingMandatoryDocs,
    informationSheetReady: Boolean(info.informationSheetReady),
    pipelineStage: record.pipelineStage,
    latestChange,
  };
}

export function createHandoffAlert(params: {
  record: CaseLoginRecord;
  eventType: CaseHandoffEventType;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  audience: 'OPS_TEAM' | 'TEAM_MANAGER' | 'OWNERS';
  severity: 'info' | 'warning' | 'success';
  title: string;
  summary: string;
  latestChange: string;
  createdAt?: string;
}): CaseHandoffAlert {
  return {
    id: `alert-${crypto.randomUUID().slice(0, 10)}`,
    caseLoginId: params.record.id,
    caseRefId: params.record.refId,
    eventType: params.eventType,
    fromUserId: params.fromUserId,
    fromUserName: params.fromUserName,
    toUserId: params.toUserId,
    toUserName: params.toUserName,
    audience: params.audience,
    severity: params.severity,
    title: params.title,
    summary: params.summary,
    fullCaseSnapshot: buildFullCaseAlertSnapshot(params.record, params.latestChange),
    readByRecipient: false,
    createdAt: params.createdAt ?? new Date().toISOString(),
  };
}

export function hydrateCorporatePipeline(raw: CaseLoginRecord): CaseLoginRecord {
  const nowIso = raw.updatedAt || raw.createdAt || new Date().toISOString();
  const legacyRaw = raw as CaseLoginRecord & {
    eltonHandoff?: {
      status?: string;
      lastAlertedAt?: string;
      lastAlertedBy?: string;
      alertCount?: number;
      unreadByElton?: boolean;
      latestDocumentSummary?: string;
      missingMandatoryDocs?: string[];
      danielUpdateNote?: string;
      eltonAcknowledgedAt?: string;
      eltonReviewStatus?: string;
      eltonReviewRemarks?: string;
    };
  };

  const documents = Array.isArray(raw.documents) ? raw.documents : [];
  const notes = Array.isArray(raw.notes) ? raw.notes : [];
  const stageHistory = Array.isArray(raw.stageHistory) ? raw.stageHistory : [];
  const propertyDetails: CaseLoginRecord['propertyDetails'] = {
    emirate: raw.propertyDetails?.emirate || 'Dubai',
    community: raw.propertyDetails?.community || 'Dubai',
    projectOrBuilding: raw.propertyDetails?.projectOrBuilding || '',
    propertyType: raw.propertyDetails?.propertyType || 'Villa',
    transactionType: raw.propertyDetails?.transactionType || 'Resale Purchase (Secondary)',
    isFirstHome: raw.propertyDetails?.isFirstHome !== false,
    isOffPlan: Boolean(raw.propertyDetails?.isOffPlan),
    propertyValueAed: Number(raw.propertyDetails?.propertyValueAed || 0),
    requestedLoanAed: Number(raw.propertyDetails?.requestedLoanAed || 0),
    ltvPct: Number(raw.propertyDetails?.ltvPct || 0),
    tenureYears: Number(raw.propertyDetails?.tenureYears || 25),
    preferredBanks: Array.isArray(raw.propertyDetails?.preferredBanks) ? raw.propertyDetails.preferredBanks : [],
  };

  const clientPortal: CaseLoginRecord['clientPortal'] = {
    refId: raw.clientPortal?.refId || raw.refId,
    activated: Boolean(raw.clientPortal?.activated),
    activatedAt: raw.clientPortal?.activatedAt,
    tempPasswordHash: raw.clientPortal?.tempPasswordHash || '',
    tempPasswordIssuedOnce: raw.clientPortal?.tempPasswordIssuedOnce,
    passwordHash: raw.clientPortal?.passwordHash,
    lastLoginAt: raw.clientPortal?.lastLoginAt,
  };

  const normalizedBase: CaseLoginRecord = {
    ...raw,
    documents,
    notes,
    stageHistory,
    propertyDetails,
    clientPortal,
  };

  // Migrate legacy informationSheet fields (reviewedByElton / eltonReviewNotes) and ensure cbuaeMetrics is always present
  const rawInfo = raw.informationSheet as (Partial<CaseInformationSheet> & {
    reviewedByElton?: boolean;
    eltonReviewNotes?: string;
  }) | undefined;
  const computedInfo = buildInformationSheet(normalizedBase);
  const info: CaseInformationSheet = rawInfo
    ? {
        ...computedInfo,
        ...rawInfo,
        caseRefId: rawInfo.caseRefId || raw.refId,
        cbuaeMetrics: rawInfo.cbuaeMetrics ?? computedInfo.cbuaeMetrics,
        targetBanks: Array.isArray(rawInfo.targetBanks) ? rawInfo.targetBanks : computedInfo.targetBanks,
        reviewedByOps: Boolean(rawInfo.reviewedByOps ?? rawInfo.reviewedByElton),
        opsReviewNotes: rawInfo.opsReviewNotes ?? rawInfo.eltonReviewNotes,
      }
    : computedInfo;

  const docStats = summarizeDocuments(documents);

  const bankLogins: BankLoginApplication[] = (Array.isArray(raw.bankLogins) ? raw.bankLogins : [])
    .filter((bl): bl is BankLoginApplication => Boolean(bl && typeof bl === 'object'))
    .map((bl, idx) => {
      const bankName = String(bl.bankName || propertyDetails.preferredBanks[0] || 'Emirates NBD').trim();
      return {
        ...bl,
        id: bl.id || `bl-legacy-${idx + 1}`,
        caseRefId: bl.caseRefId || raw.refId,
        bankName,
        bankEmail: String(bl.bankEmail || '').trim() || resolveDefaultBankEmail(bankName),
        productType: String(bl.productType || 'Standard UAE Mortgage'),
        ratePct: Number.isFinite(Number(bl.ratePct)) ? Number(bl.ratePct) : 3.99,
        loanAmountAed: Number.isFinite(Number(bl.loanAmountAed))
          ? Number(bl.loanAmountAed)
          : propertyDetails.requestedLoanAed,
        informationSheetAttached: bl.informationSheetAttached !== false,
        documentsSnapshotCount: Number.isFinite(Number(bl.documentsSnapshotCount))
          ? Number(bl.documentsSnapshotCount)
          : docStats.verified + docStats.uploaded,
        appliedByUserId: bl.appliedByUserId || CORPORATE_PIPELINE_DESKS.operationsManagerId,
        appliedByName: bl.appliedByName || CORPORATE_PIPELINE_DESKS.operationsManagerName,
        appliedAt: typeof bl.appliedAt === 'string' && bl.appliedAt.trim() ? bl.appliedAt : nowIso,
        status: normalizeBankLoginStatus(bl.status),
      };
    });

  const bankMailThread: BankMailMessage[] = (Array.isArray(raw.bankMailThread) ? raw.bankMailThread : [])
    .filter((m): m is BankMailMessage => Boolean(m && typeof m === 'object'))
    .map((m, idx) => {
      const bankName = String(m.bankName || bankLogins[0]?.bankName || 'Partner Bank');
      const direction: BankMailMessage['direction'] =
        m.direction === 'INBOUND_FROM_BANK' ? 'INBOUND_FROM_BANK' : 'OUTBOUND_TO_BANK';
      const attachments = Array.isArray(m.attachments) ? m.attachments : [];
      const ccEmails = Array.isArray(m.ccEmails) ? m.ccEmails : [];
      const subject = String(m.subject || `[${raw.refId}] Bank Correspondence — ${bankName}`);
      const body = String(m.body || '');
      const analysis =
        m.analysis && typeof m.analysis === 'object' && m.analysis.intent
          ? {
              ...m.analysis,
              requestedDocuments: Array.isArray(m.analysis.requestedDocuments) ? m.analysis.requestedDocuments : [],
              actionItems: Array.isArray(m.analysis.actionItems) ? m.analysis.actionItems : [],
            }
          : analyzeBankMailMessage({
              direction,
              bankName,
              caseRefId: raw.refId,
              clientName: raw.mainApplicant?.fullName || 'Client',
              subject,
              body,
              loanAmountAed: propertyDetails.requestedLoanAed,
              attachmentsCount: attachments.length,
              isInitialSubmission: direction === 'OUTBOUND_TO_BANK' && idx === 0,
            });
      return {
        ...m,
        id: m.id || `mail-legacy-${idx + 1}`,
        caseLoginId: m.caseLoginId || raw.id,
        caseRefId: m.caseRefId || raw.refId,
        bankName,
        direction,
        fromName: m.fromName || (direction === 'INBOUND_FROM_BANK' ? `${bankName} Underwriting` : CORPORATE_PIPELINE_DESKS.operationsManagerName),
        fromEmail: m.fromEmail || (direction === 'INBOUND_FROM_BANK' ? resolveDefaultBankEmail(bankName) : CORPORATE_PIPELINE_DESKS.operationsManagerEmail),
        toEmail: m.toEmail || (direction === 'INBOUND_FROM_BANK' ? CORPORATE_PIPELINE_DESKS.operationsManagerEmail : resolveDefaultBankEmail(bankName)),
        ccEmails,
        subject,
        body,
        attachments,
        deliveryMode: m.deliveryMode || 'PLATFORM_MAILBOX',
        sentAt: typeof m.sentAt === 'string' && m.sentAt.trim() ? m.sentAt : nowIso,
        analysis,
      };
    });

  const bankAdditionalDocRequests: BankAdditionalDocRequest[] = (
    Array.isArray(raw.bankAdditionalDocRequests) ? raw.bankAdditionalDocRequests : []
  )
    .filter((d): d is BankAdditionalDocRequest => Boolean(d && typeof d === 'object'))
    .map((d, idx) => ({
      ...d,
      id: d.id || `req-legacy-${idx + 1}`,
      bankName: d.bankName || bankLogins[0]?.bankName || 'Partner Bank',
      mailMessageId: d.mailMessageId || '',
      docName: d.docName || 'Additional Underwriting Document',
      requestedAt: typeof d.requestedAt === 'string' && d.requestedAt.trim() ? d.requestedAt : nowIso,
      status:
        d.status === 'UPLOADED_BY_TM' || d.status === 'SENT_TO_BANK' || d.status === 'PENDING'
          ? d.status
          : 'PENDING',
    }));

  // Migrate legacy eltonHandoff (commit df4431d) into opsHandoff cleanly
  const rawOps = raw.opsHandoff;
  const legacyElton = legacyRaw.eltonHandoff;
  const rawOpsStatus = rawOps?.status ?? legacyElton?.status;
  const normalizedOpsStatus: OpsHandoffState['status'] =
    rawOpsStatus && VALID_OPS_HANDOFF_STATUSES.has(rawOpsStatus as OpsHandoffState['status'])
      ? (rawOpsStatus as OpsHandoffState['status'])
      : rawOpsStatus && rawOpsStatus in LEGACY_OPS_HANDOFF_STATUS_MAP
        ? LEGACY_OPS_HANDOFF_STATUS_MAP[rawOpsStatus]
        : bankLogins.length > 0
          ? 'BANK_LOGGED_IN'
          : 'ALERTED_TO_OPS';

  const rawReviewStatus = rawOps?.opsReviewStatus ?? legacyElton?.eltonReviewStatus;
  const normalizedReviewStatus: OpsHandoffState['opsReviewStatus'] =
    rawReviewStatus && VALID_OPS_REVIEW_STATUSES.has(rawReviewStatus as OpsHandoffState['opsReviewStatus'])
      ? (rawReviewStatus as OpsHandoffState['opsReviewStatus'])
      : bankLogins.length > 0
        ? 'APPROVED'
        : 'PENDING';

  const opsHandoff: OpsHandoffState = {
    status: normalizedOpsStatus,
    lastAlertedAt: rawOps?.lastAlertedAt ?? legacyElton?.lastAlertedAt ?? nowIso,
    lastAlertedBy: rawOps?.lastAlertedBy ?? legacyElton?.lastAlertedBy ?? raw.createdByName,
    alertCount: Number.isFinite(Number(rawOps?.alertCount ?? legacyElton?.alertCount))
      ? Number(rawOps?.alertCount ?? legacyElton?.alertCount)
      : 1,
    unreadByOps:
      rawOps?.unreadByOps !== undefined
        ? Boolean(rawOps.unreadByOps)
        : legacyElton?.unreadByElton !== undefined
          ? Boolean(legacyElton.unreadByElton)
          : bankLogins.length === 0,
    latestDocumentSummary:
      rawOps?.latestDocumentSummary ?? legacyElton?.latestDocumentSummary ?? docStats.summary,
    missingMandatoryDocs: Array.isArray(rawOps?.missingMandatoryDocs)
      ? rawOps.missingMandatoryDocs
      : Array.isArray(legacyElton?.missingMandatoryDocs)
        ? legacyElton.missingMandatoryDocs
        : docStats.missingMandatoryDocs,
    teamManagerUpdateNote: rawOps?.teamManagerUpdateNote ?? legacyElton?.danielUpdateNote,
    opsAcknowledgedAt: rawOps?.opsAcknowledgedAt ?? legacyElton?.eltonAcknowledgedAt,
    opsReviewStatus: normalizedReviewStatus,
    opsReviewRemarks: rawOps?.opsReviewRemarks ?? legacyElton?.eltonReviewRemarks,
  };

  const corporateStage = normalizeCorporateStage(raw.corporateStage, bankLogins, bankAdditionalDocRequests);

  const hydrated: CaseLoginRecord = {
    ...normalizedBase,
    teamManagerUserId: raw.teamManagerUserId || raw.createdByUserId,
    teamManagerName: raw.teamManagerName || raw.createdByName,
    operationsManagerId: raw.operationsManagerId || CORPORATE_PIPELINE_DESKS.operationsManagerId,
    operationsManagerName: raw.operationsManagerName || CORPORATE_PIPELINE_DESKS.operationsManagerName,
    corporateStage,
    informationSheet: info,
    opsHandoff,
    bankLogins,
    bankMailThread,
    bankAdditionalDocRequests,
    handoffAlerts: [],
  };

  const fallbackSnapshot = buildFullCaseAlertSnapshot(hydrated, 'Case synchronized');
  hydrated.handoffAlerts = (Array.isArray(raw.handoffAlerts) ? raw.handoffAlerts : [])
    .filter((a): a is CaseHandoffAlert => Boolean(a && typeof a === 'object'))
    .map((a, idx) => ({
      ...a,
      id: a.id || `alert-legacy-${idx + 1}`,
      caseLoginId: a.caseLoginId || raw.id,
      caseRefId: a.caseRefId || raw.refId,
      audience:
        a.audience === 'OWNERS' || a.audience === 'TEAM_MANAGER' || a.audience === 'OPS_TEAM'
          ? a.audience
          : a.toUserId === 'USR-01' || a.toUserId === 'USR-02' || a.toUserId === 'OWNERS'
            ? 'OWNERS'
            : a.toUserId === hydrated.teamManagerUserId
              ? 'TEAM_MANAGER'
              : 'OPS_TEAM',
      severity: a.severity === 'warning' || a.severity === 'success' || a.severity === 'info' ? a.severity : 'info',
      title: a.title || `Case Update — ${raw.refId}`,
      summary: a.summary || '',
      fullCaseSnapshot: a.fullCaseSnapshot ? { ...fallbackSnapshot, ...a.fullCaseSnapshot } : fallbackSnapshot,
      readByRecipient: Boolean(a.readByRecipient),
      createdAt: typeof a.createdAt === 'string' && a.createdAt.trim() ? a.createdAt : nowIso,
    }));

  hydrated.bankConversationIntel = summarizeCaseBankConversation(hydrated);
  return hydrated;
}

export async function pushSupabaseNotificationBestEffort(params: {
  recipientUserId: string;
  severity: 'info' | 'warning' | 'success';
  title: string;
  body: string;
  href: string;
}): Promise<void> {
  // Always attempt native mobile Expo Push delivery for registered staff/owner phones
  try {
    const { dispatchExpoPushToUsers } = await import('@/lib/notifications/push-dispatch');
    const isApprovalHref =
      params.href.startsWith('/os/approvals') ||
      params.href.startsWith('/os/corner?tab=approvals') ||
      params.href.startsWith('/os/command-center?tab=approvals');
    await dispatchExpoPushToUsers([params.recipientUserId], {
      title: params.title,
      body: params.body,
      channelId: params.severity === 'warning' ? 'urgent-alerts' : 'case-handoffs',
      categoryId: 'bw_case_action',
      url: isApprovalHref ? '/approvals' : '/notifications',
      severity: params.severity === 'warning' ? 'warning' : 'info',
    });
  } catch {
    /* push best-effort */
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return;
  }
  try {
    const db = await getSupabaseAdmin();
    const dbSeverity = params.severity === 'warning' ? 'warning' : 'info';
    await db.from('notifications').insert({
      recipient_user_id: params.recipientUserId,
      severity: dbSeverity,
      title: params.title,
      body: params.body,
      href: params.href,
      is_read: false,
    });
  } catch {
    /* offline-safe */
  }
}

export async function notifyBothOwnersBestEffort(params: {
  severity: 'info' | 'warning' | 'success';
  title: string;
  body: string;
  href: string;
}): Promise<void> {
  await Promise.all(
    CORPORATE_PIPELINE_DESKS.owners.map((owner) =>
      pushSupabaseNotificationBestEffort({
        recipientUserId: owner.id,
        severity: params.severity,
        title: params.title,
        body: params.body,
        href: params.href,
      }),
    ),
  );
}
