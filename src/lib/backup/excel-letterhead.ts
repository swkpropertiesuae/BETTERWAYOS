import fs from 'node:fs';
import path from 'node:path';
import type ExcelJS from 'exceljs';

export interface ExcelLetterheadOptions {
  title: string;
  subtitle?: string;
  referenceCode?: string;
  colCount: number;
  watermarkText?: string;
  footerNote?: string;
  confidentialTag?: string;
  landscape?: boolean;
  /** Hide the office address or the email/website from the header (both shown by default). */
  showHeaderAddress?: boolean;
  showHeaderContact?: boolean;
}

const BRAND_TEAL = 'FF167D62';
const BRAND_TEAL_DARK = 'FF0F3D30';
const BRAND_TEAL_SOFT = 'FFE9F5F1';
const BRAND_MINT_BG = 'FFF4FAF7';
const BRAND_GOLD = 'FFC69F42';
const BRAND_MUTED = 'FF4C615A';
const BRAND_WHITE = 'FFFFFFFF';

let cachedLogoBuffer: Buffer | null | undefined;

function getCorporateLogoPngBuffer(): Buffer | null {
  if (cachedLogoBuffer !== undefined) return cachedLogoBuffer;
  try {
    const p = path.join(process.cwd(), 'public', 'brand', 'logo-horizontal-light.png');
    cachedLogoBuffer = fs.existsSync(p) ? fs.readFileSync(p) : null;
  } catch {
    cachedLogoBuffer = null;
  }
  return cachedLogoBuffer;
}

function getDubaiDate(): string {
  return new Date().toLocaleDateString('en-GB', {
    timeZone: 'Asia/Dubai',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getDubaiTimestamp(): string {
  return new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dubai' });
}

function getDubaiYear(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()).slice(0, 4);
}

/**
 * Applies corporate Betterway Mortgages LLC print header, watermark banner text,
 * statutory UAE corporate footer, and A4 fit-to-width page setup to ANY worksheet
 * (safe even for row-count-sensitive schedule sheets).
 */
export function applyExcelPrintHeaderFooter(ws: ExcelJS.Worksheet, opts: ExcelLetterheadOptions): void {
  const ref = opts.referenceCode || `BW-${getDubaiYear()}`;
  const wm = opts.watermarkText || 'BETTERWAY MORTGAGES LLC — CONFIDENTIAL';
  const footerText =
    opts.footerNote ||
    'Betterway Mortgages LLC · Al Nasr Plaza, Oud Metha, Dubai, UAE · AED 0 Client Broker Fee · CBUAE & PDPL Compliant';

  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: opts.landscape === false ? 'portrait' : 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.75,
      bottom: 0.75,
      header: 0.3,
      footer: 0.3,
    },
  };

  ws.headerFooter = {
    differentFirst: false,
    oddHeader: `&L&"Calibri,Bold"&K167D62BETTERWAY MORTGAGES LLC&C&K8BA39A&8${wm}&R&K4C615A&8Ref: ${ref} · ${getDubaiDate()}`,
    oddFooter: `&L&K167D62&8${footerText}&R&K0F3D30&8Page &P of &N`,
  };
}

/**
 * Prepends the full visual Corporate Standard Betterway Letterhead Banner at the top of a worksheet:
 * - Row 1: Emerald/Gold top corporate accent bar
 * - Rows 2–4: Betterway official logo PNG embedded on left + corporate address, title, Ref & Date on right
 * - Row 5: Subtle gold divider / confidential watermark banner
 * Returns the next available data row index (always 6).
 */
