'use client';

import React from 'react';
import { resolveLetterhead } from '@/lib/workspace/exporters';

/* Same letterhead, watermark and footer as exported Word / PDF documents, for the on-screen office documents. */

export function DocWatermark() {
  return (
    <img
      src="/brand/icon-mark.png"
      alt=""
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-1/2 w-[380px] max-w-[70%] -translate-x-1/2 -translate-y-1/2 select-none opacity-[0.06]"
    />
  );
}

export function DocLetterhead({ right }: { right?: React.ReactNode }) {
  const lh = resolveLetterhead({});
  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <img src="/brand/logo-horizontal-light.png" alt={lh.company} className="h-12 w-auto" />
        {right ?? (
          <div className="text-right text-[11px] leading-snug text-[#4a544e]">
            <b className="text-[12.5px] text-[#0d3520]">{lh.company}</b>
            <br />
            {lh.address}
            <br />
            {[lh.phone && `Tel ${lh.phone}`, lh.email, lh.web].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>
      <div className="mt-3 h-[3px] bg-[#0d3520]" />
      <div className="mt-[2px] h-px bg-[#b0842c]" />
    </div>
  );
}

export function DocFooter({ note }: { note?: string }) {
  const lh = resolveLetterhead({});
  return (
    <div className="relative mt-8 border-t border-[#b0842c] pt-2 text-[10px] leading-snug text-[#646d67]">
      {lh.company} · {lh.address}
      {lh.web ? ` · ${lh.web}` : ''}
      <br />
      {note ?? 'Confidential. Prepared for the named party only.'}
    </div>
  );
}
