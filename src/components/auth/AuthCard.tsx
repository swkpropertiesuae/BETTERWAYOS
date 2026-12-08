import React from 'react';
import Link from 'next/link';
import { BETTERWAY_SOVEREIGN_ASSETS } from '@/lib/domain/brand-baseline';

export const authInputCls =
  'w-full h-11 rounded-xl border border-[#dedad0] bg-white px-3.5 text-[14px] text-[#07382f] outline-none focus:border-[#0e6954] focus:ring-2 focus:ring-[#0e6954]/15';
export const authLabelCls = 'block text-[12px] font-semibold text-[#273449] mb-1.5';
export const authButtonCls =
  'flex h-11 w-full items-center justify-center rounded-xl text-[13.5px] font-bold text-white transition hover:brightness-105 disabled:opacity-60 cursor-pointer bg-[linear-gradient(135deg,#053529_0%,#0a5543_55%,#0e6954_100%)]';

/** Plain signed-out card used by the forgot-password and reset-password pages. */
export function AuthCard({ eyebrow, title, children }: { eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#fbfaf7] flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-[420px] space-y-6">
        <img src={BETTERWAY_SOVEREIGN_ASSETS.headerLight} alt="Betterway Mortgages" className="h-9 w-auto object-contain" />
        <div className="rounded-2xl border border-[#e7e3d9] bg-white p-6 sm:p-7 shadow-sm space-y-5">
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#8a6518]">{eyebrow}</div>
            <h1 className="m-0 font-display text-[26px] font-bold tracking-[-0.03em] text-[#07382f] leading-tight">{title}</h1>
          </div>
          {children}
        </div>
        <Link href="/login" className="block text-center text-[12.5px] font-semibold text-[#0e6954] hover:underline no-underline">
          ← Back to sign in
        </Link>
      </div>
    </main>
  );
}

export function AuthAlert({ kind, children }: { kind: 'error' | 'ok'; children: React.ReactNode }) {
  return kind === 'error' ? (
    <div role="alert" className="rounded-xl border border-[#f3c6c3] bg-[#fdf0ef] px-3.5 py-2.5 text-[12.5px] font-medium text-[#9b1f1c]">
      {children}
    </div>
  ) : (
    <div role="status" className="rounded-xl border border-[#bfe0d5] bg-[#edf7f4] px-3.5 py-2.5 text-[12.5px] font-medium text-[#0a4a3e]">
      {children}
    </div>
  );
}
