'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { NAV } from '@/lib/os-nav';
import {
  ArrowDown,
  EyeOff,
  ArrowUp,
  Check,
  GripHorizontal,
  GripVertical,
  Palette,
  Pin,
  PinOff,
  RotateCcw,
  Sliders,
  Sun,
  Type,
  X,
} from '@/components/ui/icons';
import {
  ALL_QUICK_SHORTCUTS,
  DEFAULT_APP_ORDER,
  DEFAULT_UI_CONFIG,
  LOCKED_BASE_VERSION,
  UI_BASELINE_LOCKED,
  UI_PRESETS,
  type DensityChoice,
  type FontFamilyChoice,
  type FontStyleChoice,
  type HighlightStyleChoice,
  type UiCustomConfig,
} from '@/lib/ui-customizer';

const APP_LABEL_MAP: Record<string, string> = {
  place: "Warda's / Shabib's Place",
  corner: "Warda's / Shabib's Corner",
  'command-center': 'Command Center',
  dashboard: 'Dashboard',
  'master-log': 'Master Log (CORE)',
  pipeline: '12-Step Pipeline',
  coordinator: 'Coordinator & Logins',
  crm: 'CRM',
  'mortgage-desk': 'Mortgage Exclusive Desk',
  calculators: 'Calculators & Tools (12)',
  sales: 'Sales & Services',
  vault: 'Client Document Vault',
  accounts: 'Accounts',
  compliance: 'Compliance',
  'website-studio': 'Website & Social Studio',
  employees: 'Employees & Attendance',
  inside: 'Betterway Inside',
  'sip-calls': 'Betterway SIP Calls',
  'field-gps': 'Field GPS Services',
  ai: 'Underwriting Case Playbook',
  utilities: 'Utilities & Documents',
  settings: 'Settings',
};

