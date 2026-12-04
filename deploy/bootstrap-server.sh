#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 24.04 server (built for Oracle Cloud Arm VMs).
#   sudo ./bootstrap-server.sh [--dry-run]
# Run it as a user with sudo (Oracle's default `ubuntu`). It is safe to run twice.
#
# It installs Docker, creates the `deploy` user and /srv/jobmigo, adds a small swap file,
# turns on automatic security updates and fail2ban, and opens ports 80 and 443 in the
# server's own firewall (Oracle's Ubuntu image blocks them by default). It does NOT touch
# SSH settings or port 22, so it cannot lock you out. It never prints or stores secrets.
# You still open ports 80 and 443 in Oracle's console (Security List), see docs/ci-cd.md.
set -euo pipefail

dry=false
[ "${1:-}" = "--dry-run" ] && dry=true
[ "$(id -u)" -eq 0 ] || { echo "bootstrap: run with sudo" >&2; exit 1; }

log() { echo "bootstrap: $*"; }
run() { echo "+ $*"; if ! $dry; then "$@"; fi; }
sh_run() { echo "+ $1"; if ! $dry; then bash -c "$1"; fi; }

. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || { echo "bootstrap: this script is for Ubuntu (found ${ID:-unknown})" >&2; exit 1; }
arch="$(dpkg --print-architecture)"
log "Ubuntu ${VERSION_ID:-?} on $arch"

log "1/7 system packages"
run apt-get update -y
run env DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
run env DEBIAN_FRONTEND=noninteractive apt-get install -y \
  ca-certificates curl git gnupg unattended-upgrades fail2ban rclone age iptables-persistent

log "2/7 Docker"
if command -v docker >/dev/null 2>&1; then
  log "Docker is already installed"
else
  run install -m 0755 -d /etc/apt/keyrings
  run curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  run chmod a+r /etc/apt/keyrings/docker.asc
  sh_run "echo \"deb [arch=$arch signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable\" > /etc/apt/sources.list.d/docker.list"
  run apt-get update -y
  run env DEBIAN_FRONTEND=noninteractive apt-get install -y \
    docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
run systemctl enable --now docker

log "3/7 the deploy user and /srv/jobmigo"
if id deploy >/dev/null 2>&1; then
  log "user deploy exists"
else
  run adduser --disabled-password --gecos "" deploy
fi
run usermod -aG docker deploy
run install -d -o deploy -g deploy -m 755 /srv/jobmigo
run install -d -o deploy -g deploy -m 700 /home/deploy/.ssh

log "4/7 swap (2 GB), so a large build or a memory spike does not kill containers"
if swapon --show | grep -q .; then
  log "swap already on"
else
  run fallocate -l 2G /swapfile
  run chmod 600 /swapfile
  run mkswap /swapfile
  run swapon /swapfile
  sh_run "grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab"
fi

log "5/7 automatic security updates and fail2ban"
sh_run "echo 'APT::Periodic::Update-Package-Lists \"1\"; APT::Periodic::Unattended-Upgrade \"1\";' > /etc/apt/apt.conf.d/20auto-upgrades"
run systemctl enable --now fail2ban

log "6/7 server firewall: allow web traffic"
# Oracle's Ubuntu image ends the INPUT chain with a REJECT rule. Put 80 and 443 before it.
for port in 80 443; do
  if iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
    log "port $port already open"
  else
    sh_run "pos=\$(iptables -L INPUT --line-numbers -n | awk '/REJECT/ {print \$1; exit}'); iptables -I INPUT \"\${pos:-1}\" -p tcp --dport $port -j ACCEPT"
  fi
done
run netfilter-persistent save

log "7/7 the backup timer needs a repo checkout; the next steps in docs/ci-cd.md install it"
cat <<'NEXT'

Server is ready. Next, as the deploy user:
  1. Make an SSH key for this server to read the repo, add it as a read-only deploy key.
  2. git clone the repo into /srv/jobmigo and create deploy/.env.production.
  3. docker login ghcr.io with a read-only token so the server can pull images.
  4. Run ./deploy/deploy.sh once by hand.
NEXT
