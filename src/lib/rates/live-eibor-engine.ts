import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { triggerWebsiteRevalidate } from '@/lib/cms/service';
import {
  getDefaultLiveRatesSnapshot,
  resolveLiveBankMatrix,
  type LiveEiborTenors,
  type LiveRatesSnapshot,
  type PendingRateDraft,
  type RatesAutoSyncConfig,
} from '@/lib/domain/live-rates';

export const LIVE_RATES_HISTORY_KEY = 'live_market_rates_history_v1';
export const LIVE_RATES_AUTOSYNC_KEY = 'live_market_rates_autosync_v1';
export const LIVE_RATES_DRAFTS_KEY = 'live_market_rates_drafts_v1';

const CBUAE_SURFACE_URL = 'https://centralbank.ae/umbraco/Surface/Eibor/GetEiborData';
const CBUAE_PAGE_URL = 'https://centralbank.ae/en/forex-eibor/eibor-rates/';

const MONTH_MAP: Record<string, string> = {
  jan: '01', january: '01', يناير: '01',
  feb: '02', february: '02', فبراير: '02',
  mar: '03', march: '03', مارس: '03',
  apr: '04', april: '04', أبريل: '04', ابريل: '04',
  may: '05', مايو: '05',
  jun: '06', june: '06', يونيو: '06',
  jul: '07', july: '07', يوليو: '07',
  aug: '08', august: '08', أغسطس: '08', اغسطس: '08',
  sep: '09', sept: '09', september: '09', سبتمبر: '09',
  oct: '10', october: '10', أكتوبر: '10', اكتوبر: '10',
  nov: '11', november: '11', نوفمبر: '11',
  dec: '12', december: '12', ديسمبر: '12',
};

function isValidRate(v: unknown): v is number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0.05 && n <= 18;
}

function round6(v: number): number {
  return Math.round(v * 1_000_000) / 1_000_000;
}

function formatValidYmd(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || year < 2000 || year > 2099) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  const maxDay = new Date(year, month, 0).getDate();
  if (!Number.isInteger(day) || day < 1 || day > maxDay) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Normalizes CBUAE English/Arabic date strings ("04 December 2026", "04/12/2026", "2026-12-04") to YYYY-MM-DD. */
export function normalizeCbuaeDate(raw: string | null | undefined): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(s);
  if (iso) {
    return formatValidYmd(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }
  const dmySlash = /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})\b/.exec(s);
  if (dmySlash) {
    return formatValidYmd(Number(dmySlash[3]), Number(dmySlash[2]), Number(dmySlash[1]));
  }
  const tokens = s.replace(/[,]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 0; i < tokens.length - 2; i++) {
    const day = Number(tokens[i]);
    const mon = MONTH_MAP[tokens[i + 1].toLowerCase()];
    const year = Number(tokens[i + 2]);
    if (mon && year >= 2020 && year <= 2040) {
      const formatted = formatValidYmd(year, Number(mon), day);
      if (formatted) return formatted;
    }
  }
  return null;
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses official CBUAE EIBOR HTML tables (both English and Arabic headers) from
 * `centralbank.ae/en/forex-eibor/eibor-rates/` or `centralbank.ae/umbraco/Surface/Eibor/GetEiborData`.
 */
