'use client';

import { DEFAULT_BROCHURE_THEME, normalizeBrochureTheme, type BrochureThemeConfig } from './domain';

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
  /** Company letterhead details; defaults to DEFAULT_LETTERHEAD (or the Owner's saved company letterhead). */
  letterhead?: Partial<LetterheadInfo>;
  /** What to print around the content; everything is on by default. */
  options?: Partial<DocumentOptions>;
  /** Reference shown under the title (e.g. proposal or case number). */
  reference?: string;
}

export interface LetterheadInfo {
  company: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  web: string;
  licence: string;
}

export interface DocumentOptions {
  letterhead: boolean;
  watermark: boolean;
  footer: boolean;
  confidential: boolean;
}

export const DEFAULT_LETTERHEAD: LetterheadInfo = {
  company: 'Betterway Mortgages LLC',
  tagline: 'Mortgage Advisory · Dubai, United Arab Emirates',
  address: 'Al Nasr Plaza, Plot 319-310, Oud Metha Road, Dubai, UAE',
  phone: '+971 55 155 4680',
  email: '',
  web: 'betterwaymortgages.com',
  licence: 'DET licence 1193921',
};

export const DEFAULT_DOCUMENT_OPTIONS: DocumentOptions = { letterhead: true, watermark: true, footer: true, confidential: true };

/** Company letterhead saved by the Owner (loaded once by the document review panel). */
let companyLetterhead: Partial<LetterheadInfo> = {};
export function setCompanyLetterhead(info: Partial<LetterheadInfo> | null | undefined) {
  companyLetterhead = info ?? {};
}

export function resolveLetterhead(payload: Pick<ExportDocumentPayload, 'letterhead'>): LetterheadInfo {
  return { ...DEFAULT_LETTERHEAD, ...companyLetterhead, ...(payload.letterhead ?? {}) };
}

const BRAND_GREEN = '#0d3520';
const BRAND_GOLD = '#b0842c';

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

function contactLine(lh: LetterheadInfo): string {
  return [lh.phone && `Tel ${lh.phone}`, lh.email, lh.web].filter(Boolean).join('  ·  ');
}

/**
 * Corporate A4 document (Word / print-to-PDF): Betterway letterhead, watermark, numbered content and footer.
 * One builder for every exported document in the OS.
 */
