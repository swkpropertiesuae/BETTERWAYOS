import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { readSetting, writeSetting } from '@/lib/office/store';
import { sanitizeCompanyUiConfig } from '@/lib/office/owner-config';
import { ADMIN_ROLES } from '@/lib/office/types';

const KEY = 'company_ui_config';

/** The Owner & Admin's theme, styling, and menu customisation, applied globally to every Web & Mobile account. */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const raw = await readSetting<Record<string, unknown> | null>(KEY, null);
  return NextResponse.json({ config: raw ? sanitizeCompanyUiConfig(raw) : null });
}

export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!ADMIN_ROLES.has(auth.user.role)) {
    return NextResponse.json({ error: 'Only Owners and Office Admin can customise the OS UI.' }, { status: 403 });
  }
  const body = (await req.json()) as { config?: Record<string, unknown> | null };
  const raw = body.config && typeof body.config === 'object' && !Array.isArray(body.config) ? body.config : null;
  if (raw && JSON.stringify(raw).length > 64_000) return NextResponse.json({ error: 'Config too large' }, { status: 400 });
  const clean = raw ? sanitizeCompanyUiConfig(raw) : null;
  await writeSetting(KEY, clean, auth.user.id);
  await logAudit(auth.user, 'app_settings', KEY, 'OWNER_UI_CONFIG_UPDATED', {
    presetId: clean?.presetId ?? 'default',
    highlightColor: clean?.highlightColor ?? null,
    hiddenNavCount: clean?.hiddenNav.length ?? 0,
  }).catch(() => {});
  return NextResponse.json({ ok: true, config: clean });
}
