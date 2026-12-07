import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { PLAY_STORE_URL } from '@/components/os/MobileAppDownloadCard';

const ROOT = path.resolve(__dirname, '..');

describe('OS home links to the mobile app', () => {
  it('Google Play link matches the Android package in mobile/app.json', () => {
    const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'mobile/app.json'), 'utf8')).expo;
    expect(PLAY_STORE_URL).toBe(`https://play.google.com/store/apps/details?id=${app.android.package}`);
  });

  it('the home page renders the download card', () => {
    const page = fs.readFileSync(path.join(ROOT, 'src/app/os/page.tsx'), 'utf8');
    expect(page).toContain("import { MobileAppDownloadCard } from '@/components/os/MobileAppDownloadCard'");
    expect(page).toContain('<MobileAppDownloadCard />');
  });

  it('the APK backup only uses an https link from the release feed', () => {
    const card = fs.readFileSync(path.join(ROOT, 'src/components/os/MobileAppDownloadCard.tsx'), 'utf8');
    expect(card).toContain("fetch('/api/v1/public/mobile-release'");
    expect(card).toContain("asset?.url?.startsWith('https://')");
  });
});
