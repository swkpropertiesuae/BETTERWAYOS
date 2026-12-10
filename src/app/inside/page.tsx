'use client';

import React, { Suspense } from 'react';
import { InsideStandaloneApp } from '@/components/inside/InsideStandaloneApp';

function InsideFallback() {
  return (
    <div className="h-[100dvh] w-full bg-[#070E1A] flex items-center justify-center p-6">
      <div className="max-w-sm w-full rounded-2xl bg-[#0F1929] border border-[#D7B158]/30 p-6 text-center space-y-4">
        <img
          src="/brand/betterway-logo-horizontal-dark-transparent.svg"
          alt="Betterway Mortgages LLC"
          className="h-9 mx-auto object-contain"
        />
        <div className="text-xs font-bold text-slate-300">Loading Betterway Inside…</div>
      </div>
    </div>
  );
}

export default function BetterwayInsideStandalonePage() {
  return (
    <Suspense fallback={<InsideFallback />}>
      <InsideStandaloneApp />
    </Suspense>
  );
}
