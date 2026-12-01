import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { OFFICE_COLLECTIONS, type OfficeCollection } from '@/lib/office/types';
import { actOnRecord, deleteRecord, errorStatus, listFor, upsertRecord } from '@/lib/office/store';

type Ctx = { params: Promise<{ collection: string }> };

async function resolve(ctx: Ctx): Promise<OfficeCollection | null> {
  const { collection } = await ctx.params;
  return (OFFICE_COLLECTIONS as readonly string[]).includes(collection) ? (collection as OfficeCollection) : null;
}

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : 'Office request failed';
  return NextResponse.json({ error: msg.replace(/^[A-Z_]+: /, '') }, { status: errorStatus(msg) });
}

export async function GET(_req: Request, ctx: Ctx) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const c = await resolve(ctx);
  if (!c) return NextResponse.json({ error: 'Unknown collection' }, { status: 404 });
  try {
    return NextResponse.json({ rows: await listFor(c, auth.user) });
  } catch (err) {
    return fail(err);
  }
}

/** Create or replace one record: `{ record }`. */
export async function POST(req: Request, ctx: Ctx) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const c = await resolve(ctx);
  if (!c) return NextResponse.json({ error: 'Unknown collection' }, { status: 404 });
  try {
    const body = (await req.json()) as { record?: { id: string } & Record<string, unknown> };
    const record = await upsertRecord(c, auth.user, body.record as { id: string } & Record<string, unknown>);
    await logAudit(auth.user, `office_${c}`, record.id, 'OFFICE_RECORD_SAVED', { collection: c, id: record.id }).catch(() => {});
    return NextResponse.json({ ok: true, record });
  } catch (err) {
    return fail(err);
  }
}

/** Narrow actions: `{ id, action: 'acknowledge' | 'dismiss' | 'done', response?, day? }`. */
export async function PATCH(req: Request, ctx: Ctx) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const c = await resolve(ctx);
  if (!c) return NextResponse.json({ error: 'Unknown collection' }, { status: 404 });
  try {
    const body = (await req.json()) as { id?: string; action?: 'acknowledge' | 'dismiss' | 'done'; response?: string; day?: string };
    if (!body.id || !body.action) return NextResponse.json({ error: 'id and action are required' }, { status: 400 });
    const record = await actOnRecord(c, auth.user, String(body.id), body.action, body);
    await logAudit(auth.user, `office_${c}`, record.id, `OFFICE_RECORD_${body.action.toUpperCase()}`, { collection: c, id: record.id }).catch(() => {});
    return NextResponse.json({ ok: true, record });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const c = await resolve(ctx);
  if (!c) return NextResponse.json({ error: 'Unknown collection' }, { status: 404 });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
  try {
    await deleteRecord(c, auth.user, id);
    await logAudit(auth.user, `office_${c}`, id, 'OFFICE_RECORD_DELETED', { collection: c, id }).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
