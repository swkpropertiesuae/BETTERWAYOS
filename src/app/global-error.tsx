'use client';

import { useEffect } from 'react';

/** Shown only when the whole app fails to load. Plain HTML and inline styles, because the app's own styles may be missing. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[Betterway OS] app failed to load', error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#f1efe9', fontFamily: 'system-ui, sans-serif', color: '#0b1320', padding: 24 }}>
        <div style={{ maxWidth: 420, width: '100%', background: '#fff', border: '1px solid #dedad0', borderRadius: 16, padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 20, margin: '0 0 12px' }}>Something went wrong</h1>
          <p style={{ fontSize: 15, lineHeight: 1.5, margin: '0 0 20px', color: '#273449' }}>
            The app could not load. Your saved records are safe. Please try again.
            {error?.digest ? ` (Reference: ${error.digest})` : ''}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{ minHeight: 44, padding: '0 20px', borderRadius: 999, border: 0, background: '#0e6954', color: '#fff', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
