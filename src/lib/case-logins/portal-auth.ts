import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { CaseLoginRecord, ClientSafeCaseLogin } from './types';

export const CLIENT_PORTAL_COOKIE = 'bw_client_portal_session';
const PORTAL_TTL_SECONDS = 60 * 60 * 12; // 12h isolated single-application session

export interface ClientPortalSession {
  kind: 'CLIENT_PORTAL';
  caseLoginId: string;
  refId: string;
  iat: number;
  exp: number;
}

function getPortalSecret(): string {
  const s = process.env.BW_CLIENT_PORTAL_SECRET?.trim() || process.env.BW_SESSION_SECRET?.trim();
  if (s) return `client-portal:${s}`;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CRITICAL_CONFIG: BW_SESSION_SECRET must be set in production.');
  }
  return 'client-portal:dev-betterway-session-secret-change-in-prod';
}

export function signClientPortalToken(input: { caseLoginId: string; refId: string }): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const body: ClientPortalSession = {
    kind: 'CLIENT_PORTAL',
    caseLoginId: input.caseLoginId,
    refId: input.refId.toUpperCase(),
    iat: nowSec,
    exp: nowSec + PORTAL_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getPortalSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyClientPortalToken(token: string | null | undefined): ClientPortalSession | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', getPortalSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ClientPortalSession;
    if (
      parsed.kind !== 'CLIENT_PORTAL' ||
      !parsed.caseLoginId ||
      !parsed.refId ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.exp)
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getCurrentClientPortalSession(): Promise<ClientPortalSession | null> {
  const store = await cookies();
  const raw = store.get(CLIENT_PORTAL_COOKIE)?.value;
  return verifyClientPortalToken(raw);
}

/**
 * HARDCODED SINGLE-APPLICATION ISOLATION GUARD:
 * Every client portal read, document upload, or message MUST pass through this guard.
 * A client session is bound exclusively to one `caseLoginId` + `refId` and can NEVER access another application.
 */
export function assertSingleClientAccess(
  session: ClientPortalSession | null,
  targetCaseLoginId: string,
  targetRefId?: string,
): asserts session is ClientPortalSession {
  if (!session || session.kind !== 'CLIENT_PORTAL') {
    throw new Error('CLIENT_AUTH_REQUIRED: Please sign in with your Reference ID.');
  }
  if (session.caseLoginId !== targetCaseLoginId) {
    throw new Error('CLIENT_ISOLATION_VIOLATION: Access restricted strictly to your own application.');
  }
  if (targetRefId && session.refId.toUpperCase() !== targetRefId.toUpperCase()) {
    throw new Error('CLIENT_ISOLATION_VIOLATION: Reference ID mismatch.');
  }
}

export function sanitizeCaseLoginForClient(record: CaseLoginRecord): ClientSafeCaseLogin {
  return {
    id: record.id,
    refId: record.refId,
    createdDateDubai: record.createdDateDubai,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    advisorName: record.createdByName,
    pipelineStage: record.pipelineStage,
    // Internal stage notes (owner briefings, bank RM mail) and staff ids never reach the client.
    stageHistory: record.stageHistory.map(({ stage, updatedAt }) => ({ stage, updatedAt, updatedBy: '' })),
    propertyDetails: record.propertyDetails,
    mainApplicant: record.mainApplicant,
    coBorrower: record.coBorrower,
    // Storage keys stay server-side; the client only sees each slot's status and file name.
    documents: record.documents.map((doc) => {
      const copy = { ...doc };
      delete copy.storagePath;
      return copy;
    }),
    notes: record.notes,
    bankApplications: (record.bankLogins ?? []).map((b) => ({ bankName: b.bankName, status: b.status, appliedAt: b.appliedAt })),
    portalActivated: record.clientPortal.activated,
    portalActivatedAt: record.clientPortal.activatedAt,
    isolationPolicy: 'STRICT_SINGLE_APPLICATION_BY_REF_ID',
  };
}

export function attachClientPortalCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(CLIENT_PORTAL_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: PORTAL_TTL_SECONDS,
  });
  return res;
}

export function clearClientPortalCookie(res: NextResponse): NextResponse {
  res.cookies.set(CLIENT_PORTAL_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}
