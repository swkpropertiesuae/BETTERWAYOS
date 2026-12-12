'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  FileBadge2,
  FileText,
  HandCoins,
  Lightbulb,
  ListChecks,
  MessageSquare,
  Printer,
  Languages,
  Download,
  Search,
  ShieldCheck,
  Video,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { PageHeader, StatusPill, fmtAed } from '@/components/os/UiKit';
import { SubFeatureTabs, type SubFeatureItem } from '@/components/os/SubFeatureTabs';
import { useUrlTab } from '@/lib/use-url-tab';
import {
  ACADEMY_MODULES,
  CORPORATE_WORKBOOK_SHEETS,
  ENCYCLOPEDIA_ARTICLES,
  JARGONS_DICTIONARY,
  MORTGAGE_FORMULAS,
  STAFF_ROLE_CHECKLISTS,
} from '@/lib/academy/betterway-academy-data';
import {
  FreeCertifiedCoursesPanel,
  ObjectionAndDealLabsPanel,
  SalesVideoClassPanel,
  SharedCommissionLabPanel,
} from '@/components/os/academy/SalesAcademySuite';
import { MortgageLibraryPanel, MortgagePhrasebookPanel } from '@/components/os/academy/MortgageLibraryPanels';

type AcademyTab =
  | 'sales-class'
  | 'objection-lab'
  | 'commission-lab'
  | 'free-certs'
  | 'academy'
  | 'encyclopedia'
  | 'jargons'
  | 'formulas'
  | 'checklists'
  | 'workbook'
  | 'library'
  | 'language';

const ACADEMY_TABS: ReadonlyArray<SubFeatureItem<AcademyTab>> = [
  { id: 'sales-class', num: '01', label: 'Sales Video Class (6 HD)', icon: Video },
  { id: 'objection-lab', num: '02', label: 'Objection & Deal Labs', icon: MessageSquare },
  { id: 'commission-lab', num: '03', label: 'Shared Commission Lab', icon: HandCoins },
  { id: 'free-certs', num: '04', label: 'Free Certified Courses (18)', icon: FileBadge2 },
  { id: 'academy', num: '05', label: 'Core Modules (8)', icon: Award },
  { id: 'encyclopedia', num: '06', label: 'Encyclopedia', icon: BookOpen },
  { id: 'jargons', num: '07', label: 'Jargons (68)', icon: Lightbulb },
  { id: 'formulas', num: '08', label: 'Formulas & Sandbox', icon: Calculator },
  { id: 'checklists', num: '09', label: 'Staff Checklists', icon: ListChecks },
  { id: 'workbook', num: '10', label: 'Master Workbook', icon: FileText },
  { id: 'library', num: '11', label: 'Decks & Books', icon: Download },
  { id: 'language', num: '12', label: 'Client Languages', icon: Languages },
];

const PROGRESS_KEY_PREFIX = 'bw_academy_completed_v1';
const CHECKLIST_KEY_PREFIX = 'bw_role_checklist_ticks_v1';
const VALID_ACADEMY_MODULE_IDS = new Set(ACADEMY_MODULES.map((m) => m.id));

