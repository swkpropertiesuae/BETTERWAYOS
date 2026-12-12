'use client';

import { useLiveRefresh } from '@/lib/live/client';
import { useUrlTab } from '@/lib/use-url-tab';
import { ExtraChips, ExtraFormFields, useCustomRecords } from '@/components/office/CustomColumns';
import { FormCustomiser } from '@/components/office/FormCustomiser';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Mail,
  MessageCircle,
  MessageSquarePlus,
  Paperclip,
  PhoneCall,
  Plus,
  Route,
  ShieldCheck,
  Target,
  UserPlus,
  Users,
  X,
  XCircle,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, GlossyBlackCard, MetricTile, PageHeader, StatusPill } from '@/components/os/UiKit';
import { SubFeatureTabs, type SubFeatureItem } from '@/components/os/SubFeatureTabs';
import { AttachmentChips, AttachmentPicker } from '@/components/os/AttachmentPicker';
import { TaskFollowUpDrawer, type FollowUpTaskItem } from '@/components/os/TaskFollowUpDrawer';
import {
  filesToLocalAttachments,
  uploadFilesToScope,
  type AttachmentItem,
} from '@/lib/workspace/attachments-types';
import { ENQUIRY_CHANNELS } from '@/lib/domain/workflow';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';
import { dialViaSip } from '@/lib/sip-store';

type CrmSubTab =
  | 'leads'
  | 'contacts'
  | 'vault'
  | 'assigned'
  | 'whatsapp'
  | 'email'
  | 'followups'
  | 'opportunities'
  | 'routing';

const CRM_SUB_TABS: ReadonlyArray<SubFeatureItem<CrmSubTab>> = [
  { id: 'leads', num: '01', label: 'Leads & Permanent Ref #', icon: UserPlus },
  { id: 'contacts', num: '02', label: 'Contacts & Clients', icon: Users },
  { id: 'vault', num: '03', label: 'CRM Collateral Vault', icon: ShieldCheck },
  { id: 'assigned', num: '04', label: 'My Assigned Deals', icon: Briefcase },
  { id: 'whatsapp', num: '05', label: 'WhatsApp', icon: MessageCircle },
  { id: 'email', num: '06', label: 'Email Inbox', icon: Mail },
  { id: 'followups', num: '07', label: 'Follow-Ups & Calls', icon: CalendarCheck },
  { id: 'opportunities', num: '08', label: 'Opportunities', icon: Target },
  { id: 'routing', num: '09', label: 'Routing Rules', icon: Route },
];

const WHATSAPP_TEMPLATES = [
  {
    title: 'Initial 60-Second Eligibility Check',
    text: 'Hello from Betterway Mortgages LLC (Dubai). We compare 18 UAE banks at Zero Client Broker Fee. Share your target property value, residency status, and monthly income for a same-day 3-bank quote.',
  },
  {
    title: 'Pre-Approval Document Checklist (Salaried)',
    text: 'To submit your UAE mortgage pre-approval today, please share: Passport + Visa + Emirates ID, 6 months bank statements, 3 months payslips & latest Salary Certificate. Zero broker fee.',
  },
  {
    title: 'Buyout & Rate-Reset Savings Alert',
    text: 'With 2026 UAE fixed rates starting from 3.89%, you could cut your monthly EMI immediately via a buyout refinance. Reply YES for a free Betterway break-even comparison sheet.',
  },
];

