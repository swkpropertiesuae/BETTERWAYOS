import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OFFICIAL_ROSTER, BETTERWAY_WEBSITE_CORP_DATA } from '@/lib/domain/staff';
import { OFFICIAL_OFFICE_WIFI, isAllowedOfficeWifiSsid, normalizeOfficeBranchWifi } from '@/lib/attendance/office-network';
import { generateStaffBadgeQrToken, verifyStaffBadgeQrToken } from '@/lib/attendance/hikvision';
import {
  OPERATIONAL_TABLES_TO_CLEAN,
  PRODUCTION_CLEAN_CONFIRM_PHRASE,
  PROTECTED_STAFF_AND_MASTER_TABLES,
} from '@/lib/admin/production-clean';
import {
  DEMO_MORTGAGE_SCENARIOS,
  DEMO_SANDBOX_CREDENTIALS,
  DEMO_SANDBOX_USER,
  getDemoCaseLogins,
  getDemoColdCalls,
  getDemoExpenseHubPayload,
  getDemoNotifications,
  getDemoPipelineCases,
  getDemoScenarioStats,
  getDemoUnifiedLeads,
  isDemoSandboxUser,
} from '@/lib/demo/demo-sandbox';
import {
  ACADEMY_MODULES,
  CORPORATE_WORKBOOK_SHEETS,
  ENCYCLOPEDIA_ARTICLES,
  JARGONS_DICTIONARY,
  MORTGAGE_FORMULAS,
  STAFF_ROLE_CHECKLISTS,
} from '@/lib/academy/betterway-academy-data';
import {
  generateCorporateEmailSignatureHtml,
  generateLinkedInBannerSvg,
  generateNfcCardBackSvg,
  generateNfcCardFrontSvg,
  generateStaffVCard,
  generateVideoBackgroundSvg,
  LUXURY_CARD_FINISHES,
} from '@/lib/assets/staff-digital-assets';
import { isValidExpoPushToken } from '@/lib/notifications/push-dispatch';

const ROOT = process.cwd();

