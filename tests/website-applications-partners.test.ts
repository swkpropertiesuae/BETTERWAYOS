import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/domain/types';

// In-memory app_settings (partners, website form submissions). Anything else Supabase is asked for fails, like an outage.
const table = new Map<string, unknown>();
vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: async () => ({
    from: (name: string) => {
      if (name !== 'app_settings') throw new Error(`no table ${name} in test`);
      return {
        select: () => ({
          eq: (_c: string, key: string) => ({ maybeSingle: async () => ({ data: table.has(key) ? { value: table.get(key) } : null, error: null }) }),
          like: (_c: string, pattern: string) => ({
          order: () => ({
            range: async (from: number, to: number) => {
              const prefix = pattern.slice(0, -1).replace(/\\(.)/g, '$1');
              const rows = [...table].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b));
              return { data: rows.slice(from, to + 1).map(([key, value]) => ({ key, value })), error: null };
            },
          }),
            limit: async () => {
              const prefix = pattern.slice(0, -1).replace(/\\(.)/g, '$1');
              return { data: [...table].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value })), error: null };
            },
          }),
        }),
        upsert: async (row: { key: string; value: unknown }) => {
          table.set(row.key, row.value);
          return { error: null };
        },
      };
    },
    storage: { from: () => ({}) },
  }),
}));

const { parseWebsiteApplication, submitWebsiteApplication } = await import('@/lib/case-logins/website-applications');
const { resetCaseLoginsLocalStoreForTest } = await import('@/lib/case-logins/store');
const partners = await import('@/lib/partners/store');
const { signPartnerToken, verifyPartnerToken } = await import('@/lib/partners/session');
const { websiteRelayedClientIp } = await import('@/lib/security/guards');
const { validateClientFile } = await import('@/lib/case-logins/client-files');

const owner = { id: 'USR-01', name: 'Warda', role: 'OWNER' } as SessionUser;
const teamManager = { id: 'USR-03', name: 'Daniel', role: 'TEAM_MANAGER' } as SessionUser;
const advisor = { id: 'USR-07', name: 'Asif', role: 'ADVISOR' } as SessionUser;

const application = (extra: Record<string, unknown> = {}) => ({
  applicant: {
    fullName: 'Priya Raman Nair',
    email: 'priya@example.com',
    phone: '+971 50 123 4567',
    nationality: 'Indian',
    residency: 'expat_resident',
    employmentType: 'salaried',
    employerOrCompanyName: 'Acme FZ LLC',
    monthlyIncomeAed: 42000,
    existingEmisAed: 1500,
    creditCardLimitsAed: 30000,
  },
  property: {
    emirate: 'Dubai',
    community: 'Dubai Hills Estate',
    propertyType: 'Apartment',
    transactionType: 'Resale Purchase (Secondary)',
    propertyValueAed: 2_000_000,
    requestedLoanAed: 1_600_000,
  },
  consent: { creditCheck: true, shareWithBanks: true, privacyNotice: true },
  password: 'my-secret-pass',
  sourcePage: '/apply',
  ...extra,
});

describe('website application intake', () => {
  beforeEach(() => {
    table.clear();
    resetCaseLoginsLocalStoreForTest();
  });

  it('refuses an application without all three consents or a portal password', () => {
    expect(() => parseWebsiteApplication(application({ consent: { creditCheck: true, shareWithBanks: true } }))).toThrow(/consents/);
    expect(() => parseWebsiteApplication(application({ password: 'short' }))).toThrow(/password/);
    expect(() => parseWebsiteApplication(application({ applicant: { fullName: 'X', email: 'bad', phone: '1' } }))).toThrow(/BAD_REQUEST/);
  });

  it('opens a Case Login on the Team Manager desk with an active portal and a consent record', async () => {
    const { record, clientView } = await submitWebsiteApplication(application(), { ip: '203.0.113.9' });
    expect(record.refId).toMatch(/^BW-LGN-\d{4}-[A-HJKMNP-Z2-9]{6}$/);
    expect(record.pipelineStage).toBe('02_ELIGIBILITY');
    expect(record.teamManagerUserId).toBe('USR-03');
    expect(record.clientPortal.activated).toBe(true);
    expect(record.clientPortal.tempPasswordIssuedOnce).toBeUndefined();
    expect(record.onlineConsent).toMatchObject({ creditCheck: true, shareWithBanks: true, privacyNotice: true, ip: '203.0.113.9' });
    expect(record.propertyDetails.ltvPct).toBe(80);
    expect(clientView.bankApplications).toEqual([]);
    expect(JSON.stringify(clientView)).not.toMatch(/passwordHash|tempPassword|storagePath/);
    // The form ledger keeps the submission, so Website Studio shows it.
    expect([...table.keys()].some((k) => k.startsWith('website_form:') || k.includes('form'))).toBe(true);
  });
});

