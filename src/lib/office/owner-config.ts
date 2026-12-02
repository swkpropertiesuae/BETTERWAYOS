import { SAFE_HEX_COLOR_RE } from '@/lib/security/guards';

/**
 * Server-safe sanitization and hard enforcement helpers for Owner-published company UI config.
 * Ensures every Owner customization (colors, typography, radius, hidden menus, pinned order)
 * is strictly validated on write and enforced identically across Web and Native Mobile clients.
 */

export interface CompanyUiConfigSanitized {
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
  fontFamily: 'jakarta' | 'system' | 'serif' | 'geometric' | 'mono' | 'arabic';
  fontSizePct: number;
  fontStyle: 'normal' | 'italic-headings' | 'bold-clarity';
  letterSpacing: 'tight' | 'normal' | 'wide';
  cardRadiusPx: number;
  density: 'compact' | 'balanced' | 'spacious';
  highlightEnabled: boolean;
  highlightStyle: 'emerald-glow' | 'gold-ring' | 'spotlight' | 'high-contrast';
  pinnedAppKeys: string[];
  appOrder: string[];
  pinnedShortcuts: Array<{ id: string; label: string; href: string; accent?: 'emerald' | 'gold' | 'navy' }>;
  dockMode: 'floating' | 'hidden';
  dockPos: { x: number; y: number };
  hiddenNav: string[];
  updatedAt?: string;
}

const VALID_FONTS = new Set(['jakarta', 'system', 'serif', 'geometric', 'mono', 'arabic']);
const VALID_FONT_STYLES = new Set(['normal', 'italic-headings', 'bold-clarity']);
const VALID_LETTER_SPACING = new Set(['tight', 'normal', 'wide']);
const VALID_DENSITY = new Set(['compact', 'balanced', 'spacious']);
const VALID_HIGHLIGHT_STYLES = new Set(['emerald-glow', 'gold-ring', 'spotlight', 'high-contrast']);
const VALID_ACCENTS = new Set(['emerald', 'gold', 'navy']);

const DEFAULTS: CompanyUiConfigSanitized = {
  presetId: 'betterway-standard',
  bgColor: '#f1f2f4',
  useCustomBgSolid: false,
  cardBgColor: '#ffffff',
  heroBgColor: '#0a3a2e',
  textColor: '#1a1e23',
  mutedColor: '#68717b',
  highlightColor: '#0b6b53',
  goldColor: '#b0842c',
  borderColor: '#dfe2e6',
  fontFamily: 'jakarta',
  fontSizePct: 100,
  fontStyle: 'normal',
  letterSpacing: 'normal',
  cardRadiusPx: 8,
  density: 'balanced',
  highlightEnabled: false,
  highlightStyle: 'gold-ring',
  pinnedAppKeys: ['place', 'corner', 'mortgage-desk', 'coordinator'],
  appOrder: [],
  pinnedShortcuts: [],
  dockMode: 'hidden',
  dockPos: { x: 24, y: 82 },
  hiddenNav: [],
};

function safeHex(val: unknown, fallback: string): string {
  const s = String(val ?? '').trim();
  return SAFE_HEX_COLOR_RE.test(s) ? s : fallback;
}

