import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { OFFICIAL_ROSTER } from '@/lib/domain/staff';

// Documents in this repository describe roles, never people, and carry no personal paths or account handles.
const root = path.resolve(__dirname, '..');
// Shared accounts (for example "Office Admin") are roles, not people.
const GENERIC = new Set(['office', 'admin', 'system', 'betterway', 'advisory', 'desk', 'team', 'mortgages']);
const SKIP = new Set(['node_modules', '.git', '.next', 'android', 'ios', 'dist', 'www']);

function documents(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) documents(full, out);
    else if (entry.name.endsWith('.md') || entry.name === '.env.example') out.push(full);
  }
  return out;
}

describe('documents', () => {
  it('name no staff member and contain no personal paths or account handles', () => {
    const names = new Set<string>();
    for (const person of OFFICIAL_ROSTER) {
      for (const part of person.name.split(/\s+/)) if (part.length >= 4 && !GENERIC.has(part.toLowerCase())) names.add(part);
    }
    expect(names.size).toBeGreaterThan(0);
    const patterns: [RegExp, string][] = [
      ...[...names].map((n) => [new RegExp(`\\b${n}\\b`, 'i'), `staff name "${n}"`] as [RegExp, string]),
      [/[A-Z]:[\\/]Users[\\/]|\/home\/[a-z]+\/|\/Users\/[a-z]+\//i, 'personal file path'],
      [/@gmail\.com|swkproperties|mortgageuae17/i, 'personal or account handle'],
    ];
    const files = documents(root);
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      const rel = path.relative(root, file);
      for (const [pattern, reason] of patterns) expect(text, `${reason} in ${rel}`).not.toMatch(pattern);
    }
  });
});
