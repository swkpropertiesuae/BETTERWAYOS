# Production deployment: AWS (me-central-1) + Cloudflare, at os.betterwaymortgages.ae

```
Phone app / browser ──► Cloudflare  os.betterwaymortgages.ae  (proxied, SSL Full (strict))
                            │  Transform Rule adds X-Betterway-Edge-Secret
                            ▼
                   AWS Application Load Balancer (HTTPS, Cloudflare IPs only, ACM certificate)
                            ▼
                   ECS Fargate: 2–6 containers (CPU autoscaling), logs in CloudWatch
                            │  runtime secrets from Secrets Manager (one JSON secret)
                            ▼
                   Supabase (database, storage, realtime)
```

- Everything AWS is one CloudFormation stack: `infra/aws/betterway-os-ecs.yaml` (network, load balancer,
  certificate, image registry, cluster, service, autoscaling, and a keyless GitHub deploy role).
- Each push to `main` builds the Docker image, pushes it to ECR and rolls the service with zero downtime
  (`.github/workflows/deploy-aws.yml`). A rollout whose containers fail health checks rolls back by itself.
- The website stays on its own Cloudflare Worker (`betterway-mortgages`) at `betterwaymortgages.ae` and `www`.
  Only the `os` subdomain goes to AWS.
- App Runner is not used: AWS closed it to new customers on 30 April 2026, and it never ran in me-central-1.

Steps 1–7 are one-time. Do them in order. Every AWS step is in region **Middle East (UAE) me-central-1**:
check the region name at the top right of the AWS console each time.

## 0. Before you start

You need:

- An AWS account with admin access (root or an admin IAM user), and a payment method on it.
- Cloudflare access to the `betterwaymortgages.ae` zone (already active).
- GitHub admin access to this repository (to add secrets and variables).
- The Supabase project's **anon key** and **service role key**: Supabase dashboard → Project Settings → API.
- The current `BW_SESSION_SECRET` if the OS already runs somewhere and you want people to stay signed in.
  Otherwise make a new one.

To make each random secret, on any Mac or Linux terminal:

```bash
openssl rand -hex 32
```

## 1. Runtime secret in AWS Secrets Manager

1. AWS console → search **Secrets Manager** → **Store a new secret**.
2. Secret type: **Other type of secret**. Under **Key/value pairs** add one row per key below.
3. Encryption key: leave `aws/secretsmanager`. **Next**.
4. Secret name: `betterway-os/production`. **Next** → leave rotation off → **Next** → **Store**.
5. Open the secret and copy its **Secret ARN** (starts `arn:aws:secretsmanager:me-central-1:`).

Required keys:

| Key | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://qazglyqlpmenedqmiczg.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key |
| `BW_SESSION_SECRET` | current value, or a new random value (new = everyone signs in again) |
| `BW_CLOUDFLARE_EDGE_SECRET` | new random value. Write it down: step 6 needs it |
| `CRON_SECRET` | new random value. Write it down: step 4 needs it |

Add these when the matching feature is used (leave out the rest):

| Feature | Keys |
| --- | --- |
| Website forms, applications, partner sign-ups, CMS | `BW_INTAKE_HMAC_SECRET`, `BW_CMS_REVALIDATE_SECRET` (same values as on the website Worker) |
| Client and partner portals (optional separate signing) | `BW_CLIENT_PORTAL_SECRET`, `BW_PARTNER_PORTAL_SECRET` |
| Door access (Hikvision relay) | `BW_HIKVISION_HMAC_SECRET` |
| Rates | `BW_RATES_INGEST_SECRET`, `BW_EIBOR_API_URL`, `BW_EIBOR_API_KEY`, `BW_EIBOR_FALLBACK_URL`, `BW_BANK_RATES_SHEET_CSV_URL`, `BW_TRADING_ECONOMICS_KEY` |
| Bank mail pipeline | `BW_BANK_MAIL_WEBHOOK_SECRET` |
| Email | `RESEND_API_KEY`, `BW_MAIL_FROM` |
| WhatsApp | `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` |
| AI assistants | `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` |
| Calls (LiveKit) | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` |
| Phone ringing | `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `FCM_SERVICE_ACCOUNT_JSON` (see `mobile/LAUNCH.md`) |

Keys can be added or changed later without touching the stack: edit the secret, then run the deploy workflow
again (step 8) so the containers restart with them.

## 2. Create the AWS stack

