'use client';

import React, { useEffect, useState } from 'react';
import { Edit3, Eye, EyeOff, Printer } from '@/components/ui/icons';
import { printElement } from '@/lib/office/client';
import { loadHeaderLinePrefs, saveHeaderLinePrefs } from '@/lib/workspace/exporters';

export interface SheetToggleOption {
  key: string;
  label: string;
  defaultVisible?: boolean;
}

export interface LetterheadRenderState {
  visible: (key: string) => boolean;
  hideBankNames: boolean;
  customNote: string;
}

/**
 * Corporate Betterway Mortgages LLC Letterhead, Icon Watermark, Footer & Pre-Print View/Hide/Edit Bar.
 * Wraps Tax Invoices, Commission Statements, and HR Warning Letters so every printable sheet matches
 * the official Betterway corporate identity and can be reviewed/hidden/edited before printing or sending.
 */
export function CorporateLetterheadShell({
  printId,
  docLabel,
  refNo,
  dateLabel,
  toggles = [],
  allowHideBanks = false,
  actions,
  children,
}: {
  printId: string;
  docLabel: string;
  refNo: string;
  dateLabel: string;
  toggles?: SheetToggleOption[];
  allowHideBanks?: boolean;
  actions?: React.ReactNode;
  children: (state: LetterheadRenderState) => React.ReactNode;
}) {
  const [showLetterhead, setShowLetterhead] = useState(true);
  const [showWatermark, setShowWatermark] = useState(true);
  const [showFooter, setShowFooter] = useState(true);
  const [hideBankNames, setHideBankNames] = useState(false);
  const [showEditBar, setShowEditBar] = useState(false);
  // Letterhead lines hidden one by one; the choice is remembered with the other documents'.
  const [showAddress, setShowAddress] = useState(true);
  const [showContact, setShowContact] = useState(true);
  useEffect(() => {
    const prefs = loadHeaderLinePrefs();
    setShowAddress(prefs.showHeaderAddress !== false);
    setShowContact(prefs.showHeaderContact !== false);
  }, []);
  const flipLine = (key: 'showHeaderAddress' | 'showHeaderContact') => {
    const next = key === 'showHeaderAddress' ? !showAddress : !showContact;
    saveHeaderLinePrefs({ ...loadHeaderLinePrefs(), [key]: next });
    if (key === 'showHeaderAddress') setShowAddress(next);
    else setShowContact(next);
  };

  const [companyAddress, setCompanyAddress] = useState('Al Nasr Plaza, Oud Metha · Dubai, United Arab Emirates');
  const [companyContact, setCompanyContact] = useState('advisory@betterwaymortgages.com · betterwaymortgages.ae');
  const [watermarkText, setWatermarkText] = useState('BETTERWAY MORTGAGES LLC');
  const [footerNote, setFooterNote] = useState(
    'Betterway Mortgages LLC · UAE Mortgage Advisory · CBUAE & PDPL Compliant · Strictly Confidential',
  );
  const [customNote, setCustomNote] = useState('');

  const [visMap, setVisMap] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(toggles.map((t) => [t.key, t.defaultVisible !== false])),
  );

  const visible = (key: string) => visMap[key] !== false;
  const flip = (key: string) => setVisMap((prev) => ({ ...prev, [key]: !(prev[key] !== false) }));

  return (
    <div className="space-y-3">
      {/* Pre-Send View / Hide / Edit Control Bar (hidden on print) */}
      <div className="no-print rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setShowLetterhead((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold cursor-pointer ${
                showLetterhead
                  ? 'border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'
                  : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)]'
              }`}
            >
              {showLetterhead ? <Eye size={12} /> : <EyeOff size={12} />} Letterhead
            </button>
            {showLetterhead &&
              (
                [
                  ['showHeaderAddress', 'Address', showAddress],
                  ['showHeaderContact', 'Email & website', showContact],
                ] as const
              ).map(([key, label, on]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => flipLine(key)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold cursor-pointer ${
                    on
                      ? 'border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'
                      : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)] line-through'
                  }`}
                >
                  {on ? <Eye size={12} /> : <EyeOff size={12} />} {label}
                </button>
              ))}
            <button
              type="button"
              onClick={() => setShowWatermark((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold cursor-pointer ${
                showWatermark
                  ? 'border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'
                  : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)]'
              }`}
            >
              {showWatermark ? <Eye size={12} /> : <EyeOff size={12} />} Watermark
            </button>
            <button
              type="button"
              onClick={() => setShowFooter((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold cursor-pointer ${
                showFooter
                  ? 'border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'
                  : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)]'
              }`}
            >
              {showFooter ? <Eye size={12} /> : <EyeOff size={12} />} Footer
            </button>
            {allowHideBanks && (
              <button
                type="button"
                onClick={() => setHideBankNames((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold cursor-pointer ${
                  hideBankNames
                    ? 'border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)] text-[var(--bw-gold-deep)]'
                    : 'border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)]'
                }`}
              >
                {hideBankNames ? <EyeOff size={12} /> : <Eye size={12} />} {hideBankNames ? 'Bank Names Hidden' : 'Hide Bank Names'}
              </button>
            )}
            {toggles.map((t) => {
              const on = visible(t.key);
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => flip(t.key)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold cursor-pointer ${
                    on
                      ? 'border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-[var(--bw-ink)]'
                      : 'border-[var(--bw-line)] bg-transparent text-[var(--bw-muted)] line-through opacity-70'
                  }`}
                >
                  {on ? <Eye size={11} /> : <EyeOff size={11} />} {t.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowEditBar((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-semibold cursor-pointer ${
                showEditBar
                  ? 'border-[var(--bw-primary)] bg-[var(--bw-primary)] text-white'
                  : 'border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-[var(--bw-ink)]'
              }`}
            >
              <Edit3 size={11} /> Edit Letterhead &amp; Notes
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {actions}
            <button
              type="button"
              onClick={() => printElement(printId)}
              className="bw-btn bw-btn-primary min-h-[34px] px-3.5 py-1.5 text-xs"
            >
              <Printer size={13} /> Print / Save PDF
            </button>
          </div>
        </div>

        {showEditBar && (
          <div className="grid gap-2.5 border-t border-[var(--bw-line)] pt-3 text-xs sm:grid-cols-2">
            <label className="block font-semibold">
              Letterhead Address
              <input
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-normal"
              />
            </label>
            <label className="block font-semibold">
              Letterhead Contact Line
              <input
                value={companyContact}
                onChange={(e) => setCompanyContact(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-normal"
              />
            </label>
            <label className="block font-semibold">
              Watermark Text
              <input
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-normal"
              />
            </label>
            <label className="block font-semibold">
              Extra Client Note (Optional)
              <input
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Appears above the footer before sending…"
                className="mt-1 w-full h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-normal"
              />
            </label>
            <label className="block font-semibold sm:col-span-2">
              Corporate Footer Text
              <input
                value={footerNote}
                onChange={(e) => setFooterNote(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-normal"
              />
            </label>
          </div>
        )}
      </div>

      {/* Official Corporate Paper Sheet */}
      <div
        id={printId}
        className="relative mx-auto w-full max-w-[820px] overflow-hidden rounded-[18px] border border-[#d6e7e1] bg-white text-[#12221d] shadow-[0_18px_48px_-24px_rgb(14_46_36/0.22)]"
        style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
      >
        {/* Top Logo-Color Accent Bar */}
        <div
          className="h-1.5 w-full"
          style={{ background: 'linear-gradient(90deg, #167D62 0%, #22A885 55%, #C69F42 100%)' }}
        />

        {/* Centered Subtle Corporate Watermark (layered above backgrounds, pointer-events-none) */}
        {showWatermark && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center select-none"
          >
            <img src="/brand/betterway-icon.svg" alt="" className="w-[300px] h-[300px] opacity-[0.08]" />
            <div className="mt-2 -rotate-12 text-lg font-extrabold uppercase tracking-[0.26em] text-[#167D62] opacity-[0.095]">
              {watermarkText}
            </div>
          </div>
        )}

        <div className="relative z-10">
          {/* Corporate Letterhead */}
          {showLetterhead && (
            <header className="flex flex-wrap items-center justify-between gap-4 border-b-[2.5px] border-[#167D62] bg-gradient-to-b from-white to-[#f4fbf8] px-7 py-5">
              <img
                src="/brand/betterway-logo-horizontal-light-transparent.svg"
                alt="Betterway Mortgages LLC"
                className="h-11 w-auto object-contain"
              />
              <div className="text-right text-[10.5px] leading-relaxed text-[#445952]">
                <div className="text-[11.5px] font-extrabold tracking-[0.04em] text-[#0f3d30]">
                  BETTERWAY MORTGAGES LLC
                </div>
                {showAddress && <div>{companyAddress}</div>}
                {showContact && <div>{companyContact}</div>}
                <div className="mt-0.5 font-mono text-[10px] font-semibold text-[#167D62]">
                  {docLabel} · Ref {refNo} · {dateLabel}
                </div>
              </div>
            </header>
          )}

          {/* Document Body */}
          <div className="p-7">
            {children({ visible, hideBankNames, customNote })}
            {customNote.trim() && (
              <div className="mt-4 rounded-xl border border-[#d6e7e1] bg-[#f4fbf8] px-3.5 py-2.5 text-[12px] text-[#163b30]">
                <b>Note:</b> {customNote}
              </div>
            )}
          </div>

          {/* Corporate Footer */}
          {showFooter && (
            <footer className="flex items-center gap-3 border-t-2 border-[#167D62] bg-gradient-to-b from-[#f7fbf9] to-[#edf7f3] px-7 py-3.5 text-[10px] text-[#4c615a]">
              <img src="/brand/betterway-icon.svg" alt="" className="size-6 shrink-0" />
              <div className="leading-snug">
                <div className="font-bold text-[#0f3d30]">{footerNote}</div>
                <div>
                  Ref {refNo} · {dateLabel} · {companyAddress}
                </div>
              </div>
            </footer>
          )}
        </div>
      </div>
    </div>
  );
}
