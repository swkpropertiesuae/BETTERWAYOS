import type { SessionUser, StageCode } from '@/lib/domain/types';
import { buildDualApplicantChecklist } from '@/lib/domain/workflow';
import type { CaseLoginRecord, CaseLoginDocument } from '@/lib/case-logins/types';
import {
  CORPORATE_PIPELINE_DESKS,
  createHandoffAlert,
  hydrateCorporatePipeline,
} from '@/lib/case-logins/corporate-helpers';
import {
  analyzeBankMailMessage,
  formatBankMailSubject,
  summarizeCaseBankConversation,
} from '@/lib/case-logins/mail-analyzer';
import type { UnifiedLeadRecord, LeadLifecycleStatus } from '@/lib/leads/store';
import type { ColdCallRecord } from '@/lib/cold-calling/types';
import {
  buildDemoExpenseHubState,
  computeCompanyExpensesSummary,
  computePettyCashLedger,
  computeStaffClaimsSummary,
  dubaiTodayIso,
  type ExpenseHubPayload,
} from '@/lib/office/expenses-petty-cash';

export const DEMO_SANDBOX_CREDENTIALS = {
  id: 'USR-DEMO',
  empCode: 'BW-DEMO',
  slug: 'demo-sandbox',
  email: 'demo@betterwaymortgages.com',
  password: process.env.BW_DEMO_ACCOUNT_PASSWORD?.trim() || 'BetterwayDemo@2026',
  name: 'Betterway Demo Showcase',
  nameAr: 'حساب العرض الشامل',
  designation: 'Interactive Demo Showcase (All Scenarios)',
  department: 'Sandbox Simulation · Isolated from Live Data',
} as const;

export const DEMO_SANDBOX_USER: SessionUser = {
  id: DEMO_SANDBOX_CREDENTIALS.id,
  empCode: DEMO_SANDBOX_CREDENTIALS.empCode,
  slug: DEMO_SANDBOX_CREDENTIALS.slug,
  name: DEMO_SANDBOX_CREDENTIALS.name,
  nameAr: DEMO_SANDBOX_CREDENTIALS.nameAr,
  email: DEMO_SANDBOX_CREDENTIALS.email,
  phone: '+971 55 155 4680',
  role: 'OWNER',
  tier: 'Executive',
  designation: DEMO_SANDBOX_CREDENTIALS.designation,
  department: DEMO_SANDBOX_CREDENTIALS.department,
  avatarUrl: '/brand/betterway-icon.svg',
  portraitUrl: '/brand/betterway-icon.svg',
  initials: 'DM',
  isOwner: true,
  executiveAppTitle: 'Demo Showcase',
  privacyLaneTitle: 'Demo Private Lane',
  isDemoAccount: true,
};

/**
 * The demo account carries the OWNER role and most API routes do not separate it from real
 * owners, so it must never be reachable on the live server. Off in every production build.
 */
export function isDemoAccountEnabled(): boolean {
  return process.env.NODE_ENV !== 'production';
}

export function isDemoSandboxUser(user: Pick<SessionUser, 'id' | 'email' | 'isDemoAccount'> | null | undefined): boolean {
  if (!user) return false;
  return (
    Boolean(user.isDemoAccount) ||
    user.id === DEMO_SANDBOX_CREDENTIALS.id ||
    user.email.toLowerCase() === DEMO_SANDBOX_CREDENTIALS.email
  );
}


import {
  DEMO_MORTGAGE_SCENARIOS,
  DEMO_SANDBOX_PUBLIC_EMAIL,
  getDemoScenarioStats,
  type DemoMortgageScenario,
  type DemoScenarioOutcome,
} from './demo-scenarios-catalog';

export {
  DEMO_MORTGAGE_SCENARIOS,
  DEMO_SANDBOX_PUBLIC_EMAIL,
  getDemoScenarioStats,
  type DemoMortgageScenario,
  type DemoScenarioOutcome,
};

