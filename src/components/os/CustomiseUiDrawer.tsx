'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { NAV } from '@/lib/os-nav';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Edit3,
  EyeOff,
  GripHorizontal,
  GripVertical,
  Layers,
  LayoutGrid,
  Palette,
  PanelLeft,
  Pin,
  PinOff,
  RotateCcw,
  Search,
  Sliders,
  Sun,
  Type,
  Upload,
  X,
} from '@/components/ui/icons';
import { ResponsiveSidebarDrawer } from './ResponsiveSidebarDrawer';
import {
  ALL_QUICK_SHORTCUTS,
  BADGE_STYLE_OPTIONS,
  BUTTON_STYLE_OPTIONS,
  CANVAS_PATTERN_OPTIONS,
  CARD_STYLE_OPTIONS,
  DEFAULT_APP_ORDER,
  DEFAULT_UI_CONFIG,
  FONT_FAMILY_OPTIONS,
  INPUT_STYLE_OPTIONS,
  KPI_TEMPLATE_OPTIONS,
  SIDEBAR_STYLE_OPTIONS,
  STICKY_THEME_OPTIONS,
  TABLE_STYLE_OPTIONS,
  TOPBAR_STYLE_OPTIONS,
  UI_PRESETS,
  sanitizeUiConfig,
  type DensityChoice,
  type FontFamilyChoice,
  type FontStyleChoice,
  type HighlightStyleChoice,
  type UiCustomConfig,
  type UiPreset,
} from '@/lib/ui-customizer';
import type {
  ButtonShapeId,
  CardBlurId,
  CardBorderStyleId,
  CardHoverId,
  CardShadowId,
  LetterSpacingId,
  LineHeightId,
  MotionSpeedId,
  NumericStyleId,
  SidebarWidthId,
  StickyPinId,
} from '@/lib/office/owner-config';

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

type StudioTab = 'themes' | 'fonts' | 'cards' | 'controls' | 'templates' | 'pins' | 'menu';

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;

