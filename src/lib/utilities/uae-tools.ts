/**
 * Betterway Mortgages OS — Pure UAE Banking, Financial, Compliance & Operations Micro-Utilities.
 * Zero external API calls; runs instantaneously client-side and server-side.
 */

export const UAE_BANK_CODES: Record<string, string> = {
  '003': 'Abu Dhabi Commercial Bank (ADCB)',
  '009': 'Arab Bank PLC',
  '011': 'Bank of Baroda',
  '019': 'Commercial Bank International (CBI)',
  '020': 'HSBC Bank Middle East',
  '021': 'Citibank N.A. UAE',
  '023': 'Commercial Bank of Dubai (CBD)',
  '024': 'Dubai Islamic Bank (DIB)',
  '026': 'Emirates NBD (ENBD)',
  '033': 'Mashreq Bank',
  '034': 'Emirates Islamic Bank (EIB)',
  '035': 'First Abu Dhabi Bank (FAB)',
  '038': 'National Bank of Fujairah (NBF)',
  '040': 'RAKBANK (National Bank of Ras Al Khaimah)',
  '041': 'Sharjah Islamic Bank (SIB)',
  '042': 'National Bank of Umm Al Qaiwain (NBQ)',
  '044': 'Standard Chartered Bank UAE',
  '045': 'United Arab Bank (UAB)',
  '046': 'Al Hilal Bank',
  '050': 'Abu Dhabi Islamic Bank (ADIB)',
  '057': 'Ajman Bank',
  '058': 'Al Masraf (Arab Bank for Investment & Foreign Trade)',
  '086': 'Wio Bank PJSC',
  '097': 'Ruya Community Islamic Bank',
};

export interface UaeIbanResult {
  valid: boolean;
  formatted: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  reason?: string;
}

/** ISO-7064 Mod-97-10 UAE IBAN validator + bank identifier. */
export function validateUaeIban(raw: string): UaeIbanResult {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^AE\d{21}$/.test(clean)) {
    return {
      valid: false,
      formatted: clean,
      bankCode: clean.slice(4, 7),
      bankName: 'Unknown',
      accountNumber: clean.slice(7),
      reason: 'UAE IBAN must start with AE followed by 21 digits (23 characters total).',
    };
  }
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let remainder = 0;
  for (let i = 0; i < numeric.length; i++) {
    remainder = (remainder * 10 + Number(numeric[i])) % 97;
  }
  const bankCode = clean.slice(4, 7);
  const formatted = clean.replace(/(.{4})/g, '$1 ').trim();
  return {
    valid: remainder === 1,
    formatted,
    bankCode,
    bankName: UAE_BANK_CODES[bankCode] || `UAE Bank (Code ${bankCode})`,
    accountNumber: clean.slice(7),
    reason: remainder === 1 ? undefined : 'Checksum failed (ISO-7064 Mod-97). Verify IBAN digits carefully.',
  };
}

export interface EmiratesIdResult {
  valid: boolean;
  formatted: string;
  masked: string;
  birthYear: number | null;
  reason?: string;
}

