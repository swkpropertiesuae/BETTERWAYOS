import { BETTERWAY_WEBSITE_CORP_DATA, OFFICIAL_ROSTER, type StaffProfileSeed } from '@/lib/domain/staff';

export type LuxuryCardFinish = 'matte-obsidian' | 'architectural-alabaster' | 'brushed-titanium';

export interface LuxuryFinishPalette {
  id: LuxuryCardFinish;
  name: string;
  subtitle: string;
  bg: string;
  bgSecondary: string;
  ink: string;
  muted: string;
  accent: string;
  border: string;
  qrDark: string;
  qrLight: string;
}

/**
 * Quiet-Luxury Corporate Finishes — deliberately restrained, architectural private-banking class.
 * Zero loud neon gradients, zero heavy brand-color saturation.
 */
export const LUXURY_CARD_FINISHES: Record<LuxuryCardFinish, LuxuryFinishPalette> = {
  'matte-obsidian': {
    id: 'matte-obsidian',
    name: 'Matte Obsidian',
    subtitle: 'PVD Matte Black Metal · Hairline Champagne Gold',
    bg: '#101216',
    bgSecondary: '#171A20',
    ink: '#F5F3EE',
    muted: '#9CA3AF',
    accent: '#C7A96B',
    border: 'rgba(199, 169, 107, 0.34)',
    qrDark: '#101216',
    qrLight: '#F7F5F0',
  },
  'architectural-alabaster': {
    id: 'architectural-alabaster',
    name: 'Architectural Alabaster',
    subtitle: '600gsm Warm Cotton Stock · Deep Charcoal & Antique Brass',
    bg: '#F7F5F0',
    bgSecondary: '#EFECE4',
    ink: '#14171D',
    muted: '#5F6672',
    accent: '#8C703B',
    border: 'rgba(20, 23, 29, 0.16)',
    qrDark: '#14171D',
    qrLight: '#FFFFFF',
  },
  'brushed-titanium': {
    id: 'brushed-titanium',
    name: 'Brushed Titanium',
    subtitle: 'Anodized Gunmetal · Satin Platinum & Gold Rule',
    bg: '#1D2129',
    bgSecondary: '#252B35',
    ink: '#F1F3F5',
    muted: '#A3ACB9',
    accent: '#D0B47A',
    border: 'rgba(208, 180, 122, 0.32)',
    qrDark: '#1D2129',
    qrLight: '#F8F9FA',
  },
};

function escXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function getPublicCardBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://os.betterwaymortgages.ae').replace(/\/+$/, '');
}

export function getStaffPublicCardUrl(staff: Pick<StaffProfileSeed, 'slug'>): string {
  return `${getPublicCardBaseUrl()}/card/${encodeURIComponent(staff.slug)}`;
}

export function getStaffBySlug(slug: string): StaffProfileSeed | undefined {
  const clean = slug.trim().toLowerCase();
  return OFFICIAL_ROSTER.find((s) => {
    const nameSlug = s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return (
      s.slug.toLowerCase() === clean ||
      nameSlug === clean ||
      s.empCode.toLowerCase() === clean
    );
  });
}

/** Formats UAE phone cleanly for display (+971 58 585 7900). */
export function formatDisplayPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('971') && digits.length === 12) {
    return `+971 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return raw;
}

function escVCard(s: string): string {
  return String(s || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .trim();
}

/** RFC-6350 vCard (.vcf) for instant iPhone / Android "Save Contact" on NFC tap. */
export function generateStaffVCard(staff: StaffProfileSeed): string {
  const parts = staff.name.trim().split(/\s+/);
  const first = parts[0] || staff.name;
  const last = parts.slice(1).join(' ');
  const cardUrl = getStaffPublicCardUrl(staff);
  const cleanTel = staff.phone.replace(/[^\d+]/g, '');
  const cleanEmail = String(staff.email || '').replace(/[\r\n\s]/g, '');
  const safeLinkedIn =
    staff.linkedin && /^https?:\/\//i.test(staff.linkedin.trim())
      ? staff.linkedin.trim().replace(/[\r\n]/g, '')
      : '';

  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escVCard(last)};${escVCard(first)};;;`,
    `FN:${escVCard(staff.name)}`,
    `ORG:${escVCard(BETTERWAY_WEBSITE_CORP_DATA.legalName)}`,
    `TITLE:${escVCard(staff.designation)}`,
    `TEL;TYPE=CELL,VOICE:${cleanTel}`,
    `EMAIL;TYPE=WORK,INTERNET:${cleanEmail}`,
    `URL:${cardUrl.replace(/[\r\n]/g, '')}`,
    `URL;TYPE=COMPANY:${BETTERWAY_WEBSITE_CORP_DATA.websiteUrl.replace(/[\r\n]/g, '')}`,
    ...(safeLinkedIn ? [`X-SOCIALPROFILE;TYPE=linkedin:${safeLinkedIn}`] : []),
    `ADR;TYPE=WORK:;;${escVCard(BETTERWAY_WEBSITE_CORP_DATA.addressLine)};Dubai;;UAE`,
    `NOTE:${escVCard(`DET Licence #${BETTERWAY_WEBSITE_CORP_DATA.detLicence} | DUL ${BETTERWAY_WEBSITE_CORP_DATA.dulNumber} | ${staff.department}`)}`,
    'END:VCARD',
  ].join('\r\n');
}

