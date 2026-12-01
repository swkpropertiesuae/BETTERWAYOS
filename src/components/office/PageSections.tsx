'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowDown, ArrowUp, Edit3, Eye, EyeOff, Plus, Trash2, X } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { newId, sectionKeyFromHeading, type AddedSection, type PageLayout } from '@/lib/office/types';
import { Area, Btn, Field, Modal, Pick, Text } from './ui';

/**
 * Owner page editor for every OS page. Finds the page's sections (cards, panels, <section>) in the DOM,
 * hides the ones the Owner switched off, and renders the sections the Owner added above / below the page.
 * In edit mode (top bar "Edit page") each section gets a Hide / Show control and "Add section" bars appear.
 *
 * shortcut: built-in sections are matched by their heading text (numbers ignored); renaming a heading in code
 * brings a hidden section back. Give a section `data-bw-section="key"` for a fixed key if that matters.
 */
const SECTION_SEL = '[data-bw-section], .bw-card, .swk-tint-panel, .swk-tint-card, .bw-glossy-black, section';
export const TOGGLE_PAGE_EDIT = 'bw:toggle-page-edit';

const EMPTY: PageLayout = { hidden: [], added: [] };
const cache = new Map<string, PageLayout>();

interface Found {
  el: HTMLElement;
  key: string;
  label: string;
}

