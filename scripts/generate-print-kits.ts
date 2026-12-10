/**
 * Print Kit generator — Betterway Mortgages
 *
 * Produces print-ready A4 HTML (+ PDF via headless Chrome) for:
 *   1. Company brochure (tri-fold style, 2 landscape sides)
 *   2. One premium client booklet per staff member (cover, about, journey, checklists, costs, notes, back cover)
 *   3. One standalone document checklist per staff member (2 pages)
 *
 * Run:  npx tsx scripts/generate-print-kits.ts            (HTML + PDF)
 *       PDF=0 npx tsx scripts/generate-print-kits.ts      (HTML only)
 * Output: print-kits/  (generated, safe to re-run)
 *
 * Internal fields (salary, targets) are never printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import QRCode from 'qrcode';
import { OFFICIAL_ROSTER, BETTERWAY_WEBSITE_CORP_DATA as C, type StaffProfileSeed } from '../src/lib/domain/staff';
import { generateReceptionPosterAsset } from './generate-reception-poster';

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'print-kits');
const PUB = path.join(ROOT, 'public');
const CARD_BASE = (process.env.NEXT_PUBLIC_APP_URL || 'https://os.betterwaymortgages.ae').replace(/\/+$/, '');
const fileUrl = (rel: string) => 'file://' + path.join(PUB, rel.replace(/^\//, ''));
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const phone = (raw: string) => {
  const d = raw.replace(/\D/g, '');
  return d.startsWith('971') && d.length === 12 ? `+971 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : raw;
};

const LOGO_LIGHT = fileUrl('brand/betterway-logo-horizontal-light-transparent.svg');
const LOGO_DARK = fileUrl('brand/betterway-logo-horizontal-dark-transparent.svg');
const ICON = fileUrl('brand/betterway-icon.svg');

const CSS = `
@page { size: A4; margin: 0 }
@page land { size: A4 landscape; margin: 0 }
:root { --navy:#070E1A; --gold:#D7B158; --gold-ink:#8A6518; --emerald:#0E6954; --alabaster:#F1EFE9; --ink:#0E1624; --muted:#5B6575; --line:#DDD6C6 }
* { box-sizing:border-box; margin:0; padding:0; -webkit-print-color-adjust:exact; print-color-adjust:exact }
body { font-family:'Helvetica Neue',Helvetica,Arial,sans-serif; color:var(--ink); font-size:12pt; line-height:1.55 }
.page { width:210mm; height:297mm; position:relative; overflow:hidden; page-break-after:always; padding:22mm 20mm 20mm; background:#fff }
.page.land { page:land; width:297mm; height:210mm; padding:0; display:flex }
.dark { background:var(--navy); color:#fff }
.alab { background:var(--alabaster) }
h1,h2,h3 { font-family:Georgia,'Times New Roman',serif; font-weight:700; letter-spacing:.2px }
h1 { font-size:34pt; line-height:1.1 } h2 { font-size:22pt; line-height:1.15; margin-bottom:4mm } h3 { font-size:13pt; margin-bottom:2mm }
.eyebrow { font-size:8pt; letter-spacing:3px; text-transform:uppercase; color:var(--gold-ink); font-weight:700; margin-bottom:3mm }
.dark .eyebrow { color:var(--gold) }
.rule { width:22mm; height:1.2mm; background:var(--gold); margin:4mm 0 6mm }
p { margin-bottom:3mm } .muted { color:var(--muted) } .dark .muted { color:#AEB7C6 }
.foot { position:absolute; left:20mm; right:20mm; bottom:9mm; display:flex; justify-content:space-between; font-size:7.5pt; color:var(--muted); border-top:.3mm solid var(--line); padding-top:2.5mm }
.dark .foot { color:#8E99AB; border-color:#1d2940 }
.grid2 { display:grid; grid-template-columns:1fr 1fr; gap:6mm } .grid3 { display:grid; grid-template-columns:repeat(3,1fr); gap:5mm }
.card { border:.3mm solid var(--line); border-radius:3mm; padding:6mm; background:#fff }
.alab .card { background:#fff } .dark .card { background:#0d1a2e; border-color:#1d2940 }
.num { width:9mm; height:9mm; border-radius:50%; background:var(--navy); color:var(--gold); font-weight:700; display:inline-flex; align-items:center; justify-content:center; margin-bottom:2mm; font-size:11pt }
.dark .num { background:var(--gold); color:var(--navy) }
.chk { list-style:none } .chk li { display:flex; gap:3mm; align-items:flex-start; padding:1.6mm 0; border-bottom:.2mm dotted var(--line) }
.chk li:before { content:''; flex:0 0 4mm; height:4mm; border:.4mm solid var(--navy); border-radius:.8mm; margin-top:.6mm }
.chk.sm li { padding:1.8mm 0; font-size:11pt }
.tag { display:inline-block; font-size:7.5pt; letter-spacing:1.5px; text-transform:uppercase; background:var(--emerald); color:#fff; padding:.8mm 2.5mm; border-radius:5mm; margin-bottom:3mm }
table { width:100%; border-collapse:collapse; font-size:11pt } th { text-align:left; background:var(--navy); color:var(--gold); padding:2.5mm 3mm; font-size:8.5pt; letter-spacing:1px; text-transform:uppercase } td { padding:2.5mm 3mm; border-bottom:.25mm solid var(--line); vertical-align:top }
.lines div { border-bottom:.3mm solid var(--line); height:8.5mm }
.logo { height:13mm } .gold-bar { position:absolute; left:0; top:0; bottom:0; width:6mm; background:linear-gradient(180deg,var(--gold),#8A6518) }
.small { font-size:10pt } .note { background:var(--alabaster); border-left:1.2mm solid var(--gold); padding:3.5mm 4.5mm; font-size:9pt; border-radius:0 2mm 2mm 0; margin:4mm 0 }
.portrait { width:62mm; height:78mm; object-fit:cover; object-position:top; border-radius:3mm; border:.8mm solid var(--gold) }
.qr svg { width:100%; height:100% } .qr { width:34mm; height:34mm; background:#fff; padding:2mm; border-radius:2mm }
`;

const doc = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;

const LEGAL = `${C.legalName} · DET Licence ${C.detLicence} · DUL ${C.dulNumber}`;
const footer = (n: number, label: string, dark = false) =>
  `<div class="foot"><span>${esc(LEGAL)}</span><span>${esc(label)} · ${n}</span></div>`;

async function qrSvg(text: string) {
  return QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#070E1A', light: '#FFFFFF' } });
}

/* ---------- shared content ---------- */
const JOURNEY: [string, string][] = [
  ['Lead → Enquiry', 'We listen to your goals, review your profile and run CBUAE-aligned affordability (DBR) and LTV calculations to shortlist suitable banks.'],
  ['Bank Proposals', 'Compare multi-lender offers side by side — rate, fees, tenure and flexibility — with full written disclosure. No hidden steps.'],
  ['Client → Case Login', 'When you are ready to proceed we open your official Case Login (BW-LGN-YYYY-XXXX) and your private Client Portal.'],
  ['Documents & Submission', 'Upload documents once through the portal. We verify, package and submit your application to the chosen bank.'],
  ['Valuation & Approval', 'Property valuation, bank credit review and your Final Offer Letter, with every condition explained.'],
  ['Transfer & Handover', 'Mortgage registration, manager’s cheques and title transfer coordinated through to the keys in your hand.'],
];