/**
 * Print-ready CR80 (85.6mm × 53.98mm -> 1050×662px) Quiet-Luxury NFC Business Card FRONT SVG.
 * Ultra-clean architectural minimalism — restrained typography, hairline gold rule, zero loud blocks.
 */
export function generateNfcCardFrontSvg(staff: StaffProfileSeed, finish: LuxuryCardFinish = 'matte-obsidian'): string {
  const p = LUXURY_CARD_FINISHES[finish];
  const phone = formatDisplayPhone(staff.phone);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="662" viewBox="0 0 1050 662">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.bg}"/>
      <stop offset="100%" stop-color="${p.bgSecondary}"/>
    </linearGradient>
  </defs>
  <rect width="1050" height="662" rx="36" fill="url(#bgGrad)"/>
  <rect x="24" y="24" width="1002" height="614" rx="24" fill="none" stroke="${p.accent}" stroke-opacity="0.34" stroke-width="1.5"/>

  <!-- Top Quiet Wordmark & Subtle NFC Wave -->
  <text x="72" y="102" font-family="'Georgia', 'Times New Roman', serif" font-size="22" letter-spacing="6" fill="${p.ink}" font-weight="400">BETTERWAY</text>
  <text x="72" y="128" font-family="'Helvetica Neue', Arial, sans-serif" font-size="11" letter-spacing="5.5" fill="${p.accent}" font-weight="600">MORTGAGE BROKER L.L.C · DUBAI</text>

  <!-- Subtle Contactless NFC Waves (Top Right) -->
  <g transform="translate(944, 86)" fill="none" stroke="${p.accent}" stroke-width="2" stroke-linecap="round" opacity="0.72">
    <path d="M 0 -8 A 10 10 0 0 1 0 8"/>
    <path d="M 8 -14 A 18 18 0 0 1 8 14"/>
    <path d="M 16 -20 A 26 26 0 0 1 16 20"/>
  </g>

  <!-- Subtle Architectural Center-Left Monogram Watermark -->
  <text x="975" y="420" text-anchor="end" font-family="'Georgia', serif" font-size="220" fill="${p.ink}" fill-opacity="0.03" font-weight="700">${escXml(staff.initials)}</text>

  <!-- Hairline Gold Rule -->
  <line x1="72" y1="305" x2="210" y2="305" stroke="${p.accent}" stroke-width="2"/>

  <!-- Executive Identity -->
  <text x="72" y="366" font-family="'Helvetica Neue', Arial, sans-serif" font-size="42" fill="${p.ink}" font-weight="600" letter-spacing="-0.5">${escXml(staff.name)}</text>
  <text x="72" y="408" font-family="'Helvetica Neue', Arial, sans-serif" font-size="18" fill="${p.accent}" font-weight="500" letter-spacing="2.2">${escXml(staff.designation.toUpperCase())}</text>

  <!-- Minimal Contact Footer -->
  <line x1="72" y1="478" x2="978" y2="478" stroke="${p.ink}" stroke-opacity="0.12" stroke-width="1"/>
  <text x="72" y="524" font-family="'Helvetica Neue', Arial, sans-serif" font-size="16" fill="${p.ink}" fill-opacity="0.90" letter-spacing="0.6">${escXml(phone)}</text>
  <text x="72" y="556" font-family="'Helvetica Neue', Arial, sans-serif" font-size="15" fill="${p.muted}" letter-spacing="0.4">${escXml(staff.email)}</text>
  <text x="72" y="592" font-family="'Helvetica Neue', Arial, sans-serif" font-size="12.5" fill="${p.muted}" fill-opacity="0.82">Office 603, Umm Hurair 2 · Dubai, UAE</text>

  <text x="978" y="524" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="13" fill="${p.muted}" letter-spacing="1.4">betterwaymortgages.ae</text>
  <text x="978" y="556" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="11.5" fill="${p.accent}" letter-spacing="1.8">DET #${BETTERWAY_WEBSITE_CORP_DATA.detLicence} · ${escXml(staff.empCode)}</text>
  <text x="978" y="592" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="11" fill="${p.muted}" letter-spacing="1.2">TAP NFC · SCAN REVERSE</text>
