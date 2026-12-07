# Running the OS on AWS Lightsail

```
Phone app / browser ──► Cloudflare (os.betterwaymortgages.ae, proxied, SSL Full (strict))
                            │  adds X-Betterway-Edge-Secret
                            ▼
                Lightsail instance (firewall: Cloudflare IPs only)
                  nginx (Cloudflare Origin certificate) ──► OS container (Node 22)
                            ▼
                Supabase (database, storage, realtime) — same AWS region as the instance
```

One always-on server instead of Amplify's on-demand compute. The OS keeps all its data in Supabase, so the
server holds nothing that would be lost if it is replaced.

## Why, and which region

**The server must sit in the same region as the Supabase database, not next to the users.** A page or API call
makes several database queries one after another. Each query pays the server-to-database distance; the user pays
the user-to-server distance once. Today Amplify runs in `eu-north-1` (Stockholm) and the database, according to
`.env.example`, in `ap-southeast-1` (Singapore): every query crosses that distance, which is why screens
can take one to two seconds. Confirm the database region in Supabase → Project Settings → General.

| Option | Database | Server | Query distance | User (Dubai) to server |
|---|---|---|---|---|
| A. Simplest | Singapore (as today) | Lightsail Singapore `ap-southeast-1` | ~1 ms | ~90 ms, once per request |
| B. Fastest for Dubai | move to Mumbai (`ap-south-1`) | Lightsail Mumbai `ap-south-1` | ~1 ms | ~30–40 ms |

Lightsail does not offer the UAE region (`me-central-1`); check the Lightsail console for the current list.
Option B means moving the database to a new Supabase project in Mumbai (Supabase cannot move a project between
regions): plan it as its own maintenance window. Option A gives most of the gain with no data move.

The same rule applies to the optional ECS stack (`infra/aws/betterway-os-ecs.yaml`): in `me-central-1` it would be
far from a Singapore database too.

**Lightsail compared with Amplify:** a long-running server keeps live pings (Supabase Realtime broadcast) and
after-response work reliable, has no cold starts, and costs a fixed monthly amount. In exchange you look after one
machine (the setup script turns on automatic security updates) and there is one server, not several. Several
servers can share the database safely (record saves use a shared lock), so you can add a second instance behind a
Lightsail load balancer later.

**Size:** 2 vCPU / 4 GB is comfortable for the team (the image is built in GitHub, not on the server).
2 GB works with the swap the setup script adds.

## 1. Create the instance

Lightsail → Create instance → region from the table above → Linux/Unix → **OS only, Ubuntu 24.04** →
4 GB plan. Attach a **static IP**.

Networking → IPv4 firewall:
- Delete the default rules.
- SSH (22): restrict to your office IP.
- HTTPS (443) and HTTP (80): add one rule per Cloudflare range from https://www.cloudflare.com/ips-v4/ (and IPv6
  from https://www.cloudflare.com/ips-v6/ if IPv6 is on). Nobody can reach the server without passing Cloudflare.

## 2. Prepare the server

```bash
scp infra/lightsail/setup.sh ubuntu@STATIC_IP:~
```

```bash
ssh ubuntu@STATIC_IP 'bash setup.sh'
```

Then on the server:

1. Cloudflare → SSL/TLS → Origin Server → Create certificate for `os.betterwaymortgages.ae`. Save it as
   `/opt/betterway-os/infra/aws/certs/origin.crt` and the key as `origin.key`.
2. Create `/opt/betterway-os/.env.production` (then `chmod 600`) with the same keys the app uses today
   (Amplify → Hosting → Environment variables), at least:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `BW_SESSION_SECRET`
   (keep the current value or everyone is signed out), `BW_CLOUDFLARE_EDGE_SECRET` (new: `openssl rand -hex 32`),
   `CRON_SECRET`, and any optional keys listed in [AWS_CLOUDFLARE_DEPLOYMENT.md](AWS_CLOUDFLARE_DEPLOYMENT.md) step 2.

## 3. GitHub

Repository → Settings → Secrets and variables → Actions:

| Secret | Value |
|---|---|
| `LIGHTSAIL_HOST` | the static IP |
| `LIGHTSAIL_USER` | `ubuntu` (optional) |
| `LIGHTSAIL_SSH_KEY` | a private key whose public key is in the server's `~/.ssh/authorized_keys` (make a new one just for deploys) |
| `LIGHTSAIL_KNOWN_HOSTS` | output of `ssh-keyscan STATIC_IP` run from a trusted machine |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | already there; built into the web pages |

Actions → **Deploy to Lightsail** → Run workflow. It builds the image, copies it to the server, restarts and waits
until `/api/health` answers.

## 4. Switch Cloudflare over

1. Test on the server first (the firewall only lets Cloudflare in, so test from an SSH session):
   `curl -sk https://127.0.0.1/api/health -H 'Host: os.betterwaymortgages.ae'` should return
   `"status":"operational"`, and `curl -sk https://127.0.0.1/os -H 'Host: os.betterwaymortgages.ae'` should return
   `ORIGIN_LOCKED` (proof that requests skipping Cloudflare are refused).
2. Cloudflare → Rules → Transform Rules → Modify Request Header: hostname equals `os.betterwaymortgages.ae` →
   set `X-Betterway-Edge-Secret` to the `BW_CLOUDFLARE_EDGE_SECRET` value.
3. Cloudflare → DNS: change `os` to an **A** record → static IP, **Proxied**. SSL/TLS mode **Full (strict)**.
4. Sign in on the web and in the phone app. Nothing changes for the app: it still talks to
   `os.betterwaymortgages.ae`.
5. When it has run cleanly for a few days, turn on automatic deploys (repository variable
   `BW_DEPLOY_LIGHTSAIL` = `true`) and disconnect the branch in Amplify so only one place serves the OS.

Rollback during the switch: point the `os` DNS record back at Amplify.

## Running it

- **Deploy:** merge to `main` (with `BW_DEPLOY_LIGHTSAIL=true`) or run the workflow by hand.
- **Roll back a release:** each deploy also keeps the image tagged with the commit. On the server:
  `BW_OS_IMAGE=betterway-os:<first 12 characters of the commit> docker compose -f infra/aws/docker-compose.aws.yml up -d --no-build`.
- **Logs:** `docker logs -f betterway-mortgages-os` (rotated at 5 × 20 MB).
- **Snapshots:** Lightsail → instance → Snapshots → enable automatic daily snapshots. Business data lives in
  Supabase (with its own backups) and the daily Excel backup workflow; the snapshot only saves rebuilding the server.
- **Scheduled jobs** (rates sync, daily backup) already run from GitHub Actions and call the public address, so they
  keep working unchanged.
