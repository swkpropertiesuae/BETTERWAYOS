import { useColorScheme } from 'react-native';

// Betterway brand palette (from betterwaymortgages.com brand.css).
export const Brand = {
  navy: '#070e1a',
  navySurface: '#0c1524',
  teal: '#0e6954',
  emerald: '#179373',
  mint: '#34dfac',
  gold: '#d7b158',
  goldGleam: '#fcf1b7',
  goldDeep: '#8a6518',
};

const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#f4f6f9',
  surface: '#ffffff',
  surfaceAlt: '#eef1f5',
  border: '#e3e7ee',
  text: '#0b1320',
  textMuted: '#5b6676',
  textFaint: '#8a94a3',
  primary: Brand.teal,
  primaryText: '#ffffff',
  accent: Brand.goldDeep,
  gold: Brand.gold,
  success: '#0f8a5f',
  warning: '#b45309',
  danger: '#c0362c',
  info: '#1d4ed8',
  hero: Brand.navy,
  heroText: '#ffffff',
  heroMuted: '#a9b6c8',
};

const dark: typeof light = {
  scheme: 'dark',
  bg: Brand.navy,
  surface: '#0f1a2c',
  surfaceAlt: '#16233a',
  border: '#1f2e47',
  text: '#f4f7fb',
  textMuted: '#a3b0c2',
  textFaint: '#6f7d92',
  primary: Brand.mint,
  primaryText: Brand.navy,
  accent: Brand.gold,
  gold: Brand.gold,
  success: '#34dfac',
  warning: '#f0a54a',
  danger: '#ff6b5e',
  info: '#7aa7ff',
  hero: '#0c1524',
  heroText: '#ffffff',
  heroMuted: '#a9b6c8',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;
