'use client';

import React, { useState } from 'react';
import {
  BarChart3,
  Check,
  Columns,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LayoutTemplate,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  Rows,
  StickyNoteIcon,
  Table,
  Trash2,
  Upload,
} from '@/components/ui/icons';
import {
  NOTE_BG,
  NOTE_COLORS,
  evaluateSpreadsheetCell,
  newId,
  type CustomBlock,
  type CustomBlockKind,
  type CustomStorageFile,
  type CustomTableColumn,
  type DashboardCardItem,
  type TemplateFieldItem,
} from '@/lib/office/types';

export function createStarterBlock(kind: CustomBlockKind, title?: string): CustomBlock {
  const now = new Date().toISOString();
  const id = newId('blk');
  if (kind === 'files') {
    return {
      id,
      kind,
      title: title || 'Cloud Storage & Files Vault',
      files: [],
      createdAt: now,
      updatedAt: now,
    };
  }
  if (kind === 'spreadsheet') {
    return {
      id,
      kind,
      title: title || 'Owner Reference Sheet (Excel)',
      spreadsheet: {
        columns: ['Item / Reference', 'Category', 'Amount (AED)', 'Status', 'Notes'],
        rows: [
          ['Sample Entry 1', 'Reference', '10000', 'Active', 'Click any cell to edit'],
          ['Sample Entry 2', 'Reference', '25000', 'Pending', 'Supports =SUM(C1:C2)'],
          ['Total', '', '=SUM(C1:C2)', '', 'Auto-calculated'],
        ],
      },
      createdAt: now,
      updatedAt: now,
    };
  }
  if (kind === 'table') {
    const c1 = newId('col');
    const c2 = newId('col');
    const c3 = newId('col');
    const c4 = newId('col');
    return {
      id,
      kind,
      title: title || 'Custom Data Table',
      table: {
        columns: [
          { id: c1, label: 'Name / Title', type: 'text' },
          { id: c2, label: 'Status', type: 'status' },
          { id: c3, label: 'Value', type: 'currency' },
          { id: c4, label: 'Date', type: 'date' },
        ],
        rows: [
          {
            id: newId('row'),
            cells: { [c1]: 'First Reference Record', [c2]: 'Active', [c3]: '50,000', [c4]: new Date().toISOString().slice(0, 10) },
          },
        ],
      },
      createdAt: now,
      updatedAt: now,
    };
  }
  if (kind === 'dashboard') {
    return {
      id,
      kind,
      title: title || 'Owner Reference Dashboard',
      dashboard: {
        summary: 'Your private metrics, KPIs & reference shortcuts — saved permanently across all devices.',
        cards: [
          { id: newId('kpi'), label: 'Monthly Target', value: 'AED 45M', subtext: '78% achieved', accent: 'emerald', progressPct: 78 },
          { id: newId('kpi'), label: 'Priority Files', value: '14', subtext: 'VIP & urgent follow-ups', accent: 'gold', progressPct: 62 },
          { id: newId('kpi'), label: 'Pending Decisions', value: '3', subtext: 'Action items', accent: 'navy', progressPct: 40 },
        ],
        links: [{ id: newId('lnk'), label: 'Betterway Website', url: 'https://betterwaymortgages.ae' }],
      },
      createdAt: now,
      updatedAt: now,
    };
  }
  if (kind === 'sticky_note') {
    return {
      id,
      kind,
      title: title || 'Owner Sticky Note',
      stickyNote: {
        color: 'yellow',
        title: title || 'Quick Reference Sticky',
        body: 'Write reminders, phone numbers, or notes here. Click "Move to 3-Sticky Board" to place this beside the 3 department sticky notes on Home.',
        checklist: [{ id: newId('chk'), text: 'First reminder item', done: false }],
        pinnedToStickyBoard: false,
      },
      createdAt: now,
      updatedAt: now,
    };
  }
  return {
    id,
    kind: 'template',
    title: title || 'Reference Template & Checklist',
    template: {
      subtitle: 'Custom owner SOP, template, or reference sheet',
      items: [
        { id: newId('tpl'), kind: 'field', label: 'Key Contact / Reference', value: 'Enter details…' },
        { id: newId('tpl'), kind: 'checklist', label: 'Verify documentation & sign-off', value: '', checked: false },
        { id: newId('tpl'), kind: 'note', label: 'Reference Notes', value: 'Add permanent instructions or reference data here.' },
      ],
    },
    createdAt: now,
    updatedAt: now,
  };
}

function colLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function CustomBlockRenderer({
  block,
  canEdit,
  onChange,
  onDelete,
  onMoveStickyToBoard,
}: {
  block: CustomBlock;
  canEdit: boolean;
  onChange: (next: CustomBlock) => void;
  onDelete: () => void;
  onMoveStickyToBoard?: (block: CustomBlock, pinned: boolean) => void;
}) {
  const [editingTitle, setEditingTitle] = useState(false);

  const iconMap: Record<CustomBlockKind, React.ReactNode> = {
    spreadsheet: <FileSpreadsheet size={14} className="text-[#119C78]" />,
    table: <Table size={14} className="text-[#165a48]" />,
    dashboard: <BarChart3 size={14} className="text-[#c69f42]" />,
    template: <LayoutTemplate size={14} className="text-[#226b80]" />,
    sticky_note: <StickyNoteIcon size={14} className="text-[#a07a30]" />,
    files: <Paperclip size={14} className="text-[#119C78]" />,
  };

  return (
    <div className="rounded-[18px] border border-[var(--bw-line)] bg-[var(--bw-card)]/95 p-3.5 sm:p-4 shadow-xs space-y-3">
      {/* Block Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--bw-line)]">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--bw-soft)] border border-[var(--bw-line)]">
            {iconMap[block.kind]}
          </span>
          {canEdit && editingTitle ? (
            <input
              autoFocus
              value={block.title}
              onChange={(e) => onChange({ ...block, title: e.target.value })}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => e.key === 'Enter' && setEditingTitle(false)}
              className="flex-1 rounded-lg border border-[var(--bw-primary)] bg-[var(--bw-card)] px-2 py-1 text-xs font-bold text-[var(--bw-ink)]"
            />
          ) : (
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => canEdit && setEditingTitle(true)}
              className="text-start font-display text-[13.5px] font-bold text-[var(--bw-ink)] truncate bg-transparent border-0 p-0 cursor-pointer disabled:cursor-default"
              title={canEdit ? 'Click to rename' : block.title}
            >
              {block.title || 'Untitled Block'}
            </button>
          )}
          <span className="rounded-full bg-[var(--bw-soft)] border border-[var(--bw-line)] px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">
            {block.kind.replace('_', ' ')}
          </span>
        </div>

        {canEdit && (
          <div className="flex items-center gap-1.5">
            {block.kind === 'sticky_note' && onMoveStickyToBoard && (
              <button
                type="button"
                onClick={() => onMoveStickyToBoard(block, !block.stickyNote?.pinnedToStickyBoard)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold cursor-pointer border transition ${
                  block.stickyNote?.pinnedToStickyBoard
                    ? 'bg-[#119C78] text-white border-[#119C78]'
                    : 'bg-[#fdf3c4] text-[#2b2414] border-[#d4ae52]/60 hover:brightness-95'
                }`}
                title="Move this sticky note to the 3-sticky-note board on Home"
              >
                {block.stickyNote?.pinnedToStickyBoard ? <PinOff size={11} /> : <Pin size={11} />}
                {block.stickyNote?.pinnedToStickyBoard ? 'On 3-Sticky Board' : 'Move to 3-Sticky Board'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Delete "${block.title || 'this block'}" permanently?`)) onDelete();
              }}
              className="grid size-7 place-items-center rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-danger)] hover:bg-[var(--bw-danger-tint)] cursor-pointer"
              title="Delete permanently"
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}
      </div>

      {block.kind === 'spreadsheet' && <SpreadsheetEditor block={block} canEdit={canEdit} onChange={onChange} />}
      {block.kind === 'table' && <TableEditor block={block} canEdit={canEdit} onChange={onChange} />}
      {block.kind === 'dashboard' && <DashboardEditor block={block} canEdit={canEdit} onChange={onChange} />}
      {block.kind === 'template' && <TemplateEditor block={block} canEdit={canEdit} onChange={onChange} />}
      {block.kind === 'sticky_note' && <StickyNoteEditor block={block} canEdit={canEdit} onChange={onChange} />}
      {block.kind === 'files' && <FileStorageEditor block={block} canEdit={canEdit} onChange={onChange} />}
    </div>
  );
}

/* ------------------------------------------------------------------ 1. EXCEL SPREADSHEET */

function SpreadsheetEditor({
  block,
  canEdit,
  onChange,
}: {
  block: CustomBlock;
  canEdit: boolean;
  onChange: (b: CustomBlock) => void;
}) {
  const sheet = block.spreadsheet ?? { columns: ['Column A', 'Column B', 'Column C'], rows: [['', '', '']] };
  const [selected, setSelected] = useState<{ r: number; c: number } | null>(null);

  const updateSheet = (columns: string[], rows: string[][]) =>
    onChange({ ...block, spreadsheet: { columns, rows }, updatedAt: new Date().toISOString() });

  const setCell = (r: number, c: number, value: string) => {
    const nextRows = sheet.rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? value : cell)) : row));
    updateSheet(sheet.columns, nextRows);
  };

  const addRow = () => updateSheet(sheet.columns, [...sheet.rows, sheet.columns.map(() => '')]);
  const addCol = () =>
    updateSheet(
      [...sheet.columns, `Column ${colLetter(sheet.columns.length)}`],
      sheet.rows.map((r) => [...r, '']),
    );
  const removeRow = (ri: number) => {
    if (sheet.rows.length <= 1) return;
    updateSheet(sheet.columns, sheet.rows.filter((_, i) => i !== ri));
  };
  const removeCol = (ci: number) => {
    if (sheet.columns.length <= 1) return;
    updateSheet(
      sheet.columns.filter((_, i) => i !== ci),
      sheet.rows.map((r) => r.filter((_, i) => i !== ci)),
    );
  };

  const exportCsv = () => {
    const esc = (v: string) => {
      const s = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      sheet.columns.map(esc).join(','),
      ...sheet.rows.map((row) => row.map((v) => esc(evaluateSpreadsheetCell(v, sheet.rows))).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(block.title || 'sheet').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeRaw = selected ? sheet.rows[selected.r]?.[selected.c] ?? '' : '';

  return (
    <div className="space-y-2">
      {/* Excel Toolbar & Formula Bar */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        {selected && canEdit && (
          <div className="flex items-center gap-1.5 flex-1 min-w-[200px] rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2 py-1">
            <span className="font-mono-num font-bold text-[var(--bw-primary)] px-1.5 border-e border-[var(--bw-line)]">
              {colLetter(selected.c)}
              {selected.r + 1}
            </span>
            <span className="font-mono text-[10px] text-[var(--bw-muted)]">fx</span>
            <input
              value={activeRaw}
              onChange={(e) => setCell(selected.r, selected.c, e.target.value)}
              placeholder="Value or formula e.g. =SUM(C1:C3)"
              className="flex-1 bg-transparent border-0 outline-none text-xs font-mono-num text-[var(--bw-ink)]"
            />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5 ms-auto">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] hover:bg-[var(--bw-hover)] px-2.5 py-1 font-semibold cursor-pointer"
              >
                <Rows size={12} /> + Row
              </button>
              <button
                type="button"
                onClick={addCol}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] hover:bg-[var(--bw-hover)] px-2.5 py-1 font-semibold cursor-pointer"
              >
                <Columns size={12} /> + Column
              </button>
            </>
          )}
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[var(--bw-primary)] px-2.5 py-1 font-semibold cursor-pointer"
          >
            <Download size={12} /> CSV
          </button>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="overflow-x-auto rounded-xl border border-[var(--bw-line-strong)]">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[var(--bw-soft)] text-[var(--bw-muted)]">
              <th className="w-9 border-b border-e border-[var(--bw-line)] px-2 py-1.5 text-center font-mono-num text-[10px]">#</th>
              {sheet.columns.map((col, ci) => (
                <th key={ci} className="min-w-[125px] border-b border-e border-[var(--bw-line)] px-2 py-1.5 text-start font-semibold">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono-num text-[9.5px] text-[var(--bw-primary)]">{colLetter(ci)}</span>
                    {canEdit ? (
                      <input
                        value={col}
                        onChange={(e) => {
                          const nextCols = sheet.columns.map((x, idx) => (idx === ci ? e.target.value : x));
                          updateSheet(nextCols, sheet.rows);
                        }}
                        className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[11px] font-bold text-[var(--bw-ink)]"
                      />
                    ) : (
                      <span className="flex-1 truncate text-[11px] font-bold text-[var(--bw-ink)]">{col}</span>
                    )}
                    {canEdit && sheet.columns.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeCol(ci)}
                        className="opacity-40 hover:opacity-100 text-[var(--bw-danger)] bg-transparent border-0 p-0 cursor-pointer"
                        title="Remove column"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </th>
              ))}
              {canEdit && <th className="w-8 border-b border-[var(--bw-line)]" />}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, ri) => (
              <tr key={ri} className="hover:bg-[var(--bw-soft)]/50">
                <td className="border-b border-e border-[var(--bw-line)] bg-[var(--bw-soft)]/70 px-2 py-1 text-center font-mono-num text-[10px] text-[var(--bw-muted)]">
                  {ri + 1}
                </td>
                {sheet.columns.map((_, ci) => {
                  const raw = row[ci] ?? '';
                  const isSel = selected?.r === ri && selected?.c === ci;
                  const computed = evaluateSpreadsheetCell(raw, sheet.rows);
                  const isFormula = raw.trim().startsWith('=');
                  return (
                    <td
                      key={ci}
                      onClick={() => setSelected({ r: ri, c: ci })}
                      className={`border-b border-e border-[var(--bw-line)] p-0 ${
                        isSel ? 'ring-2 ring-inset ring-[var(--bw-primary)] bg-[var(--bw-primary-tint)]/30' : ''
                      }`}
                    >
                      {canEdit && isSel ? (
                        <input
                          autoFocus
                          value={raw}
                          onChange={(e) => setCell(ri, ci, e.target.value)}
                          className="w-full h-full bg-transparent px-2 py-1.5 text-xs outline-none text-[var(--bw-ink)] font-mono-num"
                        />
                      ) : (
                        <div
                          className={`px-2 py-1.5 min-h-[30px] text-xs ${
                            isFormula ? 'font-mono-num font-bold text-[var(--bw-primary-ink)]' : 'text-[var(--bw-ink)]'
                          }`}
                        >
                          {computed}
                        </div>
                      )}
                    </td>
                  );
                })}
                {canEdit && (
                  <td className="border-b border-[var(--bw-line)] text-center">
                    <button
                      type="button"
                      onClick={() => removeRow(ri)}
                      className="text-[var(--bw-muted)] hover:text-[var(--bw-danger)] bg-transparent border-0 p-1 cursor-pointer"
                      title="Delete row"
                    >
                      <Trash2 size={11} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="text-[10.5px] text-[var(--bw-muted)]">
        Tip: Type formulas like <code className="font-mono-num">=SUM(C1:C3)</code>, <code className="font-mono-num">=AVG(C1:C3)</code>, or <code className="font-mono-num">=B1*C1</code>. All data is saved permanently in DB with zero backend interference.
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 2. DATA TABLE */

function TableEditor({
  block,
  canEdit,
  onChange,
}: {
  block: CustomBlock;
  canEdit: boolean;
  onChange: (b: CustomBlock) => void;
}) {
  const table = block.table ?? { columns: [], rows: [] };
  const [filter, setFilter] = useState('');
  const [newColLabel, setNewColLabel] = useState('');
  const [newColType, setNewColType] = useState<CustomTableColumn['type']>('text');

  const updateTable = (columns: CustomTableColumn[], rows: typeof table.rows) =>
    onChange({ ...block, table: { columns, rows }, updatedAt: new Date().toISOString() });

  const addColumn = () => {
    if (!newColLabel.trim()) return;
    updateTable([...table.columns, { id: newId('col'), label: newColLabel.trim(), type: newColType }], table.rows);
    setNewColLabel('');
  };

  const addRow = () => {
    const cells: Record<string, string> = {};
    for (const c of table.columns) cells[c.id] = c.type === 'check' ? '0' : '';
    updateTable(table.columns, [...table.rows, { id: newId('row'), cells }]);
  };

  const setCell = (rowId: string, colId: string, val: string) =>
    updateTable(
      table.columns,
      table.rows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: val } } : r)),
    );

  const visibleRows = filter.trim()
    ? table.rows.filter((r) => Object.values(r.cells).some((v) => String(v).toLowerCase().includes(filter.toLowerCase())))
    : table.rows;

  return (
    <div className="space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter table rows…"
          className="h-8 rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 text-xs outline-none min-w-[160px]"
        />
        {canEdit && (
          <div className="flex flex-wrap items-center gap-1.5 ms-auto">
            <input
              value={newColLabel}
              onChange={(e) => setNewColLabel(e.target.value)}
              placeholder="New column name"
              className="h-8 rounded-lg border border-[var(--bw-line)] bg-transparent px-2.5 text-xs w-36"
            />
            <select
              value={newColType}
              onChange={(e) => setNewColType(e.target.value as CustomTableColumn['type'])}
              className="h-8 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] px-2 text-xs"
            >
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="currency">Currency</option>
              <option value="date">Date</option>
              <option value="status">Status</option>
              <option value="check">Checkbox</option>
              <option value="link">Link</option>
            </select>
            <button
              type="button"
              onClick={addColumn}
              className="h-8 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 font-bold cursor-pointer"
            >
              + Col
            </button>
            <button
              type="button"
              onClick={addRow}
              className="h-8 rounded-lg bg-[var(--bw-primary)] text-white px-3 font-bold cursor-pointer border-0"
            >
              + Row
            </button>
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--bw-line)]">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[var(--bw-soft)] text-left text-[var(--bw-muted)] border-b border-[var(--bw-line)]">
              {table.columns.map((col) => (
                <th key={col.id} className="px-3 py-2 font-bold whitespace-nowrap">
                  <div className="flex items-center justify-between gap-2">
                    <span>{col.label}</span>
                    {canEdit && table.columns.length > 1 && (
                      <button
                        type="button"
                        onClick={() => updateTable(table.columns.filter((c) => c.id !== col.id), table.rows)}
                        className="text-[var(--bw-danger)] opacity-50 hover:opacity-100 bg-transparent border-0 cursor-pointer p-0"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </th>
              ))}
              {canEdit && <th className="w-8" />}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--bw-line)]/70">
                {table.columns.map((col) => {
                  const val = row.cells[col.id] ?? '';
                  return (
                    <td key={col.id} className="px-2.5 py-1.5">
                      {col.type === 'check' ? (
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={val === '1' || val === 'true'}
                          onChange={(e) => setCell(row.id, col.id, e.target.checked ? '1' : '0')}
                        />
                      ) : canEdit ? (
                        <input
                          type={col.type === 'date' ? 'date' : col.type === 'number' ? 'number' : 'text'}
                          value={val}
                          onChange={(e) => setCell(row.id, col.id, e.target.value)}
                          placeholder={col.type === 'link' ? 'https://…' : col.label}
                          className="w-full min-w-[100px] rounded-md border border-transparent hover:border-[var(--bw-line)] focus:border-[var(--bw-primary)] bg-transparent px-1.5 py-1 text-xs outline-none"
                        />
                      ) : col.type === 'link' && /^https?:\/\//i.test(val) ? (
                        <a href={val} target="_blank" rel="noreferrer noopener noreferrer" className="text-[var(--bw-primary)] underline inline-flex items-center gap-1">
                          Open <ExternalLink size={11} />
                        </a>
                      ) : col.type === 'status' ? (
                        <span className="rounded-full bg-[var(--bw-primary-tint)] px-2.5 py-0.5 text-[10.5px] font-bold text-[var(--bw-primary-ink)]">
                          {val || '—'}
                        </span>
                      ) : (
                        <span className={col.type === 'currency' || col.type === 'number' ? 'font-mono-num font-semibold' : ''}>
                          {val || '—'}
                        </span>
                      )}
                    </td>
                  );
                })}
                {canEdit && (
                  <td className="px-2 text-center">
                    <button
                      type="button"
                      onClick={() => updateTable(table.columns, table.rows.filter((r) => r.id !== row.id))}
                      className="text-[var(--bw-muted)] hover:text-[var(--bw-danger)] bg-transparent border-0 cursor-pointer"
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 3. OWNER DASHBOARD */

const KPI_ACCENT: Record<DashboardCardItem['accent'], string> = {
  emerald: 'border-t-[3px] border-t-[#119C78] bg-[#e9f7f2]/65 dark:bg-[#119C78]/15',
  gold: 'border-t-[3px] border-t-[#D4AE52] bg-[#faf4e4]/75 dark:bg-[#D4AE52]/15',
  navy: 'border-t-[3px] border-t-[#12233D] bg-[#edf2f8]/75 dark:bg-[#12233D]/35',
  rose: 'border-t-[3px] border-t-[#c23b3b] bg-[#fdeeee]/75 dark:bg-[#c23b3b]/15',
};

function DashboardEditor({
  block,
  canEdit,
  onChange,
}: {
  block: CustomBlock;
  canEdit: boolean;
  onChange: (b: CustomBlock) => void;
}) {
  const dash = block.dashboard ?? { summary: '', cards: [], links: [] };
  const updateDash = (patch: Partial<typeof dash>) =>
    onChange({ ...block, dashboard: { ...dash, ...patch }, updatedAt: new Date().toISOString() });

  return (
    <div className="space-y-3 text-xs">
      {canEdit ? (
        <input
          value={dash.summary ?? ''}
          onChange={(e) => updateDash({ summary: e.target.value })}
          placeholder="Dashboard summary or subtitle…"
          className="w-full rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-1.5 text-xs"
        />
      ) : (
        dash.summary && <p className="m-0 text-xs text-[var(--bw-muted)]">{dash.summary}</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {dash.cards.map((card) => (
          <div key={card.id} className={`rounded-2xl border border-[var(--bw-line)] p-3.5 space-y-2 ${KPI_ACCENT[card.accent]}`}>
            {canEdit ? (
              <>
                <div className="flex items-center justify-between gap-1">
                  <input
                    value={card.label}
                    onChange={(e) =>
                      updateDash({ cards: dash.cards.map((c) => (c.id === card.id ? { ...c, label: e.target.value } : c)) })
                    }
                    className="flex-1 bg-transparent border-0 outline-none text-[11px] font-bold uppercase tracking-wider text-[var(--bw-muted)]"
                  />
                  <select
                    value={card.accent}
                    onChange={(e) =>
                      updateDash({
                        cards: dash.cards.map((c) =>
                          c.id === card.id ? { ...c, accent: e.target.value as DashboardCardItem['accent'] } : c,
                        ),
                      })
                    }
                    className="rounded border border-[var(--bw-line)] bg-[var(--bw-card)] px-1 text-[10px]"
                  >
                    <option value="emerald">Emerald</option>
                    <option value="gold">Gold</option>
                    <option value="navy">Navy</option>
                    <option value="rose">Rose</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => updateDash({ cards: dash.cards.filter((c) => c.id !== card.id) })}
                    className="text-[var(--bw-danger)] bg-transparent border-0 cursor-pointer px-1"
                  >
                    ×
                  </button>
                </div>
                <input
                  value={card.value}
                  onChange={(e) =>
                    updateDash({ cards: dash.cards.map((c) => (c.id === card.id ? { ...c, value: e.target.value } : c)) })
                  }
                  className="w-full bg-transparent border-0 outline-none font-display text-2xl font-extrabold text-[var(--bw-ink)]"
                />
                <input
                  value={card.subtext ?? ''}
                  onChange={(e) =>
                    updateDash({ cards: dash.cards.map((c) => (c.id === card.id ? { ...c, subtext: e.target.value } : c)) })
                  }
                  placeholder="Subtitle / delta"
                  className="w-full bg-transparent border-0 outline-none text-[11px] text-[var(--bw-muted)]"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={card.progressPct ?? 0}
                    onChange={(e) =>
                      updateDash({
                        cards: dash.cards.map((c) => (c.id === card.id ? { ...c, progressPct: Number(e.target.value) } : c)),
                      })
                    }
                    className="flex-1 accent-[#119C78]"
                  />
                  <span className="font-mono-num text-[10px] font-bold">{card.progressPct ?? 0}%</span>
                </div>
              </>
            ) : (
              <>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">{card.label}</div>
                <div className="font-display text-2xl font-extrabold text-[var(--bw-ink)]">{card.value}</div>
                {card.subtext && <div className="text-[11px] text-[var(--bw-muted)]">{card.subtext}</div>}
                {typeof card.progressPct === 'number' && card.progressPct > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                    <div
                      className="h-full rounded-full bg-[#119C78]"
                      style={{ width: `${Math.min(100, Math.max(0, card.progressPct))}%` }}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        ))}
        {canEdit && (
          <button
            type="button"
            onClick={() =>
              updateDash({
                cards: [
                  ...dash.cards,
                  { id: newId('kpi'), label: 'New Metric', value: '0', subtext: 'Custom note', accent: 'emerald', progressPct: 50 },
                ],
              })
            }
            className="rounded-2xl border-2 border-dashed border-[var(--bw-line-strong)] p-4 text-xs font-bold text-[var(--bw-primary)] hover:bg-[var(--bw-soft)] cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Plus size={14} /> Add KPI Card
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 4. TEMPLATE / SOP */

function TemplateEditor({
  block,
  canEdit,
  onChange,
}: {
  block: CustomBlock;
  canEdit: boolean;
  onChange: (b: CustomBlock) => void;
}) {
  const tpl = block.template ?? { subtitle: '', items: [] };
  const updateTpl = (items: TemplateFieldItem[], subtitle = tpl.subtitle) =>
    onChange({ ...block, template: { subtitle, items }, updatedAt: new Date().toISOString() });

  const addItem = (kind: TemplateFieldItem['kind']) =>
    updateTpl([
      ...tpl.items,
      {
        id: newId('tpl'),
        kind,
        label: kind === 'checklist' ? 'Checklist item' : kind === 'note' ? 'Reference note' : 'Field label',
        value: '',
        checked: false,
      },
    ]);

  return (
    <div className="space-y-2.5 text-xs">
      {tpl.items.map((item) => (
        <div key={item.id} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/70 p-2.5 flex items-start gap-2.5">
          {item.kind === 'checklist' && (
            <button
              type="button"
              onClick={() =>
                updateTpl(tpl.items.map((x) => (x.id === item.id ? { ...x, checked: !x.checked } : x)))
              }
              className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded border cursor-pointer ${
                item.checked ? 'bg-[#119C78] border-[#119C78] text-white' : 'bg-[var(--bw-card)] border-[var(--bw-line-strong)]'
              }`}
            >
              {item.checked && <Check size={12} />}
            </button>
          )}
          <div className="flex-1 min-w-0 space-y-1">
            {canEdit ? (
              <>
                <input
                  value={item.label}
                  onChange={(e) => updateTpl(tpl.items.map((x) => (x.id === item.id ? { ...x, label: e.target.value } : x)))}
                  className={`w-full bg-transparent border-0 outline-none font-bold text-[var(--bw-ink)] ${
                    item.checked ? 'line-through opacity-60' : ''
                  }`}
                />
                {item.kind !== 'checklist' && (
                  <textarea
                    rows={item.kind === 'note' ? 3 : 1}
                    value={item.value}
                    onChange={(e) => updateTpl(tpl.items.map((x) => (x.id === item.id ? { ...x, value: e.target.value } : x)))}
                    placeholder="Enter reference content…"
                    className="w-full rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-1.5 text-xs outline-none"
                  />
                )}
              </>
            ) : (
              <>
                <div className={`font-bold text-[var(--bw-ink)] ${item.checked ? 'line-through opacity-60' : ''}`}>{item.label}</div>
                {item.value && <div className="whitespace-pre-wrap text-[var(--bw-muted)]">{item.value}</div>}
              </>
            )}
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => updateTpl(tpl.items.filter((x) => x.id !== item.id))}
              className="text-[var(--bw-muted)] hover:text-[var(--bw-danger)] bg-transparent border-0 cursor-pointer"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      ))}

      {canEdit && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => addItem('field')}
            className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-1 text-[11px] font-bold cursor-pointer"
          >
            + Key-Value Field
          </button>
          <button
            type="button"
            onClick={() => addItem('checklist')}
            className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-1 text-[11px] font-bold cursor-pointer"
          >
            + Checklist Item
          </button>
          <button
            type="button"
            onClick={() => addItem('note')}
            className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-1 text-[11px] font-bold cursor-pointer"
          >
            + Reference Note
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ 5. STICKY NOTE BLOCK */

const BLOCK_STICKY_FONTS: Record<'normal' | 'serif' | 'mono' | 'handwritten', string> = {
  normal: 'inherit',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  handwritten: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
};

function StickyNoteEditor({
  block,
  canEdit,
  onChange,
}: {
  block: CustomBlock;
  canEdit: boolean;
  onChange: (b: CustomBlock) => void;
}) {
  const sn = block.stickyNote ?? { color: 'yellow' as const, title: block.title, body: '', checklist: [], tags: [], pinnedToStickyBoard: false };
  const [tagDraft, setTagDraft] = useState('');
  const updateSn = (patch: Partial<typeof sn>) =>
    onChange({ ...block, stickyNote: { ...sn, ...patch }, updatedAt: new Date().toISOString() });

  const resolvedBg = sn.customBgHex || NOTE_BG[sn.color] || NOTE_BG.yellow;
  const resolvedInk = sn.customTextHex || '#2b2414';
  const resolvedFont = BLOCK_STICKY_FONTS[sn.fontStyle ?? 'normal'];

  return (
    <div
      data-bw-sticky-card
      data-bw-sticky-inline-editor
      className="relative rounded-[20px] p-4 shadow-[0_1px_2px_rgb(0_0_0/.06),0_12px_22px_-14px_rgb(0_0_0/.25)] space-y-2.5"
      style={{
        background: resolvedBg,
        color: resolvedInk,
        fontFamily: resolvedFont,
        fontSize: sn.fontSizePx ? `${sn.fontSizePx}px` : undefined,
      }}
    >
      <span
        aria-hidden
        data-bw-sticky-tape
        className="absolute -top-2 left-1/2 h-4 w-14 -translate-x-1/2 rounded-sm bg-white/60 shadow-xs"
      />

      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {NOTE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => updateSn({ color: c, customBgHex: undefined })}
                aria-label={`Color ${c}`}
                className="size-5 rounded-full border-0 cursor-pointer"
                style={{
                  background: NOTE_BG[c],
                  boxShadow: !sn.customBgHex && sn.color === c ? '0 0 0 2px #0e6954' : 'inset 0 0 0 1px rgba(0,0,0,0.18)',
                }}
              />
            ))}
            <label className="inline-flex items-center gap-1 text-[10px] font-semibold opacity-80">
              Bg
              <input
                type="color"
                value={resolvedBg}
                onChange={(e) => updateSn({ customBgHex: e.target.value })}
                className="h-5 w-6 cursor-pointer rounded border border-black/20 p-0"
              />
            </label>
            <label className="inline-flex items-center gap-1 text-[10px] font-semibold opacity-80">
              Ink
              <input
                type="color"
                value={resolvedInk}
                onChange={(e) => updateSn({ customTextHex: e.target.value })}
                className="h-5 w-6 cursor-pointer rounded border border-black/20 p-0"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['normal', 'Sans'],
                ['serif', 'Serif'],
                ['mono', 'Mono'],
                ['handwritten', 'Script'],
              ] as const
            ).map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => updateSn({ fontStyle: k })}
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                  (sn.fontStyle ?? 'normal') === k
                    ? 'border-[#0e6954] bg-[#0e6954] text-white'
                    : 'border-black/15 bg-white/70 text-[#2b2414]'
                }`}
              >
                {l}
              </button>
            ))}
            <input
              type="number"
              min={10}
              max={24}
              value={sn.fontSizePx ?? 13}
              onChange={(e) => updateSn({ fontSizePx: Number(e.target.value) || 13 })}
              title="Font size (px)"
              className="w-12 rounded-md border border-black/15 bg-white/75 px-1.5 py-0.5 text-[10.5px] font-mono text-[#2b2414]"
            />
            {sn.pinnedToStickyBoard && (
              <span className="rounded-full bg-white/75 px-2.5 py-0.5 text-[10px] font-bold text-[#0e6954]">
                Pinned on Home Board
              </span>
            )}
          </div>
        </div>
      )}

      {canEdit ? (
        <>
          <input
            value={sn.title}
            onChange={(e) => updateSn({ title: e.target.value })}
            placeholder="Sticky note heading…"
            className="w-full bg-transparent border-0 outline-none font-bold text-sm"
            style={{ color: resolvedInk }}
          />
          <textarea
            rows={3}
            value={sn.body}
            onChange={(e) => updateSn({ body: e.target.value })}
            placeholder="Write sticky note details…"
            className="w-full rounded-xl bg-white/45 border border-black/10 p-2.5 text-xs outline-none"
            style={{ color: resolvedInk }}
          />
        </>
      ) : (
        <>
          <div className="font-bold text-sm">{sn.title}</div>
          {sn.body && <p className="m-0 whitespace-pre-wrap text-xs leading-relaxed opacity-90">{sn.body}</p>}
        </>
      )}

      {/* Tags inside sticky */}
      {((sn.tags ?? []).length > 0 || canEdit) && (
        <div className="flex flex-wrap items-center gap-1">
          {(sn.tags ?? []).map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2 py-0.5 text-[10px] font-bold"
            >
              #{t}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => updateSn({ tags: (sn.tags ?? []).filter((x) => x !== t) })}
                  className="bg-transparent border-0 p-0 text-current cursor-pointer"
                >
                  ×
                </button>
              )}
            </span>
          ))}
          {canEdit && (
            <input
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && tagDraft.trim()) {
                  e.preventDefault();
                  updateSn({ tags: Array.from(new Set([...(sn.tags ?? []), tagDraft.trim().slice(0, 32)])).slice(0, 10) });
                  setTagDraft('');
                }
              }}
              placeholder="+ Tag (Enter)"
              className="w-24 rounded-full border border-black/15 bg-white/60 px-2 py-0.5 text-[10px] text-[#2b2414] outline-none"
            />
          )}
        </div>
      )}

      {(sn.checklist ?? []).length > 0 && (
        <div className="space-y-1">
          {(sn.checklist ?? []).map((item) => (
            <div key={item.id} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={item.done}
                onChange={() =>
                  updateSn({
                    checklist: (sn.checklist ?? []).map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)),
                  })
                }
              />
              {canEdit ? (
                <input
                  value={item.text}
                  onChange={(e) =>
                    updateSn({
                      checklist: (sn.checklist ?? []).map((x) => (x.id === item.id ? { ...x, text: e.target.value } : x)),
                    })
                  }
                  className={`flex-1 bg-transparent border-0 outline-none text-xs ${item.done ? 'line-through opacity-60' : ''}`}
                  style={{ color: resolvedInk }}
                />
              ) : (
                <span className={item.done ? 'line-through opacity-60' : ''}>{item.text}</span>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => updateSn({ checklist: (sn.checklist ?? []).filter((x) => x.id !== item.id) })}
                  className="bg-transparent border-0 text-black/45 hover:text-red-700 cursor-pointer"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <button
          type="button"
          onClick={() => updateSn({ checklist: [...(sn.checklist ?? []), { id: newId('chk'), text: 'New item', done: false }] })}
          className="rounded-full bg-white/60 hover:bg-white/80 px-2.5 py-1 text-[10.5px] font-bold text-[#2b2414] border-0 cursor-pointer"
        >
          + Checklist item
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ 6. CLOUD FILE STORAGE VAULT */

function fmtFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function FileStorageEditor({
  block,
  canEdit,
  onChange,
}: {
  block: CustomBlock;
  canEdit: boolean;
  onChange: (b: CustomBlock) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');
  const scopeKey = `blk_${block.id}`;
  const files: CustomStorageFile[] = Array.isArray(block.files) ? block.files : [];

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setErr('');
    try {
      const fd = new FormData();
      fd.set('scopeKey', scopeKey);
      Array.from(fileList).forEach((f) => fd.append('files', f));
      const res = await fetch('/api/v1/office/custom-storage', { method: 'POST', body: fd });
      const data = (await res.json()) as { error?: string; files?: CustomStorageFile[] };
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      onChange({ ...block, files: data.files ?? files, updatedAt: new Date().toISOString() });
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Unable to upload files');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (fileId: string) => {
    if (!window.confirm('Delete this stored file permanently?')) return;
    const res = await fetch(
      `/api/v1/office/custom-storage?scopeKey=${encodeURIComponent(scopeKey)}&id=${encodeURIComponent(fileId)}`,
      { method: 'DELETE' },
    );
    if (res.ok) {
      const data = (await res.json()) as { files?: CustomStorageFile[] };
      onChange({ ...block, files: data.files ?? files.filter((f) => f.id !== fileId), updatedAt: new Date().toISOString() });
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {canEdit && (
        <label className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)]/35 p-4 text-center cursor-pointer hover:bg-[var(--bw-primary-tint)]/55 transition">
          <Upload size={18} className="text-[var(--bw-primary)]" />
          <span className="font-bold text-[var(--bw-ink)]">
            {uploading ? 'Uploading to Cloud Storage…' : 'Click or drop files to store permanently (PDF, Excel, Word, Images, Video, ZIP — up to 25 MB)'}
          </span>
          <span className="text-[10.5px] text-[var(--bw-muted)]">
            Saved directly in Supabase Storage &amp; Database — accessible on all your devices until deleted.
          </span>
          <input
            type="file"
            multiple
            disabled={uploading}
            onChange={(e) => {
              void handleUpload(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>
      )}

      {err && (
        <div className="rounded-xl bg-[var(--bw-danger-tint)] px-3 py-2 text-xs font-semibold text-[var(--bw-danger)]">
          {err}
        </div>
      )}

      {files.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {files.map((f) => (
            <div
              key={f.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="font-bold truncate text-[var(--bw-ink)]">{f.name}</div>
                <div className="text-[10.5px] text-[var(--bw-muted)] font-mono-num">
                  {fmtFileSize(f.sizeBytes)} · {new Date(f.uploadedAt).toLocaleDateString()}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={f.downloadUrl}
                  target="_blank"
                  rel="noreferrer noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--bw-primary)] text-white px-2.5 py-1 text-[10.5px] font-bold no-underline"
                >
                  <Download size={11} /> Download
                </a>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(f.id)}
                    className="grid size-7 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-danger)] cursor-pointer"
                    title="Delete file"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="py-3 text-center text-[11.5px] text-[var(--bw-muted)]">
          No files stored in this vault yet.
        </div>
      )}
    </div>
  );
}
