import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isAllowedUploadFileName,
  sanitizeSafeHref,
  sanitizeSafeHtml,
  sanitizeSpreadsheetCell,
} from '@/lib/security/guards';
import {
  calculateAssessedMonthlyIncome,
  calculateCbuaeEligibility,
} from '@/lib/domain/cbuae-math';
import { buildEligibilitySummary, evaluateBanks, type EligibilityInput } from '@/lib/domain/eligibility';
import { calcUpfrontCashToClose } from '@/lib/domain/uae-calculators';
import { mergeEiborTenors, parseExternalEiborJson } from '@/lib/rates/live-eibor-engine';
import { parseBulkLeadText } from '@/lib/ai/bulk-parser';
import { summarizeChequeLedger, type ChequeLedgerRow } from '@/lib/workspace/domain';
import { addUaeBusinessDays, aedAmountToWords } from '@/lib/utilities/uae-tools';
import { sanitizeUiConfig } from '@/lib/ui-customizer';
import { generateNfcCardBackSvg, generateStaffVCard } from '@/lib/assets/staff-digital-assets';
import { areaForTable } from '@/lib/live/data-changes';
import { normalizeLiveKitWsUrl } from '@/lib/calls/livekit';
import { sanitizeStaffForViewer } from '@/lib/hr/staff-master-store';
import type { StaffHrMasterRecord } from '@/lib/hr/staff-master-types';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import type { SessionUser } from '@/lib/domain/types';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Deep Audit Remediation Regression Suite', () => {
  describe('Security guards: HTML, href, CSV, and upload allowlists', () => {
    it('enforces a strict HTML allowlist and strips SVG/iframe/style/event vectors', () => {
      const evil =
        '<p>Safe <strong>bold</strong></p><svg onload="alert(1)"><script>alert(2)</script></svg><iframe srcdoc="<script>x</script>"></iframe><style>body{display:none}</style><a href="javascript:alert(3)" onclick="x()">click</a>';
      const cleaned = sanitizeSafeHtml(evil);
      expect(cleaned).toContain('<p>Safe <strong>bold</strong></p>');
      expect(cleaned).not.toMatch(/<svg|<script|<iframe|<style|onload|onclick|javascript:/i);
    });

    it('blocks protocol-relative, backslash-relative, and control-character href bypasses', () => {
      expect(sanitizeSafeHref('/\\evil.example.com/phish')).toBe('/');
      expect(sanitizeSafeHref('//evil.example.com/phish')).toBe('/');
      expect(sanitizeSafeHref('java\u0000script:alert(1)')).toBe('/');
      expect(sanitizeSafeHref('/os/pipeline?tab=active')).toBe('/os/pipeline?tab=active');
      expect(sanitizeSafeHref('https://os.betterwaymortgages.ae/inside')).toBe(
        'https://os.betterwaymortgages.ae/inside',
      );
    });

    it('neutralizes CSV formula injection including leading whitespace, newlines, and pipe triggers', () => {
      expect(sanitizeSpreadsheetCell('  =CMD|"/C calc"!A0')).toBe('\'  =CMD|"/C calc"!A0');
      expect(sanitizeSpreadsheetCell('\t+1+1')).toBe("'\t+1+1");
      expect(sanitizeSpreadsheetCell('|cmd')).toBe("'|cmd");
      expect(sanitizeSpreadsheetCell('Normal Client Name')).toBe('Normal Client Name');
      expect(sanitizeSpreadsheetCell(2500000)).toBe(2500000);
    });

    it('uses strict upload extension allowlist plus executable blocklist', () => {
      expect(isAllowedUploadFileName('salary-cert.pdf')).toBe(true);
      expect(isAllowedUploadFileName('voice-note.m4a')).toBe(true);
      expect(isAllowedUploadFileName('payload.svg')).toBe(false);
      expect(isAllowedUploadFileName('shell.html')).toBe(false);
      expect(isAllowedUploadFileName('macro.exe')).toBe(false);
      expect(isAllowedUploadFileName('weird.unknownext')).toBe(false);
      expect(isAllowedUploadFileName('noextension')).toBe(false);
    });
  });

  describe('UAE CBUAE 2026 Calculators, RAK fees, EIBOR merging & domain logic', () => {
    it('computes Ras Al Khaimah transfer fee at 2% instead of 4%', () => {
      const rak = calcUpfrontCashToClose({
        emirate: 'Ras Al Khaimah',
        propertyPriceAed: 2_000_000,
        ltvPct: 80,
        processingFeePct: 0.5,
        valuationFeeAed: 3_150,
        agencyFeePct: 2,
        feeFinancePct: 0,
      });
      const dxb = calcUpfrontCashToClose({
        emirate: 'Dubai (DLD)',
        propertyPriceAed: 2_000_000,
        ltvPct: 80,
        processingFeePct: 0.5,
        valuationFeeAed: 3_150,
        agencyFeePct: 2,
        feeFinancePct: 0,
      });
      expect(rak.landDeptTransferFeeAed).toBe(40_000);
      expect(dxb.landDeptTransferFeeAed).toBe(80_580);
    });

    it('recognizes explicit zero audited profit and warns on Year-1 loss with Year-2 profit', () => {
      const zeroAudit = calculateAssessedMonthlyIncome({
        residency: 'expat_resident',
        borrowerProfile: 'self_employed_full',
        selfEmployedMethod: 'audited_net_profit',
        monthlyIncomeAed: 50_000, // hidden salary must NOT leak into audited SE calculation
        netProfitYear1Aed: 0,
        netProfitYear2Aed: 0,
        companySharePct: 100,
      });
      expect(zeroAudit.assessedMonthlyIncomeAed).toBe(0);

      const lossYear1 = calculateAssessedMonthlyIncome({
        residency: 'expat_resident',
        borrowerProfile: 'self_employed_full',
        selfEmployedMethod: 'audited_net_profit',
        monthlyIncomeAed: 0,
        netProfitYear1Aed: -100_000,
        netProfitYear2Aed: 600_000,
        companySharePct: 100,
      });
      expect(lossYear1.policyWarnings.some((w) => /loss|negative/i.test(w))).toBe(true);
    });

    it('computes full-LTV excessMonthlyDebtAed when existing DBR already exceeds 50% and caps 80/85% affordable price at AED 5M', () => {
      const brokenDbr = calculateCbuaeEligibility({
        propertyPriceAed: 2_000_000,
        residency: 'expat_resident',
        borrowerProfile: 'salaried',
        isFirstHome: true,
        isOffPlan: false,
        monthlyIncomeAed: 20_000,
        existingEmisAed: 12_000, // 60% DBR before mortgage (rawEmiRoom = -2000)
        creditCardLimitsAed: 0,
        ageYears: 35,
      });
      // Must include BOTH the AED 2,000 existing deficit AND the stressed EMI for the full 80% LTV loan
      expect(brokenDbr.excessMonthlyDebtAed).toBeGreaterThan(10_000);

      // High-income expat resident buying a 4M home (80% tier): 80% LTV applies only up to AED 5M
      const highEarner = calculateCbuaeEligibility({
        propertyPriceAed: 4_000_000,
        residency: 'expat_resident',
        borrowerProfile: 'salaried',
        isFirstHome: true,
        isOffPlan: false,
        monthlyIncomeAed: 250_000,
        existingEmisAed: 0,
        creditCardLimitsAed: 0,
        ageYears: 35,
      });
      expect(highEarner.maxAffordablePropertyPriceAed).toBeGreaterThan(0);

      // Also verify eligibility.ts evaluateBanks & buildEligibilitySummary remediation when rawRoom < 0
      const eligInput: EligibilityInput = {
        residency: 'expat_resident',
        employment: 'salaried',
        monthlyIncomeAed: 20_000,
        existingEmisAed: 12_000,
        creditCardLimitsAed: 40_000,
        ageYears: 35,
        tenureYears: 25,
        propertyValueAed: 2_000_000,
        firstProperty: true,
        preference: 'all',
      };
      const rows = evaluateBanks(eligInput);
      const summary = buildEligibilitySummary(eligInput, rows);
      expect(summary.benchmarkBank?.excessMonthlyDebtAed ?? 0).toBeGreaterThan(10_000);
      // Full-LTV card-limit equivalent reduction exceeds AED 200k (includes both existing deficit + full-LTV stressed EMI)
      expect(summary.requiredCardReductionAed).toBeGreaterThan(200_000);
    });

    it('preserves existing EIBOR tenors against undefined values and distinguishes TradingEconomics tenors', () => {
      const merged = mergeEiborTenors(
        {
          overnight: 3.65,
          oneWeek: 3.75,
          oneMonth: 3.85,
          threeMonth: 4.05,
          sixMonth: 4.15,
          oneYear: 4.25,
          baseRatePct: 3.9,
          asOfDate: '2026-12-09',
        },
        {
          threeMonth: 4.12,
          oneMonth: undefined,
          sixMonth: undefined,
          asOfDate: '2026-12-10',
        },
      );
      expect(merged.threeMonth).toBe(4.12);
      expect(merged.oneMonth).toBe(3.85);
      expect(merged.sixMonth).toBe(4.15);
      expect(merged.asOfDate).toBe('2026-12-10');

      const parsed = parseExternalEiborJson([
        { Category: 'Interbank Rate 1 Month', LatestValue: 3.88 },
        { Category: 'Interbank Rate 3 Months', LatestValue: 4.11 },
        { Category: 'Interbank Rate 6 Months', Last: 4.22 },
      ]);
      expect(parsed?.oneMonth).toBe(3.88);
      expect(parsed?.threeMonth).toBe(4.11);
      expect(parsed?.sixMonth).toBe(4.22);
    });

    it('parses comma-formatted AED prices in bulk CSV/text leads without splitting inside numbers', () => {
      const parsed = parseBulkLeadText('Ahmed Al Maktoum, +971501234567, AED 4,800,000, Dubai Hills');
      expect(parsed.items.length).toBe(1);
      expect(parsed.items[0]?.propertyPriceAed).toBe(4_800_000);
      expect(parsed.items[0]?.community).toBe('Dubai Hills');
    });

    it('excludes Replaced cheques from active cheque ledger totals', () => {
      const rows: ChequeLedgerRow[] = [
        { amount_aed: 200_000, status: 'Replaced' },
        { amount_aed: 200_000, status: 'Cleared' },
      ];
      const summary = summarizeChequeLedger(rows);
      expect(summary.totalAmountAed).toBe(200_000);
      expect(summary.clearedAed).toBe(200_000);
      expect(summary.pendingAed).toBe(0);
      expect(summary.replacedAed).toBe(200_000);
      expect(summary.activeCheques).toBe(1);
    });

    it('handles exact fils rounding in aedAmountToWords and Dubai timezone in addUaeBusinessDays', () => {
      const rounded = aedAmountToWords(100.996);
      expect(rounded.english).toContain('One Hundred One');
      expect(rounded.english).not.toContain('100 Fils');

      // Thursday 2026-12-10 + 2 UAE business days (Fri=1, Mon=2; Sat/Sun skipped) -> Monday 2026-12-14
      const target = addUaeBusinessDays('2026-12-10', 2);
      const dubaiIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(target);
      expect(dubaiIso).toBe('2026-12-14');
    });
  });

  describe('UI customizer, digital assets, realtime, LiveKit SSRF & HR PII redaction', () => {
    it('rejects banned neon hexes, invalid shortcut paths, and unknown properties in sanitizeUiConfig', () => {
      const cfg = sanitizeUiConfig({
        highlightColor: '#' + '34f0bc',
        goldColor: '#' + 'e1b84c',
        pinnedShortcuts: [
          { id: 'bad1', label: 'Evil', href: '/\\evil.com' },
          { id: 'bad2', label: 'Ctrl', href: '/os\u0000/bad' },
          { id: 'ok1', label: 'Pipeline', href: '/os/pipeline', accent: 'emerald' },
        ],
        ...({ unexpectedProp: 123 } as Record<string, unknown>),
      });
      expect(cfg.highlightColor.toLowerCase()).not.toBe('#' + '34f0bc');
      expect(cfg.goldColor.toLowerCase()).not.toBe('#' + 'e1b84c');
      expect(cfg.pinnedShortcuts.some((s) => s.href.includes('evil.com'))).toBe(false);
      expect(cfg.pinnedShortcuts.some((s) => s.id === 'ok1')).toBe(true);
      expect('unexpectedProp' in (cfg as unknown as Record<string, unknown>)).toBe(false);
    });

    it('escapes vCard CRLF/delimiters and blocks non-image qrDataUrl in NFC card SVG', () => {
      const base = OFFICIAL_ROSTER[0]!;
      const vcard = generateStaffVCard({
        ...base,
        name: 'Test User\r\nEMAIL:evil@attacker.test',
        designation: 'Advisor;Admin,Lead',
      });
      expect(vcard).not.toContain('\r\nEMAIL:evil@attacker.test');
      expect(vcard).toContain('TITLE:Advisor\\;Admin\\,Lead');

      const svg = generateNfcCardBackSvg(base, 'matte-obsidian', 'javascript:alert(1)');
      expect(svg).not.toContain('javascript:alert(1)');
    });

    it('returns null for unmapped internal tables in areaForTable', () => {
      expect(areaForTable('leads')).toBe('leads');
      expect(areaForTable('audit_events')).toBeNull();
      expect(areaForTable('user_sessions')).toBeNull();
    });

    it('blocks cloud metadata IPs and embedded credentials in LiveKit URLs while keeping .internal', () => {
      expect(normalizeLiveKitWsUrl('http://169.254.169.254/latest')).toBeNull();
      expect(normalizeLiveKitWsUrl('wss://user:pass@livekit.betterwaymortgages.ae')).toBeNull();
      expect(normalizeLiveKitWsUrl('http://livekit.internal:7880')).toBe('ws://livekit.internal:7880');
      expect(normalizeLiveKitWsUrl('https://livekit.betterwaymortgages.ae')).toBe(
        'wss://livekit.betterwaymortgages.ae',
      );
    });

    it('redacts peer sensitive HR PII fields in sanitizeStaffForViewer', () => {
      const advisorViewer: SessionUser = {
        id: 'USR-07',
        empCode: 'BW-007',
        slug: 'advisor-viewer',
        name: 'Advisor Viewer',
        nameAr: '',
        email: 'advisor@betterwaymortgages.com',
        phone: '+971500000001',
        role: 'ADVISOR',
        tier: 'STAFF',
        designation: 'Mortgage Advisor',
        department: 'Sales',
        avatarUrl: null,
        portraitUrl: null,
        initials: 'AV',
        isOwner: false,
        executiveAppTitle: null,
        privacyLaneTitle: null,
      };
      const peerRecord = {
        id: 'USR-08',
        empCode: 'BW-008',
        name: 'Peer Staff',
        role: 'ADVISOR',
        dateOfBirth: '1992-05-10',
        bloodGroup: 'O+',
        maritalStatus: 'Married',
        personalEmail: 'peer.private@example.com',
        passportNo: 'P9876543',
        passportExpiryDate: '2030-01-01',
        emiratesIdNo: '784-1992-1234567-1',
        emiratesIdExpiryDate: '2028-01-01',
        visaNumber: 'UID-9999',
        visaExpiryDate: '2028-01-01',
        mohreLabourCardNo: 'MOL-9999',
        labourCardExpiryDate: '2028-01-01',
        medicalPolicyNo: 'MED-9999',
        medicalExpiryDate: '2027-01-01',
        iloeCertNo: 'ILOE-1',
        iloeExpiryDate: '2027-01-01',
        uaeAddress: 'Villa 12 Secret Street Dubai',
        homeCountryAddress: 'Private Home Country Street',
        emergencyContact: {
          name: 'Emergency Contact',
          relationship: 'Spouse',
          phone: '+971509998888',
          alternatePhone: '+971507776666',
          homeCountryContact: '+447700900000',
        },
        basicSalaryAed: 15_000,
        iban: 'AE070260000000000000001',
        hrDocuments: [{ id: 'doc-1' }],
        hrNotesLog: [{ id: 'note-1' }],
        permissionOverrides: { 'crm.unmask': true },
      } as unknown as StaffHrMasterRecord;

      const sanitized = sanitizeStaffForViewer(peerRecord, advisorViewer);
      expect(sanitized.dateOfBirth).toBe('');
      expect(sanitized.personalEmail).toBe('');
      expect(sanitized.maritalStatus).toBe('Other');
      expect(sanitized.passportNo).toBe('Restricted (HR/Owner)');
      expect(sanitized.emiratesIdNo).toBe('Restricted (HR/Owner)');
      expect(sanitized.uaeAddress).toBe('Dubai, UAE');
      expect(sanitized.homeCountryAddress).toBe('Restricted');
      expect(sanitized.emergencyContact.phone).toBe('Restricted');
      expect(sanitized.basicSalaryAed).toBeUndefined();
      expect(sanitized.iban).toBeUndefined();
      expect(sanitized.hrDocuments).toEqual([]);
      expect(sanitized.hrNotesLog).toEqual([]);
      expect(sanitized.permissionOverrides).toEqual({});
      expect(sanitized.compensationRedacted).toBe(true);
    });
  });

  describe('Infrastructure, migration 014, CI & Android hardening contracts', () => {
    it('enforces audit TRUNCATE guard, optional Co-Borrower, and migration 010 RLS in migration 014', () => {
      const m14 = read('supabase/migrations/014_audit_truncate_guard_and_indexes.sql');
      expect(m14).toContain('BEFORE TRUNCATE ON public.audit_events');
      expect(m14).toContain('ALTER COLUMN co_borrower DROP NOT NULL');
      expect(m14).toContain('case_logins');
      expect(m14).toContain('ON DELETE SET NULL');
      expect(m14).toContain('idx_app_settings_key_prefix');
    });

    it('removes plaintext PII backup upload from daily-backup.yml and enforces Nginx canonical redirect', () => {
      const backupWf = read('.github/workflows/daily-backup.yml');
      expect(backupWf).not.toContain('actions/upload-artifact');
      const nginx = read('infra/aws/nginx-cloudflare.conf');
      expect(nginx).toContain('return 301 https://os.betterwaymortgages.ae$request_uri;');
      expect(nginx).not.toContain('return 301 https://$host$request_uri;');
    });

    it('hardens Betterway Inside Android MainActivity and fail-closed APK signing', () => {
      const java = read('inside-android/app/src/main/java/com/betterwaymortgages/inside/MainActivity.java');
      expect(java).toContain('currentPageTrusted');
      expect(java).toContain('isTrustedAppUrl(webView.getUrl())');
      expect(java).toContain('cm.setAcceptThirdPartyCookies(wv, false)');
      expect(java).not.toContain('"www.betterwaymortgages.ae"');
      const apkSh = read('inside-android/build-apk.sh');
      expect(apkSh).toContain('BW_REQUIRE_RELEASE_SIGNING');
      const mobilePlugin = read('mobile/plugins/with-release-signing.js');
      expect(mobilePlugin).toContain('BW_REQUIRE_RELEASE_SIGNING');
      expect(mobilePlugin).toContain('signingConfig useReleaseSigning ? signingConfigs.release : signingConfigs.debug');
      expect(mobilePlugin).not.toMatch(/signingConfig\s+\(/);
    });
  });
});