export default function AcademyPage() {
  const { user } = useOs();
  const userScope = user?.id || 'guest';
  const progressKey = `${PROGRESS_KEY_PREFIX}:${userScope}`;
  const checklistKey = `${CHECKLIST_KEY_PREFIX}:${userScope}`;
  const [tab, setTab] = useUrlTab<AcademyTab>(ACADEMY_TABS.map((t) => t.id), 'sales-class');
  const [activeModId, setActiveModId] = useState(ACADEMY_MODULES[0].id);
  const [completedMods, setCompletedMods] = useState<string[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});

  // Encyclopedia & Jargons filters
  const [encCategory, setEncCategory] = useState<string>('ALL');
  const [encQuery, setEncQuery] = useState('');
  const [jargonCat, setJargonCat] = useState<string>('ALL');
  const [jargonQuery, setJargonQuery] = useState('');

  // Role checklist state
  const [selectedRoleKey, setSelectedRoleKey] = useState(STAFF_ROLE_CHECKLISTS[0].roleKey);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  // Interactive Live Formula Sandbox inputs
  const [sandboxSalary, setSandboxSalary] = useState(42_000);
  const [sandboxLoan, setSandboxLoan] = useState(2_800_000);
  const [sandboxRate, setSandboxRate] = useState(3.99);
  const [sandboxYears, setSandboxYears] = useState(25);
  const [sandboxCardLimits, setSandboxCardLimits] = useState(60_000);
  const [sandboxOtherEmi, setSandboxOtherEmi] = useState(1_500);
  const [sandboxCtoCredits, setSandboxCtoCredits] = useState(6_000_000);
  const [sandboxCtoMargin, setSandboxCtoMargin] = useState(18);
  const [sandboxCtoShare, setSandboxCtoShare] = useState(100);

  useEffect(() => {
    try {
      const savedMods = JSON.parse(localStorage.getItem(progressKey) || '[]');
      setCompletedMods(
        Array.isArray(savedMods)
          ? Array.from(new Set(savedMods.filter((id): id is string => typeof id === 'string' && VALID_ACADEMY_MODULE_IDS.has(id))))
          : [],
      );
      const savedTicks = JSON.parse(localStorage.getItem(checklistKey) || '{}');
      setCheckedItems(savedTicks && typeof savedTicks === 'object' ? savedTicks : {});
    } catch {
      setCompletedMods([]);
      setCheckedItems({});
    }
  }, [progressKey, checklistKey]);

  function toggleCompleteMod(modId: string) {
    setCompletedMods((prev) => {
      const next = prev.includes(modId) ? prev.filter((x) => x !== modId) : [...prev, modId];
      try {
        localStorage.setItem(progressKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function toggleChecklistTick(key: string) {
    setCheckedItems((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(checklistKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const activeModule = ACADEMY_MODULES.find((m) => m.id === activeModId) ?? ACADEMY_MODULES[0];
  const progressPct =
    ACADEMY_MODULES.length > 0
      ? Math.min(100, Math.round((completedMods.length / ACADEMY_MODULES.length) * 100))
      : 0;

  const filteredEnc = useMemo(() => {
    const q = encQuery.trim().toLowerCase();
    return ENCYCLOPEDIA_ARTICLES.filter((a) => {
      if (encCategory !== 'ALL' && a.category !== encCategory) return false;
      if (!q) return true;
      return a.title.toLowerCase().includes(q) || a.tldr.toLowerCase().includes(q) || a.body.join(' ').toLowerCase().includes(q);
    });
  }, [encCategory, encQuery]);

  const filteredJargons = useMemo(() => {
    const q = jargonQuery.trim().toLowerCase();
    return JARGONS_DICTIONARY.filter((j) => {
      if (jargonCat !== 'ALL' && j.category !== jargonCat) return false;
      if (!q) return true;
      return (
        j.term.toLowerCase().includes(q) ||
        j.fullName.toLowerCase().includes(q) ||
        j.plainMeaning.toLowerCase().includes(q)
      );
    });
  }, [jargonCat, jargonQuery]);

  const activeChecklist =
    STAFF_ROLE_CHECKLISTS.find((c) => c.roleKey === selectedRoleKey) ?? STAFF_ROLE_CHECKLISTS[0];

  // Live Sandbox calculations
  const calcSandbox = useMemo(() => {
    const safePos = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
    const loan = safePos(sandboxLoan);
    const rate = safePos(sandboxRate);
    const yrs = Math.max(1, Math.min(25, Number.isFinite(sandboxYears) && sandboxYears > 0 ? sandboxYears : 25));
    const salary = safePos(sandboxSalary);
    const calcEmi = (p: number, annualRate: number, y: number) => {
      if (p <= 0) return 0;
      const r = annualRate / 100 / 12;
      const n = Math.max(1, Math.round(y * 12));
      if (r <= 0) return p / n;
      const f = Math.pow(1 + r, n);
      return (p * r * f) / (f - 1);
    };
    const emiToday = calcEmi(loan, rate, yrs);
    const emiStressed = calcEmi(loan, rate + 2, yrs);
    const cardLiability = safePos(sandboxCardLimits) * 0.05;
    const totalMonthlyDebt = emiStressed + safePos(sandboxOtherEmi) + cardLiability;
    const stressedDbrPct = salary > 0 ? (totalMonthlyDebt / salary) * 100 : 0;
    const ctoMonthly = (safePos(sandboxCtoCredits) * (safePos(sandboxCtoMargin) / 100) * (Math.min(100, safePos(sandboxCtoShare)) / 100)) / 12;
    const earlyExitCap = Math.min(loan * 0.01, 10_000) * 1.05;
    return { emiToday, emiStressed, cardLiability, stressedDbrPct, ctoMonthly, earlyExitCap };
  }, [sandboxLoan, sandboxRate, sandboxYears, sandboxCardLimits, sandboxOtherEmi, sandboxSalary, sandboxCtoCredits, sandboxCtoMargin, sandboxCtoShare]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sales · Compliance · Languages · Decks & Books"
        title="Betterway Mortgage"
        accent="Academy"
        subtitle="Our own training for UAE mortgage advisors: sales videos, practice labs, compliance, client languages, branded decks and books."
        actions={
          <div className="flex items-center gap-2">
            <StatusPill label={`Core Modules: ${progressPct}% (${completedMods.length}/${ACADEMY_MODULES.length})`} tone="emerald" />
            <button
              type="button"
              onClick={() => window.print()}
              className="bw-btn bw-btn-outline text-xs py-2 min-h-[36px] no-print"
            >
              <Printer size={13} /> Print Guide / Certificate
            </button>
          </div>
        }
      />

      <SubFeatureTabs sectionTitle="Mortgage Academy" items={ACADEMY_TABS} activeId={tab} onSelect={setTab} visible />

      {tab === 'library' && <MortgageLibraryPanel />}
      {tab === 'language' && <MortgagePhrasebookPanel />}

      {/* 01 SALES VIDEO CLASS (6 HD LESSONS + CAPSTONE EXAM) */}
      {tab === 'sales-class' && <SalesVideoClassPanel />}

      {/* 02 OBJECTION SIMULATOR (12) + INTERACTIVE DEAL LABS (5) */}
      {tab === 'objection-lab' && <ObjectionAndDealLabsPanel />}

      {/* 03 ALL-STAFF SHARED COMMISSION LAB */}
      {tab === 'commission-lab' && <SharedCommissionLabPanel />}

      {/* 04 18 VERIFIED FREE CERTIFIED COURSES */}
      {tab === 'free-certs' && <FreeCertifiedCoursesPanel />}

      {/* 05 SELF-LEARNING CORE MODULES (8) */}
      {tab === 'academy' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 space-y-2.5">
            <div className="bw-card p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-extrabold">
                <span>Your Self-Learning Mastery</span>
                <span className="font-mono-num text-[var(--bw-emerald)]">{progressPct}%</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--bw-soft)] overflow-hidden">
                <div className="h-full bg-[var(--bw-emerald)] transition-all" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="text-[11px] text-[var(--bw-muted)]">
                Complete all 8 plain-English modules &amp; 24 quiz checks to earn Betterway Advisor Certification.
              </div>
            </div>

            {ACADEMY_MODULES.map((m) => {
              const done = completedMods.includes(m.id);
              const isSel = m.id === activeModule.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveModId(m.id)}
                  className={`w-full text-left rounded-2xl border p-3.5 transition cursor-pointer flex items-start gap-3 ${
                    isSel
                      ? 'border-[var(--bw-gold)] bg-[var(--bw-card)] shadow-xs ring-1 ring-[var(--bw-gold)]/35'
                      : 'border-[var(--bw-line)] bg-[var(--bw-card)]/75 hover:border-[var(--bw-primary)]/40'
                  }`}
                >
                  <span
                    className={`size-8 rounded-xl flex items-center justify-center font-mono-num text-xs font-extrabold shrink-0 ${
                      done ? 'bg-[var(--bw-emerald)] text-white' : 'bg-[var(--bw-soft)] text-[var(--bw-ink)]'
                    }`}
                  >
                    {done ? '✓' : m.number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-[var(--bw-ink)] leading-snug">{m.title}</div>
                    <div className="text-[10.5px] text-[var(--bw-muted)] mt-0.5">
                      {m.level} · {m.durationMin} min read · {m.quiz.length} Quiz Qs
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 bw-card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--bw-line)] pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-xs font-extrabold text-[var(--bw-gold-ink)]">MODULE {activeModule.number}</span>
                  <StatusPill label={activeModule.level} tone={activeModule.level === 'Foundation' ? 'emerald' : 'gold'} />
                  <span className="text-xs text-[var(--bw-muted)]">{activeModule.durationMin} min self-study</span>
                </div>
                <h2 className="font-display text-xl font-extrabold text-[var(--bw-ink)]">{activeModule.title}</h2>
                <p className="text-xs text-[var(--bw-muted)]">{activeModule.summary}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleCompleteMod(activeModule.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  completedMods.includes(activeModule.id)
                    ? 'bg-[var(--bw-emerald)] text-white'
                    : 'bg-[var(--bw-panel)] text-white'
                }`}
              >
                <CheckCircle2 size={14} />
                {completedMods.includes(activeModule.id) ? 'Completed ✓' : 'Mark Module Complete'}
              </button>
            </div>

            {/* Key Takeaways */}
            <div className="rounded-xl bg-[var(--bw-primary-tint)]/60 border border-[var(--bw-primary-line)]/40 p-4 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--bw-primary-ink)]">
                3 Things To Remember Forever
              </div>
              <ul className="space-y-1.5 text-xs text-[var(--bw-ink)]">
                {activeModule.keyTakeaways.map((k) => (
                  <li key={k} className="flex items-start gap-2">
                    <CheckCircle2 size={14} className="text-[var(--bw-emerald)] shrink-0 mt-0.5" />
                    <span>{k}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Plain-English Guide */}
            <div className="space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--bw-muted)]">Plain-English Explanation</h3>
              {activeModule.plainEnglishGuide.map((para, i) => (
                <p key={i} className="text-[13.5px] leading-relaxed text-[var(--bw-ink)]">
                  {para}
                </p>
              ))}
            </div>

            {/* Real Dubai Example */}
            <div className="rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold)]/10 p-4 text-xs space-y-1">
              <div className="font-extrabold uppercase tracking-wider text-[var(--bw-gold-ink)] text-[10.5px]">
                Real Dubai Example
              </div>
              <p className="text-[13px] leading-relaxed text-[var(--bw-ink)]">{activeModule.realExample}</p>
            </div>

            {/* Interactive Self-Check Quiz */}
            <div className="space-y-3 pt-2 border-t border-[var(--bw-line)]">
              <h3 className="text-sm font-extrabold flex items-center gap-1.5">
                <ClipboardCheck size={15} className="text-[var(--bw-emerald)]" /> Quick Self-Check Quiz
              </h3>
              {activeModule.quiz.map((q, qi) => {
                const picked = quizAnswers[q.id];
                const answered = picked !== undefined;
                const isRight = picked === q.correctIndex;
                return (
                  <div key={q.id} className="rounded-xl border border-[var(--bw-line)] p-4 space-y-2.5 text-xs">
                    <div className="font-bold text-[13px] text-[var(--bw-ink)]">
                      {qi + 1}. {q.question}
                    </div>
                    <div className="space-y-1.5">
                      {q.options.map((opt, oi) => {
                        const isPicked = picked === oi;
                        const showCorrect = answered && oi === q.correctIndex;
                        const showWrong = answered && isPicked && !isRight;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setQuizAnswers((p) => ({ ...p, [q.id]: oi }))}
                            className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition cursor-pointer ${
                              showCorrect
                                ? 'border-[var(--bw-emerald)] bg-[var(--bw-primary-tint)] font-bold text-[var(--bw-primary-ink)]'
                                : showWrong
                                  ? 'border-[var(--bw-danger)] bg-[var(--bw-danger-tint)] text-[var(--bw-danger)] font-semibold'
                                  : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/50 hover:border-[var(--bw-gold)]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {answered && (
                      <div className={`text-[11.5px] font-semibold ${isRight ? 'text-[var(--bw-emerald)]' : 'text-[var(--bw-danger)]'}`}>
                        {isRight ? 'Correct! ' : 'Not quite — '}
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 02 ENCYCLOPEDIA */}
      {tab === 'encyclopedia' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'CBUAE Rules', 'Underwriting', 'Islamic Finance', 'DLD & Closing', 'Refinance & Equity', 'Compliance'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setEncCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    encCategory === cat ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-panel)]' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
              <input
                value={encQuery}
                onChange={(e) => setEncQuery(e.target.value)}
                placeholder="Search encyclopedia…"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] pl-9 pr-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {filteredEnc.map((art) => (
              <article key={art.id} className="bw-card p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <StatusPill label={art.category} tone="gold" />
                  <span className="font-mono-num text-[10.5px] text-[var(--bw-muted)]">{art.id.toUpperCase()}</span>
                </div>
                <h3 className="font-display text-base font-extrabold text-[var(--bw-ink)]">{art.title}</h3>
                <div className="rounded-xl bg-[var(--bw-soft)] border border-[var(--bw-line)] p-3 text-xs font-semibold text-[var(--bw-ink)]">
                  <strong>In 1 sentence:</strong> {art.tldr}
                </div>
                <div className="space-y-2 text-xs text-[var(--bw-muted)] leading-relaxed">
                  {art.body.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}
                </div>
                <div className="pt-2 border-t border-[var(--bw-line)] text-[11.5px] text-[var(--bw-primary-ink)] font-semibold flex items-start gap-1.5">
                  <ShieldCheck size={14} className="shrink-0 mt-0.5 text-[var(--bw-emerald)]" />
                  <span>Advisor Pro-Tip: {art.advisorTip}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* 03 JARGONS DICTIONARY */}
      {tab === 'jargons' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'CBUAE & Credit', 'Banking & Rates', 'DLD & Property', 'Islamic', 'Betterway OS'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setJargonCat(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    jargonCat === cat ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-panel)]' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
              <input
                value={jargonQuery}
                onChange={(e) => setJargonQuery(e.target.value)}
                placeholder="Type any acronym (LTV, DBR, FOL, Oqood…)"
                className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] pl-9 pr-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredJargons.map((j) => (
              <div key={j.term} className="bw-card p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-extrabold text-[var(--bw-ink)]">{j.term}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--bw-soft)] text-[10px] font-bold text-[var(--bw-muted)]">
                    {j.category}
                  </span>
                </div>
                <div className="text-[11px] font-bold text-[var(--bw-gold-ink)]">{j.fullName}</div>
                <p className="text-[12.5px] leading-relaxed text-[var(--bw-ink)]">{j.plainMeaning}</p>
                <div className="text-[11px] text-[var(--bw-muted)] border-t border-[var(--bw-line)] pt-2">
                  <strong>Example:</strong> {j.example}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 04 FORMULAS & LIVE INTERACTIVE SANDBOX */}
      {tab === 'formulas' && (
        <div className="space-y-6">
          {/* Interactive Live Formula Playground */}
          <div className="bw-glossy-black p-6 text-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-soft)]">
                  Interactive Practice Sandbox — Change Any Number Live
                </div>
                <h3 className="font-display text-lg font-extrabold">Live UAE CBUAE DBR, CTO &amp; Early-Exit Playground</h3>
              </div>
              <StatusPill
                label={calcSandbox.stressedDbrPct <= 50 ? `DBR ${calcSandbox.stressedDbrPct.toFixed(1)}% · PASS` : `DBR ${calcSandbox.stressedDbrPct.toFixed(1)}% · EXCEEDS 50%`}
                tone={calcSandbox.stressedDbrPct <= 50 ? 'emerald' : 'red'}
              />
            </div>
            <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-300 uppercase font-bold">Monthly Salary (AED)</span>
                <input type="number" value={sandboxSalary} onChange={(e) => setSandboxSalary(Number(e.target.value) || 0)} className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 font-mono-num text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-300 uppercase font-bold">Loan Amount (AED)</span>
                <input type="number" value={sandboxLoan} onChange={(e) => setSandboxLoan(Number(e.target.value) || 0)} className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 font-mono-num text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-300 uppercase font-bold">Rate % / Tenure Yrs</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="number" step="0.05" value={sandboxRate} onChange={(e) => setSandboxRate(Number(e.target.value) || 0)} className="w-full rounded-xl bg-white/10 border border-white/15 px-2 py-2 font-mono-num text-white" />
                  <input type="number" value={sandboxYears} onChange={(e) => setSandboxYears(Number(e.target.value) || 1)} className="w-full rounded-xl bg-white/10 border border-white/15 px-2 py-2 font-mono-num text-white" />
                </div>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-300 uppercase font-bold">Total Card Limits</span>
                <input type="number" value={sandboxCardLimits} onChange={(e) => setSandboxCardLimits(Number(e.target.value) || 0)} className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 font-mono-num text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-300 uppercase font-bold">Other EMIs (AED)</span>
                <input type="number" value={sandboxOtherEmi} onChange={(e) => setSandboxOtherEmi(Number(e.target.value) || 0)} className="w-full rounded-xl bg-white/10 border border-white/15 px-3 py-2 font-mono-num text-white" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-300 uppercase font-bold">12M CTO / Margin%</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <input type="number" value={sandboxCtoCredits} onChange={(e) => setSandboxCtoCredits(Number(e.target.value) || 0)} className="w-full rounded-xl bg-white/10 border border-white/15 px-2 py-2 font-mono-num text-white" />
                  <input type="number" value={sandboxCtoMargin} onChange={(e) => setSandboxCtoMargin(Number(e.target.value) || 0)} className="w-full rounded-xl bg-white/10 border border-white/15 px-2 py-2 font-mono-num text-white" />
                </div>
              </label>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-white/12 text-xs">
              <div className="rounded-xl bg-white/8 p-3">
                <div className="text-[10px] text-slate-300 uppercase">EMI Today ({sandboxRate}%)</div>
                <div className="font-mono-num text-base font-extrabold text-white">{fmtAed(Math.round(calcSandbox.emiToday))}/mo</div>
              </div>
              <div className="rounded-xl bg-white/8 p-3">
                <div className="text-[10px] text-slate-300 uppercase">Stressed EMI (+2%)</div>
                <div className="font-mono-num text-base font-extrabold text-[var(--bw-gold-soft)]">{fmtAed(Math.round(calcSandbox.emiStressed))}/mo</div>
              </div>
              <div className="rounded-xl bg-white/8 p-3">
                <div className="text-[10px] text-slate-300 uppercase">5% Credit Card Hit</div>
                <div className="font-mono-num text-base font-extrabold text-white">{fmtAed(Math.round(calcSandbox.cardLiability))}/mo</div>
              </div>
              <div className="rounded-xl bg-white/8 p-3">
                <div className="text-[10px] text-slate-300 uppercase">CTO Qualifying Income</div>
                <div className="font-mono-num text-base font-extrabold text-[var(--bw-primary-bright)]">{fmtAed(Math.round(calcSandbox.ctoMonthly))}/mo</div>
              </div>
              <div className="rounded-xl bg-white/8 p-3">
                <div className="text-[10px] text-slate-300 uppercase">Max Early Exit (+VAT)</div>
                <div className="font-mono-num text-base font-extrabold text-white">{fmtAed(Math.round(calcSandbox.earlyExitCap))}</div>
              </div>
            </div>
          </div>

          {/* All 9 Core Formulas */}
          <div className="grid md:grid-cols-2 gap-4">
            {MORTGAGE_FORMULAS.map((f) => (
              <div key={f.id} className="bw-card p-5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-extrabold text-[var(--bw-ink)]">{f.name}</h3>
                  <StatusPill label={f.category} tone="navy" />
                </div>
                <p className="text-[var(--bw-muted)]">{f.plainExplanation}</p>
                <div className="rounded-xl bg-[#070E1A] text-[var(--bw-gold-soft)] p-3 font-mono-num text-[11.5px] leading-relaxed">
                  {f.formulaText}
                </div>
                <div className="rounded-xl bg-[var(--bw-soft)] p-3 text-[var(--bw-ink)]">
                  <strong>Worked Dubai Example:</strong> {f.workedExample}
                </div>
                <div className="text-[11px] font-semibold text-[var(--bw-danger)]">Watch Out: {f.watchOut}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 05 ROLE CHECKLISTS */}
      {tab === 'checklists' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {STAFF_ROLE_CHECKLISTS.map((r) => (
              <button
                key={r.roleKey}
                type="button"
                onClick={() => setSelectedRoleKey(r.roleKey)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                  selectedRoleKey === r.roleKey
                    ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-panel)]'
                    : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
                }`}
              >
                {r.roleTitle}
              </button>
            ))}
          </div>

          <div className="bw-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bw-line)] pb-4">
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-ink)]">
                  Official Staff Operating Checklist · {activeChecklist.owner}
                </div>
                <h2 className="font-display text-xl font-extrabold text-[var(--bw-ink)]">{activeChecklist.roleTitle}</h2>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="bw-btn bw-btn-outline text-xs py-1.5 px-3 no-print"
              >
                <Printer size={13} /> Print Role Checklist
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-4 text-xs">
              {(
                [
                  ['morning', '1. Morning Kickoff (09:00 GST)'],
                  ['perDeal', '2. Per-Case / Per-Task Discipline'],
                  ['endOfDay', '3. End-of-Day Close (Before QR Check-Out)'],
                  ['weekly', '4. Weekly Audit & Growth'],
                ] as const
              ).map(([bucket, heading]) => (
                <div key={bucket} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/45 p-4 space-y-2.5">
                  <div className="font-extrabold text-[13px] text-[var(--bw-ink)] flex items-center gap-1.5">
                    <CheckSquare size={14} className="text-[var(--bw-emerald)]" /> {heading}
                  </div>
                  <div className="space-y-2">
                    {activeChecklist.cadence[bucket].map((item, idx) => {
                      const key = `${activeChecklist.roleKey}:${bucket}:${idx}`;
                      const checked = Boolean(checkedItems[key]);
                      return (
                        <label
                          key={key}
                          className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                            checked
                              ? 'bg-[var(--bw-primary-tint)]/60 border-[var(--bw-primary-line)]/40 line-through opacity-75'
                              : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleChecklistTick(key)}
                            className="mt-0.5 accent-[#0E6954]"
                          />
                          <span className="leading-snug">{item}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 06 MASTER CORPORATE WORKBOOK */}
      {tab === 'workbook' && (
        <div className="space-y-4">
          <div className="bw-card p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold">Betterway Mortgages Corporate Master Workbook (6 Guided Worksheets)</h2>
              <p className="text-xs text-[var(--bw-muted)]">
                Standardized step-by-step templates for Client Discovery, DBR Rescue, 3-Bank Comparison, Case Login Gate, Bank Mail Reverts, and DLD Trustee Closing.
              </p>
            </div>
            <button type="button" onClick={() => window.print()} className="bw-btn bw-btn-obsidian text-xs py-2 px-4 no-print">
              <Printer size={14} className="text-[var(--bw-gold-soft)]" /> Print Full Workbook
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {CORPORATE_WORKBOOK_SHEETS.map((ws) => (
              <div key={ws.id} className="bw-card p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono-num font-extrabold text-[var(--bw-gold-ink)]">{ws.number}</span>
                  <StatusPill label="Corporate Standard" tone="navy" />
                </div>
                <h3 className="font-display text-base font-extrabold text-[var(--bw-ink)]">{ws.title}</h3>
                <p className="text-[var(--bw-muted)]">{ws.purpose}</p>
                <div className="space-y-1.5 pt-1">
                  {ws.fields.map((field, i) => (
                    <div key={i} className="flex items-start gap-2 rounded-lg bg-[var(--bw-soft)] px-3 py-2 border border-[var(--bw-line)]">
                      <span className="font-mono-num text-[10px] font-bold text-[var(--bw-muted)] mt-0.5">{String(i + 1).padStart(2, '0')}</span>
                      <span>{field}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl bg-[var(--bw-primary-tint)]/60 border border-[var(--bw-primary-line)]/40 p-3 text-[11.5px] font-semibold text-[var(--bw-primary-ink)]">
                  Gate Rule: {ws.completionRule}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
