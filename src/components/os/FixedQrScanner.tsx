'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  MapPin,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  VideoOff,
  Wifi,
} from '@/components/ui/icons';
import { OFFICIAL_OFFICE_WIFI } from '@/lib/attendance/office-network';

export interface QrScanSuccessResult {
  mode: 'self_qr' | 'kiosk_badge_scan';
  staffName: string;
  empCode: string;
  dubaiTimeStr: string;
  lateFlag?: boolean;
  note?: string;
}

interface FixedQrScannerProps {
  /** Whether the signed-in account can run Reception Fixed Kiosk mode (Owner / Admin / HR). */
  canOperateKiosk?: boolean;
  /** Dedicated standalone reception tablet mode (posts badge scans to /api/v1/attendance/kiosk). */
  standaloneKiosk?: boolean;
  /** Fired if the standalone kiosk cookie was revoked or locked (401). */
  onKioskLocked?: () => void;
  /** Default mode: staff self-scan or fixed reception desk scanning staff badges. */
  defaultMode?: 'self_qr' | 'kiosk_badge_scan';
  /** Start the camera immediately on mount (ideal for dedicated /os/qr-scanner kiosk). */
  autoStartCamera?: boolean;
  /** Callback fired after every verified check-in. */
  onVerified?: (result: QrScanSuccessResult) => void;
}

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

function playVerificationChime(success: boolean) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 880 : 260, ctx.currentTime);
    if (success) {
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.09);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (success ? 0.28 : 0.32));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      void ctx.close().catch(() => undefined);
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.34);
  } catch {
    /* audio optional */
  }
}

