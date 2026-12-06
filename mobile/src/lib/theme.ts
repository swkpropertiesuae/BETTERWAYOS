import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { DEFAULT_OWNER_UI_CONFIG, useOwnerConfig } from './owner-config';

// Unified Corbel MortgageUAE — lighter Betterway logo emerald teal & champagne gold palette.
export const Brand = {
  navy: '#165a48',
  navySurface: '#0f3f32',
  teal: '#1b9474',
  emerald: '#3aa889',
  mint: '#8adbc4',
  gold: '#c69f42',
  goldGleam: '#e9d7a3',
  goldDeep: '#8a681c',
};

// Monochrome, high-contrast surfaces (ink buttons, flat grey fills, bold type) with
// Betterway emerald and gold kept as the brand accents.
const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#ffffff',
  surface: '#ffffff',
  surfaceAlt: '#f2f4f3',
  border: '#e7eae9',
  text: '#0a0d0c',
  textMuted: '#545f5b',
  textFaint: '#8a938f',
  primary: '#0a0d0c',
  primaryText: '#ffffff',
  brand: Brand.teal,
  accent: '#a87b22',
  gold: Brand.gold,
  success: '#13865f',
  warning: '#a4640e',
  danger: '#c1322a',
  info: '#226b80',
  hero: '#0a0d0c',
  heroText: '#ffffff',
  heroMuted: '#b8c2be',
  cardRadius: 14,
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#000000',
  surface: '#121413',
  surfaceAlt: '#1e2120',
  border: '#2a2e2c',
  text: '#ffffff',
  textMuted: '#a3ada9',
  textFaint: '#6f7975',
  primary: '#ffffff',
  primaryText: '#000000',
  brand: '#3fc79e',
  accent: Brand.goldGleam,
  gold: Brand.goldGleam,
  success: '#5fd3ab',
  warning: '#f0b254',
  danger: '#ff6b62',
  info: '#85c5d4',
  hero: '#121413',
  heroText: '#ffffff',
  heroMuted: '#a3ada9',
  cardRadius: 14,
};

export type Theme = typeof light;

/**
 * Returns the active Fernly theme dynamically synchronized with the Owner's published
 * company-wide colors and corner radius from `/api/v1/office/ui-config`.
 */
export function useTheme(): Theme {
  const scheme = useColorScheme();
  const { config } = useOwnerConfig();

  return useMemo(() => {
    const base = scheme === 'dark' ? dark : light;
    // Owner branding from the web OS still applies; untouched defaults keep the new look.
    const ownerHero = config.heroBgColor && config.heroBgColor !== DEFAULT_OWNER_UI_CONFIG.heroBgColor;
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
