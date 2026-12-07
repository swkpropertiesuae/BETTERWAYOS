import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

const cspDirectives = [
  "default-src 'self'",
  isDev ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  // SIP softphone endpoints listen on non-default ports (8089 / 5001); CSP host-sources without a port only match 443.
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co wss://*.betterwaymortgages.com wss://*.betterwaymortgages.com:* wss://*.betterwaymortgages.ae wss://*.betterwaymortgages.ae:* wss://betterway.3cx.ae:* https://betterwaymortgages.com https://*.betterwaymortgages.com https://betterwaymortgages.ae https://*.betterwaymortgages.ae",
  "media-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const nextConfig: NextConfig = {
  // Produces a lean self-contained `.next/standalone/server.js` bundle for AWS ECS / App Runner / EC2 Docker deployments.
  output: 'standalone',
  poweredByHeader: false,
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ['exceljs', 'qrcode'],
  experimental: {
    optimizePackageImports: ['@phosphor-icons/react'],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'Permissions-Policy', value: 'camera=(self), display-capture=(self), geolocation=(self), microphone=(self)' },
          { key: 'X-DNS-Prefetch-Control', value: 'off' },
          { key: 'Content-Security-Policy', value: cspDirectives },
        ],
      },
    ];
  },
};

export default nextConfig;
