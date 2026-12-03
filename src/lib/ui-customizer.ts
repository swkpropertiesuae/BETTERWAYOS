'use client';

export type FontFamilyChoice =
  | 'jakarta'
  | 'system'
  | 'serif'
  | 'geometric'
  | 'mono'
  | 'arabic';

export type FontStyleChoice = 'normal' | 'italic-headings' | 'bold-clarity';
export type HighlightStyleChoice = 'emerald-glow' | 'gold-ring' | 'spotlight' | 'high-contrast';
export type DensityChoice = 'compact' | 'balanced' | 'spacious';
export type DockModeChoice = 'floating' | 'hidden';

export interface PinnedShortcutItem {
  id: string;
  label: string;
  href: string;
  accent?: 'emerald' | 'gold' | 'navy';
}

export interface UiCustomConfig {
  presetId: string;
  bgColor: string;
  useCustomBgSolid: boolean;
  cardBgColor: string;
  heroBgColor: string;
  textColor: string;
  mutedColor: string;
  highlightColor: string;
  goldColor: string;
  borderColor: string;
  fontFamily: FontFamilyChoice;
  fontSizePct: number; // 88 .. 125
  fontStyle: FontStyleChoice;
  letterSpacing: 'tight' | 'normal' | 'wide';
  cardRadiusPx: number; // 8 .. 28
  density: DensityChoice;
  highlightEnabled: boolean;
  highlightStyle: HighlightStyleChoice;
  pinnedAppKeys: string[];
  appOrder: string[];
  pinnedShortcuts: PinnedShortcutItem[];
  dockMode: DockModeChoice;
  dockPos: { x: number; y: number }; // percentage (0..85) or px offset from left/top
  /** Menu items (`to` links) and whole apps (`app:<key>`) the Owner hid from everyone else. */
  hiddenNav: string[];
  /** Floating Betterway logo-color background animation (enabled by default). */
  ambientMotion?: boolean;
}

export const ALL_QUICK_SHORTCUTS: PinnedShortcutItem[] = [
  { id: 'sc-place', label: "Warda's / Shabib's Place", href: '/os/place', accent: 'gold' },
  { id: 'sc-corner', label: "Warda's / Shabib's Corner", href: '/os/corner', accent: 'navy' },
  { id: 'sc-proposal', label: '3-Bank Proposal Maker', href: '/os/mortgage-desk?tab=proposal', accent: 'emerald' },
  { id: 'sc-calcs', label: '12 UAE Calculators', href: '/os/calculators', accent: 'emerald' },
  { id: 'sc-coord', label: 'Coordinator & Logins', href: '/os/coordinator', accent: 'navy' },
  { id: 'sc-pipeline', label: '12-Step Pipeline', href: '/os/pipeline', accent: 'emerald' },
  { id: 'sc-excel', label: 'Full 15-Sheet Excel', href: '/api/v1/utilities/master-backup-excel', accent: 'gold' },
  { id: 'sc-qr', label: 'Oud Metha QR Check-In', href: '/os/employees', accent: 'navy' },
  { id: 'sc-inside', label: 'Betterway Inside', href: '/os/inside', accent: 'emerald' },
  { id: 'sc-sip', label: 'SIP Call Desk', href: '/os/sip-calls', accent: 'gold' },
  { id: 'sc-meet', label: 'Video & Team Meetings', href: '/os/meetings', accent: 'emerald' },
  { id: 'sc-gps', label: 'Field GPS + SOS', href: '/os/field-gps', accent: 'emerald' },
  { id: 'sc-crm', label: 'Daily Leads (CRM)', href: '/os/crm', accent: 'navy' },
];

export const DEFAULT_APP_ORDER: string[] = [
  'place',
  'corner',
  'command-center',
  'dashboard',
  'master-log',
  'pipeline',
  'coordinator',
  'crm',
  'mortgage-desk',
  'calculators',
  'sales',
  'vault',
  'accounts',
  'compliance',
  'website-studio',
  'employees',
  'inside',
  'sip-calls',
  'field-gps',
  'ai',
  'utilities',
  'settings',
];

