'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Landmark,
  MessageCircle,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Zap,
} from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { GlossyBlackCard, PageHeader, StatusPill } from '@/components/os/UiKit';
import {
  buildBetterwaySystemPrompt,
  type FreeProviderStatus,
  type InHouseAiMode,
} from '@/lib/ai/free-llm-router';
import {
  getLoadedWebLlmModel,
  isWebGpuSupported,
  loadLocalWebLlmModel,
  LOCAL_WEBLLM_MODELS,
  streamLocalWebLlmReply,
} from '@/lib/ai/webllm-client';
import { downloadWordDocument, printBrandedDocument } from '@/lib/workspace/exporters';

interface Scenario {
  id: string;
  scenario_code: string;
  title: string;
  category: string;
  borrower_profile: string;
  mortgage_type: string;
  income_summary: string;
  challenge: string;
  winning_bank: string;
  structuring_solution: string;
  outcome_lessons: string;
  tags: string[];
  source_ref: string;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  redactions?: number;
  matchedScenarios?: Scenario[];
}

const MODE_PRESETS: Array<{
  id: InHouseAiMode;
  label: string;
  desc: string;
  sample: string;
}> = [
  {
    id: 'underwriting',
    label: 'Underwriting & Bank Structuring',
    desc: '2026 CBUAE DBR, 12M CTO Self-Employed, Non-Resident & 24-bank matching',
    sample:
      'Self-employed business owner with 12M company bank turnover of AED 4.8M, 60% shareholding, no 2-year audited financials, wants an AED 3.2M Dubai Hills townhouse — which UAE banks and rules apply?',
  },
  {
    id: 'letter_drafter',
    label: 'Corporate Letter & Memo Drafter',
    desc: 'Draft bank rate exceptions, NOC follow-ups, client briefs & export to letterhead',
    sample:
      'Draft a formal UAE bank credit rate exception request to Emirates NBD for a prime salaried client seeking AED 3.5M (80% LTV) requesting 3.89% 2Y fixed and 50% processing fee waiver.',
  },
  {
    id: 'whatsapp_reply',
    label: 'Client WhatsApp & Objection Replies',
    desc: 'Concise private-banking responses in English & Arabic with AED 0 fee clarity',
    sample:
      'Client asks why banks count 5% of unused credit card limits in CBUAE DBR and whether closing two cards increases borrowing power. Write a clear reassuring WhatsApp reply.',
  },
  {
    id: 'doc_analyzer',
    label: 'Document & Statement Analyzer',
    desc: 'Paste statement notes or KYC text — extracts underwriting facts with PDPL PII masking',
    sample:
      'Analyze this borrower summary: Salaried AED 42,000/mo, Emirates ID 784-1988-4455667-1, two credit cards with AED 120,000 combined limit, auto loan AED 2,800/mo, buying AED 3.8M villa in Arabian Ranches.',
  },
];

