import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';
import { createUnifiedLead } from '@/lib/leads/store';
import {
  createCaseLogin,
  getCaseLoginForUser,
  ingestInboundBankMailByRef,
  listCaseLoginsForUser,
  listCorporateNotificationsForUser,
  markCorporateNotificationsReadForUser,
  resetCaseLoginsLocalStoreForTest,
  updateCaseLoginByStaff,
} from '@/lib/case-logins/store';
import { sanitizeCaseLoginForClient } from '@/lib/case-logins/portal-auth';
import { analyzeBankMailMessage, extractRefIdFromText, extractRequestedDocuments } from '@/lib/case-logins/mail-analyzer';
import { hydrateCorporatePipeline, normalizeCorporateStage } from '@/lib/case-logins/corporate-helpers';
import { buildSyncedCoordinatorRows, summarizeCoordinatorRows } from '@/lib/case-logins/coordinator-helpers';
import type { CaseLoginRecord, CreateCaseLoginInput } from '@/lib/case-logins/types';

function makeSessionUser(email: string) {
  const s = OFFICIAL_ROSTER.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!s) throw new Error(`Roster user not found for ${email}`);
  return toSessionUser({
    id: s.id,
    emp_code: s.empCode,
    slug: s.slug,
    name: s.name,
    name_ar: s.nameAr,
    email: s.email,
    phone: s.phone,
    role: s.role,
    tier: s.tier,
    designation: s.designation,
    department: s.department,
    avatar_url: s.avatarUrl,
    portrait_url: s.portraitUrl,
    initials: s.initials,
  });
}

function buildCaseInput(preferredRefId: string, sourceLeadId?: string): CreateCaseLoginInput {
  return {
    sourceLeadId,
    preferredRefId,
    leadChannel: 'Property Finder',
    pipelineStage: '04_COLLECT_PAPERS',
    propertyDetails: {
      emirate: 'Dubai',
      community: 'Dubai Creek Harbour',
      projectOrBuilding: 'Address Harbour Point',
      propertyType: 'Apartment',
      transactionType: 'Resale Purchase (Secondary)',
      isFirstHome: true,
      isOffPlan: false,
      propertyValueAed: 3_600_000,
      requestedLoanAed: 2_880_000,
      ltvPct: 80,
      tenureYears: 25,
      preferredBanks: ['Emirates NBD', 'ADIB'],
    },
    mainApplicant: {
      fullName: 'Layla Al Suwaidi',
      workEmail: 'layla.suwaidi@adnoc-group.ae',
      personalEmail: 'layla.s@gmail.com',
      phone: '+971 50 612 3344',
      nationality: 'UAE Expat',
      emiratesId: '784-1990-3344556-2',
      passportNo: 'P9988123',
      ageYears: 36,
      residency: 'expat_resident',
      employmentType: 'salaried',
      employerOrCompanyName: 'ADNOC Logistics',
      designationOrActivity: 'Head of Commercial Finance',
      companySharePct: 0,
      monthlyIncomeAed: 54_000,
      annualTurnover12mAed: 0,
      industryMarginPct: 0,
      existingEmisAed: 2_200,
      creditCardLimitsAed: 30_000,
      lengthOfServiceOrBusinessYears: 5,
    },
    hasCoBorrower: false,
    coBorrower: null,
    informationSheet: {
      liabilitiesBreakdown: 'ADIB Credit Card AED 30,000 limit; Auto loan AED 2,200/mo',
      bankingRelationship: 'Salary transferred to Emirates NBD Priority',
      sourceOfDownPayment: 'Liquid UAE bank savings (verified)',
      specialConditions: 'Targeting 3Y Fixed 3.99% STL offer',
      signedByClient: true,
      informationSheetReady: true,
    },
    teamManagerUpdateNote: 'Complete KYC & salary documents ready for Operations review.',
  };
}

