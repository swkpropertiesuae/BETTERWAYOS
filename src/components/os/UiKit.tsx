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
    emerald: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)] dark:text-[var(--bw-primary-bright)]',
    gold: 'bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)] border-[var(--bw-gold-line)] dark:text-[var(--bw-gold-soft)]',
    navy: 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] border-[var(--bw-panel-line)]',
    red: 'bg-[var(--bw-danger-tint)] text-[var(--bw-danger)] border-[var(--bw-danger-line)] dark:text-[var(--bw-danger-soft)]',
    blue: 'bg-[var(--bw-info-tint)] text-[var(--bw-info)] border-[var(--bw-info-line)] dark:text-[var(--bw-info-soft)]',
    slate: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cls[tone] || cls.slate}`}>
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
      className={`${dims} rounded-full bg-[linear-gradient(135deg,var(--fy-700),var(--fy-950))] text-[#f2f8f4] ring-2 ring-[var(--bw-primary-line)] font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
}

/** Fernly Deep Forest Executive Panel */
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
    <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--bw-line)]">
      <div className="space-y-1 max-w-3xl">
        <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--bw-primary)] dark:text-[var(--bw-primary-bright)]">
          <span className="size-1.5 rounded-full bg-[var(--bw-primary)]" />
          {eyebrow}
        </div>
        <h1 className="font-display text-2xl sm:text-[32px] font-semibold tracking-[-0.03em] leading-[1.12] text-[var(--bw-ink)]">
          {title}{' '}
          {accent && <span className="text-[var(--bw-primary)] dark:text-[var(--bw-primary-bright)]">{accent}</span>}
        </h1>
        <p className="text-[13px] sm:text-[14px] text-[var(--bw-muted)] leading-relaxed">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

/** Unified Fernly KPI Stat Card */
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
  const styles: Record<string, { wrap: string; dot: string; val: string; sub: string }> = {
    navy: {
      wrap: 'bw-glossy-black border-transparent',
      dot: 'bg-[var(--bw-primary-bright)]',
      val: 'text-[#f1f8f3]',
      sub: 'text-[#b9e6cb]',
    },
    emerald: {
      wrap: 'bg-[var(--bw-card)] border-[var(--bw-line)]',
      dot: 'bg-[var(--bw-primary)]',
      val: 'text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)]',
      sub: 'text-[var(--bw-muted)]',
    },
    gold: {
      wrap: 'bg-[var(--bw-card)] border-[var(--bw-line)]',
      dot: 'bg-[var(--bw-gold)]',
      val: 'text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-soft)]',
      sub: 'text-[var(--bw-muted)]',
    },
    red: {
      wrap: 'bg-[var(--bw-danger-tint)] border-[var(--bw-danger-line)]',
      dot: 'bg-[var(--bw-danger)]',
      val: 'text-[var(--bw-danger)] dark:text-[var(--bw-danger-soft)]',
      sub: 'text-[var(--bw-danger)]',
    },
    default: {
      wrap: 'bg-[var(--bw-card)] border-[var(--bw-line)]',
      dot: 'bg-[var(--bw-muted)]',
      val: 'text-[var(--bw-ink)]',
      sub: 'text-[var(--bw-muted)]',
    },
  };
  const s = styles[tone] || styles.default;

  return (
    <div className={`relative overflow-hidden rounded-[var(--bw-card-radius,20px)] border p-4 sm:p-5 shadow-[var(--bw-shadow-raised)] transition-transform duration-200 hover:-translate-y-0.5 ${s.wrap}`}>
      <div className="relative z-10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${isHero ? 'text-[#c8e7d4]' : 'text-[var(--bw-muted)]'}`}>
            {label}
          </span>
          <span className={`size-2 rounded-full ${s.dot}`} aria-hidden />
        </div>
        <div className={`font-display text-2xl sm:text-[30px] font-semibold font-mono-num tracking-[-0.035em] leading-none ${s.val}`}>
          {value}
        </div>
        {hint && <div className={`text-[12px] truncate ${s.sub}`}>{hint}</div>}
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