export function parseCbuaeEiborHtml(html: string, defaultBaseRatePct = 3.9): Partial<LiveEiborTenors> | null {
  if (!html || html.length < 40) return null;

  // Attempt JSON first if endpoint returned structured JSON payload
  const trimmed = html.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = parseExternalEiborJson(JSON.parse(trimmed), defaultBaseRatePct);
      if (parsed) return parsed;
    } catch {
      /* fall through to HTML parsing */
    }
  }

  const tables = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];
  for (const table of tables) {
    const rows = table.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    if (rows.length < 2) continue;

    const headerRowHtml = rows[0];
    if (!headerRowHtml) continue;
    const headerCells = (headerRowHtml.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) ?? []).map((c) => stripTags(c).toLowerCase());
    if (headerCells.length < 5) continue;

    const findCol = (patterns: RegExp[]) => headerCells.findIndex((h) => patterns.some((p) => p.test(h)));
    const idxDate = findCol([/\bdate\b/, /تاريخ/]);
    const idxValDate = findCol([/value\s*date/, /تاريخ\s*الاستحقاق/]);
    const idxOn = findCol([/o\/n/, /overnight/, /ليلة/]);
    const idx1w = findCol([/\b1\s*w/, /1\s*week/, /أسبوع/]);
    const idx1m = findCol([/\b1\s*m/, /1\s*month/, /شهر\s*واحد/]);
    const idx3m = findCol([/\b3\s*m/, /3\s*month/, /ثلاثة\s*أشهر/]);
    const idx6m = findCol([/\b6\s*m/, /6\s*month/, /ستة\s*أشهر/]);
    const idx1y = findCol([/\b1\s*y/, /1\s*year/, /12\s*m/, /سنة\s*واحدة/]);

    if (idx3m < 0 || idx1m < 0) continue;

    // Pick the newest valid data row (CBUAE tables list newest first or chronologically; take max ISO date)
    let best: { iso: string; result: Partial<LiveEiborTenors> } | null = null;
    for (let r = 1; r < rows.length; r++) {
      const cells = (rows[r].match(/<t[hd][\s\S]*?<\/t[hd]>/gi) ?? []).map((c) => stripTags(c));
      if (cells.length <= Math.max(idx1m, idx3m)) continue;

      const parseCellNum = (idx: number) => {
        if (idx < 0 || idx >= cells.length) return NaN;
        const m = /\d+(?:\.\d+)?/.exec(cells[idx].replace(/,/g, ''));
        return m ? Number(m[0]) : NaN;
      };

      const threeMonth = parseCellNum(idx3m);
      const oneMonth = parseCellNum(idx1m);
      if (!isValidRate(threeMonth) || !isValidRate(oneMonth)) continue;

      const overnight = parseCellNum(idxOn);
      const oneWeek = parseCellNum(idx1w);
      const sixMonth = parseCellNum(idx6m);
      const oneYear = parseCellNum(idx1y);
      const iso = (idxDate >= 0 ? normalizeCbuaeDate(cells[idxDate]) : null) || new Date().toISOString().slice(0, 10);
      const valDate = idxValDate >= 0 ? normalizeCbuaeDate(cells[idxValDate]) || undefined : undefined;

      const candidate: Partial<LiveEiborTenors> = {
        asOfDate: iso,
        valueDate: valDate,
        baseRatePct: defaultBaseRatePct,
        overnight: isValidRate(overnight) ? round6(overnight) : undefined,
        oneWeek: isValidRate(oneWeek) ? round6(oneWeek) : undefined,
        oneMonth: round6(oneMonth),
        threeMonth: round6(threeMonth),
        sixMonth: isValidRate(sixMonth) ? round6(sixMonth) : undefined,
        oneYear: isValidRate(oneYear) ? round6(oneYear) : undefined,
      };
      if (!best || iso >= best.iso) {
        best = { iso, result: candidate };
      }
    }
    if (best) return best.result;
  }

  return null;
}

/**
 * Normalizes structured EIBOR JSON responses from licensed enterprise APIs
 * (LSEG/Refinitiv proxy, TradingEconomics, custom webhook, or CBUAE JSON payload).
 */
