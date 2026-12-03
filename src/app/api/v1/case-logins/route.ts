import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  caseLoginErrorStatus,
  createCaseLogin,
  listCaseLoginsForUser,
  sanitizeCaseLoginForStaff,
} from '@/lib/case-logins/store';
import type { CreateCaseLoginInput } from '@/lib/case-logins/types';

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const records = await listCaseLoginsForUser(auth.user);
    return NextResponse.json({
      caseLogins: records.map(sanitizeCaseLoginForStaff),
      scope: auth.user.role === 'OWNER' ? 'OWNER_ALL_COMPANY' : 'CREATOR_ONLY',
      viewerId: auth.user.id,
      viewerRole: auth.user.role,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to load Case Logins';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
  }
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const body = (await req.json()) as CreateCaseLoginInput;
    const { record, clientPortalProvisioned } = await createCaseLogin(auth.user, body);
    return NextResponse.json(
      {
        ok: true,
        caseLogin: sanitizeCaseLoginForStaff(record),
        clientPortalProvisioned,
      },
      { status: 201 },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not create Case Login';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
  }
}
