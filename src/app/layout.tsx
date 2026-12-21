import type { Metadata, Viewport } from 'next';
import './globals.css';
import { OsProvider } from '@/components/os/OsProvider';
import { PwaBootstrap } from '@/components/os/PwaBootstrap';
import { DialogBehavior } from '@/components/os/DialogBehavior';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

const APP_ORIGIN = (process.env.NEXT_PUBLIC_APP_URL || 'https://os.betterwaymortgages.ae').trim().replace(/\/+$/, '');

export const metadata: Metadata = {
  metadataBase: new URL(APP_ORIGIN),
  title: 'Betterway Mortgages OS — Executive Operating System',
  description:
    'Betterway Mortgage Broker L.L.C (Dubai DET 1193921) — private client portal, BetterHub partner portal, and UAE mortgage advisory workspace.',
  applicationName: 'Betterway Mortgages OS',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Betterway OS',
  },
  icons: {
    icon: [
      { url: '/brand/betterway-favicon.svg', type: 'image/svg+xml' },
      { url: '/brand/favicon-4k.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    siteName: 'Betterway Mortgages',
    locale: 'en_AE',
    url: '/',
    title: 'Betterway Mortgages · Business Workspace',
    description:
      'Betterway Mortgage Broker L.L.C (Dubai DET 1193921) — private client portal, BetterHub partner portal, and UAE mortgage advisory workspace.',
    images: [
      {
        url: '/brand/og-betterway-os.jpg?v=20261221',
        width: 1200,
        height: 630,
        type: 'image/jpeg',
        alt: 'Betterway Mortgages — Structured UAE Mortgage Advisory, Start to Keys',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Betterway Mortgages · Business Workspace',
    description:
      'Betterway Mortgage Broker L.L.C (Dubai DET 1193921) — private client portal, BetterHub partner portal, and UAE mortgage advisory workspace.',
    images: ['/brand/og-betterway-os.jpg?v=20261221'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <OsProvider>{children}</OsProvider>
        <PwaBootstrap />
        <DialogBehavior />
      </body>
    </html>
  );
}