export function parseExternalEiborJson(payload: unknown, defaultBaseRatePct = 3.9): Partial<LiveEiborTenors> | null {
  if (!payload || typeof payload !== 'object') return null;

  // Handle array payloads (e.g., TradingEconomics or multi-day history arrays)
  if (Array.isArray(payload)) {
    const entries = payload.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    if (entries.length === 0) return null;

    // Case 1: Array of daily rows containing { threeMonth / EIBOR_3M / ... }
    const directRow = entries[entries.length - 1];
    const direct = parseExternalEiborJson(directRow, defaultBaseRatePct);
    if (direct && isValidRate(direct.threeMonth)) return direct;

    // Case 2: TradingEconomics indicator rows [{ Category/Title, LatestValue, LatestValueDate }]
    const mapped: Partial<LiveEiborTenors> = { baseRatePct: defaultBaseRatePct };
    for (const item of entries) {
      const label = String(item.Title || item.Category || item.Symbol || item.tenor || '').toLowerCase();
      const val = Number(item.LatestValue ?? item.Value ?? item.value ?? item.rate);
      if (!isValidRate(val)) continue;
      if (label.includes('3 month') || label.includes('3m') || label.includes('interbank')) mapped.threeMonth = round6(val);
      else if (label.includes('1 month') || label.includes('1m')) mapped.oneMonth = round6(val);
      else if (label.includes('6 month') || label.includes('6m')) mapped.sixMonth = round6(val);
      else if (label.includes('1 year') || label.includes('12m') || label.includes('1y')) mapped.oneYear = round6(val);
      else if (label.includes('1 week') || label.includes('1w')) mapped.oneWeek = round6(val);
      else if (label.includes('overnight') || label.includes('o/n')) mapped.overnight = round6(val);
      else if (label.includes('base') || label.includes('interest rate')) mapped.baseRatePct = round6(val);
      const dt = normalizeCbuaeDate(String(item.LatestValueDate || item.DateTime || item.date || ''));
      if (dt) mapped.asOfDate = dt;
    }
    return isValidRate(mapped.threeMonth) ? mapped : null;
  }

  const root = payload as Record<string, unknown>;
  const nested =
    (root.eibor && typeof root.eibor === 'object' ? (root.eibor as Record<string, unknown>) : null) ||
    (root.latest && typeof root.latest === 'object' ? (root.latest as Record<string, unknown>) : null) ||
    (root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null) ||
    root;

  if (Array.isArray(root.data)) {
    const arrRes = parseExternalEiborJson(root.data, defaultBaseRatePct);
    if (arrRes) return arrRes;
  }

  const pick = (...keys: string[]) => {
    for (const k of keys) {
      if (k in nested && isValidRate(nested[k])) return round6(Number(nested[k]));
      if (k in root && isValidRate(root[k])) return round6(Number(root[k]));
    }
    return undefined;
  };

  const threeMonth = pick('threeMonth', '3M', '3m', 'eibor3m', 'eibor_3m', 'ThreeMonth', 'three_month');
  if (!isValidRate(threeMonth)) return null;

  const asOfDate =
    normalizeCbuaeDate(String(nested.asOfDate || nested.date || root.asOfDate || root.date || '')) ||
    new Date().toISOString().slice(0, 10);
  const valueDate = normalizeCbuaeDate(String(nested.valueDate || root.valueDate || '')) || undefined;

  return {
    asOfDate,
    valueDate,
    baseRatePct: pick('baseRatePct', 'baseRate', 'base_rate', 'cbuaeBaseRate') ?? defaultBaseRatePct,
    overnight: pick('overnight', 'ON', 'O/N', 'o_n', 'Overnight'),
    oneWeek: pick('oneWeek', '1W', '1w', 'OneWeek', 'one_week'),
    oneMonth: pick('oneMonth', '1M', '1m', 'eibor1m', 'eibor_1m', 'OneMonth', 'one_month'),
    threeMonth,
    sixMonth: pick('sixMonth', '6M', '6m', 'eibor6m', 'eibor_6m', 'SixMonth', 'six_month'),
    oneYear: pick('oneYear', '1Y', '1y', '12M', 'OneYear', 'one_year'),
  };
}

export interface LiveEiborFetchResult {
  ok: boolean;
  live: boolean;
  provider: string;
  source: string;
  eibor?: Partial<LiveEiborTenors>;
  attempts: Array<{ provider: string; status: string }>;
}

/**
 * Multi-source live CBUAE EIBOR fetcher (respects standard HTTP only — zero bot bypasses):
 * 1. Configured licensed enterprise feed (`BW_EIBOR_API_URL` + optional `BW_EIBOR_API_KEY`)
 * 2. TradingEconomics API (`BW_TRADING_ECONOMICS_KEY`)
 * 3. Direct CBUAE public EIBOR surface & table endpoints (`centralbank.ae`)
 * 4. Optional custom fallback URL (`BW_EIBOR_FALLBACK_URL`)
 */
