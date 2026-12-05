import Constants from 'expo-constants';

// Override per build with EXPO_PUBLIC_API_URL (e.g. a staging deployment).
export const API_BASE_URL: string = (
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl ||
  'https://os.betterwaymortgages.com'
).replace(/\/$/, '');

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
