# Deploying Betterway Mortgages OS on AWS with Cloudflare Domain

This guide explains how to keep **`betterwaymortgages.com`** (and **`os.betterwaymortgages.com`**) managed in **Cloudflare** while hosting and running **Betterway Mortgages OS v3** on **AWS** (recommended region: **`me-central-1` — UAE / Dubai**, lowest latency for Dubai staff and clients).

---

## 1. Architecture Overview

```text
Dubai Staff / Clients / Mobile App
        │  HTTPS (os.betterwaymortgages.com)
        ▼
┌──────────────────────────────────────────┐
│  Cloudflare Edge (Domain stays here)     │
│  • DNS (Orange Cloud Proxied)            │
│  • SSL/TLS: Full (strict)                │
│  • DDoS + WAF + CF-Connecting-IP         │
│  • Cache static /_next/static/* only     │
└──────────────────┬───────────────────────┘
                   │  HTTPS (Origin TLS)
                   ▼
┌──────────────────────────────────────────┐
│  AWS Compute (me-central-1 UAE)          │
│  Option A: AWS App Runner (Recommended)  │
│  Option B: ECS Fargate + ALB             │
│  Option C: EC2 + Docker + Nginx          │
│  • Next.js Standalone (`server.js`)      │
│  • Port 3001 · /api/health?mode=live     │
│  • BW_TRUST_CLOUDFLARE=true              │
└──────────────────┬───────────────────────┘
                   │  TLS
                   ▼
        Supabase Postgres & Storage
```

### Already Configured in This Codebase
- **Next.js Standalone Output** (`next.config.ts` → `output: 'standalone'`) produces a minimal production bundle (`node server.js`).
- **Multi-stage Docker Image** (`Dockerfile`) builds and runs the standalone server as non-root `nextjs:nodejs`, respects `$PORT` (default `3001`), sets `BW_TRUST_CLOUDFLARE=true`, and health-checks `/api/health?mode=live`.
- **Cloudflare + AWS Proxy Middleware** (`src/middleware.ts`):
  - Resolves public redirects via `NEXT_PUBLIC_APP_URL` / `x-forwarded-proto` + `x-forwarded-host` (prevents broken `http://0.0.0.0:3001/login` redirects behind AWS ALB / App Runner / Nginx).
  - Supports `BW_ALLOWED_ORIGINS` and `BW_TRUST_CLOUDFLARE=true` for CSRF origin verification.
- **Trusted Real Client IP** (`src/lib/security/guards.ts`): honours `CF-Connecting-IP` when `BW_TRUST_CLOUDFLARE=true` so Oud Metha office IP lock and rate limiting see real user IPs instead of Cloudflare edge IPs.
- **Fast Liveness vs Readiness Health Endpoint** (`src/app/api/health/route.ts`):
  - `GET /api/health?mode=live` → immediate `200 OK` for AWS App Runner / ECS / ALB container health checks.
  - `GET /api/health` → full readiness check verifying Supabase connectivity.
- **Canonical Domain Defaults**: Web, QR sign-in, Client Portal templates, Hikvision webhook URL, and Native Android/iOS apps default to `https://os.betterwaymortgages.com`.

---

## 2. Choose Your AWS Deployment Option

### Option A (Recommended — Fastest & Zero Server Maintenance): AWS App Runner

1. **AWS Console → App Runner → Create service** (select region **`me-central-1` UAE**).
2. **Source**:
   - **GitHub source**: Connect `swkpropertiesuae/BETTERWAYOS`, branch `main`, and choose **"Use a configuration file"** — AWS App Runner automatically reads [`apprunner.yaml`](../apprunner.yaml).
   - *OR* **Container registry (Amazon ECR)**: Push via `.github/workflows/deploy-aws.yml` and point App Runner to `<ACCOUNT>.dkr.ecr.me-central-1.amazonaws.com/betterway-os:latest` (port `3001`).
3. **Service Settings**:
   - **vCPU / Memory**: `1 vCPU / 2 GB` (scale to `2 vCPU / 4 GB` as team grows).
   - **Health check**: Protocol `HTTP`, Path `/api/health?mode=live`, Interval `10s`, Timeout `5s`.