export async function fetchLiveCbuaeEibor(prevBaseRatePct = 3.9): Promise<LiveEiborFetchResult> {
  const attempts: Array<{ provider: string; status: string }> = [];

  const tryFetchText = async (url: string, headers: Record<string, string> = {}, timeoutMs = 5500) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json, text/html;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent': 'BetterwayMortgagesOS/3.0 (+https://betterwaymortgages.com)',
          ...headers,
        },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) return { ok: false as const, status: `HTTP ${res.status}` };
      const text = await res.text();
      return { ok: true as const, text };
    } catch (err: unknown) {
      return {
        ok: false as const,
        status: err instanceof Error ? err.message.slice(0, 60) : 'network error',
      };
    } finally {
      clearTimeout(timer);
    }
  };

  // 1. Licensed Enterprise EIBOR API (LSEG/Refinitiv proxy or custom JSON feed)
  const customUrl = process.env.BW_EIBOR_API_URL?.trim();
  if (customUrl && /^https:\/\//i.test(customUrl)) {
    const apiKey = process.env.BW_EIBOR_API_KEY?.trim();
    const hdrs: Record<string, string> = apiKey ? { Authorization: `Bearer ${apiKey}`, 'x-api-key': apiKey } : {};
    const res = await tryFetchText(customUrl, hdrs);
    if (res.ok) {
      const parsed = parseCbuaeEiborHtml(res.text, prevBaseRatePct);
      if (parsed && isValidRate(parsed.threeMonth)) {
        attempts.push({ provider: 'Licensed Enterprise EIBOR API', status: 'OK' });
        return {
          ok: true,
          live: true,
          provider: 'Licensed Enterprise EIBOR API',
          source: `Live Enterprise EIBOR API (${parsed.asOfDate})`,
          eibor: { ...parsed, source: 'Licensed Enterprise EIBOR Feed', fetchedAtIso: new Date().toISOString() },
          attempts,
        };
      }
      attempts.push({ provider: 'Licensed Enterprise EIBOR API', status: 'Unparseable response' });
    } else {
      attempts.push({ provider: 'Licensed Enterprise EIBOR API', status: res.status });
    }
  }

  // 2. TradingEconomics official API (when key configured)
  const teKey = process.env.BW_TRADING_ECONOMICS_KEY?.trim();
  if (teKey) {
    const teUrl = `https://api.tradingeconomics.com/country/united%20arab%20emirates?c=${encodeURIComponent(teKey)}&f=json`;
    const res = await tryFetchText(teUrl);
    if (res.ok) {
      try {
        const parsed = parseExternalEiborJson(JSON.parse(res.text), prevBaseRatePct);
        if (parsed && isValidRate(parsed.threeMonth)) {
          attempts.push({ provider: 'TradingEconomics UAE EIBOR', status: 'OK' });
          return {
            ok: true,
            live: true,
            provider: 'TradingEconomics',
            source: `TradingEconomics UAE EIBOR (${parsed.asOfDate})`,
            eibor: { ...parsed, source: 'TradingEconomics / CBUAE', fetchedAtIso: new Date().toISOString() },
            attempts,
          };
        }
        attempts.push({ provider: 'TradingEconomics UAE EIBOR', status: 'No 3M EIBOR row' });
      } catch {
        attempts.push({ provider: 'TradingEconomics UAE EIBOR', status: 'Invalid JSON' });
      }
    } else {
      attempts.push({ provider: 'TradingEconomics UAE EIBOR', status: res.status });
    }
  }

  // 3. Direct CBUAE official public endpoints (respectful standard HTTP GET)
  for (const [label, url] of [
    ['CBUAE Official Surface', CBUAE_SURFACE_URL],
    ['CBUAE Official EIBOR Page', CBUAE_PAGE_URL],
  ] as const) {
    const res = await tryFetchText(url);
    if (res.ok) {
      const parsed = parseCbuaeEiborHtml(res.text, prevBaseRatePct);
      if (parsed && isValidRate(parsed.threeMonth)) {
        attempts.push({ provider: label, status: 'OK' });
        return {
          ok: true,
          live: true,
          provider: label,
          source: `Central Bank of the UAE Official Fixing (${parsed.asOfDate})`,
          eibor: { ...parsed, source: 'Central Bank of the UAE (centralbank.ae)', fetchedAtIso: new Date().toISOString() },
          attempts,
        };
      }
      attempts.push({ provider: label, status: 'HTML parsed without EIBOR table' });
    } else {
      attempts.push({ provider: label, status: res.status });
    }
  }

  // 4. Optional fallback feed URL
  const fallbackUrl = process.env.BW_EIBOR_FALLBACK_URL?.trim();
  if (fallbackUrl && /^https:\/\//i.test(fallbackUrl)) {
    const res = await tryFetchText(fallbackUrl);
    if (res.ok) {
      const parsed = parseCbuaeEiborHtml(res.text, prevBaseRatePct);
      if (parsed && isValidRate(parsed.threeMonth)) {
        attempts.push({ provider: 'Configured EIBOR Fallback Feed', status: 'OK' });
        return {
          ok: true,
          live: true,
          provider: 'Configured EIBOR Fallback Feed',
          source: `Synced CBUAE EIBOR Feed (${parsed.asOfDate})`,
          eibor: { ...parsed, source: 'Configured EIBOR Feed', fetchedAtIso: new Date().toISOString() },
          attempts,
        };
      }
      attempts.push({ provider: 'Configured EIBOR Fallback Feed', status: 'No EIBOR data' });
    } else {
      attempts.push({ provider: 'Configured EIBOR Fallback Feed', status: res.status });
    }
  }

  return {
    ok: false,
    live: false,
    provider: 'Verified CBUAE Snapshot Fallback',
    source: 'Retained verified CBUAE EIBOR snapshot (configure BW_EIBOR_API_URL or push via /api/v1/rates/cron-sync)',
    attempts,
  };
}