describe('partner accounts', () => {
  beforeEach(() => {
    table.clear();
    resetCaseLoginsLocalStoreForTest();
  });

  const register = () =>
    partners.registerPartner({
      contactName: 'Omar Haddad',
      agencyName: 'Haddad Realty',
      email: 'Omar@Haddad.ae',
      phone: '+971 55 000 1111',
      reraBrn: '12345',
      reraOrn: '7788',
      password: 'partner-pass-1',
      agreement: true,
    });

  it('stays pending until staff approve, and only managers can approve', async () => {
    const p = await register();
    expect(p.status).toBe('pending');
    expect(p.code).toMatch(/^BWP-[A-Z2-9]{5}$/);
    await expect(register()).rejects.toThrow(/CONFLICT/);
    await expect(partners.signInPartner('omar@haddad.ae', 'partner-pass-1')).rejects.toThrow(/PENDING_APPROVAL/);
    await expect(partners.decidePartner(advisor, p.id, 'approve')).rejects.toThrow(/FORBIDDEN/);
    await partners.decidePartner(teamManager, p.id, 'approve');
    await expect(partners.signInPartner('omar@haddad.ae', 'wrong-password')).rejects.toThrow(/UNAUTHORIZED/);
    const signedIn = await partners.signInPartner('OMAR@haddad.ae', 'partner-pass-1');
    expect(signedIn.lastLoginAt).toBeTruthy();
    expect(JSON.stringify(partners.toPublic(signedIn))).not.toContain('passwordHash');
    await partners.decidePartner(owner, p.id, 'suspend', 'Licence expired');
    await expect(partners.signInPartner('omar@haddad.ae', 'partner-pass-1')).rejects.toThrow(/FORBIDDEN/);
  });

  it('shows a partner only first name, stage and their own payouts for the clients they referred', async () => {
    const p = await register();
    await partners.decidePartner(owner, p.id, 'approve');
    const { record } = await submitWebsiteApplication(application({ partnerRef: p.code.toLowerCase() }));
    expect(record.partnerRef).toBe(p.code);
    await submitWebsiteApplication(application({ applicant: { ...application().applicant, fullName: 'Other Client', email: 'o@example.com' } }));

    const fresh = (await partners.getPartner(p.id))!;
    const dash = await partners.partnerDashboard(fresh);
    expect(dash.referrals).toHaveLength(1);
    expect(dash.referrals[0]).toMatchObject({ ref: record.refId, clientFirstName: 'Priya', stage: 'Eligibility & Fact-Find' });
    expect(Object.keys(dash.referrals[0]).sort()).toEqual(['clientFirstName', 'ref', 'stage', 'stageOrder', 'submittedAt', 'updatedAt']);
    expect(JSON.stringify(dash)).not.toMatch(/monthlyIncome|requestedLoan|ratePct|42000|passwordHash/);

    await expect(partners.recordPartnerPayout(teamManager, p.id, { caseRefId: record.refId, amountAed: 5000 })).rejects.toThrow(/FORBIDDEN/);
    await expect(partners.recordPartnerPayout(owner, p.id, { caseRefId: 'BW-LGN-2026-0000', amountAed: 5000 })).rejects.toThrow(/not one of this partner/);
    const withPayout = await partners.recordPartnerPayout(owner, p.id, { caseRefId: record.refId, amountAed: 5000 });
    expect(withPayout.payouts[0]).toMatchObject({ amountAed: 5000, status: 'pending', clientFirstName: 'Priya' });
    const paid = await partners.recordPartnerPayout(owner, p.id, { payoutId: withPayout.payouts[0].id, status: 'paid' });
    expect(paid.payouts[0].status).toBe('paid');
    expect(paid.payouts[0].paidAt).toBeTruthy();

    // Editing only the note keeps the payout paid (it used to fall back to "pending").
    const noted = await partners.recordPartnerPayout(owner, p.id, { payoutId: withPayout.payouts[0].id, note: 'Bank ref 123' });
    expect(noted.payouts[0]).toMatchObject({ status: 'paid', note: 'Bank ref 123' });
    expect(noted.payouts[0].paidAt).toBeTruthy();
    // One payout per case.
    await expect(partners.recordPartnerPayout(owner, p.id, { caseRefId: record.refId, amountAed: 100 })).rejects.toThrow(/already recorded/);
  });

  it('signs partner sessions and rejects tampered ones', () => {
    const token = signPartnerToken('ptn-1', 'BWP-AAAAA');
    expect(verifyPartnerToken(token)).toMatchObject({ partnerId: 'ptn-1', code: 'BWP-AAAAA' });
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), partnerId: 'ptn-2' })).toString('base64url');
    expect(verifyPartnerToken(`${forged}.${sig}`)).toBeNull();
  });
});

describe('website relay and uploads', () => {
  it('trusts a relayed visitor IP only when the website signed it recently', () => {
    process.env.BW_INTAKE_HMAC_SECRET = 'test-secret';
    const ts = String(Date.now());
    const sign = (ip: string, t: string) => crypto.createHmac('sha256', 'test-secret').update(`${ip}|${t}`).digest('hex');
    const req = (headers: Record<string, string>) => new Request('https://os.example/api', { headers });
    expect(websiteRelayedClientIp(req({ 'x-betterway-client-ip': '198.51.100.7', 'x-betterway-relay-ts': ts, 'x-betterway-relay-sig': sign('198.51.100.7', ts) }))).toBe('198.51.100.7');
    expect(websiteRelayedClientIp(req({ 'x-betterway-client-ip': '198.51.100.8', 'x-betterway-relay-ts': ts, 'x-betterway-relay-sig': sign('198.51.100.7', ts) }))).toBeNull();
    const old = String(Date.now() - 10 * 60_000);
    expect(websiteRelayedClientIp(req({ 'x-betterway-client-ip': '198.51.100.7', 'x-betterway-relay-ts': old, 'x-betterway-relay-sig': sign('198.51.100.7', old) }))).toBeNull();
    delete process.env.BW_INTAKE_HMAC_SECRET;
  });

  it('checks uploaded files by size, extension and content', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    expect(validateClientFile('payslip.pdf', 'application/pdf', pdf)).toBeNull();
    expect(validateClientFile('payslip.pdf', 'application/pdf', new Uint8Array([0x4d, 0x5a, 0, 0]))).toMatch(/damaged/);
    expect(validateClientFile('tool.exe', 'application/octet-stream', pdf)).toMatch(/Upload a PDF/);
    expect(validateClientFile('big.pdf', 'application/pdf', new Uint8Array(11 * 1024 * 1024))).toMatch(/10 MB/);
  });
});