function scan(root: HTMLElement): Found[] {
  const seen = new Map<string, number>();
  const out: Found[] = [];
  const els = Array.from(root.querySelectorAll<HTMLElement>(SECTION_SEL)).filter((el) => !el.closest('.fixed, [role="dialog"], [data-bw-page-added]'));
  els.forEach((el, i) => {
    const fixed = el.dataset.bwSection;
    const heading = el.querySelector('h1, h2, h3, h4')?.textContent ?? '';
    const base = fixed ? `k:${fixed}` : heading.trim() ? `h:${sectionKeyFromHeading(heading)}` : `i:${el.tagName.toLowerCase()}:${i}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.push({ el, key: n > 1 ? `${base}~${n}` : base, label: fixed || heading.trim().slice(0, 60) || `Untitled section ${i + 1}` });
  });
  return out;
}

const TONE_CLS: Record<AddedSection['tone'], string> = {
  plain: 'bg-[var(--bw-card)]',
  green: 'bg-[var(--bw-primary-tint)]',
  gold: 'bg-[var(--bw-gold-tint)]',
  note: 'bg-[#fdf3c4] text-[#2b2414]',
};

export function PageSections({ children }: { children: React.ReactNode }) {
  const { canCustomise, toast } = useOs();
  const pathname = usePathname() || '/os';
  const tab = useSearchParams()?.get('tab');
  const page = tab ? `${pathname}?tab=${tab}` : pathname;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<PageLayout>(cache.get(page) ?? EMPTY);
  const [editing, setEditing] = useState(false);
  const [found, setFound] = useState<Found[]>([]);
  const [rects, setRects] = useState<Record<string, DOMRect>>({});
  const [draft, setDraft] = useState<AddedSection | null>(null);

  // load this page's layout
  useEffect(() => {
    let alive = true;
    setLayout(cache.get(page) ?? EMPTY);
    fetch(`/api/v1/office/page-layouts?page=${encodeURIComponent(page)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { layout?: PageLayout } | null) => {
        if (!alive || !d?.layout) return;
        cache.set(page, d.layout);
        setLayout(d.layout);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [page]);

  useEffect(() => {
    const t = () => canCustomise && setEditing((v) => !v);
    window.addEventListener(TOGGLE_PAGE_EDIT, t);
    return () => window.removeEventListener(TOGGLE_PAGE_EDIT, t);
  }, [canCustomise]);
  useEffect(() => setEditing(false), [page]);

  // find sections and apply hiding whenever the page's DOM changes
  const apply = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const list = scan(root);
    for (const f of list) {
      const off = layout.hidden.includes(f.key);
      if (off && !editing) {
        f.el.style.display = 'none';
        f.el.dataset.bwHiddenByOwner = '1';
      } else if (f.el.dataset.bwHiddenByOwner) {
        f.el.style.display = '';
        delete f.el.dataset.bwHiddenByOwner;
      }
      f.el.style.opacity = off && editing ? '0.4' : '';
    }
    setFound(list);
  }, [layout, editing]);

  useLayoutEffect(() => {
    apply();
    const root = rootRef.current;
    if (!root) return;
    let raf = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(apply);
    });
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [apply]);

  // overlay positions in edit mode
  useEffect(() => {
    if (!editing) return;
    const measure = () => setRects(Object.fromEntries(found.map((f) => [f.key, f.el.getBoundingClientRect()])));
    measure();
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    const iv = setInterval(measure, 800);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
      clearInterval(iv);
    };
  }, [editing, found]);

  const save = async (next: PageLayout) => {
    setLayout(next);
    cache.set(page, next);
    const r = await fetch('/api/v1/office/page-layouts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page, layout: next }),
    }).catch(() => null);
    if (!r?.ok) toast('Could not save the page layout', 'err');
  };

  const toggle = (key: string) =>
    void save({ ...layout, hidden: layout.hidden.includes(key) ? layout.hidden.filter((k) => k !== key) : [...layout.hidden, key] });

  const move = (id: string, dir: -1 | 1) => {
    const a = [...layout.added];
    const i = a.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    void save({ ...layout, added: a });
  };

  const added = (pos: 'top' | 'bottom') => layout.added.filter((a) => a.position === pos);

  const renderAdded = (list: AddedSection[]) =>
    list.map((a) => (
      <div key={a.id} data-bw-page-added className={`relative mb-4 rounded-[var(--bw-card-radius)] border border-[var(--bw-line)] p-5 shadow-[var(--bw-shadow-raised)] ${TONE_CLS[a.tone]}`}>
        {a.title && <h3 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">{a.title}</h3>}
        {a.body && <p className="m-0 mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed">{a.body}</p>}
        {editing && (
          <div className="absolute end-3 top-3 flex gap-1">
            <Btn small onClick={() => move(a.id, -1)} title="Move up"><ArrowUp size={12} /></Btn>
            <Btn small onClick={() => move(a.id, 1)} title="Move down"><ArrowDown size={12} /></Btn>
            <Btn small onClick={() => setDraft(a)} title="Edit"><Edit3 size={12} /></Btn>
            <Btn small tone="danger" title="Remove" onClick={() => window.confirm(`Remove “${a.title || 'this section'}”?`) && void save({ ...layout, added: layout.added.filter((x) => x.id !== a.id) })}>
              <Trash2 size={12} />
            </Btn>
          </div>
        )}
      </div>
    ));

  const addBar = (position: 'top' | 'bottom') =>
    editing ? (
      <div data-bw-page-added className="mb-4 flex justify-center rounded-[var(--bw-card-radius)] border-2 border-dashed border-[var(--bw-primary-line)] p-2 no-print">
        <Btn small onClick={() => setDraft({ id: newId('sec'), title: '', body: '', position, tone: 'plain' })}>
          <Plus size={13} /> Add section {position === 'top' ? 'at the top' : 'at the bottom'}
        </Btn>
      </div>
    ) : null;

  return (
    <>
      {addBar('top')}
      {renderAdded(added('top'))}
      <div ref={rootRef}>{children}</div>
      {renderAdded(added('bottom'))}
      {addBar('bottom')}

      {editing && (
        <>
          <div className="pointer-events-none fixed inset-0 z-[80] no-print" aria-hidden>
            {found.map((f) => {
              const r = rects[f.key];
              if (!r || r.width < 40 || r.height < 24 || r.bottom < 0 || r.top > window.innerHeight) return null;
              const off = layout.hidden.includes(f.key);
              return (
                <div key={f.key} className="absolute rounded-[12px] border-2 border-dashed" style={{ left: r.left, top: r.top, width: r.width, height: r.height, borderColor: off ? 'var(--bw-danger)' : 'var(--bw-primary)' }}>
                  <button
                    type="button"
                    onClick={() => toggle(f.key)}
                    className="pointer-events-auto absolute end-1 top-1 inline-flex max-w-[260px] items-center gap-1 truncate rounded-full border-0 px-2.5 py-1 text-[11px] font-semibold text-white shadow"
                    style={{ background: off ? 'var(--bw-danger)' : 'var(--bw-primary)' }}
                    title={off ? 'Hidden for everyone — click to show' : 'Click to hide for everyone'}
                  >
                    {off ? <EyeOff size={12} /> : <Eye size={12} />} {off ? 'Show' : 'Hide'} · {f.label}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="fixed bottom-5 left-1/2 z-[85] flex -translate-x-1/2 items-center gap-2 rounded-full bg-[var(--bw-panel)] px-4 py-2 text-[12.5px] font-semibold text-white shadow-lg no-print">
            Editing this page for everyone · {layout.hidden.length} hidden · {layout.added.length} added
            <button type="button" onClick={() => setEditing(false)} className="ms-2 inline-flex items-center gap-1 rounded-full border-0 bg-white/15 px-3 py-1 text-white">
              <X size={13} /> Done
            </button>
          </div>
        </>
      )}

      {draft && (
        <Modal title={layout.added.some((a) => a.id === draft.id) ? 'Edit section' : 'Add a section'} onClose={() => setDraft(null)}>
          <div className="grid gap-3">
            <Field label="Title"><Text value={draft.title} onChange={(v) => setDraft({ ...draft, title: v })} maxLength={120} /></Field>
            <Field label="Content"><Area value={draft.body} onChange={(v) => setDraft({ ...draft, body: v })} rows={6} placeholder="Instructions, targets, links, checklists…" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Position"><Pick value={draft.position} onChange={(v) => setDraft({ ...draft, position: v })} options={['top', 'bottom'] as const} /></Field>
              <Field label="Style"><Pick value={draft.tone} onChange={(v) => setDraft({ ...draft, tone: v })} options={['plain', 'green', 'gold', 'note'] as const} /></Field>
            </div>
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setDraft(null)}>Cancel</Btn>
              <Btn
                tone="primary"
                onClick={() => {
                  if (!draft.title.trim() && !draft.body.trim()) return toast('Add a title or content', 'err');
                  const exists = layout.added.some((a) => a.id === draft.id);
                  void save({ ...layout, added: exists ? layout.added.map((a) => (a.id === draft.id ? draft : a)) : [...layout.added, draft] });
                  setDraft(null);
                }}
              >
                Save section
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