export async function fetchLiveAedFx(): Promise<{
  ok: boolean;
  fxPerAed?: Record<'USD' | 'EUR' | 'GBP' | 'SAR' | 'INR', number>;
  source: string;
}> {
  const endpoints = [
    { url: 'https://open.er-api.com/v6/latest/AED', label: 'Live FX Feed (open.er-api.com / AED Base)' },
    { url: 'https://api.exchangerate-api.com/v4/latest/AED', label: 'Live FX Feed (exchangerate-api.com / AED Base)' },
  ];

  for (const ep of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3800);
    try {
      const res = await fetch(ep.url, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) continue;
      const data = (await res.json()) as { result?: string; rates?: Record<string, number> };
      const r = data?.rates;
      if (r && r.USD && r.EUR && r.GBP && r.SAR && r.INR) {
        return {
          ok: true,
          fxPerAed: {
            USD: Number(r.USD),
            EUR: Number(r.EUR),
            GBP: Number(r.GBP),
            SAR: Number(r.SAR),
            INR: Number(r.INR),
          },
          source: ep.label,
        };
      }
    } catch {
      /* try next FX provider */
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, source: 'Cached CBUAE / Market Fallback' };
}

export async function loadLiveRatesHistory(): Promise<LiveRatesSnapshot[]> {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const db = await getSupabaseAdmin();
      const { data } = await db.from('app_settings').select('value').eq('key', LIVE_RATES_HISTORY_KEY).maybeSingle();
      const arr = Array.isArray(data?.value) ? (data.value as LiveRatesSnapshot[]) : [];
      if (arr.length > 0) {
        // Ensure baseline fields (oneWeek, valueDate) exist on legacy snapshots,
        // and auto-upgrade the head snapshot's EIBOR when its fixing date is strictly older than our verified CBUAE fixing.
        const base = getDefaultLiveRatesSnapshot();
        let upgradedHead = false;
        const normalized = arr.map((s, idx) => {
          const mergedEibor = { ...base.eibor, ...s.eibor };
          if (idx === 0 && mergedEibor.asOfDate && base.eibor.asOfDate && mergedEibor.asOfDate < base.eibor.asOfDate) {
            upgradedHead = true;
            return {
              ...s,
              eibor: { ...base.eibor },
              source: `${base.eibor.source || 'Central Bank of the UAE'} (${base.eibor.asOfDate}) · ${s.source}`,
            };
          }
          return { ...s, eibor: mergedEibor };
        });
        if (upgradedHead) {
          try {
            await db
              .from('app_settings')
              .upsert(
                { key: LIVE_RATES_HISTORY_KEY, value: normalized.slice(0, 50), updated_at: new Date().toISOString() },
                { onConflict: 'key' },
              );
            if (normalized[0]) {
              await mirrorRatesToWebsiteAndSettings(normalized[0]);
            }
          } catch {
            /* non-fatal persistence upgrade */
          }
        }
        return normalized;
      }
    } catch {
      /* fall back cleanly */
    }
  }
  return [getDefaultLiveRatesSnapshot()];
}