export default function CrmPage() {
  const { user, capabilities, toast } = useOs();
  const router = useRouter();
  const canAccessPipeline = capabilities?.pipelineScope !== 'NONE';
  const [subTab, setSubTab] = useUrlTab<CrmSubTab>(CRM_SUB_TABS.map((t) => t.id), 'leads');
  const [data, setData] = useState<{
    todayDubai: string;
    todayCount: number;
    ongoingCount?: number;
    cancelledLostCount?: number;
    leads: any[];
    vaultLeads: any[];
  }>({
    todayDubai: '',
    todayCount: 0,
    ongoingCount: 0,
    cancelledLostCount: 0,
    leads: [],
    vaultLeads: [],
  });
  const [cases, setCases] = useState<any[]>([]);
  const leadsCustom = useCustomRecords('page:crm_leads');
  const contactsC = useCustomRecords('page:crm_contacts');
  const vaultC = useCustomRecords('page:crm_vault');
  const fuC = useCustomRecords('page:crm_followups');
  const [followUpTasks, setFollowUpTasks] = useState<FollowUpTaskItem[]>([]);
  const [activeFollowUpTask, setActiveFollowUpTask] = useState<FollowUpTaskItem | null>(null);
  const [dateFilter, setDateFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONGOING' | 'CANCELLED_LOST' | 'NEW_FOLLOWUP'>('ALL');
  const [cancelModalLead, setCancelModalLead] = useState<{
    id: string;
    reference_code: string;
    contact_name: string;
    mode: 'Cancelled' | 'Lost';
  } | null>(null);
  const [cancelNotice, setCancelNotice] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [contactSearch, setContactSearch] = useState('');
  const [leadFiles, setLeadFiles] = useState<File[]>([]);
  const [emailFiles, setEmailFiles] = useState<File[]>([]);
  const [quickFuTitle, setQuickFuTitle] = useState('');
  const [quickFuDue, setQuickFuDue] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()));
  const [quickFuFiles, setQuickFuFiles] = useState<File[]>([]);
  const [emailLog, setEmailLog] = useState<Array<{ id: string; to: string; subject: string; status: string; time: string; attachments?: AttachmentItem[] }>>([]);
  const [emailDraft, setEmailDraft] = useState({ to: '', subject: 'Betterway UAE Mortgage Comparison Proposal' });
  const [routingRules, setRoutingRules] = useState<Array<{ id: string; dbId?: string; name: string; channel: string; assignee: string; slaMin: number; active: boolean }>>([]);

  const [form, setForm] = useState({
    contactName: '',
    contactPhone: '+971 50 ',
    contactEmail: '',
    sourceChannel: 'Cold Calling',
    referrerName: '',
    community: 'Dubai Hills Estate',
    propertyPriceAed: 2_500_000,
    monthlyIncomeAed: 40_000,
    followUpCondition: 'Initial qualification & eligibility check',
    notes: '',
  });

  const load = useCallback(async () => {
    if (!canAccessPipeline) return;
    const q = dateFilter ? `?date=${encodeURIComponent(dateFilter)}` : '';
    const [leadRes, caseRes, taskRes, emailRes, rulesRes] = await Promise.all([
      fetch(`/api/v1/crm/leads${q}`),
      fetch('/api/v1/pipeline/cases').catch(() => null),
      fetch('/api/v1/tasks').catch(() => null),
      fetch('/api/v1/office/desk-state?scope=crm_email_log', { cache: 'no-store' }).catch(() => null),
      fetch('/api/v1/masters/lead_routing_rules', { cache: 'no-store' }).catch(() => null),
    ]);
    if (leadRes.ok) setData(await leadRes.json());
    if (caseRes && caseRes.ok) {
      const c = await caseRes.json();
      setCases(c.cases ?? []);
    }
    if (taskRes && taskRes.ok) {
      const t = await taskRes.json();
      setFollowUpTasks(t.tasks ?? []);
    }
    if (emailRes && emailRes.ok) {
      const ej = (await emailRes.json().catch(() => null)) as { items?: Array<{ id: string; to: string; subject: string; status: string; time: string; attachments?: AttachmentItem[] }> } | null;
      if (Array.isArray(ej?.items)) setEmailLog(ej.items);
    }
    if (rulesRes && rulesRes.ok) {
      const rj = (await rulesRes.json().catch(() => null)) as { rows?: Array<Record<string, unknown>> } | null;
      if (Array.isArray(rj?.rows)) {
        setRoutingRules(
          rj.rows.map((r) => ({
            id: String(r.code || r.id || ''),
            dbId: String(r.id || ''),
            name: String(r.name || 'Routing Rule'),
            channel: String(r.source_channel || 'All Channels'),
            assignee: String(r.emirate || 'Dubai Mortgage Desk'),
            slaMin: Number(r.priority || 5),
            active: r.active !== false,
          })),
        );
      }
    }
  }, [dateFilter, canAccessPipeline]);
  useLiveRefresh(load, ['leads', 'cases']);

  useEffect(() => {
    void load();
  }, [load]);

  const logEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/v1/crm/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) {
      toast(out.error || 'Unable to log enquiry', 'err');
      return;
    }
    await leadsCustom.commitDraft(out.lead?.id);
    if (leadFiles.length > 0 && out.lead?.id) {
      await uploadFilesToScope(leadFiles, 'lead', out.lead.id).catch(() => null);
    }
    toast(
      `Daily Enquiry ${out.lead.reference_code} logged (${out.lead.received_date_dubai})${leadFiles.length > 0 ? ` with ${leadFiles.length} attachment(s)` : ''}!`,
    );
    setForm({ ...form, contactName: '', contactEmail: '', notes: '' });
    setLeadFiles([]);
    await load();
  };

  const createQuickFollowUpTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickFuTitle.trim()) return;
    const r = await fetch('/api/v1/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: quickFuTitle.trim(),
        priority: 'High',
        dueDate: quickFuDue,
        assignedTo: user?.id,
      }),
    });
    const out = await r.json().catch(() => ({}));
    if (r.ok && out.task?.id) {
      await fuC.commitDraft(out.task.id);
      if (quickFuFiles.length > 0) {
        await uploadFilesToScope(quickFuFiles, 'task', out.task.id).catch(() => null);
      }
      toast('Follow-up task scheduled!');
      setQuickFuTitle('');
      setQuickFuFiles([]);
      await load();
    }
  };

  const scheduleLeadFollowUp = async (lead: any) => {
    const r = await fetch('/api/v1/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `Follow up ${lead.contact_name} (${lead.reference_code}) — ${lead.community || 'UAE Mortgage'}`,
        description: `Channel: ${lead.source_channel} · Target Asset: ${fmtAed(lead.property_price_aed, true)}`,
        priority: 'High',
        assignedTo: user?.id,
        contactName: lead.contact_name,
        contactPhone: lead.contact_phone || '',
      }),
    });
    const out = await r.json().catch(() => ({}));
    if (r.ok && out.task) {
      toast(`Follow-up task opened for ${lead.contact_name}`);
      await load();
      setActiveFollowUpTask(out.task);
    }
  };

  const outreach = async (entityType: 'lead' | 'vault_lead', entityId: string, channel: 'Call' | 'WhatsApp', displayName?: string) => {
    const r = await fetch('/api/v1/crm/unmask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entityType, entityId, channel }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) {
      toast(out.error || 'PDPL action denied', 'err');
      return;
    }
    toast(`PDPL Audited ${channel}: ${out.phone}`, 'info');
    if (channel === 'Call' && out.phone) {
      dialViaSip({ number: out.phone, name: displayName || 'CRM Borrower', category: 'Borrower' });
    }
    if (channel === 'WhatsApp' && typeof out.whatsappUrl === 'string' && out.whatsappUrl.startsWith('https://wa.me/')) {
      window.open(out.whatsappUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const convertToPipeline = async (lead: any) => {
    const r = await fetch('/api/v1/pipeline/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: lead.id,
        borrowerName: lead.contact_name,
        borrowerPhone: lead.contact_phone,
        borrowerEmail: lead.contact_email,
        borrowerProfile: lead.borrower_profile || 'salaried',
        community: lead.community || 'Dubai',
        propertyPriceAed: Number(lead.property_price_aed || 2_500_000),
        requestedLoanAed: Math.round(Number(lead.property_price_aed || 2_500_000) * 0.8),
        monthlyIncomeAed: Number(lead.monthly_income_aed || 45_000),
        advisorId: lead.assigned_to,
      }),
    });
    if (r.ok) {
      toast('Converted enquiry to 12-Step Pipeline + spawned 13-doc Client Vault!');
      await load();
    }
  };

  const updateLeadStatus = async (
    leadId: string,
    patch: { status: string; statusNotice?: string; cancellationReason?: string; followUpCondition?: string },
    okMsg?: string,
  ) => {
    const r = await fetch('/api/v1/crm/leads', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: leadId, ...patch }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) {
      toast(out.error || 'Could not update lead status', 'err');
      return false;
    }
    if (okMsg) toast(okMsg);
    await load();
    return true;
  };

  const proceedToEnquiry = async (l: any) => {
    await updateLeadStatus(l.id, {
      status: 'Enquiry',
      statusNotice: `Enquiry in process under permanent Ref # ${l.reference_code}.`,
      followUpCondition: 'Running CBUAE Eligibility & 3-Bank Comparison',
    });
    const qs = new URLSearchParams({
      tab: 'matcher',
      ref: String(l.reference_code || ''),
      name: String(l.contact_name || ''),
      price: String(l.property_price_aed || 2_500_000),
      income: String(l.monthly_income_aed || 40_000),
    });
    router.push(`/os/mortgage-desk?${qs.toString()}`);
  };

  const buildCaseLoginHref = (l: any) => {
    const qs = new URLSearchParams({
      create: '1',
      ref: String(l.reference_code || ''),
      leadId: String(l.id || ''),
      name: String(l.contact_name || ''),
      phone: String(l.contact_phone || ''),
      email: String(l.contact_email || ''),
      channel: String(l.source_channel || 'Website'),
      community: String(l.community || 'Dubai'),
      price: String(l.property_price_aed || 2_500_000),
      income: String(l.monthly_income_aed || 40_000),
    });
    return `/os/coordinator?${qs.toString()}`;
  };

  const submitCancelOrLost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModalLead) return;
    if (cancelReason.trim().length < 3) {
      toast('Please enter the cancellation / lost reason.', 'err');
      return;
    }
    const ok = await updateLeadStatus(
      cancelModalLead.id,
      {
        status: cancelModalLead.mode,
        statusNotice:
          cancelNotice.trim() ||
          `${cancelModalLead.mode.toUpperCase()} ALERT (${cancelModalLead.reference_code}): ${cancelReason.trim()}`,
        cancellationReason: cancelReason.trim(),
      },
      `${cancelModalLead.reference_code} marked ${cancelModalLead.mode} — RED alert raised on Dashboard.`,
    );
    if (ok) {
      setCancelModalLead(null);
      setCancelNotice('');
      setCancelReason('');
    }
  };

  const filteredLeads = useMemo(() => {
    return data.leads.filter((l) => {
      if (channelFilter !== 'ALL' && l.source_channel !== channelFilter) return false;
      const hl = l.status_highlight || (['Cancelled', 'Lost'].includes(l.status) ? 'CANCELLED_LOST' : l.status === 'New' ? 'NEW_FOLLOWUP' : 'ONGOING');
      if (statusFilter !== 'ALL' && hl !== statusFilter) return false;
      return true;
    });
  }, [data.leads, channelFilter, statusFilter]);

  const ongoingCount = useMemo(
    () => data.leads.filter((l) => (l.status_highlight || '') === 'ONGOING' || ['In Process', 'Ongoing', 'Enquiry', 'Proposal Sent', 'Logged In', 'Pre-Approved', 'Converted'].includes(l.status)).length,
    [data.leads],
  );
  const cancelledLostCount = useMemo(
    () => data.leads.filter((l) => (l.status_highlight || '') === 'CANCELLED_LOST' || ['Cancelled', 'Lost'].includes(l.status)).length,
    [data.leads],
  );

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return data.leads.filter(
      (l) => !q || `${l.contact_name} ${l.community || ''} ${l.reference_code || ''}`.toLowerCase().includes(q),
    );
  }, [data.leads, contactSearch]);

  const myDeals = useMemo(() => {
    if (!user) return cases;
    if (user.isOwner) return cases;
    return cases.filter((c) => c.advisor_id === user.id || !c.advisor_id);
  }, [cases, user]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Corporate Pipeline · Team Manager (Leads & Case Login) → Operations Manager (Elton) → Bank Login via Mail → Owner Intelligence"
        title="CRM: Leads,"
        accent="Enquiries & Clients"
        subtitle="Team Manager captures leads with an immutable Permanent Reference Number (BW-REF), handles customer onboarding, and opens Case Logins carrying the exact same Ref # directly to Operations Manager (Elton) & Coordinator."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/os/cold-calling" className="bw-btn bw-btn-outline text-xs min-h-[34px] no-underline">
              Cold Calling Sheet
            </Link>
            <Link href="/os/mortgage-desk?tab=matcher" className="bw-btn bw-btn-gold text-xs min-h-[34px] no-underline">
              Stage 2: Enquiry DBR &amp; Banks <ArrowRight size={13} />
            </Link>
            <Link href="/os/coordinator" className="bw-btn bw-btn-obsidian text-xs min-h-[34px] no-underline">
              Stage 3: Open Case Login &amp; Alert Ops <ArrowRight size={13} />
            </Link>
          </div>
        }
      />

      {/* Interactive 3-Stage Betterway Mortgage Lifecycle Architecture Bar */}
      <div className="grid md:grid-cols-3 gap-3">
        <div className="bw-card p-3.5 border-s-4 border-s-[var(--bw-panel)] flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-muted)]">Stage 01 · Permanent Ref #</div>
            <div className="font-display text-sm font-extrabold text-[var(--bw-ink)] mt-0.5">1. Leads (Cold Calling + All Sources)</div>
            <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">Every new lead mints a permanent BW-REF-YYYY-XXXX carried through the entire deal.</div>
          </div>
          <StatusPill label={`${data.leads.length} Leads`} tone="navy" />
        </div>
        <Link href="/os/mortgage-desk?tab=matcher" className="bw-card p-3.5 border-s-4 border-s-[var(--bw-gold)] flex items-start justify-between gap-2 no-underline">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-gold-deep)] dark:text-[var(--bw-gold)]">Stage 02 · Same Ref # Advisory</div>
            <div className="font-display text-sm font-extrabold text-[var(--bw-ink)] mt-0.5">2. Enquiry (Eligibility, Stress &amp; Banks)</div>
            <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">Proceed with the same permanent Ref # into custom stress DBR &amp; 3-bank quotes.</div>
          </div>
          <StatusPill label="Run DBR →" tone="gold" />
        </Link>
        <Link href="/os/coordinator" className="bw-card p-3.5 border-s-4 border-s-[var(--bw-primary)] flex items-start justify-between gap-2 no-underline">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary)]">Stage 03 · Same Ref # Application</div>
            <div className="font-display text-sm font-extrabold text-[var(--bw-ink)] mt-0.5">3. Client (Case Login + Portal)</div>
            <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">Carry the exact same Ref # into Case Login (Co-Borrower optional) &amp; Client Portal.</div>
          </div>
          <StatusPill label={`${cases.length} Active`} tone="emerald" />
        </Link>
      </div>

      <SubFeatureTabs sectionTitle="CRM" items={CRM_SUB_TABS} activeId={subTab} onSelect={setSubTab} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricTile label={`Today's New Leads (${data.todayDubai || 'GST'})`} value={data.todayCount} hint="Mints permanent BW-REF #" tone="navy" />
        <MetricTile label="In Process / Ongoing" value={ongoingCount} hint="Highlighted glossing GREEN" tone="emerald" />
        <MetricTile label="Cancelled / Lost Alerts" value={cancelledLostCount} hint="Highlighted RED with reason" tone="red" />
        <MetricTile label="Active Client Deals" value={cases.length} hint="Live in 12-Step Pipeline" tone="gold" />
      </div>

      {/* 01 LEADS & PERMANENT REF # */}
      {subTab === 'leads' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={logEnquiry} className="lg:col-span-4 bw-card p-5 space-y-3 text-xs">
            <h3 className="text-sm font-extrabold flex items-center gap-1.5">
              <Plus size={15} className="text-[var(--bw-primary)]" /> Add Lead (Creates Permanent Ref #)
              <span className="ms-auto">
                <FormCustomiser
                  form="page:crm_leads"
                  builtIns={[
                    { key: 'referrerName', label: 'Referrer / Staff' },
                    { key: 'community', label: 'Community' },
                    { key: 'propertyPriceAed', label: 'Property value' },
                    { key: 'notes', label: 'Notes' },
                    { key: 'attachments', label: 'Attachments' },
                    { key: 'source_channel', label: 'Channel tag (list)' },
                  ]}
                />
              </span>
            </h3>
            <p className="m-0 text-[11px] text-[var(--bw-muted)]">
              Add leads from <b>Cold Calling</b> or any source — an immutable <b>BW-REF</b> permanent number is generated automatically for Enquiry &amp; Case Login.
            </p>
            <div>
              <label className="font-bold block mb-1">Borrower Full Name *</label>
              <input required value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} placeholder="Full legal name" className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold block mb-1">Phone Number *</label>
                <input required value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-mono" />
              </div>
              <div>
                <label className="font-bold block mb-1">Email</label>
                <input type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} placeholder="client@company.ae" className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold block mb-1">Lead Source *</label>
                <select value={form.sourceChannel} onChange={(e) => setForm({ ...form, sourceChannel: e.target.value })} className="w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]">
                  {ENQUIRY_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {leadsCustom.show('referrerName') && <div>
                <label className="font-bold block mb-1">Referrer / List</label>
                <input value={form.referrerName} onChange={(e) => setForm({ ...form, referrerName: e.target.value })} placeholder="Source / staff" className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
              </div>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {leadsCustom.show('community') && <div>
                <label className="font-bold block mb-1">Community</label>
                <input value={form.community} onChange={(e) => setForm({ ...form, community: e.target.value })} className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
              </div>}
              {leadsCustom.show('propertyPriceAed') && <div>
                <label className="font-bold block mb-1">Property Value (AED)</label>
                <input type="number" value={form.propertyPriceAed} onChange={(e) => setForm({ ...form, propertyPriceAed: Number(e.target.value) })} className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-mono-num" />
              </div>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold block mb-1">Monthly Income (AED)</label>
                <input type="number" value={form.monthlyIncomeAed} onChange={(e) => setForm({ ...form, monthlyIncomeAed: Number(e.target.value) })} className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-mono-num" />
              </div>
              <div>
                <label className="font-bold block mb-1">Follow-Up Condition</label>
                <input value={form.followUpCondition} onChange={(e) => setForm({ ...form, followUpCondition: e.target.value })} placeholder="Next step / condition" className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
              </div>
            </div>
            {leadsCustom.show('notes') && <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Mortgage goal, residency, bank preference, cold-calling remarks..." className="w-full p-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />}
            <ExtraFormFields c={leadsCustom} />
            {leadsCustom.show('attachments') && <AttachmentPicker files={leadFiles} onChange={setLeadFiles} label="Attach Passport / Salary Cert / Quote" />}
            <button type="submit" className="bw-btn bw-btn-primary w-full text-xs cursor-pointer">
              Create Lead &amp; Generate Permanent Ref #
            </button>
          </form>

          <div className="lg:col-span-8 bw-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">Leads Register · Permanent Ref # ({filteredLeads.length})</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={channelFilter}
                  onChange={(e) => setChannelFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-semibold"
                >
                  <option value="ALL">All Sources</option>
                  {ENQUIRY_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                  className="h-8 px-2.5 rounded-lg border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-semibold"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ONGOING">In Process / Ongoing (Green)</option>
                  <option value="CANCELLED_LOST">Cancelled / Lost (Red Alert)</option>
                  <option value="NEW_FOLLOWUP">New / Follow-Up</option>
                </select>
                <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="h-8 px-2.5 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)]" />
                {dateFilter && (
                  <button type="button" onClick={() => setDateFilter('')} className="text-[var(--bw-primary)] font-bold cursor-pointer">All Dates</button>
                )}
              </div>
            </div>

            <div className="space-y-3 max-h-[620px] overflow-y-auto pe-1">
              {filteredLeads.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--bw-muted)]">No leads match this filter yet.</div>
              ) : (
                filteredLeads.map((l) => {
                  const isCancelled = l.status === 'Cancelled' || l.status === 'Lost' || l.status_highlight === 'CANCELLED_LOST';
                  const isOngoing = !isCancelled && (l.status_highlight === 'ONGOING' || ['In Process', 'Ongoing', 'Enquiry', 'Proposal Sent', 'Logged In', 'Pre-Approved', 'Converted'].includes(l.status));
                  const rowCls = isCancelled
                    ? 'bw-row-alert-red border-red-400/60'
                    : isOngoing
                      ? 'bw-row-ongoing border-emerald-500/45'
                      : 'bw-row-followup border-amber-400/50';
                  return (
                    <div key={l.id} className={`p-4 rounded-2xl border space-y-2.5 text-xs transition ${rowCls}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center rounded-full bg-[#042c22] text-[#ecd9a2] px-2.5 py-0.5 font-mono text-[11px] font-extrabold tracking-wide">
                              {l.reference_code}
                            </span>
                            <span className="font-extrabold text-[14px] text-[var(--bw-ink)]">{l.contact_name}</span>
                            {leadsCustom.show('source_channel') && <StatusPill label={l.source_channel} tone="navy" />}
                            <StatusPill
                              label={l.status}
                              tone={isCancelled ? 'alert' : isOngoing ? 'ongoing' : 'followup'}
                              shine={isCancelled || isOngoing}
                            />
                          </div>
                          <div className="text-[var(--bw-muted)]">
                            {l.received_date_dubai} · {l.contact_phone_masked || l.contact_phone}
                            {leadsCustom.show('community') && <> · {l.community || 'UAE'}</>}
                            {leadsCustom.show('propertyPriceAed') && <> · <strong className="font-mono-num text-[var(--bw-ink)]">{fmtAed(l.property_price_aed, true)}</strong></>}
                            {l.created_by_name && <> · Created by <b>{l.created_by_name}</b></>}
                          </div>
                          {l.follow_up_condition && (
                            <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bw-card)]/90 border border-[var(--bw-line)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--bw-ink)]">
                              <CalendarClock size={11} className="text-[var(--bw-primary)]" />
                              Follow-Up: {l.follow_up_condition}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" onClick={() => void outreach('lead', l.id, 'Call', l.contact_name)} className="px-2.5 py-1.5 rounded-full bg-[var(--bw-panel)] text-[#8adbc4] font-bold inline-flex items-center gap-1 cursor-pointer border-0">
                            <PhoneCall size={11} /> Call
                          </button>
                          <button type="button" onClick={() => void outreach('lead', l.id, 'WhatsApp', l.contact_name)} className="px-2.5 py-1.5 rounded-full bg-[#074637] text-white font-bold inline-flex items-center gap-1 cursor-pointer border-0">
                            <MessageCircle size={11} /> WA
                          </button>
                          {!isCancelled && (
                            <>
                              <button
                                type="button"
                                onClick={() => void proceedToEnquiry(l)}
                                className="px-3 py-1.5 rounded-full border border-[#d7b158] bg-[#fef7e6] text-[#8a6518] hover:bg-[#d7b158] hover:text-[#042c22] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                              >
                                Enquiry (Same Ref #) <ArrowRight size={11} />
                              </button>
                              <Link
                                href={buildCaseLoginHref(l)}
                                className="px-3 py-1.5 rounded-full bg-[#047857] hover:bg-[#065f46] text-white font-bold inline-flex items-center gap-1 no-underline transition shadow-sm"
                              >
                                Case Login (Same Ref #) <ArrowRight size={11} />
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelModalLead({ id: l.id, reference_code: l.reference_code, contact_name: l.contact_name, mode: 'Cancelled' });
                                  setCancelNotice('');
                                  setCancelReason('');
                                }}
                                className="px-2.5 py-1.5 rounded-full border border-red-400/60 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white font-bold inline-flex items-center gap-1 cursor-pointer transition"
                              >
                                <XCircle size={11} /> Cancel / Lost
                              </button>
                            </>
                          )}
                          {isCancelled && (
                            <button
                              type="button"
                              onClick={() =>
                                void updateLeadStatus(
                                  l.id,
                                  {
                                    status: 'Ongoing',
                                    statusNotice: `Lead ${l.reference_code} reopened and back in process.`,
                                    cancellationReason: '',
                                  },
                                  `${l.reference_code} reopened as Ongoing (Green).`,
                                )
                              }
                              className="px-3 py-1.5 rounded-full bg-[#047857] text-white font-bold inline-flex items-center gap-1 cursor-pointer border-0"
                            >
                              <CheckCircle2 size={11} /> Reopen Ongoing
                            </button>
                          )}
                        </div>
                      </div>

                      {/* RED Alert Notice & Reason Box when Cancelled / Lost */}
                      {isCancelled && (
                        <div className="rounded-xl border border-red-500/50 bg-red-600/12 px-3 py-2 text-[11.5px] text-red-900 dark:text-red-200 flex items-start gap-2">
                          <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-600" />
                          <div className="space-y-0.5">
                            <div className="font-extrabold uppercase tracking-[0.06em] text-red-700 dark:text-red-300">
                              {l.status_notice || `RED ALERT: ${l.status.toUpperCase()} LEAD`}
                            </div>
                            {l.cancellation_reason && (
                              <div><b>Reason:</b> {l.cancellation_reason}</div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Glossy GREEN Ongoing Process Note */}
                      {isOngoing && l.status_notice && (
                        <div className="rounded-xl border border-emerald-500/35 bg-emerald-600/10 px-3 py-1.5 text-[11.5px] font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                          <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
                          <span>{l.status_notice}</span>
                        </div>
                      )}

                      <ExtraChips c={leadsCustom} id={String(l.id)} />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cancel / Lost Notice & Reason Modal */}
      {cancelModalLead && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-black/55 p-4"
          onClick={() => setCancelModalLead(null)}
        >
          <form
            onSubmit={submitCancelOrLost}
            className="w-full max-w-[480px] max-h-[90dvh] overflow-y-auto rounded-[22px] border border-red-400/60 bg-[var(--bw-card)] p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-red-600">
                  Red Alert Status Update · {cancelModalLead.reference_code}
                </div>
                <h3 className="m-0 font-display text-[17px] font-bold text-[var(--bw-ink)]">
                  Mark {cancelModalLead.contact_name} as Cancelled or Lost
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalLead(null)}
                className="grid size-8 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <p className="m-0 text-[12px] text-[var(--bw-muted)]">
              This will immediately highlight the lead in <b>RED ALERT</b> with your Notice &amp; Reason on the Dashboard for the Creator, Main Manager, and Owner.
            </p>
            <div className="flex gap-2">
              {(['Cancelled', 'Lost'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCancelModalLead({ ...cancelModalLead, mode: m })}
                  className={`flex-1 h-9 rounded-xl font-bold text-xs border cursor-pointer ${
                    cancelModalLead.mode === m
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line-strong)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <label className="block space-y-1 text-xs">
              <span className="font-bold">Alert Notice Headline</span>
              <input
                value={cancelNotice}
                onChange={(e) => setCancelNotice(e.target.value)}
                placeholder={`e.g. ${cancelModalLead.mode.toUpperCase()} — Client failed CBUAE 50% DBR / withdrew`}
                className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-red-700">Detailed Reason *</span>
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Explain exact reason for cancellation / loss (visible to Owner, Main Manager & Creator)…"
                className="w-full p-2.5 rounded-xl border border-red-400/70 bg-[var(--bw-card)]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelModalLead(null)} className="btn outline sm cursor-pointer">
                Keep Active
              </button>
              <button type="submit" className="px-4 py-2 rounded-full border-0 bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer">
                Confirm {cancelModalLead.mode} &amp; Raise Red Alert
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 02 CONTACTS & CLIENTS */}
      {subTab === 'contacts' && (
        <div className="bw-card p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-extrabold">Borrower Contacts &amp; Clients Directory ({filteredContacts.length})</h2>
              <p className="text-[11px] text-[var(--bw-muted)]">PDPL-masked phone numbers unlock only on audited Call or WhatsApp outreach.</p>
            </div>
            <FormCustomiser form="page:crm_contacts" builtIns={[{ key: 'status', label: 'Status' }, { key: 'asset', label: 'Community & asset' }, { key: 'phone', label: 'Masked phone' }]} />
            <input
              value={contactSearch}
              onChange={(e) => setContactSearch(e.target.value)}
              placeholder="Search client name, ref, community..."
              className="h-9 px-3.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] w-64"
            />
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredContacts.map((c) => (
              <div key={c.id} className="p-4 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-extrabold text-sm truncate">{c.contact_name}</div>
                  {contactsC.show('status') && <StatusPill label={c.status} tone={c.status === 'Converted' ? 'emerald' : 'gold'} />}
                </div>
                {contactsC.show('asset') && <div className="text-[11px] text-[var(--bw-muted)]">
                  {c.community || 'Dubai'} · Est. Asset <strong className="font-mono-num text-[var(--bw-ink)]">{fmtAed(c.property_price_aed, true)}</strong>
                </div>}
                {contactsC.show('phone') && <div className="font-mono-num text-[11px] text-[var(--bw-primary)]">{c.contact_phone_masked}</div>}
                <ExtraChips c={contactsC} id={String(c.id)} />
                <div className="flex gap-1.5 pt-1">
                  <button type="button" onClick={() => void outreach('lead', c.id, 'Call', c.contact_name)} className="px-3 py-1 rounded-full bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] font-bold inline-flex items-center gap-1 cursor-pointer">
                    <PhoneCall size={11} /> SIP Dial
                  </button>
                  <button type="button" onClick={() => void outreach('lead', c.id, 'WhatsApp', c.contact_name)} className="px-3 py-1 rounded-full border border-[var(--bw-line)] bg-white font-bold inline-flex items-center gap-1 cursor-pointer">
                    <MessageCircle size={11} className="text-[var(--bw-primary-ink)]" /> WhatsApp
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 03 CRM COLLATERAL VAULT */}
      {subTab === 'vault' && (
        <div className="bw-card p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-extrabold">Confidential Lead Vault — Hard-Masked ({data.vaultLeads.length})</h2>
              <p className="text-[11px] text-[var(--bw-muted)]">High-security borrower vault with hardcoded-masked phone numbers and details. Shared staff call &amp; message blindly via Betterway Inside.</p>
            </div>
            <span className="flex items-center gap-2">
              <Link href="/inside?view=vault" className="bw-btn text-xs py-1.5 min-h-[34px] bg-[#0E6954] hover:bg-[#179373] text-white">Open Inside Lead Vault →</Link>
              <FormCustomiser form="page:crm_vault" builtIns={[{ key: 'asset', label: 'Community & asset' }, { key: 'badge', label: 'PDPL badge' }]} />
              <Link href="/os/vault" className="bw-btn bw-btn-obsidian text-xs py-1.5 min-h-[34px]">Open Client Document Vault →</Link>
            </span>
          </div>
          {data.vaultLeads.length === 0 ? (
            <div className="py-10 text-center text-[var(--bw-muted)]">No protected vault leads shared yet. Owners &amp; Office Admin can add and share leads inside Betterway Inside → Lead Vault.</div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.vaultLeads.map((v) => (
                <div key={v.id} className="p-4 rounded-2xl border border-[var(--bw-gold)]/45 bg-[var(--bw-soft)]/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-sm">{v.client_name || v.contact_name || v.vault_code}</span>
                    {vaultC.show('badge') && <StatusPill label="Vault Locked" tone="navy" />}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--bw-muted)]">{v.phone_display || '••••••••••••'}</div>
                  {vaultC.show('asset') && <div className="text-[11px] text-[var(--bw-muted)]">{v.community || 'UAE'} · {v.loan_range || fmtAed(v.property_price_aed, true)}</div>}
                  <ExtraChips c={vaultC} id={String(v.id)} />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await fetch('/api/v1/pbx/call', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ vaultId: v.id }),
                        });
                        const out = await r.json().catch(() => ({}));
                        toast(out.message || out.error || 'Blind call initiated', r.ok ? 'ok' : 'err');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <PhoneCall size={11} /> Blind PBX Call
                    </button>
                    <Link
                      href={`/inside?view=vault&vaultId=${encodeURIComponent(v.id)}`}
                      className="px-3 py-1.5 rounded-lg bg-[#0E6954] text-white font-bold inline-flex items-center gap-1"
                    >
                      Open in Inside
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 04 MY ASSIGNED DEALS */}
      {subTab === 'assigned' && (
        <div className="bw-card p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold">My Assigned Mortgage Deals ({myDeals.length})</h2>
            <Link href="/os/pipeline" className="text-xs font-extrabold text-[var(--bw-primary)] hover:underline">Open 12-Step Pipeline →</Link>
          </div>
          {myDeals.length === 0 ? (
            <div className="py-8 text-center text-[var(--bw-muted)]">No deals currently assigned in the 12-Step Pipeline.</div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {myDeals.map((c) => (
                <div key={c.id} className="p-4 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num font-bold text-[var(--bw-primary)]">{c.case_code}</span>
                    <StatusPill label={c.stage_code || '01'} tone="emerald" />
                  </div>
                  <div className="font-extrabold text-sm">{c.borrower_name}</div>
                  <div className="text-[11px] text-[var(--bw-muted)]">{c.community} · Loan <strong className="font-mono-num text-[var(--bw-ink)]">{fmtAed(c.requested_loan_aed, true)}</strong></div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 05 WHATSAPP */}
      {subTab === 'whatsapp' && (
        <div className="grid lg:grid-cols-12 gap-5 text-xs">
          <GlossyBlackCard className="lg:col-span-5 p-5 space-y-3" accent="emerald">
            <div className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[var(--bw-primary-bright)]">WhatsApp Business Mortgage Intake</div>
            <h3 className="font-display text-lg font-extrabold text-white">Live Webhook Connected</h3>
            <p className="text-slate-300 leading-relaxed">Inbound WhatsApp mortgage messages route straight to Step 01 Leads via <code className="text-[var(--bw-gold-soft)]">/api/v1/intake/whatsapp</code> with 5-minute SLA alerts.</p>
            <div className="p-3 rounded-xl bg-white/8 border border-white/12 font-mono-num text-[11px] text-[var(--bw-primary-bright)]">
              Endpoint: POST /api/v1/intake/whatsapp (HMAC Verified)
            </div>
          </GlossyBlackCard>
          <div className="lg:col-span-7 bw-card p-5 space-y-3">
            <h3 className="font-display text-sm font-extrabold">1-Click Betterway UAE Mortgage WhatsApp Templates</h3>
            {WHATSAPP_TEMPLATES.map((tpl) => (
              <div key={tpl.title} className="p-3.5 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold">{tpl.title}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(tpl.text);
                      toast(`Copied "${tpl.title}" for WhatsApp!`);
                    }}
                    className="px-3 py-1 rounded-full bg-[var(--bw-primary)] text-white font-bold cursor-pointer"
                  >
                    Copy Template
                  </button>
                </div>
                <p className="text-[11px] text-[var(--bw-muted)] leading-relaxed">{tpl.text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 06 EMAIL INBOX */}
      {subTab === 'email' && (
        <div className="grid lg:grid-cols-12 gap-5 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!emailDraft.to.trim()) return;
              const emailId = `EM-${Date.now()}`;
              const atts = emailFiles.length > 0 ? await filesToLocalAttachments(emailFiles, 'crm-email', emailId, user?.name) : [];
              if (emailFiles.length > 0) {
                void uploadFilesToScope(emailFiles, 'crm-email', emailId).catch(() => null);
              }
              const dubaiTime = `${new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Asia/Dubai',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              }).format(new Date())} GST`;
              const entry = {
                id: emailId,
                to: emailDraft.to.trim(),
                subject: emailDraft.subject.trim(),
                status: 'Sent',
                time: dubaiTime,
                attachments: atts,
              };
              const res = await fetch('/api/v1/office/desk-state', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ scope: 'crm_email_log', action: 'upsert', item: entry }),
              });
              if (!res.ok) {
                toast('Could not save email log entry', 'err');
                return;
              }
              setEmailLog((prev) => [entry, ...prev]);
              toast(`Saved mortgage email log to ${entry.to}${atts.length > 0 ? ` (${atts.length} attachment)` : ''}`);
              setEmailDraft({ to: '', subject: 'Betterway UAE Mortgage Comparison Proposal' });
              setEmailFiles([]);
            }}
            className="lg:col-span-5 bw-card p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-extrabold">Compose Borrower / Bank RM Email</h3>
            <input required type="email" value={emailDraft.to} onChange={(e) => setEmailDraft({ ...emailDraft, to: e.target.value })} placeholder="Recipient email (borrower or bank RM)..." className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
            <input required value={emailDraft.subject} onChange={(e) => setEmailDraft({ ...emailDraft, subject: e.target.value })} placeholder="Subject..." className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]" />
            <AttachmentPicker files={emailFiles} onChange={setEmailFiles} label="Attach Proposal / Bank Docs" compact />
            <button type="submit" className="bw-btn bw-btn-obsidian w-full text-xs">Log &amp; Send Correspondence</button>
          </form>
          <div className="lg:col-span-7 bw-card p-5 space-y-3">
            <h3 className="font-display text-sm font-extrabold">Recent Mortgage Email Threads ({emailLog.length})</h3>
            {emailLog.length === 0 ? (
              <div className="py-8 text-center text-[var(--bw-muted)]">No correspondence logged yet. Use the composer to log a borrower or bank RM email.</div>
            ) : (
              emailLog.map((em) => (
                <div key={em.id} className="p-3 rounded-xl border border-[var(--bw-line)] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold">{em.subject}</div>
                      <div className="text-[11px] text-[var(--bw-muted)]">{em.to} · {em.time}</div>
                    </div>
                    <StatusPill label={em.status} tone={em.status === 'Replied' ? 'emerald' : 'gold'} />
                  </div>
                  {em.attachments && em.attachments.length > 0 && <AttachmentChips attachments={em.attachments} compact />}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 07 FOLLOW-UPS & CALLS */}
      {subTab === 'followups' && (
        <div className="grid lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-6 bw-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-extrabold">Task &amp; To-Do Follow-Up Tracker ({followUpTasks.filter((t) => t.status !== 'Done').length} Open)</h2>
                <p className="text-[11px] text-[var(--bw-muted)]">Add attachments, schedule next callback time, and track every step.</p>
              </div>
              <FormCustomiser form="page:crm_followups" builtIns={[{ key: 'attachments', label: 'Attachments' }, { key: 'stage', label: 'Follow-up stage' }, { key: 'next', label: 'Next follow-up date' }]} />
            </div>

            <form onSubmit={createQuickFollowUpTask} className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <input
                  value={quickFuTitle}
                  onChange={(e) => setQuickFuTitle(e.target.value)}
                  placeholder="Schedule borrower or bank RM follow-up..."
                  className="flex-1 min-w-[160px] h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)]"
                />
                <input
                  type="date"
                  value={quickFuDue}
                  onChange={(e) => setQuickFuDue(e.target.value)}
                  className="h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] font-mono-num"
                />
                <button type="submit" className="bw-btn bw-btn-obsidian text-xs py-1.5 min-h-[36px]">
                  <Plus size={13} /> Add
                </button>
              </div>
              <ExtraFormFields c={fuC} />
              {fuC.show('attachments') && <AttachmentPicker files={quickFuFiles} onChange={setQuickFuFiles} label="Attach files to follow-up" compact />}
            </form>

            <div className="space-y-2 max-h-[420px] overflow-y-auto pe-1">
              {followUpTasks.length === 0 ? (
                <div className="py-8 text-center text-[var(--bw-muted)]">No follow-up tasks scheduled yet.</div>
              ) : (
                followUpTasks.map((t) => (
                  <div key={t.id} className="p-3 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 space-y-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <CheckCircle2 size={14} className={t.status === 'Done' ? 'text-[var(--bw-primary)]' : 'text-[var(--bw-muted)]'} />
                          <span className={`font-bold ${t.status === 'Done' ? 'line-through text-[var(--bw-muted)]' : ''}`}>{t.title}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10.5px] text-[var(--bw-muted)]">
                          {fuC.show('stage') && t.followUpStage && <StatusPill label={t.followUpStage} tone={t.followUpStage === 'Done' ? 'emerald' : 'navy'} />}
                          {fuC.show('next') && t.nextFollowUpDate && t.status !== 'Done' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] font-mono-num font-bold">
                              <CalendarClock size={10} /> {t.nextFollowUpDate} {t.nextFollowUpTime || ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveFollowUpTask(t)}
                        className="px-2.5 py-1 rounded-full bg-[var(--bw-panel)] text-[var(--bw-gold-soft)] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <MessageSquarePlus size={11} />
                        Follow Up{t.followUpCount ? ` (${t.followUpCount})` : ''}
                        {(t.attachmentCount ?? 0) > 0 && (
                          <span className="text-[var(--bw-primary-bright)] inline-flex items-center gap-0.5">
                            <Paperclip size={10} />{t.attachmentCount}
                          </span>
                        )}
                      </button>
                    </div>
                    {t.attachments && t.attachments.length > 0 && <AttachmentChips attachments={t.attachments} compact />}
                    <ExtraChips c={fuC} id={String(t.id)} />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-6 bw-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-extrabold">Scheduled Borrower Callbacks &amp; SIP Queue</h2>
              <Link href="/inside?view=phone" className="bw-btn bw-btn-obsidian text-xs py-1.5 min-h-[34px]">Open Betterway Inside →</Link>
            </div>
            <div className="space-y-2 max-h-[480px] overflow-y-auto">
              {data.leads.slice(0, 12).map((l) => (
                <div key={l.id} className="p-3.5 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold">{l.contact_name} · <span className="font-mono-num text-[var(--bw-primary)]">{l.reference_code}</span></div>
                    <div className="text-[11px] text-[var(--bw-muted)]">{l.community || 'Dubai'} · SLA 5-min callback · {l.contact_phone_masked}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => void scheduleLeadFollowUp(l)} className="px-3 py-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-bold inline-flex items-center gap-1 cursor-pointer hover:border-[var(--bw-primary)]">
                      <MessageSquarePlus size={12} className="text-[var(--bw-primary)]" /> Follow Up
                    </button>
                    <button type="button" onClick={() => void outreach('lead', l.id, 'Call', l.contact_name)} className="px-3 py-1.5 rounded-full bg-[var(--bw-panel)] text-[var(--bw-primary-bright)] font-bold inline-flex items-center gap-1 cursor-pointer">
                      <PhoneCall size={12} /> SIP Call
                    </button>
                  </div>
                </div>
              ))}
              {data.leads.length === 0 && <div className="py-8 text-center text-[var(--bw-muted)]">All callback queues clear.</div>}
            </div>
          </div>
        </div>
      )}

      {/* 08 OPPORTUNITIES */}
      {subTab === 'opportunities' && (
        <div className="bw-card p-5 space-y-4 text-xs">
          <h2 className="font-display text-sm font-extrabold">Qualified Mortgage Opportunities &amp; Expected DSA Pipeline</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.leads.map((l) => {
              const estLoan = Math.round(Number(l.property_price_aed || 2_000_000) * 0.8);
              const estDsa = Math.round(estLoan * 0.0085);
              return (
                <div key={l.id} className="p-4 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-sm">{l.contact_name}</span>
                    <StatusPill label={l.source_channel} tone="blue" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1 font-mono-num">
                    <div className="p-2 rounded-xl bg-[var(--bw-card)] border border-[var(--bw-line)]">
                      <div className="text-[9.5px] text-[var(--bw-muted)]">Est. Loan (80%)</div>
                      <div className="font-extrabold">{fmtAed(estLoan, true)}</div>
                    </div>
                    <div className="p-2 rounded-xl bg-[var(--bw-card)] border border-[var(--bw-line)]">
                      <div className="text-[9.5px] text-[var(--bw-muted)]">Est. Bank DSA</div>
                      <div className="font-extrabold text-[var(--bw-primary)]">{fmtAed(estDsa, true)}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 09 ROUTING RULES */}
      {subTab === 'routing' && (
        <div className="bw-card p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-extrabold">Lead Auto-Routing &amp; 5-Minute SLA Assignment Rules</h2>
              <p className="text-[11px] text-[var(--bw-muted)]">Synced live with Master Registry (`lead_routing_rules`) across {OFFICIAL_ROSTER.length - 1} Betterway Dubai mortgage seats.</p>
            </div>
            <StatusPill label={`${routingRules.filter((r) => r.active).length} Active`} tone="emerald" />
          </div>
          <div className="space-y-2.5">
            {routingRules.length === 0 ? (
              <div className="py-8 text-center text-[var(--bw-muted)]">
                No lead routing rules configured yet. Owners &amp; Admins can add rules in Master Data → Lead Routing Rules.
              </div>
            ) : (
              routingRules.map((rule) => (
                <div key={rule.dbId || rule.id} className="p-4 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-extrabold text-sm">{rule.id} · {rule.name}</div>
                    <div className="text-[11px] text-[var(--bw-muted)]">Source: {rule.channel} · Scope: <strong>{rule.assignee}</strong> · Priority: {rule.slaMin}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!rule.dbId) {
                        toast('Manage routing rules in Master Data', 'err');
                        return;
                      }
                      const nextActive = !rule.active;
                      const res = await fetch(`/api/v1/masters/lead_routing_rules/${encodeURIComponent(rule.dbId)}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          payload: { active: nextActive },
                          reason: `${nextActive ? 'Enable' : 'Pause'} lead routing rule ${rule.id}`,
                        }),
                      });
                      const out = (await res.json().catch(() => null)) as { mode?: string; error?: string } | null;
                      if (!res.ok) {
                        toast(out?.error || 'Could not update routing rule', 'err');
                        return;
                      }
                      if (out?.mode === 'COMMITTED') {
                        setRoutingRules((prev) => prev.map((r) => (r.dbId === rule.dbId ? { ...r, active: nextActive } : r)));
                        toast(`Routing rule ${rule.id} ${nextActive ? 'activated' : 'paused'}`);
                      } else {
                        toast(`Change request queued for Owner approval (${rule.id})`);
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded-full font-extrabold cursor-pointer ${rule.active ? 'bg-[var(--bw-panel)] text-[var(--bw-primary-bright)]' : 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border border-[var(--bw-line-strong)]'}`}
                  >
                    {rule.active ? 'Active' : 'Paused'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
      <TaskFollowUpDrawer
        task={activeFollowUpTask}
        assigneeName={user?.name}
        onClose={() => setActiveFollowUpTask(null)}
        onUpdated={load}
      />
    </div>
  );
}
