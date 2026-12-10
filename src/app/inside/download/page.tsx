'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Lock,
  MessageCircle,
  PhoneCall,
  ShieldCheck,
  Smartphone,
} from '@/components/ui/icons';
import { BETTERWAY_WEBSITE_CORP_DATA } from '@/lib/domain/staff';

type DeviceKind = 'android' | 'ios' | 'desktop';
type DownloadStage = 'preparing' | 'downloading' | 'started' | 'ready' | 'unavailable';

interface InsideBuildMeta {
  version: string;
  buildNumber: number;
  hasAndroidApk: boolean;
  sizeLabel: string | null;
}

const INSIDE_APK_ENDPOINT = '/api/v1/public/inside-download';

function detectDeviceKind(): DeviceKind {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  return 'desktop';
}

function formatApkSize(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function BetterwayInsideDownloadPage() {
  const [device, setDevice] = useState<DeviceKind>('desktop');
  const [stage, setStage] = useState<DownloadStage>('preparing');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<InsideBuildMeta & { loaded?: boolean }>({
    version: '',
    buildNumber: 0,
    hasAndroidApk: false,
    sizeLabel: null,
    loaded: false,
  });
  const autoTriggeredRef = useRef(false);

  const triggerDownload = (versionOverride?: string) => {
    const link = document.createElement('a');
    link.href = INSIDE_APK_ENDPOINT;
    link.setAttribute('download', `Betterway-Inside-v${versionOverride || meta.version || 'latest'}.apk`);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  useEffect(() => {
    let active = true;
    const detected = detectDeviceKind();
    setDevice(detected);

    if (typeof window !== 'undefined') {
      const shareUrl = `${window.location.origin}/inside/download`;
      QRCode.toDataURL(shareUrl, {
        width: 220,
        margin: 1,
        color: { dark: '#070E1A', light: '#FFFFFF' },
      })
        .then((url) => {
          if (active) setQrDataUrl(url);
        })
        .catch(() => undefined);
    }

    let startTimer: ReturnType<typeof setTimeout> | null = null;
    let doneTimer: ReturnType<typeof setTimeout> | null = null;

    async function loadMeta() {
      try {
        const res = await fetch('/api/v1/public/inside-release', { cache: 'no-store' });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          release?: {
            version?: string;
            buildNumber?: number;
            hasAndroidApk?: boolean;
            androidSizeBytes?: number | null;
          };
        } | null;

        if (!active) return;

        const rel = json?.release;
        const nextMeta: InsideBuildMeta & { loaded: boolean } = {
          version: rel?.version || '1.0.0',
          buildNumber: typeof rel?.buildNumber === 'number' ? rel.buildNumber : 1,
          hasAndroidApk: Boolean(rel?.hasAndroidApk),
          sizeLabel: formatApkSize(rel?.androidSizeBytes),
          loaded: true,
        };
        setMeta(nextMeta);

        if (detected === 'android') {
          if (!nextMeta.hasAndroidApk) {
            setStage('unavailable');
            return;
          }
          startTimer = setTimeout(() => {
            if (!active || autoTriggeredRef.current) return;
            autoTriggeredRef.current = true;
            setStage('downloading');
            triggerDownload(nextMeta.version);
            doneTimer = setTimeout(() => {
              if (active) setStage('started');
            }, 1800);
          }, 800);
          return;
        }

        startTimer = setTimeout(() => {
          if (active) setStage('ready');
        }, 450);
      } catch {
        if (active) setStage('unavailable');
      }
    }

    void loadMeta();
    return () => {
      active = false;
      if (startTimer) clearTimeout(startTimer);
      if (doneTimer) clearTimeout(doneTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="min-h-[100dvh] flex flex-col justify-between text-white px-4 py-6 sm:px-6 sm:py-10"
      style={{
        background:
          'radial-gradient(72% 55% at 88% 8%, rgba(215,177,88,0.18) 0%, transparent 56%), radial-gradient(65% 65% at 12% 94%, rgba(14,105,84,0.40) 0%, transparent 62%), linear-gradient(155deg, #070E1A 0%, #091827 52%, #05261F 100%)',
      }}
    >
      {/* Top Official Brand Bar */}
      <header className="mx-auto w-full max-w-xl flex items-center justify-between gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/betterway-logo-horizontal-dark-transparent.svg"
          alt="Betterway Mortgages"
          className="h-9 w-auto object-contain"
        />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D7B158]/40 bg-white/10 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#D7B158]">
          <ShieldCheck size={12} /> Standalone Inside App
        </span>
      </header>

      {/* Main Download Card */}
      <main className="mx-auto w-full max-w-xl my-6">
        <section className="rounded-[26px] border border-[#D7B158]/35 bg-[#0A1628]/92 shadow-2xl overflow-hidden">
          <div className="h-[3px] w-full bg-[linear-gradient(90deg,#0E6954_0%,#179373_35%,#D7B158_70%,#0E6954_100%)]" />

          <div className="p-6 sm:p-8 space-y-6">
            {/* App Identity Header */}
            <div className="flex items-center gap-4">
              <div className="size-16 rounded-2xl border border-[#D7B158]/55 bg-[#0E6954] p-2.5 flex items-center justify-center shrink-0 shadow-lg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/betterway-icon.svg"
                  alt="Betterway Inside App Icon"
                  className="size-11 object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-[#D7B158]">
                  WhatsApp-Style Internal &amp; External Comms
                </div>
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-white leading-tight">
                  Betterway Inside
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  <span className="rounded-md bg-[#0E6954]/50 border border-[#179373]/50 px-2 py-0.5 font-semibold text-white">
                    {meta.loaded ? `v${meta.version} · Build ${meta.buildNumber}` : 'Checking latest release…'}
                  </span>
                  {meta.sizeLabel ? <span>Android APK · {meta.sizeLabel}</span> : <span>Android APK &amp; iPhone Safari</span>}
                </div>
              </div>
            </div>

            {/* Feature Pills */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/[0.05] border border-white/10 p-2.5 space-y-1">
                <MessageCircle size={15} className="mx-auto text-[#179373]" />
                <div className="text-[10.5px] font-extrabold text-white">Internal WhatsApp</div>
                <div className="text-[9.5px] text-slate-400">Chats, Groups &amp; Voice</div>
              </div>
              <div className="rounded-xl bg-white/[0.05] border border-white/10 p-2.5 space-y-1">
                <PhoneCall size={15} className="mx-auto text-[#D7B158]" />
                <div className="text-[10.5px] font-extrabold text-white">Cloud PBX &amp; Lines</div>
                <div className="text-[9.5px] text-slate-400">Ext 100–108 &amp; WhatsApp</div>
              </div>
              <div className="rounded-xl bg-white/[0.05] border border-white/10 p-2.5 space-y-1">
                <Lock size={15} className="mx-auto text-[#D7B158]" />
                <div className="text-[10.5px] font-extrabold text-white">Zero-Leak Vault</div>
                <div className="text-[9.5px] text-slate-400">Masked + Screen-Lock</div>
              </div>
            </div>

            {/* ANDROID SECTION */}
            {(device === 'android' || device === 'desktop') && (
              <div className="rounded-2xl border border-[#179373]/40 bg-[#0E6954]/15 p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#D7B158]">
                      Android Phones &amp; Tablets
                    </div>
                    <h2 className="text-base font-extrabold text-white mt-0.5">
                      {stage === 'started'
                        ? 'Download Started — Tap APK to Install'
                        : stage === 'downloading'
                          ? 'Downloading Betterway-Inside.apk…'
                          : 'Download Betterway Inside (.apk)'}
                    </h2>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Installs as its own standalone Android app icon (separate from Betterway OS) with WhatsApp-style tabs, native calls, notifications, and hardware screenshot protection on Lead Vault screens.
                    </p>
                  </div>
                  {stage === 'started' && <CheckCircle2 size={22} className="text-[#179373] shrink-0 mt-0.5" />}
                </div>

                {meta.hasAndroidApk ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setStage('downloading');
                        triggerDownload();
                        setTimeout(() => setStage('started'), 1500);
                      }}
                      className="flex-1 min-w-[210px] h-12 px-5 rounded-xl bg-[#0E6954] hover:bg-[#179373] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer transition"
                    >
                      <Download size={17} />
                      Download Android .apk {meta.sizeLabel ? `(${meta.sizeLabel})` : ''}
                    </button>
                    <Link
                      href="/inside"
                      className="h-12 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 no-underline transition"
                    >
                      Open Web App <ArrowRight size={14} />
                    </Link>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#070E1A]/80 border border-[#D7B158]/35 p-3.5 text-xs text-slate-300 space-y-2">
                    <div className="font-bold text-[#D7B158]">
                      {stage === 'preparing' ? 'Checking latest signed APK package…' : 'APK build is currently publishing to release server.'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="px-3.5 h-8 rounded-lg bg-white/10 text-white font-bold text-[11px] cursor-pointer"
                      >
                        Refresh Status
                      </button>
                      <Link
                        href="/inside"
                        className="px-3.5 h-8 rounded-lg bg-[#0E6954] text-white font-extrabold text-[11px] inline-flex items-center gap-1 no-underline"
                      >
                        Open Betterway Inside Now <ArrowRight size={12} />
                      </Link>
                    </div>
                  </div>
                )}

                {/* Desktop QR Code for instant Android phone scan */}
                {device === 'desktop' && qrDataUrl && (
                  <div className="pt-2 border-t border-white/10 flex items-center gap-4">
                    <div className="p-2 rounded-xl bg-white shrink-0 shadow">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={qrDataUrl} alt="Scan to download Betterway Inside APK" className="size-24" />
                    </div>
                    <div className="text-xs text-slate-300 space-y-1">
                      <div className="font-extrabold text-white flex items-center gap-1.5">
                        <Smartphone size={14} className="text-[#D7B158]" /> Scan with Your Phone Camera
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-300">
                        Scanning on <strong>Android</strong> auto-downloads the <code className="text-[#D7B158]">.apk</code>. Scanning on <strong>iPhone</strong> opens the Safari Home Screen installer.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* IPHONE / SAFARI SECTION */}
            <div
              className={`rounded-2xl border p-5 space-y-3 ${
                device === 'ios'
                  ? 'border-[#D7B158]/60 bg-[#D7B158]/10'
                  : 'border-white/12 bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#D7B158]">
                    iPhone &amp; iPad · Safari Install
                  </div>
                  <h2 className="text-base font-extrabold text-white mt-0.5">
                    Install Betterway Inside from Safari
                  </h2>
                </div>
                <Smartphone size={20} className="text-[#D7B158] shrink-0" />
              </div>
              <ol className="text-xs text-slate-200 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>
                  Tap <strong>Open Betterway Inside in Safari</strong> below and sign in with your Betterway work email.
                </li>
                <li>
                  Tap the <strong>Share</strong> icon (square with upward arrow) at the bottom of Safari.
                </li>
                <li>
                  Tap <strong>Add to Home Screen</strong> → <strong>Add</strong>. It launches full-screen just like WhatsApp.
                </li>
              </ol>
              <div className="pt-1 flex flex-wrap gap-2">
                <Link
                  href="/inside"
                  className="h-11 px-5 rounded-xl bg-[#D7B158] hover:opacity-95 text-[#070E1A] font-extrabold text-xs inline-flex items-center justify-center gap-2 no-underline transition"
                >
                  Open Betterway Inside in Safari <ArrowRight size={14} />
                </Link>
                {device === 'ios' && meta.hasAndroidApk && (
                  <button
                    type="button"
                    onClick={() => triggerDownload()}
                    className="h-11 px-4 rounded-xl bg-white/10 border border-white/15 text-slate-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download size={13} /> Download Android .apk
                  </button>
                )}
              </div>
            </div>

            {/* Quick 3-Step Android Guide */}
            <div className="grid sm:grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#D7B158]">1 · Download</div>
                <div className="text-xs font-bold text-white">Tap .apk File</div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  Download completes in seconds. Tap the notification or open Files → Downloads.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#D7B158]">2 · Allow</div>
                <div className="text-xs font-bold text-white">Install Standalone</div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  Allow install from Chrome if prompted. Installs cleanly alongside Betterway OS.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#D7B158]">3 · Sign In</div>
                <div className="text-xs font-bold text-white">Start Messaging</div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  Sign in once with your Betterway work email to stay logged in like WhatsApp.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Corporate Footer */}
      <footer className="mx-auto w-full max-w-xl text-center text-[11px] text-slate-400 space-y-1">
        <div>
          {BETTERWAY_WEBSITE_CORP_DATA.legalName} · DET Licence {BETTERWAY_WEBSITE_CORP_DATA.detLicence} · DUL{' '}
          {BETTERWAY_WEBSITE_CORP_DATA.dulNumber}
        </div>
        <div className="flex items-center justify-center gap-3">
          <Link href="/app" className="text-[#D7B158] hover:underline no-underline">
            Betterway OS Mobile App
          </Link>
          <span>·</span>
          <Link href="/inside" className="text-[#179373] hover:underline no-underline">
            Open Inside Web
          </Link>
        </div>
      </footer>
    </div>
  );
}
