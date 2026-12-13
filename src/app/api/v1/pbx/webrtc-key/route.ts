import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { zadarmaApi } from '@/lib/zadarma/client';
import { resolveStaffZadarmaExtension, resolveZadarmaCredentials } from '@/lib/zadarma/store';

/**
 * GET /api/v1/pbx/webrtc-key
 * Returns a fresh 72-hour signed browser WebRTC phone key for the signed-in staff member's
 * assigned Cloud PBX extension so they can place & receive live PSTN & internal extension calls
 * directly inside the Betterway Inside browser app.
 */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;

  const { creds, config } = await resolveZadarmaCredentials();
  const myExt = resolveStaffZadarmaExtension(config, auth.user.id);

  if (!creds) {
    return NextResponse.json(
      {
        configured: false,
        extension: myExt,
        error: 'Cloud PBX API credentials are not configured yet. Ask Warda, Shabib, or Office Admin to connect Cloud PBX in Inside Setup.',
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!myExt.assigned) {
    return NextResponse.json(
      {
        configured: true,
        ok: false,
        extension: myExt,
        error: 'No phone extension is assigned to you yet. Ask the Office Admin to assign one in Inside Setup.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!myExt.webrtcEnabled) {
    return NextResponse.json(
      {
        configured: true,
        ok: false,
        extension: myExt,
        error: 'Browser WebRTC softphone is disabled for your extension by Office Admin.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!myExt.sipLogin || !myExt.sipLogin.includes('-')) {
    return NextResponse.json(
      {
        configured: true,
        ok: false,
        extension: myExt,
        error:
          'Cloud PBX ID is missing for your extension. Run "Test & Sync Cloud PBX" in Inside Setup to auto-fill your PBX ID (e.g. 123456-101).',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const res = await zadarmaApi.getWebRtcKey(creds, myExt.sipLogin);
    return NextResponse.json(
      {
        configured: true,
        ok: true,
        key: res.key,
        sipLogin: myExt.sipLogin,
        ext: myExt.ext,
        did: myExt.did,
        displayName: myExt.displayName,
        expiresInHours: 72,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Unable to fetch Cloud PBX WebRTC key.';
    return NextResponse.json(
      {
        configured: true,
        ok: false,
        extension: myExt,
        error: rawMsg.replace(/zadarma/gi, 'Cloud PBX'),
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