1. Download `infra/aws/betterway-os-ecs.yaml` from the repository (GitHub → file → **Download raw file**).
2. AWS console → **CloudFormation** → **Create stack** → **With new resources (standard)**.
3. **Upload a template file** → choose the file → **Next**.
4. Stack name: `betterway-os`. Parameters:
   - `DomainName`: `os.betterwaymortgages.ae` (default)
   - `WebsiteUrl`: `https://betterwaymortgages.ae` (default)
   - `AdditionalAllowedOrigins`: leave the default while the old `.com` addresses are still in use
   - `SecretArn`: the ARN from step 1
   - `ServiceRunning`: `false` (default; there is no image yet)
   - `GitHubRepo`: leave the default (owner/name of this repository, exact spelling and case)
   - `CreateGitHubOidcProvider`: `true`, unless IAM → **Identity providers** already lists
     `token.actions.githubusercontent.com` (then `false`, or the stack fails)
5. **Next** → leave options → **Next** → tick **I acknowledge that AWS CloudFormation might create IAM
   resources** → **Submit**.

The stack now waits on its certificate. Do step 3 while it shows `CREATE_IN_PROGRESS`.

## 3. Validate the certificate in Cloudflare

1. AWS console → **Certificate Manager** (me-central-1) → the **Pending validation** certificate for
   `os.betterwaymortgages.ae` → under **Domains** copy **CNAME name** and **CNAME value**.
2. Cloudflare → `betterwaymortgages.ae` → **DNS** → **Records** → **Add record**:
   - Type `CNAME`
   - Name: the CNAME name **without** the trailing `.betterwaymortgages.ae.` (for example `_3f2a…`)
   - Target: the CNAME value (ending `.acm-validations.aws`), trailing dot can be dropped
   - Proxy status: **DNS only** (grey cloud). It must not be proxied.
3. Within about 5–30 minutes the certificate shows **Issued** and the stack reaches `CREATE_COMPLETE`.

Leave this record in place for good: ACM uses it to renew the certificate every year.

From the stack's **Outputs** tab copy `DeployRoleArn` and `LoadBalancerDns`.

## 4. GitHub secrets and variables

Repository → **Settings** → **Secrets and variables** → **Actions**.

**Secrets** tab → **New repository secret**, one per row:

| Name | Value |
| --- | --- |
| `AWS_ROLE_TO_ASSUME` | `DeployRoleArn` from step 3 |
| `NEXT_PUBLIC_SUPABASE_URL` | same as in step 1 (built into the web pages) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same as in step 1 (built into the web pages) |
| `CRON_SECRET` | same as in step 1 (runs the weekday rates sync) |
| `CLOUDFLARE_ZONE_ID` | optional: Cloudflare → zone overview → API section → Zone ID (purges cache after deploys) |
| `CLOUDFLARE_API_TOKEN` | optional: a token with only Zone → Cache Purge on this zone |

If `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` secrets exist from earlier attempts, delete them: the
role above replaces long-lived keys.

**Variables** tab → **New repository variable**:

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | `https://os.betterwaymortgages.ae` |
| `BW_OS_URL` | `https://os.betterwaymortgages.ae` |

(These are also the defaults in the workflows; setting them makes the address explicit.)

## 5. Push the first image

GitHub → **Actions** → **Deploy Betterway OS to AWS (Cloudflare Edge)** → **Run workflow** → branch `main` →
**Run workflow**. It takes about 5–10 minutes and ends with the notice
"Image pushed. Set ServiceRunning=true on the stack to start the service."

If it fails at **Configure AWS credentials**, the role's trust is wrong: check `GitHubRepo` in step 2 and that
the run is on `main`.

## 6. Start the service and point Cloudflare at it

1. CloudFormation → `betterway-os` → **Update** → **Use existing template** → **Next** → `ServiceRunning` =
   `true` → **Next** → **Next** → tick the IAM box → **Submit**. Wait for `UPDATE_COMPLETE` (about 5 minutes;
   two containers start).
2. Cloudflare → **DNS** → **Records**. If a record named `os` already exists (for example a Worker custom
   domain on `betterway-os-edge`), remove it first (Workers → `betterway-os-edge` → Settings → Domains &
   Routes). Then **Add record**: Type `CNAME`, Name `os`, Target = `LoadBalancerDns`, **Proxied** (orange cloud).
