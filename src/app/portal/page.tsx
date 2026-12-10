'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileUp,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Phone,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { LogoAmbientBackground } from '@/components/os/LogoAmbientBackground';
import { calculateAssessedMonthlyIncome } from '@/lib/domain/cbuae-math';
import { PIPELINE_STAGES, STAGE_ORDER_MAP } from '@/lib/domain/workflow';
import type { ApplicantProfile, CaseLoginDocument, ClientSafeCaseLogin } from '@/lib/case-logins/types';

function formatAed(n: number | undefined): string {
  if (!n || !Number.isFinite(n)) return 'AED 0';
  return `AED ${Math.round(n).toLocaleString('en-US')}`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Dubai',
    });
  } catch {
    return iso;
  }
}

function formatEmploymentLabel(emp: string): string {
  switch (emp) {
    case 'salaried':
      return 'UAE Salaried';
    case 'self_employed_full':
      return 'Self-Employed (Full Doc / 12M CTO)';
    case 'self_employed_low_doc':
      return 'Self-Employed (Low-Doc Bank Credits)';
    case 'non_resident_salaried':
      return 'Non-Resident (Salaried Overseas)';
    case 'non_resident_self_employed':
      return 'Non-Resident (Self-Employed Overseas)';
    default:
      return emp;
  }
}

function formatResidencyLabel(res: string): string {
  switch (res) {
    case 'uae_national':
      return 'UAE National';
    case 'expat_resident':
      return 'UAE Resident (Expat)';
    case 'non_resident':
      return 'Non-Resident (Overseas)';
    default:
      return res;
  }
}

function DocStatusBadge({ status }: { status: CaseLoginDocument['status'] }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#0E6954]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0E6954] border border-[#0E6954]/25">
        <CheckCircle2 className="h-3 w-3" /> Verified
      </span>
    );
  }
  if (status === 'uploaded') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#8A6518]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#8A6518] border border-[#D7B158]/40">
        <FileCheck2 className="h-3 w-3" /> Uploaded — Under Review
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#991B1B]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#991B1B] border border-[#991B1B]/25">
        Re-upload Required
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#F1EFE9] px-2.5 py-0.5 text-[11px] font-semibold text-[#57534E] border border-[#DDD9CF]">
      <Clock className="h-3 w-3" /> Pending Upload
    </span>
  );
}

