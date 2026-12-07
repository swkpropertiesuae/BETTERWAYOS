import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/domain/types';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';
import {
  calculateAssessedMonthlyIncome,
  calculateBuyoutSavings,
  calculateCbuaeEligibility,
} from '@/lib/domain/cbuae-math';
import {
  calcBuyToLetYieldAndDscr,
  calcUpfrontCashToClose,
} from '@/lib/domain/uae-calculators';
import {
  evaluateSpreadsheetCell,
  type AgentCommission,
  type Invoice,
} from '@/lib/office/types';
import { upsertRecord } from '@/lib/office/store';
import { analyzeBankMailMessage } from '@/lib/case-logins/mail-analyzer';
import { deriveCorporateStageFromBanks } from '@/lib/case-logins/corporate-helpers';
import {
  activateClientPortalAccount,
  createCaseLogin,
  resetCaseLoginsLocalStoreForTest,
  updateCaseLoginByStaff,
  uploadDocumentFromClientPortal,
} from '@/lib/case-logins/store';
import { generateMohreWpsSif, validateCorporateAccountChannel } from '@/lib/compliance/statutory';
import { normalizeCbuaeDate } from '@/lib/rates/live-eibor-engine';
import { normalizePhone, parseBulkLeadText } from '@/lib/ai/bulk-parser';
import { scrubPiiForLlm } from '@/lib/ai/pii-shield';
import { buildDeterministicModeResponse } from '@/lib/ai/free-llm-router';
import { maskPhoneNumber } from '@/lib/auth/masking';
import { saveWebsiteSyncConfig } from '@/lib/cms/website-forms';
import type { BankLoginApplication, CreateCaseLoginInput } from '@/lib/case-logins/types';

function makeRosterUser(email: string): SessionUser {
  const s = OFFICIAL_ROSTER.find((u) => u.email.toLowerCase() === email.toLowerCase());
  if (!s) throw new Error(`Missing staff seed for ${email}`);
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

const settingsStore = new Map<string, unknown>();

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: async () => ({
    from: (table: string) => {
      if (table !== 'app_settings') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }), limit: async () => ({ data: [], error: null }) }) }),
          insert: async () => ({ data: null, error: null }),
          upsert: async () => ({ data: null, error: null }),
          delete: () => ({ eq: async () => ({ data: null, error: null }) }),
        };
      }
      let eqKey: string | null = null;
      let likePrefix: string | null = null;
      const builder: any = {
        select: () => builder,
        eq: (col: string, val: string) => {
          if (col === 'key') eqKey = val;
          return builder;
        },
        like: (col: string, pat: string) => {
          if (col === 'key') likePrefix = pat.replace(/%$/, '');
          return builder;
        },
        order: () => builder,
        range: async (from: number, to: number) => {
          const data: Array<{ key: string; value: unknown }> = [];
          for (const [k, v] of settingsStore.entries()) {
            if (likePrefix === null || k.startsWith(likePrefix)) data.push({ key: k, value: v });
          }
          data.sort((a, b) => a.key.localeCompare(b.key));
          return { data: data.slice(from, to + 1), error: null };
        },
        limit: async () => {
          const data: Array<{ key: string; value: unknown }> = [];
          for (const [k, v] of settingsStore.entries()) {
            if (likePrefix === null || k.startsWith(likePrefix)) {
              data.push({ key: k, value: v });
            }
          }
          return { data, error: null };
        },
        maybeSingle: async () => {
          if (eqKey && settingsStore.has(eqKey)) {
            return { data: { key: eqKey, value: settingsStore.get(eqKey) }, error: null };
          }
          return { data: null, error: null };
        },
        upsert: async (payload: any) => {
          const rows = Array.isArray(payload) ? payload : [payload];
          for (const r of rows) {
            if (r?.key) settingsStore.set(String(r.key), r.value);
          }
          return { data: null, error: null };
        },
        delete: () => ({
          eq: async (_col: string, val: string) => {
            settingsStore.delete(val);
            return { data: null, error: null };
          },
        }),
      };
      return builder;
    },
  }),
}));

