'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Mail,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Video,
} from '@/components/ui/icons';
import { PageHeader, StaffAvatar, StatusPill } from '@/components/os/UiKit';
import { OFFICIAL_ROSTER, BETTERWAY_WEBSITE_CORP_DATA } from '@/lib/domain/staff';
import {
  formatDisplayPhone,
  generateCorporateEmailSignatureHtml,
  generateLinkedInBannerSvg,
  generateNfcCardBackSvg,
  generateNfcCardFrontSvg,
  generateStaffVCard,
  generateVideoBackgroundSvg,
  getStaffPublicCardUrl,
  LUXURY_CARD_FINISHES,
  type LuxuryCardFinish,
} from '@/lib/assets/staff-digital-assets';

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function svgToPngDownload(svgMarkup: string, filename: string, width: number, height: number) {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('SVG render failed'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, width, height);
    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function DigitalCardsAndStaffAssetsPage() {
  const [selectedId, setSelectedId] = useState(OFFICIAL_ROSTER[0].id);
  const [finish, setFinish] = useState<LuxuryCardFinish>('matte-obsidian');
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedMsg, setCopiedMsg] = useState('');

  const staff = useMemo(
    () => OFFICIAL_ROSTER.find((s) => s.id === selectedId) ?? OFFICIAL_ROSTER[0],
    [selectedId],
  );

  const cardUrl = useMemo(() => getStaffPublicCardUrl(staff), [staff]);
  const palette = LUXURY_CARD_FINISHES[finish];

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(cardUrl, {
      width: 320,
      margin: 1,
      color: { dark: palette.qrDark, light: palette.qrLight },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cardUrl, palette.qrDark, palette.qrLight]);

  const frontSvg = useMemo(() => generateNfcCardFrontSvg(staff, finish), [staff, finish]);
  const backSvg = useMemo(() => generateNfcCardBackSvg(staff, finish, qrDataUrl), [staff, finish, qrDataUrl]);
  const emailSigHtml = useMemo(() => generateCorporateEmailSignatureHtml(staff), [staff]);
  const videoBgSvg = useMemo(() => generateVideoBackgroundSvg(staff, finish), [staff, finish]);
  const linkedInSvg = useMemo(() => generateLinkedInBannerSvg(staff, finish), [staff, finish]);

  function flashCopy(label: string) {
    setCopiedMsg(label);
    setTimeout(() => setCopiedMsg(''), 2600);
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      flashCopy(label);
    } catch {
      flashCopy('Copy blocked — select manually');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quiet-Luxury Corporate Identity · NFC Metal/Cotton Cards · Individual Staff Digital Kits"
        title="NFC & Digital Cards ·"
        accent="Staff Asset Kits"
        subtitle="Non-generic, restrained private-banking NFC business cards, tap-to-open public digital profiles, RFC-6350 vCards, HTML email signatures, Zoom/Teams backgrounds, and LinkedIn banners for all 9 real Betterway Owners & Staff."
        actions={
          <Link href={`/card/${staff.slug}`} target="_blank" rel="noopener noreferrer" className="bw-btn bw-btn-obsidian text-xs py-2 min-h-[36px] no-underline">
            <ExternalLink size={13} className="text-[var(--bw-gold-soft)]" /> Open Live NFC Card
          </Link>
        }
      />

      {copiedMsg && (
        <div className="rounded-xl border border-[var(--bw-primary-line)]/40 bg-[var(--bw-primary-tint)] p-3 text-xs font-semibold text-[var(--bw-primary-ink)] flex items-center gap-2">
          <CheckCircle2 size={14} /> {copiedMsg}
        </div>
      )}

      {/* Staff Selector Strip (All 9 Real Team Members with Real Website Photos) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {OFFICIAL_ROSTER.map((m) => {
          const isSel = m.id === staff.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedId(m.id)}
              className={`rounded-2xl border p-3 text-left flex items-center gap-2.5 transition cursor-pointer ${
                isSel
                  ? 'border-[var(--bw-gold)] bg-[var(--bw-card)] shadow-xs ring-1 ring-[var(--bw-gold)]/40'
                  : 'border-[var(--bw-line)] bg-[var(--bw-card)]/70 hover:border-[var(--bw-primary)]/40'
              }`}
            >
              <StaffAvatar name={m.name} avatarUrl={m.avatarUrl} initials={m.initials} size="sm" />
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--bw-ink)] truncate">{m.name}</div>
                <div className="text-[10px] text-[var(--bw-muted)] truncate">{m.designation}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Studio Split: Quiet-Luxury Card Preview + Complete Download Kit */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          {/* Finish & Side Controls */}
          <div className="bw-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(LUXURY_CARD_FINISHES) as LuxuryCardFinish[]).map((fKey) => {
                const f = LUXURY_CARD_FINISHES[fKey];
                return (
                  <button
                    key={fKey}
                    type="button"
                    onClick={() => setFinish(fKey)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-2 cursor-pointer ${
                      finish === fKey
                        ? 'border-[var(--bw-gold)] bg-[var(--bw-panel)] text-white'
                        : 'border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)]'
                    }`}
                  >
                    <span className="size-3 rounded-full border border-white/30" style={{ backgroundColor: f.bg }} />
                    {f.name}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 bg-[var(--bw-soft)] p-1 rounded-xl border border-[var(--bw-line)]">
              <button
                type="button"
                onClick={() => setSide('front')}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  side === 'front' ? 'bg-[var(--bw-panel)] text-white' : 'text-[var(--bw-muted)]'
                }`}
              >
                Front
              </button>
              <button
                type="button"
                onClick={() => setSide('back')}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  side === 'back' ? 'bg-[var(--bw-panel)] text-white' : 'text-[var(--bw-muted)]'
                }`}
              >
                Back (QR)
              </button>
            </div>
          </div>

          {/* CR80 Physical NFC Card Render */}
          <div className="rounded-3xl bg-[#E8E4DC] dark:bg-[#0D1016] p-6 sm:p-10 flex flex-col items-center justify-center gap-4 border border-[var(--bw-line)]">
            <div
              className="w-full max-w-[540px] aspect-[1050/662] rounded-[20px] shadow-[0_28px_65px_-20px_rgba(0,0,0,0.55)] overflow-hidden"
              dangerouslySetInnerHTML={{ __html: side === 'front' ? frontSvg : backSvg }}
            />
            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-[var(--bw-muted)]">
              <span className="font-semibold">{palette.name}</span>
              <span>·</span>
              <span>{palette.subtitle}</span>
              <span>·</span>
              <span className="font-mono-num">CR80 85.6 × 53.98 mm (NTAG215/216 NFC Ready)</span>
            </div>
          </div>

          {/* Export Buttons for Physical NFC Printer */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => triggerDownload(`${staff.slug}-nfc-front-${finish}.svg`, frontSvg, 'image/svg+xml')}
              className="bw-card p-3 hover:border-[var(--bw-gold)] flex items-center justify-center gap-1.5 font-bold cursor-pointer"
            >
              <Download size={13} /> Front Print SVG
            </button>
            <button
              type="button"
              onClick={() => triggerDownload(`${staff.slug}-nfc-back-${finish}.svg`, backSvg, 'image/svg+xml')}
              className="bw-card p-3 hover:border-[var(--bw-gold)] flex items-center justify-center gap-1.5 font-bold cursor-pointer"
            >
              <Download size={13} /> Back QR SVG
            </button>
            <button
              type="button"
              onClick={() => void svgToPngDownload(frontSvg, `${staff.slug}-nfc-front-${finish}.png`, 2100, 1324)}
              className="bw-card p-3 hover:border-[var(--bw-gold)] flex items-center justify-center gap-1.5 font-bold cursor-pointer"
            >
              <CreditCard size={13} /> Front 300-DPI PNG
            </button>
            <button
              type="button"
              onClick={() => triggerDownload(`${staff.slug}.vcf`, generateStaffVCard(staff), 'text/vcard')}
              className="bw-card p-3 hover:border-[var(--bw-gold)] flex items-center justify-center gap-1.5 font-bold cursor-pointer"
            >
              <Smartphone size={13} /> Contact .VCF
            </button>
          </div>
        </div>

        {/* Right Column: Complete Individual Staff Digital Kit */}
        <div className="lg:col-span-5 space-y-4">
          {/* NFC Tap Target & Studio Portrait */}
          <div className="bw-card p-5 space-y-4">
            <div className="flex items-center gap-3.5">
              <img
                src={staff.mainPortraitUrl || staff.portraitUrl || staff.avatarUrl || '/brand/betterway-icon.svg'}
                alt={staff.name}
                className="size-16 rounded-2xl object-cover object-top border border-[var(--bw-line)]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-base font-extrabold truncate">{staff.name}</h2>
                  <StatusPill label={staff.empCode} tone="navy" />
                </div>
                <div className="text-xs font-semibold text-[var(--bw-gold-ink)]">{staff.designation}</div>
                <div className="text-[11px] text-[var(--bw-muted)] font-mono-num">
                  {formatDisplayPhone(staff.phone)} · {staff.email}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3 space-y-2 text-xs">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">
                NFC Chip Write URL (Program into NTAG215 / Metal Card)
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate font-mono-num text-[11px] bg-[var(--bw-card)] px-2.5 py-1.5 rounded-lg border border-[var(--bw-line)]">
                  {cardUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyText(cardUrl, `Copied NFC URL for ${staff.name}`)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--bw-panel)] text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Copy size={12} /> Copy
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <Link
                href={`/card/${staff.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="bw-btn bw-btn-gold py-2 text-center no-underline"
              >
                <Share2 size={13} /> Preview Live Card
              </Link>
              <a
                href={`/api/v1/public/vcard/${staff.slug}`}
                className="bw-btn bw-btn-outline py-2 text-center no-underline"
              >
                <Download size={13} /> Public vCard Link
              </a>
            </div>
          </div>

          {/* Executive Email Signature */}
          <div className="bw-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                <Mail size={14} className="text-[var(--bw-gold-ink)]" /> Corporate Email Signature
              </h3>
              <button
                type="button"
                onClick={() => void copyText(emailSigHtml, `Copied HTML Email Signature for ${staff.name}`)}
                className="px-2.5 py-1 rounded-lg bg-[var(--bw-soft)] border border-[var(--bw-line)] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy size={11} /> Copy HTML
              </button>
            </div>
            <div
              className="rounded-xl bg-white p-4 border border-[var(--bw-line)] overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: emailSigHtml }}
            />
          </div>

          {/* Video Background & LinkedIn Executive Banner */}
          <div className="bw-card p-5 space-y-3 text-xs">
            <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5">
              <Video size={14} className="text-[var(--bw-emerald)]" /> Executive Media Assets ({staff.name})
            </h3>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => triggerDownload(`${staff.slug}-zoom-teams-bg-${finish}.svg`, videoBgSvg, 'image/svg+xml')}
                className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] hover:border-[var(--bw-gold)] p-3 text-left space-y-1 cursor-pointer"
              >
                <div className="font-extrabold text-[var(--bw-ink)] flex items-center justify-between">
                  <span>Zoom / Teams Backdrop</span>
                  <Download size={13} />
                </div>
                <div className="text-[10.5px] text-[var(--bw-muted)]">1920 × 1080 Quiet Luxury SVG</div>
              </button>
              <button
                type="button"
                onClick={() => triggerDownload(`${staff.slug}-linkedin-banner-${finish}.svg`, linkedInSvg, 'image/svg+xml')}
                className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] hover:border-[var(--bw-gold)] p-3 text-left space-y-1 cursor-pointer"
              >
                <div className="font-extrabold text-[var(--bw-ink)] flex items-center justify-between">
                  <span>LinkedIn Cover Banner</span>
                  <Download size={13} />
                </div>
                <div className="text-[10.5px] text-[var(--bw-muted)]">1584 × 396 Executive Header SVG</div>
              </button>
            </div>
            <div className="pt-2 border-t border-[var(--bw-line)] flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck size={13} className="text-[var(--bw-emerald)]" /> DET #{BETTERWAY_WEBSITE_CORP_DATA.detLicence} · DUL {BETTERWAY_WEBSITE_CORP_DATA.dulNumber}
              </span>
              <Link href="/os/qr-scanner" className="font-bold text-[var(--bw-primary)] inline-flex items-center gap-1 no-underline">
                <QrCode size={12} /> Attendance Badge →
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Flip Action Hint */}
      <div className="text-[11px] text-[var(--bw-muted)] flex items-center gap-1.5">
        <RefreshCw size={12} /> All 9 staff kits pull directly from verified BetterwayMortgages.com studio photos &amp; DET corporate records.
      </div>
    </div>
  );
}