function ApplicantSummaryCard({
  title,
  badge,
  applicant,
  relationship,
}: {
  title: string;
  badge: string;
  applicant: ApplicantProfile;
  relationship?: string;
}) {
  const isSelfEmployed =
    applicant.employmentType === 'self_employed_full' ||
    applicant.employmentType === 'self_employed_low_doc' ||
    applicant.employmentType === 'non_resident_self_employed';

  const assessedMonthlyAed = calculateAssessedMonthlyIncome({
    residency: applicant.residency,
    borrowerProfile: applicant.employmentType,
    selfEmployedMethod:
      applicant.selfEmployedMethod ??
      (isSelfEmployed && applicant.annualTurnover12mAed > 0 ? 'turnover_12m' : undefined),
    monthlyIncomeAed: applicant.monthlyIncomeAed,
    annualCompanyTurnover12mAed: applicant.annualTurnover12mAed,
    industryMarginPct: applicant.industryMarginPct,
    companySharePct: applicant.companySharePct,
  }).assessedMonthlyIncomeAed;

  return (
    <div className="rounded-xl border border-[#DDD9CF] bg-white p-5 shadow-[0_1px_2px_rgba(7,14,26,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6DC] pb-3">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8A6518]">{badge}</span>
          <h3 className="mt-0.5 text-base font-bold text-[#070E1A]">{applicant.fullName}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {relationship && (
            <span className="rounded-md border border-[#DDD9CF] bg-[#FBFAF7] px-2 py-0.5 text-[11px] font-semibold text-[#070E1A]">
              {relationship}
            </span>
          )}
          <span className="rounded-md bg-[#070E1A] px-2 py-0.5 text-[11px] font-semibold text-[#D7B158]">
            {title}
          </span>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-x-4 gap-y-2.5 text-xs sm:grid-cols-2">
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Official Work Email</dt>
          <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-[#070E1A] break-all">
            <Mail className="h-3.5 w-3.5 shrink-0 text-[#0E6954]" />
            {applicant.workEmail}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Mobile / Phone</dt>
          <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-[#1E293B]">
            <Phone className="h-3.5 w-3.5 shrink-0 text-[#8A6518]" />
            {applicant.phone || '—'}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Residency Status</dt>
          <dd className="mt-0.5 font-medium text-[#1E293B]">{formatResidencyLabel(applicant.residency)}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Employment Profile</dt>
          <dd className="mt-0.5 font-medium text-[#1E293B]">{formatEmploymentLabel(applicant.employmentType)}</dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            {isSelfEmployed ? 'Company Name & Shareholding' : 'Employer & Designation'}
          </dt>
          <dd className="mt-0.5 font-medium text-[#1E293B]">
            {applicant.employerOrCompanyName || '—'}
            {isSelfEmployed && applicant.companySharePct > 0 ? ` (${applicant.companySharePct}% Share)` : ''}
            {!isSelfEmployed && applicant.designationOrActivity ? ` · ${applicant.designationOrActivity}` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
            {isSelfEmployed ? '12M Turnover / Assessed Monthly' : 'Monthly Salary / Income'}
          </dt>
          <dd className="mt-0.5 font-semibold text-[#0E6954]">
            {isSelfEmployed && applicant.annualTurnover12mAed > 0
              ? `${formatAed(applicant.annualTurnover12mAed)} / yr (${formatAed(assessedMonthlyAed)}/mo)`
              : `${formatAed(assessedMonthlyAed)} / mo`}
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Nationality & Age</dt>
          <dd className="mt-0.5 font-medium text-[#1E293B]">
            {applicant.nationality || '—'} · {applicant.ageYears} yrs
          </dd>
        </div>
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">Emirates ID / Passport</dt>
          <dd className="mt-0.5 font-mono text-[11px] font-medium text-[#1E293B]">
            {applicant.emiratesId || applicant.passportNo || '—'}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default function ClientApplicationPortalPage() {
  const [application, setApplication] = useState<ClientSafeCaseLogin | null>(null);

  // Auth form state
  const [authTab, setAuthTab] = useState<'signup' | 'login'>('signup');
  const [refId, setRefId] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Portal workspace state
  const [docTab, setDocTab] = useState<'main_applicant' | 'co_borrower' | 'property'>('main_applicant');
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const loadOwnApplication = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/portal/me', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { authenticated?: boolean; application?: ClientSafeCaseLogin | null };
        setApplication(data.authenticated && data.application ? data.application : null);
      } else {
        setApplication(null);
      }
    } catch {
      setApplication(null);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const qRef = params.get('ref');
      if (qRef) setRefId(qRef.trim().toUpperCase());
      const qMode = params.get('mode');
      if (qMode === 'login') setAuthTab('login');
    }
    void loadOwnApplication();
  }, [loadOwnApplication]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!refId.trim()) {
      setAuthError('Please enter your Case Reference ID (e.g., BW-LGN-2026-K7M4QX).');
      return;
    }
    if (!tempPassword.trim()) {
      setAuthError('Please enter the one-time Temporary Password issued at Case Login.');
      return;
    }
    if (newPassword.length < 8) {
      setAuthError('Your permanent password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setAuthError('New password and confirmation do not match.');
      return;
    }

    setAuthBusy(true);
    try {
      const res = await fetch('/api/v1/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'signup',
          refId: refId.trim().toUpperCase(),
          tempPassword: tempPassword.trim(),
          newPassword,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; application?: ClientSafeCaseLogin; error?: string };
      if (!res.ok || !data.application) {
        setAuthError(data.error || 'Could not activate portal account.');
        return;
      }
      setApplication(data.application);
      setBanner({
        kind: 'success',
        text: `Portal activated for ${data.application.refId}. Your temporary password has been permanently retired.`,
      });
      setTempPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setAuthError('Network error while activating your portal account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!refId.trim() || !loginPassword) {
      setAuthError('Enter your Case Reference ID and password to continue.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch('/api/v1/portal/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          refId: refId.trim().toUpperCase(),
          password: loginPassword,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; application?: ClientSafeCaseLogin; error?: string };
      if (!res.ok || !data.application) {
        setAuthError(data.error || 'Invalid Reference ID or password.');
        return;
      }
      setApplication(data.application);
      setLoginPassword('');
      setBanner(null);
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/v1/portal/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    }).catch(() => {});
    setApplication(null);
    setDocTab('main_applicant');
    setBanner(null);
    setRefId('');
    setTempPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setLoginPassword('');
    setNoteDraft('');
    setAuthError(null);
  };

  const handleUploadFile = async (doc: CaseLoginDocument, file: File | null) => {
    if (!file || !application) return;
    if (doc.status === 'verified') {
      setBanner({ kind: 'error', text: 'Verified documents are locked and cannot be overwritten.' });
      return;
    }
    if (uploadingDocId !== null) return;
    setUploadingDocId(doc.id);
    setBanner(null);
    try {
      const formData = new FormData();
      formData.append('docId', doc.id);
      formData.append('file', file, file.name);
      const res = await fetch('/api/v1/portal/documents/file', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        application?: ClientSafeCaseLogin;
        error?: string;
      };
      if (!res.ok || !data.application) {
        setBanner({ kind: 'error', text: data.error || 'Could not upload document.' });
        return;
      }
      setApplication(data.application);
      setBanner({
        kind: 'success',
        text: `"${file.name}" securely uploaded to ${doc.name}. Your coordinator has been notified.`,
      });
    } catch {
      setBanner({ kind: 'error', text: 'Upload failed due to a connection error.' });
    } finally {
      setUploadingDocId(null);
      const input = fileInputRefs.current[doc.id];
      if (input) input.value = '';
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!application || !noteDraft.trim()) return;
    setNoteBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/v1/portal/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetCaseLoginId: application.id,
          message: noteDraft.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; application?: ClientSafeCaseLogin; error?: string };
      if (!res.ok || !data.application) {
        setBanner({ kind: 'error', text: data.error || 'Could not send message.' });
        return;
      }
      setApplication(data.application);
      setNoteDraft('');
      setBanner({ kind: 'success', text: 'Message delivered to your Betterway Mortgage Coordinator.' });
    } catch {
      setBanner({ kind: 'error', text: 'Connection error while sending message.' });
    } finally {
      setNoteBusy(false);
    }
  };

  const docStats = useMemo(() => {
    if (!application) return { total: 0, completed: 0, pct: 0, main: [], co: [], prop: [] as CaseLoginDocument[] };
    const main = application.documents.filter((d) => d.owner === 'main_applicant');
    const co = application.documents.filter((d) => d.owner === 'co_borrower');
    const prop = application.documents.filter((d) => d.owner === 'property');
    const total = application.documents.length;
    const completed = application.documents.filter((d) => d.status === 'uploaded' || d.status === 'verified').length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pct, main, co, prop };
  }, [application]);

  const activeStageDef = useMemo(() => {
    if (!application) return PIPELINE_STAGES[0];
    return PIPELINE_STAGES.find((s) => s.code === application.pipelineStage) ?? PIPELINE_STAGES[0];
  }, [application]);

  const activeStageOrder = application ? (STAGE_ORDER_MAP[application.pipelineStage] ?? 1) : 1;

  const effectiveDocTab = docTab === 'co_borrower' && !application?.coBorrower ? 'main_applicant' : docTab;
  const visibleDocs =
    effectiveDocTab === 'main_applicant'
      ? docStats.main
      : effectiveDocTab === 'co_borrower'
        ? docStats.co
        : docStats.prop;

  return (
    <div className={`relative min-h-screen overflow-x-hidden ${application ? 'bg-[#F1EFE9] text-[#070E1A]' : 'bg-[#04251d] text-[#070E1A]'}`}>
      <LogoAmbientBackground variant={application ? 'os' : 'login'} enabled />

      {/* Glossy Institutional Emerald Top Navigation */}
      <header className="relative z-10 border-b border-[#d7b158]/30 bg-[linear-gradient(90deg,rgba(4,42,33,0.94),rgba(7,68,53,0.92),rgba(4,42,33,0.94))] backdrop-blur-md text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-4">
            <img
              src="/brand/betterway-logo-horizontal-dark-transparent.svg"
              alt="Betterway Mortgages"
              className="h-10 w-auto select-none"
            />
            <div className="hidden h-6 w-px bg-white/15 sm:block" />
            <div className="hidden sm:block">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#D7B158]">
                Private Client Portal
              </p>
              <p className="text-xs text-white/75">Isolated Single-Application Mortgage Workspace</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {application ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D7B158]/40 bg-[#D7B158]/10 px-3 py-1 text-xs font-semibold text-[#D7B158]">
                  <Lock className="h-3.5 w-3.5" />
                  Ref: {application.refId}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d7b158]/40 bg-white/5 px-4 py-2 text-xs font-semibold text-white/95 transition hover:bg-white/15"
              >
                Staff OS Login
                <ArrowRight className="h-3.5 w-3.5 text-[#D7B158]" />
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl px-5 py-8 sm:px-8">
        {!application ? (
          /* ===================== UNAUTHENTICATED PORTAL SIGNUP / LOGIN ===================== */
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            {/* Left 21st.dev Sovereign Guarantee Hero Card */}
            <section className="lg:col-span-6 bw-welcome-hero p-7 sm:p-9 text-white">
              <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#ecd9a2]">
                <span className="inline-block h-3.5 w-[2px] rounded-full bg-[#d7b158]" aria-hidden />
                <ShieldCheck className="h-3.5 w-3.5 text-[#8adbc4]" />
                UAE CBUAE · DIFC Sovereign Standard
              </div>

              <h1 className="mt-4 font-display text-3xl font-bold tracking-[-0.032em] leading-tight text-white sm:text-[38px]">
                Track Your Dubai Mortgage{' '}
                <span className="font-editorial italic font-normal text-[#ecd9a2]">in Real Time</span>
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-300/90">
                Created automatically the moment your Betterway Advisor or Coordinator opens your official Case Login.
                Activate once with your Case Reference ID and one-time Temporary Password to upload documents, verify
                Main Applicant &amp; Co-Borrower records, and monitor every bank milestone.
              </p>

              <div className="mt-7 space-y-4">
                <div className="bw-welcome-kpi flex items-start gap-3.5 p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#D7B158]/15 text-[#D7B158]">
                    <Lock className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">Hardcoded Single-Application Isolation</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/70">
                      Every client session is cryptographically bound strictly to its own Case Reference ID. You can view
                      and upload strictly to your own application — zero visibility of any other file on the platform.
                    </p>
                  </div>
                </div>

                <div className="bw-welcome-kpi flex items-start gap-3.5 p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#179373]/20 text-[#8adbc4]">
                    <Users className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">Main Applicant &amp; Co-Borrower 1:1 Vault</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/70">
                      Dedicated parallel checklists for both Main Applicant and Co-Borrower (including Official Work
                      Email verification, Emirates ID, Passport, Bank Statements, and Property Form F / Title Deed).
                    </p>
                  </div>
                </div>

                <div className="bw-welcome-kpi flex items-start gap-3.5 p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#D7B158]/15 text-[#D7B158]">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-white">12-Stage Live Bank Pipeline Visibility</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/70">
                      Follow every milestone from Document Collection &amp; Bank Submission through Pre-Approval (AIP),
                      Valuation, Final Offer Letter (FOL), Developer NOC, and DLD Transfer.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-7 rounded-xl border border-[#D7B158]/30 bg-[#D7B158]/10 px-4 py-3 text-xs text-white/85">
                <span className="font-bold text-[#D7B158]">Where do I find my credentials?</span> Your Case Reference ID
                (format <span className="font-mono text-white">BW-LGN-YYYY-XXXXXX</span>) and one-time Temporary Password
                are sent to your official email and WhatsApp by your Betterway Advisor immediately upon Case Login.
              </div>
            </section>

            {/* Right Sovereign Porcelain Signup / Sign-In Card */}
            <section className="relative overflow-hidden lg:col-span-6 rounded-[24px] border border-[#d7b158]/35 bg-white/97 p-7 sm:p-9 shadow-[0_32px_76px_-24px_rgba(0,0,0,0.62)] backdrop-blur-xl">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                style={{
                  background: 'linear-gradient(90deg, #0e6954 0%, #179373 26%, #d7b158 55%, #070e1a 100%)',
                  backgroundSize: '200% 100%',
                  animation: 'bwWelcomeBeamSweep 12s ease-in-out infinite',
                }}
              />
              <div className="flex rounded-xl border border-[#DDD9CF] bg-[#F1EFE9] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signup');
                    setAuthError(null);
                  }}
                  className={`flex-1 rounded-lg px-4 py-2.5 text-xs font-bold transition cursor-pointer ${
                    authTab === 'signup'
                      ? 'bg-[#070E1A] text-white shadow-sm'
                      : 'text-[#475569] hover:text-[#070E1A]'
                  }`}
                >
                  First-Time Signup (Temp Password)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setAuthError(null);
                  }}
                  className={`flex-1 rounded-lg px-4 py-2.5 text-xs font-bold transition cursor-pointer ${
                    authTab === 'login'
                      ? 'bg-[#070E1A] text-white shadow-sm'
                      : 'text-[#475569] hover:text-[#070E1A]'
                  }`}
                >
                  Returning Client Sign In
                </button>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="mt-5 rounded-xl border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-xs font-semibold text-[#991B1B]"
                >
                  {authError}
                </div>
              )}

              {authTab === 'signup' ? (
                <form onSubmit={handleSignup} className="mt-6 space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-[#070E1A]">Activate Your Client Portal</h2>
                    <p className="mt-1 text-xs text-[#57534E]">
                      Enter the Reference ID and Temporary Password provided by Betterway Mortgages to set your private
                      permanent password.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="portal-signup-ref" className="block text-xs font-bold text-[#070E1A]">
                      Case Reference ID <span className="text-[#991B1B]">*</span>
                    </label>
                    <input
                      id="portal-signup-ref"
                      type="text"
                      required
                      value={refId}
                      onChange={(e) => setRefId(e.target.value.toUpperCase())}
                      placeholder="BW-LGN-2026-K7M4QX"
                      className="mt-1.5 w-full rounded-lg border border-[#C8C3B8] bg-white px-3.5 py-2.5 font-mono text-sm font-semibold text-[#070E1A] placeholder:text-[#94A3B8] focus:border-[#0E6954] focus:outline-none focus:ring-2 focus:ring-[#0E6954]/20"
                    />
                  </div>

                  <div>
                    <label htmlFor="portal-signup-temp" className="block text-xs font-bold text-[#070E1A]">
                      One-Time Temporary Password <span className="text-[#991B1B]">*</span>
                    </label>
                    <input
                      id="portal-signup-temp"
                      type="text"
                      required
                      value={tempPassword}
                      onChange={(e) => setTempPassword(e.target.value)}
                      placeholder="BW-XXXX-XXXX"
                      className="mt-1.5 w-full rounded-lg border border-[#C8C3B8] bg-white px-3.5 py-2.5 font-mono text-sm text-[#070E1A] placeholder:text-[#94A3B8] focus:border-[#0E6954] focus:outline-none focus:ring-2 focus:ring-[#0E6954]/20"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="portal-signup-pass" className="block text-xs font-bold text-[#070E1A]">
                        Set Permanent Password <span className="text-[#991B1B]">*</span>
                      </label>
                      <input
                        id="portal-signup-pass"
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min. 8 characters"
                        className="mt-1.5 w-full rounded-lg border border-[#C8C3B8] bg-white px-3.5 py-2.5 text-sm text-[#070E1A] placeholder:text-[#94A3B8] focus:border-[#0E6954] focus:outline-none focus:ring-2 focus:ring-[#0E6954]/20"
                      />
                    </div>
                    <div>
                      <label htmlFor="portal-signup-confirm" className="block text-xs font-bold text-[#070E1A]">
                        Confirm Password <span className="text-[#991B1B]">*</span>
                      </label>
                      <input
                        id="portal-signup-confirm"
                        type="password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        className="mt-1.5 w-full rounded-lg border border-[#C8C3B8] bg-white px-3.5 py-2.5 text-sm text-[#070E1A] placeholder:text-[#94A3B8] focus:border-[#0E6954] focus:outline-none focus:ring-2 focus:ring-[#0E6954]/20"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6954] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0B5544] disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4 text-[#D7B158]" />
                    {authBusy ? 'Activating Account…' : 'Complete Signup & Open My Application'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="mt-6 space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-[#070E1A]">Returning Client Sign In</h2>
                    <p className="mt-1 text-xs text-[#57534E]">
                      Already activated your portal? Sign in with your Case Reference ID and permanent password.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="portal-login-ref" className="block text-xs font-bold text-[#070E1A]">
                      Case Reference ID <span className="text-[#991B1B]">*</span>
                    </label>
                    <input
                      id="portal-login-ref"
                      type="text"
                      required
                      value={refId}
                      onChange={(e) => setRefId(e.target.value.toUpperCase())}
                      placeholder="BW-LGN-2026-K7M4QX"
                      className="mt-1.5 w-full rounded-lg border border-[#C8C3B8] bg-white px-3.5 py-2.5 font-mono text-sm font-semibold text-[#070E1A] placeholder:text-[#94A3B8] focus:border-[#0E6954] focus:outline-none focus:ring-2 focus:ring-[#0E6954]/20"
                    />
                  </div>

                  <div>
                    <label htmlFor="portal-login-pass" className="block text-xs font-bold text-[#070E1A]">
                      Portal Password <span className="text-[#991B1B]">*</span>
                    </label>
                    <input
                      id="portal-login-pass"
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your permanent password"
                      className="mt-1.5 w-full rounded-lg border border-[#C8C3B8] bg-white px-3.5 py-2.5 text-sm text-[#070E1A] placeholder:text-[#94A3B8] focus:border-[#0E6954] focus:outline-none focus:ring-2 focus:ring-[#0E6954]/20"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#070E1A] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#111E36] disabled:opacity-60 cursor-pointer"
                  >
                    <Lock className="h-4 w-4 text-[#D7B158]" />
                    {authBusy ? 'Signing In…' : 'Sign In to My Application'}
                  </button>
                </form>
              )}

              <div className="mt-6 flex items-center justify-between border-t border-[#EAE6DC] pt-4 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0E6954]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Single-Application Scope Enforced
                </span>
                <span>Oud Metha · Dubai, UAE</span>
              </div>
            </section>
          </div>
        ) : (
          /* ===================== AUTHENTICATED ISOLATED SINGLE-APPLICATION WORKSPACE ===================== */
          <div className="space-y-6">
            {banner && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between ${
                  banner.kind === 'success'
                    ? 'border-[#0E6954]/30 bg-[#0E6954]/10 text-[#0E6954]'
                    : 'border-[#991B1B]/30 bg-[#FEF2F2] text-[#991B1B]'
                }`}
              >
                <span>{banner.text}</span>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  className="ml-4 text-[11px] underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Midnight Navy Executive Application Header */}
            <section className="rounded-2xl border border-[#16263F] bg-[#070E1A] p-6 sm:p-7 text-white shadow-[0_8px_24px_rgba(7,14,26,0.12)]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D7B158]/40 bg-[#D7B158]/15 px-3 py-0.5 font-mono text-xs font-bold text-[#D7B158]">
                      {application.refId}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#179373]/40 bg-[#179373]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#5EEAD4]">
                      <ShieldCheck className="h-3 w-3" />
                      STRICT SINGLE-APPLICATION ACCESS
                    </span>
                  </div>
                  <h1 className="mt-3 font-serif text-2xl font-bold text-white sm:text-3xl">
                    {application.mainApplicant.fullName}
                    {application.coBorrower ? ` & ${application.coBorrower.fullName}` : ''}
                  </h1>
                  <p className="mt-1 text-xs text-white/75">
                    {application.propertyDetails.projectOrBuilding} · {application.propertyDetails.community},{' '}
                    {application.propertyDetails.emirate} · Assigned Advisor:{' '}
                    <strong className="text-white">{application.advisorName}</strong>
                  </p>
                </div>

                <div className="rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-right">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#D7B158]">
                    Current Pipeline Stage
                  </p>
                  <p className="mt-0.5 text-base font-bold text-white">
                    {activeStageDef.order}. {activeStageDef.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/70">Updated {formatDateTime(application.updatedAt)}</p>
                </div>
              </div>

              {/* 4 Key Application KPI Tiles */}
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Property Value</p>
                  <p className="mt-1 text-lg font-bold text-white">
                    {formatAed(application.propertyDetails.propertyValueAed)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/70">
                    {application.propertyDetails.propertyType} · {application.propertyDetails.transactionType}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Requested Mortgage</p>
                  <p className="mt-1 text-lg font-bold text-[#D7B158]">
                    {formatAed(application.propertyDetails.requestedLoanAed)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/70">
                    LTV {application.propertyDetails.ltvPct}% · {application.propertyDetails.tenureYears} Years
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Shortlisted Banks</p>
                  <p className="mt-1 text-sm font-bold text-white">
                    {application.propertyDetails.preferredBanks.join(' · ') || 'Being Shortlisted'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/70">Multi-bank neutral routing</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.05] p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">Document Readiness</p>
                  <p className="mt-1 text-lg font-bold text-[#5EEAD4]">
                    {docStats.completed} / {docStats.total} ({docStats.pct}%)
                  </p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-[#179373] transition-all"
                      style={{ width: `${docStats.pct}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Live 12-Step Mortgage Pipeline Tracker */}
            <section className="rounded-2xl border border-[#DDD9CF] bg-white p-6 shadow-[0_1px_2px_rgba(7,14,26,0.04)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8A6518]">
                    Standard 12-Stage UAE Bank Process
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold text-[#070E1A]">Live Application Progress</h2>
                </div>
                <span className="rounded-lg border border-[#DDD9CF] bg-[#FBFAF7] px-3 py-1.5 text-xs font-semibold text-[#070E1A]">
                  Stage {activeStageDef.order} of 12 · {activeStageDef.ownerDesk}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                {PIPELINE_STAGES.map((stage) => {
                  const isCompleted = stage.order < activeStageOrder;
                  const isCurrent = stage.code === application.pipelineStage;
                  return (
                    <div
                      key={stage.code}
                      className={`rounded-xl border p-3 transition ${
                        isCurrent
                          ? 'border-[#D7B158] bg-[#070E1A] text-white shadow-sm ring-1 ring-[#D7B158]/50'
                          : isCompleted
                            ? 'border-[#0E6954]/30 bg-[#0E6954]/[0.07] text-[#070E1A]'
                            : 'border-[#EAE6DC] bg-[#FBFAF7] text-[#64748B]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-mono text-[10px] font-bold ${
                            isCurrent ? 'text-[#D7B158]' : isCompleted ? 'text-[#0E6954]' : 'text-[#94A3B8]'
                          }`}
                        >
                          STEP {String(stage.order).padStart(2, '0')}
                        </span>
                        {isCompleted ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6954]" />
                        ) : isCurrent ? (
                          <span className="h-2 w-2 rounded-full bg-[#D7B158]" />
                        ) : null}
                      </div>
                      <p className={`mt-1 text-xs font-bold ${isCurrent ? 'text-white' : ''}`}>{stage.label}</p>
                      <p className={`mt-0.5 text-[10px] ${isCurrent ? 'text-white/75' : 'text-[#64748B]'}`}>
                        {stage.ownerDesk}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 rounded-xl border border-[#EAE6DC] bg-[#FBFAF7] px-4 py-3 text-xs text-[#334155]">
                <strong className="text-[#070E1A]">Active Stage Milestone ({activeStageDef.label}):</strong>{' '}
                {activeStageDef.requiredEvidence}
              </div>
            </section>

            {/* Interactive Document Upload Vault (Main Applicant | Co-Borrower | Property) */}
            <section className="rounded-2xl border border-[#DDD9CF] bg-white p-6 shadow-[0_1px_2px_rgba(7,14,26,0.04)]">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE6DC] pb-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8A6518]">
                    Encrypted Single-File Vault
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold text-[#070E1A]">
                    Upload Application Documents (Main Applicant &amp; Co-Borrower)
                  </h2>
                  <p className="mt-0.5 text-xs text-[#57534E]">
                    Accepted formats: PDF, JPG, PNG, WEBP, DOC, DOCX, XLS, XLSX. Both borrowers maintain identical
                    document checklists for bank credit underwriting.
                  </p>
                </div>

                <div className="flex flex-wrap rounded-xl border border-[#DDD9CF] bg-[#F1EFE9] p-1">
                  <button
                    type="button"
                    onClick={() => setDocTab('main_applicant')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                      effectiveDocTab === 'main_applicant'
                        ? 'bg-[#070E1A] text-white'
                        : 'text-[#475569] hover:text-[#070E1A]'
                    }`}
                  >
                    Main Applicant ({docStats.main.filter((d) => d.status !== 'pending').length}/{docStats.main.length})
                  </button>
                  {application.coBorrower && (
                    <button
                      type="button"
                      onClick={() => setDocTab('co_borrower')}
                      className={`rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                        effectiveDocTab === 'co_borrower'
                          ? 'bg-[#070E1A] text-white'
                          : 'text-[#475569] hover:text-[#070E1A]'
                      }`}
                    >
                      Co-Borrower ({docStats.co.filter((d) => d.status !== 'pending').length}/{docStats.co.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDocTab('property')}
                    className={`rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                      effectiveDocTab === 'property'
                        ? 'bg-[#070E1A] text-white'
                        : 'text-[#475569] hover:text-[#070E1A]'
                    }`}
                  >
                    Property ({docStats.prop.filter((d) => d.status !== 'pending').length}/{docStats.prop.length})
                  </button>
                </div>
              </div>

              <div className="mt-4 divide-y divide-[#EAE6DC]">
                {visibleDocs.map((doc) => {
                  const isUploading = uploadingDocId === doc.id;
                  const isVerifiedLocked = doc.status === 'verified';
                  const isUploadBlocked = isVerifiedLocked || uploadingDocId !== null;
                  return (
                    <div
                      key={doc.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-[#F1EFE9] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                            {doc.category}
                          </span>
                          {doc.mandatory ? (
                            <span className="text-[10px] font-bold uppercase text-[#991B1B]">Mandatory</span>
                          ) : (
                            <span className="text-[10px] font-semibold uppercase text-[#64748B]">If Applicable</span>
                          )}
                          <DocStatusBadge status={doc.status} />
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[#070E1A]">{doc.name}</p>
                        {doc.fileName && (
                          <p className="mt-0.5 text-[11px] text-[#0E6954]">
                            Attached: <span className="font-mono font-semibold">{doc.fileName}</span>
                            {doc.uploadedAt ? ` · ${formatDateTime(doc.uploadedAt)}` : ''}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0">
                        <input
                          ref={(el) => {
                            fileInputRefs.current[doc.id] = el;
                          }}
                          id={`portal-file-${doc.id}`}
                          type="file"
                          disabled={isUploadBlocked}
                          accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0] ?? null;
                            void handleUploadFile(doc, f);
                          }}
                        />
                        <label
                          htmlFor={isUploadBlocked ? undefined : `portal-file-${doc.id}`}
                          aria-disabled={isUploadBlocked}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                            isVerifiedLocked
                              ? 'border border-[#DDD9CF] bg-[#FBFAF7] text-[#64748B] cursor-not-allowed opacity-75'
                              : uploadingDocId !== null
                                ? 'bg-[#0E6954]/60 text-white cursor-not-allowed'
                                : 'bg-[#0E6954] text-white hover:bg-[#0B5544] cursor-pointer'
                          }`}
                        >
                          <FileUp className="h-3.5 w-3.5" />
                          {isUploading
                            ? 'Uploading…'
                            : isVerifiedLocked
                              ? 'Verified & Locked'
                              : doc.fileName
                                ? 'Replace File'
                                : 'Upload Document'}
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Main Applicant & Optional Co-Borrower Details */}
            <section className={`grid grid-cols-1 gap-6 ${application.coBorrower ? 'lg:grid-cols-2' : ''}`}>
              <ApplicantSummaryCard
                title="Main Applicant"
                badge="PRIMARY BORROWER"
                applicant={application.mainApplicant}
              />
              {application.coBorrower && (
                <ApplicantSummaryCard
                  title="Co-Borrower"
                  badge="OPTIONAL CO-APPLICANT"
                  applicant={application.coBorrower}
                  relationship={application.coBorrower.relationshipToMain}
                />
              )}
            </section>

            {/* Advisor Messages & Stage Timeline */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Direct Advisor Messages */}
              <div className="lg:col-span-7 rounded-2xl border border-[#DDD9CF] bg-white p-6 shadow-[0_1px_2px_rgba(7,14,26,0.04)]">
                <div className="flex items-center gap-2 border-b border-[#EAE6DC] pb-3">
                  <MessageSquare className="h-4 w-4 text-[#0E6954]" />
                  <h2 className="text-base font-bold text-[#070E1A]">
                    Direct Thread with {application.advisorName}
                  </h2>
                </div>

                <div className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                  {application.notes.map((note) => (
                    <div
                      key={note.id}
                      className={`rounded-xl border p-3.5 text-xs ${
                        note.authorType === 'client'
                          ? 'ml-6 border-[#0E6954]/25 bg-[#0E6954]/[0.06]'
                          : 'mr-6 border-[#EAE6DC] bg-[#FBFAF7]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#070E1A]">
                          {note.authorName}{' '}
                          <span className="font-normal text-[#64748B]">
                            ({note.authorType === 'client' ? 'You' : 'Betterway Mortgages'})
                          </span>
                        </span>
                        <span className="text-[10px] text-[#64748B]">{formatDateTime(note.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 leading-relaxed text-[#1E293B]">{note.message}</p>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSendMessage} className="mt-4 flex items-center gap-2">
                  <input
                    type="text"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Ask your advisor a question or note a document update…"
                    className="flex-1 min-w-0 rounded-lg border border-[#C8C3B8] bg-white px-3.5 py-2.5 text-xs text-[#070E1A] placeholder:text-[#94A3B8] focus:border-[#0E6954] focus:outline-none focus:ring-2 focus:ring-[#0E6954]/20"
                  />
                  <button
                    type="submit"
                    disabled={noteBusy || !noteDraft.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#070E1A] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#111E36] disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5 text-[#D7B158]" />
                    Send
                  </button>
                </form>
              </div>

              {/* Milestone History Log */}
              <div className="lg:col-span-5 rounded-2xl border border-[#DDD9CF] bg-white p-6 shadow-[0_1px_2px_rgba(7,14,26,0.04)]">
                <div className="flex items-center gap-2 border-b border-[#EAE6DC] pb-3">
                  <UserCheck className="h-4 w-4 text-[#8A6518]" />
                  <h2 className="text-base font-bold text-[#070E1A]">Application Audit Timeline</h2>
                </div>
                <ol className="mt-4 space-y-3">
                  {application.stageHistory.map((ev, idx) => {
                    const def = PIPELINE_STAGES.find((s) => s.code === ev.stage);
                    return (
                      <li key={`${ev.stage}-${idx}`} className="flex items-start gap-3 text-xs">
                        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#0E6954]" />
                        <div>
                          <p className="font-bold text-[#070E1A]">{def ? `${def.order}. ${def.label}` : ev.stage}</p>
                          {ev.note && <p className="mt-0.5 text-[#475569]">{ev.note}</p>}
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            {ev.updatedBy} · {formatDateTime(ev.updatedAt)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
