import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { useOwnerConfig } from './owner-config';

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

const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#edf5f2',
  surface: '#ffffff',
  surfaceAlt: '#f3f9f7',
  border: '#dce9e4',
  text: '#10261f',
  textMuted: '#56736a',
  textFaint: '#829c94',
  primary: Brand.teal,
  primaryText: '#ffffff',
  accent: '#b0842c',
  gold: Brand.gold,
  success: '#1b9474',
  warning: '#a4640e',
  danger: '#b83227',
  info: '#226b80',
  hero: Brand.navy,
  heroText: '#f4fbf8',
  heroMuted: '#cbe2d9',
  cardRadius: 22,
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#0b1512',
  surface: '#14241f',
  surfaceAlt: '#101d19',
  border: '#213730',
  text: '#eaf5f1',
  textMuted: '#8ea9a0',
  textFaint: '#627c73',
  primary: '#34a889',
  primaryText: '#ffffff',
  accent: Brand.goldGleam,
  gold: Brand.goldGleam,
  success: '#8adbc4',
  warning: '#f0b254',
  danger: '#f27874',
  info: '#85c5d4',
  hero: '#123e32',
  heroText: '#f4fbf8',
  heroMuted: '#a9c7bd',
  cardRadius: 22,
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
    return {
      ...base,
      primary: scheme === 'dark' ? base.primary : config.highlightColor || base.primary,
      hero: scheme === 'dark' ? base.hero : config.heroBgColor || base.hero,
      gold: config.goldColor || base.gold,
      cardRadius: config.cardRadiusPx || base.cardRadius,
    };
  }, [scheme, config]);
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 24, pill: 999 } as const;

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