/** Validates 15-digit UAE Emirates ID (`784-YYYY-NNNNNNN-C`) including Luhn check digit. */
export function validateEmiratesId(raw: string): EmiratesIdResult {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 15 || !digits.startsWith('784')) {
    return {
      valid: false,
      formatted: raw,
      masked: '784-••••-•••••••-•',
      birthYear: null,
      reason: 'Emirates ID must be 15 digits starting with 784.',
    };
  }
  const birthYear = Number(digits.slice(3, 7));
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(digits[14 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  const luhnValid = sum % 10 === 0;
  const formatted = `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 14)}-${digits.slice(14)}`;
  const masked = `784-${digits.slice(3, 7)}-•••••${digits.slice(12, 14)}-${digits.slice(14)}`;
  const yearOk = birthYear >= 1920 && birthYear <= new Date().getFullYear();
  return {
    valid: luhnValid && yearOk,
    formatted,
    masked,
    birthYear: yearOk ? birthYear : null,
    reason: !yearOk
      ? 'Birth year segment appears out of range.'
      : !luhnValid
        ? 'Check digit failed Luhn verification.'
        : undefined,
  };
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const SCALES = ['', 'Thousand', 'Million', 'Billion'];

function chunkToEnglish(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    const t = TENS[Math.floor(n / 10)];
    const o = ONES[n % 10];
    parts.push(o ? `${t}-${o}` : t);
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(' ');
}

function intToEnglish(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];
  let n = Math.floor(Math.abs(num));
  let scaleIdx = 0;
  while (n > 0 && scaleIdx < SCALES.length) {
    const chunk = n % 1000;
    if (chunk > 0) {
      const words = chunkToEnglish(chunk);
      parts.unshift(SCALES[scaleIdx] ? `${words} ${SCALES[scaleIdx]}` : words);
    }
    n = Math.floor(n / 1000);
    scaleIdx++;
  }
  return parts.join(' ');
}

/** Formats AED amount into formal English Manager's Cheque / Invoice words & Arabic summary. */
export function aedAmountToWords(amount: number): { english: string; arabicSummary: string } {
  const safe = Number.isFinite(amount) && amount >= 0 ? Math.min(amount, 999_999_999_999.99) : 0;
  const totalFils = Math.round(safe * 100);
  const dirhams = Math.floor(totalFils / 100);
  const fils = totalFils % 100;
  const dWords = `${intToEnglish(dirhams)} UAE ${dirhams === 1 ? 'Dirham' : 'Dirhams'}`;
  const fWords = fils > 0 ? ` and ${intToEnglish(fils)} ${fils === 1 ? 'Fils' : 'Fils'}` : '';
  const english = `${dWords}${fWords} Only`;
  const arabicSummary = `فقط ${dirhams.toLocaleString('ar-AE')} درهم إماراتي${fils > 0 ? ` و${fils} فلس` : ''} لا غير`;
  return { english, arabicSummary };
}

export interface UaeMilestoneDate {
  step: number;
  label: string;
  businessDays: number;
  targetDate: string;
  dayName: string;
}

/** Adds UAE working days (Mon–Fri, skipping Saturday & Sunday federal weekend) in Asia/Dubai (UTC+4). */
export function addUaeBusinessDays(startIso: string, days: number): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startIso || '').trim());
  const baseMs = m
    ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 5, 0, 0) // 09:00 Asia/Dubai === 05:00 UTC
    : Date.parse(`${startIso}T09:00:00+04:00`);
  if (!Number.isFinite(baseMs)) return new Date();
  const targetDays = Number.isFinite(days) && days > 0 ? Math.min(Math.floor(days), 3650) : 0;
  // Shift by +4h so getUTCDay() matches Asia/Dubai calendar day regardless of host TZ (UAE has no DST).
  let dubaiMs = baseMs + 4 * 3_600_000;
  let added = 0;
  while (added < targetDays) {
    dubaiMs += 86_400_000;
    const dow = new Date(dubaiMs).getUTCDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return new Date(dubaiMs - 4 * 3_600_000);
}

export function calculateUaeMortgageTimeline(startDateIso: string): UaeMilestoneDate[] {
  const stages = [
    { step: 1, label: 'Case Login & Document Verification', cumDays: 1 },
    { step: 2, label: 'Bank Submission & AECB Credit Review', cumDays: 3 },
    { step: 3, label: 'Pre-Approval (AIP) Issued', cumDays: 7 },
    { step: 4, label: 'Property Valuation Report Completed', cumDays: 11 },
    { step: 5, label: 'Final Offer Letter (FOL) Issued & Signed', cumDays: 15 },
    { step: 6, label: 'Developer SOA & Mortgage e-NOC Cleared', cumDays: 20 },
    { step: 7, label: 'DLD Registration Trustee Transfer & Disbursal', cumDays: 23 },
  ];
  return stages.map((s) => {
    const dt = addUaeBusinessDays(startDateIso, s.cumDays);
    return {
      step: s.step,
      label: s.label,
      businessDays: s.cumDays,
      targetDate: new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Dubai',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(dt),
      dayName: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', weekday: 'short' }).format(dt),
    };
  });
}

/** Fixed reference FX rates vs 1 AED (AED is pegged to USD at 3.6725). */
export const AED_FX_RATES: Record<string, { name: string; perAed: number }> = {
  AED: { name: 'UAE Dirham', perAed: 1 },
  USD: { name: 'US Dollar (Pegged)', perAed: 1 / 3.6725 },
  EUR: { name: 'Euro', perAed: 0.251 },
  GBP: { name: 'British Pound', perAed: 0.214 },
  INR: { name: 'Indian Rupee', perAed: 23.15 },
  SAR: { name: 'Saudi Riyal', perAed: 1.021 },
  PKR: { name: 'Pakistani Rupee', perAed: 75.8 },
  RUB: { name: 'Russian Ruble', perAed: 25.4 },
  CNY: { name: 'Chinese Yuan', perAed: 1.97 },
};

export function convertCurrency(amount: number, from: string, to: string): number {
  if (!Number.isFinite(amount)) return 0;
  const f = AED_FX_RATES[from]?.perAed ?? 1;
  const t = AED_FX_RATES[to]?.perAed ?? 1;
  const inAed = amount / f;
  return inAed * t;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.startsWith('0') ? `971${digits.slice(1)}` : digits;
  return `https://wa.me/${normalized}${message.trim() ? `?text=${encodeURIComponent(message.trim())}` : ''}`;
}

export function generateSecureClientPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$!';
  const arr = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    throw new Error('Secure random generator unavailable.');
  }
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

function parseCsvRow(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

export function parseCsvToJson(csvText: string): Array<Record<string, string>> {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvRow(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = parseCsvRow(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h || `col_${i + 1}`] = vals[i] ?? '';
    });
    return row;
  });
}
