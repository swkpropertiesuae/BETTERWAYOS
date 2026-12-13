'use client';

import React from 'react';
import { useDialogBehaviour } from '@/components/ui/use-dialog';
import { createPortal } from 'react-dom';
import { X } from '@/components/ui/icons';
import type { CustomField } from '@/lib/office/types';

/* Corbel MortgageUAE frosted glass & pill primitives shared across all OS screens. */

export const inputCls =
  'h-10 w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 text-[13px] text-[var(--bw-ink)] outline-none transition-[border-color,box-shadow,background-color] focus:border-[var(--bw-primary)] focus:shadow-[0_0_0_3px_rgba(14,105,84,0.16)]';

export function Field({ label, children, hint, className = '' }: { label: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`grid min-w-0 gap-1.5 text-[12px] font-bold text-[var(--bw-muted)] ${className}`}>
      {label}
      {children}
      {hint ? <span className="text-[11px] font-medium text-[var(--bw-danger)]">{hint}</span> : null}
    </label>
  );
}

export function Text({ value, onChange, type = 'text', placeholder, ...rest }: { value: string | number; onChange: (v: string) => void; type?: string; placeholder?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <input {...rest} type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={inputCls} />;
}

export function Area({ value, onChange, rows = 3, placeholder }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  return <textarea rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`${inputCls} h-auto py-2 leading-relaxed`} />;
}

export function Pick<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: readonly T[] | T[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)} className={inputCls}>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

export function Section({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="bw-card p-5">
      <div className="mb-3.5 pb-2.5 border-b border-[var(--bw-line)]/80 flex items-center justify-between gap-2">
        <h3 className="m-0 font-display text-[14.5px] font-bold tracking-[-0.02em] text-[var(--bw-ink)] flex items-center gap-2">
          <span className="inline-block h-3.5 w-[2.5px] rounded-full bg-[var(--bw-gold)]" aria-hidden />
          {title}
        </h3>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Btn({
  children,
  onClick,
  tone = 'ghost',
  type = 'button',
  disabled,
  title,
  small,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  tone?: 'primary' | 'ghost' | 'danger';
  type?: 'button' | 'submit';
  disabled?: boolean;
  title?: string;
  small?: boolean;
}) {
  const t =
    tone === 'primary'
      ? 'text-white bg-[linear-gradient(180deg,rgba(255,255,255,0.16),transparent_50%),linear-gradient(135deg,#053529,#0a5543_55%,#0e6954)] border border-[rgba(215,177,88,0.42)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_10px_22px_-10px_rgba(5,53,41,0.55)] hover:border-[#d7b158] hover:-translate-y-px'
      : tone === 'danger'
        ? 'text-[#9b1f1c] dark:text-[#f39191] bg-[#fdf0ef] dark:bg-[rgba(243,145,145,0.14)] border border-[#f3c6c3] dark:border-[rgba(243,145,145,0.28)] hover:brightness-95'
        : 'text-[var(--bw-ink)] bg-[var(--bw-card)] border border-[var(--bw-line-strong)] hover:bg-[var(--bw-soft)] hover:border-[var(--bw-primary)] dark:hover:border-[var(--bw-gold)]';
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-bold transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50 ${small ? 'h-8 px-3.5 text-[11.5px]' : 'h-9 px-4 text-[12.5px]'} ${t}`}
    >
      {children}
    </button>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const panelRef = useDialogBehaviour<HTMLDivElement>(onClose);
  const content = (
    <div className="fixed inset-0 z-[125] grid place-items-end sm:place-items-center p-0 sm:p-6 no-print" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 cursor-default bg-[#0b1320]/45 backdrop-blur-[2px] border-0" />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative flex w-full ${wide ? 'sm:max-w-6xl' : 'sm:max-w-2xl'} max-h-[calc(100dvh-env(safe-area-inset-top)-12px)] sm:max-h-[92dvh] flex-col overflow-hidden rounded-t-[22px] sm:rounded-[22px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] shadow-[0_32px_76px_-22px_rgba(11,19,32,0.35)] outline-none`}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--bw-line)] bg-[var(--bw-card)] px-4 py-3 sm:px-6">
          <h2 className="m-0 min-w-0 font-display text-[17px] sm:text-[19px] font-bold tracking-[-0.025em] text-[var(--bw-ink)] break-words">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 shrink-0 place-items-center rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[var(--bw-muted)] hover:text-[var(--bw-ink)] cursor-pointer transition"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">{children}</div>
      </div>
    </div>
  );
  if (typeof document !== 'undefined') return createPortal(content, document.body);
  return content;
}

/** Renders the Owner's extra fields for a form, grouped under their section headings. */
export function CustomFieldInputs({ fields, values, onChange }: { fields: CustomField[]; values: Record<string, string>; onChange: (next: Record<string, string>) => void }) {
  if (!fields.length) return null;
  const sections = [...new Set(fields.map((f) => f.section || 'Additional details'))];
  return (
    <>
      {sections.map((sec) => (
        <Section key={sec} title={sec}>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields
              .filter((f) => (f.section || 'Additional details') === sec)
              .map((f) => {
                const v = values[f.key] ?? '';
                const set = (x: string) => onChange({ ...values, [f.key]: x });
                return (
                  <Field key={f.key} label={f.label} className={f.type === 'textarea' ? 'sm:col-span-2' : ''}>
                    {f.type === 'textarea' ? (
                      <Area value={v} onChange={set} />
                    ) : f.type === 'select' ? (
                      <Pick value={v} onChange={set} options={['', ...(f.options ?? [])]} />
                    ) : (
                      <Text value={v} onChange={set} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} />
                    )}
                  </Field>
                );
              })}
          </div>
        </Section>
      ))}
    </>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-4 py-6 text-center text-[13px] text-[var(--bw-muted)]">{children}</p>;
}

export function Pill({ children, tone = 'slate' }: { children: React.ReactNode; tone?: 'green' | 'amber' | 'red' | 'blue' | 'slate' }) {
  const c = {
    green: 'text-[#0a4a3e] bg-[#edf7f4] border border-[#c5e4da] dark:text-[#8adbc4] dark:bg-[rgba(23,147,115,0.16)] dark:border-[rgba(82,184,154,0.28)]',
    amber: 'text-[#8a6518] bg-[#faf5e8] border border-[#e6d6aa] dark:text-[#ecd9a2] dark:bg-[rgba(215,177,88,0.16)] dark:border-[rgba(215,177,88,0.30)]',
    red: 'text-[#9b1f1c] bg-[#fdf0ef] border border-[#f3c6c3] dark:text-[#f39191] dark:bg-[rgba(243,145,145,0.14)] dark:border-[rgba(243,145,145,0.26)]',
    blue: 'text-[var(--bw-info)] bg-[var(--bw-info-tint)] border border-[var(--bw-info-line)] dark:text-[var(--bw-info-soft)]',
    slate: 'text-[var(--bw-body)] bg-[var(--bw-soft)] dark:bg-white/[0.08] border border-[var(--bw-line)]',
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${c}`}>{children}</span>;
}
