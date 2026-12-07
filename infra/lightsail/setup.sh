#!/usr/bin/env bash
# One-time setup of a fresh AWS Lightsail (or EC2) Ubuntu 24.04 instance for Betterway OS.
# Run as the default user (ubuntu) with sudo rights:  bash setup.sh
# Guide: docs/LIGHTSAIL_DEPLOYMENT.md
set -euo pipefail

APP_DIR=/opt/betterway-os

echo "== Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "== 2 GB swap (keeps small instances from running out of memory)"
if ! sudo swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "== Automatic security updates"
sudo apt-get update -y
sudo apt-get install -y unattended-upgrades git
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

echo "== App folder"
sudo mkdir -p "$APP_DIR/infra/aws/certs"
sudo chown -R "$USER":"$USER" "$APP_DIR"
if [ ! -d "$APP_DIR/.git" ]; then
  echo "Copy the repository's infra/aws folder to $APP_DIR/infra/aws (the deploy workflow keeps it up to date)."
fi

cat <<'NEXT'

Done. Next steps (see docs/LIGHTSAIL_DEPLOYMENT.md):
  1. Put the Cloudflare Origin certificate in /opt/betterway-os/infra/aws/certs/origin.crt and origin.key
  2. Put the secrets in /opt/betterway-os/.env.production (chmod 600)
  3. In the Lightsail firewall, allow 443 (and 80) only from Cloudflare's IP ranges, and 22 only from your office IP
  4. Run the "Deploy to Lightsail" workflow in GitHub Actions
Log out and back in once so your user can run docker without sudo.
NEXT
