import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import {
  caseLoginErrorStatus,
  CORPORATE_PIPELINE_DESKS,
  createCaseLogin,
  isOperationsTeamReviewer,
  isTeamManagerUser,
  listCaseLoginsForUser,
  sanitizeCaseLoginForStaff,
} from '@/lib/case-logins/store';
import type { CreateCaseLoginInput } from '@/lib/case-logins/types';

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  try {
    const records = await listCaseLoginsForUser(auth.user);
    const scope =
      auth.user.role === 'OWNER'
        ? 'OWNER_ALL_COMPANY'
        : isOperationsTeamReviewer(auth.user)
          ? 'OPERATIONS_TEAM_DESK'
          : isTeamManagerUser(auth.user)
            ? 'TEAM_MANAGER_DESK'
            : 'CREATOR_ONLY';

    const opsUnreadCount = records.filter((r) => Boolean(r.opsHandoff?.unreadByOps)).length;
    const openBankDocRequestsCount = records.reduce(
      (sum, r) => sum + (r.bankAdditionalDocRequests ?? []).filter((d) => d.status !== 'SENT_TO_BANK').length,
      0,
    );

    return NextResponse.json({
      caseLogins: records.map(sanitizeCaseLoginForStaff),
      scope,
      canOperateBankDesk: isOperationsTeamReviewer(auth.user),
      opsUnreadCount,
      openBankDocRequestsCount,
      desks: CORPORATE_PIPELINE_DESKS,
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
