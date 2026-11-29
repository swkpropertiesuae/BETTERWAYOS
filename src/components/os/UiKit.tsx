'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Landmark, WalletCards } from '@/components/ui/icons';

export function fmtAed(amount: number | string | null | undefined, compact = false): string {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) return 'AED 0';
  if (compact) {
    if (Math.abs(n) >= 1_000_000) return `AED ${(n / 1_000_000).toFixed(2)}M`;
    if (Math.abs(n) >= 1_000) return `AED ${(n / 1_000).toFixed(0)}K`;
  }
  return `AED ${Math.round(n).toLocaleString('en-US')}`;
}

export function StatusPill({
  label,
  tone = 'emerald',
}: {
  label: string;
  tone?: 'emerald' | 'gold' | 'navy' | 'red' | 'blue' | 'slate';
}) {
  const cls: Record<string, string> = {
    emerald: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)] dark:bg-[var(--bw-primary-tint)] dark:text-[var(--bw-primary-bright)] dark:border-[var(--bw-primary-line)]',
    gold: 'bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)] border-[var(--bw-gold-soft)] dark:bg-[var(--bw-gold-tint)] dark:text-[var(--bw-gold-soft)] dark:border-[var(--bw-gold-deep)]',
    navy: 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] border-[var(--bw-panel-line)]',
    red: 'bg-[var(--bw-danger-tint)] text-[var(--bw-danger)] border-[var(--bw-danger-line)] dark:bg-[var(--bw-danger-tint)] dark:text-[var(--bw-danger-soft)] dark:border-[var(--bw-danger-line)]',
    blue: 'bg-[var(--bw-soft)] text-[var(--bw-info)] border-[var(--bw-info-line)] dark:bg-[var(--bw-soft)] dark:text-[var(--bw-info-soft)] dark:border-[var(--bw-line)]',
    slate: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)] dark:bg-[var(--bw-soft)] dark:text-[var(--bw-reverse-muted)] dark:border-[var(--bw-line)]',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-[5px] text-[11px] font-semibold border whitespace-nowrap ${cls[tone] || cls.slate}`}>
      {label}
    </span>
  );
}

export function StaffAvatar({
  name,
  avatarUrl,
  initials,
  size = 'md',
}: {
  name: string;
  avatarUrl?: string | null;
  initials: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dims = size === 'sm' ? 'size-8 text-xs' : size === 'lg' ? 'size-13 text-base' : 'size-10 text-xs';
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${dims} rounded-lg object-cover object-top border border-[var(--bw-gold)]/60 shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${dims} rounded-lg bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] border border-[var(--bw-gold)]/45 font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}

/** Architectural Oxford Midnight Navy Executive Panel (Flat Private-Banking Discipline) */
export function GlossyBlackCard({
  children,
  className = '',
  accent = 'emerald',
}: {
  children: React.ReactNode;
  className?: string;
  accent?: 'emerald' | 'gold' | 'dual';
}) {
  const topBorder =
    accent === 'gold'
      ? 'border-t-[var(--bw-gold)]'
      : accent === 'emerald'
        ? 'border-t-[var(--bw-primary-mid)]'
        : 'border-t-[var(--bw-gold)]';

  return (
    <div className={`bw-glossy-black ${topBorder} ${className}`}>
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/** Institutional Action Link */
export function ShineLink({
  href,
  children,
  variant = 'obsidian',
  className = '',
  showArrow = true,
}: {
  href: string;
  children: React.ReactNode;
  variant?: 'obsidian' | 'emerald' | 'gold' | 'outline';
  className?: string;
  showArrow?: boolean;
}) {
  const map = {
    obsidian: 'bw-btn bw-btn-obsidian',
    emerald: 'bw-btn bw-btn-primary',
    gold: 'bw-btn bw-btn-gold',
    outline: 'bw-btn bw-btn-outline',
  };
  return (
    <Link href={href} className={`group ${map[variant]} ${className}`}>
      <span>{children}</span>
      {showArrow && <ArrowRight size={14} className="transition-transform duration-150 group-hover:translate-x-0.5" />}
    </Link>
  );
}

export function PageHeader({
  eyebrow,
  title,
  accent,
  subtitle,
  actions,
}: {
  eyebrow: string;
  title: string;
  accent?: string;
  subtitle: string;
  backHref?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--bw-line)]">
      <div className="space-y-1 max-w-3xl">
        <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--bw-primary)] dark:text-[var(--bw-gold-soft)]">
          <span className="w-2 h-0.5 bg-[var(--bw-gold)]" />
          {eyebrow}
        </div>
        <h1 className="font-display text-xl sm:text-[26px] font-extrabold tracking-[-0.025em] leading-[1.16] text-[var(--bw-ink)]">
          {title}{' '}
          {accent && <span className="text-[var(--bw-primary)] dark:text-[var(--bw-gold-soft)]">{accent}</span>}
        </h1>
        <p className="text-xs sm:text-[13px] text-[var(--bw-muted)] leading-relaxed">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

