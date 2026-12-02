'use client';

import React, { useState } from 'react';
import { Plus, Trash2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { PageHeader } from '@/components/os/UiKit';
import { Btn, Field, Modal, inputCls } from '@/components/office/ui';
import { Tabs } from '@/components/workflow/Sortable';
import { useUrlTab } from '@/lib/use-url-tab';
import { createRegisterRemote, deleteRegisterRemote, useRegisterList } from '@/lib/registers/client';
import { REGISTER_GROUPS, uniqueId, type RegLayout, type RegisterSchema } from '@/lib/registers/types';
import { RegisterView } from './RegisterView';

export interface ExtraTab {
  id: string;
  label: string;
  render: () => React.ReactNode;
}

/**
 * A page made of registers: one tab per register in the given groups, plus any extra tabs.
 * Owner / managers can create new registers here; the Owner can delete custom ones or reset built-in ones.
 */
export function RegisterGroupPage({
  eyebrow,
  title,
  subtitle,
  groups,
  extraTabs = [],
  defaultGroup,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  groups: string[] | 'all';
  extraTabs?: ExtraTab[];
  defaultGroup?: string;
}) {
  const { user, toast } = useOs();
  const list = useRegisterList();
  const regs = list.registers.filter((r) => (groups === 'all' || groups.includes(r.group)) && (!r.hidden || list.canDesign));
  const ids = [...extraTabs.map((t) => t.id), ...regs.map((r) => r.id)];
  const [tab, setTab] = useUrlTab<string>(ids, ids[0] ?? '');
  const [creating, setCreating] = useState(false);
  const current = regs.find((r) => r.id === tab);
  const extra = extraTabs.find((t) => t.id === tab);

  async function removeCurrent() {
    if (!current) return;
    const msg = current.builtin ? `Reset “${current.title}” columns to the default? Rows stay.` : `Delete “${current.title}” and all its rows? This cannot be undone.`;
    if (!window.confirm(msg)) return;
    try {
      await deleteRegisterRemote(current.id, list.sync === 'server');
      await list.reload();
      toast(current.builtin ? 'Columns reset' : 'Register deleted');
      if (!current.builtin) setTab(ids[0] ?? '');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not delete', 'err');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        subtitle={subtitle}
        actions={
          list.canDesign ? (
            <>
              {current && user?.role === 'OWNER' && (
                <Btn small tone="danger" onClick={removeCurrent}>
                  <Trash2 size={13} /> {current.builtin ? 'Reset columns' : 'Delete register'}
                </Btn>
              )}
              <Btn small onClick={() => setCreating(true)}>
                <Plus size={13} /> New register / form
              </Btn>
            </>
          ) : null
        }
      />
      {ids.length > 1 && (
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[...extraTabs.map((t) => ({ id: t.id, label: t.label })), ...regs.map((r) => ({ id: r.id, label: r.hidden ? `${r.title} (hidden)` : r.title }))]}
        />
      )}
      {extra ? extra.render() : current ? <RegisterView key={current.id} id={current.id} /> : list.sync === 'loading' ? <p className="text-[13px] text-[var(--bw-muted)]">Loading…</p> : null}

      {creating && (
        <NewRegister
          defaultGroup={defaultGroup ?? (groups === 'all' ? 'Custom' : groups[0]!)}
          taken={list.registers.map((r) => r.id)}
          onClose={() => setCreating(false)}
          onCreate={async (s) => {
            try {
              await createRegisterRemote(s, list.sync === 'server');
              await list.reload();
              setCreating(false);
              setTab(s.id);
              toast('Register created — add columns under “Columns & form”');
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Could not create', 'err');
            }
          }}
        />
      )}
    </div>
  );
}

function NewRegister({ defaultGroup, taken, onClose, onCreate }: { defaultGroup: string; taken: string[]; onClose: () => void; onCreate: (s: RegisterSchema) => void }) {
  const [title, setTitle] = useState('');
  const [group, setGroup] = useState(defaultGroup);
  const [layout, setLayout] = useState<RegLayout>('table');
  const [cols, setCols] = useState('Date, Advisor, Client, Notes');
  return (
    <Modal title="New register / form" onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const labels = cols.split(',').map((x) => x.trim()).filter(Boolean);
          const used: string[] = [];
          const columns = labels.map((label) => {
            const id = uniqueId(label, used);
            used.push(id);
            return { id, label, type: /date/i.test(label) ? ('date' as const) : /amount|aed|value|price/i.test(label) ? ('aed' as const) : /notes?|comment/i.test(label) ? ('textarea' as const) : ('text' as const), options: [] };
          });
          onCreate({
            id: uniqueId(title, taken),
            title: title.trim(),
            group,
            description: '',
            layout,
            columns,
            dateColumn: columns.find((x) => x.type === 'date')?.id,
          });
        }}
      >
        <Field label="Name">
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus placeholder="e.g. Developer NOC tracker" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Section">
            <select className={inputCls} value={group} onChange={(e) => setGroup(e.target.value)}>
              {REGISTER_GROUPS.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </Field>
          <Field label="Show as">
            <select className={inputCls} value={layout} onChange={(e) => setLayout(e.target.value as RegLayout)}>
              <option value="table">Table</option>
              <option value="sticky">Sticky notes</option>
              <option value="matrix">Matrix</option>
            </select>
          </Field>
        </div>
        <Field label="Columns (comma separated — change types later)">
          <input className={inputCls} value={cols} onChange={(e) => setCols(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn tone="primary" type="submit" disabled={!title.trim()}>
            Create
          </Btn>
        </div>
      </form>
    </Modal>
  );
}
