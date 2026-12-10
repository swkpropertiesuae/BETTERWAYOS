import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { generateRotatingQrToken, processFixedKioskBadgeScan } from '@/lib/attendance/hikvision';
import {
  KIOSK_COOKIE_NAME,
  extractKioskCookieFromRequest,
  generateFixedWallQrToken,
  hashKioskPin,
  isValidKioskPinFormat,
  loadAttendanceKioskConfig,
  mutateAttendanceKioskConfig,
  signKioskSessionToken,
  verifyKioskPin,
  verifyKioskSessionToken,
} from '@/lib/attendance/kiosk';
import { OFFICIAL_OFFICE_WIFI, normalizeOfficeBranchWifi } from '@/lib/attendance/office-network';
import { getMobileAppDownloadUrl } from '@/lib/attendance/poster-content';
import {
  checkLoginLockoutShared,
  clearLoginFailuresShared,
  recordLoginFailureShared,
} from '@/lib/security/login-lockout-shared';
import { clampString, extractTrustedClientIp } from '@/lib/security/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { usesSharedDatabase } from '@/lib/supabase/configured';
import { todayDubaiIso } from '@/lib/pipeline/service';

export const dynamic = 'force-dynamic';

const KIOSK_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days for wall-mounted reception tablets

function isKioskAdminRole(role: string): boolean {
  return role === 'OWNER' || role === 'OFFICE_ADMIN' || role === 'HR_MANAGER';
}

