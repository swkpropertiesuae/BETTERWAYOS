'use client';

import React, { useEffect } from 'react';
import { X } from '@/components/ui/icons';
import type { CustomField } from '@/lib/office/types';

/* Small Fernly-styled form primitives shared by the office screens. */

export const inputCls =
  'h-10 w-full rounded-xl border-[1.5px] border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 text-[13.5px] text-[var(--bw-ink)] outline-none transition-[border-color,box-shadow] focus:border-[var(--bw-primary)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--bw-primary)_18%,transparent)]';

export function Field({ label, children, hint, className = '' }: { label: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`grid min-w-0 gap-1 text-[12px] font-semibold text-[var(--bw-muted)] ${className}`}>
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
    <section className="rounded-[var(--bw-card-radius)] border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 shadow-[var(--bw-shadow-raised)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="m-0 text-[14px] font-semibold tracking-[-0.01em] text-[var(--bw-ink)]">{title}</h3>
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
      ? 'text-white bg-[linear-gradient(180deg,var(--bw-primary),var(--bw-primary-ink))] hover:brightness-110'
      : tone === 'danger'
        ? 'text-[var(--bw-danger)] bg-[var(--bw-danger-tint)] border border-[var(--bw-danger-line)] hover:brightness-95'
        : 'text-[var(--bw-ink)] bg-[var(--bw-card)] shadow-[inset_0_0_0_1.5px_var(--bw-line-strong)] hover:bg-[var(--bw-primary-tint)]';
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition disabled:opacity-50 ${small ? 'h-8 px-3 text-[12px]' : 'h-10 px-4 text-[13px]'} ${t}`}
    >
      {children}
    </button>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[120] grid place-items-center overflow-y-auto p-3 sm:p-6 no-print" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 cursor-default bg-[rgb(13_24_17/0.45)] backdrop-blur-[3px] border-0" />
      <div className={`relative w-full ${wide ? 'max-w-6xl' : 'max-w-2xl'} max-h-[92dvh] overflow-y-auto rounded-[22px] bg-[var(--bw-bg)] p-4 sm:p-6 shadow-[0_30px_80px_-20px_rgb(19_26_21/0.45)]`}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="m-0 text-[20px] font-semibold tracking-[-0.03em] text-[var(--bw-ink)]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full border-0 bg-[var(--bw-card)] text-[var(--bw-muted)] hover:text-[var(--bw-ink)]">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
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
  return <p className="rounded-[14px] px-3 py-6 text-center text-[13px] text-[var(--bw-muted)] shadow-[inset_0_0_0_1.5px_var(--bw-line)]">{children}</p>;
}

export function Pill({ children, tone = 'slate' }: { children: React.ReactNode; tone?: 'green' | 'amber' | 'red' | 'blue' | 'slate' }) {
  const c = {
    green: 'text-[var(--bw-primary-ink)] bg-[var(--bw-primary-tint)]',
    amber: 'text-[var(--bw-warning)] bg-[var(--bw-warning-tint)]',
    red: 'text-[var(--bw-danger)] bg-[var(--bw-danger-tint)]',
    blue: 'text-[var(--bw-info)] bg-[var(--bw-info-tint)]',
    slate: 'text-[var(--bw-body)] bg-[var(--bw-soft)]',
  }[tone];
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold shadow-[inset_0_0_0_1px_currentColor] ${c}`}>{children}</span>;
}
