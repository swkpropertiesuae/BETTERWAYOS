import Constants from 'expo-constants';

export const LIVE_API_BASE_URL = 'https://betterwayos.vercel.app';
export const CUSTOM_DOMAIN_API_URL = 'https://os.betterwaymortgages.com';
export const SECONDARY_VERCEL_API_URL = 'https://betterway-mortgages-os.vercel.app';

export function normalizeApiBaseUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

const expoExtra = Constants.expoConfig?.extra as
  | { apiBaseUrl?: string; fallbackApiBaseUrls?: string[] }
  | undefined;

// Override per build with EXPO_PUBLIC_API_URL (e.g. a staging or custom Cloudflare/AWS deployment).
export const API_BASE_URL: string =
  normalizeApiBaseUrl(process.env.EXPO_PUBLIC_API_URL) ||
  normalizeApiBaseUrl(expoExtra?.apiBaseUrl) ||
  LIVE_API_BASE_URL;

export const API_BASE_URL_CANDIDATES: string[] = Array.from(
  new Set(
    [
      API_BASE_URL,
      ...(Array.isArray(expoExtra?.fallbackApiBaseUrls) ? expoExtra.fallbackApiBaseUrls : []),
      LIVE_API_BASE_URL,
      CUSTOM_DOMAIN_API_URL,
      SECONDARY_VERCEL_API_URL,
    ]
      .map((u) => normalizeApiBaseUrl(u))
      .filter((u): u is string => Boolean(u)),
  ),
);

let activeApiBaseUrl: string = API_BASE_URL;
const baseUrlListeners = new Set<(url: string) => void>();

export function getActiveApiBaseUrl(): string {
  return activeApiBaseUrl;
}

export function setActiveApiBaseUrl(url: string): string {
  const clean = normalizeApiBaseUrl(url);
  if (!clean) return activeApiBaseUrl;
  if (clean !== activeApiBaseUrl) {
    activeApiBaseUrl = clean;
    for (const fn of baseUrlListeners) fn(clean);
  }
  return activeApiBaseUrl;
}

export function subscribeApiBaseUrl(fn: (url: string) => void): () => void {
  baseUrlListeners.add(fn);
  return () => {
    baseUrlListeners.delete(fn);
  };
}

export function getApiBaseUrlCandidates(): string[] {
  return Array.from(new Set([activeApiBaseUrl, ...API_BASE_URL_CANDIDATES]));
}

// Public company details, mirrored from betterwaymortgages.com (src/data/site.ts).
export const COMPANY = {
  name: 'Betterway Mortgages',
  legalName: 'Betterway Mortgage Broker L.L.C',
  website: 'https://betterwaymortgages.com',
  phone: '+971 55 155 4680',
  phoneHref: 'tel:+971551554680',
  whatsapp: '971551554680',
  email: 'contact@betterwaymortgages.com',
  supportEmail: 'support@betterwaymortgages.com',
  address: 'Office 603, B1, Abdulla Ali Hamad Saeed Bu Haleeba Building, Umm Hurair 2, Dubai, UAE',
  licence: 'DET 1193921 · DUL CC5804',
  officeWifi: 'Betterway_Mortgage',
  hours: 'Mon–Sat 09:00–19:00 GST',
  owners: [
    { name: 'Shabib Siraj', phone: '+971 55 155 4680', tel: 'tel:+971551554680', whatsapp: '971551554680' },
    { name: 'Warda Kapadia', phone: '+971 58 585 7900', tel: 'tel:+971585857900', whatsapp: '971585857900' },
  ],
} as const;