export function FixedQrScanner({
  canOperateKiosk = false,
  standaloneKiosk = false,
  onKioskLocked,
  defaultMode = 'self_qr',
  autoStartCamera = false,
  onVerified,
}: FixedQrScannerProps) {
  const effectiveCanKiosk = canOperateKiosk || standaloneKiosk;
  const [scanMode, setScanMode] = useState<'self_qr' | 'kiosk_badge_scan'>(
    standaloneKiosk || (defaultMode === 'kiosk_badge_scan' && effectiveCanKiosk) ? 'kiosk_badge_scan' : 'self_qr',
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    standaloneKiosk || defaultMode === 'kiosk_badge_scan' ? 'user' : 'environment',
  );
  const [usbBuffer, setUsbBuffer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<QrScanSuccessResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [cameraHint, setCameraHint] = useState('Click "Start Fixed Camera" or scan with a USB/Bluetooth QR reader.');
  const [geoState, setGeoState] = useState<{ lat?: number; lng?: number; label: string }>({
    label: 'GPS standby',
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const usbInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<{ token: string; ts: number }>({ token: '', ts: 0 });
  const busyRef = useRef(false);
  const scanModeRef = useRef<'self_qr' | 'kiosk_badge_scan'>(scanMode);

  useEffect(() => {
    scanModeRef.current = scanMode;
    if (cameraActive) {
      setCameraHint(
        scanMode === 'kiosk_badge_scan'
          ? 'Reception Kiosk live — hold employee QR badge steady inside the gold frame.'
          : 'Camera live — point at the 20-second Oud Metha Reception QR code.',
      );
    }
  }, [scanMode, cameraActive]);

  const captureGeo = useCallback(async (): Promise<{ latitude?: number; longitude?: number }> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState({ label: 'Browser GPS unavailable' });
      return {};
    }
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 4500,
          maximumAge: 20_000,
        }),
      );
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      setGeoState({ lat, lng, label: `GPS locked (${lat.toFixed(4)}, ${lng.toFixed(4)})` });
      return { latitude: lat, longitude: lng };
    } catch {
      setGeoState({ label: 'GPS permission needed for geofence' });
      return {};
    }
  }, []);

  const submitScannedToken = useCallback(
    async (rawToken: string) => {
      const clean = rawToken.trim();
      if (!clean) return;
      const now = Date.now();
      if (lastScanRef.current.token === clean && now - lastScanRef.current.ts < 3500) {
        return;
      }
      if (busyRef.current) return;
      busyRef.current = true;
      lastScanRef.current = { token: clean, ts: now };
      setSubmitting(true);
      setErrorMsg('');

      try {
        const coords = await captureGeo();
        const isStaffBadge = clean.startsWith('BWSTAFF:');
        const effectiveAction =
          standaloneKiosk || isStaffBadge || (scanModeRef.current === 'kiosk_badge_scan' && effectiveCanKiosk)
            ? 'kiosk_badge_scan'
            : 'checkin';

        const endpoint = standaloneKiosk ? '/api/v1/attendance/kiosk' : '/api/v1/attendance/checkin';
        const payload = standaloneKiosk
          ? {
              action: 'badge_scan',
              badgeToken: clean,
              wifiSsid: OFFICIAL_OFFICE_WIFI.ssid,
              latitude: coords.latitude,
              longitude: coords.longitude,
            }
          : {
              action: effectiveAction === 'kiosk_badge_scan' ? 'kiosk_badge_scan' : undefined,
              qrToken: clean,
              badgeToken: isStaffBadge ? clean : undefined,
              wifiSsid: OFFICIAL_OFFICE_WIFI.ssid,
              latitude: coords.latitude,
              longitude: coords.longitude,
            };

        const r = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const j = await r.json().catch(() => ({}));
        if (standaloneKiosk && r.status === 401) {
          onKioskLocked?.();
          throw new Error(j.error || 'Reception tablet session locked. Re-enter Kiosk PIN.');
        }
        if (!r.ok) {
          throw new Error(j.error || 'QR verification failed');
        }
        const verified: QrScanSuccessResult = {
          mode: j.mode === 'kiosk_badge_scan' ? 'kiosk_badge_scan' : 'self_qr',
          staffName: j.staff?.name || j.event?.emp_code || 'Verified Team Member',
          empCode: j.staff?.empCode || j.event?.emp_code || '',
          dubaiTimeStr: j.dubaiTimeStr || new Date().toLocaleTimeString(),
          lateFlag: Boolean(j.lateFlag || (typeof j.lateMinutes === 'number' && j.lateMinutes > 0)),
          note:
            j.mode === 'kiosk_badge_scan'
              ? `Fixed Reception Kiosk verified ${j.staff?.name || 'staff'} badge`
              : `Oud Metha QR check-in verified (${OFFICIAL_OFFICE_WIFI.ssid})`,
        };
        setLastResult(verified);
        playVerificationChime(true);
        onVerified?.(verified);
      } catch (err: unknown) {
        playVerificationChime(false);
        setErrorMsg(err instanceof Error ? err.message : 'Unable to verify QR code.');
      } finally {
        setSubmitting(false);
        busyRef.current = false;
      }
    },
    [captureGeo, effectiveCanKiosk, onKioskLocked, onVerified, standaloneKiosk],
  );

  const submitScannedTokenRef = useRef(submitScannedToken);
  useEffect(() => {
    submitScannedTokenRef.current = submitScannedToken;
  }, [submitScannedToken]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (nextFacing: 'environment' | 'user' = facingMode) => {
      stopCamera();
      setErrorMsg('');
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraHint('Camera API unavailable in this browser. Use the USB / Manual QR box below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: nextFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
        setCameraHint(
          scanModeRef.current === 'kiosk_badge_scan'
            ? 'Reception Kiosk live — hold employee QR badge steady inside the gold frame.'
            : 'Camera live — point at the 20-second Oud Metha Reception QR code.',
        );

        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;
        const nativeDetector = DetectorCtor ? new DetectorCtor({ formats: ['qr_code'] }) : null;

        let lastFrameCheck = 0;
        const tick = async (ts: number) => {
          if (!streamRef.current) return;
          if (ts - lastFrameCheck >= 160 && videoRef.current && videoRef.current.readyState >= 2) {
            lastFrameCheck = ts;
            let decoded: string | null = null;

            if (nativeDetector) {
              try {
                const hits = await nativeDetector.detect(videoRef.current);
                if (hits[0]?.rawValue) decoded = hits[0].rawValue;
              } catch {
                /* fallback to jsQR below */
              }
            }

            if (!decoded && canvasRef.current) {
              const video = videoRef.current;
              const canvas = canvasRef.current;
              const w = video.videoWidth || 640;
              const h = video.videoHeight || 480;
              if (w > 0 && h > 0) {
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, w, h);
                  const img = ctx.getImageData(0, 0, w, h);
                  const res = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
                  if (res?.data) decoded = res.data;
                }
              }
            }

            if (decoded && (decoded.startsWith('BWQR-') || decoded.startsWith('BWSTAFF:'))) {
              void submitScannedTokenRef.current(decoded);
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Camera access blocked';
        setCameraHint(`Camera permission needed (${msg}). You can still scan via USB QR reader below.`);
      }
    },
    [facingMode, stopCamera],
  );

  useEffect(() => {
    void captureGeo();
    if (autoStartCamera) {
      void startCamera(facingMode);
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleUsbSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!usbBuffer.trim()) return;
    const token = usbBuffer.trim();
    setUsbBuffer('');
    void submitScannedToken(token);
    usbInputRef.current?.focus();
  }

  return (
    <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] overflow-hidden">
      {/* Header & Mode Switcher */}
      <div className="p-4 border-b border-[var(--bw-line)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="size-9 rounded-xl bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] flex items-center justify-center">
            <ScanLine size={18} />
          </div>
          <div>
            <div className="text-sm font-extrabold text-[var(--bw-ink)] flex items-center gap-2">
              Fixed QR Attendance Scanner
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]">
                Final v2.0
              </span>
            </div>
            <div className="text-[11px] text-[var(--bw-muted)] flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Wifi size={11} className="text-[var(--bw-emerald)]" /> Locked Wi-Fi: <strong>{OFFICIAL_OFFICE_WIFI.ssid}</strong> ({OFFICIAL_OFFICE_WIFI.lanCidr})
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin size={11} className="text-[var(--bw-gold-ink)]" /> {geoState.label}
              </span>
            </div>
          </div>
        </div>

        {standaloneKiosk ? (
          <div className="px-3 py-1.5 rounded-xl bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] text-[11px] font-bold border border-[var(--bw-gold)]/30">
            Reception Tablet · Badge Scanner
          </div>
        ) : (
          <div className="flex items-center gap-1.5 bg-[var(--bw-soft)] p-1 rounded-xl border border-[var(--bw-line)]">
            <button
              type="button"
              onClick={() => setScanMode('self_qr')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                scanMode === 'self_qr'
                  ? 'bg-[var(--bw-panel)] text-white'
                  : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
              }`}
            >
              Staff Self-Scan
            </button>
            {canOperateKiosk && (
              <button
                type="button"
                onClick={() => setScanMode('kiosk_badge_scan')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                  scanMode === 'kiosk_badge_scan'
                    ? 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)]'
                    : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                }`}
              >
                Fixed Reception Kiosk
              </button>
            )}
          </div>
        )}
      </div>

      {/* Camera Viewport */}
      <div className="p-4 space-y-4">
        <div className="relative rounded-2xl overflow-hidden bg-[#070E1A] aspect-[16/10] max-h-[340px] w-full flex items-center justify-center border border-white/10">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {/* Corner Target Reticle */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative w-48 h-48 sm:w-56 sm:h-56">
              <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-[var(--bw-gold)] rounded-tl-xl" />
              <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-[var(--bw-gold)] rounded-tr-xl" />
              <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-[var(--bw-gold)] rounded-bl-xl" />
              <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-[var(--bw-gold)] rounded-br-xl" />
              {cameraActive && (
                <div className="absolute inset-x-3 top-1/2 h-0.5 bg-[var(--bw-primary-bright)]/85 shadow-[0_0_12px_rgba(23,147,115,0.85)]" />
              )}
            </div>
          </div>

          {!cameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white space-y-3">
              <div className="size-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-[var(--bw-gold-soft)]">
                <Camera size={26} />
              </div>
              <div className="space-y-1 max-w-sm">
                <div className="text-sm font-extrabold">
                  {scanMode === 'kiosk_badge_scan'
                    ? 'Fixed Reception Kiosk Camera Ready'
                    : 'Live Office QR Camera Ready'}
                </div>
                <p className="text-[11.5px] text-slate-300">{cameraHint}</p>
              </div>
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="bw-btn bw-btn-gold text-xs py-2 px-5"
              >
                <Camera size={14} /> Start Fixed Camera
              </button>
            </div>
          )}

          {cameraActive && (
            <div className="absolute bottom-3 inset-x-3 flex items-center justify-between gap-2">
              <span className="px-3 py-1 rounded-full bg-black/70 text-[11px] font-bold text-white inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[#179373]" />
                {submitting ? 'Verifying QR…' : scanMode === 'kiosk_badge_scan' ? 'Scanning Staff Badges' : 'Scanning Reception QR'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = facingMode === 'environment' ? 'user' : 'environment';
                    setFacingMode(next);
                    void startCamera(next);
                  }}
                  className="px-2.5 py-1 rounded-full bg-black/70 hover:bg-black/85 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={11} /> Flip ({facingMode === 'environment' ? 'Rear' : 'Front'})
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-2.5 py-1 rounded-full bg-black/70 hover:bg-black/85 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <VideoOff size={11} /> Stop
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Fixed USB / Hardware QR Reader Input */}
        <form onSubmit={handleUsbSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <QrCode size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
            <input
              ref={usbInputRef}
              value={usbBuffer}
              onChange={(e) => setUsbBuffer(e.target.value)}
              placeholder={
                scanMode === 'kiosk_badge_scan'
                  ? 'USB Desk Scanner Ready — focus here & scan staff badge (BWSTAFF:BW-00X:...)'
                  : 'USB / Manual QR Token (BWQR-...) — scan or paste and press Enter'
              }
              className="w-full rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] pl-9 pr-3 py-2 text-xs font-mono-num"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !usbBuffer.trim()}
            className="bw-btn bw-btn-obsidian text-xs py-2 px-4 min-h-[36px]"
          >
            <ShieldCheck size={14} className="text-[var(--bw-gold-soft)]" />
            {submitting ? 'Verifying…' : 'Verify QR'}
          </button>
        </form>

        {/* Live Verification Feedback */}
        {lastResult && (
          <div className="rounded-xl border border-[var(--bw-primary-line)]/40 bg-[var(--bw-primary-tint)] p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={18} className="text-[var(--bw-emerald)] shrink-0" />
              <div className="text-xs">
                <div className="font-extrabold text-[var(--bw-primary-ink)]">
                  Verified: {lastResult.staffName} {lastResult.empCode ? `(${lastResult.empCode})` : ''}
                </div>
                <div className="text-[11px] text-[var(--bw-muted)]">{lastResult.note}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 font-mono-num text-xs font-extrabold text-[var(--bw-primary-ink)]">
              <span>{lastResult.dubaiTimeStr}</span>
              {lastResult.lateFlag && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--bw-warning)]/15 text-[var(--bw-warning)] text-[10px]">
                  Late Flag
                </span>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)] p-3 text-xs font-semibold text-[var(--bw-danger)] flex items-start gap-2">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>
    </div>
  );
}
