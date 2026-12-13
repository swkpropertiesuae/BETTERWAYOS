'use client';

import { LiveBridge } from '@/components/os/LiveBridge';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { SessionUser } from '@/lib/domain/types';
import type { RoleCapabilities } from '@/lib/auth/rbac';
import { invalidateApiCache, markClientHydrated, prefetchApi, readCachedJson, setCacheUserId, writeCachedJson } from '@/lib/client-cache';
import {
  applyUiCustomConfigToDom,
  DEFAULT_UI_CONFIG,
  loadUiCustomConfig,
  sanitizeUiConfig,
  saveUiCustomConfig,
  type UiCustomConfig,
} from '@/lib/ui-customizer';
import { CustomiseUiDrawer, FloatingPinnedDock } from './CustomiseUiDrawer';
import { DocumentPreviewStudio } from './DocumentPreviewStudio';
import { LiveKitCallOverlay } from './LiveKitCallOverlay';
import { InsideLiveNotifier } from './InsideLiveNotifier';
import { ScreenLockGate } from './ScreenLockGate';
import { MobileUpdateNotifier } from './MobileUpdateNotifier';
import { AlarmWatcher } from '@/components/office/AlarmWatcher';
import { clearSipSessionData } from '@/lib/sip-store';

interface ToastItem {
  id: string;
  text: string;
  tone: 'ok' | 'err' | 'info';
}

interface DemoAccount {
  id: string;
  name: string;
  email: string;
  role: string;
  designation: string;
  department: string;
  avatarUrl: string | null;
  portraitUrl: string | null;
  initials: string;
}

interface AuthMePayload {
  user: SessionUser | null;
  capabilities: RoleCapabilities | null;
  demoMode: boolean;
  demoAccounts: DemoAccount[];
}

interface OsContextValue {
  user: SessionUser | null;
  capabilities: RoleCapabilities | null;
  demoMode: boolean;
  demoAccounts: DemoAccount[];
  loading: boolean;
  dark: boolean;
  rtl: boolean;
  toggleDark: () => void;
  toggleRtl: () => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
  switchDemoAccount: (email: string) => Promise<void>;
  toast: (text: string, tone?: 'ok' | 'err' | 'info') => void;
  uiConfig: UiCustomConfig;
  setUiConfig: (next: UiCustomConfig) => void;
  resetUiConfig: () => void;
  customizerOpen: boolean;
  setCustomizerOpen: (open: boolean) => void;
  /** Only the Owner customises the OS; their theme and layout apply to every account. */
  canCustomise: boolean;
  /** Visual Guide (? on every section & box + visual walkthrough) — available to every account. */
  guideMode: boolean;
  toggleGuideMode: () => void;
  setGuideMode: (next: boolean) => void;
}

const OsContext = createContext<OsContextValue | null>(null);

