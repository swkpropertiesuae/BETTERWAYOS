'use client';

import React, { useMemo, useState } from 'react';
import { Copy, Download, Edit3, Eye, EyeOff, KanbanSquare, LayoutGrid, Plus, Printer, Search, Settings2, Trash2 } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { Btn, Field, Modal, inputCls } from '@/components/office/ui';
import { DeviceBanner, IconBtn, InlineText, SortableList } from '@/components/workflow/Sortable';
import { useRegister } from '@/lib/registers/client';
import { AttachmentChips, AttachmentPicker } from '@/components/os/AttachmentPicker';
import { filesToLocalAttachments, uploadFilesToScope, type AttachmentItem } from '@/lib/workspace/attachments-types';
import {
  COL_TYPE_LABEL,
  asNumber,
  cellValue,
  columnTotal,
  dateAlert,
  formatCell,
  newRow,
  toCsv,
  uniqueId,
  parseFiles,
  type CellFile,
  type CellValue,
  type ColType,
  type RegColumn,
  type RegRow,
  type RegisterSchema,
} from '@/lib/registers/types';

const NOTE_COLORS = ['#fff6c7', '#dff5e9', '#e2efff', '#fde4e4', '#efe5ff', '#ffe9d1'];

/** One register, rendered as a table, sticky notes or a bank matrix. Everything about it is editable. */
export function RegisterView({ id, compact = false }: { id: string; compact?: boolean }) {
  const { user, toast } = useOs();
  const reg = useRegister(id);
  const [q, setQ] = useState('');
  const [todayOnly, setTodayOnly] = useState(true);
  const [mode, setMode] = useState<'auto' | 'table'>('auto');
  const [editRow, setEditRow] = useState<RegRow | null>(null);
  const [design, setDesign] = useState(false);
  const targets = useRegister(reg.schema?.targetRegisterId ?? '');

  const schema = reg.schema;
  const visible = useMemo(() => (schema ? schema.columns.filter((x) => !x.hidden) : []), [schema]);
  const today = new Date().toISOString().slice(0, 10);
  const rows = useMemo(() => {
    if (!schema) return [];
    const term = q.trim().toLowerCase();
    return reg.rows.filter((r) => {
      if (schema.dateColumn && todayOnly && schema.layout === 'sticky' && String(r.cells[schema.dateColumn] ?? '') !== today) return false;
      if (!term) return true;
      return schema.columns.some((col) => String(cellValue(col, r, schema.columns) ?? '').toLowerCase().includes(term));
    });
  }, [reg.rows, schema, q, todayOnly, today]);

  if (reg.error) return <p className="text-[13px] text-[var(--bw-muted)]">{reg.error}</p>;
  if (!schema) return <p className="text-[13px] text-[var(--bw-muted)]">{reg.sync === 'loading' ? 'Loading…' : 'Register not found.'}</p>;

  const readOnlyRows = schema.layout === 'matrix' && !reg.canDesign;
  const layout = mode === 'table' ? 'table' : schema.layout;

  async function save(row: RegRow) {
    try {
      await reg.saveRow({ ...row, updatedAt: new Date().toISOString() });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save', 'err');
    }
  }
  async function remove(row: RegRow) {
    if (!window.confirm('Delete this row?')) return;
    try {
      await reg.deleteRow(row.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not delete', 'err');
    }
  }
  function addRow() {
    const nextNo: Record<string, CellValue> = schema!.columns.some((c) => c.id === 'no') ? { no: reg.rows.reduce((m, r) => Math.max(m, asNumber(r.cells.no)), 0) + 1 } : {};
    setEditRow(newRow(schema!, user?.name ?? '', new Date(), nextNo));
  }
  function exportCsv() {
    const blob = new Blob([toCsv(schema!, rows)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${schema!.id}-${today}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <section className="grid gap-3">
      {!compact && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="m-0 text-[18px] font-extrabold tracking-[-0.02em] text-[var(--bw-ink)]">{schema.title}</h2>
            {schema.description && <p className="m-0 mt-1 text-[12.5px] text-[var(--bw-muted)]">{schema.description}</p>}
          </div>
        </div>
      )}
      {reg.sync === 'device' && !compact && <DeviceBanner />}

      <div className="flex flex-wrap items-center gap-2 no-print">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-[var(--bw-muted)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={schema.layout === 'matrix' ? 'Search parameters or banks…' : 'Search…'} className={`${inputCls} !h-9 !pl-8`} />
        </div>
        {schema.layout === 'sticky' && schema.dateColumn && (
          <label className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--bw-ink)]">
            <input type="checkbox" checked={todayOnly} onChange={(e) => setTodayOnly(e.target.checked)} /> Today only
          </label>
        )}
        {schema.layout !== 'table' && (
          <div className="flex rounded-[7px] border border-[var(--bw-glass-rim)] p-0.5">
            <ModeBtn on={mode === 'auto'} onClick={() => setMode('auto')} label={schema.layout === 'sticky' ? 'Notes' : 'Matrix'}>
              <KanbanSquare size={13} />
            </ModeBtn>
            <ModeBtn on={mode === 'table'} onClick={() => setMode('table')} label="Table">
              <LayoutGrid size={13} />
            </ModeBtn>
          </div>
        )}
        <div className="ml-auto flex flex-wrap gap-1.5">
          <Btn small onClick={exportCsv} title="Download as CSV (opens in Excel)">
            <Download size={13} /> CSV
          </Btn>
          <Btn small onClick={() => window.print()}>
            <Printer size={13} /> Print
          </Btn>
          {reg.canDesign && (
            <Btn small onClick={() => setDesign(true)} title="Add, rename, hide, reorder or delete columns and dropdown options">
              <Settings2 size={13} /> Columns & form
            </Btn>
          )}
          {!readOnlyRows && (
            <Btn small tone="primary" onClick={addRow}>
              <Plus size={13} /> {schema.layout === 'matrix' ? 'Add parameter' : schema.layout === 'sticky' ? 'Add note' : 'Add row'}
            </Btn>
          )}
        </div>
      </div>

      {layout === 'sticky' ? (
        <StickyBoard schema={schema} rows={rows} targets={targets.schema ? targets.rows : []} onSave={save} onEdit={setEditRow} onDelete={remove} />
      ) : layout === 'matrix' ? (
        <Matrix schema={schema} rows={rows} q={q} onEdit={readOnlyRows ? undefined : setEditRow} />
      ) : (
        <Table schema={schema} columns={visible} rows={rows} readOnly={readOnlyRows} onSave={save} onEdit={setEditRow} onDelete={remove} onDuplicate={(r) => save({ ...newRow(schema, user?.name ?? ''), cells: { ...r.cells } })} />
      )}

      {editRow && (
        <RowForm
          schema={schema}
          row={editRow}
          onClose={() => setEditRow(null)}
          onSave={async (r) => {
            await save(r);
            setEditRow(null);
          }}
        />
      )}
      {design && (
        <ColumnManager
          schema={schema}
          onClose={() => setDesign(false)}
          onSave={async (s) => {
            try {
              await reg.saveSchema(s);
              toast('Columns saved');
              setDesign(false);
            } catch (e) {
              toast(e instanceof Error ? e.message : 'Could not save', 'err');
            }
          }}
        />
      )}
    </section>
  );
}

function ModeBtn({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-[7px] border-0 px-2.5 text-[11.5px] font-bold ${on ? 'bg-[var(--bw-primary)] text-white' : 'bg-transparent text-[var(--bw-muted)]'}`}>
      {children} {label}
    </button>
  );
}

// ---------------------------------------------------------------------------------------------

/** Input for one cell, by column type. */
export function CellInput({ col, value, onChange, autoFocus, className = '' }: { col: RegColumn; value: CellValue; onChange: (v: CellValue) => void; autoFocus?: boolean; className?: string }) {
  const v = value ?? '';
  const cls = `${inputCls} ${className}`;
  switch (col.type) {
    case 'select':
      return (
        <select value={String(v)} onChange={(e) => onChange(e.target.value)} className={cls} autoFocus={autoFocus}>
          <option value="">—</option>
          {col.options.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
          {v && !col.options.includes(String(v)) ? <option value={String(v)}>{String(v)}</option> : null}
        </select>
      );
    case 'checkbox':
      return <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} className="size-4" autoFocus={autoFocus} />;
    case 'textarea':
      return <textarea value={String(v)} onChange={(e) => onChange(e.target.value)} rows={col.wide ? 5 : 3} className={`${cls} h-auto py-2`} autoFocus={autoFocus} />;
    case 'number':
    case 'aed':
    case 'percent':
      return <input type="number" step="any" value={v === '' ? '' : String(v)} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} className={cls} autoFocus={autoFocus} />;
    case 'date':
      return <input type="date" value={String(v).slice(0, 10)} onChange={(e) => onChange(e.target.value)} className={cls} autoFocus={autoFocus} />;
    case 'formula':
      return <span className="text-[12.5px] font-bold text-[var(--bw-ink)]">auto</span>;
    case 'files':
      return <span className="text-[12px] text-[var(--bw-muted)]">Open the row form to add files</span>;
    default:
      return <input type={col.type === 'email' ? 'email' : col.type === 'phone' ? 'tel' : 'text'} value={String(v)} onChange={(e) => onChange(e.target.value)} className={cls} autoFocus={autoFocus} />;
  }
}

function Table({
  schema,
  columns,
  rows,
  readOnly,
  onSave,
  onEdit,
  onDelete,
  onDuplicate,
}: {
  schema: RegisterSchema;
  columns: RegColumn[];
  rows: RegRow[];
  readOnly: boolean;
  onSave: (r: RegRow) => void;
  onEdit: (r: RegRow) => void;
  onDelete: (r: RegRow) => void;
  onDuplicate: (r: RegRow) => void;
}) {
  const [editing, setEditing] = useState<{ row: string; col: string } | null>(null);
  const [draft, setDraft] = useState<CellValue>(null);
  const hasTotals = columns.some((x) => x.total);
  if (!rows.length) return <p className="rounded-[10px] border border-dashed border-[var(--bw-glass-rim)] px-4 py-8 text-center text-[13px] text-[var(--bw-muted)]">Nothing here yet.</p>;

  function commit(r: RegRow, col: RegColumn) {
    if (draft !== (r.cells[col.id] ?? null)) onSave({ ...r, cells: { ...r.cells, [col.id]: draft } });
    setEditing(null);
  }

  return (
    <div className="bw-card overflow-auto p-0" style={{ maxHeight: '72vh' }}>
      <table className="w-full border-collapse text-[12.5px]">
        <thead className="sticky top-0 z-10 bg-[var(--bw-card)]">
          <tr className="text-left text-[10.5px] uppercase tracking-wide text-[var(--bw-muted)]">
            {columns.map((col) => (
              <th key={col.id} className={`whitespace-nowrap border-b border-[var(--bw-glass-rim)] px-3 py-2.5 ${['number', 'aed', 'percent', 'formula'].includes(col.type) ? 'text-right' : ''}`}>
                {col.label}
              </th>
            ))}
            {!readOnly && <th className="border-b border-[var(--bw-glass-rim)] px-2 no-print" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="group border-b border-[var(--bw-glass-rim)] hover:bg-[var(--bw-soft)]" style={r.color ? { background: r.color } : undefined}>
              {columns.map((col) => {
                const isEditing = editing?.row === r.id && editing.col === col.id;
                const v = cellValue(col, r, schema.columns);
                const right = ['number', 'aed', 'percent', 'formula'].includes(col.type);
                const alert = dateAlert(col, v);
                return (
                  <td
                    key={col.id}
                    onClick={() => {
                      if (readOnly || col.type === 'formula' || isEditing) return;
                      if (col.type === 'checkbox') return onSave({ ...r, cells: { ...r.cells, [col.id]: !r.cells[col.id] } });
                      if (col.type === 'files') return onEdit(r);
                      setDraft(r.cells[col.id] ?? null);
                      setEditing({ row: r.id, col: col.id });
                    }}
                    className={`px-3 py-2 align-top ${right ? 'text-right tabular-nums' : ''} ${col.type === 'formula' ? 'font-bold' : ''} ${alert === 'overdue' ? 'bg-[var(--bw-danger-tint)] font-bold text-[var(--bw-danger)]' : alert === 'soon' ? 'bg-[var(--bw-warning-tint)] font-bold text-[var(--bw-warning)]' : ''} ${readOnly ? '' : 'cursor-text'} ${col.wide || col.type === 'textarea' ? 'min-w-[220px] max-w-[360px] whitespace-pre-wrap' : 'whitespace-nowrap'}`}
                  >
                    {isEditing ? (
                      <div onBlur={() => commit(r, col)} onKeyDown={(e) => (e.key === 'Enter' && col.type !== 'textarea' ? commit(r, col) : e.key === 'Escape' ? setEditing(null) : null)}>
                        <CellInput col={col} value={draft} onChange={setDraft} autoFocus className="!h-8 min-w-[120px]" />
                      </div>
                    ) : (
                      formatCell(col, v) || <span className="text-[var(--bw-line-strong)]">—</span>
                    )}
                  </td>
                );
              })}
              {!readOnly && (
                <td className="whitespace-nowrap px-1 py-1 no-print">
                  <span className="flex opacity-40 transition group-hover:opacity-100">
                    <IconBtn label="Open form" onClick={() => onEdit(r)}>
                      <Edit3 size={13} />
                    </IconBtn>
                    <IconBtn label="Duplicate" onClick={() => onDuplicate(r)}>
                      <Copy size={13} />
                    </IconBtn>
                    <IconBtn label="Delete" danger onClick={() => onDelete(r)}>
                      <Trash2 size={13} />
                    </IconBtn>
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
        {hasTotals && (
          <tfoot className="sticky bottom-0 bg-[var(--bw-card)]">
            <tr className="font-extrabold text-[var(--bw-ink)]">
              {columns.map((col, i) => (
                <td key={col.id} className={`border-t-2 border-[var(--bw-glass-rim)] px-3 py-2 ${col.total ? 'text-right tabular-nums' : ''}`}>
                  {col.total ? columnTotal(col, rows, schema.columns).toLocaleString('en-US') : i === 0 ? `Total (${rows.length})` : ''}
                </td>
              ))}
              {!readOnly && <td className="border-t-2 border-[var(--bw-glass-rim)] no-print" />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function StickyBoard({
  schema,
  rows,
  targets,
  onSave,
  onEdit,
  onDelete,
}: {
  schema: RegisterSchema;
  rows: RegRow[];
  targets: RegRow[];
  onSave: (r: RegRow) => void;
  onEdit: (r: RegRow) => void;
  onDelete: (r: RegRow) => void;
}) {
  const cols = schema.columns.filter((x) => !x.hidden);
  const counters = cols.filter((x) => x.type === 'number' && x.id !== 'no');
  const others = cols.filter((x) => !counters.includes(x) && x.id !== schema.dateColumn);
  if (!rows.length) return <p className="rounded-[10px] border border-dashed border-[var(--bw-glass-rim)] px-4 py-8 text-center text-[13px] text-[var(--bw-muted)]">No notes for this view yet. Press “Add note”.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((r, i) => {
        const bg = r.color || NOTE_COLORS[i % NOTE_COLORS.length];
        const target = targets.find((t) => String(t.cells.advisor ?? '').trim().toLowerCase() === String(r.cells.advisor ?? '').trim().toLowerCase());
        const title = String(r.cells.client ?? r.cells.advisor ?? r.cells.name ?? '') || 'Note';
        return (
          <article key={r.id} className="relative flex flex-col gap-2 rounded-[10px] p-4 text-[#2a2a1f] shadow-[0_10px_24px_-14px_rgba(40,40,20,0.45)]" style={{ background: bg }}>
            <header className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[14px] font-extrabold">{title}</div>
                <div className="text-[11px] opacity-70">
                  {[r.cells.no ? `#${r.cells.no}` : '', schema.dateColumn ? formatCell({ id: 'd', label: '', type: 'date', options: [] }, r.cells[schema.dateColumn] ?? '') : ''].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-0.5 no-print">
                {NOTE_COLORS.map((c) => (
                  <button key={c} type="button" aria-label="Note colour" onClick={() => onSave({ ...r, color: c })} className="size-3.5 cursor-pointer rounded-full border border-black/15" style={{ background: c }} />
                ))}
                <IconBtn label="Edit" onClick={() => onEdit(r)}>
                  <Edit3 size={13} />
                </IconBtn>
                <IconBtn label="Delete" danger onClick={() => onDelete(r)}>
                  <Trash2 size={13} />
                </IconBtn>
              </div>
            </header>
            {counters.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {counters.map((col) => {
                  const n = asNumber(r.cells[col.id]);
                  const goal = target ? asNumber(target.cells[col.id]) : 0;
                  return (
                    <div key={col.id} className="rounded-[8px] bg-white/55 px-2 py-1.5">
                      <div className="truncate text-[10px] font-bold uppercase tracking-wide opacity-70">{col.label}</div>
                      <div className="flex items-center justify-between gap-1">
                        <button type="button" aria-label={`Less ${col.label}`} onClick={() => onSave({ ...r, cells: { ...r.cells, [col.id]: Math.max(0, n - 1) } })} className="size-6 cursor-pointer rounded-full border-0 bg-black/10 text-[14px] font-bold no-print">
                          −
                        </button>
                        <span className="text-[16px] font-extrabold tabular-nums">
                          {n}
                          {goal > 0 && <span className="text-[11px] font-bold opacity-60">/{goal}</span>}
                        </span>
                        <button type="button" aria-label={`More ${col.label}`} onClick={() => onSave({ ...r, cells: { ...r.cells, [col.id]: n + 1 } })} className="size-6 cursor-pointer rounded-full border-0 bg-black/10 text-[14px] font-bold no-print">
                          +
                        </button>
                      </div>
                      {goal > 0 && (
                        <div className="mt-1 h-1 overflow-hidden rounded-full bg-black/10">
                          <div className="h-full rounded-[7px] bg-[#1b9474]" style={{ width: `${Math.min(100, (n / goal) * 100)}%` }} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <dl className="m-0 grid gap-1 text-[12px]">
              {others
                .filter((col) => col.id !== 'client' && col.id !== 'no' && !(col.id === 'advisor' && !r.cells.client))
                .map((col) => {
                  const v = formatCell(col, cellValue(col, r, schema.columns));
                  if (!v) return null;
                  return (
                    <div key={col.id} className="flex gap-2">
                      <dt className="shrink-0 font-bold opacity-70">{col.label}:</dt>
                      <dd className="m-0 min-w-0 whitespace-pre-wrap break-words">{v}</dd>
                    </div>
                  );
                })}
            </dl>
          </article>
        );
      })}
    </div>
  );
}

function Matrix({ schema, rows, q, onEdit }: { schema: RegisterSchema; rows: RegRow[]; q: string; onEdit?: (r: RegRow) => void }) {
  const bankCols = schema.columns.filter((x) => !x.hidden && x.id !== 'parameter' && x.id !== 'description');
  const descCol = schema.columns.find((x) => x.id === 'description' && !x.hidden);
  const [picked, setPicked] = useState<string[]>([]);
  const term = q.trim().toLowerCase();
  const bankMatch = term ? bankCols.filter((b) => b.label.toLowerCase().includes(term)) : [];
  const shownBanks = picked.length ? bankCols.filter((b) => picked.includes(b.id)) : bankMatch.length ? bankMatch : bankCols;
  const shownRows = term && !bankMatch.length ? rows.filter((r) => JSON.stringify(r.cells).toLowerCase().includes(term)) : rows;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-1 no-print">
        <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-[var(--bw-muted)]">Compare</span>
        {bankCols.map((b) => {
          const on = picked.includes(b.id);
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setPicked((p) => (on ? p.filter((x) => x !== b.id) : [...p, b.id]))}
              className={`h-7 cursor-pointer rounded-[7px] border px-2.5 text-[11.5px] font-bold ${on ? 'border-[var(--bw-primary)] bg-[var(--bw-primary)] text-white' : 'border-[var(--bw-glass-rim)] bg-[var(--bw-card)] text-[var(--bw-ink)]'}`}
            >
              {b.label}
            </button>
          );
        })}
        {picked.length > 0 && (
          <button type="button" onClick={() => setPicked([])} className="cursor-pointer border-0 bg-transparent text-[11.5px] font-bold text-[var(--bw-primary)]">
            Show all
          </button>
        )}
      </div>
      <div className="bw-card overflow-auto p-0" style={{ maxHeight: '75vh' }}>
        <table className="border-collapse text-[12px]">
          <thead className="sticky top-0 z-20 bg-[var(--bw-card)]">
            <tr>
              <th className="sticky left-0 z-30 min-w-[180px] border-b border-r border-[var(--bw-glass-rim)] bg-[var(--bw-card)] px-3 py-2.5 text-left text-[11px] uppercase tracking-wide text-[var(--bw-muted)]">Parameter</th>
              {descCol && <th className="min-w-[200px] border-b border-[var(--bw-glass-rim)] px-3 py-2.5 text-left text-[11px] uppercase tracking-wide text-[var(--bw-muted)]">Description</th>}
              {shownBanks.map((b) => (
                <th key={b.id} className="min-w-[240px] border-b border-[var(--bw-glass-rim)] px-3 py-2.5 text-left text-[12.5px] font-extrabold text-[var(--bw-ink)]">
                  {b.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shownRows.map((r) => {
              const isSection = shownBanks.every((b) => !r.cells[b.id]) && !r.cells.description;
              return (
                <tr key={r.id} onClick={() => onEdit?.(r)} className={`${onEdit ? 'cursor-pointer' : ''} ${isSection ? 'bg-[var(--bw-primary-tint)]/60' : 'hover:bg-[var(--bw-soft)]'}`}>
                  <th className={`sticky left-0 z-10 border-b border-r border-[var(--bw-glass-rim)] px-3 py-2 text-left align-top ${isSection ? 'bg-[var(--bw-primary-tint)] text-[12.5px] font-extrabold text-[var(--bw-primary-ink)]' : 'bg-[var(--bw-card)] font-bold text-[var(--bw-ink)]'}`}>
                    {String(r.cells.parameter ?? '')}
                  </th>
                  {descCol && <td className="border-b border-[var(--bw-glass-rim)] px-3 py-2 align-top whitespace-pre-wrap text-[var(--bw-muted)]">{String(r.cells.description ?? '')}</td>}
                  {shownBanks.map((b) => (
                    <td key={b.id} className="max-w-[340px] border-b border-[var(--bw-glass-rim)] px-3 py-2 align-top whitespace-pre-wrap text-[var(--bw-body)]">
                      {String(r.cells[b.id] ?? '')}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="m-0 text-[11.5px] text-[var(--bw-muted)]">Click a row to edit it. Banks are columns: add, rename or hide them under “Columns & form”.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

/** Upload any file format to a register row (stored through /api/v1/attachments). */
function FilesField({ scope, entityId, value, onChange }: { scope: string; entityId: string; value: CellValue; onChange: (v: CellValue) => void }) {
  const { toast } = useOs();
  const [pending, setPending] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const files = parseFiles(value);
  async function upload() {
    if (!pending.length) return;
    setBusy(true);
    try {
      let added: CellFile[];
      try {
        added = (await uploadFilesToScope(pending, scope, entityId)) as CellFile[];
      } catch {
        added = (await filesToLocalAttachments(pending, scope, entityId)) as CellFile[];
        toast('Saved on this device only (upload server not reachable)', 'info');
      }
      onChange(JSON.stringify([...files, ...added]));
      setPending([]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2">
      <AttachmentChips attachments={files as AttachmentItem[]} onRemove={(fid) => onChange(JSON.stringify(files.filter((f) => f.id !== fid)))} />
      <AttachmentPicker files={pending} onChange={setPending} compact label="Choose files (PDF, images, Excel, Word…)" />
      {pending.length > 0 && (
        <Btn small tone="primary" onClick={upload} disabled={busy}>
          {busy ? 'Uploading…' : `Upload ${pending.length} file${pending.length > 1 ? 's' : ''}`}
        </Btn>
      )}
    </div>
  );
}

function RowForm({ schema, row, onClose, onSave }: { schema: RegisterSchema; row: RegRow; onClose: () => void; onSave: (r: RegRow) => Promise<void> }) {
  const [cells, setCells] = useState(row.cells);
  const cols = schema.columns.filter((x) => !x.hidden);
  return (
    <Modal title={schema.layout === 'matrix' ? String(cells.parameter || 'Parameter') : schema.title} onClose={onClose} wide={cols.length > 8}>
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void onSave({ ...row, cells });
        }}
      >
        <div className={`grid gap-3 ${cols.length > 8 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'}`}>
          {cols.map((col) => (
            <Field key={col.id} label={col.label} className={col.type === 'textarea' || col.wide ? 'sm:col-span-2 lg:col-span-3' : ''}>
              {col.type === 'files' ? (
                <FilesField scope={`reg-${schema.id}`} entityId={row.id} value={cells[col.id] ?? null} onChange={(v) => setCells((c) => ({ ...c, [col.id]: v }))} />
              ) : col.type === 'formula' ? (
                <span className="text-[13px] font-bold text-[var(--bw-ink)]">{formatCell(col, cellValue(col, { ...row, cells }, schema.columns)) || '—'}</span>
              ) : col.type === 'checkbox' ? (
                <CellInput col={col} value={cells[col.id] ?? null} onChange={(v) => setCells((c) => ({ ...c, [col.id]: v }))} />
              ) : (
                <CellInput col={col} value={cells[col.id] ?? null} onChange={(v) => setCells((c) => ({ ...c, [col.id]: v }))} />
              )}
            </Field>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn tone="primary" type="submit">
            Save
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

/** Owner / manager editor: register title, layout and every column. */
export function ColumnManager({ schema, onClose, onSave }: { schema: RegisterSchema; onClose: () => void; onSave: (s: RegisterSchema) => Promise<void> }) {
  const [s, setS] = useState<RegisterSchema>(structuredClone(schema));
  const ids = s.columns.map((x) => x.id);
  const set = <K extends keyof RegisterSchema>(k: K, v: RegisterSchema[K]) => setS((x) => ({ ...x, [k]: v }));
  return (
    <Modal title={`Columns & form — ${schema.title}`} onClose={onClose} wide>
      <div className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Title" className="lg:col-span-2">
            <input className={inputCls} value={s.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="Show as">
            <select className={inputCls} value={s.layout} onChange={(e) => set('layout', e.target.value as RegisterSchema['layout'])}>
              <option value="table">Table</option>
              <option value="sticky">Sticky notes</option>
              <option value="matrix">Matrix (rows = items, columns = banks)</option>
            </select>
          </Field>
          <Field label="Date column (for “today”)">
            <select className={inputCls} value={s.dateColumn ?? ''} onChange={(e) => set('dateColumn', e.target.value || undefined)}>
              <option value="">None</option>
              {s.columns
                .filter((x) => x.type === 'date')
                .map((x) => (
                  <option key={x.id} value={x.id}>{x.label}</option>
                ))}
            </select>
          </Field>
          <Field label="Description" className="sm:col-span-2 lg:col-span-3">
            <input className={inputCls} value={s.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-[12.5px] font-bold text-[var(--bw-ink)]">
            <input type="checkbox" checked={Boolean(s.hidden)} onChange={(e) => set('hidden', e.target.checked)} /> Hide from staff
          </label>
        </div>

        <div className="flex items-center justify-between">
          <h3 className="m-0 text-[13px] font-extrabold text-[var(--bw-ink)]">Columns — drag to reorder</h3>
          <Btn small onClick={() => set('columns', [...s.columns, { id: uniqueId('new column', ids), label: 'New column', type: 'text', options: [] }])}>
            <Plus size={13} /> Add column
          </Btn>
        </div>
        <SortableList
          items={s.columns}
          onChange={(columns) => set('columns', columns)}
          keyOf={(x) => x.id}
          onDuplicate={(x) => ({ ...x, id: uniqueId(x.label, ids), label: `${x.label} (copy)` })}
          render={(col, _i, upd) => (
            <div className="grid gap-2">
              <div className="grid gap-2 sm:grid-cols-[1.4fr_150px_auto] sm:items-center">
                <InlineText value={col.label} onChange={(v) => upd({ ...col, label: v })} className={`font-bold ${col.hidden ? 'opacity-50' : ''}`} />
                <select className={`${inputCls} !h-8`} value={col.type} onChange={(e) => upd({ ...col, type: e.target.value as ColType, formula: e.target.value === 'formula' ? col.formula ?? '' : undefined })}>
                  {(Object.keys(COL_TYPE_LABEL) as ColType[]).map((t) => (
                    <option key={t} value={t}>{COL_TYPE_LABEL[t]}</option>
                  ))}
                </select>
                <div className="flex items-center gap-2 text-[11.5px] text-[var(--bw-muted)]">
                  <button type="button" onClick={() => upd({ ...col, hidden: !col.hidden })} className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent font-bold text-[var(--bw-muted)] hover:text-[var(--bw-ink)]" title={col.hidden ? 'Show column' : 'Hide column'}>
                    {col.hidden ? <EyeOff size={13} /> : <Eye size={13} />} {col.hidden ? 'Hidden' : 'Shown'}
                  </button>
                  {col.type === 'date' && (
                    <label className="flex items-center gap-1" title="Highlight when the date is this close or past">
                      Warn
                      <input type="number" min={0} value={col.alertDays ?? ''} placeholder="—" onChange={(e) => upd({ ...col, alertDays: Number(e.target.value) || undefined })} className={`${inputCls} !h-7 !w-14 !px-1.5`} />
                      days
                    </label>
                  )}
                  {['number', 'aed', 'percent', 'formula'].includes(col.type) && (
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={Boolean(col.total)} onChange={(e) => upd({ ...col, total: e.target.checked })} /> Total
                    </label>
                  )}
                </div>
              </div>
              {col.type === 'select' && (
                <InlineText value={col.options.join(', ')} onChange={(v) => upd({ ...col, options: v.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="Dropdown options, comma separated" className="text-[12px]" />
              )}
              {col.type === 'formula' && (
                <div className="grid gap-1">
                  <InlineText value={col.formula ?? ''} onChange={(v) => upd({ ...col, formula: v })} placeholder="e.g. {loan_amount}*{payout_pct}/100" className="font-mono text-[12px]" />
                  <span className="text-[10.5px] text-[var(--bw-muted)]">
                    Use + − × ÷ and other columns: {s.columns.filter((x) => x.id !== col.id).map((x) => `{${x.id}}`).join(' ')}
                  </span>
                </div>
              )}
            </div>
          )}
        />
        <div className="flex justify-end gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn tone="primary" onClick={() => void onSave(s)}>
            Save columns
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
