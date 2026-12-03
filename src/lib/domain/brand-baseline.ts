/**
 * Betterway Mortgages OS — Hardcoded & Locked Sovereign DIFC Brand Baseline Record.
 *
 * Derived directly from swkpropertiesuae/BETTERWAYMORTGAGES Master Brand Kit:
 *   - Brand System: Swiss / DIFC Institutional Light + Sovereign Gold & Midnight Banking Navy
 *   - Master Palette: 80% Warm Editorial Alabaster & Pure White, 15% Midnight Banking Navy,
 *     5% Sovereign Champagne Gold & WCAG-AA Emerald
 *   - Lifecycle Standard: 1. Leads -> 2. Enquiry (Mortgage Calc, DBR & Proposals) -> 3. Client (Case Login & Pipeline)
 *
 * This module is intentionally frozen (`Object.freeze`) as the canonical, locked base version of Betterway OS.
 */

export const LOCKED_BASE_VERSION = '4.1.0-sovereign-difc' as const;
/**
 * Customise UI & Edit UI are UNLOCKED strictly for Owners (Warda Kapadia & Shabib Siraj)
 * and Office Admin (`OFFICE_ADMIN`). The Sovereign DIFC baseline stays saved as the 1-click Reset default.
 */
export const UI_BASELINE_LOCKED = false as const;
export const UI_CUSTOMISATION_ROLES = Object.freeze(['OWNER', 'OFFICE_ADMIN'] as const);
export function canCustomiseUiRole(role?: string | null): boolean {
  return role === 'OWNER' || role === 'OFFICE_ADMIN';
}

export const BETTERWAY_CORPORATE_IDENTITY = Object.freeze({
  legalName: 'Betterway Mortgage Broker L.L.C',
  tradingName: 'Betterway Mortgages',
  detLicenceNumber: '1193921',
  dulNumber: 'CC5804',
  authority: 'Department of Economy and Tourism (DET), Dubai',
  activity: 'Mortgage Broker',
  officePrimary: 'Office 603, B1, Abdulla Ali Hamad Saeed Bu Haleeba Building, Umm Hurair 2, Dubai, UAE',
  officeLegacyReference: 'Al Nasr Plaza, Oud Metha, Dubai, UAE',
  mainPhone: '+971 55 155 4680',
  founderPhone: '+971 58 585 7900',
  advisoryEmail: 'contact@betterwaymortgages.com',
  supportEmail: 'support@betterwaymortgages.com',
  infoEmail: 'info@betterwaymortgages.com',
  websiteUrl: 'https://betterwaymortgages.com',
  brokerFeePolicy: 'AED 0 Client Broker Fee',
  workingHours: 'Mon–Sat 09:00–19:00 GST',
});

export const CANONICAL_LOGO_SPEC = Object.freeze({
  description: 'Sculpted emerald-teal & brushed gold b with glossy black house (gold roof, chimney & door) + betterway MORTGAGES wordmark',
  requiredSvgMarkers: Object.freeze(['bw-emerald', 'bw-gold', 'bw-shining-black-home'] as const),
  prohibitedLegacyKit: 'public/brand/sovereign (retired Nov-16 gold squircle house serif kit — permanently prohibited)',
});

export const BETTERWAY_SOVEREIGN_ASSETS = Object.freeze({
  headerLight: '/brand/betterway-logo-horizontal-light-transparent.svg',
  headerDark: '/brand/betterway-logo-horizontal-dark-transparent.svg',
  iconMark: '/brand/betterway-icon.svg',
  favicon: '/brand/betterway-favicon.svg',
  headerLightPng: '/brand/logo-horizontal-light.png',
  headerDarkPng: '/brand/logo-horizontal-dark.png',
  iconMarkPng: '/brand/icon-mark.png',
  favicon4kPng: '/brand/favicon-4k.png',
});

