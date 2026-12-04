import crypto from 'node:crypto';
import type { SessionUser } from '@/lib/domain/types';
import { calculateAssessedMonthlyIncome, calculateCbuaeEligibility } from '@/lib/domain/cbuae-math';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { clampString } from '@/lib/security/guards';
import { summarizeCaseBankConversation } from './mail-analyzer';
import type {
  CaseHandoffAlert,
  CaseHandoffAlertSnapshot,
  CaseHandoffEventType,
  CaseInformationSheet,
  CaseLoginDocument,
  CaseLoginRecord,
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

export function summarizeDocuments(docs: CaseLoginDocument[]) {
  const verified = docs.filter((d) => d.status === 'verified').length;
  const uploaded = docs.filter((d) => d.status === 'uploaded').length;
  const pending = docs.filter((d) => d.status === 'pending' || d.status === 'rejected').length;
  const missingMandatoryDocs = docs
    .filter((d) => d.mandatory && d.status !== 'verified' && d.status !== 'uploaded')
    .map((d) => d.name);
  const summary = `${verified} verified · ${uploaded} uploaded · ${pending} pending (${docs.length} total)`;
  return { verified, uploaded, pending, total: docs.length, missingMandatoryDocs, summary };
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
  const existing = record.informationSheet;
  const main = record.mainApplicant;
  const co = record.coBorrower;
  const prop = record.propertyDetails;
  const nowIso = new Date().toISOString();

  const mainAssessed = calculateAssessedMonthlyIncome({
    residency: main.residency,
    borrowerProfile: main.employmentType,
    monthlyIncomeAed: main.monthlyIncomeAed,
    annualCompanyTurnover12mAed: main.annualTurnover12mAed,
    industryMarginPct: main.industryMarginPct,
    companySharePct: main.companySharePct,
  });
  const coAssessed = co
    ? calculateAssessedMonthlyIncome({
        residency: co.residency,
        borrowerProfile: co.employmentType,
        monthlyIncomeAed: co.monthlyIncomeAed,
        annualCompanyTurnover12mAed: co.annualTurnover12mAed,
        industryMarginPct: co.industryMarginPct,
        companySharePct: co.companySharePct,
      })
    : { assessedMonthlyIncomeAed: 0 };

  const assessedMonthlyIncomeAed = mainAssessed.assessedMonthlyIncomeAed + coAssessed.assessedMonthlyIncomeAed;
  const existingEmisAed = main.existingEmisAed + (co ? co.existingEmisAed : 0);
  const totalCardLimits = main.creditCardLimitsAed + (co ? co.creditCardLimitsAed : 0);

  const math = calculateCbuaeEligibility({
    propertyPriceAed: prop.propertyValueAed,
    monthlyIncomeAed: assessedMonthlyIncomeAed,
    existingEmisAed,
    creditCardLimitsAed: totalCardLimits,
    residency: main.residency,
    borrowerProfile: main.employmentType,
    ageYears: co ? Math.max(main.ageYears, co.ageYears) : main.ageYears,
    isFirstHome: prop.isFirstHome,
    isOffPlan: prop.isOffPlan,
    requestedLoanAed: prop.requestedLoanAed,
    interestRatePct: main.residency === 'non_resident' ? 4.99 : 3.99,
  });

  const clientSummary = `${main.fullName} · ${main.employmentType.replace(/_/g, ' ')} (${main.residency.replace(/_/g, ' ')}) · ${main.employerOrCompanyName || 'Employer TBC'} (${main.designationOrActivity || 'Role TBC'}) · Work Email: ${main.workEmail} · Mobile: ${main.phone}`;
  const coBorrowerSummary = co
    ? `${co.fullName} (${co.relationshipToMain}) · ${co.employmentType.replace(/_/g, ' ')} · ${co.employerOrCompanyName || 'Employer TBC'} · Work Email: ${co.workEmail} · Income AED ${co.monthlyIncomeAed.toLocaleString()}/mo`
    : 'Single Applicant (No Co-Borrower)';
  const propertySummary = `${prop.transactionType} · ${prop.propertyType} in ${prop.community}, ${prop.emirate}${prop.projectOrBuilding ? ` (${prop.projectOrBuilding})` : ''} · Value AED ${prop.propertyValueAed.toLocaleString()} · Loan AED ${prop.requestedLoanAed.toLocaleString()} (${prop.ltvPct}% LTV · ${prop.tenureYears} yrs)`;

  return {
    caseRefId: record.refId,
    preparedBy: existing?.preparedBy || record.teamManagerName || record.createdByName,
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
      stressedMonthlyEmiAed: Math.round(math.targetLoanEmiAtStressAed || math.monthlyEmiAtStressAed),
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
        : existing?.bankingRelationship ?? `Preferred Banks: ${(prop.preferredBanks ?? []).join(', ') || 'Emirates NBD'}`,
    sourceOfDownPayment:
      overrides?.sourceOfDownPayment !== undefined
        ? clampString(overrides.sourceOfDownPayment, 400)
        : existing?.sourceOfDownPayment ?? 'Personal UAE Bank Savings / Verified Liquid Equity',
    targetBanks: [...(prop.preferredBanks ?? [])],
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
    reviewedByOps: Boolean(existing?.reviewedByOps),
    reviewedByName: existing?.reviewedByName,
    reviewedAt: existing?.reviewedAt,
    opsReviewNotes: existing?.opsReviewNotes,
  };
}

export function buildFullCaseAlertSnapshot(record: CaseLoginRecord, latestChange: string): CaseHandoffAlertSnapshot {
  const docStats = summarizeDocuments(record.documents);
  const info = record.informationSheet ?? buildInformationSheet(record);
  return {
    caseRefId: record.refId,
    applicantName: record.mainApplicant.fullName,
    coBorrowerName: record.coBorrower?.fullName ?? null,
    workEmail: record.mainApplicant.workEmail,
    phone: record.mainApplicant.phone,
    community: record.propertyDetails.community,
    propertyValueAed: record.propertyDetails.propertyValueAed,
    requestedLoanAed: record.propertyDetails.requestedLoanAed,
    ltvPct: record.propertyDetails.ltvPct,
    stressedDbrPct: info.cbuaeMetrics.stressedDbrPct,
    preferredBanks: [...(record.propertyDetails.preferredBanks ?? [])],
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
  const info = raw.informationSheet ?? buildInformationSheet(raw);
  const docStats = summarizeDocuments(raw.documents);
  const bankLogins = raw.bankLogins ?? [];
  const bankMailThread = raw.bankMailThread ?? [];
  const bankAdditionalDocRequests = raw.bankAdditionalDocRequests ?? [];

  const opsHandoff: OpsHandoffState = raw.opsHandoff ?? {
    status: bankLogins.length > 0 ? 'BANK_LOGGED_IN' : 'ALERTED_TO_OPS',
    lastAlertedAt: raw.updatedAt || raw.createdAt,
    lastAlertedBy: raw.createdByName,
    alertCount: 1,
    unreadByOps: bankLogins.length === 0,
    latestDocumentSummary: docStats.summary,
    missingMandatoryDocs: docStats.missingMandatoryDocs,
    opsReviewStatus: bankLogins.length > 0 ? 'APPROVED' : 'PENDING',
  };

  const corporateStage =
    raw.corporateStage ??
    (bankLogins.length > 0
      ? bankAdditionalDocRequests.some((d) => d.status !== 'SENT_TO_BANK')
        ? 'BANK_REVERT_DOCS_REQUESTED'
        : 'BANK_LOGIN_EMAILED'
      : 'CASE_LOGIN_OPENED');

  const hydrated: CaseLoginRecord = {
    ...raw,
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
    handoffAlerts: raw.handoffAlerts ?? [],
  };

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
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return;
  }
  try {
    const db = await getSupabaseAdmin();
    await db.from('notifications').insert({
      recipient_user_id: params.recipientUserId,
      severity: params.severity,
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
