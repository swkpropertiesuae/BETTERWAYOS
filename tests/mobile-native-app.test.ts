import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readBearerToken, signSessionToken, verifySessionToken } from '@/lib/auth/session';
import { dbrPct, dubaiCashToClose, maxLtvPct, monthlyPayment } from '../mobile/src/lib/mortgage';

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

describe('mobile quick-quote maths (CBUAE planning rules)', () => {
  it('amortises like a standard annuity', () => {
    expect(monthlyPayment(1_000_000, 0, 25)).toBeCloseTo(3333.33, 1);
    expect(monthlyPayment(2_000_000, 4.25, 25)).toBeCloseTo(10834.81, 0);
    expect(monthlyPayment(0, 4, 25)).toBe(0);
  });

  it('applies CBUAE first-home LTV caps', () => {
    expect(maxLtvPct('expat', 2_500_000)).toBe(80);
    expect(maxLtvPct('expat', 6_000_000)).toBe(70);
    expect(maxLtvPct('national', 2_500_000)).toBe(85);
    expect(maxLtvPct('national', 6_000_000)).toBe(75);
  });

  it('stresses DBR at 6.5% and counts card limits at 5%', () => {
    const dbr = dbrPct({ income: 40_000, loan: 2_000_000, years: 25, existingEmis: 2_000, cardLimits: 20_000 });
    const expected = ((monthlyPayment(2_000_000, 6.5, 25) + 2_000 + 1_000) / 40_000) * 100;
    expect(dbr).toBeCloseTo(expected, 6);
    expect(dbrPct({ income: 0, loan: 1, years: 1, existingEmis: 0, cardLimits: 0 })).toBe(0);
  });

  it('adds DLD, mortgage registration and agency fees to the down payment', () => {
    // 500k down + 100,580 DLD + 5,290 reg + 52,500 agency incl. VAT
    expect(dubaiCashToClose(2_500_000, 2_000_000)).toBeCloseTo(658_370, 0);
  });
});
