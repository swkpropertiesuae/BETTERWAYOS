'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Crown,
  Landmark,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  TrendingDown,
  UserRound,
  UserPlus,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { LogoAmbientBackground } from '@/components/os/LogoAmbientBackground';
import { QrCodeScanLogin } from '@/components/ui/qr-code-scan-login';
import { fmtAed, StaffAvatar } from '@/components/os/UiKit';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { PROPOSAL_BANKS } from '@/lib/domain/proposal-rates';
import { trusteeFeeForValue } from '@/lib/domain/proposal-sheet';
import {
  syncEmploymentAndResidency,
  type CbuaeBorrowerProfile,
  type CbuaeResidency,
} from '@/lib/domain/cbuae-math';
import { BETTERWAY_CORPORATE_IDENTITY, BETTERWAY_SOVEREIGN_ASSETS, LOCKED_BASE_VERSION } from '@/lib/domain/brand-baseline';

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

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const SOVEREIGN_CARD_STYLE: React.CSSProperties = {
  background: 'rgba(255, 255, 255, 0.97)',
  border: '1px solid rgba(215, 177, 88, 0.34)',
  boxShadow:
    '0 32px 76px -24px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
  backdropFilter: 'blur(18px)',
};

const SOVEREIGN_SUBTILE_STYLE: React.CSSProperties = {
  background: 'linear-gradient(155deg, #fbfaf7 0%, #f4f1e8 100%)',
  border: '1px solid #dedad0',
  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.9)',
};

