import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';
import {
  addColdCallRow,
  bulkAddColdCallRows,
  convertColdCallToLead,
  isFollowUpColdCall,
  updateColdCallRow,
} from '@/lib/cold-calling/store';
import {
  canViewAllLeadStatuses,
  classifyLeadStatus,
  createUnifiedLead,
  findUnifiedLeadByRef,
  listUnifiedLeadsForUser,
  updateUnifiedLead,
} from '@/lib/leads/store';
import { createCaseLogin, resetCaseLoginsLocalStoreForTest } from '@/lib/case-logins/store';
import { bankOptionDefaults, calculateProposal, DEFAULT_FEES } from '@/lib/domain/proposal-sheet';
import { buildEligibilitySummary, evaluateBanks, type EligibilityInput } from '@/lib/domain/eligibility';

const root = process.cwd();

function makeUser(email: string) {
  const s = OFFICIAL_ROSTER.find((u) => u.email === email)!;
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

function clearLocalStores() {
  for (const name of ['betterway-os-unified-leads-v1.json', 'betterway-os-cold-calling-v1.json']) {
    const p = path.join(os.tmpdir(), name);
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      /* ignore */
    }
  }
  resetCaseLoginsLocalStoreForTest();
}

describe('Betterway OS v2 Comprehensive Workflow & Customisation Upgrades', () => {
  beforeEach(() => {
    clearLocalStores();
  });

  it('1. Cold Calling Sheet -> Separate Follow-Up Queue -> Generates Permanent Ref # Lead -> Same Ref # Case Login (Optional Co-Borrower)', async () => {
    const asif = makeUser('asif@betterwaymortgages.com'); // ADVISOR
    const warda = makeUser('warda@betterwaymortgages.com'); // OWNER
    const elton = makeUser('elton@betterwaymortgages.com'); // OPERATIONS_MANAGER (Main Manager)
    const reshma = makeUser('reshma@betterwaymortgages.com'); // ADVISOR

    // 1a. Add single cold calling number with dedicated remarks column + schedule follow-up
    const row = await addColdCallRow(
      {
        phoneNumber: '+971 50 912 4401',
        contactName: 'Kareem Mansour',
        remarks: 'Buying 2BR in Creek Harbour — wants 80% LTV fixed 3yr',
        status: 'Follow-Up Required',
        followUpDate: '2026-12-08',
        followUpTime: '14:30',
        followUpCondition: 'Call after viewing at 2pm',
      },
      asif,
    );
    expect(row.phoneNumber).toBe('+971 50 912 4401');
    expect(row.remarks).toContain('Creek Harbour');
    expect(isFollowUpColdCall(row)).toBe(true);

    // 1b. Bulk paste cold calling numbers with pipe-delimited remarks
    const bulk = await bulkAddColdCallRows(
      '+971 55 111 2233 | Nadia Farid | Refinance villa in Arabian Ranches\n+971 52 998 1122 | Samer | Needs callback Friday',
      'Dubai Villa List',
      asif,
    );
    expect(bulk).toHaveLength(2);
    expect(bulk[0].remarks).toContain('Arabian Ranches');

    // Update remarks inline
    const updatedRow = await updateColdCallRow(row.id, { remarks: 'Confirmed salary AED 55k, ready to proceed' }, asif);
    expect(updatedRow.remarks).toContain('AED 55k');

    // 1c. Convert Cold Call -> Permanent Ref # Lead
    const converted = await convertColdCallToLead(
      row.id,
      {
        contactName: 'Kareem Mansour',
        contactEmail: 'kareem@emaar-client.ae',
        community: 'Dubai Creek Harbour',
        propertyPriceAed: 2_800_000,
        monthlyIncomeAed: 55_000,
      },
      asif,
    );
    expect(converted.lead.reference_code).toMatch(/^BW-REF-\d{4}-[A-HJKMNP-Z2-9]{6}$/);
    expect(converted.lead.source_channel).toBe('Cold Calling');
    expect(classifyLeadStatus(converted.lead.status)).toBe('ONGOING');
    expect(converted.coldCall.generatedLeadRef).toBe(converted.lead.reference_code);
    expect(converted.coldCall.status).toBe('Interested - Lead Generated');

    // 1d. Add lead from non-cold-calling source (Property Finder) & cancel it with mandatory notice + reason
    const pfLead = await createUnifiedLead(
      {
        contactName: 'Zainab Al Hashimi',
        contactPhone: '+971 50 334 9900',
        sourceChannel: 'Property Finder',
        community: 'Palm Jumeirah',
        propertyPriceAed: 6_500_000,
        monthlyIncomeAed: 95_000,
      },
      asif,
    );
    expect(pfLead.reference_code).toMatch(/^BW-REF-\d{4}-[A-HJKMNP-Z2-9]{6}$/);
    expect(pfLead.reference_code).not.toBe(converted.lead.reference_code);

    const cancelled = await updateUnifiedLead(
      pfLead.id,
      {
        status: 'Cancelled',
        statusNotice: 'Client postponed purchase to Q3 2027',
        cancellationReason: 'Buyer decided to pay cash instead of mortgage',
      },
      asif,
    );
    expect(classifyLeadStatus(cancelled.status)).toBe('CANCELLED_LOST');
    expect(cancelled.cancellation_reason).toContain('pay cash');
    // Permanent Ref # NEVER changes on status update
    expect(cancelled.reference_code).toBe(pfLead.reference_code);

    // 1e. Creator + Main Manager + Owner visibility
    expect(canViewAllLeadStatuses(warda.role)).toBe(true);
    expect(canViewAllLeadStatuses(elton.role)).toBe(true);
    expect(canViewAllLeadStatuses(asif.role)).toBe(false);

    const asifVisible = await listUnifiedLeadsForUser(asif);
    const eltonVisible = await listUnifiedLeadsForUser(elton);
    const wardaVisible = await listUnifiedLeadsForUser(warda);
    const reshmaVisible = await listUnifiedLeadsForUser(reshma);

    expect(asifVisible.some((l) => l.reference_code === converted.lead.reference_code)).toBe(true);
    expect(eltonVisible.some((l) => l.reference_code === converted.lead.reference_code)).toBe(true);
    expect(wardaVisible.some((l) => l.reference_code === converted.lead.reference_code)).toBe(true);
    expect(reshmaVisible.some((l) => l.reference_code === converted.lead.reference_code)).toBe(false);

    // 1f. Proceed to Case Login carrying the EXACT same permanent Ref # AND neglecting Co-Borrower
    const caseLogin = await createCaseLogin(asif, {
      preferredRefId: converted.lead.reference_code,
      leadChannel: 'Cold Calling',
      hasCoBorrower: false,
      coBorrower: null,
      propertyDetails: {
        emirate: 'Dubai',
        community: 'Dubai Creek Harbour',
        projectOrBuilding: 'Creek Palace',
        propertyType: 'Apartment',
        transactionType: 'Resale Purchase (Secondary)',
        isFirstHome: true,
        isOffPlan: false,
        propertyValueAed: 2_800_000,
        requestedLoanAed: 2_240_000,
        ltvPct: 80,
        tenureYears: 25,
        preferredBanks: ['Emirates NBD'],
      },
      mainApplicant: {
        fullName: 'Kareem Mansour',
        workEmail: 'kareem.mansour@difc-firm.ae',
        personalEmail: 'kareem@gmail.com',
        phone: '+971 50 912 4401',
        nationality: 'Lebanese',
        emiratesId: '784-1988-1122334-1',
        passportNo: 'LB992811',
        ageYears: 37,
        residency: 'expat_resident',
        employmentType: 'salaried',
        employerOrCompanyName: 'DIFC Advisory',
        designationOrActivity: 'VP',
        companySharePct: 0,
        monthlyIncomeAed: 55_000,
        annualTurnover12mAed: 0,
        industryMarginPct: 0,
        existingEmisAed: 0,
        creditCardLimitsAed: 25_000,
        lengthOfServiceOrBusinessYears: 4,
      },
    });
    expect(caseLogin.record.refId).toBe(converted.lead.reference_code);
    expect(caseLogin.record.coBorrower).toBeNull();
    expect(caseLogin.record.documents.some((d) => d.owner === 'co_borrower')).toBe(false);

    // Unified lead automatically synced to Logged In with same Ref #
    const refreshedLead = await findUnifiedLeadByRef(converted.lead.reference_code);
    expect(refreshedLead?.status).toBe('Logged In');
    expect(classifyLeadStatus(refreshedLead?.status)).toBe('ONGOING');
  });

  it('2. Mortgage Desk Proposal supports Processing Fee % + VAT modes (add_vat / vat_inclusive / no_vat), Custom Flat AED, Waived, Custom Bank & Custom Extra Fees', () => {
    const optPctAddVat = {
      ...bankOptionDefaults('ENBD', 'STL', 80, 300),
      processingFeeMode: 'percent' as const,
      processingFeePct: 1,
      processingFeeMinAed: 0,
      processingFeeVatMode: 'add_vat' as const,
    };
    const optCustomFlatInclVat = {
      ...bankOptionDefaults('CUSTOM_2', 'STL', 80, 300),
      customBankName: 'Private Boutique Lender',
      processingFeeMode: 'custom_flat' as const,
      processingFeeCustomAed: 10_500,
      processingFeeVatMode: 'vat_inclusive' as const,
    };
    const optWaived = {
      ...bankOptionDefaults('ADIB', 'STL', 80, 300),
      processingFeeMode: 'waived' as const,
    };

    const res = calculateProposal({
      propertyValueAed: 2_000_000, // 80% LTV = 1,600,000 loan
      residency: 'UAE Resident (Expat)',
      employment: 'Salaried',
      transactionType: 'Resale',
      firstProperty: true,
      fees: {
        ...DEFAULT_FEES,
        vatPct: 5,
        customFees: [
          { id: 'cf_noc', label: 'Developer NOC Fee', mode: 'fixed', value: 1_500, addVat: true },
          { id: 'cf_conv', label: 'Custom Advisory Admin', mode: 'pct_loan', value: 0.1, addVat: false },
        ],
      },
      partPaymentAed: 0,
      partPaymentMonth: 12,
      otherLoanEmiAed: 0,
      options: [optPctAddVat, optCustomFlatInclVat, optWaived],
    });

    expect(res.ready).toBe(true);
    const r0 = res.outcomes[0]!.ok ? res.outcomes[0]!.result : null;
    const r1 = res.outcomes[1]!.ok ? res.outcomes[1]!.result : null;
    const r2 = res.outcomes[2]!.ok ? res.outcomes[2]!.result : null;
    expect(r0 && r1 && r2).toBeTruthy();

    // Option 1: 1% of 1,600,000 = 16,000 base + 5% VAT (800) = 16,800
    expect(r0!.processingFeeBaseAed).toBe(16_000);
    expect(r0!.processingFeeVatAed).toBe(800);
    expect(r0!.processingFeeAed).toBe(16_800);

    // Option 2: Custom Bank + Custom Flat AED 10,500 VAT-inclusive -> 10,000 base + 500 VAT = 10,500
    expect(r1!.bank.name).toBe('Private Boutique Lender');
    expect(r1!.processingFeeBaseAed).toBe(10_000);
    expect(r1!.processingFeeVatAed).toBe(500);
    expect(r1!.processingFeeAed).toBe(10_500);

    // Option 3: Waived -> AED 0
    expect(r2!.processingFeeAed).toBe(0);

    // Custom extra fee lines present in costLines
    const nocLine = r0!.costLines.find((c) => c.label === 'Developer NOC Fee');
    expect(nocLine?.amountAed).toBe(1_575); // 1500 + 5% VAT
    const pctLoanLine = r0!.costLines.find((c) => c.label === 'Custom Advisory Admin');
    expect(pctLoanLine?.amountAed).toBe(1_600); // 0.1% of 1,600,000
  });

  it('3. Eligibility engine dynamically recalculates under editable Stress Rate, DBR Cap, Card Factor, LTV Cap & Bonus/Rental overrides', () => {
    const baseInput: EligibilityInput = {
      monthlyIncomeAed: 28_000,
      propertyValueAed: 2_500_000,
      existingEmisAed: 1_000,
      creditCardLimitsAed: 40_000,
      residency: 'expat_resident',
      employment: 'salaried',
      firstProperty: true,
      preference: 'all',
      tenureYears: 25,
      ageYears: 35,
    };

    const standardSummary = buildEligibilitySummary(baseInput, evaluateBanks(baseInput));
    expect(standardSummary.appliedRules.hasCustomOverrides).toBe(false);
    expect(standardSummary.appliedRules.stressAddPct).toBe(2);
    expect(standardSummary.appliedRules.dbrCapPct).toBe(50);

    // Raise stress rate to Fixed 9.5% -> materially reduces max eligible loan
    const highStressInput: EligibilityInput = {
      ...baseInput,
      stressMode: 'fixed',
      customStressRatePct: 9.5,
    };
    const highStressSummary = buildEligibilitySummary(highStressInput, evaluateBanks(highStressInput));
    expect(highStressSummary.appliedRules.hasCustomOverrides).toBe(true);
    expect(highStressSummary.recommendedStressRatePct).toBe(9.5);
    expect(highStressSummary.recommendedLoanAed).toBeLessThan(standardSummary.recommendedLoanAed);

    // Lower DBR cap to 20% with high card factor (10%) -> forces NOT ELIGIBLE
    const strictInput: EligibilityInput = {
      ...baseInput,
      existingEmisAed: 4_000,
      dbrCapPct: 20,
      cardLimitFactorPct: 10, // 10% of 40k = 4k -> existing debt 8k / 28k = 28.6% > 20% cap
    };
    const strictSummary = buildEligibilitySummary(strictInput, evaluateBanks(strictInput));
    expect(strictSummary.overallStatus).toBe('Not Eligible');
    expect(strictSummary.recommendedLoanAed).toBe(0);
    expect(strictSummary.appliedRules.dbrCapPct).toBe(20);
    expect(strictSummary.appliedRules.cardLimitFactorPct).toBe(10);

    // Overrides looser than CBUAE (90% LTV, 65% DBR, 0.5% stress buffer) are ignored: the verdict
    // a client sees can never rest on a cap the regulations do not allow.
    const customLtvInput: EligibilityInput = {
      ...baseInput,
      monthlyIncomeAed: 80_000,
      stressAddPct: 0.5,
      dbrCapPct: 65,
      customLtvCapPct: 90,
    };
    const customLtvSummary = buildEligibilitySummary(customLtvInput, evaluateBanks(customLtvInput));
    expect(customLtvSummary.ltvCapPct).toBe(80);
    expect(customLtvSummary.appliedRules.dbrCapPct).toBe(50);
    expect(customLtvSummary.appliedRules.stressAddPct).toBe(2);
    expect(customLtvSummary.recommendedLoanAed).toBeLessThanOrEqual(2_000_000);

    // A stricter LTV override (60%) is still applied.
    const tighterLtvInput: EligibilityInput = { ...baseInput, monthlyIncomeAed: 80_000, customLtvCapPct: 60 };
    const tighterLtvSummary = buildEligibilitySummary(tighterLtvInput, evaluateBanks(tighterLtvInput));
    expect(tighterLtvSummary.ltvCapPct).toBe(60);
  });

  it('4. UI & Shell contracts: popup replaces sidebar, compact/full expenses hub, no daily tasks/closings sticky, shining red/green eligibility & dashboard monitor', () => {
    const osShellSrc = fs.readFileSync(path.join(root, 'src/components/os/OsShell.tsx'), 'utf8');
    expect(osShellSrc).toContain('WorkspaceNavigatorPopup');
    expect(osShellSrc).toContain('What Is Going On Now');
    expect(osShellSrc).not.toContain('<AppSidebar');

    const homePageSrc = fs.readFileSync(path.join(root, 'src/app/os/page.tsx'), 'utf8');
    expect(homePageSrc).toContain('mode="compact"');
    expect(homePageSrc).toContain('/os/expenses');
    expect(homePageSrc).toContain('Pinned Mortgage Workflow');

    const expensesPageSrc = fs.readFileSync(path.join(root, 'src/app/os/expenses/page.tsx'), 'utf8');
    expect(expensesPageSrc).toContain('mode="full"');

    const dashboardSrc = fs.readFileSync(path.join(root, 'src/app/os/dashboard/page.tsx'), 'utf8');
    expect(dashboardSrc).toContain('bw-shine-green');
    expect(dashboardSrc).toContain('bw-shine-red');
    expect(dashboardSrc).toContain('Live Lead Status Monitor');

    const eligUiSrc = fs.readFileSync(path.join(root, 'src/components/workspace/EligibilityTab.tsx'), 'utf8');
    expect(eligUiSrc).toContain('bw-shine-red');
    expect(eligUiSrc).toContain('bw-shine-green');
    expect(eligUiSrc).toContain('Editable Stress Rate');
    expect(eligUiSrc).toContain('NOT ELIGIBLE');

    const propUiSrc = fs.readFileSync(path.join(root, 'src/components/workspace/ProposalStudioTab.tsx'), 'utf8');
    expect(propUiSrc).toContain('Processing Fee %');
    expect(propUiSrc).toContain('Custom Flat AED');
    expect(propUiSrc).toContain('Custom Bank');
    expect(propUiSrc).toContain('Add Custom Fee');
  });
});