function clearKioskCookie(res: NextResponse) {
  res.cookies.set(KIOSK_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

function setKioskCookie(res: NextResponse, token: string) {
  res.cookies.set(KIOSK_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: KIOSK_COOKIE_MAX_AGE_SEC,
  });
}

async function loadPublicBranchInfo() {
  const fallback = {
    id: OFFICIAL_OFFICE_WIFI.branchId,
    name: OFFICIAL_OFFICE_WIFI.branchName,
    wifi_ssid: OFFICIAL_OFFICE_WIFI.ssid,
    geofence_radius_m: OFFICIAL_OFFICE_WIFI.geofenceRadiusM,
    shift_start_gst: OFFICIAL_OFFICE_WIFI.shiftStartGst,
    shift_end_gst: OFFICIAL_OFFICE_WIFI.shiftEndGst,
    grace_minutes: OFFICIAL_OFFICE_WIFI.graceMinutes,
  };
  if (!usesSharedDatabase()) {
    return fallback;
  }
  try {
    const db = await getSupabaseAdmin();
    const { data: rawBranch } = await db.from('office_branches').select('*').eq('id', 'BR-OUDMETHA').maybeSingle();
    if (!rawBranch) return fallback;
    const { normalized } = normalizeOfficeBranchWifi(rawBranch as Record<string, unknown>);
    return {
      id: String(normalized.id || fallback.id),
      name: String(normalized.name || fallback.name),
      wifi_ssid: String(normalized.wifi_ssid || fallback.wifi_ssid),
      geofence_radius_m: Number(normalized.geofence_radius_m || fallback.geofence_radius_m),
      shift_start_gst: String(normalized.shift_start_gst || fallback.shift_start_gst),
      shift_end_gst: String(normalized.shift_end_gst || fallback.shift_end_gst),
      grace_minutes: Number(normalized.grace_minutes ?? fallback.grace_minutes),
    };
  } catch {
    return fallback;
  }
}

async function loadKioskTodayEvents(today: string) {
  if (!usesSharedDatabase()) {
    return [];
  }
  try {
    const db = await getSupabaseAdmin();
    const { data } = await db
      .from('attendance_events')
      .select('id,emp_code,event_kind,dubai_time_str,late_minutes,users(name,avatar_url)')
      .eq('attendance_date_dubai', today)
      .order('created_at', { ascending: false })
      .limit(12);
    return (data ?? []).map((row) => {
      const u = row.users as { name?: string; avatar_url?: string } | null;
      return {
        id: String(row.id),
        empCode: String(row.emp_code || ''),
        staffName: String(u?.name || row.emp_code || 'Staff'),
        avatarUrl: u?.avatar_url || null,
        eventKind: String(row.event_kind || 'CHECK_IN'),
        dubaiTimeStr: String(row.dubai_time_str || ''),
        lateMinutes: Number(row.late_minutes || 0),
      };
    });
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const adminView = url.searchParams.get('admin') === '1';

  // Admin view (Owner / Office Admin / HR) — returns kiosk PIN status + printable Fixed Wall QR
  if (adminView) {
    const auth = await requireSession();
    if ('error' in auth) return auth.error;
    if (!isKioskAdminRole(auth.user.role)) {
      return NextResponse.json(
        { error: 'FORBIDDEN: Kiosk & Fixed Wall QR management is restricted to Owner, Office Admin, or HR.' },
        { status: 403 },
      );
    }
    const [cfg, branch] = await Promise.all([loadAttendanceKioskConfig(), loadPublicBranchInfo()]);
    const fixedWallQrToken = generateFixedWallQrToken(cfg.fixedWallQrVersion, branch.id);
    const appDownloadUrl = getMobileAppDownloadUrl();
    const [fixedWallQrDataUrl, appDownloadQrDataUrl] = await Promise.all([
      QRCode.toDataURL(fixedWallQrToken, {
        width: 512,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#070e1a', light: '#ffffff' },
      }),
      QRCode.toDataURL(appDownloadUrl, {
        width: 384,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#070e1a', light: '#ffffff' },
      }),
    ]);
    return NextResponse.json({
      kioskEnabled: cfg.kioskEnabled,
      kioskLabel: cfg.kioskLabel,
      pinConfigured: Boolean(cfg.kioskPinHash),
      kioskPinSetAt: cfg.kioskPinSetAt,
      kioskPinSetBy: cfg.kioskPinSetBy,
      kioskSessionVersion: cfg.kioskSessionVersion,
      fixedWallQrEnabled: cfg.fixedWallQrEnabled,
      fixedWallQrVersion: cfg.fixedWallQrVersion,
      fixedWallQrRotatedAt: cfg.fixedWallQrRotatedAt,
      fixedWallQrRotatedBy: cfg.fixedWallQrRotatedBy,
      fixedWallQrToken,
      fixedWallQrDataUrl,
      appDownloadUrl,
      appDownloadQrDataUrl,
      kioskPath: '/kiosk',
      wallPosterPath: '/os/qr-scanner/poster',
      branch,
    });
  }

  // Standalone Reception Tablet view — requires valid bw_kiosk_session cookie
  const [cfg, branch] = await Promise.all([loadAttendanceKioskConfig(), loadPublicBranchInfo()]);
  const rawCookie = extractKioskCookieFromRequest(req);
  const payload = verifyKioskSessionToken(rawCookie);
  const isUnlocked = Boolean(
    payload && cfg.kioskEnabled && cfg.kioskPinHash && payload.v === cfg.kioskSessionVersion,
  );

  if (!isUnlocked) {
    const res = NextResponse.json({
      unlocked: false,
      pinConfigured: Boolean(cfg.kioskPinHash),
      kioskEnabled: cfg.kioskEnabled,
      kioskLabel: cfg.kioskLabel,
      branch,
    });
    if (rawCookie) clearKioskCookie(res);
    return res;
  }

  const todayDubai = todayDubaiIso();
  const qr = generateRotatingQrToken();
  const [qrDataUrl, events] = await Promise.all([
    QRCode.toDataURL(qr.token, {
      width: 360,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#070e1a', light: '#ffffff' },
    }),
    loadKioskTodayEvents(todayDubai),
  ]);

  return NextResponse.json({
    unlocked: true,
    kioskLabel: cfg.kioskLabel,
    token: qr.token,
    qrDataUrl,
    secondsRemaining: qr.secondsRemaining,
    todayDubai,
    branch,
    events,
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: string;
      pin?: string;
      badgeToken?: string;
      qrToken?: string;
      wifiSsid?: string;
      latitude?: number;
      longitude?: number;
    };
    const action = String(body.action || '').trim();

    if (action === 'lock') {
      const res = NextResponse.json({ ok: true, unlocked: false });
      clearKioskCookie(res);
      return res;
    }

    const clientIp = extractTrustedClientIp(req);
    const cfg = await loadAttendanceKioskConfig();

    if (action === 'unlock') {
      if (!cfg.kioskEnabled) {
        return NextResponse.json(
          { error: 'Standalone Reception Tablet Kiosk is currently disabled by Admin.' },
          { status: 403 },
        );
      }
      if (!cfg.kioskPinHash) {
        return NextResponse.json(
          { error: 'No Reception Kiosk PIN is configured yet. An Owner, Office Admin, or HR Manager must set one in /os/qr-scanner.' },
          { status: 400 },
        );
      }
      const lockKey = `kiosk_pin:${clientIp || 'unknown'}`;
      const globalLockKey = 'kiosk_pin:global';
      const [lockStatus, globalLock] = await Promise.all([
        checkLoginLockoutShared(lockKey),
        checkLoginLockoutShared(globalLockKey),
      ]);
      if (lockStatus.locked || globalLock.locked) {
        const waitSec = Math.max(lockStatus.retryAfterSec, globalLock.retryAfterSec);
        return NextResponse.json(
          { error: `Too many wrong Kiosk PIN attempts. Try again in ${Math.ceil(waitSec / 60)} min.` },
          { status: 429 },
        );
      }

      const pin = String(body.pin || '').trim();
      if (!isValidKioskPinFormat(pin) || !verifyKioskPin(pin, cfg.kioskPinHash)) {
        const [fail, gFail] = await Promise.all([
          recordLoginFailureShared(lockKey, 8),
          recordLoginFailureShared(globalLockKey, 15),
        ]);
        const isLocked = fail.locked || gFail.locked;
        return NextResponse.json(
          {
            error: isLocked
              ? 'Too many incorrect PIN attempts. Kiosk locked for 15 minutes.'
              : `Invalid Reception Kiosk PIN (${Math.min(fail.attemptsRemaining, gFail.attemptsRemaining)} attempts left).`,
          },
          { status: isLocked ? 429 : 401 },
        );
      }

      await Promise.all([clearLoginFailuresShared(lockKey), clearLoginFailuresShared(globalLockKey)]);
      const token = signKioskSessionToken({
        sessionVersion: cfg.kioskSessionVersion,
        label: cfg.kioskLabel,
      });
      const res = NextResponse.json({
        ok: true,
        unlocked: true,
        kioskLabel: cfg.kioskLabel,
      });
      setKioskCookie(res, token);
      return res;
    }

    if (action === 'badge_scan') {
      const rawCookie = extractKioskCookieFromRequest(req);
      const payload = verifyKioskSessionToken(rawCookie);
      if (!payload || !cfg.kioskEnabled || !cfg.kioskPinHash || payload.v !== cfg.kioskSessionVersion) {
        const res = NextResponse.json(
          { error: 'KIOSK_LOCKED: Reception tablet session expired or revoked. Enter Kiosk PIN to unlock.' },
          { status: 401 },
        );
        if (rawCookie) clearKioskCookie(res);
        return res;
      }

      const badgeToken = clampString(body.badgeToken || body.qrToken, 80);
      const wifiSsid = body.wifiSsid ? clampString(body.wifiSsid, 80) : undefined;
      const latitude = typeof body.latitude === 'number' && Number.isFinite(body.latitude) ? body.latitude : undefined;
      const longitude = typeof body.longitude === 'number' && Number.isFinite(body.longitude) ? body.longitude : undefined;

      const result = await processFixedKioskBadgeScan({
        standaloneKioskLabel: cfg.kioskLabel,
        badgeToken,
        clientIp,
        wifiSsid,
        latitude,
        longitude,
      });
      return NextResponse.json({ ok: true, mode: 'kiosk_badge_scan', ...result }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unknown kiosk action.' }, { status: 400 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Kiosk request failed';
    return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
  }
}

export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!isKioskAdminRole(auth.user.role)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Only Owners, Office Admin, or HR Manager can configure the Reception Kiosk or Fixed Wall QR.' },
      { status: 403 },
    );
  }
  if (auth.user.isDemoAccount) {
    return NextResponse.json(
      { error: 'Demo sandbox accounts cannot modify live Reception Kiosk credentials.' },
      { status: 403 },
    );
  }

  try {
    const body = (await req.json()) as {
      pin?: string;
      kioskEnabled?: boolean;
      kioskLabel?: string;
      revokeTablets?: boolean;
      fixedWallQrEnabled?: boolean;
      rotateWallQr?: boolean;
    };

    if (body.pin !== undefined && body.pin !== '') {
      if (!isValidKioskPinFormat(body.pin)) {
        return NextResponse.json(
          { error: 'Reception Kiosk PIN must be 4 to 12 numeric digits (e.g. 482910).' },
          { status: 400 },
        );
      }
    }

    const nowIso = new Date().toISOString();
    const auditActions: string[] = [];

    const next = await mutateAttendanceKioskConfig(auth.user.id, (prev) => {
      const updated = { ...prev };
      if (typeof body.kioskEnabled === 'boolean') {
        updated.kioskEnabled = body.kioskEnabled;
        auditActions.push(`kioskEnabled=${body.kioskEnabled}`);
      }
      if (typeof body.kioskLabel === 'string' && body.kioskLabel.trim()) {
        updated.kioskLabel = body.kioskLabel.trim().slice(0, 80);
        auditActions.push('labelUpdated');
      }
      if (typeof body.pin === 'string' && body.pin.trim()) {
        updated.kioskPinHash = hashKioskPin(body.pin);
        updated.kioskPinSetAt = nowIso;
        updated.kioskPinSetBy = auth.user.name;
        updated.kioskSessionVersion = prev.kioskSessionVersion + 1;
        updated.kioskEnabled = true;
        auditActions.push(`pinRotated(v${updated.kioskSessionVersion})`);
      } else if (body.revokeTablets) {
        updated.kioskSessionVersion = prev.kioskSessionVersion + 1;
        auditActions.push(`tabletsRevoked(v${updated.kioskSessionVersion})`);
      }
      if (typeof body.fixedWallQrEnabled === 'boolean') {
        updated.fixedWallQrEnabled = body.fixedWallQrEnabled;
        auditActions.push(`fixedWallQrEnabled=${body.fixedWallQrEnabled}`);
      }
      if (body.rotateWallQr) {
        updated.fixedWallQrVersion = prev.fixedWallQrVersion + 1;
        updated.fixedWallQrRotatedAt = nowIso;
        updated.fixedWallQrRotatedBy = auth.user.name;
        auditActions.push(`wallQrRotated(V${updated.fixedWallQrVersion})`);
      }
      return updated;
    });

    await logAudit(auth.user, 'attendance_kiosk', OFFICIAL_OFFICE_WIFI.branchId, 'ATTENDANCE_KIOSK_UPDATED', {
      changes: auditActions,
      kioskSessionVersion: next.kioskSessionVersion,
      fixedWallQrVersion: next.fixedWallQrVersion,
    }).catch(() => undefined);

    const branch = await loadPublicBranchInfo();
    const fixedWallQrToken = generateFixedWallQrToken(next.fixedWallQrVersion, branch.id);
    const appDownloadUrl = getMobileAppDownloadUrl();
    const [fixedWallQrDataUrl, appDownloadQrDataUrl] = await Promise.all([
      QRCode.toDataURL(fixedWallQrToken, {
        width: 512,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#070e1a', light: '#ffffff' },
      }),
      QRCode.toDataURL(appDownloadUrl, {
        width: 384,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#070e1a', light: '#ffffff' },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      kioskEnabled: next.kioskEnabled,
      kioskLabel: next.kioskLabel,
      pinConfigured: Boolean(next.kioskPinHash),
      kioskPinSetAt: next.kioskPinSetAt,
      kioskPinSetBy: next.kioskPinSetBy,
      kioskSessionVersion: next.kioskSessionVersion,
      fixedWallQrEnabled: next.fixedWallQrEnabled,
      fixedWallQrVersion: next.fixedWallQrVersion,
      fixedWallQrRotatedAt: next.fixedWallQrRotatedAt,
      fixedWallQrRotatedBy: next.fixedWallQrRotatedBy,
      fixedWallQrToken,
      fixedWallQrDataUrl,
      appDownloadUrl,
      appDownloadQrDataUrl,
      kioskPath: '/kiosk',
      wallPosterPath: '/os/qr-scanner/poster',
      branch,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update reception kiosk settings' },
      { status: 400 },
    );
  }
}