4. **Environment Variables & Secrets** (use AWS Secrets Manager for sensitive keys):
   ```env
   NODE_ENV=production
   PORT=3001
   HOSTNAME=0.0.0.0
   BW_TRUST_CLOUDFLARE=true
   BW_WEBSITE_URL=https://betterwaymortgages.com
   NEXT_PUBLIC_APP_URL=https://os.betterwaymortgages.com
   BW_ALLOWED_ORIGINS=https://os.betterwaymortgages.com,https://betterwaymortgages.com
   NEXT_PUBLIC_DEMO_MODE=false

   NEXT_PUBLIC_SUPABASE_URL=https://qazglyqlpmenedqmiczg.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<from-supabase>
   SUPABASE_SERVICE_ROLE_KEY=<from-supabase>
   BW_SESSION_SECRET=<32+-char-random-hex>
   BW_INTAKE_HMAC_SECRET=<32+-char-random-hex>
   BW_CMS_REVALIDATE_SECRET=<32+-char-random-hex>
   BW_HIKVISION_HMAC_SECRET=<32+-char-random-hex>
   CRON_SECRET=<32+-char-random-hex>
   ```
5. **Attach Custom Domain in App Runner**:
   - Open your App Runner service → **Custom domains** → **Link domain** → enter `os.betterwaymortgages.com`.
   - AWS shows **2 or 3 certificate validation `CNAME` records** (`_xxxx.os.betterwaymortgages.com`) and your **App Runner target domain** (`xxxx.me-central-1.awsapprunner.com`).
   - Add the validation `CNAME` records in **Cloudflare DNS** with **Proxy status = DNS only (Grey Cloud)** until AWS marks the certificate **Active**.
   - Add the main `CNAME` record for `os` pointing to `xxxx.me-central-1.awsapprunner.com` with **Proxy status = Proxied (Orange Cloud)**.

---

### Option B (Enterprise High-Availability): Amazon ECS Fargate + Application Load Balancer (ALB)

1. Request an **AWS ACM certificate** in `me-central-1` for `os.betterwaymortgages.com`, and add the ACM DNS validation `CNAME` in Cloudflare (**Grey Cloud / DNS only**).
2. Store all secrets as a single JSON secret named `betterway-os/prod` in **AWS Secrets Manager** (`me-central-1`).
3. Replace `<AWS_ACCOUNT_ID>` in [`infra/aws/ecs-task-definition.json`](../infra/aws/ecs-task-definition.json) and register the task definition:
   ```bash
   aws ecs register-task-definition \
     --region me-central-1 \
     --cli-input-json file://infra/aws/ecs-task-definition.json
   ```
4. Create an **Application Load Balancer (ALB)** with:
   - Listener `HTTPS :443` using your ACM certificate → Target Group (IP targets, port `3001`, health check path `/api/health?mode=live`).
   - **Security Group Lockdown (Important)**: Restrict inbound TCP `443` on the ALB Security Group **strictly to Cloudflare IPv4/IPv6 ranges** (`https://www.cloudflare.com/ips-v4` & `ips-v6`) so attackers cannot bypass Cloudflare or forge `CF-Connecting-IP`.
5. In **Cloudflare DNS**, create `CNAME`:
   - Name: `os`
   - Target: `<your-alb-name>.me-central-1.elb.amazonaws.com`
   - Proxy status: **Proxied (Orange Cloud)**.

---

### Option C (Fixed-Cost Single Server): AWS EC2 + Docker + Nginx + Cloudflare Origin CA

1. Launch an Ubuntu 24.04 EC2 instance in `me-central-1` (e.g. `t3.medium` or `t4g.medium`) with an **Elastic IP**.
2. In **Cloudflare Dashboard → SSL/TLS → Origin Server → Create Certificate**:
   - Hostnames: `betterwaymortgages.com`, `*.betterwaymortgages.com`
   - Save the certificate to `infra/aws/certs/origin.crt` and private key to `infra/aws/certs/origin.key` on the EC2 server (`chmod 600 infra/aws/certs/origin.key`).
3. Create `.env.production` in the repo root on EC2 (copied from `.env.example` with live secrets).
4. In AWS EC2 Security Group, allow TCP `443` **only from Cloudflare IP ranges** (and SSH `22` only from your admin IP / SSM Session Manager).
5. Start the stack:
   ```bash
   docker compose -f infra/aws/docker-compose.aws.yml up -d --build
   ```