3. Cloudflare → **SSL/TLS** → **Overview** → **Configure** → **Full (strict)**.
   **SSL/TLS** → **Edge Certificates** → **Always Use HTTPS**: on.
4. Cloudflare → **Rules** → **Transform Rules** (or **Rules → Overview → Create rule → Request Header
   Transform Rule**) → **Modify Request Header** → **Create rule**:
   - Rule name: `Betterway OS edge secret`
   - If incoming requests match: **Custom filter expression** → Field `Hostname` · Operator `equals` ·
     Value `os.betterwaymortgages.ae`
   - Then: **Set static** · Header name `X-Betterway-Edge-Secret` · Value = `BW_CLOUDFLARE_EDGE_SECRET` from step 1
   - **Deploy**

## 7. Check it

```bash
curl -s https://os.betterwaymortgages.ae/api/health
```

It must return `"status":"operational"`. Then sign in on the web.

| You see | Meaning |
| --- | --- |
| `"status":"unavailable"` or `"degraded"` | containers run but cannot reach Supabase: check the three Supabase keys in the secret, then step 8 |
| `ORIGIN_LOCKED` | the Transform Rule is missing, or its value differs from `BW_CLOUDFLARE_EDGE_SECRET` |
| `CSRF_BLOCKED` on sign-in | the address you use is not in `DomainName` / `AdditionalAllowedOrigins` |
| Cloudflare error 525 / 526 | SSL mode is not Full (strict), or the certificate is not issued yet |
| Cloudflare error 522 | the load balancer refused Cloudflare: check the CNAME target and that the stack update finished |

Note: the load balancer's own health check uses `/api/health?mode=live`, which only proves the container is up.
Always check the plain `/api/health` above after changing secrets.

Requests that skip Cloudflare are refused twice: the load balancer only accepts Cloudflare's IP ranges, and the
app answers `ORIGIN_LOCKED` without the edge secret.

## 8. Connect the rest

- **Website Worker** (`betterway-mortgages`): set the secret `BW_OS_INTERNAL_URL` and the build variable
  `NEXT_PUBLIC_OS_URL` to `https://os.betterwaymortgages.ae`, and make sure `BW_INTAKE_HMAC_SECRET` /
  `BW_CMS_REVALIDATE_SECRET` equal the values in the AWS secret.
- **Phone app:** trusts both `os.betterwaymortgages.ae` and `os.betterwaymortgages.com`. New builds use
  `BW_OS_URL`. Installed apps keep calling the `.com` address until they update, so keep `.com` working (pointing
  at the old host or forwarding) until everyone has updated. To serve both names from AWS directly, the
  certificate must cover both names: add `os.betterwaymortgages.com` to the certificate and validate it in the
  DNS that hosts `.com`.
- **Vercel:** once the AWS address works, the Vercel project is no longer needed for production.

## Running it

- **Deploy:** merge to `main`. Watch Actions; the job waits until the new containers are healthy.
- **Restart with new secret values:** Actions → the deploy workflow → **Run workflow**.
- **Logs:** CloudWatch → Log groups → `/ecs/betterway-os`. Metrics: ECS → cluster `betterway-os` (Container Insights).
- **Rollback:** a rollout that fails health checks rolls back by itself. To undo a bad change that is healthy,
  revert the commit on `main`.
- **Scale:** 2 containers minimum (one per availability zone), up to 6 at 60 % CPU. Change `MinCapacity` /
  `MaxCapacity` in the template.
- **Cloudflare IP ranges:** listed in the template's `Mappings`. If Cloudflare publishes new ranges
  (https://www.cloudflare.com/ips-v4/), update them and the stack.
- **Cost:** the main monthly costs are two Fargate tasks (1 vCPU, 2 GB each, always on), the load balancer,
  public IPv4 addresses, CloudWatch logs and Container Insights. Check the AWS Pricing Calculator for
  me-central-1 before going live.

## Things to know about the app on several containers

- Sessions are signed tokens in a cookie or Bearer header, so any container can serve any request.
- Data, files and realtime live in Supabase, not in the container. The local JSON stores in `/tmp` are only
  used when Supabase is not configured.
- Rate limits and sign-in lockouts are counted per container, so the effective limit is up to the number of
  running containers times the configured value.
- The daily backup runs from GitHub Actions (`daily-backup.yml`) against Supabase, not from the container's
  disk, which is lost on every deploy.
- Supabase runs in ap-southeast-1 (Singapore); every database call from me-central-1 crosses that distance.
