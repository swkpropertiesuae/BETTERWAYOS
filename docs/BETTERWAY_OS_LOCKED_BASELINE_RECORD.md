# Betterway Mortgages OS — Locked Sovereign DIFC Base Record (`v4.1.0-sovereign-difc`)

> **Status**: Hardcoded & Locked Base Version (Canonical Record)
> **Brand Source of Truth**: the website repository (`docs/BRAND_SYSTEM.md`, `docs/design-system/betterway-swiss-difc-tokens.json`, `public/brand/`)
> **Code Anchor**: [`src/lib/domain/brand-baseline.ts`](../src/lib/domain/brand-baseline.ts)

---

## 1. Deep Brand Analysis & Platform Projection

The website's brand system establishes an unmistakable **Swiss / DIFC Institutional Private-Banking Identity** anchored by Betterway's official master mark:

- **Official Canonical Logo (LOCKED — NEVER REPLACE)**: **Sculpted emerald-teal & brushed gold `b` with glossy black house (gold roof, chimney & door)** paired with bold `betterway` + spaced gold `M O R T G A G E S` (`public/brand/betterway-logo-horizontal-light-transparent.svg`, `public/brand/betterway-logo-horizontal-dark-transparent.svg`, `public/brand/betterway-icon.svg`, `public/brand/betterway-favicon.svg`, and high-res PNGs `logo-horizontal-light.png` / `logo-horizontal-dark.png` / `icon-mark.png`). The retired Nov-16 gold squircle house serif kit (`public/brand/kit/` / `public/brand/sovereign/`) is permanently prohibited.
- **80 / 15 / 5 Colour Architecture**:
  - **80% Calm Editorial Surfaces**: Warm Alabaster Paper canvas (`#F1EFE9`), crisp Pure White cards (`#FFFFFF`), Architectural Stone sub-wells (`#F7F8FA`), and precision 1px hairlines (`#DEDAD0`).
  - **15% Midnight Banking Navy Authority**: Deep Midnight Navy (`#070E1A` / `#021125`) & Elevated Navy (`#0C1524`) for executive panels, primary action buttons, navigation anchors, and institutional headers.
  - **5% Sovereign Gold & Restrained Emerald**: Sovereign Champagne Gold (`#D7B158` / `#8A6518` AA) for thin hairline accents, Owner badges, and emblem highlights; WCAG-AA Sovereign Emerald (`#0E6954` / `#179373`) strictly for live CBUAE pass verdicts, approved statuses, and interactive indicators.
- **Typography & Voice**:
  - Display & UI: `Plus Jakarta Sans` / `Switzer` with tight negative display tracking (`-0.028em`) + tabular numbers (`tabular-nums`) for every AED amount, EMI, LTV, and DBR figure.
  - Arabic: `IBM Plex Sans Arabic`.
  - Monospace Codes: `IBM Plex Mono` for Case Login Reference IDs (`BW-LGN-2026-XXXX`), EIBOR, and IBANs.
  - Corporate Voice: Calm, specific, senior Dubai mortgage banker — zero generic SaaS clichés, zero blurry see-through dropdowns, zero loading spinners.
- **Official Corporate Credentials**:
  - Legal Name: `Betterway Mortgage Broker L.L.C` (Trading as `Betterway Mortgages`)
  - Dubai DET Licence: `1193921` (`DUL CC5804`) — Activity: `Mortgage Broker`
  - Office: Dubai, UAE (full address as on the trade licence, held in OS company settings)
  - Fee Policy: `AED 0 Client Broker Fee`

---

## 2. Locked Mortgage Lifecycle Jargon (Used Everywhere Across Betterway OS)

1. **Leads** — Raw customer prospects captured from any channel (Website, Bayut, Property Finder, WhatsApp, Referral, RERA Partner, Walk-in, Social Media, Phone Call).
2. **Enquiry** — Interested customer actively moving into **CBUAE Mortgage Calculations, DBR Stress Testing, Self-Employed CTO/Audited Profit Assessment, and 3-Bank Product Proposals**.
3. **Client (Case Login)** — Committed borrower moving ahead with bank mortgage application; becomes the primary target with an official **Case Login Reference ID**, **12-Step Application Pipeline**, **Main Applicant + Co-Borrower KYC & Work Emails + Identical Document Checklists**, and **Auto-Provisioned Isolated Client Portal**.

---

## 3. Up-to-Date 2026 UAE CBUAE Calculation Formulas (Locked Reference)

