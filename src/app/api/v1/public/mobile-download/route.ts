import { NextResponse } from 'next/server';
import { getLatestMobileRelease, REPO } from '@/lib/mobile/release';
import { checkRateLimit, extractTrustedClientIp } from '@/lib/security/guards';

export const dynamic = 'force-dynamic';

type DownloadPlatform = 'android' | 'ios';

function isAllowedUpstreamAssetUrl(candidate: string): boolean {
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'github.com') {
      return u.pathname.toLowerCase().startsWith(`/${REPO.toLowerCase()}/releases/`);
    }
    return host === 'objects.githubusercontent.com' || host === 'release-assets.githubusercontent.com';
  } catch {
    return false;
  }
}

function sanitizeVersion(raw: string | undefined): string {
  const clean = String(raw || '4.0.0').replace(/[^0-9A-Za-z._-]/g, '');
  return clean || '4.0.0';
}

function parsePlatform(req: Request): DownloadPlatform | null {
  const url = new URL(req.url);
  const raw = (url.searchParams.get('platform') || 'android').trim().toLowerCase();
  if (raw === 'android' || raw === 'apk') return 'android';
  if (raw === 'ios' || raw === 'ipa') return 'ios';
  return null;
}

async function handleDownload(req: Request, method: 'GET' | 'HEAD') {
  const clientIp = extractTrustedClientIp(req);
  const rate = checkRateLimit(`mobile-download:${clientIp}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Too many download requests. Please wait a moment and try again.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const platform = parsePlatform(req);
  if (!platform) {
    return NextResponse.json(
      { ok: false, error: 'Unsupported platform. Choose android or ios.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const release = await getLatestMobileRelease(false);
    const asset = platform === 'ios' ? release.assets.iosIpa : release.assets.androidApk;

    if (!asset?.url || !isAllowedUpstreamAssetUrl(asset.url)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            platform === 'ios'
              ? 'The Betterway iOS package is currently syncing. Use Safari → Add to Home Screen for instant access.'
              : 'The latest Betterway Android App build is currently syncing. Please try again in a moment.',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const upstreamHeaders: Record<string, string> = {
      'User-Agent': 'BetterwayOS-AppDistribution/4.1',
      Accept: 'application/octet-stream',
    };
    const range = req.headers.get('range');
    if (range) upstreamHeaders.Range = range;

    const upstream = await fetch(asset.url, {
      method,
      headers: upstreamHeaders,
      redirect: 'follow',
      cache: 'no-store',
    });

    if (!upstream.ok && upstream.status !== 206) {
      return NextResponse.json(
        { ok: false, error: 'Unable to prepare the Betterway Mobile App package right now. Please try again shortly.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const version = sanitizeVersion(release.version);
    const ext = platform === 'ios' ? 'ipa' : 'apk';
    const filename = `Betterway-Mortgages-v${version}.${ext}`;
    const contentType =
      platform === 'ios' ? 'application/octet-stream' : 'application/vnd.android.package-archive';

    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('Content-Disposition', `attachment; filename="${filename}"`);
    headers.set('Cache-Control', 'private, no-store');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Accel-Buffering', 'no');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) headers.set('Content-Length', contentLength);
    else if (asset.sizeBytes) headers.set('Content-Length', String(asset.sizeBytes));

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) headers.set('Content-Range', contentRange);

    const acceptRanges = upstream.headers.get('accept-ranges');
    if (acceptRanges) headers.set('Accept-Ranges', acceptRanges);

    return new Response(method === 'HEAD' ? null : upstream.body, {
      status: upstream.status === 206 ? 206 : 200,
      headers,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to prepare the Betterway Mobile App package right now. Please try again shortly.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export async function GET(req: Request) {
  return handleDownload(req, 'GET');
}

export async function HEAD(req: Request) {
  return handleDownload(req, 'HEAD');
}
