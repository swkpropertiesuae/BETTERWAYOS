import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { attachSessionCookie, getCurrentSessionUser, signSessionToken } from '@/lib/auth/session';
import { toSessionUser } from '@/lib/domain/staff';
import { logAudit } from '@/lib/auth/approvals';
import { readSetting, writeSetting } from '@/lib/office/store';
import { recordScreenTimeEvent } from '@/lib/attendance/screen-time';
import { todayDubaiIso } from '@/lib/pipeline/service';
import { checkRateLimit, extractTrustedClientIp, timingSafeStringEqual } from '@/lib/security/guards';

export type QrChallengeStatus = 'pending' | 'scanned' | 'confirmed' | 'expired';

interface QrChallengeRecord {
  challengeId: string;
  secretCode: string;
  purpose: 'signin' | 'unlock';
  status: QrChallengeStatus;
  deviceLabel: string;
  createdAt: string;
  expiresAt: string;
  approvedUserId?: string;
  approvedUserName?: string;
  approvedUserEmail?: string;
  consumed?: boolean;
}

const KEY_PREFIX = 'auth:qr_challenge:';
const TTL_SECONDS = 120;

const keyFor = (id: string) => `${KEY_PREFIX}${id.replace(/[^\w-]/g, '').slice(0, 64)}`;

function getOrigin(req: Request): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl && /^https?:\/\//.test(envUrl)) return envUrl.replace(/\/$/, '');
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (fwdHost && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(fwdHost)) {
    const fwdProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    const proto = fwdProto === 'http' || fwdProto === 'https' ? fwdProto : 'https';
    return `${proto}://${fwdHost}`;
  }
  try {
    return new URL(req.url).origin;
  } catch {
    return 'https://os.betterwaymortgages.com';
  }
}

const inFlightConsumptions = new Set<string>();

export async function GET(req: Request) {
  const challengeId = new URL(req.url).searchParams.get('challengeId')?.trim() || '';
  if (!challengeId || !/^qr_[a-zA-Z0-9_-]{8,50}$/.test(challengeId)) {
    return NextResponse.json({ error: 'Invalid challengeId' }, { status: 400 });
  }

  const rec = await readSetting<QrChallengeRecord | null>(keyFor(challengeId), null);
  if (!rec) {
    return NextResponse.json({ status: 'expired' as QrChallengeStatus });
  }

  if (new Date(rec.expiresAt).getTime() <= Date.now() && rec.status !== 'confirmed') {
    return NextResponse.json({ status: 'expired' as QrChallengeStatus, expiresAt: rec.expiresAt });
  }

  if (rec.status === 'confirmed' && rec.approvedUserId && !rec.consumed) {
    if (inFlightConsumptions.has(challengeId)) {
      return NextResponse.json({
        status: 'confirmed' as QrChallengeStatus,
        purpose: rec.purpose,
        expiresAt: rec.expiresAt,
        approvedUserName: rec.approvedUserName,
      });
    }
    inFlightConsumptions.add(challengeId);
    try {
      const fresh = await readSetting<QrChallengeRecord | null>(keyFor(challengeId), null);
      if (!fresh || fresh.consumed || !fresh.approvedUserId) {
        return NextResponse.json({ status: 'expired' as QrChallengeStatus });
      }
      const db = await getSupabaseAdmin();
      const { data: userRow } = await db
        .from('users')
        .select('id,emp_code,slug,name,name_ar,email,phone,role,tier,designation,department,avatar_url,portrait_url,initials,active')
        .eq('id', fresh.approvedUserId)
        .eq('active', true)
        .maybeSingle();

      if (!userRow) {
        return NextResponse.json({ status: 'expired' as QrChallengeStatus });
      }

      const sessionUser = toSessionUser(userRow);
      await writeSetting(keyFor(challengeId), { ...fresh, consumed: true }, sessionUser.id);

      // Log OS workstation screen-time check-in or unlock (physical attendance requires verified Reception QR / Hikvision / GPS)
      await recordScreenTimeEvent(sessionUser, {
        kind: fresh.purpose === 'unlock' ? 'unlock' : 'checkin',
        method: 'qr',
        deviceLabel: fresh.deviceLabel,
      }).catch(() => {});

      await logAudit(sessionUser, 'users', sessionUser.id, fresh.purpose === 'unlock' ? 'QR_OS_UNLOCK' : 'QR_OS_SIGNIN', {
        challengeId,
        deviceLabel: fresh.deviceLabel,
        dateDubai: todayDubaiIso(),
      }).catch(() => {});

      const token = signSessionToken({ userId: sessionUser.id, role: sessionUser.role, email: sessionUser.email });
      const res = NextResponse.json({
        ok: true,
        status: 'confirmed' as QrChallengeStatus,
        purpose: fresh.purpose,
        user: sessionUser,
      });
      return attachSessionCookie(res, token);
    } finally {
      inFlightConsumptions.delete(challengeId);
    }
  }

  return NextResponse.json({
    status: rec.status,
    purpose: rec.purpose,
    expiresAt: rec.expiresAt,
    approvedUserName: rec.approvedUserName,
  });
}

