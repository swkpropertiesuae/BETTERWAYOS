'use client';

import React from 'react';
import { RegisterGroupPage } from '@/components/registers/RegisterGroupPage';
import { RegisterView } from '@/components/registers/RegisterView';
import { QuickCalc } from '@/components/workflow/QuickCalc';

function Today() {
  return (
    <div className="grid gap-8">
      <Block title="Sales team — today’s activity" hint="One note per advisor. Tap + / − as you go; targets come from the Sales targets tab.">
        <RegisterView id="sales_activity" compact />
      </Block>
      <Block title="Logins & pre-approvals — today" hint="Client, bank, loan, pre-approved amount, condition and what the bank still needs.">
        <RegisterView id="logins" compact />
      </Block>
      <Block title="Proposals of the day" hint="Add from the quick calculator or by hand.">
        <RegisterView id="proposals_today" compact />
      </Block>
    </div>
  );
}

function Block({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2">
      <div>
        <h2 className="m-0 text-[17px] font-extrabold tracking-[-0.02em] text-[var(--bw-ink)]">{title}</h2>
        <p className="m-0 text-[12.5px] text-[var(--bw-muted)]">{hint}</p>
      </div>
      {children}
    </section>
  );
}

export default function DailyDeskPage() {
  return (
    <RegisterGroupPage
      eyebrow="Daily desk"
      title="Today"
      subtitle="Sticky notes for the sales team and bank logins, proposals of the day, quick proposal & eligibility, next-day plan and daily report."
      groups={['Daily desk']}
      extraTabs={[
        { id: 'today', label: 'Today', render: () => <Today /> },
        { id: 'calculator', label: 'Quick proposal & eligibility', render: () => <QuickCalc /> },
      ]}
    />
  );
}
