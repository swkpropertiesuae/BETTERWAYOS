import { describe, expect, it } from 'vitest';
import { passwordFingerprint, signSessionForUser, verifySessionToken } from '@/lib/auth/session';

describe('sessions end when the password changes', () => {
  it('binds a new session to the password it was opened with', () => {
    const token = signSessionForUser({ id: 'USR-X', role: 'ADVISOR', email: 'a@example.com', password_hash: 'hash-1' });
    const payload = verifySessionToken(token);
    expect(payload?.pv).toBe(passwordFingerprint('hash-1'));
    expect(payload?.iat).toBeTypeOf('number');
  });

  it('a changed or reset password no longer matches old sessions', () => {
    expect(passwordFingerprint('hash-1')).not.toBe(passwordFingerprint('hash-2'));
    // The fingerprint is keyed: it does not expose the stored hash.
    expect(passwordFingerprint('hash-1')).not.toContain('hash-1');
  });

  it('a tampered fingerprint breaks the signature', () => {
    const token = signSessionForUser({ id: 'USR-X', role: 'ADVISOR', email: 'a@example.com', password_hash: 'hash-1' });
    const [body, sig] = token.split('.');
    const forged = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    forged.pv = passwordFingerprint('hash-2');
    expect(verifySessionToken(`${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${sig}`)).toBeNull();
  });
});
