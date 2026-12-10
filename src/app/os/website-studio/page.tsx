'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  ExternalLink,
  Flame,
  Globe,
  Link2,
  Megaphone,
  MessageCircle,
  Percent,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Users,
} from '@/components/ui/icons';
import { fmtAed, PageHeader, StatusPill } from '@/components/os/UiKit';
import { useOs } from '@/components/os/OsProvider';
import type {
  WebsiteFormStatus,
  WebsiteFormSubmission,
  WebsiteLiveChatSession,
  WebsiteSyncConfig,
} from '@/lib/cms/website-forms';

interface StudioPayload {
  offers: Array<Record<string, unknown>>;
  banners: Array<Record<string, unknown>>;
  rates: Array<Record<string, unknown>>;
  team: Array<Record<string, unknown>>;
  campaigns: Array<Record<string, unknown>>;
  publicPreview: Record<string, unknown>;
  canPublishDirect: boolean;
}

interface FormsSyncPayload {
  config: WebsiteSyncConfig;
  forms: WebsiteFormSubmission[];
  chats: WebsiteLiveChatSession[];
  websiteLeads: Array<Record<string, unknown>>;
  envStatus: {
    hmacConfigured: boolean;
    cmsRevalidateConfigured: boolean;
    websiteUrlEnv: string | null;
  };
}

const FORM_STATUSES: WebsiteFormStatus[] = ['New', 'Contacted', 'Qualified', 'Converted', 'Archived'];