export function CustomiseUiDrawer({
  open,
  onClose,
  config,
  onChange,
  onReset,
}: {
  open: boolean;
  onClose: () => void;
  config: UiCustomConfig;
  onChange: (next: UiCustomConfig) => void;
  onReset: () => void;
}) {
  const [tab, setTab] = useState<'colors' | 'fonts' | 'highlight' | 'pins' | 'menu'>('colors');
  const [dragKey, setDragKey] = useState<string | null>(null);

  if (!open) return null;

  const update = (patch: Partial<UiCustomConfig>) => {
    onChange({ ...config, ...patch });
  };

  const togglePinApp = (key: string) => {
    const exists = config.pinnedAppKeys.includes(key);
    const next = exists ? config.pinnedAppKeys.filter((k) => k !== key) : [key, ...config.pinnedAppKeys];
    update({ pinnedAppKeys: next });
  };

  const moveApp = (key: string, dir: -1 | 1) => {
    const list = [...config.appOrder];
    for (const k of DEFAULT_APP_ORDER) {
      if (!list.includes(k)) list.push(k);
    }
    const idx = list.indexOf(key);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= list.length) return;
    [list[idx], list[nextIdx]] = [list[nextIdx], list[idx]];
    update({ appOrder: list });
  };

  const dropAppOn = (targetKey: string) => {
    if (!dragKey || dragKey === targetKey) return;
    const list = [...config.appOrder];
    for (const k of DEFAULT_APP_ORDER) {
      if (!list.includes(k)) list.push(k);
    }
    const fromIdx = list.indexOf(dragKey);
    const toIdx = list.indexOf(targetKey);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDragKey(null);
    update({ appOrder: list });
  };

  const toggleShortcut = (id: string) => {
    const exists = config.pinnedShortcuts.some((s) => s.id === id);
    if (exists) {
      update({ pinnedShortcuts: config.pinnedShortcuts.filter((s) => s.id !== id) });
    } else {
      const found = ALL_QUICK_SHORTCUTS.find((s) => s.id === id);
      if (found) update({ pinnedShortcuts: [...config.pinnedShortcuts, found], dockMode: 'floating' });
    }
  };

  const orderedKeys = [...config.appOrder, ...DEFAULT_APP_ORDER.filter((k) => !config.appOrder.includes(k))];

  return (
    <div className="fixed inset-0 z-[80] flex justify-end no-print">
      {/* Subtle click-away scrim (keeps live UI visible behind!) */}
      <div className="flex-1 bg-[var(--bw-panel-deep)]/40" onClick={onClose} />

      {/* Slide-Over Customise UI Studio */}
      <aside
        className="w-full max-w-[420px] h-full bg-white dark:bg-[var(--bw-card)] border-s border-[var(--bw-line-strong)] shadow-[var(--bw-shadow-floating)] flex flex-col overflow-hidden"
        aria-label="Customise UI Studio"
      >
        {/* Enterprise Drawer Header */}
        <div className="px-5 py-3.5 bg-[var(--bw-panel)] text-white border-b border-[var(--bw-panel-line)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="size-8.5 rounded-md bg-white/10 border border-[var(--bw-gold)]/40 text-[var(--bw-gold-soft)] flex items-center justify-center">
              <Palette size={16} />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-white">Customise Workspace</h2>
              <p className="text-[10.5px] text-slate-300">Theme tokens, typography, density &amp; pinned modules</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onReset}
              className="px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-[var(--bw-gold-soft)] inline-flex items-center gap-1 cursor-pointer"
              title="Reset to default Betterway theme"
            >
              <RotateCcw size={12} /> Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="size-7.5 rounded-md bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              aria-label="Close Customise UI"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* 4 Studio Tabs */}
        <div className="grid grid-cols-5 gap-1 p-2 bg-[var(--bw-soft)] dark:bg-[var(--bw-card)] border-b border-[var(--bw-line)] text-[11px] font-extrabold">
          {[
            { id: 'colors', label: 'Colors', icon: Palette },
            { id: 'fonts', label: 'Fonts', icon: Type },
            { id: 'highlight', label: 'Highlight', icon: Sun },
            { id: 'pins', label: 'Pin & Drag', icon: Pin },
            { id: 'menu', label: 'Menu', icon: EyeOff },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`py-2 px-2 rounded-xl flex items-center justify-center gap-1 cursor-pointer transition ${
                  active ? 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-white/70'
                }`}
              >
                <Icon size={13} /> {t.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Studio Controls */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {tab === 'menu' && (
            <div className="space-y-4">
              <p className="text-[11px] text-[var(--bw-muted)]">
                Untick an app or a screen to hide it from everyone&apos;s menu and home launcher. You still see it, so you can turn it back on.
                To hide or add sections inside a page, open the page and use <b>Edit page</b> in the top bar.
              </p>
              {NAV.map((s) => {
                const appOff = config.hiddenNav.includes(`app:${s.key}`);
                const flip = (k: string) =>
                  update({ hiddenNav: config.hiddenNav.includes(k) ? config.hiddenNav.filter((x) => x !== k) : [...config.hiddenNav, k] });
                return (
                  <div key={s.key} className="rounded-xl border border-[var(--bw-line)] p-3 space-y-1.5">
                    <label className="flex items-center gap-2 font-extrabold">
                      <input type="checkbox" checked={!appOff} onChange={() => flip(`app:${s.key}`)} /> {s.label}
                    </label>
                    {!appOff && (
                      <div className="grid gap-1 ps-5">
                        {s.items.map((i) => (
                          <label key={i.to} className="flex items-center gap-2">
                            <input type="checkbox" checked={!config.hiddenNav.includes(i.to)} onChange={() => flip(i.to)} /> {i.label}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'colors' && (
            <>
              {UI_BASELINE_LOCKED && (
                <div className="rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-panel)] text-white p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-gold)]">
                      Locked Sovereign DIFC Base Record
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-[var(--bw-gold-soft)] font-mono-num text-[10px] font-bold">
                      v{LOCKED_BASE_VERSION}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    Hardcoded canonical Betterway Mortgages corporate identity (Alabaster #F1EFE9 · Midnight Navy #070E1A · Sovereign Gold #D7B158 · Emerald #0E6954). Colour overrides are locked to preserve DIFC institutional consistency across all staff &amp; client views.
                  </p>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Canonical Brand Swatches {UI_BASELINE_LOCKED ? '(Locked)' : ''}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {UI_PRESETS.map((p) => {
                    const active = config.presetId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={UI_BASELINE_LOCKED && p.id !== 'sovereign-difc'}
                        onClick={() => update({ presetId: p.id, ...p.patch })}
                        className={`p-2.5 rounded-xl border text-start transition ${
                          active
                            ? 'border-[var(--bw-gold)] bg-[var(--bw-gold-tint)]/70 dark:bg-[var(--bw-gold-tint)] ring-1 ring-[var(--bw-gold)] cursor-pointer'
                            : UI_BASELINE_LOCKED
                              ? 'border-[var(--bw-line)] bg-white/60 dark:bg-[var(--bw-soft)] opacity-55 cursor-not-allowed'
                              : 'border-[var(--bw-line)] bg-white dark:bg-[var(--bw-soft)] hover:border-[var(--bw-primary)] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1.5">
                          <div className="flex items-center gap-1">
                            {p.swatch.map((hex, i) => (
                              <span
                                key={i}
                                className="size-4 rounded-full border border-black/15 shadow-xs"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {active && <Check size={13} className="text-[var(--bw-gold-deep)]" />}
                        </div>
                        <div className="font-bold text-[11px] leading-tight text-slate-900 dark:text-white">{p.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)]/45 p-3 space-y-2.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <div>
                    <div className="font-bold text-[var(--bw-ink)]">Subtle Institutional Ambient Layer</div>
                    <div className="text-[10.5px] text-[var(--bw-muted)]">
                      Sovereign Gold (#d7b158) &amp; Emerald (#0e6954) micro-gradient backdrop
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.ambientMotion !== false}
                    onChange={(e) => update({ ambientMotion: e.target.checked })}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    window.dispatchEvent(new Event('bw:toggle-page-edit'));
                  }}
                  className="w-full rounded-xl bg-[var(--bw-panel)] hover:bg-[var(--bw-panel-raised)] text-white py-2 px-3 text-[11.5px] font-bold cursor-pointer border-0"
                >
                  Open Ultimate Page Builder (Add Sections, Sub-Pages, Excel Sheets, Tables, Dashboards &amp; Sticky Notes)
                </button>
              </div>

              <div className="space-y-3 pt-2 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Locked Sovereign Surface Tokens
                </div>
                {(
                  [
                    ['bgColor', 'Canvas Alabaster Surface', true],
                    ['cardBgColor', 'Card Pure White Surface', false],
                    ['heroBgColor', 'Midnight Banking Navy Panel', false],
                    ['textColor', 'Primary Ink Typography', false],
                    ['mutedColor', 'Secondary Label Ink', false],
                    ['highlightColor', 'Sovereign Emerald Accent', false],
                    ['goldColor', 'Champagne Sovereign Gold', false],
                    ['borderColor', 'Precision Hairline Border', false],
                  ] as const
                ).map(([field, label, isBg]) => (
                  <div
                    key={field}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50"
                  >
                    <div className="font-bold text-slate-800 dark:text-slate-100">{label}</div>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        disabled={UI_BASELINE_LOCKED}
                        value={config[field]}
                        onChange={(e) =>
                          update({
                            presetId: 'custom',
                            [field]: e.target.value,
                            ...(isBg ? { useCustomBgSolid: true } : {}),
                          } as Partial<UiCustomConfig>)
                        }
                        aria-label={label}
                        className="size-8 rounded-lg border border-black/15 bg-transparent disabled:opacity-80"
                      />
                      <input
                        type="text"
                        readOnly={UI_BASELINE_LOCKED}
                        value={config[field]}
                        onChange={(e) =>
                          update({
                            presetId: 'custom',
                            [field]: e.target.value,
                            ...(isBg ? { useCustomBgSolid: true } : {}),
                          } as Partial<UiCustomConfig>)
                        }
                        className="w-20 h-8 px-2 rounded-lg border border-[var(--bw-line)] bg-white dark:bg-[var(--bw-card)] font-mono-num text-[11px] text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'fonts' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Font Type / Family
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      ['jakarta', 'Plus Jakarta Sans (Fernly default)'],
                      ['system', 'Operating-system font'],
                      ['serif', 'Serif headings (Georgia)'],
                      ['geometric', 'Segoe / Helvetica'],
                      ['mono', 'IBM Plex Mono'],
                      ['arabic', 'IBM Plex Sans Arabic (bilingual)'],
                    ] as Array<[FontFamilyChoice, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update({ fontFamily: id })}
                      className={`px-3.5 py-2.5 rounded-xl border text-start font-bold cursor-pointer flex items-center justify-between ${
                        config.fontFamily === id
                          ? 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] border-[var(--bw-primary-mid)]'
                          : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)] text-slate-800 dark:text-slate-100 hover:border-[var(--bw-primary)]'
                      }`}
                    >
                      <span>{label}</span>
                      {config.fontFamily === id && <Check size={14} />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--bw-line)]">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                    Font Size Scale
                  </span>
                  <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">{config.fontSizePct}%</span>
                </div>
                <input
                  type="range"
                  min={88}
                  max={124}
                  step={2}
                  value={config.fontSizePct}
                  onChange={(e) => update({ fontSizePct: Number(e.target.value) })}
                  className="w-full accent-[var(--bw-primary)] cursor-pointer"
                />
                <div className="flex justify-between gap-1.5">
                  {[
                    ['Compact', 92],
                    ['Default', 100],
                    ['Comfort', 108],
                    ['Large', 116],
                  ].map(([lbl, pct]) => (
                    <button
                      key={String(lbl)}
                      type="button"
                      onClick={() => update({ fontSizePct: Number(pct) })}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                        config.fontSizePct === pct
                          ? 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] border-[var(--bw-primary-mid)]'
                          : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Font Style &amp; Weight
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['normal', 'Standard'],
                      ['bold-clarity', 'Bold Clarity'],
                      ['italic-headings', 'Italic Titles'],
                    ] as Array<[FontStyleChoice, string]>
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => update({ fontStyle: st })}
                      className={`py-2 px-2 rounded-xl border font-bold text-[11px] cursor-pointer ${
                        config.fontStyle === st
                          ? 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] border-[var(--bw-gold)]'
                          : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Letter Spacing
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['tight', 'normal', 'wide'] as const).map((ls) => (
                    <button
                      key={ls}
                      type="button"
                      onClick={() => update({ letterSpacing: ls })}
                      className={`py-2 rounded-xl border font-bold capitalize cursor-pointer ${
                        config.letterSpacing === ls
                          ? 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] border-[var(--bw-primary-mid)]'
                          : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)]'
                      }`}
                    >
                      {ls}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'highlight' && (
            <div className="space-y-5">
              {/* Highlight Feature Toggle */}
              <div className="p-4 rounded-2xl bg-[var(--bw-panel)] text-white border border-[var(--bw-primary-mid)]/40 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-display font-extrabold text-sm flex items-center gap-1.5 text-[var(--bw-primary-bright)]">
                      <Sun size={15} className="text-[var(--bw-gold-soft)]" /> Highlight Feature Mode
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Luminous border &amp; spotlight emphasis on pinned apps, live numbers, and key actions across the entire OS.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ highlightEnabled: !config.highlightEnabled })}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold cursor-pointer transition shrink-0 ${
                      config.highlightEnabled ? 'bg-[var(--bw-primary-mid)] text-[var(--bw-panel)]' : 'bg-white/15 text-slate-200'
                    }`}
                  >
                    {config.highlightEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  {(
                    [
                      ['emerald-glow', 'Emerald Glow'],
                      ['gold-ring', 'Royal Gold Ring'],
                      ['spotlight', 'Luminous Spotlight'],
                      ['high-contrast', 'High-Contrast Focus'],
                    ] as Array<[HighlightStyleChoice, string]>
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => update({ highlightEnabled: true, highlightStyle: st })}
                      className={`py-2 px-3 rounded-xl text-[11px] font-bold border cursor-pointer transition ${
                        config.highlightEnabled && config.highlightStyle === st
                          ? 'bg-[var(--bw-gold-soft)] text-[var(--bw-panel)] border-[var(--bw-gold-soft)]'
                          : 'bg-white/8 text-slate-200 border-white/15 hover:bg-white/16'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Card Roundness Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)] flex items-center gap-1.5">
                    <Sliders size={13} /> Card Corner Radius
                  </span>
                  <span className="font-mono-num font-extrabold">{config.cardRadiusPx}px</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={28}
                  step={2}
                  value={config.cardRadiusPx}
                  onChange={(e) => update({ cardRadiusPx: Number(e.target.value) })}
                  className="w-full accent-[var(--bw-primary)] cursor-pointer"
                />
              </div>

              {/* Card Density */}
              <div className="space-y-2 pt-2 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Card Spacing &amp; Size Density
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['compact', 'balanced', 'spacious'] as DensityChoice[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => update({ density: d })}
                      className={`py-2 rounded-xl border font-bold capitalize cursor-pointer ${
                        config.density === d
                          ? 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] border-[var(--bw-primary-mid)]'
                          : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'pins' && (
            <div className="space-y-5">
              {/* Floating Draggable Pinned Options Widget Control */}
              <div className="p-4 rounded-2xl bg-[var(--bw-panel)] text-white border border-[var(--bw-gold)]/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-extrabold text-sm text-[var(--bw-gold-soft)] flex items-center gap-1.5">
                      <Pin size={14} /> Floating Draggable Quick Bar
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Pin important options and drag the floating bar anywhere on your screen.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ dockMode: config.dockMode === 'floating' ? 'hidden' : 'floating' })}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold cursor-pointer shrink-0 ${
                      config.dockMode === 'floating' ? 'bg-[var(--bw-primary-mid)] text-[var(--bw-panel)]' : 'bg-white/15 text-slate-200'
                    }`}
                  >
                    {config.dockMode === 'floating' ? 'VISIBLE' : 'SHOW'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {ALL_QUICK_SHORTCUTS.map((sc) => {
                    const active = config.pinnedShortcuts.some((x) => x.id === sc.id);
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => toggleShortcut(sc.id)}
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                          active
                            ? 'bg-[var(--bw-primary-mid)] text-[var(--bw-panel)]'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20 border border-white/10'
                        }`}
                      >
                        <Pin size={10} /> {sc.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Drag & Pin Order for Applications Grid */}
              <div className="space-y-2">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Pin &amp; Drag Apps Order (Also Draggable Directly on Home!)
                </div>
                <p className="text-[11px] text-[var(--bw-muted)]">
                  Drag rows or use arrows to reorder your 4-column apps grid. Pinned apps glow &amp; sit in your Pinned Strip.
                </p>
                <div className="space-y-1.5 max-h-[340px] overflow-y-auto pe-1">
                  {orderedKeys.map((key) => {
                    const pinned = config.pinnedAppKeys.includes(key);
                    return (
                      <div
                        key={key}
                        draggable
                        onDragStart={() => setDragKey(key)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => dropAppOn(key)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing ${
                          pinned
                            ? 'bg-[var(--bw-gold-tint)]/70 dark:bg-[var(--bw-gold-tint)] border-[var(--bw-gold)]'
                            : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <GripVertical size={14} className="text-[var(--bw-muted)] shrink-0" />
                          <span className="font-bold truncate text-slate-900 dark:text-white">
                            {APP_LABEL_MAP[key] || key}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveApp(key, -1)}
                            className="size-6 rounded-lg hover:bg-black/10 flex items-center justify-center cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveApp(key, 1)}
                            className="size-6 rounded-lg hover:bg-black/10 flex items-center justify-center cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePinApp(key)}
                            className={`size-7 rounded-lg flex items-center justify-center cursor-pointer ${
                              pinned ? 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)]' : 'hover:bg-black/10 text-slate-500'
                            }`}
                            title={pinned ? 'Unpin app' : 'Pin app'}
                          >
                            {pinned ? <PinOff size={12} /> : <Pin size={12} />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Confirm */}
        <div className="px-5 py-3 border-t border-[var(--bw-line)] bg-[var(--bw-gold-tint)] dark:bg-[var(--bw-card)] flex items-center justify-between text-[11px]">
          <span className="text-[var(--bw-muted)] font-semibold">Published globally for all staff (Web &amp; Mobile)</span>
          <button type="button" onClick={onClose} className="bw-btn bw-btn-obsidian text-xs py-1.5 min-h-[34px] px-4">
            Done
          </button>
        </div>
      </aside>
    </div>
  );
}

/**
 * Floating Draggable Pinned Options Dock — users can grab the handle & drag it anywhere on screen!
 */
export function FloatingPinnedDock({
  config,
  onChange,
  onOpenCustomizer,
}: {
  config: UiCustomConfig;
  onChange: (next: UiCustomConfig) => void;
  onOpenCustomizer: () => void;
}) {
  const dockRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const dragOffset = useRef({ dx: 0, dy: 0 });

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(320, window.innerHeight);
      const nx = Math.max(1, Math.min(82, ((e.clientX - dragOffset.current.dx) / vw) * 100));
      const ny = Math.max(8, Math.min(90, ((e.clientY - dragOffset.current.dy) / vh) * 100));
      onChange({ ...config, dockPos: { x: Math.round(nx), y: Math.round(ny) } });
    };
    const onUp = () => setDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, config, onChange]);

  if (config.dockMode !== 'floating' || config.pinnedShortcuts.length === 0) return null;

  return (
    <div
      ref={dockRef}
      style={{ left: `${config.dockPos.x}%`, top: `${config.dockPos.y}%` }}
      className="fixed z-[65] no-print flex items-center gap-1.5 px-2.5 py-2 rounded-full bg-[var(--bw-panel)]/95 backdrop-blur-xl text-white border border-[var(--bw-primary-mid)]/45 shadow-2xl max-w-[92vw] overflow-x-auto"
      aria-label="Pinned Quick Options Dock"
    >
      <button
        type="button"
        onPointerDown={(e) => {
          const rect = dockRef.current?.getBoundingClientRect();
          if (rect) {
            dragOffset.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
          }
          setDragging(true);
        }}
        className="size-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0 text-[var(--bw-gold-soft)]"
        title="Drag pinned bar anywhere on screen"
        aria-label="Drag pinned bar"
      >
        <GripHorizontal size={14} />
      </button>

      {config.pinnedShortcuts.map((sc) => {
        const isApi = sc.href.startsWith('/api/');
        const cls =
          'px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap bg-white/10 hover:bg-[var(--bw-primary-mid)] hover:text-[var(--bw-panel)] transition shrink-0';
        return isApi ? (
          <a key={sc.id} href={sc.href} className={cls}>
            {sc.label}
          </a>
        ) : (
          <Link key={sc.id} href={sc.href} className={cls}>
            {sc.label}
          </Link>
        );
      })}

      <button
        type="button"
        onClick={onOpenCustomizer}
        className="size-7 rounded-full bg-white/10 hover:bg-white/20 text-[var(--bw-primary-bright)] flex items-center justify-center cursor-pointer shrink-0"
        title="Customise pinned bar"
      >
        <Palette size={13} />
      </button>
      <button
        type="button"
        onClick={() => onChange({ ...config, dockMode: 'hidden' })}
        className="size-6 rounded-full hover:bg-white/15 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
        title="Hide floating dock"
      >
        <X size={12} />
      </button>
    </div>
  );
}

export { DEFAULT_UI_CONFIG };
