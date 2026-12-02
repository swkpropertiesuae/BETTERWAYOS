'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  Building2,
  Calculator,
  CheckCircle2,
  Crown,
  Landmark,
  Mail,
  Phone,
  ShieldCheck,
  TrendingDown,
  UserRound,
  UserPlus,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { QrCodeScanLogin } from '@/components/ui/qr-code-scan-login';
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

type ResidencyOption = 'expat' | 'national' | 'nonres';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const GLOSSY_CARD_STYLE: React.CSSProperties = {
  background: 'var(--bw-card)',
  border: '1px solid var(--bw-line)',
  boxShadow: 'var(--bw-shadow-floating)',
};

const GLOSSY_SUBTILE_STYLE: React.CSSProperties = {
  background: 'var(--bw-card)',
  border: '1px solid var(--bw-line)',
};

export default function LoginPage() {
  const { demoMode, demoAccounts, switchDemoAccount, toast, dark } = useOs();

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [error, setError] = useState('');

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
      <div className="relative min-h-[100dvh] flex flex-col bg-[var(--bw-soft)] text-[var(--bw-ink)] selection:bg-[var(--bw-primary)] selection:text-white overflow-x-hidden">
        {/* UAE mortgage rate ribbon */}
        <div
          className="relative z-10 w-full border-b border-[var(--bw-line)] bg-[var(--bw-card)] overflow-hidden py-2.5"
        >
          <div className="bw-ticker-track items-center gap-6 px-4" style={{ animationDuration: '76s' }}>
            {[...LIVE_DUBAI_TICKER, ...LIVE_DUBAI_TICKER].map((item, i) => (
              <div key={`${item.label}-${i}`} className="inline-flex items-center gap-2 text-[11px] whitespace-nowrap">
                <span className="size-1.5 rounded-full bg-[var(--bw-primary)]" />
                <span className="font-semibold text-[var(--bw-muted)]">{item.label}</span>
                <span className="font-mono-num font-bold text-[var(--bw-primary-hover)]">{item.value}</span>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bw-primary-tint)] text-[9px] font-bold text-[var(--bw-gold-deep)] tracking-wider border border-[var(--bw-primary)]/15">
                  {item.tag}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Main Split Glossy Crystal-Glass Stage */}
        <div className="relative z-10 flex-1 px-4 py-6 sm:p-6 lg:p-8 grid lg:grid-cols-[1.12fr_0.95fr] gap-6 max-w-[1380px] w-full mx-auto items-stretch">
          {/* Left Glossy MortgageUAE Advisory Showcase */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: EASE_OUT }}
            aria-label="Dubai mortgage desk overview"
            className="hidden lg:flex flex-col justify-between rounded-lg p-8 xl:p-10 overflow-hidden relative"
            style={GLOSSY_CARD_STYLE}
          >
            {/* Top specular glass shine bar */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-[3px] rounded-b-full"
              style={{
                background: 'var(--bw-primary)',
              }}
            />

            <div className="space-y-6">
              {/* Brand Bar + Live Dubai Clock */}
              <div className="flex items-center justify-between gap-3 pb-5 border-b border-[var(--bw-primary)]/12">
                <img
                  src={dark ? '/brand/betterway-logo-horizontal-dark-transparent.svg' : '/brand/betterway-logo-horizontal-light-transparent.svg'}
                  alt="Betterway Mortgages LLC"
                  className="h-11 w-auto object-contain"
                />
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-[var(--bw-card)] border border-[var(--bw-primary)]/18 shadow-sm text-[11px] font-mono-num font-semibold text-[var(--bw-primary-hover)]">
                  <span className="size-2 rounded-full bg-[var(--bw-primary)]" />
                  {dubaiClock}
                </div>
              </div>

              {/* Headline */}
              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[var(--bw-primary-tint)] border border-[var(--bw-primary)]/18 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[var(--bw-primary-hover)]">
                  <Activity size={13} className="text-[var(--bw-primary)]" /> MortgageUAE · Betterway Advisory Desk
                </div>
                <h1 className="font-display text-[var(--bw-ink)] text-3xl xl:text-[38px] font-extrabold leading-[1.09] tracking-[-0.035em]">
                  UAE mortgage advisory,{' '}
                  <span className="text-[var(--bw-primary)]">engineered for crisp clarity.</span>
                </h1>
                <p className="text-[13.5px] text-[var(--bw-muted)] leading-relaxed max-w-xl">
                  12-step UAE origination pipeline, CBUAE 50% DBR &amp; LTV eligibility desk, client-safe bank masking, corporate letterhead documents, and Owner-synced controls across web and mobile.
                </p>
              </div>

              {/* Interactive 2026 UAE Mortgage Estimator Glossy Panel */}
              <div className="rounded-lg p-5 space-y-4" style={GLOSSY_SUBTILE_STYLE}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--bw-primary)]/12">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--bw-ink)]">
                    <span className="grid size-7 place-items-center rounded-full bg-[var(--bw-primary)]/14 text-[var(--bw-primary-hover)]">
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
                            ? 'bg-[var(--bw-primary)] text-white shadow-[0_6px_16px_-6px_rgba(27,148,116,0.65)]'
                            : 'bg-[var(--bw-card)] text-[var(--bw-body)] border border-[var(--bw-primary)]/14 hover:bg-[var(--bw-primary-tint)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--bw-body)] font-semibold flex items-center gap-1.5">
                      <Building2 size={13} className="text-[var(--bw-gold)]" /> Property Value
                    </span>
                    <span className="font-mono-num font-bold text-lg text-[var(--bw-primary-hover)]">{fmtAed(propPrice)}</span>
                  </div>
                  <input
                    type="range"
                    min={800_000}
                    max={15_000_000}
                    step={100_000}
                    value={propPrice}
                    onChange={(e) => setPropPrice(Number(e.target.value))}
                    aria-label="Dubai Property Value"
                    className="w-full accent-[var(--bw-primary)] cursor-pointer"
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
                            ? 'bg-[var(--bw-gold)] text-white border-[var(--bw-gold)] shadow-sm'
                            : 'bg-[var(--bw-card)] text-[var(--bw-body)] border-[var(--bw-primary)]/16 hover:bg-[var(--bw-primary-tint)]'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 pt-3 border-t border-[var(--bw-primary)]/12">
                  <div className="p-3 rounded-lg bg-[var(--bw-card)] border border-[var(--bw-primary)]/12 shadow-sm">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[var(--bw-muted)]">Est. Monthly EMI</div>
                    <div className="font-mono-num text-base font-extrabold text-[var(--bw-primary)] mt-1">{fmtAed(liveCalc.emi)}</div>
                    <div className="text-[10px] text-[var(--bw-muted)]">@ {bestRate}% · 25 yrs</div>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--bw-card)] border border-[var(--bw-primary)]/12 shadow-sm">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[var(--bw-muted)]">Max Loan ({liveCalc.ltvPct}%)</div>
                    <div className="font-mono-num text-base font-extrabold text-[var(--bw-ink)] mt-1">{fmtAed(liveCalc.loan, true)}</div>
                    <div className="text-[10px] text-[var(--bw-muted)]">CBUAE cap</div>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--bw-card)] border border-[var(--bw-primary)]/12 shadow-sm">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[var(--bw-muted)]">Down Payment</div>
                    <div className="font-mono-num text-base font-extrabold text-[var(--bw-gold-deep)] mt-1">{fmtAed(liveCalc.downPayment, true)}</div>
                    <div className="text-[10px] text-[var(--bw-muted)]">{100 - liveCalc.ltvPct}% equity</div>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--bw-card)] border border-[var(--bw-primary)]/12 shadow-sm">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[var(--bw-muted)]">4% DLD + Trustee</div>
                    <div className="font-mono-num text-base font-extrabold text-[var(--bw-ink)] mt-1">{fmtAed(liveCalc.dldFee, true)}</div>
                    <div className="text-[10px] text-[var(--bw-primary)] font-semibold">AED 0 Broker Fee</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Leadership & Statutory Footer */}
            <div className="space-y-4 pt-6">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-[var(--bw-card)] border border-[var(--bw-primary)]/14 shadow-sm flex items-center gap-3">
                  <img
                    src="/staff/warda-kapadia.jpg"
                    alt="Warda Kapadia"
                    className="size-11 rounded-full object-cover object-top border-2 border-[var(--bw-gold)] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-deep)]">
                      <Crown size={10} /> Warda&apos;s Place &amp; Corner
                    </div>
                    <div className="font-display font-bold text-sm text-[var(--bw-ink)] truncate">Warda Kapadia</div>
                    <div className="text-[11px] text-[var(--bw-primary)] font-semibold truncate">Owner, Founder &amp; MD</div>
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[var(--bw-card)] border border-[var(--bw-primary)]/14 shadow-sm flex items-center gap-3">
                  <img
                    src="/staff/shabib-siraj.jpg"
                    alt="Shabib Siraj"
                    className="size-11 rounded-full object-cover object-top border-2 border-[var(--bw-gold)] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-deep)]">
                      <Crown size={10} /> Shabib&apos;s Place &amp; Corner
                    </div>
                    <div className="font-display font-bold text-sm text-[var(--bw-ink)] truncate">Shabib Siraj</div>
                    <div className="text-[11px] text-[var(--bw-primary)] font-semibold truncate">Executive Director</div>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--bw-muted)]">
                <span>© {new Date().getFullYear()} Betterway Mortgages LLC · Al Nasr Plaza, Oud Metha, Dubai</span>
                <span className="inline-flex items-center gap-1 text-[var(--bw-primary-hover)] font-semibold">
                  <TrendingDown size={12} /> 3M EIBOR {EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%
                </span>
              </div>
            </div>
          </motion.section>

          {/* Right Glossy Crystal-Glass Sign-In / Register Seat Card */}
          <section className="flex items-center justify-center">
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.06, ease: EASE_OUT }}
              className="relative w-full max-w-[478px] rounded-lg p-6 sm:p-8 space-y-5 overflow-hidden"
              style={GLOSSY_CARD_STYLE}
            >
              {/* Glossy top crystal highlight strip */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                style={{
                  background: 'var(--bw-primary)',
                }}
              />

              {/* Card Brand Header */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[var(--bw-primary)]/12">
                  <img
                    src={dark ? '/brand/betterway-logo-horizontal-dark-transparent.svg' : '/brand/betterway-logo-horizontal-light-transparent.svg'}
                    alt="Betterway Mortgages"
                    className="h-10 w-auto object-contain"
                  />
                  <span className="px-3 py-1 rounded-full bg-[var(--bw-primary-tint)] border border-[var(--bw-primary)]/18 text-[var(--bw-primary-hover)] text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1.5">
                    <Landmark size={11} className="text-[var(--bw-primary)]" /> Dubai Desk
                  </span>
                </div>

                {/* Mobile Compact Live Dubai Rate Strip */}
                <div className="lg:hidden px-3.5 py-2.5 rounded-2xl bg-[var(--bw-primary-tint)] border border-[var(--bw-primary)]/18 flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[var(--bw-primary-hover)]">
                    <Landmark size={13} className="text-[var(--bw-primary)]" /> Best 2026: 3.89%
                  </span>
                  <span className="font-mono-num font-bold text-[var(--bw-gold-deep)]">
                    3M EIBOR {EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%
                  </span>
                </div>

                {/* Animated Glossy Sliding Pill Switcher */}
                <div className="relative grid grid-cols-2 p-1 rounded-full bg-[var(--bw-bg)] border border-[var(--bw-primary)]/16 shadow-inner">
                  {(
                    [
                      { id: 'signin', label: 'Staff Sign In' },
                      { id: 'signup', label: 'Register / Seat' },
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
                            transition={{ type: 'spring', bounce: 0.16, duration: 0.4 }}
                            className="absolute inset-0 -z-10 rounded-full"
                            style={{
                              background: 'var(--bw-primary)',
                              boxShadow: '0 8px 18px -6px rgba(27,148,116,0.58), inset 0 1px 0 rgba(255,255,255,0.35)',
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
                  <motion.div
                    key="signin"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.22, ease: EASE_OUT }}
                  >
                    <QrCodeScanLogin
                      mode="signin"
                      externalError={error}
                      onQrConfirmed={() => {
                        toast('QR Check-In verified! Starting OS screen-time tracker…');
                        window.location.href = '/os';
                      }}
                      onPasswordSubmit={async (em, pw) => {
                        setError('');
                        try {
                          const res = await fetch('/api/v1/auth/login', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email: em, password: pw }),
                          });
                          const data = await res.json();
                          if (!res.ok) {
                            const msg = data.error || 'Invalid credentials';
                            setError(msg);
                            toast(msg, 'err');
                            return msg;
                          }
                          window.location.href = '/os';
                          return null;
                        } catch {
                          const msg = 'Unable to reach Betterway authentication server. Please retry.';
                          setError(msg);
                          return msg;
                        }
                      }}
                    />
                  </motion.div>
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
                      <h2 className="font-display text-[22px] font-extrabold tracking-[-0.03em] text-[var(--bw-ink)]">
                        Register for a staff seat
                      </h2>
                      <p className="text-xs text-[var(--bw-muted)] mt-0.5">
                        Seats are provisioned directly by Warda Kapadia &amp; Shabib Siraj.
                      </p>
                    </div>

                    {reqPrepared ? (
                      <div className="p-4 rounded-lg bg-[var(--bw-primary-tint)] border border-[var(--bw-primary)]/22 text-[var(--bw-primary-hover)] text-xs space-y-3">
                        <div className="font-bold flex items-center gap-1.5 text-sm">
                          <CheckCircle2 size={16} /> Seat Request Draft Ready
                        </div>
                        <p className="leading-relaxed">
                          Send the pre-filled email below to Warda Kapadia &amp; Shabib Siraj to activate your seat for{' '}
                          <strong>{reqName}</strong> ({reqRole}).
                        </p>
                        <a
                          href={seatMailtoHref}
                          className="w-full py-2.5 rounded-full text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                          style={{
                            background: 'var(--bw-primary)',
                          }}
                        >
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
                            className="w-full h-10 ps-9 pe-3.5 rounded-md bg-[var(--bw-card)] border border-[var(--bw-primary)]/20 text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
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
                            className="w-full h-10 ps-9 pe-3.5 rounded-md bg-[var(--bw-card)] border border-[var(--bw-primary)]/20 text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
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
                              className="w-full h-10 ps-8 pe-3 rounded-md bg-[var(--bw-card)] border border-[var(--bw-primary)]/20 text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
                            />
                          </div>
                          <select
                            value={reqRole}
                            onChange={(e) => setReqRole(e.target.value)}
                            className="h-10 px-3 rounded-md bg-[var(--bw-card)] border border-[var(--bw-primary)]/20 text-xs font-semibold text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]"
                          >
                            <option>Mortgage Advisor</option>
                            <option>Loan Coordinator</option>
                            <option>RERA Broker Partner</option>
                            <option>Accounts / Operations</option>
                          </select>
                        </div>
                        <button
                          type="submit"
                          className="w-full min-h-[44px] rounded-full text-xs font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                          style={{
                            background: 'var(--bw-primary)',
                            boxShadow: '0 12px 24px -10px rgba(27,148,116,0.55)',
                          }}
                        >
                          <UserPlus size={15} /> Prepare Seat Request Email
                        </button>
                      </>
                    )}
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Local Demo Staff Switcher */}
              {demoMode && demoAccounts.length > 0 && (
                <div className="pt-4 border-t border-[var(--bw-primary)]/12 space-y-2.5">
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
                        className="p-2.5 rounded-2xl bg-[var(--bw-card)] hover:bg-[var(--bw-panel)] hover:text-white border border-[var(--bw-primary)]/15 hover:border-[var(--bw-primary)] flex items-center gap-2.5 text-start transition cursor-pointer group shadow-sm"
                      >
                        <StaffAvatar name={acc.name} avatarUrl={acc.avatarUrl} initials={acc.initials} size="sm" />
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-bold truncate">{acc.name}</div>
                          <div className="text-[9.5px] text-[var(--bw-muted)] group-hover:text-[var(--bw-gold-soft)] truncate">
                            {acc.designation}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Compliance Trust Strip */}
              <div className="pt-3 border-t border-[var(--bw-primary)]/12 flex items-center justify-between gap-2 text-[11px] text-[var(--bw-muted)]">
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