const DOCS = {
  common: ['Passport copy (all pages with stamps)', 'Emirates ID (front & back)', 'Valid UAE residence visa (expats)', 'Recent passport-size photograph', 'Signed Betterway client authorisation & disclosure'],
  salaried: ['Salary certificate / letter addressed to the bank', 'Last 6 months’ personal bank statements', 'Last 3 months’ payslips', 'Labour contract / offer letter', 'Credit card statements & existing loan statements', 'Al Etihad Credit Bureau consent'],
  selfEmployed: ['Trade licence & MOA / partnership agreement', 'Last 12 months’ personal and company bank statements', 'Last 2 years’ audited financials / VAT returns', 'Shareholding proof & company profile', 'Existing liabilities & credit card statements'],
  nonResident: ['Passport & any UAE visa or entry stamp', 'Proof of address abroad (utility bill)', 'Last 6 months’ foreign bank statements', 'Employment letter & recent payslips / tax returns', 'Credit report from country of residence'],
  property: ['Signed MOU / Form F (resale) or reservation form & SPA (off-plan)', 'Title deed copy (resale)', 'Seller’s passport & Emirates ID (resale)', 'Developer payment plan & receipts (off-plan)', 'Existing mortgage liability letter (if buying out)'],
};
const COSTS: [string, string][] = [
  ['Down payment', 'Minimum set by CBUAE LTV rules — varies by residency, property value and first/second home'],
  ['DLD transfer fee', 'Typically 4% of purchase price (plus admin fees)'],
  ['Mortgage registration', 'Typically 0.25% of loan amount + admin fee'],
  ['Bank processing fee', 'Typically up to 1% of loan amount (bank-specific)'],
  ['Property valuation', 'Typically AED 2,500 – 3,500 (bank-specific)'],
  ['Real-estate agency fee', 'Typically 2% of purchase price (agent-specific)'],
  ['Life & property insurance', 'Annual premium, bank-mandated — we compare options'],
];