/** Enterprise Odoo/Zoho KPI Tile with High-Contrast Accent Strip */
export function MetricTile({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'navy' | 'emerald' | 'gold' | 'red';
}) {
  const styles: Record<string, { wrap: string; bar: string; val: string }> = {
    navy: {
      wrap: 'bg-[var(--bw-card)] border-[var(--bw-line)]',
      bar: 'bg-[var(--bw-panel)] dark:bg-[var(--bw-gold-soft)]',
      val: 'text-[var(--bw-ink)]',
    },
    emerald: {
      wrap: 'bg-[var(--bw-card)] border-[var(--bw-line)]',
      bar: 'bg-[var(--bw-primary)] dark:bg-[var(--bw-primary-bright)]',
      val: 'text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)]',
    },
    gold: {
      wrap: 'bg-[var(--bw-card)] border-[var(--bw-line)]',
      bar: 'bg-[var(--bw-gold)]',
      val: 'text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-soft)]',
    },
    red: {
      wrap: 'bg-[var(--bw-danger-tint)] dark:bg-[var(--bw-danger-tint)] border-[var(--bw-danger-line)] dark:border-[var(--bw-danger-line)]',
      bar: 'bg-[var(--bw-danger)]',
      val: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]',
    },
    default: {
      wrap: 'bg-[var(--bw-card)] border-[var(--bw-line)]',
      bar: 'bg-[var(--bw-muted)]',
      val: 'text-[var(--bw-ink)]',
    },
  };
  const s = styles[tone] || styles.default;

  return (
    <div className={`relative overflow-hidden rounded-[var(--bw-card-radius,10px)] border p-4 shadow-[var(--bw-shadow-raised)] ${s.wrap}`}>
      <span className={`absolute inset-y-0 start-0 w-[3px] ${s.bar}`} aria-hidden />
      <div className="ps-1.5 space-y-1">
        <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">{label}</div>
        <div className={`font-display text-xl sm:text-[24px] font-extrabold font-mono-num tracking-[-0.025em] leading-tight ${s.val}`}>
          {value}
        </div>
        {hint && <div className="text-[11px] text-[var(--bw-muted)] truncate">{hint}</div>}
      </div>
    </div>
  );
}

/** Flat Institutional Loan-Book Ledger Card */
export function WalletLoanCard({
  label,
  amount,
  subLabel,
  footerLeft,
  footerHref,
  footerLinkLabel,
}: {
  label: string;
  amount: string;
  subLabel?: string;
  footerLeft: string;
  footerHref: string;
  footerLinkLabel: string;
}) {
  return (
    <section className="bw-cash-card">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-2 font-bold text-[var(--bw-gold-soft)]">
          <Landmark size={15} className="text-[var(--bw-primary-bright)]" /> {label}
        </span>
        <div className="flex items-center gap-2">
          <img src="/brand/betterway-icon.svg" alt="" aria-hidden className="size-5" />
          <WalletCards size={16} strokeWidth={1.6} className="text-[var(--bw-gold)]" />
        </div>
      </div>
      <div className="my-4">
        <div className="font-display text-2xl sm:text-[32px] font-extrabold tracking-[-0.03em] font-mono-num leading-none text-white">
          {amount}
        </div>
        {subLabel && <div className="text-xs text-[var(--bw-reverse-muted)] mt-1.5 font-medium">{subLabel}</div>}
      </div>
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/12 text-[11px] text-[var(--bw-reverse-muted)]">
        <span className="font-semibold">{footerLeft}</span>
        <Link
          href={footerHref}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 hover:bg-[var(--bw-gold)] text-[var(--bw-gold-soft)] hover:text-[var(--bw-panel)] font-bold transition"
        >
          {footerLinkLabel} <ArrowUpRight size={13} />
        </Link>
      </div>
    </section>
  );
}