import {
  BETTERWAY_OS_LOCKED_BASELINE,
  BETTERWAY_SOVEREIGN_TOKENS,
  LOCKED_BASE_VERSION,
  UI_BASELINE_LOCKED,
} from '@/lib/domain/brand-baseline';

export { BETTERWAY_OS_LOCKED_BASELINE, LOCKED_BASE_VERSION, UI_BASELINE_LOCKED };

export const DEFAULT_UI_CONFIG: UiCustomConfig = {
  presetId: 'sovereign-difc',
  bgColor: BETTERWAY_SOVEREIGN_TOKENS.canvasAlabaster,
  useCustomBgSolid: false,
  cardBgColor: BETTERWAY_SOVEREIGN_TOKENS.cardPureWhite,
  heroBgColor: BETTERWAY_SOVEREIGN_TOKENS.midnightNavy,
  textColor: BETTERWAY_SOVEREIGN_TOKENS.inkPrimary,
  mutedColor: BETTERWAY_SOVEREIGN_TOKENS.inkMuted,
  highlightColor: BETTERWAY_SOVEREIGN_TOKENS.emeraldAccessible,
  goldColor: BETTERWAY_SOVEREIGN_TOKENS.sovereignGold,
  borderColor: BETTERWAY_SOVEREIGN_TOKENS.hairlineLight,
  fontFamily: 'jakarta',
  fontSizePct: 100,
  fontStyle: 'normal',
  letterSpacing: 'normal',
  cardRadiusPx: 18,
  density: 'balanced',
  highlightEnabled: false,
  highlightStyle: 'gold-ring',
  pinnedAppKeys: ['place', 'corner', 'mortgage-desk', 'coordinator'],
  appOrder: DEFAULT_APP_ORDER,
  pinnedShortcuts: [
    ALL_QUICK_SHORTCUTS.find((s) => s.id === 'sc-proposal')!,
    ALL_QUICK_SHORTCUTS.find((s) => s.id === 'sc-pipeline')!,
    ALL_QUICK_SHORTCUTS.find((s) => s.id === 'sc-coord')!,
    ALL_QUICK_SHORTCUTS.find((s) => s.id === 'sc-excel')!,
  ],
  dockMode: 'hidden',
  dockPos: { x: 24, y: 82 },
  hiddenNav: [],
};

export interface UiPreset {
  id: string;
  name: string;
  swatch: [string, string, string];
  patch: Partial<UiCustomConfig>;
}

