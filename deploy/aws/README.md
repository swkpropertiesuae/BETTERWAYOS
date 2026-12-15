# Betterway OS on one AWS EC2 or Lightsail server

One Ubuntu server runs the app and Caddy, which gets and renews the HTTPS certificate by itself. The database and client
files stay in Supabase, so the server holds nothing that cannot be rebuilt in ten minutes. Same layout as the SWK OS
server kit; the difference is that Supabase replaces the Postgres container.

```
Browser / phone app ──► Caddy (80/443, automatic HTTPS) ──► Betterway OS (Next.js, port 3001) ──► Supabase
```

Already behind Cloudflare with Full (strict) SSL and an origin certificate? Use `infra/aws/docker-compose.aws.yml`
instead. This kit is for a plain server with a public IP.

## Pick a server

| Option | Size | Notes |
|---|---|---|
| EC2 `t3.small` or `t4g.small` | 2 vCPU, 2 GB, 30 GB disk | Available in `me-central-1` (UAE). Attach an Elastic IP. |
| Lightsail Ubuntu | 2 GB (about USD 12) or 4 GB | Not offered in `me-central-1`; pick Mumbai or Frankfurt. Attach a static IP. |

Open ports 22 (your IP only), 80, 443 TCP and 443 UDP in the EC2 security group or the Lightsail firewall.

Every page makes several database calls. Put the server in the region closest to the Supabase project (shown in the
Supabase dashboard), not closest to the office. Moving Supabase to a nearer region is a separate task.

## First deploy

1. Point an `A` record for the OS address (default `os.betterwaymortgages.ae`) at the static IP. In Cloudflare use
   **DNS only** (grey cloud) so Caddy can get its certificate.
2. On the server:

```bash
sudo git clone <this repository's URL> /opt/betterway-os
cd /opt/betterway-os
./deploy/aws/setup-ubuntu.sh --with-backup
```

3. The first run installs Docker, adds swap, turns on the firewall, writes `deploy/aws/.env` with fresh random
   secrets, and stops. Fill in `DOMAIN`, `ACME_EMAIL` and the Supabase keys (`nano deploy/aws/.env`).
   Moving from Amplify or ECS: copy `BW_SESSION_SECRET` and `BW_INTAKE_HMAC_SECRET` (and any other secret the website or
   phone app already uses) from the old host, otherwise everyone is signed out and the website's signed requests fail.
4. Run `./deploy/aws/setup-ubuntu.sh --with-backup` again. It builds the image (5 to 10 minutes on 2 GB), starts
   everything, waits for the health check and prints the address.

Database changes are not part of this: apply `supabase/migrations` as in the main README (`npm run db:migrate`, run from a
workstation with `DATABASE_URL` set).

## Update

```bash
cd /opt/betterway-os && sudo git pull && ./deploy/aws/setup-ubuntu.sh --with-backup
```

The site stays up on the old container until the new image is built.

## Check and operate

```bash
curl -fsS "https://os.betterwaymortgages.ae/api/health?mode=live"
cd /opt/betterway-os/deploy/aws && sudo docker compose logs -f betterway-os
sudo docker compose ps
```

## Backups

The `backup` service (started by `--with-backup`, needs `DATABASE_URL`) writes a compressed `pg_dump` to
`deploy/aws/backups/` every 24 hours, keeps 14 days, and copies each dump to `s3://$BACKUP_S3_BUCKET/db/` when that
variable is set. Give the instance an IAM role that allows `s3:PutObject` on the bucket; no keys go in `.env`.
The app's own daily workbook backup (GitHub workflow `daily-backup.yml`) keeps running unchanged.

Restore a dump into an empty database:

```bash
gunzip -c backups/betterway-db-YYYY-MM-DD_HHMM.sql.gz | psql "$DATABASE_URL" -v ON_ERROR_STOP=1
```

## Scheduled jobs

The weekday rates sync runs from GitHub Actions against the live address. Set the repository variable `BW_OS_URL` to the
new address if it changed, and keep the `CRON_SECRET` repository secret equal to the one in `deploy/aws/.env`.

## Not covered

- Cloudflare in front of this server needs `BW_TRUST_PROXY` replaced by `BW_TRUST_CLOUDFLARE=true` and an origin lock; use
  the `infra/aws` kit for that.
- One server means one point of failure. For several containers behind a load balancer use the ECS stack in
  `infra/aws/betterway-os-ecs.yaml`.
