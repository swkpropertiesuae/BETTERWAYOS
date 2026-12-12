import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import {
  clearZadarmaCredentials,
  getZadarmaPublicConfig,
  resolveStaffZadarmaExtension,
  saveZadarmaConfig,
  testAndSyncZadarma,
  type ZadarmaStaffExtensionMapping,
} from '@/lib/zadarma/store';

const PBX_ADMIN_ROLES = new Set(['OWNER', 'OFFICE_ADMIN']);

/**
 * GET /api/v1/pbx/config
 * Returns masked Cloud PBX status, extension map, and the caller's own resolved extension.
 * Secrets are NEVER exposed. Write actions require OWNER or OFFICE_ADMIN.
 */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const config = await getZadarmaPublicConfig();
  const myExtension = resolveStaffZadarmaExtension(
    { pbxId: config.pbxId, defaultDid: config.defaultDid, extensionMap: config.extensionMap },
    auth.user.id,
  );
  return NextResponse.json(
    {
      ...config,
      myExtension,
      canEdit: PBX_ADMIN_ROLES.has(auth.user.role) && !auth.user.isDemoAccount,
      webhookPath: '/api/v1/pbx/webhook',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * PATCH /api/v1/pbx/config
 * Owner & Office Admin save or clear Cloud PBX API credentials, PBX ID, extension-to-staff map,
 * CRM auto-routing toggles, and blacklist.
 */
export async function PATCH(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!PBX_ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Cloud PBX configuration is restricted to Owners & Office Admin.' },
      { status: 403 },
    );
  }
  if (auth.user.isDemoAccount) {
    return NextResponse.json({ error: 'Demo sandbox cannot modify live Cloud PBX credentials.' }, { status: 403 });
  }
  try {
    const body = (await req.json()) as {
      action?: string;
      apiKey?: string;
      apiSecret?: string;
      pbxId?: string;
      defaultDid?: string;
      smsCallerId?: string;
      defaultFallbackExt?: string;
      autoRouteToAdvisor?: boolean;
      autoCreateLeadOnUnknownCall?: boolean;
      autoRecordDefault?: boolean;
      pdplMaskDefault?: boolean;
      extensionMap?: Record<string, ZadarmaStaffExtensionMapping>;
      blacklist?: string[];
    };

    if (body.action === 'clear') {
      const cleared = await clearZadarmaCredentials(auth.user.id);
      await logAudit(auth.user, 'app_settings', 'pbx_config', 'PBX_CONFIG_CLEARED', {});
      return NextResponse.json({ ok: true, ...cleared, canEdit: true, webhookPath: '/api/v1/pbx/webhook' });
    }

    const saved = await saveZadarmaConfig(
      {
        ...(typeof body.apiKey === 'string' && body.apiKey.trim() ? { apiKey: body.apiKey } : {}),
        ...(typeof body.apiSecret === 'string' && body.apiSecret.trim() ? { apiSecret: body.apiSecret } : {}),
        ...(typeof body.pbxId === 'string' ? { pbxId: body.pbxId } : {}),
        ...(typeof body.defaultDid === 'string' ? { defaultDid: body.defaultDid } : {}),
        ...(typeof body.smsCallerId === 'string' ? { smsCallerId: body.smsCallerId } : {}),
        ...(typeof body.defaultFallbackExt === 'string' ? { defaultFallbackExt: body.defaultFallbackExt } : {}),
        ...(typeof body.autoRouteToAdvisor === 'boolean' ? { autoRouteToAdvisor: body.autoRouteToAdvisor } : {}),
        ...(typeof body.autoCreateLeadOnUnknownCall === 'boolean' ? { autoCreateLeadOnUnknownCall: body.autoCreateLeadOnUnknownCall } : {}),
        ...(typeof body.autoRecordDefault === 'boolean' ? { autoRecordDefault: body.autoRecordDefault } : {}),
        ...(typeof body.pdplMaskDefault === 'boolean' ? { pdplMaskDefault: body.pdplMaskDefault } : {}),
        ...(body.extensionMap && typeof body.extensionMap === 'object' ? { extensionMap: body.extensionMap } : {}),
        ...(Array.isArray(body.blacklist) ? { blacklist: body.blacklist } : {}),
      },
      auth.user.id,
    );

    await logAudit(auth.user, 'app_settings', 'pbx_config', 'PBX_CONFIG_UPDATED', {
      pbxId: saved.pbxId,
      defaultDid: saved.defaultDid,
      configured: saved.configured,
    });
    return NextResponse.json(
      { ok: true, ...saved, canEdit: true, webhookPath: '/api/v1/pbx/webhook' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save Cloud PBX settings.' },
      { status: 400 },
    );
  }
}

/**
 * POST /api/v1/pbx/config
 * Live tests Cloud PBX credentials and syncs balance, PBX ID, internal extensions, live online status, and DIDs.
 */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!PBX_ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Cloud PBX connection test is restricted to Owners & Office Admin.' },
      { status: 403 },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { apiKey?: string; apiSecret?: string; saveSyncedMeta?: boolean };
  const result = await testAndSyncZadarma({
    apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
    apiSecret: typeof body.apiSecret === 'string' ? body.apiSecret : undefined,
  });

  if (result.ok && body.saveSyncedMeta !== false && !auth.user.isDemoAccount) {
    await saveZadarmaConfig(
      {
        ...(result.pbxId ? { pbxId: result.pbxId } : {}),
        cachedPbxExtensions: result.pbxExtensions,
        cachedDirectNumbers: result.directNumbers.map((d) => d.number),
      },
      auth.user.id,
    ).catch(() => undefined);
  }

  // The PBX credit balance is never sent to any screen.
  const { balance: _balance, currency: _currency, ...publicResult } = result as typeof result & { balance?: number; currency?: string };
  void _balance;
  void _currency;
  return NextResponse.json(publicResult, {
    status: result.ok ? 200 : 400,
    headers: { 'Cache-Control': 'no-store' },
  });
}
