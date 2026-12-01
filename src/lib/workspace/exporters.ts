'use client';

import { DEFAULT_BROCHURE_THEME, normalizeBrochureTheme, type BrochureThemeConfig } from './domain';

export interface DocumentBrandingOptions {
  showLetterhead?: boolean;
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
  companyAddress?: string;
  companyContact?: string;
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

export type DocumentExportFormat = 'pdf' | 'word' | 'jpeg' | 'preview';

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
  { pattern: /\bSharjah\s+Islamic\s+Bank\b/gi, defaultAlias: 'UAE Islamic Partner Bank' },
  { pattern: /\bNational\s+Bank\s+of\s+Fujairah\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bRAK\s*Bank\b/gi, defaultAlias: 'UAE Partner Bank' },
  { pattern: /\bAjman\s+Bank\b/gi, defaultAlias: 'UAE Islamic Partner Bank' },
  { pattern: /\bWio\s+Bank\b/gi, defaultAlias: 'UAE Digital Partner Bank' },
  { pattern: /\b(ENBD|ADIB|ADCB|FAB|DIB|CBD|EIB|SIB|SCB|NBF)\b/g, defaultAlias: 'Partner Bank' },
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

/** Applies view/hide filters and optional bank-name masking to a payload before HTML/Word/JPEG rendering. */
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
 * new horizontal logo, icon watermark, structured metadata, and statutory UAE footer.
 */
export function buildBrandedDocumentHtml(rawPayload: ExportDocumentPayload): string {
  const payload = resolveDocumentPayload(rawPayload);
  const b = payload.branding ?? {};
  const showLetterhead = b.showLetterhead !== false;
  const showWatermark = b.showWatermark !== false;
  const showFooter = b.showFooter !== false;
  const showSeal = b.showSeal !== false && Boolean(payload.sealedBy);

  const norm = normalizeBrochureTheme(payload.theme);
  const theme: BrochureThemeConfig = {
    ...norm,
    primaryHex: safeHex(norm.primaryHex, '#146B53'),
    accentHex: safeHex(norm.accentHex, '#C69F42'),
    surfaceHex: safeHex(norm.surfaceHex, '#F4FAF7'),
    inkHex: safeHex(norm.inkHex, '#12221D'),
  };
  const brandTeal = '#167D62';
  const brandTealLight = '#E9F5F1';
  const brandGold = '#C69F42';

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const logoSrc = `${origin}/brand/betterway-logo-horizontal-light-transparent.svg`;
  const iconSrc = `${origin}/brand/betterway-icon.svg`;

  const refCode = b.referenceCode || `BW-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
  const dubaiDate = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric' });
  const dubaiTimestamp = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dubai' });
  const address = b.companyAddress || 'Al Nasr Plaza, Oud Metha · Dubai, United Arab Emirates';
  const contact = b.companyContact || 'advisory@betterwaymortgages.com · betterwaymortgages.com · +971 4 000 0000';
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
                <td style="padding:8px 12px;border:1px solid #dce9e4;color:#12221d;background:#ffffff;">${escHtml(m.value)}</td>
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
                      <td style="padding:7px 11px;border:1px solid #e1ece8;background:${idx % 2 === 0 ? '#f6fbf9' : '#ffffff'};font-weight:700;width:36%;color:#163b30;">${escHtml(r.label)}</td>
                      <td style="padding:7px 11px;border:1px solid #e1ece8;background:#ffffff;color:#12221d;">${escHtml(r.value)}</td>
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
    ? `<div style="margin:18px 0;padding:18px 20px;border:1px solid #dce9e4;border-radius:10px;background:rgba(255,255,255,0.92);white-space:pre-wrap;font-size:12.5px;line-height:1.72;color:#12221d;">${escHtml(payload.bodyText)}</div>`
    : '';

  const sealHtml = showSeal
    ? `<div style="margin-top:26px;padding:14px 18px;border:1.5px solid ${brandGold};background:#fcfaf2;border-radius:12px;display:inline-flex;align-items:center;gap:14px;page-break-inside:avoid;">
        <img src="${iconSrc}" alt="" style="width:38px;height:38px;object-fit:contain;" />
        <div>
          <div style="font-size:9.5px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:${brandTeal};">BETTERWAY MORTGAGES LLC — OFFICIAL CORPORATE SEAL</div>
          <div style="font-size:12.5px;font-weight:700;color:#12221d;margin-top:3px;">Authorised &amp; Signed by ${escHtml(payload.sealedBy || '')}</div>
          <div style="font-size:10px;color:#5a6b65;margin-top:1px;">Ref: ${escHtml(refCode)} · ${escHtml(dubaiDate)} (GST)</div>
        </div>
      </div>`
    : '';

  const letterheadHtml = showLetterhead
    ? `<header style="padding:24px 32px 18px 32px;border-bottom:3px solid ${brandTeal};background:linear-gradient(180deg,#ffffff 0%,#f5fbf8 100%);position:relative;">
        <div style="position:absolute;top:0;left:0;right:0;height:6px;background:linear-gradient(90deg,${brandTeal} 0%,#22a885 55%,${brandGold} 100%);"></div>
        <table style="width:100%;border-collapse:collapse;">
          <tr>
            <td style="vertical-align:middle;width:58%;">
              <img src="${logoSrc}" alt="Betterway Mortgages LLC" style="height:46px;width:auto;display:block;" />
            </td>
            <td style="vertical-align:middle;text-align:right;font-size:10.5px;line-height:1.5;color:#445952;">
              <div style="font-weight:800;color:#0f3d30;font-size:11.5px;letter-spacing:0.04em;">BETTERWAY MORTGAGES LLC</div>
              <div>${escHtml(address)}</div>
              <div>${escHtml(contact)}</div>
            </td>
          </tr>
        </table>
      </header>`
    : '';

  const titleBandHtml = `<div style="padding:20px 32px 14px 32px;border-bottom:1px solid #e1ece8;background:rgba(244,250,247,0.65);">
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="vertical-align:top;">
            ${payload.badge ? `<div style="display:inline-block;padding:3px 10px;border-radius:999px;background:${brandTealLight};border:1px solid #bfe0d4;font-size:9.5px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:${brandTeal};margin-bottom:6px;">${escHtml(payload.badge)}</div>` : ''}
            <h1 style="margin:0;font-size:21px;line-height:1.22;color:#0e2e24;font-weight:800;letter-spacing:-0.02em;">${escHtml(payload.title)}</h1>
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
        <img src="${iconSrc}" alt="" style="width:310px;height:310px;opacity:0.055;display:block;margin:0 auto;" />
        <div style="margin-top:8px;font-size:18px;font-weight:800;letter-spacing:0.28em;text-transform:uppercase;color:${brandTeal};opacity:0.075;">${escHtml(b.watermarkText || 'BETTERWAY MORTGAGES LLC')}</div>
      </div>`
    : '';

  const footerHtml = showFooter
    ? `<footer style="margin-top:28px;padding:14px 32px 18px 32px;border-top:2px solid ${brandTeal};background:linear-gradient(180deg,#f7fbf9 0%,#eef7f3 100%);font-size:10px;color:#4c615a;">
        <table style="width:100%;border-collapse:collapse;">
          <tr>
            <td style="vertical-align:middle;width:30px;">
              <img src="${iconSrc}" alt="" style="width:22px;height:22px;display:block;" />
            </td>
            <td style="vertical-align:middle;padding-left:8px;line-height:1.45;">
              <div style="font-weight:700;color:#0f3d30;">${escHtml(footerNote)}</div>
              <div>Generated ${escHtml(dubaiTimestamp)} GST · Ref ${escHtml(refCode)} · ${escHtml(address)}</div>
            </td>
          </tr>
        </table>
      </footer>`
    : '';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="en">
<head>
<meta charset="utf-8" />
<title>${escHtml(payload.title)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Plus Jakarta Sans', 'Segoe UI', Calibri, Arial, sans-serif; margin: 0; padding: 20px; background: #edf5f2; color: #12221d; }
  .bw-doc-sheet { position: relative; max-width: 820px; margin: 0 auto; background: #ffffff; border: 1px solid #d5e6df; border-radius: 14px; overflow: hidden; box-shadow: 0 20px 50px -24px rgba(14, 46, 36, 0.22); }
  .bw-watermark { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; z-index: 0; text-align: center; }
  .bw-doc-content { position: relative; z-index: 1; }
  @media print {
    body { padding: 0; background: #ffffff; }
    .bw-doc-sheet { border: 0; border-radius: 0; box-shadow: none; max-width: 100%; }
    .bw-watermark { position: fixed; inset: 0; }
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
  const cleanName = payload.filename.replace(/\.(docx?|html|pdf|jpe?g)$/i, '');
  triggerDownload(blob, `${cleanName}.doc`);
}

/** Opens a crisp printable view for Save-as-PDF / Print via isolated hidden iframe. */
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
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => iframe.remove(), 2000);
    }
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

/** Renders a crisp high-resolution A4-proportioned JPEG (.jpg) with official Betterway corporate letterhead, icon watermark & footer. */
export async function downloadJpegDocument(rawPayload: ExportDocumentPayload) {
  if (!rawPayload.branding?.bypassPreview && previewListener) {
    openDocumentPreviewStudio(rawPayload, 'jpeg');
    return;
  }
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

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return;

  type DrawOp =
    | { kind: 'heading'; text: string }
    | { kind: 'kv'; label: string; value: string }
    | { kind: 'line'; text: string }
    | { kind: 'spacer'; h: number };

  const ops: DrawOp[] = [];
  if (payload.metaPairs?.length) {
    ops.push({ kind: 'heading', text: 'KEY SUMMARY & DETAILS' });
    for (const m of payload.metaPairs) {
      ops.push({ kind: 'kv', label: m.label, value: m.value });
    }
    ops.push({ kind: 'spacer', h: 18 });
  }

  for (const sec of payload.sections ?? []) {
    ops.push({ kind: 'heading', text: sec.heading.toUpperCase() });
    if (sec.rows?.length) {
      for (const r of sec.rows) ops.push({ kind: 'kv', label: r.label, value: r.value });
    }
    if (sec.text) {
      mctx.font = '400 22px "Segoe UI", Arial, sans-serif';
      for (const ln of wrapCanvasLines(mctx, sec.text, contentW - 24)) {
        ops.push({ kind: 'line', text: ln });
      }
    }
    ops.push({ kind: 'spacer', h: 18 });
  }

  if (payload.bodyText) {
    ops.push({ kind: 'heading', text: 'DOCUMENT CONTENT' });
    mctx.font = '400 22px "Segoe UI", Arial, sans-serif';
    for (const ln of wrapCanvasLines(mctx, payload.bodyText, contentW - 24)) {
      ops.push({ kind: 'line', text: ln });
    }
  }

  const headerH = showLetterhead ? 280 : 140;
  const footerH = showSeal ? 230 : showFooter ? 140 : 60;
  let bodyH = 44;
  for (const op of ops) {
    if (op.kind === 'heading') bodyH += 50;
    else if (op.kind === 'kv') bodyH += 44;
    else if (op.kind === 'line') bodyH += 32;
    else bodyH += op.h;
  }

  const height = Math.min(12_000, Math.max(1754, headerH + bodyH + footerH));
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

  // Centered Subtle Corporate Icon Watermark
  const icon = await loadImageSafe('/brand/betterway-icon.svg');
  if (showWatermark && icon) {
    ctx.save();
    ctx.globalAlpha = 0.055;
    const wmSize = 460;
    ctx.drawImage(icon, (width - wmSize) / 2, (height - wmSize) / 2, wmSize, wmSize);
    ctx.restore();
  }

  // Corporate Letterhead Band
  if (showLetterhead) {
    ctx.fillStyle = '#F5FBF8';
    ctx.fillRect(0, 12, width, 134);
    const logo = await loadImageSafe('/brand/betterway-logo-horizontal-light-transparent.svg');
    if (logo) {
      const targetH = 68;
      const targetW = (logo.width / Math.max(1, logo.height)) * targetH;
      ctx.drawImage(logo, padX, 44, targetW, targetH);
    } else {
      ctx.fillStyle = '#0F3D30';
      ctx.font = '800 32px "Segoe UI", Arial, sans-serif';
      ctx.fillText('BETTERWAY MORTGAGES LLC', padX, 88);
    }
    ctx.fillStyle = '#0F3D30';
    ctx.textAlign = 'right';
    ctx.font = '800 18px "Segoe UI", Arial, sans-serif';
    ctx.fillText('BETTERWAY MORTGAGES LLC', width - padX, 62);
    ctx.fillStyle = '#4C615A';
    ctx.font = '400 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText(b.companyAddress || 'Al Nasr Plaza, Oud Metha · Dubai, UAE', width - padX, 88);
    ctx.fillText(b.companyContact || 'advisory@betterwaymortgages.com · betterwaymortgages.com', width - padX, 112);
    ctx.textAlign = 'left';

    ctx.fillStyle = brandTeal;
    ctx.fillRect(0, 146, width, 4);
  }

  // Title Band
  const titleY = showLetterhead ? 186 : 58;
  ctx.fillStyle = brandTeal;
  ctx.font = '800 16px "Segoe UI", Arial, sans-serif';
  ctx.fillText((payload.badge || 'BETTERWAY MORTGAGES LLC · CORPORATE DOCUMENT').toUpperCase(), padX, titleY);

  ctx.fillStyle = '#0E2E24';
  ctx.font = '800 34px "Segoe UI", Arial, sans-serif';
  const titleLines = wrapCanvasLines(ctx, payload.title, contentW);
  ctx.fillText(titleLines[0] || payload.title, padX, titleY + 42);
  if (payload.subtitle) {
    ctx.fillStyle = '#4C615A';
    ctx.font = '400 19px "Segoe UI", Arial, sans-serif';
    ctx.fillText(payload.subtitle.slice(0, 95), padX, titleY + 74);
  }

  let y = headerH + 40;
  for (const op of ops) {
    if (op.kind === 'heading') {
      ctx.fillStyle = brandTeal;
      ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
      ctx.fillText(op.text, padX, y);
      ctx.fillStyle = brandGold;
      ctx.fillRect(padX, y + 10, contentW, 2);
      y += 46;
    } else if (op.kind === 'kv') {
      ctx.fillStyle = '#F5FBF8';
      ctx.fillRect(padX, y - 26, contentW, 38);
      ctx.fillStyle = '#163B30';
      ctx.font = '700 18px "Segoe UI", Arial, sans-serif';
      ctx.fillText(op.label.slice(0, 34), padX + 14, y);
      ctx.fillStyle = '#12221D';
      ctx.font = '600 18px "Segoe UI", Arial, sans-serif';
      ctx.fillText(String(op.value || '—').slice(0, 62), padX + 370, y);
      y += 44;
    } else if (op.kind === 'line') {
      ctx.fillStyle = '#12221D';
      ctx.font = '400 21px "Segoe UI", Arial, sans-serif';
      if (op.text) ctx.fillText(op.text, padX + 8, y);
      y += 32;
    } else {
      y += op.h;
    }
  }

  // Corporate Seal
  if (showSeal) {
    const sealY = height - (showFooter ? 210 : 120);
    ctx.strokeStyle = brandGold;
    ctx.lineWidth = 2.5;
    ctx.fillStyle = '#FCFAF2';
    ctx.fillRect(padX, sealY, 560, 86);
    ctx.strokeRect(padX, sealY, 560, 86);
    if (icon) ctx.drawImage(icon, padX + 16, sealY + 18, 50, 50);
    ctx.fillStyle = brandTeal;
    ctx.font = '800 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText('BETTERWAY MORTGAGES LLC · OFFICIAL CORPORATE SEAL', padX + 82, sealY + 34);
    ctx.fillStyle = '#12221D';
    ctx.font = '700 19px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`Authorised & Signed by ${payload.sealedBy}`, padX + 82, sealY + 64);
  }

  // Corporate Footer
  if (showFooter) {
    ctx.fillStyle = '#EEF7F3';
    ctx.fillRect(0, height - 96, width, 96);
    ctx.fillStyle = brandTeal;
    ctx.fillRect(0, height - 96, width, 3);
    if (icon) ctx.drawImage(icon, padX, height - 68, 36, 36);
    ctx.fillStyle = '#0F3D30';
    ctx.font = '700 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText(
      (b.footerNote || 'Betterway Mortgages LLC · UAE Mortgage Advisory · AED 0 Client Broker Fee · CBUAE & PDPL Compliant').slice(0, 108),
      padX + 48,
      height - 54,
    );
    ctx.fillStyle = '#4C615A';
    ctx.font = '400 14px "Segoe UI", Arial, sans-serif';
    ctx.fillText(
      `Generated ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dubai' })} GST · ${b.companyAddress || 'Al Nasr Plaza, Oud Metha, Dubai, UAE'}`,
      padX + 48,
      height - 30,
    );
  }

  canvas.toBlob(
    (blob) => {
      if (!blob) return;
      const cleanName = payload.filename.replace(/\.(docx?|html|pdf|jpe?g)$/i, '');
      triggerDownload(blob, `${cleanName}.jpeg`);
    },
    'image/jpeg',
    0.94,
  );
}

/** Downloads clean UTF-8 CSV for Excel/Accounting export with DDE/formula neutralization. */
export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => {
    const raw = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  const cleanName = filename.replace(/\.csv$/i, '');
  triggerDownload(blob, `${cleanName}.csv`);
}
