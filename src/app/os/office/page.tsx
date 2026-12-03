'use client';

/**
 * Office desk: sticky notes, alerts & alarms; custom UAE tax invoices; agent commissions with payment records;
 * and the Owner's warning register. Sub-tabs are opened from the sidebar through `?tab=`.
 */
import React, { Suspense } from 'react';
import { useUrlTab } from '@/lib/use-url-tab';
import { useOs } from '@/components/os/OsProvider';
import { PageHeader } from '@/components/os/UiKit';
import { useInstantApi } from '@/lib/client-cache';
import { useOffice } from '@/lib/office/client';
import { ADMIN_ROLES, type BoardPayload, type OfficeNote } from '@/lib/office/types';
import { InvoiceStudio } from '@/components/office/InvoiceStudio';
import { AgentCommissions } from '@/components/office/AgentCommissions';
import { WarningRegister } from '@/components/office/WarningRegister';
import { NoteComposer } from '@/components/office/NoteComposer';
import { StickyNote } from '@/components/office/HomeStickyBoard';
import { FormCustomiser } from '@/components/office/FormCustomiser';
import { Empty, Section } from '@/components/office/ui';

type Tab = 'notes' | 'invoices' | 'agents' | 'warnings';
const TABS: readonly Tab[] = ['notes', 'invoices', 'agents', 'warnings'];

const HEAD: Record<Tab, { title: string; accent: string; subtitle: string }> = {
  notes: { title: 'Sticky notes,', accent: 'alerts & alarms', subtitle: 'Pin notes on the home board, pop up alerts for the team, and set alarms that ring with sound.' },
  invoices: { title: 'Invoice', accent: 'maker', subtitle: 'UAE tax invoices with 5% VAT, TRN, IBAN, SWIFT and IFSC, the client’s account details, preview and print to PDF.' },
  agents: { title: 'Agent', accent: 'commissions', subtitle: 'Commission per deal, VAT, payment records and the balance owed to every agent.' },
  warnings: { title: 'Warning', accent: 'register', subtitle: 'Warnings issued by the Owner, with the full record and the employee’s acknowledgement.' },
};

function NotesTab() {
  const { user, canCustomise, toast } = useOs();
  const notes = useOffice<OfficeNote>('notes');
  const { data: board } = useInstantApi<BoardPayload>('/api/v1/office/board');
  const staff = (board?.departments ?? []).flatMap((d) => d.staff.map((s) => ({ id: s.id, name: s.name })));
  const open = notes.rows.filter((n) => !n.done);
  const done = notes.rows.filter((n) => n.done);
  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <div className="xl:col-span-2">
        <Section title="New note, alert or alarm" actions={<FormCustomiser form="note" builtIns={[{ key: 'body', label: 'Details' }, { key: 'color', label: 'Colour' }]} />}>
          <NoteComposer staff={staff} onSave={notes.save} />
        </Section>
      </div>
      <div className="grid gap-4 xl:col-span-3">
        {(['alarm', 'alert', 'note'] as const).map((k) => {
          const list = open.filter((n) => n.kind === k);
          return (
            <Section key={k} title={`${k === 'alarm' ? 'Alarms' : k === 'alert' ? 'Pop-up alerts' : 'Sticky notes'} (${list.length})`}>
              {list.length === 0 ? (
                <Empty>Nothing here.</Empty>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {list.map((n) => {
                    const canManage = n.createdBy === user?.id || canCustomise;
                    return (
                      <StickyNote
                        key={n.id}
                        n={n}
                        canEdit={canManage}
                        canDelete={canManage}
                        onEdit={async (updated) => {
                          await notes.save(updated);
                          toast('Sticky note updated');
                        }}
                        onDone={() => notes.act(n.id, 'done').catch((e: Error) => toast(e.message, 'err'))}
                        onDelete={() => notes.remove(n.id).catch((e: Error) => toast(e.message, 'err'))}
                      />
                    );
                  })}
                </div>
              )}
            </Section>
          );
        })}
        {done.length > 0 && (
          <Section title={`Done (${done.length})`}>
            <ul className="m-0 grid list-none gap-1 p-0 text-[12.5px] text-[var(--bw-muted)]">
              {done.slice(0, 30).map((n) => (
                <li key={n.id} className="flex items-center gap-2">
                  <span className="line-through">{n.title}</span>
                  <button type="button" className="ms-auto border-0 bg-transparent text-[12px] font-semibold text-[var(--bw-primary)]" onClick={() => notes.act(n.id, 'done').catch((e: Error) => toast(e.message, 'err'))}>
                    Reopen
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}

function OfficeDesk() {
  const { user } = useOs();
  const [tab] = useUrlTab<Tab>(TABS, 'notes');
  const admin = Boolean(user && ADMIN_ROLES.has(user.role));
  const h = HEAD[tab];
  return (
    <div className="mx-auto max-w-[1360px] space-y-5 pb-10">
      <PageHeader eyebrow="Office desk" title={h.title} accent={h.accent} subtitle={h.subtitle} />
      {tab === 'notes' && <NotesTab />}
      {tab === 'invoices' && (admin ? <InvoiceStudio /> : <Empty>Invoices are for the Owner and Office Admin.</Empty>)}
      {tab === 'agents' && <AgentCommissions />}
      {tab === 'warnings' && <WarningRegister />}
    </div>
  );
}

export default function OfficePage() {
  return (
    <Suspense fallback={null}>
      <OfficeDesk />
    </Suspense>
  );
}
