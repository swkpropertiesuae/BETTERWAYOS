'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileBadge2,
  HandCoins,
  MessageSquare,
  Play,
  Printer,
  Search,
  ShieldCheck,
  Target,
  Trophy,
  Video,
  Zap,
} from '@/components/ui/icons';
import { StatusPill, fmtAed } from '@/components/os/UiKit';
import {
  CAPSTONE_EXAM_QUESTIONS,
  FREE_CERTIFIED_COURSES,
  INTERACTIVE_DEAL_LABS,
  OBJECTION_SIMULATOR_SCENARIOS,
  ROLE_CERTIFICATION_ROADMAPS,
  SALES_CLASS_LESSONS,
} from '@/lib/academy/sales-academy-course';

const VIDEO_DONE_KEY = 'bw_sales_academy_videos_v1';
const EXT_CERT_KEY = 'bw_sales_academy_ext_certs_v1';
const CAPSTONE_KEY = 'bw_sales_academy_capstone_v1';

interface EarnedExternalCert {
  completedAt: string;
  credentialUrl: string;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ============================================================================
 * 1. FULL DIGITAL VIDEO SALES CLASS + CAPSTONE EXAM + CERTIFICATE
 * ========================================================================== */
export function SalesVideoClassPanel() {
  const [activeLessonId, setActiveLessonId] = useState(SALES_CLASS_LESSONS[0].id);
  const [completedLessons, setCompletedLessons] = useState<string[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Capstone certification exam state
  const [showCapstone, setShowCapstone] = useState(false);
  const [capAnswers, setCapAnswers] = useState<Record<string, number>>({});
  const [capResult, setCapResult] = useState<{ score: number; passed: boolean; certCode: string; position: string } | null>(null);
  const [certPosition, setCertPosition] = useState('Mortgage Advisor (Track A — Buyout, Islamic & Sales)');

  useEffect(() => {
    try {
      const savedVids = JSON.parse(localStorage.getItem(VIDEO_DONE_KEY) || '[]');
      if (Array.isArray(savedVids)) setCompletedLessons(savedVids);
      const savedCap = JSON.parse(localStorage.getItem(CAPSTONE_KEY) || 'null');
      if (savedCap && typeof savedCap === 'object' && typeof savedCap.score === 'number') {
        setCapResult(savedCap);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const activeLesson = SALES_CLASS_LESSONS.find((l) => l.id === activeLessonId) ?? SALES_CLASS_LESSONS[0];
  const progressPct = Math.round((completedLessons.length / SALES_CLASS_LESSONS.length) * 100);

  function toggleLessonDone(id: string) {
    setCompletedLessons((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(VIDEO_DONE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function copyScript(id: string, text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
  }

  function downloadLessonSheet() {
    const lines = [
      `BETTERWAY MORTGAGES OS — SALES ACADEMY WORKSHEET`,
      `Lesson ${activeLesson.number}: ${activeLesson.title}`,
      `Level: ${activeLesson.level} | Target Positions: ${activeLesson.targetPositions.join(', ')}`,
      `====================================================================`,
      '',
      'LEARNING OBJECTIVES:',
      ...activeLesson.learningObjectives.map((o, i) => `${i + 1}. ${o}`),
      '',
      'WORD-FOR-WORD SCRIPT:',
      activeLesson.callDialogueTitle,
      activeLesson.callDialogue,
      '',
      'REAL DUBAI CASE BREAKDOWN:',
      `Profile: ${activeLesson.dubaiCaseStudy.profile}`,
      `Challenge: ${activeLesson.dubaiCaseStudy.challenge}`,
      `Betterway Solution: ${activeLesson.dubaiCaseStudy.betterwaySolution}`,
      `Outcome: ${activeLesson.dubaiCaseStudy.financialOutcome}`,
      '',
      'ACTION CHECKLIST:',
      ...activeLesson.worksheetItems.map((w, i) => `[ ] ${i + 1}. ${w}`),
      '',
      'COMPLIANCE RED FLAGS TO AVOID:',
      ...activeLesson.redFlags.map((r) => `- ${r}`),
    ];
    downloadTextFile(`betterway-sales-${activeLesson.slug}-worksheet.txt`, lines.join('\n'));
  }

  function gradeCapstone() {
    let score = 0;
    for (const q of CAPSTONE_EXAM_QUESTIONS) {
      if (capAnswers[q.id] === q.correctIndex) score++;
    }
    const passed = score >= 10;
    const certCode = `BW-SALES-2026-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const result = { score, passed, certCode, position: certPosition };
    setCapResult(result);
    if (passed) {
      try {
        localStorage.setItem(CAPSTONE_KEY, JSON.stringify(result));
      } catch {
        /* ignore */
      }
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Progress & Mode Switch */}
      <div className="bw-glossy-black p-5 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="text-[10.5px] font-bold uppercase tracking-widest text-[var(--bw-gold-soft)]">
            Full Digital Video Sales Class · 6 HD Lessons · Interactive Worksheets · Capstone Certification
          </div>
          <h2 className="font-display text-lg font-extrabold">
            UAE Mortgage Consultative Sales Mastery (Positions-Only Official Curriculum)
          </h2>
          <p className="text-xs text-slate-300">
            Watch all 6 Sovereign HD lessons, drill live Dubai underwriting &amp; objection labs, download action sheets, and pass the 12-question Capstone Exam (≥10/12) for Betterway Sales Certification.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2 text-xs">
            <div className="text-[10px] uppercase text-slate-300">Course Progress</div>
            <div className="font-mono-num font-extrabold text-sm text-[var(--bw-gold-soft)]">
              {progressPct}% ({completedLessons.length}/{SALES_CLASS_LESSONS.length} Videos)
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCapstone((s) => !s)}
            className="px-4 py-2.5 rounded-xl bg-[var(--bw-gold)] text-[#070E1A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trophy size={14} />
            {showCapstone ? 'Back to Video Lessons' : capResult?.passed ? 'View My Certificate ✓' : 'Take Capstone Exam (12 Qs)'}
          </button>
        </div>
      </div>

      {showCapstone ? (
        <div className="bw-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bw-line)] pb-4 no-print">
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-ink)]">
                Official Internal Certification Assessment · Pass Threshold: 10 / 12 (83%)
              </div>
              <h3 className="font-display text-xl font-extrabold text-[var(--bw-ink)]">
                Betterway Certified Mortgage Sales Specialist Exam
              </h3>
            </div>
            <label className="text-xs flex items-center gap-2">
              <span className="font-bold text-[var(--bw-muted)]">Select Position:</span>
              <select
                value={certPosition}
                onChange={(e) => setCertPosition(e.target.value)}
                className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-ink)] px-3 py-2 text-xs font-semibold"
              >
                <option>Mortgage Advisor (Track A — Buyout, Islamic &amp; Sales)</option>
                <option>Mortgage Advisor (Track B — First-Home, Inbound &amp; Leasing)</option>
                <option>Team Manager</option>
                <option>Operations Manager</option>
                <option>IT &amp; Marketing Lead</option>
                <option>HR Manager</option>
              </select>
            </label>
          </div>

          {capResult?.passed && (
            <div className="bw-glossy-black p-6 rounded-2xl border-2 border-[var(--bw-gold)] text-center space-y-3 text-white">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bw-emerald)]/30 border border-[var(--bw-emerald)] text-[11px] font-bold text-[#6EE7B7]">
                <BadgeCheck size={14} /> OFFICIAL CREDENTIAL VERIFIED · {capResult.certCode}
              </div>
              <div className="font-display text-2xl font-extrabold">Certified Betterway Mortgage Sales Specialist</div>
              <div className="text-sm text-slate-200">
                Awarded to Position: <strong className="text-[var(--bw-gold-soft)]">{capResult.position}</strong>
              </div>
              <div className="text-xs text-slate-300 max-w-2xl mx-auto">
                Demonstrated mastery across all 6 Betterway Sales Academy HD Lessons, 2026 UAE CBUAE DBR/LTV underwriting, A.C.E. objection closing, BetterHub zero-conflict B2B growth, mandatory Co-Borrower 1:1 Parity, and the All-Staff Shared Commission Charter. Score: {capResult.score}/{CAPSTONE_EXAM_QUESTIONS.length}.
              </div>
              <div className="pt-2 flex justify-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-[var(--bw-gold)] text-[#070E1A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={13} /> Print / Save Official Certificate
                </button>
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4 no-print">
            {CAPSTONE_EXAM_QUESTIONS.map((q, idx) => (
              <div key={q.id} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/40 p-4 space-y-2.5 text-xs">
                <div className="font-bold text-[13px] text-[var(--bw-ink)]">
                  {idx + 1}. {q.question}
                </div>
                <div className="space-y-1.5">
                  {q.options.map((opt, oi) => {
                    const picked = capAnswers[q.id] === oi;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setCapAnswers((p) => ({ ...p, [q.id]: oi }))}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition cursor-pointer ${
                          picked
                            ? 'border-[var(--bw-emerald)] bg-[var(--bw-primary-tint)] font-bold text-[var(--bw-primary-ink)]'
                            : 'border-[var(--bw-line)] bg-[var(--bw-card)] hover:border-[var(--bw-gold)]'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 no-print">
            <button
              type="button"
              onClick={gradeCapstone}
              className="bw-btn bw-btn-obsidian text-xs py-2.5 px-5 cursor-pointer"
            >
              <Award size={14} className="text-[var(--bw-gold-soft)]" /> Grade Capstone Certification Exam
            </button>
            {capResult && !capResult.passed && (
              <span className="text-xs font-bold text-[var(--bw-danger)]">
                Score: {capResult.score}/{CAPSTONE_EXAM_QUESTIONS.length} — Need ≥ 10/12 to unlock certificate. Review the 6 HD lessons and retry!
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Left Lesson Playlist */}
          <div className="lg:col-span-4 space-y-2.5">
            {SALES_CLASS_LESSONS.map((lesson) => {
              const done = completedLessons.includes(lesson.id);
              const isSel = lesson.id === activeLesson.id;
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => setActiveLessonId(lesson.id)}
                  className={`w-full text-left rounded-2xl border p-3.5 transition cursor-pointer flex items-start gap-3 ${
                    isSel
                      ? 'border-[var(--bw-gold)] bg-[var(--bw-card)] shadow-xs ring-1 ring-[var(--bw-gold)]/40'
                      : 'border-[var(--bw-line)] bg-[var(--bw-card)]/75 hover:border-[var(--bw-primary)]/40'
                  }`}
                >
                  <span
                    className={`size-9 rounded-xl flex items-center justify-center font-mono-num text-xs font-extrabold shrink-0 ${
                      done ? 'bg-[var(--bw-emerald)] text-white' : isSel ? 'bg-[var(--bw-panel)] text-[var(--bw-gold-soft)]' : 'bg-[var(--bw-soft)] text-[var(--bw-ink)]'
                    }`}
                  >
                    {done ? '✓' : lesson.number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-[var(--bw-ink)] leading-snug">{lesson.title}</div>
                    <div className="text-[10.5px] text-[var(--bw-muted)] mt-1 flex items-center gap-1.5">
                      <Video size={11} className="text-[var(--bw-emerald)]" />
                      <span>
                        {lesson.level} · {lesson.durationMin}m study · {lesson.quiz.length} Qs
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Video Player + Full Course Lecture */}
          <div className="lg:col-span-8 bw-card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--bw-line)] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-xs font-extrabold text-[var(--bw-gold-ink)]">
                    SALES CLASS LESSON {activeLesson.number} OF 06
                  </span>
                  <StatusPill label={activeLesson.level} tone={activeLesson.level === 'Foundation' ? 'emerald' : 'gold'} />
                  <span className="text-xs text-[var(--bw-muted)]">{activeLesson.videoDurationLabel}</span>
                </div>
                <h3 className="font-display text-xl font-extrabold text-[var(--bw-ink)]">{activeLesson.title}</h3>
                <p className="text-xs text-[var(--bw-muted)]">{activeLesson.subtitle}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={downloadLessonSheet}
                  className="bw-btn bw-btn-outline text-xs py-2 px-3 cursor-pointer"
                >
                  <Download size={13} /> Download Worksheet
                </button>
                <button
                  type="button"
                  onClick={() => toggleLessonDone(activeLesson.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    completedLessons.includes(activeLesson.id)
                      ? 'bg-[var(--bw-emerald)] text-white'
                      : 'bg-[var(--bw-panel)] text-white'
                  }`}
                >
                  <CheckCircle2 size={14} />
                  {completedLessons.includes(activeLesson.id) ? 'Lesson Completed ✓' : 'Mark Complete'}
                </button>
              </div>
            </div>

            {/* Embedded HD Lesson Video */}
            <div className="rounded-2xl overflow-hidden bg-[#070E1A] border border-[var(--bw-gold)]/40">
              <div className="px-4 py-2 flex items-center justify-between text-[11px] bg-[#070E1A] text-[var(--bw-gold-soft)] font-bold">
                <span className="inline-flex items-center gap-1.5">
                  <Play size={12} /> HD Course Video · {activeLesson.title}
                </span>
                <span className="text-slate-400">Ambient Audio · 16:9 HD</span>
              </div>
              <video
                key={activeLesson.videoUrl}
                controls
                playsInline
                poster={activeLesson.posterUrl}
                className="w-full aspect-video bg-black"
              >
                <source src={activeLesson.videoUrl} type="video/mp4" />
              </video>
            </div>

            {/* Learning Objectives */}
            <div className="rounded-xl bg-[var(--bw-primary-tint)]/60 border border-[var(--bw-primary-line)]/40 p-4 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--bw-primary-ink)]">
                What You Will Master in Lesson {activeLesson.number}
              </div>
              <ul className="space-y-1.5 text-xs text-[var(--bw-ink)]">
                {activeLesson.learningObjectives.map((obj) => (
                  <li key={obj} className="flex items-start gap-2">
                    <Target size={13} className="text-[var(--bw-emerald)] shrink-0 mt-0.5" />
                    <span>{obj}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Deep Written Curriculum */}
            <div className="space-y-4">
              {activeLesson.sections.map((sec) => (
                <div key={sec.heading} className="space-y-2">
                  <h4 className="font-display text-sm font-extrabold text-[var(--bw-ink)]">{sec.heading}</h4>
                  {sec.body.map((p, i) => (
                    <p key={i} className="text-[13px] leading-relaxed text-[var(--bw-ink)]">
                      {p}
                    </p>
                  ))}
                  {sec.bullets && (
                    <ul className="space-y-1.5 pl-1 pt-1">
                      {sec.bullets.map((b, i) => (
                        <li key={i} className="text-xs leading-relaxed text-[var(--bw-muted)] flex items-start gap-2">
                          <span className="text-[var(--bw-emerald)] font-bold mt-0.5">▸</span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>

            {/* Word-for-Word Call / WhatsApp Dialogue */}
            <div className="rounded-2xl bg-[#070E1A] text-white p-5 space-y-2.5 border border-[var(--bw-gold)]/35">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--bw-gold-soft)]">
                  {activeLesson.callDialogueTitle}
                </span>
                <button
                  type="button"
                  onClick={() => copyScript(activeLesson.id, activeLesson.callDialogue)}
                  className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy size={12} /> {copiedId === activeLesson.id ? 'Copied ✓' : 'Copy Script'}
                </button>
              </div>
              <p className="text-[13px] leading-relaxed text-slate-100 italic">{activeLesson.callDialogue}</p>
            </div>

            {/* Real Dubai Case Study + Red Flags */}
            <div className="grid md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold)]/10 p-4 space-y-2">
                <div className="font-extrabold uppercase tracking-wider text-[var(--bw-gold-ink)] text-[10.5px]">
                  Real Dubai Deal Breakdown
                </div>
                <p><strong>Profile:</strong> {activeLesson.dubaiCaseStudy.profile}</p>
                <p><strong>Challenge:</strong> {activeLesson.dubaiCaseStudy.challenge}</p>
                <p><strong>Betterway Solution:</strong> {activeLesson.dubaiCaseStudy.betterwaySolution}</p>
                <p className="font-semibold text-[var(--bw-primary-ink)]"><strong>Outcome:</strong> {activeLesson.dubaiCaseStudy.financialOutcome}</p>
              </div>
              <div className="rounded-xl border border-[var(--bw-danger)]/35 bg-[var(--bw-danger-tint)]/55 p-4 space-y-2">
                <div className="font-extrabold uppercase tracking-wider text-[var(--bw-danger)] text-[10.5px]">
                  Deal-Killing Red Flags to Avoid
                </div>
                <ul className="space-y-1.5 text-[var(--bw-ink)]">
                  {activeLesson.redFlags.map((rf) => (
                    <li key={rf} className="flex items-start gap-2">
                      <span className="text-[var(--bw-danger)] font-bold">✕</span>
                      <span>{rf}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Interactive Lesson Quiz */}
            <div className="space-y-3 pt-3 border-t border-[var(--bw-line)]">
              <h4 className="text-sm font-extrabold flex items-center gap-1.5">
                <ClipboardCheck size={15} className="text-[var(--bw-emerald)]" /> Lesson {activeLesson.number} Mastery Check
              </h4>
              {activeLesson.quiz.map((q, qi) => {
                const picked = quizAnswers[q.id];
                const answered = picked !== undefined;
                const isRight = picked === q.correctIndex;
                return (
                  <div key={q.id} className="rounded-xl border border-[var(--bw-line)] p-4 space-y-2 text-xs">
                    <div className="font-bold text-[13px] text-[var(--bw-ink)]">
                      {qi + 1}. {q.question}
                    </div>
                    <div className="space-y-1.5">
                      {q.options.map((opt, oi) => {
                        const showCorrect = answered && oi === q.correctIndex;
                        const showWrong = answered && picked === oi && !isRight;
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
                        {isRight ? 'Mastery Confirmed! ' : 'Coaching Note — '}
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
    </div>
  );
}

/* ============================================================================
 * 2. INTERACTIVE 12-SCENARIO OBJECTION SIMULATOR + 5 DEAL STRUCTURING LABS
 * ========================================================================== */
export function ObjectionAndDealLabsPanel() {
  const [subMode, setSubMode] = useState<'objections' | 'deals'>('objections');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [activeObjId, setActiveObjId] = useState(OBJECTION_SIMULATOR_SCENARIOS[0].id);
  const [objPicks, setObjPicks] = useState<Record<string, number>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [activeLabId, setActiveLabId] = useState(INTERACTIVE_DEAL_LABS[0].id);
  const [labPicks, setLabPicks] = useState<Record<string, number>>({});

  const filteredObjs = useMemo(
    () => OBJECTION_SIMULATOR_SCENARIOS.filter((o) => catFilter === 'ALL' || o.category === catFilter),
    [catFilter],
  );
  const activeObj = filteredObjs.find((o) => o.id === activeObjId) ?? filteredObjs[0];
  const activeLab = INTERACTIVE_DEAL_LABS.find((l) => l.id === activeLabId) ?? INTERACTIVE_DEAL_LABS[0];

  const masteredObjs = useMemo(() => {
    let count = 0;
    for (const s of OBJECTION_SIMULATOR_SCENARIOS) {
      const idx = objPicks[s.id];
      if (idx !== undefined && s.choices[idx]?.quality === 'master') count++;
    }
    return count;
  }, [objPicks]);

  function copyText(id: string, txt: string) {
    navigator.clipboard.writeText(txt).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1500);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubMode('objections')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold border cursor-pointer inline-flex items-center gap-1.5 ${
              subMode === 'objections' ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-panel)]' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
            }`}
          >
            <MessageSquare size={14} /> 12-Scenario Objection Simulator ({masteredObjs}/12 Mastered)
          </button>
          <button
            type="button"
            onClick={() => setSubMode('deals')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold border cursor-pointer inline-flex items-center gap-1.5 ${
              subMode === 'deals' ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-panel)]' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
            }`}
          >
            <Zap size={14} /> 5 Interactive CBUAE Deal Structuring Labs
          </button>
        </div>
        <StatusPill label="Practice Before Every Client Call" tone="emerald" />
      </div>

      {subMode === 'objections' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'Rate & Bank', 'Timing & EIBOR', 'B2B Agent / Rival', 'Compliance & Process', 'Cash / HNWI'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                  catFilter === c ? 'bg-[var(--bw-emerald)] text-white border-[var(--bw-emerald)]' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-4 space-y-2">
              {filteredObjs.map((o) => {
                const pick = objPicks[o.id];
                const mastered = pick !== undefined && o.choices[pick]?.quality === 'master';
                const sel = o.id === activeObj.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setActiveObjId(o.id)}
                    className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                      sel ? 'border-[var(--bw-gold)] bg-[var(--bw-card)] ring-1 ring-[var(--bw-gold)]/40' : 'border-[var(--bw-line)] bg-[var(--bw-card)]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                      <span className="text-[var(--bw-gold-ink)] uppercase">{o.category}</span>
                      {mastered && <span className="text-[var(--bw-emerald)]">MASTERED ✓</span>}
                    </div>
                    <div className="text-xs font-bold text-[var(--bw-ink)] mt-1 line-clamp-2">{o.objection}</div>
                    <div className="text-[10.5px] text-[var(--bw-muted)] mt-0.5">{o.persona}</div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 bw-card p-6 space-y-4">
              <div className="rounded-2xl bg-[#070E1A] text-white p-5 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-[var(--bw-gold-soft)]">
                  <span>{activeObj.persona}</span>
                  <span>{activeObj.category}</span>
                </div>
                <div className="font-display text-lg font-extrabold leading-snug">{activeObj.objection}</div>
                <p className="text-xs text-slate-300">Context: {activeObj.context}</p>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="font-extrabold uppercase tracking-wider text-[var(--bw-muted)]">
                  Choose Your Response (A.C.E. Simulation):
                </div>
                {activeObj.choices.map((ch, idx) => {
                  const picked = objPicks[activeObj.id] === idx;
                  const revealed = objPicks[activeObj.id] !== undefined;
                  const isMaster = ch.quality === 'master';
                  return (
                    <button
                      key={ch.label}
                      type="button"
                      onClick={() => setObjPicks((p) => ({ ...p, [activeObj.id]: idx }))}
                      className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        revealed && isMaster
                          ? 'border-[var(--bw-emerald)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)]'
                          : picked && !isMaster
                            ? 'border-[var(--bw-danger)] bg-[var(--bw-danger-tint)] text-[var(--bw-danger)]'
                            : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/50 hover:border-[var(--bw-gold)]'
                      }`}
                    >
                      <div className="font-semibold text-[12.5px]">{ch.label}</div>
                      {revealed && (picked || isMaster) && (
                        <div className="text-[11.5px] font-bold">
                          {isMaster ? '★ SOVEREIGN MASTER RESPONSE: ' : ch.quality === 'average' ? '⚠ AVERAGE: ' : '✕ WEAK / RISKY: '}
                          {ch.feedback}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {objPicks[activeObj.id] !== undefined && (
                <div className="rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold)]/10 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold uppercase text-[var(--bw-gold-ink)]">
                      Word-for-Word Winning Betterway Script
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(activeObj.id, activeObj.winningScript)}
                      className="px-2.5 py-1 rounded-lg bg-[var(--bw-panel)] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy size={11} /> {copiedId === activeObj.id ? 'Copied ✓' : 'Copy Script'}
                    </button>
                  </div>
                  <p className="text-[13px] leading-relaxed italic text-[var(--bw-ink)]">{activeObj.winningScript}</p>
                  <div className="pt-1.5 border-t border-[var(--bw-gold-line)]/50 font-semibold text-[var(--bw-primary-ink)]">
                    Key Math / Rule: {activeObj.keyMathOrRule}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 space-y-2">
            {INTERACTIVE_DEAL_LABS.map((lab) => {
              const solved = labPicks[lab.id] === lab.correctIndex;
              const sel = lab.id === activeLab.id;
              return (
                <button
                  key={lab.id}
                  type="button"
                  onClick={() => setActiveLabId(lab.id)}
                  className={`w-full text-left rounded-xl border p-3.5 transition cursor-pointer ${
                    sel ? 'border-[var(--bw-gold)] bg-[var(--bw-card)] ring-1 ring-[var(--bw-gold)]/40' : 'border-[var(--bw-line)] bg-[var(--bw-card)]/75'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-extrabold">
                    <span className="text-[var(--bw-gold-ink)]">{lab.code} · {lab.profileType}</span>
                    {solved && <span className="text-[var(--bw-emerald)]">SOLVED ✓</span>}
                  </div>
                  <div className="text-xs font-extrabold text-[var(--bw-ink)] mt-1">{lab.title}</div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 bw-card p-6 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <StatusPill label={activeLab.code} tone="gold" />
                <StatusPill label={activeLab.profileType} tone="emerald" />
              </div>
              <h3 className="font-display text-xl font-extrabold text-[var(--bw-ink)]">{activeLab.title}</h3>
              <p className="text-xs text-[var(--bw-muted)] leading-relaxed">{activeLab.clientSummary}</p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {activeLab.metrics.map((m) => (
                <div key={m.label} className="rounded-xl bg-[#070E1A] text-white p-3 text-xs">
                  <div className="text-[10px] text-slate-400 uppercase">{m.label}</div>
                  <div className="font-mono-num font-extrabold text-[var(--bw-gold-soft)] mt-1">{m.value}</div>
                </div>
              ))}
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="font-extrabold text-[13px] text-[var(--bw-ink)]">{activeLab.question}</div>
              {activeLab.options.map((opt, idx) => {
                const picked = labPicks[activeLab.id] === idx;
                const answered = labPicks[activeLab.id] !== undefined;
                const correct = idx === activeLab.correctIndex;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setLabPicks((p) => ({ ...p, [activeLab.id]: idx }))}
                    className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer ${
                      answered && correct
                        ? 'border-[var(--bw-emerald)] bg-[var(--bw-primary-tint)] font-bold text-[var(--bw-primary-ink)]'
                        : picked && !correct
                          ? 'border-[var(--bw-danger)] bg-[var(--bw-danger-tint)] text-[var(--bw-danger)] font-semibold'
                          : 'border-[var(--bw-line)] bg-[var(--bw-soft)]/50 hover:border-[var(--bw-gold)]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {labPicks[activeLab.id] !== undefined && (
              <div className="rounded-2xl bg-[var(--bw-primary-tint)]/60 border border-[var(--bw-primary-line)]/50 p-4 space-y-2.5 text-xs">
                <div className="font-extrabold uppercase tracking-wider text-[var(--bw-primary-ink)]">
                  Exact 2026 CBUAE Structuring Breakdown
                </div>
                <ul className="space-y-1 text-[var(--bw-ink)]">
                  {activeLab.cbuaeBreakdown.map((line) => (
                    <li key={line}>• {line}</li>
                  ))}
                </ul>
                <div className="pt-2 border-t border-[var(--bw-primary-line)]/40">
                  <strong>Bank Placement Strategy:</strong> {activeLab.bankStrategy}
                </div>
                <div className="rounded-xl bg-[#070E1A] text-white p-3 italic">
                  <strong className="not-italic text-[var(--bw-gold-soft)]">Winning Close: </strong>
                  {activeLab.closingLine}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. ALL-STAFF SHARED COMMISSION & CAREER WEALTH CALCULATOR
 * ========================================================================== */
type CalcPosition = 'advisor' | 'teamMgr' | 'opsMgr' | 'itMktg' | 'hrMgr' | 'finder';

export function SharedCommissionLabPanel() {
  const [role, setRole] = useState<CalcPosition>('advisor');
  const [avgSizeM, setAvgSizeM] = useState(2.0);
  const [compLoans, setCompLoans] = useState(2);
  const [selfLoans, setSelfLoans] = useState(2);
  const [reviews, setReviews] = useState(3);
  const [servicesCount, setServicesCount] = useState(2);
  const [deskLoans, setDeskLoans] = useState(10);
  const [opsFiles, setOpsFiles] = useState(12);
  const [digitalLoans, setDigitalLoans] = useState(7);
  const [corpLoans, setCorpLoans] = useState(3);
  const [finderLoans, setFinderLoans] = useState(1);

  const calc = useMemo(() => {
    const feePerLoan = avgSizeM * 1_000_000 * 0.0075; // 0.75% illustrative avg net UAE bank brokerage commission
    let monthly = 0;
    const items: { label: string; amount: number }[] = [];
    let highlight = '';

    if (role === 'advisor') {
      const qVolM = (compLoans + selfLoans) * avgSizeM * 3;
      const accel = qVolM >= 10 ? 0.05 : 0;
      const a = compLoans * feePerLoan * (0.20 + accel);
      const b = selfLoans * feePerLoan * (0.35 + accel);
      const c = reviews * 350;
      const d = servicesCount * 400;
      monthly = a + b + c + d;
      items.push(
        { label: `Company-Generated Loans (${Math.round((0.20 + accel) * 100)}%)`, amount: a },
        { label: `Self-Sourced / RERA Agent Loans (${Math.round((0.35 + accel) * 100)}%)`, amount: b },
        { label: 'Named 5-Star Google Review Kickers', amount: c },
        { label: '/services Cross-Sell Share', amount: d },
      );
      if (accel > 0) highlight = `★ Quarterly Accelerator Unlocked! Projected Quarter Volume AED ${qVolM.toFixed(1)}M (≥ AED 10M) adds +5% across all loans.`;
    } else if (role === 'teamMgr') {
      const a = selfLoans * feePerLoan * 0.35;
      const b = deskLoans * feePerLoan * 0.04;
      monthly = a + b;
      items.push(
        { label: 'Personal / Joint Complex Cases (35%)', amount: a },
        { label: 'Supervised Advisory Desk Override (4%)', amount: b },
      );
    } else if (role === 'opsMgr') {
      const a = opsFiles * feePerLoan * 0.03;
      const b = servicesCount * 350;
      const c = finderLoans * feePerLoan * 0.125;
      monthly = a + b + c;
      items.push(
        { label: `Clean Closing Pool (3% across ${opsFiles} disbursals)`, amount: a },
        { label: '/services Execution Share', amount: b },
        { label: 'Universal Personal Finder’s Fee (12.5%)', amount: c },
      );
      if (opsFiles >= 10) highlight = '★ Eligible for Quarterly Zero-Drop-Off (≥90%) & Review Capture (≥80%) Excellence Bonus!';
    } else if (role === 'itMktg') {
      const a = digitalLoans * feePerLoan * 0.025;
      const b = 1500;
      const c = finderLoans * feePerLoan * 0.125;
      monthly = a + b + c;
      items.push(
        { label: `Digital UTM-Attributed Disbursals (2.5% × ${digitalLoans})`, amount: a },
        { label: 'CPL Efficiency Bonus (Blended CPL ≤ AED 400)', amount: b },
        { label: 'Universal Personal Finder’s Fee (12.5%)', amount: c },
      );
    } else if (role === 'hrMgr') {
      const a = corpLoans * feePerLoan * 0.065;
      const b = finderLoans * feePerLoan * 0.125;
      monthly = a + b;
      items.push(
        { label: `HR-to-HR Corporate Workshop Disbursals (6.5% × ${corpLoans})`, amount: a },
        { label: 'Universal Personal Finder’s Fee (12.5%)', amount: b },
      );
    } else {
      const a = finderLoans * feePerLoan * 0.125;
      monthly = a;
      items.push({ label: `Universal All-Staff Finder’s Commission (12.5% × ${finderLoans})`, amount: a });
      highlight = '★ Open to EVERY single Betterway position — Operations, Marketing, HR, Admin & Advisors!';
    }
    return { monthly, annual: monthly * 12, items, highlight };
  }, [role, avgSizeM, compLoans, selfLoans, reviews, servicesCount, deskLoans, opsFiles, digitalLoans, corpLoans, finderLoans]);

  return (
    <div className="space-y-5">
      <div className="bw-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bw-line)] pb-4">
          <div>
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--bw-gold-ink)]">
              All-Staff Shared Commission Advantage · Positions-Only Interactive Modeler
            </div>
            <h3 className="font-display text-xl font-extrabold text-[var(--bw-ink)]">
              How Every Betterway Staff Member Builds Extra Wealth Above Base Salary
            </h3>
          </div>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as CalcPosition)}
            className="rounded-xl border border-[var(--bw-emerald)] bg-[var(--bw-card)] text-[var(--bw-ink)] px-3.5 py-2 text-xs font-extrabold"
          >
            <option value="advisor">Mortgage Advisor (Tracks A &amp; B)</option>
            <option value="teamMgr">Team Manager</option>
            <option value="opsMgr">Operations Manager</option>
            <option value="itMktg">IT &amp; Marketing Lead</option>
            <option value="hrMgr">HR Manager</option>
            <option value="finder">Universal All-Staff Finder’s Fee</option>
          </select>
        </div>

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-4 text-xs">
            <label className="block space-y-1">
              <div className="flex justify-between font-bold">
                <span>Average Mortgage Loan Size</span>
                <span className="font-mono-num text-[var(--bw-emerald)]">AED {avgSizeM.toFixed(1)}M</span>
              </div>
              <input type="range" min={1.0} max={5.0} step={0.2} value={avgSizeM} onChange={(e) => setAvgSizeM(Number(e.target.value))} className="w-full accent-[#0E6954]" />
            </label>

            {role === 'advisor' && (
              <>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Company-Lead Loans / Month (20% base)</span><span className="font-mono-num text-[var(--bw-emerald)]">{compLoans} loans</span></div>
                  <input type="range" min={0} max={8} value={compLoans} onChange={(e) => setCompLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Self-Sourced / RERA Agent Loans / Month (35% base)</span><span className="font-mono-num text-[var(--bw-emerald)]">{selfLoans} loans</span></div>
                  <input type="range" min={0} max={8} value={selfLoans} onChange={(e) => setSelfLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Named 5-Star Google Reviews / Month (AED 350 ea)</span><span className="font-mono-num text-[var(--bw-emerald)]">{reviews} reviews</span></div>
                  <input type="range" min={0} max={10} value={reviews} onChange={(e) => setReviews(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Attached /services Deals / Month (AED 400 avg)</span><span className="font-mono-num text-[var(--bw-emerald)]">{servicesCount} files</span></div>
                  <input type="range" min={0} max={8} value={servicesCount} onChange={(e) => setServicesCount(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
              </>
            )}

            {role === 'teamMgr' && (
              <>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Personal / Joint Complex Loans / Month (35%)</span><span className="font-mono-num text-[var(--bw-emerald)]">{selfLoans} loans</span></div>
                  <input type="range" min={0} max={6} value={selfLoans} onChange={(e) => setSelfLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Supervised Desk Disbursals / Month (4% override)</span><span className="font-mono-num text-[var(--bw-emerald)]">{deskLoans} loans</span></div>
                  <input type="range" min={0} max={24} value={deskLoans} onChange={(e) => setDeskLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
              </>
            )}

            {role === 'opsMgr' && (
              <>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Clean Company Disbursals / Month (3% pool)</span><span className="font-mono-num text-[var(--bw-emerald)]">{opsFiles} files</span></div>
                  <input type="range" min={2} max={25} value={opsFiles} onChange={(e) => setOpsFiles(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>/services Attached Closings / Month</span><span className="font-mono-num text-[var(--bw-emerald)]">{servicesCount} files</span></div>
                  <input type="range" min={0} max={15} value={servicesCount} onChange={(e) => setServicesCount(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Personal Network Finder’s Deals / Month (12.5%)</span><span className="font-mono-num text-[var(--bw-emerald)]">{finderLoans} deals</span></div>
                  <input type="range" min={0} max={4} value={finderLoans} onChange={(e) => setFinderLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
              </>
            )}

            {role === 'itMktg' && (
              <>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Digital UTM-Attributed Disbursals / Month (2.5%)</span><span className="font-mono-num text-[var(--bw-emerald)]">{digitalLoans} loans</span></div>
                  <input type="range" min={1} max={20} value={digitalLoans} onChange={(e) => setDigitalLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Personal Network Finder’s Deals / Month (12.5%)</span><span className="font-mono-num text-[var(--bw-emerald)]">{finderLoans} deals</span></div>
                  <input type="range" min={0} max={4} value={finderLoans} onChange={(e) => setFinderLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
              </>
            )}

            {role === 'hrMgr' && (
              <>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Corporate HR Workshop Disbursals / Month (6.5%)</span><span className="font-mono-num text-[var(--bw-emerald)]">{corpLoans} loans</span></div>
                  <input type="range" min={0} max={10} value={corpLoans} onChange={(e) => setCorpLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between font-bold"><span>Personal Network Finder’s Deals / Month (12.5%)</span><span className="font-mono-num text-[var(--bw-emerald)]">{finderLoans} deals</span></div>
                  <input type="range" min={0} max={4} value={finderLoans} onChange={(e) => setFinderLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
                </label>
              </>
            )}

            {role === 'finder' && (
              <label className="block space-y-1">
                <div className="flex justify-between font-bold"><span>Personal / Family / Agent Referrals Disbursed / Month (12.5%)</span><span className="font-mono-num text-[var(--bw-emerald)]">{finderLoans} deals</span></div>
                <input type="range" min={1} max={6} value={finderLoans} onChange={(e) => setFinderLoans(Number(e.target.value))} className="w-full accent-[#0E6954]" />
              </label>
            )}
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="bw-glossy-black p-5 rounded-2xl border border-[var(--bw-gold)]/40 text-white space-y-4">
              <div className="text-[10.5px] font-bold uppercase tracking-widest text-[var(--bw-gold-soft)] flex items-center gap-1.5">
                <HandCoins size={14} /> Estimated Extra Earnings Above Fixed Salary
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-white/8 p-3.5">
                  <div className="text-[10.5px] text-slate-300">Monthly Shared Commission</div>
                  <div className="font-mono-num text-2xl font-extrabold text-[#6EE7B7] mt-1">{fmtAed(Math.round(calc.monthly))}</div>
                </div>
                <div className="rounded-xl bg-white/8 p-3.5">
                  <div className="text-[10.5px] text-slate-300">Annual Extra Upside</div>
                  <div className="font-mono-num text-2xl font-extrabold text-[var(--bw-gold-soft)] mt-1">{fmtAed(Math.round(calc.annual))}</div>
                </div>
              </div>
              <div className="rounded-xl bg-white/6 p-3.5 space-y-1.5 text-xs">
                {calc.items.map((it) => (
                  <div key={it.label} className="flex justify-between gap-2">
                    <span className="text-slate-300">{it.label}</span>
                    <span className="font-mono-num font-bold text-white">{fmtAed(Math.round(it.amount))}</span>
                  </div>
                ))}
              </div>
              {calc.highlight && (
                <div className="rounded-xl bg-[var(--bw-emerald)]/30 border border-[var(--bw-emerald)] p-3 text-xs font-bold text-[#6EE7B7]">
                  {calc.highlight}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 p-4 text-xs space-y-1.5">
              <div className="font-extrabold text-[var(--bw-ink)] flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[var(--bw-emerald)]" /> Commission Governance Safeguards
              </div>
              <p className="text-[var(--bw-muted)]">
                • <strong>Disbursal-Only Vesting:</strong> Settled 5–7 business days after cleared bank fee receipt.<br />
                • <strong>Compliance Gate:</strong> Requires clean OS lifecycle (`Leads → Enquiry → Client`), Co-Borrower 1:1 Parity &amp; Official Work Emails.<br />
                • <strong>Illustrative Benchmark:</strong> Assumes ~0.75% average net bank brokerage fee; final rates follow the ratified Staff Commission Charter.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. 18 VERIFIED FREE CERTIFIED COURSES DIRECTORY + PERSONAL CREDENTIAL VAULT
 * ========================================================================== */
export function FreeCertifiedCoursesPanel() {
  const [trackFilter, setTrackFilter] = useState<string>('ALL');
  const [posFilter, setPosFilter] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [earnedMap, setEarnedMap] = useState<Record<string, EarnedExternalCert>>({});
  const [draftUrl, setDraftUrl] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(EXT_CERT_KEY) || '{}');
      if (saved && typeof saved === 'object') setEarnedMap(saved);
    } catch {
      /* ignore */
    }
  }, []);

  function saveEarnedCert(courseId: string) {
    setEarnedMap((prev) => {
      const exists = Boolean(prev[courseId]);
      const next = { ...prev };
      if (exists && !draftUrl[courseId]) {
        delete next[courseId];
      } else {
        next[courseId] = {
          completedAt: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date()),
          credentialUrl: (draftUrl[courseId] || prev[courseId]?.credentialUrl || '').trim(),
        };
      }
      try {
        localStorage.setItem(EXT_CERT_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FREE_CERTIFIED_COURSES.filter((c) => {
      if (trackFilter !== 'ALL' && c.track !== trackFilter) return false;
      if (posFilter !== 'ALL' && !c.targetPositions.includes(posFilter)) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.provider.toLowerCase().includes(q) ||
        c.whyItMattersAtBetterway.toLowerCase().includes(q)
      );
    });
  }, [trackFilter, posFilter, query]);

  const earnedCount = Object.keys(earnedMap).length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bw-glossy-black p-5 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="text-[10.5px] font-bold uppercase tracking-widest text-[var(--bw-gold-soft)]">
            Verified 2026 External Free Certifications · Zero Tuition Cost · LinkedIn-Ready Credentials
          </div>
          <h2 className="font-display text-lg font-extrabold">
            18 Best Free Certified Courses for UAE Mortgage Sales, Finance, Compliance &amp; Growth
          </h2>
          <p className="text-xs text-slate-300">
            Every course below is vetted from globally respected providers (HubSpot Academy, Google Skillshop, Corporate Finance Institute, Salesforce Trailhead, ProAML UAE, LinkedIn Marketing Labs, Semrush Academy, OpenLearn &amp; Alison). Complete your role’s 30-60-90 roadmap and log your certificate links here.
          </p>
        </div>
        <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs text-center">
          <div className="text-[10px] uppercase text-slate-300">My Logged Certificates</div>
          <div className="font-mono-num text-xl font-extrabold text-[#6EE7B7]">
            {earnedCount} / {FREE_CERTIFIED_COURSES.length}
          </div>
        </div>
      </div>

      {/* Role-Based 30-60-90 Day Certification Roadmaps */}
      <div className="bw-card p-5 space-y-3">
        <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--bw-gold-ink)]">
          Recommended 30 · 60 · 90 Day Free Certification Roadmap by Position
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {ROLE_CERTIFICATION_ROADMAPS.map((rm) => (
            <div key={rm.position} className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-soft)]/45 p-3.5 space-y-2">
              <div className="font-display font-extrabold text-[13px] text-[var(--bw-ink)]">{rm.position}</div>
              <div>
                <span className="font-bold text-[var(--bw-emerald)]">Days 1–30:</span>
                <ul className="pl-3.5 list-disc text-[var(--bw-muted)] mt-0.5 space-y-0.5">
                  {rm.day30.map((d) => <li key={d}>{d}</li>)}
                </ul>
              </div>
              <div>
                <span className="font-bold text-[var(--bw-gold-ink)]">Days 31–60:</span>
                <ul className="pl-3.5 list-disc text-[var(--bw-muted)] mt-0.5 space-y-0.5">
                  {rm.day60.map((d) => <li key={d}>{d}</li>)}
                </ul>
              </div>
              <div>
                <span className="font-bold text-[var(--bw-ink)]">Days 61–90:</span>
                <ul className="pl-3.5 list-disc text-[var(--bw-muted)] mt-0.5 space-y-0.5">
                  {rm.day90.map((d) => <li key={d}>{d}</li>)}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            'ALL',
            'Consultative & Inbound Sales',
            'Finance, Accounting & Credit',
            'UAE AML/CFT & Compliance',
            'Digital Brand, Social & SEO/AEO',
            'Negotiation & Deal Management',
          ].map((tr) => (
            <button
              key={tr}
              type="button"
              onClick={() => setTrackFilter(tr)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                trackFilter === tr ? 'bg-[var(--bw-panel)] text-white border-[var(--bw-panel)]' : 'bg-[var(--bw-card)] border-[var(--bw-line)]'
              }`}
            >
              {tr}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={posFilter}
            onChange={(e) => setPosFilter(e.target.value)}
            className="rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] text-[var(--bw-ink)] px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">All Positions</option>
            <option value="Mortgage Advisors">Mortgage Advisors</option>
            <option value="Team Manager">Team Manager</option>
            <option value="Operations Manager">Operations Manager</option>
            <option value="IT & Marketing Lead">IT &amp; Marketing Lead</option>
            <option value="HR Manager">HR Manager</option>
          </select>
          <div className="relative w-56">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--bw-muted)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search provider or skill…"
              className="w-full rounded-xl border border-[var(--bw-line)] bg-[var(--bw-card)] pl-8 pr-3 py-2 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Course Cards */}
      <div className="grid md:grid-cols-2 gap-4">
        {filtered.map((course) => {
          const earned = earnedMap[course.id];
          return (
            <div
              key={course.id}
              className={`bw-card p-5 space-y-3 text-xs border ${
                earned ? 'border-[var(--bw-emerald)] ring-1 ring-[var(--bw-emerald)]/30' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusPill label={course.provider} tone="navy" />
                <StatusPill
                  label={course.credentialType}
                  tone={course.credentialType.includes('100% Free') ? 'emerald' : 'gold'}
                />
              </div>

              <div>
                <h3 className="font-display text-base font-extrabold text-[var(--bw-ink)]">{course.title}</h3>
                <div className="text-[11px] text-[var(--bw-muted)] mt-0.5">
                  {course.track} · {course.duration} · <strong className="text-[var(--bw-gold-ink)]">{course.priority}</strong>
                </div>
              </div>

              <p className="text-[12.5px] leading-relaxed text-[var(--bw-ink)]">{course.whyItMattersAtBetterway}</p>

              <div className="flex flex-wrap gap-1">
                {course.targetPositions.map((p) => (
                  <span key={p} className="px-2 py-0.5 rounded-full bg-[var(--bw-soft)] text-[10px] font-bold text-[var(--bw-muted)]">
                    {p}
                  </span>
                ))}
              </div>

              <div className="pt-2.5 border-t border-[var(--bw-line)] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a
                    href={course.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bw-btn bw-btn-obsidian text-xs py-1.5 px-3 no-underline inline-flex items-center gap-1.5"
                  >
                    <ExternalLink size={12} className="text-[var(--bw-gold-soft)]" /> Start Free Course
                  </a>
                  <button
                    type="button"
                    onClick={() => saveEarnedCert(course.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                      earned ? 'bg-[var(--bw-emerald)] text-white' : 'border border-[var(--bw-line)] bg-[var(--bw-soft)] text-[var(--bw-ink)]'
                    }`}
                  >
                    <FileBadge2 size={13} />
                    {earned ? `Certified (${earned.completedAt}) ✓` : 'Log Completed Cert'}
                  </button>
                </div>
                <input
                  value={draftUrl[course.id] ?? earned?.credentialUrl ?? ''}
                  onChange={(e) => setDraftUrl((p) => ({ ...p, [course.id]: e.target.value }))}
                  placeholder="Optional: paste your LinkedIn / Certificate verification URL & click Log…"
                  className="w-full rounded-lg border border-[var(--bw-line)] bg-[var(--bw-soft)]/50 px-2.5 py-1.5 text-[11px]"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
