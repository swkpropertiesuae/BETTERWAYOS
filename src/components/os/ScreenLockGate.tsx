'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Clock, Lock, ShieldCheck } from '@/components/ui/icons';
import { QrCodeScanLogin } from '@/components/ui/qr-code-scan-login';
import { LogoAmbientBackground } from './LogoAmbientBackground';
import type { SessionUser } from '@/lib/domain/types';

export const LOCK_OS_EVENT = 'bw:lock-os';
export const SCREEN_TIME_UPDATE_EVENT = 'bw:screen-time-update';

export interface LiveScreenTimeState {
  activeSeconds: number;
  unlockCount: number;
  qrScanCount: number;
  locked: boolean;
}

export function formatShortDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}m`;
}

/**
 * Global OS Screen-Time Tracker & QR Lock/Unlock Gate.
 * - Sends active foreground heartbeats every 60s when unlocked & tab is visible.
 * - Lets users lock the OS anytime (via top bar Lock button or idle timeout) and unlock via QR Code Scan (or password fallback).
 * - Persists every check-in, unlock, lock & screen-time total in the database across all devices.
 */
export function ScreenLockGate({ user, demoMode = false }: { user: SessionUser | null; demoMode?: boolean }) {
  const pathname = usePathname() || '/os';
  const isOsWorkspace = pathname.startsWith('/os') && !pathname.startsWith('/os/qr-approve');
  const [locked, setLocked] = useState(false);
  const [activeSeconds, setActiveSeconds] = useState(0);
  const [unlockCount, setUnlockCount] = useState(1);
  const [qrScanCount, setQrScanCount] = useState(0);
  const [idleLimitMin, setIdleLimitMin] = useState<number>(30); // 0 = disabled
  const lastActivityRef = useRef<number>(Date.now());
  const lockedRef = useRef(false);
  const metricsRef = useRef({ activeSeconds: 0, unlockCount: 1, qrScanCount: 0 });
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    lockedRef.current = locked;
  }, [locked]);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    metricsRef.current = { activeSeconds, unlockCount, qrScanCount };
  }, [activeSeconds, unlockCount, qrScanCount]);

  const broadcast = useCallback((next: LiveScreenTimeState) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent<LiveScreenTimeState>(SCREEN_TIME_UPDATE_EVENT, { detail: next }));
  }, []);

  const syncFromServer = useCallback(async () => {
    if (!user || !isOsWorkspace) return;
    try {
      const res = await fetch('/api/v1/attendance/screen-time', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        today?: { activeSeconds?: number; unlockCount?: number; qrScanCount?: number } | null;
      };
      const secs = Number(data.today?.activeSeconds ?? 0);
      const unlocks = Number(data.today?.unlockCount ?? 1);
      const qrs = Number(data.today?.qrScanCount ?? 0);
      metricsRef.current = { activeSeconds: secs, unlockCount: unlocks, qrScanCount: qrs };
      setActiveSeconds(secs);
      setUnlockCount(unlocks);
      setQrScanCount(qrs);
      broadcast({ activeSeconds: secs, unlockCount: unlocks, qrScanCount: qrs, locked: lockedRef.current });
    } catch {
      /* ignore */
    }
  }, [user, isOsWorkspace, broadcast]);

  // Initial load & restore persisted lock state
  useEffect(() => {
    if (!user || !isOsWorkspace) {
      setLocked(false);
      return;
    }
    try {
      if (window.sessionStorage.getItem('bw_os_screen_locked') === '1') {
        setLocked(true);
      }
      const savedIdle = Number(window.localStorage.getItem('bw_os_idle_lock_min') ?? '30');
      if (Number.isFinite(savedIdle) && savedIdle >= 0) setIdleLimitMin(savedIdle);
    } catch {
      /* ignore */
    }
    void syncFromServer();
  }, [user, isOsWorkspace, syncFromServer]);

  const triggerLock = useCallback(
    async (method: 'manual' | 'idle' = 'manual') => {
      if (!user || !isOsWorkspace || lockedRef.current) return;
      lockedRef.current = true;
      setLocked(true);
      try {
        window.sessionStorage.setItem('bw_os_screen_locked', '1');
      } catch {
        /* ignore */
      }
      const m = metricsRef.current;
      broadcast({ activeSeconds: m.activeSeconds, unlockCount: m.unlockCount, qrScanCount: m.qrScanCount, locked: true });
      await fetch('/api/v1/attendance/screen-time', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'lock', method, page: pathnameRef.current }),
      }).catch(() => undefined);
    },
    [user, isOsWorkspace, broadcast],
  );

  const completeUnlock = useCallback(
    async (method: 'qr' | 'password') => {
      if (!user) return;
      lockedRef.current = false;
      setLocked(false);
      lastActivityRef.current = Date.now();
      try {
        window.sessionStorage.removeItem('bw_os_screen_locked');
      } catch {
        /* ignore */
      }
      const res = await fetch('/api/v1/attendance/screen-time', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'unlock', method, page: pathnameRef.current }),
      }).catch(() => null);
      const m = metricsRef.current;
      if (res?.ok) {
        const d = (await res.json()) as { record?: { activeSeconds?: number; unlockCount?: number; qrScanCount?: number } };
        const secs = Number(d.record?.activeSeconds ?? m.activeSeconds);
        const unlocks = Number(d.record?.unlockCount ?? m.unlockCount + 1);
        const qrs = Number(d.record?.qrScanCount ?? m.qrScanCount);
        metricsRef.current = { activeSeconds: secs, unlockCount: unlocks, qrScanCount: qrs };
        setActiveSeconds(secs);
        setUnlockCount(unlocks);
        setQrScanCount(qrs);
        broadcast({ activeSeconds: secs, unlockCount: unlocks, qrScanCount: qrs, locked: false });
      } else {
        const nextUnlocks = m.unlockCount + 1;
        metricsRef.current = { ...m, unlockCount: nextUnlocks };
        setUnlockCount(nextUnlocks);
        broadcast({ activeSeconds: m.activeSeconds, unlockCount: nextUnlocks, qrScanCount: m.qrScanCount, locked: false });
      }
    },
    [user, broadcast],
  );

  // Listen for manual lock button events from OsShell
  useEffect(() => {
    const h = () => void triggerLock('manual');
    window.addEventListener(LOCK_OS_EVENT, h);
    return () => window.removeEventListener(LOCK_OS_EVENT, h);
  }, [triggerLock]);

  // Track user pointer/keyboard activity for idle auto-lock
  useEffect(() => {
    if (!user || !isOsWorkspace) return;
    const mark = () => {
      lastActivityRef.current = Date.now();
    };
    const evs = ['pointerdown', 'keydown', 'scroll'] as const;
    evs.forEach((ev) => window.addEventListener(ev, mark, { passive: true }));
    return () => evs.forEach((ev) => window.removeEventListener(ev, mark));
  }, [user, isOsWorkspace]);

  // 1-second local UI ticker + 60-second persisted DB heartbeat + idle check (stable interval using refs)
  useEffect(() => {
    if (!user || !isOsWorkspace) return;
    let accumulated = 0;
    const iv = setInterval(() => {
      if (lockedRef.current) return;
      if (document.visibilityState !== 'visible') return;

      if (idleLimitMin > 0 && Date.now() - lastActivityRef.current > idleLimitMin * 60_000) {
        void triggerLock('idle');
        return;
      }

      accumulated += 1;
      const nextSecs = metricsRef.current.activeSeconds + 1;
      metricsRef.current = { ...metricsRef.current, activeSeconds: nextSecs };
      setActiveSeconds(nextSecs);
      if (nextSecs % 15 === 0) {
        broadcast({
          activeSeconds: nextSecs,
          unlockCount: metricsRef.current.unlockCount,
          qrScanCount: metricsRef.current.qrScanCount,
          locked: false,
        });
      }

      if (accumulated >= 60) {
        const delta = accumulated;
        accumulated = 0;
        void fetch('/api/v1/attendance/screen-time', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: 'heartbeat', method: 'auto', page: pathnameRef.current, deltaSec: delta }),
        }).catch(() => undefined);
      }
    }, 1000);
    return () => clearInterval(iv);
  }, [user, isOsWorkspace, idleLimitMin, triggerLock, broadcast]);

  if (!user || !locked || !isOsWorkspace) return null;

  const allowQuickDemoUnlock = Boolean(demoMode || user.isDemoAccount);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Betterway OS Screen Lock"
      className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-[#04251d]/94 backdrop-blur-xl overflow-y-auto no-print"
    >
      <LogoAmbientBackground variant="login" enabled />
      <div className="relative z-10 w-full max-w-[460px] max-h-[92dvh] overflow-y-auto rounded-[24px] border border-[#d7b158]/35 bg-white/97 dark:bg-[#0d192b]/95 backdrop-blur-2xl p-5 sm:p-7 shadow-[0_32px_76px_-24px_rgba(0,0,0,0.65)] space-y-4">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
          style={{
            background: 'linear-gradient(90deg, #0e6954 0%, #179373 34%, #d7b158 68%, #070e1a 100%)',
            backgroundSize: '200% 100%',
            animation: 'bwWelcomeBeamSweep 12s ease-in-out infinite',
          }}
        />

        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--bw-line)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/brand/betterway-icon.svg" alt="" className="size-8 object-contain shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-sm font-extrabold text-[var(--bw-ink)] truncate">Betterway OS Locked</div>
              <div className="text-[11px] text-[var(--bw-muted)] truncate">{user.name} · {user.designation}</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bw-gold-tint)] border border-[var(--bw-gold-line)] px-2.5 py-1 text-[10.5px] font-bold text-[var(--bw-gold-deep)] shrink-0">
            <Lock size={11} /> Screen Paused
          </span>
        </div>

        <QrCodeScanLogin
          mode="unlock"
          lockedUserEmail={user.email}
          lockedUserName={user.name}
          screenTimeSummary={formatShortDuration(activeSeconds)}
          unlockCountToday={unlockCount}
          onQrConfirmed={() => {
            void completeUnlock('qr');
          }}
          onQuickSelfUnlock={
            allowQuickDemoUnlock
              ? async () => {
                  await completeUnlock('qr');
                }
              : undefined
          }
          onPasswordSubmit={async (em, pw) => {
            if (em.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
              return `Enter the password for ${user.email} to unlock this workstation.`;
            }
            try {
              const res = await fetch('/api/v1/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: user.email, password: pw }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) return data.error || 'Incorrect password';
              await completeUnlock('password');
              return null;
            } catch {
              return 'Unable to verify password right now.';
            }
          }}
        />

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--bw-line)] text-[11px] text-[var(--bw-muted)]">
          <label className="inline-flex items-center gap-1.5">
            <Clock size={12} /> Auto-lock idle:
            <select
              value={idleLimitMin}
              onChange={(e) => {
                const v = Number(e.target.value);
                setIdleLimitMin(v);
                try {
                  window.localStorage.setItem('bw_os_idle_lock_min', String(v));
                } catch {
                  /* ignore */
                }
              }}
              className="rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--bw-ink)]"
            >
              <option value={10}>10 min</option>
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
              <option value={60}>60 min</option>
              <option value={0}>Off</option>
            </select>
          </label>
          <span className="inline-flex items-center gap-1 text-[var(--bw-primary)] font-semibold">
            <ShieldCheck size={12} /> Usage Audited
          </span>
        </div>
      </div>
    </div>
  );
}
