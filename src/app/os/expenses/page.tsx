'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, BarChart3, Building2, Receipt, Wallet } from '@/components/ui/icons';
import { HomeExpensePettyCashHub, type ExpenseHubTab } from '@/components/office/HomeExpensePettyCashHub';

const VALID_TABS: ExpenseHubTab[] = ['my_sheet', 'all_staff', 'company_sheet', 'petty_cash', 'reports'];

function ExpensesDedicatedInner() {
  const sp = useSearchParams();
  const rawTab = sp.get('tab') as ExpenseHubTab | null;
  const initialTab = rawTab && VALID_TABS.includes(rawTab) ? rawTab : undefined;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/os"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 py-1.5 text-[11.5px] font-bold text-[var(--bw-ink)] no-underline hover:border-[var(--bw-primary)] transition"
          >
            <ArrowLeft size={13} /> Home
          </Link>
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--bw-primary-ink)]">
              Dedicated Finance Module
            </div>
            <h1 className="m-0 font-display text-[22px] font-bold tracking-[-0.025em] text-[var(--bw-ink)]">
              Expenses, Petty Cash &amp; All-Time Reports
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/os/expenses?tab=reports"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] px-3 py-1.5 text-[11.5px] font-bold text-[var(--bw-primary-ink)] no-underline hover:border-[var(--bw-primary)] transition"
          >
            <BarChart3 size={13} /> All-Time Data &amp; Reports
          </Link>
          <Link
            href="/os/expenses?tab=company_sheet"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-1.5 text-[11.5px] font-bold text-[var(--bw-ink)] no-underline hover:border-[var(--bw-primary)] transition"
          >
            <Building2 size={13} /> Company Sheet
          </Link>
          <Link
            href="/os/expenses?tab=petty_cash"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-1.5 text-[11.5px] font-bold text-[var(--bw-ink)] no-underline hover:border-[var(--bw-primary)] transition"
          >
            <Wallet size={13} /> Petty Cash
          </Link>
          <Link
            href="/os/expenses?tab=my_sheet"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-1.5 text-[11.5px] font-bold text-[var(--bw-ink)] no-underline hover:border-[var(--bw-primary)] transition"
          >
            <Receipt size={13} /> My Sheet
          </Link>
        </div>
      </div>

      <HomeExpensePettyCashHub mode="full" initialTab={initialTab} />
    </div>
  );
}

export default function DedicatedExpensesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[var(--bw-muted)]">Loading Expenses &amp; All-Time Reports…</div>}>
      <ExpensesDedicatedInner />
    </Suspense>
  );
}
