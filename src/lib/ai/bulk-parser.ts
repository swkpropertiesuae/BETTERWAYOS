export interface ParsedBulkLead {
  contactName: string;
  contactPhone: string;
  normalizedPhone: string;
  contactEmail: string;
  community: string;
  projectName: string;
  propertyPriceAed: number;
  notes: string;
}

export function normalizePhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('00971') && digits.length >= 12) return `+971${digits.slice(5)}`;
  if (digits.startsWith('971') && digits.length >= 11) return `+${digits}`;
  if (digits.startsWith('05') && digits.length === 10) return `+971${digits.slice(1)}`;
  if (digits.startsWith('5') && digits.length === 9) return `+971${digits}`;
  if (digits.startsWith('00') && digits.length >= 10) return `+${digits.slice(2)}`;
  if (String(raw || '').trim().startsWith('+') && digits.length >= 8) return `+${digits}`;
  return String(raw || '').trim();
}

function splitBulkLeadFields(line: string): string[] {
  // Use RFC-4180 quote-aware CSV parsing when the line contains quotes or commas without pipes/tabs/semicolons.
  if (line.includes('"') || (line.includes(',') && !/[\t|;]/.test(line))) {
    const out: string[] = [];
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
        const trimmed = cur.trim();
        if (trimmed) out.push(trimmed);
        cur = '';
      } else {
        cur += ch;
      }
    }
    const last = cur.trim();
    if (last) out.push(last);
    return out;
  }
  return line
    .split(/[,\t|;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function parseBulkLeadText(rawText: string, existingPhones: string[] = []): {
  items: ParsedBulkLead[];
  duplicatesSkipped: number;
  skippedLines: number;
} {
  const seen = new Set(
    existingPhones
      .map((p) => normalizePhone(p).replace(/\D/g, ''))
      .filter((d) => d.length >= 7),
  );
  const clamped = String(rawText || '').slice(0, 200_000);
  const lines = clamped
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 1000);

  const items: ParsedBulkLead[] = [];
  let duplicatesSkipped = 0;
  let skippedLines = 0;

  for (const line of lines) {
    // Skip obvious CSV headers
    if (/^(name|client|borrower|contact)\b/i.test(line) && /phone|mobile/i.test(line)) continue;

    // Collapse thousands commas in unquoted numbers (e.g. "AED 4,800,000" or "2,500,000") without touching quoted CSV fields.
    const normalizedLine = line.includes('"')
      ? line
      : line.replace(
          /(^|[\s,|;\t])((?:AED\s*)?\d{1,3}(?:,\d{3})+(?:\.\d+)?[mMkK]?)(?=$|[\s,|;\t])/gi,
          (_match, prefix: string, token: string) => `${prefix}${token.replace(/,/g, '')}`,
        );
    const parts = splitBulkLeadFields(normalizedLine);

    const emailMatch = line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const numParts = parts.filter((p) => /^(?:AED\s*)?[\d,.]+(?:[mMkK])?$/i.test(p));

    // Parse price first (handle 4.8M, 850K, 4800000, 3,450,000) so plain numeric prices aren't mistaken for phones
    let price = 2_500_000;
    const priceToken = numParts.find((n) => {
      const clean = n.replace(/AED|\s|,/gi, '');
      if (/[mM]$/.test(clean)) {
        const v = Number(clean.slice(0, -1));
        return Number.isFinite(v) && v > 0;
      }
      if (/[kK]$/.test(clean)) {
        const v = Number(clean.slice(0, -1));
        return Number.isFinite(v) && v * 1_000 >= 200_000;
      }
      if (
        n.startsWith('+') ||
        /^5\d{8}$/.test(clean) ||
        /^05\d{8}$/.test(clean) ||
        /^9715\d{8}$/.test(clean) ||
        /^009715\d{8}$/.test(clean)
      ) {
        return false;
      }
      const v = Number(clean);
      return Number.isFinite(v) && v >= 200_000 && v <= 500_000_000;
    });
    if (priceToken) {
      const clean = priceToken.replace(/AED|\s|,/gi, '');
      let candidate = price;
      if (/[mM]$/.test(clean)) candidate = Math.round(Number(clean.slice(0, -1)) * 1_000_000);
      else if (/[kK]$/.test(clean)) candidate = Math.round(Number(clean.slice(0, -1)) * 1_000);
      else candidate = Math.round(Number(clean));
      if (Number.isFinite(candidate) && candidate > 0 && candidate <= 500_000_000) {
        price = candidate;
      }
    }

    // Exclude UAE 15-digit Emirates IDs, BW reference codes, and matched price tokens from phone matching
    let lineForPhone = line
      .replace(/\b784[-.\s]?\d{4}[-.\s]?\d{7}[-.\s]?\d\b/g, ' ')
      .replace(/\bBW-[A-Z]+-\d{4}-\d+\b/gi, ' ')
      .replace(/\bAED\s*[\d,.]+(?:[mMkK])?\b/gi, ' ');
    if (priceToken) {
      lineForPhone = lineForPhone.replace(priceToken, ' ');
    }
    const explicitPhoneMatch =
      lineForPhone.match(/(?:\+|00)\d[\d\s\-()]{7,18}\d/) ??
      lineForPhone.match(/\b0?5\d(?:[\s\-]?\d){7}\b/) ??
      lineForPhone.match(/(?:\+?\d[\d\s\-()]{7,18}\d)/);

    if (!explicitPhoneMatch && parts.length < 2) {
      skippedLines += 1;
      continue;
    }

    const rawPhone = explicitPhoneMatch ? explicitPhoneMatch[0].trim() : parts[1] || '';
    const norm = normalizePhone(rawPhone);
    const digitsKey = norm.replace(/\D/g, '');

    if (digitsKey.length >= 7 && seen.has(digitsKey)) {
      duplicatesSkipped += 1;
      continue;
    }
    if (digitsKey.length >= 7) seen.add(digitsKey);

    const phonePrefix = digitsKey.length >= 7 ? digitsKey.slice(0, 7) : '';
    const textTokens = parts.filter(
      (p) =>
        p !== rawPhone &&
        (!emailMatch || !p.includes(emailMatch[0])) &&
        p !== priceToken &&
        (!phonePrefix || !p.replace(/\D/g, '').startsWith(phonePrefix)),
    );

    const contactName = textTokens[0] || parts[0] || 'Unnamed Enquiry';
    const community = textTokens[1] || 'Dubai';
    const projectName = textTokens[2] || '';

    items.push({
      contactName: contactName.slice(0, 120),
      contactPhone: norm,
      normalizedPhone: norm,
      contactEmail: emailMatch ? emailMatch[0].toLowerCase() : '',
      community: community.slice(0, 120),
      projectName: projectName.slice(0, 140),
      propertyPriceAed: price,
      notes: line.slice(0, 400),
    });
  }

  return { items, duplicatesSkipped, skippedLines };
}
