'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Copy,
  FileText,
  Lock,
  Mail,
  Plus,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, GlossyBlackCard, MetricTile, StatusPill } from '@/components/os/UiKit';
import {
  calculateAssessedMonthlyIncome,
  calculateCbuaeEligibility,
  syncEmploymentAndResidency,
  type CbuaeBorrowerProfile,
  type CbuaeResidency,
} from '@/lib/domain/cbuae-math';
import { PIPELINE_STAGES, MORTGAGE_TYPES } from '@/lib/domain/workflow';
import type { StageCode } from '@/lib/domain/types';
import type { ApplicantProfile, CaseLoginDocument, CaseLoginRecord, CoBorrowerProfile } from '@/lib/case-logins/types';

type StaffSafeCaseLogin = Omit<CaseLoginRecord, 'clientPortal'> & {
  clientPortal: {
    refId: string;
    activated: boolean;
    activatedAt?: string;
    lastLoginAt?: string;
    portalUrl: string;
    tempPasswordPreview?: string;
  };
};

const BANK_CHOICES = [
  'Emirates NBD',
  'ADIB',
  'DIB',
  'Mashreq Bank',
  'ADCB',
  'FAB',
  'CBD',
  'HSBC UAE',
  'Emirates Islamic',
  'RAKBank',
  'SIB',
  'Arab Bank',
];

const inp =
  'w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';
const num = (v: string) => Math.max(0, Number(v) || 0);

function emptyApplicant(overrides?: Partial<ApplicantProfile>): ApplicantProfile {
  return {
    fullName: '',
    workEmail: '',
    personalEmail: '',
    phone: '+971 50 ',
    nationality: 'UAE Expat',
    emiratesId: '',
    passportNo: '',
    ageYears: 36,
    residency: 'expat_resident',
    employmentType: 'salaried',
    selfEmployedMethod: 'turnover_12m',
    employerOrCompanyName: '',
    designationOrActivity: '',
    companySharePct: 100,
    monthlyIncomeAed: 35_000,
    annualTurnover12mAed: 0,
    industryMarginPct: 12,
    existingEmisAed: 0,
    creditCardLimitsAed: 25_000,
    lengthOfServiceOrBusinessYears: 3,
    ...overrides,
  };
}

