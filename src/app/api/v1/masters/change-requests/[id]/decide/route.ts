import { NextResponse } from 'next/server';
import { requireOwner } from '@/lib/auth/session';
import { decideMasterChangeRequest } from '@/lib/masters/service';
import { clampString } from '@/lib/security/guards';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireOwner();
  if ('error' in auth) return auth.error;

  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { decision?: unknown; note?: string };
    if (body.decision !== 'APPROVED' && body.decision !== 'REJECTED') {
      return NextResponse.json({ error: 'decision must be explicitly APPROVED or REJECTED.' }, { status: 400 });
    }
    const result = await decideMasterChangeRequest(id, auth.user, body.decision, clampString(body.note, 1000));
    return NextResponse.json({ ok: true, request: result });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Decision failed' }, { status: 400 });
  }
}