export function applyExcelCorporateHeader(
  wb: ExcelJS.Workbook,
  ws: ExcelJS.Worksheet,
  opts: ExcelLetterheadOptions,
): number {
  const cols = Math.max(2, opts.colCount);
  const ref = opts.referenceCode || `BW-${getDubaiYear()}-${String(Date.now()).slice(-4)}`;
  const dateStr = getDubaiDate();

  // Row 1: Top emerald accent ribbon
  const r1 = ws.addRow(new Array(cols).fill(''));
  r1.height = 6;
  ws.mergeCells(1, 1, 1, cols);
  r1.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_TEAL } };

  // Row 2–4: Corporate Letterhead Block
  const r2 = ws.addRow(new Array(cols).fill(''));
  const r3 = ws.addRow(new Array(cols).fill(''));
  const r4 = ws.addRow(new Array(cols).fill(''));
  r2.height = 24;
  r3.height = 18;
  r4.height = 18;

  for (const r of [r2, r3, r4]) {
    for (let c = 1; c <= cols; c++) {
      r.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_MINT_BG } };
    }
  }

  // Embed official Betterway logo PNG in top-left (spanning cols 1..min(2, cols-1) across rows 2..4)
  const logoBuf = getCorporateLogoPngBuffer();
  const logoColEnd = cols >= 4 ? 2 : 1;
  if (logoBuf) {
    const imgId = wb.addImage({
      buffer: logoBuf as unknown as ExcelJS.Buffer,
      extension: 'png',
    });
    ws.addImage(imgId, {
      tl: { col: 0.15, row: 1.15 },
      ext: { width: 195, height: 52 },
    });
  } else {
    ws.mergeCells(2, 1, 4, logoColEnd);
    const lc = ws.getCell(2, 1);
    lc.value = 'BETTERWAY MORTGAGES LLC';
    lc.font = { name: 'Calibri', bold: true, size: 15, color: { argb: BRAND_TEAL_DARK } };
    lc.alignment = { vertical: 'middle', horizontal: 'left' };
  }

  const rightStart = Math.min(cols, logoColEnd + 1);
  if (rightStart <= cols) {
    if (cols > rightStart) {
      ws.mergeCells(2, rightStart, 2, cols);
      ws.mergeCells(3, rightStart, 3, cols);
      ws.mergeCells(4, rightStart, 4, cols);
    }
    const cTitle = ws.getCell(2, rightStart);
    cTitle.value = `BETTERWAY MORTGAGES LLC — ${opts.title.toUpperCase()}`;
    cTitle.font = { name: 'Calibri', bold: true, size: 13, color: { argb: BRAND_TEAL_DARK } };
    cTitle.alignment = { vertical: 'middle', horizontal: 'right', wrapText: true };

    const cAddr = ws.getCell(3, rightStart);
    cAddr.value = [
      opts.showHeaderAddress !== false ? 'Al Nasr Plaza, Oud Metha · Dubai, UAE' : '',
      opts.showHeaderContact !== false ? 'advisory@betterwaymortgages.com · betterwaymortgages.ae' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    cAddr.font = { name: 'Calibri', size: 9.5, color: { argb: BRAND_MUTED } };
    cAddr.alignment = { vertical: 'middle', horizontal: 'right' };

    const cMeta = ws.getCell(4, rightStart);
    cMeta.value = `${opts.subtitle ? `${opts.subtitle} · ` : ''}Ref: ${ref} · Date: ${dateStr} (GST)`;
    cMeta.font = { name: 'Calibri', bold: true, size: 9.5, color: { argb: BRAND_TEAL } };
    cMeta.alignment = { vertical: 'middle', horizontal: 'right' };
  }

  // Row 5: Gold divider + Watermark / Confidentiality ribbon
  const r5 = ws.addRow(new Array(cols).fill(''));
  r5.height = 18;
  ws.mergeCells(5, 1, 5, cols);
  const wmCell = r5.getCell(1);
  wmCell.value =
    opts.confidentialTag ||
    `OFFICIAL CORPORATE DOCUMENT · ${opts.watermarkText || 'BETTERWAY MORTGAGES LLC'} · AED 0 CLIENT BROKER FEE · CBUAE & PDPL COMPLIANT`;
  wmCell.font = { name: 'Calibri', italic: true, bold: true, size: 8.5, color: { argb: BRAND_TEAL } };
  wmCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_TEAL_SOFT } };
  wmCell.alignment = { vertical: 'middle', horizontal: 'center' };
  wmCell.border = {
    top: { style: 'medium', color: { argb: BRAND_TEAL } },
    bottom: { style: 'medium', color: { argb: BRAND_GOLD } },
  };

  applyExcelPrintHeaderFooter(ws, { ...opts, referenceCode: ref });
  return 6;
}

/**
 * Styles a table column header row with the official Betterway corporate emerald background
 * and warm gold accent bottom border.
 */
export function styleExcelCorporateTableHeader(row: ExcelJS.Row, colCount?: number): void {
  row.height = 24;
  const maxCol = colCount ?? row.cellCount;
  for (let c = 1; c <= maxCol; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Calibri', bold: true, size: 10.5, color: { argb: BRAND_WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_TEAL_DARK } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      bottom: { style: 'medium', color: { argb: BRAND_GOLD } },
      right: { style: 'thin', color: { argb: BRAND_TEAL } },
    };
  }
}

/**
 * Appends a styled Corporate Standard Betterway Footer block at the bottom of a worksheet.
 */
export function appendExcelCorporateFooter(ws: ExcelJS.Worksheet, opts: ExcelLetterheadOptions): void {
  const cols = Math.max(2, opts.colCount);
  ws.addRow([]); // visual spacer
  const f1 = ws.addRow(new Array(cols).fill(''));
  f1.height = 20;
  ws.mergeCells(f1.number, 1, f1.number, cols);
  const c1 = f1.getCell(1);
  c1.value =
    opts.footerNote ||
    'Betterway Mortgages LLC · UAE Mortgage Advisory · AED 0 Client Broker Fee · Figures are indicative & subject to final bank approval, CBUAE regulations & PDPL confidentiality.';
  c1.font = { name: 'Calibri', bold: true, size: 9, color: { argb: BRAND_TEAL_DARK } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_TEAL_SOFT } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  c1.border = { top: { style: 'medium', color: { argb: BRAND_TEAL } } };

  const f2 = ws.addRow(new Array(cols).fill(''));
  f2.height = 17;
  ws.mergeCells(f2.number, 1, f2.number, cols);
  const c2 = f2.getCell(1);
  c2.value = `Generated ${getDubaiTimestamp()} GST · Ref: ${opts.referenceCode || `BW-${getDubaiYear()}`} · Al Nasr Plaza, Oud Metha, Dubai, United Arab Emirates · betterwaymortgages.ae`;
  c2.font = { name: 'Calibri', italic: true, size: 8.5, color: { argb: BRAND_MUTED } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_MINT_BG } };
  c2.alignment = { vertical: 'middle', horizontal: 'left' };
  c2.border = { bottom: { style: 'medium', color: { argb: BRAND_GOLD } } };
}
