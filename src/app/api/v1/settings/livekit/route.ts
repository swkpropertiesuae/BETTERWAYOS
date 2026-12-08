import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import {
  clearLiveKitConfig,
  getLiveKitStatus,
  saveLiveKitConfig,
  testLiveKitConnection,
} from '@/lib/calls/livekit';

const LIVEKIT_ADMIN_ROLES = new Set(['OWNER', 'OFFICE_ADMIN']);

async function requireLiveKitAdmin() {
  const auth = await requireSession();
  if ('error' in auth) return auth;
  if (!LIVEKIT_ADMIN_ROLES.has(auth.user.role)) {
    return {
      error: NextResponse.json(
        { error: 'FORBIDDEN: LiveKit calling configuration is restricted to Owners & Office Admin.' },
        { status: 403 },
      ),
    };
  }
  return auth;
}

/**
 * GET /api/v1/settings/livekit
 * Returns masked LiveKit server status (OWNER & OFFICE_ADMIN only; never exposes API secret).
 */
export async function GET() {
  const auth = await requireLiveKitAdmin();
  if ('error' in auth) return auth.error;
  const status = await getLiveKitStatus();
  return NextResponse.json(
    {
      ...status,
      canEdit: LIVEKIT_ADMIN_ROLES.has(auth.user.role) && !auth.user.isDemoAccount,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * PATCH /api/v1/settings/livekit
 * Owner & Office Admin save or clear of LiveKit Cloud / self-hosted credentials in `app_settings`.
 */
export async function PATCH(req: Request) {
  const auth = await requireLiveKitAdmin();
  if ('error' in auth) return auth.error;
  if (auth.user.isDemoAccount) {
    return NextResponse.json({ error: 'Demo sandbox cannot modify live LiveKit calling credentials.' }, { status: 403 });
  }
  try {
    const body = (await req.json()) as {
      action?: string;
      url?: string;
      apiKey?: string;
      apiSecret?: string;
    };
    if (body.action === 'clear') {
      const status = await clearLiveKitConfig();
      await logAudit(auth.user, 'app_settings', 'livekit_config', 'LIVEKIT_CONFIG_CLEARED', {});
      return NextResponse.json({ ok: true, ...status, canEdit: true });
    }
    const status = await saveLiveKitConfig(
      {
        url: String(body.url ?? ''),
        apiKey: String(body.apiKey ?? ''),
        apiSecret: typeof body.apiSecret === 'string' ? body.apiSecret : undefined,
      },
      auth.user.id,
    );
    await logAudit(auth.user, 'app_settings', 'livekit_config', 'LIVEKIT_CONFIG_UPDATED', {
      url: status.url,
      apiKeyPreview: status.apiKeyPreview,
    });
    return NextResponse.json({ ok: true, ...status, canEdit: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save LiveKit credentials.' },
      { status: 400 },
    );
  }
}

/**
 * POST /api/v1/settings/livekit
 * Owner & Office Admin live handshake test against LiveKit RoomService + token signing probe.
 */
export async function POST(req: Request) {
  const auth = await requireLiveKitAdmin();
  if ('error' in auth) return auth.error;
  if (auth.user.isDemoAccount) {
    return NextResponse.json({ error: 'Demo sandbox cannot test external LiveKit servers.' }, { status: 403 });
  }
  try {
    const body = (await req.json().catch(() => ({}))) as {
      url?: string;
      apiKey?: string;
      apiSecret?: string;
    };
    const result = await testLiveKitConnection({
      url: typeof body.url === 'string' ? body.url : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
      apiSecret: typeof body.apiSecret === 'string' ? body.apiSecret : undefined,
    });
    return NextResponse.json(result, {
      status: result.ok ? 200 : 422,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'LiveKit connection test failed.' },
      { status: 400 },
    );
  }
}
