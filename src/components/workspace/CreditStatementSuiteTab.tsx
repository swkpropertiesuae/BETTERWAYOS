'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Copy, FileText, Printer, ShieldCheck } from '@/components/ui/icons';
import { useOs } from '@/components/os/OsProvider';
import { fmtAed, StatusPill } from '@/components/os/UiKit';
import { averageDailyBalance, calculateCtoAndAvgBalance, USD_AED_PEG } from '@/lib/domain/cbuae-math';
import { CREDIT_ANALYST_STATEMENT_CHECKLIST } from '@/lib/domain/credit-desk';
import { PROPOSAL_DOCUMENTS } from '@/lib/domain/proposal-sheet';
import { BUILTIN_KYC_TEMPLATES } from '@/lib/domain/kyc-templates';
import { openDocumentPreviewStudio } from '@/lib/workspace/exporters';

const inp =
  'w-full h-9 px-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs font-mono-num text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';
const sel =
  'w-full h-9 px-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs text-[var(--bw-ink)] outline-none focus:border-[var(--bw-primary)]';

const SALARIED_INFO_FIELDS = [
  'Marital Status, Spouse Name, Spouse Mobile & Spouse Email ID',
  'Number of Dependents & Qualification of Applicant',
  'Personal Mobile No, Personal Email & Mother’s Maiden Name',
  'UAE Residence Address with P.O. Box, Owned/Rented, Years in UAE & Length of Stay',
  'Total Years in Occupation in UAE & Date of Joining Current Organization',
  'Official Email ID, Office Tel No & Office Address with P.O. Box',
  'HR Email ID for Employee Verification (as per Salary Certificate)',
  'Home Country Address & Home Country Mobile No',
  '2 UAE References (Name + Mobile) & 2 Home Country References (Name + Mobile)',
  'All Credit Cards (Bank Names & Limits) + Personal / Auto / Mortgage Loans',
];

const SELF_EMPLOYED_INFO_FIELDS = [
  'Marital Status, Spouse Name, Spouse Mobile & Spouse Email ID',
  'Number of Dependents & Qualification of Applicant',
  'Personal Mobile No, Personal Email & Mother’s Maiden Name',
  'UAE Residence Address, Owned/Rented, Years in UAE & Length of Stay',
  'Total Years in Business / Occupation in UAE',
  'Official Email ID, Office Tel No & Office Address with P.O. Box',
  'Number of Employees in Company (Self-Employed Specific)',
  'Home Country Address & Home Country Mobile No',
  '2 UAE References (Name + Mobile) & 2 Home Country References (Name + Mobile)',
  'All Credit Cards (Bank Names & Limits) + Personal / Auto / Mortgage Loans',
];

function parseNumbersList(raw: string): number[] {
  return raw
    .split(/[\n,;+\s]+/)
    .map((s) => s.trim().replace(/,/g, ''))
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0);
}

