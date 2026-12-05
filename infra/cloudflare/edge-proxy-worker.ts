/**
 * Betterway Mortgages OS — Cloudflare Edge Worker Frontend Proxy → AWS / Cloud Backend
 *
 * Responsibilities:
 * 1. Serves Betterway OS from Cloudflare's Dubai (DXB) & global Edge PoPs.
 * 2. Caches immutable frontend static bundles (`/_next/static/*`, `/brand/*`, `/staff/*`, `/banks/*`, `/fonts/*`).
 * 3. Bypasses cache strictly for dynamic OS pages & API routes (`/api/*`, `/os*`, `/portal*`, `/login`).
 * 4. Injects `X-Betterway-Edge-Secret` so the AWS origin blocks direct non-Cloudflare traffic.
 * 5. Preserves `CF-Connecting-IP` & `X-Forwarded-Host` and rewrites upstream redirects back to the public edge origin.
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
    const originBase = (env.AWS_BACKEND_ORIGIN || '').trim().replace(/\/+$/, '');
    const publicHost = env.PUBLIC_HOSTNAME?.trim() || incomingUrl.host;

    if (incomingUrl.pathname === '/_edge/health') {
      let upstreamHost = 'unconfigured';
      try {
        if (originBase) upstreamHost = new URL(originBase).host;
      } catch {
        upstreamHost = 'invalid';
      }
      return new Response(
        JSON.stringify({
          ok: Boolean(originBase),
          service: 'betterway-os-edge',
          edge: 'cloudflare-workers',
          publicHost,
          upstreamHost,
          originLockConfigured: Boolean(env.CF_EDGE_SECRET),
          timestamp: new Date().toISOString(),
        }),
        {
          status: originBase ? 200 : 503,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Betterway-Edge': 'Cloudflare-DXB-to-AWS',
          },
        },
      );
    }

    if (!originBase) {
      return new Response(
        JSON.stringify({ error: 'Missing AWS_BACKEND_ORIGIN binding in Cloudflare Worker.' }),
        { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
      );
    }

    const originUrl = new URL(originBase);
    const upstreamUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, originUrl);
    const headers = new Headers(request.headers);

    // Let fetch set the upstream Host header for TLS SNI / AWS App Runner / Vercel routing,
    // while forwarding the public Cloudflare hostname via X-Forwarded-Host.
    headers.delete('host');
    headers.set('X-Forwarded-Host', incomingUrl.host);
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

    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(upstreamReq, {
        cf: cacheable
          ? { cacheEverything: true, cacheTtl: 86_400 }
          : { cacheEverything: false, cacheTtl: 0 },
      } as RequestInit);
    } catch (err) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'edge_upstream_fetch_failed',
          path: incomingUrl.pathname,
          upstreamHost: originUrl.host,
          message: err instanceof Error ? err.message : 'Unknown upstream error',
        }),
      );
      return new Response(
        JSON.stringify({ error: 'Upstream backend temporarily unreachable from Cloudflare Edge.' }),
        {
          status: 502,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Betterway-Edge': 'Cloudflare-DXB-to-AWS',
          },
        },
      );
    }

    const outHeaders = new Headers(upstreamRes.headers);
    outHeaders.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    outHeaders.set('X-Content-Type-Options', 'nosniff');
    outHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    outHeaders.set('X-Betterway-Edge', 'Cloudflare-DXB-to-AWS');

    // Rewrite upstream-origin redirects (e.g. App Runner or Vercel default domain) back to the Cloudflare edge host
    const location = outHeaders.get('location');
    if (location) {
      try {
        const locUrl = new URL(location, originUrl);
        if (locUrl.host === originUrl.host || locUrl.host.endsWith('.vercel.app') || locUrl.host.endsWith('.awsapprunner.com')) {
          outHeaders.set('location', `${incomingUrl.origin}${locUrl.pathname}${locUrl.search}${locUrl.hash}`);
        }
      } catch {
        /* keep relative Location as-is */
      }
    }

    if (!cacheable) {
      outHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }

    if (upstreamRes.status >= 500) {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'edge_upstream_5xx',
          status: upstreamRes.status,
          path: incomingUrl.pathname,
          upstreamHost: originUrl.host,
        }),
      );
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: outHeaders,
    });
  },
};

export default worker;
