'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  GripVertical,
  Layers,
  LayoutTemplate,
  Move,
  Paperclip,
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
  type ElementVisualOverride,
  type FreeStickyNote,
  type PageLayout,
  type SectionVisualOverride,
  type StickyFontStyle,
} from '@/lib/office/types';
import { CustomBlockRenderer, createStarterBlock } from './CustomSectionBlocks';
import { Area, Btn, Field, Modal, Pick, Text } from './ui';

/**
 * God-Level Ultimate Edit UI Customizer applied consistently to EVERY OS page:
 * - Click ANY element (heading, label, badge, button text, table header, KPI tile, card, paragraph) to edit its text & visual style live
 * - Rename, style (colors/radius/shadow/21st.dev accent), hide or show ANY built-in section on any page
 * - Add custom sections with nested Sub-Pages, Excel Sheets, Tables, KPI Dashboards, Templates, Cloud Files & Sticky Notes
 * - Paste & richly edit Draggable Free Sticky Notes ANYWHERE (including checklist items, tags, colors, fonts & width inside the sticky)
 */
const SECTION_SEL = '[data-bw-section], .bw-card, .swk-tint-panel, .swk-tint-card, .bw-glossy-black, section';
export const TOGGLE_PAGE_EDIT = 'bw:toggle-page-edit';
export const PAGE_EDIT_STATE_EVENT = 'bw:page-edit-state';

const EMPTY: PageLayout = {
  hidden: [],
  added: [],
  renamed: {},
  freeStickies: [],
  textOverrides: {},
  elementStyles: {},
  sectionStyles: {},
};
const cache = new Map<string, PageLayout>();

const STICKY_FONT_CSS: Record<StickyFontStyle, string> = {
  normal: 'var(--font-sans)',
  serif: "Georgia, 'Cambria', serif",
  mono: "var(--font-mono)",
  handwritten: "'Comic Sans MS', 'Bradley Hand', 'Segoe Print', cursive",
};

function computeElementKey(el: HTMLElement, root: HTMLElement): string {
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  while (cur && cur !== root && parts.length < 7) {
    const parent: HTMLElement | null = cur.parentElement;
    if (!parent) break;
    const tag = cur.tagName.toLowerCase();
    const sameTagSiblings = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
    const idx = sameTagSiblings.indexOf(cur);
    parts.unshift(`${tag}${sameTagSiblings.length > 1 ? `[${idx}]` : ''}`);
    cur = parent;
  }
  return parts.join('>').slice(0, 150) || 'root';
}

function findElementByKey(root: HTMLElement, key: string): HTMLElement | null {
  const segs = key.split('>').filter(Boolean);
  let cur: HTMLElement = root;
  for (const seg of segs) {
    const m = /^([a-z0-9]+)(?:\[(\d+)\])?$/i.exec(seg);
    if (!m) return null;
    const tag = m[1].toUpperCase();
    const idx = m[2] ? Number(m[2]) : 0;
    const matches = Array.from(cur.children).filter((c) => c.tagName === tag) as HTMLElement[];
    if (!matches[idx]) return null;
    cur = matches[idx];
  }
  return cur === root ? null : cur;
}

const SHADOW_CSS: Record<'none' | 'sm' | 'md' | 'lg', string> = {
  none: 'none',
  sm: '0 2px 8px -4px rgba(7,14,26,0.16)',
  md: '0 12px 26px -14px rgba(7,14,26,0.28)',
  lg: '0 24px 50px -20px rgba(7,14,26,0.40)',
};

interface Found {
  el: HTMLElement;
  key: string;
  label: string;
}

