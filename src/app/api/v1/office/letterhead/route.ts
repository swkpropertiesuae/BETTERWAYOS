import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { readSetting, writeSetting } from '@/lib/office/store';

/** Company letterhead details printed on every document (Owner edits them from the document review panel). */
const KEY = 'company_letterhead';
const FIELDS = ['company', 'tagline', 'address', 'phone', 'email', 'web', 'licence'] as const;

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  return NextResponse.json({ letterhead: await readSetting<Record<string, string>>(KEY, {}) });
}

export async function PUT(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER') return NextResponse.json({ error: 'Only the Owner can change the company letterhead' }, { status: 403 });
  const body = (await req.json()) as { letterhead?: Record<string, unknown> };
  const clean = Object.fromEntries(FIELDS.map((f) => [f, String(body.letterhead?.[f] ?? '').slice(0, 200)]));
  await writeSetting(KEY, clean, auth.user.id);
  return NextResponse.json({ ok: true, letterhead: clean });
}
