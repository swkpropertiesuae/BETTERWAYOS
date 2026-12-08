import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KIOSK_COOKIE_NAME,
  generateFixedWallQrToken,
  hashKioskPin,
  isValidKioskPinFormat,
  signKioskSessionToken,
  verifyFixedWallQrToken,
  verifyKioskPin,
  verifyKioskSessionToken,
} from '@/lib/attendance/kiosk';
import type { SessionUser } from '@/lib/domain/types';
import { OFFICIAL_ROSTER, toSessionUser } from '@/lib/domain/staff';

let mockUser: SessionUser | null = null;
const memSettings = new Map<string, unknown>();

vi.mock('@/lib/auth/session', () => ({
  requireSession: vi.fn(async () => {
    if (!mockUser) {
      const { NextResponse } = await import('next/server');
      return { error: NextResponse.json({ error: 'Authentication required' }, { status: 401 }) };
    }
    return { user: mockUser };
  }),
}));

vi.mock('@/lib/auth/approvals', () => ({
  logAudit: vi.fn(async () => {}),
}));

vi.mock('@/lib/office/store', () => ({
  readSetting: vi.fn(async <T,>(key: string, fallback: T): Promise<T> => {
    return memSettings.has(key) ? (memSettings.get(key) as T) : fallback;
  }),
  writeSetting: vi.fn(async (key: string, value: unknown) => {
    memSettings.set(key, value);
  }),
  deleteSetting: vi.fn(async (key: string) => {
    memSettings.delete(key);
  }),
  withSharedLock: vi.fn(async <T,>(_key: string, fn: () => Promise<T>): Promise<T> => fn()),
}));