export default function WebsiteStudioPage() {
  const { user, toast } = useOs();
  const canAccessStudio = user?.role === 'OWNER' || user?.role === 'IT_MARKETING' || user?.role === 'OFFICE_ADMIN';
  const [data, setData] = useState<StudioPayload | null>(null);
  const [syncData, setSyncData] = useState<FormsSyncPayload | null>(null);
  const [tab, setTab] = useState<'connect' | 'offers' | 'banners' | 'rates' | 'social' | 'team'>('connect');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Website sync settings
  const [siteUrlDraft, setSiteUrlDraft] = useState('https://betterwaymortgages.ae');
  const [autoSyncDraft, setAutoSyncDraft] = useState(true);
  const [intervalDraft, setIntervalDraft] = useState(300);
  const [chatReplyMap, setChatReplyMap] = useState<Record<string, string>>({});
  const [formFilter, setFormFilter] = useState<'ALL' | WebsiteFormStatus>('ALL');

  // Offer composer
  const [offId, setOffId] = useState('');
  const [offSlug, setOffSlug] = useState('dubai-priority-fixed');
  const [offTab, setOffTab] = useState('Priority Fixed');
  const [offBadge, setOffBadge] = useState('3.89% 3Y Fixed');
  const [offHeadline, setOffHeadline] = useState('Compare 24 UAE Banks with Written FOL Transparency');
  const [offSummary, setOffSummary] = useState('Zero broker fee advisory across conventional & Islamic lenders.');
  const [offHighlights, setOffHighlights] = useState(
    'Up to 80% Expat / 85% UAE National LTV\nFull 4% DLD & Trustee closing cost breakdown\n24-hour pre-approval document readiness',
  );
  const [offCtaHref, setOffCtaHref] = useState('/get-started?goal=new-mortgage');
  const [offCtaLabel, setOffCtaLabel] = useState('Check Eligibility');

  // Banner composer
  const [bnrBadge, setBnrBadge] = useState('LIVE CBUAE EIBOR UPDATE');
  const [bnrMessage, setBnrMessage] = useState(
    'Compare 24 licensed UAE mortgage lenders with zero broker fee · Al Nasr Plaza, Oud Metha Desk Open Mon–Sat.',
  );
  const [bnrCtaLabel, setBnrCtaLabel] = useState('Explore Hot Offers');
  const [bnrCtaHref, setBnrCtaHref] = useState('/hot-offers');

  // Rate composer
  const [rateBankKey, setRateBankKey] = useState('emirates-nbd');
  const [rateBankName, setRateBankName] = useState('Emirates NBD');
  const [rateProduct, setRateProduct] = useState('3-Year Fixed Residential');
  const [ratePct, setRatePct] = useState('3.89');
  const [rateRevert, setRateRevert] = useState('1.49');
  const [rateLtv, setRateLtv] = useState('80');
  const [rateIslamic, setRateIslamic] = useState(false);

  // Social campaign composer
  const [socTitle, setSocTitle] = useState('Dubai Golden Visa AED 2M Mortgage Reels');
  const [socPlatform, setSocPlatform] = useState('Instagram');
  const [socUtm, setSocUtm] = useState('ig_golden_visa_nov2026');
  const [socBudget, setSocBudget] = useState('4500');
  const [socCaption, setSocCaption] = useState(
    'Buying in Dubai? Compare 24 UAE banks upfront with Betterway Mortgages LLC before you sign Form F.',
  );

  const load = useCallback(async (opts?: { preserveDrafts?: boolean }) => {
    if (!canAccessStudio) return;
    const preserve = Boolean(opts?.preserveDrafts);
    const [studioRes, formsRes] = await Promise.all([
      fetch('/api/v1/website-studio', { cache: 'no-store' }),
      fetch('/api/v1/website-studio/forms-sync', { cache: 'no-store' }),
    ]);
    if (studioRes.ok) {
      const j = (await studioRes.json()) as StudioPayload;
      setData(j);
      if (!preserve) {
        const top = j.banners?.[0];
        if (top) {
          setBnrBadge(String(top.badge || 'LIVE UPDATE'));
          setBnrMessage(String(top.message || ''));
          setBnrCtaLabel(String(top.cta_label || 'Compare Rates'));
          setBnrCtaHref(String(top.cta_href || '/hot-offers'));
        }
      }
    }
    if (formsRes.ok) {
      const f = (await formsRes.json()) as FormsSyncPayload;
      setSyncData(f);
      if (!preserve) {
        setSiteUrlDraft(f.config.websiteUrl);
        setAutoSyncDraft(f.config.autoSyncEnabled);
        setIntervalDraft(f.config.syncIntervalSec);
      }
    }
  }, [canAccessStudio]);

  useEffect(() => {
    void load();
  }, [load]);

  // Regular background sync poller while Website Studio is open (never clobbers unsaved drafts)
  useEffect(() => {
    if (!canAccessStudio || !syncData?.config.autoSyncEnabled) return;
    const ms = Math.max(30_000, (syncData.config.syncIntervalSec || 300) * 1000);
    const id = setInterval(() => {
      void fetch('/api/v1/website-studio/forms-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      })
        .then(() => load({ preserveDrafts: true }))
        .catch(() => undefined);
    }, ms);
    return () => clearInterval(id);
  }, [canAccessStudio, syncData?.config.autoSyncEnabled, syncData?.config.syncIntervalSec, load]);

  function resetOfferDraft() {
    setOffId('');
    setOffSlug('dubai-priority-fixed');
    setOffTab('Priority Fixed');
    setOffBadge('3.89% 3Y Fixed');
    setOffHeadline('Compare 24 UAE Banks with Written FOL Transparency');
    setOffSummary('Zero broker fee advisory across conventional & Islamic lenders.');
    setOffHighlights(
      'Up to 80% Expat / 85% UAE National LTV\nFull 4% DLD & Trustee closing cost breakdown\n24-hour pre-approval document readiness',
    );
    setOffCtaHref('/get-started?goal=new-mortgage');
    setOffCtaLabel('Check Eligibility');
  }

  async function publish(payload: Record<string, unknown>, successMsg: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/website-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Publish failed');
      setNotice(
        `${successMsg}${
          j.revalidate?.triggered
            ? ' Live cache revalidated on betterwaymortgages.ae!'
            : ' Saved live in Public CMS feed (/api/v1/public/cms).'
        }`,
      );
      await load({ preserveDrafts: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function runSyncAction(payload: Record<string, unknown>, successMsg: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/website-studio/forms-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Sync failed');
      setNotice(successMsg);
      toast(successMsg);
      await load({ preserveDrafts: payload.action !== 'save_config' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      setError(msg);
      toast(msg, 'err');
    } finally {
      setBusy(false);
    }
  }

  function exportFormsCsv() {
    const rows = syncData?.forms ?? [];
    const header = [
      'Ref',
      'ReceivedAt',
      'FormId',
      'SourcePage',
      'Name',
      'Phone',
      'Email',
      'Residency',
      'Goal',
      'PropertyValueAED',
      'Community',
      'UTM',
      'Advisor',
      'Status',
    ];
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csv = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.referenceCode,
          r.receivedAt,
          r.formId,
          r.sourcePage,
          r.contactName,
          r.contactPhone,
          r.contactEmail,
          r.residency,
          r.goal,
          r.propertyPriceAed,
          r.community,
          r.attribution?.utm_campaign || r.attribution?.utm_source || '',
          r.assignedAdvisorName,
          r.status,
        ]
          .map(esc)
          .join(','),
      ),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dubaiToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
    a.download = `betterway-website-forms-${dubaiToday}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  const visibleForms = (syncData?.forms ?? []).filter((f) => formFilter === 'ALL' || f.status === formFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Live Two-Way Control · betterwaymortgages.ae · swkpropertiesuae/BETTERWAYMORTGAGES"
        title="Website &"
        accent="Forms / Leads Studio"
        subtitle="Connected directly to swkpropertiesuae/BETTERWAYMORTGAGES — regularly capture and permanently store website forms, leads & live chats while publishing Hot Offers, Banners & 24-Bank Rates."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://github.com/swkpropertiesuae/BETTERWAYMORTGAGES"
              target="_blank"
              rel="noreferrer noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3.5 py-2 text-xs font-bold hover:border-[var(--bw-primary-hover)] no-underline text-[var(--bw-ink)]"
            >
              <ExternalLink size={13} /> BETTERWAYMORTGAGES Repo
            </a>
            <a
              href="/api/v1/public/cms"
              target="_blank"
              rel="noreferrer noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3.5 py-2 text-xs font-bold hover:border-[var(--bw-primary-hover)] no-underline text-[var(--bw-ink)]"
            >
              <Globe size={13} /> Inspect Live CMS JSON
            </a>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runSyncAction({ action: 'sync', revalidateCms: true }, 'Synced with betterwaymortgages.ae and revalidated live CMS!')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--bw-primary-hover)] text-white px-3.5 py-2 text-xs font-bold hover:brightness-110 cursor-pointer"
            >
              <RefreshCw size={13} /> Sync Website Now
            </button>
          </div>
        }
      />

      <div className="rounded-2xl bg-[var(--bw-primary-hover)] text-white border border-[var(--bw-gold)]/35 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <ShieldCheck size={16} className="text-[var(--bw-primary-bright)] shrink-0" />
          <span>
            <strong className="text-[var(--bw-gold-bright)]">Two-Way Website Connector Active:</strong>{' '}
            <code>betterwaymortgages.ae</code> posts signed forms to <code>/api/v1/intake/leads</code> and live chats to{' '}
            <code>/api/v1/live-chat/messages</code>, stored permanently in Supabase + CRM with Zero-SWK public sanitization.
          </span>
        </div>
        <StatusPill
          label={`${syncData?.forms.length ?? 0} Forms · ${syncData?.chats.length ?? 0} Chats · ${data?.offers.length ?? 0} Offers`}
          tone="emerald"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--bw-danger-line)]/40 bg-[var(--bw-danger-tint)] p-3 text-xs font-semibold text-[var(--bw-danger)]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[var(--bw-primary-line)]/35 bg-[var(--bw-primary-tint)] dark:bg-[var(--bw-primary-tint)]/30 p-3 text-xs font-semibold text-[var(--bw-primary-ink)] dark:text-[var(--bw-primary-bright)] flex items-center gap-2">
          <CheckCircle2 size={14} /> {notice}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['connect', `Website Forms & Sync (${syncData?.forms.length ?? 0})`, Link2],
            ['offers', `Hot Offers (${data?.offers.length ?? 0})`, Flame],
            ['banners', `Live Banners (${data?.banners.length ?? 0})`, Megaphone],
            ['rates', `24-Bank Rates (${data?.rates.length ?? 0})`, Percent],
            ['social', `Social & UTM Campaigns (${data?.campaigns.length ?? 0})`, Share2],
            ['team', `Website Team Sync (${data?.team.length ?? 8})`, Users],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              tab === k ? 'bg-[var(--bw-primary-hover)] text-white border-[var(--bw-primary-hover)]' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
            }`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {tab === 'connect' && (
        <div className="space-y-5">
          {/* Connection & Regular Storage Control */}
          <div className="grid lg:grid-cols-3 gap-4">
            <div className="bw-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-sm font-extrabold flex items-center gap-2">
                  <Activity size={15} className="text-[var(--bw-primary)]" /> BETTERWAYMORTGAGES Link
                </h2>
                <StatusPill
                  label={syncData?.config.lastHealth?.reachable ? 'Connected' : 'Ready / Standby'}
                  tone={syncData?.config.lastHealth?.reachable ? 'emerald' : 'gold'}
                />
              </div>
              <div className="space-y-2 text-xs">
                <label className="block">
                  <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Connected Website URL</span>
                  <input
                    value={siteUrlDraft}
                    onChange={(e) => setSiteUrlDraft(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-mono-num"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] font-semibold text-[var(--bw-muted)]">Regular Sync Interval</span>
                    <select
                      value={intervalDraft}
                      onChange={(e) => setIntervalDraft(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-2 text-xs"
                    >
                      <option value={60}>Every 1 min</option>
                      <option value={300}>Every 5 mins</option>
                      <option value={900}>Every 15 mins</option>
                      <option value={1800}>Every 30 mins</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 pt-5 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={autoSyncDraft}
                      onChange={(e) => setAutoSyncDraft(e.target.checked)}
                    />
                    Auto-sync ON
                  </label>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runSyncAction(
                        {
                          action: 'save_config',
                          websiteUrl: siteUrlDraft,
                          autoSyncEnabled: autoSyncDraft,
                          syncIntervalSec: intervalDraft,
                        },
                        'Website sync schedule saved permanently.',
                      )
                    }
                    className="flex-1 rounded-xl bg-[var(--bw-primary-hover)] text-white py-2 px-3 text-xs font-bold cursor-pointer"
                  >
                    Save Schedule
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runSyncAction(
                        { action: 'ingest_manual_test' },
                        'Test website form captured and logged to CRM + Forms Archive!',
                      )
                    }
                    className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] px-3 py-2 text-xs font-bold cursor-pointer hover:border-[var(--bw-primary)]"
                  >
                    Test Form Capture
                  </button>
                </div>
              </div>
              {syncData?.config.lastSyncAt && (
                <div className="pt-2 border-t border-[var(--bw-line)] text-[11px] text-[var(--bw-muted)]">
                  Last synced: <b className="font-mono-num text-[var(--bw-ink)]">{new Date(syncData.config.lastSyncAt).toLocaleString()}</b>
                  {syncData.config.lastHealth?.latencyMs != null && ` · ${syncData.config.lastHealth.latencyMs}ms`}
                </div>
              )}
            </div>

            <div className="lg:col-span-2 bw-card p-5 space-y-3">
              <h2 className="m-0 text-sm font-extrabold">Endpoint Wiring · swkpropertiesuae/BETTERWAYMORTGAGES</h2>
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">1. Forms & Leads Intake</div>
                  <div className="font-mono-num font-bold text-[var(--bw-primary)]">POST /api/v1/intake/leads</div>
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    Receives Contact, Qualifier, Hot Offers, Calculator &amp; RERA Partner Hub forms with UTM attribution &amp; eventId deduplication.
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">2. Website Live Chat</div>
                  <div className="font-mono-num font-bold text-[var(--bw-primary)]">POST /api/v1/live-chat/messages</div>
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    Stores every website live-chat transcript permanently and auto-creates a CRM lead when a phone number is shared.
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--bw-muted)]">3. Two-Way Public CMS</div>
                  <div className="font-mono-num font-bold text-[var(--bw-primary)]">GET /api/v1/public/cms</div>
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    Pushes live offers, banners, 24-bank rates &amp; team sync to <code>/api/cms/live</code> &amp; <code>/api/cms/revalidate</code>.
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                <StatusPill
                  label={syncData?.envStatus.hmacConfigured ? 'HMAC Secret Provisioned' : 'HMAC Secret: Dev Mode'}
                  tone={syncData?.envStatus.hmacConfigured ? 'emerald' : 'gold'}
                />
                <StatusPill
                  label={`${syncData?.websiteLeads.length ?? 0} CRM Website Leads Logged`}
                  tone="navy"
                />
                <StatusPill
                  label={`${syncData?.forms.length ?? 0} Permanent Form Records`}
                  tone="emerald"
                />
              </div>
            </div>
          </div>

          {/* Stored Website Form Submissions Table */}
          <div className="bw-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="m-0 text-sm font-extrabold">Stored Website Forms &amp; Leads Archive ({visibleForms.length})</h3>
                <p className="m-0 text-[11px] text-[var(--bw-muted)]">
                  Every submission from betterwaymortgages.ae is stored permanently in the database and routed to CRM.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1">
                  {(['ALL', ...FORM_STATUSES] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setFormFilter(st)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer border ${
                        formFilter === st
                          ? 'bg-[var(--bw-primary)] text-white border-[var(--bw-primary)]'
                          : 'bg-[var(--bw-soft)] text-[var(--bw-muted)] border-[var(--bw-line)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={exportFormsCsv}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-1.5 text-xs font-bold cursor-pointer hover:border-[var(--bw-primary)]"
                >
                  <Download size={13} /> Export CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left text-[var(--bw-muted)] border-b border-[var(--bw-line)]">
                    <th className="py-2 pr-3">Ref &amp; Form</th>
                    <th className="py-2 pr-3">Contact</th>
                    <th className="py-2 pr-3">Goal &amp; Value</th>
                    <th className="py-2 pr-3">Page / UTM</th>
                    <th className="py-2 pr-3">Advisor</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleForms.map((f) => (
                    <tr key={f.id} className="border-b border-[var(--bw-line)]/60">
                      <td className="py-2.5 pr-3">
                        <div className="font-mono-num font-bold text-[var(--bw-primary)]">{f.referenceCode}</div>
                        <div className="text-[10.5px] text-[var(--bw-muted)]">
                          {f.formId} · {new Date(f.receivedAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-bold">{f.contactName}</div>
                        <div className="text-[11px] font-mono-num text-[var(--bw-muted)]">{f.contactPhone}</div>
                        {f.contactEmail && <div className="text-[10.5px] text-[var(--bw-muted)]">{f.contactEmail}</div>}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">{f.goal || f.topic || 'Mortgage Enquiry'}</div>
                        <div className="text-[11px] font-mono-num text-[var(--bw-muted)]">
                          {f.propertyPriceAed ? fmtAed(f.propertyPriceAed) : '—'}
                          {f.community ? ` · ${f.community}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono-num text-[11px]">{f.sourcePage}</div>
                        {(f.attribution?.utm_campaign || f.attribution?.utm_source) && (
                          <div className="text-[10.5px] text-[var(--bw-gold-deep)]">
                            UTM: {f.attribution.utm_source || ''} / {f.attribution.utm_campaign || ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-[11px] font-semibold">{f.assignedAdvisorName || 'Advisory Desk'}</td>
                      <td className="py-2.5">
                        <select
                          value={f.status}
                          onChange={(e) =>
                            void runSyncAction(
                              { action: 'update_status', id: f.id, status: e.target.value },
                              `Updated ${f.referenceCode} status to ${e.target.value}`,
                            )
                          }
                          className="rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] px-2 py-1 text-[11px] font-bold"
                        >
                          {FORM_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {visibleForms.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[var(--bw-muted)]">
                        No website form submissions yet. Click <b>Test Form Capture</b> above or submit a form on{' '}
                        <code>betterwaymortgages.ae</code> to verify live capture.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Website Live Chat Inbox */}
          <div className="bw-card p-5 space-y-3">
            <h3 className="m-0 text-sm font-extrabold flex items-center gap-2">
              <MessageCircle size={15} className="text-[var(--bw-primary)]" /> Website Live Chat Threads ({syncData?.chats.length ?? 0})
            </h3>
            <div className="grid md:grid-cols-2 gap-3">
              {(syncData?.chats ?? []).map((c) => (
                <div key={c.sessionId} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold">{c.visitorName}</span>
                      {c.visitorPhone && <span className="ms-2 font-mono-num text-[var(--bw-primary)]">{c.visitorPhone}</span>}
                    </div>
                    <StatusPill label={`${c.referenceCode} · ${c.status}`} tone={c.status === 'Replied' ? 'emerald' : 'gold'} />
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pe-1">
                    {c.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-lg px-2.5 py-1.5 text-[11.5px] ${
                          m.sender === 'advisor'
                            ? 'bg-[var(--bw-primary)] text-white ms-6'
                            : 'bg-[var(--bw-card)] border border-[var(--bw-line)] me-6'
                        }`}
                      >
                        {m.text}
                      </div>
                    ))}
                  </div>
                  <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = (chatReplyMap[c.sessionId] || '').trim();
                      if (!text) return;
                      setChatReplyMap((prev) => ({ ...prev, [c.sessionId]: '' }));
                      void runSyncAction({ action: 'reply_chat', sessionId: c.sessionId, message: text }, 'Reply logged to live chat thread.');
                    }}
                  >
                    <input
                      value={chatReplyMap[c.sessionId] || ''}
                      onChange={(e) => setChatReplyMap((prev) => ({ ...prev, [c.sessionId]: e.target.value }))}
                      placeholder="Log advisor response..."
                      className="flex-1 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--bw-primary)] text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <Send size={12} /> Reply
                    </button>
                  </form>
                </div>
              ))}
              {(syncData?.chats.length ?? 0) === 0 && (
                <div className="md:col-span-2 py-5 text-center text-xs text-[var(--bw-muted)]">
                  Live chats from <code>betterwaymortgages.ae</code> will stream here automatically via <code>/api/v1/live-chat/messages</code>.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'offers' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void publish(
                {
                  kind: 'offer',
                  offer: {
                    id: offId || undefined,
                    slug: offSlug,
                    tab_label: offTab,
                    badge: offBadge,
                    headline: offHeadline,
                    summary: offSummary,
                    highlights: offHighlights.split(/\r?\n/).filter(Boolean),
                    rate_badge: offBadge,
                    cta_href: offCtaHref,
                    cta_label: offCtaLabel,
                    published: true,
                    spotlight: true,
                  },
                },
                'Published Hot Offer live to betterwaymortgages.ae.',
              );
            }}
            className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold">Publish / Edit Live Hot Offer</h2>
              {offId && (
                <button
                  type="button"
                  onClick={resetOfferDraft}
                  className="rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--bw-ink)] cursor-pointer hover:border-[var(--bw-primary)]"
                >
                  + New Offer
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input value={offTab} onChange={(e) => setOffTab(e.target.value)} placeholder="Tab Label" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs" required />
              <input value={offBadge} onChange={(e) => setOffBadge(e.target.value)} placeholder="Badge / Rate" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs" required />
            </div>
            <input value={offSlug} onChange={(e) => setOffSlug(e.target.value)} placeholder="URL Slug" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-mono-num" required />
            <input value={offHeadline} onChange={(e) => setOffHeadline(e.target.value)} placeholder="Headline" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-semibold" required />
            <textarea rows={2} value={offSummary} onChange={(e) => setOffSummary(e.target.value)} placeholder="Summary" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent p-2.5 text-xs" required />
            <textarea rows={3} value={offHighlights} onChange={(e) => setOffHighlights(e.target.value)} placeholder="Bullet highlights (one per line)" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent p-2.5 text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <input value={offCtaLabel} onChange={(e) => setOffCtaLabel(e.target.value)} placeholder="CTA Label" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs" />
              <input value={offCtaHref} onChange={(e) => setOffCtaHref(e.target.value)} placeholder="/get-started" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-mono-num" />
            </div>
            <button disabled={busy} className="w-full rounded-xl bg-[var(--bw-primary-hover)] text-white py-2.5 text-xs font-bold cursor-pointer">
              {offId ? `Update Offer ${offId} Live` : 'Publish New Offer Live'}
            </button>
          </form>

          <div className="lg:col-span-2 grid sm:grid-cols-2 gap-3 content-start">
            {(data?.offers ?? []).map((o) => (
              <div key={String(o.id)} className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <StatusPill label={String(o.badge)} tone="gold" />
                  <button
                    type="button"
                    onClick={() => {
                      setOffId(String(o.id));
                      setOffSlug(String(o.slug));
                      setOffTab(String(o.tab_label));
                      setOffBadge(String(o.badge));
                      setOffHeadline(String(o.headline));
                      setOffSummary(String(o.summary));
                      setOffHighlights(Array.isArray(o.highlights) ? o.highlights.join('\n') : '');
                      setOffCtaHref(String(o.cta_href || '/get-started'));
                      setOffCtaLabel(String(o.cta_label || 'Check Eligibility'));
                    }}
                    className="text-[11px] font-bold text-[var(--bw-emerald)] hover:underline cursor-pointer"
                  >
                    Edit →
                  </button>
                </div>
                <div className="font-extrabold text-sm">{String(o.headline)}</div>
                <p className="text-[var(--bw-muted)]">{String(o.summary)}</p>
                <div className="font-mono-num text-[10.5px] text-[var(--bw-muted)] pt-1 border-t border-[var(--bw-line)]">
                  {String(o.id)} · {String(o.cta_href)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'banners' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void publish(
              {
                kind: 'banner',
                banner: {
                  id: 'BNR-TOP',
                  placement: 'top_bar',
                  badge: bnrBadge,
                  message: bnrMessage,
                  cta_label: bnrCtaLabel,
                  cta_href: bnrCtaHref,
                  active: true,
                },
              },
              'Updated live Top Announcement Banner on betterwaymortgages.ae.',
            );
          }}
          className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-4 max-w-2xl"
        >
          <h2 className="text-sm font-extrabold">Live Website Announcement Banner</h2>
          <div className="rounded-xl bg-[var(--bw-primary-hover)] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[var(--bw-gold)] text-[var(--bw-primary-hover)] font-extrabold text-[10px]">{bnrBadge}</span>
              <span>{bnrMessage}</span>
            </div>
            <span className="text-[var(--bw-gold-soft)] font-bold">{bnrCtaLabel} →</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <input value={bnrBadge} onChange={(e) => setBnrBadge(e.target.value)} placeholder="Badge" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2" required />
            <input value={bnrCtaLabel} onChange={(e) => setBnrCtaLabel(e.target.value)} placeholder="CTA Label" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2" required />
          </div>
          <input value={bnrMessage} onChange={(e) => setBnrMessage(e.target.value)} placeholder="Live announcement message..." className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs" required />
          <input value={bnrCtaHref} onChange={(e) => setBnrCtaHref(e.target.value)} placeholder="Target path (/hot-offers)" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-mono-num" required />
          <button disabled={busy} className="rounded-xl bg-[var(--bw-primary-hover)] text-white px-5 py-2.5 text-xs font-bold cursor-pointer">
            Publish Live Banner to betterwaymortgages.ae
          </button>
        </form>
      )}

      {tab === 'rates' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void publish(
                {
                  kind: 'rate',
                  rate: {
                    bank_key: rateBankKey,
                    bank_name: rateBankName,
                    product_name: rateProduct,
                    rate_pct: Number(ratePct),
                    revert_margin_pct: Number(rateRevert),
                    max_ltv_pct: Number(rateLtv),
                    islamic: rateIslamic,
                    featured: true,
                    published: true,
                  },
                },
                `Updated ${rateBankName} live rate (${ratePct}%) on website.`,
              );
            }}
            className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-3"
          >
            <h2 className="text-sm font-extrabold">Update Live UAE Bank Rate</h2>
            <input value={rateBankKey} onChange={(e) => setRateBankKey(e.target.value)} placeholder="Bank Slug (e.g. emirates-nbd)" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-mono-num" required />
            <input value={rateBankName} onChange={(e) => setRateBankName(e.target.value)} placeholder="Bank Name" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs" required />
            <input value={rateProduct} onChange={(e) => setRateProduct(e.target.value)} placeholder="Product Name" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs" required />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input type="number" step="0.01" value={ratePct} onChange={(e) => setRatePct(e.target.value)} placeholder="Rate %" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-2.5 py-2 text-xs font-mono-num" required />
              <input type="number" step="0.01" value={rateRevert} onChange={(e) => setRateRevert(e.target.value)} placeholder="Revert +" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-2.5 py-2 text-xs font-mono-num" />
              <input type="number" value={rateLtv} onChange={(e) => setRateLtv(e.target.value)} placeholder="Max LTV" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-2.5 py-2 text-xs font-mono-num" />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={rateIslamic} onChange={(e) => setRateIslamic(e.target.checked)} />
              Islamic Sharia-Compliant Product (Ijara / Murabaha)
            </label>
            <button disabled={busy} className="w-full rounded-xl bg-[var(--bw-primary-hover)] text-white py-2.5 text-xs font-bold cursor-pointer">
              Push Live Rate Update
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 overflow-x-auto">
            <h3 className="text-sm font-extrabold mb-3">Published Live Bank Rates ({data?.rates.length ?? 0})</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[var(--bw-muted)] border-b border-[var(--bw-line)]">
                  <th className="py-2 pr-3">Bank</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Rate %</th>
                  <th className="py-2 pr-3">Revert</th>
                  <th className="py-2">Max LTV</th>
                </tr>
              </thead>
              <tbody>
                {(data?.rates ?? []).map((r) => (
                  <tr key={String(r.id)} className="border-b border-[var(--bw-line)]/60">
                    <td className="py-2 pr-3 font-bold">{String(r.bank_name)}</td>
                    <td className="py-2 pr-3">{String(r.product_name)}</td>
                    <td className="py-2 pr-3 font-mono-num font-extrabold text-[var(--bw-emerald)]">{Number(r.rate_pct).toFixed(2)}%</td>
                    <td className="py-2 pr-3 font-mono-num">+{Number(r.revert_margin_pct).toFixed(2)}%</td>
                    <td className="py-2 font-mono-num">{Number(r.max_ltv_pct)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'social' && (
        <div className="grid lg:grid-cols-3 gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void publish(
                {
                  kind: 'campaign',
                  campaign: {
                    title: socTitle,
                    platform: socPlatform,
                    campaign_utm: socUtm,
                    budget_aed: Number(socBudget),
                    caption: socCaption,
                    target_url: `https://betterwaymortgages.ae/hot-offers?utm_source=${encodeURIComponent(socPlatform.toLowerCase())}&utm_campaign=${encodeURIComponent(socUtm)}`,
                  },
                },
                'Social campaign & tracked UTM link created.',
              );
            }}
            className="rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-3"
          >
            <h2 className="text-sm font-extrabold">Social Campaign &amp; UTM Link Builder</h2>
            <input value={socTitle} onChange={(e) => setSocTitle(e.target.value)} placeholder="Campaign Title" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs" required />
            <div className="grid grid-cols-2 gap-2">
              <select value={socPlatform} onChange={(e) => setSocPlatform(e.target.value)} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] px-3 py-2 text-xs">
                <option value="Instagram">Instagram</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="Meta Ads">Meta Ads</option>
                <option value="Google Ads">Google Ads</option>
                <option value="TikTok">TikTok</option>
                <option value="YouTube">YouTube</option>
                <option value="WhatsApp Broadcast">WhatsApp Broadcast</option>
              </select>
              <input type="number" value={socBudget} onChange={(e) => setSocBudget(e.target.value)} placeholder="Budget AED" className="rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs" />
            </div>
            <input value={socUtm} onChange={(e) => setSocUtm(e.target.value)} placeholder="UTM Campaign Tag" className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent px-3 py-2 text-xs font-mono-num" required />
            <textarea rows={3} value={socCaption} onChange={(e) => setSocCaption(e.target.value)} placeholder="Post caption / ad copy..." className="w-full rounded-xl border border-[var(--bw-line)] bg-transparent p-2.5 text-xs" />
            <button disabled={busy} className="w-full rounded-xl bg-[var(--bw-primary-hover)] text-[var(--bw-gold-bright)] py-2.5 text-xs font-bold cursor-pointer">
              Launch Tracked Social Campaign
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl bg-[var(--bw-card)] border border-[var(--bw-line)] p-5 space-y-3">
            <h3 className="text-sm font-extrabold">Active Social &amp; Paid Lead Campaigns ({data?.campaigns.length ?? 0})</h3>
            <div className="space-y-2.5">
              {(data?.campaigns ?? []).map((c) => (
                <div key={String(c.id)} className="rounded-xl border border-[var(--bw-line)] p-3.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold">{String(c.title)}</span>
                    <div className="flex items-center gap-1.5">
                      <StatusPill label={String(c.platform)} tone="navy" />
                      <StatusPill label={fmtAed(Number(c.budget_aed))} tone="gold" />
                    </div>
                  </div>
                  <div className="text-[11px] text-[var(--bw-muted)]">{String(c.caption)}</div>
                  <div className="font-mono-num text-[10.5px] text-[var(--bw-emerald)] break-all">{String(c.target_url)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'team' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(data?.team ?? []).map((t) => (
            <div key={String(t.id)} className="rounded-2xl overflow-hidden bg-[var(--bw-card)] border border-[var(--bw-line)]">
              <img src={String(t.portrait_url)} alt={String(t.name)} className="w-full h-48 object-cover object-top" />
              <div className="p-3.5 space-y-1 text-xs">
                <div className="font-extrabold">{String(t.name)}</div>
                <div className="text-[11px] font-semibold text-[var(--bw-emerald)]">{String(t.designation)}</div>
                <div className="text-[10.5px] text-[var(--bw-muted)]">{String(t.email)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