export function buildBrandedDocumentHtml(payload: ExportDocumentPayload): string {
  const norm = normalizeBrochureTheme(payload.theme);
  const accent = safeHex(norm.primaryHex, DEFAULT_BROCHURE_THEME.primaryHex);
  const gold = safeHex(norm.accentHex, BRAND_GOLD);
  const opt = { ...DEFAULT_DOCUMENT_OPTIONS, ...(payload.options ?? {}) };
  const lh = resolveLetterhead(payload);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const logoSrc = `${origin}/brand/logo-horizontal-light.png`;
  const markSrc = `${origin}/brand/icon-mark.png`;
  const generated = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'long', year: 'numeric' });

  const kvTable = (rows: Array<{ label: string; value: string }>) =>
    `<table style="width:100%;border-collapse:collapse;font-size:11.5pt;margin:6px 0 4px;">${rows
      .map(
        (r) => `<tr>
          <td style="padding:6px 10px;border-bottom:1px solid #e3e7e4;color:#4a544e;width:36%;vertical-align:top;">${escHtml(r.label)}</td>
          <td style="padding:6px 10px;border-bottom:1px solid #e3e7e4;color:#131a15;font-weight:600;vertical-align:top;">${escHtml(r.value)}</td>
        </tr>`,
      )
      .join('')}</table>`;

  const metaHtml = payload.metaPairs?.length ? kvTable(payload.metaPairs) : '';

  const sectionsHtml = (payload.sections ?? [])
    .map(
      (sec, i) => `<div style="margin:20px 0 0;page-break-inside:avoid;">
        <h3 style="margin:0 0 6px;font-size:12pt;color:${accent};letter-spacing:0.02em;">
          <span style="display:inline-block;min-width:22px;color:${gold};">${String(i + 1).padStart(2, '0')}</span> ${escHtml(sec.heading)}
        </h3>
        <div style="height:2px;background:${gold};width:48px;margin:0 0 8px;"></div>
        ${sec.text ? `<p style="white-space:pre-wrap;font-size:11.5pt;line-height:1.6;color:#1f2722;margin:6px 0;">${escHtml(sec.text)}</p>` : ''}
        ${sec.rows?.length ? kvTable(sec.rows) : ''}
      </div>`,
    )
    .join('');

  const bodyHtml = payload.bodyText
    ? `<div style="margin:18px 0 0;white-space:pre-wrap;font-size:11.5pt;line-height:1.7;color:#131a15;">${escHtml(payload.bodyText)}</div>`
    : '';

  const sealHtml = payload.sealedBy
    ? `<table style="margin-top:34px;width:100%;border-collapse:collapse;font-size:10pt;color:#4a544e;"><tr>
        <td style="width:50%;padding-top:30px;border-top:1px solid #131a15;">Authorised signatory &amp; company stamp<br/><b style="color:#131a15;">${escHtml(payload.sealedBy)}</b> · ${escHtml(lh.company)}</td>
        <td style="width:8%;"></td>
        <td style="padding-top:30px;border-top:1px solid #131a15;">Client acknowledgement (name, signature, date)</td>
      </tr></table>`
    : '';

  const letterheadHtml = opt.letterhead
    ? `<table style="width:100%;border-collapse:collapse;"><tr>
        <td style="vertical-align:middle;"><img src="${logoSrc}" alt="${escHtml(lh.company)}" style="height:54px;" height="54" /></td>
        <td style="vertical-align:middle;text-align:right;font-size:9pt;line-height:1.5;color:#4a544e;">
          <b style="font-size:10.5pt;color:${BRAND_GREEN};">${escHtml(lh.company)}</b><br/>
          ${lh.tagline ? `${escHtml(lh.tagline)}<br/>` : ''}
          ${lh.address ? `${escHtml(lh.address)}<br/>` : ''}
          ${contactLine(lh) ? `${escHtml(contactLine(lh))}<br/>` : ''}
          ${lh.licence ? escHtml(lh.licence) : ''}
        </td>
      </tr></table>
      <div style="height:3px;background:${BRAND_GREEN};margin-top:12px;"></div>
      <div style="height:1px;background:${gold};margin-top:2px;"></div>`
    : '';

  const footerHtml = opt.footer
    ? `<div style="margin-top:36px;border-top:1px solid ${gold};padding-top:8px;font-size:8.5pt;color:#646d67;line-height:1.5;">
        <table style="width:100%;border-collapse:collapse;"><tr>
          <td>${escHtml(lh.company)} · ${escHtml(lh.address)}${lh.web ? ` · ${escHtml(lh.web)}` : ''}</td>
          <td style="text-align:right;white-space:nowrap;">${escHtml(generated)}</td>
        </tr></table>
        ${
          opt.confidential
            ? `<div style="margin-top:3px;">Confidential. Prepared for the named client only. Indicative figures are subject to bank approval, valuation and Central Bank of the UAE (CBUAE) lending rules.</div>`
            : ''
        }
      </div>`
    : '';

  const watermarkHtml = opt.watermark
    ? `<div style="position:fixed;top:50%;left:50%;width:420px;height:420px;margin:-210px 0 0 -210px;opacity:0.06;z-index:0;pointer-events:none;">
        <img src="${markSrc}" alt="" style="width:420px;height:420px;" />
      </div>`
    : '';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="en">
