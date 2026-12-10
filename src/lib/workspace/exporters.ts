'use client';

import { DEFAULT_BROCHURE_THEME, normalizeBrochureTheme, type BrochureThemeConfig } from './domain';
import {
  BETTERWAY_ICON_ASSET_PATH,
  BETTERWAY_ICON_DATA_URI,
  BETTERWAY_LOGO_ASSET_PATH,
  BETTERWAY_LOGO_DATA_URI,
} from './brand-assets';

export interface DocumentBrandingOptions {
  showLetterhead?: boolean;
  /** Letterhead lines that can be hidden one by one (all shown by default). */
  showHeaderAddress?: boolean;
  showHeaderContact?: boolean;
  showHeaderLicence?: boolean;
  showWatermark?: boolean;
  showFooter?: boolean;
  showMeta?: boolean;
  showSeal?: boolean;
  hideBankNames?: boolean;
  bankAliases?: Record<string, string>;
  hiddenMetaIndexes?: number[];
  hiddenSectionIndexes?: number[];
  hiddenRowKeys?: string[];
  referenceCode?: string;
  watermarkText?: string;
  footerNote?: string;
  companyName?: string;
  companyTagline?: string;
  companyAddress?: string;
  footerAddress?: string;
  companyContact?: string;
  companyWeb?: string;
  detLicence?: string;
  trn?: string;
  signatoryName?: string;
  signatoryTitle?: string;
  signatureDataUrl?: string;
  letterheadStyle?: 'emerald-gloss' | 'classic-white' | 'gold-sovereign';
  /** Skip the pre-send preview/edit studio (used internally once the user clicks final download/print). */
  bypassPreview?: boolean;
  /** Optional Excel export hook displayed inside the pre-send Document Preview Studio. */
  onDownloadExcel?: (opts: { hideBankNames: boolean; bankAliases: Record<string, string> }) => void | Promise<void>;
}

export interface ExportDocumentPayload {
  filename: string;
  title: string;
  subtitle?: string;
  badge?: string;
  metaPairs?: Array<{ label: string; value: string }>;
  sections?: Array<{ heading: string; rows?: Array<{ label: string; value: string }>; text?: string }>;
  bodyText?: string;
  sealedBy?: string;
  theme?: BrochureThemeConfig;
  branding?: DocumentBrandingOptions;
}

export type DocumentExportFormat = 'pdf' | 'word' | 'jpeg' | 'png' | 'preview';

export interface DocumentPreviewRequest {
  payload: ExportDocumentPayload;
  preferredFormat: DocumentExportFormat;
}

type PreviewListener = (req: DocumentPreviewRequest) => void;
let previewListener: PreviewListener | null = null;

export function registerDocumentPreviewListener(fn: PreviewListener | null): void {
  previewListener = fn;
}

/** Opens the interactive Corporate Letterhead Preview, View/Hide & Edit Studio before sending or downloading. */
export function openDocumentPreviewStudio(payload: ExportDocumentPayload, preferredFormat: DocumentExportFormat = 'preview'): void {
  if (previewListener) {
    previewListener({ payload, preferredFormat });
    return;
  }
  // Fallback if invoked outside OsProvider
  if (preferredFormat === 'word') downloadWordDocument({ ...payload, branding: { ...payload.branding, bypassPreview: true } });
  else if (preferredFormat === 'jpeg') void downloadJpegDocument({ ...payload, branding: { ...payload.branding, bypassPreview: true } });
  else if (preferredFormat === 'png') void downloadPngDocument({ ...payload, branding: { ...payload.branding, bypassPreview: true } });
  else printBrandedDocument({ ...payload, branding: { ...payload.branding, bypassPreview: true } });
}

const SAFE_HEX_RE = /^#[0-9a-fA-F]{6}$/;

function safeHex(val: unknown, fallback: string): string {
  const s = String(val ?? '').trim();
  return SAFE_HEX_RE.test(s) ? s : fallback;
}

function escHtml(v: string): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 10_000);
}

/** Known UAE mortgage lenders for blind / bank-hidden client proposals. */
const UAE_BANK_PATTERNS: Array<{ pattern: RegExp; defaultAlias: string }> = [
  { pattern: /\bEmirates\s+NBD\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bEmirates\s+Islamic(?:\s+Bank)?\b/gi, defaultAlias: 'UAE Islamic Partner Bank' },
  { pattern: /\bAbu\s+Dhabi\s+Islamic\s+Bank\b/gi, defaultAlias: 'UAE Islamic Partner Bank' },
  { pattern: /\bAbu\s+Dhabi\s+Commercial\s+Bank\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bFirst\s+Abu\s+Dhabi\s+Bank\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bDubai\s+Islamic\s+Bank\b/gi, defaultAlias: 'UAE Islamic Partner Bank' },
  { pattern: /\bCommercial\s+Bank\s+of\s+Dubai\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bStandard\s+Chartered(?:\s+Bank)?\b/gi, defaultAlias: 'International Partner Bank' },
  { pattern: /\bHSBC(?:\s+Middle\s+East)?\b/gi, defaultAlias: 'International Partner Bank' },
  { pattern: /\bMashreq(?:\s+Bank|\s+Neo)?\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bSharjah\s+Islamic(?:\s+Bank)?\b/gi, defaultAlias: 'UAE Islamic Partner Bank' },
  { pattern: /\bNational\s+Bank\s+of\s+Fujairah\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bRAK\s*Bank\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bAjman\s+Bank\b/gi, defaultAlias: 'UAE Islamic Partner Bank' },
  { pattern: /\bArab\s+Bank\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bWio\s+Bank\b/gi, defaultAlias: 'UAE Digital Partner Bank' },
  { pattern: /\b(ENBD|ADIB|ADCB|FAB|DIB|CBD|EIB|SIB|SCB|NBF|ARAB)\b/g, defaultAlias: 'Partner Bank' },
];