function dubaiDateOffset(daysAgo: number): { dateStr: string; iso: string } {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  const dateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(d);
  return { dateStr, iso: d.toISOString() };
}

export function getDemoUnifiedLeads(): UnifiedLeadRecord[] {
  return DEMO_MORTGAGE_SCENARIOS.map((s) => {
    const when = dubaiDateOffset(s.daysAgo);
    const tomorrow = dubaiDateOffset(-1).dateStr;
    return {
      id: `demo_lead_${s.id}`,
      reference_code: s.refCode,
      contact_name: s.borrowerName,
      contact_phone: '+971 50 000 ' + s.refCode.slice(-4),
      contact_email: `${s.borrowerName.toLowerCase().replace(/[^a-z]+/g, '.')}@demo.betterway.ae`,
      source_channel: s.outcome === 'WIN' ? 'Website' : s.outcome === 'IN_PROGRESS_RESCUE' ? 'Property Finder' : 'Bayut',
      referrer_name: s.nicheCategory,
      community: s.community,
      property_price_aed: s.propertyValueAed,
      monthly_income_aed: s.monthlyIncomeAed,
      borrower_profile: s.borrowerProfile,
      notes: `${s.whatHappened} | Lesson: ${s.keyLesson}`,
      status: s.leadStatus,
      status_notice: `${s.outcomeBadge}: ${s.title}`,
      cancellation_reason: s.cancellationReason || '',
      follow_up_condition:
        s.outcome === 'WIN'
          ? `Closed Win (${s.bankName} · AED ${s.commissionAed.toLocaleString()} commission)`
          : s.outcome === 'IN_PROGRESS_RESCUE'
            ? `Active Action Required — ${s.bankName}`
            : `Educational Loss Case — ${s.keyLesson.slice(0, 80)}`,
      next_follow_up_date: s.outcome === 'IN_PROGRESS_RESCUE' ? tomorrow : '',
      created_by_user_id: s.advisorId,
      created_by_name: s.advisorName,
      created_by_role: s.advisorId === 'USR-03' ? 'TEAM_MANAGER' : 'ADVISOR',
      assigned_to: s.advisorId,
      assigned_to_name: s.advisorName,
      case_login_ref_id: s.refCode,
      received_date_dubai: when.dateStr,
      created_at: when.iso,
      updated_at: when.iso,
    };
  });
}

function makeDemoDocs(id: string, profile: string, verifiedAll: boolean): CaseLoginDocument[] {
  const entries = buildDualApplicantChecklist(profile, profile);
  return entries.map((e, idx) => ({
    id: `${id}-doc-${String(idx + 1).padStart(2, '0')}`,
    owner: e.owner,
    category: e.category,
    name: e.name,
    mandatory: e.mandatory,
    status: verifiedAll || idx < 5 ? 'verified' : idx < 7 ? 'uploaded' : 'pending',
    fileName: verifiedAll || idx < 7 ? `${e.owner}_${e.category.toLowerCase().replace(/\s+/g, '_')}.pdf` : undefined,
    uploadedAt: verifiedAll || idx < 7 ? new Date().toISOString() : undefined,
    uploadedBy: verifiedAll || idx < 5 ? 'staff' : 'client',
  }));
}

