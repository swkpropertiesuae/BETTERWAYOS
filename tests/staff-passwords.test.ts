import fs from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/domain/types';
import { hashPassword, verifyPassword } from '@/lib/auth/password';

type Row = { id: string; name: string; email: string; role: string; designation: string; active: boolean; password_hash: string };
const users = new Map<string, Row>();
const audits: string[] = [];
let activeUser: SessionUser | null = null;

function query(rows: () => Row[]) {
  const filters: Array<[string, unknown]> = [];
  const pick = () => rows().filter((r) => filters.every(([k, v]) => (r as Record<string, unknown>)[k] === v));
  const q = {
    eq(col: string, val: unknown) {
      filters.push([col, val]);
      return q;
    },
    order: async () => ({ data: pick(), error: null }),
    maybeSingle: async () => ({ data: pick()[0] ?? null, error: null }),
  };
  return q;
}

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: async () => ({
    from: () => ({
      select: () => query(() => [...users.values()]),
      update: (patch: Partial<Row>) => ({
        eq: async (_col: string, id: string) => {
          const r = users.get(id);
          if (r) users.set(id, { ...r, ...patch });
          return { error: null };
        },
      }),
    }),
  }),
}));

vi.mock('@/lib/auth/approvals', () => ({
  logAudit: async (_a: unknown, _t: string, id: string, action: string) => {
    audits.push(`${action}:${id}`);
  },
}));

vi.mock('@/lib/auth/session', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/session')>('@/lib/auth/session');
  return {
    ...actual,
    requireSession: async () => {
      if (!activeUser) {
        const { NextResponse } = await import('next/server');
        return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
      }
      return { user: activeUser };
    },
  };
});

const policy = await import('@/lib/auth/password-policy');
const changeRoute = await import('@/app/api/v1/auth/password/route');
const resetRoute = await import('@/app/api/v1/staff/password-reset/route');
const guards = await import('@/lib/security/guards');

function seed(id: string, name: string, role: string, password: string) {
  users.set(id, {
    id,
    name,
    email: `${name.toLowerCase()}@example.test`,
    role,
    designation: role,
    active: true,
    password_hash: hashPassword(password),
  });
}

function as(id: string) {
  const r = users.get(id)!;
  activeUser = { id: r.id, name: r.name, email: r.email, role: r.role, isDemoAccount: false } as unknown as SessionUser;
}

const post = (body: unknown) =>
  new Request('http://localhost/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

beforeEach(() => {
  users.clear();
  audits.length = 0;
  guards.resetSecurityRateLimitersForTest();
  seed('USR-01', 'Owner', 'OWNER', 'Owner-pass-1');
  seed('USR-02', 'Partner', 'OWNER', 'Partner-pass-2');
  seed('USR-05', 'Hr', 'HR_MANAGER', 'Hr-pass-0005');
  seed('USR-07', 'Advisor', 'ADVISOR', 'Advisor-pass-7');
  activeUser = null;
});

describe('password rules', () => {
  it('accepts a sound password and explains weak ones', () => {
    expect(policy.passwordProblem('Sunrise-Dubai-42', 'asif@x.ae')).toBeNull();
    expect(policy.passwordProblem('short1', '')).toMatch(/at least 10/);
    expect(policy.passwordProblem('onlyletterslong', '')).toMatch(/letters and numbers/);
    expect(policy.passwordProblem('asif-is-great-9', 'asif@x.ae')).toMatch(/email name/);
    expect(policy.passwordProblem('Betterway#Office1', '')).toMatch(/easy to guess/);
  });

  it('makes random temporary passwords that pass the rules', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const pw = policy.generateTempPassword();
      expect(pw).toMatch(/^Bw-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
      expect(policy.passwordProblem(pw, 'someone@x.ae')).toBeNull();
      seen.add(pw);
    }
    expect(seen.size).toBe(50);
  });

  it('lets only Owners reset Owners', () => {
    expect(policy.canResetPasswordFor('OWNER', 'OWNER')).toBe(true);
    expect(policy.canResetPasswordFor('HR_MANAGER', 'OWNER')).toBe(false);
    expect(policy.canResetPasswordFor('OFFICE_ADMIN', 'ADVISOR')).toBe(true);
    expect(policy.canResetPasswordFor('ADVISOR', 'ADVISOR')).toBe(false);
    // Admin-tier accounts are Owner-only, so HR and the Office Admin cannot take over each other.
    expect(policy.canResetPasswordFor('HR_MANAGER', 'OFFICE_ADMIN')).toBe(false);
    expect(policy.canResetPasswordFor('OFFICE_ADMIN', 'HR_MANAGER')).toBe(false);
    expect(policy.canResetPasswordFor('HR_MANAGER', 'TEAM_MANAGER')).toBe(false);
    expect(policy.canResetPasswordFor('OWNER', 'OFFICE_ADMIN')).toBe(true);
  });
});