/* ---------- 1. Company brochure ---------- */
async function brochure() {
  const qr = await qrSvg(C.websiteUrl);
  const panel = (inner: string, cls = '') => `<div class="${cls}" style="width:99mm;height:210mm;padding:16mm 12mm;position:relative">${inner}</div>`;
  const side1 =
    panel(`<div class="eyebrow">Why Betterway</div><h2>Honest advice.<br>Better terms.</h2><div class="rule"></div>
      <p>We are an independent Dubai mortgage broker. Your interests come first — we compare across 24 UAE banks and explain every figure in writing before you commit.</p>
      <ul class="chk sm" style="margin-top:4mm"><li>Multi-lender neutrality</li><li>CBUAE-aligned borrower disclosures</li><li>One dedicated advisor, start to keys</li><li>Private Client Portal &amp; live case updates</li><li>Salaried, self-employed &amp; non-resident expertise</li></ul>`) +
    panel(`<div class="eyebrow">Your Journey</div><h2>Six clear steps</h2><div class="rule"></div>${JOURNEY.map(
      (j, i) => `<div style="display:flex;gap:3mm;margin-bottom:3.2mm"><div class="num" style="flex:0 0 9mm">${i + 1}</div><div><b style="font-size:9.5pt">${esc(j[0])}</b><div class="small muted">${esc(j[1])}</div></div></div>`).join('')}`, 'alab') +
    panel(`<div class="eyebrow">Credentials</div><h2>Licensed &amp; accountable</h2><div class="rule"></div>
      <p class="small">${esc(C.legalName)}<br>Licensed by ${esc(C.authority)}</p>
      <div class="card" style="margin:4mm 0"><div class="small muted">DET Licence</div><b>${C.detLicence}</b><div class="small muted" style="margin-top:2mm">DUL Number</div><b>${C.dulNumber}</b></div>
      <p class="small muted">Rates, fees and eligibility are indicative and subject to bank approval. Betterway does not guarantee approval.</p>`, 'dark');
  const side2 =
    panel(`<div class="eyebrow">Services</div><h2>What we do</h2><div class="rule"></div>
      <ul class="chk sm"><li>Home purchase &amp; off-plan mortgages</li><li>Refinance &amp; equity release</li><li>Mortgage buy-out</li><li>Self-employed &amp; low-doc solutions</li><li>Non-resident mortgages (60% LTV cap)</li><li>Pre-approval &amp; affordability planning</li></ul>`) +
    panel(`<div class="eyebrow">Start today</div><h2>Let’s talk</h2><div class="rule"></div>
      <p><b>${esc(phone(C.mainPhone))}</b><br>${esc(C.advisoryEmail)}<br>${esc(C.websiteUrl.replace('https://', ''))}</p>
      <p class="small muted">${esc(C.addressLine)}<br>${esc(C.hours)}</p>
      <div class="qr" style="margin-top:6mm;border:.3mm solid var(--line)">${qr}</div><div class="small muted" style="margin-top:2mm">Scan to visit our website</div>`, 'alab') +
    panel(`<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8mm;text-align:center;padding:12mm">
      <img src="${LOGO_DARK}" style="width:72mm"><div style="width:20mm;height:1mm;background:var(--gold)"></div>
      <div style="font-family:Georgia,serif;font-size:14pt">Your better way home.</div></div>`, 'dark');
  const html = doc('Betterway Mortgages — Company Brochure', `<div class="page land">${side1}</div><div class="page land">${side2}</div>`);
  write('brochure/betterway-company-brochure.html', html);
}

