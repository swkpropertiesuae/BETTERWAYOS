import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import type { SessionUser } from '@/lib/domain/types';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { readSetting, writeSetting } from '@/lib/office/store';
import { PAGE_SCOPES, canUseScope, type FormLayouts } from '@/lib/office/types';

/*
 * Values of Owner-added fields on forms whose records live in fixed tables (company records, CRM, pipeline, HR, accounts).
 * One app_settings row per record — `office:extras:<scope>:<recordId>` — so two people saving different records never
 * overwrite each other. Older data kept in a single `office:extras:<scope>` map is still read (per-record rows win).
 */
type Values = Record<string, string>;
const validScope = (s: string) => /^master:[a-z_]{2,40}$/.test(s) || s in PAGE_SCOPES;
const legacyKey = (scope: string) => `office:extras:${scope}`;
const rowPrefix = (scope: string) => `office:extras:${scope}:`;
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Record ids this user may touch when the scope is limited to the user's own rows; null = all rows. */
async function ownIds(scope: string, user: SessionUser): Promise<Set<string> | null> {
  const own = PAGE_SCOPES[scope]?.ownRows;
  if (!own || own.fullRoles.includes(user.role)) return null;
  const db = await getSupabaseAdmin();
  const { data, error } = await db.from(own.table).select('id').eq(own.column, user.id).limit(1000);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r: { id: unknown }) => String(r.id)));
}

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const scope = new URL(req.url).searchParams.get('scope') ?? '';
  if (!validScope(scope)) return NextResponse.json({ error: 'Bad scope' }, { status: 400 });
  // company-record extras stay readable as before; page extras follow the page's audience (e.g. HR salary notes)
  if (!scope.startsWith('master:') && !canUseScope(scope, auth.user.role)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  try {
    const db = await getSupabaseAdmin();
    const prefix = rowPrefix(scope);
    const { data, error } = await db.from('app_settings').select('key,value').like('key', `${likeEscape(prefix)}%`).limit(5000);
    if (error) throw new Error(error.message);
    const values: Record<string, Values> = { ...(await readSetting<Record<string, Values>>(legacyKey(scope), {})) };
    for (const row of data ?? []) values[String(row.key).slice(prefix.length)] = (row.value ?? {}) as Values;
    const allowed = await ownIds(scope, auth.user);
    const out = allowed ? Object.fromEntries(Object.entries(values).filter(([id]) => allowed.has(id))) : values;
    return NextResponse.json({ values: out });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Read failed' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const body = (await req.json()) as { scope?: string; id?: string; values?: Record<string, unknown> };
  const scope = String(body.scope ?? '');
  const id = String(body.id ?? '').slice(0, 80);
  if (!validScope(scope) || !/^[\w.:-]{1,80}$/.test(id)) return NextResponse.json({ error: 'scope and a valid id are required' }, { status: 400 });
  if (!canUseScope(scope, auth.user.role)) return NextResponse.json({ error: 'You cannot edit these fields' }, { status: 403 });
  try {
    const allowedIds = await ownIds(scope, auth.user);
    if (allowedIds && !allowedIds.has(id)) return NextResponse.json({ error: 'You can only edit your own records' }, { status: 403 });
    // only fields the Owner actually defined for this form
    const layouts = await readSetting<FormLayouts>('office:form_layouts', {});
    const allowed = new Set((layouts[scope]?.fields ?? []).map((f) => f.key));
    const clean = Object.fromEntries(
      Object.entries(body.values ?? {})
        .filter(([k]) => allowed.has(k))
        .map(([k, v]) => [k, String(v ?? '').slice(0, 2000)]),
    );
    await writeSetting(`${rowPrefix(scope)}${id}`, clean, auth.user.id);
    return NextResponse.json({ ok: true, values: clean });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Save failed' }, { status: 500 });
  }
}
