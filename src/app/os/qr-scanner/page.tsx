'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Users,
  Wifi,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { PageHeader, StaffAvatar, StatusPill } from '@/components/os/UiKit';
import { FixedQrScanner, type QrScanSuccessResult } from '@/components/os/FixedQrScanner';
import { OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';

interface KioskSummary {
  kioskEnabled: boolean;
  kioskLabel: string;
  pinConfigured: boolean;
  kioskPinSetAt: string | null;
  kioskSessionVersion: number;
  fixedWallQrEnabled: boolean;
  fixedWallQrVersion: number;
  fixedWallQrRotatedAt: string | null;
}

interface TerminalPayload {
  token: string;
  qrDataUrl: string;
  staffBadgeToken?: string;
  staffBadgeQrDataUrl?: string;
  fixedWallQrDataUrl?: string | null;
  onOfficeWifiIp?: boolean;
  checkedInToday?: boolean;
  kiosk?: KioskSummary | null;
  secondsRemaining: number;
  todayDubai: string;
  canOperateKiosk?: boolean;
  branch: Record<string, unknown> | null;
  events: Array<Record<string, unknown>>;
}

export default function QrScannerPage() {
  const { user, toast } = useOs();
  const [data, setData] = useState<TerminalPayload | null>(null);
  const [countdown, setCountdown] = useState(20);
  const [kioskFullScreen, setKioskFullScreen] = useState(false);
  const [recentScans, setRecentScans] = useState<QrScanSuccessResult[]>([]);
  const [newPin, setNewPin] = useState('');
  const [kioskLabel, setKioskLabel] = useState('');
  const [savingKiosk, setSavingKiosk] = useState(false);
  const [wifiBusy, setWifiBusy] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/v1/attendance/qr-terminal', { cache: 'no-store' });
      if (r.ok) {
        const j = (await r.json()) as TerminalPayload;
        setData(j);
        setCountdown(j.secondsRemaining || 20);
        if (j.kiosk?.kioskLabel) {
          setKioskLabel((prev) => prev || j.kiosk!.kioskLabel);
        }
      } else {
        setCountdown(10);
      }
    } catch {
      setCountdown(10);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const t = setInterval(() => setCountdown((p) => (p <= 1 ? 0 : p - 1)), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (countdown === 0) void load();
  }, [countdown, load]);

  function handleVerified(res: QrScanSuccessResult) {
    setRecentScans((prev) => [res, ...prev.slice(0, 9)]);
    void load();
  }

  async function handleWifiCheckIn() {
    if (wifiBusy) return;
    setWifiBusy(true);
    try {
      const r = await fetch('/api/v1/attendance/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'wifi_checkin',
          wifiSsid: OFFICIAL_OFFICE_WIFI.ssid,
        }),
      });
      const j = (await r.json()) as {
        error?: string;
        dubaiTimeStr?: string;
        lateMinutes?: number;
        eventKind?: string;
      };
      if (!r.ok) {
        toast(j.error || `Connect to ${OFFICIAL_OFFICE_WIFI.ssid} office Wi-Fi to check in.`, 'err');
        return;
      }
      toast(
        j.eventKind === 'DOOR_REENTRY'
          ? `Office Wi-Fi verified (${j.dubaiTimeStr ?? ''}) — already checked in today.`
          : `Checked in at ${j.dubaiTimeStr ?? ''} GST via ${OFFICIAL_OFFICE_WIFI.ssid} Wi-Fi!`,
      );
      await load();
    } catch {
      toast('Network error while checking in via Office Wi-Fi.', 'err');
    } finally {
      setWifiBusy(false);
    }
  }

  const standaloneKioskUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/kiosk` : 'https://os.betterwaymortgages.ae/kiosk';

  async function updateKioskSettings(patch: Record<string, unknown>, successMsg: string) {
    setSavingKiosk(true);
    try {
      const r = await fetch('/api/v1/attendance/kiosk', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const j = (await r.json()) as { error?: string };
      if (!r.ok) {
        toast(j.error || 'Could not update reception kiosk settings.', 'err');
        return;
      }
      toast(successMsg);
      setNewPin('');
      await load();
    } catch {
      toast('Network error while saving kiosk settings.', 'err');
    } finally {
      setSavingKiosk(false);
    }
  }

  async function copyKioskUrl() {
    try {
      await navigator.clipboard.writeText(standaloneKioskUrl);
      setCopiedUrl(true);
      toast('Standalone Reception Tablet Kiosk URL copied.');
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      toast('Copy failed — copy the URL directly from the box.', 'err');
    }
  }

  return (
    <div
      className={
        kioskFullScreen
          ? 'fixed inset-0 z-[120] bg-[#070E1A] text-white overflow-y-auto p-5 sm:p-8 space-y-6'
          : 'space-y-6'
      }
    >
      {!kioskFullScreen ? (
        <PageHeader
          eyebrow="Final QR Attendance Terminal · Fixed Scanner · Betterway_Mortgage Wi-Fi Lock"
          title="Fixed QR Scanner &"
          accent="Attendance Terminal"
          subtitle="Wall-mounted Reception Kiosk, standalone tablet PIN URL (/kiosk), printable Fixed Wall QR poster, USB desk scanner, and instant Betterway_Mortgage Wi-Fi check-in."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {data?.onOfficeWifiIp && (
                <button
                  type="button"
                  disabled={wifiBusy}
                  onClick={() => void handleWifiCheckIn()}
                  className="bw-btn bw-btn-primary text-xs py-2 min-h-[36px] cursor-pointer disabled:opacity-50"
                >
                  <Wifi size={13} />{' '}
                  {wifiBusy
                    ? 'Checking In…'
                    : data.checkedInToday
                      ? `Wi-Fi Verified · Checked In`
                      : `Check In on ${OFFICIAL_OFFICE_WIFI.ssid} Wi-Fi`}
                </button>
              )}
              {data?.canOperateKiosk && (
                <>
                  <Link href="/os/qr-scanner/poster" className="bw-btn bw-btn-gold text-xs py-2 min-h-[36px] no-underline">
                    <Printer size={13} /> Printable Fixed Wall QR
                  </Link>
                  <Link href="/kiosk" target="_blank" rel="noopener noreferrer" className="bw-btn bw-btn-obsidian text-xs py-2 min-h-[36px] no-underline">
                    <ExternalLink size={13} className="text-[var(--bw-gold-soft)]" /> Standalone Tablet Kiosk
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => setKioskFullScreen(true)}
                className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px]"
              >
                <Maximize2 size={13} /> Full-Screen Kiosk
              </button>
              <Link href="/os/employees?tab=attendance_log" className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px] no-underline">
                <Clock size={13} /> Attendance Log
              </Link>
              <Link href="/os/digital-cards" className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px] no-underline">
                <QrCode size={13} /> Staff Badges &amp; NFC
              </Link>
            </div>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-4">
          <div className="flex items-center gap-3">
            <img src="/brand/betterway-logo-horizontal-dark-transparent.svg" alt="Betterway Mortgages" className="h-9 w-auto" />
            <div>
              <div className="text-xs uppercase tracking-[0.18em] text-[var(--bw-gold-soft)] font-bold">
                Oud Metha Reception · Fixed QR Attendance Kiosk
              </div>
              <div className="text-[11px] text-slate-300">
                Wi-Fi Lock: <strong>{OFFICIAL_OFFICE_WIFI.ssid}</strong> · Gateway {OFFICIAL_OFFICE_WIFI.gatewayIp} · {data?.todayDubai}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setKioskFullScreen(false)}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Minimize2 size={14} /> Exit Kiosk Mode
          </button>
        </div>
      )}

      {/* Office Wi-Fi & Geofence Verification Strip */}
      <div className={`grid sm:grid-cols-4 gap-3 text-xs ${kioskFullScreen ? 'text-white' : ''}`}>
        <div className={`rounded-2xl p-3.5 border ${kioskFullScreen ? 'bg-white/5 border-white/12' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'}`}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)] flex items-center gap-1">
            <Wifi size={11} className="text-[var(--bw-emerald)]" /> Locked Office SSID
          </div>
          <div className="font-mono-num text-sm font-extrabold mt-0.5">{String(data?.branch?.wifi_ssid || OFFICIAL_OFFICE_WIFI.ssid)}</div>
          <div className="text-[10.5px] text-[var(--bw-muted)]">{OFFICIAL_OFFICE_WIFI.protocol} · {OFFICIAL_OFFICE_WIFI.bandChannel}</div>
        </div>
        <div className={`rounded-2xl p-3.5 border ${kioskFullScreen ? 'bg-white/5 border-white/12' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'}`}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">Office Gateway &amp; Subnet</div>
          <div className="font-mono-num text-sm font-extrabold mt-0.5">{OFFICIAL_OFFICE_WIFI.gatewayIp}</div>
          <div className="text-[10.5px] text-[var(--bw-muted)]">LAN {OFFICIAL_OFFICE_WIFI.lanCidr} · Etisalat DNS</div>
        </div>
        <div className={`rounded-2xl p-3.5 border ${kioskFullScreen ? 'bg-white/5 border-white/12' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'}`}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)] flex items-center gap-1">
            <MapPin size={11} className="text-[var(--bw-gold-ink)]" /> GPS Geofence
          </div>
          <div className="font-mono-num text-sm font-extrabold mt-0.5">{String(data?.branch?.geofence_radius_m || OFFICIAL_OFFICE_WIFI.geofenceRadiusM)}m Radius</div>
          <div className="text-[10.5px] text-[var(--bw-muted)]">Office 603, Umm Hurair 2 / Oud Metha</div>
        </div>
        <div className={`rounded-2xl p-3.5 border ${kioskFullScreen ? 'bg-white/5 border-white/12' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'}`}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)] flex items-center gap-1">
            <ShieldCheck size={11} className="text-[var(--bw-emerald)]" /> Today&apos;s Verified Scans
          </div>
          <div className="font-mono-num text-sm font-extrabold mt-0.5">{data?.events?.length ?? 0} Events</div>
          <div className="text-[10.5px] text-[var(--bw-muted)]">
            Duty {String(data?.branch?.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst)}–{String(data?.branch?.shift_end_gst || OFFICIAL_OFFICE_WIFI.shiftEndGst)} GST (+{String(data?.branch?.grace_minutes ?? OFFICIAL_OFFICE_WIFI.graceMinutes)}m grace)
          </div>
        </div>
      </div>

      {/* Main Split: Fixed Scanner + 20s Rotating Reception QR */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          <FixedQrScanner
            canOperateKiosk={Boolean(data?.canOperateKiosk)}
            defaultMode={data?.canOperateKiosk ? 'kiosk_badge_scan' : 'self_qr'}
            autoStartCamera={false}
            onVerified={handleVerified}
          />

          {recentScans.length > 0 && (
            <div className={`rounded-2xl p-4 border space-y-2 ${kioskFullScreen ? 'bg-white/5 border-white/12' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'}`}>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--bw-muted)]">
                Session Verified Check-Ins
              </div>
              {recentScans.map((s, idx) => (
                <div key={`${s.empCode}-${idx}`} className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--bw-line)]/40 last:border-0">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <CheckCircle2 size={13} className="text-[var(--bw-emerald)]" /> {s.staffName}
                  </span>
                  <span className="font-mono-num text-[var(--bw-muted)]">{s.dubaiTimeStr}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          {/* 20-Second Rotating Reception QR Display */}
          <div className="bw-glossy-black p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode size={16} className="text-[var(--bw-gold-soft)]" />
                <h2 className="font-display text-sm font-extrabold text-white">Reception 20s Rotating QR</h2>
              </div>
              <span className="font-mono-num text-xs px-2.5 py-0.5 rounded-full bg-[var(--bw-primary-bright)]/15 text-[var(--bw-primary-bright)] border border-[var(--bw-primary-bright)]/35">
                Rotates in {countdown}s
              </span>
            </div>
            <div className="bg-white rounded-2xl p-4 flex flex-col items-center justify-center gap-2">
              {data?.qrDataUrl ? (
                <img src={data.qrDataUrl} alt="Betterway Office Rotating QR" className="w-52 h-52 max-w-full h-auto" />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-slate-500 text-xs">Loading QR…</div>
              )}
              <div className="text-[10px] font-mono-num text-slate-600 text-center">
                Scan with Betterway Mobile App on <strong>{OFFICIAL_OFFICE_WIFI.ssid}</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="w-full rounded-xl bg-white/10 hover:bg-white/20 text-white py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={12} /> Rotate QR Immediately
            </button>
          </div>

          {/* Personal Signed Staff Badge QR */}
          {data?.staffBadgeQrDataUrl && !kioskFullScreen && (
            <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 flex flex-col sm:flex-row items-center sm:items-start gap-4">
              <div className="bg-white rounded-xl p-2 border border-[var(--bw-line)] shrink-0">
                <img src={data.staffBadgeQrDataUrl} alt="Personal Staff Attendance Badge" className="w-24 h-24" />
              </div>
              <div className="space-y-1 text-xs min-w-0 text-center sm:text-start">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-gold-ink)]">
                  Your Signed Staff Attendance Badge
                </div>
                <div className="font-extrabold text-sm text-[var(--bw-ink)]">{user?.name}</div>
                <div className="font-mono-num text-[11px] text-[var(--bw-muted)]">{user?.empCode} · HMAC-Signed</div>
                <p className="text-[11px] text-[var(--bw-muted)] leading-snug">
                  Flash this badge in front of the Oud Metha Fixed Reception Kiosk camera or USB desk scanner for instant 1-second check-in.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Standalone Reception Tablet Kiosk (PIN & URL) + Printable Fixed Wall QR Control Panel */}
      {data?.canOperateKiosk && !kioskFullScreen && (
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Standalone Tablet Kiosk URL & PIN Control */}
          <div className="lg:col-span-6 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="size-8 rounded-xl bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] flex items-center justify-center">
                  <Lock size={15} />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[var(--bw-ink)]">Standalone Reception Tablet Kiosk</h3>
                  <p className="text-[11px] text-[var(--bw-muted)]">
                    Dedicated PIN-locked URL — no Owner/Admin login left open on the reception tablet.
                  </p>
                </div>
              </div>
              <StatusPill
                label={
                  !data.kiosk?.pinConfigured
                    ? 'PIN Not Set'
                    : data.kiosk?.kioskEnabled
                      ? `Active · Session V${data.kiosk.kioskSessionVersion}`
                      : 'Paused'
                }
                tone={!data.kiosk?.pinConfigured ? 'gold' : data.kiosk?.kioskEnabled ? 'emerald' : 'slate'}
              />
            </div>

            <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <code className="font-mono-num text-[11.5px] font-bold text-[var(--bw-ink)] break-all">
                {standaloneKioskUrl}
              </code>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void copyKioskUrl()}
                  className="bw-btn bw-btn-outline text-[11px] py-1.5 px-2.5 min-h-[32px]"
                >
                  {copiedUrl ? <Check size={12} /> : <Copy size={12} />} {copiedUrl ? 'Copied' : 'Copy URL'}
                </button>
                <Link
                  href="/kiosk"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bw-btn bw-btn-obsidian text-[11px] py-1.5 px-2.5 min-h-[32px] no-underline"
                >
                  <ExternalLink size={12} className="text-[var(--bw-gold-soft)]" /> Open
                </Link>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!/^\d{4,12}$/.test(newPin.trim())) {
                  toast('Enter a 4 to 12 digit numeric PIN.', 'err');
                  return;
                }
                void updateKioskSettings(
                  { pin: newPin.trim(), kioskLabel: kioskLabel.trim() || undefined, kioskEnabled: true },
                  'Reception Tablet Kiosk PIN saved. Existing tablets must unlock with the new PIN.',
                );
              }}
              className="grid sm:grid-cols-2 gap-3"
            >
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">
                  Tablet Label
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={kioskLabel}
                  onChange={(e) => setKioskLabel(e.target.value)}
                  placeholder="Oud Metha HQ · Reception Tablet"
                  className="w-full h-9 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 text-xs text-[var(--bw-ink)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">
                  {data.kiosk?.pinConfigured ? 'Set New Kiosk PIN (4–12 digits)' : 'Create Kiosk PIN (4–12 digits)'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={12}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="e.g. 482910"
                  className="w-full h-9 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 text-xs font-mono-num tracking-widest text-[var(--bw-ink)]"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={savingKiosk || newPin.length < 4}
                  className="bw-btn bw-btn-gold text-xs py-2 min-h-[36px] disabled:opacity-50"
                >
                  <ShieldCheck size={13} /> {savingKiosk ? 'Saving…' : data.kiosk?.pinConfigured ? 'Update Kiosk PIN' : 'Save & Activate Kiosk PIN'}
                </button>
                <button
                  type="button"
                  disabled={savingKiosk}
                  onClick={() =>
                    void updateKioskSettings(
                      { kioskEnabled: !data.kiosk?.kioskEnabled },
                      data.kiosk?.kioskEnabled ? 'Standalone Tablet Kiosk paused.' : 'Standalone Tablet Kiosk enabled.',
                    )
                  }
                  className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px]"
                >
                  {data.kiosk?.kioskEnabled ? 'Pause Kiosk' : 'Enable Kiosk'}
                </button>
                <button
                  type="button"
                  disabled={savingKiosk || !data.kiosk?.pinConfigured}
                  onClick={() =>
                    void updateKioskSettings(
                      { revokeTablets: true },
                      'All reception tablets locked. Re-enter Kiosk PIN to unlock.',
                    )
                  }
                  className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px]"
                >
                  <Lock size={12} /> Lock All Tablets
                </button>
              </div>
            </form>
          </div>

          {/* Printable Fixed Wall QR Poster Control */}
          <div className="lg:col-span-6 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
              <div className="bg-white rounded-2xl p-2.5 border border-[var(--bw-line)] shrink-0 shadow-sm">
                {data.fixedWallQrDataUrl ? (
                  <img
                    src={data.fixedWallQrDataUrl}
                    alt={`Printable Fixed Wall QR V${data.kiosk?.fixedWallQrVersion ?? 1}`}
                    className="w-28 h-28"
                  />
                ) : (
                  <div className="w-28 h-28 flex items-center justify-center text-[11px] text-slate-500">Loading…</div>
                )}
              </div>
              <div className="space-y-1.5 text-xs min-w-0 flex-1 text-center sm:text-start">
                <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[var(--bw-ink)]">Printable Fixed Wall QR Poster</h3>
                  <StatusPill
                    label={
                      data.kiosk?.fixedWallQrEnabled
                        ? `Active · V${data.kiosk?.fixedWallQrVersion ?? 1}`
                        : `Paused · V${data.kiosk?.fixedWallQrVersion ?? 1}`
                    }
                    tone={data.kiosk?.fixedWallQrEnabled ? 'emerald' : 'gold'}
                  />
                </div>
                <p className="text-[11.5px] text-[var(--bw-muted)] leading-relaxed">
                  Double-sided A4 duplex reception poster — <strong>Side 1</strong> carries the signed Fixed Wall QR &amp; branded Mobile App QR (<code>/app</code>), and <strong>Side 2</strong> covers Sign-In, OS Workflow &amp; Do’s / Don’ts.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--bw-line)]">
              <Link
                href="/os/qr-scanner/poster"
                className="bw-btn bw-btn-gold text-xs py-2 min-h-[36px] no-underline"
              >
                <Printer size={13} /> Print Double-Sided A4 Poster / PDF
              </Link>
              <button
                type="button"
                disabled={savingKiosk}
                onClick={() =>
                  void updateKioskSettings(
                    { fixedWallQrEnabled: !data.kiosk?.fixedWallQrEnabled },
                    data.kiosk?.fixedWallQrEnabled ? 'Fixed Wall QR check-in paused.' : 'Fixed Wall QR check-in enabled.',
                  )
                }
                className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px]"
              >
                {data.kiosk?.fixedWallQrEnabled ? 'Pause Wall QR' : 'Enable Wall QR'}
              </button>
              <button
                type="button"
                disabled={savingKiosk}
                onClick={() => {
                  if (
                    window.confirm(
                      'Rotate Fixed Wall QR? Previously printed posters will stop working immediately until you print the new version.',
                    )
                  ) {
                    void updateKioskSettings(
                      { rotateWallQr: true, fixedWallQrEnabled: true },
                      'Fixed Wall QR rotated! Print the new poster from Printable Fixed Wall QR.',
                    );
                  }
                }}
                className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px]"
              >
                <RefreshCw size={12} /> Rotate &amp; Revoke Old Poster
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Today's Feed */}
      {!kioskFullScreen && (
        <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold flex items-center gap-1.5">
              <Users size={15} className="text-[var(--bw-emerald)]" /> Today&apos;s Live Verified Attendance ({data?.todayDubai})
            </h3>
            <StatusPill label={`${data?.events?.length ?? 0} Recorded`} tone="emerald" />
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {(data?.events ?? []).slice(0, 12).map((ev) => {
              const u = ev.users as { name?: string; avatar_url?: string } | null;
              return (
                <div key={String(ev.id)} className="rounded-xl border border-[var(--bw-line)] p-3 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StaffAvatar
                      name={u?.name || String(ev.emp_code)}
                      avatarUrl={u?.avatar_url}
                      initials={String(ev.emp_code).slice(-2)}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="font-bold truncate">{u?.name || String(ev.emp_code)}</div>
                      <div className="text-[10.5px] text-[var(--bw-muted)] truncate">{String(ev.note || ev.source)}</div>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <StatusPill label={String(ev.event_kind)} tone={String(ev.event_kind) === 'CHECK_IN' ? 'emerald' : 'navy'} />
                    <div className="font-mono-num text-[10.5px] font-bold mt-1">{String(ev.dubai_time_str)}</div>
                  </div>
                </div>
              );
            })}
            {(data?.events?.length ?? 0) === 0 && (
              <div className="sm:col-span-2 lg:col-span-3 py-8 text-center text-xs text-[var(--bw-muted)]">
                No check-ins recorded yet today. Scan the 20s Reception QR or flash a Staff Badge on the Fixed Scanner above.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
