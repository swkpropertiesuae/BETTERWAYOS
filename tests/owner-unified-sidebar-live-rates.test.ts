import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAUNCHER_CATEGORIES, NAV } from '@/lib/os-nav';
import { PROPOSAL_BANKS } from '@/lib/domain/proposal-rates';
import {
  EXTRA_PANEL_BANK_RATES,
  getDefaultLiveRatesSnapshot,
  resolveLiveBankMatrix,
} from '@/lib/domain/live-rates';

const root = process.cwd();

describe('Owner Unified Sidebar, CRM Categorisation & Live Rates Sync', () => {
  it('renames Clients module to CRM and maps all 19 built-in sections cleanly across 6 enterprise categories', () => {
    const clientsSection = NAV.find((s) => s.key === 'clients');
    expect(clientsSection).toBeDefined();
    expect(clientsSection?.label).toBe('CRM');

    expect(LAUNCHER_CATEGORIES.map((c) => c.id)).toEqual([
      'internal',
      'crm',
      'erp',
      'hrm',
      'social',
      'tools',
    ]);

    const allCategoryKeys = LAUNCHER_CATEGORIES.flatMap((c) => c.keys);
    const navKeys = NAV.map((s) => s.key);
    expect(allCategoryKeys.length).toBe(navKeys.length);
    expect(new Set(allCategoryKeys).size).toBe(navKeys.length);
    expect([...allCategoryKeys].sort()).toEqual([...navKeys].sort());
  });

  it('places Owner Vault, Docs/KYC, APL, Records, Live Bank Rates & CTO/Avg Balance inside one single grouped Owner sidebar', () => {
    const ownerSection = NAV.find((s) => s.key === 'shabib_corner');
    expect(ownerSection).toBeDefined();

    const groups = Array.from(new Set(ownerSection!.items.map((i) => i.group)));
    expect(groups).toEqual([
      '1. Owner Overview',
      '2. Daily Team & Field',
      '3. Private Deals & Disbursals',
      '4. Vault, Docs & APL',
      '5. Live Rates & Credit Tools',
      '6. Finance & Accounts',
    ]);

    const routes = ownerSection!.items.map((i) => i.to);
    expect(routes).toContain('/os/place?tab=vault');
    expect(routes).toContain('/os/place?tab=legal');
    expect(routes).toContain('/os/place?tab=catalog');
    expect(routes).toContain('/os/place?tab=records');
    expect(routes).toContain('/os/place?tab=rates');
    expect(routes).toContain('/os/place?tab=credit-tools');
  });

  it('removes duplicate WorkflowStepper globally, portals modals on body, and removes duplicate inner sub-tabs inside Owner workspace', () => {
    const shellSrc = fs.readFileSync(path.join(root, 'src/components/os/OsShell.tsx'), 'utf8');
    expect(shellSrc).toContain('isOwnerWorkspace');
    expect(shellSrc).not.toContain('<WorkflowStepper');
    expect(shellSrc).toContain('createPortal');
    expect(shellSrc).toContain('swk-sidebar-group');

    const officeUiSrc = fs.readFileSync(path.join(root, 'src/components/office/ui.tsx'), 'utf8');
    expect(officeUiSrc).toContain('createPortal');

    const ownerViewSrc = fs.readFileSync(
      path.join(root, 'src/components/workspace/OwnerSectionView.tsx'),
      'utf8',
    );
    expect(ownerViewSrc).not.toContain('placeTabItems');
    expect(ownerViewSrc).not.toContain('cornerTabItems');
    expect(ownerViewSrc).toContain("activeTab === 'vault'");
    expect(ownerViewSrc).toContain("activeTab === 'records'");
    expect(ownerViewSrc).toContain("activeTab === 'rates'");
    expect(ownerViewSrc).toContain("activeTab === 'credit-tools'");
    expect(ownerViewSrc).toContain('<RegisterView id="next_day_plan"');
  });

  it('enforces solid non-transparent forms, dropdowns, menus and cards across globals.css and shell.css', () => {
    const globalsCss = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
    const shellCss = fs.readFileSync(path.join(root, 'src/app/styles/shell.css'), 'utf8');

    expect(globalsCss).toContain('background-color: var(--bw-card)');
    expect(shellCss).toContain('.swk-menu');
    expect(shellCss).toContain('background: var(--bw-card)');
    expect(shellCss).toContain('.swk-body.has-sidebar.is-owner-sidebar');
  });

  it('syncs live bank rate snapshots immutably without mutating PROPOSAL_BANKS or old records', () => {
    const baselineEnbdStl = PROPOSAL_BANKS.find((b) => b.code === 'ENBD')?.profiles.STL?.fixedRatePct;
    const defaultSnap = getDefaultLiveRatesSnapshot();
    expect(defaultSnap.fxPerAed.USD).toBeCloseTo(1 / 3.6725, 3);
    expect(EXTRA_PANEL_BANK_RATES.map((b) => b.code)).toEqual(['SCB', 'HSBC']);

    const baselineMatrix = resolveLiveBankMatrix(defaultSnap.bankOverrides);
    expect(baselineMatrix.length).toBe(PROPOSAL_BANKS.length);

    const updatedMatrix = resolveLiveBankMatrix([
      {
        bankCode: 'ENBD',
        profile: 'STL',
        fixedRatePct: 3.75,
        fixedMonths: 36,
        note: 'Promo Live Rate',
      },
    ]);
    const updatedEnbd = updatedMatrix.find((b) => b.code === 'ENBD');
    expect(updatedEnbd?.profiles.STL?.fixedRatePct).toBe(3.75);
    expect(updatedEnbd?.hasLiveOverride).toBe(true);

    // Original PROPOSAL_BANKS baseline remains untouched so historical deals & records never shift
    expect(PROPOSAL_BANKS.find((b) => b.code === 'ENBD')?.profiles.STL?.fixedRatePct).toBe(baselineEnbdStl);
  });

  it('wires categorized /os home launcher and complete Salaried/SE + CTO + Average Balance tools', () => {
    const osHomeSrc = fs.readFileSync(path.join(root, 'src/app/os/page.tsx'), 'utf8');
    expect(osHomeSrc).toContain('LAUNCHER_CATEGORIES');
    expect(osHomeSrc).toContain('7. Owner Custom Modules');

    const creditSuiteSrc = fs.readFileSync(
      path.join(root, 'src/components/workspace/CreditStatementSuiteTab.tsx'),
      'utf8',
    );
    expect(creditSuiteSrc).toContain('Salaried');
    expect(creditSuiteSrc).toContain('Self-Employed');
    expect(creditSuiteSrc).toContain('CTO');
    expect(creditSuiteSrc).toContain('Average Balance');
  });
});