export default function LoginPage() {
  const { demoMode, demoAccounts, switchDemoAccount, toast } = useOs();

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

  // Interactive 2026 UAE Mortgage Estimator with bidirectional Employment <-> Residency Sync
  const [propPrice, setPropPrice] = useState(3_500_000);
  const [residency, setResidency] = useState<CbuaeResidency>('expat_resident');
  const [employment, setEmployment] = useState<CbuaeBorrowerProfile>('salaried');

  const handleEstimatorSync = (changed: 'employment' | 'residency', val: string) => {
    const synced = syncEmploymentAndResidency({
      changed,
      employment: changed === 'employment' ? (val as CbuaeBorrowerProfile) : employment,
      residency: changed === 'residency' ? (val as CbuaeResidency) : residency,
    });
    setEmployment(synced.employment);
    setResidency(synced.residency);
  };

  const bestRate =
    residency === 'non_resident'
      ? 4.99
      : employment === 'self_employed_full' || employment === 'self_employed_low_doc'
        ? 4.49
        : 3.89;

  const liveCalc = useMemo(() => {
    const ltv =
      residency === 'non_resident' || employment === 'self_employed_low_doc'
        ? 0.6
        : residency === 'uae_national'
          ? propPrice > 5_000_000
            ? 0.75
            : 0.85
          : propPrice > 5_000_000
            ? 0.7
            : 0.8;
    const loan = Math.round(propPrice * ltv);
    const downPayment = propPrice - loan;
    const dldFee = Math.round(propPrice * 0.04 + 580 + trusteeFeeForValue(propPrice));
    const monthlyRate = bestRate / 100 / 12;
    const months = 25 * 12;
    const emi = Math.round(
      (loan * monthlyRate * Math.pow(1 + monthlyRate, months)) / (Math.pow(1 + monthlyRate, months) - 1),
    );
    return { ltvPct: Math.round(ltv * 100), loan, downPayment, dldFee, emi };
  }, [propPrice, residency, employment, bestRate]);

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
      {/* Sovereign DIFC Animated Midnight Navy, Sculpted Emerald & Brushed Gold Corporate Stage */}
      <div className="relative min-h-[100dvh] flex flex-col bg-[#050b16] text-[#0b1320] selection:bg-[#070e1a] selection:text-[#ecd9a2] overflow-x-hidden">
        <LogoAmbientBackground variant="login" enabled />

        {/* Frosted Midnight Banking Navy Live UAE Rate Ribbon */}
        <div className="relative z-10 w-full bg-[#050b16]/85 backdrop-blur-md border-b border-[#d7b158]/30 overflow-hidden py-2.5 text-white">
          <div className="bw-ticker-track items-center gap-6 px-4" style={{ animationDuration: '76s' }}>
            {[...LIVE_DUBAI_TICKER, ...LIVE_DUBAI_TICKER].map((item, i) => (
              <div key={`${item.label}-${i}`} className="inline-flex items-center gap-2 text-[11px] whitespace-nowrap">
                <span className="size-1.5 rounded-full bg-[#d7b158]" />
                <span className="font-semibold text-slate-300 tracking-[0.04em]">{item.label}</span>
                <span className="font-mono-num font-bold text-[#ecd9a2]">{item.value}</span>
                <span className="px-2 py-0.5 rounded-full bg-[#0e6954]/25 text-[9px] font-bold text-[#8adbc4] tracking-wider border border-[#179373]/35">
                  {item.tag}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Main Split Sovereign Corporate Stage */}
        <div className="relative z-10 flex-1 px-4 py-6 sm:p-6 lg:p-8 grid lg:grid-cols-[1.12fr_0.95fr] gap-6 max-w-[1380px] w-full mx-auto items-stretch">
          {/* Left Sovereign DIFC Institutional Advisory Showcase */}
          <motion.section
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            aria-label="Dubai mortgage desk overview"
            className="hidden lg:flex flex-col justify-between rounded-[24px] p-8 xl:p-10 overflow-hidden relative"
            style={SOVEREIGN_CARD_STYLE}
          >
            {/* 21st.dev Animated Emerald -> Gold -> Navy Perimeter Top Specular Beam */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
              style={{
                background: 'linear-gradient(90deg, #0e6954 0%, #179373 26%, #d7b158 55%, #070e1a 100%)',
                backgroundSize: '200% 100%',
                animation: 'bwWelcomeBeamSweep 12s ease-in-out infinite',
              }}
            />

            <div className="space-y-6">
              {/* Brand Bar + Live Dubai Clock */}
              <div className="flex items-center justify-between gap-3 pb-5 border-b border-[#dedad0]">
                <img
                  src={BETTERWAY_SOVEREIGN_ASSETS.headerLight}
                  alt="Betterway Mortgages"
                  className="h-10 w-auto object-contain"
                />
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#070e1a] border border-[#d7b158]/35 text-[11px] font-mono-num font-semibold text-[#ecd9a2]">
                  <span className="size-1.5 rounded-full bg-[#179373]" />
                  {dubaiClock}
                </div>
              </div>

              {/* Corporate Headline (Switzer Display + Editorial Serif Accent) */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#8a6518]">
                  <span className="inline-block h-3.5 w-[2.5px] rounded-full bg-[#d7b158]" aria-hidden />
                  <Activity size={13} className="text-[#0e6954]" />
                  <span>DET Licence #{BETTERWAY_CORPORATE_IDENTITY.detLicenceNumber} · DUL {BETTERWAY_CORPORATE_IDENTITY.dulNumber} · v{LOCKED_BASE_VERSION}</span>
                </div>
                <h1 className="font-display text-[#070e1a] text-3xl xl:text-[39px] font-bold leading-[1.07] tracking-[-0.035em]">
                  Dubai mortgage operations,{' '}
                  <span className="font-editorial italic font-normal text-[#0e6954]">built for private-banking precision.</span>
                </h1>
                <p className="text-[13.5px] text-[#475569] leading-relaxed max-w-xl">
                  Structured lifecycle from <strong>1. Leads → 2. Enquiry (CBUAE DBR &amp; Proposals) → 3. Client (Case Login)</strong> with mandatory Co-Borrower parity, creator-only file isolation, day-by-day Owner command, and isolated Client Portal.
                </p>
              </div>

              {/* Interactive 2026 UAE Mortgage Estimator with Synced Employment <-> Residency */}
              <div className="rounded-[20px] p-5 space-y-4" style={SOVEREIGN_SUBTILE_STYLE}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#dedad0]">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#070e1a]">
                    <span className="grid size-7 place-items-center rounded-lg bg-[#070e1a] text-[#d7b158]">
                      <Calculator size={14} />
                    </span>
                    2026 UAE Mortgage Estimator (CBUAE Live)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DUBAI_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setPropPrice(p.price)}
                        className={`px-3 py-1 rounded-full text-[10.5px] font-bold cursor-pointer transition ${
                          propPrice === p.price
                            ? 'bg-[#070e1a] text-[#ecd9a2] border border-[#d7b158]/50'
                            : 'bg-white text-[#273449] border border-[#dedad0] hover:border-[#070e1a]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#516075] font-semibold flex items-center gap-1.5">
                      <Building2 size={13} className="text-[#8a6518]" /> Property Value
                    </span>
                    <span className="font-mono-num font-bold text-lg text-[#070e1a]">{fmtAed(propPrice)}</span>
                  </div>
                  <input
                    type="range"
                    min={800_000}
                    max={15_000_000}
                    step={100_000}
                    value={propPrice}
                    onChange={(e) => setPropPrice(Number(e.target.value))}
                    aria-label="Dubai Property Value"
                    className="w-full accent-[#0e6954] cursor-pointer"
                  />
                  {/* Bidirectional Synced Employment Type <-> Residency Dropdowns */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <label className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#516075]">Employment Type</span>
                      <select
                        value={employment}
                        onChange={(e) => handleEstimatorSync('employment', e.target.value)}
                        className="w-full h-9 px-2.5 rounded-xl bg-white border border-[#c9c4b8] text-xs font-semibold text-[#0b1320] outline-none focus:border-[#0e6954]"
                      >
                        <option value="salaried">Salaried (UAE Resident)</option>
                        <option value="self_employed_full">Self-Employed — Full Doc</option>
                        <option value="self_employed_low_doc">Self-Employed — Low Doc (60%)</option>
                        <option value="non_resident_salaried">Non-Resident — Salaried (60%)</option>
                        <option value="non_resident_self_employed">Non-Resident — Self-Employed (60%)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#516075]">Residency (Synced)</span>
                      <select
                        value={residency}
                        onChange={(e) => handleEstimatorSync('residency', e.target.value)}
                        className="w-full h-9 px-2.5 rounded-xl bg-white border border-[#c9c4b8] text-xs font-semibold text-[#0b1320] outline-none focus:border-[#0e6954]"
                      >
                        <option value="expat_resident">UAE Expat Resident (80%/70%)</option>
                        <option value="uae_national">UAE National (85%/75%)</option>
                        <option value="non_resident">Non-Resident (60% LTV)</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 pt-3 border-t border-[#dedad0]">
                  <div className="p-3 rounded-[14px] bg-[#070e1a] text-white border border-[#d7b158]/35">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#ecd9a2]">Est. Monthly EMI</div>
                    <div className="font-mono-num text-base font-extrabold text-white mt-1">{fmtAed(liveCalc.emi)}</div>
                    <div className="text-[10px] text-slate-300">@ {bestRate}% · 25 yrs</div>
                  </div>
                  <div className="p-3 rounded-[14px] bg-white border border-[#dedad0]">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#516075]">Max Loan ({liveCalc.ltvPct}%)</div>
                    <div className="font-mono-num text-base font-extrabold text-[#070e1a] mt-1">{fmtAed(liveCalc.loan, true)}</div>
                    <div className="text-[10px] text-[#516075]">CBUAE cap</div>
                  </div>
                  <div className="p-3 rounded-[14px] bg-white border border-[#dedad0]">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#516075]">Down Payment</div>
                    <div className="font-mono-num text-base font-extrabold text-[#8a6518] mt-1">{fmtAed(liveCalc.downPayment, true)}</div>
                    <div className="text-[10px] text-[#516075]">{100 - liveCalc.ltvPct}% equity</div>
                  </div>
                  <div className="p-3 rounded-[14px] bg-white border border-[#dedad0]">
                    <div className="text-[9.5px] uppercase font-bold tracking-wider text-[#516075]">4% DLD + Trustee</div>
                    <div className="font-mono-num text-base font-extrabold text-[#070e1a] mt-1">{fmtAed(liveCalc.dldFee, true)}</div>
                    <div className="text-[10px] text-[#0e6954] font-semibold">AED 0 Broker Fee</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Leadership & Statutory Footer */}
            <div className="space-y-4 pt-6">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-[16px] bg-[#fbfaf7] border border-[#dedad0] flex items-center gap-3">
                  <img
                    src="/staff/warda-kapadia.jpg"
                    alt="Warda Kapadia"
                    className="size-11 rounded-full object-cover object-top border-2 border-[#d7b158] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#8a6518]">
                      <Crown size={10} /> Warda&apos;s Place &amp; Corner
                    </div>
                    <div className="font-display font-bold text-sm text-[#070e1a] truncate">Warda Kapadia</div>
                    <div className="text-[11px] text-[#0e6954] font-semibold truncate">Owner, Founder &amp; MD</div>
                  </div>
                </div>
                <div className="p-3.5 rounded-[16px] bg-[#fbfaf7] border border-[#dedad0] flex items-center gap-3">
                  <img
                    src="/staff/shabib-siraj.jpg"
                    alt="Shabib Siraj"
                    className="size-11 rounded-full object-cover object-top border-2 border-[#d7b158] shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#8a6518]">
                      <Crown size={10} /> Shabib&apos;s Place &amp; Corner
                    </div>
                    <div className="font-display font-bold text-sm text-[#070e1a] truncate">Shabib Siraj</div>
                    <div className="text-[11px] text-[#0e6954] font-semibold truncate">Executive Director</div>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#516075]">
                <span>© {new Date().getFullYear()} {BETTERWAY_CORPORATE_IDENTITY.legalName} · Dubai, UAE</span>
                <span className="inline-flex items-center gap-1 text-[#0e6954] font-semibold">
                  <TrendingDown size={12} /> 3M EIBOR {EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%
                </span>
              </div>
            </div>
          </motion.section>

          {/* Right Sovereign Staff Sign-In + Client Application Portal Card */}
          <section className="flex items-center justify-center">
            <motion.div
              initial={false}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.25, ease: EASE_OUT }}
              className="relative w-full max-w-[478px] rounded-[24px] p-6 sm:p-8 space-y-5 overflow-hidden"
              style={SOVEREIGN_CARD_STYLE}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                style={{
                  background: 'linear-gradient(90deg, #0e6954 0%, #179373 26%, #d7b158 55%, #070e1a 100%)',
                  backgroundSize: '200% 100%',
                  animation: 'bwWelcomeBeamSweep 12s ease-in-out infinite',
                }}
              />

              {/* Card Brand Header */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#dedad0]">
                  <img
                    src={BETTERWAY_SOVEREIGN_ASSETS.headerLight}
                    alt="Betterway Mortgages"
                    className="h-9 w-auto object-contain"
                  />
                  <span className="px-3 py-1 rounded-full bg-[#070e1a] border border-[#d7b158]/40 text-[#ecd9a2] text-[10px] font-bold uppercase tracking-[0.08em] inline-flex items-center gap-1.5">
                    <Landmark size={11} className="text-[#d7b158]" /> Dubai OS
                  </span>
                </div>

                {/* Mobile Compact Live Dubai Rate Strip */}
                <div className="lg:hidden px-3.5 py-2.5 rounded-xl bg-[#fbfaf7] border border-[#dedad0] flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#070e1a]">
                    <Landmark size={13} className="text-[#0e6954]" /> Best 2026: 3.89%
                  </span>
                  <span className="font-mono-num font-bold text-[#8a6518]">
                    3M EIBOR {EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}%
                  </span>
                </div>

                {/* Sovereign Pill Switcher */}
                <div className="relative grid grid-cols-2 p-1 rounded-full bg-[#f1efe9] border border-[#dedad0]">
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
                          active ? 'text-[#ecd9a2]' : 'text-[#516075] hover:text-[#070e1a]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="bw-login-tab-pill"
                            transition={{ type: 'spring', bounce: 0.16, duration: 0.36 }}
                            className="absolute inset-0 -z-10 rounded-full bg-[#070e1a] border border-[#d7b158]/40"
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
                    transition={{ duration: 0.2, ease: EASE_OUT }}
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
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    onSubmit={onRequestAccess}
                    className="space-y-3.5"
                  >
                    <div>
                      <h2 className="font-display text-[22px] font-extrabold tracking-[-0.03em] text-[#070e1a]">
                        Register for a staff seat
                      </h2>
                      <p className="text-xs text-[#516075] mt-0.5">
                        Seats are provisioned directly by Warda Kapadia &amp; Shabib Siraj.
                      </p>
                    </div>

                    {reqPrepared ? (
                      <div className="p-4 rounded-[18px] bg-[#edf7f4] border border-[#c5e4da] text-[#0a4a3e] text-xs space-y-3">
                        <div className="font-bold flex items-center gap-1.5 text-sm">
                          <CheckCircle2 size={16} /> Seat Request Draft Ready
                        </div>
                        <p className="leading-relaxed">
                          Send the pre-filled email below to Warda Kapadia &amp; Shabib Siraj to activate your seat for{' '}
                          <strong>{reqName}</strong> ({reqRole}).
                        </p>
                        <a
                          href={seatMailtoHref}
                          className="w-full py-2.5 rounded-full text-xs font-bold text-white bg-[#070e1a] inline-flex items-center justify-center gap-1.5"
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
                            className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[#516075]"
                          />
                          <input
                            required
                            value={reqName}
                            onChange={(e) => setReqName(e.target.value)}
                            placeholder="Full Name *"
                            className="w-full h-10 ps-9 pe-3.5 rounded-xl bg-white border border-[#c9c4b8] text-xs text-[#0b1320] outline-none focus:border-[#0e6954]"
                          />
                        </div>
                        <div className="relative">
                          <Mail
                            size={14}
                            aria-hidden
                            className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[#516075]"
                          />
                          <input
                            type="email"
                            required
                            value={reqEmail}
                            onChange={(e) => setReqEmail(e.target.value)}
                            placeholder="Work Email (@betterwaymortgages.com) *"
                            className="w-full h-10 ps-9 pe-3.5 rounded-xl bg-white border border-[#c9c4b8] text-xs text-[#0b1320] outline-none focus:border-[#0e6954]"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="relative">
                            <Phone
                              size={13}
                              aria-hidden
                              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[#516075]"
                            />
                            <input
                              value={reqPhone}
                              onChange={(e) => setReqPhone(e.target.value)}
                              placeholder="+971 50 ..."
                              className="w-full h-10 ps-8 pe-3 rounded-xl bg-white border border-[#c9c4b8] text-xs text-[#0b1320] outline-none focus:border-[#0e6954]"
                            />
                          </div>
                          <select
                            value={reqRole}
                            onChange={(e) => setReqRole(e.target.value)}
                            className="h-10 px-3 rounded-xl bg-white border border-[#c9c4b8] text-xs font-semibold text-[#0b1320] outline-none focus:border-[#0e6954]"
                          >
                            <option>Mortgage Advisor</option>
                            <option>Loan Coordinator</option>
                            <option>RERA Broker Partner</option>
                            <option>Accounts / Operations</option>
                          </select>
                        </div>
                        <button
                          type="submit"
                          className="w-full min-h-[44px] rounded-full text-xs font-bold text-white bg-[#070e1a] border border-[#d7b158]/40 hover:border-[#d7b158] inline-flex items-center justify-center gap-2 cursor-pointer transition"
                        >
                          <UserPlus size={15} /> Prepare Seat Request Email
                        </button>
                      </>
                    )}
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Dedicated Client Application Portal Link */}
              <div className="rounded-2xl bg-[#fbfaf7] border border-[#e6d6aa] p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#8a6518] flex items-center gap-1">
                    <Lock size={11} /> Client Application Portal
                  </div>
                  <div className="text-xs font-bold text-[#070e1a] mt-0.5">
                    Have a Case Reference ID &amp; Temp Password?
                  </div>
                  <div className="text-[11px] text-[#516075]">
                    Track status, upload Main &amp; Co-Borrower docs securely.
                  </div>
                </div>
                <Link
                  href="/portal"
                  className="px-3.5 py-2 rounded-full bg-[#070e1a] hover:bg-[#132238] text-[#ecd9a2] border border-[#d7b158]/40 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition"
                >
                  Open Portal <ArrowRight size={13} />
                </Link>
              </div>

              {/* Local Demo Staff Switcher */}
              {demoMode && demoAccounts.length > 0 && (
                <div className="pt-4 border-t border-[#dedad0] space-y-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#8a6518] flex items-center justify-between">
                    <span>1-Click Staff Access (Local Mode)</span>
                    <ShieldCheck size={13} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pe-1">
                    {demoAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => void switchDemoAccount(acc.email)}
                        className="p-2.5 rounded-xl bg-[#fbfaf7] hover:bg-[#070e1a] hover:text-white border border-[#dedad0] hover:border-[#d7b158] flex items-center gap-2.5 text-start transition cursor-pointer group"
                      >
                        <StaffAvatar name={acc.name} avatarUrl={acc.avatarUrl} initials={acc.initials} size="sm" />
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-bold truncate">{acc.name}</div>
                          <div className="text-[9.5px] text-[#516075] group-hover:text-[#ecd9a2] truncate">
                            {acc.designation}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Compliance Trust Strip */}
              <div className="pt-3 border-t border-[#dedad0] flex items-center justify-between gap-2 text-[11px] text-[#516075]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-[#0e6954] shrink-0" />
                  UAE CBUAE &amp; PDPL audit-logged session
                </span>
                <span className="font-mono-num text-[10px] font-semibold">Web · iOS · Android</span>
              </div>
            </motion.div>
          </section>
        </div>

        {/* Institutional Dark-Glass Footer Bar on Animated Corporate Stage */}
        <footer className="relative z-10 border-t border-white/10 bg-[#050b16]/75 backdrop-blur-md px-4 sm:px-8 py-3">
          <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300/85">
            <div className="inline-flex items-center gap-2.5">
              <img
                src={BETTERWAY_SOVEREIGN_ASSETS.headerDark}
                alt="Betterway Mortgages"
                className="h-4 w-auto object-contain opacity-90"
              />
              <span className="text-white/20">|</span>
              <span>{BETTERWAY_CORPORATE_IDENTITY.legalName} · {BETTERWAY_CORPORATE_IDENTITY.authority}</span>
            </div>
            <div className="inline-flex items-center gap-3 font-mono-num text-[10.5px] text-[#ecd9a2]/85">
              <span>DET #{BETTERWAY_CORPORATE_IDENTITY.detLicenceNumber}</span>
              <span className="text-white/25">·</span>
              <span>DUL {BETTERWAY_CORPORATE_IDENTITY.dulNumber}</span>
              <span className="text-white/25">·</span>
              <span className="text-[#8adbc4]">AES-256 Encrypted</span>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