- **Salaried (Resident)**:
  - Assessed Monthly Income = `Fixed Monthly Salary + (Annual Guaranteed Bonus × 50% ÷ 12) + (Verified Annual Rental Income × 80% ÷ 12)`
- **Self-Employed — Method 1: 12-Month Company Credit Turnover (CTO)**:
  - Assessed Monthly Income = `(12M Net Company Credit Turnover × Industry Margin % × Company Shareholding %) ÷ 12 + (Verified Annual Rent × 80% ÷ 12)`
  - Standard UAE Bank Industry Margins: Trading 10%, Contracting 10%, Real Estate/F&B/Retail/Logistics 12%, Professional Consulting/Legal 15%, Tech/SaaS 18%, Medical/Healthcare 20%.
  - Apportioned Corporate Monthly Debt = `Company Monthly EMIs × Company Shareholding %` (counted on Full Doc).
- **Self-Employed — Method 2: 2-Year Audited Net Profit (Full Doc)**:
  - Assessed Monthly Income = `(((Year 1 Net Profit + Year 2 Net Profit) ÷ 2 + Depreciation Add-Back) × Company Shareholding %) ÷ 12 + Verified Expensed Director Salary`
- **Self-Employed — Method 3: Low-Doc Personal/Company Bank Credits (6M / 12M)**:
  - Assessed Monthly Income = `Avg Monthly Eligible Credits × Shareholding % (if company acct) × Recognition Factor %`
  - LTV capped at **60%–65%** (bank policy; 50% second home).
- **Non-Resident (Salaried OR Self-Employed Overseas)**:
  - Applies Overseas Salaried OR Overseas 12M CTO / 2Y Audited Net Profit formula, then deducts **Foreign Tax / FX Haircut %** (default 15% on gross overseas income; 0% if already net post-tax).
  - Non-Resident LTV cap: **60%** standard (bank policy ceiling; 50% off-plan).
- **CBUAE Universal Statutory Ceilings (2026)**:
  - **Max DBR**: `50%` of assessed monthly income (Existing EMIs + `5%` of all Credit Card & Overdraft Limits + Apportioned Corp EMIs + Stressed Mortgage EMI at `Offered Rate + 2.00%`).
  - **Max Annual Income Multiple**: `7×` annual assessed income (Expat Residents & Non-Residents) / `8×` annual assessed income (UAE Nationals).
  - **Max LTV (Ready First Home)**: Expat `80%` (≤ AED 5M) / `70%` (> AED 5M); UAE National `85%` (≤ AED 5M) / `75%` (> AED 5M); Second/Investment `60%` Expat / `65%` National; Off-Plan `50%` all categories.
  - **Max Tenure**: `25 years`, capped by maturity age (`65` salaried expat/non-resident, `70` self-employed & UAE nationals).
  - **Cash-Only Closing Costs**: DLD 4% + AED 580, Trustee (AED 4,200 ≥ 500K / AED 2,100 < 500K incl. VAT), Mortgage Registration 0.25% + AED 290, Valuation, and Bank Arrangement must be paid in cash.

---

## 4. Access Isolation & Client Portal Security Locks

- **Case Login Creator Isolation**: Every Case Login created by Sales or Coordinator is visible strictly to its **creator** (`createdByUserId === user.id`) and the two **Owner accounts**. Online applications from the website are created by the advisory desk account (team manager role).
- **Owner Day-by-Day Executive Visibility**: Owner accounts have a structured day-by-day operations matrix tracking New Leads, Enquiries, Case Logins, Pre-Approvals, Valuations, FOLs, Developer NOCs, Disbursals, and Commissions across the entire brokerage and per staff member.
- **Mandatory Co-Borrower Parity**: Every Case Login includes full Main Applicant and Co-Borrower profiles (each requiring **Work Email**) and automatically spawns identical CBUAE document checklists for both applicants.
- **Hardcoded Single-Application Client Portal (`/portal`, and `/portal/login` on the website)**: Creating a Case Login immediately provisions a unique Reference ID and scrypt-hashed Temporary Password; online applicants set their own password instead. Client portal sessions (`bw_client_portal_session`) are hardcoded to isolate every client strictly to their single `caseLoginId` & `refId`.

- **Partner Agent Isolation**: Partner agents (website `/partners/*`) see only their referrals' client first name and pipeline stage, plus their own commission status. See [WEBSITE_INTEGRATION.md](WEBSITE_INTEGRATION.md).