export function sanitizeCompanyUiConfig(raw: Record<string, unknown> | null | undefined): CompanyUiConfigSanitized | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const fontSize = Number(raw.fontSizePct ?? DEFAULTS.fontSizePct);
  const radius = Number(raw.cardRadiusPx ?? DEFAULTS.cardRadiusPx);

  const shortcuts = Array.isArray(raw.pinnedShortcuts)
    ? raw.pinnedShortcuts
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
        .map((item) => ({
          id: String(item.id ?? '').slice(0, 60),
          label: String(item.label ?? '').slice(0, 80),
          href: String(item.href ?? '').slice(0, 200),
          accent: VALID_ACCENTS.has(String(item.accent)) ? (String(item.accent) as 'emerald' | 'gold' | 'navy') : undefined,
        }))
        .filter((s) => s.id && s.label && s.href.startsWith('/') && !s.href.startsWith('//'))
        .slice(0, 12)
    : [];

  const dockPosRaw = raw.dockPos as { x?: unknown; y?: unknown } | undefined;
  const dockX = Number(dockPosRaw?.x ?? DEFAULTS.dockPos.x);
  const dockY = Number(dockPosRaw?.y ?? DEFAULTS.dockPos.y);

  return {
    presetId: String(raw.presetId ?? DEFAULTS.presetId).replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || DEFAULTS.presetId,
    bgColor: safeHex(raw.bgColor, DEFAULTS.bgColor),
    useCustomBgSolid: Boolean(raw.useCustomBgSolid),
    cardBgColor: safeHex(raw.cardBgColor, DEFAULTS.cardBgColor),
    heroBgColor: safeHex(raw.heroBgColor, DEFAULTS.heroBgColor),
    textColor: safeHex(raw.textColor, DEFAULTS.textColor),
    mutedColor: safeHex(raw.mutedColor, DEFAULTS.mutedColor),
    highlightColor: safeHex(raw.highlightColor, DEFAULTS.highlightColor),
    goldColor: safeHex(raw.goldColor, DEFAULTS.goldColor),
    borderColor: safeHex(raw.borderColor, DEFAULTS.borderColor),
    fontFamily: VALID_FONTS.has(String(raw.fontFamily)) ? (String(raw.fontFamily) as CompanyUiConfigSanitized['fontFamily']) : DEFAULTS.fontFamily,
    fontSizePct: Number.isFinite(fontSize) ? Math.min(125, Math.max(88, Math.round(fontSize))) : DEFAULTS.fontSizePct,
    fontStyle: VALID_FONT_STYLES.has(String(raw.fontStyle)) ? (String(raw.fontStyle) as CompanyUiConfigSanitized['fontStyle']) : DEFAULTS.fontStyle,
    letterSpacing: VALID_LETTER_SPACING.has(String(raw.letterSpacing)) ? (String(raw.letterSpacing) as CompanyUiConfigSanitized['letterSpacing']) : DEFAULTS.letterSpacing,
    cardRadiusPx: Number.isFinite(radius) ? Math.min(28, Math.max(6, Math.round(radius))) : DEFAULTS.cardRadiusPx,
    density: VALID_DENSITY.has(String(raw.density)) ? (String(raw.density) as CompanyUiConfigSanitized['density']) : DEFAULTS.density,
    highlightEnabled: Boolean(raw.highlightEnabled),
    highlightStyle: VALID_HIGHLIGHT_STYLES.has(String(raw.highlightStyle)) ? (String(raw.highlightStyle) as CompanyUiConfigSanitized['highlightStyle']) : DEFAULTS.highlightStyle,
    pinnedAppKeys: Array.isArray(raw.pinnedAppKeys)
      ? raw.pinnedAppKeys.filter((k): k is string => typeof k === 'string').map((k) => k.slice(0, 60)).slice(0, 24)
      : DEFAULTS.pinnedAppKeys,
    appOrder: Array.isArray(raw.appOrder)
      ? raw.appOrder.filter((k): k is string => typeof k === 'string').map((k) => k.slice(0, 60)).slice(0, 40)
      : DEFAULTS.appOrder,
    pinnedShortcuts: shortcuts,
    dockMode: raw.dockMode === 'floating' ? 'floating' : 'hidden',
    dockPos: {
      x: Number.isFinite(dockX) ? Math.min(90, Math.max(0, Math.round(dockX))) : DEFAULTS.dockPos.x,
      y: Number.isFinite(dockY) ? Math.min(92, Math.max(0, Math.round(dockY))) : DEFAULTS.dockPos.y,
    },
    hiddenNav: Array.isArray(raw.hiddenNav)
      ? Array.from(
          new Set(
            raw.hiddenNav
              .filter((k): k is string => typeof k === 'string')
              .map((k) => k.trim().slice(0, 120))
              .filter((k) => k.startsWith('/os') || k.startsWith('app:')),
          ),
        ).slice(0, 300)
      : [],
    updatedAt: new Date().toISOString(),
  };
}