export const UI_PRESETS: UiPreset[] = [
  {
    id: 'sovereign-difc',
    name: 'Sovereign DIFC (Locked Base)',
    swatch: ['#f1efe9', '#070e1a', '#d7b158'],
    patch: {
      bgColor: '#f1efe9', useCustomBgSolid: false, cardBgColor: '#ffffff', heroBgColor: '#070e1a',
      textColor: '#0b1320', mutedColor: '#516075', highlightColor: '#0e6954', goldColor: '#d7b158', borderColor: '#dedad0',
      cardRadiusPx: 18, fontFamily: 'jakarta',
    },
  },
  {
    id: 'betterway-daylight',
    name: 'Editorial Alabaster',
    swatch: ['#fbfaf7', '#021125', '#0e6954'],
    patch: {
      bgColor: '#fbfaf7', useCustomBgSolid: false, cardBgColor: '#ffffff', heroBgColor: '#021125',
      textColor: '#0b1320', mutedColor: '#516075', highlightColor: '#0e6954', goldColor: '#d7b04e', borderColor: '#dedad0',
      cardRadiusPx: 18, fontFamily: 'jakarta',
    },
  },
  {
    id: 'betterway-standard',
    name: 'DIFC Stone & Navy',
    swatch: ['#f7f8fa', '#0c1524', '#0e6954'],
    patch: {
      bgColor: '#f7f8fa', useCustomBgSolid: false, cardBgColor: '#ffffff', heroBgColor: '#0c1524',
      textColor: '#0b1320', mutedColor: '#516075', highlightColor: '#0e6954', goldColor: '#8a6518', borderColor: '#e2e6ec',
    },
  },
  {
    id: 'paper-white',
    name: 'Paper White',
    swatch: ['#ffffff', '#070e1a', '#0e6954'],
    patch: {
      bgColor: '#ffffff', useCustomBgSolid: true, cardBgColor: '#ffffff', heroBgColor: '#070e1a',
      textColor: '#0b1320', mutedColor: '#516075', highlightColor: '#0e6954', goldColor: '#8a6518', borderColor: '#e3e6ea',
    },
  },
  {
    id: 'mayfair-limestone',
    name: 'Limestone & Sovereign Gold',
    swatch: ['#f4f2ed', '#070e1a', '#8a6518'],
    patch: {
      bgColor: '#f4f2ed', useCustomBgSolid: true, cardBgColor: '#ffffff', heroBgColor: '#070e1a',
      textColor: '#0b1320', mutedColor: '#516075', highlightColor: '#0e6954', goldColor: '#8a6518', borderColor: '#dedad0',
    },
  },
  {
    id: 'night-desk',
    name: 'Midnight Sovereign',
    swatch: ['#070e1a', '#0c1524', '#d7b158'],
    patch: {
      bgColor: '#070e1a', useCustomBgSolid: true, cardBgColor: '#0c1524', heroBgColor: '#021125',
      textColor: '#f4f6f9', mutedColor: '#98a6bb', highlightColor: '#179373', goldColor: '#d7b158', borderColor: '#1d2d45',
    },
  },
];

// v7: Locked Sovereign DIFC Base Record — colours, typography & geometry are hardcoded to the canonical baseline.
const STORAGE_KEY = 'bw_customise_ui_v7_sovereign_locked';
const LEGACY_STORAGE_KEY = 'bw_customise_ui_v6';

const SAFE_HEX_RE = /^#[0-9a-fA-F]{6}$/;

function safeHex(val: unknown, fallback: string): string {
  const s = String(val ?? '').trim();
  return SAFE_HEX_RE.test(s) ? s : fallback;
}

function sanitizeShortcuts(raw: unknown): PinnedShortcutItem[] {
  if (!Array.isArray(raw)) return DEFAULT_UI_CONFIG.pinnedShortcuts;
  const clean = raw
    .filter(
      (item): item is PinnedShortcutItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as PinnedShortcutItem).id === 'string' &&
        typeof (item as PinnedShortcutItem).label === 'string' &&
        typeof (item as PinnedShortcutItem).href === 'string' &&
        (item as PinnedShortcutItem).href.startsWith('/') &&
        !(item as PinnedShortcutItem).href.startsWith('//'),
    )
    .slice(0, 12);
  return clean.length > 0 ? clean : DEFAULT_UI_CONFIG.pinnedShortcuts;
}