export default function BetterwayInHouseIntelligencePage() {
  const { user, toast } = useOs();

  const [activeTab, setActiveTab] = useState<'studio' | 'playbook'>('studio');
  const [mode, setMode] = useState<InHouseAiMode>('underwriting');
  const [prompt, setPrompt] = useState(MODE_PRESETS[0].sample);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');

  // 4-Tier $0 Free Engine Status & Tier 1 WebGPU Local Model State
  const [providers, setProviders] = useState<FreeProviderStatus[]>([]);
  const [enginePreference, setEnginePreference] = useState<'auto' | 'webgpu' | 'core'>('auto');
  const [webGpuCapable, setWebGpuCapable] = useState(false);
  const [selectedWebModel, setSelectedWebModel] = useState(LOCAL_WEBLLM_MODELS[1].id);
  const [loadedWebModel, setLoadedWebModel] = useState<string | null>(null);
  const [loadingWebPct, setLoadingWebPct] = useState<number | null>(null);
  const [loadingWebText, setLoadingWebText] = useState('');

  // Closed-Case Precedent Playbook State
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [notice, setNotice] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Private Wealth / Complex Structuring');
  const [borrowerProfile, setBorrowerProfile] = useState('self_employed_full');
  const [mortgageType, setMortgageType] = useState('Resale Purchase (Secondary)');
  const [incomeSummary, setIncomeSummary] = useState('');
  const [challenge, setChallenge] = useState('');
  const [winningBank, setWinningBank] = useState('Emirates NBD');
  const [solution, setSolution] = useState('');
  const [lessons, setLessons] = useState('');
  const [tagsRaw, setTagsRaw] = useState('golden-visa, high-ltv');

  const loadInitial = useCallback(async () => {
    setWebGpuCapable(isWebGpuSupported());
    setLoadedWebModel(getLoadedWebLlmModel());
    const [scRes, prRes] = await Promise.all([
      fetch('/api/v1/ai/case-studies', { cache: 'no-store' }).catch(() => null),
      fetch('/api/v1/ai/copilot', { cache: 'no-store' }).catch(() => null),
    ]);
    if (scRes?.ok) {
      const j = await scRes.json();
      setScenarios(j.scenarios ?? []);
    }
    if (prRes?.ok) {
      const j = await prRes.json();
      setProviders(j.providers ?? []);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const activateLocalWebGpuModel = async () => {
    setError('');
    setLoadingWebPct(2);
    setLoadingWebText('Preparing WebGPU engine (@mlc-ai/web-llm)…');
    try {
      const id = await loadLocalWebLlmModel(selectedWebModel, (pct, txt) => {
        setLoadingWebPct(pct);
        setLoadingWebText(txt);
      });
      setLoadedWebModel(id);
      setEnginePreference('webgpu');
      setLoadingWebPct(null);
      setLoadingWebText('');
      toast(`Loaded ${id} directly into your browser GPU ($0 forever, 100% private)!`);
    } catch (e: unknown) {
      setLoadingWebPct(null);
      setLoadingWebText('');
      setError(e instanceof Error ? e.message : 'Could not initialize WebGPU model');
    }
  };

  async function runQuery(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setBusy(true);
    setError('');

    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', content: trimmed };
    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);
    setPrompt('');

    try {
      // Tier 1: True On-Device WebGPU Local LLM (if loaded & chosen)
      if (enginePreference === 'webgpu' && loadedWebModel) {
        const assistantId = `a-${Date.now()}`;
        setTurns((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            content: 'Thinking locally on your device GPU…',
            provider: `Tier 1 On-Device WebGPU (${loadedWebModel}) · $0 Sovereign`,
            redactions: 0,
          },
        ]);
        const finalAnswer = await streamLocalWebLlmReply({
          systemPrompt: buildBetterwaySystemPrompt(mode),
          messages: nextHistory.slice(-6).map((t) => ({ role: t.role, content: t.content })),
          onToken: (partial) => {
            setTurns((prev) => prev.map((t) => (t.id === assistantId ? { ...t, content: partial } : t)));
          },
        });
        setTurns((prev) =>
          prev.map((t) => (t.id === assistantId ? { ...t, content: finalAnswer || t.content } : t)),
        );
        return;
      }

      // Tier 2 (Office Ollama) -> Tier 3 (Free Cloud Failover, PDPL PII-Shielded) -> Tier 4 (Betterway Deterministic Core)
      const r = await fetch('/api/v1/ai/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          mode,
          preferredTier: enginePreference === 'core' ? 'core' : 'auto',
          history: turns.slice(-6).map((t) => ({ role: t.role, content: t.content })),
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not generate response');
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: j.answer,
          provider: j.provider,
          redactions: j.redactions,
          matchedScenarios: j.matchedScenarios,
        },
      ]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error generating response');
    } finally {
      setBusy(false);
    }
  }

  async function saveNewPrecedent(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await fetch('/api/v1/ai/case-studies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          category,
          borrowerProfile,
          mortgageType,
          incomeSummary,
          challenge,
          winningBank,
          structuringSolution: solution,
          outcomeLessons: lessons,
          tags: tagsRaw
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not save case precedent');
      setNotice(`Saved Case Precedent ${j.scenario.scenario_code} ("${j.scenario.title}") to Betterway's Credit Desk Playbook.`);
      setTitle('');
      setIncomeSummary('');
      setChallenge('');
      setSolution('');
      setLessons('');
      await loadInitial();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  const exportReplyToLetterhead = (text: string, format: 'pdf' | 'word') => {
    const payload = {
      filename: `Betterway_Brief_${Date.now()}`,
      badge: 'BETTERWAY IN-HOUSE INTELLIGENCE BRIEF',
      title: mode === 'letter_drafter' ? 'Official Mortgage Correspondence' : 'UAE Mortgage Structuring Brief',
      subtitle: `Prepared by ${user?.name || 'Betterway Mortgages LLC'}`,
      bodyText: text,
      sealedBy: user?.isOwner ? user.name : undefined,
      branding: { letterheadStyle: 'emerald-gloss' as const },
    };
    if (format === 'word') downloadWordDocument(payload);
    else printBrandedDocument(payload);
  };

  const canLogCase =
    user?.role === 'OWNER' || user?.role === 'TEAM_MANAGER' || user?.role === 'OPERATIONS_MANAGER';

  return (
    <div className="space-y-5 pb-10">
      <PageHeader
        eyebrow="4-Tier $0 Free Sovereign Stack · On-Device WebGPU LLM · Office Ollama · Free Cloud Failover · 24 UAE Banks"
        title="Betterway In-House"
        accent="Intelligence"
        subtitle="Zero-cost sovereign intelligence built for Dubai mortgage advisory: run Llama 3.2 or Qwen 2.5 directly inside your browser GPU ($0 forever, 100% private), connect an office Ollama server, or route automatically across PII-shielded free tiers and Betterway's CBUAE Credit Playbook."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`bw-btn !min-h-9 !text-xs ${activeTab === 'studio' ? 'bw-btn-obsidian' : 'bw-btn-outline'}`}
            >
              <Zap size={13} /> Intelligence Workspace
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('playbook')}
              className={`bw-btn !min-h-9 !text-xs ${activeTab === 'playbook' ? 'bw-btn-obsidian' : 'bw-btn-outline'}`}
            >
              <BookOpen size={13} /> Credit Playbook ({scenarios.length})
            </button>
            <Link href="/os/documents" className="bw-btn bw-btn-gold !min-h-9 !text-xs no-underline">
              <FileText size={13} /> Document Studio →
            </Link>
          </div>
        }
      />

      {/* ==================== GLOSSY INSTITUTIONAL EMERALD 4-TIER $0 ENGINE CONTROL PANEL ==================== */}
      <GlossyBlackCard className="p-5 sm:p-6 space-y-4" accent="gold">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#ecd9a2]">
              <ShieldCheck size={14} className="text-[#b4ecd9]" />
              Researched Best $0 Cost Architecture · UAE PDPL Sovereign
            </div>
            <h2 className="m-0 font-display text-xl font-bold text-white">
              Choose Your Free Inference Engine (Zero Monthly Subscription)
            </h2>
            <p className="m-0 text-xs text-emerald-50/85 leading-relaxed">
              <strong>Tier 1 (WebGPU In-Browser)</strong> downloads open-weight Llama 3.2 / Qwen 2.5 once into browser cache and runs offline on your GPU with zero data leaving your computer.{' '}
              <strong>Auto Server Router</strong> seamlessly uses Office Ollama → Gemini Free → Groq Free → OpenRouter :free → Cloudflare Free (all PDPL PII-masked) → Betterway 0ms CBUAE Core.
            </p>
          </div>

          <div className="inline-flex rounded-full bg-white/10 p-1 border border-white/15 text-xs font-bold shrink-0">
            {(
              [
                ['auto', 'Auto Free Router'],
                ['webgpu', loadedWebModel ? 'Tier 1 WebGPU (Ready)' : 'Tier 1 WebGPU'],
                ['core', '0ms CBUAE Core'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setEnginePreference(k)}
                className={`px-3 py-1.5 rounded-full transition cursor-pointer ${
                  enginePreference === k ? 'bg-[#d7b158] text-[#042c22]' : 'text-emerald-50 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Tier 1 On-Device WebGPU Model Loader */}
        <div className="rounded-2xl border border-[#d7b158]/30 bg-black/20 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[260px] space-y-1">
            <div className="text-[11px] font-bold text-[#ecd9a2] uppercase tracking-wider">
              Tier 1 · On-Device Browser GPU Model (@mlc-ai/web-llm · Apache 2.0 · $0 Forever)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedWebModel}
                onChange={(e) => setSelectedWebModel(e.target.value)}
                className="h-9 rounded-xl border border-[#d7b158]/40 bg-[#053529] px-3 text-xs font-semibold text-white"
              >
                {LOCAL_WEBLLM_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.sizeLabel})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={loadingWebPct !== null}
                onClick={() => void activateLocalWebGpuModel()}
                className="inline-flex items-center gap-1.5 h-9 rounded-xl bg-[#d7b158] hover:bg-[#ecd9a2] text-[#042c22] px-4 text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
              >
                <Download size={13} />
                {loadedWebModel === selectedWebModel
                  ? 'Loaded & Active in GPU'
                  : loadingWebPct !== null
                    ? `Loading ${loadingWebPct}%…`
                    : 'Load Free Local Model'}
              </button>
              <span className="text-[11px] text-emerald-100/80">
                {webGpuCapable ? 'WebGPU Detected ✓' : 'WebGPU unavailable in this browser — Auto Router ready ✓'}
              </span>
            </div>
            {loadingWebPct !== null && (
              <div className="pt-2 space-y-1">
                <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                  <div className="h-full bg-[#d7b158] transition-all" style={{ width: `${loadingWebPct}%` }} />
                </div>
                <div className="text-[10.5px] text-emerald-100/80 truncate">{loadingWebText}</div>
              </div>
            )}
          </div>
        </div>

        {/* Live 4-Tier Free Provider Readiness Matrix */}
        {providers.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2 text-[11px]">
            {providers.map((p) => (
              <div key={p.id} className="bw-welcome-kpi px-3 py-2 space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#ecd9a2] truncate">{p.tier}</span>
                  <span
                    className={`size-2 rounded-full shrink-0 ${p.configured ? 'bg-[#52b89a]' : 'bg-white/30'}`}
                    title={p.configured ? 'Active / Ready' : 'Optional env key not set'}
                  />
                </div>
                <div className="font-bold text-white truncate" title={p.label}>
                  {p.model}
                </div>
                <div className="text-[10px] text-emerald-100/75 truncate">{p.cost}</div>
              </div>
            ))}
          </div>
        )}
      </GlossyBlackCard>

      {error && (
        <div className="rounded-2xl border border-[var(--bw-danger-line)] bg-[var(--bw-danger-tint)] px-4 py-3 text-xs font-semibold text-[var(--bw-danger)]">
          {error}
        </div>
      )}

      {activeTab === 'studio' ? (
        <div className="grid gap-5 lg:grid-cols-12 items-start">
          {/* Left: Mode Selector + Quick Prompts */}
          <aside className="lg:col-span-4 bw-card p-4 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--bw-primary)]">
              Select Intelligence Mode
            </div>
            <div className="space-y-2">
              {MODE_PRESETS.map((m) => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setMode(m.id);
                      setPrompt(m.sample);
                    }}
                    className={`w-full text-left rounded-xl p-3 border transition cursor-pointer ${
                      active
                        ? 'bg-[linear-gradient(135deg,#053529,#0b5c48)] text-white border-[#d7b158]'
                        : 'bg-[var(--bw-soft)] text-[var(--bw-ink)] border-[var(--bw-line)] hover:border-[var(--bw-primary)]'
                    }`}
                  >
                    <div className="text-xs font-bold">{m.label}</div>
                    <div className={`mt-0.5 text-[11px] ${active ? 'text-emerald-100/80' : 'text-[var(--bw-muted)]'}`}>
                      {m.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-[var(--bw-gold-line)] bg-[var(--bw-gold-tint)] p-3 text-[11px] text-[var(--bw-gold-deep)] space-y-1">
              <div className="font-bold uppercase tracking-wider text-[10px]">UAE PDPL Zero-Leak Guarantee</div>
              <p className="m-0 leading-relaxed">
                Emirates IDs, phone numbers, IBANs, emails, and credit cards are automatically masked before any cloud free tier is contacted. Tier 1 WebGPU &amp; Tier 4 Core keep 100% of text local.
              </p>
            </div>
          </aside>

          {/* Right: Multi-Turn Conversation + Export to Letterhead */}
          <section className="lg:col-span-8 bw-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--bw-line)]">
              <div>
                <h3 className="m-0 font-display text-base font-bold text-[var(--bw-ink)]">
                  {MODE_PRESETS.find((m) => m.id === mode)?.label}
                </h3>
                <p className="m-0 text-xs text-[var(--bw-muted)]">
                  Grounded on 2026 CBUAE rules, 24 UAE partner banks, and Betterway’s closed-case precedents.
                </p>
              </div>
              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTurns([])}
                  className="text-xs font-bold text-[var(--bw-muted)] hover:text-[var(--bw-ink)] cursor-pointer"
                >
                  Clear Thread
                </button>
              )}
            </div>

            {/* Conversation Output Thread */}
            <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
              {turns.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--bw-line-strong)] bg-[var(--bw-soft)] p-6 text-center space-y-2">
                  <Landmark size={22} className="mx-auto text-[var(--bw-primary)]" />
                  <div className="font-display text-sm font-bold text-[var(--bw-ink)]">
                    Ready for UAE Mortgage Structuring, Letter Drafting &amp; Client Replies
                  </div>
                  <p className="m-0 text-xs text-[var(--bw-muted)] max-w-md mx-auto">
                    Submit the sample prompt below or ask any question about Salaried DBR, Self-Employed 12M CTO, Non-Resident LTV, bank rate exceptions, or client letters.
                  </p>
                </div>
              ) : (
                turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-2xl p-4 text-xs space-y-2.5 ${
                      turn.role === 'user'
                        ? 'bg-[#edf7f4] border border-[#c5e4da] ml-8'
                        : 'bg-[var(--bw-soft)] border border-[var(--bw-line-strong)] mr-4'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold uppercase tracking-wider text-[10px] text-[var(--bw-primary)]">
                        {turn.role === 'user' ? user?.name || 'You' : turn.provider || 'Betterway In-House Intelligence'}
                      </span>
                      {turn.role === 'assistant' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {typeof turn.redactions === 'number' && turn.redactions > 0 && (
                            <StatusPill label={`${turn.redactions} PII Masked`} tone="gold" />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(turn.content);
                              setCopiedId(turn.id);
                              toast('Copied response.');
                              setTimeout(() => setCopiedId(''), 1600);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-line-strong)] bg-white px-2.5 py-0.5 text-[10.5px] font-bold cursor-pointer"
                          >
                            {copiedId === turn.id ? <Check size={11} /> : <Copy size={11} />} Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => exportReplyToLetterhead(turn.content, 'pdf')}
                            className="inline-flex items-center gap-1 rounded-full bg-[#063d30] text-[#ecd9a2] px-2.5 py-0.5 text-[10.5px] font-bold cursor-pointer"
                          >
                            <Printer size={11} /> Letterhead PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => exportReplyToLetterhead(turn.content, 'word')}
                            className="inline-flex items-center gap-1 rounded-full border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] text-[var(--bw-primary-ink)] px-2.5 py-0.5 text-[10.5px] font-bold cursor-pointer"
                          >
                            <FileText size={11} /> Word
                          </button>
                        </div>
                      )}
                    </div>
                    <pre className="m-0 whitespace-pre-wrap font-sans text-[13px] leading-relaxed text-[var(--bw-ink)]">
                      {turn.content}
                    </pre>
                    {turn.matchedScenarios && turn.matchedScenarios.length > 0 && (
                      <div className="pt-2 border-t border-[var(--bw-line)] flex flex-wrap gap-1.5">
                        {turn.matchedScenarios.map((sc) => (
                          <StatusPill key={sc.id} label={`${sc.scenario_code} · ${sc.winning_bank || 'UAE Bank'}`} tone="emerald" />
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Prompt Input Composer */}
            <form onSubmit={runQuery} className="space-y-2.5 pt-2 border-t border-[var(--bw-line)]">
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask a UAE mortgage question, draft a bank letter, paste statement summary, or craft a WhatsApp reply..."
                className="w-full rounded-2xl border border-[var(--bw-line-strong)] p-3.5 text-xs leading-relaxed"
                required
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--bw-muted)] inline-flex items-center gap-1.5">
                  <MessageCircle size={12} className="text-[var(--bw-primary)]" />
                  Active Engine:{' '}
                  <strong className="text-[var(--bw-ink)]">
                    {enginePreference === 'webgpu' && loadedWebModel
                      ? `Tier 1 Local GPU (${loadedWebModel})`
                      : enginePreference === 'core'
                        ? 'Tier 4 Built-In 0ms CBUAE Core'
                        : 'Auto Free Router (Ollama → Free Cloud → CBUAE Core)'}
                  </strong>
                </span>
                <button type="submit" disabled={busy} className="bw-btn bw-btn-obsidian !text-xs">
                  <Send size={13} /> {busy ? 'Generating…' : 'Run Betterway Intelligence'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : (
        /* ==================== CREDIT DESK CLOSED-CASE PRECEDENT PLAYBOOK ==================== */
        <div className="space-y-5">
          {notice && (
            <div className="rounded-2xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] px-4 py-3 text-xs font-semibold text-[var(--bw-primary-ink)] flex items-center gap-2">
              <CheckCircle2 size={15} /> {notice}
            </div>
          )}

          {canLogCase && (
            <form onSubmit={saveNewPrecedent} className="bw-card p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-[var(--bw-ink)]">
                <Plus size={15} className="text-[var(--bw-primary)]" /> Train Betterway In-House Knowledge Base (Add Closed Case Precedent)
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Precedent Title (e.g. Low-Doc 12M CTO Villa Approved)" className="h-9 rounded-xl border border-[var(--bw-line-strong)] px-3" />
                <input value={winningBank} onChange={(e) => setWinningBank(e.target.value)} placeholder="Winning UAE Bank" className="h-9 rounded-xl border border-[var(--bw-line-strong)] px-3" />
                <input value={incomeSummary} onChange={(e) => setIncomeSummary(e.target.value)} placeholder="Income / CTO Summary" className="h-9 rounded-xl border border-[var(--bw-line-strong)] px-3" />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <textarea required rows={2} value={challenge} onChange={(e) => setChallenge(e.target.value)} placeholder="Credit challenge / bank policy hurdle" className="rounded-xl border border-[var(--bw-line-strong)] p-2.5" />
                <textarea required rows={2} value={solution} onChange={(e) => setSolution(e.target.value)} placeholder="Structuring solution that won approval" className="rounded-xl border border-[var(--bw-line-strong)] p-2.5" />
                <textarea rows={2} value={lessons} onChange={(e) => setLessons(e.target.value)} placeholder="Key underwriting lesson for team" className="rounded-xl border border-[var(--bw-line-strong)] p-2.5" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input value={tagsRaw} onChange={(e) => setTagsRaw(e.target.value)} placeholder="Tags (comma-separated)" className="h-9 w-64 rounded-xl border border-[var(--bw-line-strong)] px-3" />
                <button type="submit" disabled={busy} className="bw-btn bw-btn-obsidian !text-xs">
                  <Plus size={13} /> Save Precedent to Knowledge Base
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-3.5 md:grid-cols-2">
            {scenarios.map((s) => (
              <div key={s.id} className="bw-card p-5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-[11px] font-bold text-[var(--bw-primary)]">{s.scenario_code}</span>
                  <StatusPill label={s.winning_bank || s.category} tone="emerald" />
                </div>
                <h3 className="m-0 font-display text-sm font-bold text-[var(--bw-ink)]">{s.title}</h3>
                <p className="m-0 text-[var(--bw-muted)]"><strong>Challenge:</strong> {s.challenge}</p>
                <p className="m-0 text-[var(--bw-ink)]"><strong>Solution:</strong> {s.structuring_solution}</p>
                {s.outcome_lessons && <p className="m-0 text-[var(--bw-primary-ink)]"><strong>Lesson:</strong> {s.outcome_lessons}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
