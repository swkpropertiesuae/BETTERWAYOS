import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { POST as demoAccount } from '@/app/api/v1/auth/demo-account/route';
import { POST as login } from '@/app/api/v1/auth/login/route';
import { DEMO_SANDBOX_CREDENTIALS, isDemoAccountEnabled } from '@/lib/demo/demo-sandbox';

const ROOT = path.resolve(__dirname, '..');

const post = (url: string, body?: unknown) =>
  new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-bw-client': 'native' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('demo account is unreachable in production (it carries the OWNER role)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is switched off in production builds and on in development', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(isDemoAccountEnabled()).toBe(false);
    vi.stubEnv('NODE_ENV', 'development');
    expect(isDemoAccountEnabled()).toBe(true);
  });

  it('one-click demo sign-in returns 403 and no token in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await demoAccount(post('https://os.example/api/v1/auth/demo-account'));
    expect(res.status).toBe(403);
    const data = (await res.json()) as { token?: string };
    expect(data.token).toBeUndefined();
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('password login with the demo credentials is refused in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await login(
      post('https://os.example/api/v1/auth/login', {
        email: DEMO_SANDBOX_CREDENTIALS.email,
        password: DEMO_SANDBOX_CREDENTIALS.password,
      }),
    );
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('existing demo tokens are refused by the session layer and the middleware', () => {
    const session = fs.readFileSync(path.join(ROOT, 'src/lib/auth/session.ts'), 'utf8');
    expect(session).toContain('isDemoAccountEnabled() ? DEMO_SANDBOX_USER : null');
    const mw = fs.readFileSync(path.join(ROOT, 'src/middleware.ts'), 'utf8');
    expect(mw).toContain(`const DEMO_USER_ID = '${DEMO_SANDBOX_CREDENTIALS.id}'`);
    expect(mw).toContain("process.env.NODE_ENV === 'production' && parsed.userId === DEMO_USER_ID");
  });

  it('demo buttons are hidden from production web and release mobile builds', () => {
    const page = fs.readFileSync(path.join(ROOT, 'src/app/login/page.tsx'), 'utf8');
    expect(page).toContain("process.env.NODE_ENV !== 'production' && (");
    const mobile = fs.readFileSync(path.join(ROOT, 'mobile/src/app/sign-in.tsx'), 'utf8');
    expect(mobile).toMatch(/__DEV__ \? \(\s*<Button\s+title="Explore 16-Scenario Demo Account"/);
  });
});
