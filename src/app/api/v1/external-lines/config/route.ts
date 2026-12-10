import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import {
  clearWhatsAppCloudConfig,
  getWhatsAppCloudPublicConfig,
  saveWhatsAppCloudConfig,
  testWhatsAppCloudConnection,
} from '@/lib/comms/whatsapp-cloud';

const ADMIN_ROLES = new Set(['OWNER', 'OFFICE_ADMIN']);

/**
 * GET /api/v1/external-lines/config
 * Returns masked WhatsApp Business Cloud API configuration status.
 */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const status = await getWhatsAppCloudPublicConfig();
  return NextResponse.json(
    {
      ...status,
      canEdit: ADMIN_ROLES.has(auth.user.role) && !auth.user.isDemoAccount,
      webhookPath: '/api/v1/intake/whatsapp',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * PATCH /api/v1/external-lines/config
 * Owner & Office Admin save or clear WhatsApp Business Cloud API credentials.
 */
export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: WhatsApp Business Cloud configuration is restricted to Owners & Office Admin.' },
      { status: 403 },
    );
  }
  if (auth.user.isDemoAccount) {
    return NextResponse.json({ error: 'Demo sandbox cannot modify live WhatsApp Cloud API credentials.' }, { status: 403 });
  }
  try {
    const body = (await req.json()) as {
      action?: string;
      phoneNumberId?: string;
      wabaId?: string;
      accessToken?: string;
      verifyToken?: string;
      appSecret?: string;
      displayPhoneNumber?: string;
      businessName?: string;
    };

    if (body.action === 'clear') {
      const cleared = await clearWhatsAppCloudConfig();
      await logAudit(auth.user, 'app_settings', 'whatsapp_cloud_config', 'WHATSAPP_CONFIG_CLEARED', {});
      return NextResponse.json({ ok: true, ...cleared, canEdit: true });
    }

    const saved = await saveWhatsAppCloudConfig(
      {
        ...(typeof body.phoneNumberId === 'string' ? { phoneNumberId: body.phoneNumberId } : {}),
        ...(typeof body.wabaId === 'string' ? { wabaId: body.wabaId } : {}),
        ...(typeof body.accessToken === 'string' && body.accessToken.trim() ? { accessToken: body.accessToken } : {}),
        ...(typeof body.verifyToken === 'string' && body.verifyToken.trim() ? { verifyToken: body.verifyToken } : {}),
        ...(typeof body.appSecret === 'string' && body.appSecret.trim() ? { appSecret: body.appSecret } : {}),
        ...(typeof body.displayPhoneNumber === 'string' ? { displayPhoneNumber: body.displayPhoneNumber } : {}),
        ...(typeof body.businessName === 'string' ? { businessName: body.businessName } : {}),
      },
      auth.user.id,
    );

    await logAudit(auth.user, 'app_settings', 'whatsapp_cloud_config', 'WHATSAPP_CONFIG_UPDATED', {
      phoneNumberId: saved.phoneNumberId,
      configured: saved.configured,
    });
    return NextResponse.json({ ok: true, ...saved, canEdit: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save WhatsApp settings.' },
      { status: 400 },
    );
  }
}

/**
 * POST /api/v1/external-lines/config
 * Tests live Meta Graph API connection for WhatsApp Business Cloud API.
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: WhatsApp connection test is restricted to Owners & Office Admin.' },
      { status: 403 },
    );
  }
  if (auth.user.isDemoAccount) {
    return NextResponse.json({ error: 'Demo sandbox cannot test live Meta Graph API.' }, { status: 403 });
  }
  try {
    const body = (await req.json().catch(() => ({}))) as { phoneNumberId?: string; accessToken?: string };
    const result = await testWhatsAppCloudConnection({
      phoneNumberId: typeof body.phoneNumberId === 'string' ? body.phoneNumberId : undefined,
      accessToken: typeof body.accessToken === 'string' ? body.accessToken : undefined,
    });
    return NextResponse.json(result, {
      status: result.ok ? 200 : 422,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'WhatsApp connection test failed.' },
      { status: 400 },
    );
  }
}
