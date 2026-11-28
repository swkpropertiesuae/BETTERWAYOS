import { NextResponse } from 'next/server';
import { getPublicCaseStatus } from '@/lib/cms/service';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';

export async function GET(req: Request) {
  const clientIp = extractTrustedClientIp(req);
  const rate = checkRateLimit(`public-status:${clientIp}`, 20, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many status checks. Please retry shortly.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } },
    );
  }

  const url = new URL(req.url);
  const ref = (url.searchParams.get('ref') || url.searchParams.get('token') || '').trim();
  if (!ref || ref.length > 80) {
    return NextResponse.json({ error: 'Provide ?ref=BW-CASE-... or ?token=...' }, { status: 400 });
  }
  const status = await getPublicCaseStatus(ref);
  if (!status) {
    return NextResponse.json({ error: 'Case reference not found' }, { status: 404 });
  }
  const allowOrigin = process.env.BW_WEBSITE_URL?.trim() || 'https://betterwaymortgages.com';
  return NextResponse.json(status, {
    headers: { 'Access-Control-Allow-Origin': allowOrigin, Vary: 'Origin', 'Cache-Control': 'no-store' },
  });
}
