'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Download, Smartphone, X } from '@/components/ui/icons';
import type { SessionUser } from '@/lib/domain/types';

interface MobileReleaseAsset {
  name: string;
  url: string;
  sizeBytes?: number;
  updatedAt?: string;
}

interface MobileReleaseInfo {
  version: string;
  tag: string;
  title: string;
  notes: string;
  publishedAt: string;
  releaseUrl: string;
  commitSha?: string;
  source: 'webhook' | 'github' | 'fallback';
  assets: {
    androidApk: MobileReleaseAsset | null;
    androidAab: MobileReleaseAsset | null;
    iosIpa: MobileReleaseAsset | null;
    iosSim: MobileReleaseAsset | null;
  };
}

const DISMISS_STORAGE_KEY = 'bw_dismissed_mobile_release_v1';

function buildReleaseKey(r: MobileReleaseInfo): string {
  return `${r.version}|${r.publishedAt}|${r.commitSha || ''}|${r.assets.androidApk?.name || ''}|${r.assets.iosIpa?.name || ''}`;
}

/**
 * Live in-OS notification banner for Betterway Mobile App (Android APK & iOS IPA) updates.
 * Automatically detects whenever a green-tick merge publishes a fresh release to GitHub Releases / DB,
 * surfaces a sleek non-intrusive card with 1-click APK download + Mobile Studio link, and stays quiet
 * once dismissed until the next newer build arrives.
 */
export function MobileUpdateNotifier({ user }: { user: SessionUser | null }) {
  const pathname = usePathname() || '';
  const isOsRoute = pathname.startsWith('/os');
  const [release, setRelease] = useState<MobileReleaseInfo | null>(null);
  const [visible, setVisible] = useState(false);

  const checkRelease = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/public/mobile-release', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; release?: MobileReleaseInfo };
      const rel = data.release;
      if (!rel) return;

      // Only pop the update notification if there is a real published build (not static offline fallback)
      const hasRealBuild =
        rel.source !== 'fallback' || Boolean(rel.assets?.androidApk || rel.assets?.iosIpa);
      if (!hasRealBuild) return;

      const key = buildReleaseKey(rel);
      let dismissedKey = '';
      try {
        dismissedKey = window.localStorage.getItem(DISMISS_STORAGE_KEY) || '';
      } catch {
        /* ignore */
      }

      setRelease(rel);
      if (dismissedKey !== key) {
        setVisible(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!user || !isOsRoute) return;
    const initialTimer = setTimeout(() => {
      void checkRelease();
    }, 2200);
    const interval = setInterval(() => {
      void checkRelease();
    }, 15 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkRelease();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, isOsRoute, checkRelease]);

  const dismiss = () => {
    if (release) {
      try {
        window.localStorage.setItem(DISMISS_STORAGE_KEY, buildReleaseKey(release));
      } catch {
        /* ignore */
      }
    }
    setVisible(false);
  };

  if (!user || !isOsRoute || !visible || !release) return null;

  const platforms = [
    release.assets.androidApk ? 'Android APK' : null,
    release.assets.iosIpa ? 'iOS IPA' : null,
  ]
    .filter(Boolean)
    .join(' · ') || 'Android & iOS';

  const publishedLabel = (() => {
    const d = new Date(release.publishedAt);
    return Number.isNaN(d.getTime()) ? 'Latest build' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  })();

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 start-4 z-[85] w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-[#d7b158]/45 bg-[linear-gradient(145deg,#042c22,#074637)]/95 text-white shadow-2xl backdrop-blur-md p-4 no-print"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="size-9 rounded-xl bg-[var(--bw-primary)]/20 border border-[var(--bw-primary)]/40 flex items-center justify-center shrink-0">
            <Smartphone size={17} className="text-[var(--bw-primary-bright)]" />
          </div>
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-gold-soft)]">
              <Bell size={11} /> Mobile App Update Ready
            </div>
            <div className="text-xs font-extrabold truncate">
              Betterway v{release.version} ({platforms})
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss mobile app update notice"
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      <p className="mt-2 text-[11px] text-slate-300 leading-relaxed">
        Updated automatically on <strong className="text-white">{publishedLabel}</strong> from the latest verified merge. Download the latest Android APK or iOS IPA to stay in sync.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {release.assets.androidApk ? (
          <a
            href={release.assets.androidApk.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={dismiss}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bw-primary)] hover:bg-[var(--bw-primary-mid)] text-white px-3 py-1.5 text-[11px] font-bold transition"
          >
            <Download size={12} /> Download APK
          </a>
        ) : null}
        <Link
          href="/os/utilities?tab=mobile"
          onClick={dismiss}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bw-gold)] text-[var(--bw-panel)] px-3 py-1.5 text-[11px] font-bold hover:opacity-95 transition"
        >
          <Smartphone size={12} /> Open Mobile Downloads
        </Link>
        <button
          type="button"
          onClick={dismiss}
          className="text-[11px] text-slate-400 hover:text-white px-2 py-1 cursor-pointer"
        >
          Later
        </button>
      </div>
    </div>
  );
}
