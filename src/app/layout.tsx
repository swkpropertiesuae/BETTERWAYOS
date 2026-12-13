import type { Metadata, Viewport } from 'next';
import './globals.css';
import { OsProvider } from '@/components/os/OsProvider';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  // One light theme everywhere, so the phone's status bar matches the app bar.
  themeColor: '#ffffff',
  colorScheme: 'light',
};

export const metadata: Metadata = {
  title: 'Betterway Mortgages OS v3 — Executive Operating System',
  description:
    'UAE Mortgage Brokerage Operating System for Betterway Mortgages LLC (Al Nasr Plaza, Oud Metha, Dubai) — 3-Bank Proposals, 12-Step Pipeline, Warda & Shabib Executive Workspace, Full Excel Backups & Native Mobile App.',
  applicationName: 'Betterway Mortgages OS',
  appleWebApp: {
    capable: true,
    // 'default' lets iOS draw its own light status bar, so the app bar is never under the clock.
    statusBarStyle: 'default',
    title: 'Betterway OS',
  },
  icons: {
    icon: [
      { url: '/brand/betterway-favicon.svg', type: 'image/svg+xml' },
      { url: '/brand/favicon-4k.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '1024x1024', type: 'image/png' }],
  },
  formatDetection: { telephone: false },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <OsProvider>{children}</OsProvider>
      </body>
    </html>
  );
}
