# Betterway OS and SWK OS: what matches, what differs

SWK OS is the property brokerage system (Vite and React front end, Fastify API, Postgres). Betterway OS is the mortgage
system (Next.js, Supabase). The two share one design: the same shell, menu structure and phone app pattern. This page
records what was compared so the next change starts from facts.

## Already the same

| Area | Betterway OS |
|---|---|
| Menu | `src/lib/os-nav.ts` keeps SWK's sections, order and placement; each section is one launcher app, one sidebar and the numbered steps above its pages. |
| Shell | `src/components/os/OsShell.tsx` and `src/app/styles/shell.css`: slim top bar, workspace navigator, search palette on Ctrl/Cmd+K, phone bottom tab bar, account menu with customise. |
| Launcher home | `src/app/os/page.tsx`. |
| Native apps | `mobile/` (Expo, one Android app) and `inside-android/`; iPhone uses the Safari home-screen app. |
| Roles, approvals, attendance QR, kiosk | Same model, adapted to mortgage roles. |

## Different on purpose

| Area | SWK OS | Betterway OS | Why it stays |
|---|---|---|---|
| Brand | Navy and bronze, Switzer | Emerald, midnight and gold; official logo locked | `docs/BETTERWAY_OS_LOCKED_BASELINE_RECORD.md` forbids replacing it. |
| Work process | Three departments: off-plan, secondary, leasing | One 12-step mortgage pipeline, Case Login and client portal | Different business; CBUAE rules, DBR and bank steps are Betterway's. |
| Stack | Vite SPA, Fastify, own Postgres | Next.js, Supabase | A rewrite buys nothing the user sees. |
| Declutter | Inside widget, guide button on Home | Removed in the December 2026 "OS declutter" release | A deliberate Betterway decision, see `docs/HISTORY.md`. |

## Hosting

| | SWK OS | Betterway OS |
|---|---|---|
| Before this change | Lightsail or EC2 with Docker Compose, Caddy, Postgres, S3 backups (`deploy/aws`) | Amplify; optional ECS Fargate; EC2/Lightsail only behind Cloudflare (`infra/aws`) |
| Now | same | Adds `deploy/aws`: the same server kit with Caddy and automatic HTTPS, Supabase in place of the Postgres container, nightly dump to S3 |

## Not in Betterway OS yet

Found in SWK OS and absent here (no matching component in `src`): brand splash screen, install guide for adding the app
to the phone, floating quick pad, pinned quick dock, chat dock, slide-over side panel. The declutter release removed
similar chrome on purpose, so none of these were copied. Port one only when the owner asks for it.