/**
 * Masks UAE bank names & codes in any text when sending blind proposals to clients.
 * Explicit `bankAliases` (e.g. { "Emirates NBD": "Option 1 — Tier-1 UAE Bank A" }) are applied first.
 */
export function maskBankNamesInText(text: string, bankAliases?: Record<string, string>): string {
  let out = String(text ?? '');
  if (!out) return out;
  if (bankAliases) {
    const entries = Object.entries(bankAliases)
      .filter(([k, v]) => k.trim() && v.trim())
      .sort((a, b) => b[0].length - a[0].length);
    for (const [bankName, alias] of entries) {
      const escaped = bankName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), alias);
    }
  }
  for (const { pattern, defaultAlias } of UAE_BANK_PATTERNS) {
    out = out.replace(pattern, defaultAlias);
  }
  return out;
}

export type HeaderLinePrefs = Pick<DocumentBrandingOptions, 'showHeaderAddress' | 'showHeaderContact' | 'showHeaderLicence'>;
const HEADER_LINE_PREFS_KEY = 'bw-doc-header-lines';

/** The letterhead lines the user last chose to show or hide (remembered in this browser). */
export function loadHeaderLinePrefs(): HeaderLinePrefs {
  try {
    if (typeof window === 'undefined') return {};
    const raw = JSON.parse(window.localStorage.getItem(HEADER_LINE_PREFS_KEY) || '{}') as Record<string, unknown>;
    const out: HeaderLinePrefs = {};
    for (const k of ['showHeaderAddress', 'showHeaderContact', 'showHeaderLicence'] as const) {
      if (typeof raw[k] === 'boolean') out[k] = raw[k] as boolean;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveHeaderLinePrefs(prefs: HeaderLinePrefs): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(HEADER_LINE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable: the choice applies to this document only */
  }
}

/** Applies view/hide filters and optional bank-name masking to a payload before HTML/Word/Image rendering. */
export function resolveDocumentPayload(payload: ExportDocumentPayload): ExportDocumentPayload {
  const b = payload.branding ?? {};
  const hideBanks = Boolean(b.hideBankNames);
  const aliases = b.bankAliases;
  const tx = (s: string) => (hideBanks ? maskBankNamesInText(s, aliases) : s);

  const hiddenMeta = new Set(b.hiddenMetaIndexes ?? []);
  const hiddenSecs = new Set(b.hiddenSectionIndexes ?? []);
  const hiddenRows = new Set(b.hiddenRowKeys ?? []);

  const metaPairs =
    b.showMeta === false
      ? []
      : (payload.metaPairs ?? [])
          .filter((_, idx) => !hiddenMeta.has(idx))
          .map((m) => ({ label: tx(m.label), value: tx(m.value) }));

  const sections = (payload.sections ?? [])
    .map((sec, sIdx) => {
      if (hiddenSecs.has(sIdx)) return null;
      const rows = sec.rows
        ?.filter((_, rIdx) => !hiddenRows.has(`${sIdx}:${rIdx}`))
        .map((r) => ({ label: tx(r.label), value: tx(r.value) }));
      return {
        heading: tx(sec.heading),
        text: sec.text ? tx(sec.text) : undefined,
        rows,
      };
    })
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  return {
    ...payload,
    // Remembered header-line choices apply unless this document sets its own.
    branding: { ...loadHeaderLinePrefs(), ...b },
    title: tx(payload.title),
    subtitle: payload.subtitle ? tx(payload.subtitle) : undefined,
    badge: payload.badge ? tx(payload.badge) : undefined,
    bodyText: payload.bodyText ? tx(payload.bodyText) : undefined,
    metaPairs,
    sections,
  };
}

/**
 * Builds a corporate-grade A4 letterhead HTML document using the official Betterway Mortgages LLC
 * inline-embedded horizontal logo, centered crest + diagonal corporate watermark, structured metadata,
 * and statutory UAE footer. Self-contained so offline Word (.doc) and PDF print always render cleanly.
 */
export function buildBrandedDocumentHtml(rawPayload: ExportDocumentPayload): string {
  const payload = resolveDocumentPayload(rawPayload);
  const b = payload.branding ?? {};
  const showLetterhead = b.showLetterhead !== false;
  const showWatermark = b.showWatermark !== false;
  const showFooter = b.showFooter !== false;
  const showSeal = b.showSeal !== false && Boolean(payload.sealedBy);

  const norm = normalizeBrochureTheme(payload.theme ?? DEFAULT_BROCHURE_THEME);
  const theme: BrochureThemeConfig = {
    ...norm,
    primaryHex: safeHex(norm.primaryHex, '#146B53'),
    accentHex: safeHex(norm.accentHex, '#C69F42'),
    surfaceHex: safeHex(norm.surfaceHex, '#F4FAF7'),
    inkHex: safeHex(norm.inkHex, '#12221D'),
  };
  const brandTeal = '#167D62';
  const brandTealLight = 'rgba(233, 245, 241, 0.78)';
  const brandGold = '#C69F42';

  // Inline Base64 data URIs guarantee 100% rendering offline in MS Word, print iframes & PDF without network latency.
  const logoSrc = BETTERWAY_LOGO_DATA_URI;
  const iconSrc = BETTERWAY_ICON_DATA_URI;

  const refCode = b.referenceCode || `BW-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
  const dubaiDate = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric' });
  const dubaiTimestamp = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dubai' });
  const companyName = b.companyName || 'BETTERWAY MORTGAGES LLC';
  const companyTagline = b.companyTagline || 'UAE CBUAE-Aligned Mortgage Advisory · AED 0 Broker Fee';
  const address = b.companyAddress || 'Al Nasr Plaza, Oud Metha · Dubai, United Arab Emirates';
  const footerAddr = b.footerAddress || address;
  const contact = b.companyContact || 'advisory@betterwaymortgages.com · betterwaymortgages.ae';
  const companyWeb = b.companyWeb || 'betterwaymortgages.ae';
  const detLicence = b.detLicence || 'DET Licence #1193921 · DUL CC5804';
  const trnLine = b.trn ? ` · TRN ${b.trn}` : '';
  const letterheadStyle = b.letterheadStyle || 'classic-white';
  const watermarkLabel = b.watermarkText || 'BETTERWAY MORTGAGES LLC';
  const footerNote =
    b.footerNote ||
    'Betterway Mortgages LLC · UAE Mortgage Advisory · AED 0 Client Broker Fee · Subject to CBUAE regulations & PDPL confidentiality.';

  const metaHtml = payload.metaPairs?.length
    ? `<table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:12px;">
        <tbody>
          ${payload.metaPairs
            .map(
              (m) => `<tr>
                <td style="padding:8px 12px;border:1px solid #dce9e4;background:${brandTealLight};font-weight:700;width:32%;color:#0f3d30;">${escHtml(m.label)}</td>
                <td style="padding:8px 12px;border:1px solid #dce9e4;color:#12221d;background:rgba(255,255,255,0.72);">${escHtml(m.value)}</td>
              </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
    : '';

  const sectionsHtml = (payload.sections ?? [])
    .map(
      (sec) => `<div style="margin:20px 0;page-break-inside:avoid;">
        <h3 style="margin:0 0 8px 0;padding:0 0 6px 0;border-bottom:2px solid ${brandGold};color:${brandTeal};font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;">${escHtml(sec.heading)}</h3>
        ${sec.text ? `<p style="white-space:pre-wrap;font-size:12.5px;line-height:1.68;color:#1c2d27;margin:8px 0;">${escHtml(sec.text)}</p>` : ''}
        ${
          sec.rows?.length
            ? `<table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:8px;">
                ${sec.rows
                  .map(
                    (r, idx) => `<tr>
                      <td style="padding:7px 11px;border:1px solid #e1ece8;background:${idx % 2 === 0 ? 'rgba(246,251,249,0.76)' : 'rgba(255,255,255,0.68)'};font-weight:700;width:36%;color:#163b30;">${escHtml(r.label)}</td>
                      <td style="padding:7px 11px;border:1px solid #e1ece8;background:rgba(255,255,255,0.68);color:#12221d;white-space:pre-line;">${escHtml(r.value)}</td>
                    </tr>`,
                  )
                  .join('')}
              </table>`
            : ''
        }
      </div>`,
    )
    .join('');

  const bodyHtml = payload.bodyText
    ? `<div style="margin:18px 0;padding:18px 20px;border:1px solid #dce9e4;border-radius:10px;background:rgba(255,255,255,0.74);white-space:pre-wrap;font-size:12.5px;line-height:1.72;color:#12221d;">${escHtml(payload.bodyText)}</div>`
    : '';

  const SAFE_SIGNATURE_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  const safeSignatureSrc =
    b.signatureDataUrl && SAFE_SIGNATURE_DATA_URL_RE.test(b.signatureDataUrl) ? b.signatureDataUrl : '';

  const signatoryHtml =
    b.signatoryName || safeSignatureSrc
      ? `<div style="margin-top:22px;padding-top:14px;border-top:1px solid #dce9e4;display:flex;justify-content:space-between;align-items:flex-end;gap:20px;page-break-inside:avoid;">
          <div>
            ${safeSignatureSrc ? `<img src="${escHtml(safeSignatureSrc)}" alt="Signature" style="max-height:56px;max-width:210px;display:block;margin-bottom:6px;" />` : '<div style="height:34px;border-bottom:1px solid #9db3ab;width:180px;margin-bottom:6px;"></div>'}
            <div style="font-size:12.5px;font-weight:800;color:#0f3d30;">${escHtml(b.signatoryName || companyName)}</div>
            ${b.signatoryTitle ? `<div style="font-size:10.5px;color:#4c615a;">${escHtml(b.signatoryTitle)}</div>` : ''}
          </div>
          <div style="text-align:right;font-size:10px;color:#5a6b65;">
            <div style="font-weight:700;color:#0f3d30;">${escHtml(companyName)}</div>
            <div>${escHtml(detLicence)}${escHtml(trnLine)}</div>
          </div>
        </div>`
      : '';

  const sealHtml =
    (showSeal
      ? `<div style="margin-top:22px;padding:14px 18px;border:1.5px solid ${brandGold};background:rgba(252,250,242,0.88);border-radius:12px;display:inline-flex;align-items:center;gap:14px;page-break-inside:avoid;">
          <img src="${iconSrc}" data-asset="${BETTERWAY_ICON_ASSET_PATH}" alt="" style="width:38px;height:38px;object-fit:contain;" />
          <div>
            <div style="font-size:9.5px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:${brandTeal};">BETTERWAY MORTGAGES LLC — OFFICIAL CORPORATE SEAL</div>
            <div style="font-size:12.5px;font-weight:700;color:#12221d;margin-top:3px;">Authorised &amp; Signed by ${escHtml(payload.sealedBy || '')}</div>
            <div style="font-size:10px;color:#5a6b65;margin-top:1px;">Ref: ${escHtml(refCode)} · ${escHtml(dubaiDate)} (GST)</div>
          </div>
        </div>`
      : '') + signatoryHtml;

  const headerAddressHtml = b.showHeaderAddress !== false ? `<div>${escHtml(address)}</div>` : '';
  const headerContactHtml = b.showHeaderContact !== false ? `<div>${escHtml(contact)}</div>` : '';
  const headerLicenceHtml = (color: string) =>
    b.showHeaderLicence !== false
      ? `<div style="color:${color};font-weight:700;font-size:9.5px;margin-top:2px;">${escHtml(detLicence)}${escHtml(trnLine)} · ${escHtml(companyTagline)}</div>`
      : '';

  const isEmeraldGloss = letterheadStyle === 'emerald-gloss';
  const isGoldSovereign = letterheadStyle === 'gold-sovereign';

  const letterheadHtml = showLetterhead
    ? isEmeraldGloss
      ? `<header style="padding:24px 32px 20px 32px;border-bottom:3px solid ${brandGold};background:linear-gradient(166deg,rgba(255,255,255,0.12) 0%,rgba(255,255,255,0.02) 38%,transparent 52%),linear-gradient(135deg,#042c22 0%,#074637 48%,#0c624d 86%,#06382c 100%);position:relative;color:#ffffff;">
          <div style="position:absolute;top:0;left:0;right:0;height:5px;background:linear-gradient(90deg,#0e6954 0%,#179373 32%,#d7b158 68%,#ecd9a2 100%);"></div>
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="vertical-align:middle;width:52%;">
                <div style="display:inline-flex;align-items:center;gap:12px;padding:8px 14px;border-radius:12px;background:rgba(255,255,255,0.96);border:1px solid rgba(215,177,88,0.55);">
                  <img src="${logoSrc}" data-asset="${BETTERWAY_LOGO_ASSET_PATH}" alt="${escHtml(companyName)}" style="height:40px;width:auto;display:block;" />
                </div>
              </td>
              <td style="vertical-align:middle;text-align:right;font-size:10.5px;line-height:1.55;color:#e4f5ef;">
                <div style="font-weight:800;color:#ecd9a2;font-size:12.5px;letter-spacing:0.06em;">${escHtml(companyName)}</div>
                ${headerAddressHtml}
                ${headerContactHtml}
                ${headerLicenceHtml('#b4ecd9')}
              </td>
            </tr>
          </table>
        </header>`
      : `<header style="padding:24px 32px 18px 32px;border-bottom:3px solid ${isGoldSovereign ? brandGold : brandTeal};background:${isGoldSovereign ? 'linear-gradient(180deg,#fffdf8 0%,#faf4e4 100%)' : 'linear-gradient(180deg,#ffffff 0%,#f5fbf8 100%)'};position:relative;">
          <div style="position:absolute;top:0;left:0;right:0;height:6px;background:linear-gradient(90deg,${brandTeal} 0%,#179373 50%,${brandGold} 100%);"></div>
          <table style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="vertical-align:middle;width:54%;">
                <img src="${logoSrc}" data-asset="${BETTERWAY_LOGO_ASSET_PATH}" alt="${escHtml(companyName)}" style="height:48px;width:auto;display:block;" />
              </td>
              <td style="vertical-align:middle;text-align:right;font-size:10.5px;line-height:1.55;color:#445952;">
                <div style="font-weight:800;color:#0f3d30;font-size:12px;letter-spacing:0.05em;">${escHtml(companyName)}</div>
                ${headerAddressHtml}
                ${headerContactHtml}
                ${headerLicenceHtml(brandTeal)}
              </td>
            </tr>
          </table>
        </header>`
    : '';

  const titleBandHtml = `<div style="padding:20px 32px 14px 32px;border-bottom:1.5px solid #d5e6df;background:rgba(244,250,247,0.75);">
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="vertical-align:top;">
            ${payload.badge ? `<div style="display:inline-block;padding:3px 10px;border-radius:999px;background:#e9f5f1;border:1px solid #bfe0d4;font-size:9.5px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:${brandTeal};margin-bottom:6px;">${escHtml(payload.badge)}</div>` : ''}
            <h1 style="margin:0;font-size:21px;line-height:1.22;color:${theme.inkHex};font-weight:800;letter-spacing:-0.02em;">${escHtml(payload.title)}</h1>
            ${payload.subtitle ? `<p style="margin:5px 0 0 0;font-size:12px;color:#4c615a;">${escHtml(payload.subtitle)}</p>` : ''}
          </td>
          <td style="vertical-align:top;text-align:right;white-space:nowrap;font-size:11px;color:#4c615a;">
            <div><strong style="color:#0e2e24;">Ref:</strong> ${escHtml(refCode)}</div>
            <div style="margin-top:2px;"><strong style="color:#0e2e24;">Date:</strong> ${escHtml(dubaiDate)}</div>
            ${b.hideBankNames ? `<div style="margin-top:4px;display:inline-block;padding:2px 8px;border-radius:999px;background:#fcf5e1;border:1px solid ${brandGold};color:#7a5912;font-size:9.5px;font-weight:700;">CONFIDENTIAL · BANKS MASKED</div>` : ''}
          </td>
        </tr>
      </table>
    </div>`;

  const watermarkHtml = showWatermark
    ? `<div class="bw-watermark" aria-hidden="true">
        <img src="${iconSrc}" data-asset="${BETTERWAY_ICON_ASSET_PATH}" alt="" style="width:320px;height:320px;opacity:0.085;display:block;margin:0 auto;" />
        <div style="margin-top:10px;font-size:20px;font-weight:800;letter-spacing:0.28em;text-transform:uppercase;color:${brandTeal};opacity:0.095;transform:rotate(-18deg);">${escHtml(watermarkLabel)}</div>
      </div>`
    : '';

  const footerHtml = showFooter
    ? `<footer style="margin-top:28px;padding:14px 32px 18px 32px;border-top:2.5px solid ${isEmeraldGloss ? brandGold : brandTeal};background:${isEmeraldGloss ? 'linear-gradient(135deg,#042c22 0%,#074637 65%,#0a5744 100%)' : 'linear-gradient(180deg,#f7fbf9 0%,#eef7f3 100%)'};font-size:10px;color:${isEmeraldGloss ? '#d7eee6' : '#4c615a'};page-break-inside:avoid;">
        <table style="width:100%;border-collapse:collapse;">
          <tr>
            <td style="vertical-align:middle;width:30px;">
              <img src="${iconSrc}" data-asset="${BETTERWAY_ICON_ASSET_PATH}" alt="" style="width:24px;height:24px;display:block;" />
            </td>
            <td style="vertical-align:middle;padding-left:8px;line-height:1.45;">
              <div style="font-weight:700;color:${isEmeraldGloss ? '#ecd9a2' : '#0f3d30'};">${escHtml(footerNote)}</div>
              <div>Generated ${escHtml(dubaiTimestamp)} GST · Ref ${escHtml(refCode)} · ${escHtml(footerAddr)}</div>
            </td>
            <td style="vertical-align:middle;text-align:right;white-space:nowrap;font-weight:700;color:${isEmeraldGloss ? '#b4ecd9' : brandTeal};font-size:9.5px;">
              ${escHtml(companyWeb)}
            </td>
          </tr>
        </table>
      </footer>`
    : '';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="en">
<head>
<meta charset="utf-8" />
<meta name="bw-corporate-letterhead" content="${BETTERWAY_LOGO_ASSET_PATH};${BETTERWAY_ICON_ASSET_PATH}" />
<title>${escHtml(payload.title)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: 'Plus Jakarta Sans', 'Segoe UI', Calibri, Arial, sans-serif; margin: 0; padding: 20px; background: #edf5f2; color: #12221d; }
  .bw-doc-sheet { position: relative; max-width: 820px; margin: 0 auto; background: #ffffff; border: 1px solid #d5e6df; border-radius: 14px; overflow: hidden; box-shadow: 0 20px 50px -24px rgba(14, 46, 36, 0.22); }
  .bw-watermark { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; z-index: 2; text-align: center; }
  .bw-doc-content { position: relative; z-index: 1; }
  @media print {
    body { padding: 0; background: #ffffff; }
    .bw-doc-sheet { border: 0; border-radius: 0; box-shadow: none; max-width: 100%; overflow: visible; }
    .bw-watermark { position: fixed; inset: 0; z-index: 2; }
  }
</style>
</head>
<body>
  <div class="bw-doc-sheet">
    ${watermarkHtml}
    <div class="bw-doc-content">
      ${letterheadHtml}
      ${titleBandHtml}
      <div style="padding:18px 32px 10px 32px;">
        ${metaHtml}
        ${sectionsHtml}
        ${bodyHtml}
        ${sealHtml}
      </div>
      ${footerHtml}
    </div>
  </div>
</body>
</html>`;
}

/** Downloads an editable Microsoft Word (.doc) document with Betterway corporate letterhead, watermark & footer. */
export function downloadWordDocument(payload: ExportDocumentPayload) {
  if (!payload.branding?.bypassPreview && previewListener) {
    openDocumentPreviewStudio(payload, 'word');
    return;
  }
  const html = buildBrandedDocumentHtml(payload);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const cleanName = payload.filename.replace(/\.(docx?|html|pdf|jpe?g|png)$/i, '');
  triggerDownload(blob, `${cleanName}.doc`);
}

/** Opens a crisp printable view for Save-as-PDF / Print via isolated hidden iframe (awaits image decode). */
export function printBrandedDocument(payload: ExportDocumentPayload) {
  if (!payload.branding?.bypassPreview && previewListener) {
    openDocumentPreviewStudio(payload, 'pdf');
    return;
  }
  const html = buildBrandedDocumentHtml(payload);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.srcdoc = html;
  iframe.onload = () => {
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    const imgs = doc ? Array.from(doc.querySelectorAll('img')) : [];
    const waitImgs = Promise.all(
      imgs.map((img) => (typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve())),
    );
    void waitImgs.finally(() => {
      try {
        win?.focus();
        win?.print();
      } finally {
        setTimeout(() => iframe.remove(), 60_000);
      }
    });
  };
  document.body.appendChild(iframe);
}

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = String(text ?? '').split(/\r?\n/);
  const out: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      out.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

async function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Shared high-resolution corporate letterhead Canvas renderer for PNG and JPEG image downloads.
 * Guarantees crisp Betterway logo header, full word-wrapped content, visible corporate crest & diagonal
 * watermark layered cleanly without obscuring text, optional corporate seal, and statutory UAE footer.
 */
async function renderBrandedImage(rawPayload: ExportDocumentPayload, format: 'image/jpeg' | 'image/png') {
  const payload = resolveDocumentPayload(rawPayload);
  const b = payload.branding ?? {};
  const showLetterhead = b.showLetterhead !== false;
  const showWatermark = b.showWatermark !== false;
  const showFooter = b.showFooter !== false;
  const showSeal = b.showSeal !== false && Boolean(payload.sealedBy);

  const brandTeal = '#167D62';
  const brandGold = '#C69F42';
  const width = 1240;
  const padX = 72;
  const contentW = width - padX * 2;
  const kvLabelW = 340;
  const kvValueW = contentW - kvLabelW - 36;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return;

  type DrawOp =
    | { kind: 'heading'; text: string }
    | { kind: 'kv'; labelLines: string[]; valueLines: string[]; rowH: number; alt: boolean }
    | { kind: 'line'; text: string }
    | { kind: 'spacer'; h: number };

  const ops: DrawOp[] = [];
  const pushKv = (label: string, value: string, idx: number) => {
    mctx.font = '700 17px "Segoe UI", Arial, sans-serif';
    const labelLines = wrapCanvasLines(mctx, label || '—', kvLabelW);
    mctx.font = '600 17px "Segoe UI", Arial, sans-serif';
    const valueLines = wrapCanvasLines(mctx, String(value || '—'), kvValueW);
    const maxLines = Math.max(1, labelLines.length, valueLines.length);
    const rowH = Math.max(42, maxLines * 24 + 18);
    ops.push({ kind: 'kv', labelLines, valueLines, rowH, alt: idx % 2 === 0 });
  };

  if (payload.metaPairs?.length) {
    ops.push({ kind: 'heading', text: 'KEY SUMMARY & DETAILS' });
    payload.metaPairs.forEach((m, idx) => pushKv(m.label, m.value, idx));
    ops.push({ kind: 'spacer', h: 18 });
  }

  for (const sec of payload.sections ?? []) {
    ops.push({ kind: 'heading', text: sec.heading.toUpperCase() });
    if (sec.rows?.length) {
      sec.rows.forEach((r, idx) => pushKv(r.label, r.value, idx));
    }
    if (sec.text) {
      mctx.font = '400 20px "Segoe UI", Arial, sans-serif';
      for (const ln of wrapCanvasLines(mctx, sec.text, contentW - 24)) {
        ops.push({ kind: 'line', text: ln });
      }
    }
    ops.push({ kind: 'spacer', h: 18 });
  }

  if (payload.bodyText) {
    ops.push({ kind: 'heading', text: 'DOCUMENT CONTENT' });
    mctx.font = '400 20px "Segoe UI", Arial, sans-serif';
    for (const ln of wrapCanvasLines(mctx, payload.bodyText, contentW - 24)) {
      ops.push({ kind: 'line', text: ln });
    }
  }

  const headerH = showLetterhead ? 292 : 148;
  const footerH = showSeal ? 245 : showFooter ? 148 : 64;
  let bodyH = 44;
  for (const op of ops) {
    if (op.kind === 'heading') bodyH += 52;
    else if (op.kind === 'kv') bodyH += op.rowH + 4;
    else if (op.kind === 'line') bodyH += 30;
    else bodyH += op.h;
  }

  const height = Math.min(14_000, Math.max(1754, headerH + bodyH + footerH));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Crisp White Corporate Paper
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle Top Emerald-to-Gold Accent Bar
  const topGrad = ctx.createLinearGradient(0, 0, width, 0);
  topGrad.addColorStop(0, brandTeal);
  topGrad.addColorStop(0.6, '#22A885');
  topGrad.addColorStop(1, brandGold);
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, width, 12);

  // Load embedded inline brand assets (always instant & zero-fail)
  const icon = (await loadImageSafe(BETTERWAY_ICON_DATA_URI)) ?? (await loadImageSafe(BETTERWAY_ICON_ASSET_PATH));
  const logo = (await loadImageSafe(BETTERWAY_LOGO_DATA_URI)) ?? (await loadImageSafe(BETTERWAY_LOGO_ASSET_PATH));

  const refCode = b.referenceCode || `BW-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
  const dubaiDate = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric' });
  const dubaiTimestamp = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dubai' });

  // Corporate Letterhead Band
  if (showLetterhead) {
    ctx.fillStyle = '#F5FBF8';
    ctx.fillRect(0, 12, width, 138);
    if (logo) {
      const targetH = 68;
      const targetW = (logo.width / Math.max(1, logo.height)) * targetH;
      ctx.drawImage(logo, padX, 46, targetW, targetH);
    } else {
      ctx.fillStyle = '#0F3D30';
      ctx.font = '800 32px "Segoe UI", Arial, sans-serif';
      ctx.fillText('BETTERWAY MORTGAGES LLC', padX, 90);
    }
    ctx.fillStyle = '#0F3D30';
    ctx.textAlign = 'right';
    ctx.font = '800 18px "Segoe UI", Arial, sans-serif';
    ctx.fillText('BETTERWAY MORTGAGES LLC', width - padX, 58);
    ctx.fillStyle = '#4C615A';
    ctx.font = '400 15px "Segoe UI", Arial, sans-serif';
    // Hidden lines are skipped and the remaining ones move up.
    const headerLines = [
      b.showHeaderAddress !== false ? b.companyAddress || 'Al Nasr Plaza, Oud Metha · Dubai, UAE' : '',
      b.showHeaderContact !== false ? b.companyContact || 'advisory@betterwaymortgages.com · betterwaymortgages.ae' : '',
      b.showHeaderLicence !== false ? `${b.detLicence || 'DET Licence #1193921 · DUL CC5804'}${b.trn ? ` · TRN ${b.trn}` : ''}` : '',
    ].filter(Boolean);
    headerLines.forEach((line, idx) => ctx.fillText(line, width - padX, 80 + idx * 18));
    ctx.fillStyle = brandTeal;
    ctx.font = '700 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`Ref: ${refCode} · ${dubaiDate} (GST)`, width - padX, 132);
    ctx.textAlign = 'left';

    ctx.fillStyle = brandTeal;
    ctx.fillRect(0, 150, width, 4);
  }

  // Title Band
  const titleY = showLetterhead ? 192 : 60;
  ctx.fillStyle = brandTeal;
  ctx.font = '800 15px "Segoe UI", Arial, sans-serif';
  ctx.fillText((payload.badge || 'BETTERWAY MORTGAGES LLC · CORPORATE DOCUMENT').toUpperCase(), padX, titleY);

  ctx.fillStyle = '#0E2E24';
  ctx.font = '800 32px "Segoe UI", Arial, sans-serif';
  const titleLines = wrapCanvasLines(ctx, payload.title, contentW);
  ctx.fillText(titleLines[0] || payload.title, padX, titleY + 40);
  if (payload.subtitle) {
    ctx.fillStyle = '#4C615A';
    ctx.font = '400 18px "Segoe UI", Arial, sans-serif';
    const subLines = wrapCanvasLines(ctx, payload.subtitle, contentW);
    ctx.fillText(subLines[0] || payload.subtitle, padX, titleY + 72);
  }

  // Content Body (using semi-transparent row fills so watermark always shines cleanly)
  let y = headerH + 34;
  for (const op of ops) {
    if (op.kind === 'heading') {
      ctx.fillStyle = brandTeal;
      ctx.font = '800 19px "Segoe UI", Arial, sans-serif';
      ctx.fillText(op.text, padX, y);
      ctx.fillStyle = brandGold;
      ctx.fillRect(padX, y + 10, contentW, 2.5);
      y += 48;
    } else if (op.kind === 'kv') {
      ctx.fillStyle = op.alt ? 'rgba(242, 250, 246, 0.78)' : 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(padX, y - 24, contentW, op.rowH);
      ctx.strokeStyle = '#E1ECE8';
      ctx.lineWidth = 1;
      ctx.strokeRect(padX, y - 24, contentW, op.rowH);

      ctx.fillStyle = '#163B30';
      ctx.font = '700 17px "Segoe UI", Arial, sans-serif';
      op.labelLines.forEach((ln, idx) => ctx.fillText(ln, padX + 14, y + idx * 24));

      ctx.fillStyle = '#12221D';
      ctx.font = '600 17px "Segoe UI", Arial, sans-serif';
      op.valueLines.forEach((ln, idx) => ctx.fillText(ln, padX + kvLabelW + 24, y + idx * 24));

      y += op.rowH + 4;
    } else if (op.kind === 'line') {
      ctx.fillStyle = '#12221D';
      ctx.font = '400 20px "Segoe UI", Arial, sans-serif';
      if (op.text) ctx.fillText(op.text, padX + 8, y);
      y += 30;
    } else {
      y += op.h;
    }
  }

  // Corporate Seal
  if (showSeal) {
    const sealY = height - (showFooter ? 218 : 124);
    ctx.strokeStyle = brandGold;
    ctx.lineWidth = 2.5;
    ctx.fillStyle = '#FCFAF2';
    ctx.fillRect(padX, sealY, 590, 90);
    ctx.strokeRect(padX, sealY, 590, 90);
    if (icon) ctx.drawImage(icon, padX + 16, sealY + 18, 54, 54);
    ctx.fillStyle = brandTeal;
    ctx.font = '800 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText('BETTERWAY MORTGAGES LLC · OFFICIAL CORPORATE SEAL', padX + 84, sealY + 34);
    ctx.fillStyle = '#12221D';
    ctx.font = '700 19px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`Authorised & Signed by ${payload.sealedBy}`, padX + 84, sealY + 62);
    ctx.fillStyle = '#5A6B65';
    ctx.font = '400 13px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`Ref: ${refCode} · ${dubaiDate} (GST)`, padX + 84, sealY + 82);
  }

  // Corporate Footer
  if (showFooter) {
    ctx.fillStyle = '#EEF7F3';
    ctx.fillRect(0, height - 104, width, 104);
    ctx.fillStyle = brandTeal;
    ctx.fillRect(0, height - 104, width, 3.5);
    if (icon) ctx.drawImage(icon, padX, height - 72, 40, 40);
    ctx.fillStyle = '#0F3D30';
    ctx.font = '700 15px "Segoe UI", Arial, sans-serif';
    ctx.fillText(
      (b.footerNote || 'Betterway Mortgages LLC · UAE Mortgage Advisory · AED 0 Client Broker Fee · CBUAE & PDPL Compliant').slice(0, 114),
      padX + 52,
      height - 58,
    );
    ctx.fillStyle = '#4C615A';
    ctx.font = '400 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(
      `Generated ${dubaiTimestamp} GST · Ref ${refCode} · ${b.companyAddress || 'Al Nasr Plaza, Oud Metha, Dubai, UAE'}`,
      padX + 52,
      height - 32,
    );
  }

  // Corporate Watermark Layer (rendered cleanly on top with crisp low-alpha so table fills NEVER hide it!)
  if (showWatermark) {
    const wmLabel = (b.watermarkText || 'BETTERWAY MORTGAGES LLC').toUpperCase();
    const usableStart = headerH + 60;
    const usableEnd = height - footerH - 40;
    const span = Math.max(400, usableEnd - usableStart);
    const repeatCount = Math.max(1, Math.round(span / 1200));

    for (let i = 0; i < repeatCount; i++) {
      const cy = usableStart + ((i + 0.5) * span) / repeatCount;
      ctx.save();
      if (icon) {
        ctx.globalAlpha = 0.075;
        const wmSize = 420;
        ctx.drawImage(icon, (width - wmSize) / 2, cy - wmSize / 2, wmSize, wmSize);
      }
      ctx.translate(width / 2, cy + 210);
      ctx.rotate((-16 * Math.PI) / 180);
      ctx.globalAlpha = 0.085;
      ctx.fillStyle = brandTeal;
      ctx.textAlign = 'center';
      ctx.font = '800 34px "Segoe UI", Arial, sans-serif';
      ctx.fillText(wmLabel, 0, 0);
      ctx.restore();
    }
  }

  const ext = format === 'image/png' ? 'png' : 'jpeg';
  canvas.toBlob(
    (blob) => {
      if (!blob) return;
      const cleanName = payload.filename.replace(/\.(docx?|html|pdf|jpe?g|png)$/i, '');
      triggerDownload(blob, `${cleanName}.${ext}`);
    },
    format,
    format === 'image/jpeg' ? 0.95 : undefined,
  );
}

/** Renders a crisp high-resolution A4-proportioned JPEG (.jpeg) with official Betterway corporate letterhead, watermark & footer. */
export async function downloadJpegDocument(rawPayload: ExportDocumentPayload) {
  if (!rawPayload.branding?.bypassPreview && previewListener) {
    openDocumentPreviewStudio(rawPayload, 'jpeg');
    return;
  }
  await renderBrandedImage(rawPayload, 'image/jpeg');
}

/** Renders a crisp lossless high-resolution A4-proportioned PNG (.png) with official Betterway corporate letterhead, watermark & footer. */
export async function downloadPngDocument(rawPayload: ExportDocumentPayload) {
  if (!rawPayload.branding?.bypassPreview && previewListener) {
    openDocumentPreviewStudio(rawPayload, 'png');
    return;
  }
  await renderBrandedImage(rawPayload, 'image/png');
}

/** Downloads clean UTF-8 CSV for Excel/Accounting export with corporate metadata header & DDE/formula neutralization. */
export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const raw = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const headerBanner = [
    ['BETTERWAY MORTGAGES LLC — CORPORATE EXPORT', `Generated ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dubai' })} GST`].map(esc).join(','),
    ['Al Nasr Plaza, Oud Metha, Dubai, UAE · betterwaymortgages.ae · CBUAE & PDPL Compliant'].map(esc).join(','),
    '',
  ];
  const csv = [...headerBanner, headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  const cleanName = filename.replace(/\.csv$/i, '');
  triggerDownload(blob, `${cleanName}.csv`);
}