function userByEmail(email: string): SessionUser {
  const s = OFFICIAL_ROSTER.find((u) => u.email === email)!;
  return toSessionUser({
    id: s.id,
    emp_code: s.empCode,
    slug: s.slug,
    name: s.name,
    name_ar: s.nameAr,
    email: s.email,
    phone: s.phone,
    role: s.role,
    tier: s.tier,
    designation: s.designation,
    department: s.department,
    avatar_url: s.avatarUrl,
    portrait_url: s.portraitUrl,
    initials: s.initials,
  });
}

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Standalone Reception Tablet Kiosk (PIN/URL) & Printable Fixed Wall QR', () => {
  beforeEach(() => {
    memSettings.clear();
    mockUser = null;
  });

  it('hashes & verifies Kiosk PINs with salted scrypt and signs/verifies kiosk session cookies', () => {
    expect(isValidKioskPinFormat('482910')).toBe(true);
    expect(isValidKioskPinFormat('123')).toBe(false);
    expect(isValidKioskPinFormat('12ab')).toBe(false);

    const h1 = hashKioskPin('482910');
    const h2 = hashKioskPin('482910');
    expect(h1).toMatch(/^scrypt:[0-9a-f]+:[0-9a-f]+$/);
    expect(h1).not.toBe(h2); // unique per-hash random salt
    expect(verifyKioskPin('482910', h1)).toBe(true);
    expect(verifyKioskPin('000000', h1)).toBe(false);

    const cookie = signKioskSessionToken({ sessionVersion: 3, label: 'Oud Metha Reception' });
    const parsed = verifyKioskSessionToken(cookie);
    expect(parsed?.kind).toBe('kiosk');
    expect(parsed?.v).toBe(3);
    expect(verifyKioskSessionToken(`${cookie}tampered`)).toBeNull();
  });

  it('generates signed revocable Fixed Wall QR tokens and rejects tampered or revoked versions', () => {
    const v1 = generateFixedWallQrToken(1);
    const v2 = generateFixedWallQrToken(2);
    expect(v1).toMatch(/^BWFIXED:BR-OUDMETHA:V1:[0-9a-f]{16}$/);
    expect(v2).toMatch(/^BWFIXED:BR-OUDMETHA:V2:[0-9a-f]{16}$/);

    // Active version passes
    expect(verifyFixedWallQrToken(v1, 1).ok).toBe(true);
    // Revoked poster version rejected cleanly
    const revoked = verifyFixedWallQrToken(v1, 2);
    expect(revoked.ok).toBe(false);
    if (!revoked.ok) expect(revoked.reason).toContain('revoked');

    // Tampered signature rejected
    expect(verifyFixedWallQrToken(`${v2.slice(0, -2)}00`, 2).ok).toBe(false);
    // Wrong branch rejected
    expect(verifyFixedWallQrToken(v1.replace('BR-OUDMETHA', 'BR-FAKE'), 1).ok).toBe(false);
  });

  it('enforces RBAC on PUT/GET?admin=1, unlocks standalone tablet via PIN cookie, and revokes sessions on PIN rotation', async () => {
    const { GET, POST, PUT } = await import('@/app/api/v1/attendance/kiosk/route');

    // 1. Advisor cannot configure Kiosk or read admin wall QR
    mockUser = userByEmail('reshma@betterwaymortgages.com');
    const advPut = await PUT(
      new Request('http://localhost/api/v1/attendance/kiosk', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '482910' }),
      }),
    );
    expect(advPut.status).toBe(403);

    const advAdminGet = await GET(new Request('http://localhost/api/v1/attendance/kiosk?admin=1'));
    expect(advAdminGet.status).toBe(403);

    // 2. Owner sets Kiosk PIN & rotates Wall QR to V2
    mockUser = userByEmail('warda@betterwaymortgages.com');
    const ownerPut = await PUT(
      new Request('http://localhost/api/v1/attendance/kiosk', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '482910', kioskLabel: 'Office 603 iPad', rotateWallQr: true }),
      }),
    );
    expect(ownerPut.status).toBe(200);
    const ownerBody = (await ownerPut.json()) as {
      ok: boolean;
      pinConfigured: boolean;
      fixedWallQrVersion: number;
      fixedWallQrToken: string;
      fixedWallQrDataUrl: string;
    };
    expect(ownerBody.ok).toBe(true);
    expect(ownerBody.pinConfigured).toBe(true);
    expect(ownerBody.fixedWallQrVersion).toBe(2);
    expect(ownerBody.fixedWallQrToken).toMatch(/^BWFIXED:BR-OUDMETHA:V2:/);
    expect(ownerBody.fixedWallQrDataUrl).toContain('data:image/png;base64,');

    // 3. Unauthenticated tablet without cookie sees locked state & zero QR tokens
    mockUser = null;
    const lockedRes = await GET(new Request('http://localhost/api/v1/attendance/kiosk'));
    expect(lockedRes.status).toBe(200);
    const lockedBody = (await lockedRes.json()) as { unlocked: boolean; token?: string; pinConfigured: boolean };
    expect(lockedBody.unlocked).toBe(false);
    expect(lockedBody.token).toBeUndefined();
    expect(lockedBody.pinConfigured).toBe(true);

    // 4. Wrong PIN rejected (401)
    const badPinRes = await POST(
      new Request('http://localhost/api/v1/attendance/kiosk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', pin: '111111' }),
      }),
    );
    expect(badPinRes.status).toBe(401);

    // 5. Correct PIN unlocks tablet & sets HttpOnly kiosk cookie
    const okPinRes = await POST(
      new Request('http://localhost/api/v1/attendance/kiosk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', pin: '482910' }),
      }),
    );
    expect(okPinRes.status).toBe(200);
    const setCookie = okPinRes.headers.get('set-cookie') || '';
    expect(setCookie).toContain(`${KIOSK_COOKIE_NAME}=`);
    const cookiePair = setCookie.split(';')[0];

    // 6. Tablet with cookie receives live 20s rotating QR
    const unlockedGet = await GET(
      new Request('http://localhost/api/v1/attendance/kiosk', {
        headers: { cookie: cookiePair },
      }),
    );
    const unlockedBody = (await unlockedGet.json()) as { unlocked: boolean; token?: string; qrDataUrl?: string };
    expect(unlockedBody.unlocked).toBe(true);
    expect(unlockedBody.token).toMatch(/^BWQR-/);
    expect(unlockedBody.qrDataUrl).toContain('data:image/png;base64,');

    // 7. Unauthenticated badge_scan is blocked (401)
    const unauthScan = await POST(
      new Request('http://localhost/api/v1/attendance/kiosk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'badge_scan', badgeToken: 'BWSTAFF:BW-001:deadbeefdeadbeef' }),
      }),
    );
    expect(unauthScan.status).toBe(401);

    // 8. Owner revokes all unlocked tablets -> old tablet cookie immediately locked!
    mockUser = userByEmail('warda@betterwaymortgages.com');
    const revokeRes = await PUT(
      new Request('http://localhost/api/v1/attendance/kiosk', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revokeTablets: true }),
      }),
    );
    expect(revokeRes.status).toBe(200);

    mockUser = null;
    const afterRevokeGet = await GET(
      new Request('http://localhost/api/v1/attendance/kiosk', {
        headers: { cookie: cookiePair },
      }),
    );
    const afterRevokeBody = (await afterRevokeGet.json()) as { unlocked: boolean };
    expect(afterRevokeBody.unlocked).toBe(false);
  });

  it('wires /kiosk & /os/qr-scanner/poster cleanly with mandatory Fixed Wall QR geofence enforcement and zero banned styles', () => {
    const middleware = read('src/middleware.ts');
    expect(middleware).toContain("'/kiosk'");
    expect(middleware).toContain("'/api/v1/attendance/kiosk'");

    const hikvision = read('src/lib/attendance/hikvision.ts');
    expect(hikvision).toContain("cleanToken.startsWith('BWFIXED:')");
    expect(hikvision).toContain("const requireGeofence = Boolean(branch?.geofence_lock_enabled) || qrKind === 'fixed_wall'");

    const kioskPage = read('src/app/kiosk/page.tsx');
    expect(kioskPage).toContain('standaloneKiosk');
    expect(kioskPage).toContain('/api/v1/attendance/kiosk');
    expect(kioskPage).not.toContain('animate-spin');

    const posterPage = read('src/app/os/qr-scanner/poster/page.tsx');
    expect(posterPage).toContain('window.print()');
    expect(posterPage).toContain('rotateWallQr');
    expect(posterPage).not.toContain('animate-spin');
  });

  it('prevents topbar logo/breadcrumb overlap, avoids dropped gradient/opacity classes, and enforces 09:25 (+5m grace) to 18:30 GST duty hours', async () => {
    const shellCss = read('src/app/styles/shell.css');
    expect(shellCss).toContain('.swk-top-brand {');
    const brandBlock = shellCss.slice(shellCss.indexOf('.swk-top-brand {'), shellCss.indexOf('.swk-top-brand:hover'));
    expect(brandBlock).toContain('flex: 0 0 auto;');

    const notifier = read('src/components/os/MobileUpdateNotifier.tsx');
    expect(notifier).not.toMatch(/bg-\[linear-gradient[^\]]+\]\/[0-9]+/);
    expect(notifier).toContain('bg-[#053529]');

    const { OFFICIAL_OFFICE_WIFI, normalizeOfficeBranchWifi } = await import('@/lib/attendance/office-network');
    expect(OFFICIAL_OFFICE_WIFI.shiftStartGst).toBe('09:25');
    expect(OFFICIAL_OFFICE_WIFI.shiftEndGst).toBe('18:30');
    expect(OFFICIAL_OFFICE_WIFI.graceMinutes).toBe(5);

    const legacy = normalizeOfficeBranchWifi({
      wifi_ssid: 'Betterway_Mortgage',
      office_ip_cidr: '10.255.254.0/24',
      shift_start_gst: '09:00',
      shift_end_gst: '19:00',
      grace_minutes: 15,
    });
    expect(legacy.upgraded).toBe(true);
    expect(legacy.normalized.shift_start_gst).toBe('09:25');
    expect(legacy.normalized.shift_end_gst).toBe('18:30');
    expect(legacy.normalized.grace_minutes).toBe(5);

    const custom = normalizeOfficeBranchWifi({
      wifi_ssid: 'Betterway_Mortgage',
      office_ip_cidr: '10.255.254.0/24',
      shift_start_gst: '08:45',
      shift_end_gst: '17:45',
      grace_minutes: 10,
    });
    expect(custom.upgraded).toBe(false);
    expect(custom.normalized.shift_start_gst).toBe('08:45');
    expect(custom.normalized.shift_end_gst).toBe('17:45');
    expect(custom.normalized.grace_minutes).toBe(10);
  });
});