describe('Enterprise Commercial Production Readiness (Items 1–8)', () => {
  it('1. Production Clean Reset protects real Staff & Owners (users) while clearing dummy operational tables', () => {
    expect(PROTECTED_STAFF_AND_MASTER_TABLES).toContain('users');
    expect(PROTECTED_STAFF_AND_MASTER_TABLES).toContain('hr_staff_compliance');
    expect(PROTECTED_STAFF_AND_MASTER_TABLES).toContain('office_branches');
    expect(OPERATIONAL_TABLES_TO_CLEAN).not.toContain('users');
    expect(OPERATIONAL_TABLES_TO_CLEAN).not.toContain('hr_staff_compliance');
    expect(OPERATIONAL_TABLES_TO_CLEAN).toContain('leads');
    expect(OPERATIONAL_TABLES_TO_CLEAN).toContain('mortgage_cases');
    expect(OPERATIONAL_TABLES_TO_CLEAN).toContain('attendance_events');
    expect(PRODUCTION_CLEAN_CONFIRM_PHRASE).toBe('RESET_PRODUCTION_KEEP_STAFF_ONLY');
    expect(fs.existsSync(path.join(ROOT, 'scripts/reset-production-clean.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'src/app/api/v1/admin/production-clean/route.ts'))).toBe(true);
  });

  it('2. Cloudflare Frontend Edge Proxy + AWS Backend (me-central-1 UAE) IaC & Middleware hardening', () => {
    const workerSrc = fs.readFileSync(path.join(ROOT, 'infra/cloudflare/edge-proxy-worker.ts'), 'utf8');
    const wranglerSrc = fs.readFileSync(path.join(ROOT, 'infra/cloudflare/wrangler.toml'), 'utf8');
    const cfnSrc = fs.readFileSync(path.join(ROOT, 'infra/aws/cloudformation-betterway-os.yaml'), 'utf8');
    const mwSrc = fs.readFileSync(path.join(ROOT, 'src/middleware.ts'), 'utf8');

    expect(workerSrc).toContain('AWS_BACKEND_ORIGIN');
    expect(workerSrc).toContain('X-Betterway-Edge-Secret');
    expect(wranglerSrc).toContain('betterway-os-edge');
    expect(cfnSrc).toContain('AWS::AppRunner::Service');
    expect(cfnSrc).toContain('BW_TRUST_CLOUDFLARE');
    expect(cfnSrc).toContain('BW_CLOUDFLARE_EDGE_SECRET');
    expect(mwSrc).toContain('BW_CLOUDFLARE_EDGE_SECRET');
    expect(mwSrc).toContain("'/card/'");
    expect(mwSrc).toContain("'/api/v1/auth/demo-account'");
  });

  it('3. Isolated Full-Scenario Demo Account covers Wins, Rescues/Bank Reverts & Educational Losses without mutating OFFICIAL_ROSTER', () => {
    expect(OFFICIAL_ROSTER).toHaveLength(9);
    expect(DEMO_SANDBOX_USER.isDemoAccount).toBe(true);
    expect(isDemoSandboxUser(DEMO_SANDBOX_USER)).toBe(true);
    expect(isDemoSandboxUser({ id: 'USR-01', email: 'warda@betterwaymortgages.com' })).toBe(false);
    expect(DEMO_SANDBOX_CREDENTIALS.email).toBe('demo@betterwaymortgages.com');

    const stats = getDemoScenarioStats();
    expect(stats.totalScenarios).toBeGreaterThanOrEqual(16);
    expect(stats.winsCount).toBeGreaterThanOrEqual(8);
    expect(stats.rescuesCount).toBeGreaterThanOrEqual(4);
    expect(stats.lossesCount).toBeGreaterThanOrEqual(4);
    expect(DEMO_MORTGAGE_SCENARIOS.some((s) => s.bankRevertDocs && s.bankRevertDocs.length > 0)).toBe(true);

    expect(getDemoUnifiedLeads().length).toBe(DEMO_MORTGAGE_SCENARIOS.length);
    expect(getDemoCaseLogins().length).toBeGreaterThanOrEqual(10);
    expect(getDemoColdCalls().length).toBeGreaterThanOrEqual(4);
    expect(getDemoPipelineCases().length).toBe(DEMO_MORTGAGE_SCENARIOS.length);
    expect(getDemoNotifications().length).toBeGreaterThanOrEqual(4);
    expect(getDemoExpenseHubPayload().companyExpenses?.length).toBeGreaterThan(0);
  });

  it('4. Self-Learning Academy, Encyclopedia, Jargons, Formulas, Checklists, Workbook & Quiet-Luxury NFC/Digital Assets for all 9 Staff', () => {
    expect(ACADEMY_MODULES.length).toBe(8);
    const totalQuiz = ACADEMY_MODULES.reduce((sum, m) => sum + m.quiz.length, 0);
    expect(totalQuiz).toBeGreaterThanOrEqual(24);
    expect(ENCYCLOPEDIA_ARTICLES.length).toBeGreaterThanOrEqual(16);
    expect(JARGONS_DICTIONARY.length).toBeGreaterThanOrEqual(65);
    expect(MORTGAGE_FORMULAS.length).toBe(9);
    expect(STAFF_ROLE_CHECKLISTS.length).toBe(7);
    expect(CORPORATE_WORKBOOK_SHEETS.length).toBe(6);

    expect(Object.keys(LUXURY_CARD_FINISHES)).toEqual([
      'matte-obsidian',
      'architectural-alabaster',
      'brushed-titanium',
    ]);

    for (const member of OFFICIAL_ROSTER) {
      const front = generateNfcCardFrontSvg(member, 'matte-obsidian');
      const back = generateNfcCardBackSvg(member, 'architectural-alabaster');
      const vcf = generateStaffVCard(member);
      const sig = generateCorporateEmailSignatureHtml(member);
      const videoBg = generateVideoBackgroundSvg(member, 'brushed-titanium');
      const liBanner = generateLinkedInBannerSvg(member, 'matte-obsidian');

      expect(front).toContain(member.name);
      expect(front).toContain('DET #1193921');
      expect(back).toContain(`/card/${member.slug}`);
      expect(vcf).toContain('BEGIN:VCARD');
      expect(vcf).toContain(member.email);
      expect(sig).toContain(member.email);
      expect(videoBg).toContain('1920');
      expect(liBanner).toContain('1584');
    }
  });

  it('5 & 6. Final QR Attendance, Signed Staff Badges & Exact Fixed Office Wi-Fi (Betterway_Mortgage)', () => {
    expect(OFFICIAL_OFFICE_WIFI.ssid).toBe('Betterway_Mortgage');
    expect(OFFICIAL_OFFICE_WIFI.gatewayIp).toBe('10.255.254.1');
    expect(OFFICIAL_OFFICE_WIFI.lanCidr).toBe('10.255.254.0/24');
    expect(OFFICIAL_OFFICE_WIFI.dnsServers).toEqual(['213.42.20.20', '195.229.241.222']);
    expect(OFFICIAL_OFFICE_WIFI.referenceStationMac).toBe('9C:C7:D3:B8:75:FC');

    expect(isAllowedOfficeWifiSsid('Betterway_Mortgage')).toBe(true);
    expect(isAllowedOfficeWifiSsid('"Betterway_Mortgage"')).toBe(true);
    expect(isAllowedOfficeWifiSsid('Starbucks_Guest_WiFi')).toBe(false);

    const legacyUpgrade = normalizeOfficeBranchWifi({
      id: 'BR-OUDMETHA',
      wifi_ssid: 'Betterway-OudMetha-5G',
      office_ip_cidr: '',
    });
    expect(legacyUpgrade.upgraded).toBe(true);
    expect(legacyUpgrade.normalized.wifi_ssid).toBe('Betterway_Mortgage');
    expect(legacyUpgrade.normalized.office_ip_cidr).toContain('10.255.254.0/24');

    const badge = generateStaffBadgeQrToken('BW-003');
    expect(badge.startsWith('BWSTAFF:BW-003:')).toBe(true);
    expect(verifyStaffBadgeQrToken(badge)).toBe('BW-003');
    expect(verifyStaffBadgeQrToken('BWSTAFF:BW-003:0000000000000000')).toBeNull();
    expect(fs.existsSync(path.join(ROOT, 'src/components/os/FixedQrScanner.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'src/app/os/qr-scanner/page.tsx'))).toBe(true);
  });

  it('7. World-Class Mobile Push Notifications Engine (Backend + Native Expo Channels & Sound)', () => {
    expect(isValidExpoPushToken('ExponentPushToken[abcdefghijklmnop1234]')).toBe(true);
    expect(isValidExpoPushToken('not-a-token')).toBe(false);

    const mobileEngine = fs.readFileSync(path.join(ROOT, 'mobile/src/lib/notifications-engine.ts'), 'utf8');
    const mobileRoot = fs.readFileSync(path.join(ROOT, 'mobile/src/app/_layout.tsx'), 'utf8');
    expect(mobileEngine).toContain('urgent-alerts');
    expect(mobileEngine).toContain('case-handoffs');
    expect(mobileEngine).toContain('setNotificationChannelAsync');
    expect(mobileEngine).toContain('setNotificationCategoryAsync');
    expect(mobileEngine).toContain('setBadgeCountAsync');
    expect(mobileRoot).toContain('shouldPlaySound: !inOpenChat'); // silent only for the chat already on screen
    expect(mobileRoot).toContain('shouldSetBadge: true');
    expect(fs.existsSync(path.join(ROOT, 'mobile/src/app/(app)/digital-card.tsx'))).toBe(true);
  });

  it('8. Real Photos & Verified Corporate Data synced from swkpropertiesuae/BETTERWAYMORTGAGES', () => {
    expect(BETTERWAY_WEBSITE_CORP_DATA.detLicence).toBe('1193921');
    expect(BETTERWAY_WEBSITE_CORP_DATA.dulNumber).toBe('CC5804');
    const warda = OFFICIAL_ROSTER.find((s) => s.slug === 'warda-kapadia');
    const shabib = OFFICIAL_ROSTER.find((s) => s.slug === 'shabib-siraj');
    expect(warda?.phone).toContain('585857900');
    expect(shabib?.phone).toContain('551554680');

    const realSlugs = [
      'warda-kapadia',
      'shabib-siraj',
      'daniel-xavier',
      'elton-frank',
      'rahaba-azeez',
      'mohammad-nusrik',
      'asif-khan',
      'reshma-rajan',
    ];
    for (const slug of realSlugs) {
      expect(fs.existsSync(path.join(ROOT, 'public/staff', `${slug}.jpg`))).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'public/staff', `${slug}-portrait-1080.webp`))).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'public/staff/main', `${slug}-sm.webp`))).toBe(true);
    }
  });
});
