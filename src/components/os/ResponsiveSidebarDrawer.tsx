'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, Maximize2, Minimize2, X } from '@/components/ui/icons';

/**
 * Fit-to-Screen Sidebar Drawer used across the entire Betterway OS frontend:
 * - Portals to document.body so it is never trapped behind the header, footer, or SIP softphone.
 * - Fits cleanly between the persistent OS header and mobile footer by default (`fitShell = true`),
 *   and expands to full `100dvh` in Full Screen mode without overlapping controls.
 * - Always shows a high-contrast `Back` button at the top-left so users can never lose navigation.
 * - Supports 1-click Full Screen mode and optional 1-click navigation to a dedicated separate page.
 * - Closes on backdrop click or Escape key.
 */
export function ResponsiveSidebarDrawer({
  open,
  onClose,
  ariaLabel,
  title,
  eyebrow,
  subtitle,
  badge,
  headerActions,
  subHeader,
  footer,
  maxWidthClass = 'max-w-[540px]',
  zIndexClass = 'z-[105]',
  headerTone = 'navy',
  dedicatedHref,
  dedicatedLabel = 'Separate Page',
  backLabel = 'Back',
  fitShell = true,
  mode = 'drawer',
  onSwitchToDrawer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  title: React.ReactNode;
  eyebrow?: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  headerActions?: React.ReactNode;
  subHeader?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
  headerTone?: 'navy' | 'emerald' | 'light';
  dedicatedHref?: string;
  dedicatedLabel?: string;
  backLabel?: string;
  fitShell?: boolean;
  mode?: 'drawer' | 'page';
  onSwitchToDrawer?: () => void;
  children: React.ReactNode;
}) {
  const [fullScreen, setFullScreen] = useState(false);

  useEffect(() => {
    if (!open || mode === 'page') {
      setFullScreen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, mode, onClose]);

  if (!open) return null;

  const isDarkHeader = headerTone !== 'light';
  const headerBg =
    headerTone === 'emerald'
      ? 'bg-[linear-gradient(135deg,#042c22_0%,#074637_52%,#0b5c48_100%)] text-white border-b border-[#d7b158]/40'
      : headerTone === 'light'
        ? 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-b border-[var(--bw-line)]'
        : 'bg-[#070e1a] text-white border-b border-[#d7b158]/30';

  const ctrlBtn = isDarkHeader
    ? 'inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-white px-2.5 h-8 text-[11px] font-bold cursor-pointer shrink-0 transition whitespace-nowrap'
    : 'inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] hover:border-[var(--bw-primary)] text-[var(--bw-ink)] px-2.5 h-8 text-[11px] font-bold cursor-pointer shrink-0 transition whitespace-nowrap';

  const iconBtn = isDarkHeader
    ? 'grid size-8 place-items-center rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0 transition'
    : 'grid size-8 place-items-center rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] hover:border-[var(--bw-primary)] text-[var(--bw-ink)] cursor-pointer shrink-0 transition';

  // Dedicated Separate Page mode — renders inline inside OsShell, naturally fitting between header and footer with zero overlap
  if (mode === 'page') {
    return (
      <section
        aria-label={ariaLabel}
        className="w-full rounded-[22px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] shadow-lg overflow-hidden flex flex-col"
      >
        <div className={`shrink-0 px-4 py-3.5 sm:px-5 sm:py-4 ${headerBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <button
              type="button"
              onClick={onClose}
              className={ctrlBtn}
              aria-label={`${backLabel} to list`}
            >
              <ArrowLeft size={13} />
              <span>{backLabel}</span>
            </button>

            <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
              {headerActions}
              {onSwitchToDrawer && (
                <button
                  type="button"
                  onClick={onSwitchToDrawer}
                  className={ctrlBtn}
                  title="Switch back to side drawer"
                >
                  <Minimize2 size={12} />
                  <span>Side Drawer</span>
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0 space-y-0.5">
            {eyebrow && (
              <div
                className={`text-[10px] font-extrabold uppercase tracking-[0.14em] flex items-center gap-1.5 flex-wrap ${
                  isDarkHeader ? 'text-[#ecd9a2]' : 'text-[var(--bw-primary)]'
                }`}
              >
                {eyebrow}
              </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                className={`m-0 font-display text-[16px] sm:text-lg font-extrabold leading-snug break-words ${
                  isDarkHeader ? 'text-white' : 'text-[var(--bw-ink)]'
                }`}
              >
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && (
              <div className={`text-[11.5px] leading-snug break-words ${isDarkHeader ? 'text-slate-300' : 'text-[var(--bw-muted)]'}`}>
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {subHeader && <div className="shrink-0">{subHeader}</div>}
        <div className="min-w-0">{children}</div>
        {footer && <div className="shrink-0">{footer}</div>}
      </section>
    );
  }

  const fittedBetweenShell = fitShell && !fullScreen;
  const containerStyle: React.CSSProperties = fittedBetweenShell
    ? {
        top: 'var(--bw-shell-top, 58px)',
        bottom: 'var(--bw-shell-bottom, 0px)',
        left: 0,
        right: 0,
      }
    : {
        inset: 0,
      };

  const panelHeightClass = fittedBetweenShell ? 'h-full max-h-full' : 'h-[100dvh] max-h-[100dvh]';
  const effectiveZ = fullScreen ? 'z-[120]' : zIndexClass;

  const content = (
    <div
      className={`fixed ${effectiveZ} flex justify-end overflow-hidden no-print`}
      style={containerStyle}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      {!fullScreen && (
        <div
          className="flex-1 bg-[#070e1a]/50 backdrop-blur-[2px] cursor-pointer"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`${panelHeightClass} w-full ${fullScreen ? 'max-w-none' : maxWidthClass} bg-[var(--bw-card)] border-s border-[var(--bw-line-strong)] shadow-2xl flex flex-col overflow-hidden`}
      >
        {/* Pinned Fit-to-Screen Header with Always-Visible Back Button */}
        <div
          className={`shrink-0 px-3.5 py-3 sm:px-5 sm:py-3.5 ${headerBg}`}
          style={!fittedBetweenShell ? { paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))' } : undefined}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <button
              type="button"
              onClick={onClose}
              className={ctrlBtn}
              aria-label={`${backLabel} and close ${ariaLabel}`}
            >
              <ArrowLeft size={13} />
              <span>{backLabel}</span>
            </button>

            <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
              {headerActions}
              {dedicatedHref && (
                <Link
                  href={dedicatedHref}
                  onClick={onClose}
                  className={`${ctrlBtn} no-underline`}
                  title={`Open as ${dedicatedLabel}`}
                >
                  <ExternalLink size={12} />
                  <span>{dedicatedLabel}</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => setFullScreen((v) => !v)}
                className={ctrlBtn}
                title={fullScreen ? 'Fit as side panel' : 'Expand to Full Screen'}
                aria-label={fullScreen ? 'Fit as side panel' : 'Expand to Full Screen'}
              >
                {fullScreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                <span className="hidden sm:inline">{fullScreen ? 'Side Panel' : 'Full Screen'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className={iconBtn}
                aria-label={`Close ${ariaLabel}`}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div className="min-w-0 space-y-0.5">
            {eyebrow && (
              <div
                className={`text-[10px] font-extrabold uppercase tracking-[0.14em] flex items-center gap-1.5 flex-wrap ${
                  isDarkHeader ? 'text-[#ecd9a2]' : 'text-[var(--bw-primary)]'
                }`}
              >
                {eyebrow}
              </div>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                className={`m-0 font-display text-[15px] sm:text-base font-extrabold leading-snug break-words ${
                  isDarkHeader ? 'text-white' : 'text-[var(--bw-ink)]'
                }`}
              >
                {title}
              </h2>
              {badge}
            </div>
            {subtitle && (
              <div className={`text-[11px] leading-snug break-words ${isDarkHeader ? 'text-slate-300' : 'text-[var(--bw-muted)]'}`}>
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {/* Optional Pinned Sub-Header (Tabs / Search Bar) */}
        {subHeader && <div className="shrink-0">{subHeader}</div>}

        {/* Fit-to-Screen Scrollable Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain"
          style={!fittedBetweenShell && !footer ? { paddingBottom: 'env(safe-area-inset-bottom, 0px)' } : undefined}
        >
          {children}
        </div>

        {/* Optional Pinned Footer */}
        {footer && (
          <div
            className="shrink-0"
            style={!fittedBetweenShell ? { paddingBottom: 'env(safe-area-inset-bottom, 0px)' } : undefined}
          >
            {footer}
          </div>
        )}
      </aside>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
}
