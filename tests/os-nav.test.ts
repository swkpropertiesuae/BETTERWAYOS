import { describe, expect, it } from 'vitest';
import { NAV, canSee, findNav, launcherApps } from '@/lib/os-nav';

describe('SWKOS-style navigation (src/lib/os-nav.ts)', () => {
  it('keeps the Betterway OS section order and names (including Cold Calling & Dedicated Expenses)', () => {
    expect(NAV.map((s) => s.key)).toEqual([
      'cold_calling', 'expenses', 'inside', 'shabib_corner', 'command', 'dashboard', 'master_log', 'pipeline', 'clients', 'mortgage_desk',
      'sales', 'vault', 'finance', 'compliance', 'website', 'team', 'field', 'ai_lab', 'tools', 'admin',
    ]);
    expect(NAV.find((s) => s.key === 'shabib_corner')!.items.slice(0, 2).map((i) => i.label)).toEqual(['Owner Home', 'Decisions']);
  });

  it('matches ?tab= items exactly and falls back to the page item', () => {
    expect(findNav('/os/crm', '?tab=vault')?.item.label).toBe('Client vault');
    expect(findNav('/os/crm', '')?.item.label).toBe('Leads & Enquiries');
    expect(findNav('/os/crm', '?tab=unknown')?.item.label).toBe('Leads & Enquiries');
    expect(findNav('/os/master-log/banks')?.item.label).toBe('Partner banks & APL');
    expect(findNav('/os/master-log/currencies')?.item.label).toBe('Company records');
    expect(findNav('/os/corner', '?tab=approvals')?.section.label).toBe('Owner');
    expect(findNav('/os/coordinator', '?tab=disbursed')?.section.label).toBe('Mortgage Desk');
    expect(findNav('/inside')?.item.label).toBe('Open Betterway Inside');
    expect(findNav('/os/nowhere')).toBeNull();
  });

  it('applies role access to items and launcher apps', () => {
    expect(canSee('owner', { role: 'OWNER', isOwner: true })).toBe(true);
    expect(canSee('owner', { role: 'TEAM_MANAGER', isOwner: false })).toBe(false);
    expect(canSee('pipeline', { role: 'HR_MANAGER' })).toBe(false);
    expect(canSee('website', { role: 'IT_MARKETING' })).toBe(true);
    expect(canSee(undefined, null)).toBe(false);
    const hr = launcherApps({ role: 'HR_MANAGER', isOwner: false }).map((a) => a.key);
    expect(hr).toContain('team');
    expect(hr).not.toContain('shabib_corner');
    expect(hr).not.toContain('pipeline');
    const advisorInside = launcherApps({ role: 'ADVISOR', isOwner: false }).find((a) => a.key === 'inside')!;
    expect(advisorInside.items.map((i) => i.to)).toEqual(['/inside']);
    expect(launcherApps({ role: 'OWNER', isOwner: true })).toHaveLength(NAV.length);
  });

  it('points every item at an existing page', async () => {
    const fs = await import('node:fs');
    for (const s of NAV)
      for (const i of s.items) {
        const path = i.to.split('?')[0]!;
        const reg = path.match(/^\/os\/master-log\/(.+)$/);
        const file = reg ? 'src/app/os/master-log/[registry]/page.tsx' : `src/app${path}/page.tsx`;
        expect(fs.existsSync(file), `${i.label} -> ${file}`).toBe(true);
      }
  });
});
