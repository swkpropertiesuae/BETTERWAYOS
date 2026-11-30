'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  Calculator,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  Landmark,
  LogIn,
  Mail,
  ShieldCheck,
  TrendingDown,
  UserPlus,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { GradientWave } from '@/components/ui/gradient-wave';
import { fmtAed, GlossyBlackCard, StaffAvatar } from '@/components/os/UiKit';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { PROPOSAL_BANKS } from '@/lib/domain/proposal-rates';
import { trusteeFeeForValue } from '@/lib/domain/proposal-sheet';

// Rates from the Proposal Sheet (salary transfer, lowest fixed rate per bank); EIBOR and base rate from CBUAE.
const LIVE_DUBAI_TICKER = [
  { label: '3M EIBOR', value: `${EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%`, tag: EIBOR_SNAPSHOT.asOfDate },
  { label: 'CBUAE BASE RATE', value: `${EIBOR_SNAPSHOT.baseRatePct.toFixed(2)}%`, tag: 'CBUAE' },
  ...PROPOSAL_BANKS.flatMap((b) => {
    const t = b.profiles.STL;
    return t?.fixedRatePct != null ? [{ label: `${b.name.toUpperCase()} ${(t.fixedMonths ?? 0) / 12}Y`, value: `${t.fixedRatePct.toFixed(2)}%`, tag: 'FIXED' }] : [];
  }),
  { label: 'MAX LTV (≤ AED 5M)', value: '80% EXPAT · 85% NATIONAL', tag: 'CBUAE' },
];

const DUBAI_PRESETS = [
  { label: 'JVC · 1.4M', price: 1_400_000 },
  { label: 'Dubai Hills · 3.5M', price: 3_500_000 },
  { label: 'Palm · 7.5M', price: 7_500_000 },
];

// Brand green + gold (globals.css --bw-panel, --bw-primary, --bw-gold, --bw-primary-mid, --bw-gold-soft, --bw-panel-deep).
// Module constant so the WebGL scene is not rebuilt on every render.
const BRAND_WAVE_COLORS = ['#0a3a2e', '#0b6b53', '#b0842c', '#2b8c71', '#e3c47c', '#062a21'];

