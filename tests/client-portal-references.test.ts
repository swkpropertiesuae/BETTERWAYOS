import { describe, expect, it } from 'vitest';
import { clientPortalPasswordProblem } from '@/lib/auth/password-policy';
import { newReference, randomReferenceTail } from '@/lib/security/reference-codes';
import { extractRefIdFromText } from '@/lib/case-logins/mail-analyzer';
import { generatePermanentLeadRef } from '@/lib/leads/store';

describe('client reference numbers', () => {
  it('end in 6 characters without look-alikes', () => {
    for (let i = 0; i < 500; i++) expect(randomReferenceTail()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(newReference('BW-LGN', '2026', new Set())).toMatch(/^BW-LGN-2026-[A-HJKMNP-Z2-9]{6}$/);
    expect(generatePermanentLeadRef(new Set())).toMatch(/^BW-REF-\d{4}-[A-HJKMNP-Z2-9]{6}$/);
  });

  it('are not guessable: 10,000 new references never repeat', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 10_000; i++) seen.add(newReference('BW-LGN', '2026', seen));
    expect(seen.size).toBe(10_000);
  });

  it('old and new references are both found in bank emails', () => {
    expect(extractRefIdFromText('Re: BW-LGN-2026-4101 valuation')).toBe('BW-LGN-2026-4101');
    expect(extractRefIdFromText('re: bw-lgn-2026-k7m4qx pre-approval')).toBe('BW-LGN-2026-K7M4QX');
  });
});

describe('client portal passwords', () => {
  it('keep the 8-character minimum the website form uses', () => {
    expect(clientPortalPasswordProblem('sunrise7')).toBeNull();
    expect(clientPortalPasswordProblem('short1')).toMatch(/8 characters/);
  });

  it('refuse the guessable ones and the reference number itself', () => {
    for (const weak of ['password', 'Password1', '12345678', 'qwerty123', 'aaaaaaaa', 'Dubai2026', 'betterway1']) {
      expect(clientPortalPasswordProblem(weak)).toMatch(/too easy/);
    }
    expect(clientPortalPasswordProblem('bw-lgn-2026-k7m4qx!', 'BW-LGN-2026-K7M4QX')).toMatch(/reference/);
  });
});