function scan(root: HTMLElement): Found[] {
  const seen = new Map<string, number>();
  const out: Found[] = [];
  const els = Array.from(root.querySelectorAll<HTMLElement>(SECTION_SEL)).filter(
    (el) => !el.closest('.fixed, [role="dialog"], [data-bw-page-added], [data-bw-free-sticky]'),
  );
  els.forEach((el, i) => {
    const fixed = el.dataset.bwSection;
    const hEl = el.querySelector<HTMLElement>('h1, h2, h3, h4');
    const origText = hEl?.dataset.bwOrigHeading ?? hEl?.textContent ?? '';
    const base = fixed ? `k:${fixed}` : origText.trim() ? `h:${sectionKeyFromHeading(origText)}` : `i:${el.tagName.toLowerCase()}:${i}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.push({
      el,
      key: n > 1 ? `${base}~${n}` : base,
      label: fixed || origText.trim().slice(0, 60) || `Untitled section ${i + 1}`,
    });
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [layout, setLayout] = useState<PageLayout>(cache.get(page) ?? EMPTY);
  const [editing, setEditing] = useState(false);
  const [inspectMode, setInspectMode] = useState<'elements' | 'sections'>('elements');
  const [found, setFound] = useState<Found[]>([]);
  const [rects, setRects] = useState<Record<string, DOMRect>>({});
  const [draft, setDraft] = useState<AddedSection | null>(null);
  const [draftStarter, setDraftStarter] = useState<StarterPreset>('blank');
  const [activeSubPage, setActiveSubPage] = useState<Record<string, string>>({});
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [dragSecId, setDragSecId] = useState<string | null>(null);
  const [draggingSticky, setDraggingSticky] = useState<{
    id: string;
    startX: number;
    startY: number;
    origXPct: number;
    origYPx: number;
  } | null>(null);
  const [selectedEl, setSelectedEl] = useState<{
    key: string;
    tag: string;
    origText: string;
    draft: ElementVisualOverride;
  } | null>(null);
  const [stylingSection, setStylingSection] = useState<{
    found: Found;
    heading: string;
    style: SectionVisualOverride;
  } | null>(null);
  const [stickyDraftItem, setStickyDraftItem] = useState<Record<string, string>>({});
  const [stickyDraftTag, setStickyDraftTag] = useState<Record<string, string>>({});
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load this page's lifelong DB layout
  useEffect(() => {
    let alive = true;
    setLayout(cache.get(page) ?? EMPTY);
    fetch(`/api/v1/office/page-layouts?page=${encodeURIComponent(page)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { layout?: PageLayout } | null) => {
        if (!alive || !d?.layout) return;
        const normalized: PageLayout = {
          hidden: d.layout.hidden ?? [],
          added: d.layout.added ?? [],
          renamed: d.layout.renamed ?? {},
          freeStickies: d.layout.freeStickies ?? [],
          textOverrides: d.layout.textOverrides ?? {},
          elementStyles: d.layout.elementStyles ?? {},
          sectionStyles: d.layout.sectionStyles ?? {},
        };
        cache.set(page, normalized);
        setLayout(normalized);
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
  useEffect(() => {
    setEditing(false);
    setSelectedEl(null);
    setStylingSection(null);
  }, [page]);

  // Broadcast Edit UI state globally so Sticky Boards and inline widgets automatically enter live edit mode!
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.bwPageEditing = editing ? '1' : '0';
    }
    window.dispatchEvent(new CustomEvent(PAGE_EDIT_STATE_EVENT, { detail: { editing } }));
    return () => {
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.bwPageEditing = '0';
      }
    };
  }, [editing]);

  // Apply section hiding, renamed headings, section visual styles, and per-element text/style overrides
  const apply = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const list = scan(root);
    const renamedMap = layout.renamed ?? {};
    const secStyles = layout.sectionStyles ?? {};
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

      // Apply Owner/Admin custom heading rename if configured (never clobber dynamic React child spans unless overridden)
      const hEl = f.el.querySelector<HTMLElement>('h1, h2, h3, h4');
      if (hEl) {
        const customTitle = renamedMap[f.key]?.title;
        if (customTitle) {
          if (!hEl.dataset.bwOrigHeading) hEl.dataset.bwOrigHeading = hEl.textContent ?? '';
          if (hEl.textContent !== customTitle) hEl.textContent = customTitle;
          hEl.dataset.bwCustomTitleApplied = '1';
        } else if (hEl.dataset.bwCustomTitleApplied === '1') {
          if (hEl.dataset.bwOrigHeading) hEl.textContent = hEl.dataset.bwOrigHeading;
          delete hEl.dataset.bwCustomTitleApplied;
        }
      }

      // Apply per-section visual styling (colors, radius, shadow, 21st.dev accent)
      const st = secStyles[f.key];
      if (st) {
        f.el.dataset.bwSecStyled = '1';
        if (st.bgColor) f.el.style.backgroundColor = st.bgColor;
        if (st.textColor) f.el.style.color = st.textColor;
        if (st.borderColor) f.el.style.borderColor = st.borderColor;
        if (st.radiusPx != null) f.el.style.borderRadius = `${st.radiusPx}px`;
        if (st.shadow) f.el.style.boxShadow = SHADOW_CSS[st.shadow];
        if (st.accentStyle === 'gold-top') f.el.style.borderTop = '3px solid #d7b158';
        else if (st.accentStyle === 'emerald-left') f.el.style.borderLeft = '4px solid #0e6954';
        else if (st.accentStyle === '21st-beam') f.el.style.boxShadow = '0 0 0 1.5px #d7b158, 0 18px 34px -18px rgba(14,105,84,0.35)';
        else if (st.accentStyle === '21st-glass') f.el.style.backdropFilter = 'blur(16px)';
      } else if (f.el.dataset.bwSecStyled) {
        f.el.style.backgroundColor = '';
        f.el.style.color = '';
        f.el.style.borderColor = '';
        f.el.style.borderRadius = '';
        f.el.style.boxShadow = '';
        f.el.style.borderTop = '';
        f.el.style.borderLeft = '';
        f.el.style.backdropFilter = '';
        delete f.el.dataset.bwSecStyled;
      }
    }

    // Apply per-element text & visual overrides anywhere inside the page
    const elStyles = layout.elementStyles ?? {};
    const textMap = layout.textOverrides ?? {};
    const allKeys = new Set([...Object.keys(elStyles), ...Object.keys(textMap)]);
    for (const k of allKeys) {
      const target = findElementByKey(root, k);
      if (!target) continue;
      const ov = elStyles[k] ?? {};
      const nextText = ov.text ?? textMap[k];
      if (typeof nextText === 'string') {
        if (!target.dataset.bwOrigText) target.dataset.bwOrigText = target.textContent ?? '';
        if (target.childElementCount === 0 && target.textContent !== nextText) {
          target.textContent = nextText;
        }
      }
      target.dataset.bwElStyled = '1';
      if (ov.color) target.style.color = ov.color;
      if (ov.bgColor) target.style.backgroundColor = ov.bgColor;
      if (ov.borderColor) {
        target.style.borderColor = ov.borderColor;
        if (!target.style.borderWidth) target.style.borderWidth = '1px';
        if (!target.style.borderStyle) target.style.borderStyle = 'solid';
      }
      if (ov.fontSizePx) target.style.fontSize = `${ov.fontSizePx}px`;
      if (ov.fontWeight) target.style.fontWeight = ov.fontWeight;
      if (ov.fontStyle) target.style.fontStyle = ov.fontStyle;
      if (ov.textTransform) target.style.textTransform = ov.textTransform;
      if (ov.borderRadiusPx != null) target.style.borderRadius = `${ov.borderRadiusPx}px`;
      if (ov.paddingPx != null) target.style.padding = `${ov.paddingPx}px`;
      if (ov.shadow) target.style.boxShadow = SHADOW_CSS[ov.shadow];
      if (ov.hidden && !editing) target.style.display = 'none';
      else if (ov.hidden && editing) {
        target.style.display = '';
        target.style.opacity = '0.35';
      }
    }

    setFound(list);
  }, [layout, editing]);

  // Direct click-to-edit ANY element inside rootRef when Edit UI + Inspect Elements mode is active
  useEffect(() => {
    const root = rootRef.current;
    if (!editing || !canCustomise || inspectMode !== 'elements' || !root) return;
    let hovered: HTMLElement | null = null;
    const isInteractiveStickyOrControl = (el: HTMLElement) =>
      Boolean(
        el.closest(
          '[data-bw-sticky-inline-editor], [data-bw-free-sticky], [data-bw-page-added], [role="dialog"], input, textarea, select',
        ),
      );
    const onOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !root.contains(target) || isInteractiveStickyOrControl(target)) return;
      if (hovered && hovered !== target) delete hovered.dataset.bwEditableHover;
      hovered = target;
      hovered.dataset.bwEditableHover = '1';
    };
    const onOut = () => {
      if (hovered) {
        delete hovered.dataset.bwEditableHover;
        hovered = null;
      }
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !root.contains(target) || isInteractiveStickyOrControl(target)) return;
      // Let sticky note edit/action buttons work natively even in Edit UI mode!
      if (target.closest('[data-bw-sticky-action]')) return;
      e.preventDefault();
      e.stopPropagation();
      const key = computeElementKey(target, root);
      const origText = target.dataset.bwOrigText ?? (target.childElementCount === 0 ? target.textContent ?? '' : '');
      const existing = layout.elementStyles?.[key] ?? {};
      setSelectedEl({
        key,
        tag: target.tagName.toLowerCase(),
        origText,
        draft: {
          ...existing,
          text: existing.text ?? layout.textOverrides?.[key] ?? origText,
        },
      });
    };
    root.addEventListener('mouseover', onOver, true);
    root.addEventListener('mouseleave', onOut, true);
    root.addEventListener('click', onClick, true);
    return () => {
      onOut();
      root.removeEventListener('mouseover', onOver, true);
      root.removeEventListener('mouseleave', onOut, true);
      root.removeEventListener('click', onClick, true);
    };
  }, [editing, canCustomise, inspectMode, layout]);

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
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page, layout: next }),
      }).catch(() => null);
      if (!r?.ok) {
        setSavingState('idle');
        const errBody = r ? ((await r.json().catch(() => ({}))) as { error?: string }) : {};
        toast(errBody.error || `Could not save page customisation (${r?.status ?? 'network'})`, 'err');
      } else {
        setSavingState('saved');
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

  // Smooth pointer drag for free-positioned sticky notes anywhere on the page
  useEffect(() => {
    if (!draggingSticky) return;
    const onMove = (e: PointerEvent) => {
      const box = containerRef.current?.getBoundingClientRect();
      if (!box || box.width < 100) return;
      const dxPct = ((e.clientX - draggingSticky.startX) / box.width) * 100;
      const dyPx = e.clientY - draggingSticky.startY;
      const nextXPct = Math.min(82, Math.max(0, Math.round(draggingSticky.origXPct + dxPct)));
      const nextYPx = Math.min(6000, Math.max(0, Math.round(draggingSticky.origYPx + dyPx)));
      setLayout((prev) => ({
        ...prev,
        freeStickies: (prev.freeStickies ?? []).map((s) =>
          s.id === draggingSticky.id ? { ...s, xPct: nextXPct, yPx: nextYPx } : s,
        ),
      }));
    };
    const onUp = () => {
      setDraggingSticky(null);
      setLayout((latest) => {
        cache.set(page, latest);
        void persistNow(latest);
        return latest;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingSticky, page, persistNow]);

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

  const dropSectionOn = (targetId: string) => {
    if (!dragSecId || dragSecId === targetId) return;
    const list = [...layout.added];
    const from = list.findIndex((x) => x.id === dragSecId);
    const to = list.findIndex((x) => x.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    setDragSecId(null);
    save({ ...layout, added: list }, true);
  };

  const pasteFreeStickyAnywhere = () => {
    const now = new Date().toISOString();
    const count = (layout.freeStickies ?? []).length;
    const fresh: FreeStickyNote = {
      id: newId('fstk'),
      title: 'Pasted Sticky Note',
      body: 'Drag the handle to move me anywhere on this page — saved permanently in DB across all devices!',
      color: NOTE_COLORS[count % NOTE_COLORS.length],
      xPct: Math.min(70, 8 + (count % 3) * 26),
      yPx: 30 + Math.floor(count / 3) * 180,
      createdAt: now,
      updatedAt: now,
    };
    save({ ...layout, freeStickies: [...(layout.freeStickies ?? []), fresh] }, true);
    toast('Sticky note pasted! Drag its handle to place it anywhere on the page.');
  };

  const sendFreeStickyToHomeBoard = async (s: FreeStickyNote) => {
    const r = await fetch('/api/v1/office/sticky-board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upsert',
        item: {
          id: `pin_free_${s.id}`,
          sourcePage: page,
          title: s.title || 'Sticky Note',
          body: s.body,
          color: s.color,
          customBgHex: s.customBgHex,
          customTextHex: s.customTextHex,
          fontStyle: s.fontStyle,
          fontSizePx: s.fontSizePx,
          tags: s.tags,
          checklist: s.checklist,
        },
      }),
    }).catch(() => null);
    if (r?.ok) {
      toast('Sticky note moved to the Home 3-Sticky-Note Board!');
    } else {
      toast('Could not move sticky note', 'err');
    }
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
      if (!window.confirm('Delete this sub-page and all its tables/sheets/files permanently?')) return;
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
        draggable={editing && canCustomise}
        onDragStart={() => setDragSecId(a.id)}
        onDragOver={(e) => {
          if (editing && canCustomise) e.preventDefault();
        }}
        onDrop={() => editing && canCustomise && dropSectionOn(a.id)}
        className={`relative mb-5 rounded-[var(--bw-card-radius)] border border-[var(--bw-line-strong)] p-4 sm:p-5 shadow-[var(--bw-shadow-raised)] space-y-4 ${TONE_CLS[a.tone]}`}
      >
        {/* Section Header */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {editing && canCustomise && (
                <span className="cursor-grab text-[var(--bw-muted)]" title="Drag to reorder custom sections">
                  <GripVertical size={14} />
                </span>
              )}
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

        {/* Quick Block Creator Bar for the Owner */}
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
              onClick={() => addBlockToPage('files')}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[#119C78] px-2.5 py-1 font-bold text-[var(--bw-ink)] cursor-pointer"
            >
              <Paperclip size={12} className="text-[#119C78]" /> Cloud Files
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
                          ['files', 'Files'],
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
                      Empty sub-section — add an Excel Sheet, Table, Dashboard, Template, Cloud Files, or Sticky Note above.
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
        <Btn small onClick={pasteFreeStickyAnywhere}>
          <StickyNoteIcon size={13} /> Paste Draggable Sticky Anywhere
        </Btn>
      </div>
    ) : null;

  return (
    <div ref={containerRef} className="relative">
      {addBar('top')}
      {added('top').map(renderSection)}
      <div ref={rootRef}>{children}</div>
      {added('bottom').map(renderSection)}
      {addBar('bottom')}

      {/* Free-Dragged Sticky Notes Pasted Anywhere on This Page — Every Field & Inside Checklist Editable */}
      {(layout.freeStickies ?? []).map((fs) => {
        const updateSticky = (patch: Partial<FreeStickyNote>, immediate = false) =>
          save(
            {
              ...layout,
              freeStickies: (layout.freeStickies ?? []).map((x) =>
                x.id === fs.id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x,
              ),
            },
            immediate,
          );
        const bg = fs.customBgHex || NOTE_BG[fs.color] || NOTE_BG.yellow;
        const fg = fs.customTextHex || '#2b2414';
        const fontFam = STICKY_FONT_CSS[fs.fontStyle ?? 'normal'];
        const checklist = fs.checklist ?? [];
        const tags = fs.tags ?? [];

        return (
          <article
            key={fs.id}
            data-bw-free-sticky
            data-bw-sticky-card
            className="absolute z-[45] max-w-[90vw] rounded-[18px] p-3.5 shadow-[0_14px_30px_-14px_rgba(0,0,0,0.35)] border border-black/15 space-y-2"
            style={{
              left: `${fs.xPct}%`,
              top: `${fs.yPx}px`,
              width: `${fs.widthPx ?? 280}px`,
              background: bg,
              color: fg,
              fontFamily: fontFam,
              fontSize: `${fs.fontSizePx ?? 12}px`,
              transform: fs.rotationDeg ? `rotate(${fs.rotationDeg}deg)` : undefined,
            }}
          >
            <span
              aria-hidden
              data-bw-sticky-tape
              className="absolute -top-2 left-1/2 h-3.5 w-12 -translate-x-1/2 rounded-sm bg-white/65 shadow-xs"
            />
            <div className="flex items-center justify-between gap-1">
              {canCustomise ? (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setDraggingSticky({
                      id: fs.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origXPct: fs.xPct,
                      origYPx: fs.yPx,
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-white/70 hover:bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#2b2414] cursor-grab active:cursor-grabbing border-0"
                  title="Drag to move anywhere on this page"
                >
                  <Move size={11} /> Drag
                </button>
              ) : (
                <span className="rounded-full bg-black/10 px-2 py-0.5 text-[9.5px] font-bold uppercase">Sticky</span>
              )}
              {canCustomise && (
                <div className="flex items-center gap-1 flex-wrap justify-end">
                  {NOTE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateSticky({ color: c, customBgHex: undefined }, true)}
                      className="size-3.5 rounded-full border-0 cursor-pointer"
                      style={{
                        background: NOTE_BG[c],
                        boxShadow: !fs.customBgHex && fs.color === c ? '0 0 0 1.5px #070e1a' : 'inset 0 0 0 1px rgba(0,0,0,0.2)',
                      }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={bg.startsWith('#') ? bg : '#fdf3c4'}
                    onChange={(e) => updateSticky({ customBgHex: e.target.value }, true)}
                    title="Custom sticky background color"
                    className="size-4 rounded border border-black/20 bg-transparent cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => void sendFreeStickyToHomeBoard(fs)}
                    title="Pin to Home 3-Sticky-Note Board"
                    className="grid size-6 place-items-center rounded-full border-0 bg-white/70 hover:bg-white text-[#0e6954] cursor-pointer"
                  >
                    <Pin size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.confirm('Delete this pasted sticky note permanently?') &&
                      save({ ...layout, freeStickies: (layout.freeStickies ?? []).filter((x) => x.id !== fs.id) }, true)
                    }
                    title="Delete sticky note"
                    className="grid size-6 place-items-center rounded-full border-0 bg-white/70 hover:bg-white text-red-700 cursor-pointer"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              )}
            </div>

            {canCustomise && editing && (
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-white/55 p-1 text-[10px] text-[#0b1320]">
                <select
                  value={fs.fontStyle ?? 'normal'}
                  onChange={(e) => updateSticky({ fontStyle: e.target.value as StickyFontStyle }, true)}
                  aria-label="Sticky font style"
                  className="h-6 rounded bg-white border border-black/15 px-1 text-[10px] font-semibold"
                >
                  <option value="normal">Sans</option>
                  <option value="serif">Serif</option>
                  <option value="mono">Mono</option>
                  <option value="handwritten">Handwritten</option>
                </select>
                <select
                  value={fs.widthPx ?? 280}
                  onChange={(e) => updateSticky({ widthPx: Number(e.target.value) }, true)}
                  aria-label="Sticky width"
                  className="h-6 rounded bg-white border border-black/15 px-1 text-[10px] font-semibold"
                >
                  <option value={240}>240px</option>
                  <option value={280}>280px</option>
                  <option value={360}>360px</option>
                  <option value={440}>440px</option>
                </select>
                <select
                  value={fs.fontSizePx ?? 12}
                  onChange={(e) => updateSticky({ fontSizePx: Number(e.target.value) }, true)}
                  aria-label="Sticky font size"
                  className="h-6 rounded bg-white border border-black/15 px-1 text-[10px] font-semibold"
                >
                  {[11, 12, 13, 14, 16, 18].map((sz) => (
                    <option key={sz} value={sz}>{sz}px</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-1 px-1 font-semibold">
                  Ink
                  <input
                    type="color"
                    value={fg}
                    onChange={(e) => updateSticky({ customTextHex: e.target.value }, true)}
                    className="size-4 rounded border border-black/15 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {/* Tags inside Sticky Note */}
            {(tags.length > 0 || (canCustomise && editing)) && (
              <div className="flex flex-wrap items-center gap-1">
                {tags.map((t, idx) => (
                  <span key={`${t}-${idx}`} className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2 py-0.5 text-[10px] font-bold">
                    {t}
                    {canCustomise && (
                      <button
                        type="button"
                        onClick={() => updateSticky({ tags: tags.filter((_, i) => i !== idx) }, true)}
                        className="border-0 bg-transparent p-0 text-current cursor-pointer opacity-70 hover:opacity-100"
                        aria-label={`Remove tag ${t}`}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
                {canCustomise && editing && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const val = (stickyDraftTag[fs.id] ?? '').trim();
                      if (!val) return;
                      updateSticky({ tags: [...tags, val.slice(0, 28)] }, true);
                      setStickyDraftTag((prev) => ({ ...prev, [fs.id]: '' }));
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      value={stickyDraftTag[fs.id] ?? ''}
                      onChange={(e) => setStickyDraftTag((prev) => ({ ...prev, [fs.id]: e.target.value }))}
                      placeholder="+ tag"
                      className="w-16 h-5 rounded-full bg-white/70 border border-black/15 px-2 text-[10px] text-[#0b1320] outline-none"
                    />
                  </form>
                )}
              </div>
            )}

            {canCustomise ? (
              <>
                <input
                  value={fs.title}
                  onChange={(e) => updateSticky({ title: e.target.value })}
                  placeholder="Sticky title…"
                  className="w-full bg-transparent border-0 outline-none font-bold text-[1.08em]"
                  style={{ color: fg }}
                />
                <textarea
                  rows={3}
                  value={fs.body}
                  onChange={(e) => updateSticky({ body: e.target.value })}
                  placeholder="Write note inside sticky…"
                  className="w-full rounded-lg bg-white/45 border border-black/10 p-1.5 text-[1em] outline-none"
                  style={{ color: fg }}
                />
              </>
            ) : (
              <>
                <div className="font-bold text-[1.08em]">{fs.title}</div>
                {fs.body && <p className="m-0 whitespace-pre-wrap leading-snug opacity-90">{fs.body}</p>}
              </>
            )}

            {/* Interactive Checklist INSIDE the Free Sticky Note */}
            {(checklist.length > 0 || canCustomise) && (
              <div className="space-y-1 pt-1 border-t border-black/10">
                {checklist.map((item) => (
                  <div key={item.id} className="flex items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() =>
                        updateSticky(
                          { checklist: checklist.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)) },
                          true,
                        )
                      }
                    />
                    {canCustomise ? (
                      <>
                        <input
                          value={item.text}
                          onChange={(e) =>
                            updateSticky({
                              checklist: checklist.map((x) => (x.id === item.id ? { ...x, text: e.target.value } : x)),
                            })
                          }
                          className={`flex-1 bg-transparent border-0 outline-none text-[11px] ${item.done ? 'line-through opacity-60' : ''}`}
                          style={{ color: fg }}
                        />
                        <button
                          type="button"
                          onClick={() => updateSticky({ checklist: checklist.filter((x) => x.id !== item.id) }, true)}
                          className="border-0 bg-transparent text-red-700 text-[11px] cursor-pointer px-1"
                          aria-label="Delete checklist item"
                        >
                          ×
                        </button>
                      </>
                    ) : (
                      <span className={item.done ? 'line-through opacity-60' : ''}>{item.text}</span>
                    )}
                  </div>
                ))}
                {canCustomise && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const txt = (stickyDraftItem[fs.id] ?? '').trim();
                      if (!txt) return;
                      updateSticky({ checklist: [...checklist, { id: newId('chk'), text: txt, done: false }] }, true);
                      setStickyDraftItem((prev) => ({ ...prev, [fs.id]: '' }));
                    }}
                    className="flex items-center gap-1 pt-0.5"
                  >
                    <input
                      value={stickyDraftItem[fs.id] ?? ''}
                      onChange={(e) => setStickyDraftItem((prev) => ({ ...prev, [fs.id]: e.target.value }))}
                      placeholder="+ Add checklist item inside sticky…"
                      className="flex-1 h-6 rounded bg-white/55 border border-black/15 px-2 text-[10.5px] text-[#0b1320] outline-none"
                    />
                    <button
                      type="submit"
                      className="h-6 px-2 rounded bg-[#070e1a] text-white text-[10px] font-bold border-0 cursor-pointer"
                    >
                      Add
                    </button>
                  </form>
                )}
              </div>
            )}
          </article>
        );
      })}

      {editing && typeof document !== 'undefined' &&
        createPortal(
          <>
            {inspectMode === 'sections' && (
              <div className="pointer-events-none fixed inset-0 z-[108] no-print" aria-hidden>
                {found.map((f) => {
                  const r = rects[f.key];
                  if (!r || r.width < 40 || r.height < 24 || r.bottom < 0 || r.top > window.innerHeight) return null;
                  const off = layout.hidden.includes(f.key);
                  const renamedTitle = layout.renamed?.[f.key]?.title;
                  return (
                    <div
                      key={f.key}
                      className="absolute rounded-[12px] border-2 border-dashed"
                      style={{ left: r.left, top: r.top, width: r.width, height: r.height, borderColor: off ? 'var(--bw-danger)' : 'var(--bw-primary)' }}
                    >
                      <div className="pointer-events-auto absolute end-1 top-1 flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setStylingSection({
                              found: f,
                              heading: renamedTitle || f.label,
                              style: { ...(layout.sectionStyles?.[f.key] ?? {}) },
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full border-0 bg-[#070e1a] px-2.5 py-1 text-[11px] font-semibold text-[#ecd9a2] shadow cursor-pointer"
                          title="Edit heading, colors, border, radius & 21st.dev accent"
                        >
                          <Edit3 size={11} /> Style &amp; Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => toggle(f.key)}
                          className="inline-flex max-w-[200px] items-center gap-1 truncate rounded-full border-0 px-2.5 py-1 text-[11px] font-semibold text-white shadow cursor-pointer"
                          style={{ background: off ? 'var(--bw-danger)' : 'var(--bw-primary)' }}
                          title={off ? 'Hidden for everyone — click to show' : 'Click to hide for everyone'}
                        >
                          {off ? <EyeOff size={12} /> : <Eye size={12} />} {off ? 'Show' : 'Hide'} · {renamedTitle || f.label}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Floating Edit UI Command Bar — portaled and lifted clear of mobile tab bar & SIP dock */}
            <div className="fixed bottom-[calc(124px+env(safe-area-inset-bottom,0px))] min-[769px]:bottom-5 left-1/2 z-[112] flex -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-2xl sm:rounded-full bg-[#070e1a] border border-[#d7b158]/40 px-3.5 py-2 text-[11.5px] font-semibold text-white shadow-2xl no-print w-[calc(100vw-1.5rem)] sm:w-auto max-w-[96vw]">
              <span className="text-[#ecd9a2] font-bold">Edit UI ({page})</span>
              <div className="inline-flex rounded-full bg-white/10 p-0.5">
                <button
                  type="button"
                  onClick={() => setInspectMode('elements')}
                  className={`rounded-full border-0 px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                    inspectMode === 'elements' ? 'bg-[#d7b158] text-[#070e1a]' : 'bg-transparent text-slate-200'
                  }`}
                >
                  Click Any Element
                </button>
                <button
                  type="button"
                  onClick={() => setInspectMode('sections')}
                  className={`rounded-full border-0 px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                    inspectMode === 'sections' ? 'bg-[#d7b158] text-[#070e1a]' : 'bg-transparent text-slate-200'
                  }`}
                >
                  Sections ({found.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => openNewSectionModal('top')}
                className="inline-flex items-center gap-1 rounded-full border-0 bg-[#0e6954] px-3 py-1 text-white font-bold cursor-pointer"
              >
                <Plus size={12} /> Add Section
              </button>
              <button
                type="button"
                onClick={pasteFreeStickyAnywhere}
                className="inline-flex items-center gap-1 rounded-full border-0 bg-[#ecd9a2] px-3 py-1 text-[#070e1a] font-bold cursor-pointer"
              >
                <StickyNoteIcon size={12} /> Paste Sticky
              </button>
              {(Object.keys(layout.elementStyles ?? {}).length > 0 ||
                Object.keys(layout.sectionStyles ?? {}).length > 0 ||
                Object.keys(layout.renamed ?? {}).length > 0 ||
                layout.hidden.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    if (!window.confirm('Reset all element text/style overrides, renames, and hidden sections on this page?')) return;
                    save({ ...layout, hidden: [], renamed: {}, textOverrides: {}, elementStyles: {}, sectionStyles: {} }, true);
                    toast('Page element & section overrides reset to default');
                  }}
                  className="inline-flex items-center gap-1 rounded-full border-0 bg-red-600/80 hover:bg-red-600 px-2.5 py-1 text-white text-[11px] font-bold cursor-pointer"
                >
                  Reset Page
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="inline-flex items-center gap-1 rounded-full border-0 bg-white/15 hover:bg-white/25 px-3 py-1 text-white cursor-pointer"
              >
                <X size={13} /> Done
              </button>
            </div>
          </>,
          document.body,
        )}

      {/* Live Click-Any-Element Visual & Text Editor Modal */}
      {selectedEl && (
        <Modal
          title={`Edit UI Element <${selectedEl.tag}>`}
          onClose={() => setSelectedEl(null)}
        >
          <div className="grid gap-3 text-xs">
            {selectedEl.origText !== '' && (
              <Field label="Edit Text Content">
                <Text
                  value={selectedEl.draft.text ?? ''}
                  onChange={(v) => setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, text: v } })}
                  maxLength={500}
                />
              </Field>
            )}
            <div className="grid grid-cols-3 gap-2">
              <Field label="Text Color">
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={selectedEl.draft.color || '#0b1320'}
                    onChange={(e) => setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, color: e.target.value } })}
                    className="size-8 rounded border border-[var(--bw-line)] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={selectedEl.draft.color ?? ''}
                    placeholder="Auto"
                    onChange={(e) => setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, color: e.target.value || undefined } })}
                    className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white font-mono text-[11px]"
                  />
                </div>
              </Field>
              <Field label="Background">
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={selectedEl.draft.bgColor || '#ffffff'}
                    onChange={(e) => setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, bgColor: e.target.value } })}
                    className="size-8 rounded border border-[var(--bw-line)] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={selectedEl.draft.bgColor ?? ''}
                    placeholder="Auto"
                    onChange={(e) => setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, bgColor: e.target.value || undefined } })}
                    className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white font-mono text-[11px]"
                  />
                </div>
              </Field>
              <Field label="Border Color">
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={selectedEl.draft.borderColor || '#dedad0'}
                    onChange={(e) => setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, borderColor: e.target.value } })}
                    className="size-8 rounded border border-[var(--bw-line)] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={selectedEl.draft.borderColor ?? ''}
                    placeholder="Auto"
                    onChange={(e) => setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, borderColor: e.target.value || undefined } })}
                    className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white font-mono text-[11px]"
                  />
                </div>
              </Field>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <Field label="Font Size (px)">
                <input
                  type="number"
                  min={9}
                  max={64}
                  value={selectedEl.draft.fontSizePx ?? ''}
                  placeholder="Auto"
                  onChange={(e) =>
                    setSelectedEl({
                      ...selectedEl,
                      draft: { ...selectedEl.draft, fontSizePx: e.target.value ? Number(e.target.value) : undefined },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white text-xs"
                />
              </Field>
              <Field label="Weight">
                <select
                  value={selectedEl.draft.fontWeight ?? ''}
                  onChange={(e) =>
                    setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, fontWeight: e.target.value || undefined } })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white text-xs"
                >
                  <option value="">Auto</option>
                  {['400', '500', '600', '700', '800', '900'].map((w) => (
                    <option key={w} value={w}>{w}</option>
                  ))}
                </select>
              </Field>
              <Field label="Style">
                <select
                  value={selectedEl.draft.fontStyle ?? ''}
                  onChange={(e) =>
                    setSelectedEl({
                      ...selectedEl,
                      draft: { ...selectedEl.draft, fontStyle: (e.target.value || undefined) as 'normal' | 'italic' | undefined },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white text-xs"
                >
                  <option value="">Auto</option>
                  <option value="normal">Normal</option>
                  <option value="italic">Italic</option>
                </select>
              </Field>
              <Field label="Transform">
                <select
                  value={selectedEl.draft.textTransform ?? ''}
                  onChange={(e) =>
                    setSelectedEl({
                      ...selectedEl,
                      draft: {
                        ...selectedEl.draft,
                        textTransform: (e.target.value || undefined) as 'none' | 'uppercase' | 'capitalize' | undefined,
                      },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white text-xs"
                >
                  <option value="">Auto</option>
                  <option value="none">Normal</option>
                  <option value="uppercase">UPPERCASE</option>
                  <option value="capitalize">Capitalize</option>
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Radius (px)">
                <input
                  type="number"
                  min={0}
                  max={48}
                  value={selectedEl.draft.borderRadiusPx ?? ''}
                  placeholder="Auto"
                  onChange={(e) =>
                    setSelectedEl({
                      ...selectedEl,
                      draft: { ...selectedEl.draft, borderRadiusPx: e.target.value !== '' ? Number(e.target.value) : undefined },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white text-xs"
                />
              </Field>
              <Field label="Padding (px)">
                <input
                  type="number"
                  min={0}
                  max={48}
                  value={selectedEl.draft.paddingPx ?? ''}
                  placeholder="Auto"
                  onChange={(e) =>
                    setSelectedEl({
                      ...selectedEl,
                      draft: { ...selectedEl.draft, paddingPx: e.target.value !== '' ? Number(e.target.value) : undefined },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white text-xs"
                />
              </Field>
              <Field label="Shadow">
                <select
                  value={selectedEl.draft.shadow ?? ''}
                  onChange={(e) =>
                    setSelectedEl({
                      ...selectedEl,
                      draft: { ...selectedEl.draft, shadow: (e.target.value || undefined) as 'none' | 'sm' | 'md' | 'lg' | undefined },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white text-xs"
                >
                  <option value="">Auto</option>
                  <option value="none">None</option>
                  <option value="sm">Subtle</option>
                  <option value="md">Medium</option>
                  <option value="lg">Elevated</option>
                </select>
              </Field>
            </div>
            <label className="flex items-center gap-2 font-semibold text-xs">
              <input
                type="checkbox"
                checked={Boolean(selectedEl.draft.hidden)}
                onChange={(e) => setSelectedEl({ ...selectedEl, draft: { ...selectedEl.draft, hidden: e.target.checked } })}
              />
              Hide this individual element for all users
            </label>
            <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[var(--bw-line)]">
              <Btn
                small
                onClick={() => {
                  const nextStyles = { ...(layout.elementStyles ?? {}) };
                  const nextTexts = { ...(layout.textOverrides ?? {}) };
                  delete nextStyles[selectedEl.key];
                  delete nextTexts[selectedEl.key];
                  const root = rootRef.current;
                  const target = root ? findElementByKey(root, selectedEl.key) : null;
                  if (target) {
                    if (target.dataset.bwOrigText) target.textContent = target.dataset.bwOrigText;
                    target.removeAttribute('style');
                  }
                  save({ ...layout, elementStyles: nextStyles, textOverrides: nextTexts }, true);
                  setSelectedEl(null);
                  toast('Element restored to original');
                }}
              >
                Reset Element
              </Btn>
              <div className="flex gap-2">
                <Btn small onClick={() => setSelectedEl(null)}>Cancel</Btn>
                <Btn
                  small
                  tone="primary"
                  onClick={() => {
                    const nextStyles = { ...(layout.elementStyles ?? {}), [selectedEl.key]: selectedEl.draft };
                    const nextTexts = { ...(layout.textOverrides ?? {}) };
                    if (typeof selectedEl.draft.text === 'string' && selectedEl.draft.text !== selectedEl.origText) {
                      nextTexts[selectedEl.key] = selectedEl.draft.text;
                    }
                    save({ ...layout, elementStyles: nextStyles, textOverrides: nextTexts }, true);
                    setSelectedEl(null);
                    toast('Element updated & saved permanently across all accounts');
                  }}
                >
                  Save Element Changes
                </Btn>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Per-Section Style & Heading Rename Modal */}
      {stylingSection && (
        <Modal
          title={`Style & Rename Section: ${stylingSection.found.label}`}
          onClose={() => setStylingSection(null)}
        >
          <div className="grid gap-3 text-xs">
            <Field label="Section Heading">
              <Text
                value={stylingSection.heading}
                onChange={(v) => setStylingSection({ ...stylingSection, heading: v })}
                maxLength={140}
              />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Background">
                <input
                  type="color"
                  value={stylingSection.style.bgColor || '#ffffff'}
                  onChange={(e) =>
                    setStylingSection({ ...stylingSection, style: { ...stylingSection.style, bgColor: e.target.value } })
                  }
                  className="w-full h-9 rounded border border-[var(--bw-line)] cursor-pointer"
                />
              </Field>
              <Field label="Text Color">
                <input
                  type="color"
                  value={stylingSection.style.textColor || '#0b1320'}
                  onChange={(e) =>
                    setStylingSection({ ...stylingSection, style: { ...stylingSection.style, textColor: e.target.value } })
                  }
                  className="w-full h-9 rounded border border-[var(--bw-line)] cursor-pointer"
                />
              </Field>
              <Field label="Border Color">
                <input
                  type="color"
                  value={stylingSection.style.borderColor || '#dedad0'}
                  onChange={(e) =>
                    setStylingSection({ ...stylingSection, style: { ...stylingSection.style, borderColor: e.target.value } })
                  }
                  className="w-full h-9 rounded border border-[var(--bw-line)] cursor-pointer"
                />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Radius (px)">
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={stylingSection.style.radiusPx ?? 18}
                  onChange={(e) =>
                    setStylingSection({
                      ...stylingSection,
                      style: { ...stylingSection.style, radiusPx: Number(e.target.value) },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white"
                />
              </Field>
              <Field label="Shadow">
                <select
                  value={stylingSection.style.shadow ?? 'sm'}
                  onChange={(e) =>
                    setStylingSection({
                      ...stylingSection,
                      style: { ...stylingSection.style, shadow: e.target.value as 'none' | 'sm' | 'md' | 'lg' },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white"
                >
                  <option value="none">None</option>
                  <option value="sm">Subtle</option>
                  <option value="md">Medium</option>
                  <option value="lg">Elevated</option>
                </select>
              </Field>
              <Field label="21st.dev Accent">
                <select
                  value={stylingSection.style.accentStyle ?? 'none'}
                  onChange={(e) =>
                    setStylingSection({
                      ...stylingSection,
                      style: {
                        ...stylingSection.style,
                        accentStyle: e.target.value as SectionVisualOverride['accentStyle'],
                      },
                    })
                  }
                  className="w-full h-8 px-2 rounded border border-[var(--bw-line)] bg-white"
                >
                  <option value="none">None</option>
                  <option value="gold-top">Gold Top Bar</option>
                  <option value="emerald-left">Emerald Left Pillar</option>
                  <option value="21st-beam">21st.dev Glow Beam</option>
                  <option value="21st-glass">21st.dev Frosted Glass</option>
                </select>
              </Field>
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-[var(--bw-line)]">
              <Btn
                small
                onClick={() => {
                  const renamed = { ...(layout.renamed ?? {}) };
                  const sectionStyles = { ...(layout.sectionStyles ?? {}) };
                  delete renamed[stylingSection.found.key];
                  delete sectionStyles[stylingSection.found.key];
                  save({ ...layout, renamed, sectionStyles }, true);
                  setStylingSection(null);
                  toast('Section reset to default');
                }}
              >
                Reset Section
              </Btn>
              <div className="flex gap-2">
                <Btn small onClick={() => setStylingSection(null)}>Cancel</Btn>
                <Btn
                  small
                  tone="primary"
                  onClick={() => {
                    const renamed = { ...(layout.renamed ?? {}) };
                    if (stylingSection.heading.trim() && stylingSection.heading.trim() !== stylingSection.found.label) {
                      renamed[stylingSection.found.key] = { title: stylingSection.heading.trim().slice(0, 140) };
                    }
                    const sectionStyles = {
                      ...(layout.sectionStyles ?? {}),
                      [stylingSection.found.key]: stylingSection.style,
                    };
                    save({ ...layout, renamed, sectionStyles }, true);
                    setStylingSection(null);
                    toast('Section style & heading saved');
                  }}
                >
                  Save Section
                </Btn>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {draft && (
        <Modal
          title={layout.added.some((a) => a.id === draft.id) ? 'Edit custom section' : 'Create custom section (God-Level Customizer)'}
          onClose={() => setDraft(null)}
        >
          <div className="grid gap-3">
            <Field label="Section Title">
              <Text
                value={draft.title}
                onChange={(v) => setDraft({ ...draft, title: v })}
                maxLength={140}
                placeholder="e.g. UAE Reference Vault, Commission Tracker, Deal Sheet…"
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
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      ['blank', 'Multi-Page Blank'],
                      ['spreadsheet', 'Excel Sheet'],
                      ['table', 'Data Table'],
                      ['dashboard', 'KPI Dashboard'],
                      ['template', 'Ref Template'],
                      ['files', 'Cloud Files'],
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
              Saved permanently in database &amp; cloud storage across all your devices until deleted. Zero backend business logic or forced backup hooks are applied.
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
    </div>
  );
}
