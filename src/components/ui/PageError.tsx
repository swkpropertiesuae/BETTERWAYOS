'use client';

import { useEffect } from 'react';

/** A plain, friendly error card for a page that failed to show. */
export function PageError({ error, reset, where }: { error: Error & { digest?: string }; reset: () => void; where: string }) {
  useEffect(() => {
    console.error(`[Betterway] ${where} failed`, error);
  }, [error, where]);
  return (
    <div role="alert" className="min-h-[60dvh] grid place-items-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-6 text-center shadow-sm">
        <h2 className="m-0 mb-3 font-display text-xl font-bold text-[var(--bw-ink)]">This page didn&apos;t load</h2>
        <p className="m-0 text-[15px] leading-relaxed text-[var(--bw-body)]">
          Your saved records are safe. Please try again.
          {error?.digest ? ` (Reference: ${error.digest})` : ''}
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full border-0 bg-[var(--bw-primary)] px-5 text-[15px] font-bold text-white cursor-pointer"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
