import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getCapabilitiesForRole } from '@/lib/auth/rbac';
import { answerUnderwritingQuery } from '@/lib/ai/underwriting-engine';

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (getCapabilitiesForRole(auth.user.role).pipelineScope === 'NONE') {
    return NextResponse.json({ error: 'FORBIDDEN: Underwriting desk is restricted from your role.' }, { status: 403 });
  }
  try {
    const body = (await req.json()) as { prompt?: string };
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    if (prompt.length > 2000) {
      return NextResponse.json({ error: 'Prompt exceeds maximum 2,000 characters.' }, { status: 400 });
    }
    const res = await answerUnderwritingQuery(prompt, auth.user);
    return NextResponse.json(res);
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Underwriting query error' }, { status: 500 });
  }
}