type ResidencyOption = 'expat' | 'national' | 'nonres';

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
    const emi = Math.round((loan * monthlyRate * Math.pow(1 + monthlyRate, months)) / (Math.pow(1 + monthlyRate, months) - 1));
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
    <div className="relative min-h-screen flex flex-col">
      <GradientWave colors={BRAND_WAVE_COLORS} className="bg-[#0a3a2e]" />
      {/* Calm Institutional UAE Mortgage Rate Ribbon */}
      <div className="relative z-10 w-full bg-[var(--bw-panel)] border-b border-[var(--bw-panel-line)] text-white overflow-hidden py-2">
        <div className="bw-ticker-track items-center gap-6 px-4" style={{ animationDuration: '76s' }}>
          {[...LIVE_DUBAI_TICKER, ...LIVE_DUBAI_TICKER].map((item, i) => (
            <div key={`${item.label}-${i}`} className="inline-flex items-center gap-2 text-[11px] whitespace-nowrap">
              <span className="size-1.5 rounded-full bg-[var(--bw-primary-mid)]" />
              <span className="font-semibold text-slate-300">{item.label}</span>
              <span className="font-mono-num font-bold text-[var(--bw-primary-bright)]">{item.value}</span>
              <span className="px-1.5 py-0.5 rounded-xs bg-white/10 text-[9px] font-bold text-[var(--bw-gold-soft)] tracking-wider">
                {item.tag}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="relative z-10 flex-1 p-4 sm:p-6 lg:p-8 grid lg:grid-cols-[1.16fr_1fr] gap-6 max-w-[1380px] w-full mx-auto items-stretch">
        {/* Left Architectural Oxford Midnight Navy Private-Banking Intelligence Panel */}
        <GlossyBlackCard className="hidden lg:flex flex-col justify-between p-7 xl:p-9" accent="dual">
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
              <img
                src="/brand/betterway-logo-horizontal-dark-transparent.svg"
                alt="Betterway Mortgages LLC"
                className="h-11 w-auto object-contain"
              />
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-white/[0.06] border border-white/12 text-[11px] font-mono-num font-semibold text-[var(--bw-primary-bright)]">
                <span className="size-1.5 rounded-full bg-[var(--bw-primary-bright)]" />
                {dubaiClock}
              </div>
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--bw-gold-soft)]">
                <Activity size={13} className="text-[var(--bw-primary-bright)]" /> Dubai Mortgage Advisory
              </div>
              <h1 className="font-display text-white text-3xl xl:text-[36px] font-extrabold leading-[1.12] tracking-[-0.03em]">
                UAE mortgage operations,{' '}
                <span className="text-[var(--bw-gold-soft)]">structured for closing velocity.</span>
              </h1>
              <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
                Unified 12-step origination pipeline, CBUAE DBR/LTV underwriting desk, FTA VAT accounting, and PDPL-protected document vaults for Betterway Mortgages LLC.
              </p>
            </div>

            {/* Structured Interactive Dubai Mortgage EMI Desk */}
            <div className="rounded-lg bg-[var(--bw-panel-deep)] border border-[var(--bw-panel-line)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Calculator size={14} className="text-[var(--bw-primary-bright)]" /> 2026 UAE Mortgage Estimator
                </div>
                <div className="flex gap-1.5">
                  {DUBAI_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setPropPrice(p.price)}
                      className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer transition ${
                        propPrice === p.price
                          ? 'bg-[var(--bw-primary)] text-white'
                          : 'bg-white/[0.07] text-slate-300 hover:bg-white/[0.14]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                    <Building2 size={13} className="text-[var(--bw-gold-soft)]" /> Property Value
                  </span>
                  <span className="font-mono-num font-bold text-base text-[var(--bw-gold-soft)]">{fmtAed(propPrice)}</span>
                </div>
                <input
                  type="range"
                  min={800_000}
                  max={15_000_000}
                  step={100_000}
                  value={propPrice}
                  onChange={(e) => setPropPrice(Number(e.target.value))}
                  aria-label="Dubai Property Value"
                  className="w-full accent-[var(--bw-primary-mid)] cursor-pointer"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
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
                      className={`px-2.5 py-1 rounded-md text-[10.5px] font-semibold cursor-pointer border transition ${
                        residency === r.id
                          ? 'bg-[var(--bw-gold)] text-[var(--bw-panel)] border-[var(--bw-gold)]'
                          : 'bg-transparent text-slate-300 border-white/15 hover:bg-white/[0.08]'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 pt-3 border-t border-white/10">
                <div className="p-2.5 rounded-md bg-[var(--bw-panel)] border border-[var(--bw-panel-line)]">
                  <div className="text-[9.5px] uppercase font-bold text-slate-400">Est. Monthly EMI</div>
                  <div className="font-mono-num text-base font-bold text-[var(--bw-primary-bright)] mt-0.5">{fmtAed(liveCalc.emi)}</div>
                  <div className="text-[9.5px] text-slate-400">@ {bestRate}% · 25 yrs</div>
                </div>
                <div className="p-2.5 rounded-md bg-[var(--bw-panel)] border border-[var(--bw-panel-line)]">
                  <div className="text-[9.5px] uppercase font-bold text-slate-400">Max Loan ({liveCalc.ltvPct}%)</div>
                  <div className="font-mono-num text-base font-bold text-white mt-0.5">{fmtAed(liveCalc.loan, true)}</div>
                  <div className="text-[9.5px] text-slate-400">CBUAE cap</div>
                </div>
                <div className="p-2.5 rounded-md bg-[var(--bw-panel)] border border-[var(--bw-panel-line)]">
                  <div className="text-[9.5px] uppercase font-bold text-slate-400">Down Payment</div>
                  <div className="font-mono-num text-base font-bold text-[var(--bw-gold-soft)] mt-0.5">{fmtAed(liveCalc.downPayment, true)}</div>
                  <div className="text-[9.5px] text-slate-400">{100 - liveCalc.ltvPct}% equity</div>
                </div>
                <div className="p-2.5 rounded-md bg-[var(--bw-panel)] border border-[var(--bw-panel-line)]">
                  <div className="text-[9.5px] uppercase font-bold text-slate-400">4% DLD + Trustee</div>
                  <div className="font-mono-num text-base font-bold text-white mt-0.5">{fmtAed(liveCalc.dldFee, true)}</div>
                  <div className="text-[9.5px] text-[var(--bw-primary-bright)]">AED 0 Broker Fee</div>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Leadership & Statutory Footer */}
          <div className="space-y-3.5 pt-6">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-[var(--bw-panel-deep)] border border-[var(--bw-panel-line)] flex items-center gap-3">
                <img
                  src="/staff/warda-kapadia.jpg"
                  alt="Warda Kapadia"
                  className="size-11 rounded-md object-cover object-top border border-[var(--bw-gold)]/60 shrink-0"
                />
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-soft)]">
                    <Crown size={10} /> Warda&apos;s Place &amp; Corner
                  </div>
                  <div className="font-display font-bold text-sm text-white truncate">Warda Kapadia</div>
                  <div className="text-[11px] text-[var(--bw-primary-bright)] truncate">Owner, Founder &amp; MD</div>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[var(--bw-panel-deep)] border border-[var(--bw-panel-line)] flex items-center gap-3">
                <img
                  src="/staff/shabib-siraj.jpg"
                  alt="Shabib Siraj"
                  className="size-11 rounded-md object-cover object-top border border-[var(--bw-gold)]/60 shrink-0"
                />
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-soft)]">
                    <Crown size={10} /> Shabib&apos;s Place &amp; Corner
                  </div>
                  <div className="font-display font-bold text-sm text-white truncate">Shabib Siraj</div>
                  <div className="text-[11px] text-[var(--bw-primary-bright)] truncate">Executive Director</div>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>© {new Date().getFullYear()} Betterway Mortgages LLC · Al Nasr Plaza, Oud Metha, Dubai</span>
              <span className="inline-flex items-center gap-1 text-[var(--bw-primary-bright)] font-semibold">
                <TrendingDown size={12} /> 3M EIBOR {EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%
              </span>
            </div>
          </div>
        </GlossyBlackCard>

        {/* Right Crisp Enterprise Sign-In Card */}
        <section className="flex items-center justify-center">
          <div className="w-full max-w-[460px] rounded-[12px] bg-white dark:bg-[var(--bw-card)] p-6 sm:p-8 shadow-[var(--bw-shadow-floating)] border border-[var(--bw-line)] space-y-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--bw-line)]">
                <img
                  src="/brand/betterway-logo-horizontal-light-transparent.svg"
                  alt="Betterway Mortgages"
                  className="h-10 w-auto object-contain"
                />
                <span className="px-2 py-1 rounded-md bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1">
                  <Landmark size={11} className="text-[var(--bw-primary-bright)]" /> Dubai Advisory
                </span>
              </div>

              {/* Mobile Compact Live Dubai Rate Strip */}
              <div className="lg:hidden p-2.5 rounded-md bg-[var(--bw-panel)] text-white flex items-center justify-between text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--bw-primary-bright)]">
                  <Landmark size={13} /> Best 2026: 3.89%
                </span>
                <span className="font-mono-num text-[var(--bw-gold-soft)]">3M EIBOR {EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%</span>
              </div>

              {/* Sign In / Access Request Switcher */}
              <div className="grid grid-cols-2 p-1 rounded-lg bg-[var(--bw-soft)] border border-[var(--bw-line)]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signin');
                    setReqPrepared(false);
                  }}
                  className={`py-1.5 rounded-md text-xs font-bold cursor-pointer transition ${
                    authTab === 'signin' ? 'bg-[var(--bw-panel)] text-white' : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                  }`}
                >
                  Staff Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('signup')}
                  className={`py-1.5 rounded-md text-xs font-bold cursor-pointer transition ${
                    authTab === 'signup' ? 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)]' : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                  }`}
                >
                  Request Seat
                </button>
              </div>
            </div>

            {authTab === 'signin' ? (
              <form onSubmit={onSubmit} className="space-y-4" aria-labelledby="bw-signin-heading">
                <div>
                  <h2 id="bw-signin-heading" className="font-display text-xl font-extrabold tracking-[-0.02em] text-[var(--bw-ink)]">
                    Sign in to Betterway OS
                  </h2>
                  <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                    Authorized staff portal.
                  </p>
                </div>

                {error && (
                  <div role="alert" className="px-3 py-2 rounded-md bg-[var(--bw-danger-tint)] border border-[var(--bw-danger-line)] text-[var(--bw-danger)] text-xs font-semibold">
                    {error}
                  </div>
                )}

                <div>
                  <label htmlFor="bw-email" className="block text-xs font-semibold text-[var(--bw-body)] mb-1">
                    Work Email
                  </label>
                  <input
                    id="bw-email"
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@betterwaymortgages.com"
                    className="w-full h-10 px-3 rounded-md bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] text-sm text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)] focus:shadow-[var(--bw-focus-ring)]"
                  />
                </div>

                <div>
                  <label htmlFor="bw-password" className="block text-xs font-semibold text-[var(--bw-body)] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="bw-password"
                      type={showPw ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full h-10 ps-3 pe-10 rounded-md bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] text-sm text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)] focus:shadow-[var(--bw-focus-ring)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((s) => !s)}
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                      className="absolute end-1.5 top-1/2 -translate-y-1/2 size-7 rounded-md hover:bg-black/5 text-[var(--bw-muted)] flex items-center justify-center cursor-pointer"
                    >
                      {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={busy} className="bw-btn bw-btn-obsidian w-full min-h-[42px] text-[13px] font-bold">
                  <LogIn size={15} className="text-[var(--bw-primary-bright)]" /> {busy ? 'Signing In…' : 'Open Betterway OS'}
                </button>
              </form>
            ) : (
              <form onSubmit={onRequestAccess} className="space-y-3.5">
                <div>
                  <h2 className="font-display text-xl font-extrabold tracking-[-0.02em] text-[var(--bw-ink)]">
                    Request Advisor / Partner Seat
                  </h2>
                  <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                    New Betterway staff seats are provisioned directly by Warda Kapadia &amp; Shabib Siraj.
                  </p>
                </div>

                {reqPrepared ? (
                  <div className="p-3.5 rounded-lg bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)] text-[var(--bw-primary-ink)] text-xs space-y-2.5">
                    <div className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 size={15} /> Access Request Draft Ready
                    </div>
                    <p>
                      Send the pre-filled email below to Warda Kapadia &amp; Shabib Siraj to activate your seat for <strong>{reqName}</strong> ({reqRole}).
                    </p>
                    <a
                      href={seatMailtoHref}
                      className="bw-btn bw-btn-primary w-full text-xs"
                    >
                      <Mail size={13} /> Open Email to Owners
                    </a>
                  </div>
                ) : (
                  <>
                    <input
                      required
                      value={reqName}
                      onChange={(e) => setReqName(e.target.value)}
                      placeholder="Full Name *"
                      className="w-full h-9.5 px-3 rounded-md bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] text-xs"
                    />
                    <input
                      type="email"
                      required
                      value={reqEmail}
                      onChange={(e) => setReqEmail(e.target.value)}
                      placeholder="Work Email (@betterwaymortgages.com) *"
                      className="w-full h-9.5 px-3 rounded-md bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={reqPhone}
                        onChange={(e) => setReqPhone(e.target.value)}
                        placeholder="+971 50 ..."
                        className="h-9.5 px-3 rounded-md bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] text-xs"
                      />
                      <select
                        value={reqRole}
                        onChange={(e) => setReqRole(e.target.value)}
                        className="h-9.5 px-2.5 rounded-md bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] text-xs font-semibold"
                      >
                        <option>Mortgage Advisor</option>
                        <option>Loan Coordinator</option>
                        <option>RERA Broker Partner</option>
                        <option>Accounts / Operations</option>
                      </select>
                    </div>
                    <button type="submit" className="bw-btn bw-btn-primary w-full min-h-[40px] text-xs font-bold">
                      <UserPlus size={14} /> Prepare Seat Request Email
                    </button>
                  </>
                )}
              </form>
            )}

            {demoMode && demoAccounts.length > 0 && (
              <div className="pt-4 border-t border-[var(--bw-line)] space-y-2">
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
                      className="p-2 rounded-lg bg-[var(--bw-soft)] hover:bg-[var(--bw-panel)] hover:text-white border border-[var(--bw-line)] hover:border-[var(--bw-gold)] flex items-center gap-2 text-start transition cursor-pointer group"
                    >
                      <StaffAvatar name={acc.name} avatarUrl={acc.avatarUrl} initials={acc.initials} size="sm" />
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-bold truncate">{acc.name}</div>
                        <div className="text-[9.5px] text-[var(--bw-muted)] group-hover:text-[var(--bw-gold-soft)] truncate">{acc.designation}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-[var(--bw-muted)] leading-relaxed">
              Restricted to authorized Betterway Mortgages LLC staff. Signed session with UAE CBUAE &amp; PDPL audit trail.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