6. In **Cloudflare DNS**, create an **`A` record**:
   - Name: `os`
   - IPv4 address: `<EC2 Elastic IP>`
   - Proxy status: **Proxied (Orange Cloud)**.

---

## 3. Required Cloudflare Settings (`betterwaymortgages.com`)

Apply these settings in the Cloudflare Dashboard for `os.betterwaymortgages.com`:

1. **SSL/TLS → Overview**: Set encryption mode to **`Full (strict)`**.
2. **SSL/TLS → Edge Certificates**:
   - **Always Use HTTPS**: `ON`
   - **Minimum TLS Version**: `TLS 1.2`
   - **Automatic HTTPS Rewrites**: `ON`
3. **Network**:
   - **WebSockets**: `ON` (required for Supabase Realtime & SIP softphone signaling).
   - **HTTP/2** & **HTTP/3 (with QUIC)**: `ON`.
4. **Caching → Cache Rules** (create 2 rules in this exact order):
   - **Rule 1 — Bypass Dynamic OS & APIs**:
     - Expression: `(http.host eq "os.betterwaymortgages.com" and (starts_with(http.request.uri.path, "/api/") or starts_with(http.request.uri.path, "/os") or starts_with(http.request.uri.path, "/portal") or http.request.uri.path eq "/login"))`
     - Action: **Bypass cache**
   - **Rule 2 — Cache Immutable Next.js & Brand Assets**:
     - Expression: `(http.host eq "os.betterwaymortgages.com" and (starts_with(http.request.uri.path, "/_next/static/") or starts_with(http.request.uri.path, "/brand/") or starts_with(http.request.uri.path, "/banks/") or starts_with(http.request.uri.path, "/fonts/")))`
     - Action: **Eligible for cache** (respect origin `Cache-Control`).
5. **Security → WAF**:
   - Ensure the Hikvision webhook endpoint (`/api/v1/attendance/hikvision`) and daily backup endpoint (`/api/v1/utilities/daily-backup`) are not blocked by Bot Fight Mode (both enforce HMAC / Bearer secret verification server-side).

---

## 4. Automated Daily Backup Cron on AWS (Replaces Vercel Cron)

Betterway OS runs a daily Excel master backup at **00:00 Dubai GST (`20:00 UTC`)** via:
- `GET https://os.betterwaymortgages.com/api/v1/utilities/daily-backup`
- Header: `Authorization: Bearer <CRON_SECRET>`

Configure this in **AWS EventBridge Scheduler** (1-minute setup):
1. Create an **EventBridge API Destination** targeting `https://os.betterwaymortgages.com/api/v1/utilities/daily-backup` (`GET`) with Connection Authorization type **API Key** (`Authorization` = `Bearer <CRON_SECRET>`).
2. Create an **EventBridge Rule / Schedule**: `cron(0 20 * * ? *)` (every day at 20:00 UTC / 00:00 Dubai GST).
3. Create a second **EventBridge Rule / Schedule** for **Live CBUAE EIBOR + FX + Master Google Sheet Sync**:
   - Target: `GET https://os.betterwaymortgages.com/api/v1/rates/cron-sync` (`Authorization` = `Bearer <CRON_SECRET>` or `Bearer <BW_RATES_INGEST_SECRET>`)
   - Schedule: `cron(30 7 ? * MON-FRI *)` (**11:30 AM Dubai GST Mon–Fri**, immediately after CBUAE publishes the 11:00 AM daily EIBOR fixing).
   - Optional licensed feed env vars: `BW_EIBOR_API_URL`, `BW_EIBOR_API_KEY`, `BW_TRADING_ECONOMICS_KEY`, `BW_BANK_RATES_SHEET_CSV_URL`, `BW_RATES_INGEST_SECRET`.

---

## 5. Automated CI/CD from GitHub to AWS

[`.github/workflows/deploy-aws.yml`](../.github/workflows/deploy-aws.yml) builds the production Docker image and pushes it to **Amazon ECR**, then deploys to **AWS App Runner** or **Amazon ECS Fargate**.

