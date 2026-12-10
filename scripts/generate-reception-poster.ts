/**
 * Double-Sided A4 Reception Attendance Poster & Staff Quick-Start Guide Generator
 *
 * Produces a duplex-ready 2-page A4 Portrait HTML + PDF asset:
 *   - Side 1 (Front): Fixed Wall Attendance QR, 3-Step Check-In Guide, & Mobile App Download QR (os.betterwaymortgages.ae/app)
 *   - Side 2 (Back):  How to Sign In, How to Use Betterway OS (4-Step Daily Workflow), Do's & Don'ts, & Mobile App / Support strip
 *
 * Usage:
 *   npx tsx scripts/generate-reception-poster.ts
 *   WALL_QR_VERSION=2 BW_SESSION_SECRET="..." npx tsx scripts/generate-reception-poster.ts
 *   WALL_QR_TOKEN="BWFIXED:BR-OUDMETHA:V1:..." npx tsx scripts/generate-reception-poster.ts
 *   PDF=0 npx tsx scripts/generate-reception-poster.ts   (HTML only)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import QRCode from 'qrcode';
import { generateFixedWallQrToken } from '../src/lib/attendance/kiosk';
import { OFFICIAL_OFFICE_WIFI } from '../src/lib/attendance/office-network';
import {
  buildFrontCheckInSteps,
  getMobileAppDownloadUrl,
  POSTER_CORP_FOOTER,
  POSTER_DONTS,
  POSTER_DOS,
  POSTER_OS_WORKFLOW,
  POSTER_SIGN_IN_METHODS,
} from '../src/lib/attendance/poster-content';

const ROOT = path.resolve(__dirname, '..');
const PUB = path.join(ROOT, 'public');
const OUT_DIR = path.join(ROOT, 'print-kits', 'reception');

const esc = (s: string) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const CANONICAL_DARK_LOGO_REL = 'brand/betterway-logo-horizontal-dark-transparent.svg';

function readCanonicalLogoDataUri(): string {
  const svgPath = path.join(PUB, CANONICAL_DARK_LOGO_REL);
  const svgBytes = fs.readFileSync(svgPath);
  return `data:image/svg+xml;base64,${svgBytes.toString('base64')}`;
}

export interface ReceptionPosterOptions {
  wallQrToken: string;
  wallQrVersion: number;
  appDownloadUrl: string;
  branchName?: string;
  ssid?: string;
  radiusM?: number;
  shiftStart?: string;
  shiftEnd?: string;
  grace?: number;
  logoDarkSrc?: string;
}

export async function renderReceptionPosterHtml(opts: ReceptionPosterOptions): Promise<string> {
  const ssid = opts.ssid || OFFICIAL_OFFICE_WIFI.ssid;
  const branchName = opts.branchName || OFFICIAL_OFFICE_WIFI.branchName;
  const radiusM = opts.radiusM ?? OFFICIAL_OFFICE_WIFI.geofenceRadiusM;
  const shiftStart = opts.shiftStart || OFFICIAL_OFFICE_WIFI.shiftStartGst;
  const shiftEnd = opts.shiftEnd || OFFICIAL_OFFICE_WIFI.shiftEndGst;
  const grace = opts.grace ?? OFFICIAL_OFFICE_WIFI.graceMinutes;
  const logoDarkSrc = opts.logoDarkSrc || readCanonicalLogoDataUri();
  const displayAppHost = opts.appDownloadUrl.replace(/^https?:\/\//, '');

  const [wallQrSvg, appQrSvg] = await Promise.all([
    QRCode.toString(opts.wallQrToken, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#070E1A', light: '#FFFFFF' },
    }),
    QRCode.toString(opts.appDownloadUrl, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#070E1A', light: '#FFFFFF' },
    }),
  ]);

  const frontSteps = buildFrontCheckInSteps({ ssid, shiftStart, shiftEnd, grace });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Betterway Mortgages — Reception Attendance Poster &amp; Staff OS Guide (Duplex A4)</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  :root {
    --navy: #070E1A;
    --navy-soft: #0E1B30;
    --gold: #D7B158;
    --gold-ink: #8A6518;
    --emerald: #0E6954;
    --emerald-mid: #179373;
    --alabaster: #F1EFE9;
    --ink: #070E1A;
    --muted: #4A5568;
    --line: #DDD6C6;
    --crimson: #991B1B;
    --crimson-soft: #FEF2F2;
    --emerald-soft: #ECFDF5;
  }
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    background: #E5E2DA;
    font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
    color: var(--ink);
    -webkit-font-smoothing: antialiased;
  }
  .sheet {
    width: 210mm;
    height: 297mm;
    background: #FFFFFF;
    margin: 0 auto;
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    page-break-after: always;
    break-after: page;
  }
  .sheet:last-of-type {
    page-break-after: auto;
    break-after: auto;
  }
  @media screen {
    body { padding: 12mm 0; }
    .sheet {
      box-shadow: 0 18px 48px rgba(7, 14, 26, 0.22);
      margin-bottom: 12mm;
    }
  }

  /* ---------- Top Executive Header ---------- */
  .top-band {
    background: linear-gradient(135deg, #070E1A 0%, #0D1B2E 62%, #07332A 100%);
    color: #FFFFFF;
    padding: 6.5mm 12mm;
    border-bottom: 1.2mm solid var(--gold);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6mm;
  }
  .top-band.compact {
    padding: 5.5mm 12mm;
  }
  .brand-logo {
    height: 11.5mm;
    width: auto;
    display: block;
  }
  .top-band.compact .brand-logo {
    height: 10mm;
  }
  .top-meta {
    text-align: right;
  }
  .top-eyebrow {
    font-size: 7.5pt;
    font-weight: 800;
    letter-spacing: 1.9px;
    text-transform: uppercase;
    color: var(--gold);
  }
  .top-sub {
    font-size: 8pt;
    color: #CBD5E1;
    margin-top: 0.8mm;
  }

  /* ---------- Front Body ---------- */
  .front-body {
    flex: 1;
    padding: 6.5mm 12mm 5mm;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
  }
  .hero {
    text-align: center;
    width: 100%;
  }
  .hero-pill {
    display: inline-flex;
    align-items: center;
    gap: 1.8mm;
    padding: 1.2mm 4.2mm;
    border-radius: 999px;
    background: rgba(14, 105, 84, 0.1);
    border: 0.35mm solid rgba(14, 105, 84, 0.32);
    color: var(--emerald);
    font-size: 7.5pt;
    font-weight: 800;
    letter-spacing: 1.5px;
    text-transform: uppercase;
  }
  .hero-title {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 27pt;
    font-weight: 700;
    letter-spacing: -0.3px;
    color: var(--navy);
    line-height: 1.1;
    margin-top: 2.2mm;
  }
  .hero-sub {
    font-size: 9.8pt;
    color: var(--muted);
    margin-top: 1.8mm;
    line-height: 1.38;
  }

  /* ---------- Main Fixed QR Frame ---------- */
  .qr-stage {
    width: 100%;
    max-width: 142mm;
    border-radius: 6.5mm;
    border: 0.85mm solid var(--navy);
    background: linear-gradient(180deg, #FFFFFF 0%, #FAF8F3 100%);
    padding: 5.5mm 6mm 5mm;
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    box-shadow: 0 3mm 9mm rgba(7, 14, 26, 0.08);
  }
  .qr-stage-corner {
    position: absolute;
    width: 7.5mm;
    height: 7.5mm;
    border-color: var(--gold);
    border-style: solid;
  }
  .c-tl { top: 2.5mm; left: 2.5mm; border-width: 0.9mm 0 0 0.9mm; border-top-left-radius: 2.5mm; }
  .c-tr { top: 2.5mm; right: 2.5mm; border-width: 0.9mm 0.9mm 0 0; border-top-right-radius: 2.5mm; }
  .c-bl { bottom: 2.5mm; left: 2.5mm; border-width: 0 0 0.9mm 0.9mm; border-bottom-left-radius: 2.5mm; }
  .c-br { bottom: 2.5mm; right: 2.5mm; border-width: 0 0.9mm 0.9mm 0; border-bottom-right-radius: 2.5mm; }

  .qr-main-box {
    width: 76mm;
    height: 76mm;
    background: #FFFFFF;
    padding: 2mm;
    border-radius: 3.5mm;
    border: 0.45mm solid var(--line);
  }
  .qr-main-box svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .qr-caption {
    margin-top: 2.8mm;
    font-size: 8.4pt;
    font-weight: 700;
    color: var(--navy);
    text-align: center;
  }
  .qr-caption span {
    color: var(--emerald);
  }
  .qr-pills {
    margin-top: 2.4mm;
    display: flex;
    flex-wrap: nowrap;
    justify-content: center;
    gap: 1.8mm;
  }
  .qr-pill {
    font-size: 7.2pt;
    font-weight: 700;
    padding: 1mm 2.6mm;
    border-radius: 999px;
    background: var(--alabaster);
    border: 0.3mm solid var(--line);
    color: var(--navy);
    white-space: nowrap;
  }
  .qr-pill.gold {
    background: #070E1A;
    border-color: var(--gold);
    color: var(--gold);
  }

  /* ---------- 3-Step Check-In Grid ---------- */
  .steps-grid {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 3.5mm;
  }
  .step-card {
    background: var(--alabaster);
    border: 0.35mm solid var(--line);
    border-top: 0.9mm solid var(--emerald);
    border-radius: 3.5mm;
    padding: 3.5mm 3.8mm;
  }
  .step-kicker {
    font-size: 7pt;
    font-weight: 800;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: var(--emerald);
  }
  .step-title {
    font-size: 9.4pt;
    font-weight: 800;
    color: var(--navy);
    margin-top: 0.9mm;
  }
  .step-desc {
    font-size: 7.7pt;
    color: var(--muted);
    line-height: 1.38;
    margin-top: 1.2mm;
  }

  /* ---------- Front Mobile App Download Strip ---------- */
  .app-strip {
    width: 100%;
    border-radius: 4.5mm;
    background: linear-gradient(135deg, #070E1A 0%, #0B1D33 58%, #07382E 100%);
    border: 0.55mm solid var(--gold);
    color: #FFFFFF;
    padding: 4.2mm 5mm;
    display: flex;
    align-items: center;
    gap: 5mm;
  }
  .app-qr-pad {
    width: 28mm;
    height: 28mm;
    flex: 0 0 28mm;
    background: #FFFFFF;
    border-radius: 3mm;
    padding: 1.4mm;
    border: 0.55mm solid var(--gold);
  }
  .app-qr-pad svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .app-copy {
    flex: 1;
    min-width: 0;
  }
  .app-eyebrow {
    font-size: 7pt;
    font-weight: 800;
    letter-spacing: 1.5px;
    text-transform: uppercase;
    color: var(--gold);
  }
  .app-title {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 13pt;
    font-weight: 700;
    color: #FFFFFF;
    margin-top: 0.6mm;
  }
  .app-bullets {
    margin-top: 1.4mm;
    list-style: none;
    font-size: 7.7pt;
    color: #E2E8F0;
    line-height: 1.42;
  }
  .app-bullets li {
    margin-bottom: 0.5mm;
  }
  .app-bullets strong {
    color: var(--gold);
  }
  .app-domain-pill {
    display: inline-block;
    margin-top: 1.5mm;
    padding: 0.8mm 2.8mm;
    border-radius: 999px;
    background: rgba(215, 177, 88, 0.16);
    border: 0.3mm solid rgba(215, 177, 88, 0.5);
    color: var(--gold);
    font-size: 7.4pt;
    font-weight: 800;
    letter-spacing: 0.4px;
  }

  /* ---------- Back Page Body ---------- */
  .back-body {
    flex: 1;
    padding: 5mm 11mm 4mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 3.4mm;
  }
  .sec-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    border-bottom: 0.45mm solid var(--line);
    padding-bottom: 1.2mm;
    margin-bottom: 2.2mm;
  }
  .sec-kicker {
    font-size: 6.9pt;
    font-weight: 800;
    letter-spacing: 1.6px;
    text-transform: uppercase;
    color: var(--gold-ink);
  }
  .sec-title {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 12.5pt;
    font-weight: 700;
    color: var(--navy);
  }

  /* Section 1: Sign-In Grid */
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3.4mm;
  }
  .sign-card {
    background: var(--alabaster);
    border: 0.35mm solid var(--line);
    border-radius: 3.2mm;
    padding: 3.2mm 3.8mm;
  }
  .sign-badge {
    display: inline-block;
    font-size: 6.7pt;
    font-weight: 800;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: var(--emerald);
    margin-bottom: 0.8mm;
  }
  .sign-title {
    font-size: 9pt;
    font-weight: 800;
    color: var(--navy);
    margin-bottom: 1.6mm;
  }
  .num-list {
    list-style: none;
    counter-reset: s;
  }
  .num-list li {
    counter-increment: s;
    display: flex;
    gap: 1.8mm;
    font-size: 7.4pt;
    line-height: 1.35;
    color: #243044;
    margin-bottom: 1.1mm;
  }
  .num-list li:last-child { margin-bottom: 0; }
  .num-list li::before {
    content: counter(s);
    flex: 0 0 3.8mm;
    height: 3.8mm;
    border-radius: 50%;
    background: var(--navy);
    color: var(--gold);
    font-size: 6.6pt;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: 0.3mm;
  }

  /* Section 2: 4-Step OS Workflow */
  .wf-card {
    background: #FFFFFF;
    border: 0.35mm solid var(--line);
    border-left: 1.1mm solid var(--gold);
    border-radius: 2.8mm;
    padding: 2.8mm 3.4mm;
  }
  .wf-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 2mm;
    margin-bottom: 1mm;
  }
  .wf-head {
    display: flex;
    align-items: center;
    gap: 1.8mm;
  }
  .wf-num {
    font-size: 7.2pt;
    font-weight: 800;
    padding: 0.5mm 1.7mm;
    border-radius: 1.5mm;
    background: var(--navy);
    color: var(--gold);
  }
  .wf-title {
    font-size: 8.6pt;
    font-weight: 800;
    color: var(--navy);
  }
  .wf-tag {
    font-size: 6.6pt;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.7px;
    color: var(--emerald);
    background: rgba(14, 105, 84, 0.1);
    padding: 0.4mm 1.8mm;
    border-radius: 999px;
    white-space: nowrap;
  }
  .wf-desc {
    font-size: 7.4pt;
    line-height: 1.35;
    color: var(--muted);
  }

  /* Section 3: Do's & Don'ts */
  .rule-box {
    border-radius: 3.2mm;
    overflow: hidden;
    border: 0.35mm solid var(--line);
    display: flex;
    flex-direction: column;
  }
  .rule-box.dos { border-color: rgba(14, 105, 84, 0.35); background: #FAFEFC; }
  .rule-box.donts { border-color: rgba(153, 27, 27, 0.32); background: #FFFBFB; }
  .rule-head {
    padding: 2.2mm 3.6mm;
    font-size: 8.1pt;
    font-weight: 800;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: #FFFFFF;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .rule-box.dos .rule-head { background: var(--emerald); }
  .rule-box.donts .rule-head { background: var(--crimson); }
  .rule-list {
    list-style: none;
    padding: 2.4mm 3.4mm;
    display: flex;
    flex-direction: column;
    gap: 1.6mm;
  }
  .rule-item {
    display: flex;
    gap: 2mm;
    align-items: flex-start;
    font-size: 7.3pt;
    line-height: 1.32;
    color: #1F2937;
  }
  .rule-mark {
    flex: 0 0 3.8mm;
    height: 3.8mm;
    border-radius: 50%;
    font-size: 6.8pt;
    font-weight: 900;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: 0.25mm;
  }
  .dos .rule-mark { background: rgba(14, 105, 84, 0.14); color: var(--emerald); }
  .donts .rule-mark { background: rgba(153, 27, 27, 0.13); color: var(--crimson); }
  .rule-lead { font-weight: 800; color: var(--navy); }
  .rule-detail { color: var(--muted); display: block; font-size: 7pt; }

  /* Section 4: Back Bottom Strip */
  .back-bottom {
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    gap: 3.4mm;
  }
  .mini-app {
    background: var(--navy);
    color: #FFFFFF;
    border: 0.45mm solid var(--gold);
    border-radius: 3.4mm;
    padding: 3mm 3.8mm;
    display: flex;
    align-items: center;
    gap: 3.4mm;
  }
  .mini-qr {
    width: 21mm;
    height: 21mm;
    flex: 0 0 21mm;
    background: #FFFFFF;
    border-radius: 2.2mm;
    padding: 1mm;
    border: 0.4mm solid var(--gold);
  }
  .mini-qr svg { width: 100%; height: 100%; display: block; }
  .mini-app-title {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 10pt;
    font-weight: 700;
    color: #FFFFFF;
  }
  .mini-app-sub {
    font-size: 7pt;
    color: #CBD5E1;
    line-height: 1.35;
    margin-top: 0.8mm;
  }
  .mini-app-url {
    font-size: 7.1pt;
    font-weight: 800;
    color: var(--gold);
    margin-top: 1mm;
  }
  .support-box {
    background: var(--alabaster);
    border: 0.35mm solid var(--line);
    border-radius: 3.4mm;
    padding: 2.8mm 3.8mm;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1mm;
    font-size: 6.95pt;
    line-height: 1.3;
    color: #243044;
  }
  .support-title {
    font-size: 7pt;
    font-weight: 800;
    letter-spacing: 1.1px;
    text-transform: uppercase;
    color: var(--gold-ink);
  }
  .support-row b { color: var(--navy); }

  /* ---------- Footer Bar ---------- */
  .sheet-foot {
    background: var(--alabaster);
    border-top: 0.4mm solid var(--line);
    padding: 2.8mm 11mm;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 3mm;
    font-size: 6.8pt;
    color: var(--muted);
    white-space: nowrap;
  }
  .sheet-foot strong {
    color: var(--navy);
  }
  .sheet-foot .side-tag {
    font-weight: 800;
    color: var(--emerald);
  }
</style>
</head>
<body>

<!-- ===================== SIDE 1 (FRONT): RECEPTION ATTENDANCE POSTER ===================== -->
<section class="sheet" aria-label="Side 1 Front - Reception Attendance QR Poster">
  <header class="top-band">
    <img class="brand-logo" src="${esc(logoDarkSrc)}" data-canonical-asset="/brand/betterway-logo-horizontal-dark-transparent.svg" alt="Betterway Mortgages">
    <div class="top-meta">
      <div class="top-eyebrow">Official Reception Attendance Point</div>
      <div class="top-sub">${esc(branchName)}</div>
    </div>
  </header>

  <main class="front-body">
    <div class="hero">
      <div class="hero-pill">Fixed Wall QR · Scan Upon Arrival</div>
      <h1 class="hero-title">Staff Attendance Check-In</h1>
      <p class="hero-sub">
        Connect to <strong>${esc(ssid)}</strong> office Wi-Fi, open the <strong>Betterway Mobile App</strong>, and scan below every morning.
      </p>
    </div>

    <div class="qr-stage">
      <span class="qr-stage-corner c-tl"></span>
      <span class="qr-stage-corner c-tr"></span>
      <span class="qr-stage-corner c-bl"></span>
      <span class="qr-stage-corner c-br"></span>
      <div class="qr-main-box">${wallQrSvg}</div>
      <div class="qr-caption">
        Scan inside <span>Betterway Mobile App → Check-In</span> (do not use regular camera)
      </div>
      <div class="qr-pills">
        <span class="qr-pill">Wi-Fi: ${esc(ssid)}</span>
        <span class="qr-pill">Duty: ${esc(shiftStart)}–${esc(shiftEnd)} GST (+${grace}m Grace)</span>
        <span class="qr-pill gold">Signed Poster V${opts.wallQrVersion}</span>
      </div>
    </div>

    <div class="steps-grid">
      ${frontSteps
        .map(
          (s) => `
      <div class="step-card">
        <div class="step-kicker">${esc(s.step)} · ${esc(s.label)}</div>
        <div class="step-title">${esc(s.title)}</div>
        <p class="step-desc">${esc(s.detail)}</p>
      </div>`,
        )
        .join('')}
    </div>

    <div class="app-strip">
      <div class="app-qr-pad">${appQrSvg}</div>
      <div class="app-copy">
        <div class="app-eyebrow">Don’t Have the App Yet? · Scan With Your Phone Camera</div>
        <div class="app-title">Download Betterway Mobile App</div>
        <ul class="app-bullets">
          <li><strong>Android:</strong> Scan this QR → official download prepares &amp; starts automatically → tap <strong>Install</strong>.</li>
          <li><strong>iPhone:</strong> Scan with Safari → tap <strong>Share → Add to Home Screen</strong> for instant full-screen Betterway OS.</li>
        </ul>
        <div class="app-domain-pill">${esc(displayAppHost)} · Official Direct Download</div>
      </div>
    </div>
  </main>

  <footer class="sheet-foot">
    <span><strong>${esc(POSTER_CORP_FOOTER.legal)}</strong> · ${radiusM}m Geofence + Wi-Fi Lock</span>
    <span class="side-tag">Side 1 of 2 · Turn Over for Sign-In, OS Guide &amp; Do’s / Don’ts →</span>
  </footer>
</section>

<!-- ===================== SIDE 2 (BACK): SIGN-IN, OS GUIDE & DO'S / DON'TS ===================== -->
<section class="sheet" aria-label="Side 2 Back - Sign-In Guide, Betterway OS Workflow and Do's and Don'ts">
  <header class="top-band compact">
    <img class="brand-logo" src="${esc(logoDarkSrc)}" data-canonical-asset="/brand/betterway-logo-horizontal-dark-transparent.svg" alt="Betterway Mortgages">
    <div class="top-meta">
      <div class="top-eyebrow">Staff Quick-Start &amp; Attendance Policy</div>
      <div class="top-sub">How to Sign In · How to Use Betterway OS · Do’s &amp; Don’ts</div>
    </div>
  </header>

  <main class="back-body">
    <!-- 1. How to Sign In -->
    <div>
      <div class="sec-head">
        <div>
          <div class="sec-kicker">Section 01 · Access &amp; Authentication</div>
          <h2 class="sec-title">How to Sign In to Betterway OS &amp; Mobile App</h2>
        </div>
        <span class="sec-kicker">${esc(POSTER_CORP_FOOTER.osHost)}</span>
      </div>
      <div class="grid-2">
        ${POSTER_SIGN_IN_METHODS.map(
          (m) => `
        <div class="sign-card">
          <div class="sign-badge">${esc(m.badge)}</div>
          <div class="sign-title">${esc(m.title)}</div>
          <ol class="num-list">
            ${m.steps.map((st) => `<li><span>${esc(st)}</span></li>`).join('')}
          </ol>
        </div>`,
        ).join('')}
      </div>
    </div>

    <!-- 2. How to Use Betterway OS -->
    <div>
      <div class="sec-head">
        <div>
          <div class="sec-kicker">Section 02 · Daily Operations</div>
          <h2 class="sec-title">How to Use Betterway OS (Start to Close)</h2>
        </div>
        <span class="sec-kicker">Leads → Enquiry → Client (Case Login)</span>
      </div>
      <div class="grid-2">
        ${POSTER_OS_WORKFLOW.map(
          (w) => `
        <div class="wf-card">
          <div class="wf-top">
            <div class="wf-head">
              <span class="wf-num">${esc(w.num)}</span>
              <span class="wf-title">${esc(w.title)}</span>
            </div>
            <span class="wf-tag">${esc(w.tag)}</span>
          </div>
          <p class="wf-desc">${esc(w.detail)}</p>
        </div>`,
        ).join('')}
      </div>
    </div>

    <!-- 3. Do's & Don'ts -->
    <div>
      <div class="sec-head">
        <div>
          <div class="sec-kicker">Section 03 · Mandatory Standards</div>
          <h2 class="sec-title">Attendance &amp; Betterway OS — Do’s and Don’ts</h2>
        </div>
        <span class="sec-kicker">Audited Daily · Dubai GST</span>
      </div>
      <div class="grid-2">
        <div class="rule-box dos">
          <div class="rule-head">
            <span>✓ Do’s — Always Follow</span>
            <span>6 Rules</span>
          </div>
          <ul class="rule-list">
            ${POSTER_DOS.map(
              (r) => `
            <li class="rule-item">
              <span class="rule-mark">✓</span>
              <span><span class="rule-lead">${esc(r.lead)}</span><span class="rule-detail">${esc(r.detail)}</span></span>
            </li>`,
            ).join('')}
          </ul>
        </div>
        <div class="rule-box donts">
          <div class="rule-head">
            <span>✕ Don’ts — Strictly Prohibited</span>
            <span>6 Rules</span>
          </div>
          <ul class="rule-list">
            ${POSTER_DONTS.map(
              (r) => `
            <li class="rule-item">
              <span class="rule-mark">✕</span>
              <span><span class="rule-lead">${esc(r.lead)}</span><span class="rule-detail">${esc(r.detail)}</span></span>
            </li>`,
            ).join('')}
          </ul>
        </div>
      </div>
    </div>

    <!-- 4. Mobile App Download + Support Reference -->
    <div class="back-bottom">
      <div class="mini-app">
        <div class="mini-qr">${appQrSvg}</div>
        <div>
          <div class="mini-app-title">Get Betterway Mobile App</div>
          <div class="mini-app-sub">Scan with your phone camera for direct official Android download or iPhone setup.</div>
          <div class="mini-app-url">${esc(displayAppHost)}</div>
        </div>
      </div>
      <div class="support-box">
        <div class="support-title">Quick Reference &amp; Office Support</div>
        <div class="support-row"><b>Web OS:</b> ${esc(POSTER_CORP_FOOTER.osHost)}</div>
        <div class="support-row"><b>Client Portal:</b> ${esc(POSTER_CORP_FOOTER.portalHost)}</div>
        <div class="support-row"><b>Office Wi-Fi:</b> ${esc(ssid)} (5 GHz) · <b>Duty:</b> ${esc(shiftStart)}–${esc(shiftEnd)} GST</div>
        <div class="support-row"><b>Support:</b> ${esc(POSTER_CORP_FOOTER.supportEmail)} · ${esc(POSTER_CORP_FOOTER.mainPhone)}</div>
      </div>
    </div>
  </main>

  <footer class="sheet-foot">
    <span><strong>${esc(POSTER_CORP_FOOTER.legal)}</strong> · Internal Staff Asset</span>
    <span class="side-tag">Side 2 of 2 · Duplex Print: Flip on Long Edge (A4 Portrait)</span>
  </footer>
</section>

</body>
</html>`;
}

export async function generateReceptionPosterAsset() {
  const version = Math.max(1, Number(process.env.WALL_QR_VERSION || 1) || 1);
  const wallQrToken = process.env.WALL_QR_TOKEN?.trim() || generateFixedWallQrToken(version);
  const appDownloadUrl = getMobileAppDownloadUrl();

  const html = await renderReceptionPosterHtml({
    wallQrToken,
    wallQrVersion: version,
    appDownloadUrl,
  });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const htmlPath = path.join(OUT_DIR, 'betterway-reception-attendance-poster.html');
  const pdfPath = path.join(OUT_DIR, 'betterway-reception-attendance-poster.pdf');
  fs.writeFileSync(htmlPath, html, 'utf8');

  if (process.env.PDF !== '0') {
    execFileSync(
      'google-chrome',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--allow-file-access-from-files',
        '--no-pdf-header-footer',
        `--print-to-pdf=${pdfPath}`,
        'file://' + htmlPath,
      ],
      { stdio: 'ignore' },
    );
  }
  return { htmlPath, pdfPath };
}

if (require.main === module) {
  generateReceptionPosterAsset()
    .then(({ htmlPath, pdfPath }) => {
      console.log(`Generated double-sided reception poster:\n  HTML: ${htmlPath}\n  PDF:  ${pdfPath}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
