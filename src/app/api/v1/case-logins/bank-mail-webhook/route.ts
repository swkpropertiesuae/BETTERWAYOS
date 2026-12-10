import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCurrentSessionUser } from '@/lib/auth/session';
import {
  caseLoginErrorStatus,
  ingestInboundBankMailWebhook,
  isOperationsTeamReviewer,
  sanitizeCaseLoginForStaff,
} from '@/lib/case-logins/store';
import { isDemoSandboxUser } from '@/lib/demo/demo-sandbox';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';

const MAX_WEBHOOK_BYTES = 1_048_576; // 1 MB cap

function hasValidWebhookSecret(req: Request): boolean {
  const configured = process.env.BW_BANK_MAIL_WEBHOOK_SECRET?.trim();
  if (!configured) return false;
  const provided =
    req.headers.get('x-webhook-secret')?.trim() ||
    req.headers.get('x-betterway-mail-secret')?.trim() ||
    '';
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(configured);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseFromHeader(raw: string): { name?: string; email: string } {
  const s = String(raw || '').trim();
  const angle = s.match(/^(.*?)<([^>]+)>$/);
  if (angle) {
    return {
      name: angle[1].replace(/^["']|["']$/g, '').trim() || undefined,
      email: angle[2].trim().toLowerCase(),
    };
  }
  return { email: s.toLowerCase() };
}

/**
 * Inbound Bank Email Webhook (supports Resend Inbound, Cloudflare Email Routing Workers, or internal Ops Desk ingestion).
 * Automatically matches the permanent Case Reference Number (`BW-REF-...` / `BW-LGN-...`), appends the bank's revert
 * to the in-platform Bank Mail thread, runs automated intent & document extraction analysis, alerts Team Manager + Elton,
 * and sends a plain-English Owner Briefing to BOTH Owners (Warda Kapadia & Shabib Siraj).
 */
export async function POST(req: Request) {
  const ip = extractTrustedClientIp(req);
  const rate = checkRateLimit(`bank-mail-webhook:${ip}`, 120, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'RATE_LIMITED: Too many inbound webhook requests.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
    );
  }

  const contentLength = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_BYTES) {
    return NextResponse.json({ error: 'PAYLOAD_TOO_LARGE: Inbound email exceeds 1 MB limit.' }, { status: 413 });
  }

  const secretOk = hasValidWebhookSecret(req);
  if (!secretOk) {
    const user = await getCurrentSessionUser();
    if (user && isDemoSandboxUser(user)) {
      return NextResponse.json(
        { error: 'FORBIDDEN: Demo Sandbox cannot ingest inbound bank mail into live Case Logins.' },
        { status: 403 },
      );
    }
    if (!user || !isOperationsTeamReviewer(user)) {
      return NextResponse.json(
        {
          error:
            'UNAUTHORIZED: Provide a valid x-webhook-secret header or an authenticated Operations Manager / Owner session.',
        },
        { status: 401 },
      );
    }
  }

  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_WEBHOOK_BYTES) {
      return NextResponse.json({ error: 'PAYLOAD_TOO_LARGE: Inbound email exceeds 1 MB limit.' }, { status: 413 });
    }
    const raw = JSON.parse(rawText) as Record<string, unknown>;
    const parsedFrom = parseFromHeader(String(raw.fromEmail || raw.from || ''));
    const fromEmail = parsedFrom.email;
    const fromName = String(raw.fromName || parsedFrom.name || '').trim() || undefined;
    const subject = String(raw.subject || '').trim();
    const body = String(raw.body || raw.text || raw.plain || raw.html || '').trim();
    const bankName = String(raw.bankName || '').trim() || undefined;
    const caseRefId = String(raw.caseRefId || raw.refId || '').trim() || undefined;

    const attachments = Array.isArray(raw.attachments)
      ? raw.attachments
          .map((item) => {
            if (typeof item === 'string') return item;
            if (item && typeof item === 'object' && 'filename' in item) return String((item as { filename?: unknown }).filename || '');
            if (item && typeof item === 'object' && 'name' in item) return String((item as { name?: unknown }).name || '');
            return '';
          })
          .filter(Boolean)
      : [];

    if (!subject && !body) {
      return NextResponse.json({ error: 'BAD_REQUEST: Inbound email subject or body is required.' }, { status: 400 });
    }

    const externalMessageId =
      String(
        raw.messageId ||
          raw.message_id ||
          raw.emailId ||
          req.headers.get('svix-id') ||
          req.headers.get('resend-id') ||
          '',
      ).trim() || undefined;

    const { record: updated, deduplicated } = await ingestInboundBankMailWebhook({
      caseRefId,
      bankName,
      fromName,
      fromEmail: fromEmail || 'underwriting@bank.ae',
      subject: subject || `Bank Revert ${caseRefId ?? ''}`.trim(),
      body: body || subject,
      attachments,
      externalMessageId,
    });

    const latestMessage = updated.bankMailThread?.[0] ?? null;

    if (secretOk) {
      // Minimal machine acknowledgement for external webhook callers — never return KYC, caseLogin, or portal previews
      return NextResponse.json(
        {
          ok: true,
          deduplicated,
          caseLoginId: updated.id,
          caseRefId: updated.refId,
          analysis: latestMessage?.analysis
            ? {
                intent: latestMessage.analysis.intent,
              }
            : null,
        },
        { status: deduplicated ? 200 : 201, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    const staffSafe = sanitizeCaseLoginForStaff(updated);
    const webhookSafe = {
      ...staffSafe,
      clientPortal: { ...staffSafe.clientPortal, tempPasswordPreview: undefined },
    };

    return NextResponse.json(
      {
        ok: true,
        deduplicated,
        caseLoginId: updated.id,
        caseRefId: updated.refId,
        analysis: latestMessage?.analysis ?? null,
        bankConversationIntel: updated.bankConversationIntel ?? null,
        caseLogin: webhookSafe,
      },
      { status: deduplicated ? 200 : 201, headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to ingest inbound bank email';
    return NextResponse.json({ error: msg }, { status: caseLoginErrorStatus(msg) });
  }
}