export function sanitizeUiConfig(raw: Partial<UiCustomConfig>): UiCustomConfig {
  const fontSize = Number(raw.fontSizePct ?? DEFAULT_UI_CONFIG.fontSizePct);
  const radius = Number(raw.cardRadiusPx ?? DEFAULT_UI_CONFIG.cardRadiusPx);
  const base: UiCustomConfig = {
    ...DEFAULT_UI_CONFIG,
    ...raw,
    bgColor: safeHex(raw.bgColor, DEFAULT_UI_CONFIG.bgColor),
    cardBgColor: safeHex(raw.cardBgColor, DEFAULT_UI_CONFIG.cardBgColor),
    heroBgColor: safeHex(raw.heroBgColor, DEFAULT_UI_CONFIG.heroBgColor),
    textColor: safeHex(raw.textColor, DEFAULT_UI_CONFIG.textColor),
    mutedColor: safeHex(raw.mutedColor, DEFAULT_UI_CONFIG.mutedColor),
    highlightColor: safeHex(raw.highlightColor, DEFAULT_UI_CONFIG.highlightColor),
    goldColor: safeHex(raw.goldColor, DEFAULT_UI_CONFIG.goldColor),
    borderColor: safeHex(raw.borderColor, DEFAULT_UI_CONFIG.borderColor),
    fontSizePct: Number.isFinite(fontSize) ? Math.min(125, Math.max(88, Math.round(fontSize))) : DEFAULT_UI_CONFIG.fontSizePct,
    cardRadiusPx: Number.isFinite(radius) ? Math.min(28, Math.max(6, Math.round(radius))) : DEFAULT_UI_CONFIG.cardRadiusPx,
    pinnedAppKeys: Array.isArray(raw.pinnedAppKeys) ? raw.pinnedAppKeys.filter((k) => typeof k === 'string').slice(0, 24) : DEFAULT_UI_CONFIG.pinnedAppKeys,
    appOrder: Array.isArray(raw.appOrder) && raw.appOrder.length > 0 ? raw.appOrder.filter((k) => typeof k === 'string') : DEFAULT_UI_CONFIG.appOrder,
    pinnedShortcuts: sanitizeShortcuts(raw.pinnedShortcuts),
    hiddenNav: Array.isArray(raw.hiddenNav) ? raw.hiddenNav.filter((k) => typeof k === 'string').slice(0, 300) : [],
    dockPos:
      raw.dockPos && typeof raw.dockPos.x === 'number' && typeof raw.dockPos.y === 'number'
        ? { x: Math.min(90, Math.max(0, raw.dockPos.x)), y: Math.min(92, Math.max(0, raw.dockPos.y)) }
        : DEFAULT_UI_CONFIG.dockPos,
  };
  if (UI_BASELINE_LOCKED) {
    return {
      ...base,
      presetId: DEFAULT_UI_CONFIG.presetId,
      bgColor: DEFAULT_UI_CONFIG.bgColor,
      useCustomBgSolid: DEFAULT_UI_CONFIG.useCustomBgSolid,
      cardBgColor: DEFAULT_UI_CONFIG.cardBgColor,
      heroBgColor: DEFAULT_UI_CONFIG.heroBgColor,
      textColor: DEFAULT_UI_CONFIG.textColor,
      mutedColor: DEFAULT_UI_CONFIG.mutedColor,
      highlightColor: DEFAULT_UI_CONFIG.highlightColor,
      goldColor: DEFAULT_UI_CONFIG.goldColor,
      borderColor: DEFAULT_UI_CONFIG.borderColor,
      fontFamily: DEFAULT_UI_CONFIG.fontFamily,
      cardRadiusPx: DEFAULT_UI_CONFIG.cardRadiusPx,
    };
  }
  return base;
}

export function loadUiCustomConfig(): UiCustomConfig {
  if (typeof window === 'undefined') return DEFAULT_UI_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UiCustomConfig>;
      return sanitizeUiConfig(parsed);
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Partial<UiCustomConfig>;
      return sanitizeUiConfig({
        pinnedAppKeys: legacy.pinnedAppKeys,
        appOrder: legacy.appOrder,
        pinnedShortcuts: legacy.pinnedShortcuts,
        dockMode: legacy.dockMode ?? DEFAULT_UI_CONFIG.dockMode,
        dockPos: legacy.dockPos,
        hiddenNav: legacy.hiddenNav,
      });
    }
    return DEFAULT_UI_CONFIG;
  } catch {
    return DEFAULT_UI_CONFIG;
  }
}

export function saveUiCustomConfig(cfg: UiCustomConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeUiConfig(cfg)));
  } catch {
    /* ignore storage quota */
  }
}

