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
    emerald: 'bg-[rgba(27,148,116,0.12)] text-[var(--bw-primary-hover)] border-[rgba(27,148,116,0.16)] dark:bg-[rgba(82,184,154,0.16)] dark:text-[var(--bw-primary-bright)] dark:border-[rgba(82,184,154,0.22)]',
    gold: 'bg-[rgba(198,159,66,0.16)] text-[var(--bw-gold-deep)] border-[rgba(198,159,66,0.24)] dark:bg-[rgba(212,174,82,0.18)] dark:text-[var(--bw-gold-soft)] dark:border-[rgba(212,174,82,0.28)]',
    navy: 'bg-[rgba(22,90,72,0.16)] text-[var(--bw-ink)] border-[rgba(22,90,72,0.20)] dark:bg-[rgba(82,184,154,0.18)] dark:text-[var(--bw-primary-bright)] dark:border-[rgba(82,184,154,0.24)]',
    red: 'bg-[rgba(180,62,62,0.13)] text-[var(--bw-danger)] border-[rgba(180,62,62,0.20)] dark:bg-[rgba(243,145,145,0.14)] dark:text-[var(--bw-danger-soft)] dark:border-[rgba(243,145,145,0.24)]',
    blue: 'bg-[var(--bw-info-tint)] text-[var(--bw-info)] border-[var(--bw-info-line)] dark:text-[var(--bw-info-soft)]',
    slate: 'bg-[var(--bw-card)] text-[var(--bw-body)] border-[var(--bw-glass-rim)] dark:bg-white/[0.07] dark:border-white/10',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${cls[tone] || cls.slate}`}>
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
        className={`${dims} rounded-full object-cover object-top ring-2 ring-[var(--bw-primary-line)] shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${dims} rounded-full bg-[var(--bw-primary)] text-white ring-2 ring-[var(--bw-primary-line)] font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}

/** Corbel MortgageUAE Emerald Feature Panel */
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

/** Corbel Pill Action Link */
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
    <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--bw-glass-rim)]">
      <div className="space-y-1 max-w-3xl">
        <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--bw-primary)] dark:text-[var(--bw-primary-bright)]">
          <span className="size-1.5 rounded-full bg-[var(--bw-primary)]" />
          {eyebrow}
        </div>
        <h1 className="font-display text-2xl sm:text-[30px] font-extrabold tracking-[-0.03em] leading-[1.12] text-[var(--bw-ink)]">
          {title}{' '}
          {accent && <span className="text-[var(--bw-primary)] dark:text-[var(--bw-primary-bright)]">{accent}</span>}
        </h1>
        <p className="text-[13px] text-[var(--bw-muted)] leading-relaxed">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

/** Corbel MortgageUAE Tinted Glass KPI Stat Tile */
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
  const isHero = tone === 'navy';
  const styles: Record<string, { wrap: string; dot: string; val: string; sub: string; lbl: string }> = {
    navy: {
      wrap: 'bw-glossy-black border-transparent',
      dot: 'bg-[var(--bw-primary-bright)]',
      lbl: 'text-[var(--bw-gold-soft)]',
      val: 'text-[var(--bw-on-panel)]',
      sub: 'text-[var(--bw-primary-bright)]',
    },
    emerald: {
      wrap: 'bg-[var(--bw-tile-1)] border-white/80 dark:border-white/10',
      dot: 'bg-[var(--bw-primary)]',
      lbl: 'text-[var(--bw-body)] dark:text-[var(--bw-primary-bright)]',
      val: 'text-[var(--bw-ink)] dark:text-[var(--bw-on-panel)]',
      sub: 'text-[var(--bw-muted)] dark:text-[var(--bw-reverse-muted)]',
    },
    gold: {
      wrap: 'bg-[var(--bw-tile-3)] border-white/80 dark:border-white/10',
      dot: 'bg-[var(--bw-gold)]',
      lbl: 'text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-soft)]',
      val: 'text-[var(--bw-ink)] dark:text-[var(--bw-on-panel)]',
      sub: 'text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-line)]',
    },
    red: {
      wrap: 'bg-[var(--bw-danger-tint)] border-[var(--bw-danger-line)]',
      dot: 'bg-[var(--bw-danger)]',
      lbl: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]',
      val: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]',
      sub: 'text-[var(--bw-danger)]/85',
    },
    default: {
      wrap: 'bg-[var(--bw-tile-2)] border-white/80 dark:border-white/10',
      dot: 'bg-[var(--bw-primary)]',
      lbl: 'text-[var(--bw-body)] dark:text-[var(--bw-primary-bright)]',
      val: 'text-[var(--bw-ink)] dark:text-[var(--bw-on-panel)]',
      sub: 'text-[var(--bw-muted)] dark:text-[var(--bw-reverse-muted)]',
    },
  };
  const s = styles[tone] || styles.default;

  return (
    <div
      className={`relative overflow-hidden rounded-lg border p-4 sm:p-5 shadow-[0_12px_26px_-16px_rgba(17,76,60,0.16),inset_0_1px_0_rgba(255,255,255,0.72)] dark:shadow-[0_12px_24px_-16px_rgba(0,0,0,0.6)] transition-transform duration-200 hover:-translate-y-0.5 ${s.wrap}`}
    >
      <div className="relative z-10 flex flex-col justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-[11px] font-bold uppercase tracking-[0.1em] ${s.lbl}`}>
            {label}
          </span>
          <span className={`size-2 rounded-full ${s.dot}`} aria-hidden />
        </div>
        <div className={`font-display text-2xl sm:text-[28px] font-extrabold font-mono-num tracking-[-0.03em] leading-none ${s.val}`}>
          {value}
        </div>
        {hint && (
          <div className={`text-[11.5px] font-medium truncate ${isHero ? s.sub : s.sub}`}>
            {hint}
          </div>
        )}
      </div>
    </div>
  );
}

/** Corbel Loan-Book Feature Ledger Card */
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
          className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white font-bold transition"
        >
          {footerLinkLabel} <ArrowUpRight size={13} />
        </Link>
      </div>
    </section>
  );
}
