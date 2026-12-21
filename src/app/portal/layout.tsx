import type { Metadata } from 'next';

const PORTAL_TITLE = 'Betterway Mortgages — Private Client Portal';
const PORTAL_DESC =
  'Secure single-case UAE mortgage portal — upload documents once, track pre-approval & valuation milestones live, and message your adviser directly.';

export const metadata: Metadata = {
  title: PORTAL_TITLE,
  description: PORTAL_DESC,
  robots: { index: false, follow: false },
  openGraph: {
    type: 'website',
    siteName: 'Betterway Mortgages',
    locale: 'en_AE',
    url: '/portal',
    title: PORTAL_TITLE,
    description: PORTAL_DESC,
    images: [
      {
        url: '/brand/og-client-portal.jpg?v=20261221',
        width: 1200,
        height: 630,
        type: 'image/jpeg',
        alt: 'Betterway Mortgages — Private Client Portal · Single-Case Privacy',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: PORTAL_TITLE,
    description: PORTAL_DESC,
    images: ['/brand/og-client-portal.jpg?v=20261221'],
  },
};

export default function ClientPortalLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
