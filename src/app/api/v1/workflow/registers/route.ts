import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { logAudit } from '@/lib/auth/approvals';
import { canDesign, deleteRegister, getRegister, listSchemas, removeRow, saveRow, saveSchema, statusFor } from '@/lib/registers/server';

function fail(err: unknown) {
  const msg = err instanceof Error ? err.message : 'Register request failed';
  return NextResponse.json({ error: msg.replace(/^[A-Z_]+: /, '') }, { status: statusFor(msg) });
}

/** `?id=` → one register with rows; no id → every register the user can open. */
export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const id = new URL(req.url).searchParams.get('id');
  try {
    if (!id) return NextResponse.json({ registers: await listSchemas(auth.user), canDesign: canDesign(auth.user) });
    return NextResponse.json({ ...(await getRegister(id, auth.user)), canDesign: canDesign(auth.user) });
  } catch (err) {
    return fail(err);
  }
}

/** `{ schema }` saves columns / title; `{ id, row }` saves one row. */
export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as { schema?: unknown; id?: string; row?: unknown };
    if (body.schema) {
      const schema = await saveSchema(body.schema, auth.user);
      await logAudit(auth.user, 'register', schema.id, 'REGISTER_SCHEMA_SAVED', { columns: schema.columns.length }).catch(() => {});
      return NextResponse.json({ ok: true, schema });
    }
    const row = await saveRow(String(body.id ?? ''), body.row, auth.user);
    return NextResponse.json({ ok: true, row });
  } catch (err) {
    return fail(err);
  }
}

/** `?id=&row=` deletes a row; `?id=` alone deletes (or resets) the register. */
export async function DELETE(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  const sp = new URL(req.url).searchParams;
  const id = sp.get('id') ?? '';
  const row = sp.get('row');
  try {
    if (row) await removeRow(id, row, auth.user);
    else {
      await deleteRegister(id, auth.user);
      await logAudit(auth.user, 'register', id, 'REGISTER_DELETED', {}).catch(() => {});
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
