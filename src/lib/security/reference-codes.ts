import crypto from 'node:crypto';

/*
 * Client-facing reference numbers (BW-LGN-… case logins, BW-REF-… leads). The case reference is also the client
 * portal user name, so it must not be guessable: the old 4-digit tail allowed only 9,000 references a year, which
 * let someone try one common password against every client. New references end in 6 characters from a 32-letter
 * alphabet without look-alikes (0/O, 1/I/L): close to 900 million combinations a year. Old references keep working.
 */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no O, I, L, 0 or 1
export const REFERENCE_TAIL_LENGTH = 6;

export function randomReferenceTail(length = REFERENCE_TAIL_LENGTH): string {
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

/** A new `<prefix>-<year>-XXXXXX` reference not already in `existing` (compared case-insensitively). */
export function newReference(prefix: 'BW-LGN' | 'BW-REF', year: string, existing: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    const ref = `${prefix}-${year}-${randomReferenceTail()}`;
    if (!existing.has(ref) && !existing.has(ref.toLowerCase())) return ref;
  }
  return `${prefix}-${year}-${randomReferenceTail(10)}`;
}
