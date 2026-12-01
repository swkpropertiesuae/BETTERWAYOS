import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { useOwnerConfig } from './owner-config';

// Unified Fernly + Betterway forest-green & warm-brass brand palette.
export const Brand = {
  navy: '#0d3520',
  navySurface: '#092215',
  teal: '#1d7347',
  emerald: '#2a8f5b',
  mint: '#6ee7a8',
  gold: '#b0842c',
  goldGleam: '#e3c47c',
  goldDeep: '#7d5b1a',
};

const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#e9ebe9',
  surface: '#fdfdfc',
  surfaceAlt: '#f5f6f5',
  border: '#e3e7e4',
  text: '#131a15',
  textMuted: '#5c6860',
  textFaint: '#8a958d',
  primary: Brand.teal,
  primaryText: '#ffffff',
  accent: Brand.goldDeep,
  gold: Brand.gold,
  success: '#1d7347',
  warning: '#a4640e',
  danger: '#b83227',
  info: '#1f5494',
  hero: Brand.navy,
  heroText: '#f4faf6',
  heroMuted: '#b9d4c3',
  cardRadius: 20,
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#0a0e0b',
  surface: '#172019',
  surfaceAlt: '#111712',
  border: '#243029',
  text: '#e7eee9',
  textMuted: '#9aa79e',
  textFaint: '#6b7970',
  primary: '#2fa166',
  primaryText: '#ffffff',
  accent: Brand.goldGleam,
  gold: Brand.goldGleam,
  success: '#6ee7a8',
  warning: '#f0b254',
  danger: '#f27874',
  info: '#8ab4f8',
  hero: '#0d2b1b',
  heroText: '#f4faf6',
  heroMuted: '#9bc2aa',
  cardRadius: 20,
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
