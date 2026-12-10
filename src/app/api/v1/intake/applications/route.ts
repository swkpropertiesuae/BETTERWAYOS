import { NextResponse } from 'next/server';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';
import { verifyWebsiteSignature } from '@/lib/security/website-signature';
import { attachClientPortalCookie, signClientPortalToken } from '@/lib/case-logins/portal-auth';
import { caseLoginErrorStatus } from '@/lib/case-logins/store';
import { submitWebsiteApplication, type WebsiteApplicationInput } from '@/lib/case-logins/website-applications';

const MAX_BODY_BYTES = 32 * 1024;

/**
 * Online mortgage application from betterwaymortgages.ae/apply (server-to-server, HMAC signed by the website).
 * Opens a lead and a Case Login, records the client's consents, activates their portal and signs them in.
 */
export async function POST(req: Request) {
  const rawText = await req.text();
  if (rawText.length > MAX_BODY_BYTES) return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });

  const sig = verifyWebsiteSignature(
    rawText,
    req.headers.get('x-betterway-signature'),
    req.headers.get('x-betterway-timestamp'),
  );
  if (!sig.ok) return NextResponse.json({ error: sig.error }, { status: sig.status });

  // The website relays the applicant's IP with a signature (see websiteRelayedClientIp).
  const applicantIp = extractTrustedClientIp(req);
  const rate = checkRateLimit(`intake-applications:${applicantIp}`, 5, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many applications from this connection. Please call us instead.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
    );
  }


  let body: WebsiteApplicationInput;
  try {
    body = JSON.parse(rawText || '{}') as WebsiteApplicationInput;
  } catch {
    return NextResponse.json({ error: 'Invalid application payload.' }, { status: 400 });
  }

  try {
    const { record, clientView } = await submitWebsiteApplication(body, {
      ip: applicantIp,
      userAgent: req.headers.get('x-betterway-client-ua')?.slice(0, 240) || undefined,
    });
    const token = signClientPortalToken({ caseLoginId: record.id, refId: record.refId });
    return attachClientPortalCookie(NextResponse.json({ ok: true, refId: record.refId, application: clientView }, { status: 201 }), token);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Application failed';
    const status = caseLoginErrorStatus(msg);
    // Only validation messages are safe to show; anything else becomes a generic error.
    return NextResponse.json(
      { error: status === 400 || status === 409 ? msg.replace(/^[A-Z_]+:\s*/, '') : 'We could not open your application. Please try again or call us.' },
      { status: status >= 500 ? 502 : status },
    );
  }
}
