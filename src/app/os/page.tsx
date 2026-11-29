'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Crown,
  GripVertical,
  KanbanSquare,
  Lock,
  Palette,
  Pin,
  PinOff,
  Search,
  Users,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, GlossyBlackCard, StaffAvatar } from '@/components/os/UiKit';
import { AppIcon } from '@/components/os/AppIcon';
import { LiveBankMarquee } from '@/components/os/LiveBankMarquee';
import { useInstantApi } from '@/lib/client-cache';
import { getExtensionForEmail } from '@/lib/sip-store';

interface OsAppTile {
  key: string;
  label: string;
  badge: string;
  badgeCls: string;
  iconBg: string;
  desc: string;
  href: string;
  visible: boolean;
}

export default function OsApplicationsLauncherPage() {
  const { user, uiConfig, setUiConfig, setCustomizerOpen, toast } = useOs();
  const [filter, setFilter] = useState('');
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const { data: overview } = useInstantApi<{
    kpis?: {
      loanBookAed: number;
      expectedDsaAed: number;
      todayEnquiriesCount: number;
      checkedInCount: number;
      totalStaffCount: number;
      pendingApprovalsCount: number;
    };
  }>('/api/v1/dashboard/overview');

  const kpis = overview?.kpis;
  const isOwner = Boolean(user?.isOwner);
  const isOwnerOrAdmin = user?.role === 'OWNER' || user?.role === 'OFFICE_ADMIN';
  const hasPipelineAccess = user?.role !== 'HR_MANAGER' && user?.role !== 'IT_MARKETING';
  const hasWebsiteAccess = isOwnerOrAdmin || user?.role === 'IT_MARKETING';
  const isShabib = Boolean(user?.email?.toLowerCase().includes('shabib'));
  const placeTitle = isShabib ? "Shabib's Place" : "Warda's Place";
  const cornerTitle = isShabib ? "Shabib's Corner" : "Warda's Corner";

  const apps: OsAppTile[] = [
    {
      key: 'place',
      label: placeTitle,
      badge: 'Owner Daily Ops',
      badgeCls: 'bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)] border-[var(--bw-gold-soft)]',
      iconBg: 'bg-[var(--bw-gold-deep)] text-white',
      desc: 'Daily UAE mortgage operations: Team & To-Do, Next Day Plan & Daily Report, GPS Field Meetings, APL Brochures, Word/JPEG Forms, 5-Track Disbursals & DSA',
      href: '/os/place',
      visible: isOwner,
    },
    {
      key: 'corner',
      label: cornerTitle,
      badge: 'Owner Private HQ',
      badgeCls: 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] border-[var(--bw-panel-line)]',
      iconBg: 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] border border-[var(--bw-gold)]/45',
      desc: `${isShabib ? "Shabib's" : "Warda's"} Client — Privacy Fast Track, 1–12 Priority Kanban, Batch Sheet Upload, Owner Approvals (1-of-2 & 2-of-2) & Consolidated VAT`,
      href: '/os/corner',
      visible: isOwner,
    },
    {
      key: 'command-center',
      label: 'Command Center',
      badge: 'Live Operations',
      badgeCls: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
      iconBg: 'bg-[var(--bw-panel)] text-white',
      desc: 'Live daily enquiry ticker, 12-stage lead counts, critical alerts, office attendance & field GPS radar',
      href: '/os/command-center',
      visible: hasPipelineAccess,
    },
    {
      key: 'dashboard',
      label: 'Dashboard',
      badge: 'Daily Pulse',
      badgeCls: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)]',
      iconBg: 'bg-[var(--bw-primary)] text-white',
      desc: 'Loan book, commissions, 12-stage funnel, My Tasks Today, Team Task Monitor & Assigned Clients',
      href: '/os/dashboard',
      visible: true,
    },
    {
      key: 'master-log',
      label: 'Master Log (CORE)',
      badge: 'Owner Registry',
      badgeCls: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)]',
      iconBg: 'bg-[var(--bw-primary)] text-white',
      desc: '22 headquarters registries: Communities, Developers, Oud Metha Geofence, Departments, COA, VAT, 24 Banks',
      href: '/os/master-log',
      visible: isOwnerOrAdmin,
    },
    {
      key: 'pipeline',
      label: '12-Step Pipeline',
      badge: '12 Stages',
      badgeCls: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)]',
      iconBg: 'bg-[var(--bw-primary)] text-white',
      desc: 'Exact 1–12 mortgage Kanban from Enquiry, Eligibility, Pick Banks & Papers to NOC, Commission & Care',
      href: '/os/pipeline',
      visible: hasPipelineAccess,
    },
    {
      key: 'coordinator',
      label: 'Coordinator & Logins',
      badge: '32-Col Excel Flow',
      badgeCls: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)]',
      iconBg: 'bg-[var(--bw-primary)] text-[var(--bw-primary-bright)]',
      desc: 'CRM Excel 32-column Logins (7 tx types, 5 loan types, Banks 1/2/3), Docs Full/Incomplete, Valuation, FOL, Disbursed & Payouts',
      href: '/os/coordinator',
      visible: hasPipelineAccess,
    },
    {
      key: 'crm',
      label: 'CRM',
      badge: 'Daily Ledger',
      badgeCls: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
      iconBg: 'bg-[var(--bw-panel-line)] text-white',
      desc: 'Exact daily enquiry ledger (Website, Chat, WhatsApp, Bayut, Referrals), Masked Client Vault & follow-up calls',
      href: '/os/crm',
      visible: hasPipelineAccess,
    },
    {
      key: 'mortgage-desk',
      label: 'Mortgage Exclusive Desk',
      badge: '18 Banks + 159 RMs',
      badgeCls: 'bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)] border-[var(--bw-gold-soft)]',
      iconBg: 'bg-[var(--bw-gold-deep)] text-white',
      desc: '3-Bank Auto-Eco Proposal Maker, 60-Sec Matcher & Policy Finder, 2026 18-Bank Matrix, 159 Direct RMs, CBUAE/CC/CTO & Valuations',
      href: '/os/mortgage-desk',
      visible: hasPipelineAccess,
    },
    {
      key: 'calculators',
      label: 'Calculators & Tools',
      badge: '12 UAE Tools',
      badgeCls: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)]',
      iconBg: 'bg-[var(--bw-panel-deep)] text-[var(--bw-primary-bright)]',
      desc: 'All 12 UAE Mortgage Calculators: EMI, 50% DBR, DLD/ADM Cash-to-Close, Buyout/Equity, Prepayment, Rent vs Buy, Yield/DSCR, EIBOR Shock & Golden Visa',
      href: '/os/calculators',
      visible: true,
    },
    {
      key: 'sales',
      label: 'Sales & Services',
      badge: 'Quotes & Partners',
      badgeCls: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
      iconBg: 'bg-[var(--bw-panel)] text-white',
      desc: 'Branded bank comparison proposals, Live Borrower Share Card, Takaful/Wills/Golden Visa cross-sell & RERA Partner Referral Hub',
      href: '/os/sales',
      visible: hasPipelineAccess,
    },
    {
      key: 'vault',
      label: 'Client Document Vault',
      badge: 'Private Storage',
      badgeCls: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
      iconBg: 'bg-[var(--bw-panel)] text-white',
      desc: 'Per-client encrypted Supabase vault: Passport, EID, Visa, Payslips, Salary Cert, 6m Bank, AECB, Form F, Oqood, Title Deed',
      href: '/os/vault',
      visible: hasPipelineAccess,
    },
    {
      key: 'accounts',
      label: 'Accounts',
      badge: 'FTA VAT & GL',
      badgeCls: 'bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)] border-[var(--bw-gold-soft)]',
      iconBg: 'bg-[var(--bw-gold-deep)] text-white',
      desc: 'Double-entry GL, Bank DSA Invoices, UAE 5% VAT 201, PINT-AE XML & Corporate-Account-Only payout guard',
      href: '/os/accounts',
      visible: isOwnerOrAdmin,
    },
    {
      key: 'compliance',
      label: 'Compliance',
      badge: 'CBUAE & PDPL',
      badgeCls: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
      iconBg: 'bg-[var(--bw-panel-raised)] text-white',
      desc: 'CBUAE Joint KFS gate, AML sanctions screening, goAML XML, UAE PDPL audit trail & 2-of-2 Owner Delete Bin',
      href: '/os/compliance',
      visible: isOwnerOrAdmin,
    },
    {
      key: 'website-studio',
      label: 'Website & Social Studio',
      badge: 'Live Sync',
      badgeCls: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)]',
      iconBg: 'bg-[var(--bw-primary)] text-white',
      desc: 'Live two-way control of betterwaymortgages.com (Hot Offers, Bank Rates, Banners, Team) & Social UTM Campaigns',
      href: '/os/website-studio',
      visible: hasWebsiteAccess,
    },
    {
      key: 'employees',
      label: 'Employees & Attendance',
      badge: 'Oud Metha QR',
      badgeCls: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
      iconBg: 'bg-[var(--bw-panel)] text-white',
      desc: '8-member studio roster, 20s Oud Metha Office QR + Geofence check-in, EID/Visa docs, Leave, Salary & MOHRE WPS .SIF',
      href: '/os/employees',
      visible: true,
    },
    {
      key: 'inside',
      label: 'Betterway Inside',
      badge: 'Channels & DMs',
      badgeCls: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)]',
      iconBg: 'bg-[var(--bw-panel-line)] text-white',
      desc: 'Dedicated company channels, 1-on-1 staff DMs, live #attendance-checkin Oud Metha QR feed, mortgage case cards & instant SIP dialing',
      href: '/os/inside',
      visible: true,
    },
    {
      key: 'sip-calls',
      label: 'Betterway SIP Calls',
      badge: 'Cloud PBX + 159 RMs',
      badgeCls: 'bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)] border-[var(--bw-gold-soft)]',
      iconBg: 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] border border-[var(--bw-primary-mid)]/45',
      desc: 'UAE WebRTC SIP Softphone with DTMF keypad, Mute/Hold/Transfer, Extensions 100–108, 1-click 159 Bank RMs speed-dial & CDR call logs',
      href: '/os/sip-calls',
      visible: true,
    },
    {
      key: 'field-gps',
      label: 'Field GPS Services',
      badge: 'Live GPS + SOS',
      badgeCls: 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] border-[var(--bw-primary-line)]',
      iconBg: 'bg-[var(--bw-primary)] text-white',
      desc: 'Track field staff live at Banks, Valuations, Developers & DLD Trustees with GPS pins & 1-Tap SOS alert',
      href: '/os/field-gps',
      visible: true,
    },
    {
      key: 'ai',
      label: 'Underwriting Case Playbook',
      badge: 'Credit Desk Library',
      badgeCls: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
      iconBg: 'bg-[var(--bw-panel-deep)] text-[var(--bw-gold-soft)]',
      desc: '15 years of verified Betterway UAE mortgage structuring playbooks, bank exception precedents & credit desk memos — PDPL redacted',
      href: '/os/ai',
      visible: true,
    },
    {
      key: 'utilities',
      label: 'Utilities & Documents',
      badge: '17-Sheet + 2026 Matrix',
      badgeCls: 'bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)] border-[var(--bw-gold-soft)]',
      iconBg: 'bg-[var(--bw-gold-deep)] text-white',
      desc: '17-Sheet Master Excel & Daily Backup, Recreated 2026 Bank Matrix (.xlsx), Word/JPEG Studio, 9-Language Translator & OCR',
      href: '/os/utilities',
      visible: true,
    },
    {
      key: 'settings',
      label: 'Settings',
      badge: 'System Config',
      badgeCls: 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]',
      iconBg: 'bg-[var(--bw-panel)] text-white',
      desc: 'Oud Metha Wi-Fi/Geofence calibration, Reception QR rules, Website sync HMAC & Corporate IBAN whitelist',
      href: '/os/settings',
      visible: isOwnerOrAdmin,
    },
  ].filter((a) => a.visible);

  const coreApps = apps.filter((a) => a.key !== 'inside' && a.key !== 'sip-calls');
  const myExt = getExtensionForEmail(user?.email);

  const q = filter.trim().toLowerCase();
  const orderIndex = (k: string) => {
    const idx = uiConfig.appOrder.indexOf(k);
    return idx === -1 ? 999 : idx;
  };
  const orderedApps = [...coreApps].sort((a, b) => orderIndex(a.key) - orderIndex(b.key));
  const visibleApps = orderedApps.filter(
    (a) => !q || a.label.toLowerCase().includes(q) || a.desc.toLowerCase().includes(q) || a.badge.toLowerCase().includes(q),
  );
  const pinnedApps = orderedApps.filter((a) => uiConfig.pinnedAppKeys.includes(a.key));

  const togglePin = (e: React.MouseEvent, key: string, label: string) => {
    e.preventDefault();
    e.stopPropagation();
    const exists = uiConfig.pinnedAppKeys.includes(key);
    const next = exists ? uiConfig.pinnedAppKeys.filter((k) => k !== key) : [key, ...uiConfig.pinnedAppKeys];
    setUiConfig({ ...uiConfig, pinnedAppKeys: next });
    toast(exists ? `Unpinned ${label}` : `Pinned ${label} to your top bar`);
  };

  const handleDropApp = (targetKey: string) => {
    if (!draggedKey || draggedKey === targetKey) return;
    const keys = orderedApps.map((a) => a.key);
    const from = keys.indexOf(draggedKey);
    const to = keys.indexOf(targetKey);
    if (from < 0 || to < 0) return;
    const [moved] = keys.splice(from, 1);
    keys.splice(to, 0, moved);
    setDraggedKey(null);
    setUiConfig({ ...uiConfig, appOrder: keys });
    toast('Application order updated');
  };

  return (
    <div className="space-y-5">
      {/* Architectural Oxford Midnight Navy Executive Summary Banner */}
      <GlossyBlackCard className="p-5 sm:p-6 space-y-5" accent="dual">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {user && <StaffAvatar name={user.name} avatarUrl={user.avatarUrl} initials={user.initials} size="lg" />}
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--bw-gold-soft)]">
                <Crown size={11} className="text-[var(--bw-gold)]" /> {isOwner ? `${placeTitle.toUpperCase()} · CO-OWNER CONTROL` : `${(user?.department || 'ADVISORY DESK').toUpperCase()}`}
              </div>
              <h1 className="font-display text-xl sm:text-[26px] font-extrabold tracking-[-0.025em] text-white mt-0.5 leading-tight">
                Welcome back, <span className="text-[var(--bw-primary-bright)]">{user?.name || 'Betterway Team'}</span>
              </h1>
              <p className="text-xs text-slate-300 mt-0.5">
                {user?.designation || 'Mortgage Advisory'} · Al Nasr Plaza, Oud Metha, Dubai · betterwaymortgages.com
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner && (
              <>
                <Link href="/os/place" className="bw-btn bw-btn-gold text-xs py-1.5 min-h-[34px] px-3.5">
                  <Crown size={13} /> Open {placeTitle}
                </Link>
                <Link
                  href="/os/corner"
                  className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/16 border border-[var(--bw-gold)]/45 text-[var(--bw-gold-soft)] text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <Lock size={12} /> {cornerTitle}
                </Link>
              </>
            )}
            {hasPipelineAccess && (
              <Link href="/os/pipeline" className="bw-btn bw-btn-primary text-xs py-1.5 min-h-[34px] px-3.5">
                <KanbanSquare size={13} /> 12-Step Pipeline
              </Link>
            )}
            <Link
              href="/os/employees"
              className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/16 border border-white/15 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Users size={13} /> Check-In ({kpis ? `${kpis.checkedInCount}/${kpis.totalStaffCount}` : '0/9'})
            </Link>
          </div>
        </div>

        {/* 4 Structured Executive KPI Cells */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-lg bg-[var(--bw-panel-deep)] border border-[var(--bw-panel-line)] px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Active Loan Book</div>
            <div className="font-display text-lg sm:text-xl font-extrabold font-mono-num text-white mt-0.5">
              {fmtAed(kpis?.loanBookAed ?? 0, true)}
            </div>
          </div>
          <div className="rounded-lg bg-[var(--bw-panel-deep)] border border-[var(--bw-panel-line)] px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Expected Bank DSA</div>
            <div className="font-display text-lg sm:text-xl font-extrabold font-mono-num text-[var(--bw-primary-bright)] mt-0.5">
              {fmtAed(kpis?.expectedDsaAed ?? 0, true)}
            </div>
          </div>
          <div className="rounded-lg bg-[var(--bw-panel-deep)] border border-[var(--bw-panel-line)] px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Today&apos;s Enquiries (GST)</div>
            <div className="font-display text-lg sm:text-xl font-extrabold font-mono-num text-[var(--bw-primary-bright)] mt-0.5">
              {kpis?.todayEnquiriesCount ?? 0} Logged
            </div>
          </div>
          <div className="rounded-lg bg-[var(--bw-panel-deep)] border border-[var(--bw-panel-line)] px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Pending Owner Approvals</div>
            <div className="font-display text-lg sm:text-xl font-extrabold font-mono-num text-[var(--bw-gold-soft)] mt-0.5">
              {kpis?.pendingApprovalsCount ?? 0} Waiting
            </div>
          </div>
        </div>
      </GlossyBlackCard>

      {/* Dual-Band 18 UAE Bank Rates + CBUAE Benchmarks Marquee */}
      <LiveBankMarquee />

      {/* Dedicated Live Communications Suite — Betterway Inside & SIP Calls */}
      <section aria-label="Betterway Live Communications Suite" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)]">
            <span className="w-2 h-0.5 bg-[var(--bw-primary)]" />
            Live Desk Communications · Team Messaging &amp; UAE Cloud SIP
          </div>
          <span className="text-[11px] font-mono-num font-semibold text-[var(--bw-muted)]">
            Assigned Line: Ext {myExt.ext} · Oud Metha PBX Active
          </span>
        </div>

        <div className="grid md:grid-cols-2 gap-3.5">
          {/* Card 1: Betterway Inside */}
          <Link
            href="/os/inside"
            className="group bw-card p-5 flex flex-col justify-between gap-3.5 border-s-[3px] border-s-[var(--bw-primary)] hover:border-[var(--bw-primary)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="size-11 rounded-lg bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] border border-[var(--bw-panel-line)] flex items-center justify-center shrink-0">
                  <AppIcon name="inside" size={22} />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--bw-primary)] dark:text-[var(--bw-primary-bright)]">
                    Dedicated Messaging Desk
                  </div>
                  <h2 className="font-display text-lg font-extrabold text-[var(--bw-ink)] mt-0.5 truncate">Betterway Inside</h2>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-[var(--bw-primary-tint)] dark:bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)] dark:border-[var(--bw-primary-line)] text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)] text-[10px] font-bold whitespace-nowrap">
                8 Channels · 7 DMs
              </span>
            </div>

            <p className="text-xs text-[var(--bw-muted)] leading-relaxed">
              Private company channels, 1-on-1 staff DMs, automatic Oud Metha Reception QR check-in cards, Mortgage Case sharing, live field pins &amp; reactions.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--bw-line)]">
              <div className="flex flex-wrap gap-1.5 text-[10.5px] font-semibold">
                <span className="px-2 py-0.5 rounded bg-[var(--bw-soft)] text-[var(--bw-body)]">#attendance-checkin</span>
                <span className="px-2 py-0.5 rounded bg-[var(--bw-soft)] text-[var(--bw-body)]">#bank-rm-updates</span>
                {isOwner && <span className="px-2 py-0.5 rounded bg-[var(--bw-gold-tint)] dark:bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-soft)]">#owners-private</span>}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--bw-primary)] dark:text-[var(--bw-primary-bright)]">
                Open Inside <ArrowUpRight size={14} />
              </span>
            </div>
          </Link>

          {/* Card 2: Betterway SIP Calls */}
          <Link
            href="/os/sip-calls"
            className="group bw-card p-5 flex flex-col justify-between gap-3.5 border-s-[3px] border-s-[var(--bw-gold)] hover:border-[var(--bw-gold)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="size-11 rounded-lg bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] border border-[var(--bw-panel-line)] flex items-center justify-center shrink-0">
                  <AppIcon name="sip-calls" size={22} />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-soft)]">
                    UAE Cloud PBX &amp; Softphone
                  </div>
                  <h2 className="font-display text-lg font-extrabold text-[var(--bw-ink)] mt-0.5 truncate">Betterway SIP Calls</h2>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-[var(--bw-gold-tint)] dark:bg-[var(--bw-gold-tint)] border border-[var(--bw-gold-soft)] dark:border-[var(--bw-gold-deep)] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-soft)] text-[10px] font-bold whitespace-nowrap">
                Ext {myExt.ext} · 159 Bank RMs
              </span>
            </div>

            <p className="text-xs text-[var(--bw-muted)] leading-relaxed">
              Browser WebRTC SIP dialpad with DTMF audio tones, Mute/Hold/Blind Transfer, CBUAE call audit, internal Extensions 100–108 &amp; 1-click speed-dial across 159 UAE Bank RMs.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--bw-line)]">
              <div className="flex flex-wrap gap-1.5 text-[10.5px] font-semibold">
                <span className="px-2 py-0.5 rounded bg-[var(--bw-soft)] text-[var(--bw-body)]">SIP Registered</span>
                <span className="px-2 py-0.5 rounded bg-[var(--bw-soft)] text-[var(--bw-body)]">PDPL CDR Log</span>
                <span className="px-2 py-0.5 rounded bg-[var(--bw-soft)] text-[var(--bw-body)]">Etisalat / du / 3CX</span>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-soft)]">
                Open SIP Desk <ArrowUpRight size={14} />
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* Pinned Quick Access Strip */}
      {pinnedApps.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold-soft)] me-1">
            <Pin size={11} /> Pinned:
          </span>
          {pinnedApps.map((p) => (
            <Link
              key={`pin-${p.key}`}
              href={p.href}
              className="group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bw-card)] border border-[var(--bw-gold)]/60 hover:bg-[var(--bw-panel)] hover:text-[var(--bw-gold-soft)] text-[11.5px] font-semibold transition"
            >
              <AppIcon name={p.key} size={13} className="text-[var(--bw-primary)] group-hover:text-[var(--bw-primary-bright)]" /> {p.label}
            </Link>
          ))}
        </div>
      )}

      {/* Odoo / Zoho Module Directory Header + Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div>
          <h2 className="font-display text-base font-extrabold text-[var(--bw-ink)]">Betterway OS Applications</h2>
          <p className="text-xs text-[var(--bw-muted)]">Select a module to launch · Drag cards to reorder or click pin</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setCustomizerOpen(true)}
            className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-md bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] border border-[var(--bw-panel-line)] text-xs font-semibold cursor-pointer hover:border-[var(--bw-gold)] transition"
          >
            <Palette size={13} className="text-[var(--bw-primary-bright)]" /> Customise UI
          </button>
          <label className="flex items-center gap-2 px-3 h-8.5 rounded-md bg-[var(--bw-card)] border border-[var(--bw-line)] focus-within:border-[var(--bw-primary)] flex-1 sm:flex-none sm:w-56">
            <Search size={13} className="text-[var(--bw-muted)] shrink-0" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter modules..."
              className="flex-1 bg-transparent outline-none text-xs text-[var(--bw-ink)] placeholder:text-[var(--bw-muted)]"
            />
          </label>
        </div>
      </div>

      {/* Crisp 4-Column Enterprise Application Directory */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5" aria-label="Betterway OS Applications">
        {visibleApps.map((app) => {
          const isPinned = uiConfig.pinnedAppKeys.includes(app.key);
          return (
            <Link
              key={app.key}
              href={app.href}
              draggable
              data-pinned={isPinned ? 'true' : 'false'}
              onDragStart={() => setDraggedKey(app.key)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleDropApp(app.key);
              }}
              className={`bw-app-card group rounded-[var(--bw-card-radius,10px)] bg-[var(--bw-card)] border ${
                isPinned ? 'border-[var(--bw-gold)]' : 'border-[var(--bw-line)]'
              } hover:border-[var(--bw-emerald)] p-4 shadow-[var(--bw-shadow-raised)] hover:shadow-[var(--bw-shadow-floating)] transition flex flex-col justify-between min-h-[184px]`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <span className={`size-10 rounded-lg flex items-center justify-center shrink-0 ${app.iconBg}`}>
                    <AppIcon name={app.key} size={20} />
                  </span>
                  <div className="flex items-center gap-1">
                    <span className={`px-2 py-0.5 rounded-[5px] text-[10px] font-semibold border whitespace-nowrap ${app.badgeCls}`}>
                      {app.badge}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => togglePin(e, app.key, app.label)}
                      title={isPinned ? 'Unpin app' : 'Pin important app'}
                      aria-label={isPinned ? `Unpin ${app.label}` : `Pin ${app.label}`}
                      className={`size-6 rounded-md flex items-center justify-center cursor-pointer transition ${
                        isPinned
                          ? 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)]'
                          : 'opacity-50 group-hover:opacity-100 hover:bg-[var(--bw-soft)] text-[var(--bw-muted)]'
                      }`}
                    >
                      {isPinned ? <PinOff size={11} /> : <Pin size={11} />}
                    </button>
                  </div>
                </div>
                <div>
                  <h3 className="font-display text-[14.5px] font-bold text-[var(--bw-ink)] group-hover:text-[var(--bw-emerald)] transition truncate">
                    {app.label}
                  </h3>
                  <p className="text-[11.5px] text-[var(--bw-muted)] mt-1 leading-relaxed line-clamp-3">{app.desc}</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2.5 mt-3 border-t border-[var(--bw-line)]/80 text-[11px] font-bold text-[var(--bw-emerald)]">
                <span>Open Module</span>
                <span className="inline-flex items-center gap-1">
                  <GripVertical size={12} className="text-[var(--bw-muted)] opacity-45 group-hover:opacity-100" />
                  <ArrowUpRight size={13} />
                </span>
              </div>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
