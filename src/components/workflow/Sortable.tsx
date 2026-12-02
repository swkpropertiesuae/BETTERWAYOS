'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, GripVertical, Trash2 } from '@/components/ui/icons';
import { moveItem } from '@/lib/workflow/playbook';

/**
 * A list you can drag to reorder (mouse), or reorder with the arrow buttons (touch / keyboard).
 * Each row also gets duplicate and delete. `render` draws the row body.
 */
export function SortableList<T>({
  items,
  onChange,
  render,
  keyOf,
  onDuplicate,
  canDelete = () => true,
  empty,
}: {
  items: T[];
  onChange: (next: T[]) => void;
  render: (item: T, index: number, update: (next: T) => void) => React.ReactNode;
  keyOf: (item: T, index: number) => string;
  onDuplicate?: (item: T) => T;
  canDelete?: (item: T) => boolean;
  empty?: React.ReactNode;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  if (!items.length && empty) return <>{empty}</>;
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {items.map((item, i) => (
        <li
          key={keyOf(item, i)}
          onDragOver={(e) => {
            if (drag == null) return;
            e.preventDefault();
            setOver(i);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (drag != null) onChange(moveItem(items, drag, i));
            setDrag(null);
            setOver(null);
          }}
          className={`flex items-start gap-2 rounded-[10px] border bg-[var(--bw-card)] p-2.5 transition ${
            over === i && drag !== i ? 'border-[var(--bw-primary)] shadow-[0_0_0_3px_color-mix(in_srgb,var(--bw-primary)_15%,transparent)]' : 'border-[var(--bw-glass-rim)]'
          } ${drag === i ? 'opacity-50' : ''}`}
        >
          <span
            draggable
            onDragStart={(e) => {
              setDrag(i);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
            title="Drag to reorder"
            className="mt-1.5 cursor-grab text-[var(--bw-muted)] active:cursor-grabbing"
          >
            <GripVertical size={16} />
          </span>
          <div className="min-w-0 flex-1">{render(item, i, (next) => onChange(items.map((x, j) => (j === i ? next : x))))}</div>
          <div className="flex shrink-0 items-center gap-0.5">
            <IconBtn label="Move up" disabled={i === 0} onClick={() => onChange(moveItem(items, i, i - 1))}>
              <ArrowUp size={14} />
            </IconBtn>
            <IconBtn label="Move down" disabled={i === items.length - 1} onClick={() => onChange(moveItem(items, i, i + 1))}>
              <ArrowDown size={14} />
            </IconBtn>
            {onDuplicate ? (
              <IconBtn label="Duplicate" onClick={() => onChange([...items.slice(0, i + 1), onDuplicate(item), ...items.slice(i + 1)])}>
                <Copy size={14} />
              </IconBtn>
            ) : null}
            {canDelete(item) ? (
              <IconBtn
                label="Delete"
                danger
                onClick={() => {
                  if (window.confirm('Delete this item?')) onChange(items.filter((_, j) => j !== i));
                }}
              >
                <Trash2 size={14} />
              </IconBtn>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-7 place-items-center rounded-full border-0 bg-transparent transition disabled:opacity-30 ${
        danger ? 'text-[var(--bw-danger)] hover:bg-[var(--bw-danger-tint)]' : 'text-[var(--bw-muted)] hover:bg-[var(--bw-primary-tint)] hover:text-[var(--bw-ink)]'
      } cursor-pointer disabled:cursor-default`}
    >
      {children}
    </button>
  );
}

/** Inline text input that looks like plain text until focused. */
export function InlineText({ value, onChange, placeholder, className = '' }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <input
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full rounded-[6px] border border-transparent bg-transparent px-1.5 py-1 text-[13px] text-[var(--bw-ink)] outline-none hover:border-[var(--bw-line-strong)] focus:border-[var(--bw-primary)] focus:bg-[var(--bw-card)] ${className}`}
    />
  );
}

/** Small toggle chips for picking several values. */
export function ChipPicker<T extends string>({ value, options, labels, onChange }: { value: T[]; options: readonly T[]; labels: Record<T, string>; onChange: (v: T[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            className={`h-6 cursor-pointer rounded-[6px] border px-2 text-[11px] font-semibold transition ${
              on ? 'border-[var(--bw-primary)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)]' : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
            }`}
          >
            {labels[o]}
          </button>
        );
      })}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: string; badge?: string | number }[] }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto rounded-[8px] border border-[var(--bw-line)] bg-[var(--bw-card)] p-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[6px] border-0 px-3 text-[12.5px] font-semibold transition ${
            value === t.id ? 'bg-[var(--bw-primary)] text-white' : 'bg-transparent text-[var(--bw-muted)] hover:bg-[var(--bw-soft)] hover:text-[var(--bw-ink)]'
          }`}
        >
          {t.label}
          {t.badge != null && t.badge !== '' ? (
            <span className={`rounded-[5px] px-1.5 text-[10.5px] ${value === t.id ? 'bg-black/20 text-white' : 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)]'}`}>{t.badge}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function DeviceBanner() {
  return (
    <div className="rounded-[10px] border border-[var(--bw-warning-line)] bg-[var(--bw-warning-tint)] px-4 py-2.5 text-[12.5px] font-semibold text-[var(--bw-warning)]">
      Server not reachable — changes are kept on this device only until you are back online.
    </div>
  );
}
