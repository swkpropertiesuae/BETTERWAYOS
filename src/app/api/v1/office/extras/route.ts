import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';
import { ADMIN_ROLES } from '@/lib/office/types';

/*
 * Values of Owner-added fields on forms whose records live in fixed tables (company records / masters).
 * One JSON map per form: { [recordId]: { [fieldKey]: value } }.
 */
const SCOPE_RE = /^master:[a-z_]{2,40}$/;
const keyFor = (scope: string) => `office:extras:${scope}`;

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const scope = new URL(req.url).searchParams.get('scope') ?? '';
  if (!SCOPE_RE.test(scope)) return NextResponse.json({ error: 'Bad scope' }, { status: 400 });
  return NextResponse.json({ values: await readSetting<Record<string, Record<string, string>>>(keyFor(scope), {}) });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (!ADMIN_ROLES.has(auth.user.role)) return NextResponse.json({ error: 'Only the Owner or Office Admin can edit these fields' }, { status: 403 });
  const body = (await req.json()) as { scope?: string; id?: string; values?: Record<string, unknown> };
  const scope = String(body.scope ?? '');
  const id = String(body.id ?? '').slice(0, 80);
  if (!SCOPE_RE.test(scope) || !id) return NextResponse.json({ error: 'scope and id are required' }, { status: 400 });
  const clean = Object.fromEntries(Object.entries(body.values ?? {}).slice(0, 60).map(([k, v]) => [k.slice(0, 40), String(v ?? '').slice(0, 2000)]));
  const all = await readSetting<Record<string, Record<string, string>>>(keyFor(scope), {});
  all[id] = clean;
  await writeSetting(keyFor(scope), all, auth.user.id);
  return NextResponse.json({ ok: true });
}
