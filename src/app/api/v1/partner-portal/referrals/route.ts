import { NextResponse } from 'next/server';
import { ingestDailyEnquiry } from '@/lib/pipeline/service';
import { storeWebsiteFormSubmission } from '@/lib/cms/website-forms';
import { checkRateLimit, clampString } from '@/lib/security/guards';
import { getPartner, partnerDashboard } from '@/lib/partners/store';
import { getPartnerSession } from '@/lib/partners/session';

const PHONE_RE = /^[+\d][\d\s\-()]{6,26}$/;

/** A signed-in partner refers a client. The client must have agreed to be contacted; the lead goes to the advisory desk. */
export async function POST(req: Request) {
  const session = await getPartnerSession();
  if (!session) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  const partner = await getPartner(session.partnerId).catch(() => null);
  if (!partner || partner.status !== 'approved' || partner.code !== session.code) {
    return NextResponse.json({ error: 'This partner account is not active.' }, { status: 401 });
  }
  const rate = checkRateLimit(`partner-referral:${partner.id}`, 30, 60 * 60_000);
  if (!rate.allowed) return NextResponse.json({ error: 'Too many referrals in an hour. Please call us.' }, { status: 429 });

  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const contactName = clampString(b.clientName, 120);
  const contactPhone = clampString(b.clientPhone, 40);
  const contactEmail = clampString(b.clientEmail, 160);
  const note = clampString(b.note, 800);
  const propertyPriceAed = Number(b.propertyPriceAed) > 0 ? Math.min(500_000_000, Number(b.propertyPriceAed)) : undefined;
  if (contactName.length < 2 || !PHONE_RE.test(contactPhone)) {
    return NextResponse.json({ error: "Enter the client's name and phone number." }, { status: 400 });
  }
  if (b.clientConsent !== true) {
    return NextResponse.json({ error: 'Confirm the client agreed to be contacted by Betterway.' }, { status: 400 });
  }

  try {
    const lead = await ingestDailyEnquiry({
      contactName,
      contactPhone,
      contactEmail,
      propertyPriceAed,
      sourceChannel: 'Partner Hub',
      sourcePage: '/partners/dashboard',
      referrerName: `${partner.contactName} (${partner.agencyName})`,
      partnerAgency: partner.agencyName,
      partnerBrn: partner.reraBrn,
      notes: `[Partner Ref: ${partner.code}] Client consent to contact confirmed by partner.${note ? ` Note: ${note}` : ''}`,
      dedupeWindowMinutes: 15,
    });
    await storeWebsiteFormSubmission({
      leadId: lead.id,
      referenceCode: lead.reference_code,
      formId: 'partner-referral',
      source: 'partner-portal',
      sourcePage: '/partners/dashboard',
      contactName,
      contactPhone,
      contactEmail: contactEmail || undefined,
      propertyPriceAed,
      agencyName: partner.agencyName,
      reraOrn: partner.reraOrn || undefined,
      reraBrn: partner.reraBrn,
      partnerRef: partner.code,
      notes: note || undefined,
      consent: true,
      receivedAt: new Date().toISOString(),
    });
    const data = await partnerDashboard(partner);
    return NextResponse.json({ ok: true, referenceCode: lead.reference_code, ...data }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'We could not log this referral. Please try again or call us.' }, { status: 502 });
  }
}
