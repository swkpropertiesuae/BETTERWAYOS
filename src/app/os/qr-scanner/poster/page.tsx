'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  X,
} from '@/components/ui/icons';
import { OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';
import {
  buildFrontCheckInSteps,
  getMobileAppDownloadUrl,
  POSTER_CORP_FOOTER,
  POSTER_DONTS,
  POSTER_DOS,
  POSTER_OS_WORKFLOW,
  POSTER_SIGN_IN_METHODS,
} from '@/lib/attendance/poster-content';

interface AdminKioskPayload {
  fixedWallQrEnabled: boolean;
  fixedWallQrVersion: number;
  fixedWallQrRotatedAt: string | null;
  fixedWallQrRotatedBy: string | null;
  fixedWallQrToken: string;
  fixedWallQrDataUrl: string;
  appDownloadUrl?: string;
  appDownloadQrDataUrl?: string;
  branch: {
    id: string;
    name: string;
    wifi_ssid: string;
    geofence_radius_m: number;
    shift_start_gst: string;
    shift_end_gst?: string;
    grace_minutes: number;
  };
}

type PosterSideFilter = 'both' | 'front' | 'back';

export default function PrintableFixedWallQrPosterPage() {
  const [data, setData] = useState<AdminKioskPayload | null>(null);
  const [error, setError] = useState('');
  const [rotating, setRotating] = useState(false);
  const [sideFilter, setSideFilter] = useState<PosterSideFilter>('both');

  const load = useCallback(async () => {
    setError('');
    try {
      const r = await fetch('/api/v1/attendance/kiosk?admin=1', { cache: 'no-store' });
      const j = (await r.json()) as AdminKioskPayload & { error?: string };
      if (!r.ok) {
        setError(j.error || 'Unable to load Fixed Wall QR poster.');
        return;
      }
      setData(j);
    } catch {
      setError('Failed to load Fixed Wall QR poster.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function rotatePosterQr() {
    const ok = window.confirm(
      'Rotate Fixed Wall QR? Any previously printed posters will immediately stop working and you must print and mount the new poster.',
    );
    if (!ok) return;
    setRotating(true);
    try {
      const r = await fetch('/api/v1/attendance/kiosk', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rotateWallQr: true, fixedWallQrEnabled: true }),
      });
      const j = (await r.json()) as AdminKioskPayload & { error?: string };
      if (!r.ok) {
        setError(j.error || 'Could not rotate Fixed Wall QR.');
        return;
      }
      setData(j);
    } finally {
      setRotating(false);
    }
  }

  const ssid = data?.branch?.wifi_ssid || OFFICIAL_OFFICE_WIFI.ssid;
  const branchName = data?.branch?.name || OFFICIAL_OFFICE_WIFI.branchName;
  const radiusM = data?.branch?.geofence_radius_m || OFFICIAL_OFFICE_WIFI.geofenceRadiusM;
  const shiftStart = data?.branch?.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst;
  const shiftEnd = data?.branch?.shift_end_gst || OFFICIAL_OFFICE_WIFI.shiftEndGst;
  const grace = data?.branch?.grace_minutes ?? OFFICIAL_OFFICE_WIFI.graceMinutes;
  const posterVersion = data?.fixedWallQrVersion ?? 1;
  const appDownloadUrl = data?.appDownloadUrl || getMobileAppDownloadUrl();
  const displayAppHost = appDownloadUrl.replace(/^https?:\/\//, '');
  const frontSteps = buildFrontCheckInSteps({ ssid, shiftStart, shiftEnd, grace });

  const showFront = sideFilter === 'both' || sideFilter === 'front';
  const showBack = sideFilter === 'both' || sideFilter === 'back';

  return (
    <div className="space-y-5 pb-12 bw-duplex-poster-root">
      <style>{`
        .bw-a4-sheet {
          width: 210mm;
          max-width: 100%;
          min-height: 297mm;
          margin: 0 auto;
          background: #ffffff;
          color: #070E1A;
          position: relative;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          border: 1px solid #DDD6C6;
          border-radius: 14px;
          box-shadow: 0 20px 50px -16px rgba(7, 14, 26, 0.22);
        }
        @media print {
          @page {
            size: A4 portrait;
            margin: 0;
          }
          html, body {
            background: #ffffff !important;
            color: #070E1A !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
          .bw-duplex-poster-root {
            padding: 0 !important;
            margin: 0 !important;
          }
          .bw-duplex-poster-stack {
            display: block !important;
            gap: 0 !important;
          }
          .bw-a4-sheet {
            width: 210mm !important;
            height: 297mm !important;
            min-height: 297mm !important;
            max-width: 210mm !important;
            margin: 0 !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            page-break-after: always;
            break-after: page;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .bw-a4-sheet:last-of-type {
            page-break-after: auto !important;
            break-after: auto !important;
          }
        }
      `}</style>

      {/* Action Toolbar (Hidden when printing) */}
      <div className="no-print rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/os/qr-scanner" className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px] no-underline">
              <ArrowLeft size={14} /> Back to QR Scanner
            </Link>
            <span className="text-xs font-bold text-[var(--bw-muted)]">
              Double-Sided A4 Print Asset · Fixed Wall QR V{posterVersion}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/app"
              target="_blank"
              rel="noopener noreferrer"
              className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px] no-underline"
            >
              <Smartphone size={13} /> Preview /app Page <ExternalLink size={12} />
            </Link>
            <button
              type="button"
              disabled={rotating}
              onClick={() => void rotatePosterQr()}
              className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px]"
            >
              <RefreshCw size={13} /> {rotating ? 'Rotating…' : 'Rotate & Revoke Old Poster'}
            </button>
            <button
              type="button"
              disabled={!data?.fixedWallQrDataUrl}
              onClick={() => window.print()}
              className="bw-btn bw-btn-gold text-xs py-2 min-h-[36px]"
            >
              <Printer size={14} /> Print Both Sides (Duplex A4 / Save PDF)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--bw-line)] pt-3">
          <div className="inline-flex items-center rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-1 text-xs font-bold">
            {(
              [
                ['both', 'Both Sides (Duplex A4)'],
                ['front', 'Side 1 · Front (QR)'],
                ['back', 'Side 2 · Back (Guide & Do’s/Don’ts)'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSideFilter(id)}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  sideFilter === id
                    ? 'bg-[#070E1A] text-[#D7B158] shadow-xs'
                    : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="text-[11px] font-semibold text-[var(--bw-muted)]">
            Duplex Print Tip: Paper <strong>A4 Portrait</strong> · Scale <strong>100%</strong> ·{' '}
            <strong>Background Graphics ON</strong> · <strong>Flip on Long Edge</strong>
          </div>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-2xl border border-red-300 bg-red-50 text-red-900 p-4 text-xs flex items-center gap-2 font-semibold">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {data && !data.fixedWallQrEnabled && (
        <div className="no-print rounded-2xl border border-amber-300 bg-amber-50 text-amber-950 p-4 text-xs flex items-center gap-2 font-semibold">
          <AlertTriangle size={16} /> Fixed Wall QR scanning is currently paused. Re-enable it in /os/qr-scanner before
          mounting this poster.
        </div>
      )}

      {/* ===================== DUPLEX A4 SHEETS CONTAINER ===================== */}
      <div className="bw-duplex-poster-stack flex flex-col gap-8">
        {/* ================= SIDE 1 (FRONT): RECEPTION ATTENDANCE POSTER ================= */}
        {showFront && (
          <article className="bw-a4-sheet" aria-label="Side 1 Front — Reception Attendance QR Poster">
            {/* Top Executive Navy & Gold Header */}
            <header
              className="text-white px-[12mm] py-[6.5mm] border-b-[4.5px] border-[#D7B158] flex items-center justify-between gap-4"
              style={{
                background: 'linear-gradient(135deg, #070E1A 0%, #0D1B2E 62%, #07332A 100%)',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/betterway-logo-horizontal-dark-transparent.svg"
                alt="Betterway Mortgages"
                className="h-[11.5mm] w-auto"
              />
              <div className="text-right">
                <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#D7B158]">
                  Official Reception Attendance Point
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">{branchName}</div>
              </div>
            </header>

            {/* Front Body */}
            <div className="flex-1 px-[12mm] py-[6.5mm] flex flex-col items-center justify-between gap-4">
              {/* Hero Title */}
              <div className="text-center space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-[#0E6954]/10 border border-[#0E6954]/30 text-[#0E6954] text-[10px] font-extrabold uppercase tracking-[0.16em]">
                  <QrCode size={13} /> Fixed Wall QR · Scan Upon Arrival
                </div>
                <h1 className="font-display text-[34px] font-extrabold tracking-tight text-[#070E1A] leading-tight">
                  Staff Attendance Check-In
                </h1>
                <p className="text-[13px] text-[#4A5568]">
                  Connect to <strong className="text-[#070E1A]">{ssid}</strong> office Wi-Fi, open the{' '}
                  <strong className="text-[#070E1A]">Betterway Mobile App</strong>, and scan below every morning.
                </p>
              </div>

              {/* Center Framed Fixed Wall Attendance QR */}
              <div
                className="relative w-full max-w-[142mm] rounded-[24px] border-[3px] border-[#070E1A] px-6 py-5 flex flex-col items-center shadow-md"
                style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #FAF8F3 100%)' }}
              >
                <span className="pointer-events-none absolute top-2.5 left-2.5 w-7 h-7 border-t-[3.5px] border-l-[3.5px] border-[#D7B158] rounded-tl-lg" />
                <span className="pointer-events-none absolute top-2.5 right-2.5 w-7 h-7 border-t-[3.5px] border-r-[3.5px] border-[#D7B158] rounded-tr-lg" />
                <span className="pointer-events-none absolute bottom-2.5 left-2.5 w-7 h-7 border-b-[3.5px] border-l-[3.5px] border-[#D7B158] rounded-bl-lg" />
                <span className="pointer-events-none absolute bottom-2.5 right-2.5 w-7 h-7 border-b-[3.5px] border-r-[3.5px] border-[#D7B158] rounded-br-lg" />

                <div className="w-[76mm] h-[76mm] bg-white p-2 rounded-2xl border border-[#DDD6C6] flex items-center justify-center">
                  {data?.fixedWallQrDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={data.fixedWallQrDataUrl}
                      alt={`Betterway Fixed Wall Attendance QR V${posterVersion}`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="text-slate-500 text-xs font-semibold text-center px-4">
                      Generating signed Fixed Wall QR…
                    </div>
                  )}
                </div>

                <div className="mt-2.5 text-[11px] font-bold text-[#070E1A] text-center">
                  Scan inside <span className="text-[#0E6954]">Betterway Mobile App → Check-In</span> (do not use
                  regular camera)
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-[#F1EFE9] border border-[#DDD6C6] text-[10px] font-bold text-[#070E1A]">
                    Wi-Fi: {ssid}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#F1EFE9] border border-[#DDD6C6] text-[10px] font-bold text-[#070E1A]">
                    Duty: {shiftStart}–{shiftEnd} GST (+{grace}m Grace)
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#070E1A] border border-[#D7B158] text-[10px] font-bold text-[#D7B158]">
                    Signed Poster V{posterVersion}
                  </span>
                </div>
              </div>

              {/* 3-Step Check-In Cards */}
              <div className="grid grid-cols-3 gap-3.5 w-full">
                {frontSteps.map((s, idx) => (
                  <div
                    key={s.step}
                    className="rounded-xl bg-[#F1EFE9] border border-[#DDD6C6] border-t-[3.5px] border-t-[#0E6954] p-3.5 space-y-1 text-left"
                  >
                    <div className="text-[9.5px] font-extrabold uppercase tracking-[0.12em] text-[#0E6954]">
                      {s.step} · {s.label}
                    </div>
                    <div className="text-[12.5px] font-extrabold text-[#070E1A] flex items-center gap-1.5">
                      {idx === 0 ? (
                        <Wifi size={13} className="text-[#0E6954] shrink-0" />
                      ) : idx === 1 ? (
                        <QrCode size={13} className="text-[#8A6518] shrink-0" />
                      ) : (
                        <CheckCircle2 size={13} className="text-[#0E6954] shrink-0" />
                      )}
                      <span>{s.title}</span>
                    </div>
                    <p className="text-[10.5px] text-[#4A5568] leading-snug">{s.detail}</p>
                  </div>
                ))}
              </div>

              {/* Bottom Mobile App Download Strip (Branded /app QR — Direct Betterway Download) */}
              <div
                className="w-full rounded-2xl border-2 border-[#D7B158] text-white px-5 py-4 flex items-center gap-5"
                style={{ background: 'linear-gradient(135deg, #070E1A 0%, #0B1D33 58%, #07382E 100%)' }}
              >
                <div className="w-[28mm] h-[28mm] shrink-0 rounded-xl bg-white p-1.5 border-2 border-[#D7B158] flex items-center justify-center">
                  {data?.appDownloadQrDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={data.appDownloadQrDataUrl}
                      alt="Download Betterway Mobile App QR"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Smartphone size={26} className="text-[#070E1A]" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="text-[9.5px] font-extrabold uppercase tracking-[0.15em] text-[#D7B158]">
                    Don’t Have the App Yet? · Scan With Your Phone Camera
                  </div>
                  <div className="font-display text-[17px] font-bold text-white leading-tight">
                    Download Betterway Mobile App
                  </div>
                  <ul className="text-[10.5px] text-slate-200 leading-snug space-y-0.5 list-none">
                    <li>
                      <strong className="text-[#D7B158]">Android:</strong> Scan this QR → official download prepares
                      &amp; starts automatically → tap <strong className="text-[#D7B158]">Install</strong>.
                    </li>
                    <li>
                      <strong className="text-[#D7B158]">iPhone:</strong> Scan with Safari → tap{' '}
                      <strong className="text-[#D7B158]">Share → Add to Home Screen</strong> for instant full-screen
                      Betterway OS.
                    </li>
                  </ul>
                  <div className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-[#D7B158]/15 border border-[#D7B158]/50 text-[10px] font-extrabold text-[#D7B158]">
                    {displayAppHost} · Official Direct Download
                  </div>
                </div>
              </div>
            </div>

            {/* Front Footer */}
            <footer className="bg-[#F1EFE9] border-t border-[#DDD6C6] px-[11mm] py-[2.8mm] flex items-center justify-between gap-3 text-[9.2px] text-[#4A5568]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={12} className="text-[#0E6954] shrink-0" />
                <strong className="text-[#070E1A]">{POSTER_CORP_FOOTER.legal}</strong> · {radiusM}m Geofence + Wi-Fi
                Lock
              </span>
              <span className="font-extrabold text-[#0E6954] whitespace-nowrap">
                Side 1 of 2 · Turn Over for Sign-In, OS Guide &amp; Do’s / Don’ts →
              </span>
            </footer>
          </article>
        )}

        {/* ================= SIDE 2 (BACK): SIGN-IN, OS GUIDE & DO'S / DON'TS ================= */}
        {showBack && (
          <article
            className="bw-a4-sheet"
            aria-label="Side 2 Back — Sign-In Guide, Betterway OS Workflow, and Do's and Don'ts"
          >
            {/* Compact Top Executive Header */}
            <header
              className="text-white px-[12mm] py-[5.5mm] border-b-[4.5px] border-[#D7B158] flex items-center justify-between gap-4"
              style={{
                background: 'linear-gradient(135deg, #070E1A 0%, #0D1B2E 62%, #07332A 100%)',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/betterway-logo-horizontal-dark-transparent.svg"
                alt="Betterway Mortgages"
                className="h-[10mm] w-auto"
              />
              <div className="text-right">
                <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#D7B158]">
                  Staff Quick-Start &amp; Attendance Policy
                </div>
                <div className="text-[10.5px] text-slate-300 mt-0.5">
                  How to Sign In · How to Use Betterway OS · Do’s &amp; Don’ts
                </div>
              </div>
            </header>

            {/* Back Content */}
            <div className="flex-1 px-[11mm] py-[4.8mm] flex flex-col justify-between gap-3">
              {/* Section 01: How to Sign In */}
              <section>
                <div className="flex items-baseline justify-between border-b border-[#DDD6C6] pb-1 mb-2">
                  <div>
                    <div className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-[#8A6518]">
                      Section 01 · Access &amp; Authentication
                    </div>
                    <h2 className="font-display text-[16.5px] font-bold text-[#070E1A] leading-tight">
                      How to Sign In to Betterway OS &amp; Mobile App
                    </h2>
                  </div>
                  <span className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#8A6518]">
                    {POSTER_CORP_FOOTER.osHost}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {POSTER_SIGN_IN_METHODS.map((m) => (
                    <div key={m.title} className="rounded-xl bg-[#F1EFE9] border border-[#DDD6C6] p-3 space-y-1.5">
                      <div className="text-[8.8px] font-extrabold uppercase tracking-[0.1em] text-[#0E6954]">
                        {m.badge}
                      </div>
                      <div className="text-[12px] font-extrabold text-[#070E1A]">{m.title}</div>
                      <ol className="space-y-1 list-none">
                        {m.steps.map((st, idx) => (
                          <li key={st} className="flex items-start gap-2 text-[9.8px] leading-snug text-[#243044]">
                            <span className="w-[15px] h-[15px] rounded-full bg-[#070E1A] text-[#D7B158] text-[8.5px] font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5">
                              {idx + 1}
                            </span>
                            <span>{st}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 02: How to Use Betterway OS */}
              <section>
                <div className="flex items-baseline justify-between border-b border-[#DDD6C6] pb-1 mb-2">
                  <div>
                    <div className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-[#8A6518]">
                      Section 02 · Daily Operations
                    </div>
                    <h2 className="font-display text-[16.5px] font-bold text-[#070E1A] leading-tight">
                      How to Use Betterway OS (Start to Close)
                    </h2>
                  </div>
                  <span className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#8A6518]">
                    Leads → Enquiry → Client (Case Login)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {POSTER_OS_WORKFLOW.map((w) => (
                    <div
                      key={w.num}
                      className="rounded-xl bg-white border border-[#DDD6C6] border-l-[4px] border-l-[#D7B158] p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-[#070E1A] text-[#D7B158] text-[9.5px] font-extrabold">
                            {w.num}
                          </span>
                          <span className="text-[11.5px] font-extrabold text-[#070E1A] truncate">{w.title}</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#0E6954]/10 text-[#0E6954] text-[8.5px] font-extrabold uppercase whitespace-nowrap">
                          {w.tag}
                        </span>
                      </div>
                      <p className="text-[9.8px] leading-snug text-[#4A5568]">{w.detail}</p>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section 03: Do's and Don'ts */}
              <section>
                <div className="flex items-baseline justify-between border-b border-[#DDD6C6] pb-1 mb-2">
                  <div>
                    <div className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-[#8A6518]">
                      Section 03 · Mandatory Standards
                    </div>
                    <h2 className="font-display text-[16.5px] font-bold text-[#070E1A] leading-tight">
                      Attendance &amp; Betterway OS — Do’s and Don’ts
                    </h2>
                  </div>
                  <span className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#8A6518]">
                    Audited Daily · Dubai GST
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {/* Do's */}
                  <div className="rounded-xl border border-[#0E6954]/35 bg-[#FAFEFC] overflow-hidden">
                    <div className="bg-[#0E6954] text-white px-3.5 py-2 flex items-center justify-between text-[10.5px] font-extrabold uppercase tracking-[0.1em]">
                      <span className="inline-flex items-center gap-1.5">
                        <Check size={13} strokeWidth={2.5} /> Do’s — Always Follow
                      </span>
                      <span>{POSTER_DOS.length} Rules</span>
                    </div>
                    <ul className="p-3 space-y-1.5 list-none">
                      {POSTER_DOS.map((r) => (
                        <li key={r.lead} className="flex items-start gap-2 text-[9.6px] leading-snug">
                          <span className="w-[15px] h-[15px] rounded-full bg-[#0E6954]/15 text-[#0E6954] inline-flex items-center justify-center shrink-0 mt-0.5">
                            <Check size={10} strokeWidth={2.5} />
                          </span>
                          <span>
                            <strong className="text-[#070E1A] block">{r.lead}</strong>
                            <span className="text-[#4A5568] text-[9.2px]">{r.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Don'ts */}
                  <div className="rounded-xl border border-[#991B1B]/30 bg-[#FFFBFB] overflow-hidden">
                    <div className="bg-[#991B1B] text-white px-3.5 py-2 flex items-center justify-between text-[10.5px] font-extrabold uppercase tracking-[0.1em]">
                      <span className="inline-flex items-center gap-1.5">
                        <X size={13} strokeWidth={2.5} /> Don’ts — Strictly Prohibited
                      </span>
                      <span>{POSTER_DONTS.length} Rules</span>
                    </div>
                    <ul className="p-3 space-y-1.5 list-none">
                      {POSTER_DONTS.map((r) => (
                        <li key={r.lead} className="flex items-start gap-2 text-[9.6px] leading-snug">
                          <span className="w-[15px] h-[15px] rounded-full bg-[#991B1B]/12 text-[#991B1B] inline-flex items-center justify-center shrink-0 mt-0.5">
                            <X size={10} strokeWidth={2.5} />
                          </span>
                          <span>
                            <strong className="text-[#070E1A] block">{r.lead}</strong>
                            <span className="text-[#4A5568] text-[9.2px]">{r.detail}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>

              {/* Section 04: Mobile App Download + Quick Reference */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#070E1A] text-white border-[1.5px] border-[#D7B158] px-3.5 py-3 flex items-center gap-3.5">
                  <div className="w-[21mm] h-[21mm] shrink-0 rounded-lg bg-white p-1 border border-[#D7B158] flex items-center justify-center">
                    {data?.appDownloadQrDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={data.appDownloadQrDataUrl}
                        alt="Download Betterway Mobile App QR"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Smartphone size={20} className="text-[#070E1A]" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-display text-[13.5px] font-bold text-white">Get Betterway Mobile App</div>
                    <p className="text-[9.3px] text-slate-300 leading-snug">
                      Scan with your phone camera for direct official Android download or iPhone setup.
                    </p>
                    <div className="text-[9.5px] font-extrabold text-[#D7B158]">{displayAppHost}</div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#F1EFE9] border border-[#DDD6C6] px-3.5 py-2.5 flex flex-col justify-center gap-1 text-[9.3px] text-[#243044]">
                  <div className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[#8A6518]">
                    Quick Reference &amp; Office Support
                  </div>
                  <div>
                    <strong className="text-[#070E1A]">Web OS:</strong> {POSTER_CORP_FOOTER.osHost}
                  </div>
                  <div>
                    <strong className="text-[#070E1A]">Client Portal:</strong> {POSTER_CORP_FOOTER.portalHost}
                  </div>
                  <div>
                    <strong className="text-[#070E1A]">Office Wi-Fi:</strong> {ssid} (5 GHz) ·{' '}
                    <strong className="text-[#070E1A]">Duty:</strong> {shiftStart}–{shiftEnd} GST
                  </div>
                  <div>
                    <strong className="text-[#070E1A]">Support:</strong> {POSTER_CORP_FOOTER.supportEmail} ·{' '}
                    {POSTER_CORP_FOOTER.mainPhone}
                  </div>
                </div>
              </div>
            </div>

            {/* Back Footer */}
            <footer className="bg-[#F1EFE9] border-t border-[#DDD6C6] px-[11mm] py-[2.8mm] flex items-center justify-between gap-3 text-[9.2px] text-[#4A5568]">
              <span>
                <strong className="text-[#070E1A]">{POSTER_CORP_FOOTER.legal}</strong> · Internal Staff Asset
              </span>
              <span className="font-extrabold text-[#0E6954] whitespace-nowrap">
                Side 2 of 2 · Duplex Print: Flip on Long Edge (A4 Portrait)
              </span>
            </footer>
          </article>
        )}
      </div>
    </div>
  );
}
