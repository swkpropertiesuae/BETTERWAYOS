import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { ingestDailyEnquiry } from '@/lib/pipeline/service';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  checkRateLimit,
  clampString,
  extractTrustedClientIp,
  parseFiniteNumber,
  timingSafeStringEqual,
} from '@/lib/security/guards';

const MAX_BODY_BYTES = 64 * 1024;

/**
 * 100% backwards-compatible public website intake endpoint for betterwaymortgages.com (/api/os/leads).
 * Enforces mandatory HMAC-SHA256 verification in production (fail-closed) and per-IP rate limiting.
 */
export async function POST(req: Request) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const rate = checkRateLimit(`intake-leads:${clientIp}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please retry shortly.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
      );
    }

    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
    }

    const secret = process.env.BW_INTAKE_HMAC_SECRET?.trim();
    const sigHeader = req.headers.get('x-betterway-signature');
    if (process.env.NODE_ENV === 'production' && !secret) {
      return NextResponse.json({ error: 'INTAKE_UNCONFIGURED: Webhook signing secret not provisioned.' }, { status: 503 });
    }
    if (secret) {
      if (!sigHeader) {
        return NextResponse.json({ error: 'Missing x-betterway-signature HMAC header' }, { status: 401 });
      }
      const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawText).digest('hex')}`;
      if (!timingSafeStringEqual(sigHeader, expected)) {
        return NextResponse.json({ error: 'Invalid HMAC signature' }, { status: 401 });
      }
    }

    const b = JSON.parse(rawText || '{}') as Record<string, unknown>;
    const contactName = clampString(b.contactName ?? b.name ?? '', 120);
    const contactPhone = clampString(b.contactPhone ?? b.phone ?? '', 40);
    if (!contactName || !contactPhone) {
      return NextResponse.json({ error: 'contactName and contactPhone are required.' }, { status: 400 });
    }

    const lead = await ingestDailyEnquiry({
      contactName,
      contactPhone,
      contactEmail: clampString(b.contactEmail ?? b.email ?? '', 160),
      residency: clampString(b.residency ?? 'Expat resident', 60),
      goal: clampString(b.goal ?? b.topic ?? 'Resale Purchase (Secondary)', 120),
      propertyPriceAed: parseFiniteNumber(b.propertyPriceAed ?? b.price, { fallback: 2_500_000, min: 0, max: 500_000_000 }),
      downPaymentPct: parseFiniteNumber(b.downPaymentPct, { fallback: 20, min: 0, max: 100 }),
      monthlyIncomeAed: parseFiniteNumber(b.monthlyIncomeAed ?? b.income, { fallback: 45_000, min: 0, max: 50_000_000 }),
      community: clampString(b.community ?? '', 120),
      sourceChannel: b.agencyName ? 'Partner Hub' : clampString(b.source ?? 'Website', 60),
      sourcePage: clampString(b.sourcePage ?? '/contact', 160),
      partnerAgency: clampString(b.agencyName ?? '', 120),
      partnerBrn: clampString(b.reraBrn ?? '', 40),
      notes: clampString(b.notes ?? b.topic ?? '', 1500),
    });

    const db = await getSupabaseAdmin();
    const { data: adv } = await db
      .from('users')
      .select('name,designation,email')
      .eq('id', lead.assigned_to)
      .maybeSingle();

    return NextResponse.json(
      {
        ok: true,
        syncedToOs: true,
        leadId: lead.id,
        referenceCode: lead.reference_code,
        assignedAdvisor: adv || {
          name: 'Betterway Advisory Desk',
          designation: 'Mortgage Advisor',
          email: 'hello@betterwaymortgages.com',
        },
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json({ error: 'Invalid intake request payload.' }, { status: 400 });
  }
}