/* ---------- 2. Premium booklet per staff ---------- */
async function booklet(s: StaffProfileSeed) {
  const cardUrl = `${CARD_BASE}/card/${s.slug}`;
  const qr = await qrSvg(cardUrl);
  const photo = fileUrl(s.mainPortraitUrl || s.portraitUrl || s.avatarUrl || 'brand/betterway-icon.svg');
  const photoFallback = fileUrl(s.avatarUrl || 'brand/betterway-icon.svg');
  const label = `Client Booklet · ${s.name}`;
  let n = 1;
  const pg = (inner: string, cls = '') => `<div class="page ${cls}">${inner}${cls.includes('dark') ? '' : ''}${footer(++n, label)}</div>`;
  const list = (a: string[], cls = 'chk sm') => `<ul class="${cls}">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

  const cover = `<div class="page dark"><div class="gold-bar"></div>
    <img class="logo" src="${LOGO_DARK}" style="margin-left:6mm">
    <div style="position:absolute;left:26mm;right:20mm;top:95mm">
      <div class="eyebrow">Premium Client Booklet</div><h1>Your Mortgage<br>Journey, Guided.</h1><div class="rule"></div>
      <p class="muted" style="max-width:110mm">Everything you need to buy, refinance or restructure with confidence — prepared personally for you by your Betterway advisor.</p></div>
    <div style="position:absolute;left:26mm;bottom:28mm;display:flex;gap:7mm;align-items:flex-end">
      <img class="portrait" src="${photo}" onerror="this.onerror=null;this.src='${photoFallback}'" style="width:42mm;height:52mm">
      <div><div style="font-family:Georgia,serif;font-size:17pt">${esc(s.name)}</div><div style="color:var(--gold);font-size:10pt;margin-bottom:2mm">${esc(s.designation)}</div>
      <div class="small muted">${esc(phone(s.phone))}<br>${esc(s.email)}</div></div></div>
    <div class="foot" style="left:26mm"><span>${esc(LEGAL)}</span><span>${esc(s.empCode)}</span></div></div>`;

  const welcome = pg(`<div class="eyebrow">Welcome</div><h2>Meet your advisor</h2><div class="rule"></div>
    <div style="display:flex;gap:9mm"><img class="portrait" src="${photo}" onerror="this.onerror=null;this.src='${photoFallback}'">
    <div><h3>${esc(s.name)}</h3><div class="small muted" style="margin-bottom:3mm">${esc(s.designation)} · ${esc(s.department)}</div><p>${esc(s.bio)}</p>
    <div class="eyebrow" style="margin-top:5mm">Areas of focus</div>${list(s.specialties)}</div></div>
    <div class="note"><b>Our promise.</b> One advisor, written disclosure of every cost, and multi-lender neutrality across 24 UAE banks. You decide — we make sure you decide with full clarity.</div>
    <div class="grid3" style="margin-top:6mm">
      <div class="card"><b>Transparent</b><div class="small muted">CBUAE-aligned disclosures before you commit.</div></div>
      <div class="card"><b>Independent</b><div class="small muted">We work for you, comparing across lenders.</div></div>
      <div class="card"><b>Accountable</b><div class="small muted">DET-licensed, with a dedicated case record.</div></div></div>`);

  const journey = pg(`<div class="eyebrow">The Process</div><h2>Your six-step journey</h2><div class="rule"></div>
    ${JOURNEY.map((j, i) => `<div class="card" style="display:flex;gap:5mm;margin-bottom:3.5mm;padding:4mm 5mm"><div class="num" style="flex:0 0 9mm">${i + 1}</div><div><b>${esc(j[0])}</b><div class="small muted">${esc(j[1])}</div></div></div>`).join('')}`, 'alab');

  const portal = pg(`<div class="eyebrow">Digital Experience</div><h2>Your private Client Portal</h2><div class="rule"></div>
    <p>When your Case Login is opened you receive a Reference ID and a one-time temporary password for your personal portal. Each client sees <b>only their own application</b>.</p>
    <div class="grid2"><div class="card"><h3>In the portal</h3>${list(['Upload and track documents', 'Message your advisor securely', 'See live status of your application', 'Download offers & letters'])}</div>
    <div class="card"><h3>Joint applications</h3><p class="small">Every Case Login requires full <b>Co-Borrower</b> details and an identical document checklist to the Main Applicant, plus an official <b>work email</b> for both borrowers.</p></div></div>
    <div class="card" style="margin-top:6mm;display:flex;gap:8mm;align-items:center"><div class="qr">${qr}</div>
    <div><h3>Save ${esc(s.name.split(' ')[0])}’s digital card</h3><p class="small muted">Scan to open ${esc(s.name)}’s live digital business card — tap-to-call, WhatsApp, email and save-to-contacts.</p><div class="small"><b>${esc(cardUrl.replace('https://', ''))}</b></div></div></div>`);

  const checklist = (title: string, tagText: string, items: string[]) =>
    pg(`<span class="tag">${tagText}</span><h2>${title}</h2><div class="rule"></div>
      <div class="grid2"><div><h3>Everyone</h3>${list(DOCS.common)}</div><div><h3>Property</h3>${list(DOCS.property)}</div></div>
      <h3 style="margin-top:6mm">${title}</h3>${list(items)}
      <div class="note"><b>Co-borrower?</b> Provide the identical set of documents for each applicant. Documents are typically valid for 30–90 days — upload recent copies.</div>`);
  const sal = checklist('Salaried applicants', 'Checklist 1', DOCS.salaried);
  const self = checklist('Self-employed applicants', 'Checklist 2', DOCS.selfEmployed);
  const nr = checklist('Non-resident applicants', 'Checklist 3', DOCS.nonResident);

  const costs = pg(`<div class="eyebrow">Plan Ahead</div><h2>Budgeting your purchase</h2><div class="rule"></div>
    <table><tr><th>Cost</th><th>Indicative guide</th></tr>${COSTS.map((c) => `<tr><td><b>${c[0]}</b></td><td>${esc(c[1])}</td></tr>`).join('')}</table>
    <div class="note">Figures are indicative only and may change with CBUAE, DLD, bank and agency policy. Your advisor will provide a personalised written cost sheet.</div>
    <h3 style="margin-top:6mm">Your numbers</h3>
    <table><tr><td style="width:55%">Property price (AED)</td><td></td></tr><tr><td>Down payment (AED)</td><td></td></tr><tr><td>Loan amount (AED)</td><td></td></tr><tr><td>Monthly income (AED)</td><td></td></tr><tr><td>Monthly liabilities (AED)</td><td></td></tr><tr><td>Target monthly instalment (AED)</td><td></td></tr></table>`, 'alab');

  const notes = pg(`<div class="eyebrow">Notes</div><h2>Questions for your advisor</h2><div class="rule"></div>
    <div class="lines">${'<div></div>'.repeat(12)}</div>
    <h3 style="margin-top:8mm">Key dates</h3><table><tr><th>Milestone</th><th>Date</th><th>Done</th></tr>
    ${['Documents submitted', 'Valuation booked', 'Final offer received', 'Offer letter signed', 'Transfer appointment'].map((m) => `<tr><td>${m}</td><td></td><td>☐</td></tr>`).join('')}</table>`);

  const back = `<div class="page dark"><div class="gold-bar"></div>
    <div style="position:absolute;left:26mm;right:20mm;top:70mm"><div class="eyebrow">Contact</div><h2>Let’s begin.</h2><div class="rule"></div>
    <p><b>${esc(s.name)}</b> · ${esc(s.designation)}<br>${esc(phone(s.phone))}<br>${esc(s.email)}</p>
    <p class="muted small">Office line ${esc(phone(C.mainPhone))} · ${esc(C.advisoryEmail)}<br>${esc(C.addressLine)}<br>${esc(C.hours)}</p>
    <div class="qr" style="margin:8mm 0 3mm">${qr}</div><div class="small muted">Scan for ${esc(s.name.split(' ')[0])}’s digital card</div></div>
    <img src="${LOGO_DARK}" style="position:absolute;left:26mm;bottom:40mm;width:70mm">
    <div class="small muted" style="position:absolute;left:26mm;right:20mm;bottom:12mm">${esc(LEGAL)}. Licensed by ${esc(C.authority)}. Rates, fees and eligibility are indicative and subject to bank approval; Betterway does not guarantee approval. Not an offer of credit.</div></div>`;

  write(`staff/${s.slug}/${s.slug}-premium-booklet.html`, doc(`${s.name} — Premium Client Booklet`, cover + welcome + journey + portal + sal + self + nr + costs + notes + back));
}

/* ---------- 3. Standalone checklist per staff ---------- */
async function checklistKit(s: StaffProfileSeed) {
  const list = (a: string[]) => `<ul class="chk">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const head = (t: string) => `<img class="logo" src="${LOGO_LIGHT}"><div style="position:absolute;right:20mm;top:22mm;text-align:right" class="small"><b>${esc(s.name)}</b><br>${esc(phone(s.phone))}<br>${esc(s.email)}</div><div class="eyebrow" style="margin-top:12mm">Document Checklist</div><h2>${t}</h2><div class="rule"></div>`;
  const p1 = `<div class="page">${head('Every applicant')}
    <div class="grid2"><div><h3>Identity</h3>${list(DOCS.common)}</div><div><h3>Property</h3>${list(DOCS.property)}</div></div>
    <h3 style="margin-top:6mm">Salaried</h3>${list(DOCS.salaried)}
    <div class="note"><b>Client name:</b> ______________________ &nbsp; <b>Case Login:</b> BW-LGN-____-______</div>${footer(1, `Checklist · ${s.name}`)}</div>`;
  const p2 = `<div class="page alab">${head('Self-employed &amp; non-resident')}
    <div class="grid2"><div><h3>Self-employed</h3>${list(DOCS.selfEmployed)}</div><div><h3>Non-resident</h3>${list(DOCS.nonResident)}</div></div>
    <div class="note"><b>Joint application?</b> Co-Borrower details and an identical checklist are mandatory, with an official work email for both applicants.</div>
    <h3>Advisor notes</h3><div class="lines">${'<div></div>'.repeat(6)}</div>${footer(2, `Checklist · ${s.name}`)}</div>`;
  write(`staff/${s.slug}/${s.slug}-document-checklist.html`, doc(`${s.name} — Document Checklist`, p1 + p2));
}

const written: string[] = [];
function write(rel: string, content: string) {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
  written.push(f);
}

async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  await brochure();
  for (const s of OFFICIAL_ROSTER) {
    await booklet(s);
    await checklistKit(s);
  }
  if (process.env.PDF !== '0') {
    for (const f of written) {
      execFileSync('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', '--no-pdf-header-footer', `--print-to-pdf=${f.replace(/\.html$/, '.pdf')}`, 'file://' + f], { stdio: 'ignore' });
    }
  }
  await generateReceptionPosterAsset();
  console.log(`Generated ${written.length + 1} print kits in ${OUT}`);
}
main();
