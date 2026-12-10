# Security policy: Betterway OS

## Governance Hierarchy (Co-Owner Equality)
- **Co-owners (equal authority):** the two `OWNER` accounts hold owner-level governance over executive ledgers, Privacy Fast Track (`private_to_owner_id` isolation) and Master Log controls. Delete Bin purges and payout releases need **2-of-2 approval by both distinct co-owners** (`src/lib/auth/approvals.ts`).
- **Office administrator (`OFFICE_ADMIN`):** day-to-day administration. Master Log changes and website publishes wait for co-owner approval.
- **Management & Advisory Roles:** `TEAM_MANAGER`, `OPERATIONS_MANAGER`, `HR_MANAGER`, `IT_MARKETING`, `ADVISOR` — enforced via centralized capability matrix (`src/lib/auth/rbac.ts`), middleware route gating (`src/middleware.ts`), and per-route server-side scoping.

## Cryptographic, Auth & Application Controls
1. **Password Storage:** `scrypt` per-user salted hashes (`16`-byte random salt, `32`-byte / `64`-hex-character derived key) verified via `crypto.timingSafeEqual`, with 256-character password DoS cap and constant-time dummy verification for unknown emails.
2. **Brute-Force & Rate-Limit Protection:** 5 consecutive failed sign-in attempts lock the account for 15 minutes (`HTTP 423 Locked`), counted across all servers in the database under a hashed login name (`src/lib/security/login-lockout-shared.ts`), alongside per-IP sliding-window throttling on login, public CMS, status lookup, and inbound webhooks.
3. **Session Cookies & CSRF Defense:** `bw_os_session` is HMAC-SHA256 signed with mandatory numeric `exp` claim (24 h, refreshed by `/api/v1/auth/me` after 6 h) and a mandatory keyed fingerprint (`pv`) of the user's password hash, so a password change or reset ends every other session; self-service reset links are single-use, expire after 24 hours, are stored only as SHA-256 hashes, and stop working once the password changes; `HttpOnly`, `SameSite=Lax`, and `Secure` in production. Mutating `/api/` calls enforce strict `Origin` header matching in `src/middleware.ts`. Demo account switching and the demo showcase account (which carries the Owner role) are hard-disabled in production (`isDemoAccountEnabled()`), including sessions issued before the switch-off.
4. **Transport & Browser Hardening:** `next.config.ts` enforces HSTS, strict Content-Security-Policy (`frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `poweredByHeader: false`. Non-public API responses set `Cache-Control: private, no-store`. File attachment downloads enforce allowlisted extensions, `Content-Disposition: attachment`, and `CSP: default-src 'none'; sandbox`.
5. **UAE PDPL Privacy & PII Shield:** Client phone numbers are masked server-side by role (`src/lib/auth/masking.ts`) with audited unmasking (`/api/v1/crm/unmask`). External AI reasoning passes through `scrubPiiForLlm()` (stripping Emirates IDs, IBANs, phone numbers, card numbers, emails, and passports).
6. **Webhook & Cron Authentication:** `/api/v1/intake/leads`, `/api/v1/intake/applications`, `/api/v1/partner-portal/register`, `/api/v1/intake/whatsapp` and `/api/v1/attendance/hikvision` enforce timing-safe HMAC verification with replay-window protection and fail closed in production when secrets are unset. Visitor IPs relayed by the website are trusted only with a valid five-minute signature. `/api/v1/utilities/daily-backup` requires a cryptographically verified `CRON_SECRET` Bearer token.
7. **Reception Attendance Anti-Spoofing:** 20-second rotating HMAC QR tokens reject replayed and future buckets, paired with trusted-proxy IP extraction, strict IPv4 CIDR validation, and GPS geofence checks. For strict Wi-Fi check-in enforcement, pin the office's static public IPv4/CIDR in Company Settings so client-asserted LAN details cannot stand in for the office network.
8. **Client and partner portals:** clients see only their own case through `sanitizeCaseLoginForClient` (no staff notes, storage paths or rates); partner agents see only referral first names, stages and commission status. Client files are checked (size, extension allowlist, MIME type, file signature), stored in the private `client-vault` bucket and opened by staff through short-lived signed links (`download: true`), with orphan object cleanup on persistence failure. Portal references end in six random characters from a 31-letter alphabet (older four-digit references stay valid); sign-in locks a reference after 5 failures and an address after 15 failures in 15 minutes. See [docs/WEBSITE_INTEGRATION.md](docs/WEBSITE_INTEGRATION.md).
9. **Append-Only Audit Trail:** Migrations `008_security_hardening.sql` and `014_audit_truncate_guard_and_indexes.sql` install `BEFORE UPDATE`, `BEFORE DELETE`, and `BEFORE TRUNCATE` triggers on `public.audit_events` to guarantee immutability.

## Production Deployment Checklist
- Provision strong random 32-byte+ secrets (`openssl rand -hex 32`) for `BW_SESSION_SECRET`, `CRON_SECRET`, `BW_INTAKE_HMAC_SECRET` (same value as the website), `BW_CMS_REVALIDATE_SECRET` (same value as the website), `BW_HIKVISION_HMAC_SECRET`, `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN`.
- Set `SUPABASE_SERVICE_ROLE_KEY` so client document storage works.
- Configure `BW_WEBSITE_URL` and `NEXT_PUBLIC_APP_URL` to exact production HTTPS origins.
- Set unique staff passwords in Supabase and ensure `NEXT_PUBLIC_DEMO_MODE=false`, `BW_ENABLE_DEMO_SWITCHER` is unset, and `BW_ALLOW_PRODUCTION_CLEAN` is unset in production.
- Apply all SQL migrations (`001` through `014`) to Supabase Postgres.
- Configure GitHub Actions signing secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) before publishing mobile releases.

## Reporting a problem

Report a suspected vulnerability privately to the office administrator by email at `admin@betterwaymortgages.com`.
Do not open a public issue. Rotate any exposed secret at once on both the OS and the website.
