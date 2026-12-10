'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, HandCoins, Handshake, RefreshCw } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, PageHeader, StatusPill } from '@/components/os/UiKit';
import type { PartnerPublic, PayoutStatus } from '@/lib/partners/store';

const STATUS_TONE: Record<PartnerPublic['status'], 'gold' | 'emerald' | 'red' | 'slate'> = {
  pending: 'gold',
  approved: 'emerald',
  rejected: 'red',
  suspended: 'slate',
};

const FILTERS: Array<PartnerPublic['status'] | 'all'> = ['pending', 'approved', 'suspended', 'rejected', 'all'];

/** Partner agents who apply on betterwaymortgages.ae/partners/register: approve them and record their payouts. */
export default function PartnersPage() {
  const { toast } = useOs();
  const [partners, setPartners] = useState<PartnerPublic[]>([]);
  const [canPay, setCanPay] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('pending');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [payDraft, setPayDraft] = useState<Record<string, { caseRefId: string; amountAed: string }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/v1/partners', { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setPartners(d.partners ?? []);
        setCanPay(Boolean(d.canManagePayouts));
      } else {
        toast(d.error || 'Could not load partners', 'err');
      }
    } catch {
      toast('Network error while loading partners', 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => (filter === 'all' ? partners : partners.filter((p) => p.status === filter)), [partners, filter]);
  const pendingCount = partners.filter((p) => p.status === 'pending').length;

  const replace = (p: PartnerPublic) => setPartners((list) => list.map((x) => (x.id === p.id ? p : x)));

  const decide = async (id: string, action: 'approve' | 'reject' | 'suspend' | 'reactivate') => {
    let note: string | undefined;
    if (action === 'reject' || action === 'suspend') {
      const prompted = window.prompt('Reason (kept on file):');
      if (prompted === null) return;
      note = prompted.trim() || undefined;
    }
    setBusy(id);
    try {
      const r = await fetch(`/api/v1/partners/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, note }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        replace(d.partner);
        toast(action === 'approve' ? 'Partner approved. They can sign in now.' : 'Partner updated.', 'ok');
      } else {
        toast(d.error || 'Update failed', 'err');
      }
    } catch {
      toast('Network error while updating partner', 'err');
    } finally {
      setBusy(null);
    }
  };

  const payout = async (id: string, body: { payoutId?: string; caseRefId?: string; amountAed?: number; status?: PayoutStatus }) => {
    setBusy(id);
    try {
      const r = await fetch(`/api/v1/partners/${encodeURIComponent(id)}/payouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        replace(d.partner);
        setPayDraft((m) => ({ ...m, [id]: { caseRefId: '', amountAed: '' } }));
        toast('Payout saved.', 'ok');
      } else {
        toast(d.error || 'Payout failed', 'err');
      }
    } catch {
      toast('Network error while saving payout', 'err');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Website & partners"
        title="Partner agents"
        accent={pendingCount ? `${pendingCount} waiting` : undefined}
        subtitle="Agents apply on betterwaymortgages.ae/partners/register. Approve them here; once approved they sign in to see their referred clients' stage and their payouts. They never see documents, income, banks or rates."
        actions={
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--bw-line)] px-3 py-2 text-[12px] font-bold">
            <RefreshCw size={14} /> Refresh
          </button>
        }
      />

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter partners">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-full border px-3 py-1.5 text-[12px] font-bold capitalize ${filter === f ? 'border-[var(--bw-primary)] bg-[var(--bw-primary)] text-white' : 'border-[var(--bw-line)] text-[var(--bw-ink)]'}`}
          >
            {f} {f !== 'all' && `(${partners.filter((p) => p.status === f).length})`}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-[13px] text-[var(--bw-muted)]">Loading partners…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--bw-line)] p-8 text-center text-[13px] text-[var(--bw-muted)]">
          <Handshake size={22} className="mx-auto mb-2" /> No {filter === 'all' ? '' : filter} partners.
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {shown.map((p) => {
            const draft = payDraft[p.id] ?? { caseRefId: '', amountAed: '' };
            const owed = p.payouts.filter((x) => x.status !== 'paid').reduce((s, x) => s + x.amountAed, 0);
            return (
              <article key={p.id} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-extrabold text-[var(--bw-ink)]">{p.agencyName}</h3>
                    <p className="text-[12px] text-[var(--bw-muted)]">
                      {p.contactName} · {p.email} · {p.phone}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[var(--bw-muted)]">
                      RERA BRN {p.reraBrn}
                      {p.reraOrn ? ` · ORN ${p.reraOrn}` : ''} · Code <strong>{p.code}</strong> · Applied {new Date(p.createdAt).toLocaleDateString('en-GB')}
                    </p>
                    {p.decisionNote && <p className="mt-1 text-[11.5px] italic text-[var(--bw-muted)]">Note: {p.decisionNote}</p>}
                  </div>
                  <StatusPill label={p.status.toUpperCase()} tone={STATUS_TONE[p.status]} />
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {p.status === 'pending' && (
                    <>
                      <button type="button" disabled={busy === p.id} onClick={() => void decide(p.id, 'approve')} className="inline-flex items-center gap-1 rounded-xl bg-[var(--bw-primary)] px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-50">
                        <CheckCircle2 size={14} /> Approve
                      </button>
                      <button type="button" disabled={busy === p.id} onClick={() => void decide(p.id, 'reject')} className="rounded-xl border border-[var(--bw-line)] px-3 py-1.5 text-[12px] font-bold disabled:opacity-50">
                        Reject
                      </button>
                    </>
                  )}
                  {p.status === 'approved' && (
                    <button type="button" disabled={busy === p.id} onClick={() => void decide(p.id, 'suspend')} className="rounded-xl border border-[var(--bw-line)] px-3 py-1.5 text-[12px] font-bold disabled:opacity-50">
                      Suspend
                    </button>
                  )}
                  {(p.status === 'suspended' || p.status === 'rejected') && (
                    <button type="button" disabled={busy === p.id} onClick={() => void decide(p.id, 'reactivate')} className="rounded-xl border border-[var(--bw-line)] px-3 py-1.5 text-[12px] font-bold disabled:opacity-50">
                      Approve now
                    </button>
                  )}
                </div>

                {p.status === 'approved' && (
                  <div className="mt-4 border-t border-[var(--bw-line)] pt-3">
                    <div className="flex items-center justify-between">
                      <h4 className="inline-flex items-center gap-1.5 text-[12.5px] font-extrabold text-[var(--bw-ink)]">
                        <HandCoins size={14} /> Payouts
                      </h4>
                      <span className="text-[11.5px] text-[var(--bw-muted)]">Unpaid {fmtAed(owed)}</span>
                    </div>
                    {p.payouts.length === 0 ? (
                      <p className="mt-1 text-[12px] text-[var(--bw-muted)]">No payouts yet.</p>
                    ) : (
                      <ul className="mt-2 divide-y divide-[var(--bw-line)] text-[12px]">
                        {p.payouts.map((x) => (
                          <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                            <span>
                              {x.caseRefId} · {x.clientFirstName} · <strong>{fmtAed(x.amountAed)}</strong>
                            </span>
                            <span className="flex items-center gap-1.5">
                              <StatusPill label={x.status.toUpperCase()} tone={x.status === 'paid' ? 'emerald' : x.status === 'approved' ? 'blue' : 'gold'} />
                              {canPay && x.status !== 'paid' && (
                                <button
                                  type="button"
                                  disabled={busy === p.id}
                                  onClick={() => void payout(p.id, { payoutId: x.id, status: x.status === 'pending' ? 'approved' : 'paid' })}
                                  className="rounded-lg border border-[var(--bw-line)] px-2 py-0.5 font-bold disabled:opacity-50"
                                >
                                  Mark {x.status === 'pending' ? 'approved' : 'paid'}
                                </button>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {canPay && (
                      <form
                        className="mt-2 flex flex-wrap gap-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void payout(p.id, { caseRefId: draft.caseRefId, amountAed: Number(draft.amountAed) });
                        }}
                      >
                        <input
                          aria-label="Case reference"
                          placeholder="Case ref (BW-LGN-…)"
                          value={draft.caseRefId}
                          onChange={(e) => setPayDraft((m) => ({ ...m, [p.id]: { ...draft, caseRefId: e.target.value } }))}
                          className="min-w-0 flex-1 rounded-lg border border-[var(--bw-line)] bg-transparent px-2 py-1 text-[12px]"
                        />
                        <input
                          aria-label="Amount in AED"
                          placeholder="AED"
                          inputMode="decimal"
                          value={draft.amountAed}
                          onChange={(e) => setPayDraft((m) => ({ ...m, [p.id]: { ...draft, amountAed: e.target.value } }))}
                          className="w-24 rounded-lg border border-[var(--bw-line)] bg-transparent px-2 py-1 text-[12px]"
                        />
                        <button type="submit" disabled={busy === p.id || !draft.caseRefId || !draft.amountAed} className="rounded-lg bg-[var(--bw-primary)] px-3 py-1 text-[12px] font-bold text-white disabled:opacity-50">
                          Add payout
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
