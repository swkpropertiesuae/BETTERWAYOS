import { NextResponse } from 'next/server';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';
import { verifyWebsiteSignature } from '@/lib/security/website-signature';
import { registerPartner } from '@/lib/partners/store';
import { partnerErrorStatus, partnerErrorText } from '@/lib/partners/session';
import { CORPORATE_PIPELINE_DESKS, pushSupabaseNotificationBestEffort } from '@/lib/case-logins/corporate-helpers';

/** Partner (agent) application from the website. Signed by the website; the account stays pending until staff approve it. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 8 * 1024) return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
  const sig = verifyWebsiteSignature(
    raw,
    req.headers.get('x-betterway-signature'),
    req.headers.get('x-betterway-timestamp'),
  );
  if (!sig.ok) return NextResponse.json({ error: sig.error }, { status: sig.status });

  const rate = checkRateLimit(`partner-register:${extractTrustedClientIp(req)}`, 5, 60 * 60_000);
  if (!rate.allowed) return NextResponse.json({ error: 'Too many attempts. Please try later.' }, { status: 429 });

  try {
    const body = JSON.parse(raw || '{}') as Record<string, unknown>;
    const partner = await registerPartner(body);
    await pushSupabaseNotificationBestEffort({
      recipientUserId: CORPORATE_PIPELINE_DESKS.teamManagerUserId,
      severity: 'info',
      title: `New partner application · ${partner.agencyName}`,
      body: `${partner.contactName} (RERA BRN ${partner.reraBrn}) applied to refer clients. Review and approve in Partner agents.`,
      href: '/os/partners',
    }).catch(() => undefined);
    return NextResponse.json({ ok: true, status: partner.status }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Registration failed';
    const status = partnerErrorStatus(msg);
    return NextResponse.json({ error: status === 500 ? 'Registration failed. Please try again.' : partnerErrorText(msg) }, { status: status === 500 ? 502 : status });
  }
}