</svg>`;
}

/**
 * Print-ready CR80 Quiet-Luxury NFC Business Card BACK SVG.
 * Accepts an optional embedded QR data URL (PNG/SVG) to embed cleanly inside the card back.
 */
export function generateNfcCardBackSvg(
  staff: StaffProfileSeed,
  finish: LuxuryCardFinish = 'matte-obsidian',
  qrDataUrl?: string,
): string {
  const p = LUXURY_CARD_FINISHES[finish];
  const cardUrl = getStaffPublicCardUrl(staff).replace(/^https?:\/\//, '');
  const safeQrDataUrl =
    qrDataUrl && /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(qrDataUrl.trim())
      ? qrDataUrl.trim()
      : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1050" height="662" viewBox="0 0 1050 662">
  <defs>
    <linearGradient id="bgGradBack" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.bg}"/>
      <stop offset="100%" stop-color="${p.bgSecondary}"/>
    </linearGradient>
  </defs>
  <rect width="1050" height="662" rx="36" fill="url(#bgGradBack)"/>
  <rect x="24" y="24" width="1002" height="614" rx="24" fill="none" stroke="${p.accent}" stroke-opacity="0.34" stroke-width="1.5"/>

  <!-- Quiet Centered QR Frame -->
  <rect x="415" y="132" width="220" height="220" rx="20" fill="${p.qrLight}" stroke="${p.accent}" stroke-width="1.5"/>
  ${
    safeQrDataUrl
      ? `<image href="${escXml(safeQrDataUrl)}" x="431" y="148" width="188" height="188"/>`
      : `<text x="525" y="250" text-anchor="middle" font-family="monospace" font-size="16" fill="${p.qrDark}">NFC / QR CARD</text>`
  }

  <text x="525" y="408" text-anchor="middle" font-family="'Georgia', serif" font-size="22" letter-spacing="5" fill="${p.ink}">BETTERWAY MORTGAGES</text>
  <text x="525" y="442" text-anchor="middle" font-family="'Helvetica Neue', Arial, sans-serif" font-size="13.5" letter-spacing="2.4" fill="${p.accent}">PRIVATE MORTGAGE ADVISORY · DUBAI, UAE</text>

  <line x1="360" y1="476" x2="690" y2="476" stroke="${p.accent}" stroke-opacity="0.35" stroke-width="1"/>

  <text x="525" y="514" text-anchor="middle" font-family="'Helvetica Neue', Arial, sans-serif" font-size="13.5" fill="${p.muted}" letter-spacing="0.8">${escXml(cardUrl)}</text>
  <text x="525" y="548" text-anchor="middle" font-family="'Helvetica Neue', Arial, sans-serif" font-size="11.5" fill="${p.muted}" fill-opacity="0.8">Regulated Mortgage Broker · DET Licence #${BETTERWAY_WEBSITE_CORP_DATA.detLicence} · DUL ${BETTERWAY_WEBSITE_CORP_DATA.dulNumber}</text>
  <text x="525" y="582" text-anchor="middle" font-family="'Helvetica Neue', Arial, sans-serif" font-size="11" fill="${p.muted}" fill-opacity="0.65">Tap card on any iPhone or Android device to save contact instantly</text>
</svg>`;
}

/**
 * Restrained Executive HTML Email Signature (Outlook, Apple Mail, Gmail compatible).
 */