const PLEX = "'IBM Plex Sans', 'IBM Plex Sans Arabic', system-ui, -apple-system, 'Segoe UI', sans-serif";
const JAKARTA = "'Plus Jakarta Sans', 'IBM Plex Sans Arabic', system-ui, -apple-system, 'Segoe UI', sans-serif";
const FONT_STACKS: Record<FontFamilyChoice, { sans: string; display: string }> = {
  jakarta: { sans: JAKARTA, display: JAKARTA },
  system: {
    sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    display: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  serif: {
    sans: PLEX,
    display: "Georgia, 'Cambria', 'Times New Roman', serif",
  },
  geometric: {
    sans: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    display: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  },
  mono: {
    sans: "'IBM Plex Mono', ui-monospace, 'Cascadia Code', Consolas, monospace",
    display: "'IBM Plex Mono', ui-monospace, 'Cascadia Code', Consolas, monospace",
  },
  arabic: {
    sans: "'IBM Plex Sans Arabic', 'IBM Plex Sans', system-ui, sans-serif",
    display: "'IBM Plex Sans Arabic', 'IBM Plex Sans', system-ui, sans-serif",
  },
};

export function applyUiCustomConfigToDom(rawCfg: UiCustomConfig): void {
  if (typeof document === 'undefined') return;
  const cfg = sanitizeUiConfig(rawCfg);
  const root = document.documentElement;
  const stack = FONT_STACKS[cfg.fontFamily] || FONT_STACKS.jakarta;

  const colourVars: Array<[string, string]> = [
    ['--bw-bg', cfg.bgColor],
    ['--bw-card', cfg.cardBgColor],
    ['--bw-panel', cfg.heroBgColor],
    ['--bw-obsidian-custom', cfg.heroBgColor],
    ['--bw-ink', cfg.textColor],
    ['--bw-body', cfg.textColor],
    ['--bw-muted', cfg.mutedColor],
    ['--bw-primary', cfg.highlightColor],
    ['--fy-a', cfg.highlightColor],
    ['--bw-gold', cfg.goldColor],
    ['--bw-line', cfg.borderColor],
  ];
  const isDefaultPalette =
    cfg.bgColor === DEFAULT_UI_CONFIG.bgColor &&
    cfg.cardBgColor === DEFAULT_UI_CONFIG.cardBgColor &&
    cfg.heroBgColor === DEFAULT_UI_CONFIG.heroBgColor &&
    cfg.textColor === DEFAULT_UI_CONFIG.textColor &&
    cfg.mutedColor === DEFAULT_UI_CONFIG.mutedColor &&
    cfg.highlightColor === DEFAULT_UI_CONFIG.highlightColor &&
    cfg.goldColor === DEFAULT_UI_CONFIG.goldColor &&
    cfg.borderColor === DEFAULT_UI_CONFIG.borderColor;
  for (const [name, value] of colourVars) {
    if (isDefaultPalette) root.style.removeProperty(name);
    else root.style.setProperty(name, value);
  }
  root.style.setProperty('--font-sans', stack.sans);
  root.style.setProperty('--font-display', stack.display);
  root.style.setProperty('--bw-card-radius', `${cfg.cardRadiusPx}px`);
  root.style.fontSize = `${cfg.fontSizePct}%`;

  const ls = cfg.letterSpacing === 'tight' ? '-0.02em' : cfg.letterSpacing === 'wide' ? '0.03em' : '0em';
  root.style.setProperty('--bw-letter-spacing', ls);

  root.dataset.bwCustomBg = cfg.useCustomBgSolid ? 'solid' : 'default';
  root.dataset.bwFontStyle = cfg.fontStyle;
  root.dataset.bwDensity = cfg.density;
  root.dataset.bwHighlight = cfg.highlightEnabled ? cfg.highlightStyle : 'off';
}
