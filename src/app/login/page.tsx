'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  Landmark,
  Lock,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  TrendingDown,
  UserRound,
  UserPlus,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { GradientWave } from '@/components/ui/gradient-wave';
import { fmtAed, StaffAvatar } from '@/components/os/UiKit';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { PROPOSAL_BANKS } from '@/lib/domain/proposal-rates';
import { trusteeFeeForValue } from '@/lib/domain/proposal-sheet';

// Rates from the Proposal Sheet (salary transfer, lowest fixed rate per bank); EIBOR and base rate from CBUAE.
const LIVE_DUBAI_TICKER = [
  { label: '3M EIBOR', value: `${EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%`, tag: EIBOR_SNAPSHOT.asOfDate },
  { label: 'CBUAE BASE RATE', value: `${EIBOR_SNAPSHOT.baseRatePct.toFixed(2)}%`, tag: 'CBUAE' },
  ...PROPOSAL_BANKS.flatMap((b) => {
    const t = b.profiles.STL;
    return t?.fixedRatePct != null
      ? [{ label: `${b.name.toUpperCase()} ${(t.fixedMonths ?? 0) / 12}Y`, value: `${t.fixedRatePct.toFixed(2)}%`, tag: 'FIXED' }]
      : [];
  }),
  { label: 'MAX LTV (≤ AED 5M)', value: '80% EXPAT · 85% NATIONAL', tag: 'CBUAE' },
];

const DUBAI_PRESETS = [
  { label: 'JVC · 1.4M', price: 1_400_000 },
  { label: 'Dubai Hills · 3.5M', price: 3_500_000 },
  { label: 'Palm · 7.5M', price: 7_500_000 },
];

// Fernly forest green + warm brass brand wave (module constant so WebGL is not rebuilt on re-renders).
const BRAND_WAVE_COLORS = ['#071e12', '#0d3520', '#1d7347', '#b0842c', '#2b8c5a', '#082516'];

