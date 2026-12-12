import { describe, expect, it } from 'vitest';
import { isVaultAssigner, serializeVaultLeadForUser, type VaultLeadRecord } from '@/lib/vault/lead-vault';

const lead = {
  id: 'VLT-1', vaultCode: 'VLT-1', clientName: 'Real Client', rawPhone: '+971501234567', rawEmail: 'real@client.ae',
  emiratesId: '784-1999-1234567-1', community: 'Marina', propertyType: 'Apartment', borrowerProfile: 'Salaried',
  loanRangeLabel: 'Band', sourceChannel: 'x', stage: 'New', advisorBrief: 'Call Real Client', sharedWithUserIds: ['A', 'B'],
  unmaskedUserIds: ['A'], activityLog: [], createdBy: 'O', createdByName: 'Owner', createdAt: '', updatedAt: '',
} as unknown as VaultLeadRecord;

describe('vault assignment: masked vs unmasked', () => {
  it('shows contact only to the person the lead was assigned unmasked, never EID', () => {
    const a = serializeVaultLeadForUser(lead, { id: 'A', role: 'ADVISOR', isOwner: false }) as unknown as Record<string, unknown>;
    expect(a.phoneDisplay).toBe('+971501234567');
    expect(a.displayName).toBe('Real Client');
    expect(a.emiratesIdDisplay).not.toContain('784');
    const b = serializeVaultLeadForUser(lead, { id: 'B', role: 'ADVISOR', isOwner: false }) as unknown as Record<string, unknown>;
    expect(JSON.stringify(b)).not.toContain('+971501234567');
    expect(JSON.stringify(b)).not.toContain('Real Client');
    expect(serializeVaultLeadForUser(lead, { id: 'C', role: 'ADVISOR', isOwner: false })).toBeNull();
  });
  it('team managers may assign, other advisors may not', () => {
    expect(isVaultAssigner({ role: 'TEAM_MANAGER' })).toBe(true);
    expect(isVaultAssigner({ role: 'ADVISOR' })).toBe(false);
  });
});
