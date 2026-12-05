/**
 * Syncs real Owner & Staff studio photos and profile metadata directly from the
 * official Betterway Mortgages public website repository (`swkpropertiesuae/BETTERWAYMORTGAGES`).
 *
 * Usage: npx tsx scripts/sync-website-staff.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { OFFICIAL_ROSTER, BETTERWAY_WEBSITE_CORP_DATA } from '../src/lib/domain/staff';

const RAW_BASE = `https://raw.githubusercontent.com/${BETTERWAY_WEBSITE_CORP_DATA.sourceRepo}/main`;

async function downloadFile(remoteRelPath: string, localAbsPath: string): Promise<boolean> {
  const url = `${RAW_BASE}/${remoteRelPath}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 500) return false;
  fs.mkdirSync(path.dirname(localAbsPath), { recursive: true });
  fs.writeFileSync(localAbsPath, buf);
  return true;
}

async function main() {
  const root = process.cwd();
  const staffWithPhotos = OFFICIAL_ROSTER.filter((s) => Boolean(s.avatarUrl));
  let okCount = 0;
  let totalCount = 0;

  for (const member of staffWithPhotos) {
    const targets = [
      `public/staff/${member.slug}.jpg`,
      `public/staff/${member.slug}-portrait-1080.webp`,
      `public/staff/main/${member.slug}-sm.webp`,
    ];
    for (const rel of targets) {
      totalCount++;
      const ok = await downloadFile(rel, path.join(root, rel));
      if (ok) okCount++;
      else console.warn(`[sync-website-staff] skipped ${rel}`);
    }
  }

  console.log(
    `WEBSITE_STAFF_SYNC_DONE: ${okCount}/${totalCount} real portraits synced from ${BETTERWAY_WEBSITE_CORP_DATA.sourceRepo}`,
  );
}

main().catch((err) => {
  console.error('WEBSITE_STAFF_SYNC_FAILED:', err);
  process.exit(1);
});
