'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Eye, EyeOff, FileText, Image, Plus, Printer, Save, Trash2, X } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { createBankNameMasker } from '@/lib/domain/banks';
import {
  DEFAULT_DOCUMENT_OPTIONS,
  REVIEW_EVENT,
  buildBrandedDocumentHtml,
  exportDocumentNow,
  resolveLetterhead,
  setCompanyLetterhead,
  setDocumentReviewerMounted,
  type DocumentOptions,
  type ExportDocumentPayload,
  type ExportKind,
  type LetterheadInfo,
} from '@/lib/workspace/exporters';
import { inputCls } from './ui';

/* Every exported document (Word, Print/PDF, JPEG) opens here first: view it, hide or edit any part, then export. */

interface Row {
  label: string;
  value: string;
  on: boolean;
}
interface Sec {
  heading: string;
  text: string;
  rows: Row[];
  on: boolean;
}
interface Draft {
  filename: string;
  title: string;
  subtitle: string;
  badge: string;
  reference: string;
  bodyText: string;
  sealedBy: string;
  show: { subtitle: boolean; badge: boolean; reference: boolean; body: boolean; seal: boolean };
  meta: Row[];
  sections: Sec[];
  letterhead: LetterheadInfo;
  options: DocumentOptions;
  hideBanks: boolean;
  theme: ExportDocumentPayload['theme'];
}

function toDraft(p: ExportDocumentPayload): Draft {
  return {
    filename: p.filename,
    title: p.title,
    subtitle: p.subtitle ?? '',
    badge: p.badge ?? '',
    reference: p.reference ?? '',
    bodyText: p.bodyText ?? '',
    sealedBy: p.sealedBy ?? '',
    show: { subtitle: true, badge: true, reference: true, body: true, seal: true },
    meta: (p.metaPairs ?? []).map((m) => ({ ...m, on: true })),
    sections: (p.sections ?? []).map((s) => ({ heading: s.heading, text: s.text ?? '', rows: (s.rows ?? []).map((r) => ({ ...r, on: true })), on: true })),
    letterhead: resolveLetterhead(p),
    options: { ...DEFAULT_DOCUMENT_OPTIONS, ...(p.options ?? {}) },
    hideBanks: false,
    theme: p.theme,
  };
}

/** The final payload: hidden parts removed, bank names masked if asked. Exported for tests. */
export function draftToPayload(d: Draft): ExportDocumentPayload {
  const m = d.hideBanks ? createBankNameMasker() : (t: string) => t;
  const rows = (list: Row[]) => list.filter((r) => r.on).map((r) => ({ label: m(r.label), value: m(r.value) }));
  return {
    filename: d.filename,
    title: m(d.title),
    subtitle: d.show.subtitle && d.subtitle ? m(d.subtitle) : undefined,
    badge: d.show.badge && d.badge ? m(d.badge) : undefined,
    reference: d.show.reference && d.reference ? d.reference : undefined,
    bodyText: d.show.body && d.bodyText ? m(d.bodyText) : undefined,
    sealedBy: d.show.seal && d.sealedBy ? d.sealedBy : undefined,
    metaPairs: rows(d.meta),
    sections: d.sections.filter((s) => s.on).map((s) => ({ heading: m(s.heading), text: s.text ? m(s.text) : undefined, rows: rows(s.rows) })),
    letterhead: d.letterhead,
    options: d.options,
    theme: d.theme,
  };
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={on ? `Hide ${label}` : `Show ${label}`} className={`grid size-8 shrink-0 place-items-center rounded-full border-0 ${on ? 'bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]' : 'bg-[var(--bw-danger-tint)] text-[var(--bw-danger)]'}`}>
      {on ? <Eye size={14} /> : <EyeOff size={14} />}
    </button>
  );
}

