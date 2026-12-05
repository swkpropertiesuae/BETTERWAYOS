import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAUNCHER_CATEGORIES, NAV, canSee } from '@/lib/os-nav';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import {
  PAGE_GUIDES,
  ROLE_HOME_GUIDE,
  SECTION_GUIDES,
  VISUAL_USAGE_SPECS,
  getPageGuide,
  getRoleHomeGuide,
  resolveSectionGuide,
} from '@/lib/guide/os-guide-catalog';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Betterway OS Visual Guide (? Toggle, Role-Simple Home & Visual Usage Walkthroughs)', () => {
  it('provides role-tailored Home quick actions for every staff account respecting role permissions', () => {
    const roles = Array.from(new Set(OFFICIAL_ROSTER.map((s) => s.role)));
    for (const role of roles) {
      expect(ROLE_HOME_GUIDE[role], `Missing ROLE_HOME_GUIDE for ${role}`).toBeDefined();
      const user = { role, isOwner: role === 'OWNER' };
      const guide = getRoleHomeGuide(user);
      expect(guide.welcomeLine.length).toBeGreaterThan(20);
      expect(guide.quickActions.length).toBe(4);
      for (const qa of guide.quickActions) {
        expect(canSee(qa.access, user), `${role} should be allowed to see ${qa.href}`).toBe(true);
        expect(VISUAL_USAGE_SPECS[qa.visualType]).toBeDefined();
      }
    }

    // HR Manager must never get mortgage pipeline quick actions
    const hrGuide = getRoleHomeGuide({ role: 'HR_MANAGER', isOwner: false });
    expect(hrGuide.quickActions.some((a) => a.href.startsWith('/os/pipeline'))).toBe(false);
    expect(hrGuide.quickActions.some((a) => a.href === '/os/staff')).toBe(true);

    // Owner gets Owner Decisions
    const ownerGuide = getRoleHomeGuide({ role: 'OWNER', isOwner: true });
    expect(ownerGuide.quickActions.some((a) => a.href.includes('/os/corner?tab=approvals'))).toBe(true);
  });

  it('covers every NAV route, every launcher app card, and every Home category with plain-English guides and visual specs', () => {
    for (const section of NAV) {
      expect(SECTION_GUIDES[`app:${section.key}`], `Missing SECTION_GUIDES for app:${section.key}`).toBeDefined();
      for (const item of section.items) {
        const [pathname, qs] = item.to.split('?');
        const info = getPageGuide(pathname!, qs ? `?${qs}` : '');
        expect(info.title.length).toBeGreaterThan(2);
        expect(info.summary.length).toBeGreaterThan(15);
        expect(info.whyUsed.length).toBeGreaterThan(15);
        expect(VISUAL_USAGE_SPECS[info.visualType], `Invalid visualType for ${item.to}`).toBeDefined();
      }
    }

    for (const cat of LAUNCHER_CATEGORIES) {
      expect(SECTION_GUIDES[`cat:${cat.id}`], `Missing SECTION_GUIDES for cat:${cat.id}`).toBeDefined();
    }

    expect(Object.keys(PAGE_GUIDES).length).toBeGreaterThanOrEqual(30);
    for (const [key, spec] of Object.entries(VISUAL_USAGE_SPECS)) {
      expect(spec.steps.length, `${key} should have at least 3 visual steps`).toBeGreaterThanOrEqual(3);
      for (const st of spec.steps) {
        expect(st.title.length).toBeGreaterThan(3);
        expect(st.action.length).toBeGreaterThan(10);
        expect(st.result.length).toBeGreaterThan(10);
      }
    }
  });

  it('resolves explicit boxes, tab bars, keyword-matched boxes, and unknown custom boxes cleanly', () => {
    const hero = resolveSectionGuide({ guideId: 'home-hero', pathname: '/os' });
    expect(hero.id).toBe('home-hero');
    expect(hero.visualType).toBe('home-launcher');

    const tabs = resolveSectionGuide({ isTabBar: true, heading: 'Mortgage cases sections', pathname: '/os/coordinator' });
    expect(tabs.whatItIs).toContain('Switches between');
    expect(tabs.visualType).toBe('case-desk');

    const vatBox = resolveSectionGuide({ heading: 'Standard Tax Invoices (5% VAT)', pathname: '/os/accounts' });
    expect(vatBox.visualType).toBe('accounts-vat');

    const customBox = resolveSectionGuide({ heading: 'My Custom Board', hasForm: true, pathname: '/os/custom/demo' });
    expect(customBox.title).toBe('My Custom Board');
    expect(customBox.whatItIs).toContain('form box');
  });

  it('wires top-bar ON/OFF Guide switch, ? overlay, clickable answer -> visual modal, and keeps brand hygiene clean', () => {
    const shell = read('src/components/os/OsShell.tsx');
    const overlay = read('src/components/os/GuideOverlay.tsx');
    const modal = read('src/components/os/VisualUsageModal.tsx');
    const home = read('src/app/os/page.tsx');

    expect(shell).toContain('role="switch"');
    expect(shell).toContain('data-bw-guide-toggle="1"');
    expect(shell).toContain('GuideOverlayLayer');
    expect(shell).toContain('PageQuickGuideBar');

    expect(overlay).toContain('What is this?');
    expect(overlay).toContain('Why is it used?');
    expect(overlay).toContain('Click to see actual visual usage');
    expect(overlay).toContain('VisualUsageModal');

    expect(modal).toContain('Actual Visual Usage');
    expect(modal).toContain('Show box on page');

    expect(home).toContain('data-bw-guide="home-quick-start"');
    expect(home).toContain('Filter workspaces by category');

    // Brand hygiene guard across all new guide files
    const forbiddenHexes = ['#34f0bc', '#22e2ad', '#34dfac', '#e1b84c', '#fbf6e6', '#fbe8a4', '#0284c7', '#6d28d9'];
    const guideFiles = [
      'src/lib/guide/os-guide-catalog.ts',
      'src/components/os/GuideOverlay.tsx',
      'src/components/os/VisualUsageModal.tsx',
      'src/components/os/OsShell.tsx',
      'src/app/os/page.tsx',
    ];
    for (const rel of guideFiles) {
      const content = read(rel);
      expect(content, `Banned Sparkles found in ${rel}`).not.toMatch(/\bSparkles\b/);
      expect(content, `Banned BrainCircuit found in ${rel}`).not.toMatch(/\bBrainCircuit\b/);
      expect(content, `Banned Super-Hub found in ${rel}`).not.toMatch(/Super-Hub/i);
      for (const hex of forbiddenHexes) {
        expect(content.toLowerCase(), `Banned neon hex ${hex} found in ${rel}`).not.toContain(hex);
      }
    }
  });
});
