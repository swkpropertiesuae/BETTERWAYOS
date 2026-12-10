'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Users,
  Wifi,
} from '@/components/ui/icons';
import { FixedQrScanner, type QrScanSuccessResult } from '@/components/os/FixedQrScanner';
import { OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';

interface KioskEvent {
  id: string;
  empCode: string;
  staffName: string;
  avatarUrl: string | null;
  eventKind: string;
  dubaiTimeStr: string;
  lateMinutes: number;
}

interface KioskBranch {
  id: string;
  name: string;
  wifi_ssid: string;
  geofence_radius_m: number;
  shift_start_gst: string;
  shift_end_gst?: string;
  grace_minutes: number;
}

interface KioskStatusPayload {
  unlocked: boolean;
  pinConfigured?: boolean;
  kioskEnabled?: boolean;
  kioskLabel?: string;
  token?: string;
  qrDataUrl?: string;
  secondsRemaining?: number;
  todayDubai?: string;
  branch?: KioskBranch;
  events?: KioskEvent[];
}

function formatDubaiClock(date: Date): { time: string; dateStr: string } {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  })
    .format(date)
    .toUpperCase();
  const dateStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dubai',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  return { time, dateStr };
}

export default function StandaloneTabletKioskPage() {
  const [state, setState] = useState<KioskStatusPayload | null>(null);
  const [countdown, setCountdown] = useState(20);
  const [pin, setPin] = useState('');
  const [submittingPin, setSubmittingPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [clock, setClock] = useState<{ time: string; dateStr: string }>({ time: '--:--:--', dateStr: '' });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [welcomeBanner, setWelcomeBanner] = useState<QrScanSuccessResult | null>(null);

  const loadKiosk = useCallback(async () => {
    try {
      const r = await fetch('/api/v1/attendance/kiosk', { cache: 'no-store' });
      if (!r.ok) {
        setCountdown(10);
        return;
      }
      const j = (await r.json()) as KioskStatusPayload;
      setState(j);
      if (j.unlocked) {
        setCountdown(j.secondsRemaining || 20);
      }
    } catch {
      setCountdown(10);
    }
  }, []);

  useEffect(() => {
    void loadKiosk();
  }, [loadKiosk]);

  useEffect(() => {
    setClock(formatDubaiClock(new Date()));
    const id = setInterval(() => setClock(formatDubaiClock(new Date())), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!state?.unlocked) return;
    const id = setInterval(() => setCountdown((p) => (p <= 1 ? 0 : p - 1)), 1000);
    return () => clearInterval(id);
  }, [state?.unlocked]);

  useEffect(() => {
    if (state?.unlocked && countdown === 0) {
      void loadKiosk();
    }
  }, [countdown, loadKiosk, state?.unlocked]);

  useEffect(() => {
    if (!welcomeBanner) return;
    const t = setTimeout(() => setWelcomeBanner(null), 6500);
    return () => clearTimeout(t);
  }, [welcomeBanner]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      /* browser fullscreen optional */
    }
  }

  async function unlockKiosk(e?: React.FormEvent, overridePin?: string) {
    e?.preventDefault();
    const candidate = (overridePin ?? pin).trim();
    if (candidate.length < 4) {
      setPinError('Enter the 4–12 digit Reception Kiosk PIN.');
      return;
    }
    setSubmittingPin(true);
    setPinError('');
    try {
      const r = await fetch('/api/v1/attendance/kiosk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', pin: candidate }),
      });
      const j = (await r.json()) as { ok?: boolean; error?: string };
      if (!r.ok) {
        setPinError(j.error || 'Invalid Reception Kiosk PIN.');
        setPin('');
        return;
      }
      setPin('');
      await loadKiosk();
    } catch {
      setPinError('Unable to reach server. Check Betterway_Mortgage Wi-Fi.');
    } finally {
      setSubmittingPin(false);
    }
  }

  async function lockKiosk() {
    await fetch('/api/v1/attendance/kiosk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'lock' }),
    }).catch(() => undefined);
    setWelcomeBanner(null);
    await loadKiosk();
  }

  function appendDigit(digit: string) {
    setPinError('');
    setPin((prev) => (prev.length >= 12 ? prev : `${prev}${digit}`));
  }

  const branch = state?.branch;
  const ssid = branch?.wifi_ssid || OFFICIAL_OFFICE_WIFI.ssid;
  const shiftStart = branch?.shift_start_gst || OFFICIAL_OFFICE_WIFI.shiftStartGst;
  const shiftEnd = branch?.shift_end_gst || OFFICIAL_OFFICE_WIFI.shiftEndGst;
  const grace = branch?.grace_minutes ?? OFFICIAL_OFFICE_WIFI.graceMinutes;
  const radiusM = branch?.geofence_radius_m || OFFICIAL_OFFICE_WIFI.geofenceRadiusM;

  // LOCKED STATE — Touch-Friendly Reception Tablet PIN Pad
  if (!state?.unlocked) {
    return (
      <main className="min-h-[100dvh] bg-[#070E1A] text-white flex flex-col items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md rounded-3xl border border-white/12 bg-[linear-gradient(160deg,#0b1729,#070e1a)] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex flex-col items-center text-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/betterway-logo-horizontal-dark-transparent.svg"
              alt="Betterway Mortgages LLC"
              className="h-9 w-auto"
            />
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0E6954]/25 border border-[#179373]/40 text-[#9ce2cc] text-[11px] font-bold tracking-wider uppercase">
              <Lock size={12} /> Dedicated Reception Attendance Kiosk
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
              {state?.kioskLabel || 'Oud Metha HQ · Reception Tablet'}
            </h1>
            <div className="text-xs text-slate-300 font-mono-num">
              {clock.dateStr} · {clock.time} GST
            </div>
          </div>

          {state && state.kioskEnabled === false ? (
            <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs text-amber-100 flex items-start gap-2.5">
              <AlertTriangle size={16} className="text-amber-300 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Reception Tablet Kiosk Disabled</div>
                <p className="text-amber-100/80 mt-0.5">
                  An Owner, Office Admin, or HR Manager can re-enable this terminal inside{' '}
                  <code className="font-mono-num">/os/qr-scanner</code>.
                </p>
              </div>
            </div>
          ) : state && state.pinConfigured === false ? (
            <div className="rounded-2xl border border-[#D7B158]/40 bg-[#D7B158]/10 p-4 text-xs text-[#f6e6bc] flex items-start gap-2.5">
              <AlertTriangle size={16} className="text-[#D7B158] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Set Kiosk PIN First</div>
                <p className="text-[#f6e6bc]/85 mt-1 leading-relaxed">
                  No Reception Kiosk PIN has been created yet. Sign into Betterway OS as Owner, Office Admin, or HR, open{' '}
                  <strong>Fixed QR Scanner</strong> (<code className="font-mono-num">/os/qr-scanner</code>), and set a 4–12 digit Kiosk PIN.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void unlockKiosk(e)} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="kiosk-pin-input" className="block text-[11px] font-bold uppercase tracking-wider text-slate-300 text-center">
                  Enter Reception Kiosk PIN
                </label>
                <input
                  id="kiosk-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={12}
                  value={pin}
                  onChange={(e) => {
                    setPinError('');
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 12));
                  }}
                  placeholder="••••••"
                  className="w-full h-12 rounded-2xl bg-white/8 border border-white/15 focus:border-[#D7B158] text-center text-2xl tracking-[0.45em] font-mono-num text-white outline-none px-4"
                />
              </div>

              {pinError && (
                <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200 text-center font-semibold">
                  {pinError}
                </div>
              )}

              {/* Touch Keypad for Wall Tablets */}
              <div className="grid grid-cols-3 gap-2.5">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => appendDigit(d)}
                    className="h-12 rounded-xl bg-white/8 hover:bg-white/15 active:scale-[0.98] border border-white/10 text-lg font-extrabold font-mono-num cursor-pointer transition"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPin('');
                    setPinError('');
                  }}
                  className="h-12 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 text-xs font-bold uppercase tracking-wider text-slate-300 cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => appendDigit('0')}
                  className="h-12 rounded-xl bg-white/8 hover:bg-white/15 active:scale-[0.98] border border-white/10 text-lg font-extrabold font-mono-num cursor-pointer transition"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setPin((p) => p.slice(0, -1))}
                  className="h-12 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 text-xs font-bold uppercase tracking-wider text-slate-300 cursor-pointer"
                >
                  Del
                </button>
              </div>

              <button
                type="submit"
                disabled={submittingPin || pin.length < 4}
                className="w-full h-12 rounded-2xl bg-[#D7B158] hover:bg-[#c8a047] disabled:opacity-50 text-[#070E1A] font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <Unlock size={16} />
                {submittingPin ? 'Verifying Kiosk PIN…' : 'Unlock Reception Attendance Kiosk'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Wifi size={12} className="text-[#179373]" /> {ssid}
            </span>
            <span>Zero OS data exposed · Attendance Only</span>
          </div>
        </div>
      </main>
    );
  }

  // UNLOCKED STATE — Full-Screen Dedicated Reception Attendance Terminal
  return (
    <main className="min-h-[100dvh] bg-[#070E1A] text-white p-4 sm:p-6 lg:p-8 flex flex-col gap-5">
      {/* Kiosk Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/betterway-logo-horizontal-dark-transparent.svg"
            alt="Betterway Mortgages LLC"
            className="h-8 sm:h-9 w-auto shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#D7B158] font-bold truncate">
              {state.kioskLabel || 'Oud Metha HQ · Reception Tablet'}
            </div>
            <div className="text-xs text-slate-300 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span className="inline-flex items-center gap-1">
                <Wifi size={12} className="text-[#179373]" /> <strong>{ssid}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} className="text-[#D7B158]" /> {radiusM}m Geofence
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock size={12} className="text-slate-300" /> Duty {shiftStart}–{shiftEnd} GST (+{grace}m grace)
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-3.5 py-2 rounded-xl bg-white/6 border border-white/12 text-right">
            <div className="font-mono-num text-base sm:text-lg font-extrabold leading-none text-white">{clock.time} GST</div>
            <div className="text-[10px] text-slate-300 mt-0.5">{clock.dateStr}</div>
          </div>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit Full' : 'Full Screen'}</span>
          </button>
          <button
            type="button"
            onClick={() => void lockKiosk()}
            className="px-3.5 py-2.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/35 text-red-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Lock size={14} /> Lock Tablet
          </button>
        </div>
      </header>

      {/* Instant Verified Check-In Flash Banner */}
      {welcomeBanner && (
        <div className="rounded-2xl border-2 border-[#179373] bg-[#0E6954]/30 px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-2xl bg-[#179373] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 size={24} />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#9ce2cc]">
                Morning Check-In Recorded
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-white">
                Welcome, {welcomeBanner.staffName}
              </div>
            </div>
          </div>
          <div className="text-right font-mono-num">
            <div className="text-base font-extrabold text-[#D7B158]">{welcomeBanner.dubaiTimeStr} GST</div>
            <div className="text-xs text-slate-200">{welcomeBanner.lateFlag ? 'Marked Late' : 'On Time'}</div>
          </div>
        </div>
      )}

      {/* Main Split: 20s Rotating Reception QR + Fixed Badge Scanner */}
      <div className="grid lg:grid-cols-12 gap-5 items-start flex-1">
        {/* Left: 20s Rotating Reception QR */}
        <section className="lg:col-span-5 rounded-3xl border border-[#D7B158]/35 bg-[linear-gradient(155deg,#0c1a2e,#070e1a)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode size={18} className="text-[#D7B158]" />
              <h2 className="font-display text-base font-extrabold text-white">Scan with Betterway Mobile App</h2>
            </div>
            <span className="font-mono-num text-xs px-3 py-1 rounded-full bg-[#0E6954]/30 text-[#9ce2cc] border border-[#179373]/45 font-bold">
              Rotates in {countdown}s
            </span>
          </div>

          <div className="bg-white rounded-3xl p-5 flex flex-col items-center justify-center gap-3 shadow-inner">
            {state.qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={state.qrDataUrl}
                alt="Betterway 20-Second Reception QR Code"
                className="w-64 h-64 sm:w-72 sm:h-72 max-w-full h-auto"
              />
            ) : (
              <div className="w-64 h-64 flex items-center justify-center text-slate-600 text-xs font-semibold">
                Generating rotating QR…
              </div>
            )}
            <div className="text-xs text-[#070E1A] font-semibold text-center">
              Open Betterway App → <strong>Check-In</strong> → Point camera here
            </div>
            <div className="text-[11px] font-mono-num text-slate-600 text-center">
              Office Wi-Fi: <strong>{ssid}</strong> · {branch?.name || OFFICIAL_OFFICE_WIFI.branchName}
            </div>
          </div>

          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#D7B158] transition-all duration-1000"
              style={{ width: `${Math.max(5, Math.min(100, (countdown / 20) * 100))}%` }}
            />
          </div>

          <button
            type="button"
            onClick={() => void loadKiosk()}
            className="w-full rounded-xl bg-white/10 hover:bg-white/18 text-white py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} /> Refresh QR Now
          </button>
        </section>

        {/* Right: Fixed Camera + USB/Bluetooth Staff Badge Scanner */}
        <section className="lg:col-span-7 space-y-4">
          <div className="text-[var(--bw-ink)]">
            <FixedQrScanner
              standaloneKiosk
              defaultMode="kiosk_badge_scan"
              autoStartCamera={false}
              onKioskLocked={() => void loadKiosk()}
              onVerified={(res) => {
                setWelcomeBanner(res);
                void loadKiosk();
              }}
            />
          </div>

          {/* Today's Verified Attendance Feed (First/Display Name & Time Only) */}
          <div className="rounded-2xl border border-white/12 bg-white/5 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                <Users size={14} className="text-[#179373]" /> Today&apos;s Verified Check-Ins ({state.todayDubai})
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono-num px-2.5 py-0.5 rounded-full bg-[#0E6954]/35 text-[#9ce2cc] border border-[#179373]/40">
                <ShieldCheck size={12} /> {state.events?.length ?? 0} Recorded
              </span>
            </div>

            {(state.events?.length ?? 0) === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">
                Waiting for morning check-ins. Scan the 20s QR on the left or flash your Staff Badge above.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {(state.events ?? []).slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{ev.staffName}</div>
                      <div className="text-[10.5px] font-mono-num text-slate-400">{ev.empCode}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num font-bold text-[#D7B158]">{ev.dubaiTimeStr}</div>
                      <div className="text-[10px] text-[#9ce2cc] font-semibold">
                        {ev.eventKind === 'CHECK_IN' ? (ev.lateMinutes > 0 ? `Late ${ev.lateMinutes}m` : 'On Time') : ev.eventKind}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
