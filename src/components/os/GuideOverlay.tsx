'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowRight, CursorClick, HelpCircle, Lightbulb, Play, X } from '@/components/ui/icons';
import { useOs } from './OsProvider';
import { VisualUsageModal } from './VisualUsageModal';
import { PAGE_EDIT_STATE_EVENT } from '@/components/office/PageSections';
import { canSee } from '@/lib/os-nav';
import { getPageGuide, resolveSectionGuide, type GuideEntry } from '@/lib/guide/os-guide-catalog';

const GUIDE_BOX_SELECTOR = [
  '[data-bw-guide]',
  '.bw-welcome-hero',
  '.swk-workflow-bar',
  '.bw-card',
  '.swk-tint-panel',
  '.swk-tint-card',
  '.bw-glossy-black',
  '[role="tablist"]',
  'section[aria-label]',
].join(', ');

interface DetectedGuideBox {
  id: string;
  el: HTMLElement;
  top: number;
  left: number;
  entry: GuideEntry;
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
  return true;
}

function extractHeadingText(el: HTMLElement): string {
  // Prefer direct or first heading inside the card (excluding nested cards)
  const h = el.querySelector<HTMLElement>('h1, h2, h3, h4, [data-bw-guide-title]');
  if (h && h.closest('[data-bw-guide], .bw-card, .swk-tint-panel, .swk-tint-card') === el) {
    return (h.textContent ?? '').replace(/\s+/g, ' ').trim();
  }
  const aria = el.getAttribute('aria-label');
  if (aria) return aria.trim();
  if (h) return (h.textContent ?? '').replace(/\s+/g, ' ').trim();
  // For module cards or compact tiles, read the first strong/bold/span text
  const labelEl = el.querySelector<HTMLElement>('b, strong, .font-display');
  return (labelEl?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Slim 1-line Plain-English intro strip shown on every OS sub-page so every account
 * understands what the page is for in 1 second.
 */
export function PageQuickGuideBar({ hidden = false }: { hidden?: boolean }) {
  const { user, guideMode, toggleGuideMode } = useOs();
  const pathname = usePathname() || '/os';
  const sp = useSearchParams();
  const search = sp?.toString() ? `?${sp.toString()}` : '';
  const [modalEntry, setModalEntry] = useState<GuideEntry | null>(null);

  const info = useMemo(() => getPageGuide(pathname, search), [pathname, search]);

  // Only shown while the Visual Guide is on, so pages stay calm by default.
  if (hidden || !guideMode) return null;

  const showNext = info.nextStep && canSee(info.nextStep.access, user);

  const openPageVisual = () => {
    setModalEntry({
      id: `page:${pathname}${search}`,
      title: info.title,
      whatItIs: info.summary,
      whyUsed: info.whyUsed,
      whoUsesIt: info.whoUsesIt,
      visualType: info.visualType,
    });
  };

  return (
    <>
      <div
        data-bw-guide-ignore="1"
        className="mb-3.5 rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-card)]/90 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs no-print"
      >
        <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--bw-primary-tint)] text-[var(--bw-primary)] mt-0.5 sm:mt-0">
            <Lightbulb size={13} />
          </span>
          <p className="m-0 text-[12px] text-[var(--bw-ink)] leading-snug min-w-0">
            <span className="font-bold">{info.title}:</span>{' '}
            <span className="text-[var(--bw-muted)]">{info.summary}</span>
            <span className="hidden xl:inline text-[11px] text-[var(--bw-muted)]"> · For: {info.whoUsesIt}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={openPageVisual}
            className="inline-flex items-center gap-1 rounded-full border border-[#d7b158]/55 bg-[var(--bw-soft)] hover:bg-[var(--bw-hover)] px-2.5 py-1 text-[11px] font-bold text-[var(--bw-ink)] cursor-pointer"
          >
            <Play size={11} className="text-[#0e6954]" /> How it works
          </button>
          <button
            type="button"
            onClick={toggleGuideMode}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer border ${
              guideMode
                ? 'bg-[#0e6954] text-white border-[#0e6954]'
                : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line-strong)] hover:border-[#0e6954]'
            }`}
          >
            <HelpCircle size={11} /> {guideMode ? '? Badges ON' : 'Show ? on boxes'}
          </button>
          {showNext && info.nextStep && (
            <Link
              href={info.nextStep.href}
              className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#070e1a] text-[#ecd9a2] px-2.5 py-1 text-[11px] font-bold no-underline"
            >
              Next: {info.nextStep.label} <ArrowRight size={11} />
            </Link>
          )}
        </div>
      </div>

      {modalEntry && <VisualUsageModal entry={modalEntry} onClose={() => setModalEntry(null)} />}
    </>
  );
}

/**
 * Global Visual Guide Overlay:
 * When the top Guide ON/OFF switch is ON, places a clean "?" button on every visible
 * section and box on the current page.
 * 1) Click "?" → shows concise "What is this?" and "Why is it used?" answer popover.
 * 2) Click the answer → opens the interactive Visual Usage walkthrough modal.
 */
export function GuideOverlayLayer({ children }: { children: React.ReactNode }) {
  const { guideMode, setGuideMode, rtl } = useOs();
  const pathname = usePathname() || '/os';
  const sp = useSearchParams();
  const search = sp?.toString() ? `?${sp.toString()}` : '';

  const hostRef = useRef<HTMLDivElement | null>(null);
  const hoveredElRef = useRef<HTMLElement | null>(null);
  const [pageEditing, setPageEditing] = useState(false);
  const [boxes, setBoxes] = useState<DetectedGuideBox[]>([]);
  const [openPopover, setOpenPopover] = useState<{
    box: DetectedGuideBox;
    anchorRect: { top: number; bottom: number; left: number; right: number };
  } | null>(null);
  const [visualModal, setVisualModal] = useState<{
    entry: GuideEntry;
    targetEl: HTMLElement | null;
  } | null>(null);

  // Pause ? badges politely while Owner/Admin is using Edit UI mode
  useEffect(() => {
    const onEditState = (e: Event) => {
      const detail = (e as CustomEvent<{ editing?: boolean }>).detail;
      setPageEditing(Boolean(detail?.editing));
    };
    window.addEventListener(PAGE_EDIT_STATE_EVENT, onEditState);
    return () => window.removeEventListener(PAGE_EDIT_STATE_EVENT, onEditState);
  }, []);

  // Reset open popover when route, tab, or guideMode changes
  useEffect(() => {
    setOpenPopover(null);
    setVisualModal(null);
    if (hoveredElRef.current) {
      delete hoveredElRef.current.dataset.bwGuideHover;
      hoveredElRef.current = null;
    }
  }, [pathname, search, guideMode]);

  const active = guideMode && !pageEditing;

  const scanBoxes = useCallback(() => {
    const host = hostRef.current;
    if (!host || !active) {
      setBoxes([]);
      return;
    }

    const hostRect = host.getBoundingClientRect();
    const candidates = Array.from(host.querySelectorAll<HTMLElement>(GUIDE_BOX_SELECTOR));
    const placed: Array<{ top: number; left: number }> = [];
    const results: DetectedGuideBox[] = [];
    const seenIds = new Map<string, number>();

    // Prefer explicit [data-bw-guide] items first, then inner cards before outer wrappers
    candidates.sort((a, b) => {
      const aExp = a.hasAttribute('data-bw-guide') ? 0 : 1;
      const bExp = b.hasAttribute('data-bw-guide') ? 0 : 1;
      if (aExp !== bExp) return aExp - bExp;
      // Deeper elements first so individual cards take priority over wrapper sections
      if (a.contains(b)) return 1;
      if (b.contains(a)) return -1;
      return 0;
    });

    for (const el of candidates) {
      if (el.closest('[data-bw-guide-ignore], [role="dialog"], .fixed')) continue;
      if (!isElementVisible(el)) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < 110 || rect.height < 42) continue;

      // Skip bare wrapper <section> elements that only hold multiple cards and aren't explicitly tagged
      if (
        el.tagName === 'SECTION' &&
        !el.hasAttribute('data-bw-guide') &&
        !el.classList.contains('bw-card') &&
        !el.classList.contains('bw-welcome-hero') &&
        el.querySelectorAll('.bw-card, .swk-tint-card, .swk-tint-panel').length >= 2
      ) {
        continue;
      }

      const top = Math.round(rect.top - hostRect.top + 8);
      let left = Math.round(rtl ? rect.left - hostRect.left + 8 : rect.right - hostRect.left - 32);

      // Keep inside host bounds
      if (left < 4) left = 4;
      if (left > hostRect.width - 30) left = Math.max(4, Math.round(hostRect.width - 30));

      // Anti-overlap collision check: never stack two ? badges on top of each other
      const collides = (t: number, l: number) =>
        placed.some((p) => Math.abs(p.top - t) < 30 && Math.abs(p.left - l) < 30);

      if (collides(top, left)) {
        const shiftedLeft = rtl ? left + 32 : left - 32;
        if (shiftedLeft >= 6 && shiftedLeft <= hostRect.width - 30 && !collides(top, shiftedLeft)) {
          left = shiftedLeft;
        } else {
          continue;
        }
      }

      const guideId = el.getAttribute('data-bw-guide');
      const heading = extractHeadingText(el);
      const ariaLabel = el.getAttribute('aria-label');
      const textSnippet = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 180);
      const isTabBar = el.getAttribute('role') === 'tablist';
      const hasForm = Boolean(el.querySelector('form, input, textarea, select'));
      const hasTable = Boolean(el.querySelector('table'));

      const entry = resolveSectionGuide({
        guideId,
        heading,
        ariaLabel,
        textSnippet,
        hasForm,
        hasTable,
        isTabBar,
        pathname,
        search,
      });

      const n = (seenIds.get(entry.id) ?? 0) + 1;
      seenIds.set(entry.id, n);
      const uid = n > 1 ? `${entry.id}#${n}` : entry.id;

      placed.push({ top, left });
      results.push({ id: uid, el, top, left, entry });

      // Cap gracefully to keep ultra-dense pages crisp and readable
      if (results.length >= 42) break;
    }

    setBoxes(results);
  }, [active, pathname, search, rtl]);

  useEffect(() => {
    if (!active) {
      setBoxes([]);
      return;
    }
    const host = hostRef.current;
    if (!host) return;

    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(scanBoxes);
    };

    schedule();
    const timer = setTimeout(schedule, 350);
    const mo = new MutationObserver(schedule);
    mo.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'open', 'aria-selected'] });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    ro?.observe(host);
    window.addEventListener('resize', schedule);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      mo.disconnect();
      ro?.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [active, scanBoxes]);

  useEffect(() => {
    if (!openPopover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    const onScroll = () => setOpenPopover(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [openPopover]);

  const setHoverTarget = (el: HTMLElement | null) => {
    if (hoveredElRef.current && hoveredElRef.current !== el) {
      delete hoveredElRef.current.dataset.bwGuideHover;
    }
    hoveredElRef.current = el;
    if (el) el.dataset.bwGuideHover = '1';
  };

  const triggerSpotlight = (el: HTMLElement | null) => {
    setVisualModal(null);
    if (!el || !el.isConnected) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.dataset.bwGuideSpotlight = '1';
    setTimeout(() => {
      if (el.isConnected) delete el.dataset.bwGuideSpotlight;
    }, 2400);
  };

  // Clamp popover cleanly inside viewport
  const popoverStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (!openPopover || typeof window === 'undefined') return undefined;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(340, vw - 24);
    const popH = 265;
    let left = openPopover.anchorRect.right - popW;
    if (left < 12) left = 12;
    if (left + popW > vw - 12) left = vw - popW - 12;
    let top = openPopover.anchorRect.bottom + 8;
    if (top + popH > vh - 12) {
      top = Math.max(66, openPopover.anchorRect.top - popH - 8);
    }
    return { top, left, width: popW };
  }, [openPopover]);

  return (
    <div className="relative" ref={hostRef}>
      {active && (
        <div
          data-bw-guide-ignore="1"
          className="mb-3 rounded-2xl border border-[#d7b158]/60 bg-[#070e1a] text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-md no-print"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#d7b158] text-[#070e1a] font-extrabold text-xs">
              ?
            </span>
            <span className="leading-snug">
              <b className="text-[#ecd9a2]">Visual Guide is ON</b> — click any <b className="text-[#ecd9a2]">?</b> on a section or box to see what it is &amp; why it&apos;s used.{' '}
              <span className="text-emerald-200 font-semibold">Click the answer to see its visual usage!</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setGuideMode(false)}
            className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-bold text-white cursor-pointer shrink-0"
          >
            <X size={12} /> Turn Guide Off
          </button>
        </div>
      )}

      {children}

      {/* Floating ? badges aligned inside scrolling container (never bleed over sticky top header) */}
      {active && boxes.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-[35] no-print" data-bw-guide-ignore="1">
          {boxes.map((box) => {
            const isOpen = openPopover?.box.id === box.id;
            return (
              <button
                key={box.id}
                type="button"
                aria-label={`Explain ${box.entry.title}`}
                aria-expanded={isOpen}
                title={`What is "${box.entry.title}"? Click to explain`}
                style={{ top: box.top, left: box.left }}
                onMouseEnter={() => setHoverTarget(box.el)}
                onMouseLeave={() => setHoverTarget(null)}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setOpenPopover((prev) =>
                    prev?.box.id === box.id
                      ? null
                      : { box, anchorRect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right } },
                  );
                }}
                className={`bw-guide-qbtn pointer-events-auto absolute grid size-6 place-items-center rounded-full text-[12px] font-extrabold cursor-pointer transition ${
                  isOpen
                    ? 'bg-[#070e1a] text-[#ecd9a2] border-2 border-[#d7b158] scale-110 shadow-lg'
                    : 'bg-[#d7b158] text-[#070e1a] border border-[#070e1a]/30 hover:bg-[#0e6954] hover:text-white shadow-md'
                }`}
              >
                ?
              </button>
            );
          })}
        </div>
      )}

      {/* Step 1: Click ? → Answer Popover ("What is it?" & "Why is it used?"). Clicking the answer opens Visual Usage! */}
      {openPopover && popoverStyle && typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              data-bw-guide-ignore="1"
              className="fixed inset-0 z-[115] no-print"
              onClick={() => setOpenPopover(null)}
            />
            <div
              role="dialog"
              aria-label={`Explanation for ${openPopover.box.entry.title}`}
              data-bw-guide-ignore="1"
              style={popoverStyle}
              className="fixed z-[120] rounded-2xl border-2 border-[#d7b158] bg-[var(--bw-card)] shadow-[0_24px_56px_-14px_rgba(7,14,26,0.45)] overflow-hidden no-print"
            >
              {/* Header */}
              <div className="bg-[#070e1a] text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#d7b158] text-[#070e1a] text-[11px] font-extrabold">
                    ?
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-[13px] font-bold truncate text-white">
                      {openPopover.box.entry.title}
                    </div>
                    <div className="text-[10px] text-[#ecd9a2] truncate">
                      Used by: {openPopover.box.entry.whoUsesIt}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenPopover(null)}
                  aria-label="Close explanation"
                  className="grid size-6 shrink-0 place-items-center rounded-full border border-white/20 bg-white/10 text-white cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>

              {/* Clickable Answer Area → Opens Visual Usage Walkthrough */}
              <button
                type="button"
                onClick={() => {
                  const chosen = openPopover.box;
                  setOpenPopover(null);
                  setVisualModal({ entry: chosen.entry, targetEl: chosen.el });
                }}
                className="w-full text-start p-3.5 space-y-2.5 bg-transparent border-0 cursor-pointer hover:bg-[var(--bw-soft)]/70 transition block"
              >
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0e6954] dark:text-[#8adbc4]">
                    What is this?
                  </div>
                  <p className="m-0 mt-0.5 text-[12px] text-[var(--bw-ink)] leading-relaxed">
                    {openPopover.box.entry.whatItIs}
                  </p>
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#8a6518] dark:text-[#ecd9a2]">
                    Why is it used?
                  </div>
                  <p className="m-0 mt-0.5 text-[12px] text-[var(--bw-ink)] leading-relaxed">
                    {openPopover.box.entry.whyUsed}
                  </p>
                </div>
                <div className="pt-1">
                  <span className="w-full inline-flex items-center justify-between gap-2 rounded-xl bg-[#0e6954] text-white px-3 py-2 text-[11.5px] font-bold shadow-xs">
                    <span className="inline-flex items-center gap-1.5">
                      <CursorClick size={13} className="text-[#ecd9a2]" />
                      Click to see actual visual usage &amp; steps
                    </span>
                    <ArrowRight size={13} />
                  </span>
                </div>
              </button>
            </div>
          </>,
          document.body,
        )}

      {/* Step 2: Click the Answer → Visual Usage Walkthrough Modal */}
      {visualModal && (
        <VisualUsageModal
          entry={visualModal.entry}
          onClose={() => setVisualModal(null)}
          onSpotlight={visualModal.targetEl ? () => triggerSpotlight(visualModal.targetEl) : undefined}
        />
      )}
    </div>
  );
}