describe('Wave 2 Deep Integrity, Math, Multi-Bank & Compliance Hardening', () => {
  beforeEach(() => {
    settingsStore.clear();
    resetCaseLoginsLocalStoreForTest();
    process.env.NEXT_PUBLIC_SUPABASE_URL = '';
    process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  });

  describe('1. CBUAE 2026 Underwriting Math & Buyout Edge Cases', () => {
    it('honors explicit companySharePct: 0 instead of silently defaulting to 100%', () => {
      const res = calculateAssessedMonthlyIncome({
        residency: 'expat_resident',
        borrowerProfile: 'self_employed_full',
        selfEmployedMethod: 'turnover_12m',
        monthlyIncomeAed: 0,
        annualCompanyTurnover12mAed: 6_000_000,
        industryMarginPct: 15,
        companySharePct: 0,
      });
      expect(res.assessedMonthlyIncomeAed).toBe(0);
    });

    it('assesses Year-2 audited net loss/zero conservatively instead of falling back to Year-1 profit', () => {
      const res = calculateAssessedMonthlyIncome({
        residency: 'expat_resident',
        borrowerProfile: 'self_employed_full',
        selfEmployedMethod: 'audited_net_profit',
        monthlyIncomeAed: 0,
        netProfitYear1Aed: 800_000,
        netProfitYear2Aed: -120_000,
        companySharePct: 100,
      });
      expect(res.assessedMonthlyIncomeAed).toBe(0);
      expect(res.policyWarnings.some((w) => w.includes('loss/zero'))).toBe(true);
    });

    it('caps Non-Resident Self-Employed Low-Doc LTV at 60% and rejects applicants under age 21', () => {
      const underage = calculateCbuaeEligibility({
        propertyPriceAed: 2_000_000,
        monthlyIncomeAed: 50_000,
        existingEmisAed: 0,
        creditCardLimitsAed: 0,
        residency: 'expat_resident',
        borrowerProfile: 'salaried',
        ageYears: 19,
        isFirstHome: true,
      });
      expect(underage.eligible).toBe(false);
      expect(underage.eligibleLoanAed).toBe(0);
      expect(underage.reasons.some((r) => r.includes('21'))).toBe(true);

      const nrLowDoc = calculateCbuaeEligibility({
        propertyPriceAed: 3_000_000,
        monthlyIncomeAed: 60_000,
        existingEmisAed: 0,
        creditCardLimitsAed: 0,
        residency: 'non_resident',
        borrowerProfile: 'non_resident_self_employed',
        selfEmployedMethod: 'bank_credits_low_doc',
        avgMonthlyBankCreditsAed: 80_000,
        ageYears: 38,
        isFirstHome: true,
      });
      expect(nrLowDoc.maxLtvPct).toBeLessThanOrEqual(60);
    });

    it('flags requestedLoanAed exceeding income-multiple cap and computes negative 5Y net buyout savings when newRate > currentRate', () => {
      const multExceeded = calculateCbuaeEligibility({
        propertyPriceAed: 5_000_000,
        monthlyIncomeAed: 30_000,
        existingEmisAed: 0,
        creditCardLimitsAed: 0,
        residency: 'expat_resident',
        borrowerProfile: 'salaried',
        ageYears: 32,
        isFirstHome: true,
        requestedLoanAed: 3_500_000,
      });
      expect(multExceeded.requestedLoanAed).toBeGreaterThan(multExceeded.maxLoanByIncomeMultipleAed);
      expect(multExceeded.eligible).toBe(false);

      const worseBuyout = calculateBuyoutSavings({
        outstandingBalanceAed: 2_000_000,
        currentRatePct: 3.75,
        newRatePct: 5.5,
        remainingYears: 20,
      });
      expect(worseBuyout.monthlySavingsAed).toBe(0);
      expect(worseBuyout.fiveYearNetSavingsAed).toBeLessThan(0);

      const zeroBal = calculateBuyoutSavings({
        outstandingBalanceAed: 0,
        currentRatePct: 5,
        newRatePct: 3.9,
        remainingYears: 20,
      });
      expect(zeroBal.switchingCostsAed).toBe(0);
      expect(zeroBal.fiveYearNetSavingsAed).toBe(0);
    });
  });

  describe('2. UAE Calculators & Spreadsheet Engine Guards', () => {
    it('caps fee financing at actual upfront closing fees so mandatory down payment is never eroded', () => {
      const cash = calcUpfrontCashToClose({
        emirate: 'Abu Dhabi (ADM)',
        propertyPriceAed: 2_000_000,
        ltvPct: 80,
        processingFeePct: 0,
        valuationFeeAed: 2_500,
        agencyFeePct: 0,
        feeFinancePct: 8,
      });
      expect(cash.feeFinanceAddedAed).toBeLessThanOrEqual(cash.totalFeesAed);
      expect(cash.netUpfrontCashAed).toBeGreaterThanOrEqual(cash.downPaymentAed);
    });

    it('preserves negative NOI in Buy-to-Let yield and reports Debt-Free verdict at 0% LTV', () => {
      const negNoi = calcBuyToLetYieldAndDscr({
        propertyPriceAed: 2_000_000,
        annualRentAed: 30_000,
        sizeSqft: 2_500,
        serviceChargePerSqftAed: 20,
        vacancyAndMaintPct: 10,
        ltvPct: 0,
        interestRatePct: 4.2,
        tenureYears: 20,
      });
      expect(negNoi.netOperatingIncomeAed).toBeLessThan(0);
      expect(negNoi.netYieldPct).toBeLessThan(0);
      expect(negNoi.dscrVerdict).toBe('Negative Operating Cashflow');

      const cashDeal = calcBuyToLetYieldAndDscr({
        propertyPriceAed: 2_000_000,
        annualRentAed: 160_000,
        sizeSqft: 1_200,
        serviceChargePerSqftAed: 15,
        vacancyAndMaintPct: 5,
        ltvPct: 0,
        interestRatePct: 4.2,
        tenureYears: 20,
      });
      expect(cashDeal.dscrVerdict).toBe('Debt-Free Cash Purchase (No Mortgage)');
    });

    it('counts explicit numeric 0 in COUNT/MIN while ignoring blank cells and caps pathological ranges at 10,000 cells', () => {
      const sheet = [
        ['0', '', 'Label', '25'],
        ['-5', '10', '', ''],
      ];
      expect(evaluateSpreadsheetCell('=COUNT(A1:D2)', sheet)).toBe('4');
      expect(evaluateSpreadsheetCell('=MIN(A1:D1)', sheet)).toBe('0');
      expect(evaluateSpreadsheetCell('=MIN(A1:D2)', sheet)).toBe('-5');

      const hugeRows = Array.from({ length: 600 }, () => Array.from({ length: 40 }, () => '1'));
      const capped = Number(evaluateSpreadsheetCell('=COUNT(A1:AN600)', hugeRows).replace(/,/g, ''));
      expect(capped).toBe(10_000);
    });
  });

  describe('3. Multi-Bank Mail Analyzer, Corporate Stage Rollup & Client Portal Locks', () => {
    it('classifies negated pre-approval doc queries as ADDITIONAL_DOCS_REQUESTED and conditional AIPs as PRE_APPROVAL_ISSUED', () => {
      const negated = analyzeBankMailMessage({
        direction: 'INBOUND_FROM_BANK',
        bankName: 'Emirates NBD',
        caseRefId: 'BW-LGN-2026-9001',
        clientName: 'Kareem Al Nuaimi',
        subject: 'Re: [BW-LGN-2026-9001] Credit Query',
        body: 'Before pre-approval, please provide: 1. Updated Salary Certificate 2. Latest 6 months bank statements.',
      });
      expect(negated.intent).toBe('ADDITIONAL_DOCS_REQUESTED');
      expect(negated.sentiment).toBe('ACTION_REQUIRED');

      const approvedSubjectToVal = analyzeBankMailMessage({
        direction: 'INBOUND_FROM_BANK',
        bankName: 'ADIB',
        caseRefId: 'BW-LGN-2026-9001',
        clientName: 'Kareem Al Nuaimi',
        subject: 'Re: [BW-LGN-2026-9001] Pre-Approval Issued',
        body: 'Application is pre-approved up to AED 2,800,000 subject to property valuation and title deed verification.',
      });
      expect(approvedSubjectToVal.intent).toBe('PRE_APPROVAL_ISSUED');
      expect(approvedSubjectToVal.sentiment).toBe('POSITIVE');
    });

    it('derives BANK_REVERT_DOCS_REQUESTED when all submitted bank logins are Declined so cases never appear active', () => {
      const declinedBanks: BankLoginApplication[] = [
        {
          id: 'bl-1',
          caseRefId: 'BW-LGN-2026-9002',
          bankName: 'Emirates NBD',
          bankRmName: 'ENBD Desk',
          bankEmail: 'mortgages@emiratesnbd.com',
          productType: '3Y Fixed',
          ratePct: 3.99,
          loanAmountAed: 2_400_000,
          status: 'Declined',
          appliedByUserId: 'USR-04',
          appliedByName: 'Elton Frank',
          appliedAt: new Date().toISOString(),
          documentsSnapshotCount: 6,
          informationSheetAttached: true,
          notes: '',
        },
      ];
      expect(
        deriveCorporateStageFromBanks({
          bankLogins: declinedBanks,
          bankAdditionalDocRequests: [],
          bankMailThread: [],
        }),
      ).toBe('BANK_REVERT_DOCS_REQUESTED');
    });

    it('blocks duplicate active bankLoginViaMail to the same bank and blocks overwriting Verified documents from Client Portal', async () => {
      const tm = makeRosterUser('daniel@betterwaymortgages.com');
      const ops = makeRosterUser('elton@betterwaymortgages.com');
      const input: CreateCaseLoginInput = {
        leadChannel: 'Direct',
        propertyDetails: {
          emirate: 'Dubai',
          community: 'Dubai Hills Estate',
          projectOrBuilding: 'Park Heights',
          propertyType: 'Apartment',
          transactionType: 'Resale Purchase (Secondary)',
          isFirstHome: true,
          isOffPlan: false,
          propertyValueAed: 2_500_000,
          requestedLoanAed: 2_000_000,
          ltvPct: 80,
          tenureYears: 25,
          preferredBanks: ['Emirates NBD', 'ADIB'],
        },
        mainApplicant: {
          fullName: 'Kareem Al Nuaimi',
          workEmail: 'kareem@company.ae',
          personalEmail: 'kareem@gmail.com',
          phone: '+971501112233',
          nationality: 'UAE',
          emiratesId: '784-1990-1234567-1',
          passportNo: 'N1234567',
          ageYears: 34,
          residency: 'uae_national',
          employmentType: 'salaried',
          employerOrCompanyName: 'ADNOC',
          designationOrActivity: 'Lead Engineer',
          companySharePct: 0,
          monthlyIncomeAed: 48_000,
          annualTurnover12mAed: 0,
          industryMarginPct: 15,
          existingEmisAed: 0,
          creditCardLimitsAed: 20_000,
          lengthOfServiceOrBusinessYears: 6,
        },
        hasCoBorrower: false,
        coBorrower: null,
      };

      const created = await createCaseLogin(tm, input);
      const firstDoc = created.record.documents[0]!;

      // Verify firstDoc as Operations Manager
      await updateCaseLoginByStaff(ops, created.record.id, {
        documentUpdate: {
          docId: firstDoc.id,
          status: 'verified',
          fileName: 'verified_eid.pdf',
        },
      });
      await updateCaseLoginByStaff(ops, created.record.id, {
        opsReview: { decision: 'APPROVED', remarks: 'Ready for bank submission' },
      });

      // First Bank Login to Emirates NBD succeeds
      await updateCaseLoginByStaff(ops, created.record.id, {
        bankLoginViaMail: {
          bankName: 'Emirates NBD',
          bankEmail: 'mortgages@emiratesnbd.com',
          productType: '3Y Fixed',
          ratePct: 3.99,
          loanAmountAed: 2_000_000,
        },
      });

      // Duplicate active Bank Login to Emirates NBD must throw CONFLICT
      await expect(
        updateCaseLoginByStaff(ops, created.record.id, {
          bankLoginViaMail: {
            bankName: 'Emirates NBD',
            bankEmail: 'mortgages@emiratesnbd.com',
            productType: '3Y Fixed',
            ratePct: 3.99,
            loanAmountAed: 2_000_000,
          },
        }),
      ).rejects.toThrow(/CONFLICT/i);

      // Activate Client Portal and verify that overwriting a Verified document throws CONFLICT
      await activateClientPortalAccount({
        refId: created.record.refId,
        tempPassword: created.clientPortalProvisioned.tempPassword,
        newPassword: 'StrongPortal#2026!',
      });
      const nowSec = Math.floor(Date.now() / 1000);
      await expect(
        uploadDocumentFromClientPortal(
          {
            kind: 'CLIENT_PORTAL',
            caseLoginId: created.record.id,
            refId: created.record.refId,
            iat: nowSec,
            exp: nowSec + 3600,
          },
          {
            targetCaseLoginId: created.record.id,
            docId: firstDoc.id,
            fileName: 'tampered_eid.pdf',
            fileSizeBytes: 12_000,
            mimeType: 'application/pdf',
          },
        ),
      ).rejects.toThrow(/CONFLICT/i);
    });
  });

  describe('4. Office Ledger Immutability, Statutory WPS, PII, Masking & SSRF', () => {
    it('enforces Paid FTA invoice immutability and blocks commission overpayments in office/store', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';
      const owner = makeRosterUser('warda@betterwaymortgages.com');

      const paidInvoice: Invoice = {
        id: 'inv-paid-1',
        kind: 'Tax Invoice',
        number: 'BW-INV-2026-0901',
        issueDate: '2026-12-01',
        supplyDate: '2026-12-01',
        dueDate: '2026-12-15',
        currency: 'AED',
        status: 'Paid',
        seller: { name: 'Betterway Mortgages LLC', company: 'Betterway Mortgages LLC', trn: '100000000000003', address: 'Oud Metha, Dubai', contactPerson: '', phone: '', email: '' },
        client: { name: 'Emirates NBD', company: 'Emirates NBD PJSC', trn: '', address: 'Dubai', contactPerson: '', phone: '', email: '' },
        payTo: { accountName: 'Betterway Mortgages LLC', bankName: 'ENBD', branch: '', accountNumber: '', iban: '', swift: '', ifsc: '', country: 'UAE', currency: 'AED' },
        clientBank: { accountName: '', bankName: '', branch: '', accountNumber: '', iban: '', swift: '', ifsc: '', country: 'UAE', currency: 'AED' },
        lines: [{ id: 'ln-1', description: 'Bank DSA Commission', qty: 1, rate: 20_000, vatPct: 5 }],
        notes: '',
        terms: '',
        extra: {},
        createdBy: owner.id,
        createdAt: '',
        updatedAt: '',
      };

      await upsertRecord('invoices', owner, paidInvoice as unknown as { id: string } & Record<string, unknown>);

      // Attempting to mutate the taxable total of a Paid invoice must reject with CONFLICT
      await expect(
        upsertRecord('invoices', owner, {
          ...paidInvoice,
          lines: [{ id: 'ln-1', description: 'Tampered Commission', qty: 1, rate: 35_000, vatPct: 5 }],
        } as unknown as { id: string } & Record<string, unknown>),
      ).rejects.toThrow(/CONFLICT/i);

      const overpaidCommission: AgentCommission = {
        id: 'com-over-1',
        agentName: 'RERA Partner',
        agentType: 'External agent',
        agentCompany: 'Prime Realty',
        agentPhone: '+971501234567',
        agentEmail: 'partner@primerealty.ae',
        agentUserId: '',
        agentBank: { accountName: '', bankName: '', branch: '', accountNumber: '', iban: '', swift: '', ifsc: '', country: 'UAE', currency: 'AED' },
        clientName: 'Tariq',
        caseRef: 'BW-LGN-2026-0100',
        bank: 'ADIB',
        dealDate: '2026-12-01',
        loanAmount: 2_000_000,
        commissionPct: 0,
        commissionAmount: 10_000,
        vatPct: 5,
        currency: 'AED',
        status: 'Pending',
        payments: [
          { id: 'p-1', date: '2026-12-02', amount: 11_000, method: 'Bank transfer', reference: 'TX-1', note: '' },
        ],
        notes: '',
        extra: {},
        createdBy: owner.id,
        createdAt: '',
        updatedAt: '',
      };

      // Gross is 10,500 AED incl. 5% VAT, so paying 11,000 AED must reject
      await expect(
        upsertRecord('commissions', owner, overpaidCommission as unknown as { id: string } & Record<string, unknown>),
      ).rejects.toThrow(/cannot exceed gross commission/i);
    });

    it('uses exact calendar month-end days and integer fils totals in MOHRE WPS SIF and validates corporate IBAN bounds', () => {
      const sifDec = generateMohreWpsSif('1193921000000', '2026-12', [
        { molId: '12345678901234', routingCode: '302620122', iban: 'AE070331234567890123456', fixedAed: 10000.1, variableAed: 2000.2 },
        { molId: '12345678901235', routingCode: '302620122', iban: 'AE070331234567890123457', fixedAed: 5000.05, variableAed: 0.05 },
      ]);
      expect(sifDec).toContain('2026-12-01,2026-12-31,31,');
      expect(sifDec).toContain(',17000.40,AED,Betterway Mortgages LLC');

      const sifFeb = generateMohreWpsSif('1193921000000', '2026-02', [
        { molId: '12345678901234', routingCode: '302620122', iban: 'AE070331234567890123456', fixedAed: 12000, variableAed: 0 },
      ]);
      expect(sifFeb).toContain('2026-02-01,2026-02-28,28,');

      expect(() =>
        validateCorporateAccountChannel({
          payeeAccountType: 'CORPORATE',
          destinationIban: 'AE000000000000000000000',
          ornVerified: true,
          bankLetterVerified: true,
        }),
      ).toThrow(/CORPORATE_ACCOUNT_REQUIRED/);
    });

    it('rejects impossible calendar dates in normalizeCbuaeDate, parses 850K & 9-digit phones, counts redacted PII tokens, masks 00971/05X phones, and blocks SSRF sync URLs', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key';

      expect(normalizeCbuaeDate('31/02/2026')).toBeNull();
      expect(normalizeCbuaeDate('2026-02-29')).toBeNull();
      expect(normalizeCbuaeDate('05/12/2026')).toBe('2026-12-05');

      expect(normalizePhone('501234567')).toBe('+971501234567');
      const parsed = parseBulkLeadText('Zayd Al Maktoum, 501234567, JVC, 850K');
      expect(parsed.items).toHaveLength(1);
      expect(parsed.items[0]?.normalizedPhone).toBe('+971501234567');
      expect(parsed.items[0]?.propertyPriceAed).toBe(850_000);

      const scrubbed = scrubPiiForLlm('EID 784-1992-1234567-1, IBAN AE070331234567890123456, Phone +971501234567');
      const aiDoc = buildDeterministicModeResponse('doc_analyzer', scrubbed.sanitized, '', 24, 12);
      expect(aiDoc).toContain('1 Emirates ID(s), 1 IBAN(s), 1 Phone(s) masked');

      expect(maskPhoneNumber('00971501234567')).toBe('+971 50 ••• •567');
      expect(maskPhoneNumber('0501234567')).toBe('+971 50 ••• •567');
      expect(maskPhoneNumber('501234567')).toBe('+971 50 ••• •567');

      await expect(saveWebsiteSyncConfig({ websiteUrl: 'http://127.0.0.1:3000' }, 'USR-01')).rejects.toThrow(/HTTPS/i);
      await expect(saveWebsiteSyncConfig({ websiteUrl: 'https://192.168.1.10' }, 'USR-01')).rejects.toThrow(/HTTPS/i);
    });
  });
});
