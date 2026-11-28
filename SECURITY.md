# Security Policy — Betterway Mortgages OS v3

## Governance Hierarchy (Co-Owner Equality)
- **Co-Owners (Equal Authority):** Warda Kapadia (`warda@betterwaymortgages.com`) and Shabib Siraj (`shabib@betterwaymortgages.com`) — exclusive Owner-level governance across executive ledgers, Privacy Fast Track (`private_to_owner_id` isolation), Master Log security controls, and mandatory **2-of-2 distinct Co-Owner approvals** for Delete Bin purges and Payout releases.
- **Office & System Administrator:** `admin@betterwaymortgages.com` — operational administration with all Master Log mutations and website publishes approval-gated to Co-Owners.
- **Management & Advisory Roles:** `TEAM_MANAGER`, `OPERATIONS_MANAGER`, `HR_MANAGER`, `IT_MARKETING`, `ADVISOR` — enforced via centralized capability matrix (`src/lib/auth/rbac.ts`), middleware route gating (`src/middleware.ts`), and per-route server-side scoping.

## Cryptographic, Auth & Application Controls
1. **Password Storage:** `scrypt` per-user salted hashes (`16`-byte random salt, `64`-byte derived key) verified via `crypto.timingSafeEqual`, with 256-character password DoS cap and constant-time dummy verification for unknown emails.
2. **Brute-Force & Rate-Limit Protection:** 5 consecutive failed sign-in attempts lock the account for 15 minutes (`HTTP 423 Locked`) alongside per-IP sliding-window throttling on login, public CMS, status lookup, and inbound webhooks.
3. **Session Cookies & CSRF Defense:** `bw_os_session` is HMAC-SHA256 signed with mandatory numeric `exp` claim, `HttpOnly`, `SameSite=Lax`, and `Secure` in production. Mutating `/api/` calls enforce strict `Origin` header matching in `src/middleware.ts`. Demo account switching is hard-disabled in production.
4. **Transport & Browser Hardening:** `next.config.ts` enforces HSTS, strict Content-Security-Policy, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `poweredByHeader: false`. File attachment downloads enforce allowlisted extensions, `Content-Disposition: attachment`, and `CSP: default-src 'none'; sandbox`.
5. **UAE PDPL Privacy & PII Shield:** Client phone numbers are masked server-side by role (`src/lib/auth/masking.ts`) with audited unmasking (`/api/v1/crm/unmask`). External AI reasoning passes through `scrubPiiForLlm()` (stripping Emirates IDs, IBANs, phone numbers, card numbers, emails, and passports).
6. **Webhook & Cron Authentication:** `/api/v1/intake/leads`, `/api/v1/intake/whatsapp`, and `/api/v1/attendance/hikvision` enforce timing-safe HMAC verification and fail closed in production when secrets are unset. `/api/v1/utilities/daily-backup` requires a cryptographically verified `CRON_SECRET` Bearer token.
7. **Reception Attendance Anti-Spoofing:** 20-second rotating HMAC QR tokens reject replayed and future buckets, paired with trusted-proxy IP extraction, strict IPv4 CIDR validation, and GPS geofence checks.
8. **Append-Only Audit Trail:** Migration `008_security_hardening.sql` installs `BEFORE UPDATE` and `BEFORE DELETE` triggers on `public.audit_events` to guarantee immutability.

## Production Deployment Checklist
- Provision strong random 32-byte+ secrets for `BW_SESSION_SECRET`, `CRON_SECRET`, `BW_INTAKE_HMAC_SECRET`, `BW_WHATSAPP_APP_SECRET`, `BW_WHATSAPP_VERIFY_TOKEN`, and `BW_CMS_REVALIDATE_SECRET`.
- Configure `BW_WEBSITE_URL` and `NEXT_PUBLIC_APP_URL` to exact production HTTPS origins.
- Set unique staff passwords in Supabase and ensure `BW_ENABLE_DEMO_SWITCHER` is unset in production.
- Apply all SQL migrations (`001` through `008`) to Supabase Postgres.
- Configure GitHub Actions signing secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) before publishing mobile releases.
