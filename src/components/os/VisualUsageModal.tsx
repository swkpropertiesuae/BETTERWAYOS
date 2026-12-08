'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  CursorClick,
  Download,
  FileText,
  HelpCircle,
  Landmark,
  Mail,
  Pause,
  PhoneCall,
  Play,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  Users,
  X,
} from '@/components/ui/icons';
import { VISUAL_USAGE_SPECS, type GuideEntry, type VisualUsageType } from '@/lib/guide/os-guide-catalog';

const ringCls = (active: boolean) =>
  active
    ? 'ring-2 ring-[#d7b158] bg-[#0e6954]/10 border-[#0e6954] shadow-[0_8px_22px_-12px_rgba(14,105,84,0.45)] scale-[1.01]'
    : 'border-[var(--bw-line)] bg-[var(--bw-card)] opacity-85';

function PinBadge({ num, active }: { num: number; active: boolean }) {
  return (
    <span
      className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold transition ${
        active
          ? 'bg-[#d7b158] text-[#070e1a] shadow-sm ring-2 ring-[#0e6954]/30'
          : 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border border-[var(--bw-line)]'
      }`}
    >
      {num}
    </span>
  );
}

/**
 * Interactive visual mini-screen showing actual usage of each Betterway OS module/section.
 * Clicking any step updates the live visual highlight & simulated UI state.
 */
function InteractiveVisualCanvas({
  visualType,
  stepIdx,
  onSelectStep,
}: {
  visualType: VisualUsageType;
  stepIdx: number;
  onSelectStep: (i: number) => void;
}) {
  switch (visualType) {
    case 'home-launcher':
      return (
        <div className="space-y-3 text-xs">
          {/* Simulated Top Bar with Guide Switch */}
          <div
            onClick={() => onSelectStep(2)}
            className={`cursor-pointer rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition ${ringCls(stepIdx === 2)}`}
          >
            <span className="font-display font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
              <PinBadge num={3} active={stepIdx === 2} /> Betterway OS Top Bar
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0e6954] text-white px-2.5 py-0.5 text-[10px] font-bold">
              <HelpCircle size={11} /> Guide · ON
            </span>
          </div>

          {/* Role Quick Start */}
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border p-3 space-y-2 transition ${ringCls(stepIdx === 0)}`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={1} active={stepIdx === 0} /> Start Here — Your 4 Daily Actions
              </span>
              <span className="text-[10px] font-bold uppercase text-[#0e6954]">Role-tailored</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {['01 Open Cases', '02 Leads & Ref #', '03 Bank Quote', '04 Team Today'].map((t) => (
                <div key={t} className="rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-1.5 font-semibold text-[var(--bw-ink)] flex items-center justify-between">
                  <span className="truncate">{t}</span>
                  <ArrowRight size={11} className="text-[#0e6954] shrink-0" />
                </div>
              ))}
            </div>
          </div>

          {/* Search & Category Filter */}
          <div
            onClick={() => onSelectStep(1)}
            className={`cursor-pointer rounded-xl border p-3 space-y-2 transition ${ringCls(stepIdx === 1)}`}
          >
            <div className="flex items-center gap-2 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-3 py-1.5 text-[11px] text-[var(--bw-muted)]">
              <PinBadge num={2} active={stepIdx === 1} />
              <Search size={12} />
              <span>{stepIdx === 1 ? 'Typing "DBR" → Mortgage Desk opens in 1 click' : 'Search any tool, calculator, or screen…'}</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {['All', 'Mortgage Flow', 'Dashboards', 'Money & Docs', 'Team'].map((c, idx) => (
                <span
                  key={c}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    (stepIdx === 1 && idx === 1) || (stepIdx !== 1 && idx === 0)
                      ? 'bg-[#070e1a] text-[#ecd9a2]'
                      : 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border border-[var(--bw-line)]'
                  }`}
                >
                  {c}
                </span>
              ))}
            </div>
          </div>
        </div>
      );

    case 'live-pulse':
      return (
        <div className="space-y-3 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border p-3 space-y-2 transition ${ringCls(stepIdx === 0)}`}
          >
            <div className="flex items-center gap-1.5 font-bold text-[var(--bw-ink)]">
              <PinBadge num={1} active={stepIdx === 0} /> Today · Live Pulse
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Enquiries', val: '12', tone: 'text-[#0e6954]' },
                { label: 'Checked In', val: '8/9', tone: 'text-[var(--bw-ink)]' },
                { label: 'Approvals', val: '3', tone: 'text-[#8a6518]' },
              ].map((m) => (
                <div key={m.label} className="rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] p-2 text-center">
                  <div className="text-[9.5px] uppercase font-bold text-[var(--bw-muted)]">{m.label}</div>
                  <div className={`font-display text-lg font-extrabold mt-0.5 ${m.tone}`}>{m.val}</div>
                </div>
              ))}
            </div>
          </div>

          <div
            onClick={() => onSelectStep(2)}
            className={`cursor-pointer rounded-xl border px-3 py-2.5 flex items-center justify-between transition ${ringCls(stepIdx === 2)}`}
          >
            <div className="flex items-center gap-2">
              <PinBadge num={3} active={stepIdx === 2} />
              <div>
                <div className="font-bold text-[var(--bw-ink)]">Owner Decisions</div>
                <div className="text-[11px] text-[var(--bw-muted)]">3 waiting for 1-click sign-off</div>
              </div>
            </div>
            <ArrowRight size={13} className="text-[#8a6518]" />
          </div>

          <div
            onClick={() => onSelectStep(1)}
            className={`cursor-pointer rounded-xl border p-2.5 flex flex-wrap items-center gap-1.5 transition ${ringCls(stepIdx === 1)}`}
          >
            <PinBadge num={2} active={stepIdx === 1} />
            <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-1 font-semibold inline-flex items-center gap-1">
              <QrCode size={11} /> Check in
            </span>
            <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-1 font-semibold inline-flex items-center gap-1">
              <Receipt size={11} /> Expenses
            </span>
            <span className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-1 font-semibold">
              Inside Chat
            </span>
          </div>
        </div>
      );

    case 'reminders-tasks':
      return (
        <div className="space-y-3 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border p-3 space-y-1.5 transition ${ringCls(stepIdx === 0)}`}
          >
            <div className="flex items-center gap-1.5 font-bold text-[var(--bw-ink)]">
              <PinBadge num={1} active={stepIdx === 0} /> Office Reminders
            </div>
            <div className="rounded-lg border border-[#d7b158]/50 bg-[#fdf3c4]/70 dark:bg-[#8a6518]/20 px-2.5 py-1.5 text-[11px] text-[#2b2414] dark:text-[#ecd9a2]">
              <b>ENBD Promo:</b> 3.89% 3-Year Fixed STL active till month-end.
            </div>
          </div>

          <div
            onClick={() => onSelectStep(1)}
            className={`cursor-pointer rounded-xl border p-3 space-y-2 transition ${ringCls(stepIdx === 1)}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={2} active={stepIdx === 1} /> Assigned Tasks
              </span>
              <div className="flex gap-1">
                <span className="rounded-full bg-[#059669] text-white px-2 py-0.5 text-[9.5px] font-bold">Ongoing 4</span>
                <span className="rounded-full bg-[#dc2626] text-white px-2 py-0.5 text-[9.5px] font-bold">Overdue 1</span>
              </div>
            </div>

            <div
              onClick={(e) => {
                e.stopPropagation();
                onSelectStep(2);
              }}
              className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 transition ${ringCls(stepIdx === 2)}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <PinBadge num={3} active={stepIdx === 2} />
                <div className="min-w-0">
                  <div className="font-bold text-[var(--bw-ink)] truncate">Collect Salary Cert · BW-REF-2026-4105</div>
                  <div className="text-[10.5px] text-[var(--bw-muted)]">
                    {stepIdx === 2 ? 'Marked Done — Dashboard & Manager notified' : 'Due today · Assigned to Daniel'}
                  </div>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold shrink-0 ${
                  stepIdx === 2 ? 'bg-[#059669] text-white' : 'border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[var(--bw-ink)]'
                }`}
              >
                {stepIdx === 2 ? 'Done ✓' : 'Follow Up'}
              </span>
            </div>
          </div>
        </div>
      );

    case 'pinned-workflow':
      return (
        <div className="space-y-2 text-xs">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">
            Same Permanent Reference # across every step: <span className="font-mono text-[#0e6954]">BW-REF-2026-4105</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {[
              { step: '01–02', label: 'Cold Calling → Follow-Ups', note: 'Dial & log remarks', idx: 0 },
              { step: '03–04', label: 'Lead → DBR & 3-Bank Quote', note: 'CBUAE 50% check', idx: 1 },
              { step: '05', label: 'Case Login → Elton → Bank Mail', note: 'Same Ref # + alerts', idx: 2 },
              { step: '06', label: 'Disbursal, Split & Expenses', note: 'DLD transfer + payout', idx: 3 },
            ].map((item) => (
              <div
                key={item.step}
                onClick={() => onSelectStep(item.idx)}
                className={`cursor-pointer rounded-xl border p-2.5 flex items-center gap-2.5 transition ${ringCls(stepIdx === item.idx)}`}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#074637] text-[10px] font-mono font-bold text-[#ecd9a2]">
                  {item.step}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[var(--bw-ink)] truncate">{item.label}</div>
                  <div className="text-[10.5px] text-[var(--bw-muted)]">{item.note}</div>
                </div>
                <PinBadge num={item.idx + 1} active={stepIdx === item.idx} />
              </div>
            ))}
          </div>
        </div>
      );

    case 'cold-calling':
      return (
        <div className="space-y-2.5 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border px-3 py-2 flex items-center justify-between transition ${ringCls(stepIdx === 0)}`}
          >
            <span className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
              <PinBadge num={1} active={stepIdx === 0} /> Bulk Paste / + Add Numbers
            </span>
            <span className="rounded-full bg-[#0e6954] text-white px-2.5 py-0.5 text-[10px] font-bold">+ Add Row</span>
          </div>

          <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] overflow-hidden">
            <div className="grid grid-cols-12 gap-2 px-3 py-1.5 bg-[var(--bw-soft)] text-[10px] font-bold uppercase text-[var(--bw-muted)]">
              <span className="col-span-4">Prospect</span>
              <span className="col-span-4">Remark</span>
              <span className="col-span-4 text-right">Action</span>
            </div>
            <div className="grid grid-cols-12 gap-2 px-3 py-2.5 items-center border-t border-[var(--bw-line)]">
              <div className="col-span-4">
                <div className="font-bold text-[var(--bw-ink)]">Omar Al Falasi</div>
                <div className="text-[10px] font-mono text-[var(--bw-muted)]">+971 50 *** 4821</div>
              </div>
              <div
                onClick={() => onSelectStep(1)}
                className={`col-span-4 cursor-pointer rounded-lg border px-2 py-1 text-[11px] transition ${ringCls(stepIdx === 1)}`}
              >
                <span className="inline-flex items-center gap-1 font-semibold text-[#0e6954]">
                  <PinBadge num={2} active={stepIdx === 1} /> <PhoneCall size={10} /> Interested · AED 3M
                </span>
              </div>
              <div className="col-span-4 text-right">
                <button
                  type="button"
                  onClick={() => onSelectStep(2)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold cursor-pointer border transition ${
                    stepIdx === 2
                      ? 'bg-[#0e6954] text-white border-[#0e6954] ring-2 ring-[#d7b158]'
                      : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line-strong)]'
                  }`}
                >
                  <PinBadge num={3} active={stepIdx === 2} /> {stepIdx === 2 ? 'BW-REF Created ✓' : 'Convert Lead'}
                </button>
              </div>
            </div>
          </div>
        </div>
      );

    case 'crm-leads':
      return (
        <div className="space-y-2.5 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border px-3 py-2 flex items-center justify-between transition ${ringCls(stepIdx === 0)}`}
          >
            <span className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
              <PinBadge num={1} active={stepIdx === 0} /> + New Lead → Auto-locks <span className="font-mono text-[#0e6954]">BW-REF-2026-4105</span>
            </span>
          </div>

          <div
            onClick={() => onSelectStep(1)}
            className={`cursor-pointer rounded-xl border p-3 space-y-2 transition ${ringCls(stepIdx === 1)}`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={2} active={stepIdx === 1} /> Layla Al Suwaidi · Dubai Creek Harbour
              </span>
              <span className="rounded-full bg-[#059669] text-white px-2.5 py-0.5 text-[10px] font-bold">
                Ongoing (Green)
              </span>
            </div>
            <div className="text-[11px] text-[var(--bw-muted)]">
              Property AED 3.60M · Income AED 54k/mo · If Cancelled/Lost → turns <b>RED</b> with mandatory reason.
            </div>
          </div>

          <div
            onClick={() => onSelectStep(2)}
            className={`cursor-pointer rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 transition ${ringCls(stepIdx === 2)}`}
          >
            <span className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
              <PinBadge num={3} active={stepIdx === 2} /> Ready for next step?
            </span>
            <div className="flex gap-1.5">
              <span className="rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-2.5 py-1 text-[10.5px] font-bold">
                3-Bank Quote
              </span>
              <span className="rounded-full bg-[#070e1a] text-[#ecd9a2] px-2.5 py-1 text-[10.5px] font-bold">
                Open Case Login →
              </span>
            </div>
          </div>
        </div>
      );

    case 'mortgage-math':
      return (
        <div className="space-y-2.5 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border p-3 grid grid-cols-3 gap-2 transition ${ringCls(stepIdx === 0)}`}
          >
            <div className="col-span-3 flex items-center justify-between">
              <span className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={1} active={stepIdx === 0} /> <Calculator size={12} /> CBUAE Eligibility Check
              </span>
              <span className="rounded-full bg-[#059669] text-white px-2 py-0.5 text-[10px] font-bold">ELIGIBLE · DBR 34.2%</span>
            </div>
            {[
              { k: 'Profile', v: 'Salaried · Res.' },
              { k: 'Property', v: 'AED 3.60M' },
              { k: 'Max Loan (80%)', v: 'AED 2.88M' },
            ].map((f) => (
              <div key={f.k} className="rounded-lg bg-[var(--bw-soft)] border border-[var(--bw-line)] p-1.5">
                <div className="text-[9.5px] text-[var(--bw-muted)]">{f.k}</div>
                <div className="font-bold text-[var(--bw-ink)]">{f.v}</div>
              </div>
            ))}
          </div>

          <div
            onClick={() => onSelectStep(1)}
            className={`cursor-pointer rounded-xl border p-3 space-y-1.5 transition ${ringCls(stepIdx === 1)}`}
          >
            <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
              <PinBadge num={2} active={stepIdx === 1} /> 3-Bank Comparison Sheet
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
              {[
                { b: 'Emirates NBD', r: '3.99% · 3Y', emi: 'AED 15,180' },
                { b: 'ADIB Islamic', r: '4.15% · 3Y', emi: 'AED 15,440' },
                { b: 'CBD', r: '4.09% · 3Y', emi: 'AED 15,340' },
              ].map((bk) => (
                <div key={bk.b} className="rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] p-2">
                  <div className="font-bold text-[var(--bw-ink)]">{bk.b}</div>
                  <div className="text-[#0e6954] font-semibold">{bk.r}</div>
                  <div className="text-[var(--bw-muted)] font-mono">{bk.emi}/mo</div>
                </div>
              ))}
            </div>
          </div>

          <div
            onClick={() => onSelectStep(2)}
            className={`cursor-pointer rounded-xl border px-3 py-2 flex items-center justify-between transition ${ringCls(stepIdx === 2)}`}
          >
            <span className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
              <PinBadge num={3} active={stepIdx === 2} /> Includes DLD 4% + Fees + VAT
            </span>
            <span className="rounded-full bg-[#0e6954] text-white px-2.5 py-1 text-[10px] font-bold inline-flex items-center gap-1">
              <Download size={10} /> Export PDF Quote
            </span>
          </div>
        </div>
      );

    case 'case-desk':
      return (
        <div className="space-y-2.5 text-xs">
          {/* 5-step progress dots */}
          <div className="grid grid-cols-5 gap-1">
            {['1 New', '2 To Ops', '3 Review', '4 Bank', '5 Reply'].map((lbl, idx) => {
              const reached = idx <= stepIdx + 1;
              return (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => onSelectStep(Math.min(idx, 3))}
                  className={`rounded-lg px-1.5 py-1.5 text-center text-[10px] font-bold border cursor-pointer transition ${
                    reached
                      ? 'bg-[#0e6954] text-white border-[#0e6954]'
                      : 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border-[var(--bw-line)]'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            <div
              onClick={() => onSelectStep(0)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 0)}`}
            >
              <div className="flex items-center gap-1.5 font-bold text-[var(--bw-ink)]">
                <PinBadge num={1} active={stepIdx === 0} /> Team Manager (Daniel)
              </div>
              <div className="text-[11px] text-[var(--bw-muted)] mt-1">
                Opens <span className="font-mono font-bold text-[var(--bw-ink)]">BW-REF-2026-4105</span> &amp; uploads docs → Elton auto-alerted.
              </div>
            </div>

            <div
              onClick={() => onSelectStep(1)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 1)}`}
            >
              <div className="flex items-center gap-1.5 font-bold text-[var(--bw-ink)]">
                <PinBadge num={2} active={stepIdx === 1} /> Ops Review (Elton)
              </div>
              <div className="text-[11px] text-[var(--bw-muted)] mt-1">
                Verifies Info Sheet &amp; clicks <b>Approve – ready for bank</b>.
              </div>
            </div>

            <div
              onClick={() => onSelectStep(2)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 2)}`}
            >
              <div className="flex items-center gap-1.5 font-bold text-[var(--bw-ink)]">
                <PinBadge num={3} active={stepIdx === 2} /> <Mail size={12} /> Bank Login Email
              </div>
              <div className="text-[11px] text-[var(--bw-muted)] mt-1">
                Sent to ENBD carrying exact same Ref # — full thread saved here.
              </div>
            </div>

            <div
              onClick={() => onSelectStep(3)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 3)}`}
            >
              <div className="flex items-center gap-1.5 font-bold text-[var(--bw-ink)]">
                <PinBadge num={4} active={stepIdx === 3} /> <Bell size={12} /> 1-Click Team Alerts
              </div>
              <div className="flex flex-wrap gap-1 mt-1.5">
                <span className="rounded-full bg-[#070e1a] text-[#ecd9a2] px-2 py-0.5 text-[9.5px] font-bold">Alert Elton</span>
                <span className="rounded-full bg-[#0e6954] text-white px-2 py-0.5 text-[9.5px] font-bold">Alert Daniel</span>
                <span className="rounded-full bg-[#d7b158] text-[#070e1a] px-2 py-0.5 text-[9.5px] font-bold">Brief Owners</span>
              </div>
            </div>
          </div>
        </div>
      );

    case 'deals-board':
      return (
        <div className="space-y-2.5 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 0)}`}
          >
            <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5 mb-1.5">
              <PinBadge num={1} active={stepIdx === 0} /> 12-Stage Kanban Columns
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { st: '05 Pre-Approval', n: 4 },
                { st: '07 Valuation', n: 3 },
                { st: '08 FOL Signed', n: 2 },
                { st: '12 Disbursed', n: 6 },
              ].map((col) => (
                <div key={col.st} className="rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] p-2 text-center">
                  <div className="text-[9.5px] font-bold text-[var(--bw-muted)] truncate">{col.st}</div>
                  <div className="font-display font-extrabold text-base text-[#0e6954]">{col.n}</div>
                </div>
              ))}
            </div>
          </div>

          <div
            onClick={() => onSelectStep(1)}
            className={`cursor-pointer rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${ringCls(stepIdx === 1)}`}
          >
            <div className="flex items-center gap-2">
              <PinBadge num={2} active={stepIdx === 1} />
              <div>
                <div className="font-bold text-[var(--bw-ink)]">Layla Al Suwaidi · AED 2.88M · ENBD</div>
                <div className="text-[10.5px] text-[var(--bw-muted)]">Click card → inspect LTV, DBR &amp; Vault docs</div>
              </div>
            </div>
            <span
              onClick={(e) => {
                e.stopPropagation();
                onSelectStep(2);
              }}
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold inline-flex items-center gap-1 transition ${
                stepIdx === 2 ? 'bg-[#0e6954] text-white ring-2 ring-[#d7b158]' : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border border-[var(--bw-line)]'
              }`}
            >
              <PinBadge num={3} active={stepIdx === 2} /> Advance Stage →
            </span>
          </div>
        </div>
      );

    case 'sales-disbursal':
      return (
        <div className="space-y-2.5 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border p-2.5 flex flex-wrap items-center gap-1.5 transition ${ringCls(stepIdx === 0)}`}
          >
            <PinBadge num={1} active={stepIdx === 0} />
            {['01 Deal Files', '02 Mandate & KFS', '04 Offers', '05 Form F', '06 NOC', '08 FOL', '10 Cheques'].map((t, i) => (
              <span
                key={t}
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  i === 1 ? 'bg-[#0e6954] text-white' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border border-[var(--bw-line)]'
                }`}
              >
                {t}
              </span>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            <div
              onClick={() => onSelectStep(1)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 1)}`}
            >
              <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={2} active={stepIdx === 1} /> Signed Legal Papers
              </div>
              <div className="text-[11px] text-[var(--bw-muted)] mt-1">Mandate ✓ · KFS ✓ · Form F ✓ · Developer NOC ✓</div>
            </div>
            <div
              onClick={() => onSelectStep(2)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 2)}`}
            >
              <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={3} active={stepIdx === 2} /> Manager Cheques &amp; 50/50 Split
              </div>
              <div className="text-[11px] text-[#0e6954] font-semibold mt-1">Bank DSA 0.85% → AED 24,480 ready for invoice</div>
            </div>
          </div>
        </div>
      );

    case 'expenses-petty-cash':
      return (
        <div className="space-y-2.5 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${ringCls(stepIdx === 0)}`}
          >
            <div className="flex items-center gap-2">
              <PinBadge num={1} active={stepIdx === 0} />
              <div>
                <div className="font-bold text-[var(--bw-ink)]">Valuation Parking &amp; Courier · AED 185</div>
                <div className="text-[10.5px] text-[var(--bw-muted)]">Receipt photo attached · Submitted by Elton</div>
              </div>
            </div>
            <span className="rounded-full bg-[#0e6954] text-white px-2.5 py-0.5 text-[10px] font-bold">+ Log Expense</span>
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            <div
              onClick={() => onSelectStep(1)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 1)}`}
            >
              <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={2} active={stepIdx === 1} /> Owner Approval &amp; Petty Cash
              </div>
              <div className="text-[11px] text-[#0e6954] font-semibold mt-1">
                {stepIdx >= 1 ? 'Approved ✓ · Petty Cash Float AED 4,815' : 'Waiting for Owner 1-click approve'}
              </div>
            </div>
            <div
              onClick={() => onSelectStep(2)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 2)}`}
            >
              <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={3} active={stepIdx === 2} /> All-Time Reports
              </div>
              <div className="text-[11px] text-[var(--bw-muted)] mt-1">Monthly totals · 5% Input VAT · PDF/CSV export</div>
            </div>
          </div>
        </div>
      );

    case 'accounts-vat':
      return (
        <div className="space-y-2.5 text-xs">
          <div className="grid sm:grid-cols-3 gap-2">
            {[
              { idx: 0, title: 'Tax Invoice (5% VAT)', sub: 'ENBD DSA · AED 24,480 + 5% VAT', badge: 'INV-2026-084' },
              { idx: 1, title: 'Bank Receipt Match', sub: 'Wire received · Reconciled ✓', badge: 'Paid' },
              { idx: 2, title: '50/50 Split & VAT 201', sub: 'Advisor share + FTA VAT return', badge: 'Ready' },
            ].map((c) => (
              <div
                key={c.title}
                onClick={() => onSelectStep(c.idx)}
                className={`cursor-pointer rounded-xl border p-2.5 space-y-1 transition ${ringCls(stepIdx === c.idx)}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <PinBadge num={c.idx + 1} active={stepIdx === c.idx} />
                  <span className="rounded-full bg-[var(--bw-soft)] border border-[var(--bw-line)] px-2 py-0.5 text-[9.5px] font-bold text-[#0e6954]">
                    {c.badge}
                  </span>
                </div>
                <div className="font-bold text-[var(--bw-ink)]">{c.title}</div>
                <div className="text-[10.5px] text-[var(--bw-muted)]">{c.sub}</div>
              </div>
            ))}
          </div>
        </div>
      );

    case 'staff-hr-access':
      return (
        <div className="space-y-2.5 text-xs">
          <div
            onClick={() => onSelectStep(0)}
            className={`cursor-pointer rounded-xl border p-2.5 flex items-center justify-between gap-2 transition ${ringCls(stepIdx === 0)}`}
          >
            <div className="flex items-center gap-2">
              <PinBadge num={1} active={stepIdx === 0} />
              <Users size={14} className="text-[#0e6954]" />
              <div>
                <div className="font-bold text-[var(--bw-ink)]">Staff HR Dossier · Passport · EID · Visa · WPS</div>
                <div className="text-[10.5px] text-[var(--bw-muted)]">All 9 staff tracked with automatic expiry alerts</div>
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            <div
              onClick={() => onSelectStep(1)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 1)}`}
            >
              <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={2} active={stepIdx === 1} /> <QrCode size={12} /> Reception QR Check-In
              </div>
              <div className="text-[11px] text-[#0e6954] mt-1">Scan on arrival → auto-logs attendance &amp; Inside feed</div>
            </div>
            <div
              onClick={() => onSelectStep(2)}
              className={`cursor-pointer rounded-xl border p-2.5 transition ${ringCls(stepIdx === 2)}`}
            >
              <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <PinBadge num={3} active={stepIdx === 2} /> <ClipboardCheck size={12} /> 40-Permission Checklist
              </div>
              <div className="text-[11px] text-[var(--bw-muted)] mt-1">Tick/untick exact access per role &amp; person</div>
            </div>
          </div>
        </div>
      );

    case 'compliance-kyc':
      return (
        <div className="grid sm:grid-cols-3 gap-2 text-xs">
          {[
            { idx: 0, title: 'Borrower KYC & KFS', sub: 'EID + Source of Funds verified', icon: ShieldCheck },
            { idx: 1, title: 'AML & goAML Export', sub: 'Sanctions screened · Zero hits', icon: CheckCircle2 },
            { idx: 2, title: 'DET & Bank Licences', sub: 'Renewal dates watched live', icon: Building2 },
          ].map((c) => (
            <div
              key={c.title}
              onClick={() => onSelectStep(c.idx)}
              className={`cursor-pointer rounded-xl border p-3 space-y-1.5 transition ${ringCls(stepIdx === c.idx)}`}
            >
              <div className="flex items-center justify-between">
                <PinBadge num={c.idx + 1} active={stepIdx === c.idx} />
                <c.icon size={14} className="text-[#0e6954]" />
              </div>
              <div className="font-bold text-[var(--bw-ink)]">{c.title}</div>
              <div className="text-[10.5px] text-[var(--bw-muted)]">{c.sub}</div>
            </div>
          ))}
        </div>
      );

    case 'docs-vault-tools':
      return (
        <div className="grid sm:grid-cols-3 gap-2 text-xs">
          {[
            { idx: 0, title: '40+ Letterhead Templates', sub: 'Mandate, KFS, NOC, HR letters', icon: FileText },
            { idx: 1, title: 'OCR Scan & PDF Merge', sub: 'Read EID/Passport · Combine pack', icon: Search },
            { idx: 2, title: 'Save & Export PDF/Word', sub: 'Sealed in corporate register', icon: Download },
          ].map((c) => (
            <div
              key={c.title}
              onClick={() => onSelectStep(c.idx)}
              className={`cursor-pointer rounded-xl border p-3 space-y-1.5 transition ${ringCls(stepIdx === c.idx)}`}
            >
              <div className="flex items-center justify-between">
                <PinBadge num={c.idx + 1} active={stepIdx === c.idx} />
                <c.icon size={14} className="text-[#0e6954]" />
              </div>
              <div className="font-bold text-[var(--bw-ink)]">{c.title}</div>
              <div className="text-[10.5px] text-[var(--bw-muted)]">{c.sub}</div>
            </div>
          ))}
        </div>
      );

    case 'comms-field-owner':
    default:
      return (
        <div className="grid sm:grid-cols-3 gap-2 text-xs">
          {[
            { idx: 0, title: 'Inside Chat, Phone & Video', sub: '#bank-rm-updates · Masked calls', icon: PhoneCall },
            { idx: 1, title: 'Field GPS & Website Offers', sub: 'Verified check-ins · Live rates', icon: Landmark },
            { idx: 2, title: 'Owner Approval Gate', sub: 'Warda & Shabib 1-click sign-off', icon: ShieldCheck },
          ].map((c) => (
            <div
              key={c.title}
              onClick={() => onSelectStep(c.idx)}
              className={`cursor-pointer rounded-xl border p-3 space-y-1.5 transition ${ringCls(stepIdx === c.idx)}`}
            >
              <div className="flex items-center justify-between">
                <PinBadge num={c.idx + 1} active={stepIdx === c.idx} />
                <c.icon size={14} className="text-[#0e6954]" />
              </div>
              <div className="font-bold text-[var(--bw-ink)]">{c.title}</div>
              <div className="text-[10.5px] text-[var(--bw-muted)]">{c.sub}</div>
            </div>
          ))}
        </div>
      );
  }
}

export function VisualUsageModal({
  entry,
  onClose,
  onSpotlight,
}: {
  entry: GuideEntry;
  onClose: () => void;
  onSpotlight?: () => void;
}) {
  const spec = VISUAL_USAGE_SPECS[entry.visualType] ?? VISUAL_USAGE_SPECS['home-launcher'];
  const steps = entry.steps && entry.steps.length > 0 ? entry.steps : spec.steps;
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    setStepIdx(0);
    setPlaying(true);
  }, [entry.id]);

  useEffect(() => {
    if (!playing || steps.length <= 1) return;
    const id = setInterval(() => {
      setStepIdx((prev) => (prev + 1) % steps.length);
    }, 3400);
    return () => clearInterval(id);
  }, [playing, steps.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        setPlaying(false);
        setStepIdx((p) => (p + 1) % steps.length);
      }
      if (e.key === 'ArrowLeft') {
        setPlaying(false);
        setStepIdx((p) => (p - 1 + steps.length) % steps.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, steps.length]);

  const currentStep = steps[stepIdx] ?? steps[0];

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visual usage guide: ${entry.title}`}
      data-bw-guide-ignore="1"
      className="fixed inset-0 z-[130] bg-[#070e1a]/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[calc(100dvh-1.5rem)] rounded-[22px] border border-[#d7b158]/55 bg-[var(--bw-card)] shadow-[0_28px_72px_-18px_rgba(4,24,18,0.68)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Midnight Navy Header */}
        <div className="shrink-0 bg-[#070e1a] text-white px-4 sm:px-5 py-3.5 border-b border-[#d7b158]/40 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#ecd9a2]">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#0e6954] px-2 py-0.5 text-white">
                <CursorClick size={11} /> Visual Usage Guide
              </span>
              <span>{spec.badge}</span>
              <span className="text-white/40">·</span>
              <span className="text-emerald-200">{entry.whoUsesIt}</span>
            </div>
            <h2 className="m-0 mt-1 font-display text-lg sm:text-xl font-bold text-white leading-snug">
              {entry.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close visual usage guide"
            className="grid size-8 shrink-0 place-items-center rounded-full border border-white/25 bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Plain-English Recap: What & Why */}
          <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0e6954] dark:text-[#8adbc4]">
                What is this?
              </div>
              <p className="m-0 mt-1 text-[var(--bw-ink)] leading-relaxed">{entry.whatItIs}</p>
            </div>
            <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#8a6518] dark:text-[#ecd9a2]">
                Why is it used?
              </div>
              <p className="m-0 mt-1 text-[var(--bw-ink)] leading-relaxed">{entry.whyUsed}</p>
            </div>
          </div>

          {/* Interactive Visual Simulation Stage */}
          <div className="rounded-2xl border border-[#d7b158]/45 bg-[var(--bw-bg)] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--bw-muted)]">
                  Actual Visual Usage — Click any numbered box below
                </div>
                <div className="font-display text-sm font-bold text-[var(--bw-ink)]">{spec.heading}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-2.5 py-1 text-[11px] font-bold text-[var(--bw-ink)] cursor-pointer"
                >
                  {playing ? <Pause size={11} /> : <Play size={11} />}
                  {playing ? 'Pause' : 'Auto-Play'}
                </button>
              </div>
            </div>

            <InteractiveVisualCanvas
              visualType={entry.visualType}
              stepIdx={stepIdx}
              onSelectStep={(i) => {
                setPlaying(false);
                setStepIdx(i);
              }}
            />

            {/* Step Selector Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {steps.map((s, idx) => (
                <button
                  key={s.title}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setStepIdx(idx);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer border transition ${
                    idx === stepIdx
                      ? 'bg-[#070e1a] text-[#ecd9a2] border-[#070e1a]'
                      : 'bg-[var(--bw-card)] text-[var(--bw-muted)] border-[var(--bw-line)] hover:text-[var(--bw-ink)]'
                  }`}
                >
                  <span>Step {idx + 1}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Synchronized Step Explanation */}
          {currentStep && (
            <div className="rounded-2xl border border-[#0e6954]/35 bg-[#0e6954]/6 dark:bg-[#0e6954]/15 p-3.5 sm:p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-full bg-[#d7b158] text-[#070e1a] text-xs font-extrabold">
                    {stepIdx + 1}
                  </span>
                  <h3 className="m-0 font-display text-sm sm:text-base font-bold text-[var(--bw-ink)]">
                    {currentStep.title}
                  </h3>
                </div>
                <span className="font-mono text-[11px] font-bold text-[var(--bw-muted)]">
                  {stepIdx + 1} / {steps.length}
                </span>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5 text-xs pt-1">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-muted)]">
                    What you do
                  </div>
                  <p className="m-0 mt-0.5 text-[var(--bw-ink)] leading-relaxed">{currentStep.action}</p>
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0e6954] dark:text-[#8adbc4]">
                    What happens next
                  </div>
                  <p className="m-0 mt-0.5 text-[var(--bw-ink)] leading-relaxed">{currentStep.result}</p>
                </div>
              </div>
              {currentStep.alertNote && (
                <div className="flex items-center gap-2 rounded-xl border border-[#d7b158]/45 bg-[var(--bw-card)] px-3 py-2 text-[11.5px] font-semibold text-[var(--bw-ink)]">
                  <Bell size={13} className="text-[#8a6518] dark:text-[#d7b158] shrink-0" />
                  <span>{currentStep.alertNote}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="shrink-0 border-t border-[var(--bw-line)] bg-[var(--bw-soft)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStepIdx((p) => (p - 1 + steps.length) % steps.length);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 py-1.5 text-xs font-bold text-[var(--bw-ink)] cursor-pointer"
            >
              <ArrowLeft size={13} /> Prev Step
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setStepIdx((p) => (p + 1) % steps.length);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[#0e6954] text-white px-3 py-1.5 text-xs font-bold border-0 cursor-pointer"
            >
              Next Step <ArrowRight size={13} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onSpotlight && (
              <button
                type="button"
                onClick={onSpotlight}
                className="inline-flex items-center gap-1 rounded-full border border-[#d7b158]/60 bg-[var(--bw-card)] px-3 py-1.5 text-xs font-bold text-[var(--bw-ink)] cursor-pointer"
              >
                Show box on page
              </button>
            )}
            {entry.href && (
              <Link
                href={entry.href}
                onClick={onClose}
                className="inline-flex items-center gap-1 rounded-full bg-[#070e1a] text-[#ecd9a2] px-3.5 py-1.5 text-xs font-bold no-underline"
              >
                Open this workspace <ArrowRight size={13} />
              </Link>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] px-3 py-1.5 text-xs font-bold text-[var(--bw-ink)] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') return createPortal(modalContent, document.body);
  return modalContent;
}