function HexColorTextInput({
  value,
  ariaLabel,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  onCommit: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);

  const tryCommit = (raw: string) => {
    const trimmed = raw.trim();
    const normalized = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    if (HEX_6_RE.test(normalized)) {
      onCommit(normalized.toLowerCase());
      setDraft(normalized.toLowerCase());
      return true;
    }
    return false;
  };

  return (
    <input
      type="text"
      value={draft}
      aria-label={`${ariaLabel} hex code`}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (HEX_6_RE.test(next.trim())) {
          onCommit(next.trim().toLowerCase());
        }
      }}
      onBlur={() => {
        setFocused(false);
        if (!tryCommit(draft)) {
          setDraft(value);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          if (!tryCommit(draft)) setDraft(value);
          e.currentTarget.blur();
        }
      }}
      className="w-20 h-7 px-2 rounded-md border border-[var(--bw-line)] bg-[var(--bw-card)] font-mono-num text-[11px] text-[var(--bw-ink)]"
    />
  );
}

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
  const [tab, setTab] = useState<StudioTab>('themes');
  const [presetCat, setPresetCat] = useState<'All' | UiPreset['category']>('All');
  const [search, setSearch] = useState('');
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [showJsonTools, setShowJsonTools] = useState(false);
  const [jsonMsg, setJsonMsg] = useState<string | null>(null);

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return UI_PRESETS.filter((p) => {
      if (presetCat !== 'All' && p.category !== presetCat) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
    });
  }, [presetCat, search]);

  const filteredFonts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return FONT_FAMILY_OPTIONS;
    return FONT_FAMILY_OPTIONS.filter((f) => f.label.toLowerCase().includes(q) || f.id.toLowerCase().includes(q));
  }, [search]);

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

  const exportThemeJson = async () => {
    const payload = JSON.stringify(config, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      setJsonMsg('Theme JSON copied to clipboard.');
    } catch {
      setImportText(payload);
      setJsonMsg('Theme JSON placed in box below.');
    }
  };

  const applyImportedJson = () => {
    try {
      const parsed = JSON.parse(importText) as Partial<UiCustomConfig>;
      onChange(sanitizeUiConfig(parsed));
      setJsonMsg('Custom theme JSON applied live across OS.');
      setImportText('');
    } catch {
      setJsonMsg('Invalid JSON format — please check syntax.');
    }
  };

  const orderedKeys = [...config.appOrder, ...DEFAULT_APP_ORDER.filter((k) => !config.appOrder.includes(k))];

  const chipBtn = (active: boolean) =>
    `py-2 px-2.5 rounded-xl border text-[11px] font-bold cursor-pointer transition text-start ${
      active
        ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-gold)] shadow-xs'
        : 'bg-white dark:bg-[var(--bw-soft)] border-[var(--bw-line)] text-slate-800 dark:text-slate-100 hover:border-[var(--bw-primary)]'
    }`;

  return (
    <ResponsiveSidebarDrawer
      open={open}
      onClose={onClose}
      ariaLabel="Customise UI Studio"
      maxWidthClass="max-w-[520px]"
      zIndexClass="z-[96]"
      dedicatedHref="/os/utilities?tab=customise"
      dedicatedLabel="Full Page"
      eyebrow={
        <>
          <Palette size={12} /> 200+ Live Options · 21st.dev FX, Themes &amp; Stickies
        </>
      }
      title="Customise UI Studio"
      badge={
        <span className="px-2 py-0.5 rounded-full bg-[#0e6954] text-white text-[9.5px] font-extrabold uppercase tracking-wider shrink-0">
          Owner &amp; Admin
        </span>
      }
      headerActions={
        <button
          type="button"
          onClick={onReset}
          className="px-2.5 h-8 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-[10.5px] font-semibold text-[#ecd9a2] inline-flex items-center gap-1 cursor-pointer"
          title="Reset to default Sovereign DIFC Base"
        >
          <RotateCcw size={12} /> Reset
        </button>
      }
      subHeader={
        <>
          {/* Live Interactive Quick-Launch Bar + Search + Live Workspace Popup */}
          <div className="px-3.5 sm:px-4 py-2.5 bg-[var(--bw-soft)] border-b border-[var(--bw-line)] flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[140px]">
              <Search size={13} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search themes, fonts…"
                className="w-full h-8 ps-8 pe-3 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] text-[11.5px] text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                window.dispatchEvent(new Event('bw:open-workspace-popup'));
              }}
              className="h-8 px-2.5 rounded-lg bg-[#070e1a] hover:bg-[#132238] text-[#ecd9a2] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              title="Open Live Workspace Popup & Live Activity Navigator"
            >
              <PanelLeft size={12} /> Live Popup
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                window.dispatchEvent(new Event('bw:toggle-page-edit'));
              }}
              className="h-8 px-2.5 rounded-lg bg-[#0e6954] hover:bg-[#0a4a3e] text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Edit3 size={12} /> Edit UI
            </button>
          </div>

          {/* 7 Studio Category Tabs — horizontal scroll on narrow screens so labels never clip */}
          <div className="flex overflow-x-auto sm:grid sm:grid-cols-7 gap-1 p-1.5 bg-[var(--bw-bg)] dark:bg-[var(--bw-card)] border-b border-[var(--bw-line)] text-[10px] font-extrabold">
            {(
              [
                ['themes', 'Themes', Palette],
                ['fonts', 'Fonts', Type],
                ['cards', 'Cards', LayoutGrid],
                ['controls', 'Controls', Sliders],
                ['templates', 'Shell/FX', Layers],
                ['pins', 'Pin/Dock', Pin],
                ['menu', 'Menu', EyeOff],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`min-w-[64px] sm:min-w-0 shrink-0 py-2 px-1.5 sm:px-1 rounded-lg flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
                    active
                      ? 'bg-[#070e1a] text-[#ecd9a2] shadow-xs'
                      : 'text-[var(--bw-body)] hover:bg-[var(--bw-card)]'
                  }`}
                >
                  <Icon size={13} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </>
      }
      footer={
        <div className="px-4 sm:px-5 py-3 border-t border-[var(--bw-line)] bg-[var(--bw-gold-tint)] dark:bg-[var(--bw-card)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-[var(--bw-muted)] font-semibold">
            Live &amp; saved globally · Only Owners &amp; Admin can edit
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#070e1a] text-white text-xs font-bold cursor-pointer hover:bg-[#132238]"
          >
            Done
          </button>
        </div>
      }
    >
      <div className="p-4 sm:p-5 space-y-5 text-xs">
          {/* ===================== TAB 1: THEMES, 14 COLORS & 21ST.DEV CANVAS PATTERNS ===================== */}
          {tab === 'themes' && (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                    24 Curated Themes (incl. 21st.dev Presets)
                  </span>
                  <span className="text-[10px] font-mono-num text-[var(--bw-muted)]">{filteredPresets.length} shown</span>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(['All', 'Sovereign', '21st.dev', 'Private Bank', 'Editorial Light', 'Executive Dark'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPresetCat(cat)}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer border transition ${
                        presetCat === cat
                          ? 'bg-[#070e1a] text-[#ecd9a2] border-[#070e1a]'
                          : 'bg-[var(--bw-card)] border-[var(--bw-line)] text-[var(--bw-body)] hover:border-[var(--bw-primary)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[290px] overflow-y-auto pe-1">
                  {filteredPresets.map((p) => {
                    const active = config.presetId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => update({ presetId: p.id, ...p.patch })}
                        className={`p-2.5 rounded-xl border text-start transition cursor-pointer ${
                          active
                            ? 'border-[#d7b158] bg-[#faf5e8] dark:bg-[rgba(215,177,88,0.16)] ring-1 ring-[#d7b158]'
                            : 'border-[var(--bw-line)] bg-[var(--bw-card)] dark:bg-[var(--bw-soft)] hover:border-[var(--bw-primary)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <div className="flex items-center gap-1">
                            {p.swatch.map((hex, i) => (
                              <span
                                key={i}
                                className="size-3.5 rounded-full border border-black/15"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--bw-soft)] text-[var(--bw-muted)]">
                            {p.category}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-[11px] leading-tight text-[var(--bw-ink)] truncate">
                            {p.name}
                          </span>
                          {active && <Check size={12} className="text-[#0e6954] dark:text-[#ecd9a2] shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 10 21st.dev Canvas Background Patterns */}
              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  10 Canvas Background Patterns (21st.dev)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {CANVAS_PATTERN_OPTIONS.map((pat) => (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => update({ canvasPattern: pat.id, useCustomBgSolid: false })}
                      className={chipBtn(config.canvasPattern === pat.id)}
                    >
                      <div className="font-bold text-[11px]">{pat.label}</div>
                      <div className={`text-[9.5px] font-normal ${config.canvasPattern === pat.id ? 'text-slate-300' : 'text-[var(--bw-muted)]'}`}>
                        {pat.desc}
                      </div>
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-2.5 cursor-pointer">
                  <div>
                    <div className="font-bold text-[var(--bw-ink)] text-[11px]">Ambient Motion Orbs</div>
                    <div className="text-[10px] text-[var(--bw-muted)]">Subtle emerald &amp; gold floating canvas aura</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(config.ambientMotion)}
                    onChange={(e) => update({ ambientMotion: e.target.checked })}
                  />
                </label>
              </div>

              {/* 14 Granular Live Colour Tokens */}
              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  14 Granular Live Colour Pickers (Every Surface)
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      ['bgColor', 'Canvas Background', true],
                      ['cardBgColor', 'Card Surface', false],
                      ['heroBgColor', 'Executive Hero / Dark Panel', false],
                      ['sidebarBgColor', 'Sidebar Rail Background', false],
                      ['topbarBgColor', 'Topbar Header Background', false],
                      ['textColor', 'Primary Typography Ink', false],
                      ['mutedColor', 'Secondary / Muted Ink', false],
                      ['highlightColor', 'Primary Brand Accent', false],
                      ['goldColor', 'Secondary Gold Accent', false],
                      ['borderColor', 'Card & Hairline Borders', false],
                      ['buttonBgColor', 'Primary Button Fill', false],
                      ['buttonTextColor', 'Primary Button Text', false],
                      ['tableHeaderBgColor', 'Table Header Tint', false],
                      ['inputBgColor', 'Input & Dropdown Surface', false],
                    ] as const
                  ).map(([field, label, isBg]) => (
                    <div
                      key={field}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]"
                    >
                      <span className="font-semibold text-[11px] text-[var(--bw-ink)] min-w-0 truncate">{label}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="color"
                          value={config[field]}
                          onChange={(e) =>
                            update({
                              presetId: 'custom',
                              [field]: e.target.value,
                              ...(isBg ? { useCustomBgSolid: true } : {}),
                            } as Partial<UiCustomConfig>)
                          }
                          aria-label={label}
                          className="size-7 rounded-md border border-[var(--bw-line-strong)] bg-[var(--bw-card)] cursor-pointer"
                        />
                        <HexColorTextInput
                          value={config[field]}
                          ariaLabel={label}
                          onCommit={(hex) =>
                            update({
                              presetId: 'custom',
                              [field]: hex,
                              ...(isBg ? { useCustomBgSolid: true } : {}),
                            } as Partial<UiCustomConfig>)
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* ===================== TAB 2: TYPOGRAPHY (18 BODY + 18 HEADING FONTS) ===================== */}
          {tab === 'fonts' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  18 Body Font Families
                </div>
                <div className="grid grid-cols-1 gap-1.5 max-h-[210px] overflow-y-auto pe-1">
                  {filteredFonts.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => update({ fontFamily: f.id })}
                      className={`px-3 py-2 rounded-xl border text-start cursor-pointer flex items-center justify-between gap-2 ${
                        config.fontFamily === f.id
                          ? 'bg-[#070e1a] text-white border-[#d7b158]'
                          : 'bg-[var(--bw-card)] border-[var(--bw-line)] text-[var(--bw-ink)] hover:border-[var(--bw-primary)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[11px]" style={{ fontFamily: f.stack }}>{f.label}</div>
                        <div className={`text-[10px] truncate ${config.fontFamily === f.id ? 'text-[#ecd9a2]' : 'text-[var(--bw-muted)]'}`} style={{ fontFamily: f.stack }}>
                          {f.sample}
                        </div>
                      </div>
                      {config.fontFamily === f.id && <Check size={14} className="text-[#d7b158] shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  18 Heading / Display Font Families
                </div>
                <select
                  value={config.headingFontFamily}
                  onChange={(e) => update({ headingFontFamily: e.target.value as FontFamilyChoice })}
                  className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] text-xs font-bold text-[var(--bw-ink)]"
                >
                  {FONT_FAMILY_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                    Global Font Size Scale
                  </span>
                  <span className="font-mono-num font-extrabold text-[var(--bw-ink)]">{config.fontSizePct}%</span>
                </div>
                <input
                  type="range"
                  min={85}
                  max={125}
                  step={1}
                  value={config.fontSizePct}
                  onChange={(e) => update({ fontSizePct: Number(e.target.value) })}
                  className="w-full accent-[var(--bw-primary)] cursor-pointer"
                />
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
                  {[
                    ['XS', 88],
                    ['Sm', 94],
                    ['Std', 100],
                    ['Md', 106],
                    ['Lg', 112],
                    ['XL', 120],
                  ].map(([lbl, pct]) => (
                    <button
                      key={String(lbl)}
                      type="button"
                      onClick={() => update({ fontSizePct: Number(pct) })}
                      className={chipBtn(config.fontSizePct === pct)}
                    >
                      <span className="block text-center">{lbl}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--bw-line)]">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-primary)]">Heading Weight</div>
                  <div className="grid grid-cols-5 gap-1">
                    {[500, 600, 700, 800, 900].map((w) => (
                      <button key={w} type="button" onClick={() => update({ headingWeight: w })} className={chipBtn(config.headingWeight === w)}>
                        <span className="block text-center text-[10px]">{w}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-primary)]">Body Weight</div>
                  <div className="grid grid-cols-3 gap-1">
                    {[400, 500, 600].map((w) => (
                      <button key={w} type="button" onClick={() => update({ bodyWeight: w })} className={chipBtn(config.bodyWeight === w)}>
                        <span className="block text-center text-[10px]">{w}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  5 Typography Styles
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['normal', 'Standard Clean'],
                      ['bold-clarity', 'Bold Clarity'],
                      ['italic-headings', 'Italic Editorial Titles'],
                      ['uppercase-labels', 'Uppercase Banking Labels'],
                      ['editorial-smallcaps', 'Small-Caps Headings'],
                    ] as Array<[FontStyleChoice, string]>
                  ).map(([st, lbl]) => (
                    <button key={st} type="button" onClick={() => update({ fontStyle: st })} className={chipBtn(config.fontStyle === st)}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Letter Spacing &amp; Line Height &amp; Numbers
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {(['tighter', 'tight', 'normal', 'relaxed', 'wide'] as LetterSpacingId[]).map((ls) => (
                    <button key={ls} type="button" onClick={() => update({ letterSpacing: ls })} className={chipBtn(config.letterSpacing === ls)}>
                      <span className="block text-center capitalize text-[10px]">{ls}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(['compact', 'normal', 'relaxed', 'airy'] as LineHeightId[]).map((lh) => (
                    <button key={lh} type="button" onClick={() => update({ lineHeight: lh })} className={chipBtn(config.lineHeight === lh)}>
                      <span className="block text-center capitalize text-[10px]">LH: {lh}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['tabular-mono', 'Tabular Mono'],
                      ['lining-proportional', 'Proportional'],
                      ['bold-figures', 'Bold Figures'],
                    ] as Array<[NumericStyleId, string]>
                  ).map(([ns, lbl]) => (
                    <button key={ns} type="button" onClick={() => update({ numericStyle: ns })} className={chipBtn(config.numericStyle === ns)}>
                      <span className="block text-center text-[10px]">{lbl}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===================== TAB 3: CARDS & 21ST.DEV CONTAINERS ===================== */}
          {tab === 'cards' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  10 Card Surface Templates (incl. 21st.dev)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {CARD_STYLE_OPTIONS.map((cs) => (
                    <button key={cs.id} type="button" onClick={() => update({ cardStyle: cs.id })} className={chipBtn(config.cardStyle === cs.id)}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{cs.label}</span>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded ${config.cardStyle === cs.id ? 'bg-[#d7b158]/20 text-[#ecd9a2]' : 'bg-black/5 text-slate-600'}`}>
                          {cs.badge}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                    Card Corner Radius
                  </span>
                  <span className="font-mono-num font-extrabold">{config.cardRadiusPx}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={32}
                  step={2}
                  value={config.cardRadiusPx}
                  onChange={(e) => update({ cardRadiusPx: Number(e.target.value) })}
                  className="w-full accent-[var(--bw-primary)] cursor-pointer"
                />
                <div className="grid grid-cols-5 gap-1">
                  {[
                    ['Sharp', 0],
                    ['Swiss', 8],
                    ['DIFC', 18],
                    ['Soft', 24],
                    ['Ultra', 32],
                  ].map(([lbl, px]) => (
                    <button key={String(lbl)} type="button" onClick={() => update({ cardRadiusPx: Number(px) })} className={chipBtn(config.cardRadiusPx === px)}>
                      <span className="block text-center text-[10px]">{lbl}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--bw-line)]">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-primary)]">Border Width</div>
                  <div className="grid grid-cols-4 gap-1">
                    {[0, 1, 2, 3].map((bw) => (
                      <button key={bw} type="button" onClick={() => update({ cardBorderWidthPx: bw })} className={chipBtn(config.cardBorderWidthPx === bw)}>
                        <span className="block text-center">{bw}px</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--bw-primary)]">Border Style</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['solid', 'dashed', 'double'] as CardBorderStyleId[]).map((bs) => (
                      <button key={bs} type="button" onClick={() => update({ cardBorderStyle: bs })} className={chipBtn(config.cardBorderStyle === bs)}>
                        <span className="block text-center capitalize text-[10px]">{bs}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  6 Shadow Elevations &amp; 4 Glass Blur Levels
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['none', 'subtle', 'medium', 'elevated', 'dramatic', '21st-layered-glow'] as CardShadowId[]).map((sh) => (
                    <button key={sh} type="button" onClick={() => update({ cardShadow: sh })} className={chipBtn(config.cardShadow === sh)}>
                      <span className="block text-center capitalize text-[10px]">{sh.replace(/-/g, ' ')}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['none', 'sm', 'md', 'lg'] as CardBlurId[]).map((bl) => (
                    <button key={bl} type="button" onClick={() => update({ cardBlur: bl })} className={chipBtn(config.cardBlur === bl)}>
                      <span className="block text-center uppercase text-[10px]">Blur: {bl}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Card Hover &amp; Animation Effects (Default: Off)
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['none', 'None (Static)'],
                      ['lift-2px', 'Lift 2px'],
                      ['lift-4px', 'Lift 4px'],
                      ['border-accent', 'Border Accent'],
                      ['21st-glow-rim', '21st Glow Rim'],
                      ['scale-subtle', 'Scale Subtle'],
                    ] as Array<[CardHoverId, string]>
                  ).map(([hv, lbl]) => (
                    <button key={hv} type="button" onClick={() => update({ cardHoverEffect: hv })} className={chipBtn(config.cardHoverEffect === hv)}>
                      <span className="block text-center text-[10px]">{lbl}</span>
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-2.5 cursor-pointer">
                  <div>
                    <div className="font-bold text-[var(--bw-ink)] text-[11px]">Card Motion &amp; Shimmer Animations</div>
                    <div className="text-[10px] text-[var(--bw-muted)]">Welcome card beam sweep &amp; subtle orbital arc motion (off by default)</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(config.cardMotionEnabled)}
                    onChange={(e) => update({ cardMotionEnabled: e.target.checked })}
                  />
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                  {(['tight', 'compact', 'balanced', 'spacious', 'executive'] as DensityChoice[]).map((d) => (
                    <button key={d} type="button" onClick={() => update({ density: d })} className={chipBtn(config.density === d)}>
                      <span className="block text-center capitalize text-[10px]">{d}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===================== TAB 4: BUTTONS, INPUTS, TABLES & BADGES ===================== */}
          {tab === 'controls' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  8 Button Styles (incl. 21st.dev Shimmer &amp; Gradient Rim)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {BUTTON_STYLE_OPTIONS.map((bs) => (
                    <button key={bs.id} type="button" onClick={() => update({ buttonStyle: bs.id })} className={chipBtn(config.buttonStyle === bs.id)}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{bs.label}</span>
                        <span className={`text-[9px] px-1.5 py-0.5 rounded ${config.buttonStyle === bs.id ? 'bg-[#d7b158]/20 text-[#ecd9a2]' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)]'}`}>
                          {bs.tag}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(['sharp', 'rounded', 'soft', 'pill'] as ButtonShapeId[]).map((sh) => (
                    <button key={sh} type="button" onClick={() => update({ buttonShape: sh })} className={chipBtn(config.buttonShape === sh)}>
                      <span className="block text-center capitalize text-[10px]">Shape: {sh}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  6 Input &amp; Dropdown Styles
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {INPUT_STYLE_OPTIONS.map((is) => (
                    <button key={is.id} type="button" onClick={() => update({ inputStyle: is.id })} className={chipBtn(config.inputStyle === is.id)}>
                      {is.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] font-bold text-[var(--bw-muted)]">Input Corner Radius</span>
                  <span className="font-mono-num text-[11px] font-bold">{config.inputRadiusPx}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={2}
                  value={config.inputRadiusPx}
                  onChange={(e) => update({ inputRadiusPx: Number(e.target.value) })}
                  className="w-full accent-[var(--bw-primary)] cursor-pointer"
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  6 Data Table &amp; Ledger Templates
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TABLE_STYLE_OPTIONS.map((ts) => (
                    <button key={ts.id} type="button" onClick={() => update({ tableStyle: ts.id })} className={chipBtn(config.tableStyle === ts.id)}>
                      {ts.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  5 Status Badge &amp; Pill Styles
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BADGE_STYLE_OPTIONS.map((bg) => (
                    <button key={bg.id} type="button" onClick={() => update({ badgeStyle: bg.id })} className={chipBtn(config.badgeStyle === bg.id)}>
                      {bg.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===================== TAB 5: SHELL, KPI TEMPLATES, STICKY THEMES & 21ST.DEV FX ===================== */}
          {tab === 'templates' && (
            <div className="space-y-5">
              {/* Live Workspace Popup & Dedicated Sidebar Control (Moved from Home Page into Customise UI) */}
              <div className="p-3.5 rounded-2xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)]/55 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-extrabold text-xs text-[var(--bw-ink)] flex items-center gap-1.5">
                      <PanelLeft size={13} className="text-[var(--bw-primary)]" /> Live Workspace Popup &amp; Dedicated Sidebar
                    </div>
                    <p className="m-0 text-[10.5px] text-[var(--bw-muted)] mt-0.5">
                      Hidden from the Home page top bar by default. Launch it here or toggle it on for the Home header.
                    </p>
                  </div>
                </div>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-2.5 cursor-pointer">
                  <span className="font-bold text-[var(--bw-ink)] text-[11px]">Show Live Workspace Popup Button on Home Page</span>
                  <input
                    type="checkbox"
                    checked={Boolean(config.showLiveWorkspacePopup)}
                    onChange={(e) => update({ showLiveWorkspacePopup: e.target.checked })}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new Event('bw:open-workspace-popup'));
                    }}
                    className="px-3 py-1.5 rounded-full bg-[#070e1a] text-[#ecd9a2] text-[11px] font-bold cursor-pointer border-0"
                  >
                    Open Live Workspace Popup
                  </button>
                  <Link
                    href="/os/sidebar"
                    onClick={onClose}
                    className="px-3 py-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-[var(--bw-ink)] text-[11px] font-bold no-underline"
                  >
                    Open Dedicated Sidebar Page →
                  </Link>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  6 Sidebar Styles &amp; Width
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SIDEBAR_STYLE_OPTIONS.map((ss) => (
                    <button key={ss.id} type="button" onClick={() => update({ sidebarStyle: ss.id })} className={chipBtn(config.sidebarStyle === ss.id)}>
                      {ss.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['narrow', 'standard', 'wide'] as SidebarWidthId[]).map((sw) => (
                    <button key={sw} type="button" onClick={() => update({ sidebarWidth: sw })} className={chipBtn(config.sidebarWidth === sw)}>
                      <span className="block text-center capitalize text-[10px]">Width: {sw}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  5 Topbar Header Templates
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TOPBAR_STYLE_OPTIONS.map((ts) => (
                    <button key={ts.id} type="button" onClick={() => update({ topbarStyle: ts.id })} className={chipBtn(config.topbarStyle === ts.id)}>
                      {ts.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  6 KPI Metric Tile Templates
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {KPI_TEMPLATE_OPTIONS.map((kt) => (
                    <button key={kt.id} type="button" onClick={() => update({ kpiTemplate: kt.id })} className={chipBtn(config.kpiTemplate === kt.id)}>
                      {kt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  6 Sticky Note Themes &amp; 3 Pin Styles
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {STICKY_THEME_OPTIONS.map((st) => (
                    <button key={st.id} type="button" onClick={() => update({ stickyTheme: st.id })} className={chipBtn(config.stickyTheme === st.id)}>
                      {st.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['tilted-tape', 'Tilted + Tape'],
                      ['straight-clean', 'Straight Clean'],
                      ['pinned-dot', 'Gold Pin Tack'],
                    ] as Array<[StickyPinId, string]>
                  ).map(([sp, lbl]) => (
                    <button key={sp} type="button" onClick={() => update({ stickyPinStyle: sp })} className={chipBtn(config.stickyPinStyle === sp)}>
                      <span className="block text-center text-[10px]">{lbl}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[#070e1a] text-white border border-[#d7b158]/35 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-extrabold text-xs text-[#ecd9a2] flex items-center gap-1.5">
                      <Sun size={14} className="text-[#d7b158]" /> 21st.dev Highlight &amp; Motion FX
                    </div>
                    <p className="text-[10.5px] text-slate-300 mt-0.5">
                      Border beams, aurora crowns, spotlights &amp; focus rings across all OS cards.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ highlightEnabled: !config.highlightEnabled })}
                    className={`px-3 py-1 rounded-full text-[10.5px] font-extrabold cursor-pointer ${
                      config.highlightEnabled ? 'bg-[#0e6954] text-white' : 'bg-white/15 text-slate-200'
                    }`}
                  >
                    {config.highlightEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['gold-ring', 'Sovereign Gold Ring'],
                      ['emerald-glow', 'Emerald Accent Rim'],
                      ['spotlight', 'Pinned Spotlight'],
                      ['high-contrast', 'High-Contrast 2px'],
                      ['21st-border-beam', '21st.dev Border Beam'],
                      ['21st-aurora-top', '21st.dev Aurora Crown'],
                      ['21st-kinetic-underline', '21st.dev Heading Rule'],
                    ] as Array<[HighlightStyleChoice, string]>
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => update({ highlightEnabled: true, highlightStyle: st })}
                      className={`py-1.5 px-2.5 rounded-lg text-[10.5px] font-bold border cursor-pointer transition text-start ${
                        config.highlightEnabled && config.highlightStyle === st
                          ? 'bg-[#ecd9a2] text-[#070e1a] border-[#ecd9a2]'
                          : 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/20'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 pt-1">
                  {(['instant', 'snappy', 'smooth', 'calm'] as MotionSpeedId[]).map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => update({ motionSpeed: ms })}
                      className={`py-1 rounded-lg text-[10px] font-bold capitalize border cursor-pointer ${
                        config.motionSpeed === ms
                          ? 'bg-[#0e6954] text-white border-[#0e6954]'
                          : 'bg-white/10 text-slate-300 border-white/15'
                      }`}
                    >
                      {ms}
                    </button>
                  ))}
                </div>
              </div>

              {/* Export / Import JSON Theme */}
              <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[11px] text-[var(--bw-ink)] flex items-center gap-1.5">
                    <Layers size={13} className="text-[var(--bw-primary)]" /> Theme Preset JSON Backup
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void exportThemeJson()}
                      className="px-2.5 py-1 rounded-lg bg-[#070e1a] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy size={11} /> Export
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowJsonTools((v) => !v)}
                      className="px-2.5 py-1 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-ink)] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Upload size={11} /> Import
                    </button>
                  </div>
                </div>
                {jsonMsg && <p className="m-0 text-[10.5px] font-semibold text-[var(--bw-primary)]">{jsonMsg}</p>}
                {showJsonTools && (
                  <div className="space-y-2">
                    <textarea
                      rows={4}
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      placeholder="Paste exported Betterway Theme JSON here…"
                      className="w-full rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] p-2 font-mono text-[10.5px] text-[var(--bw-ink)]"
                    />
                    <button
                      type="button"
                      onClick={applyImportedJson}
                      className="px-3 py-1.5 rounded-lg bg-[#0e6954] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download size={11} /> Apply Imported Theme
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ===================== TAB 6: PIN & DRAG DOCK ===================== */}
          {tab === 'pins' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-[#070e1a] text-white border border-[#d7b158]/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-display font-extrabold text-sm text-[#ecd9a2] flex items-center gap-1.5">
                      <Pin size={14} /> Floating Draggable Quick Bar
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Pin important options and drag the floating bar anywhere on screen.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => update({ dockMode: config.dockMode === 'floating' ? 'hidden' : 'floating' })}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold cursor-pointer shrink-0 ${
                      config.dockMode === 'floating' ? 'bg-[#0e6954] text-white' : 'bg-white/15 text-slate-200'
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
                            ? 'bg-[#ecd9a2] text-[#070e1a]'
                            : 'bg-white/10 text-slate-200 hover:bg-white/20 border border-white/10'
                        }`}
                      >
                        <Pin size={10} /> {sc.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
                  Pin &amp; Drag Apps Order
                </div>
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
                            ? 'bg-[#faf5e8] dark:bg-[rgba(215,177,88,0.16)] border-[#d7b158]'
                            : 'bg-[var(--bw-card)] dark:bg-[var(--bw-soft)] border-[var(--bw-line)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <GripVertical size={14} className="text-[var(--bw-muted)] shrink-0" />
                          <span className="font-bold truncate text-[var(--bw-ink)]">
                            {APP_LABEL_MAP[key] || key}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveApp(key, -1)}
                            className="size-6 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveApp(key, 1)}
                            className="size-6 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePinApp(key)}
                            className={`size-7 rounded-lg flex items-center justify-center cursor-pointer ${
                              pinned ? 'bg-[#070e1a] text-[#ecd9a2]' : 'hover:bg-black/10 dark:hover:bg-white/10 text-[var(--bw-muted)]'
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

          {/* ===================== TAB 7: MENU & SCREEN VISIBILITY ===================== */}
          {tab === 'menu' && (
            <div className="space-y-4">
              <p className="text-[11px] text-[var(--bw-muted)]">
                Untick an app or screen to hide it from everyone&apos;s menu and home launcher. Owners &amp; Admin still see it here so you can turn it back on anytime.
              </p>
              {NAV.map((s) => {
                const appOff = config.hiddenNav.includes(`app:${s.key}`);
                const flip = (k: string) =>
                  update({ hiddenNav: config.hiddenNav.includes(k) ? config.hiddenNav.filter((x) => x !== k) : [...config.hiddenNav, k] });
                return (
                  <div key={s.key} className="rounded-xl border border-[var(--bw-line)] p-3 space-y-1.5 bg-[var(--bw-card)]">
                    <label className="flex items-center gap-2 font-extrabold text-[var(--bw-ink)]">
                      <input type="checkbox" checked={!appOff} onChange={() => flip(`app:${s.key}`)} /> {s.label}
                    </label>
                    {!appOff && (
                      <div className="grid gap-1 ps-5">
                        {s.items.map((i) => (
                          <label key={i.to} className="flex items-center gap-2 text-[var(--bw-body)]">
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
      </div>
    </ResponsiveSidebarDrawer>
  );
}

/**
 * Floating Draggable Pinned Options Dock — users can grab the handle & drag it anywhere on screen!
 * Clamped safely inside the viewport so it never overflows narrow screens or collides with bottom chrome.
 */
export function FloatingPinnedDock({
  config,
  canCustomise = false,
  onChange,
  onOpenCustomizer,
}: {
  config: UiCustomConfig;
  canCustomise?: boolean;
  onChange: (next: UiCustomConfig) => void;
  onOpenCustomizer: () => void;
}) {
  const dockRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const dragOffset = useRef({ dx: 0, dy: 0 });

  useEffect(() => {
    if (!dragging || !canCustomise) return;
    const onMove = (e: PointerEvent) => {
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(320, window.innerHeight);
      const rect = dockRef.current?.getBoundingClientRect();
      const maxLeftPct = rect ? Math.max(2, ((vw - rect.width - 12) / vw) * 100) : 65;
      const nx = Math.max(2, Math.min(maxLeftPct, ((e.clientX - dragOffset.current.dx) / vw) * 100));
      const ny = Math.max(10, Math.min(76, ((e.clientY - dragOffset.current.dy) / vh) * 100));
      onChange({ ...config, dockPos: { x: Math.round(nx), y: Math.round(ny) } });
    };
    const onUp = () => setDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, canCustomise, config, onChange]);

  if (config.dockMode !== 'floating' || config.pinnedShortcuts.length === 0) return null;

  const clampedX = Math.max(2, Math.min(55, config.dockPos.x));
  const clampedY = Math.max(10, Math.min(76, config.dockPos.y));

  return (
    <div
      ref={dockRef}
      style={{ left: `min(${clampedX}vw, calc(100vw - 16px))`, top: `${clampedY}%`, maxWidth: `calc(100vw - ${clampedX}vw - 16px)` }}
      className="fixed z-[65] no-print flex items-center gap-1.5 px-2.5 py-2 rounded-full bg-[#070e1a]/95 backdrop-blur-xl text-white border border-[#d7b158]/40 shadow-2xl overflow-x-auto"
      aria-label="Pinned Quick Options Dock"
    >
      {canCustomise && (
        <button
          type="button"
          onPointerDown={(e) => {
            const rect = dockRef.current?.getBoundingClientRect();
            if (rect) {
              dragOffset.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
            }
            setDragging(true);
          }}
          className="size-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0 text-[#ecd9a2]"
          title="Drag pinned bar anywhere on screen"
          aria-label="Drag pinned bar"
        >
          <GripHorizontal size={14} />
        </button>
      )}

      {config.pinnedShortcuts.map((sc) => {
        const isApi = sc.href.startsWith('/api/');
        const cls =
          'px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap bg-white/10 hover:bg-[#0e6954] hover:text-white transition shrink-0';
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

      {canCustomise && (
        <>
          <button
            type="button"
            onClick={onOpenCustomizer}
            className="size-7 rounded-full bg-white/10 hover:bg-white/20 text-[#ecd9a2] flex items-center justify-center cursor-pointer shrink-0"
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
        </>
      )}
    </div>
  );
}

export { DEFAULT_UI_CONFIG };
