#!/usr/bin/env bash
# Turnkey Ubuntu 22.04/24.04 setup for Betterway OS on AWS EC2 or Lightsail. Safe to re-run: it also deploys updates.
#   git clone <this repository> /opt/betterway-os && cd /opt/betterway-os
#   ./deploy/aws/setup-ubuntu.sh [--with-backup]
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROFILE=()
[ "${1:-}" = "--with-backup" ] && PROFILE=(--profile backup)

echo "==> Docker, firewall, updates"
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl ufw unattended-upgrades openssl
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sudo sh
sudo apt-get install -y docker-compose-plugin >/dev/null 2>&1 || true

echo "==> 2 GB swap (the Next.js build needs it on 2 GB servers)"
if [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> Firewall: SSH, HTTP, HTTPS only"
sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp
sudo ufw --force enable

if [ ! -f "$DIR/.env" ]; then
  cp "$DIR/.env.aws.example" "$DIR/.env"
  chmod 600 "$DIR/.env"
  for k in BW_SESSION_SECRET BW_INTAKE_HMAC_SECRET BW_CMS_REVALIDATE_SECRET BW_CLIENT_PORTAL_SECRET BW_PARTNER_PORTAL_SECRET CRON_SECRET; do
    sed -i "s|^$k=CHANGE_ME|$k=$(openssl rand -hex 32)|" "$DIR/.env"
  done
  echo "Created $DIR/.env with fresh random secrets. Fill in DOMAIN, ACME_EMAIL and the Supabase keys, then re-run this script."
  echo "Moving from another host? Paste its BW_SESSION_SECRET and BW_INTAKE_HMAC_SECRET over the new ones."
  exit 0
fi
if grep -q "=CHANGE_ME" "$DIR/.env"; then
  echo "ERROR: replace every CHANGE_ME value in $DIR/.env first."; exit 1
fi

echo "==> Build and start"
cd "$DIR"
sudo docker compose --env-file .env "${PROFILE[@]}" up -d --build

echo "==> Waiting for health"
for _ in $(seq 1 45); do
  if sudo docker compose exec -T betterway-os wget -qO- "http://127.0.0.1:3001/api/health?mode=live" >/dev/null 2>&1; then
    DOMAIN="$(grep '^DOMAIN=' .env | cut -d= -f2)"
    echo "Betterway OS is healthy. Open https://$DOMAIN (the first HTTPS certificate takes up to a minute)."
    exit 0
  fi
  sleep 4
done
echo "Health check did not pass in 3 minutes. See: sudo docker compose -f $DIR/docker-compose.yml logs betterway-os"
exit 1
