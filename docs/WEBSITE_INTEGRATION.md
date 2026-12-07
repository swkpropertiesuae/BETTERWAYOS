# Website integration

The public website (betterwaymortgages.com) never shows OS screens or calls the OS from the browser. Its server relays
a fixed set of requests here and signs them. This document lists what arrives and how it is checked.

## Endpoints the website uses

| OS endpoint | Purpose | Check |
|---|---|---|
| `POST /api/v1/intake/leads` | Every website lead: contact forms, rate requests, service bookings, live chat | Signed body |
| `POST /api/v1/intake/applications` | Online application: opens a lead and a case login at `02_ELIGIBILITY`, records consents, activates the client portal and signs the client in | Signed body, then 5 per 15 minutes per IP |
| `GET /api/v1/portal/me`, `POST /api/v1/portal/auth`, `/notes` | Client portal: the client's own case, sign-in, messages | Client portal session |
| `POST /api/v1/portal/documents/file` | Client document upload, up to 10 MB | Client portal session; size, type and file-signature checks |
| `POST /api/v1/partner-portal/register` | Agent applies; the team manager is notified | Signed body |
| `POST /api/v1/partner-portal/auth`, `GET /me`, `POST /referrals` | Approved agents sign in, see their dashboard and refer clients | Partner session |

The partner-portal paths are public in `src/middleware.ts`; each route does its own checks.

## Signatures and sessions

- The website signs each body with `BW_INTAKE_HMAC_SECRET` (`x-betterway-signature: sha256=…`), checked by
  `src/lib/security/website-signature.ts`. In production, with no secret set, the check fails and the request is refused.
- The visitor's IP address arrives as `x-betterway-client-ip` with `x-betterway-relay-ts` and
  `x-betterway-relay-sig` (HMAC of `ip|ts`, valid for five minutes). `src/lib/security/guards.ts` trusts it only when
  the signature is valid, and uses it for rate limits.
- Client sessions use the `bw_client_portal_session` cookie (signed with `BW_CLIENT_PORTAL_SECRET`, or
  `BW_SESSION_SECRET` if unset). Partner sessions use `bw_partner_session` for 12 hours (signed with
  `BW_PARTNER_PORTAL_SECRET`, or `BW_SESSION_SECRET` if unset). The website forwards only these two cookies.

## What clients and partners can see

- **Clients** get `sanitizeCaseLoginForClient` output only: stage, documents (without storage paths), messages and
  each bank application's bank, status and date. No staff notes, rates or other clients.
- **Partners** get `listPartnerReferralCases`: client first name, stage, created and updated dates. Commission status
  and amounts come from the payouts recorded by the office. No documents, income, bank or rate details.

## Office side

- New online applications appear as cases on the advisory desk, with the stored form and the three consents (AECB
  credit check, sharing with partner banks, privacy notice).
- **Partner agents** (`/os/partners`): owner, team manager, operations manager and office admin approve or reject
  applications; owner and office admin record payouts.
- Client files are stored in the private Supabase bucket `client-vault` with `SUPABASE_SERVICE_ROLE_KEY`. Staff open
  them through a short-lived signed link from the case workbench. Without the key, uploads return 503.

## Settings

| Name | Value |
|---|---|
| `BW_INTAKE_HMAC_SECRET` | Same value as on the website Worker (`openssl rand -hex 32`) |
| `BW_SESSION_SECRET` | Long random value; signs staff sessions and, by default, client and partner sessions |
| `BW_CLIENT_PORTAL_SECRET`, `BW_PARTNER_PORTAL_SECRET` | Optional separate signing secrets |
| `SUPABASE_SERVICE_ROLE_KEY` | Needed for document storage |
| `BW_WEBSITE_URL` | `https://betterwaymortgages.com` |

Tests: `tests/website-applications-partners.test.ts`.