Add these GitHub **Repository Secrets** (`Settings → Secrets and variables → Actions`):
- `AWS_ROLE_TO_ASSUME` (recommended OIDC IAM role ARN) — *or* `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- Optional: `CLOUDFLARE_ZONE_ID` & `CLOUDFLARE_API_TOKEN` (to purge edge static cache on deploy)

Add these GitHub **Repository Variables**:
- `AWS_REGION` = `me-central-1`
- `AWS_ECR_REPOSITORY` = `betterway-os`
- `AWS_DEPLOY_TARGET` = `apprunner` (or `ecs`)
- `AWS_APPRUNNER_SERVICE_ARN` (if using App Runner) — *or* `AWS_ECS_CLUSTER` & `AWS_ECS_SERVICE` (if using ECS)
- `NEXT_PUBLIC_APP_URL` = `https://os.betterwaymortgages.com`
- `BW_OS_URL` = `https://os.betterwaymortgages.com`

---

## 6. Post-Deployment Verification Checklist

```bash
# 1. Container liveness check
curl -i https://os.betterwaymortgages.com/api/health?mode=live

# 2. Full Supabase readiness check
curl -i https://os.betterwaymortgages.com/api/health

# 3. Verify root redirect resolves to https://os.betterwaymortgages.com/login (NOT 0.0.0.0)
curl -I https://os.betterwaymortgages.com/
```

Confirm:
- SSL certificate served by Cloudflare is valid (`Full (strict)`).
- Login works, session cookie persists across reloads, and `/os` loads cleanly.
- Attendance & Audit Logs record the real user IP (via `CF-Connecting-IP`).
- Mobile app (Android/iOS) connects to `https://os.betterwaymortgages.com`.

---

## 7. Ready-to-Deploy Infrastructure-as-Code (Cloudflare Edge + AWS Backend)

This repository ships turnkey IaC templates for attaching the frontend domain on **Cloudflare** to the **AWS Backend (`me-central-1` UAE)**:

- **Live Cloudflare Edge Proxy Worker**: `https://betterway-os-edge.mortgageuae17.workers.dev` (health check: `/_edge/health`, Logs & Traces enabled, currently proxying the live cloud origin and ready for instant 1-line switch to AWS App Runner).

### Step A — Create Secrets Manager Secret & Deploy AWS Backend (`me-central-1` UAE)
Create AWS Secrets Manager JSON secret `betterway-os/prod` containing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `BW_SESSION_SECRET`, `BW_CLIENT_PORTAL_SECRET`, `BW_CLOUDFLARE_EDGE_SECRET`, `BW_INTAKE_HMAC_SECRET`, `BW_CMS_REVALIDATE_SECRET`, `BW_HIKVISION_HMAC_SECRET`, and `CRON_SECRET`.

Push the initial Docker image via GitHub Actions (`Deploy Betterway OS to AWS → target: ecr-only`), then deploy App Runner:
```bash
aws cloudformation deploy \
  --region me-central-1 \
  --stack-name betterway-os-prod \
  --template-file infra/aws/cloudformation-betterway-os.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    SecretsManagerArn="arn:aws:secretsmanager:me-central-1:<ACCOUNT_ID>:secret:betterway-os/prod-<SUFFIX>"
```
Copy the `AwsBackendOriginUrl` output (e.g. `https://xxxx.me-central-1.awsapprunner.com`).

### Step B — Point Cloudflare Edge Proxy Worker to AWS & Custom Domain (`os.betterwaymortgages.com`)
1. Add `betterwaymortgages.com` to your Cloudflare account and update `AWS_BACKEND_ORIGIN` + uncomment `routes` inside [`infra/cloudflare/wrangler.toml`](../infra/cloudflare/wrangler.toml).
2. Store the shared origin lock secret matching `BW_CLOUDFLARE_EDGE_SECRET` on AWS:
   ```bash
   npx wrangler secret put CF_EDGE_SECRET --config infra/cloudflare/wrangler.toml
   ```
3. Deploy the updated Cloudflare Edge Worker:
   ```bash
   npx wrangler deploy --config infra/cloudflare/wrangler.toml
   ```
`src/middleware.ts` automatically validates `X-Betterway-Edge-Secret` against `BW_CLOUDFLARE_EDGE_SECRET` when configured (while keeping `/api/health` open for AWS App Runner / ALB health checks), guaranteeing 100% of production traffic flows cleanly through Cloudflare WAF & TLS 1.3 into AWS.

