import { OFFICIAL_OFFICE_WIFI } from './office-network';
import { BETTERWAY_WEBSITE_CORP_DATA } from '@/lib/domain/staff';

export const APP_DOWNLOAD_PATH = '/app';

export function getPublicAppOrigin(origin?: string | null): string {
  const candidate = (origin || process.env.NEXT_PUBLIC_APP_URL || BETTERWAY_WEBSITE_CORP_DATA.osUrl).trim();
  return candidate.replace(/\/+$/, '');
}

export function getMobileAppDownloadUrl(origin?: string | null): string {
  return `${getPublicAppOrigin(origin)}${APP_DOWNLOAD_PATH}`;
}

export interface PosterCheckInStep {
  step: string;
  label: string;
  title: string;
  detail: string;
}

export interface PosterWorkflowStep {
  num: string;
  title: string;
  tag: string;
  detail: string;
}

export interface PosterRuleItem {
  lead: string;
  detail: string;
}

export interface PosterSignInMethod {
  badge: string;
  title: string;
  steps: string[];
}

export function buildFrontCheckInSteps(params: {
  ssid: string;
  shiftStart: string;
  shiftEnd: string;
  grace: number;
}): PosterCheckInStep[] {
  return [
    {
      step: 'Step 1',
      label: 'Office Wi-Fi',
      title: params.ssid,
      detail: 'Connect your phone to Office Wi-Fi first. Office Wi-Fi verifies your arrival immediately and prevents indoor GPS drift.',
    },
    {
      step: 'Step 2',
      label: 'Open & Scan',
      title: 'Betterway App → Check-In',
      detail: 'Open the Betterway Mobile App, tap Check-In → Scan QR (or tap Wi-Fi Check-In directly) and scan the QR code above.',
    },
    {
      step: 'Step 3',
      label: 'Verified Live',
      title: `Duty ${params.shiftStart}–${params.shiftEnd} GST`,
      detail: `Report by ${params.shiftStart} GST (+${params.grace}m grace). Your check-in logs in Dubai time and posts to #attendance-checkin.`,
    },
  ];
}

export const POSTER_SIGN_IN_METHODS: readonly PosterSignInMethod[] = [
  {
    badge: 'Option A · Web & Mobile',
    title: 'Sign In with Work Email & Password',
    steps: [
      'Open os.betterwaymortgages.ae on desktop or launch the Betterway Mobile App.',
      'Enter your official @betterwaymortgages.com work email and password.',
      'Enable Face ID / Fingerprint in the Mobile App for instant one-tap daily access.',
      'Forgot password? Tap Forgot Password — Office Admin receives an alert and sends a reset link.',
    ],
  },
  {
    badge: 'Option B · Instant PC / Mac Login',
    title: 'Scan-to-Sign-In on Office Computer',
    steps: [
      'On your desk browser, open os.betterwaymortgages.ae/login and select the QR Check-In tab.',
      'Open the Betterway Mobile App on your phone and scan the live QR shown on screen.',
      'Tap Approve on your phone to unlock your workstation instantly without typing a password.',
      'Backup check-in at Reception: scan your Staff Badge on the Reception Tablet (/kiosk) or Hikvision door.',
    ],
  },
];

export const POSTER_OS_WORKFLOW: readonly PosterWorkflowStep[] = [
  {
    num: '01',
    title: 'Morning Check-In & Briefing',
    tag: '09:25 GST',
    detail: `Join ${OFFICIAL_OFFICE_WIFI.ssid} Wi-Fi, scan Reception QR, then review your Home Dashboard, Inside Chat, and pinned Team Tasks.`,
  },
  {
    num: '02',
    title: 'Leads → Enquiry & Proposals',
    tag: 'CRM & CBUAE',
    detail: 'Log every incoming prospect as a Lead. Advance qualified prospects to Enquiry, run 2026 CBUAE DBR/LTV calculators, and issue bank proposals.',
  },
  {
    num: '03',
    title: 'Client → Case Login & Portal',
    tag: 'BW-LGN-YYYY',
    detail: 'Open a Case Login with official work emails (plus optional Co-Borrower 1:1 parity when a joint applicant is added). The isolated Client Portal (/portal) auto-provisions for uploads.',
  },
  {
    num: '04',
    title: 'Daily Close & Evening Check-Out',
    tag: '18:30 GST',
    detail: 'Update active cases & follow-ups, submit your Mandatory Daily Close Report (calls, enquiries, cases, tomorrow’s plan), then tap Check Out.',
  },
];

export const POSTER_DOS: readonly PosterRuleItem[] = [
  {
    lead: `Connect to ${OFFICIAL_OFFICE_WIFI.ssid} Wi-Fi first`,
    detail: 'Ensures instant verified check-in without indoor GPS signal drift.',
  },
  {
    lead: 'Check in by 09:25 GST (+5 min grace)',
    detail: 'Arrivals after 09:30 GST are automatically recorded as late.',
  },
  {
    lead: 'Submit Mandatory Daily Close before 18:30 GST',
    detail: 'Required before tapping Shift Check-Out each evening.',
  },
  {
    lead: 'Log every Lead, Enquiry & Case Login in OS',
    detail: 'Keep complete Co-Borrower parity and official work emails on every case.',
  },
  {
    lead: 'Use Client Portal (/portal) for client files',
    detail: 'Each borrower has strictly isolated single-application upload access.',
  },
  {
    lead: 'Install Mobile App updates when prompted',
    detail: 'Keeps calls, Inside Chat, push alerts, and attendance fully synced.',
  },
];

export const POSTER_DONTS: readonly PosterRuleItem[] = [
  {
    lead: 'Never photograph, screenshot, or share this QR',
    detail: 'Check-ins enforce office Wi-Fi / 150m Oud Metha geofence and are audited.',
  },
  {
    lead: 'Never scan or check in for a colleague',
    detail: 'Proxy scans and shared accounts are strictly prohibited and logged.',
  },
  {
    lead: 'Never scan while on mobile data',
    detail: `Switch from 4G/5G to ${OFFICIAL_OFFICE_WIFI.ssid} office Wi-Fi before scanning.`,
  },
  {
    lead: 'Never leave without submitting Daily Close',
    detail: 'Missing close reports block shift check-out and flag HR attendance logs.',
  },
  {
    lead: 'Never share OS or Client Portal passwords',
    detail: 'Staff records are creator-isolated; keep all client data confidential.',
  },
  {
    lead: 'Never scan the Wall QR with a generic camera',
    detail: 'Use Betterway App → Check-In for attendance; use phone camera only for App Download.',
  },
];

export const POSTER_CORP_FOOTER = {
  legal: `${BETTERWAY_WEBSITE_CORP_DATA.legalName} · DET Licence ${BETTERWAY_WEBSITE_CORP_DATA.detLicence} · DUL ${BETTERWAY_WEBSITE_CORP_DATA.dulNumber}`,
  address: OFFICIAL_OFFICE_WIFI.address,
  supportEmail: BETTERWAY_WEBSITE_CORP_DATA.supportEmail,
  mainPhone: BETTERWAY_WEBSITE_CORP_DATA.mainPhone,
  osHost: BETTERWAY_WEBSITE_CORP_DATA.osUrl.replace(/^https?:\/\//, ''),
  portalHost: BETTERWAY_WEBSITE_CORP_DATA.portalUrl.replace(/^https?:\/\//, ''),
} as const;