export function OsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isClientPortalRoute = Boolean(pathname?.startsWith('/portal'));
  const isStandaloneInsideRoute = Boolean(pathname === '/inside' || pathname?.startsWith('/inside/'));
  const [user, setUser] = useState<SessionUser | null>(null);
  const [capabilities, setCapabilities] = useState<RoleCapabilities | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [dark, setDark] = useState(false);
  const [rtl, setRtl] = useState(false);
  const [guideMode, setGuideModeState] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [uiConfig, setUiConfigState] = useState<UiCustomConfig>(DEFAULT_UI_CONFIG);
  const [customizerOpen, setCustomizerOpenState] = useState(false);
  const canCustomise = user?.role === 'OWNER' || user?.role === 'OFFICE_ADMIN';
  const publishTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const publishCompanyUi = useCallback((cfg: UiCustomConfig | null) => {
    if (publishTimer.current) clearTimeout(publishTimer.current);
    publishTimer.current = setTimeout(() => {
      void fetch('/api/v1/office/ui-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: cfg }),
      }).catch(() => undefined);
    }, 450);
  }, []);

  const setUiConfig = useCallback((next: UiCustomConfig) => {
    if (!canCustomise) return;
    const clean = sanitizeUiConfig(next);
    setUiConfigState(clean);
    saveUiCustomConfig(clean);
    applyUiCustomConfigToDom(clean);
    publishCompanyUi(clean);
  }, [canCustomise, publishCompanyUi]);

  const resetUiConfig = useCallback(() => {
    if (!canCustomise) return;
    setUiConfigState(DEFAULT_UI_CONFIG);
    saveUiCustomConfig(DEFAULT_UI_CONFIG);
    applyUiCustomConfigToDom(DEFAULT_UI_CONFIG);
    publishCompanyUi(null);
  }, [canCustomise, publishCompanyUi]);

  const setCustomizerOpen = useCallback((open: boolean) => setCustomizerOpenState(open && canCustomise), [canCustomise]);

  // Hard sync: every account (Web & Mobile) runs on the Owner's published theme, menu locks & layout.
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const pull = () => {
      fetch('/api/v1/office/ui-config', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { config?: Partial<UiCustomConfig> | null } | null) => {
          if (!alive) return;
          const cfg = d?.config ? sanitizeUiConfig(d.config) : DEFAULT_UI_CONFIG;
          setUiConfigState(cfg);
          saveUiCustomConfig(cfg);
          applyUiCustomConfigToDom(cfg);
        })
        .catch(() => undefined);
    };
    pull();
    const onVisible = () => {
      if (document.visibilityState === 'visible') pull();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user]);

  const toast = useCallback((text: string, tone: 'ok' | 'err' | 'info' = 'ok') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/auth/me', { cache: 'no-store' });
      // A server hiccup (5xx, Cloudflare error page) is not a sign-out: keep the current user and retry later.
      if (!res.ok) {
        invalidateApiCache('/api/v1/auth/me');
        return;
      }
      const data = (await res.json()) as AuthMePayload;
      setCacheUserId(data.user?.id ?? null);
      setUser(data.user ?? null);
      setCapabilities(data.capabilities ?? null);
      setDemoMode(Boolean(data.demoMode));
      setDemoAccounts(data.demoAccounts ?? []);
      if (data.user) {
        writeCachedJson('/api/v1/auth/me', data);
        prefetchApi('/api/v1/dashboard/overview');
        if (data.capabilities?.pipelineScope !== 'NONE') {
          prefetchApi('/api/v1/mortgage-desk');
        }
        if (data.user.isOwner) {
          prefetchApi('/api/v1/executive/overview');
        }
      } else {
        invalidateApiCache('/api/v1/auth/me');
      }
    } catch {
      invalidateApiCache('/api/v1/auth/me');
      /* offline: keep whoever is signed in; the next refresh settles it */
    } finally {
      setLoading(false);
    }
  }, []);

  // Re-check the session every 30 minutes and when the tab comes back: picks up role changes and password resets,
  // and slides the session cookie forward so an open tab is not signed out mid-shift.
  useEffect(() => {
    let last = Date.now();
    const maybeRefresh = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 5 * 60_000) return;
      last = Date.now();
      void refreshUser();
    };
    const timer = window.setInterval(() => {
      last = 0;
      maybeRefresh();
    }, 30 * 60_000);
    document.addEventListener('visibilitychange', maybeRefresh);
    window.addEventListener('focus', maybeRefresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', maybeRefresh);
      window.removeEventListener('focus', maybeRefresh);
    };
  }, [refreshUser]);

  const prefsHydratedRef = React.useRef(false);

  useEffect(() => {
    markClientHydrated();
    const savedDark = false;
    let savedRtl = false;
    try {
      // The app has one light theme. Clear any dark setting saved by an earlier version.
      window.localStorage.removeItem('bw.theme.dark');
      savedRtl = window.localStorage.getItem('bw.dir.rtl') === '1';
      setDark(savedDark);
      setRtl(savedRtl);
      setGuideModeState(window.localStorage.getItem('bw.guide.mode') === '1');
    } catch {
      /* ignore */
    }
    document.documentElement.classList.toggle('dark', savedDark);
    document.documentElement.dataset.theme = savedDark ? 'dark' : 'light';
    document.documentElement.dir = savedRtl ? 'rtl' : 'ltr';
    const savedUi = loadUiCustomConfig();
    setUiConfigState(savedUi);
    applyUiCustomConfigToDom(savedUi);
    const cached = readCachedJson<AuthMePayload>('/api/v1/auth/me', 300_000);
    if (cached?.user) {
      setUser(cached.user);
      setCapabilities(cached.capabilities ?? null);
      setDemoMode(Boolean(cached.demoMode));
      setDemoAccounts(cached.demoAccounts ?? []);
      setLoading(false);
    }
    void refreshUser();
  }, [refreshUser]);

  const setGuideMode = useCallback((next: boolean) => {
    setGuideModeState(next);
    try {
      window.localStorage.setItem('bw.guide.mode', next ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, []);

  const toggleGuideMode = useCallback(() => {
    setGuideModeState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('bw.guide.mode', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.bwGuide = guideMode ? 'on' : 'off';
  }, [guideMode]);

  useEffect(() => {
    if (!prefsHydratedRef.current) return;
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try {
      window.localStorage.setItem('bw.theme.dark', dark ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [dark]);

  useEffect(() => {
    if (!prefsHydratedRef.current) return;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem('bw.dir.rtl', rtl ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [rtl]);

  // Mark preferences hydrated AFTER initial dark/rtl effects run so mount/StrictMode never wipes stored values.
  useEffect(() => {
    prefsHydratedRef.current = true;
    return () => {
      prefsHydratedRef.current = false;
    };
  }, []);

  const logout = useCallback(async () => {
    await fetch('/api/v1/auth/logout', { method: 'POST' });
    invalidateApiCache();
    clearSipSessionData();
    try {
      window.sessionStorage.removeItem('bw_os_screen_locked');
    } catch {
      /* ignore */
    }
    setUser(null);
    window.location.href = '/login';
  }, []);

  const switchDemoAccount = useCallback(
    async (email: string) => {
      const res = await fetch('/api/v1/auth/demo-switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast(err.error || 'Unable to switch role', 'err');
        return;
      }
      invalidateApiCache();
      clearSipSessionData();
      try {
        window.sessionStorage.removeItem('bw_os_screen_locked');
      } catch {
        /* ignore */
      }
      await refreshUser();
      toast(`Switched workspace to ${email}`);
      window.location.href = '/os';
    },
    [refreshUser, toast],
  );

  return (
    <OsContext.Provider
      value={{
        user,
        capabilities,
        demoMode,
        demoAccounts,
        loading,
        dark,
        rtl,
        toggleDark: () => setDark(false),
        toggleRtl: () => setRtl((v) => !v),
        refreshUser,
        logout,
        switchDemoAccount,
        toast,
        uiConfig,
        setUiConfig,
        resetUiConfig,
        customizerOpen,
        setCustomizerOpen,
        canCustomise,
        guideMode,
        toggleGuideMode,
        setGuideMode,
      }}
    >
      {children}
      {!isClientPortalRoute && (
        <>
          <LiveBridge userId={user?.id ?? null} />
          <LiveKitCallOverlay user={user} onToast={toast} />
          <DocumentPreviewStudio onToast={toast} />
          {!isStandaloneInsideRoute && (
            <>
              <InsideLiveNotifier user={user} onToast={toast} />
              <ScreenLockGate user={user} demoMode={demoMode} />
              <MobileUpdateNotifier user={user} />
              {user && <AlarmWatcher userId={user.id} />}
              <FloatingPinnedDock
                config={uiConfig}
                canCustomise={canCustomise}
                onChange={setUiConfig}
                onOpenCustomizer={() => setCustomizerOpen(true)}
              />
              {canCustomise && <CustomiseUiDrawer
                open={customizerOpen}
                onClose={() => setCustomizerOpen(false)}
                config={uiConfig}
                onChange={setUiConfig}
                onReset={() => {
                  resetUiConfig();
                  toast('UI theme & layout reset to Betterway default — applied to every account');
                }}
              />}
            </>
          )}
        </>
      )}
      <div
        role="status"
        aria-live="polite"
        className="bw-toast-stack fixed end-3 sm:end-5 z-[140] flex flex-col items-end gap-2 max-w-[calc(100vw-1.5rem)] sm:max-w-sm pointer-events-none no-print"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-4 py-2.5 rounded-2xl text-xs font-bold shadow-xl border backdrop-blur-md break-words ${
              t.tone === 'err'
                ? 'bg-[var(--bw-danger)] text-white border-[var(--bw-danger)]'
                : t.tone === 'info'
                  ? 'bg-white text-[var(--bw-ink)] border-[var(--bw-line-strong)]'
                  : 'bg-white text-[var(--bw-ink)] border-[var(--bw-primary)]/40'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </OsContext.Provider>
  );
}

export function useOs() {
  const ctx = useContext(OsContext);
  if (!ctx) throw new Error('useOs must be used inside OsProvider');
  return ctx;
}
