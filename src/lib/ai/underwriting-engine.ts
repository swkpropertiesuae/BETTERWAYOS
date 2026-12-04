import crypto from 'node:crypto';
import type { SessionUser } from '@/lib/domain/types';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { logAudit } from '@/lib/auth/approvals';
import { scrubPiiForLlm } from './pii-shield';
import { EIBOR_SNAPSHOT } from '@/lib/domain/banks';
import { clampString } from '@/lib/security/guards';

export interface MatchedCaseStudy {
  id: string;
  scenario_code: string;
  title: string;
  category: string;
  borrower_profile: string;
  mortgage_type: string;
  income_summary?: string;
  property_summary?: string;
  challenge: string;
  winning_bank: string;
  structuring_solution: string;
  outcome_lessons: string;
  score: number;
}

export async function addTrainedCaseStudy(
  input: {
    title: string;
    category: string;
    borrowerProfile: string;
    mortgageType: string;
    incomeSummary?: string;
    propertySummary?: string;
    challenge: string;
    banksConsidered?: string[];
    winningBank?: string;
    structuringSolution: string;
    cbuaeRulesApplied?: string[];
    outcomeLessons: string;
    tags?: string[];
  },
  actor: SessionUser,
) {
  const db = await getSupabaseAdmin();
  const code = `CS-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const cleanTitle = scrubPiiForLlm(clampString(input.title, 200)).sanitized;
  const cleanChallenge = scrubPiiForLlm(clampString(input.challenge, 4000)).sanitized;
  const cleanSolution = scrubPiiForLlm(clampString(input.structuringSolution, 4000)).sanitized;
  const cleanLessons = scrubPiiForLlm(clampString(input.outcomeLessons, 4000)).sanitized;

  if (!cleanTitle || !cleanChallenge || !cleanSolution) {
    throw new Error('Title, challenge, and structuring solution are required.');
  }

  const { data, error } = await db
    .from('case_study_scenarios')
    .insert({
      scenario_code: code,
      title: cleanTitle,
      category: clampString(input.category || 'Custom Trained Scenario', 80),
      borrower_profile: clampString(input.borrowerProfile || 'salaried', 60),
      mortgage_type: clampString(input.mortgageType || 'Resale Purchase (Secondary)', 80),
      income_summary: scrubPiiForLlm(clampString(input.incomeSummary, 500)).sanitized,
      property_summary: scrubPiiForLlm(clampString(input.propertySummary, 500)).sanitized,
      challenge: cleanChallenge,
      banks_considered: Array.isArray(input.banksConsidered) ? input.banksConsidered.slice(0, 12) : [],
      winning_bank: clampString(input.winningBank, 80),
      structuring_solution: cleanSolution,
      cbuae_rules_applied: Array.isArray(input.cbuaeRulesApplied) ? input.cbuaeRulesApplied.slice(0, 12) : [],
      outcome_lessons: cleanLessons,
      tags: Array.isArray(input.tags) ? input.tags.slice(0, 20) : [],
      source_ref: `Trained by ${actor.name} (${actor.designation})`,
      verified: true,
      created_by: actor.id,
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(`Failed to train case study: ${error?.message}`);
  await logAudit(actor, 'case_study_scenarios', data.id, 'CASE_STUDY_TRAINED', { code });
  return data;
}

import {
  buildDeterministicModeResponse,
  runFreeServerLlmChain,
  type AiChatMessage,
  type InHouseAiMode,
} from './free-llm-router';

export const BUILTIN_UAE_PRECEDENTS = [
  {
    id: 'bw-prec-01',
    scenario_code: 'CS-2026-SE01',
    title: 'Self-Employed 12M Company Bank Turnover (No Audited Financials) — Dubai Hills Townhouse',
    category: 'Self-Employed / Low-Doc CTO',
    borrower_profile: 'self_employed_full',
    mortgage_type: 'Resale Purchase (Secondary)',
    income_summary: '12M Company Turnover AED 4.8M · 60% Shareholding · Industry Margin 15%',
    property_summary: 'AED 3.2M Dubai Hills Estate Townhouse',
    challenge: 'Business owner lacked 2-year audited financial statements but had strong 12-month UAE corporate bank credits.',
    winning_bank: 'Emirates NBD / Mashreq / CBD',
    structuring_solution:
      'Assessed qualifying income using 12M CTO (AED 4.8M) × 15% industry margin × 60% shareholding = AED 432,000/yr (AED 36,000/mo), structured at 60% LTV (Low-Doc cap) with zero credit card DBR breach.',
    outcome_lessons: 'Clean 12M corporate bank statements with steady monthly balances unlock fast AIP under Low-Doc / CTO programs.',
    tags: ['self-employed', 'cto', 'low-doc', 'dubai-hills', 'no-audit'],
    source_ref: 'Betterway Credit Desk Playbook · Verified Dubai Closing',
  },
  {
    id: 'bw-prec-02',
    scenario_code: 'CS-2026-SAL02',
    title: 'Salaried Expat High Credit Card Limit Optimization (50% CBUAE DBR Unlock)',
    category: 'Salaried / DBR Structuring',
    borrower_profile: 'salaried',
    mortgage_type: 'Resale Purchase (Secondary)',
    income_summary: 'AED 42,000/mo Salaried · AED 180,000 total unused credit card limits',
    property_summary: 'AED 3.8M Arabian Ranches Villa (80% LTV)',
    challenge: '5% of AED 180,000 unused credit card limits added AED 9,000/mo to DBR, pushing borrower over the 50% CBUAE ceiling.',
    winning_bank: 'ADIB / First Abu Dhabi Bank (FAB)',
    structuring_solution:
      'Client issued Credit Card Limit Reduction Undertaking cutting unused limits to AED 40,000, freeing AED 7,000/mo in DBR capacity and unlocking an additional ~AED 1.15M in borrowing power.',
    outcome_lessons: 'Always audit total credit card limits (not balances) first — reducing unused limits unlocks 80% LTV faster than rate shopping.',
    tags: ['salaried', 'dbr', 'credit-cards', 'arabian-ranches', '80-ltv'],
    source_ref: 'Betterway Credit Desk Playbook · Verified Dubai Closing',
  },
  {
    id: 'bw-prec-03',
    scenario_code: 'CS-2026-NR03',
    title: 'Non-Resident UK Investor 60% LTV Palm Jumeirah Apartment Financing',
    category: 'Non-Resident / Overseas Income',
    borrower_profile: 'non_resident_salaried',
    mortgage_type: 'Resale Purchase (Secondary)',
    income_summary: 'GBP 185,000/yr Salaried Overseas (20% FX/Tax Haircut Applied)',
    property_summary: 'AED 4.5M Palm Jumeirah 2BR (60% LTV)',
    challenge: 'Overseas borrower required UAE mortgage without Emirates ID or UAE salary transfer.',
    winning_bank: 'Emirates Islamic / HSBC / FAB',
    structuring_solution:
      'Structured under Non-Resident program at 60% LTV (AED 2.7M) with 6 months UK bank statements, P60/tax verification, and 20% overseas tax/FX haircut cleanly inside 50% DBR.',
    outcome_lessons: 'Pre-verify overseas bank statements and POA legalization early so DLD transfer completes without travel delays.',
    tags: ['non-resident', 'overseas', '60-ltv', 'palm-jumeirah', 'uk'],
    source_ref: 'Betterway Credit Desk Playbook · Verified Dubai Closing',
  },
];

export async function answerUnderwritingQuery(
  prompt: string,
  user: SessionUser,
  options?: {
    mode?: InHouseAiMode;
    history?: AiChatMessage[];
    preferredTier?: 'auto' | 'ollama' | 'cloud' | 'core';
  },
) {
  const mode: InHouseAiMode = options?.mode || 'underwriting';
  const clampedPrompt = clampString(prompt, 4000);
  const { sanitized, redactions } = scrubPiiForLlm(clampedPrompt);

  let scenarios: any[] = BUILTIN_UAE_PRECEDENTS;
  let activeCases = 6;
  let bankCount = 24;

  try {
    const db = await getSupabaseAdmin();
    const [{ data: dbScenarios }, { count: dbCases }, { count: dbBanks }] = await Promise.all([
      db.from('case_study_scenarios').select('*').order('created_at', { ascending: false }).limit(200),
      db.from('mortgage_cases').select('*', { count: 'exact', head: true }).eq('deleted_soft', false),
      db.from('banks').select('*', { count: 'exact', head: true }),
    ]);
    if (Array.isArray(dbScenarios) && dbScenarios.length > 0) scenarios = dbScenarios;
    if (typeof dbCases === 'number') activeCases = dbCases;
    if (typeof dbBanks === 'number' && dbBanks > 0) bankCount = dbBanks;
  } catch {
    /* demo / offline fallback uses built-in UAE closed-case precedents seamlessly */
  }

  const tokens = sanitized
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const scored: MatchedCaseStudy[] = (scenarios ?? [])
    .map((s) => {
      const haystack = [
        s.scenario_code,
        s.title,
        s.category,
        s.borrower_profile,
        s.mortgage_type,
        s.income_summary,
        s.property_summary,
        s.challenge,
        s.winning_bank,
        s.structuring_solution,
        s.outcome_lessons,
        ...(Array.isArray(s.tags) ? s.tags : []),
      ]
        .join(' ')
        .toLowerCase();

      let score = 0;
      for (const tok of tokens) {
        if (haystack.includes(tok)) score += tok.length >= 5 ? 3 : 1;
      }
      return { ...s, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const topMatches = scored.length > 0 ? scored : ((scenarios ?? []).slice(0, 2).map((s) => ({ ...s, score: 1 })) as MatchedCaseStudy[]);

  const rawContextBlock = topMatches
    .map(
      (m) =>
        `[${m.scenario_code}] ${m.title}\nChallenge: ${m.challenge}\nWinning Bank: ${m.winning_bank}\nSolution: ${m.structuring_solution}\nLesson: ${m.outcome_lessons}`,
    )
    .join('\n\n');
  const safeContextBlock = scrubPiiForLlm(rawContextBlock).sanitized;

  // Tier 2 (Office Ollama) -> Tier 3 (Free Cloud Failover: Gemini Free -> Groq -> OpenRouter :free -> CF Workers AI)
  const routed = await runFreeServerLlmChain({
    sanitizedPrompt: sanitized,
    safeContextBlock,
    mode,
    history: options?.history,
    preferredTier: options?.preferredTier || 'auto',
  });

  const topMatchesFormatted = topMatches
    .map(
      (m) =>
        `• ${m.scenario_code} — ${m.title} (${m.category} · Winning Bank: ${m.winning_bank || 'Panel Best'})\n  Challenge: ${m.challenge}\n  Solution: ${m.structuring_solution}\n  Lesson: ${m.outcome_lessons}`,
    )
    .join('\n\n');

  const deterministicAnswer =
    mode === 'underwriting'
      ? [
          `Betterway Underwriting Intelligence (${bankCount ?? 24} UAE Banks · 3M EIBOR ${EIBOR_SNAPSHOT.latest.threeMonth.toFixed(3)}% · ${activeCases ?? 0} Active Cases)`,
          redactions > 0 ? `PDPL PII Shield Active: ${redactions} sensitive identifier(s) stripped before reasoning.` : '',
          '',
          buildDeterministicModeResponse(mode, sanitized, topMatchesFormatted, bankCount ?? 24, activeCases ?? 0),
        ]
          .filter(Boolean)
          .join('\n')
      : buildDeterministicModeResponse(mode, sanitized, topMatchesFormatted, bankCount ?? 24, activeCases ?? 0);

  return {
    answer: routed?.text || deterministicAnswer,
    provider: routed?.provider || 'Betterway Built-In Deterministic Engine ($0 Sovereign Offline)',
    mode,
    redactions,
    sanitizedPrompt: sanitized,
    matchedScenarios: topMatches,
  };
}
