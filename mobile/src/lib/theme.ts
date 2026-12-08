import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { DEFAULT_OWNER_UI_CONFIG, useOwnerConfig } from './owner-config';

// Unified Betterway Mortgages LLC — Sovereign DIFC Emerald & Brushed Gold palette.
export const Brand = {
  navy: '#070e1a',
  navySurface: '#0f3f32',
  teal: '#0e6954',
  emerald: '#179373',
  mint: '#8adbc4',
  gold: '#d7b158',
  goldGleam: '#e9d7a3',
  goldDeep: '#8a6518',
};

function isDarkHex(hex: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  // Relative luminance heuristic (keep white hero text >= 4.5:1)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.45;
}

// High-contrast surfaces (Sovereign Obsidian ink, warm alabaster cards, accessible emerald & gold).
const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#ffffff',
  surface: '#ffffff',
  surfaceAlt: '#f2f4f3',
  border: '#dfe4e2',
  text: '#070e1a',
  textMuted: '#47534f',
  textFaint: '#5f6b66',
  primary: '#070e1a',
  primaryText: '#ffffff',
  brand: '#0e6954',
  accent: '#8a6518',
  gold: Brand.gold,
  success: '#0e6954',
  warning: '#9a5b08',
  danger: '#b91c1c',
  info: '#0e6954',
  hero: '#070e1a',
  heroText: '#ffffff',
  heroMuted: '#c8d3cf',
  cardRadius: 14,
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#000000',
  surface: '#121514',
  surfaceAlt: '#1c201f',
  border: '#2c3230',
  text: '#ffffff',
  textMuted: '#b5c0bc',
  textFaint: '#8e9a95',
  primary: '#ffffff',
  primaryText: '#070e1a',
  brand: '#3fc79e',
  accent: Brand.goldGleam,
  gold: Brand.goldGleam,
  success: '#5fd3ab',
  warning: '#f5b041',
  danger: '#f87171',
  info: '#5fd3ab',
  hero: '#0c1412',
  heroText: '#ffffff',
  heroMuted: '#b5c0bc',
  cardRadius: 14,
};

export type Theme = typeof light;

/**
 * Returns the active theme dynamically synchronized with the Owner's published
 * company-wide colors and corner radius from `/api/v1/office/ui-config`.
 */
export function useTheme(): Theme {
  const scheme = useColorScheme();
  const { config } = useOwnerConfig();

  return useMemo(() => {
    const base = scheme === 'dark' ? dark : light;
    // Owner branding from the web OS applies; light hero overrides are guarded so white hero copy stays readable.
    const ownerHero = config.heroBgColor && config.heroBgColor !== DEFAULT_OWNER_UI_CONFIG.heroBgColor && isDarkHex(config.heroBgColor);
    const ownerRadius = config.cardRadiusPx && config.cardRadiusPx !== DEFAULT_OWNER_UI_CONFIG.cardRadiusPx;
    return {
      ...base,
      brand: scheme === 'dark' ? base.brand : config.highlightColor || base.brand,
      hero: scheme !== 'dark' && ownerHero ? config.heroBgColor : base.hero,
      gold: config.goldColor || base.gold,
      cardRadius: ownerRadius ? config.cardRadiusPx : base.cardRadius,
    };
  }, [scheme, config]);
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
export const radius = { sm: 8, md: 10, lg: 14, xl: 18, pill: 999 } as const;

/** Plus Jakarta Sans, the web OS font, one family per weight (React Native needs a family name per weight). */
export const FONT_FILES = {
  PlusJakartaSans_400Regular: require('@/../assets/fonts/PlusJakartaSans_400Regular.ttf'),
  PlusJakartaSans_500Medium: require('@/../assets/fonts/PlusJakartaSans_500Medium.ttf'),
  PlusJakartaSans_600SemiBold: require('@/../assets/fonts/PlusJakartaSans_600SemiBold.ttf'),
  PlusJakartaSans_700Bold: require('@/../assets/fonts/PlusJakartaSans_700Bold.ttf'),
  PlusJakartaSans_800ExtraBold: require('@/../assets/fonts/PlusJakartaSans_800ExtraBold.ttf'),
};

export function fontFor(weight: string | number | undefined): string {
  const w = Number(weight ?? 400) || 400;
  if (w >= 800) return 'PlusJakartaSans_800ExtraBold';
  if (w >= 700) return 'PlusJakartaSans_700Bold';
  if (w >= 600) return 'PlusJakartaSans_600SemiBold';
  if (w >= 500) return 'PlusJakartaSans_500Medium';
  return 'PlusJakartaSans_400Regular';
}
