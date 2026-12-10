/**
 * UAE PDPL Decree-Law 45/2021 PII Shield:
 * Automatically strips Emirates IDs, IBANs (compact or spaced/hyphenated), UAE/international
 * phone numbers, payment cards, emails & passport refs before any text leaves Betterway's
 * Supabase boundary to an external LLM API.
 */
export function scrubPiiForLlm(input: string): { sanitized: string; redactions: number } {
  let text = String(input || '');
  let redactions = 0;

  const replacePattern = (regex: RegExp, token: string) => {
    text = text.replace(regex, () => {
      redactions += 1;
      return token;
    });
  };

  // UAE Emirates ID (784-YYYY-NNNNNNN-N, dot/space/hyphen delimited, or 15 digits starting with 784)
  replacePattern(/\b784[-.\s]?\d{4}[-.\s]?\d{7}[-.\s]?\d\b/g, '[REDACTED_EID]');
  // UAE & International IBANs — compact OR spaced/hyphenated (e.g. AE46 0260 0010 1588 9900 101)
  replacePattern(/\b[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]){11,26}\b/gi, '[REDACTED_IBAN]');
  // Email addresses
  replacePattern(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]');
  // Payment card numbers (13-19 digits grouped by spaces/hyphens or continuous)
  replacePattern(/\b(?:\d{4}[\s-]){3}\d{1,7}\b|\b\d{13,19}\b/g, '[REDACTED_CARD]');
  // UAE & International phone numbers (+971, 00971, +44, +91, local UAE 05x mobile formats)
  replacePattern(/(?:(?:\+|00)\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?)\d{3,4}[\s-]?\d{4,6}\b/g, '[REDACTED_PHONE]');
  replacePattern(/\b05[024568]\s*-?\s*\d{3}\s*-?\s*\d{4}\b/g, '[REDACTED_PHONE]');
  // Bank account numbers prefixed by label
  text = text.replace(/\b((?:bank\s+)?account(?:\s*(?:no|number|#))?[:\s]+)(\d{8,20})\b/gi, (_m: string, p1: string) => {
    redactions += 1;
    return `${p1}[REDACTED_ACCOUNT]`;
  });
  // Passport numbers prefixed by label
  text = text.replace(/\b(passport(?:\s*(?:no|number|#))?[:\s]+)([A-Z0-9]{6,12})\b/gi, (_m: string, p1: string) => {
    redactions += 1;
    return `${p1}[REDACTED_PASSPORT]`;
  });

  return { sanitized: text, redactions };
}
