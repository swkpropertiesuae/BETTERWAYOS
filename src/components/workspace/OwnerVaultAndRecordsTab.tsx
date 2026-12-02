'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, Database, FileLock2, Landmark, MapPin, ShieldCheck, Users } from '@/components/ui/icons';
import { StatusPill } from '@/components/os/UiKit';
import { DEVELOPER_APL_PROJECTS, UAE_BANKS } from '@/lib/domain/banks';

export function OwnerVaultTab() {
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/v1/vault/documents', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { documents: [] }))
      .then((d) => setDocs(d.documents ?? []))
      .catch(() => setDocs([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5 text-[var(--bw-ink)]">
      <section className="bw-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold flex items-center gap-2">
              <FileLock2 size={16} className="text-[var(--bw-primary)]" /> Owner &amp; Client Document Vault
            </h2>
            <p className="text-xs text-[var(--bw-muted)] mt-0.5">
              Centralized passport, Emirates ID, salary certificate, trade licence, bank statement &amp; FOL vault.
            </p>
          </div>
          <Link href="/os/vault" className="bw-btn bw-btn-primary text-xs min-h-[34px] no-underline">
            Upload / Manage Full Vault
          </Link>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-[var(--bw-muted)]">Loading vault documents…</div>
        ) : docs.length === 0 ? (
          <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-6 text-center text-xs text-[var(--bw-muted)]">
            No documents uploaded yet. Upload client KYC packs, Title Deeds, or Oqood certificates in the Full Vault.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-[var(--bw-muted)]">
                  <th className="py-2 px-3 text-start font-bold">Document</th>
                  <th className="py-2 px-3 text-start font-bold">Category</th>
                  <th className="py-2 px-3 text-start font-bold">Status</th>
                  <th className="py-2 px-3 text-start font-bold">Expiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--bw-line)]">
                {docs.slice(0, 25).map((d) => (
                  <tr key={d.id} className="hover:bg-[var(--bw-hover)]">
                    <td className="py-2.5 px-3 font-bold">{d.doc_name || d.title || 'Untitled Document'}</td>
                    <td className="py-2.5 px-3 text-[var(--bw-muted)]">{d.doc_category || 'General'}</td>
                    <td className="py-2.5 px-3">
                      <StatusPill
                        label={d.status || 'Uploaded'}
                        tone={d.status === 'Verified' ? 'emerald' : d.status === 'Missing' ? 'red' : 'gold'}
                      />
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-[var(--bw-muted)]">{d.expiry_date || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function OwnerCompanyRecordsTab() {
  const registries = [
    { label: 'Partner Banks (24 UAE Lenders)', desc: 'DSA payout rates, fixed tiers & bank policies', href: '/os/master-log/banks', icon: Landmark },
    { label: 'Master Developers & APL', desc: 'RERA developer numbers, escrow banks & NOC portals', href: '/os/master-log/developers', icon: Building2 },
    { label: 'UAE Communities & Areas', desc: 'Dubai, Abu Dhabi, Sharjah & RAK communities', href: '/os/master-log/communities', icon: MapPin },
    { label: 'Office Branches & Geofence', desc: 'Al Nasr Plaza Oud Metha Wi-Fi & check-in zones', href: '/os/master-log/office_branches', icon: ShieldCheck },
    { label: 'Departments & Roles', desc: 'Advisory, Operations, HR, Accounts & Access Control', href: '/os/master-log/departments', icon: Users },
    { label: 'All Company Master Registries', desc: 'Full Master Log requiring Owner approval', href: '/os/master-log', icon: Database },
  ];

  return (
    <div className="space-y-5 text-[var(--bw-ink)]">
      <section className="bw-card p-5 space-y-4">
        <div>
          <h2 className="text-sm font-extrabold flex items-center gap-2">
            <Database size={16} className="text-[var(--bw-primary)]" /> Company Core Records, Partner Banks &amp; Developer APL
          </h2>
          <p className="text-xs text-[var(--bw-muted)] mt-0.5">
            All foundational lists of Betterway Mortgages LLC in one place. Every modification requires Owner sign-off.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {registries.map((r) => (
            <Link
              key={r.href}
              href={r.href}
              className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] hover:border-[var(--bw-primary)] p-4 flex items-start gap-3 no-underline transition"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]">
                <r.icon size={16} />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--bw-ink)]">{r.label}</div>
                <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">{r.desc}</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid lg:grid-cols-2 gap-5">
        <section className="bw-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold">Approved Project List (APL Highlights)</h3>
            <StatusPill label={`${DEVELOPER_APL_PROJECTS.length} Flagship Projects`} tone="emerald" />
          </div>
          <div className="divide-y divide-[var(--bw-line)] text-xs">
            {DEVELOPER_APL_PROJECTS.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{p.project}</div>
                  <div className="text-[11px] text-[var(--bw-muted)]">
                    {p.developer} · {p.emirate} · {p.stage}
                  </div>
                </div>
                <div className="text-end font-mono-num">
                  <div className="font-bold text-[var(--bw-primary)]">Max {p.maxLtv}% LTV</div>
                  <div className="text-[10.5px] text-[var(--bw-muted)]">{p.approvedBanks.length} banks</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bw-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold">24-Bank UAE Lender Panel</h3>
            <StatusPill label={`${UAE_BANKS.length} Active Banks`} tone="gold" />
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--bw-line)] text-xs">
            {UAE_BANKS.map((b) => (
              <div key={b.id} className="py-2 flex items-center justify-between gap-2">
                <div className="font-semibold">
                  {b.name} <span className="text-[10.5px] font-normal text-[var(--bw-muted)]">({b.type})</span>
                </div>
                <div className="font-mono-num text-[11.5px]">
                  <span className="font-bold text-[var(--bw-primary)]">{b.indicativeFixed3Y}%</span> · DSA {b.dsaRatePct}%
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