export function generateCorporateEmailSignatureHtml(staff: StaffProfileSeed): string {
  const cardUrl = getStaffPublicCardUrl(staff);
  const phone = formatDisplayPhone(staff.phone);
  return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#14171D;max-width:560px;border-collapse:collapse;">
  <tr>
    <td style="padding-right:18px;border-right:2px solid #C7A96B;vertical-align:top;">
      <div style="font-size:16px;font-weight:700;letter-spacing:-0.2px;color:#101216;">${escXml(staff.name)}</div>
      <div style="font-size:11px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:#8C703B;margin-top:3px;">${escXml(staff.designation)}</div>
      <div style="font-size:11.5px;color:#5F6672;margin-top:8px;">Betterway Mortgage Broker L.L.C</div>
    </td>
    <td style="padding-left:18px;vertical-align:top;font-size:12px;line-height:1.65;color:#2D333D;">
      <div><strong>M:</strong> <a href="tel:${escXml(staff.phone.replace(/[^\d+]/g, ''))}" style="color:#14171D;text-decoration:none;">${escXml(phone)}</a></div>
      <div><strong>E:</strong> <a href="mailto:${escXml(staff.email)}" style="color:#14171D;text-decoration:none;">${escXml(staff.email)}</a></div>
      <div><strong>W:</strong> <a href="${BETTERWAY_WEBSITE_CORP_DATA.websiteUrl}" style="color:#14171D;text-decoration:none;">betterwaymortgages.ae</a> &nbsp;|&nbsp; <a href="${escXml(cardUrl)}" style="color:#8C703B;text-decoration:none;font-weight:600;">Digital Card</a></div>
      <div style="font-size:10.5px;color:#6B7280;margin-top:4px;">Office 603, Umm Hurair 2, Dubai, UAE · DET #${BETTERWAY_WEBSITE_CORP_DATA.detLicence}</div>
    </td>
  </tr>
</table>`;
}

/**
 * 1920×1080 Quiet-Luxury Zoom / Teams Video Call Virtual Background SVG.
 */
export function generateVideoBackgroundSvg(staff: StaffProfileSeed, finish: LuxuryCardFinish = 'matte-obsidian'): string {
  const p = LUXURY_CARD_FINISHES[finish];
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="vbBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.bg}"/>
      <stop offset="100%" stop-color="${p.bgSecondary}"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#vbBg)"/>
  <rect x="48" y="48" width="1824" height="984" rx="20" fill="none" stroke="${p.accent}" stroke-opacity="0.22" stroke-width="1.5"/>
  <!-- Architectural Minimal Vertical Lines -->
  <line x1="120" y1="120" x2="120" y2="960" stroke="${p.ink}" stroke-opacity="0.06" stroke-width="1"/>
  <line x1="1800" y1="120" x2="1800" y2="960" stroke="${p.ink}" stroke-opacity="0.06" stroke-width="1"/>
  <!-- Top Left Wordmark -->
  <text x="160" y="138" font-family="'Georgia', serif" font-size="30" letter-spacing="8" fill="${p.ink}">BETTERWAY</text>
  <text x="160" y="170" font-family="'Helvetica Neue', Arial, sans-serif" font-size="13" letter-spacing="6" fill="${p.accent}">MORTGAGE BROKER L.L.C · DUBAI</text>
  <!-- Bottom Left Staff Identity (positioned clear of head/shoulders) -->
  <line x1="160" y1="886" x2="290" y2="886" stroke="${p.accent}" stroke-width="2"/>
  <text x="160" y="932" font-family="'Helvetica Neue', Arial, sans-serif" font-size="30" font-weight="600" fill="${p.ink}">${escXml(staff.name)}</text>
  <text x="160" y="964" font-family="'Helvetica Neue', Arial, sans-serif" font-size="15" letter-spacing="2.4" fill="${p.muted}">${escXml(staff.designation.toUpperCase())}</text>
  <!-- Bottom Right Credentials -->
  <text x="1760" y="964" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="13" letter-spacing="2" fill="${p.muted}">DET #${BETTERWAY_WEBSITE_CORP_DATA.detLicence} · DUL ${BETTERWAY_WEBSITE_CORP_DATA.dulNumber}</text>
</svg>`;
}

/**
 * 1584×396 Quiet-Luxury LinkedIn Executive Cover Banner SVG.
 */
export function generateLinkedInBannerSvg(staff: StaffProfileSeed, finish: LuxuryCardFinish = 'matte-obsidian'): string {
  const p = LUXURY_CARD_FINISHES[finish];
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1584" height="396" viewBox="0 0 1584 396">
  <defs>
    <linearGradient id="liBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.bg}"/>
      <stop offset="100%" stop-color="${p.bgSecondary}"/>
    </linearGradient>
  </defs>
  <rect width="1584" height="396" fill="url(#liBg)"/>
  <rect x="28" y="28" width="1528" height="340" rx="16" fill="none" stroke="${p.accent}" stroke-opacity="0.28" stroke-width="1.5"/>
  <!-- Right-aligned to clear LinkedIn profile circle on bottom-left -->
  <text x="1500" y="138" text-anchor="end" font-family="'Georgia', serif" font-size="36" letter-spacing="9" fill="${p.ink}">BETTERWAY</text>
  <text x="1500" y="172" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="13.5" letter-spacing="6" fill="${p.accent}">PRIVATE MORTGAGE ADVISORY · DUBAI</text>
  <line x1="1260" y1="208" x2="1500" y2="208" stroke="${p.accent}" stroke-opacity="0.5" stroke-width="1.5"/>
  <text x="1500" y="254" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="24" font-weight="600" fill="${p.ink}">${escXml(staff.name)} · ${escXml(staff.designation)}</text>
  <text x="1500" y="294" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="14" fill="${p.muted}" letter-spacing="1.2">24 UAE Banking Partners · CBUAE Aligned · DET #${BETTERWAY_WEBSITE_CORP_DATA.detLicence}</text>
  <text x="1500" y="330" text-anchor="end" font-family="'Helvetica Neue', Arial, sans-serif" font-size="13" fill="${p.accent}" letter-spacing="1.5">betterwaymortgages.ae</text>
</svg>`;
}