export function getDemoCaseLogins(): CaseLoginRecord[] {
  const scenariosForCaseDesk = DEMO_MORTGAGE_SCENARIOS.slice(0, 12);
  return scenariosForCaseDesk.map((s) => {
    const when = dubaiDateOffset(s.daysAgo);
    const id = `demo-case-${s.id}`;
    const isWin = s.outcome === 'WIN';
    const isRevert = s.id === 'scn-09';
    const docs = makeDemoDocs(id, s.borrowerProfile === 'self_employed' ? 'self_employed' : 'salaried', isWin);

    const record: CaseLoginRecord = hydrateCorporatePipeline({
      id,
      refId: s.refCode,
      createdByUserId: s.advisorId,
      createdByName: s.advisorName,
      createdByRole: s.advisorId === 'USR-03' ? 'TEAM_MANAGER' : 'ADVISOR',
      createdDateDubai: when.dateStr,
      createdAt: when.iso,
      updatedAt: when.iso,
      leadChannel: s.nicheCategory,
      lifecycleStage: 'CLIENT_CASE_LOGIN',
      pipelineStage: s.stageCode,
      stageHistory: [
        {
          stage: '04_COLLECT_PAPERS',
          updatedAt: when.iso,
          updatedBy: s.advisorName,
          note: `Demo Scenario: ${s.title}`,
        },
        {
          stage: s.stageCode,
          updatedAt: when.iso,
          updatedBy: CORPORATE_PIPELINE_DESKS.operationsManagerName,
          note: s.howBetterwayHandledIt,
        },
      ],
      propertyDetails: {
        emirate: 'Dubai',
        community: s.community,
        projectOrBuilding: s.project,
        propertyType: s.project.includes('Villa') ? 'Villa' : s.borrowerProfile === 'commercial' ? 'Commercial' : 'Apartment',
        transactionType: s.transactionType.includes('Handover')
          ? 'Handover Payment (SOA)'
          : s.transactionType.includes('Buyout')
            ? 'Buy-Out (Refinance)'
            : s.transactionType.includes('Equity')
              ? 'Equity Refinance'
              : s.borrowerProfile === 'non_resident'
                ? 'Non-Resident Purchase'
                : 'Resale Purchase (Secondary)',
        isFirstHome: s.ltvPct >= 80,
        isOffPlan: s.transactionType.includes('Off-Plan'),
        propertyValueAed: s.propertyValueAed,
        requestedLoanAed: s.loanAmountAed,
        ltvPct: s.ltvPct,
        tenureYears: s.tenureYears,
        preferredBanks: [s.bankName],
      },
      mainApplicant: {
        fullName: s.borrowerName,
        workEmail: `${s.borrowerName.toLowerCase().replace(/[^a-z]+/g, '.')}@corp-demo.ae`,
        personalEmail: `${s.borrowerName.toLowerCase().replace(/[^a-z]+/g, '.')}@gmail.com`,
        phone: '+971 50 000 ' + s.refCode.slice(-4),
        nationality: s.nationality,
        emiratesId: s.borrowerProfile === 'non_resident' ? 'NON-RESIDENT' : '784-1988-5512098-1',
        passportNo: `DEMO${s.refCode.slice(-4)}`,
        ageYears: 38,
        residency:
          s.borrowerProfile === 'uae_national'
            ? 'uae_national'
            : s.borrowerProfile === 'non_resident'
              ? 'non_resident'
              : 'expat_resident',
        employmentType:
          s.borrowerProfile === 'self_employed' || s.borrowerProfile === 'commercial'
            ? 'self_employed_full'
            : s.borrowerProfile === 'non_resident'
              ? 'non_resident'
              : 'salaried',
        employerOrCompanyName: s.employerOrCompany,
        designationOrActivity: s.nicheCategory,
        companySharePct: s.borrowerProfile === 'self_employed' ? 100 : 0,
        monthlyIncomeAed: s.monthlyIncomeAed,
        annualTurnover12mAed: s.borrowerProfile === 'self_employed' ? 8_400_000 : 0,
        industryMarginPct: s.borrowerProfile === 'self_employed' ? 18 : 0,
        existingEmisAed: 2_500,
        creditCardLimitsAed: s.id === 'scn-10' ? 20_000 : 40_000,
        lengthOfServiceOrBusinessYears: 5,
      },
      coBorrower: s.coBorrowerName
        ? {
            fullName: s.coBorrowerName,
            relationshipToMain: 'Spouse',
            workEmail: `${s.coBorrowerName.toLowerCase().replace(/[^a-z]+/g, '.')}@corp-demo.ae`,
            personalEmail: `${s.coBorrowerName.toLowerCase().replace(/[^a-z]+/g, '.')}@gmail.com`,
            phone: '+971 50 111 ' + s.refCode.slice(-4),
            nationality: s.nationality,
            emiratesId: '784-1990-7712045-2',
            passportNo: `CO${s.refCode.slice(-4)}`,
            ageYears: 35,
            residency: s.borrowerProfile === 'uae_national' ? 'uae_national' : 'expat_resident',
            employmentType: 'salaried',
            employerOrCompanyName: 'UAE Group Partners',
            designationOrActivity: 'Co-Borrower',
            companySharePct: 0,
            monthlyIncomeAed: Math.round(s.monthlyIncomeAed * 0.35),
            annualTurnover12mAed: 0,
            industryMarginPct: 0,
            existingEmisAed: 0,
            creditCardLimitsAed: 15_000,
            lengthOfServiceOrBusinessYears: 4,
          }
        : undefined,
      documents: docs,
      clientPortal: {
        refId: s.refCode,
        activated: isWin,
        tempPasswordHash: 'demo-sandbox-only',
      },
      notes: [
        {
          id: `${id}-note-1`,
          authorType: 'staff',
          authorName: s.advisorName,
          message: `SCENARIO BRIEF: ${s.whatHappened} | CBUAE RULE: ${s.cbuaeRuleApplied}`,
          createdAt: when.iso,
        },
      ],
    });

    if (isRevert) {
      const outboundSubj = formatBankMailSubject(s.refCode, s.bankName, s.borrowerName);
      const outboundBody = `Dear ${s.bankName} Mortgage Desk,\n\nAttached is Bank Login Application ${s.refCode} for ${s.borrowerName} (${s.project}, AED ${s.loanAmountAed.toLocaleString()}).\n\nRegards,\nElton Frank — Operations Manager\nBetterway Mortgages LLC`;
      const inboundSubj = `Re: ${outboundSubj}`;
      const inboundBody = `Dear Elton,\n\nInitial credit review for ${s.refCode} is positive. Before final Pre-Approval sign-off, please upload:\n1. Updated Salary Certificate addressed to Emirates NBD dated within 30 days.\n2. Fresh AECB Credit Bureau Report reflecting current credit card limits.\n\nRegards,\nEmirates NBD Mortgage Underwriting`;
      const outAnalysis = analyzeBankMailMessage({
        direction: 'OUTBOUND_TO_BANK',
        bankName: s.bankName,
        caseRefId: s.refCode,
        clientName: s.borrowerName,
        subject: outboundSubj,
        body: outboundBody,
        loanAmountAed: s.loanAmountAed,
        attachmentsCount: 7,
        isInitialSubmission: true,
      });
      const inAnalysis = analyzeBankMailMessage({
        direction: 'INBOUND_FROM_BANK',
        bankName: s.bankName,
        caseRefId: s.refCode,
        clientName: s.borrowerName,
        subject: inboundSubj,
        body: inboundBody,
        loanAmountAed: s.loanAmountAed,
      });
      record.corporateStage = 'BANK_REVERT_DOCS_REQUESTED';
      record.opsHandoff = {
        ...record.opsHandoff!,
        status: 'BANK_REVERT_ACTION_REQUIRED',
        unreadByOps: true,
        opsReviewStatus: 'APPROVED',
        opsReviewRemarks: 'Applied via platform mail; ENBD reverted requesting 2 updated docs.',
      };
      record.bankLogins = [
        {
          id: `bl-${s.id}`,
          caseRefId: s.refCode,
          bankName: s.bankName,
          bankRmName: 'ENBD Priority Desk',
          bankEmail: 'mortgages@emiratesnbd.com',
          productType: s.productRateLabel,
          ratePct: s.ratePct,
          loanAmountAed: s.loanAmountAed,
          bankPortalRef: 'ENBD-2026-2001',
          informationSheetAttached: true,
          documentsSnapshotCount: 7,
          appliedViaMailId: `mail-${s.id}-out`,
          appliedByUserId: CORPORATE_PIPELINE_DESKS.operationsManagerId,
          appliedByName: CORPORATE_PIPELINE_DESKS.operationsManagerName,
          appliedAt: when.iso,
          status: 'Bank Revert — Docs Requested',
          notes: 'Bank requested updated Salary Certificate & AECB report.',
        },
      ];
      record.bankMailThread = [
        {
          id: `mail-${s.id}-in`,
          caseLoginId: record.id,
          caseRefId: s.refCode,
          bankLoginId: `bl-${s.id}`,
          bankName: s.bankName,
          direction: 'INBOUND_FROM_BANK',
          fromName: 'Emirates NBD Credit Underwriting',
          fromEmail: 'mortgages@emiratesnbd.com',
          toEmail: CORPORATE_PIPELINE_DESKS.operationsManagerEmail,
          ccEmails: [CORPORATE_PIPELINE_DESKS.teamManagerEmail],
          subject: inboundSubj,
          body: inboundBody,
          attachments: [],
          deliveryMode: 'PLATFORM_MAILBOX',
          sentAt: new Date().toISOString(),
          analysis: inAnalysis,
        },
        {
          id: `mail-${s.id}-out`,
          caseLoginId: record.id,
          caseRefId: s.refCode,
          bankLoginId: `bl-${s.id}`,
          bankName: s.bankName,
          direction: 'OUTBOUND_TO_BANK',
          fromName: CORPORATE_PIPELINE_DESKS.operationsManagerName,
          fromEmail: CORPORATE_PIPELINE_DESKS.operationsManagerEmail,
          toEmail: 'mortgages@emiratesnbd.com',
          ccEmails: [CORPORATE_PIPELINE_DESKS.teamManagerEmail],
          subject: outboundSubj,
          body: outboundBody,
          attachments: [{ name: `Information-Sheet-${s.refCode}.pdf`, kind: 'INFORMATION_SHEET' }],
          deliveryMode: 'PLATFORM_MAILBOX',
          sentAt: when.iso,
          analysis: outAnalysis,
        },
      ];
      record.bankAdditionalDocRequests = (s.bankRevertDocs ?? []).map((docName, idx) => ({
        id: `bdr-${s.id}-${idx + 1}`,
        bankName: s.bankName,
        mailMessageId: `mail-${s.id}-in`,
        docName,
        requestedAt: new Date().toISOString(),
        status: 'PENDING',
        notes: 'Requested by Emirates NBD Credit Underwriting before FOL.',
      }));
      record.handoffAlerts = [
        createHandoffAlert({
          record,
          eventType: 'BANK_REVERT_RECEIVED',
          fromUserId: CORPORATE_PIPELINE_DESKS.operationsManagerId,
          fromUserName: 'Emirates NBD Credit Desk',
          toUserId: CORPORATE_PIPELINE_DESKS.teamManagerUserId,
          toUserName: CORPORATE_PIPELINE_DESKS.teamManagerName,
          audience: 'TEAM_MANAGER',
          severity: 'warning',
          title: `Bank Revert (${s.refCode}) · 2 Docs Needed for Karim Al-Hashimi`,
          summary: inAnalysis.ownerBriefingSummary,
          latestChange: 'Emirates NBD requested fresh Salary Certificate & AECB report.',
        }),
      ];
      record.bankConversationIntel = summarizeCaseBankConversation(record);
    }

    return record;
  });
}

