import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readBearerToken, signSessionToken, verifySessionToken } from '@/lib/auth/session';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('native app Bearer session', () => {
  it('parses only well-formed Bearer headers', () => {
    expect(readBearerToken('Bearer abc.def')).toBe('abc.def');
    expect(readBearerToken('bearer   abc.def ')).toBe('abc.def');
    expect(readBearerToken('Basic abc')).toBeUndefined();
    expect(readBearerToken('Bearer a b')).toBeUndefined();
    expect(readBearerToken(null)).toBeUndefined();
  });

  it('a Bearer token is the same signed session token as the cookie', () => {
    const token = signSessionToken({ userId: 'U1', role: 'OWNER', email: 'o@x.com' });
    expect(verifySessionToken(readBearerToken(`Bearer ${token}`))?.userId).toBe('U1');
    expect(verifySessionToken(readBearerToken(`Bearer ${token}x`))).toBeNull();
  });

  it('login returns the token only to clients that opt in as native', () => {
    const src = read('src/app/api/v1/auth/login/route.ts');
    expect(src).toMatch(/x-bw-client'\) === 'native'/);
    expect(src).toMatch(/\.\.\.\(isNative \? \{ token \} : \{\}\)/);
  });

  it('middleware accepts Bearer and still enforces owner-only prefixes', () => {
    const src = read('src/middleware.ts');
    expect(src).toMatch(/Bearer\\s\+\(\\S\+\)/);
    expect(src).toMatch(/OWNER_ONLY_PREFIXES\.some/);
  });
});

describe('mobile calculators stay identical to the web OS', () => {
  it.each(['uae-calculators.ts', 'cbuae-math.ts', 'excel-specs.ts'])('%s is a byte-for-byte copy', (f) => {
    expect(read(`mobile/src/lib/shared/${f}`)).toBe(read(`src/lib/domain/${f}`));
  });

  it('attachment types used by the shared office types are a byte-for-byte copy', () => {
    expect(read('mobile/src/lib/workspace/attachments-types.ts')).toBe(read('src/lib/workspace/attachments-types.ts'));
  });

  it('office types (invoices, notes, alarms, home board) are a byte-for-byte copy', () => {
    expect(read('mobile/src/lib/shared/office.ts')).toBe(read('src/lib/office/types.ts'));
  });

  it('exposes a read-only office geofence for the app', () => {
    const src = read('src/app/api/v1/attendance/checkin/route.ts');
    expect(src).toMatch(/export async function GET\(\)/);
    expect(src).toMatch(/geofence_radius_m/);
    expect(src).not.toMatch(/office_ip_cidr|wifi_bssid/);
  });
});
