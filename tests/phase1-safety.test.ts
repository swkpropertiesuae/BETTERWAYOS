import { describe, expect, it } from 'vitest';
import { resolveStaffZadarmaExtension } from '@/lib/zadarma/store';
import { canResetPasswordFor } from '@/lib/auth/password-policy';
import { currentVatQuarter } from '@/lib/executive/service';

describe('phase 1 safety fixes', () => {
  it('never lends reception extension 100 to someone with no extension', () => {
    const cfg = { pbxId: '778899', defaultDid: '+97145001234', extensionMap: {} };
    const ext = resolveStaffZadarmaExtension(cfg, 'USR-NEW');
    expect(ext.assigned).toBe(false);
    expect(ext.ext).toBe('');
    expect(ext.sipLogin).toBe('');
    expect(ext.webrtcEnabled).toBe(false);

    const mapped = resolveStaffZadarmaExtension(
      { ...cfg, extensionMap: { 'USR-01': { userId: 'USR-01', ext: '101' } } } as never,
      'USR-01',
    );
    expect(mapped).toMatchObject({ assigned: true, ext: '101', sipLogin: '778899-101' });
  });

  it('keeps admin-tier password resets with the Owners', () => {
    expect(canResetPasswordFor('HR_MANAGER', 'ADVISOR')).toBe(true);
    expect(canResetPasswordFor('HR_MANAGER', 'OFFICE_ADMIN')).toBe(false);
    expect(canResetPasswordFor('OFFICE_ADMIN', 'OPERATIONS_MANAGER')).toBe(false);
    expect(canResetPasswordFor('OWNER', 'HR_MANAGER')).toBe(true);
  });

  it('works out the VAT quarter in Dubai time', () => {
    // 31 Mar 2026 22:00 UTC is already 1 April in Dubai, so Q2.
    expect(currentVatQuarter(new Date('2026-03-31T22:00:00Z'))).toEqual({ from: '2026-04-01', to: '2026-06-30' });
    expect(currentVatQuarter(new Date('2026-12-13T10:00:00Z'))).toEqual({ from: '2026-10-01', to: '2026-12-31' });
  });
});
