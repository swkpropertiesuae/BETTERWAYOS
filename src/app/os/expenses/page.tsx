'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { HomeExpensePettyCashHub, type ExpenseHubTab } from '@/components/office/HomeExpensePettyCashHub';

const VALID_TABS: ExpenseHubTab[] = ['my_sheet', 'all_staff', 'company_sheet', 'petty_cash', 'reports'];

function ExpensesDedicatedInner() {
  const sp = useSearchParams();
  const rawTab = sp.get('tab') as ExpenseHubTab | null;
  const initialTab = rawTab && VALID_TABS.includes(rawTab) ? rawTab : undefined;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 pb-10">
      <h1 className="sr-only">Expenses, Petty Cash &amp; All-Time Reports</h1>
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
