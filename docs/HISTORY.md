# History

The newest change comes first. Add a line here in the same pull request as any change that alters behaviour, a route,
a variable or a deployment step.

## December 2026

- **AWS deploy workflow removed.** `deploy-aws.yml` never ran (no AWS keys in GitHub); AWS Amplify deploys `main` to `os.betterwaymortgages.ae`. The ECS stack stays as an optional, manual path. The Vercel project is deleted.
- **Vercel removed; Cloudflare + AWS only.** `vercel.json` (its crons already run from GitHub Actions) and the `VERCEL` client-IP branch are gone, so `x-vercel-forwarded-for` is never trusted. Docs and comments now point at AWS. `os.betterwaymortgages.ae` is the only OS address.
- **Android app uses only os.betterwaymortgages.ae.** The server switch on the sign-in screen is gone, and `os.betterwaymortgages.com` and the old Vercel addresses are no longer trusted by the app. A saved server other than `.ae` is dropped on the next start.
- **App download card on the OS home.** A "Get the Betterway app" card under Start Here links to the Google Play
  listing (`com.betterwaymortgages.os`), with the latest signed APK from the `mobile-latest` release as a backup.
- **Phone app no longer trusts the old Vercel addresses.** `betterwayos.vercel.app` and
  `betterway-mortgages-os.vercel.app` are outside the company's Vercel project and still run an old build, so the app
  never sends a token or password there and offers no "Vercel backup" server. The Hikvision relay now posts to
  `os.betterwaymortgages.ae` by default.
- **Demo account is off in production.** The demo account signs in with the Owner role, so on the live server
  `/api/v1/auth/demo-account` now returns 403, the normal login refuses the demo email, existing demo sessions are
  rejected, and the demo buttons are hidden on the web login page and in release phone builds. It still works in
  development.
- **Same bank, different loan type.** A proposal can compare, for example, RAKBANK · STL with RAKBANK · NSTL; only
  an exact repeat of bank and loan type is flagged.
- **Letterhead lines can be hidden one by one.** The document preview has switches for the office address, the
  email and website, and the licence statement. The choice is remembered in the browser and also applies to the
  invoice, commission and warning-letter sheets, legal forms, HR print-outs and the proposal Excel.
- **Housekeeping.** ESLint is set up (`npm run lint`, run in CI); migration `011` records the `service_role`
  grants new Supabase projects need and pins two function search paths; main builds the phone app once per merge.
- **Bank and loan type in one dropdown.** In the proposal, each bank lists its loan types (for example
  ENBD · STL and ENBD · NSTL), so one pick switches the same bank between them and loads that type's rates.
- **Phone app builds Android only.** The mobile workflow skips iOS until the repository variable `BW_BUILD_IOS`
  is set to `true`.
- **Staff can change their own password.** New page **Settings → My password** (`/os/account`) for every role.
  Owners, the HR Manager and Office Admin can also give a staff member a new temporary password there; only an
  Owner can reset an Owner. Every change and reset is written to the audit log.
- **Runs on AWS Amplify.** `package.json` no longer sets `"type": "module"`, so the built `server.js` loads under
  Amplify's Next.js adapter (it crashed at start-up before). Production deploys from `main` to the Amplify app
  `betterwayos` in `eu-north-1`.
- **OS address is now `os.betterwaymortgages.ae`.** Template defaults, Dockerfile, workflows, the mobile app's default
  server and every website, LiveKit and SIP hostname moved to `.ae`. Email addresses and the Google Workspace domain
  stay on `.com`; the mobile app still trusts `os.betterwaymortgages.com` for older installs.
- **Documents brought up to date.** README, security policy, deployment guide, baseline record, mobile and door-relay
  documents describe the OS as it runs now. Superseded planning documents and competitor reports were removed. A test
  keeps staff names, personal paths and account handles out of documents.
- **Hosting moved to AWS ECS Fargate** (pull requests 31 and 33): one CloudFormation stack in `me-central-1`, an ALB
  that accepts Cloudflare only, zero-downtime rolling deploys from `main`, and scheduled jobs in GitHub Actions.
  App Runner and the edge proxy Worker were retired.
- **iOS build fix** (pull request 30): the iOS link error is fixed and CI fails on `xcodebuild` errors.
- **Website applications, client documents and partner agents** (pull request 29). The website's online application
  opens a lead and a case login, records consents and signs the client into the portal. Clients upload documents to
  the private `client-vault` bucket; staff open them through signed links. Partner agents apply on the website, are
  approved under **Partner agents**, and see their referrals' stages and commission status. Requests from the website
  are signed with `BW_INTAKE_HMAC_SECRET`, including the visitor's IP. See [WEBSITE_INTEGRATION.md](WEBSITE_INTEGRATION.md).

## November 2026

- **Version 3 rebuild.** Next.js 15 and Supabase with migrations `001` to `010`: pipeline and CRM, client vault with
  masked numbers, executive fast track and 2-of-2 owner approvals, finance, compliance, HR, attendance and GPS, website
  CMS, owner workspace, mortgage operations, security hardening, attachments, case logins with co-borrowers and the
  client portal.
- **First AWS hosting plan.** Standalone Docker image and Cloudflare in front, later replaced by ECS Fargate (see
  [AWS_CLOUDFLARE_DEPLOYMENT.md](AWS_CLOUDFLARE_DEPLOYMENT.md)).
- **Native mobile app.** React Native and Expo app for Android and iOS on the same API, with biometric owner approvals,
  office check-in, calls and utilities. See [../mobile/README.md](../mobile/README.md).
- **Locked brand and formulas.** Logo, palette, lifecycle terms and CBUAE formulas recorded in
  [BETTERWAY_OS_LOCKED_BASELINE_RECORD.md](BETTERWAY_OS_LOCKED_BASELINE_RECORD.md) and `src/lib/domain/brand-baseline.ts`.