export async function POST(req: Request) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const rate = checkRateLimit(`qr-session:${clientIp}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many QR requests. Please wait a moment.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      purpose?: 'signin' | 'unlock';
      deviceLabel?: string;
      challengeId?: string;
      secretCode?: string;
      step?: 'scanned' | 'confirmed';
    };
    const action = body.action || 'create';

    if (action === 'create') {
      const purpose: 'signin' | 'unlock' = body.purpose === 'unlock' ? 'unlock' : 'signin';
      const challengeId = `qr_${crypto.randomBytes(12).toString('hex')}`;
      const secretCode = crypto.randomBytes(16).toString('hex');
      const now = Date.now();
      const expiresAt = new Date(now + TTL_SECONDS * 1000).toISOString();
      const deviceLabel = String(body.deviceLabel || 'Betterway Desktop OS').slice(0, 80);
      const approveUrl = `${getOrigin(req)}/os/qr-approve?c=${encodeURIComponent(challengeId)}&k=${encodeURIComponent(secretCode)}`;

      const qrDataUrl = await QRCode.toDataURL(approveUrl, {
        width: 240,
        margin: 1,
        color: {
          dark: '#095E4A',
          light: '#FFFFFF',
        },
      });

      const rec: QrChallengeRecord = {
        challengeId,
        secretCode,
        purpose,
        status: 'pending',
        deviceLabel,
        createdAt: new Date(now).toISOString(),
        expiresAt,
      };
      await writeSetting(keyFor(challengeId), rec, 'SYSTEM-QR');

      return NextResponse.json({
        ok: true,
        challengeId,
        purpose,
        status: 'pending' as QrChallengeStatus,
        qrDataUrl,
        approveUrl,
        expiresAt,
        ttlSeconds: TTL_SECONDS,
      });
    }

    if (action === 'approve') {
      const user = await getCurrentSessionUser();
      if (!user) {
        return NextResponse.json({ error: 'Sign in on your mobile device first to approve a QR check-in.' }, { status: 401 });
      }
      const challengeId = String(body.challengeId || '').trim();
      const secretCode = String(body.secretCode || '').trim();
      const step: 'scanned' | 'confirmed' = body.step === 'scanned' ? 'scanned' : 'confirmed';

      const rec = await readSetting<QrChallengeRecord | null>(keyFor(challengeId), null);
      if (!rec) return NextResponse.json({ error: 'QR session not found or expired.' }, { status: 404 });
      if (new Date(rec.expiresAt).getTime() <= Date.now()) {
        return NextResponse.json({ error: 'QR code expired. Refresh and scan again.' }, { status: 410 });
      }
      if (!secretCode || !timingSafeStringEqual(secretCode, rec.secretCode)) {
        return NextResponse.json({ error: 'Invalid QR verification code.' }, { status: 403 });
      }

      const updated: QrChallengeRecord = {
        ...rec,
        status: step,
        approvedUserId: user.id,
        approvedUserName: user.name,
        approvedUserEmail: user.email,
      };
      await writeSetting(keyFor(challengeId), updated, user.id);

      return NextResponse.json({
        ok: true,
        status: updated.status,
        purpose: updated.purpose,
        approvedBy: user.name,
      });
    }

    return NextResponse.json({ error: 'Unknown QR session action.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Unable to process QR session.' }, { status: 500 });
  }
}
