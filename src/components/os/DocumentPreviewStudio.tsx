'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Printer,
  ShieldCheck,
  X,
} from '@/components/ui/icons';
import {
  buildBrandedDocumentHtml,
  downloadJpegDocument,
  downloadPngDocument,
  downloadWordDocument,
  printBrandedDocument,
  registerDocumentPreviewListener,
  resolveDocumentPayload,
  type DocumentExportFormat,
  type ExportDocumentPayload,
  loadHeaderLinePrefs,
  saveHeaderLinePrefs,
} from '@/lib/workspace/exporters';

/**
 * Global Pre-Send Corporate Document Preview, View / Hide & Edit Studio.
 * Automatically intercepts every document export/print across Betterway OS so advisors and owners
 * can inspect the official Betterway letterhead, watermark & footer, toggle any section/row/bank name,
 * and edit every word before downloading or sending to a client.
 */
export function DocumentPreviewStudio({ onToast }: { onToast?: (msg: string, kind?: 'ok' | 'err') => void }) {
  const [open, setOpen] = useState(false);
  const [preferredFormat, setPreferredFormat] = useState<DocumentExportFormat>('pdf');
  const [draft, setDraft] = useState<ExportDocumentPayload | null>(null);
  const [tab, setTab] = useState<'controls' | 'edit'>('controls');
  const [copied, setCopied] = useState(false);
  const [excelBusy, setExcelBusy] = useState(false);

  useEffect(() => {
    registerDocumentPreviewListener(({ payload, preferredFormat: fmt }) => {
      const cloned: ExportDocumentPayload = {
        ...payload,
        metaPairs: (payload.metaPairs ?? []).map((m) => ({ ...m })),
        sections: (payload.sections ?? []).map((s) => ({
          ...s,
          rows: s.rows ? s.rows.map((r) => ({ ...r })) : undefined,
        })),
        branding: {
          showLetterhead: true,
          showWatermark: true,
          showFooter: true,
          showMeta: true,
          showSeal: Boolean(payload.sealedBy),
          hideBankNames: false,
          hiddenMetaIndexes: [],
          hiddenSectionIndexes: [],
          hiddenRowKeys: [],
          referenceCode: payload.branding?.referenceCode || `BW-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`,
          watermarkText: 'BETTERWAY MORTGAGES LLC',
          footerNote:
            'Betterway Mortgages LLC · UAE Mortgage Advisory · AED 0 Client Broker Fee · Subject to CBUAE regulations & PDPL confidentiality.',
          ...loadHeaderLinePrefs(),
          ...payload.branding,
          bypassPreview: false,
        },
      };
      setDraft(cloned);
      setPreferredFormat(fmt);
      setTab('controls');
      setOpen(true);
    });
    return () => registerDocumentPreviewListener(null);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const previewHtml = useMemo(() => (draft ? buildBrandedDocumentHtml(draft) : ''), [draft]);

  if (!open || !draft) return null;

  const b = draft.branding ?? {};
  const setBranding = (patch: Partial<NonNullable<ExportDocumentPayload['branding']>>) =>
    setDraft((prev) => (prev ? { ...prev, branding: { ...prev.branding, ...patch } } : prev));

  const toggleIndex = (list: number[] | undefined, idx: number) => {
    const arr = list ?? [];
    return arr.includes(idx) ? arr.filter((i) => i !== idx) : [...arr, idx];
  };

  const toggleRowKey = (key: string) => {
    const arr = b.hiddenRowKeys ?? [];
    setBranding({ hiddenRowKeys: arr.includes(key) ? arr.filter((k) => k !== key) : [...arr, key] });
  };

  const finalPayload = (): ExportDocumentPayload => ({
    ...draft,
    branding: { ...draft.branding, bypassPreview: true },
  });

  const copyCleanText = () => {
    const clean = resolveDocumentPayload(draft);
    const lines: string[] = [];
    lines.push(`*${clean.title}*`);
    if (clean.subtitle) lines.push(clean.subtitle);
    lines.push('');
    for (const m of clean.metaPairs ?? []) lines.push(`${m.label}: ${m.value}`);
    if ((clean.metaPairs ?? []).length) lines.push('');
    for (const sec of clean.sections ?? []) {
      lines.push(`*${sec.heading}*`);
      for (const r of sec.rows ?? []) lines.push(`• ${r.label}: ${r.value}`);
      if (sec.text) lines.push(sec.text);
      lines.push('');
    }
    if (clean.bodyText) lines.push(clean.bodyText);
    void navigator.clipboard?.writeText(lines.join('\n'));
    setCopied(true);
    onToast?.(b.hideBankNames ? 'Copied clean client text (bank names hidden).' : 'Copied document text for WhatsApp / Email.');
    setTimeout(() => setCopied(false), 1800);
  };

  const runExcel = async () => {
    if (!b.onDownloadExcel) return;
    setExcelBusy(true);
    try {
      await b.onDownloadExcel({ hideBankNames: Boolean(b.hideBankNames), bankAliases: b.bankAliases ?? {} });
      onToast?.(b.hideBankNames ? 'Excel proposal downloaded with bank names hidden.' : 'Excel proposal downloaded.');
    } finally {
      setExcelBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Corporate Document Preview and Editor"
    >
      <div className="flex h-[100dvh] sm:h-[94dvh] max-h-[100dvh] w-full max-w-[1380px] flex-col overflow-hidden sm:rounded-[24px] border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-[var(--bw-ink)] shadow-2xl">
        {/* Top Studio Bar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bw-line)] bg-[var(--bw-soft)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line-strong)] bg-[var(--bw-card)] hover:border-[var(--bw-primary)] px-3 h-8 text-xs font-bold text-[var(--bw-ink)] cursor-pointer shrink-0"
              aria-label="Back and close document preview"
            >
              <ArrowLeft size={13} /> Back
            </button>
            <img src="/brand/betterway-icon.svg" alt="" className="size-8 shrink-0 hidden sm:block" />
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--bw-primary)]">
                Corporate Document Studio · Pre-Send Review
              </div>
              <h2 className="m-0 truncate text-sm sm:text-base font-bold">{draft.title}</h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={copyCleanText}
              className="bw-btn bw-btn-outline min-h-[34px] px-3 py-1.5 text-xs"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy Text'}
            </button>
            {b.onDownloadExcel && (
              <button
                type="button"
                disabled={excelBusy}
                onClick={() => void runExcel()}
                className="bw-btn bw-btn-outline min-h-[34px] px-3 py-1.5 text-xs"
              >
                <FileSpreadsheet size={13} /> {excelBusy ? 'Building…' : 'Excel (.XLSX)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadWordDocument(finalPayload())}
              className={`bw-btn min-h-[34px] px-3 py-1.5 text-xs ${preferredFormat === 'word' ? 'bw-btn-primary' : 'bw-btn-outline'}`}
            >
              <FileText size={13} /> Word (.DOC)
            </button>
            <button
              type="button"
              onClick={() => void downloadPngDocument(finalPayload())}
              className={`bw-btn min-h-[34px] px-3 py-1.5 text-xs ${preferredFormat === 'png' ? 'bw-btn-primary' : 'bw-btn-outline'}`}
            >
              <ImageIcon size={13} /> .PNG
            </button>
            <button
              type="button"
              onClick={() => void downloadJpegDocument(finalPayload())}
              className={`bw-btn min-h-[34px] px-3 py-1.5 text-xs ${preferredFormat === 'jpeg' ? 'bw-btn-primary' : 'bw-btn-outline'}`}
            >
              <ImageIcon size={13} /> .JPEG
            </button>
            <button
              type="button"
              onClick={() => printBrandedDocument(finalPayload())}
              className={`bw-btn min-h-[34px] px-3.5 py-1.5 text-xs ${preferredFormat === 'pdf' || preferredFormat === 'preview' ? 'bw-btn-primary' : 'bw-btn-outline'}`}
            >
              <Printer size={13} /> Print / Save PDF
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close document preview"
              className="ms-1 grid size-8 place-items-center rounded-full border border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-muted)] hover:text-[var(--bw-ink)] cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Split Editor + Live A4 Letterhead Preview */}
        <div className="grid flex-1 min-h-0 lg:grid-cols-[410px_minmax(0,1fr)]">
          {/* Left View / Hide / Edit Panel */}
          <aside className="flex flex-col border-b lg:border-b-0 lg:border-e border-[var(--bw-line)] bg-[var(--bw-card)] min-h-0 max-h-[42dvh] lg:max-h-none">
            <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--bw-line)] bg-[var(--bw-soft)] p-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTab('controls')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-full py-2 cursor-pointer transition ${
                  tab === 'controls' ? 'bg-[var(--bw-primary)] text-white' : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                }`}
              >
                <Eye size={13} /> View / Hide Controls
              </button>
              <button
                type="button"
                onClick={() => setTab('edit')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-full py-2 cursor-pointer transition ${
                  tab === 'edit' ? 'bg-[var(--bw-primary)] text-white' : 'text-[var(--bw-muted)] hover:text-[var(--bw-ink)]'
                }`}
              >
                <Edit3 size={13} /> Edit Every Field
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {/* Blind Proposal / Hide Bank Names Switch (Always Top) */}
              <div className="rounded-2xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)] p-3.5 space-y-2">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-bold text-[var(--bw-ink)] flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-[var(--bw-primary)]" /> Hide Bank Names Before Sending
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">
                      Replaces all UAE lender names &amp; codes with anonymous partner labels across PDF, Word, JPEG, Excel &amp; WhatsApp.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(b.hideBankNames)}
                    onChange={(e) => setBranding({ hideBankNames: e.target.checked })}
                    className="size-4 accent-[var(--bw-primary)] shrink-0"
                  />
                </label>
              </div>

              {tab === 'controls' ? (
                <>
                  {/* Corporate Letterhead, Watermark & Footer Toggles */}
                  <div className="space-y-2">
                    <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--bw-muted)]">
                      Corporate Letterhead &amp; Elements
                    </div>
                    {(
                      [
                        ['showLetterhead', 'Corporate Letterhead (New Logo & Address)'],
                        ['showWatermark', 'Centered Icon Watermark'],
                        ['showFooter', 'Statutory UAE Corporate Footer'],
                        ['showMeta', 'Key Summary Metadata Table'],
                        ['showSeal', 'Authorised Signature & Corporate Seal'],
                      ] as const
                    ).map(([key, label]) => {
                      const active = b[key] !== false;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setBranding({ [key]: !active })}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start font-semibold cursor-pointer transition ${
                            active
                              ? 'border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] text-[var(--bw-ink)]'
                              : 'border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-muted)]'
                          }`}
                        >
                          <span>{label}</span>
                          {active ? <Eye size={14} className="text-[var(--bw-primary)]" /> : <EyeOff size={14} />}
                        </button>
                      );
                    })}
                    {b.showLetterhead !== false && (
                      <div className="ms-3 space-y-1.5 border-s-2 border-[var(--bw-line)] ps-3">
                        <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--bw-muted)]">Letterhead lines</div>
                        {(
                          [
                            ['showHeaderAddress', 'Office address', 'Al Nasr Plaza, Oud Metha · Dubai'],
                            ['showHeaderContact', 'Email & website', 'advisory@… · betterwaymortgages.ae'],
                            ['showHeaderLicence', 'Licence & statement', 'DET Licence · CBUAE-Aligned · AED 0 Broker Fee'],
                          ] as const
                        ).map(([key, label, sample]) => {
                          const active = b[key] !== false;
                          return (
                            <button
                              key={key}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                const next = { ...loadHeaderLinePrefs(), [key]: !active };
                                saveHeaderLinePrefs(next);
                                setBranding({ [key]: !active });
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-start cursor-pointer transition ${
                                active
                                  ? 'border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] text-[var(--bw-ink)]'
                                  : 'border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-muted)] line-through'
                              }`}
                            >
                              <span className="min-w-0">
                                <span className="block text-[11.5px] font-semibold">{label}</span>
                                <span className="block truncate text-[10px] font-normal opacity-75">{sample}</span>
                              </span>
                              {active ? <Eye size={13} className="shrink-0 text-[var(--bw-primary)]" /> : <EyeOff size={13} className="shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Metadata Row Show/Hide */}
                  {(draft.metaPairs ?? []).length > 0 && b.showMeta !== false && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--bw-line)]">
                      <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--bw-muted)]">
                        Summary Fields ({(draft.metaPairs ?? []).length})
                      </div>
                      {(draft.metaPairs ?? []).map((m, idx) => {
                        const hidden = (b.hiddenMetaIndexes ?? []).includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setBranding({ hiddenMetaIndexes: toggleIndex(b.hiddenMetaIndexes, idx) })}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-start cursor-pointer ${
                              hidden ? 'border-[var(--bw-line)] opacity-55 line-through' : 'border-[var(--bw-line)] bg-[var(--bw-soft)]'
                            }`}
                          >
                            <span className="truncate font-medium">{m.label}: {m.value}</span>
                            {hidden ? <EyeOff size={13} /> : <Eye size={13} className="text-[var(--bw-primary)]" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Section & Row Show/Hide */}
                  {(draft.sections ?? []).length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-[var(--bw-line)]">
                      <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--bw-muted)]">
                        Sections &amp; Line Items (View / Hide)
                      </div>
                      {(draft.sections ?? []).map((sec, sIdx) => {
                        const secHidden = (b.hiddenSectionIndexes ?? []).includes(sIdx);
                        return (
                          <div key={sIdx} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 p-2.5 space-y-1.5">
                            <button
                              type="button"
                              onClick={() => setBranding({ hiddenSectionIndexes: toggleIndex(b.hiddenSectionIndexes, sIdx) })}
                              className={`flex w-full items-center justify-between gap-2 font-bold text-start cursor-pointer ${secHidden ? 'opacity-50 line-through' : ''}`}
                            >
                              <span className="truncate">{sec.heading}</span>
                              {secHidden ? <EyeOff size={13} /> : <Eye size={13} className="text-[var(--bw-primary)]" />}
                            </button>
                            {!secHidden && sec.rows && sec.rows.length > 0 && (
                              <div className="space-y-1 ps-2 border-s border-[var(--bw-line)]">
                                {sec.rows.map((r, rIdx) => {
                                  const rk = `${sIdx}:${rIdx}`;
                                  const rowHidden = (b.hiddenRowKeys ?? []).includes(rk);
                                  return (
                                    <button
                                      key={rk}
                                      type="button"
                                      onClick={() => toggleRowKey(rk)}
                                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-[11px] text-start cursor-pointer hover:bg-[var(--bw-card)] ${
                                        rowHidden ? 'opacity-45 line-through' : ''
                                      }`}
                                    >
                                      <span className="truncate">{r.label}</span>
                                      {rowHidden ? <EyeOff size={11} /> : <Eye size={11} className="text-[var(--bw-primary)]" />}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block font-bold mb-1">Document Title</label>
                    <input
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs font-semibold"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold mb-1">Badge</label>
                      <input
                        value={draft.badge ?? ''}
                        onChange={(e) => setDraft({ ...draft, badge: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold mb-1">Reference No.</label>
                      <input
                        value={b.referenceCode ?? ''}
                        onChange={(e) => setBranding({ referenceCode: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs font-mono-num"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Subtitle / Recipient Line</label>
                    <input
                      value={draft.subtitle ?? ''}
                      onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Authorised Signatory (Seal)</label>
                    <input
                      value={draft.sealedBy ?? ''}
                      onChange={(e) => setDraft({ ...draft, sealedBy: e.target.value })}
                      placeholder="Leave blank to omit seal"
                      className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Watermark Label</label>
                    <input
                      value={b.watermarkText ?? ''}
                      onChange={(e) => setBranding({ watermarkText: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Corporate Footer Text</label>
                    <textarea
                      rows={2}
                      value={b.footerNote ?? ''}
                      onChange={(e) => setBranding({ footerNote: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs"
                    />
                  </div>

                  {/* Inline Edit Meta Pairs */}
                  {(draft.metaPairs ?? []).length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-[var(--bw-line)]">
                      <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--bw-muted)]">Edit Summary Fields</div>
                      {(draft.metaPairs ?? []).map((m, idx) => (
                        <div key={idx} className="grid grid-cols-2 gap-1.5">
                          <input
                            value={m.label}
                            onChange={(e) => {
                              const next = [...(draft.metaPairs ?? [])];
                              next[idx] = { ...m, label: e.target.value };
                              setDraft({ ...draft, metaPairs: next });
                            }}
                            className="h-8 px-2 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[11px] font-semibold"
                          />
                          <input
                            value={m.value}
                            onChange={(e) => {
                              const next = [...(draft.metaPairs ?? [])];
                              next[idx] = { ...m, value: e.target.value };
                              setDraft({ ...draft, metaPairs: next });
                            }}
                            className="h-8 px-2 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[11px]"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Inline Edit Sections */}
                  {(draft.sections ?? []).map((sec, sIdx) => (
                    <div key={sIdx} className="space-y-2 rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 p-3">
                      <input
                        value={sec.heading}
                        onChange={(e) => {
                          const next = [...(draft.sections ?? [])];
                          next[sIdx] = { ...sec, heading: e.target.value };
                          setDraft({ ...draft, sections: next });
                        }}
                        className="w-full h-8 px-2.5 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] text-xs font-bold"
                      />
                      {sec.text !== undefined && (
                        <textarea
                          rows={3}
                          value={sec.text}
                          onChange={(e) => {
                            const next = [...(draft.sections ?? [])];
                            next[sIdx] = { ...sec, text: e.target.value };
                            setDraft({ ...draft, sections: next });
                          }}
                          className="w-full p-2 rounded-lg border border-[var(--bw-line)] bg-[var(--bw-card)] text-[11px]"
                        />
                      )}
                      {sec.rows && sec.rows.length > 0 && (
                        <div className="space-y-1">
                          {sec.rows.map((r, rIdx) => (
                            <div key={rIdx} className="grid grid-cols-2 gap-1">
                              <input
                                value={r.label}
                                onChange={(e) => {
                                  const next = [...(draft.sections ?? [])];
                                  const rows = [...(sec.rows ?? [])];
                                  rows[rIdx] = { ...r, label: e.target.value };
                                  next[sIdx] = { ...sec, rows };
                                  setDraft({ ...draft, sections: next });
                                }}
                                className="h-7 px-2 rounded-md border border-[var(--bw-line)] bg-[var(--bw-card)] text-[11px] font-medium"
                              />
                              <input
                                value={r.value}
                                onChange={(e) => {
                                  const next = [...(draft.sections ?? [])];
                                  const rows = [...(sec.rows ?? [])];
                                  rows[rIdx] = { ...r, value: e.target.value };
                                  next[sIdx] = { ...sec, rows };
                                  setDraft({ ...draft, sections: next });
                                }}
                                className="h-7 px-2 rounded-md border border-[var(--bw-line)] bg-[var(--bw-card)] text-[11px]"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}

                  {draft.bodyText !== undefined && (
                    <div>
                      <label className="block font-bold mb-1">Document Body Text</label>
                      <textarea
                        rows={8}
                        value={draft.bodyText}
                        onChange={(e) => setDraft({ ...draft, bodyText: e.target.value })}
                        className="w-full p-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-soft)] text-xs font-mono-num leading-relaxed"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>

          {/* Right Live Corporate Letterhead Preview */}
          <div className="relative bg-[#e4efeb] dark:bg-[#0d1714] min-h-0 flex-1 overflow-hidden">
            <iframe
              title="Live Corporate Letterhead Document Preview"
              sandbox=""
              srcDoc={previewHtml}
              className="h-full w-full border-0"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