type ResidencyOption = 'expat' | 'national' | 'nonres';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export default function LoginPage() {
  const { demoMode, demoAccounts, switchDemoAccount, toast } = useOs();

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Access Request mailto builder state (honest handoff — never claims DB write without auth)
  const [reqName, setReqName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqPhone, setReqPhone] = useState('+971 50 ');
  const [reqRole, setReqRole] = useState('Mortgage Advisor');
  const [reqPrepared, setReqPrepared] = useState(false);

  const [dubaiClock, setDubaiClock] = useState('Dubai Live GST');
  useEffect(() => {
    const tick = () => {
      const s = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      })
        .format(new Date())
        .toUpperCase();
      setDubaiClock(`Dubai ${s} GST`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Interactive UAE Mortgage EMI Estimator (preserves exact CBUAE LTV + DLD + annuity formula)
  const [propPrice, setPropPrice] = useState(3_500_000);
  const [residency, setResidency] = useState<ResidencyOption>('expat');
  const bestRate = residency === 'nonres' ? 4.99 : 3.89;

  const liveCalc = useMemo(() => {
    const ltv =
      residency === 'national'
        ? propPrice > 5_000_000
          ? 0.75
          : 0.85
        : residency === 'nonres'
          ? 0.6
          : propPrice > 5_000_000
            ? 0.7
            : 0.8;
    const loan = Math.round(propPrice * ltv);
    const downPayment = propPrice - loan;
    // DLD transfer 4% + AED 580, plus registration trustee (AED 4,200 / 2,100 incl. VAT).
    const dldFee = Math.round(propPrice * 0.04 + 580 + trusteeFeeForValue(propPrice));
    const monthlyRate = bestRate / 100 / 12;
    const months = 25 * 12;
    const emi = Math.round(
      (loan * monthlyRate * Math.pow(1 + monthlyRate, months)) / (Math.pow(1 + monthlyRate, months) - 1),
    );
    return { ltvPct: Math.round(ltv * 100), loan, downPayment, dldFee, emi };
  }, [propPrice, residency, bestRate]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid credentials');
        toast(data.error || 'Invalid credentials', 'err');
      } else {
        window.location.href = '/os';
      }
    } catch {
      setError('Unable to reach Betterway authentication server. Please retry.');
    } finally {
      setBusy(false);
    }
  };

  const seatMailtoHref = useMemo(() => {
    const subject = `Betterway OS Seat Request — ${reqName.trim() || 'New Staff'} (${reqRole})`;
    const body = [
      'Dear Warda Kapadia & Shabib Siraj,',
      '',
      'Please provision a Betterway Mortgages OS seat with the details below:',
      `Full Name: ${reqName.trim()}`,
      `Work Email: ${reqEmail.trim()}`,
      `Phone: ${reqPhone.trim()}`,
      `Requested Role: ${reqRole}`,
    ].join('\n');
    return `mailto:warda@betterwaymortgages.com,shabib@betterwaymortgages.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }, [reqName, reqEmail, reqPhone, reqRole]);

  const onRequestAccess = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqName.trim() || !reqEmail.trim()) return;
    setReqPrepared(true);
    toast('Seat request email draft prepared for Warda & Shabib.');
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-[100dvh] flex flex-col bg-[#071e12] selection:bg-[#1d7347] selection:text-white">
        <GradientWave colors={BRAND_WAVE_COLORS} className="bg-[#071e12]" />

        {/* Subtle botanical ambient sheen over WebGL canvas */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[1]"
          style={{
            background:
              'radial-gradient(65% 55% at 15% 18%, rgb(29 115 71 / 0.24), transparent 70%), radial-gradient(50% 45% at 88% 82%, rgb(176 132 44 / 0.14), transparent 70%)',
          }}
        />

        {/* Institutional UAE Mortgage Rate Ribbon */}
        <div className="relative z-10 w-full bg-[#071a10]/85 backdrop-blur-md border-b border-white/10 text-white overflow-hidden py-2.5">
          <div className="bw-ticker-track items-center gap-6 px-4" style={{ animationDuration: '76s' }}>
            {[...LIVE_DUBAI_TICKER, ...LIVE_DUBAI_TICKER].map((item, i) => (
              <div key={`${item.label}-${i}`} className="inline-flex items-center gap-2 text-[11px] whitespace-nowrap">
                <span className="size-1.5 rounded-full bg-[#6ee7a8]" />
                <span className="font-semibold text-emerald-100/75">{item.label}</span>
                <span className="font-mono-num font-bold text-[#a7f3c8]">{item.value}</span>
                <span className="px-2 py-0.5 rounded-full bg-white/10 text-[9px] font-bold text-[#e3c47c] tracking-wider">
                  {item.tag}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Main Split Workspace Stage */}
        <div className="relative z-10 flex-1 px-4 py-5 sm:p-6 lg:p-8 grid lg:grid-cols-[1.15fr_0.95fr] gap-6 max-w-[1380px] w-full mx-auto items-stretch">
          {/* Left Fernly Forest Swirl Intelligence Showcase */}
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EASE_OUT }}
            aria-label="Dubai mortgage desk overview"
            className="hidden lg:flex flex-col justify-between rounded-[28px] p-8 xl:p-10 text-[#f1f8f3] border border-white/12 shadow-[0_28px_70px_-28px_rgb(2_14_8/0.85)] overflow-hidden relative"
            style={{
              background:
                'radial-gradient(125% 110% at 88% 6%, rgb(58 168 107 / 0.28) 0%, transparent 56%), radial-gradient(95% 85% at 10% 94%, rgb(29 115 71 / 0.34) 0%, transparent 60%), linear-gradient(155deg, #0d3520 0%, #092215 52%, #06180f 100%)',
            }}
          >
            <div className="space-y-6">
              {/* Brand Bar + Live Clock */}
              <div className="flex items-center justify-between gap-3 pb-5 border-b border-white/10">
                <img
                  src="/brand/betterway-logo-horizontal-dark-transparent.svg"
                  alt="Betterway Mortgages LLC"
                  className="h-11 w-auto object-contain"
                />
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/14 text-[11px] font-mono-num font-semibold text-[#b8f0d0]">
                  <span className="size-2 rounded-full bg-[#6ee7a8] shadow-[0_0_8px_#6ee7a8]" />
                  {dubaiClock}
                </div>
              </div>

              {/* Headline */}
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.08] border border-white/12 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#e3c47c]">
                  <Activity size={13} className="text-[#6ee7a8]" /> Dubai Mortgage Advisory · OS v4
                </div>
                <h1 className="font-display text-white text-3xl xl:text-[38px] font-bold leading-[1.09] tracking-[-0.035em]">
                  UAE mortgage operations,{' '}
                  <span className="text-[#e3c47c]">structured for calm velocity.</span>
                </h1>
                <p className="text-[13.5px] text-emerald-100/75 leading-relaxed max-w-xl">
                  Unified 12-step origination pipeline, CBUAE DBR/LTV underwriting desk, FTA VAT accounting, and PDPL-protected vaults across desktop, tablet, and native mobile.
                </p>
              </div>

              {/* Interactive 2026 UAE Mortgage Estimator Card */}
              <div className="rounded-[22px] bg-[#06180f]/80 backdrop-blur-md border border-white/12 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <span className="grid size-7 place-items-center rounded-full bg-[#1d7347]/40 text-[#9de8be]">
                      <Calculator size={14} />
                    </span>
                    2026 UAE Mortgage Estimator
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DUBAI_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setPropPrice(p.price)}
                        className={`px-3 py-1 rounded-full text-[10.5px] font-bold cursor-pointer transition ${
                          propPrice === p.price
                            ? 'bg-[#1d7347] text-white shadow-[0_6px_16px_-6px_rgb(29_115_71/0.9)]'
                            : 'bg-white/[0.08] text-emerald-100/80 hover:bg-white/[0.15]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-emerald-100/80 font-semibold flex items-center gap-1.5">
                      <Building2 size={13} className="text-[#e3c47c]" /> Property Value
                    </span>
                    <span className="font-mono-num font-bold text-lg text-[#e3c47c]">{fmtAed(propPrice)}</span>
                  </div>
                  <input
                    type="range"
                    min={800_000}
                    max={15_000_000}
                    step={100_000}
                    value={propPrice}
                    onChange={(e) => setPropPrice(Number(e.target.value))}
                    aria-label="Dubai Property Value"
                    className="w-full accent-[#2d9d62] cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {(
                      [
                        { id: 'expat', label: 'UAE Expat (80% LTV)' },
                        { id: 'national', label: 'UAE National (85% LTV)' },
                        { id: 'nonres', label: 'Non-Resident (60% LTV)' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setResidency(r.id)}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer border transition ${
                          residency === r.id
                            ? 'bg-[#e3c47c] text-[#071a10] border-[#e3c47c]'
                            : 'bg-white/[0.05] text-emerald-100/80 border-white/14 hover:bg-white/[0.12]'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 pt-3 border-t border-white/10">
                  <div className="p-3 rounded-[16px] bg-white/[0.06] border border-white/10">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-emerald-200/65">Est. Monthly EMI</div>
                    <div className="font-mono-num text-base font-bold text-[#9de8be] mt-1">{fmtAed(liveCalc.emi)}</div>
                    <div className="text-[10px] text-emerald-100/60">@ {bestRate}% · 25 yrs</div>
                  </div>
                  <div className="p-3 rounded-[16px] bg-white/[0.06] border border-white/10">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-emerald-200/65">Max Loan ({liveCalc.ltvPct}%)</div>
                    <div className="font-mono-num text-base font-bold text-white mt-1">{fmtAed(liveCalc.loan, true)}</div>
                    <div className="text-[10px] text-emerald-100/60">CBUAE cap</div>
                  </div>
                  <div className="p-3 rounded-[16px] bg-white/[0.06] border border-white/10">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-emerald-200/65">Down Payment</div>
                    <div className="font-mono-num text-base font-bold text-[#e3c47c] mt-1">{fmtAed(liveCalc.downPayment, true)}</div>
                    <div className="text-[10px] text-emerald-100/60">{100 - liveCalc.ltvPct}% equity</div>
                  </div>
                  <div className="p-3 rounded-[16px] bg-white/[0.06] border border-white/10">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-emerald-200/65">4% DLD + Trustee</div>
                    <div className="font-mono-num text-base font-bold text-white mt-1">{fmtAed(liveCalc.dldFee, true)}</div>
                    <div className="text-[10px] text-[#9de8be]">AED 0 Broker Fee</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Leadership & Statutory Footer */}
            <div className="space-y-4 pt-6">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-[18px] bg-white/[0.06] border border-white/12 flex items-center gap-3">
                  <img
                    src="/staff/warda-kapadia.jpg"
                    alt="Warda Kapadia"
                    className="size-11 rounded-full object-cover object-top border-2 border-[#e3c47c]/70 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#e3c47c]">
                      <Crown size={10} /> Warda&apos;s Place &amp; Corner
                    </div>
                    <div className="font-display font-bold text-sm text-white truncate">Warda Kapadia</div>
                    <div className="text-[11px] text-[#9de8be] truncate">Owner, Founder &amp; MD</div>
                  </div>
                </div>
                <div className="p-3.5 rounded-[18px] bg-white/[0.06] border border-white/12 flex items-center gap-3">
                  <img
                    src="/staff/shabib-siraj.jpg"
                    alt="Shabib Siraj"
                    className="size-11 rounded-full object-cover object-top border-2 border-[#e3c47c]/70 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#e3c47c]">
                      <Crown size={10} /> Shabib&apos;s Place &amp; Corner
                    </div>
                    <div className="font-display font-bold text-sm text-white truncate">Shabib Siraj</div>
                    <div className="text-[11px] text-[#9de8be] truncate">Executive Director</div>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-emerald-100/60">
                <span>© {new Date().getFullYear()} Betterway Mortgages LLC · Al Nasr Plaza, Oud Metha, Dubai</span>
                <span className="inline-flex items-center gap-1 text-[#9de8be] font-semibold">
                  <TrendingDown size={12} /> 3M EIBOR {EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%
                </span>
              </div>
            </div>
          </motion.section>

          {/* Right World-Class Fernly Sign-In / Request Seat Card */}
          <section className="flex items-center justify-center">
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.08, ease: EASE_OUT }}
              className="w-full max-w-[476px] rounded-[26px] bg-[#fdfdfc] dark:bg-[#141c16] p-6 sm:p-8 shadow-[0_32px_80px_-24px_rgb(2_14_8/0.75),0_0_0_1px_rgb(255_255_255/0.16)] border border-[#e3e7e4] dark:border-[#243029] space-y-5"
            >
              {/* Card Brand Header */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--bw-line)]">
                  <img
                    src="/brand/betterway-logo-horizontal-light-transparent.svg"
                    alt="Betterway Mortgages"
                    className="h-10 w-auto object-contain dark:brightness-0 dark:invert"
                  />
                  <span className="px-3 py-1 rounded-full bg-[#0d3520] text-[#e3c47c] text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1.5">
                    <Landmark size={11} className="text-[#9de8be]" /> Dubai Desk
                  </span>
                </div>

                {/* Mobile Compact Live Dubai Rate Strip */}
                <div className="lg:hidden px-3.5 py-2.5 rounded-2xl bg-[#0d3520] text-white flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#9de8be]">
                    <Landmark size={13} /> Best 2026: 3.89%
                  </span>
                  <span className="font-mono-num text-[#e3c47c]">
                    3M EIBOR {EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%
                  </span>
                </div>

                {/* Animated Sliding Pill Switcher */}
                <div className="relative grid grid-cols-2 p-1 rounded-full bg-[#f0f3f1] dark:bg-[#0e1510] border border-[var(--bw-line)]">
                  {(
                    [
                      { id: 'signin', label: 'Staff Sign In' },
                      { id: 'signup', label: 'Request Seat' },
                    ] as const
                  ).map((t) => {
                    const active = authTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setAuthTab(t.id);
                          setError('');
                          if (t.id === 'signin') setReqPrepared(false);
                        }}
                        className={`relative z-10 py-2 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                          active
                            ? 'text-white'
                            : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="bw-login-tab-pill"
                            transition={{ type: 'spring', bounce: 0.16, duration: 0.42 }}
                            className="absolute inset-0 -z-10 rounded-full"
                            style={{
                              background: 'linear-gradient(180deg, #1d7347 0%, #145433 100%)',
                              boxShadow: '0 8px 20px -8px rgb(20 84 51 / 0.75)',
                            }}
                          />
                        )}
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {authTab === 'signin' ? (
                  <motion.form
                    key="signin"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.22, ease: EASE_OUT }}
                    onSubmit={onSubmit}
                    className="space-y-4"
                    aria-labelledby="bw-signin-heading"
                  >
                    <div>
                      <h2
                        id="bw-signin-heading"
                        className="font-display text-[22px] font-bold tracking-[-0.03em] text-[var(--bw-ink)]"
                      >
                        Welcome back
                      </h2>
                      <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                        Sign in to your Betterway OS workspace on web or mobile.
                      </p>
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="px-3.5 py-2.5 rounded-2xl bg-[var(--bw-danger-tint)] border border-[var(--bw-danger-line)] text-[var(--bw-danger)] text-xs font-semibold"
                      >
                        {error}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label htmlFor="bw-email" className="block text-xs font-semibold text-[var(--bw-body)]">
                        Work Email
                      </label>
                      <div className="relative">
                        <Mail
                          size={15}
                          aria-hidden
                          className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]"
                        />
                        <input
                          id="bw-email"
                          type="email"
                          required
                          autoComplete="username"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@betterwaymortgages.com"
                          className="w-full h-11 ps-10 pe-3.5 rounded-full bg-[#f5f6f5] dark:bg-[#111712] border border-[var(--bw-line-strong)] text-sm text-[var(--bw-ink)] outline-none transition focus:bg-white dark:focus:bg-[#172019] focus:border-[#1d7347] focus:shadow-[0_0_0_3px_rgb(29_115_71/0.16)]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="bw-password" className="block text-xs font-semibold text-[var(--bw-body)]">
                        Password
                      </label>
                      <div className="relative">
                        <Lock
                          size={15}
                          aria-hidden
                          className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]"
                        />
                        <input
                          id="bw-password"
                          type={showPw ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full h-11 ps-10 pe-11 rounded-full bg-[#f5f6f5] dark:bg-[#111712] border border-[var(--bw-line-strong)] text-sm text-[var(--bw-ink)] outline-none transition focus:bg-white dark:focus:bg-[#172019] focus:border-[#1d7347] focus:shadow-[0_0_0_3px_rgb(29_115_71/0.16)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPw((s) => !s)}
                          aria-label={showPw ? 'Hide password' : 'Show password'}
                          className="absolute end-2 top-1/2 -translate-y-1/2 size-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[var(--bw-muted)] flex items-center justify-center cursor-pointer transition"
                        >
                          {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="bw-btn bw-btn-primary w-full min-h-[46px] text-[13.5px] font-bold tracking-[-0.01em]"
                    >
                      <LogIn size={16} />
                      <span>{busy ? 'Signing in…' : 'Open Betterway OS'}</span>
                      <ArrowRight size={15} className="ms-0.5" />
                    </button>
                  </motion.form>
                ) : (
                  <motion.form
                    key="signup"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.22, ease: EASE_OUT }}
                    onSubmit={onRequestAccess}
                    className="space-y-3.5"
                  >
                    <div>
                      <h2 className="font-display text-[22px] font-bold tracking-[-0.03em] text-[var(--bw-ink)]">
                        Request a staff seat
                      </h2>
                      <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                        Seats are provisioned directly by Warda Kapadia &amp; Shabib Siraj.
                      </p>
                    </div>

                    {reqPrepared ? (
                      <div className="p-4 rounded-[20px] bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)] text-[var(--bw-primary-ink)] text-xs space-y-3">
                        <div className="font-bold flex items-center gap-1.5 text-sm">
                          <CheckCircle2 size={16} /> Seat Request Draft Ready
                        </div>
                        <p className="leading-relaxed">
                          Send the pre-filled email below to Warda Kapadia &amp; Shabib Siraj to activate your seat for{' '}
                          <strong>{reqName}</strong> ({reqRole}).
                        </p>
                        <a href={seatMailtoHref} className="bw-btn bw-btn-primary w-full text-xs">
                          <Mail size={14} /> Open Email to Owners
                        </a>
                      </div>
                    ) : (
                      <>
                        <div className="relative">
                          <UserRound
                            size={14}
                            aria-hidden
                            className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]"
                          />
                          <input
                            required
                            value={reqName}
                            onChange={(e) => setReqName(e.target.value)}
                            placeholder="Full Name *"
                            className="w-full h-10 ps-9 pe-3.5 rounded-full bg-[#f5f6f5] dark:bg-[#111712] border border-[var(--bw-line-strong)] text-xs text-[var(--bw-ink)] outline-none focus:border-[#1d7347]"
                          />
                        </div>
                        <div className="relative">
                          <Mail
                            size={14}
                            aria-hidden
                            className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]"
                          />
                          <input
                            type="email"
                            required
                            value={reqEmail}
                            onChange={(e) => setReqEmail(e.target.value)}
                            placeholder="Work Email (@betterwaymortgages.com) *"
                            className="w-full h-10 ps-9 pe-3.5 rounded-full bg-[#f5f6f5] dark:bg-[#111712] border border-[var(--bw-line-strong)] text-xs text-[var(--bw-ink)] outline-none focus:border-[#1d7347]"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="relative">
                            <Phone
                              size={13}
                              aria-hidden
                              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]"
                            />
                            <input
                              value={reqPhone}
                              onChange={(e) => setReqPhone(e.target.value)}
                              placeholder="+971 50 ..."
                              className="w-full h-10 ps-8 pe-3 rounded-full bg-[#f5f6f5] dark:bg-[#111712] border border-[var(--bw-line-strong)] text-xs text-[var(--bw-ink)] outline-none focus:border-[#1d7347]"
                            />
                          </div>
                          <select
                            value={reqRole}
                            onChange={(e) => setReqRole(e.target.value)}
                            className="h-10 px-3 rounded-full bg-[#f5f6f5] dark:bg-[#111712] border border-[var(--bw-line-strong)] text-xs font-semibold text-[var(--bw-ink)] outline-none focus:border-[#1d7347]"
                          >
                            <option>Mortgage Advisor</option>
                            <option>Loan Coordinator</option>
                            <option>RERA Broker Partner</option>
                            <option>Accounts / Operations</option>
                          </select>
                        </div>
                        <button type="submit" className="bw-btn bw-btn-primary w-full min-h-[44px] text-xs font-bold">
                          <UserPlus size={15} /> Prepare Seat Request Email
                        </button>
                      </>
                    )}
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Local Demo Staff Switcher */}
              {demoMode && demoAccounts.length > 0 && (
                <div className="pt-4 border-t border-[var(--bw-line)] space-y-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--bw-primary)] flex items-center justify-between">
                    <span>1-Click Staff Access (Local Mode)</span>
                    <ShieldCheck size={13} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pe-1">
                    {demoAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => void switchDemoAccount(acc.email)}
                        className="p-2.5 rounded-2xl bg-[var(--bw-soft)] hover:bg-[#0d3520] hover:text-white border border-[var(--bw-line)] hover:border-[#1d7347] flex items-center gap-2.5 text-start transition cursor-pointer group"
                      >
                        <StaffAvatar name={acc.name} avatarUrl={acc.avatarUrl} initials={acc.initials} size="sm" />
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-bold truncate">{acc.name}</div>
                          <div className="text-[9.5px] text-[var(--bw-muted)] group-hover:text-[#e3c47c] truncate">
                            {acc.designation}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Compliance Trust Strip */}
              <div className="pt-3 border-t border-[var(--bw-line)] flex items-center justify-between gap-2 text-[11px] text-[var(--bw-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-[var(--bw-primary)] shrink-0" />
                  UAE CBUAE &amp; PDPL audit-logged session
                </span>
                <span className="font-mono-num text-[10px] font-semibold">Web · iOS · Android</span>
              </div>
            </motion.div>
          </section>
        </div>
      </div>
    </MotionConfig>
  );
}
