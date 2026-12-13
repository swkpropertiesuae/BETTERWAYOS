import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { calcAmortizationSummary, calcMonthlyEmi, calcRentVsBuyDubai } from '@/lib/domain/uae-calculators';
import { pmt } from '@/lib/domain/proposal-sheet';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Deep Audit Regression Contracts — Web UI, 360° Separate Page, SIP/Notification Non-Overlap, Mobile App & AWS Amplify', () => {
  it('fits opening 360° sidebars between header & footer, portals drawers to body, and supports Dedicated Separate Page mode', () => {
    const drawer = read('src/components/os/ResponsiveSidebarDrawer.tsx');
    expect(drawer).toContain('createPortal');
    expect(drawer).toContain("mode?: 'drawer' | 'page'");
    expect(drawer).toContain('fitShell');
    expect(drawer).toContain('var(--bw-shell-top');
    expect(drawer).toContain('var(--bw-shell-bottom');
    expect(drawer).toContain("dedicatedLabel = 'Separate Page'");

    const shellCss = read('src/app/styles/shell.css');
    expect(shellCss).toContain('--bw-shell-top');
    expect(shellCss).toContain('--bw-shell-bottom');
    expect(shellCss).toContain('.swk-menu.swk-menu-notice');
    expect(shellCss).toContain('max-width: calc(100vw - 24px)');

    // 360° clients, case logins, staff HR, and Customise UI support Dedicated Separate Page mode
    for (const file of [
      'src/components/workspace/CaseLoginWorkbench.tsx',
      'src/app/os/pipeline/page.tsx',
      'src/components/hr/StaffHrMasterClient.tsx',
      'src/components/os/CustomiseUiDrawer.tsx',
    ]) {
      expect(read(file), `${file} should pass dedicatedHref for Separate Page mode`).toContain('dedicatedHref');
    }
    expect(read('src/components/os/TaskFollowUpDrawer.tsx')).toContain('ResponsiveSidebarDrawer');
  });

  it('prevents bottom-area overlap around SIP softphone dock, mobile tabbar, update banner, and toast stack', () => {
    const provider = read('src/components/os/OsProvider.tsx');
    // Toasts sit under the top bar through the .bw-toast-stack rule in globals.css (top bar height + safe area).
    expect(provider).toContain('bw-toast-stack');
    expect(read('src/app/globals.css')).toMatch(/\.bw-toast-stack \{\s*top: calc\(var\(--bw-shell-top/);

    const notifier = read('src/components/os/MobileUpdateNotifier.tsx');
    expect(notifier).toContain('bottom-[calc(126px+env(safe-area-inset-bottom,0px))]');

    const osShell = read('src/components/os/OsShell.tsx');
    expect(osShell).toContain('swk-menu-notice');
  });

  it('renders crystal-clear high-contrast Home Page notifications and non-overflowing filter pills in the Mobile App', () => {
    const home = read('mobile/src/app/(app)/(tabs)/index.tsx');
    expect(home.toLowerCase()).toContain('#dc2626');
    expect(home).toContain('mapWebHrefToNativeRoute');
    expect(home).toContain('URGENT');
    expect(home).toContain('ACTION');
    expect(home).toContain('Notifications');

    const banner = read('mobile/src/components/app-update-banner.tsx');
    expect(banner).toContain('#074637');
    expect(banner).toContain('Brand.gold');
    expect(banner.toLowerCase()).toContain('#ffffff');

    const notifScreen = read('mobile/src/app/(app)/notifications.tsx');
    expect(notifScreen).toContain('horizontal');
    expect(notifScreen).toContain('showsHorizontalScrollIndicator={false}');

    const digitalCard = read('mobile/src/app/(app)/digital-card.tsx');
    expect(digitalCard).toContain('QRCode.create');
    expect(digitalCard).not.toContain('toDataURL');
  });

  it('handles zero-fixed-period mortgage, paid-off rent-vs-buy horizon, and zero-loan proposal schedule guard accurately', () => {
    // fixedYears === 0 should price initial EMI using reversionRate (not fixedRate)
    const variableOnly = calcAmortizationSummary({
      propertyPriceAed: 2_000_000,
      ltvPct: 80,
      fixedRatePct: 3.99,
      fixedYears: 0,
      reversionRatePct: 6.25,
      tenureYears: 25,
      lifeInsAnnualPct: 0.18,
      propInsAnnualPct: 0.06,
    });
    const expectedVarEmi = calcMonthlyEmi(1_600_000, 6.25, 300);
    expect(variableOnly.fixedEmiAed).toBe(expectedVarEmi);
    expect(variableOnly.postFixedEmiAed).toBe(expectedVarEmi);

    // Rent vs Buy with horizon longer than mortgage tenure must NOT keep charging EMIs after loan is paid off
    const rvb = calcRentVsBuyDubai({
      annualRentAed: 110_000,
      annualRentGrowthPct: 5,
      propertyPriceAed: 1_500_000,
      ltvPct: 80,
      interestRatePct: 4.5,
      tenureYears: 10,
      annualServiceChargeAed: 15_000,
      annualAppreciationPct: 3,
      horizonYears: 15,
    });
    expect(rvb.remainingLoanAed).toBe(0);
    expect(rvb.netEquityBuiltAed).toBe(rvb.futurePropertyValAed);

    // Proposal sheet zero-loan guard & safe pmt
    expect(pmt(0.045 / 12, 300, 0)).toBe(0);
    const proposalSrc = read('src/lib/domain/proposal-sheet.ts');
    expect(proposalSrc).toContain('const row1 = schedule[0] ??');
  });

  it('configures AWS Amplify Gen 3 deployment cleanly with standalone output, tracing includes, distributed locks, and clean gitignore', () => {
    const nextConfig = read('next.config.ts');
    expect(nextConfig).toContain("output: 'standalone'");
    expect(nextConfig).toContain('outputFileTracingIncludes');
    expect(nextConfig).toContain('frame-ancestors');

    const gitignore = read('.gitignore');
    expect(gitignore).toContain('.amplify/');

    // Stateless distributed locking across serverless instances
    for (const file of [
      'src/lib/case-logins/store.ts',
      'src/lib/partners/store.ts',
      'src/app/api/v1/meetings/[roomId]/signal/route.ts',
      'src/app/api/v1/office/custom-modules/route.ts',
      'src/app/api/v1/office/sticky-board/route.ts',
      'src/app/api/v1/office/layouts/route.ts',
      'src/app/api/v1/office/page-layouts/route.ts',
    ]) {
      expect(read(file), `${file} should use distributed withSharedLock`).toContain('withSharedLock');
    }

    // Shared web <-> mobile calculation & attachment files stay byte-for-byte synchronized
    expect(read('src/lib/domain/uae-calculators.ts')).toBe(read('mobile/src/lib/shared/uae-calculators.ts'));
    expect(read('src/lib/workspace/attachments-types.ts')).toBe(read('mobile/src/lib/workspace/attachments-types.ts'));
  });
});
