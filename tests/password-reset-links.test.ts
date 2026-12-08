import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '@/lib/domain/types';
import { hashPassword, verifyPassword } from '@/lib/auth/password';

type Row = { id: string; name: string; email: string; role: string; designation: string; active: boolean; password_hash: string };
const users = new Map<string, Row>();
const settings = new Map<string, unknown>();
const notifications: Array<{ recipient_user_id: string; title: string }> = [];
const audits: string[] = [];
const emails: Array<{ toEmail: string; body: string }> = [];
let activeUser: SessionUser | null = null;

function query(rows: () => Row[]) {
  const filters: Array<(r: Row) => boolean> = [];
  const pick = () => rows().filter((r) => filters.every((f) => f(r)));
  const q = {
    eq(col: string, val: unknown) {
      filters.push((r) => (r as Record<string, unknown>)[col] === val);
      return q;
    },
    in(col: string, vals: unknown[]) {
      filters.push((r) => vals.includes((r as Record<string, unknown>)[col]));
      return q;
    },
    order: async () => ({ data: pick(), error: null }),
    maybeSingle: async () => ({ data: pick()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => void) => resolve({ data: pick(), error: null }),
  };
  return q;
}

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: async () => ({
    from: (table: string) => ({
      select: () => query(() => [...users.values()]),
      insert: async (rows: unknown) => {
        if (table === 'notifications') notifications.push(...(rows as typeof notifications));
        return { error: null };
      },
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

vi.mock('@/lib/office/store', () => ({
  readSetting: async (k: string, fallback: unknown) => (settings.has(k) ? settings.get(k) : fallback),
  writeSetting: async (k: string, v: unknown) => void settings.set(k, v),
  deleteSetting: async (k: string) => void settings.delete(k),
  listSettings: async (prefix: string) =>
    Object.fromEntries([...settings].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v])),
  withSharedLock: async (_n: string, fn: () => Promise<unknown>) => fn(),
}));

vi.mock('@/lib/auth/approvals', () => ({
  logAudit: async (_a: unknown, _t: string, id: string, action: string) => void audits.push(`${action}:${id}`),
}));
vi.mock('@/lib/notifications/push-dispatch', () => ({ dispatchExpoPushToUsers: async () => ({ sent: 0, skipped: 0 }) }));
vi.mock('@/lib/security/login-lockout-shared', () => ({ clearLoginFailuresShared: async () => undefined }));
vi.mock('@/lib/case-logins/mail-analyzer', () => ({
  dispatchPlatformEmailBestEffort: async (p: { toEmail: string; body: string }) => {
    emails.push(p);
    return 'PLATFORM_MAILBOX';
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

const forgotRoute = await import('@/app/api/v1/auth/forgot-password/route');
const resetRoute = await import('@/app/api/v1/auth/reset-password/route');
const adminRoute = await import('@/app/api/v1/staff/password-reset/route');
const guards = await import('@/lib/security/guards');

function seed(id: string, name: string, role: string, password: string) {
  users.set(id, { id, name, email: `${name.toLowerCase()}@example.test`, role, designation: role, active: true, password_hash: hashPassword(password) });
}
function as(id: string) {
  const r = users.get(id)!;
  activeUser = { id: r.id, name: r.name, email: r.email, role: r.role, isDemoAccount: false } as unknown as SessionUser;
}
const post = (body: unknown, url = 'http://localhost/api') =>
  new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const tokenOf = (link: string) => new URL(link).searchParams.get('token')!;

async function issueLinkFor(userId: string, adminId = 'USR-05') {
  as(adminId);
  const res = await adminRoute.POST(post({ userId, mode: 'link' }));
  expect(res.status).toBe(200);
  activeUser = null;
  return (await res.json()) as { link: string; emailed: boolean; emailBody: string };
}

beforeEach(() => {
  users.clear();
  settings.clear();
  notifications.length = 0;
  audits.length = 0;
  emails.length = 0;
  guards.resetSecurityRateLimitersForTest();
  seed('USR-01', 'Owner', 'OWNER', 'Owner-pass-1');
  seed('USR-02', 'Partner', 'OWNER', 'Partner-pass-2');
  seed('USR-05', 'Hr', 'HR_MANAGER', 'Hr-pass-0005');
  seed('USR-07', 'Advisor', 'ADVISOR', 'Advisor-pass-7');
  activeUser = null;
});

describe('forgot password request', () => {
  it('alerts the admins who may reset that person, and lists the request for them', async () => {
    const res = await forgotRoute.POST(post({ email: 'Advisor@Example.test' }));
    expect(res.status).toBe(200);
    expect(notifications.map((n) => n.recipient_user_id).sort()).toEqual(['USR-01', 'USR-02', 'USR-05']);

    as('USR-05');
    const list = await (await adminRoute.GET()).json();
    expect(list.requests.map((r: { userId: string }) => r.userId)).toEqual(['USR-07']);
  });

  it('only alerts Owners when an Owner forgets, and does not repeat the alert straight away', async () => {
    await forgotRoute.POST(post({ email: 'owner@example.test' }));
    await forgotRoute.POST(post({ email: 'owner@example.test' }));
    expect(notifications.map((n) => n.recipient_user_id)).toEqual(['USR-02']);
    as('USR-05');
    expect((await (await adminRoute.GET()).json()).requests).toEqual([]);
  });

  it('answers the same for an unknown email and alerts nobody', async () => {
    const known = await (await forgotRoute.POST(post({ email: 'advisor@example.test' }))).json();
    notifications.length = 0;
    const unknown = await (await forgotRoute.POST(post({ email: 'nobody@example.test' }))).json();
    expect(unknown).toEqual(known);
    expect(notifications).toEqual([]);
  });
});

describe('emailed reset link', () => {
  it('lets the person set a new password once, and clears the request', async () => {
    await forgotRoute.POST(post({ email: 'advisor@example.test' }));
    const issued = await issueLinkFor('USR-07');
    expect(issued.link).toMatch(/\/reset-password\?token=/);
    expect(emails[0].toEmail).toBe('advisor@example.test');
    expect(emails[0].body).toContain(issued.link);

    const token = tokenOf(issued.link);
    const check = await resetRoute.GET(new Request(`http://localhost/api?token=${token}`));
    expect((await check.json()).email).toBe('advisor@example.test');

    const res = await resetRoute.POST(post({ token, newPassword: 'Fresh-start-88' }));
    expect(res.status).toBe(200);
    expect(verifyPassword('Fresh-start-88', users.get('USR-07')!.password_hash)).toBe(true);
    expect(audits).toContain('PASSWORD_RESET_BY_LINK:USR-07');

    const again = await resetRoute.POST(post({ token, newPassword: 'Another-one-99' }));
    expect(again.status).toBe(410);
    as('USR-05');
    expect((await (await adminRoute.GET()).json()).requests).toEqual([]);
  });

  it('refuses weak passwords without using up the link', async () => {
    const token = tokenOf((await issueLinkFor('USR-07')).link);
    expect((await resetRoute.POST(post({ token, newPassword: 'abc' }))).status).toBe(400);
    expect((await resetRoute.POST(post({ token, newPassword: 'Fresh-start-88' }))).status).toBe(200);
  });

  it('retires an older link when a new one is sent, and a link after the password changes', async () => {
    const first = tokenOf((await issueLinkFor('USR-07')).link);
    const second = tokenOf((await issueLinkFor('USR-07')).link);
    expect((await resetRoute.POST(post({ token: first, newPassword: 'Fresh-start-88' }))).status).toBe(410);

    users.set('USR-07', { ...users.get('USR-07')!, password_hash: hashPassword('Changed-else-77') });
    expect((await resetRoute.POST(post({ token: second, newPassword: 'Fresh-start-88' }))).status).toBe(410);
  });

  it('refuses made-up tokens', async () => {
    expect((await resetRoute.POST(post({ token: 'x'.repeat(43), newPassword: 'Fresh-start-88' }))).status).toBe(410);
    expect((await resetRoute.GET(new Request('http://localhost/api?token=bad'))).status).toBe(410);
  });

  it('keeps Owner links to Owners and signed-in admins only', async () => {
    as('USR-05');
    expect((await adminRoute.POST(post({ userId: 'USR-01', mode: 'link' }))).status).toBe(403);
    as('USR-07');
    expect((await adminRoute.POST(post({ userId: 'USR-05', mode: 'link' }))).status).toBe(403);
    activeUser = null;
    expect((await adminRoute.POST(post({ userId: 'USR-07', mode: 'link' }))).status).toBe(401);
  });
});
