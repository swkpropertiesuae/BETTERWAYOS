import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { advanceMortgageStage } from '@/lib/pipeline/service';
import { maskPhoneForRole } from '@/lib/auth/masking';
import { clampString } from '@/lib/security/guards';
import { isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import type { StageCode } from '@/lib/domain/types';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json({ error: 'Demo Showcase is read-only.' }, { status: 403 });
  }
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { nextStage: StageCode; evidenceNote: string; allowRollback?: boolean };
    const updated = await advanceMortgageStage(
      id,
      body.nextStage,
      clampString(body.evidenceNote, 2000),
      auth.user,
      { allowRollback: Boolean(body.allowRollback) },
    );
    const safeCase = {
      ...updated,
      borrower_phone: maskPhoneForRole(updated.borrower_phone, auth.user, false),
      portal_token: auth.user.isOwner ? updated.portal_token : undefined,
    };
    return NextResponse.json({ ok: true, mortgageCase: safeCase });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Stage advance failed';
    return NextResponse.json(
      { error: msg },
      { status: msg.startsWith('FORBIDDEN') ? 403 : msg.startsWith('NOT_FOUND') ? 404 : msg.startsWith('CONFLICT') ? 409 : 400 },
    );
  }
}
