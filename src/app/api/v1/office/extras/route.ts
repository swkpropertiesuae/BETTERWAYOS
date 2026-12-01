import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import type { SessionUser } from '@/lib/domain/types';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { listSettings, readSetting, writeSetting } from '@/lib/office/store';
import { PAGE_SCOPES, canUseScope, type FormLayouts } from '@/lib/office/types';

/*
 * Values of Owner-added fields on forms whose records live in fixed tables (company records, CRM, pipeline, HR, accounts, board).
 * One app_settings row per record — `office:extras:<scope>:<recordId>` — so two people saving different records never
 * overwrite each other. Older data kept in a single `office:extras:<scope>` map is still read (per-record rows win).
 */
type Values = Record<string, string>;
const validScope = (s: string) => /^master:[a-z_]{2,40}$/.test(s) || s in PAGE_SCOPES || s === 'board';
const legacyKey = (scope: string) => `office:extras:${scope}`;
const rowPrefix = (scope: string) => `office:extras:${scope}:`;
const RESTRICTED_MASTER_READ = new Set(['master:office_branches', 'master:roles_permissions', 'master:employees', 'master:rera_brokers', 'master:chart_of_accounts']);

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
  if (RESTRICTED_MASTER_READ.has(scope) && auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  }
  if (scope !== 'board' && !scope.startsWith('master:') && !canUseScope(scope, auth.user.role)) {
    return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  }
  try {
    const values: Record<string, Values> = {
      ...(await readSetting<Record<string, Values>>(legacyKey(scope), {})),
      ...(await listSettings<Values>(rowPrefix(scope))),
    };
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
  const canEditBoard = scope === 'board' && (auth.user.role === 'OWNER' || auth.user.role === 'OFFICE_ADMIN');
  if (!canEditBoard && !canUseScope(scope, auth.user.role)) return NextResponse.json({ error: 'You cannot edit these fields' }, { status: 403 });
  try {
    const allowedIds = await ownIds(scope, auth.user);
    if (allowedIds && !allowedIds.has(id)) return NextResponse.json({ error: 'You can only edit your own records' }, { status: 403 });
    // Hard enforcement: only fields the Owner actually defined for this form can be saved
    const layouts = await readSetting<FormLayouts>('office:form_layouts', {});
    const allowed = new Set((layouts[scope]?.fields ?? []).map((f) => f.key));
    const clean = Object.fromEntries(
      Object.entries(body.values ?? {})
        .filter(([k]) => allowed.has(k))
        .map(([k, v]) => [k, String(v ?? '').slice(0, 2000)]),
    );
    await writeSetting(`${rowPrefix(scope)}${id}`, clean, auth.user.id);
    await logAudit(auth.user, 'app_settings', `${rowPrefix(scope)}${id}`, 'OFFICE_EXTRAS_UPDATED', {
      scope,
      id,
      fields: Object.keys(clean),
    }).catch(() => {});
    return NextResponse.json({ ok: true, values: clean });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Save failed' }, { status: 500 });
  }
}