describe('POST /api/v1/auth/password', () => {
  it('needs a signed-in user', async () => {
    const res = await changeRoute.POST(post({ currentPassword: 'x', newPassword: 'y' }));
    expect(res.status).toBe(401);
  });

  it('refuses a wrong current password and keeps the old one', async () => {
    as('USR-07');
    const res = await changeRoute.POST(post({ currentPassword: 'wrong-pass-1', newPassword: 'Fresh-start-88' }));
    expect(res.status).toBe(400);
    expect(verifyPassword('Advisor-pass-7', users.get('USR-07')!.password_hash)).toBe(true);
    expect(audits).toContain('PASSWORD_CHANGE_FAILED:USR-07');
  });

  it('refuses a weak new password', async () => {
    as('USR-07');
    const res = await changeRoute.POST(post({ currentPassword: 'Advisor-pass-7', newPassword: 'abc' }));
    expect(res.status).toBe(400);
  });

  it('changes the password when the current one is right', async () => {
    as('USR-07');
    const res = await changeRoute.POST(post({ currentPassword: 'Advisor-pass-7', newPassword: 'Fresh-start-88' }));
    expect(res.status).toBe(200);
    const hash = users.get('USR-07')!.password_hash;
    expect(verifyPassword('Fresh-start-88', hash)).toBe(true);
    expect(verifyPassword('Advisor-pass-7', hash)).toBe(false);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(audits).toContain('PASSWORD_CHANGED:USR-07');
  });

  it('refuses the demo account', async () => {
    as('USR-07');
    (activeUser as unknown as { isDemoAccount: boolean }).isDemoAccount = true;
    const res = await changeRoute.POST(post({ currentPassword: 'Advisor-pass-7', newPassword: 'Fresh-start-88' }));
    expect(res.status).toBe(403);
  });
});

describe('/api/v1/staff/password-reset', () => {
  it('is closed to advisors', async () => {
    as('USR-07');
    expect((await resetRoute.GET()).status).toBe(403);
    expect((await resetRoute.POST(post({ userId: 'USR-05' }))).status).toBe(403);
  });

  it('lists only the staff HR may reset (no Owners, not themselves)', async () => {
    as('USR-05');
    const j = await (await resetRoute.GET()).json();
    expect(j.staff.map((s: Row) => s.id)).toEqual(['USR-07']);
    expect(JSON.stringify(j)).not.toContain('password_hash');
  });

  it('stops HR resetting an Owner, and anyone resetting themselves here', async () => {
    as('USR-05');
    expect((await resetRoute.POST(post({ userId: 'USR-01' }))).status).toBe(403);
    expect((await resetRoute.POST(post({ userId: 'USR-05' }))).status).toBe(400);
  });

  it('gives a new temporary password that works, once', async () => {
    as('USR-01');
    const res = await resetRoute.POST(post({ userId: 'USR-02' }));
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(verifyPassword(j.tempPassword, users.get('USR-02')!.password_hash)).toBe(true);
    expect(verifyPassword('Partner-pass-2', users.get('USR-02')!.password_hash)).toBe(false);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(audits).toContain('PASSWORD_RESET:USR-02');
  });

  it('rejects unknown or malformed ids', async () => {
    as('USR-01');
    expect((await resetRoute.POST(post({ userId: 'USR-99' }))).status).toBe(404);
    expect((await resetRoute.POST(post({ userId: "x' or 1=1" }))).status).toBe(400);
  });
});

describe('menu and guide', () => {
  it('shows My password to every role and has a guide entry', async () => {
    const { NAV, canSee } = await import('@/lib/os-nav');
    const item = NAV.flatMap((s) => s.items).find((i) => i.to === '/os/account')!;
    expect(item).toBeTruthy();
    for (const role of ['OWNER', 'ADVISOR', 'HR_MANAGER', 'IT_MARKETING']) expect(canSee(item.access, { role })).toBe(true);
    expect(fs.readFileSync('src/lib/guide/os-guide-catalog.ts', 'utf8')).toContain("'/os/account'");
  });
});
