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
  it('groups the eight pipeline-first sections into three launcher categories with no gaps or duplicates', () => {
    expect(NAV.find((s) => s.key === 'clients')?.label).toBe('Clients');
    expect(LAUNCHER_CATEGORIES.map((c) => c.id)).toEqual(['work', 'office', 'setup']);
    const allCategoryKeys = LAUNCHER_CATEGORIES.flatMap((c) => c.keys);
    const navKeys = NAV.map((s) => s.key);
    expect(new Set(allCategoryKeys).size).toBe(allCategoryKeys.length);
    expect([...allCategoryKeys].sort()).toEqual([...navKeys].sort());
  });

  it('keeps the Owner tools in one Owner section', () => {
    const routes = NAV.find((s) => s.key === 'owner')!.items.map((i) => i.to);
    expect(routes).toContain('/os/place');
    expect(routes).toContain('/os/place?tab=vault');
    expect(routes).toContain('/os/place?tab=rates');
    expect(routes).toContain('/os/corner?tab=approvals');
  });

  it('has no duplicate stepper or numbered badges over the sidebar', () => {
    const shellSrc = fs.readFileSync(path.join(root, 'src/components/os/OsShell.tsx'), 'utf8');
    expect(shellSrc).not.toContain('<WorkflowStepper');
    expect(shellSrc).toContain('swk-sidebar-group');
  });

  it('enforces solid non-transparent forms, dropdowns, menus and cards across globals.css and shell.css', () => {
    const globalsCss = fs.readFileSync(path.join(root, 'src/app/globals.css'), 'utf8');
    const shellCss = fs.readFileSync(path.join(root, 'src/app/styles/shell.css'), 'utf8');

    expect(globalsCss).toContain('background-color: var(--bw-card)');
    expect(shellCss).toContain('.swk-menu');
    expect(shellCss).toMatch(/background: var\(--(bw-)?card\)/);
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