function ApplicantFields({
  title,
  badge,
  value,
  onChange,
  relationship,
  onRelationshipChange,
}: {
  title: string;
  badge: string;
  value: ApplicantProfile;
  onChange: (next: ApplicantProfile) => void;
  relationship?: CoBorrowerProfile['relationshipToMain'];
  onRelationshipChange?: (rel: CoBorrowerProfile['relationshipToMain']) => void;
}) {
  const isSe =
    value.employmentType === 'self_employed_full' ||
    value.employmentType === 'self_employed_low_doc' ||
    value.employmentType === 'non_resident_self_employed';

  const onSync = (changed: 'employment' | 'residency', val: string) => {
    const synced = syncEmploymentAndResidency({
      changed,
      employment: changed === 'employment' ? (val as CbuaeBorrowerProfile) : value.employmentType,
      residency: changed === 'residency' ? (val as CbuaeResidency) : value.residency,
    });
    onChange({ ...value, employmentType: synced.employment, residency: synced.residency });
  };

  const assessed = useMemo(
    () =>
      calculateAssessedMonthlyIncome({
        residency: value.residency,
        borrowerProfile: value.employmentType,
        monthlyIncomeAed: value.monthlyIncomeAed,
        selfEmployedMethod: isSe ? value.selfEmployedMethod ?? 'turnover_12m' : undefined,
        annualCompanyTurnover12mAed: isSe ? value.annualTurnover12mAed : undefined,
        industryMarginPct: isSe ? value.industryMarginPct : undefined,
        companySharePct: isSe ? value.companySharePct : undefined,
      }),
    [value, isSe],
  );

  return (
    <div className="rounded-2xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--bw-line)]">
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full bg-[var(--bw-panel)] text-[#ecd9a2] text-[10px] font-bold uppercase tracking-wider">
            {badge}
          </span>
          <h4 className="font-display text-sm font-extrabold text-[var(--bw-ink)]">{title}</h4>
        </div>
        <span className="text-[11px] font-mono-num font-bold text-[var(--bw-primary)]">
          Assessed: {fmtAed(assessed.assessedMonthlyIncomeAed)}/mo
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
        <label className="space-y-1">
          <span className="font-bold">Full Legal Name *</span>
          <input
            required
            value={value.fullName}
            onChange={(e) => onChange({ ...value, fullName: e.target.value })}
            placeholder="Full Name as per Passport"
            className={inp}
          />
        </label>
        <label className="space-y-1">
          <span className="font-bold text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
            Official Work Email * (Mandatory)
          </span>
          <input
            required
            type="email"
            value={value.workEmail}
            onChange={(e) => onChange({ ...value, workEmail: e.target.value })}
            placeholder="name@company.ae"
            className={`${inp} border-[var(--bw-gold)]`}
          />
        </label>
        <label className="space-y-1">
          <span className="font-bold">Personal Email</span>
          <input
            type="email"
            value={value.personalEmail}
            onChange={(e) => onChange({ ...value, personalEmail: e.target.value })}
            placeholder="personal@email.com"
            className={inp}
          />
        </label>
        <label className="space-y-1">
          <span className="font-bold">Mobile / WhatsApp *</span>
          <input
            required
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
            placeholder="+971 50 ..."
            className={inp}
          />
        </label>
        {relationship !== undefined && onRelationshipChange && (
          <label className="space-y-1">
            <span className="font-bold">Relationship to Main Applicant *</span>
            <select
              value={relationship}
              onChange={(e) => onRelationshipChange(e.target.value as CoBorrowerProfile['relationshipToMain'])}
              className={inp}
            >
              <option value="Spouse">Spouse</option>
              <option value="Business Partner">Business Partner</option>
              <option value="Parent">Parent</option>
              <option value="Sibling">Sibling</option>
              <option value="Child">Child</option>
              <option value="Co-Investor">Co-Investor</option>
            </select>
          </label>
        )}
        <label className="space-y-1">
          <span className="font-bold">Nationality</span>
          <input value={value.nationality} onChange={(e) => onChange({ ...value, nationality: e.target.value })} className={inp} />
        </label>
        <label className="space-y-1">
          <span className="font-bold">Emirates ID</span>
          <input value={value.emiratesId} onChange={(e) => onChange({ ...value, emiratesId: e.target.value })} placeholder="784-XXXX-XXXXXXX-X" className={`${inp} font-mono-num`} />
        </label>
        <label className="space-y-1">
          <span className="font-bold">Passport Number</span>
          <input value={value.passportNo} onChange={(e) => onChange({ ...value, passportNo: e.target.value })} placeholder="Passport No." className={`${inp} font-mono-num`} />
        </label>
        <label className="space-y-1">
          <span className="font-bold">Age (Years)</span>
          <input type="number" min={21} max={75} value={value.ageYears} onChange={(e) => onChange({ ...value, ageYears: num(e.target.value) })} className={`${inp} font-mono-num`} />
        </label>
        <label className="space-y-1">
          <span className="font-bold">Employment Type (Synced)</span>
          <select value={value.employmentType} onChange={(e) => onSync('employment', e.target.value)} className={inp}>
            <option value="salaried">Salaried (UAE Resident)</option>
            <option value="self_employed_full">Self-Employed — Full Doc</option>
            <option value="self_employed_low_doc">Self-Employed — Low Doc</option>
            <option value="non_resident_salaried">Non-Resident — Salaried</option>
            <option value="non_resident_self_employed">Non-Resident — Self-Employed</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-bold">Residency (Synced)</span>
          <select value={value.residency} onChange={(e) => onSync('residency', e.target.value)} className={inp}>
            <option value="expat_resident">UAE Expat Resident</option>
            <option value="uae_national">UAE National</option>
            <option value="non_resident">Non-Resident</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-bold">{isSe ? 'Company Legal Name (Trade License)' : 'Employer Company Name'}</span>
          <input value={value.employerOrCompanyName} onChange={(e) => onChange({ ...value, employerOrCompanyName: e.target.value })} placeholder={isSe ? 'Company LLC' : 'Employer LLC'} className={inp} />
        </label>
        <label className="space-y-1">
          <span className="font-bold">{isSe ? 'Business Activity / Role' : 'Job Title / Designation'}</span>
          <input value={value.designationOrActivity} onChange={(e) => onChange({ ...value, designationOrActivity: e.target.value })} placeholder={isSe ? 'Managing Partner' : 'Senior Manager'} className={inp} />
        </label>

        {!isSe ? (
          <label className="space-y-1">
            <span className="font-bold">Monthly Salary (AED)</span>
            <input type="number" min={0} value={value.monthlyIncomeAed} onChange={(e) => onChange({ ...value, monthlyIncomeAed: num(e.target.value) })} className={`${inp} font-mono-num font-bold`} />
          </label>
        ) : (
          <>
            <label className="space-y-1">
              <span className="font-bold">12M Company Turnover (AED)</span>
              <input type="number" min={0} value={value.annualTurnover12mAed} onChange={(e) => onChange({ ...value, annualTurnover12mAed: num(e.target.value) })} className={`${inp} font-mono-num font-bold`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Industry Margin %</span>
              <input type="number" min={1} max={60} value={value.industryMarginPct} onChange={(e) => onChange({ ...value, industryMarginPct: Math.min(60, Math.max(1, num(e.target.value))) })} className={`${inp} font-mono-num`} />
            </label>
            <label className="space-y-1">
              <span className="font-bold">Company Shareholding %</span>
              <input type="number" min={1} max={100} value={value.companySharePct} onChange={(e) => onChange({ ...value, companySharePct: Math.min(100, Math.max(1, num(e.target.value))) })} className={`${inp} font-mono-num font-bold`} />
            </label>
          </>
        )}

        <label className="space-y-1">
          <span className="font-bold">Existing Loan EMIs (AED/mo)</span>
          <input type="number" min={0} value={value.existingEmisAed} onChange={(e) => onChange({ ...value, existingEmisAed: num(e.target.value) })} className={`${inp} font-mono-num`} />
        </label>
        <label className="space-y-1">
          <span className="font-bold">Total Credit Card Limits (AED)</span>
          <input type="number" min={0} value={value.creditCardLimitsAed} onChange={(e) => onChange({ ...value, creditCardLimitsAed: num(e.target.value) })} className={`${inp} font-mono-num`} />
        </label>
        <label className="space-y-1">
          <span className="font-bold">{isSe ? 'Length of Business (Yrs)' : 'Length of Service (Yrs)'}</span>
          <input type="number" min={0} max={50} step="0.5" value={value.lengthOfServiceOrBusinessYears} onChange={(e) => onChange({ ...value, lengthOfServiceOrBusinessYears: Math.max(0, Number(e.target.value) || 0) })} className={`${inp} font-mono-num`} />
        </label>
      </div>
    </div>
  );
}

export function CaseLoginWorkbench({
  deskLabel = 'Sales & Coordinator Case Logins',
  defaultOpenCreate = false,
}: {
  deskLabel?: string;
  defaultOpenCreate?: boolean;
}) {
  const { user, toast } = useOs();
  const [logins, setLogins] = useState<StaffSafeCaseLogin[]>([]);
  const [scope, setScope] = useState<'OWNER_ALL_COMPANY' | 'CREATOR_ONLY'>('CREATOR_ONLY');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | StageCode>('ALL');
  const [createOpen, setCreateOpen] = useState(defaultOpenCreate);
  const [submitting, setSubmitting] = useState(false);

  // Selected Case Login 360° drawer
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [docTab, setDocTab] = useState<'main_applicant' | 'co_borrower' | 'property'>('main_applicant');
  const [staffReply, setStaffReply] = useState('');

  // Provisioned Client Portal Modal
  const [provisionedModal, setProvisionedModal] = useState<{
    refId: string;
    tempPassword: string;
    portalUrl: string;
    mainName: string;
    coName?: string;
    mainWorkEmail: string;
    coWorkEmail?: string;
  } | null>(null);

  // Permanent Lead Ref # Carry-Through (from Leads / Cold Calling -> Enquiry -> Case Login)
  const [preferredRefId, setPreferredRefId] = useState('');
  const [sourceLeadId, setSourceLeadId] = useState('');
  const [availableLeads, setAvailableLeads] = useState<Array<{
    id: string;
    reference_code: string;
    contact_name: string;
    contact_phone: string;
    contact_email?: string;
    source_channel?: string;
    community?: string;
    property_price_aed?: number;
    monthly_income_aed?: number;
    status?: string;
  }>>([]);

  // New Case Login Form State
  const [leadChannel, setLeadChannel] = useState('Cold Calling');
  const [emirate, setEmirate] = useState('Dubai');
  const [community, setCommunity] = useState('Dubai Hills Estate');
  const [projectOrBuilding, setProjectOrBuilding] = useState('');
  const [propertyType, setPropertyType] = useState<'Apartment' | 'Villa' | 'Townhouse' | 'Commercial' | 'Land'>('Villa');
  const [transactionType, setTransactionType] = useState<(typeof MORTGAGE_TYPES)[number]>('Resale Purchase (Secondary)');
  const [propertyValueAed, setPropertyValueAed] = useState(3_500_000);
  const [requestedLoanAed, setRequestedLoanAed] = useState(2_800_000);
  const [tenureYears, setTenureYears] = useState(25);
  const [preferredBanks, setPreferredBanks] = useState<string[]>(['Emirates NBD', 'ADIB', 'Mashreq Bank']);
  const [startingStage, setStartingStage] = useState<StageCode>('04_COLLECT_PAPERS');
  const [initialNote, setInitialNote] = useState('');

  // Co-Borrower is NOT mandatory and can be neglected for single-applicant Case Logins
  const [includeCoBorrower, setIncludeCoBorrower] = useState(false);

  const [mainApplicant, setMainApplicant] = useState<ApplicantProfile>(() => emptyApplicant());
  const [coBorrower, setCoBorrower] = useState<CoBorrowerProfile>(() => ({
    ...emptyApplicant({ monthlyIncomeAed: 24_000 }),
    relationshipToMain: 'Spouse',
  }));

  const loadLogins = useCallback(async () => {
    try {
      const [r, lr] = await Promise.all([
        fetch('/api/v1/case-logins', { cache: 'no-store' }),
        fetch('/api/v1/crm/leads', { cache: 'no-store' }).catch(() => null),
      ]);
      if (r.ok) {
        const d = (await r.json()) as {
          caseLogins?: StaffSafeCaseLogin[];
          scope?: 'OWNER_ALL_COMPANY' | 'CREATOR_ONLY';
        };
        setLogins(d.caseLogins ?? []);
        if (d.scope) setScope(d.scope);
      }
      if (lr && lr.ok) {
        const ld = (await lr.json()) as { leads?: typeof availableLeads };
        setAvailableLeads((ld.leads ?? []).filter((l) => l.status !== 'Cancelled' && l.status !== 'Lost'));
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadLogins();
  }, [loadLogins]);

  // Auto-prefill Permanent Ref # & borrower details when arriving from Leads / Cold Calling / Dashboard
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const ref = sp.get('ref');
    const createFlag = sp.get('create');
    if (ref || createFlag === '1') {
      setCreateOpen(true);
      if (ref) setPreferredRefId(ref.trim().toUpperCase());
      const lid = sp.get('leadId');
      if (lid) setSourceLeadId(lid);
      const qName = sp.get('name');
      const qPhone = sp.get('phone');
      const qEmail = sp.get('email');
      const qChannel = sp.get('channel');
      const qCommunity = sp.get('community');
      const qPrice = Number(sp.get('price') || 0);
      const qIncome = Number(sp.get('income') || 0);
      if (qChannel) setLeadChannel(qChannel);
      if (qCommunity) setCommunity(qCommunity);
      if (qPrice >= 100_000) {
        setPropertyValueAed(qPrice);
        setRequestedLoanAed(Math.round(qPrice * 0.8));
      }
      setMainApplicant((prev) => ({
        ...prev,
        fullName: qName || prev.fullName,
        phone: qPhone || prev.phone,
        workEmail: qEmail || prev.workEmail,
        monthlyIncomeAed: qIncome > 0 ? qIncome : prev.monthlyIncomeAed,
      }));
    }
  }, []);

  const applyLeadToForm = (leadId: string) => {
    const hit = availableLeads.find((l) => l.id === leadId);
    if (!hit) {
      setPreferredRefId('');
      setSourceLeadId('');
      return;
    }
    setSourceLeadId(hit.id);
    setPreferredRefId(hit.reference_code);
    if (hit.source_channel) setLeadChannel(hit.source_channel);
    if (hit.community) setCommunity(hit.community);
    if (hit.property_price_aed && hit.property_price_aed >= 100_000) {
      setPropertyValueAed(hit.property_price_aed);
      setRequestedLoanAed(Math.round(hit.property_price_aed * 0.8));
    }
    setMainApplicant((prev) => ({
      ...prev,
      fullName: hit.contact_name || prev.fullName,
      phone: hit.contact_phone || prev.phone,
      workEmail: hit.contact_email || prev.workEmail,
      monthlyIncomeAed: hit.monthly_income_aed && hit.monthly_income_aed > 0 ? hit.monthly_income_aed : prev.monthlyIncomeAed,
    }));
    toast(`Loaded Lead ${hit.reference_code} — Permanent Ref # carried into Case Login!`);
  };

  // Live CBUAE Calculation Preview (Single Applicant or Main + Optional Co-Borrower)
  const jointPreview = useMemo(() => {
    const mainAssessed = calculateAssessedMonthlyIncome({
      residency: mainApplicant.residency,
      borrowerProfile: mainApplicant.employmentType,
      monthlyIncomeAed: mainApplicant.monthlyIncomeAed,
      annualCompanyTurnover12mAed: mainApplicant.annualTurnover12mAed,
      industryMarginPct: mainApplicant.industryMarginPct,
      companySharePct: mainApplicant.companySharePct,
    });
    const coAssessed = includeCoBorrower
      ? calculateAssessedMonthlyIncome({
          residency: coBorrower.residency,
          borrowerProfile: coBorrower.employmentType,
          monthlyIncomeAed: coBorrower.monthlyIncomeAed,
          annualCompanyTurnover12mAed: coBorrower.annualTurnover12mAed,
          industryMarginPct: coBorrower.industryMarginPct,
          companySharePct: coBorrower.companySharePct,
        })
      : { assessedMonthlyIncomeAed: 0 };
    const combinedIncome = mainAssessed.assessedMonthlyIncomeAed + coAssessed.assessedMonthlyIncomeAed;
    const combinedEmis = mainApplicant.existingEmisAed + (includeCoBorrower ? coBorrower.existingEmisAed : 0);
    const combinedCc = mainApplicant.creditCardLimitsAed + (includeCoBorrower ? coBorrower.creditCardLimitsAed : 0);
    return calculateCbuaeEligibility({
      propertyPriceAed: propertyValueAed,
      monthlyIncomeAed: combinedIncome,
      existingEmisAed: combinedEmis,
      creditCardLimitsAed: combinedCc,
      residency: mainApplicant.residency,
      borrowerProfile: mainApplicant.employmentType,
      ageYears: includeCoBorrower ? Math.max(mainApplicant.ageYears, coBorrower.ageYears) : mainApplicant.ageYears,
      isFirstHome: true,
      requestedLoanAed,
      interestRatePct: mainApplicant.residency === 'non_resident' ? 4.99 : 3.99,
    });
  }, [mainApplicant, coBorrower, includeCoBorrower, propertyValueAed, requestedLoanAed]);

  const toggleBank = (bank: string) => {
    setPreferredBanks((prev) =>
      prev.includes(bank) ? prev.filter((b) => b !== bank) : prev.length < 3 ? [...prev, bank] : [...prev.slice(1), bank],
    );
  };

  const handleCreateLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mainApplicant.fullName.trim() || !mainApplicant.workEmail.trim()) {
      toast('Main Applicant name & official Work Email are mandatory.', 'err');
      return;
    }
    if (includeCoBorrower && (!coBorrower.fullName.trim() || !coBorrower.workEmail.trim())) {
      toast('Complete Co-Borrower name & Work Email, or toggle Co-Borrower off to proceed as Single Applicant.', 'err');
      return;
    }
    setSubmitting(true);
    try {
      const r = await fetch('/api/v1/case-logins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceLeadId: sourceLeadId || undefined,
          preferredRefId: preferredRefId.trim() || undefined,
          leadChannel,
          pipelineStage: startingStage,
          propertyDetails: {
            emirate,
            community,
            projectOrBuilding,
            propertyType,
            transactionType,
            isFirstHome: true,
            isOffPlan: transactionType === 'Off-Plan Finance',
            propertyValueAed,
            requestedLoanAed,
            ltvPct: propertyValueAed > 0 ? Math.round((requestedLoanAed / propertyValueAed) * 100) : 0,
            tenureYears,
            preferredBanks,
          },
          mainApplicant,
          hasCoBorrower: includeCoBorrower,
          coBorrower: includeCoBorrower ? coBorrower : null,
          initialNote,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        toast(d.error || 'Failed to create Case Login', 'err');
        return;
      }
      toast(`Client Case Login ${d.clientPortalProvisioned.refId} created & Client Portal provisioned!`);
      setProvisionedModal({
        refId: d.clientPortalProvisioned.refId,
        tempPassword: d.clientPortalProvisioned.tempPassword,
        portalUrl: d.clientPortalProvisioned.portalUrl,
        mainName: mainApplicant.fullName,
        coName: includeCoBorrower ? coBorrower.fullName : undefined,
        mainWorkEmail: mainApplicant.workEmail,
        coWorkEmail: includeCoBorrower ? coBorrower.workEmail : undefined,
      });
      setMainApplicant(emptyApplicant());
      setCoBorrower({ ...emptyApplicant({ monthlyIncomeAed: 24_000 }), relationshipToMain: 'Spouse' });
      setIncludeCoBorrower(false);
      setPreferredRefId('');
      setSourceLeadId('');
      setInitialNote('');
      setCreateOpen(false);
      await loadLogins();
    } finally {
      setSubmitting(false);
    }
  };

  const selected = useMemo(() => logins.find((l) => l.id === selectedId) ?? null, [logins, selectedId]);

  const patchSelected = async (payload: Record<string, unknown>, okMsg: string) => {
    if (!selected) return;
    const r = await fetch(`/api/v1/case-logins/${selected.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      toast(d.error || 'Could not update Case Login', 'err');
      return;
    }
    toast(okMsg);
    await loadLogins();
  };

  const copyPortalInvite = (refId: string, tempPassword: string | undefined, mainName: string, coName?: string | null) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://betterwaymortgages.com';
    const greeting = coName ? `Dear ${mainName} & ${coName},` : `Dear ${mainName},`;
    const docsPhrase = coName ? 'Main Applicant & Co-Borrower documents' : 'your mortgage documents';
    const text = [
      `*Betterway Mortgages — Client Application Portal Invite*`,
      greeting,
      `Your official mortgage Case Login has been created with Betterway Mortgages LLC.`,
      ``,
      `• *Portal Link:* ${origin}/portal`,
      `• *Case Reference ID:* ${refId}`,
      tempPassword ? `• *Temporary Password:* ${tempPassword}` : `• *Status:* Portal Active (sign in with your personal password)`,
      ``,
      `Use "First-Time Portal Signup" with your Reference ID & Temporary Password to set your permanent password, view live 12-stage bank progress, and securely upload ${docsPhrase}.`,
      `AED 0 Client Broker Fee · Betterway Mortgages LLC, Dubai`,
    ].join('\n');
    void navigator.clipboard?.writeText(text);
    toast(`WhatsApp portal invite copied for ${refId}`);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logins.filter((l) => {
      if (stageFilter !== 'ALL' && l.pipelineStage !== stageFilter) return false;
      if (!q) return true;
      return [
        l.refId,
        l.mainApplicant.fullName,
        l.mainApplicant.workEmail,
        l.coBorrower?.fullName ?? '',
        l.coBorrower?.workEmail ?? '',
        l.propertyDetails.community,
        l.createdByName,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [logins, search, stageFilter]);

  const totalLoanVol = logins.reduce((s, l) => s + (l.propertyDetails.requestedLoanAed || 0), 0);
  const activatedPortals = logins.filter((l) => l.clientPortal.activated).length;
  const totalDocsPending = logins.reduce(
    (s, l) => s + l.documents.filter((d) => d.mandatory && d.status === 'pending').length,
    0,
  );

  return (
    <section className="space-y-4">
      {/* Sovereign Ownership & Lifecycle Header */}
      <GlossyBlackCard className="p-5" accent="gold">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#d7b158]/20 border border-[#d7b158]/40 text-[#ecd9a2] text-[10px] font-bold uppercase tracking-[0.14em] inline-flex items-center gap-1">
                <Lock size={11} />
                {scope === 'OWNER_ALL_COMPANY'
                  ? 'Owner Global Command · All Staff Logins Visible'
                  : `Creator-Only Isolation · Only ${user?.name || 'Your'} Created Clients`}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[#8adbc4] text-[10px] font-bold uppercase tracking-wider">
                Stage 3 · Client Case Login
              </span>
            </div>
            <h2 className="font-display text-xl font-extrabold text-white">{deskLabel}</h2>
            <p className="text-xs text-slate-300 max-w-2xl">
              Lifecycle: <strong>1. Leads (Permanent Ref #)</strong> → <strong>2. Enquiry (Same Ref #)</strong> →{' '}
              <strong className="text-[#ecd9a2]">3. Client Case Login (Same Ref #)</strong>. Co-Borrower is{' '}
              <strong>optional and can be neglected</strong> for single-applicant cases, and an isolated Client Portal is auto-provisioned.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/portal"
              target="_blank"
              className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-[#ecd9a2] border border-[#d7b158]/40 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <KeyRound size={14} /> Open Client Portal <ArrowRight size={13} />
            </Link>
            <button
              type="button"
              onClick={() => setCreateOpen((v) => !v)}
              className="px-4 py-2 rounded-full bg-[#d7b158] hover:bg-[#e5c26b] text-[#070e1a] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Plus size={15} /> {createOpen ? 'Close Login Form' : 'Create Client Case Login'}
            </button>
          </div>
        </div>
      </GlossyBlackCard>

      {/* Live Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile
          label={scope === 'OWNER_ALL_COMPANY' ? 'All Client Logins' : 'My Client Logins'}
          value={logins.length}
          hint={scope === 'OWNER_ALL_COMPANY' ? 'Across all creators' : 'Strictly your created files'}
          tone="navy"
        />
        <MetricTile label="Active Loan Volume" value={fmtAed(totalLoanVol, true)} hint="Requested bank finance" tone="emerald" />
        <MetricTile
          label="Client Portals Active"
          value={`${activatedPortals} / ${logins.length}`}
          hint="Single-application isolated"
          tone="gold"
        />
        <MetricTile
          label="Pending Mandatory Docs"
          value={totalDocsPending}
          hint="Main + Co-Borrower + Property"
          tone="default"
        />
      </div>

      {/* Create New Client Case Login Form (Main Applicant + Optional Co-Borrower + Permanent Lead Ref #) */}
      {createOpen && (
        <form onSubmit={handleCreateLogin} className="bw-card p-5 space-y-5 border-t-2 border-t-[var(--bw-gold)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--bw-line)]">
            <div>
              <h3 className="font-display text-base font-extrabold text-[var(--bw-ink)] flex items-center gap-2">
                <UserPlus size={17} className="text-[var(--bw-primary)]" /> New Client Case Login (Co-Borrower Optional)
              </h3>
              <p className="text-xs text-[var(--bw-muted)]">
                Carries your Lead’s permanent Reference Number (<code>BW-REF-...</code>) or assigns a new Case Login Ref ID, and provisions isolated Client Portal credentials.
              </p>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-[var(--bw-panel)] text-white text-xs font-mono-num">
              {includeCoBorrower ? 'Joint' : 'Applicant'} DBR:{' '}
              <strong className={jointPreview.stressedDbrPct <= 50 ? 'text-[#8adbc4]' : 'text-[#f39191]'}>{jointPreview.stressedDbrPct}%</strong> · LTV {jointPreview.actualLtvPct}%
            </div>
          </div>

          {/* Carry Permanent Lead Reference Number Bar */}
          <div className="rounded-2xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)]/45 p-3.5 grid gap-3 sm:grid-cols-2 items-end text-xs">
            <label className="space-y-1">
              <span className="font-extrabold text-[var(--bw-primary-ink)]">Link Active Lead (Carries Same Permanent Ref #)</span>
              <select
                value={sourceLeadId}
                onChange={(e) => applyLeadToForm(e.target.value)}
                className={inp}
              >
                <option value="">— Standalone Case Login (or pick a Lead to carry Ref #) —</option>
                {availableLeads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.reference_code} · {l.contact_name} ({l.source_channel || 'Direct'} · {l.status || 'Active'})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-extrabold text-[var(--bw-primary-ink)]">Permanent Reference Number (Optional Carry-Over)</span>
              <input
                value={preferredRefId}
                onChange={(e) => setPreferredRefId(e.target.value.toUpperCase())}
                placeholder="e.g. BW-REF-2026-1002 (leave blank for auto BW-LGN)"
                className={`${inp} font-mono font-bold`}
              />
            </label>
          </div>

          {/* Section A: Property & Bank Routing */}
          <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/60 p-4 space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)] flex items-center gap-1.5">
              <Building2 size={13} /> Section 1 — Property, Loan &amp; Standard Pipeline Routing
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Emirate</span>
                <select value={emirate} onChange={(e) => setEmirate(e.target.value)} className={inp}>
                  <option>Dubai</option>
                  <option>Abu Dhabi</option>
                  <option>Sharjah</option>
                  <option>Ras Al Khaimah</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">Community *</span>
                <input required value={community} onChange={(e) => setCommunity(e.target.value)} placeholder="e.g. Dubai Hills Estate" className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Project / Building</span>
                <input value={projectOrBuilding} onChange={(e) => setProjectOrBuilding(e.target.value)} placeholder="e.g. Sidra 2 / Address Opera" className={inp} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Lead Origin Channel</span>
                <select value={leadChannel} onChange={(e) => setLeadChannel(e.target.value)} className={inp}>
                  <option>Cold Calling</option>
                  <option>Property Finder</option>
                  <option>Bayut</option>
                  <option>Website</option>
                  <option>WhatsApp</option>
                  <option>Referral</option>
                  <option>RERA Broker Partner</option>
                  <option>Walk-in (Oud Metha)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">Transaction Type</span>
                <select value={transactionType} onChange={(e) => setTransactionType(e.target.value as (typeof MORTGAGE_TYPES)[number])} className={inp}>
                  {MORTGAGE_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">Property Value (AED)</span>
                <input type="number" min={100_000} value={propertyValueAed} onChange={(e) => setPropertyValueAed(num(e.target.value))} className={`${inp} font-mono-num font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Requested Loan (AED)</span>
                <input type="number" min={0} value={requestedLoanAed} onChange={(e) => setRequestedLoanAed(num(e.target.value))} className={`${inp} font-mono-num font-bold`} />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Starting Pipeline Stage</span>
                <select value={startingStage} onChange={(e) => setStartingStage(e.target.value as StageCode)} className={inp}>
                  {PIPELINE_STAGES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.shortLabel} — {st.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">Property Type</span>
                <select value={propertyType} onChange={(e) => setPropertyType(e.target.value as typeof propertyType)} className={inp}>
                  <option>Villa</option>
                  <option>Apartment</option>
                  <option>Townhouse</option>
                  <option>Commercial</option>
                  <option>Land</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold">Tenure (Years)</span>
                <input type="number" min={1} max={25} value={tenureYears} onChange={(e) => setTenureYears(Math.min(25, Math.max(1, num(e.target.value))))} className={`${inp} font-mono-num`} />
              </label>
            </div>
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[var(--bw-muted)]">Target Lending Banks (Pick up to 3)</span>
              <div className="flex flex-wrap gap-1.5">
                {BANK_CHOICES.map((b) => {
                  const active = preferredBanks.includes(b);
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() => toggleBank(b)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                        active
                          ? 'bg-[var(--bw-panel)] text-[#ecd9a2] border-[var(--bw-gold)]'
                          : 'bg-[var(--bw-card)] text-[var(--bw-body)] border-[var(--bw-line-strong)] hover:border-[var(--bw-primary)]'
                      }`}
                    >
                      {b}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section B: Main Applicant */}
          <ApplicantFields
            title="Main Applicant — Full KYC, Income & Official Work Email"
            badge="APPLICANT 1 · MAIN"
            value={mainApplicant}
            onChange={setMainApplicant}
          />

          {/* Section C: OPTIONAL Co-Borrower Toggle (Can be neglected for Single Applicant) */}
          <div className="rounded-2xl border border-dashed border-[var(--bw-line-strong)] bg-[var(--bw-soft)]/50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-[var(--bw-ink)] flex items-center gap-2">
                <Users size={15} className="text-[var(--bw-primary)]" />
                Co-Borrower (Optional — Can Be Neglected)
              </div>
              <p className="m-0 mt-0.5 text-[11.5px] text-[var(--bw-muted)]">
                {includeCoBorrower
                  ? 'Joint application enabled — complete Co-Borrower details below for combined DBR & checklist.'
                  : 'Single-applicant mode active — Co-Borrower is skipped/neglected. Turn on only if applying with a joint borrower.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIncludeCoBorrower((v) => !v)}
              className={`px-3.5 py-2 rounded-full text-xs font-bold border cursor-pointer transition ${
                includeCoBorrower
                  ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-600 hover:text-white'
                  : 'bg-[#074637] text-white border-[#074637] hover:bg-[#0b5c48]'
              }`}
            >
              {includeCoBorrower ? 'Remove / Neglect Co-Borrower' : '+ Add Optional Co-Borrower'}
            </button>
          </div>

          {includeCoBorrower && (
            <ApplicantFields
              title="Co-Borrower (Optional Joint Applicant) — Details, Documents & Work Email"
              badge="APPLICANT 2 · CO-BORROWER (OPTIONAL)"
              value={coBorrower}
              onChange={(next) => setCoBorrower({ ...next, relationshipToMain: coBorrower.relationshipToMain })}
              relationship={coBorrower.relationshipToMain}
              onRelationshipChange={(rel) => setCoBorrower({ ...coBorrower, relationshipToMain: rel })}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--bw-line)]">
            <input
              value={initialNote}
              onChange={(e) => setInitialNote(e.target.value)}
              placeholder="Optional welcome note visible in Client Portal (e.g. target pre-approval timeline)..."
              className={`${inp} flex-1 min-w-[260px]`}
            />
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="bw-btn bw-btn-outline text-xs">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="bw-btn bw-btn-obsidian text-xs px-5">
                <ShieldCheck size={14} />
                {submitting ? 'Provisioning Login & Portal…' : 'Create Case Login & Auto-Provision Client Portal'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & Stage Filter Bar */}
      <div className="bw-card p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Reference ID (BW-REF / BW-LGN), Main Applicant, Co-Borrower, Work Email, or Community..."
            className={`${inp} ps-9`}
          />
        </div>
        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value as 'ALL' | StageCode)}
          className={`${inp} !w-auto min-w-[180px]`}
        >
          <option value="ALL">All 12 Pipeline Stages</option>
          {PIPELINE_STAGES.map((s) => (
            <option key={s.code} value={s.code}>
              {s.shortLabel}
            </option>
          ))}
        </select>
      </div>

      {/* Case Logins Table */}
      <div className="bw-card overflow-x-auto">
        <table className="w-full min-w-[920px] text-xs">
          <thead>
            <tr className="bg-[var(--bw-soft)] text-[10.5px] uppercase tracking-wider text-[var(--bw-muted)]">
              <th className="py-3 px-4 text-start font-bold">Ref ID &amp; Date</th>
              <th className="py-3 px-4 text-start font-bold">Main Applicant (+ Work Email)</th>
              <th className="py-3 px-4 text-start font-bold">Co-Borrower (Optional)</th>
              <th className="py-3 px-4 text-start font-bold">Property &amp; Loan</th>
              <th className="py-3 px-4 text-start font-bold">Pipeline Stage</th>
              <th className="py-3 px-4 text-start font-bold">Client Portal</th>
              <th className="py-3 px-4 text-end font-bold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--bw-line)]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 px-4 text-center text-[var(--bw-muted)]">
                  No Client Case Logins found under your access scope. Click <strong>Create Client Case Login</strong> above to open your first application.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const st = PIPELINE_STAGES.find((s) => s.code === item.pipelineStage);
                const docsTotal = item.documents.length;
                const docsDone = item.documents.filter((d) => d.status === 'uploaded' || d.status === 'verified').length;
                return (
                  <tr key={item.id} className="hover:bg-[var(--bw-soft)]/70">
                    <td className="py-3 px-4">
                      <div className="font-mono-num font-extrabold text-[var(--bw-ink)]">{item.refId}</div>
                      <div className="text-[10.5px] text-[var(--bw-muted)]">
                        {item.createdDateDubai} · By {item.createdByName}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-[var(--bw-ink)]">{item.mainApplicant.fullName}</div>
                      <div className="text-[10.5px] text-[var(--bw-primary)] font-mono-num">{item.mainApplicant.workEmail}</div>
                    </td>
                    <td className="py-3 px-4">
                      {item.coBorrower ? (
                        <>
                          <div className="font-bold text-[var(--bw-ink)]">
                            {item.coBorrower.fullName}{' '}
                            <span className="text-[10px] font-semibold text-[var(--bw-muted)]">({item.coBorrower.relationshipToMain})</span>
                          </div>
                          <div className="text-[10.5px] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)] font-mono-num">
                            {item.coBorrower.workEmail}
                          </div>
                        </>
                      ) : (
                        <span className="inline-flex rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--bw-muted)]">
                          Single Applicant (None)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-[var(--bw-ink)]">{item.propertyDetails.community}</div>
                      <div className="font-mono-num text-[11px] text-[var(--bw-muted)]">
                        {fmtAed(item.propertyDetails.requestedLoanAed, true)} ({item.propertyDetails.ltvPct}% LTV)
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusPill label={st?.shortLabel || item.pipelineStage} tone="ongoing" />
                      <div className="text-[10px] text-[var(--bw-muted)] mt-1">
                        Docs: {docsDone}/{docsTotal} uploaded
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusPill
                        label={item.clientPortal.activated ? 'Portal Active' : 'Awaiting Signup'}
                        tone={item.clientPortal.activated ? 'ongoing' : 'followup'}
                      />
                      {item.clientPortal.tempPasswordPreview && (
                        <div className="text-[10px] font-mono-num text-[var(--bw-muted)] mt-1">
                          Temp: <strong>{item.clientPortal.tempPasswordPreview}</strong>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-end">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            copyPortalInvite(
                              item.refId,
                              item.clientPortal.tempPasswordPreview,
                              item.mainApplicant.fullName,
                              item.coBorrower?.fullName,
                            )
                          }
                          className="bw-btn bw-btn-gold text-[11px] min-h-[30px] px-2.5 py-1"
                          title="Copy Client Portal WhatsApp Invite"
                        >
                          <Copy size={12} /> Invite
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDocTab('main_applicant');
                            setSelectedId(item.id);
                          }}
                          className="bw-btn bw-btn-obsidian text-[11px] min-h-[30px] px-3 py-1"
                        >
                          Manage 360°
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Auto-Provisioned Client Portal Credentials Modal */}
      {provisionedModal && (
        <div className="fixed inset-0 z-[120] bg-[#070e1a]/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-lg rounded-[22px] bg-[var(--bw-card)] border border-[var(--bw-gold)] shadow-2xl overflow-hidden">
            <div className="p-5 bg-[#070e1a] text-white flex items-center justify-between gap-3 border-b border-[#d7b158]/30">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#d7b158]">
                  Client Portal Auto-Provisioned (Hardcoded Single-App Isolation)
                </div>
                <h3 className="font-display text-lg font-extrabold mt-0.5">Case Login Ready — {provisionedModal.refId}</h3>
              </div>
              <button
                type="button"
                onClick={() => setProvisionedModal(null)}
                className="size-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-[var(--bw-body)] leading-relaxed">
                Share the one-time credentials below with <strong>{provisionedModal.mainName}</strong>
                {provisionedModal.coName ? (
                  <>
                    {' '}
                    &amp; Co-Borrower <strong>{provisionedModal.coName}</strong>
                  </>
                ) : null}
                . They can sign up at <code>/portal</code> and will strictly see ONLY this single application.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line-strong)]">
                  <div className="text-[10px] uppercase font-bold text-[var(--bw-muted)]">Case Reference ID</div>
                  <div className="font-mono-num text-base font-extrabold text-[var(--bw-ink)] mt-1">{provisionedModal.refId}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#faf5e8] border border-[#e6d6aa]">
                  <div className="text-[10px] uppercase font-bold text-[#8a6518]">Temporary Password</div>
                  <div className="font-mono-num text-base font-extrabold text-[#070e1a] mt-1">{provisionedModal.tempPassword}</div>
                </div>
              </div>
              <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3 space-y-1 text-[11px]">
                <div><Mail size={11} className="inline me-1 text-[var(--bw-primary)]" /> Main Work Email: <strong>{provisionedModal.mainWorkEmail}</strong></div>
                {provisionedModal.coWorkEmail && (
                  <div><Mail size={11} className="inline me-1 text-[var(--bw-gold-deep)]" /> Co-Borrower Work Email: <strong>{provisionedModal.coWorkEmail}</strong></div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyPortalInvite(
                      provisionedModal.refId,
                      provisionedModal.tempPassword,
                      provisionedModal.mainName,
                      provisionedModal.coName,
                    )
                  }
                  className="bw-btn bw-btn-obsidian flex-1 text-xs"
                >
                  <Copy size={13} /> Copy WhatsApp Portal Invite
                </button>
                <Link href="/portal" target="_blank" className="bw-btn bw-btn-gold text-xs">
                  Preview /portal <ArrowRight size={13} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 360° Case Login Management Drawer */}
      {selected && (
        <div className="fixed inset-0 z-[115] bg-[#070e1a]/55 backdrop-blur-sm flex justify-end no-print">
          <div className="flex-1" onClick={() => setSelectedId(null)} />
          <aside className="w-full max-w-3xl h-full bg-[var(--bw-card)] border-s border-[var(--bw-line-strong)] shadow-2xl flex flex-col overflow-hidden">
            <div className="p-5 bg-[#070e1a] text-white border-b border-[#d7b158]/30 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#ecd9a2]">
                  <span>{selected.refId}</span>
                  <span>·</span>
                  <span>Created {selected.createdDateDubai} by {selected.createdByName}</span>
                </div>
                <h3 className="font-display text-lg font-extrabold mt-0.5">
                  {selected.mainApplicant.fullName}
                  {selected.coBorrower ? ` & ${selected.coBorrower.fullName}` : ' (Single Applicant)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="size-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* 12-Step Pipeline Stage Control */}
              <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold uppercase tracking-wider text-[10.5px] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">
                    12-Step Standard Mortgage Pipeline
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyPortalInvite(
                        selected.refId,
                        selected.clientPortal.tempPasswordPreview,
                        selected.mainApplicant.fullName,
                        selected.coBorrower?.fullName,
                      )
                    }
                    className="bw-btn bw-btn-gold text-[11px] min-h-[28px] px-2.5 py-1"
                  >
                    <Copy size={11} /> Copy Client Portal Invite
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PIPELINE_STAGES.map((st) => {
                    const active = selected.pipelineStage === st.code;
                    return (
                      <button
                        key={st.code}
                        type="button"
                        onClick={() => void patchSelected({ pipelineStage: st.code }, `Stage updated to ${st.shortLabel}`)}
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border cursor-pointer transition ${
                          active
                            ? 'bg-[#070e1a] text-[#ecd9a2] border-[#d7b158]'
                            : 'bg-[var(--bw-card)] text-[var(--bw-body)] border-[var(--bw-line-strong)] hover:border-[var(--bw-primary)]'
                        }`}
                      >
                        {st.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Main Applicant + Optional Co-Borrower Cards */}
              <div className={`grid gap-3 ${selected.coBorrower ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
                {[
                  { title: 'Main Applicant', data: selected.mainApplicant, badge: 'PRIMARY' },
                  ...(selected.coBorrower
                    ? [{ title: `Co-Borrower (${selected.coBorrower.relationshipToMain})`, data: selected.coBorrower, badge: 'CO-BORROWER' }]
                    : []),
                ].map((party) => (
                  <div key={party.badge} className="rounded-2xl border border-[var(--bw-line)] p-4 space-y-1.5 bg-[var(--bw-card)]">
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--bw-line)]">
                      <span className="font-extrabold text-[var(--bw-ink)] flex items-center gap-1.5">
                        <UserCheck size={13} className="text-[var(--bw-primary)]" /> {party.title}
                      </span>
                      <StatusPill label={party.badge} tone={party.badge === 'PRIMARY' ? 'navy' : 'gold'} />
                    </div>
                    <div className="font-bold text-sm text-[var(--bw-ink)]">{party.data.fullName}</div>
                    <div>Work Email: <strong className="font-mono-num text-[var(--bw-primary)]">{party.data.workEmail}</strong></div>
                    <div>Phone: <span className="font-mono-num">{party.data.phone}</span> · Age {party.data.ageYears}</div>
                    <div>Profile: <strong>{party.data.employmentType.replace(/_/g, ' ')}</strong> · {party.data.residency.replace(/_/g, ' ')}</div>
                    <div>Company: {party.data.employerOrCompanyName || '—'} ({party.data.designationOrActivity || '—'})</div>
                    <div className="font-mono-num">
                      Income: <strong>{fmtAed(party.data.monthlyIncomeAed)}/mo</strong> · EMIs {fmtAed(party.data.existingEmisAed)} · CC {fmtAed(party.data.creditCardLimitsAed)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Document Vault Checklist */}
              <div className="rounded-2xl border border-[var(--bw-line)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-sm flex items-center gap-1.5">
                    <FileText size={15} className="text-[var(--bw-primary)]" /> Document Vault Checklists
                  </div>
                  <div className="flex gap-1.5">
                    {(
                      [
                        ['main_applicant', 'Main Applicant Docs'],
                        ...(selected.coBorrower ? ([['co_borrower', 'Co-Borrower Docs']] as const) : []),
                        ['property', 'Property Docs'],
                      ] as Array<readonly ['main_applicant' | 'co_borrower' | 'property', string]>
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setDocTab(k)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer border transition ${
                          docTab === k
                            ? 'bg-[#070e1a] text-[#ecd9a2] border-[#d7b158]'
                            : 'bg-[var(--bw-soft)] text-[var(--bw-body)] border-[var(--bw-line)]'
                        }`}
                      >
                        {lbl} ({selected.documents.filter((d) => d.owner === k).length})
                      </button>
                    ))}
                  </div>
                </div>
                <div className="divide-y divide-[var(--bw-line)]">
                  {selected.documents
                    .filter((d) => d.owner === docTab)
                    .map((doc: CaseLoginDocument) => (
                      <div key={doc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--bw-ink)]">
                            {doc.name}{' '}
                            {doc.mandatory && <span className="text-[10px] text-[var(--bw-danger)]">*</span>}
                          </div>
                          <div className="text-[10.5px] text-[var(--bw-muted)]">
                            {doc.category} {doc.fileName ? `· File: ${doc.fileName} (${doc.uploadedBy || 'staff'})` : '· Awaiting upload'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusPill
                            label={doc.status.toUpperCase()}
                            tone={doc.status === 'verified' ? 'emerald' : doc.status === 'uploaded' ? 'gold' : doc.status === 'rejected' ? 'red' : 'slate'}
                          />
                          {doc.status !== 'verified' && (
                            <button
                              type="button"
                              onClick={() =>
                                void patchSelected(
                                  {
                                    documentUpdate: {
                                      docId: doc.id,
                                      status: 'verified',
                                      fileName: doc.fileName || `${doc.owner}_verified.pdf`,
                                    },
                                  },
                                  `Verified: ${doc.name}`,
                                )
                              }
                              className="px-2.5 py-1 rounded-full bg-[#edf7f4] text-[#0a4a3e] border border-[#c5e4da] text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <CheckCircle2 size={11} /> Verify
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* Client Portal Message Thread */}
              <div className="rounded-2xl border border-[var(--bw-line)] p-4 space-y-3">
                <div className="font-extrabold text-sm flex items-center gap-1.5">
                  <Users size={15} className="text-[var(--bw-primary)]" /> Client Portal Live Activity &amp; Updates
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selected.notes.map((n) => (
                    <div
                      key={n.id}
                      className={`p-3 rounded-xl border text-xs ${
                        n.authorType === 'client'
                          ? 'bg-[#faf5e8] border-[#e6d6aa]'
                          : 'bg-[var(--bw-soft)] border-[var(--bw-line)]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10.5px] font-bold text-[var(--bw-muted)] mb-1">
                        <span>{n.authorName} ({n.authorType === 'client' ? 'Client via Portal' : 'Betterway Staff'})</span>
                        <span className="font-mono-num">{new Date(n.createdAt).toLocaleString('en-GB')}</span>
                      </div>
                      <p className="text-[var(--bw-ink)] leading-relaxed">{n.message}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={staffReply}
                    onChange={(e) => setStaffReply(e.target.value)}
                    placeholder="Send a live status update to the client's portal..."
                    className={`${inp} flex-1`}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!staffReply.trim()) return;
                      await patchSelected({ staffNote: staffReply }, 'Update sent to Client Portal');
                      setStaffReply('');
                    }}
                    className="bw-btn bw-btn-obsidian text-xs"
                  >
                    <Send size={13} /> Post to Portal
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
