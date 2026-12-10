'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { MotionConfig } from 'motion/react';
import {
  ArrowRight,
  Building2,
  Calculator,
  ChevronDown,
  FileCheck2,
  Landmark,
  Lock,
  QrCode,
  ShieldCheck,
  Users,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { LogoAmbientBackground } from '@/components/os/LogoAmbientBackground';
import { QrCodeScanLogin } from '@/components/ui/qr-code-scan-login';
import {
  AnimatedInput,
  BottomGradient,
  BoxReveal,
  TechOrbitDisplay,
  type OrbitIconSpec,
} from '@/components/ui/modern-animated-sign-in';
import { BETTERWAY_CORPORATE_IDENTITY, BETTERWAY_SOVEREIGN_ASSETS } from '@/lib/domain/brand-baseline';

const ORBIT_ITEMS: OrbitIconSpec[] = [
  { id: 'banks', label: '24 UAE Partner Banks', icon: <Landmark size={18} />, radius: 132, duration: 24, delay: 0 },
  { id: 'cbuae', label: '2026 CBUAE Compliant', icon: <ShieldCheck size={18} />, radius: 132, duration: 24, delay: 12 },
  { id: 'calc', label: 'CBUAE Eligibility & DBR', icon: <Calculator size={18} />, radius: 205, duration: 34, delay: 4, reverse: true },
  { id: 'docs', label: 'Corporate Document Studio', icon: <FileCheck2 size={18} />, radius: 205, duration: 34, delay: 15, reverse: true },
  { id: 'portal', label: 'Isolated Client Portal', icon: <Lock size={18} />, radius: 205, duration: 34, delay: 25, reverse: true },
  { id: 'dld', label: 'Dubai DLD Trustee Desk', icon: <Building2 size={18} />, radius: 274, duration: 42, delay: 8 },
];

export default function LoginPage() {
  const { demoMode, demoAccounts, switchDemoAccount, refreshUser } = useOs();

  const [mode, setMode] = useState<'password' | 'qr'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [demoOpen, setDemoOpen] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your work email and password.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Invalid work email or password.');
        return;
      }
      try {
        window.sessionStorage.removeItem('bw_os_screen_locked');
      } catch {
        /* ignore */
      }
      await refreshUser();
      let dest = '/os';
      try {
        // eslint-disable-next-line no-control-regex
 const nextParam = (new URLSearchParams(window.location.search).get('next') || '').replace(/[\u0000-\u001f\u007f]/g, '');
        if (nextParam.startsWith('/') && !nextParam.startsWith('//') && !nextParam.includes('\\')) {
          dest = nextParam;
        }
      } catch {
        /* fallback to /os */
      }
      window.location.href = dest;
    } catch {
      setError('Unable to sign in right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-[100dvh] grid lg:grid-cols-2 bg-[#f5f3ee] text-[#0b1320] overflow-x-hidden">
        {/* Left Half — 21st.dev ModernAnimatedSignIn Glossy Institutional Emerald Orbit Stage */}
        <section
          aria-label="Betterway Mortgages brand stage"
          className="relative hidden lg:flex flex-col justify-between overflow-hidden text-white"
          style={{
            background:
              'linear-gradient(166deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 32%, transparent 50%), radial-gradient(70% 70% at 88% 12%, rgba(215,177,88,0.24) 0%, transparent 58%), radial-gradient(65% 75% at 10% 92%, rgba(23,147,115,0.40) 0%, transparent 62%), linear-gradient(145deg, #042b21 0%, #074435 45%, #0c5f4b 78%, #053529 100%)',
          }}
        >
          <LogoAmbientBackground variant="login" enabled />

          {/* Top Animated Emerald -> Gold Perimeter Hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[3px]"
            style={{
              background: 'linear-gradient(90deg, #0e6954 0%, #179373 28%, #d7b158 56%, #ecd9a2 72%, #0e6954 100%)',
              backgroundSize: '220% 100%',
              animation: 'bwWelcomeBeamSweep 12s ease-in-out infinite',
            }}
          />

          {/* Top Subtle Brand Mark */}
          <div className="relative z-20 flex items-center justify-between px-10 pt-8">
            <img
              src={BETTERWAY_SOVEREIGN_ASSETS.headerDark}
              alt="Betterway Mortgages"
              className="h-9 w-auto object-contain"
            />
            <span className="rounded-full border border-[#d7b158]/40 bg-white/10 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#ecd9a2] backdrop-blur-md">
              Dubai · UAE
            </span>
          </div>

          {/* Center 21st.dev TechOrbitDisplay + Glossy Sculpted Logo Medallion */}
          <div className="relative z-10 flex-1 flex items-center justify-center min-h-[480px]">
            <TechOrbitDisplay
              iconsArray={ORBIT_ITEMS}
              centerContent={
                <div className="flex flex-col items-center gap-4">
                  <div
                    className="grid size-24 place-items-center rounded-[26px] border border-[#d7b158]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_24px_48px_-14px_rgba(0,0,0,0.65)]"
                    style={{
                      background:
                        'linear-gradient(160deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.03) 45%, transparent 52%), linear-gradient(145deg, #10765e 0%, #074435 55%, #04281f 100%)',
                    }}
                  >
                    <img
                      src={BETTERWAY_SOVEREIGN_ASSETS.iconMark}
                      alt="Betterway Mortgages Emblem"
                      className="size-15 object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="font-display text-2xl font-bold tracking-[-0.03em] text-white">
                      Betterway <span className="font-editorial italic font-normal text-[#ecd9a2]">OS</span>
                    </div>
                    <p className="text-[12.5px] text-emerald-100/80 max-w-[260px]">
                      Institutional UAE Mortgage Operations
                    </p>
                  </div>
                </div>
              }
            />
          </div>

          {/* Minimal Institutional Footer */}
          <div className="relative z-20 flex items-center justify-between px-10 pb-8 text-[11px] text-emerald-100/75 border-t border-white/10 pt-5">
            <span>
              DET Licence #{BETTERWAY_CORPORATE_IDENTITY.detLicenceNumber} · DUL {BETTERWAY_CORPORATE_IDENTITY.dulNumber}
            </span>
            <span className="text-[#ecd9a2] font-medium">CBUAE 2026 Aligned</span>
          </div>
        </section>

        {/* Right Half — Ultra-Clean, Uncluttered Sign-In Form */}
        <main className="relative flex flex-col justify-between bg-[#fbfaf7] px-6 py-8 sm:px-12 lg:px-16">
          {/* Mobile Brand Header */}
          <div className="flex items-center justify-between lg:justify-end">
            <img
              src={BETTERWAY_SOVEREIGN_ASSETS.headerLight}
              alt="Betterway Mortgages"
              className="h-9 w-auto object-contain lg:hidden"
            />
            <Link
              href="/portal"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0e6954]/25 bg-white px-3.5 py-1.5 text-[11.5px] font-semibold text-[#0a4a3e] hover:border-[#d7b158] hover:bg-[#edf7f4] transition no-underline"
            >
              Client Portal <ArrowRight size={13} />
            </Link>
          </div>

          {/* Centered Minimal Form Container */}
          <div className="mx-auto w-full max-w-[400px] py-10 space-y-6">
            <div className="space-y-2">
              <BoxReveal delay={0.04}>
                <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#8a6518]">
                  <span className="inline-block h-3 w-[2px] rounded-full bg-[#d7b158]" aria-hidden />
                  Staff Sign In
                </div>
              </BoxReveal>
              <BoxReveal delay={0.08} width="100%">
                <h1 className="m-0 font-display text-[32px] font-bold tracking-[-0.035em] text-[#07382f] leading-[1.1]">
                  Welcome{' '}
                  <span className="font-editorial italic font-normal text-[#0e6954]">back</span>
                </h1>
              </BoxReveal>
              <BoxReveal delay={0.12} width="100%">
                <p className="m-0 text-[13.5px] text-[#516075]">
                  Sign in with your Betterway work credentials to open the OS.
                </p>
              </BoxReveal>
            </div>

            {/* Clean Mode Switch (Email / QR Check-In) */}
            <div className="grid grid-cols-2 rounded-xl border border-[#dedad0] bg-[#f1efe9] p-1 text-[12px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('password');
                  setError('');
                }}
                className={`rounded-lg py-2 transition cursor-pointer ${
                  mode === 'password'
                    ? 'bg-white text-[#07382f] shadow-sm'
                    : 'text-[#516075] hover:text-[#07382f]'
                }`}
              >
                Work Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('qr');
                  setError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 transition cursor-pointer ${
                  mode === 'qr'
                    ? 'bg-white text-[#07382f] shadow-sm'
                    : 'text-[#516075] hover:text-[#07382f]'
                }`}
              >
                <QrCode size={14} /> QR Check-In
              </button>
            </div>

            {mode === 'password' ? (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <AnimatedInput
                  id="email"
                  label="Work Email"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  placeholder="name@betterwaymortgages.com"
                  autoComplete="email"
                  required
                />
                <AnimatedInput
                  id="password"
                  label="Password"
                  type="password"
                  value={password}
                  onChange={setPassword}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />
                <div className="-mt-2 flex justify-end">
                  <Link
                    href={email.trim() ? `/forgot-password?email=${encodeURIComponent(email.trim())}` : '/forgot-password'}
                    className="text-[12px] font-semibold text-[#0e6954] hover:underline no-underline"
                  >
                    Forgot password?
                  </Link>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#f3c6c3] bg-[#fdf0ef] px-3.5 py-2.5 text-[12.5px] font-medium text-[#9b1f1c]"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="group/btn relative flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-[#d7b158]/45 text-[13.5px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.26),0_14px_28px_-12px_rgba(5,53,41,0.58)] transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, transparent 50%), linear-gradient(135deg, #053529 0%, #0a5543 55%, #0e6954 100%)',
                  }}
                >
                  <span>{busy ? 'Signing in…' : 'Sign In'}</span>
                  <ArrowRight size={15} className="transition-transform group-hover/btn:translate-x-0.5" />
                  <BottomGradient />
                </button>
              </form>
            ) : (
              <div className="rounded-2xl border border-[#dedad0] bg-white p-4 shadow-sm">
                <QrCodeScanLogin
                  mode="signin"
                  onQrConfirmed={() => {
                    try {
                      window.sessionStorage.removeItem('bw_os_screen_locked');
                    } catch {
                      /* ignore */
                    }
                    let dest = '/os';
                    try {
                      // eslint-disable-next-line no-control-regex
 const nextParam = (new URLSearchParams(window.location.search).get('next') || '').replace(/[\u0000-\u001f\u007f]/g, '');
                      if (nextParam.startsWith('/') && !nextParam.startsWith('//') && !nextParam.includes('\\')) {
                        dest = nextParam;
                      }
                    } catch {
                      /* fallback to /os */
                    }
                    window.location.href = dest;
                  }}
                  onPasswordSubmit={async (em, pw) => {
                    try {
                      const res = await fetch('/api/v1/auth/login', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email: em.trim(), password: pw }),
                      });
                      const data = (await res.json().catch(() => ({}))) as { error?: string };
                      if (!res.ok) return data.error || 'Invalid credentials.';
                      try {
                        window.sessionStorage.removeItem('bw_os_screen_locked');
                      } catch {
                        /* ignore */
                      }
                      await refreshUser();
                      let dest = '/os';
                      try {
                        // eslint-disable-next-line no-control-regex
 const nextParam = (new URLSearchParams(window.location.search).get('next') || '').replace(/[\u0000-\u001f\u007f]/g, '');
                        if (nextParam.startsWith('/') && !nextParam.startsWith('//') && !nextParam.includes('\\')) {
                          dest = nextParam;
                        }
                      } catch {
                        /* fallback to /os */
                      }
                      window.location.href = dest;
                      return null;
                    } catch {
                      return 'Unable to sign in right now.';
                    }
                  }}
                />
              </div>
            )}

            {/* Demo Showcase Account: development builds only (it carries the OWNER role). */}
            {process.env.NODE_ENV !== 'production' && (
<div className="pt-3 border-t border-[#e5e1d8] space-y-2.5">
              <div className="rounded-2xl border border-[#d7b158]/45 bg-white p-3.5 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#8a6518]">
                      Interactive Demo Showcase
                    </div>
                    <div className="text-[12px] text-[#516075]">
                      Explore 16 real UAE mortgage Wins, Rescues, Bank Reverts &amp; Loss lessons safely isolated from live staff data.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError('');
                    try {
                      const res = await fetch('/api/v1/auth/demo-account', { method: 'POST' });
                      const data = (await res.json().catch(() => ({}))) as { error?: string; redirectTo?: string };
                      if (!res.ok) {
                        setError(data.error || 'Unable to launch demo account.');
                        return;
                      }
                      try {
                        window.sessionStorage.removeItem('bw_os_screen_locked');
                      } catch {
                        /* ignore */
                      }
                      await refreshUser();
                      window.location.href = data.redirectTo || '/os/demo-scenarios';
                    } catch {
                      setError('Unable to launch Demo Showcase right now.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full rounded-xl border border-[#0e6954]/30 bg-[#edf7f4] hover:bg-[#dfeee9] text-[#07382f] py-2 px-3 text-[12px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <span>Open Full-Scenario Demo Account</span>
                  <ArrowRight size={13} />
                </button>
                <div className="text-[10.5px] font-mono-num text-[#64748b] text-center">
                  demo@betterwaymortgages.com · Isolated Sandbox
                </div>
              </div>

              {demoMode && demoAccounts.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setDemoOpen((v) => !v)}
                    className="flex w-full items-center justify-between rounded-xl px-2 py-2 text-[12px] font-semibold text-[#516075] hover:text-[#07382f] transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Users size={13} className="text-[#0e6954]" />
                      Dev Quick Staff Switcher ({demoAccounts.length})
                    </span>
                    <ChevronDown size={14} className={`transition-transform ${demoOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {demoOpen && (
                    <div className="mt-2 grid grid-cols-1 gap-1.5 max-h-52 overflow-y-auto pr-1">
                      {demoAccounts.map((acc) => (
                        <button
                          key={acc.email}
                          type="button"
                          onClick={() => void switchDemoAccount(acc.email)}
                          className="flex items-center justify-between rounded-xl border border-[#dedad0] bg-white px-3 py-2 text-left text-[12px] hover:border-[#0e6954] hover:bg-[#edf7f4]/50 transition cursor-pointer"
                        >
                          <span className="min-w-0">
                            <span className="block font-bold text-[#07382f] truncate">{acc.name}</span>
                            <span className="block text-[10.5px] text-[#516075] truncate">{acc.designation}</span>
                          </span>
                          <span className="shrink-0 rounded-full bg-[#edf7f4] px-2 py-0.5 text-[10px] font-bold text-[#0a4a3e]">
                            Enter
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            )}
          </div>

          {/* Minimal Clean Footer */}
          <footer className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748b] border-t border-[#e5e1d8] pt-4">
            <span>© {new Date().getFullYear()} Betterway Mortgages LLC · Dubai</span>
            <Link href="/portal" className="font-semibold text-[#0e6954] hover:underline no-underline">
              Track Client Application →
            </Link>
          </footer>
        </main>
      </div>
    </MotionConfig>
  );
}