export function CreditStatementSuiteTab() {
  const { user, toast } = useOs();
  const [section, setSection] = useState<'kyc' | 'cto' | 'avg'>('kyc');

  // CTO_Calculation__(1).xlsx — 6 Monthly Credit Columns (paste multiple entries per month)
  const [ctoMonthTexts, setCtoMonthTexts] = useState<string[]>([
    '22000\n18500\n12000',
    '25000\n19000\n11500',
    '21000\n16000\n9500',
    '26000\n20000\n10500',
    '23000\n18000\n8500',
    '28000\n22000\n11000',
  ]);
  const [ctoCurrency, setCtoCurrency] = useState<'AED' | 'USD'>('AED');
  const [usdRate, setUsdRate] = useState<number>(USD_AED_PEG);

  // Average_Balance__(1).xlsx — 12-Month Multi-Bank Credits + 1-Month 31-Day Daily Closing Balance
  const [bank12m, setBank12m] = useState<number[]>([
    45000, 52000, 48000, 51000, 49000, 55000, 58000, 61000, 54000, 62000, 59000, 64000,
  ]);
  const [dailyMonth, setDailyMonth] = useState('2026-11');
  const [dailyText, setDailyText] = useState(
    Array.from({ length: 30 }, (_, i) => String(28000 + (i % 5) * 1500)).join('\n'),
  );
  const [checks, setChecks] = useState<Record<string, boolean>>({});

  // CTO Calculations matching CTO_Calculation__(1).xlsx
  const ctoMonthlySums = useMemo(
    () =>
      ctoMonthTexts.map((txt, idx) => {
        const entries = parseNumbersList(txt);
        const sumOrig = entries.reduce((a, b) => a + b, 0);
        const sumAed = Math.round(sumOrig * (ctoCurrency === 'USD' ? usdRate : 1));
        return { month: `Month ${idx + 1}`, count: entries.length, sumOrig, sumAed };
      }),
    [ctoMonthTexts, ctoCurrency, usdRate],
  );
  const ctoTotalAed = ctoMonthlySums.reduce((s, m) => s + m.sumAed, 0);
  const ctoAvgAed = Math.round(ctoTotalAed / Math.max(1, ctoMonthlySums.length));

  // Average Balance Calculations matching Average_Balance__(1).xlsx
  const last12Sum = bank12m.reduce((a, b) => a + (Number(b) || 0), 0);
  const last6Sum = bank12m.slice(6).reduce((a, b) => a + (Number(b) || 0), 0);
  const avg12m = Math.round(last12Sum / 12);

  const [dYear, dMonth] = dailyMonth.split('-').map(Number);
  const dailyVals = useMemo(() => parseNumbersList(dailyText), [dailyText]);
  const dailyRes = useMemo(
    () => averageDailyBalance(dailyVals, dYear || 2026, dMonth || 11, ctoCurrency),
    [dailyVals, dYear, dMonth, ctoCurrency],
  );
  const dailyLowest = dailyVals.length ? Math.min(...dailyVals) : 0;

  const ctoCheck = useMemo(
    () =>
      calculateCtoAndAvgBalance(
        ctoMonthlySums.map((m) => ({
          month: m.month,
          creditsAed: m.sumAed,
          minBalanceAed: Math.round(dailyLowest * (ctoCurrency === 'USD' ? usdRate : 1)),
          avgBalanceAed: dailyRes.ok ? Math.round(dailyRes.averageAed) : 25000,
        })),
      ),
    [ctoMonthlySums, dailyLowest, ctoCurrency, usdRate, dailyRes],
  );

  const copyChecklist = (kind: 'salaried' | 'self') => {
    const title = kind === 'salaried' ? 'Salaried Applicant' : 'Self-Employed Applicant';
    const docs = kind === 'salaried' ? PROPOSAL_DOCUMENTS.Salaried : PROPOSAL_DOCUMENTS['Self Employed (Full Doc)'];
    const info = kind === 'salaried' ? SALARIED_INFO_FIELDS : SELF_EMPLOYED_INFO_FIELDS;
    const text = [
      `*Betterway Mortgages LLC — Required Documents & Information (${title})*`,
      '',
      '*1. Documents to Share:*',
      ...docs.map((d: string, i: number) => `${i + 1}. ${d}`),
      '',
      '*2. Personal, Professional & Liability Information Needed:*',
      ...info.map((f, i) => `${i + 1}. ${f}`),
      '',
      'AED 0 Client Broker Fee · Betterway Mortgages LLC',
    ].join('\n');
    void navigator.clipboard?.writeText(text);
    toast(`${title} checklist copied for WhatsApp!`);
  };

  const exportKycForm = (kind: 'salaried' | 'self') => {
    const code = kind === 'salaried' ? 'BW-KYC-SALARIED' : 'BW-KYC-SELF-EMPLOYED';
    const tpl = BUILTIN_KYC_TEMPLATES.find((t) => t.code === code)!;
    openDocumentPreviewStudio(
      {
        filename: `Betterway_${code}`,
        badge: 'OFFICIAL BORROWER APPLICATION & KYC FORM',
        title: tpl.title,
        subtitle: `Prepared by ${user?.name || 'Betterway Mortgages LLC'} · Zero Broker Fee`,
        bodyText: tpl.body_template,
        sealedBy: user?.name || 'Betterway Mortgages LLC',
      },
      'preview',
    );
  };

  const exportCtoAvgReport = () => {
    openDocumentPreviewStudio(
      {
        filename: 'Betterway_CTO_and_Average_Balance_Audit',
        badge: 'CREDIT STATEMENT AUDIT · CTO & AVERAGE BALANCE',
        title: '6-Month CTO & Daily Average Balance Assessment',
        subtitle: `Statement Currency: ${ctoCurrency} · USD/AED Peg ${usdRate}`,
        sealedBy: user?.name || 'Betterway Mortgages LLC',
        metaPairs: [
          { label: '6-Month Total Credits (CTO)', value: fmtAed(ctoTotalAed) },
          { label: '6-Month Average Monthly CTO', value: fmtAed(ctoAvgAed) },
          { label: '12-Month Bank Summary Total', value: `${fmtAed(last12Sum)} (Last 6M: ${fmtAed(last6Sum)} · Avg: ${fmtAed(avg12m)}/mo)` },
          { label: 'Daily Average Balance (AED)', value: dailyRes.ok ? fmtAed(Math.round(dailyRes.averageAed)) : 'Incomplete month' },
          { label: 'Low-Doc Self-Employed (<=2.0M)', value: ctoCheck.qualifiesLowDocSelfEmployed ? 'QUALIFIES' : 'BELOW THRESHOLD' },
          { label: 'Non-Resident (<=2.2M)', value: ctoCheck.qualifiesNonResident ? 'QUALIFIES' : 'BELOW THRESHOLD' },
        ],
        sections: [
          {
            heading: 'Monthly CTO Breakdown (CTO_Calculation Sheet)',
            rows: ctoMonthlySums.map((m) => ({
              label: `${m.month} (${m.count} credit entries)`,
              value: `${fmtAed(m.sumAed)}${ctoCurrency === 'USD' ? ` (USD ${m.sumOrig.toLocaleString()})` : ''}`,
            })),
          },
          {
            heading: '7-Point Credit Analyst Checklist',
            rows: CREDIT_ANALYST_STATEMENT_CHECKLIST.map((item) => ({
              label: item,
              value: checks[item] ? 'VERIFIED' : 'PENDING',
            })),
          },
        ],
      },
      'preview',
    );
  };

  return (
    <div className="space-y-5 text-[var(--bw-ink)]">
      {/* Simple 3-Pill Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['kyc', '1. Salaried & Self-Employed Required Info'],
              ['cto', '2. CTO Calculation (6-Month Credits)'],
              ['avg', '3. Average Balance & 7-Point Checklist'],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer border transition ${
                section === id
                  ? 'bg-[var(--bw-primary)] text-white border-[var(--bw-primary)]'
                  : 'bg-[var(--bw-card)] text-[var(--bw-ink)] border-[var(--bw-line-strong)] hover:border-[var(--bw-primary)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        {section !== 'kyc' && (
          <button type="button" onClick={exportCtoAvgReport} className="bw-btn bw-btn-primary text-xs min-h-[36px]">
            <Printer size={13} /> Export Corporate Audit Report
          </button>
        )}
      </div>

      {/* 1. SALARIED & SELF-EMPLOYED REQUIRED INFORMATION & DOCUMENTS */}
      {section === 'kyc' && (
        <div className="grid lg:grid-cols-2 gap-5">
          {/* Salaried */}
          <section className="bw-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <StatusPill label="Salaried.docx" tone="emerald" />
                <h3 className="text-base font-extrabold mt-1">Salaried Applicant — Required Info &amp; Documents</h3>
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => copyChecklist('salaried')} className="bw-btn bw-btn-outline text-xs min-h-[32px] px-3">
                  <Copy size={12} /> Copy WhatsApp
                </button>
                <button type="button" onClick={() => exportKycForm('salaried')} className="bw-btn bw-btn-primary text-xs min-h-[32px] px-3">
                  <FileText size={12} /> Letterhead Form
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--bw-primary)]">Documents Required</div>
              <ol className="list-decimal ps-5 space-y-1 text-xs text-[var(--bw-body)]">
                {PROPOSAL_DOCUMENTS.Salaried.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ol>
            </div>
            <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--bw-primary)]">KYC Information Required</div>
              <ul className="space-y-1.5 text-xs text-[var(--bw-body)]">
                {SALARIED_INFO_FIELDS.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CheckCircle2 size={14} className="text-[var(--bw-primary)] shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Self-Employed */}
          <section className="bw-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <StatusPill label="Self_Employed_(3).docx" tone="gold" />
                <h3 className="text-base font-extrabold mt-1">Self-Employed Applicant — Required Info &amp; Documents</h3>
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => copyChecklist('self')} className="bw-btn bw-btn-outline text-xs min-h-[32px] px-3">
                  <Copy size={12} /> Copy WhatsApp
                </button>
                <button type="button" onClick={() => exportKycForm('self')} className="bw-btn bw-btn-primary text-xs min-h-[32px] px-3">
                  <FileText size={12} /> Letterhead Form
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--bw-gold-deep)]">Documents Required</div>
              <ol className="list-decimal ps-5 space-y-1 text-xs text-[var(--bw-body)]">
                {PROPOSAL_DOCUMENTS['Self Employed (Full Doc)'].map((d: string) => (
                  <li key={d}>{d}</li>
                ))}
              </ol>
            </div>
            <div className="space-y-2 pt-3 border-t border-[var(--bw-line)]">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[var(--bw-gold-deep)]">KYC Information Required</div>
              <ul className="space-y-1.5 text-xs text-[var(--bw-body)]">
                {SELF_EMPLOYED_INFO_FIELDS.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CheckCircle2 size={14} className="text-[var(--bw-gold-deep)] shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      )}

      {/* 2. EXACT CTO_CALCULATION.XLSX 6-MONTH MULTI-CREDIT CALCULATOR */}
      {section === 'cto' && (
        <section className="bw-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold">Personal Bank Statement — 6-Month Credit Turnover (CTO_Calculation.xlsx)</h3>
              <p className="text-xs text-[var(--bw-muted)]">
                Paste each credit entry for each month (one per line or comma-separated). Automatically sums every month, 6-month total, and 6-month average.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <select value={ctoCurrency} onChange={(e) => setCtoCurrency(e.target.value as 'AED' | 'USD')} className={sel}>
                <option value="AED">AED Statement</option>
                <option value="USD">USD Statement</option>
              </select>
              {ctoCurrency === 'USD' && (
                <input
                  type="number"
                  step="0.0005"
                  value={usdRate}
                  onChange={(e) => setUsdRate(Number(e.target.value) || USD_AED_PEG)}
                  className="w-24 h-9 px-2 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-mono-num text-xs"
                  title="USD to AED rate (3.6725 CBUAE peg or 3.673 sheet rate)"
                />
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ctoMonthTexts.map((txt, idx) => (
              <div key={idx} className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold">Month {idx + 1}</span>
                  <span className="font-mono-num font-bold text-[var(--bw-primary)]">{fmtAed(ctoMonthlySums[idx].sumAed)}</span>
                </div>
                <textarea
                  rows={5}
                  value={txt}
                  onChange={(e) => setCtoMonthTexts((p) => p.map((v, i) => (i === idx ? e.target.value : v)))}
                  placeholder="Paste credit entries (1 per line)..."
                  className="w-full p-2.5 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-mono-num text-xs"
                />
                <div className="text-[11px] text-[var(--bw-muted)]">{ctoMonthlySums[idx].count} entries summed</div>
              </div>
            ))}
          </div>

          <div className="grid sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4">
              <div className="text-[11px] font-bold uppercase text-[var(--bw-muted)]">6-Month Total Credits</div>
              <div className="text-xl font-extrabold font-mono-num text-[var(--bw-ink)] mt-1">{fmtAed(ctoTotalAed)}</div>
            </div>
            <div className="rounded-2xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] p-4">
              <div className="text-[11px] font-bold uppercase text-[var(--bw-primary-ink)]">6-Month Monthly Average (CTO)</div>
              <div className="text-xl font-extrabold font-mono-num text-[var(--bw-primary)] mt-1">{fmtAed(ctoAvgAed)} / mo</div>
            </div>
            <div className="rounded-2xl border border-[var(--bw-line)] bg-[var(--bw-soft)] p-4">
              <div className="text-[11px] font-bold uppercase text-[var(--bw-muted)]">Low-Doc Eligibility Check</div>
              <div className="text-sm font-extrabold mt-1">
                {ctoAvgAed >= 40_000 ? (
                  <span className="text-[var(--bw-primary)]">Meets AED 40,000/mo Low-Doc Rule</span>
                ) : (
                  <span className="text-[var(--bw-danger)]">Short by {fmtAed(40_000 - ctoAvgAed)}/mo</span>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. EXACT AVERAGE_BALANCE.XLSX 12-MONTH SUMMARY + DAILY BALANCE + 7-POINT CHECKLIST */}
      {section === 'avg' && (
        <div className="space-y-5">
          <section className="bw-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold">Bank Statement Summary — 12 Months (Average_Balance.xlsx)</h3>
                <p className="text-xs text-[var(--bw-muted)]">Exact workbook formulas: Average = AVERAGE(M1:M12), Last 6 Months = SUM(M7:M12), Last 12 Months = SUM(M1:M12).</p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-mono-num">
                <span className="px-3 py-1.5 rounded-full bg-[var(--bw-soft)] border border-[var(--bw-line)]">Avg: <b>{fmtAed(avg12m)}</b></span>
                <span className="px-3 py-1.5 rounded-full bg-[var(--bw-soft)] border border-[var(--bw-line)]">Last 6M: <b>{fmtAed(last6Sum)}</b></span>
                <span className="px-3 py-1.5 rounded-full bg-[var(--bw-primary-tint)] border border-[var(--bw-primary-line)] text-[var(--bw-primary-ink)]">Last 12M: <b>{fmtAed(last12Sum)}</b></span>
              </div>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
              {bank12m.map((v, idx) => (
                <label key={idx} className="space-y-1">
                  <span className="font-semibold text-[11px] text-[var(--bw-muted)]">Month {idx + 1}</span>
                  <input
                    type="number"
                    value={v}
                    onChange={(e) => setBank12m((p) => p.map((x, i) => (i === idx ? Math.max(0, Number(e.target.value) || 0) : x)))}
                    className={inp}
                  />
                </label>
              ))}
            </div>
          </section>

          <div className="grid lg:grid-cols-2 gap-5">
            <section className="bw-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold">Daily Closing Balance Calculator (Day 1..31)</h3>
                <div className="flex gap-2">
                  <input type="month" value={dailyMonth} onChange={(e) => setDailyMonth(e.target.value)} className="h-8 px-2 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs" />
                  <select value={ctoCurrency} onChange={(e) => setCtoCurrency(e.target.value as 'AED' | 'USD')} className="h-8 px-2 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] text-xs">
                    <option value="AED">AED</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>
              <textarea
                rows={7}
                value={dailyText}
                onChange={(e) => setDailyText(e.target.value)}
                className="w-full p-3 rounded-xl border border-[var(--bw-line-strong)] bg-[var(--bw-card)] font-mono-num text-xs"
              />
              {dailyRes.ok ? (
                <div className="rounded-xl border border-[var(--bw-primary-line)] bg-[var(--bw-primary-tint)] p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>Sub-Total ÷ {dailyRes.days} calendar days:</span>
                    <strong className="font-mono-num text-[var(--bw-primary)]">
                      {ctoCurrency} {dailyRes.average.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Average in AED (CBUAE peg {USD_AED_PEG}):</span>
                    <strong className="font-mono-num">{fmtAed(Math.round(dailyRes.averageAed))}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Lowest Daily Closing Balance:</span>
                    <strong className="font-mono-num">{ctoCurrency} {dailyLowest.toLocaleString('en-US')}</strong>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--bw-danger-line)] bg-[var(--bw-danger-tint)] p-3 text-xs text-[var(--bw-danger)] font-semibold">
                  {dailyRes.error}
                </div>
              )}
            </section>

            <section className="bw-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold flex items-center gap-2">
                  <ShieldCheck size={15} className="text-[var(--bw-primary)]" /> 7-Point Credit Analyst Checklist
                </h3>
                <span className="text-xs font-mono-num font-bold text-[var(--bw-primary)]">
                  {Object.values(checks).filter(Boolean).length}/{CREDIT_ANALYST_STATEMENT_CHECKLIST.length}
                </span>
              </div>
              <ul className="space-y-2.5 text-xs">
                {CREDIT_ANALYST_STATEMENT_CHECKLIST.map((item) => (
                  <li key={item}>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(checks[item])}
                        onChange={(e) => setChecks((p) => ({ ...p, [item]: e.target.checked }))}
                        className="mt-0.5 size-4 accent-[var(--bw-primary)]"
                      />
                      <span className="leading-snug">{item}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
