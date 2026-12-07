'use client';

import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, Smartphone } from '@/components/ui/icons';

/** Google Play listing of the Betterway staff app (package in mobile/app.json). */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.betterwaymortgages.os';

interface ReleaseAsset {
  url: string;
  sizeBytes?: number;
}

/** "Get the Betterway app" card on the OS home: Google Play first, the latest signed APK as a backup. */
export function MobileAppDownloadCard() {
  const [apk, setApk] = useState<ReleaseAsset | null>(null);
  const [version, setVersion] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/public/mobile-release', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { release?: { version?: string; assets?: { androidApk?: ReleaseAsset | null } } } | null) => {
        if (cancelled || !j?.release) return;
        setVersion(j.release.version || '');
        const asset = j.release.assets?.androidApk;
        if (asset?.url?.startsWith('https://')) setApk(asset);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const sizeMb = apk?.sizeBytes ? Math.round(apk.sizeBytes / 1_048_576) : null;

  return (
    <section aria-label="Get the Betterway app" data-bw-guide="home-mobile-app" className="bw-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#074637] text-[#ecd9a2]">
            <Smartphone size={20} />
          </span>
          <div className="min-w-0">
            <div className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-primary)]">
              Mobile app{version ? ` · v${version}` : ''}
            </div>
            <h2 className="m-0 mt-0.5 font-display text-[17px] font-bold tracking-[-0.02em] text-[var(--bw-ink)]">
              Get the Betterway app
            </h2>
            <p className="m-0 text-[12px] text-[var(--bw-muted)]">
              Check in, calls, tasks and approvals on your Android phone. Sign in with your OS email and password.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={PLAY_STORE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#074637] px-3.5 py-2 text-[12.5px] font-bold text-[#ecd9a2] no-underline hover:opacity-90"
          >
            <ExternalLink size={14} />
            Google Play
          </a>
          {apk ? (
            <a
              href={apk.url}
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bw-line)] px-3.5 py-2 text-[12.5px] font-bold text-[var(--bw-ink)] no-underline hover:border-[var(--bw-primary)]"
            >
              <Download size={14} />
              Download APK{sizeMb ? ` (${sizeMb} MB)` : ''}
            </a>
          ) : null}
        </div>
      </div>
    </section>
  );
}
