import { describe, expect, it } from 'vitest';
import { NAV, canSee, findNav, launcherApps } from '@/lib/os-nav';

describe('Navigation (src/lib/os-nav.ts)', () => {
  it('keeps the pipeline-first section order', () => {
    expect(NAV.map((s) => s.key)).toEqual(['cases', 'daily', 'operations', 'compliance', 'clients', 'home', 'messages', 'finance', 'team', 'owner', 'admin']);
    expect(NAV[0]!.items.slice(0, 2).map((i) => i.to)).toEqual(['/os/cases', '/os/cases?new=1']);
    expect(findNav('/os/daily', '?tab=logins')?.item.label).toBe('Logins & pre-approvals');
    expect(findNav('/os/banks')?.item.label).toBe('Bank rates — today');
    expect(findNav('/os/uae-compliance', '?tab=kyc_cdd')?.section.label).toBe('Compliance');
    expect(findNav('/os/deals', '?tab=transfers')?.item.label).toBe('Trustee & transfer');
  });

  it('matches ?tab= items exactly and falls back to the page item', () => {
    expect(findNav('/os/crm', '?tab=whatsapp')?.item.label).toBe('WhatsApp');
    expect(findNav('/os/crm', '')?.item.label).toBe('Leads & enquiries');
    expect(findNav('/os/crm', '?tab=unknown')?.item.label).toBe('Leads & enquiries');
    expect(findNav('/os/master-log/currencies')?.item.label).toBe('Company records');
    expect(findNav('/os/corner', '?tab=approvals')?.section.label).toBe('Owner');
    expect(findNav('/os/playbook', '?tab=banks')?.item.label).toBe('Playbook & templates');
    expect(findNav('/os/inside', '?tab=bank-desk')?.item.label).toBe('Team chat');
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
    expect(hr).not.toContain('owner');
    expect(hr).not.toContain('cases');
    expect(hr).not.toContain('operations');
    expect(launcherApps({ role: 'ADVISOR', isOwner: false }).map((a) => a.key)).not.toContain('owner');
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
