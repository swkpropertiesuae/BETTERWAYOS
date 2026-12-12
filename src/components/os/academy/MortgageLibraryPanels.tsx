'use client';

import React from 'react';
import { Download, FileText, Languages } from '@/components/ui/icons';
import library from '@/lib/academy/mortgage-academy-library.json';

const BASE = '/academy/library/';

type Deck = { id: string; track: string; title: string; subtitle: string; level: string; slides: { title: string; bullets: string[] }[] };
type Book = { id: string; title: string; subtitle: string; chapters: { title: string }[] };

function DownloadCard({ href, title, sub, meta }: { href: string; title: string; sub: string; meta: string }) {
  return (
    <a href={href} download className="bw-card p-5 flex items-start gap-4 hover:border-[var(--bw-gold)] transition">
      <span className="mt-1 text-[var(--bw-emerald)]"><Download size={20} /></span>
      <span className="space-y-1">
        <span className="block text-sm font-extrabold">{title}</span>
        <span className="block text-xs text-[var(--bw-muted)]">{sub}</span>
        <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--bw-gold)]">{meta}</span>
      </span>
    </a>
  );
}

/** Branded PPT decks and PDF books built by scripts/build-academy-library.py. */
export function MortgageLibraryPanel() {
  const decks = library.decks as Deck[];
  const books = library.books as Book[];
  return (
    <div className="space-y-10">
      <p className="text-sm text-[var(--bw-muted)] max-w-3xl">
        Betterway&apos;s own training material. Open a deck in PowerPoint or Keynote to present it, or download a book to read offline.
        Confirm current CBUAE, DLD and bank rules before quoting any figure to a client.
      </p>
      <section className="space-y-4">
        <h2 className="text-base font-extrabold flex items-center gap-2"><FileText size={16} /> Training decks ({decks.length})</h2>
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {decks.map((d) => (
            <DownloadCard key={d.id} href={`${BASE}${d.id}.pptx`} title={d.title} sub={d.subtitle} meta={`${d.track} · ${d.level} · ${d.slides.length + 1} slides`} />
          ))}
        </div>
      </section>
      <section className="space-y-4">
        <h2 className="text-base font-extrabold flex items-center gap-2"><FileText size={16} /> Books ({books.length + 1})</h2>
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
          {books.map((b) => (
            <DownloadCard key={b.id} href={`${BASE}${b.id}.pdf`} title={b.title} sub={b.subtitle} meta={`PDF · ${b.chapters.length} chapters`} />
          ))}
          <DownloadCard href={`${BASE}client-phrasebook.pdf`} title="Client Phrasebook" sub="25 key phrases in English, Arabic, Hindi, Urdu and Russian" meta="PDF · roman letters" />
        </div>
      </section>
    </div>
  );
}

type Phrase = { en: string; ar: string; arRoman: string; hiRoman: string; urRoman: string; ru: string };

/** Phrasebook for client conversations. Native-speaker review is advised before use in writing. */
export function MortgagePhrasebookPanel() {
  const rows = library.phrasebook as Phrase[];
  const [q, setQ] = React.useState('');
  const shown = rows.filter((r) => !q || r.en.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 justify-between">
        <p className="text-sm text-[var(--bw-muted)] max-w-2xl flex items-start gap-2">
          <Languages size={16} className="mt-0.5 shrink-0" />
          Greet in the client&apos;s language, then continue in the one they prefer. Have a native speaker check any phrase before sending it in writing.
        </p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search phrases" aria-label="Search phrases" className="bw-input max-w-xs" />
      </div>
      <div className="grid md:grid-cols-2 gap-5">
        {shown.map((r) => (
          <div key={r.en} className="bw-card p-5 space-y-3">
            <div className="text-sm font-extrabold">{r.en}</div>
            <div dir="rtl" lang="ar" className="text-lg text-right">{r.ar}</div>
            <dl className="text-xs space-y-1.5 text-[var(--bw-muted)]">
              <div><dt className="inline font-bold">Arabic: </dt><dd className="inline">{r.arRoman}</dd></div>
              <div><dt className="inline font-bold">Hindi: </dt><dd className="inline">{r.hiRoman}</dd></div>
              <div><dt className="inline font-bold">Urdu: </dt><dd className="inline">{r.urRoman}</dd></div>
              <div><dt className="inline font-bold">Russian: </dt><dd className="inline" lang="ru">{r.ru}</dd></div>
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}
