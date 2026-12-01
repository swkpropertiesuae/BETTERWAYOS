import { useColorScheme } from 'react-native';

// Betterway brand palette, matched to the web OS (Fernly design: forest green, gold, calm grey-green canvas).
export const Brand = {
  navy: '#0d3520',
  navySurface: '#16492e',
  teal: '#1d7347',
  emerald: '#3a8a60',
  mint: '#86c7a2',
  gold: '#d4ae52',
  goldGleam: '#efd9a6',
  goldDeep: '#7a5a1a',
};

const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#e9ebe9',
  surface: '#fdfdfc',
  surfaceAlt: '#f5f6f5',
  border: '#e3e7e4',
  text: '#131a15',
  textMuted: '#646d67',
  textFaint: '#8d9a92',
  primary: Brand.teal,
  primaryText: '#ffffff',
  accent: '#b0842c',
  gold: Brand.gold,
  success: '#1d7347',
  warning: '#b06d0a',
  danger: '#c23b3b',
  info: '#1f5fa8',
  hero: Brand.navy,
  heroText: '#f1f8f3',
  heroMuted: '#b9e6cb',
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#0a0e0b',
  surface: '#172019',
  surfaceAlt: '#111712',
  border: '#243029',
  text: '#e7eee9',
  textMuted: '#9ba69f',
  textFaint: '#6c756f',
  primary: Brand.mint,
  primaryText: '#0a0e0b',
  accent: Brand.gold,
  gold: Brand.gold,
  success: Brand.mint,
  warning: '#f0b45a',
  danger: '#f39191',
  info: '#9db3ff',
  hero: '#0d2b1c',
  heroText: '#f1f8f3',
  heroMuted: '#b9e6cb',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;
export const radius = { sm: 10, md: 14, lg: 20, xl: 26, pill: 999 } as const;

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
