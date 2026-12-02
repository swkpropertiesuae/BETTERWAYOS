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

export const DEFAULT_UI_CONFIG: UiCustomConfig = {
  presetId: 'corbel-betterway',
  bgColor: '#edf5f2',
  useCustomBgSolid: false,
  cardBgColor: '#ffffff',
  heroBgColor: '#165a48',
  textColor: '#10261f',
  mutedColor: '#56736a',
  highlightColor: '#1b9474',
  goldColor: '#c69f42',
  borderColor: '#dce9e4',
  fontFamily: 'jakarta',
  fontSizePct: 100,
  fontStyle: 'normal',
  letterSpacing: 'normal',
  cardRadiusPx: 24,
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
    id: 'corbel-betterway',
    name: 'Betterway Logo Light (default)',
    swatch: ['#edf5f2', '#165a48', '#1b9474'],
    patch: {
      bgColor: '#edf5f2', useCustomBgSolid: false, cardBgColor: '#ffffff', heroBgColor: '#165a48',
      textColor: '#10261f', mutedColor: '#56736a', highlightColor: '#1b9474', goldColor: '#c69f42', borderColor: '#dce9e4',
      cardRadiusPx: 22, fontFamily: 'jakarta',
    },
  },
  {
    id: 'fernly',
    name: 'Fernly Forest',
    swatch: ['#e9ebe9', '#0d3520', '#1d7347'],
    patch: {
      bgColor: '#e9ebe9', useCustomBgSolid: false, cardBgColor: '#fdfdfc', heroBgColor: '#0d3520',
      textColor: '#131a15', mutedColor: '#646d67', highlightColor: '#1d7347', goldColor: '#b0842c', borderColor: '#e3e7e4',
      cardRadiusPx: 20, fontFamily: 'jakarta',
    },
  },
  {
    id: 'betterway-standard',
    name: 'Betterway Standard',
    swatch: ['#f1f2f4', '#0a3a2e', '#0b6b53'],
    patch: {
      bgColor: '#f1f2f4', useCustomBgSolid: false, cardBgColor: '#ffffff', heroBgColor: '#0a3a2e',
      textColor: '#1a1e23', mutedColor: '#68717b', highlightColor: '#0b6b53', goldColor: '#b0842c', borderColor: '#dfe2e6',
    },
  },
  {
    id: 'paper-white',
    name: 'Paper White',
    swatch: ['#ffffff', '#1f2a2c', '#0b6b53'],
    patch: {
      bgColor: '#ffffff', useCustomBgSolid: true, cardBgColor: '#ffffff', heroBgColor: '#1f2a2c',
      textColor: '#16191c', mutedColor: '#646c75', highlightColor: '#0b6b53', goldColor: '#a87d29', borderColor: '#e3e6ea',
    },
  },
  {
    id: 'mayfair-limestone',
    name: 'Limestone & Pine',
    swatch: ['#f4f2ed', '#0d3b31', '#8a6a2a'],
    patch: {
      bgColor: '#f4f2ed', useCustomBgSolid: true, cardBgColor: '#ffffff', heroBgColor: '#0d3b31',
      textColor: '#1b201e', mutedColor: '#5f6763', highlightColor: '#0e5243', goldColor: '#8a6a2a', borderColor: '#e0dbd0',
    },
  },
  {
    id: 'graphite-slate',
    name: 'Graphite Slate',
    swatch: ['#eef0f2', '#22282d', '#2f6f8f'],
    patch: {
      bgColor: '#eef0f2', useCustomBgSolid: true, cardBgColor: '#ffffff', heroBgColor: '#22282d',
      textColor: '#171b1f', mutedColor: '#5f6870', highlightColor: '#2f6f8f', goldColor: '#a07a30', borderColor: '#d9dde2',
    },
  },
  {
    id: 'night-desk',
    name: 'Night Desk',
    swatch: ['#0f1213', '#171b1d', '#3aab88'],
    patch: {
      bgColor: '#0f1213', useCustomBgSolid: true, cardBgColor: '#171b1d', heroBgColor: '#0d2b23',
      textColor: '#eceff0', mutedColor: '#8a9399', highlightColor: '#3aab88', goldColor: '#d4ae52', borderColor: '#2a3033',
    },
  },
];

// v6: Fernly redesign — colours and radius reset, fonts and pinned layout migrate from v5.
const STORAGE_KEY = 'bw_customise_ui_v6';
const LEGACY_STORAGE_KEY = 'bw_customise_ui_v5';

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
  return {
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
        fontFamily: legacy.fontFamily ?? DEFAULT_UI_CONFIG.fontFamily,
        fontSizePct: legacy.fontSizePct ?? DEFAULT_UI_CONFIG.fontSizePct,
        fontStyle: legacy.fontStyle ?? DEFAULT_UI_CONFIG.fontStyle,
        letterSpacing: legacy.letterSpacing ?? DEFAULT_UI_CONFIG.letterSpacing,
        cardRadiusPx: DEFAULT_UI_CONFIG.cardRadiusPx,
        density: legacy.density ?? DEFAULT_UI_CONFIG.density,
        pinnedAppKeys: legacy.pinnedAppKeys,
        appOrder: legacy.appOrder,
        pinnedShortcuts: legacy.pinnedShortcuts,
        dockMode: legacy.dockMode ?? DEFAULT_UI_CONFIG.dockMode,
        dockPos: legacy.dockPos,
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