<head>
<meta charset="utf-8" />
<title>${escHtml(payload.title)}</title>
<style>
  @page { size: A4; margin: 16mm 16mm 18mm; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; margin: 0; background: #ffffff; color: #131a15; }
  .page { position: relative; max-width: 780px; margin: 0 auto; padding: 28px 30px; }
  .content { position: relative; z-index: 1; }
  @media print { .page { padding: 0; max-width: none; } }
</style>
</head>
<body>
  ${watermarkHtml}
  <div class="page">
    <div class="content">
      ${letterheadHtml}
      <div style="margin-top:22px;">
        ${payload.badge ? `<div style="font-size:8.5pt;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${gold};">${escHtml(payload.badge)}</div>` : ''}
        <h1 style="margin:4px 0 0;font-size:19pt;line-height:1.2;color:${BRAND_GREEN};">${escHtml(payload.title)}</h1>
        ${payload.subtitle ? `<p style="margin:4px 0 0;font-size:11pt;color:#4a544e;">${escHtml(payload.subtitle)}</p>` : ''}
        <p style="margin:6px 0 0;font-size:9.5pt;color:#646d67;">Date: ${escHtml(generated)}${payload.reference ? ` · Ref: ${escHtml(payload.reference)}` : ''}</p>
      </div>
      ${metaHtml}
      ${sectionsHtml}
      ${bodyHtml}
      ${sealHtml}
      ${footerHtml}
    </div>
  </div>
</body>
</html>`;
}

/* ---------------------------------------------------------------- review before export */

export type ExportKind = 'word' | 'print' | 'jpeg';
export const REVIEW_EVENT = 'bw:review-document';
let reviewerMounted = false;
/** The OS mounts a review panel; while it is mounted every export opens it first. */
export function setDocumentReviewerMounted(mounted: boolean) {
  reviewerMounted = mounted;
}

function routeExport(payload: ExportDocumentPayload, kind: ExportKind) {
  if (reviewerMounted && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REVIEW_EVENT, { detail: { payload, kind } }));
    return;
  }
  void exportDocumentNow(payload, kind);
}

/** Final export, after review. */
export async function exportDocumentNow(payload: ExportDocumentPayload, kind: ExportKind) {
  if (kind === 'word') writeWord(payload);
  else if (kind === 'print') printNow(payload);
  else await writeJpeg(payload);
}

/** Opens the review panel, then downloads an editable Microsoft Word (.doc) document on the Betterway letterhead. */
export function downloadWordDocument(payload: ExportDocumentPayload) {
  routeExport(payload, 'word');
}

/** Opens the review panel, then prints / saves as PDF. */
export function printBrandedDocument(payload: ExportDocumentPayload) {
  routeExport(payload, 'print');
}

/** Opens the review panel, then downloads a JPEG page. */
export async function downloadJpegDocument(payload: ExportDocumentPayload) {
  routeExport(payload, 'jpeg');
}

function writeWord(payload: ExportDocumentPayload) {
  const html = buildBrandedDocumentHtml(payload);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const cleanName = payload.filename.replace(/\.(docx?|html|pdf|jpe?g)$/i, '');
  triggerDownload(blob, `${cleanName}.doc`);
}

/** Printable view for Save-as-PDF / Print via an isolated hidden iframe (no window.opener / document.write). */
function printNow(payload: ExportDocumentPayload) {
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

/** A4-proportioned JPEG page on the Betterway letterhead, drawn in the browser. */
async function writeJpeg(payload: ExportDocumentPayload) {
  const theme = normalizeBrochureTheme(payload.theme);
  const width = 1240;
  const padX = 72;
  const contentW = width - padX * 2;

  // Measure lines first to compute exact dynamic height (never clips multi-page contracts or dossiers)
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

  const headerH = 300;
  const footerH = payload.sealedBy ? 250 : 140;
  let bodyH = 40;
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

  const opt = { ...DEFAULT_DOCUMENT_OPTIONS, ...(payload.options ?? {}) };
  const lh = resolveLetterhead(payload);
  const gold = safeHex(theme.accentHex, BRAND_GOLD);
  const accent = safeHex(theme.primaryHex, BRAND_GREEN);

  // White A4 page
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Watermark: the Betterway mark, very faint, centred
  if (opt.watermark) {
    const mark = await loadImageSafe('/brand/icon-mark.png');
    if (mark) {
      ctx.save();
      ctx.globalAlpha = 0.06;
      const size = 760;
      ctx.drawImage(mark, (width - size) / 2, (height - size) / 2, size, size);
      ctx.restore();
    }
  }

  // Letterhead: logo left, company details right, green + gold rules
  if (opt.letterhead) {
    const logo = await loadImageSafe('/brand/logo-horizontal-light.png');
    if (logo) {
      const targetH = 92;
      ctx.drawImage(logo, padX, 52, (logo.width / Math.max(1, logo.height)) * targetH, targetH);
    } else {
      ctx.fillStyle = BRAND_GREEN;
      ctx.font = '800 34px "Segoe UI", Arial, sans-serif';
      ctx.fillText(lh.company, padX, 110);
    }
    ctx.textAlign = 'right';
    const rx = width - padX;
    ctx.fillStyle = BRAND_GREEN;
    ctx.font = '700 21px "Segoe UI", Arial, sans-serif';
    ctx.fillText(lh.company, rx, 70);
    ctx.fillStyle = '#4A544E';
    ctx.font = '400 17px "Segoe UI", Arial, sans-serif';
    [lh.tagline, lh.address, contactLine(lh), lh.licence].filter(Boolean).forEach((t, i) => ctx.fillText(t.slice(0, 80), rx, 98 + i * 24));
    ctx.textAlign = 'left';
    ctx.fillStyle = BRAND_GREEN;
    ctx.fillRect(padX, 182, contentW, 5);
    ctx.fillStyle = gold;
    ctx.fillRect(padX, 190, contentW, 2);
  }

  // Badge + title + subtitle + date
  ctx.fillStyle = gold;
  ctx.font = '700 17px "Segoe UI", Arial, sans-serif';
  if (payload.badge) ctx.fillText(payload.badge.toUpperCase().slice(0, 80), padX, 226);
  ctx.fillStyle = BRAND_GREEN;
  ctx.font = '800 34px "Segoe UI", Arial, sans-serif';
  const titleLines = wrapCanvasLines(ctx, payload.title, contentW);
  ctx.fillText(titleLines[0] || payload.title, padX, 262);
  ctx.fillStyle = '#4A544E';
  ctx.font = '400 19px "Segoe UI", Arial, sans-serif';
  const dateLine = `Date: ${new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'long', year: 'numeric' })}${payload.reference ? ` · Ref: ${payload.reference}` : ''}`;
  ctx.fillText(payload.subtitle ? `${payload.subtitle.slice(0, 70)} · ${dateLine}` : dateLine, padX, 290);

  // Draw Body Operations
  const textInk = '#131A15';
  const mutedInk = '#4A544E';
  const rowBg = '#F5F6F5';

  let y = headerH + 54;
  for (const op of ops) {
    if (op.kind === 'heading') {
      ctx.fillStyle = accent;
      ctx.font = '800 22px "Segoe UI", Arial, sans-serif';
      ctx.fillText(op.text, padX, y);
      ctx.fillStyle = gold;
      ctx.fillRect(padX, y + 10, 64, 3);
      y += 46;
    } else if (op.kind === 'kv') {
      ctx.fillStyle = rowBg;
      ctx.fillRect(padX, y - 26, contentW, 38);
      ctx.fillStyle = mutedInk;
      ctx.font = '700 19px "Segoe UI", Arial, sans-serif';
      ctx.fillText(op.label.slice(0, 34), padX + 14, y);
      ctx.fillStyle = textInk;
      ctx.font = '600 19px "Segoe UI", Arial, sans-serif';
      ctx.fillText(String(op.value || '—').slice(0, 62), padX + 370, y);
      y += 44;
    } else if (op.kind === 'line') {
      ctx.fillStyle = textInk;
      ctx.font = '400 22px "Segoe UI", Arial, sans-serif';
      if (op.text) ctx.fillText(op.text, padX + 8, y);
      y += 32;
    } else {
      y += op.h;
    }
  }

  // Signature block
  if (payload.sealedBy) {
    const sy = height - (opt.footer ? 230 : 140);
    ctx.fillStyle = '#131A15';
    ctx.fillRect(padX, sy, 480, 2);
    ctx.fillRect(width - padX - 480, sy, 480, 2);
    ctx.fillStyle = mutedInk;
    ctx.font = '400 17px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`Authorised signatory: ${payload.sealedBy}`, padX, sy + 28);
    ctx.fillText('Client acknowledgement (name, signature, date)', width - padX - 480, sy + 28);
  }

  // Footer
  if (opt.footer) {
    ctx.fillStyle = gold;
    ctx.fillRect(padX, height - 118, contentW, 2);
    ctx.fillStyle = '#646D67';
    ctx.font = '400 16px "Segoe UI", Arial, sans-serif';
    ctx.fillText(`${lh.company} · ${lh.address}${lh.web ? ` · ${lh.web}` : ''}`.slice(0, 120), padX, height - 88);
    if (opt.confidential) {
      ctx.fillText('Confidential. Prepared for the named client only. Figures are indicative, subject to bank approval, valuation and CBUAE rules.', padX, height - 62);
    }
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
