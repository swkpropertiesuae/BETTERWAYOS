import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';
import { PAGE_SCOPES, canUseScope, type FormLayouts } from '@/lib/office/types';

/*
 * Values of Owner-added fields on forms whose records live in fixed tables (company records, CRM, pipeline, HR, accounts).
 * One JSON map per form: { [recordId]: { [fieldKey]: value } }.
 */
const validScope = (s: string) => /^master:[a-z_]{2,40}$/.test(s) || s in PAGE_SCOPES;
const keyFor = (scope: string) => `office:extras:${scope}`;

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const scope = new URL(req.url).searchParams.get('scope') ?? '';
  if (!validScope(scope)) return NextResponse.json({ error: 'Bad scope' }, { status: 400 });
  // company-record extras stay readable as before; page extras follow the page's audience (e.g. HR salary notes)
  if (!scope.startsWith('master:') && !canUseScope(scope, auth.user.role)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  return NextResponse.json({ values: await readSetting<Record<string, Record<string, string>>>(keyFor(scope), {}) });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const body = (await req.json()) as { scope?: string; id?: string; values?: Record<string, unknown> };
  const scope = String(body.scope ?? '');
  const id = String(body.id ?? '').slice(0, 80);
  if (!validScope(scope) || !id) return NextResponse.json({ error: 'scope and id are required' }, { status: 400 });
  if (!canUseScope(scope, auth.user.role)) return NextResponse.json({ error: 'You cannot edit these fields' }, { status: 403 });
  // only fields the Owner actually defined for this form
  const layouts = await readSetting<FormLayouts>('office:form_layouts', {});
  const allowed = new Set((layouts[scope]?.fields ?? []).map((f) => f.key));
  const clean = Object.fromEntries(
    Object.entries(body.values ?? {})
      .filter(([k]) => allowed.has(k))
      .map(([k, v]) => [k, String(v ?? '').slice(0, 2000)]),
  );
  const all = await readSetting<Record<string, Record<string, string>>>(keyFor(scope), {});
  all[id] = clean;
  await writeSetting(keyFor(scope), all, auth.user.id);
  return NextResponse.json({ ok: true, values: clean });
}
