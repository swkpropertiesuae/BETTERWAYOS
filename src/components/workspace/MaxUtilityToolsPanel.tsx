'use client';

import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Upload,
} from '@/components/ui/icons';
import { StatusPill } from '@/components/os/UiKit';
import {
  AED_FX_RATES,
  aedAmountToWords,
  buildWhatsAppLink,
  calculateUaeMortgageTimeline,
  convertCurrency,
  generateSecureClientPassword,
  parseCsvToJson,
  validateEmiratesId,
  validateUaeIban,
} from '@/lib/utilities/uae-tools';

function downloadBytes(bytes: Uint8Array, filename: string, mime: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 8000);
}

/**
 * 100% Client-Side Private PDF & Image Workbench (pdf-lib + Canvas).
 * Zero files leave the staff browser — UAE PDPL compliant.
 */
export function PdfAndImageWorkbench({ onToast }: { onToast: (msg: string, kind?: 'ok' | 'err') => void }) {
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [pageRange, setPageRange] = useState('1-2');
  const [wmFile, setWmFile] = useState<File | null>(null);
  const [wmText, setWmText] = useState('FOR UAE MORTGAGE SUBMISSION ONLY · BETTERWAY MORTGAGES LLC');
  const [imgToPdfFiles, setImgToPdfFiles] = useState<File[]>([]);
  const [compressFile, setCompressFile] = useState<File | null>(null);
  const [compressQuality, setCompressQuality] = useState(0.75);
  const [compressMaxWidth, setCompressMaxWidth] = useState(1600);
  const [busy, setBusy] = useState('');

  const runMergePdfs = async () => {
    if (mergeFiles.length < 2) {
      onToast('Select at least 2 PDF files to merge.', 'err');
      return;
    }
    setBusy('merge');
    try {
      const { PDFDocument } = await import('pdf-lib');
      const merged = await PDFDocument.create();
      for (const f of mergeFiles) {
        const src = await PDFDocument.load(await f.arrayBuffer());
        const pages = await merged.copyPages(src, src.getPageIndices());
        pages.forEach((p) => merged.addPage(p));
      }
      const out = await merged.save();
      downloadBytes(out, `Betterway_Merged_Pack_${Date.now()}.pdf`, 'application/pdf');
      onToast(`Merged ${mergeFiles.length} PDFs privately in-browser!`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'PDF merge failed (check if any PDF is password-locked)', 'err');
    } finally {
      setBusy('');
    }
  };

  const runSplitPdf = async () => {
    if (!splitFile) return;
    setBusy('split');
    try {
      const { PDFDocument } = await import('pdf-lib');
      const src = await PDFDocument.load(await splitFile.arrayBuffer());
      const total = src.getPageCount();
      const indices = new Set<number>();
      for (const part of pageRange.split(',').map((s) => s.trim())) {
        if (/^\d+-\d+$/.test(part)) {
          const [a, b] = part.split('-').map(Number);
          for (let i = Math.max(1, a); i <= Math.min(total, b); i++) indices.add(i - 1);
        } else if (/^\d+$/.test(part)) {
          const n = Number(part);
          if (n >= 1 && n <= total) indices.add(n - 1);
        }
      }
      const list = Array.from(indices).sort((a, b) => a - b);
      if (list.length === 0) {
        onToast(`No valid pages in range (document has ${total} pages).`, 'err');
        return;
      }
      const dest = await PDFDocument.create();
      const pages = await dest.copyPages(src, list);
      pages.forEach((p) => dest.addPage(p));
      downloadBytes(await dest.save(), `Extracted_${splitFile.name}`, 'application/pdf');
      onToast(`Extracted ${list.length} page(s) out of ${total}.`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'PDF split failed', 'err');
    } finally {
      setBusy('');
    }
  };

  const runWatermarkPdf = async () => {
    if (!wmFile) return;
    setBusy('watermark');
    try {
      const { PDFDocument, rgb, degrees, StandardFonts } = await import('pdf-lib');
      const doc = await PDFDocument.load(await wmFile.arrayBuffer());
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const label = wmText.trim() || 'BETTERWAY MORTGAGES LLC';
      for (const page of doc.getPages()) {
        const { width, height } = page.getSize();
        page.drawText(label.slice(0, 68), {
          x: width * 0.08,
          y: height * 0.44,
          size: 16,
          font,
          color: rgb(0.055, 0.41, 0.33),
          opacity: 0.24,
          rotate: degrees(32),
        });
      }
      downloadBytes(await doc.save(), `Watermarked_${wmFile.name}`, 'application/pdf');
      onToast('Stamped diagonal Betterway watermark across all pages.');
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'PDF watermark failed', 'err');
    } finally {
      setBusy('');
    }
  };

  const runImagesToPdf = async () => {
    if (imgToPdfFiles.length === 0) return;
    setBusy('img2pdf');
    try {
      const { PDFDocument } = await import('pdf-lib');
      const pdf = await PDFDocument.create();
      for (const f of imgToPdfFiles) {
        const bytes = await f.arrayBuffer();
        const isPng = f.type.includes('png') || f.name.toLowerCase().endsWith('.png');
        const img = isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
        const page = pdf.addPage([595.28, 841.89]); // A4 portrait
        const scale = Math.min((595.28 - 48) / img.width, (841.89 - 48) / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        page.drawImage(img, {
          x: (595.28 - w) / 2,
          y: (841.89 - h) / 2,
          width: w,
          height: h,
        });
      }
      downloadBytes(await pdf.save(), `Betterway_Scan_Pack_${Date.now()}.pdf`, 'application/pdf');
      onToast(`Converted ${imgToPdfFiles.length} image(s) into bank-ready A4 PDF!`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Use JPG or PNG files for Image-to-PDF conversion.', 'err');
    } finally {
      setBusy('');
    }
  };

  const runCompressImage = async () => {
    if (!compressFile) return;
    setBusy('compress');
    try {
      const url = URL.createObjectURL(compressFile);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not read image'));
        img.src = url;
      });
      URL.revokeObjectURL(url);
      const scale = Math.min(1, compressMaxWidth / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', compressQuality),
      );
      if (!blob) throw new Error('Compression failed');
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = `BankReady_${compressFile.name.replace(/\.[^.]+$/, '')}.jpg`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(dlUrl);
        a.remove();
      }, 6000);
      onToast(`Compressed ${(compressFile.size / 1024).toFixed(0)} KB -> ${(blob.size / 1024).toFixed(0)} KB!`);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : 'Image optimization failed', 'err');
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="bw-card overflow-hidden">
      <div className="px-5 py-3.5 bg-[linear-gradient(166deg,rgba(255,255,255,0.10),transparent_48%),linear-gradient(135deg,#042c22_0%,#074637_52%,#0b5c48_100%)] text-white flex flex-wrap items-center justify-between gap-2 border-b border-[#d7b158]/35">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#ecd9a2]">
            100% In-Browser Private PDF &amp; Scan Workbench (Zero Cloud Upload · UAE PDPL Safe)
          </div>
          <h2 className="m-0 font-display text-base font-bold text-white">
            Merge Bank Packs · Split Pages · Stamp Watermark · Photos to A4 PDF · Under-2MB Compressor
          </h2>
        </div>
        <StatusPill label="Offline Private Engine" tone="gold" />
      </div>

      <div className="p-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3 text-xs">
        {/* 1. Merge PDFs */}
        <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-sm text-[var(--bw-ink)]">
              <FileText size={15} className="text-[var(--bw-primary)]" /> Merge PDFs into Bank Pack
            </div>
            <p className="text-[11.5px] text-[var(--bw-muted)]">
              Combine Passport, EID, 6M Bank Statements &amp; Salary Certificate into 1 submission PDF.
            </p>
            <input
              type="file"
              accept="application/pdf"
              multiple
              onChange={(e) => setMergeFiles(Array.from(e.target.files ?? []))}
              className="w-full rounded-xl border border-[var(--bw-line-strong)] p-2 text-[11px]"
            />
            {mergeFiles.length > 0 && (
              <div className="text-[11px] font-semibold text-[var(--bw-primary)]">
                {mergeFiles.length} PDF(s) queued: {mergeFiles.map((f) => f.name).join(', ')}
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={busy === 'merge' || mergeFiles.length < 2}
            onClick={() => void runMergePdfs()}
            className="bw-btn bw-btn-obsidian w-full !min-h-9 !text-xs disabled:opacity-50"
          >
            <Download size={13} /> {busy === 'merge' ? 'Merging…' : 'Merge & Download PDF'}
          </button>
        </div>

        {/* 2. Split / Extract PDF */}
        <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-sm text-[var(--bw-ink)]">
              <FileSpreadsheet size={15} className="text-[var(--bw-primary)]" /> Split / Extract PDF Pages
            </div>
            <p className="text-[11.5px] text-[var(--bw-muted)]">
              Extract exact pages (e.g. `1-3, 6`) from long statements or Title Deeds.
            </p>
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setSplitFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-xl border border-[var(--bw-line-strong)] p-2 text-[11px]"
            />
            <input
              value={pageRange}
              onChange={(e) => setPageRange(e.target.value)}
              placeholder="Pages e.g. 1-3, 5"
              className="w-full h-8 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={busy === 'split' || !splitFile}
            onClick={() => void runSplitPdf()}
            className="bw-btn bw-btn-primary w-full !min-h-9 !text-xs disabled:opacity-50"
          >
            <Download size={13} /> {busy === 'split' ? 'Extracting…' : 'Extract Pages PDF'}
          </button>
        </div>

        {/* 3. Stamp Watermark on PDF */}
        <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-sm text-[var(--bw-ink)]">
              <ShieldCheck size={15} className="text-[var(--bw-primary)]" /> Stamp Compliance Watermark
            </div>
            <p className="text-[11.5px] text-[var(--bw-muted)]">
              Protect client KYC copies with a diagonal submission-only watermark before bank upload.
            </p>
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setWmFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-xl border border-[var(--bw-line-strong)] p-2 text-[11px]"
            />
            <input
              value={wmText}
              onChange={(e) => setWmText(e.target.value)}
              className="w-full h-8 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={busy === 'watermark' || !wmFile}
            onClick={() => void runWatermarkPdf()}
            className="bw-btn bw-btn-obsidian w-full !min-h-9 !text-xs disabled:opacity-50"
          >
            <ShieldCheck size={13} /> {busy === 'watermark' ? 'Stamping…' : 'Stamp & Download PDF'}
          </button>
        </div>

        {/* 4. Images to Bank-Ready A4 PDF */}
        <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-sm text-[var(--bw-ink)]">
              <ImageIcon size={15} className="text-[var(--bw-primary)]" /> Photos (JPG/PNG) → A4 PDF
            </div>
            <p className="text-[11.5px] text-[var(--bw-muted)]">
              Turn WhatsApp Emirates ID / Passport snapshots into a single clean A4 PDF pack.
            </p>
            <input
              type="file"
              accept="image/jpeg,image/png"
              multiple
              onChange={(e) => setImgToPdfFiles(Array.from(e.target.files ?? []))}
              className="w-full rounded-xl border border-[var(--bw-line-strong)] p-2 text-[11px]"
            />
          </div>
          <button
            type="button"
            disabled={busy === 'img2pdf' || imgToPdfFiles.length === 0}
            onClick={() => void runImagesToPdf()}
            className="bw-btn bw-btn-primary w-full !min-h-9 !text-xs disabled:opacity-50"
          >
            <Upload size={13} /> {busy === 'img2pdf' ? 'Building PDF…' : `Convert ${imgToPdfFiles.length || ''} Image(s) → PDF`}
          </button>
        </div>

        {/* 5. Under-2MB Bank Portal Image Compressor */}
        <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 flex flex-col justify-between gap-3 md:col-span-2">
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-bold text-sm text-[var(--bw-ink)]">
              <ImageIcon size={15} className="text-[var(--bw-gold-deep)]" /> Bank Portal Image Compressor (Under-2MB Optimizer)
            </div>
            <div className="grid sm:grid-cols-3 gap-2.5 items-center">
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setCompressFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-xl border border-[var(--bw-line-strong)] p-2 text-[11px]"
              />
              <label className="space-y-0.5">
                <span className="text-[10.5px] font-bold">JPEG Quality ({Math.round(compressQuality * 100)}%)</span>
                <input
                  type="range"
                  min={0.35}
                  max={0.95}
                  step={0.05}
                  value={compressQuality}
                  onChange={(e) => setCompressQuality(Number(e.target.value))}
                  className="w-full"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10.5px] font-bold">Max Dimension ({compressMaxWidth}px)</span>
                <select
                  value={compressMaxWidth}
                  onChange={(e) => setCompressMaxWidth(Number(e.target.value))}
                  className="w-full h-8 rounded-xl border border-[var(--bw-line-strong)] px-2 text-xs"
                >
                  <option value={1200}>1200px (Ultra-Light)</option>
                  <option value={1600}>1600px (Bank Standard)</option>
                  <option value={2200}>2200px (High-Res Scan)</option>
                </select>
              </label>
            </div>
          </div>
          <button
            type="button"
            disabled={busy === 'compress' || !compressFile}
            onClick={() => void runCompressImage()}
            className="bw-btn bw-btn-obsidian !min-h-9 !text-xs self-start disabled:opacity-50"
          >
            <Download size={13} /> {busy === 'compress' ? 'Optimizing…' : 'Compress & Download Bank-Ready JPG'}
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * Complete UAE Mortgage Financial, Compliance, QR, WhatsApp & Operations Micro-Tools Suite.
 */
export function UaeFinancialAndOpsTools({ onToast }: { onToast: (msg: string, kind?: 'ok' | 'err') => void }) {
  // 1. UAE IBAN Validator
  const [ibanInput, setIbanInput] = useState('AE070331234567890123456');
  const ibanRes = useMemo(() => validateUaeIban(ibanInput), [ibanInput]);

  // 2. Emirates ID Validator
  const [eidInput, setEidInput] = useState('784-1988-4455667-1');
  const eidRes = useMemo(() => validateEmiratesId(eidInput), [eidInput]);

  // 3. AED Amount in Words
  const [aedAmount, setAedAmount] = useState('2450000.50');
  const aedWords = useMemo(() => aedAmountToWords(Number(aedAmount) || 0), [aedAmount]);

  // 4. FX & Area Converter
  const [fxAmount, setFxAmount] = useState('3500000');
  const [fxFrom, setFxFrom] = useState('AED');
  const [fxTo, setFxTo] = useState('USD');
  const [areaVal, setAreaVal] = useState('2450');
  const [areaUnit, setAreaUnit] = useState<'sqft' | 'sqm'>('sqft');

  // 5. UAE Business-Day Mortgage Timeline
  const [startIso, setStartIso] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()),
  );
  const timeline = useMemo(() => calculateUaeMortgageTimeline(startIso), [startIso]);

  // 6. WhatsApp Direct + Branded QR Code Builder
  const [waPhone, setWaPhone] = useState('+971 50 123 4567');
  const [waMsg, setWaMsg] = useState(
    'Hello! Sharing your Betterway Mortgages Client Portal link to track your UAE mortgage milestones & upload documents securely.',
  );
  const [qrInput, setQrInput] = useState('https://os.betterwaymortgages.ae/portal');
  const [qrPngUrl, setQrPngUrl] = useState('');
  const waLink = useMemo(() => buildWhatsAppLink(waPhone, waMsg), [waPhone, waMsg]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrInput || 'https://betterwaymortgages.ae', {
      width: 240,
      margin: 2,
      color: { dark: '#053529', light: '#ffffff' },
    })
      .then((u) => {
        if (active) setQrPngUrl(u);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [qrInput]);

  // 7. Password Generator + CSV to JSON
  const [genPass, setGenPass] = useState('BW-Ref#8492Kx');
  const [csvText, setCsvText] = useState(
    'Name,Phone,LoanAED,Profile\nAmina Al Hashemi,+971501112233,2800000,Salaried\nOmar Mansoor,+971559998877,4200000,Self-Employed',
  );
  const csvJson = useMemo(() => JSON.stringify(parseCsvToJson(csvText), null, 2), [csvText]);
  const [copiedKey, setCopiedKey] = useState('');

  const copyText = (key: string, text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    onToast(`Copied ${label}.`);
    setTimeout(() => setCopiedKey(''), 1600);
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Tool 1: UAE IBAN Validator & Bank Identifier */}
        <div className="bw-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)]">UAE IBAN Validator &amp; Bank Lookup</h3>
            <StatusPill label={ibanRes.valid ? 'Valid ISO-7064' : 'Check Digits'} tone={ibanRes.valid ? 'emerald' : 'red'} />
          </div>
          <input
            value={ibanInput}
            onChange={(e) => setIbanInput(e.target.value)}
            placeholder="AE07 0331 2345 6789 0123 456"
            className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 font-mono-num text-xs"
          />
          <div className="rounded-xl bg-[var(--bw-soft)] p-3 space-y-1">
            <div><strong className="text-[var(--bw-muted)]">Detected Bank:</strong> <span className="font-bold text-[var(--bw-primary)]">{ibanRes.bankName}</span></div>
            <div><strong className="text-[var(--bw-muted)]">Formatted:</strong> <span className="font-mono-num">{ibanRes.formatted}</span></div>
            {ibanRes.reason && <div className="text-[var(--bw-danger)] font-medium">{ibanRes.reason}</div>}
          </div>
        </div>

        {/* Tool 2: Emirates ID Validator & PDPL Masker */}
        <div className="bw-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)]">Emirates ID Decoder &amp; PDPL Mask</h3>
            <StatusPill label={eidRes.valid ? 'Valid Checksum' : 'Format Check'} tone={eidRes.valid ? 'emerald' : 'gold'} />
          </div>
          <input
            value={eidInput}
            onChange={(e) => setEidInput(e.target.value)}
            placeholder="784-YYYY-NNNNNNN-C"
            className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 font-mono-num text-xs"
          />
          <div className="rounded-xl bg-[var(--bw-soft)] p-3 space-y-1">
            <div><strong className="text-[var(--bw-muted)]">Birth Year:</strong> <span className="font-bold">{eidRes.birthYear ?? '—'}</span></div>
            <div><strong className="text-[var(--bw-muted)]">PDPL Masked:</strong> <span className="font-mono-num font-bold text-[var(--bw-primary)]">{eidRes.masked}</span></div>
            {eidRes.reason && <div className="text-[var(--bw-warning)] font-medium">{eidRes.reason}</div>}
          </div>
        </div>

        {/* Tool 3: AED Amount to Words (Cheques & Invoices — EN & AR) */}
        <div className="bw-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)]">AED Amount in Words (Cheques)</h3>
            <button
              type="button"
              onClick={() => copyText('words', aedWords.english, 'English cheque wording')}
              className="text-[11px] font-bold text-[var(--bw-primary)] hover:underline cursor-pointer"
            >
              {copiedKey === 'words' ? 'Copied' : 'Copy EN'}
            </button>
          </div>
          <input
            type="number"
            step="0.01"
            value={aedAmount}
            onChange={(e) => setAedAmount(e.target.value)}
            className="w-full h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 font-mono-num text-xs"
          />
          <div className="rounded-xl bg-[var(--bw-soft)] p-3 space-y-1.5">
            <div className="font-bold text-[var(--bw-ink)] leading-snug">{aedWords.english}</div>
            <div dir="rtl" className="text-[var(--bw-primary)] font-semibold">{aedWords.arabicSummary}</div>
          </div>
        </div>

        {/* Tool 4: Multi-Currency FX & Property Area Converter */}
        <div className="bw-card p-5 space-y-3">
          <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)]">Multi-Currency FX &amp; Area Converter</h3>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              value={fxAmount}
              onChange={(e) => setFxAmount(e.target.value)}
              className="h-9 rounded-xl border border-[var(--bw-line-strong)] px-2.5 font-mono-num text-xs"
            />
            <select value={fxFrom} onChange={(e) => setFxFrom(e.target.value)} className="h-9 rounded-xl border border-[var(--bw-line-strong)] px-2 text-xs font-bold">
              {Object.keys(AED_FX_RATES).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={fxTo} onChange={(e) => setFxTo(e.target.value)} className="h-9 rounded-xl border border-[var(--bw-line-strong)] px-2 text-xs font-bold">
              {Object.keys(AED_FX_RATES).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="rounded-xl bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)] p-2.5 font-mono-num font-bold text-sm text-[var(--bw-primary-ink)]">
            {Number(fxAmount || 0).toLocaleString('en-US')} {fxFrom} ={' '}
            {convertCurrency(Number(fxAmount || 0), fxFrom, fxTo).toLocaleString('en-US', { maximumFractionDigits: 2 })} {fxTo}
          </div>
          <div className="flex items-center gap-2 pt-1 border-t border-[var(--bw-line)]">
            <input
              type="number"
              value={areaVal}
              onChange={(e) => setAreaVal(e.target.value)}
              className="h-8 w-28 rounded-xl border border-[var(--bw-line-strong)] px-2.5 font-mono-num text-xs"
            />
            <select
              value={areaUnit}
              onChange={(e) => setAreaUnit(e.target.value as 'sqft' | 'sqm')}
              className="h-8 rounded-xl border border-[var(--bw-line-strong)] px-2 text-xs font-bold"
            >
              <option value="sqft">sq.ft → sq.m</option>
              <option value="sqm">sq.m → sq.ft</option>
            </select>
            <span className="font-mono-num font-bold text-[var(--bw-ink)]">
              {areaUnit === 'sqft'
                ? `${(Number(areaVal || 0) * 0.092903).toFixed(1)} sq.m`
                : `${(Number(areaVal || 0) / 0.092903).toFixed(0)} sq.ft`}
            </span>
          </div>
        </div>

        {/* Tool 5: WhatsApp Direct Link & Branded QR Generator */}
        <div className="bw-card p-5 space-y-3 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
              <QrCode size={15} className="text-[var(--bw-primary)]" /> Branded Betterway QR Studio &amp; WhatsApp Direct Link
            </h3>
            <button
              type="button"
              onClick={() => setQrInput(waLink)}
              className="text-[11px] font-bold text-[var(--bw-primary)] hover:underline cursor-pointer"
            >
              Load WhatsApp Link into QR →
            </button>
          </div>
          <div className="grid sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-8 space-y-2.5">
              <div className="grid sm:grid-cols-2 gap-2">
                <input
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="+971 50 ..."
                  className="h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
                <input
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="Any URL / Portal link for QR..."
                  className="h-9 rounded-xl border border-[var(--bw-line-strong)] px-3 text-xs"
                />
              </div>
              <textarea
                rows={2}
                value={waMsg}
                onChange={(e) => setWaMsg(e.target.value)}
                className="w-full rounded-xl border border-[var(--bw-line-strong)] p-2.5 text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <a
                  href={waLink}
                  target="_blank"
                  rel="noreferrer noopener noreferrer"
                  className="bw-btn bw-btn-primary !min-h-8 !text-xs no-underline"
                >
                  <MessageCircle size={13} /> Open WhatsApp Chat
                </a>
                <button
                  type="button"
                  onClick={() => copyText('wa', waLink, 'WhatsApp direct link')}
                  className="bw-btn bw-btn-outline !min-h-8 !text-xs"
                >
                  {copiedKey === 'wa' ? <Check size={13} /> : <Copy size={13} />} Copy Link
                </button>
                {qrPngUrl && (
                  <a
                    href={qrPngUrl}
                    download="Betterway_Branded_QR.png"
                    className="bw-btn bw-btn-obsidian !min-h-8 !text-xs no-underline"
                  >
                    <Download size={13} /> Download Emerald QR PNG
                  </a>
                )}
              </div>
            </div>
            <div className="sm:col-span-4 flex flex-col items-center justify-center rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-soft)] p-3">
              {qrPngUrl && <img src={qrPngUrl} alt="Branded Emerald QR Code" className="size-36 rounded-xl bg-white p-1.5 shadow-sm" />}
              <span className="mt-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--bw-primary)]">
                Emerald Branded QR
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tool 6: UAE Business-Day Closing Timeline Calculator + Password & CSV-to-JSON */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 bw-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
              <CalendarClock size={15} className="text-[var(--bw-primary)]" /> UAE Mortgage SLA &amp; Closing Target Dates (Mon–Fri)
            </h3>
            <input
              type="date"
              value={startIso}
              onChange={(e) => setStartIso(e.target.value)}
              className="h-8 rounded-xl border border-[var(--bw-line-strong)] px-2.5 text-xs font-semibold"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {timeline.map((m) => (
              <div
                key={m.step}
                className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-[var(--bw-primary)] uppercase">
                    Step 0{m.step} · +{m.businessDays} BD
                  </div>
                  <div className="font-bold text-[var(--bw-ink)] truncate">{m.label}</div>
                </div>
                <div className="text-right shrink-0 font-mono-num">
                  <div className="font-bold text-[var(--bw-ink)]">{m.targetDate}</div>
                  <div className="text-[10px] text-[var(--bw-muted)]">{m.dayName}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bw-card p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                <Lock size={14} className="text-[var(--bw-primary)]" /> Secure Portal Password Generator
              </h3>
              <button
                type="button"
                onClick={() => setGenPass(generateSecureClientPassword(14))}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--bw-primary)] cursor-pointer"
              >
                <RefreshCw size={12} /> Generate
              </button>
            </div>
            <div className="flex gap-2">
              <input
                readOnly
                value={genPass}
                className="h-9 flex-1 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] px-3 font-mono-num font-bold text-xs"
              />
              <button
                type="button"
                onClick={() => copyText('pass', genPass, 'secure password')}
                className="bw-btn bw-btn-obsidian !min-h-9 !text-xs"
              >
                {copiedKey === 'pass' ? <CheckCircle2 size={13} /> : <Copy size={13} />} Copy
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
            <div className="flex items-center justify-between">
              <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)]">CSV → JSON Lead Cleaner</h3>
              <button
                type="button"
                onClick={() => copyText('csv', csvJson, 'JSON output')}
                className="text-[11px] font-bold text-[var(--bw-primary)] hover:underline cursor-pointer"
              >
                Copy JSON
              </button>
            </div>
            <textarea
              rows={3}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded-xl border border-[var(--bw-line-strong)] p-2 font-mono text-[11px]"
            />
            <pre className="m-0 max-h-28 overflow-auto rounded-xl bg-[var(--bw-soft)] p-2.5 font-mono text-[10.5px]">
              {csvJson}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
