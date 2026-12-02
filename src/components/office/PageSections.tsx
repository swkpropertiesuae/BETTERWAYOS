'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Edit3,
  Eye,
  EyeOff,
  FilePlus,
  FileSpreadsheet,
  FolderPlus,
  Layers,
  LayoutTemplate,
  Pin,
  PinOff,
  Plus,
  StickyNoteIcon,
  Table,
  Trash2,
  X,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import {
  NOTE_BG,
  NOTE_COLORS,
  newId,
  sectionKeyFromHeading,
  type AddedSection,
  type CustomBlock,
  type CustomBlockKind,
  type CustomSubPage,
  type PageLayout,
} from '@/lib/office/types';
import { CustomBlockRenderer, createStarterBlock } from './CustomSectionBlocks';
import { Area, Btn, Field, Modal, Pick, Text } from './ui';

/**
 * Ultimate UI Customizer applied consistently to EVERY OS page:
 * - Hide / show any built-in section on any page
 * - Add custom sections (Top, Bottom, or directly onto the Home 3-Sticky-Note Board!)
 * - Inside every added section: add unlimited nested Sub-Pages and Sub-Sections
 * - Inside every section / sub-page / sub-section: create Excel-sheet templates, custom Data Tables,
 *   KPI Dashboards, Reference Templates, and Movable Sticky Notes
 * - Saved permanently in DB across all devices for life until explicitly deleted (zero backend business logic).
 */
const SECTION_SEL = '[data-bw-section], .bw-card, .swk-tint-panel, .swk-tint-card, .bw-glossy-black, section';
export const TOGGLE_PAGE_EDIT = 'bw:toggle-page-edit';
export const STICKY_BOARD_UPDATED = 'bw:sticky-board-updated';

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
  const els = Array.from(root.querySelectorAll<HTMLElement>(SECTION_SEL)).filter(
    (el) => !el.closest('.fixed, [role="dialog"], [data-bw-page-added]'),
  );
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
  plain: 'bg-[var(--bw-card)]/92 backdrop-blur-md',
  green: 'bg-[var(--bw-primary-tint)]/90',
  gold: 'bg-[var(--bw-gold-tint)]/92',
  note: 'bg-[#fdf3c4] text-[#2b2414]',
};