describe('Corporate Pipeline: Team Manager -> Operations Manager (Elton) -> Bank Login via Mail -> Bank Revert Analysis -> Owners', () => {
  beforeEach(() => {
    resetCaseLoginsLocalStoreForTest();
  });

  it('executes the complete end-to-end corporate pipeline with locked Case Ref #, platform bank mail, automated revert analysis, and live Owner briefings', async () => {
    const teamManager = makeSessionUser('daniel@betterwaymortgages.com'); // USR-03 TEAM_MANAGER
    const opsManager = makeSessionUser('elton@betterwaymortgages.com'); // USR-04 OPERATIONS_MANAGER
    const ownerWarda = makeSessionUser('warda@betterwaymortgages.com'); // USR-01 OWNER
    const ownerShabib = makeSessionUser('shabib@betterwaymortgages.com'); // USR-02 OWNER

    // 1. Team Manager creates a Lead with an immutable permanent Reference Number
    const lead = await createUnifiedLead(
      {
        contactName: 'Layla Al Suwaidi',
        contactPhone: '+971 50 612 3344',
        contactEmail: 'layla.suwaidi@adnoc-group.ae',
        sourceChannel: 'Property Finder',
        community: 'Dubai Creek Harbour',
        propertyPriceAed: 3_600_000,
        monthlyIncomeAed: 54_000,
      },
      teamManager,
    );
    expect(lead.reference_code).toMatch(/^BW-REF-\d{4}-/);

    // 2. Team Manager opens Case Login carrying the EXACT SAME Reference Number
    const created = await createCaseLogin(teamManager, buildCaseInput(lead.reference_code, lead.id));
    const caseId = created.record.id;
    const lockedRef = created.record.refId;
    expect(lockedRef).toBe(lead.reference_code);
    expect(created.record.informationSheet?.caseRefId).toBe(lockedRef);
    expect(created.record.informationSheet?.cbuaeMetrics.eligible).toBe(true);
    expect(created.record.opsHandoff?.unreadByOps).toBe(true);
    expect(created.record.handoffAlerts?.[0]?.toUserId).toBe('USR-04');
    expect(created.record.handoffAlerts?.[0]?.fullCaseSnapshot.caseRefId).toBe(lockedRef);

    // Elton receives immediate full Case ID alert in his notification bell
    const eltonNotices1 = await listCorporateNotificationsForUser(opsManager);
    expect(eltonNotices1.some((n) => n.caseRefId === lockedRef && n.title.includes(lockedRef))).toBe(true);

    // 3. Team Manager updates documents & sends explicit update to Elton
    const firstDocId = created.record.documents[0].id;
    const afterDoc = await updateCaseLoginByStaff(teamManager, caseId, {
      documentUpdate: {
        docId: firstDocId,
        status: 'uploaded',
        fileName: 'layla_emirates_id_passport.pdf',
      },
      alertOpsUpdate: {
        note: 'Uploaded EID + Passport + 6M bank statements — ready for Elton review.',
      },
    });
    expect(afterDoc.corporateStage).toBe('DOCS_UPDATED_TO_OPS');
    expect((afterDoc.opsHandoff?.alertCount ?? 0)).toBeGreaterThanOrEqual(3);

    // 4. Operations Manager (Elton) reviews case: first queries docs -> alerts Team Manager, then approves Case & Info Sheet
    const afterQuery = await updateCaseLoginByStaff(opsManager, caseId, {
      opsReview: {
        decision: 'NEEDS_DOCS',
        remarks: 'Please confirm latest salary certificate date.',
      },
    });
    expect(afterQuery.corporateStage).toBe('DOCS_QUERY_TO_TEAM_MANAGER');
    const tmNoticesAfterQuery = await listCorporateNotificationsForUser(teamManager);
    expect(tmNoticesAfterQuery.some((n) => n.caseRefId === lockedRef && n.title.includes('Ops Docs Query'))).toBe(true);

    const afterApprove = await updateCaseLoginByStaff(opsManager, caseId, {
      opsReview: {
        decision: 'APPROVED',
        remarks: 'Information Sheet & CBUAE DBR verified under 50%. Cleared for ENBD Bank Login.',
      },
    });
    expect(afterApprove.corporateStage).toBe('READY_FOR_BANK_LOGIN');
    expect(afterApprove.informationSheet?.reviewedByOps).toBe(true);
    expect(afterApprove.informationSheet?.reviewedByName).toBe('Elton Frank');

    // 5. Operations Manager (Elton) applies for Bank Login THROUGH PLATFORM EMAIL with EXACT SAME Case Ref #
    const afterMailApply = await updateCaseLoginByStaff(opsManager, caseId, {
      bankLoginViaMail: {
        bankName: 'Emirates NBD',
        bankRmName: 'ENBD Priority Desk',
        bankEmail: 'mortgages@emiratesnbd.com',
        productType: '3-Year Fixed 3.99% STL',
        ratePct: 3.99,
        loanAmountAed: 2_880_000,
      },
    });
    expect(afterMailApply.corporateStage).toBe('BANK_LOGIN_EMAILED');
    expect(afterMailApply.pipelineStage).toBe('05_SUBMIT');
    expect(afterMailApply.bankLogins).toHaveLength(1);
    expect(afterMailApply.bankLogins![0].caseRefId).toBe(lockedRef);
    expect(afterMailApply.bankLogins![0].appliedByName).toBe('Elton Frank');
    expect(afterMailApply.bankMailThread).toHaveLength(1);
    expect(afterMailApply.bankMailThread![0].subject).toContain(`[${lockedRef}]`);
    expect(
      afterMailApply.bankMailThread![0].attachments.some((a) => a.name === `Corporate-Information-Sheet-${lockedRef}.pdf`),
    ).toBe(true);

    // 6. Bank reverts inside the platform asking for additional documents -> auto-analyzed, docs extracted, TM alerted & BOTH Owners briefed!
    const afterBankRevert = await updateCaseLoginByStaff(opsManager, caseId, {
      recordBankRevertMail: {
        bankName: 'Emirates NBD',
        fromName: 'ENBD Credit Underwriting',
        fromEmail: 'mortgages@emiratesnbd.com',
        subject: `Re: [${lockedRef}] Bank Login Application — Emirates NBD`,
        body: `Dear Elton, thank you for application ${lockedRef}. Before pre-approval, please provide:\n1. Updated Salary Certificate addressed to Emirates NBD.\n2. Updated AECB Credit Bureau Report.`,
      },
    });
    expect(afterBankRevert.corporateStage).toBe('BANK_REVERT_DOCS_REQUESTED');
    expect(afterBankRevert.bankLogins![0].status).toBe('Bank Revert — Docs Requested');
    const latestInbound = afterBankRevert.bankMailThread![0];
    expect(latestInbound.direction).toBe('INBOUND_FROM_BANK');
    expect(latestInbound.analysis.intent).toBe('ADDITIONAL_DOCS_REQUESTED');
    expect(latestInbound.analysis.requestedDocuments.length).toBeGreaterThanOrEqual(2);
    expect(afterBankRevert.bankAdditionalDocRequests!.length).toBeGreaterThanOrEqual(2);
    expect(afterBankRevert.bankConversationIntel?.overallHealth).toBe('DOCS_PENDING');

    // BOTH Owners (Warda Kapadia & Shabib Siraj) receive automatic analyzed briefing in notifications!
    const [wardaNotices, shabibNotices] = await Promise.all([
      listCorporateNotificationsForUser(ownerWarda),
      listCorporateNotificationsForUser(ownerShabib),
    ]);
    expect(wardaNotices.some((n) => n.caseRefId === lockedRef && n.href.includes('tab=bank_mail'))).toBe(true);
    expect(shabibNotices.some((n) => n.caseRefId === lockedRef && n.href.includes('tab=bank_mail'))).toBe(true);

    // 7. Team Manager uploads the bank-requested additional documents -> auto-alerts Elton!
    let curr = afterBankRevert;
    for (const reqItem of curr.bankAdditionalDocRequests!) {
      curr = await updateCaseLoginByStaff(teamManager, caseId, {
        resolveAdditionalDoc: {
          requestId: reqItem.id,
          fileName: `${reqItem.docName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`,
        },
      });
    }
    expect(curr.bankAdditionalDocRequests!.every((r) => r.status === 'UPLOADED_BY_TM')).toBe(true);

    // 8. Operations Manager (Elton) replies to Bank inside the exact same mail thread -> marks requested docs SENT_TO_BANK & updates Owners
    const afterReply = await updateCaseLoginByStaff(opsManager, caseId, {
      replyBankMail: {
        bankName: 'Emirates NBD',
        toEmail: 'mortgages@emiratesnbd.com',
        body: `Dear ENBD Credit Team, attached are the updated Salary Certificate and AECB report for ${lockedRef}. Kindly proceed to Pre-Approval.`,
      },
    });
    expect(afterReply.corporateStage).toBe('BANK_REVERT_REPLIED');
    expect(afterReply.bankAdditionalDocRequests!.every((r) => r.status === 'SENT_TO_BANK')).toBe(true);
    expect(afterReply.bankLogins![0].status).toBe('Underwriting');

    // 9. Inbound Bank Webhook receives Pre-Approval email quoting exact same Case Ref # -> auto-advances to 06_PRE_APPROVAL & briefs Owners!
    const afterPreApproval = await ingestInboundBankMailByRef({
      fromName: 'ENBD Credit Approvals',
      fromEmail: 'mortgages@emiratesnbd.com',
      subject: `Re: [${lockedRef}] Pre-Approval Letter Issued — Emirates NBD`,
      body: `Congratulations! Application ${lockedRef} is Pre-Approved for AED 2,880,000. Please proceed with property valuation.`,
      attachments: [`PreApproval_${lockedRef}.pdf`],
    });
    expect(afterPreApproval.pipelineStage).toBe('06_PRE_APPROVAL');
    expect(afterPreApproval.corporateStage).toBe('BANK_APPROVED_STAGE');
    expect(afterPreApproval.bankLogins![0].status).toBe('Pre-Approved');
    expect(afterPreApproval.bankConversationIntel?.overallHealth).toBe('APPROVED_PROGRESS');

    // Mark notifications read cleanly for Owners
    await markCorporateNotificationsReadForUser(ownerWarda);
    const wardaAfterRead = await listCorporateNotificationsForUser(ownerWarda);
    expect(wardaAfterRead.filter((n) => n.caseRefId === lockedRef && !n.is_read)).toHaveLength(0);
  });

  it('enforces Segregation of Duties, Advisor Creator-Only Isolation, and strict Client Portal isolation', async () => {
    const teamManager = makeSessionUser('daniel@betterwaymortgages.com'); // USR-03
    const advisorReshma = makeSessionUser('reshma@betterwaymortgages.com'); // USR-08
    const opsManager = makeSessionUser('elton@betterwaymortgages.com'); // USR-04

    const created = await createCaseLogin(teamManager, buildCaseInput('BW-REF-2026-9901'));
    const caseId = created.record.id;

    // Team Manager CANNOT approve Ops Review or send Bank Login Mail directly (segregation of duties)
    await expect(
      updateCaseLoginByStaff(teamManager, caseId, { opsReview: { decision: 'APPROVED' } }),
    ).rejects.toThrow(/FORBIDDEN/);

    await expect(
      updateCaseLoginByStaff(teamManager, caseId, {
        bankLoginViaMail: {
          bankName: 'ADIB',
          bankEmail: 'homefinance@adib.ae',
        },
      }),
    ).rejects.toThrow(/FORBIDDEN/);

    // Advisor Reshma CANNOT view or access Team Manager Daniel's Case Login (creator-only isolation preserved)
    await expect(getCaseLoginForUser(advisorReshma, caseId)).rejects.toThrow(/FORBIDDEN/);
    const reshmaList = await listCaseLoginsForUser(advisorReshma);
    expect(reshmaList.some((r) => r.id === caseId)).toBe(false);

    // Operations Manager Elton CAN view & operate Daniel's Case Login
    const eltonRecord = await getCaseLoginForUser(opsManager, caseId);
    expect(eltonRecord?.refId).toBe('BW-REF-2026-9901');

    // Client Portal sanitizer MUST strip ALL internal corporate pipeline fields (Information Sheet, Bank Mail, Alerts, Bank Logins)
    const clientView = sanitizeCaseLoginForClient(created.record) as unknown as Record<string, unknown>;
    expect(clientView.refId).toBe('BW-REF-2026-9901');
    expect(clientView.bankMailThread).toBeUndefined();
    expect(clientView.handoffAlerts).toBeUndefined();
    expect(clientView.informationSheet).toBeUndefined();
    expect(clientView.bankLogins).toBeUndefined();
    expect(clientView.opsHandoff).toBeUndefined();
    expect(clientView.bankConversationIntel).toBeUndefined();
  });

  it('one-click "Alert concerned person" reaches Team Manager, Ops and Owners with the locked Case Ref #', async () => {
    const teamManager = makeSessionUser('daniel@betterwaymortgages.com'); // USR-03
    const opsManager = makeSessionUser('elton@betterwaymortgages.com'); // USR-04
    const ownerWarda = makeSessionUser('warda@betterwaymortgages.com'); // USR-01
    const advisorReshma = makeSessionUser('reshma@betterwaymortgages.com'); // USR-08

    const created = await createCaseLogin(teamManager, buildCaseInput('BW-REF-2026-9902'));
    const caseId = created.record.id;

    // Elton reminds Daniel (Team Manager)
    const afterTm = await updateCaseLoginByStaff(opsManager, caseId, {
      notifyPerson: { target: 'TEAM_MANAGER', message: 'Please upload the latest salary certificate.' },
    });
    expect(afterTm.handoffAlerts?.[0]?.eventType).toBe('QUICK_ALERT_SENT');
    expect(afterTm.handoffAlerts?.[0]?.audience).toBe('TEAM_MANAGER');
    const danielNotices = await listCorporateNotificationsForUser(teamManager);
    expect(danielNotices.some((n) => n.caseRefId === 'BW-REF-2026-9902' && n.title.includes('Alert from'))).toBe(true);

    // Daniel briefs the Owners
    await updateCaseLoginByStaff(teamManager, caseId, { notifyPerson: { target: 'OWNERS', message: 'Client is VIP, please prioritise.' } });
    const wardaNotices = await listCorporateNotificationsForUser(ownerWarda);
    expect(wardaNotices.some((n) => n.caseRefId === 'BW-REF-2026-9902' && n.title.includes('Alert from'))).toBe(true);

    // Daniel pings Elton (Ops) -> Ops unread flag is raised
    const afterOps = await updateCaseLoginByStaff(teamManager, caseId, { notifyPerson: { target: 'OPS_TEAM' } });
    expect(afterOps.opsHandoff?.unreadByOps).toBe(true);

    // Unknown recipient is rejected; advisors cannot alert on cases they do not own
    await expect(
      updateCaseLoginByStaff(teamManager, caseId, { notifyPerson: { target: 'EVERYONE' as unknown as 'OWNERS' } }),
    ).rejects.toThrow(/BAD_REQUEST/);
    await expect(
      updateCaseLoginByStaff(advisorReshma, caseId, { notifyPerson: { target: 'OWNERS' } }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it('extracts reference numbers, requested documents, and risk intent accurately from bank emails', () => {
    expect(extractRefIdFromText('Re: [BW-REF-2026-4105] Urgent Credit Query')).toBe('BW-REF-2026-4105');
    expect(extractRefIdFromText('Subject: Application BW-LGN-2026-7712 Pre-Approval')).toBe('BW-LGN-2026-7712');

    const docs = extractRequestedDocuments(
      'Kindly send stamped 6-month bank statements, latest payslips, trade license and signed Form F.',
    );
    expect(docs).toContain('6-Month Personal Bank Statements (Stamped)');
    expect(docs).toContain('Latest 3-Month Payslips');
    expect(docs).toContain('Trade License, MOA & Shareholding Certificate');
    expect(docs).toContain('Signed Form F / MOU & Title Deed / Oqood');

    const riskAnalysis = analyzeBankMailMessage({
      direction: 'INBOUND_FROM_BANK',
      bankName: 'Mashreq Bank',
      caseRefId: 'BW-REF-2026-8800',
      clientName: 'Test Client',
      subject: 'Re: [BW-REF-2026-8800] Credit Committee Decision',
      body: 'Unfortunately we cannot proceed as DBR exceeds 50% and the application is declined.',
      loanAmountAed: 2_000_000,
    });
    expect(riskAnalysis.intent).toBe('DECLINED_OR_RISK');
    expect(riskAnalysis.urgency).toBe('CRITICAL');
    expect(riskAnalysis.nextActor).toBe('OWNER_ATTENTION');
  });

  it('safely migrates legacy df4431d Supabase case_login records without crashing client UI lookups', () => {
    // Verify every legacy corporateStage string maps cleanly to a canonical stage
    expect(normalizeCorporateStage('DOCS_UPDATED_TO_ELTON')).toBe('DOCS_UPDATED_TO_OPS');
    expect(normalizeCorporateStage('ELTON_REVIEWING')).toBe('OPS_REVIEWING');
    expect(normalizeCorporateStage('DOCS_QUERY_TO_DANIEL')).toBe('DOCS_QUERY_TO_TEAM_MANAGER');
    expect(normalizeCorporateStage('BANK_LOGIN_SUBMITTED')).toBe('BANK_LOGIN_EMAILED');
    expect(normalizeCorporateStage('UNKNOWN_LEGACY_STAGE')).toBe('CASE_LOGIN_OPENED');

    // Simulate a raw legacy df4431d row saved in Supabase app_settings
    const legacyRow = {
      id: 'case-legacy-df4431d',
      refId: 'BW-LGN-2026-4431',
      createdByUserId: 'USR-03',
      createdByName: 'Daniel Xavier',
      createdByRole: 'TEAM_MANAGER',
      createdDateDubai: '2026-12-04',
      createdAt: '2026-12-04T09:00:00.000Z',
      updatedAt: '2026-12-04T10:00:00.000Z',
      leadChannel: 'Cold Calling',
      lifecycleStage: 'CLIENT_CASE_LOGIN',
      pipelineStage: '05_BANK_LOGIN',
      stageHistory: undefined,
      propertyDetails: {
        emirate: 'Dubai',
        community: 'Dubai Hills Estate',
        projectOrBuilding: 'Sidra 2',
        propertyType: 'Villa',
        transactionType: 'Resale Purchase (Secondary)',
        isFirstHome: true,
        isOffPlan: false,
        propertyValueAed: 4_200_000,
        requestedLoanAed: 3_360_000,
        ltvPct: 80,
        tenureYears: 25,
        preferredBanks: ['Emirates NBD'],
      },
      mainApplicant: {
        fullName: 'Legacy Client',
        workEmail: 'legacy.client@company.ae',
        personalEmail: '',
        phone: '+971 50 111 2233',
        nationality: 'UAE Expat',
        emiratesId: '784-1988-1111111-1',
        passportNo: 'P112233',
        ageYears: 38,
        residency: 'expat_resident',
        employmentType: 'salaried',
        employerOrCompanyName: 'Legacy Corp',
        designationOrActivity: 'Director',
        companySharePct: 0,
        monthlyIncomeAed: 55_000,
        annualTurnover12mAed: 0,
        industryMarginPct: 12,
        existingEmisAed: 0,
        creditCardLimitsAed: 20_000,
        lengthOfServiceOrBusinessYears: 5,
      },
      documents: undefined,
      notes: undefined,
      clientPortal: undefined,
      corporateStage: 'DOCS_UPDATED_TO_ELTON',
      eltonHandoff: {
        status: 'ALERTED_TO_ELTON',
        unreadByElton: true,
        eltonReviewStatus: 'IN_REVIEW',
        eltonReviewRemarks: 'Checking salary transfer letter',
        danielUpdateNote: 'All 6m statements uploaded',
        alertCount: 2,
      },
      informationSheet: {
        reviewedByElton: true,
        eltonReviewNotes: 'Looks strong',
        signedByClient: true,
      },
      bankLogins: [
        {
          id: 'bl-old-1',
          bankName: 'Emirates NBD',
          status: 'Submitted to Bank',
          loanAmountAed: 3_360_000,
        },
      ],
      bankMailThread: [
        {
          id: 'mail-old-1',
          bankName: 'Emirates NBD',
          direction: 'INBOUND_FROM_BANK',
          subject: 'Re: [BW-LGN-2026-4431] Bank Query',
          body: 'Please provide updated Salary Certificate and 6-month bank statements.',
        },
      ],
      handoffAlerts: [
        {
          id: 'al-old-1',
          toUserId: 'USR-04',
          title: 'Legacy Alert to Elton',
          summary: 'Documents updated',
        },
      ],
    } as unknown as CaseLoginRecord;

    const hydrated = hydrateCorporatePipeline(legacyRow);

    expect(hydrated.corporateStage).toBe('DOCS_UPDATED_TO_OPS');
    expect(hydrated.opsHandoff?.status).toBe('ALERTED_TO_OPS');
    expect(hydrated.opsHandoff?.unreadByOps).toBe(true);
    expect(hydrated.opsHandoff?.opsReviewStatus).toBe('IN_REVIEW');
    expect(hydrated.opsHandoff?.opsReviewRemarks).toBe('Checking salary transfer letter');
    expect(hydrated.opsHandoff?.teamManagerUpdateNote).toBe('All 6m statements uploaded');
    expect(hydrated.informationSheet?.reviewedByOps).toBe(true);
    expect(hydrated.informationSheet?.opsReviewNotes).toBe('Looks strong');
    expect(hydrated.informationSheet?.cbuaeMetrics.stressedDbrPct).toBeGreaterThan(0);
    expect(hydrated.bankLogins?.[0].status).toBe('Emailed to Bank');
    expect(hydrated.bankLogins?.[0].bankEmail).toBe('mortgages@emiratesnbd.com');
    expect(hydrated.bankLogins?.[0].appliedAt).toBeTruthy();
    expect(hydrated.bankLogins?.[0].caseRefId).toBe('BW-LGN-2026-4431');
    expect(Array.isArray(hydrated.bankMailThread?.[0].attachments)).toBe(true);
    expect(hydrated.bankMailThread?.[0].analysis.intent).toBe('ADDITIONAL_DOCS_REQUESTED');
    expect(hydrated.handoffAlerts?.[0].audience).toBe('OPS_TEAM');
    expect(hydrated.handoffAlerts?.[0].fullCaseSnapshot.caseRefId).toBe('BW-LGN-2026-4431');
    expect(Array.isArray(hydrated.documents)).toBe(true);
    expect(Array.isArray(hydrated.notes)).toBe(true);
    expect(hydrated.clientPortal.refId).toBe('BW-LGN-2026-4431');
    expect(hydrated.bankConversationIntel?.overallHealth).toBe('DOCS_PENDING');
  });

  it('maintains Betterway Sovereign brand hygiene with zero banned neon hexes or AI cliché icons in all corporate pipeline files', () => {
    const filesToCheck = [
      'src/lib/case-logins/types.ts',
      'src/lib/case-logins/mail-analyzer.ts',
      'src/lib/case-logins/corporate-helpers.ts',
      'src/lib/case-logins/coordinator-helpers.ts',
      'src/lib/case-logins/store.ts',
      'src/app/api/v1/case-logins/route.ts',
      'src/app/api/v1/case-logins/[id]/route.ts',
      'src/app/api/v1/case-logins/bank-mail-webhook/route.ts',
      'src/app/api/v1/notifications/route.ts',
      'src/components/workspace/CaseLoginWorkbench.tsx',
      'src/app/os/coordinator/page.tsx',
      'src/app/os/dashboard/page.tsx',
      'src/app/os/error.tsx',
    ];
    const bannedHexes = ['#34f0bc', '#22e2ad', '#34dfac', '#e1b84c', '#fbf6e6', '#fbe8a4', '#0284c7', '#6d28d9'];
    const bannedStrings = ['Sparkles', 'BrainCircuit', 'Super-Hub'];

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      for (const hex of bannedHexes) {
        expect(content.toLowerCase(), `${rel} must not contain banned hex ${hex}`).not.toContain(hex);
      }
      for (const word of bannedStrings) {
        expect(content, `${rel} must not contain banned token ${word}`).not.toContain(word);
      }
    }
  });

  it('handles parallel multi-bank logins cleanly: email routing, monotonic stage, aggregate health, same-bank disambiguation, and Coordinator deduplication', async () => {
    const teamManager = makeSessionUser('daniel@betterwaymortgages.com'); // USR-03
    const opsManager = makeSessionUser('elton@betterwaymortgages.com'); // USR-04

    // Case 1: AED 3,000,000 loan applied across 3 parallel banks
    const input1 = buildCaseInput('BW-REF-2026-9950');
    input1.propertyDetails.propertyValueAed = 3_750_000;
    input1.propertyDetails.requestedLoanAed = 3_000_000;
    input1.propertyDetails.preferredBanks = ['Emirates NBD', 'ADIB', 'Mashreq Bank'];

    const created = await createCaseLogin(teamManager, input1);
    const caseId = created.record.id;
    const lockedRef = created.record.refId;

    await updateCaseLoginByStaff(opsManager, caseId, {
      opsReview: { decision: 'APPROVED', remarks: 'Cleared for parallel bank logins.' },
    });

    // Email Bank 1 (Emirates NBD) and Bank 2 (ADIB) -> bankLogins is newest-first: [ADIB, Emirates NBD]
    await updateCaseLoginByStaff(opsManager, caseId, {
      bankLoginViaMail: {
        bankName: 'Emirates NBD',
        bankEmail: 'mortgages@emiratesnbd.com',
        loanAmountAed: 3_000_000,
      },
    });
    const afterTwo = await updateCaseLoginByStaff(opsManager, caseId, {
      bankLoginViaMail: {
        bankName: 'ADIB',
        bankEmail: 'homefinance@adib.ae',
        loanAmountAed: 3_000_000,
      },
    });
    expect(afterTwo.bankLogins).toHaveLength(2);
    const adibBl = afterTwo.bankLogins!.find((b) => b.bankName === 'ADIB')!;
    const enbdBl = afterTwo.bankLogins!.find((b) => b.bankName === 'Emirates NBD')!;

    // 1. Inbound webhook WITHOUT bankName from ENBD subdomain routes to ENBD (NOT bankLogins[0] ADIB)
    const afterEnbdDomainRevert = await ingestInboundBankMailByRef({
      fromName: 'ENBD Credit Ops',
      fromEmail: 'credit.ops@emiratesnbd.com',
      subject: `Re: [${lockedRef}] Underwriting Check`,
      body: `Please provide updated Salary Certificate for ${lockedRef}.`,
    });
    expect(afterEnbdDomainRevert.bankLogins!.find((b) => b.id === enbdBl.id)?.status).toBe('Bank Revert — Docs Requested');
    expect(afterEnbdDomainRevert.bankLogins!.find((b) => b.id === adibBl.id)?.status).toBe('Emailed to Bank');
    expect(afterEnbdDomainRevert.corporateStage).toBe('BANK_REVERT_DOCS_REQUESTED');
    expect(afterEnbdDomainRevert.bankAdditionalDocRequests!.every((r) => r.bankLoginId === enbdBl.id)).toBe(true);

    // 2. Inbound webhook WITHOUT bankName from generic sender mentioning Emirates NBD in subject matches ENBD
    const afterSubjectMatch = await ingestInboundBankMailByRef({
      fromName: 'Mortgage Desk',
      fromEmail: 'desk@partner-relay.ae',
      subject: `Re: [${lockedRef}] Emirates NBD — AECB required`,
      body: `Kindly upload updated AECB Credit Bureau Report for ${lockedRef}.`,
    });
    expect(afterSubjectMatch.bankMailThread![0].bankLoginId).toBe(enbdBl.id);
    expect(afterSubjectMatch.bankMailThread![0].bankName).toBe('Emirates NBD');

    // 3. Emailing Bank 3 (Mashreq Bank) while ENBD has open docs MUST NOT overwrite corporateStage back to BANK_LOGIN_EMAILED
    const afterMashreq = await updateCaseLoginByStaff(opsManager, caseId, {
      bankLoginViaMail: {
        bankName: 'Mashreq Bank',
        bankEmail: 'mortgages@mashreq.com',
        loanAmountAed: 3_000_000,
      },
    });
    const mashreqBl = afterMashreq.bankLogins!.find((b) => b.bankName === 'Mashreq Bank')!;
    expect(afterMashreq.corporateStage).toBe('BANK_REVERT_DOCS_REQUESTED');
    expect(afterMashreq.opsHandoff?.status).toBe('BANK_REVERT_ACTION_REQUIRED');

    // Resolve ENBD requested docs via TM + Ops reply so ENBD has zero open docs
    let curr = afterMashreq;
    for (const reqItem of curr.bankAdditionalDocRequests!) {
      curr = await updateCaseLoginByStaff(teamManager, caseId, {
        resolveAdditionalDoc: {
          requestId: reqItem.id,
          fileName: `${reqItem.docName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`,
        },
      });
    }
    curr = await updateCaseLoginByStaff(opsManager, caseId, {
      replyBankMail: {
        bankLoginId: enbdBl.id,
        bankName: 'Emirates NBD',
        toEmail: 'mortgages@emiratesnbd.com',
        body: `Attached requested documents for ${lockedRef}.`,
      },
    });

    // 4. ENBD reaches Valuation (07_VALUATION); ADIB then sends Pre-Approval (06_PRE_APPROVAL) -> pipelineStage MUST NOT regress!
    const afterEnbdValuation = await updateCaseLoginByStaff(opsManager, caseId, {
      bankLoginStatusUpdate: {
        bankLoginId: enbdBl.id,
        status: 'Valuation',
      },
    });
    expect(afterEnbdValuation.pipelineStage).toBe('07_VALUATION');
    expect(afterEnbdValuation.corporateStage).toBe('BANK_APPROVED_STAGE');

    const afterAdibPreApproval = await ingestInboundBankMailByRef({
      fromEmail: 'homefinance@adib.ae',
      subject: `Re: [${lockedRef}] ADIB Pre-Approval Issued`,
      body: `Congratulations! ${lockedRef} is Pre-Approved in principle.`,
    });
    expect(afterAdibPreApproval.bankLogins!.find((b) => b.id === adibBl.id)?.status).toBe('Pre-Approved');
    expect(afterAdibPreApproval.pipelineStage).toBe('07_VALUATION'); // monotonic: never regresses to 06_PRE_APPROVAL
    expect(afterAdibPreApproval.corporateStage).toBe('BANK_APPROVED_STAGE');

    // 5. Mashreq subsequently declines -> Mashreq becomes Declined, overallHealth stays APPROVED_PROGRESS (not AT_RISK)
    const afterMashreqDecline = await ingestInboundBankMailByRef({
      fromEmail: 'mortgages@mashreq.com',
      subject: `Re: [${lockedRef}] Mashreq Decision`,
      body: `Unfortunately we cannot approve and the application is declined due to policy.`,
    });
    expect(afterMashreqDecline.bankLogins!.find((b) => b.id === mashreqBl.id)?.status).toBe('Declined');
    expect(afterMashreqDecline.bankConversationIntel?.overallHealth).toBe('APPROVED_PROGRESS');
    expect(afterMashreqDecline.bankConversationIntel?.totalBanksApplied).toBe(3);
    expect(afterMashreqDecline.bankConversationIntel?.activeBanksCount).toBe(2);
    expect(afterMashreqDecline.bankConversationIntel?.approvedBankNames).toEqual(
      expect.arrayContaining(['Emirates NBD', 'ADIB']),
    );
    expect(afterMashreqDecline.bankConversationIntel?.declinedBankNames).toEqual(['Mashreq Bank']);

    // 6. Coordinator Master Sheet & Payout deduplication check across this 1-case / 3-bank scenario
    const syncedRows = buildSyncedCoordinatorRows([afterMashreqDecline]);
    expect(syncedRows).toHaveLength(3);
    for (const r of syncedRows) {
      expect([r.bank1, r.bank2, r.bank3].filter(Boolean)).toEqual(
        expect.arrayContaining(['Emirates NBD', 'ADIB', 'Mashreq Bank']),
      );
      expect(new Set([r.bank1, r.bank2, r.bank3].filter(Boolean)).size).toBe(3);
    }
    const adibRow = syncedRows.find((r) => r.bank1 === 'ADIB')!;
    const mashreqRow = syncedRows.find((r) => r.bank1 === 'Mashreq Bank')!;
    expect(adibRow.bankMailSummary).toContain('2 mail(s)');
    expect(mashreqRow.bankMailSummary).toContain('2 mail(s)');

    const summary = summarizeCoordinatorRows(syncedRows);
    expect(summary.totalBankFiles).toBe(3);
    expect(summary.uniqueCaseCount).toBe(1);
    expect(summary.totalLoanVol).toBe(3_000_000); // NOT 9,000,000
    expect(summary.totalPayout).toBe(25_500); // 3,000,000 * 0.85% = 25,500 (NOT 76,500)
    expect(summary.payoutRows).toHaveLength(1);
    expect(summary.payoutRows[0].bank1).toBe('Emirates NBD'); // highest priority (Valuation)

    // Case 2: Declined-only bank doc request exclusion + all-banks-declined escalation + same-bank ID disambiguation
    const case2Created = await createCaseLogin(teamManager, buildCaseInput('BW-REF-2026-9951'));
    const c2Id = case2Created.record.id;
    const c2Ref = case2Created.record.refId;
    await updateCaseLoginByStaff(opsManager, c2Id, { opsReview: { decision: 'APPROVED' } });
    await updateCaseLoginByStaff(opsManager, c2Id, {
      bankLoginViaMail: { bankName: 'Emirates NBD', bankEmail: 'mortgages@emiratesnbd.com' },
    });
    const c2Two = await updateCaseLoginByStaff(opsManager, c2Id, {
      bankLoginViaMail: { bankName: 'ADIB', bankEmail: 'homefinance@adib.ae' },
    });
    const c2Enbd = c2Two.bankLogins!.find((b) => b.bankName === 'Emirates NBD')!;
    const c2Adib = c2Two.bankLogins!.find((b) => b.bankName === 'ADIB')!;

    // ENBD asks for docs, then is Declined while ADIB is still active -> stale ENBD doc request excluded -> ON_TRACK
    await ingestInboundBankMailByRef({
      fromEmail: 'mortgages@emiratesnbd.com',
      subject: `Re: [${c2Ref}] Docs Needed`,
      body: `Please provide updated Salary Certificate for ${c2Ref}.`,
    });
    const afterC2EnbdDecline = await updateCaseLoginByStaff(opsManager, c2Id, {
      bankLoginStatusUpdate: { bankLoginId: c2Enbd.id, status: 'Declined' },
    });
    expect(afterC2EnbdDecline.bankConversationIntel?.openAdditionalDocRequests).toBe(0);
    expect(afterC2EnbdDecline.bankConversationIntel?.overallHealth).toBe('ON_TRACK');
    expect(afterC2EnbdDecline.corporateStage).toBe('BANK_LOGIN_EMAILED');

    // Now ADIB is also Declined -> all banks declined -> AT_RISK + BANK_REVERT_ACTION_REQUIRED
    const afterC2AllDeclined = await updateCaseLoginByStaff(opsManager, c2Id, {
      bankLoginStatusUpdate: { bankLoginId: c2Adib.id, status: 'Declined' },
    });
    expect(afterC2AllDeclined.bankConversationIntel?.overallHealth).toBe('AT_RISK');
    expect(afterC2AllDeclined.opsHandoff?.status).toBe('BANK_REVERT_ACTION_REQUIRED');

    // Re-apply to Emirates NBD (2nd Emirates NBD submission) and disambiguate explicitly by bankLoginId
    const afterReapplyEnbd = await updateCaseLoginByStaff(opsManager, c2Id, {
      bankLoginViaMail: {
        bankName: 'Emirates NBD',
        bankEmail: 'mortgages@emiratesnbd.com',
        productType: '5-Year Fixed Restructured',
      },
    });
    const c2EnbdNew = afterReapplyEnbd.bankLogins![0];
    expect(c2EnbdNew.id).not.toBe(c2Enbd.id);
    expect(c2EnbdNew.status).toBe('Emailed to Bank');

    const afterExplicitRevert = await updateCaseLoginByStaff(opsManager, c2Id, {
      recordBankRevertMail: {
        bankLoginId: c2EnbdNew.id,
        bankName: 'Emirates NBD',
        fromEmail: 'mortgages@emiratesnbd.com',
        subject: `Re: [${c2Ref}] Emirates NBD Restructured Query`,
        body: `Please provide latest 3-month payslips for ${c2Ref}.`,
      },
    });
    expect(afterExplicitRevert.bankLogins!.find((b) => b.id === c2EnbdNew.id)?.status).toBe(
      'Bank Revert — Docs Requested',
    );
    expect(afterExplicitRevert.bankLogins!.find((b) => b.id === c2Enbd.id)?.status).toBe('Declined');

    const afterExplicitReply = await updateCaseLoginByStaff(opsManager, c2Id, {
      replyBankMail: {
        bankLoginId: c2EnbdNew.id,
        bankName: 'Emirates NBD',
        toEmail: 'mortgages@emiratesnbd.com',
        body: `Attached updated payslips for ${c2Ref}.`,
      },
    });
    expect(afterExplicitReply.bankLogins!.find((b) => b.id === c2EnbdNew.id)?.status).toBe('Underwriting');
    expect(afterExplicitReply.bankLogins!.find((b) => b.id === c2Enbd.id)?.status).toBe('Declined');
  });
});
