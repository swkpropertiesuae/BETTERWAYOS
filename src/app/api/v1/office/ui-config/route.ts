import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';

const KEY = 'company_ui_config';

/** The Owner's theme and layout, applied to every account. */
export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  return NextResponse.json({ config: await readSetting<Record<string, unknown> | null>(KEY, null) });
}

export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER') return NextResponse.json({ error: 'Only the Owner can customise the OS' }, { status: 403 });
  const body = (await req.json()) as { config?: Record<string, unknown> | null };
  const cfg = body.config && typeof body.config === 'object' && !Array.isArray(body.config) ? body.config : null;
  if (cfg && JSON.stringify(cfg).length > 20_000) return NextResponse.json({ error: 'Config too large' }, { status: 400 });
  // sanitised again on every client by sanitizeUiConfig before it touches the DOM
  await writeSetting(KEY, cfg, auth.user.id);
  return NextResponse.json({ ok: true });
}