type StarterPreset = 'blank' | CustomBlockKind;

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
  const [draftStarter, setDraftStarter] = useState<StarterPreset>('blank');
  const [activeSubPage, setActiveSubPage] = useState<Record<string, string>>({});
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load this page's lifelong DB layout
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

  // Find built-in sections and apply hiding whenever the page's DOM changes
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

  // Overlay positions in edit mode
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

  const persistNow = useCallback(
    async (next: PageLayout) => {
      setSavingState('saving');
      const r = await fetch('/api/v1/office/page-layouts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page, layout: next }),
      }).catch(() => null);
      if (!r?.ok) {
        setSavingState('idle');
        toast('Could not save page customisation to database', 'err');
      } else {
        setSavingState('saved');
        window.dispatchEvent(new Event(STICKY_BOARD_UPDATED));
        setTimeout(() => setSavingState('idle'), 1800);
      }
    },
    [page, toast],
  );

  const save = useCallback(
    (next: PageLayout, immediate = false) => {
      setLayout(next);
      cache.set(page, next);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (immediate) {
        void persistNow(next);
      } else {
        setSavingState('saving');
        saveTimerRef.current = setTimeout(() => void persistNow(next), 420);
      }
    },
    [page, persistNow],
  );

  const updateSection = (secId: string, updater: (s: AddedSection) => AddedSection, immediate = false) => {
    save({ ...layout, added: layout.added.map((s) => (s.id === secId ? updater(s) : s)) }, immediate);
  };

  const toggle = (key: string) =>
    save(
      { ...layout, hidden: layout.hidden.includes(key) ? layout.hidden.filter((k) => k !== key) : [...layout.hidden, key] },
      true,
    );

  const move = (id: string, dir: -1 | 1) => {
    const a = [...layout.added];
    const i = a.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    save({ ...layout, added: a }, true);
  };

  const added = (pos: 'top' | 'bottom') => layout.added.filter((a) => a.position === pos);

  const openNewSectionModal = (position: 'top' | 'bottom') => {
    setDraftStarter('blank');
    setDraft({
      id: newId('sec'),
      title: '',
      body: '',
      position,
      tone: 'plain',
      stickyColor: 'yellow',
      pages: [{ id: newId('pg'), title: 'Main Page', blocks: [], subSections: [] }],
      blocks: [],
    });
  };

  const renderSection = (a: AddedSection) => {
    const pages: CustomSubPage[] =
      a.pages && a.pages.length > 0
        ? a.pages
        : [{ id: `pg_default_${a.id}`, title: 'Main Page', blocks: a.blocks ?? [], subSections: [] }];
    const currentPageId = activeSubPage[a.id] && pages.some((p) => p.id === activeSubPage[a.id]) ? activeSubPage[a.id] : pages[0].id;
    const currentPage = pages.find((p) => p.id === currentPageId) ?? pages[0];
    const allowInlineEdit = canCustomise;

    const patchPages = (nextPages: CustomSubPage[], immediate = false) => {
      updateSection(a.id, (sec) => ({ ...sec, pages: nextPages, blocks: [] }), immediate);
    };

    const addSubPage = () => {
      const title = window.prompt('Name of the new sub-page / tab inside this section:', `Page ${pages.length + 1}`);
      if (!title?.trim()) return;
      const np: CustomSubPage = { id: newId('pg'), title: title.trim().slice(0, 120), blocks: [], subSections: [] };
      patchPages([...pages, np], true);
      setActiveSubPage((prev) => ({ ...prev, [a.id]: np.id }));
    };

    const renameSubPage = (pg: CustomSubPage) => {
      const title = window.prompt('Rename sub-page:', pg.title);
      if (!title?.trim()) return;
      patchPages(pages.map((p) => (p.id === pg.id ? { ...p, title: title.trim().slice(0, 120) } : p)), true);
    };

    const deleteSubPage = (pgId: string) => {
      if (pages.length <= 1) return toast('Keep at least one page inside a section (or remove the whole section).', 'info');
      if (!window.confirm('Delete this sub-page and all its tables/sheets permanently?')) return;
      const next = pages.filter((p) => p.id !== pgId);
      patchPages(next, true);
      setActiveSubPage((prev) => ({ ...prev, [a.id]: next[0].id }));
    };

    const addBlockToPage = (kind: CustomBlockKind, subSectionId?: string) => {
      const blk = createStarterBlock(kind);
      patchPages(
        pages.map((p) => {
          if (p.id !== currentPage.id) return p;
          if (subSectionId) {
            return {
              ...p,
              subSections: (p.subSections ?? []).map((ss) =>
                ss.id === subSectionId ? { ...ss, blocks: [...ss.blocks, blk] } : ss,
              ),
            };
          }
          return { ...p, blocks: [...p.blocks, blk] };
        }),
        true,
      );
      toast(`Added ${kind.replace('_', ' ')} — saved permanently to database`);
    };

    const addSubSectionToPage = () => {
      const title = window.prompt('Name of the new sub-section inside this page:', 'New Sub-Section');
      if (!title?.trim()) return;
      patchPages(
        pages.map((p) =>
          p.id === currentPage.id
            ? { ...p, subSections: [...(p.subSections ?? []), { id: newId('sub'), title: title.trim().slice(0, 120), blocks: [] }] }
            : p,
        ),
        true,
      );
    };

    const updateBlock = (nextBlock: CustomBlock, subSectionId?: string) => {
      patchPages(
        pages.map((p) => {
          if (p.id !== currentPage.id) return p;
          if (subSectionId) {
            return {
              ...p,
              subSections: (p.subSections ?? []).map((ss) =>
                ss.id === subSectionId
                  ? { ...ss, blocks: ss.blocks.map((b) => (b.id === nextBlock.id ? nextBlock : b)) }
                  : ss,
              ),
            };
          }
          return { ...p, blocks: p.blocks.map((b) => (b.id === nextBlock.id ? nextBlock : b)) };
        }),
      );
    };

    const deleteBlock = (blockId: string, subSectionId?: string) => {
      patchPages(
        pages.map((p) => {
          if (p.id !== currentPage.id) return p;
          if (subSectionId) {
            return {
              ...p,
              subSections: (p.subSections ?? []).map((ss) =>
                ss.id === subSectionId ? { ...ss, blocks: ss.blocks.filter((b) => b.id !== blockId) } : ss,
              ),
            };
          }
          return { ...p, blocks: p.blocks.filter((b) => b.id !== blockId) };
        }),
        true,
      );
    };

    const moveStickyBlockToBoard = (blk: CustomBlock, pinned: boolean, subSectionId?: string) => {
      const nextBlock: CustomBlock = {
        ...blk,
        stickyNote: {
          color: blk.stickyNote?.color ?? 'yellow',
          title: blk.stickyNote?.title ?? blk.title,
          body: blk.stickyNote?.body ?? '',
          checklist: blk.stickyNote?.checklist,
          pinnedToStickyBoard: pinned,
        },
      };
      patchPages(
        pages.map((p) => {
          if (p.id !== currentPage.id) return p;
          if (subSectionId) {
            return {
              ...p,
              subSections: (p.subSections ?? []).map((ss) =>
                ss.id === subSectionId
                  ? { ...ss, blocks: ss.blocks.map((b) => (b.id === blk.id ? nextBlock : b)) }
                  : ss,
              ),
            };
          }
          return { ...p, blocks: p.blocks.map((b) => (b.id === blk.id ? nextBlock : b)) };
        }),
        true,
      );
      toast(pinned ? 'Sticky note moved to Home 3-Sticky-Note Board!' : 'Sticky note removed from 3-Sticky-Note Board');
    };

    const togglePinWholeSectionToStickyBoard = () => {
      const nextPinned = !a.pinnedToStickyBoard;
      updateSection(a.id, (s) => ({ ...s, pinnedToStickyBoard: nextPinned, stickyColor: s.stickyColor ?? 'yellow' }), true);
      toast(nextPinned ? 'Moved to the 3-Sticky-Note Board on Home!' : 'Unpinned from the 3-Sticky-Note Board');
    };

    return (
      <div
        key={a.id}
        data-bw-page-added
        className={`relative mb-5 rounded-[var(--bw-card-radius)] border border-[var(--bw-line-strong)] p-4 sm:p-5 shadow-[var(--bw-shadow-raised)] space-y-4 ${TONE_CLS[a.tone]}`}
      >
        {/* Section Header */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--bw-primary-ink)]">
                <Layers size={10} /> Custom Section
              </span>
              {savingState === 'saving' && <span className="text-[10.5px] text-[var(--bw-muted)]">Saving to DB…</span>}
              {savingState === 'saved' && <span className="text-[10.5px] font-semibold text-[#119C78]">Saved across all devices</span>}
            </div>
            {a.title && <h3 className="m-0 mt-1 font-display text-[17px] font-bold tracking-[-0.02em]">{a.title}</h3>}
            {a.body && <p className="m-0 mt-1 whitespace-pre-wrap text-[13px] leading-relaxed opacity-90">{a.body}</p>}
          </div>

          {(editing || canCustomise) && (
            <div className="flex flex-wrap items-center gap-1 no-print">
              {a.tone === 'note' && (
                <Btn small onClick={togglePinWholeSectionToStickyBoard} title="Move to Home 3-Sticky-Note Board">
                  {a.pinnedToStickyBoard ? <PinOff size={12} /> : <Pin size={12} />}
                  <span className="hidden sm:inline">{a.pinnedToStickyBoard ? 'On 3-Sticky Board' : 'Move to 3-Sticky Board'}</span>
                </Btn>
              )}
              {editing && (
                <>
                  <Btn small onClick={() => move(a.id, -1)} title="Move up"><ArrowUp size={12} /></Btn>
                  <Btn small onClick={() => move(a.id, 1)} title="Move down"><ArrowDown size={12} /></Btn>
                  <Btn small onClick={() => setDraft(a)} title="Edit section settings"><Edit3 size={12} /></Btn>
                  <Btn
                    small
                    tone="danger"
                    title="Delete section permanently"
                    onClick={() =>
                      window.confirm(`Delete section "${a.title || 'Untitled'}" and all its sub-pages permanently?`) &&
                      save({ ...layout, added: layout.added.filter((x) => x.id !== a.id) }, true)
                    }
                  >
                    <Trash2 size={12} />
                  </Btn>
                </>
              )}
            </div>
          )}
        </div>

        {/* Nested Sub-Pages / Tabs Navigation inside this Added Section */}
        {(pages.length > 1 || allowInlineEdit) && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--bw-line)] pb-2.5 no-print">
            {pages.map((pg) => {
              const active = pg.id === currentPage.id;
              return (
                <div
                  key={pg.id}
                  className={`inline-flex items-center rounded-full border transition ${
                    active
                      ? 'bg-[var(--bw-primary)] text-white border-[var(--bw-primary)] shadow-xs'
                      : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line)] hover:border-[var(--bw-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSubPage((prev) => ({ ...prev, [a.id]: pg.id }))}
                    className="bg-transparent border-0 px-3 py-1 text-xs font-bold text-current cursor-pointer"
                  >
                    {pg.title}
                  </button>
                  {allowInlineEdit && active && (
                    <span className="flex items-center pe-1.5 gap-0.5">
                      <button
                        type="button"
                        onClick={() => renameSubPage(pg)}
                        title="Rename sub-page"
                        className="bg-transparent border-0 p-1 text-white/85 hover:text-white cursor-pointer"
                      >
                        <Edit3 size={10} />
                      </button>
                      {pages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteSubPage(pg.id)}
                          title="Delete sub-page"
                          className="bg-transparent border-0 p-1 text-white/85 hover:text-red-200 cursor-pointer"
                        >
                          <X size={10} />
                        </button>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
            {allowInlineEdit && (
              <button
                type="button"
                onClick={addSubPage}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--bw-primary)] bg-[var(--bw-primary-tint)]/60 hover:bg-[var(--bw-primary-tint)] px-3 py-1 text-[11px] font-bold text-[var(--bw-primary-ink)] cursor-pointer"
              >
                <FilePlus size={12} /> Add Sub-Page
              </button>
            )}
          </div>
        )}

        {/* Quick Block Creator Bar for the Owner (Excel Sheet, Data Table, Dashboard, Template, Sticky Note, Sub-Section) */}
        {allowInlineEdit && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-dashed border-[var(--bw-line-strong)] bg-[var(--bw-soft)]/70 p-2 text-[11px] no-print">
            <span className="px-2 font-bold text-[var(--bw-muted)]">Add inside &ldquo;{currentPage.title}&rdquo;:</span>
            <button
              type="button"
              onClick={() => addBlockToPage('spreadsheet')}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[#119C78] px-2.5 py-1 font-bold text-[var(--bw-ink)] cursor-pointer"
            >
              <FileSpreadsheet size={12} className="text-[#119C78]" /> Excel Sheet
            </button>
            <button
              type="button"
              onClick={() => addBlockToPage('table')}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[#119C78] px-2.5 py-1 font-bold text-[var(--bw-ink)] cursor-pointer"
            >
              <Table size={12} className="text-[#165a48]" /> Data Table
            </button>
            <button
              type="button"
              onClick={() => addBlockToPage('dashboard')}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[#D4AE52] px-2.5 py-1 font-bold text-[var(--bw-ink)] cursor-pointer"
            >
              <BarChart3 size={12} className="text-[#c69f42]" /> Dashboard
            </button>
            <button
              type="button"
              onClick={() => addBlockToPage('template')}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[#226b80] px-2.5 py-1 font-bold text-[var(--bw-ink)] cursor-pointer"
            >
              <LayoutTemplate size={12} className="text-[#226b80]" /> Template
            </button>
            <button
              type="button"
              onClick={() => addBlockToPage('sticky_note')}
              className="inline-flex items-center gap-1 rounded-full border border-[#D4AE52]/50 bg-[#fdf3c4] hover:brightness-95 px-2.5 py-1 font-bold text-[#2b2414] cursor-pointer"
            >
              <StickyNoteIcon size={12} /> Sticky Note
            </button>
            <button
              type="button"
              onClick={addSubSectionToPage}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[var(--bw-primary)] px-2.5 py-1 font-bold text-[var(--bw-primary-ink)] cursor-pointer"
            >
              <FolderPlus size={12} /> Sub-Section
            </button>
          </div>
        )}

        {/* Direct Blocks in Current Sub-Page */}
        {currentPage.blocks.length > 0 && (
          <div className="space-y-3">
            {currentPage.blocks.map((blk) => (
              <CustomBlockRenderer
                key={blk.id}
                block={blk}
                canEdit={allowInlineEdit}
                onChange={(nb) => updateBlock(nb)}
                onDelete={() => deleteBlock(blk.id)}
                onMoveStickyToBoard={(b, pinned) => moveStickyBlockToBoard(b, pinned)}
              />
            ))}
          </div>
        )}

        {/* Nested Sub-Sections inside Current Sub-Page */}
        {(currentPage.subSections ?? []).length > 0 && (
          <div className="space-y-3 pt-1">
            {(currentPage.subSections ?? []).map((ss) => (
              <div key={ss.id} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)]">{ss.title}</h4>
                  {allowInlineEdit && (
                    <div className="flex flex-wrap items-center gap-1 text-[10.5px] no-print">
                      {(
                        [
                          ['spreadsheet', 'Excel'],
                          ['table', 'Table'],
                          ['dashboard', 'Dashboard'],
                          ['template', 'Template'],
                          ['sticky_note', 'Sticky'],
                        ] as const
                      ).map(([kind, lbl]) => (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => addBlockToPage(kind, ss.id)}
                          className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] px-2 py-0.5 font-bold cursor-pointer hover:border-[var(--bw-primary)]"
                        >
                          + {lbl}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          window.confirm(`Delete sub-section "${ss.title}"?`) &&
                          patchPages(
                            pages.map((p) =>
                              p.id === currentPage.id
                                ? { ...p, subSections: (p.subSections ?? []).filter((x) => x.id !== ss.id) }
                                : p,
                            ),
                            true,
                          )
                        }
                        className="rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] p-1 text-[var(--bw-danger)] cursor-pointer"
                        title="Delete sub-section"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  )}
                </div>
                <div className="space-y-2.5">
                  {ss.blocks.map((blk) => (
                    <CustomBlockRenderer
                      key={blk.id}
                      block={blk}
                      canEdit={allowInlineEdit}
                      onChange={(nb) => updateBlock(nb, ss.id)}
                      onDelete={() => deleteBlock(blk.id, ss.id)}
                      onMoveStickyToBoard={(b, pinned) => moveStickyBlockToBoard(b, pinned, ss.id)}
                    />
                  ))}
                  {ss.blocks.length === 0 && (
                    <div className="text-xs text-[var(--bw-muted)] py-2">
                      Empty sub-section — add an Excel Sheet, Table, Dashboard, Template, or Sticky Note above.
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const addBar = (position: 'top' | 'bottom') =>
    editing ? (
      <div
        data-bw-page-added
        className="mb-4 flex flex-wrap items-center justify-center gap-2 rounded-[var(--bw-card-radius)] border-2 border-dashed border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)]/35 p-3 no-print"
      >
        <Btn small tone="primary" onClick={() => openNewSectionModal(position)}>
          <Plus size={13} /> Add custom section {position === 'top' ? 'at top' : 'at bottom'}
        </Btn>
        <span className="text-[11px] text-[var(--bw-muted)]">
          Includes nested sub-pages, Excel sheets, tables, dashboards, templates &amp; sticky notes
        </span>
      </div>
    ) : null;

  return (
    <>
      {addBar('top')}
      {added('top').map(renderSection)}
      <div ref={rootRef}>{children}</div>
      {added('bottom').map(renderSection)}
      {addBar('bottom')}

      {editing && (
        <>
          <div className="pointer-events-none fixed inset-0 z-[80] no-print" aria-hidden>
            {found.map((f) => {
              const r = rects[f.key];
              if (!r || r.width < 40 || r.height < 24 || r.bottom < 0 || r.top > window.innerHeight) return null;
              const off = layout.hidden.includes(f.key);
              return (
                <div
                  key={f.key}
                  className="absolute rounded-[12px] border-2 border-dashed"
                  style={{ left: r.left, top: r.top, width: r.width, height: r.height, borderColor: off ? 'var(--bw-danger)' : 'var(--bw-primary)' }}
                >
                  <button
                    type="button"
                    onClick={() => toggle(f.key)}
                    className="pointer-events-auto absolute end-1 top-1 inline-flex max-w-[260px] items-center gap-1 truncate rounded-full border-0 px-2.5 py-1 text-[11px] font-semibold text-white shadow cursor-pointer"
                    style={{ background: off ? 'var(--bw-danger)' : 'var(--bw-primary)' }}
                    title={off ? 'Hidden for everyone — click to show' : 'Click to hide for everyone'}
                  >
                    {off ? <EyeOff size={12} /> : <Eye size={12} />} {off ? 'Show' : 'Hide'} · {f.label}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="fixed bottom-5 left-1/2 z-[85] flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-full bg-[var(--bw-panel)] px-4 py-2 text-[12px] font-semibold text-white shadow-xl no-print">
            <span>
              Ultimate UI Customizer ({page}) · {layout.hidden.length} hidden · {layout.added.length} custom sections
            </span>
            <button
              type="button"
              onClick={() => openNewSectionModal('top')}
              className="inline-flex items-center gap-1 rounded-full border-0 bg-[#22E2AD] px-3 py-1 text-[#053B2E] font-bold cursor-pointer"
            >
              <Plus size={12} /> Add Section
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 rounded-full border-0 bg-white/15 px-3 py-1 text-white cursor-pointer"
            >
              <X size={13} /> Done
            </button>
          </div>
        </>
      )}

      {draft && (
        <Modal
          title={layout.added.some((a) => a.id === draft.id) ? 'Edit custom section' : 'Create custom section (Ultimate UI Customizer)'}
          onClose={() => setDraft(null)}
        >
          <div className="grid gap-3">
            <Field label="Section Title">
              <Text
                value={draft.title}
                onChange={(v) => setDraft({ ...draft, title: v })}
                maxLength={140}
                placeholder="e.g. Owner Reference Vault, Commission Tracker, Deal Sheet…"
              />
            </Field>
            <Field label="Intro / Notes (optional)">
              <Area
                value={draft.body}
                onChange={(v) => setDraft({ ...draft, body: v })}
                rows={3}
                placeholder="Instructions, overview, or sticky note text…"
              />
            </Field>

            {!layout.added.some((a) => a.id === draft.id) && (
              <Field label="Starter Content Inside Section">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {(
                    [
                      ['blank', 'Multi-Page Blank'],
                      ['spreadsheet', 'Excel Sheet'],
                      ['table', 'Data Table'],
                      ['dashboard', 'KPI Dashboard'],
                      ['template', 'Ref Template'],
                      ['sticky_note', 'Sticky Note'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setDraftStarter(k);
                        if (k === 'sticky_note') setDraft((d) => (d ? { ...d, tone: 'note' } : d));
                      }}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold cursor-pointer transition ${
                        draftStarter === k
                          ? 'bg-[var(--bw-primary)] text-white border-[var(--bw-primary)]'
                          : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </Field>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Placement">
                <Pick
                  value={draft.position}
                  onChange={(v) => setDraft({ ...draft, position: v, pinnedToStickyBoard: v === 'sticky-board' ? true : draft.pinnedToStickyBoard })}
                  options={['top', 'bottom', 'sticky-board'] as const}
                />
              </Field>
              <Field label="Style">
                <Pick
                  value={draft.tone}
                  onChange={(v) => setDraft({ ...draft, tone: v })}
                  options={['plain', 'green', 'gold', 'note'] as const}
                />
              </Field>
            </div>

            {(draft.tone === 'note' || draft.position === 'sticky-board' || draftStarter === 'sticky_note') && (
              <Field label="Sticky Note Colour (for 3-Sticky-Note Board)">
                <div className="flex items-center gap-2">
                  {NOTE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setDraft({ ...draft, stickyColor: c })}
                      className="size-7 rounded-full border-0 cursor-pointer"
                      style={{
                        background: NOTE_BG[c],
                        boxShadow: (draft.stickyColor ?? 'yellow') === c ? '0 0 0 2px #095E4A' : 'inset 0 0 0 1px rgba(0,0,0,0.15)',
                      }}
                    />
                  ))}
                </div>
              </Field>
            )}

            <p className="m-0 text-[11px] text-[var(--bw-muted)]">
              Saved permanently in database across all your devices until deleted. No backend business logic is applied to your custom sheets, tables, or dashboards.
            </p>

            <div className="flex justify-end gap-2">
              <Btn onClick={() => setDraft(null)}>Cancel</Btn>
              <Btn
                tone="primary"
                onClick={() => {
                  if (!draft.title.trim() && !draft.body.trim()) return toast('Add a title or content', 'err');
                  const exists = layout.added.some((a) => a.id === draft.id);
                  let finalDraft = { ...draft };
                  if (!exists && draftStarter !== 'blank') {
                    const starter = createStarterBlock(draftStarter, draft.title.trim() || undefined);
                    if (draftStarter === 'sticky_note' && draft.position === 'sticky-board' && starter.stickyNote) {
                      starter.stickyNote.pinnedToStickyBoard = true;
                      starter.stickyNote.color = draft.stickyColor ?? 'yellow';
                    }
                    finalDraft = {
                      ...finalDraft,
                      pages: [{ id: newId('pg'), title: 'Page 1', blocks: [starter], subSections: [] }],
                    };
                  }
                  save(
                    {
                      ...layout,
                      added: exists ? layout.added.map((a) => (a.id === finalDraft.id ? finalDraft : a)) : [...layout.added, finalDraft],
                    },
                    true,
                  );
                  setDraft(null);
                  toast(
                    finalDraft.position === 'sticky-board'
                      ? 'Sticky note added directly to the Home 3-Sticky-Note Board!'
                      : 'Custom section saved permanently to database!',
                  );
                }}
              >
                Save Section
              </Btn>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
