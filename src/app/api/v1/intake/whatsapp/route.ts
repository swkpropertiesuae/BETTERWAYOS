import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { ingestDailyEnquiry } from '@/lib/pipeline/service';
import {
  checkRateLimit,
  clampString,
  extractTrustedClientIp,
  timingSafeStringEqual,
} from '@/lib/security/guards';

const MAX_BODY_BYTES = 64 * 1024;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token') || '';
  const challenge = url.searchParams.get('hub.challenge') || '';
  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || '';
  if (mode === 'subscribe' && expectedToken && token && timingSafeStringEqual(token, expectedToken)) {
    return new NextResponse(challenge.slice(0, 256), {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

export async function POST(req: Request) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const rate = checkRateLimit(`intake-wa:${clientIp}`, 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
      );
    }

    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
    }

    const secret = process.env.WHATSAPP_APP_SECRET?.trim() || process.env.BW_INTAKE_HMAC_SECRET?.trim();
    const sigHeader = req.headers.get('x-hub-signature-256') || req.headers.get('x-betterway-signature');
    if (process.env.NODE_ENV === 'production' && !secret) {
      return NextResponse.json({ error: 'WHATSAPP_UNCONFIGURED: Webhook signing secret not provisioned.' }, { status: 503 });
    }
    if (secret) {
      if (!sigHeader) {
        return NextResponse.json({ error: 'Missing WhatsApp webhook HMAC signature' }, { status: 401 });
      }
      const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawText).digest('hex')}`;
      if (!timingSafeStringEqual(sigHeader, expected)) {
        return NextResponse.json({ error: 'Invalid WhatsApp HMAC signature' }, { status: 401 });
      }
    }

    const body = JSON.parse(rawText || '{}') as { from?: string; name?: string; text?: string };
    const lead = await ingestDailyEnquiry({
      contactName: clampString(body.name || 'WhatsApp Enquiry', 120),
      contactPhone: clampString(body.from || '+971500000000', 40),
      sourceChannel: 'WhatsApp',
      notes: clampString(body.text || 'Inbound WhatsApp message', 1500),
    });
    return NextResponse.json({ ok: true, leadId: lead.id, referenceCode: lead.reference_code }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'WhatsApp intake failed' }, { status: 400 });
  }
}
