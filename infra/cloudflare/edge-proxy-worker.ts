/**
 * Betterway Mortgages OS — Cloudflare Edge Worker Frontend Proxy → AWS Backend (me-central-1 UAE)
 *
 * Responsibilities:
 * 1. Serves the custom domain (`os.betterwaymortgages.com`) on Cloudflare's Dubai (DXB) Edge PoP.
 * 2. Caches immutable frontend static bundles (`/_next/static/*`, `/brand/*`, `/staff/*`, `/banks/*`, `/fonts/*`).
 * 3. Bypasses cache strictly for dynamic OS pages & API routes (`/api/*`, `/os*`, `/portal*`, `/login`).
 * 4. Injects `X-Betterway-Edge-Secret` so the AWS origin blocks direct non-Cloudflare traffic.
 * 5. Preserves `CF-Connecting-IP` & `X-Forwarded-Host` so Betterway_Mortgage Wi-Fi CIDR checks verify real office IPs.
 */

export interface Env {
  AWS_BACKEND_ORIGIN: string;
  CF_EDGE_SECRET?: string;
  PUBLIC_HOSTNAME?: string;
}

const IMMUTABLE_PREFIXES = ['/_next/static/', '/brand/', '/staff/', '/banks/', '/fonts/', '/images/'];

function isImmutableAsset(pathname: string): boolean {
  return IMMUTABLE_PREFIXES.some((p) => pathname.startsWith(p));
}

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const incomingUrl = new URL(request.url);
    const originBase = (env.AWS_BACKEND_ORIGIN || '').replace(/\/+$/, '');
    if (!originBase) {
      return new Response('Missing AWS_BACKEND_ORIGIN binding in Cloudflare Worker.', { status: 503 });
    }

    const upstreamUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, originBase);
    const headers = new Headers(request.headers);

    const publicHost = env.PUBLIC_HOSTNAME || incomingUrl.host;
    headers.set('X-Forwarded-Host', publicHost);
    headers.set('X-Forwarded-Proto', 'https');
    headers.set('X-Betterway-Edge-Proxy', 'cloudflare-worker');
    if (env.CF_EDGE_SECRET) {
      headers.set('X-Betterway-Edge-Secret', env.CF_EDGE_SECRET);
    }

    const clientIp = request.headers.get('cf-connecting-ip');
    if (clientIp) {
      headers.set('X-Real-IP', clientIp);
    }

    const cacheable = request.method === 'GET' && isImmutableAsset(incomingUrl.pathname);

    const upstreamReq = new Request(upstreamUrl.toString(), {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });

    const upstreamRes = await fetch(upstreamReq, {
      cf: cacheable
        ? { cacheEverything: true, cacheTtl: 86_400 }
        : { cacheEverything: false, cacheTtl: 0 },
    } as RequestInit);

    const outHeaders = new Headers(upstreamRes.headers);
    outHeaders.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    outHeaders.set('X-Content-Type-Options', 'nosniff');
    outHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    outHeaders.set('X-Betterway-Edge', 'Cloudflare-DXB-to-AWS');

    if (!cacheable) {
      outHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: outHeaders,
    });
  },
};

export default worker;
