'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Edit3,
  Layers,
  Plus,
  ShieldCheck,
  Trash2,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { PageHeader, StatusPill } from '@/components/os/UiKit';
import { TOGGLE_PAGE_EDIT } from '@/components/office/PageSections';
import type { CustomModuleDef, CustomModulesStore } from '@/lib/office/types';

/**
 * Dynamic full workspace page for any Owner-created Custom Module inside "All sections" (/os/custom/<slug>).
 * Powered by PageSections (Ultimate UI Customizer) — supports nested sub-pages, sub-sections, Excel sheets,
 * custom tables, KPI dashboards, SOP templates, cloud file storage & free-dragged sticky notes.
 * Saved permanently in DB & Storage across all devices with ZERO backend business logic or forced backup hooks.
 */
export default function CustomModulePage() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug ?? '');
  const router = useRouter();
  const { canCustomise, toast } = useOs();
  const [mod, setMod] = useState<CustomModuleDef | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/v1/office/custom-modules', { cache: 'no-store' });
      if (r.ok) {
        const d = (await r.json()) as { store?: CustomModulesStore };
        const found = (d.store?.modules ?? []).find((m) => m.slug === slug) ?? null;
        setMod(found);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function renameModule() {
    if (!mod) return;
    const nextLabel = window.prompt('Rename this custom module:', mod.label);
    if (!nextLabel?.trim()) return;
    const nextBlurb = window.prompt('Update module description:', mod.blurb) ?? mod.blurb;
    const r = await fetch('/api/v1/office/custom-modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_module',
        key: mod.key,
        label: nextLabel.trim(),
        blurb: nextBlurb.trim(),
        tone: mod.tone,
        iconName: mod.iconName,
        ownerOnly: mod.ownerOnly,
      }),
    });
    if (r.ok) {
      toast('Module updated across all devices');
      await load();
    }
  }

  async function deleteModule() {
    if (!mod) return;
    if (!window.confirm(`Delete custom module "${mod.label}" permanently?`)) return;
    const r = await fetch('/api/v1/office/custom-modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_module', key: mod.key }),
    });
    if (r.ok) {
      toast(`Deleted "${mod.label}"`);
      router.push('/os');
    }
  }

  if (loading) {
    return <div className="bw-card p-8 text-center text-xs text-[var(--bw-muted)]">Loading custom module…</div>;
  }

  if (!mod) {
    return (
      <div className="bw-card mx-auto max-w-lg p-8 text-center space-y-4">
        <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]">
          <Layers size={22} />
        </div>
        <h1 className="m-0 font-display text-lg font-bold">Custom Module Not Found</h1>
        <p className="m-0 text-xs text-[var(--bw-muted)]">
          The module <code>{slug}</code> may have been deleted or renamed.
        </p>
        <Link href="/os" className="bw-btn bw-btn-primary inline-flex no-underline">
          <ArrowLeft size={14} /> Back to All Sections
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Owner Custom Workspace · Saved Lifelong in Database & Cloud Storage · All Devices"
        title={mod.label}
        subtitle={mod.blurb}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill label={mod.ownerOnly ? 'Owner Private' : 'Company Visible'} tone={mod.ownerOnly ? 'gold' : 'emerald'} />
            {canCustomise && (
              <>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event(TOGGLE_PAGE_EDIT))}
                  className="bw-btn bw-btn-primary"
                >
                  <Plus size={14} /> Add Sections, Sub-Pages, Excel &amp; Files
                </button>
                <button type="button" onClick={() => void renameModule()} className="bw-btn bw-btn-outline">
                  <Edit3 size={13} /> Rename
                </button>
                <button
                  type="button"
                  onClick={() => void deleteModule()}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-danger-line)] bg-[var(--bw-danger-tint)] px-3 py-2 text-xs font-bold text-[var(--bw-danger)] cursor-pointer"
                >
                  <Trash2 size={13} /> Delete
                </button>
              </>
            )}
          </div>
        }
      />

      <div data-bw-section="custom-module-guide" className="bw-card p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--bw-primary-tint)] text-[var(--bw-primary)]">
            <ShieldCheck size={18} />
          </span>
          <div className="space-y-0.5">
            <div className="font-bold text-sm text-[var(--bw-ink)]">Pure Owner Reference &amp; Storage Space</div>
            <p className="m-0 text-[var(--bw-muted)] leading-relaxed">
              Click <b>Edit page</b> (or the button above) to build unlimited nested <b>Sub-Pages</b>, <b>Sub-Sections</b>,{' '}
              <b>Excel Sheets</b>, <b>Data Tables</b>, <b>KPI Dashboards</b>, <b>Templates</b>, <b>Cloud File Storage</b>, and{' '}
              <b>Drag-and-Paste Sticky Notes</b>. No backend business logic or forced backup hooks are applied — everything stays saved permanently in the database across every device until you delete it.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