export async function getLatestLiveRatesSnapshot(): Promise<LiveRatesSnapshot> {
  const history = await loadLiveRatesHistory();
  return history[0] ?? getDefaultLiveRatesSnapshot();
}

export async function saveLiveRatesHistory(history: LiveRatesSnapshot[]): Promise<boolean> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return false;
  }
  try {
    const db = await getSupabaseAdmin();
    const trimmed = history.slice(0, 50); // retain last 50 immutable snapshots
    const { error } = await db
      .from('app_settings')
      .upsert(
        { key: LIVE_RATES_HISTORY_KEY, value: trimmed, updated_at: new Date().toISOString() },
        { onConflict: 'key' },
      );
    return !error;
  } catch {
    return false;
  }
}

export async function loadRatesAutoSyncConfig(): Promise<RatesAutoSyncConfig> {
  const defaults: RatesAutoSyncConfig = {
    googleSheetCsvUrl: process.env.BW_BANK_RATES_SHEET_CSV_URL?.trim() || '',
    eiborProviderLabel: process.env.BW_EIBOR_API_URL?.trim()
      ? 'Licensed Enterprise EIBOR API + CBUAE'
      : process.env.BW_TRADING_ECONOMICS_KEY?.trim()
        ? 'TradingEconomics + CBUAE'
        : 'Official CBUAE Daily Fixing (11:30 AM GST Cron)',
    dailyCronDubaiGst: '11:30 AM Dubai GST (Mon–Fri)',
  };

  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const db = await getSupabaseAdmin();
      const { data } = await db.from('app_settings').select('value').eq('key', LIVE_RATES_AUTOSYNC_KEY).maybeSingle();
      if (data?.value && typeof data.value === 'object') {
        return { ...defaults, ...(data.value as Partial<RatesAutoSyncConfig>) };
      }
    } catch {
      /* fallback */
    }
  }
  return defaults;
}

export async function saveRatesAutoSyncConfig(patch: Partial<RatesAutoSyncConfig>): Promise<RatesAutoSyncConfig> {
  const current = await loadRatesAutoSyncConfig();
  const next: RatesAutoSyncConfig = { ...current, ...patch };
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const db = await getSupabaseAdmin();
      await db
        .from('app_settings')
        .upsert(
          { key: LIVE_RATES_AUTOSYNC_KEY, value: next, updated_at: new Date().toISOString() },
          { onConflict: 'key' },
        );
    } catch {
      /* non-fatal */
    }
  }
  return next;
}

export const LIVE_RATES_DRAFT_PREFIX = 'live_market_rates_draft:';
let rateDraftMutex: Promise<unknown> = Promise.resolve();

