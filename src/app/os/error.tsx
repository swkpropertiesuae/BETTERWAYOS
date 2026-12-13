'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw } from '@/components/ui/icons';

export default function OsWorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Betterway OS Error Boundary]', error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] shadow-lg overflow-hidden">
        <div className="bg-[var(--bw-soft)] text-[var(--bw-ink)] px-5 py-4 border-b border-[var(--bw-line)] flex items-center gap-3">
          <div className="size-9 rounded-xl bg-amber-500/20 border border-[#d7b158]/50 flex items-center justify-center text-[var(--bw-muted)]">
            <AlertTriangle size={18} />
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-muted)]">
              Betterway Mortgages OS · Recovery Guard
            </div>
            <h2 className="font-display text-base font-extrabold">This Workspace Module Encountered an Error</h2>
          </div>
        </div>
        <div className="p-5 space-y-4 text-xs text-[var(--bw-body)]">
          <p className="m-0 leading-relaxed">
            A temporary data sync or rendering exception occurred on this view. Your saved records remain completely safe.
            Click <strong>Reload Workspace</strong> below to retry immediately.
          </p>
          {error?.message && (
            <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3 font-mono-num text-[11px] text-[var(--bw-muted)] break-words">
              {error.message}
              {error.digest ? ` (Ref: ${error.digest})` : ''}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => reset()}
              className="bw-btn bw-btn-obsidian text-xs inline-flex items-center gap-1.5"
            >
              <RotateCcw size={13} /> Reload Workspace
            </button>
            <Link href="/os/dashboard" className="bw-btn bw-btn-outline text-xs">
              Return to Executive Dashboard
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