function Line({ label, value, onChange, on, onToggle, area }: { label: string; value: string; onChange: (v: string) => void; on: boolean; onToggle: () => void; area?: boolean }) {
  return (
    <div className={`flex items-start gap-2 ${on ? '' : 'opacity-50'}`}>
      <Toggle on={on} onClick={onToggle} label={label} />
      <label className="grid flex-1 gap-1 text-[11.5px] font-semibold text-[var(--bw-muted)]">
        {label}
        {area ? <textarea rows={4} value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} h-auto py-2`} /> : <input value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />}
      </label>
    </div>
  );
}

function RowsEditor({ rows, onChange }: { rows: Row[]; onChange: (rows: Row[]) => void }) {
  const set = (i: number, patch: Partial<Row>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="grid gap-1.5">
      {rows.map((r, i) => (
        <div key={i} className={`flex items-center gap-1.5 ${r.on ? '' : 'opacity-50'}`}>
          <Toggle on={r.on} onClick={() => set(i, { on: !r.on })} label={r.label || 'row'} />
          <input value={r.label} onChange={(e) => set(i, { label: e.target.value })} aria-label="Label" className={`${inputCls} h-9 w-[38%]`} />
          <input value={r.value} onChange={(e) => set(i, { value: e.target.value })} aria-label="Value" className={`${inputCls} h-9 flex-1`} />
          <button type="button" aria-label="Delete row" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="grid size-8 shrink-0 place-items-center rounded-full border-0 bg-transparent text-[var(--bw-danger)]">
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { label: '', value: '', on: true }])} className="inline-flex w-fit items-center gap-1 border-0 bg-transparent text-[12px] font-semibold text-[var(--bw-primary)]">
        <Plus size={12} /> Add row
      </button>
    </div>
  );
}

export function DocumentReview() {
  const { user, toast } = useOs();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [kind, setKind] = useState<ExportKind>('print');
  const owner = user?.role === 'OWNER';

  useEffect(() => {
    setDocumentReviewerMounted(true);
    fetch('/api/v1/office/letterhead', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { letterhead?: Partial<LetterheadInfo> } | null) => setCompanyLetterhead(d?.letterhead))
      .catch(() => undefined);
    const open = (e: Event) => {
      const { payload, kind: k } = (e as CustomEvent<{ payload: ExportDocumentPayload; kind: ExportKind }>).detail;
      setDraft(toDraft(payload));
      setKind(k);
    };
    window.addEventListener(REVIEW_EVENT, open);
    return () => {
      setDocumentReviewerMounted(false);
      window.removeEventListener(REVIEW_EVENT, open);
    };
  }, []);

  const html = useMemo(() => (draft ? buildBrandedDocumentHtml(draftToPayload(draft)) : ''), [draft]);
  if (!draft) return null;

  const up = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const showFlip = (k: keyof Draft['show']) => up({ show: { ...draft.show, [k]: !draft.show[k] } });
  const setSec = (i: number, patch: Partial<Sec>) => up({ sections: draft.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const moveSec = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.sections.length) return;
    const a = [...draft.sections];
    [a[i], a[j]] = [a[j], a[i]];
    up({ sections: a });
  };

  const finish = async (k: ExportKind) => {
    await exportDocumentNow(draftToPayload(draft), k);
    setDraft(null);
  };

  const saveLetterhead = async () => {
    const r = await fetch('/api/v1/office/letterhead', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ letterhead: draft.letterhead }) }).catch(() => null);
    if (r?.ok) {
      setCompanyLetterhead(draft.letterhead);
      toast('Company letterhead saved for every document');
    } else toast('Could not save the letterhead', 'err');
  };

  const lhField = (k: keyof LetterheadInfo, label: string) => (
    <label key={k} className="grid gap-1 text-[11.5px] font-semibold text-[var(--bw-muted)]">
      {label}
      <input value={draft.letterhead[k]} onChange={(e) => up({ letterhead: { ...draft.letterhead, [k]: e.target.value } })} className={`${inputCls} h-9`} />
    </label>
  );

  const box = 'rounded-2xl bg-[var(--bw-card)] p-3 shadow-[inset_0_0_0_1px_var(--bw-line)]';

  return (
    <div className="fixed inset-0 z-[150] flex flex-col bg-[var(--bw-bg)] no-print" role="dialog" aria-modal="true" aria-label="Review document before sending">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--bw-line)] bg-[var(--bw-card)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--bw-muted)]">Review before sending or downloading</div>
          <div className="truncate text-[15px] font-semibold text-[var(--bw-ink)]">{draft.title}</div>
        </div>
        <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bw-line-strong)] px-3 py-1.5 text-xs font-semibold">
          <input type="checkbox" checked={draft.hideBanks} onChange={(e) => up({ hideBanks: e.target.checked })} /> Hide bank names (Bank A/B/C)
        </label>
        {(
          [
            ['word', 'Word', FileText],
            ['print', 'Print / PDF', Printer],
            ['jpeg', 'JPEG', Image],
          ] as const
        ).map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => void finish(k)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border-0 px-4 text-[12.5px] font-semibold ${k === kind ? 'bg-[var(--bw-primary)] text-white' : 'bg-[var(--bw-soft)] text-[var(--bw-ink)]'}`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
        <button type="button" onClick={() => setDraft(null)} aria-label="Close" className="grid size-9 place-items-center rounded-full border-0 bg-[var(--bw-soft)]">
          <X size={16} />
        </button>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden p-4 lg:grid-cols-[minmax(340px,460px)_1fr]">
        <div className="grid content-start gap-3 overflow-y-auto pe-1 text-[12.5px]">
          <div className={box}>
            <b className="mb-2 block text-[13px]">Page</b>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['letterhead', 'Letterhead'],
                  ['watermark', 'Watermark'],
                  ['footer', 'Footer'],
                  ['confidential', 'Confidential note'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={draft.options[k]} onChange={(e) => up({ options: { ...draft.options, [k]: e.target.checked } })} /> {label}
                </label>
              ))}
            </div>
          </div>

          <div className={`${box} grid gap-2`}>
            <b className="text-[13px]">Heading</b>
            <label className="grid gap-1 text-[11.5px] font-semibold text-[var(--bw-muted)]">
              Title
              <input value={draft.title} onChange={(e) => up({ title: e.target.value })} className={inputCls} />
            </label>
            <Line label="Label above title" value={draft.badge} onChange={(v) => up({ badge: v })} on={draft.show.badge} onToggle={() => showFlip('badge')} />
            <Line label="Subtitle" value={draft.subtitle} onChange={(v) => up({ subtitle: v })} on={draft.show.subtitle} onToggle={() => showFlip('subtitle')} />
            <Line label="Reference" value={draft.reference} onChange={(v) => up({ reference: v })} on={draft.show.reference} onToggle={() => showFlip('reference')} />
            <label className="grid gap-1 text-[11.5px] font-semibold text-[var(--bw-muted)]">
              File name
              <input value={draft.filename} onChange={(e) => up({ filename: e.target.value })} className={inputCls} />
            </label>
          </div>

          {draft.meta.length > 0 && (
            <div className={box}>
              <b className="mb-2 block text-[13px]">Summary</b>
              <RowsEditor rows={draft.meta} onChange={(meta) => up({ meta })} />
            </div>
          )}

          {draft.sections.map((s, i) => (
            <div key={i} className={`${box} grid gap-2 ${s.on ? '' : 'opacity-60'}`}>
              <div className="flex items-center gap-1.5">
                <Toggle on={s.on} onClick={() => setSec(i, { on: !s.on })} label="section" />
                <input value={s.heading} onChange={(e) => setSec(i, { heading: e.target.value })} aria-label="Section heading" className={`${inputCls} h-9 flex-1 font-semibold`} />
                <button type="button" aria-label="Move up" onClick={() => moveSec(i, -1)} className="grid size-8 place-items-center rounded-full border-0 bg-transparent"><ArrowUp size={13} /></button>
                <button type="button" aria-label="Move down" onClick={() => moveSec(i, 1)} className="grid size-8 place-items-center rounded-full border-0 bg-transparent"><ArrowDown size={13} /></button>
                <button type="button" aria-label="Delete section" onClick={() => up({ sections: draft.sections.filter((_, j) => j !== i) })} className="grid size-8 place-items-center rounded-full border-0 bg-transparent text-[var(--bw-danger)]"><Trash2 size={13} /></button>
              </div>
              {s.on && (
                <>
                  <textarea rows={s.text ? 3 : 1} value={s.text} placeholder="Text (optional)" onChange={(e) => setSec(i, { text: e.target.value })} className={`${inputCls} h-auto py-2`} />
                  <RowsEditor rows={s.rows} onChange={(rows) => setSec(i, { rows })} />
                </>
              )}
            </div>
          ))}
          <button type="button" onClick={() => up({ sections: [...draft.sections, { heading: 'New section', text: '', rows: [], on: true }] })} className="inline-flex w-fit items-center gap-1 rounded-full border-0 bg-[var(--bw-primary-tint)] px-3 py-1.5 text-[12px] font-semibold text-[var(--bw-primary-ink)]">
            <Plus size={12} /> Add section
          </button>

          <div className={`${box} grid gap-2`}>
            <Line label="Letter / body text" value={draft.bodyText} onChange={(v) => up({ bodyText: v })} on={draft.show.body} onToggle={() => showFlip('body')} area />
            <Line label="Signed by" value={draft.sealedBy} onChange={(v) => up({ sealedBy: v })} on={draft.show.seal} onToggle={() => showFlip('seal')} />
          </div>

          {draft.options.letterhead && (
            <div className={`${box} grid gap-2`}>
              <b className="text-[13px]">Letterhead details</b>
              {lhField('company', 'Company')}
              {lhField('tagline', 'Tagline')}
              {lhField('address', 'Address')}
              <div className="grid grid-cols-2 gap-2">
                {lhField('phone', 'Phone')}
                {lhField('email', 'Email')}
                {lhField('web', 'Website')}
                {lhField('licence', 'Licence / TRN')}
              </div>
              {owner && (
                <button type="button" onClick={() => void saveLetterhead()} className="inline-flex w-fit items-center gap-1 rounded-full border-0 bg-[var(--bw-soft)] px-3 py-1.5 text-[12px] font-semibold">
                  <Save size={12} /> Save as company letterhead
                </button>
              )}
            </div>
          )}
          <p className="m-0 text-[11.5px] text-[var(--bw-muted)]">
            <Download size={11} className="me-1 inline" />
            Changes here apply to this copy only. Hidden parts are left out of the file.
          </p>
        </div>

        <div className="min-h-[60vh] overflow-hidden rounded-2xl bg-[#e9ebe9] p-3 shadow-[inset_0_0_0_1px_var(--bw-line)]">
          <iframe title="Document preview" srcDoc={html} className="h-full w-full rounded-xl border-0 bg-white" sandbox="allow-same-origin" />
        </div>
      </div>
    </div>
  );
}