async function withRateDraftLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = rateDraftMutex;
  let release!: () => void;
  const current = new Promise<void>((res) => {
    release = res;
  });
  rateDraftMutex = prev.then(() => current, () => current);
  await prev.catch(() => undefined);
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function loadPendingRateDrafts(): Promise<PendingRateDraft[]> {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    try {
      const db = await getSupabaseAdmin();
      const [{ data: legacy }, { data: perRow }] = await Promise.all([
        db.from('app_settings').select('value').eq('key', LIVE_RATES_DRAFTS_KEY).maybeSingle(),
        db.from('app_settings').select('key,value').like('key', `${LIVE_RATES_DRAFT_PREFIX}%`).limit(100),
      ]);
      const byId = new Map<string, PendingRateDraft>();
      if (Array.isArray(legacy?.value)) {
        for (const d of legacy.value as PendingRateDraft[]) {
          if (d?.id) byId.set(d.id, d);
        }
      }
      for (const row of perRow ?? []) {
        const d = row?.value as PendingRateDraft | undefined;
        if (d?.id) byId.set(d.id, d);
      }
      return [...byId.values()].sort((a, b) => String(b.createdAtIso ?? '').localeCompare(String(a.createdAtIso ?? '')));
    } catch {
      /* fallback */
    }
  }
  return [];
}

export async function savePendingRateDrafts(drafts: PendingRateDraft[]): Promise<boolean> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return false;
  }
  return withRateDraftLock(async () => {
    try {
      const db = await getSupabaseAdmin();
      const trimmed = drafts.filter((d) => Boolean(d?.id)).slice(0, 30);
      const nowIso = new Date().toISOString();
      if (trimmed.length > 0) {
        const upserts = trimmed.map((d) => ({
          key: `${LIVE_RATES_DRAFT_PREFIX}${d.id}`,
          value: d,
          updated_at: nowIso,
        }));
        const { error } = await db.from('app_settings').upsert(upserts, { onConflict: 'key' });
        if (error) return false;
      }
      const keepKeys = new Set(trimmed.map((d) => `${LIVE_RATES_DRAFT_PREFIX}${d.id}`));
      const { data: existingRows } = await db
        .from('app_settings')
        .select('key')
        .like('key', `${LIVE_RATES_DRAFT_PREFIX}%`)
        .limit(200);
      const staleKeys = (existingRows ?? [])
        .map((r) => String(r.key))
        .filter((k) => !keepKeys.has(k));
      staleKeys.push(LIVE_RATES_DRAFTS_KEY);
      if (staleKeys.length > 0) {
        await db.from('app_settings').delete().in('key', staleKeys).then(() => undefined, () => undefined);
      }
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * Mirrors the newly published LiveRatesSnapshot into:
 * 1. `app_settings.eibor_snapshot` (consumed by Settings, Backup, Public CMS)
 * 2. `website_bank_rates` (consumed by public website betterwaymortgages.com)
 * 3. Triggers signed website cache revalidation (`triggerWebsiteRevalidate`).
 */
export async function mirrorRatesToWebsiteAndSettings(snapshot: LiveRatesSnapshot): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return;
  }
  try {
    const db = await getSupabaseAdmin();
    await db
      .from('app_settings')
      .upsert(
        {
          key: 'eibor_snapshot',
          value: {
            asOfDate: snapshot.eibor.asOfDate,
            valueDate: snapshot.eibor.valueDate,
            baseRatePct: snapshot.eibor.baseRatePct,
            latest: {
              overnight: snapshot.eibor.overnight,
              oneWeek: snapshot.eibor.oneWeek,
              oneMonth: snapshot.eibor.oneMonth,
              threeMonth: snapshot.eibor.threeMonth,
              sixMonth: snapshot.eibor.sixMonth,
              oneYear: snapshot.eibor.oneYear,
            },
            source: snapshot.eibor.source || snapshot.source,
            snapshotVersion: snapshot.version,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' },
      );

    // Sync headline STL rates to website_bank_rates if table exists
    const resolved = resolveLiveBankMatrix(snapshot.bankOverrides, snapshot.eibor);
    for (const bank of resolved) {
      const stl = bank.profiles.STL;
      if (!stl || stl.fixedRatePct == null) continue;
      await db
        .from('website_bank_rates')
        .update({
          rate_pct: stl.fixedRatePct,
          updated_at: new Date().toISOString(),
        })
        .ilike('bank_name', `%${bank.name}%`);
    }

    await triggerWebsiteRevalidate('betterway-cms');
  } catch {
    /* non-fatal mirror */
  }
}