export function getDemoColdCalls(): ColdCallRecord[] {
  const today = dubaiTodayIso();
  const yesterday = dubaiDateOffset(1).dateStr;
  const tomorrow = dubaiDateOffset(-1).dateStr;
  const now = new Date().toISOString();

  return [
    {
      id: 'demo_cc_01',
      phoneNumber: '+971 50 318 9044',
      contactName: 'Faisal Al-Rashid (Buyout Win)',
      companyOrSource: 'Arabian Ranches Owners List',
      listName: 'Q4 Villa Refinance',
      status: 'Interested - Lead Generated',
      remarks: 'Switched from 5.99% variable to FAB 3.89% fixed — saved AED 74,400/yr.',
      followUpDate: '',
      followUpTime: '',
      followUpCondition: 'Converted & Disbursed (BW-DEMO-2026-1005)',
      followUpNotes: 'Referral requested for neighbor in Palma.',
      attemptCount: 2,
      lastCalledAt: now,
      generatedLeadId: 'demo_lead_scn-05',
      generatedLeadRef: 'BW-DEMO-2026-1005',
      createdByUserId: 'USR-07',
      createdByName: 'Asif Khan',
      assignedToUserId: 'USR-07',
      assignedToName: 'Asif Khan',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_cc_02',
      phoneNumber: '+971 55 884 2219',
      contactName: 'Nikhil Verma (DBR Rescue)',
      companyOrSource: 'JLT Investors Database',
      listName: 'Salaried First-Time Buyers',
      status: 'Follow-Up Required',
      remarks: 'Unused credit card limits caused 56.4% DBR — rescued down to 47.2%!',
      followUpDate: today,
      followUpTime: '15:30',
      followUpCondition: 'Hot Callback Today — Confirm Bank Card Closure Letter',
      followUpNotes: 'Collect RAKBANK FOL signature.',
      attemptCount: 3,
      lastCalledAt: now,
      createdByUserId: 'USR-07',
      createdByName: 'Asif Khan',
      assignedToUserId: 'USR-07',
      assignedToName: 'Asif Khan',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_cc_03',
      phoneNumber: '+971 56 402 7710',
      contactName: 'Marcus Lindqvist (Valuation Appeal)',
      companyOrSource: 'Jumeirah Islands Luxury',
      listName: 'Prime Dubai Villas',
      status: 'Callback Later',
      remarks: 'Low valuation appealed with 3 DLD comps — waiting for revised AED 7.05M report.',
      followUpDate: yesterday,
      followUpTime: '11:00',
      followUpCondition: 'OVERDUE — Share Revised Valuation PDF',
      followUpNotes: 'Confirm AED 175k cash saving with buyer.',
      attemptCount: 2,
      lastCalledAt: now,
      createdByUserId: 'USR-03',
      createdByName: 'Daniel Xavier',
      assignedToUserId: 'USR-03',
      assignedToName: 'Daniel Xavier',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo_cc_04',
      phoneNumber: '+971 54 630 8820',
      contactName: 'David Kowalski (Probation Deferred)',
      companyOrSource: 'Meydan Portal',
      listName: 'Expat New Arrivals',
      status: 'Follow-Up Required',
      remarks: 'Still in 6-month probation — follow up in 4 months after HR confirmation.',
      followUpDate: tomorrow,
      followUpTime: '10:30',
      followUpCondition: 'Future Pipeline — Post-Probation',
      followUpNotes: 'Do not push Form F before 6th salary credit.',
      attemptCount: 1,
      lastCalledAt: now,
      createdByUserId: 'USR-08',
      createdByName: 'Reshma Rajan',
      assignedToUserId: 'USR-08',
      assignedToName: 'Reshma Rajan',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function getDemoPipelineCases() {
  return DEMO_MORTGAGE_SCENARIOS.map((s) => {
    const when = dubaiDateOffset(s.daysAgo);
    return {
      id: `demo-pipe-${s.id}`,
      case_ref: s.refCode,
      borrower_name: s.borrowerName,
      borrower_phone: '+971 50 000 ' + s.refCode.slice(-4),
      borrower_email: `${s.borrowerName.toLowerCase().replace(/[^a-z]+/g, '.')}@demo.betterway.ae`,
      borrower_profile: s.borrowerProfile,
      community: s.community,
      property_title: s.project,
      property_value_aed: s.propertyValueAed,
      loan_amount_aed: s.loanAmountAed,
      ltv_pct: s.ltvPct,
      dbr_pct: s.dbrAfterPct,
      stage_code: s.stageCode,
      bank_name: s.bankName,
      expected_commission_aed: s.commissionAed,
      advisor_id: s.advisorId,
      advisor_name: s.advisorName,
      outcome: s.outcome,
      outcome_badge: s.outcomeBadge,
      scenario_lesson: s.keyLesson,
      created_at: when.iso,
      updated_at: when.iso,
      bank_submissions: [
        {
          id: `sub-${s.id}`,
          bank_name: s.bankName,
          rate_pct: s.ratePct,
          status: s.outcomeBadge,
        },
      ],
      case_documents: [],
      case_valuations: [],
    };
  });
}

export function getDemoNotifications() {
  const now = new Date().toISOString();
  const h1 = new Date(Date.now() - 3_600_000).toISOString();
  const h3 = new Date(Date.now() - 3 * 3_600_000).toISOString();
  const h6 = new Date(Date.now() - 6 * 3_600_000).toISOString();

  return [
    {
      id: 'demo-notif-1',
      title: 'Bank Revert · BW-DEMO-2026-2001 (Karim Al-Hashimi)',
      body: 'Emirates NBD Credit Underwriting requested 2 additional documents (Fresh Salary Certificate + AECB Report). Operations & Team Manager alerted.',
      severity: 'warning',
      category: 'urgent-alerts',
      href: '/os/coordinator',
      is_read: false,
      created_at: now,
    },
    {
      id: 'demo-notif-2',
      title: 'DBR Rescue Approved · Nikhil Verma (56.4% → 47.2%)',
      body: 'Unused AED 120k credit cards cancelled — RAKBANK issued Pre-Approval for AED 1.48M in JLT.',
      severity: 'success',
      category: 'approvals',
      href: '/os/demo-scenarios',
      is_read: false,
      created_at: h1,
    },
    {
      id: 'demo-notif-3',
      title: 'Valuation Appeal Won · Marcus Lindqvist (+AED 250k)',
      body: 'ADCB revised Jumeirah Islands villa valuation from AED 6.80M to AED 7.05M after DLD comparables submission.',
      severity: 'info',
      category: 'case-handoffs',
      href: '/os/demo-scenarios',
      is_read: false,
      created_at: h3,
    },
    {
      id: 'demo-notif-4',
      title: 'Compliance Alert · Borrowed Down Payment Blocked',
      body: 'CBUAE Source of Funds check prevented submission of BW-DEMO-2026-3002 (Personal loan used for 20% DP).',
      severity: 'danger',
      category: 'urgent-alerts',
      href: '/os/demo-scenarios',
      is_read: true,
      created_at: h6,
    },
  ];
}

export function getDemoExpenseHubPayload(): ExpenseHubPayload {
  const state = buildDemoExpenseHubState();
  const pettyLedger = computePettyCashLedger(state.pettyCash);
  return {
    todayDubai: dubaiTodayIso(),
    permissions: {
      canSubmitOwnClaim: false,
      canViewAllStaffClaims: true,
      canDecideStaffClaims: false,
      canManageCompanyLedger: true,
    },
    myClaims: state.staffClaims,
    mySummary: computeStaffClaimsSummary(state.staffClaims),
    allStaffClaims: state.staffClaims,
    allStaffSummary: computeStaffClaimsSummary(state.staffClaims),
    companyExpenses: state.companyExpenses,
    companySummary: computeCompanyExpensesSummary(state.companyExpenses),
    pettyCashLedger: pettyLedger.rows,
    pettyCashSummary: pettyLedger.summary,
  };
}

