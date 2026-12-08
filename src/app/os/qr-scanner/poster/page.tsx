'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from '@/components/ui/icons';
import { OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';

interface AdminKioskPayload {
  fixedWallQrEnabled: boolean;
  fixedWallQrVersion: number;
  fixedWallQrRotatedAt: string | null;
  fixedWallQrRotatedBy: string | null;
  fixedWallQrToken: string;
  fixedWallQrDataUrl: string;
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

export default function PrintableFixedWallQrPosterPage() {
  const [data, setData] = useState<AdminKioskPayload | null>(null);
  const [error, setError] = useState('');
  const [rotating, setRotating] = useState(false);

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

  return (
    <div className="space-y-5 pb-10">
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          body { background: #ffffff !important; color: #070e1a !important; }
          .no-print { display: none !important; }
          .bw-wall-poster-sheet {
            box-shadow: none !important;
            border: 2px solid #070e1a !important;
            margin: 0 auto !important;
            max-width: 100% !important;
            page-break-inside: avoid;
          }
        }
      `}</style>

      {/* Action Toolbar (Hidden when printing) */}
      <div className="no-print rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/os/qr-scanner" className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px] no-underline">
            <ArrowLeft size={14} /> Back to QR Scanner
          </Link>
          <span className="text-xs font-bold text-[var(--bw-muted)]">
            A4 Print-Ready Fixed Wall Attendance QR · Version V{data?.fixedWallQrVersion ?? 1}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            <Printer size={14} /> Print Poster (A4 / Save PDF)
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-2xl border border-red-300 bg-red-50 text-red-900 p-4 text-xs flex items-center gap-2 font-semibold">
          <AlertTriangle size={16} /> {error}
        </div>
      )}

      {data && !data.fixedWallQrEnabled && (
        <div className="no-print rounded-2xl border border-amber-300 bg-amber-50 text-amber-950 p-4 text-xs flex items-center gap-2 font-semibold">
          <AlertTriangle size={16} /> Fixed Wall QR scanning is currently paused. Re-enable it in /os/qr-scanner before mounting this poster.
        </div>
      )}

      {/* Executive Sovereign DIFC A4 Reception Wall Poster */}
      <article className="bw-wall-poster-sheet mx-auto max-w-[760px] rounded-[28px] border-2 border-[#070E1A] bg-white text-[#070E1A] shadow-xl overflow-hidden">
        {/* Top Gold & Obsidian Banner */}
        <div className="bg-[#070E1A] text-white px-8 py-6 border-b-4 border-[#D7B158] flex flex-wrap items-center justify-between gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/betterway-logo-horizontal-dark-transparent.svg"
            alt="Betterway Mortgages LLC"
            className="h-10 w-auto"
          />
          <div className="text-right">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#D7B158]">
              Official Office Attendance Point
            </div>
            <div className="text-xs text-slate-300 mt-0.5">{branchName}</div>
          </div>
        </div>

        {/* Center Hero + Large Scannable Fixed Wall QR */}
        <div className="px-8 py-8 flex flex-col items-center text-center space-y-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#0E6954]/10 border border-[#0E6954]/30 text-[#0E6954] text-xs font-extrabold uppercase tracking-[0.14em]">
              <QrCode size={14} /> Morning Check-In · Scan on Arrival
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#070E1A]">
              Staff Attendance Check-In
            </h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Scan this official reception QR code using the Betterway Mobile App each morning upon arrival.
            </p>
          </div>

          <div className="rounded-3xl border-[3px] border-[#070E1A] bg-white p-5 shadow-md">
            {data?.fixedWallQrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.fixedWallQrDataUrl}
                alt={`Betterway Fixed Wall Attendance QR V${data.fixedWallQrVersion}`}
                className="w-[300px] h-[300px] sm:w-[340px] sm:h-[340px] max-w-full h-auto"
              />
            ) : (
              <div className="w-[300px] h-[300px] flex items-center justify-center text-slate-500 text-sm font-semibold">
                Generating signed Wall QR…
              </div>
            )}
          </div>

          {/* 3-Step Clear Morning Instructions */}
          <div className="grid sm:grid-cols-3 gap-3 w-full pt-2 text-left">
            <div className="rounded-2xl border border-slate-200 bg-[#F1EFE9]/60 p-4 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0E6954]">Step 1 · Office Wi-Fi</div>
              <div className="text-sm font-extrabold text-[#070E1A] flex items-center gap-1.5">
                <Wifi size={14} className="text-[#0E6954] shrink-0" /> {ssid}
              </div>
              <p className="text-xs text-slate-600">Connect your phone to Office Wi-Fi and keep GPS Location enabled.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-[#F1EFE9]/60 p-4 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0E6954]">Step 2 · Open App</div>
              <div className="text-sm font-extrabold text-[#070E1A] flex items-center gap-1.5">
                <QrCode size={14} className="text-[#8A6518] shrink-0" /> Tap Check-In
              </div>
              <p className="text-xs text-slate-600">Open the Betterway Mortgages mobile app (or OS QR Scanner) and point here.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-[#F1EFE9]/60 p-4 space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0E6954]">Step 3 · Verified</div>
              <div className="text-sm font-extrabold text-[#070E1A] flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-[#0E6954] shrink-0" /> Duty {shiftStart}–{shiftEnd} GST
              </div>
              <p className="text-xs text-slate-600">
                Reporting {shiftStart} GST (+{grace} min grace) · Evening {shiftEnd} GST. Auto-posts live check-in card.
              </p>
            </div>
          </div>
        </div>

        {/* Security Verification Footer */}
        <div className="bg-[#F1EFE9] border-t border-slate-200 px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700">
          <div className="inline-flex items-center gap-1.5 font-bold">
            <ShieldCheck size={14} className="text-[#0E6954]" />
            Cryptographically Signed Fixed Wall Poster · Version V{data?.fixedWallQrVersion ?? 1}
          </div>
          <div className="inline-flex items-center gap-1.5 font-mono-num">
            <MapPin size={13} className="text-[#8A6518]" /> Mandatory {radiusM}m Oud Metha Geofence + Wi-Fi Lock
          </div>
        </div>
      </article>
    </div>
  );
}