export const BETTERWAY_SOVEREIGN_TOKENS = Object.freeze({
  // Surface hierarchy (80% calm light architecture)
  canvasAlabaster: '#f1efe9',
  canvasPaper: '#fbfaf7',
  cardPureWhite: '#ffffff',
  stoneSurface: '#f7f8fa',
  stoneElevated: '#eff2f5',
  hairlineLight: '#dedad0',
  hairlineStrong: '#c9c4b8',

  // Primary Midnight Banking Navy (15% institutional authority)
  midnightNavy: '#070e1a',
  midnightDeep: '#021125',
  navyElevated: '#0c1524',
  navyHover: '#132238',
  navyLine: '#1d2d45',

  // Sovereign Champagne Gold (precision hairlines, emblem & executive accents)
  sovereignGold: '#d7b158',
  sovereignGoldEmblem: '#d7b04e',
  goldAccessible: '#8a6518',
  goldSoft: '#ecd9a2',
  goldTint: '#faf5e8',
  goldLine: '#e6d6aa',

  // Restrained Sovereign Emerald (functional pass / live status / active links)
  emeraldAccessible: '#0e6954',
  emeraldDeep: '#0a4a3e',
  emeraldMid: '#179373',
  emeraldTint: '#edf7f4',
  emeraldLine: '#c5e4da',

  // Ink
  inkPrimary: '#0b1320',
  inkBody: '#273449',
  inkMuted: '#516075',
});

export const MORTGAGE_LIFECYCLE_JARGON = Object.freeze({
  lead: Object.freeze({
    order: 1,
    key: 'LEAD' as const,
    label: 'Lead',
    plural: 'Leads',
    definition: 'Incoming customer prospect captured from any channel (Website, Bayut, Property Finder, WhatsApp, Referral, RERA Partner, Walk-in, Social Media, or Phone).',
    nextAction: 'Contact within 5-minute SLA & qualify mortgage interest to convert into an Enquiry.',
  }),
  enquiry: Object.freeze({
    order: 2,
    key: 'ENQUIRY' as const,
    label: 'Enquiry',
    plural: 'Enquiries',
    definition: 'Interested borrower actively engaging for CBUAE mortgage eligibility calculations, DBR stress-testing, Self-Employed CTO/Net-Profit assessment, and 3-bank product proposals.',
    nextAction: 'Run CBUAE DBR & 3-Bank Proposal; when ready to proceed, create Client Case Login.',
  }),
  client: Object.freeze({
    order: 3,
    key: 'CLIENT' as const,
    label: 'Client',
    plural: 'Clients',
    definition: 'Committed borrower moving ahead with bank application via an official Case Login (unique Reference ID, Main Applicant + Co-Borrower KYC & Work Emails, 12-Step Pipeline, and dedicated Client Portal).',
    nextAction: 'Track Case Login through Bank Submission, Pre-Approval, Valuation, FOL, NOC & DLD Disbursal.',
  }),
});

export const BETTERWAY_OS_LOCKED_BASELINE = Object.freeze({
  version: LOCKED_BASE_VERSION,
  locked: UI_BASELINE_LOCKED,
  lockedAtIso: '2026-12-03',
  sourceBrandRepo: 'https://github.com/swkpropertiesuae/BETTERWAYMORTGAGES',
  canonicalLogo: CANONICAL_LOGO_SPEC,
  identity: BETTERWAY_CORPORATE_IDENTITY,
  assets: BETTERWAY_SOVEREIGN_ASSETS,
  tokens: BETTERWAY_SOVEREIGN_TOKENS,
  lifecycle: MORTGAGE_LIFECYCLE_JARGON,
  ownershipPolicy: Object.freeze({
    caseLoginVisibility: 'CREATOR_AND_OWNERS_ONLY',
    clientPortalIsolation: 'STRICT_SINGLE_APPLICATION_BY_REF_ID',
    coBorrowerPolicy: 'MANDATORY_FULL_PARITY_WITH_MAIN_APPLICANT_AND_WORK_EMAIL',
  }),
});
