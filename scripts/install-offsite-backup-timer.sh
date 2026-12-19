#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this installer with sudo from the PIL repository root." >&2
  exit 2
fi
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/secure-root-file.sh
source "$repo_root/scripts/lib/secure-root-file.sh"
env_file="/etc/pil/backup.env"
rclone_config="${PIL_RCLONE_CONFIG:-/etc/rclone/rclone.conf}"

[[ -f "$repo_root/scripts/backup-offsite-compose.sh" ]] || { echo "Run from a complete PIL checkout." >&2; exit 1; }
[[ -f "$repo_root/scripts/send-backup-failure-alert.py" ]] || { echo "Missing backup alert sender." >&2; exit 1; }
command -v age >/dev/null 2>&1 || { echo "Install age first." >&2; exit 1; }
command -v rclone >/dev/null 2>&1 || { echo "Install rclone first." >&2; exit 1; }
[[ -s "$env_file" ]] || { echo "Create $env_file with PIL_BACKUP_AGE_RECIPIENTS and PIL_BACKUP_RCLONE_DESTINATION first." >&2; exit 1; }
[[ -s "$rclone_config" ]] || { echo "Configure the rclone remote in $rclone_config first." >&2; exit 1; }

grep -Eq '^PIL_BACKUP_AGE_RECIPIENTS=.*age1' "$env_file" || { echo "Missing age recipient in $env_file." >&2; exit 1; }
grep -Eq '^PIL_BACKUP_RCLONE_DESTINATION=.+$' "$env_file" || { echo "Missing rclone destination in $env_file." >&2; exit 1; }

install -d -o root -g root -m 700 /etc/pil
pil_secure_root_file "$env_file"
pil_secure_root_file "$rclone_config"

cat > /etc/systemd/system/pil-backup-alert@.service <<UNIT
[Unit]
Description=Send a PIL backup failure alert for %i

[Service]
Type=oneshot
User=root
EnvironmentFile=-$env_file
UMask=0077
ExecStart=/usr/bin/python3 $repo_root/scripts/send-backup-failure-alert.py %i
UNIT

cat > /etc/systemd/system/pil-backup.service <<UNIT
[Unit]
Description=PIL encrypted off-site backup
Wants=network-online.target
After=network-online.target docker.service
Requires=docker.service
OnFailure=pil-backup-alert@%n.service

[Service]
Type=oneshot
User=root
WorkingDirectory=$repo_root
EnvironmentFile=$env_file
Environment=RCLONE_CONFIG=$rclone_config
UMask=0077
ExecStart=/usr/bin/bash $repo_root/scripts/backup-offsite-compose.sh
UNIT

cat > /etc/systemd/system/pil-backup.timer <<'UNIT'
[Unit]
Description=Daily PIL encrypted off-site backup

[Timer]
OnCalendar=*-*-* 02:15:00
RandomizedDelaySec=15m
Persistent=true
Unit=pil-backup.service

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now pil-backup.timer
echo "Enabled daily PIL encrypted off-site backup timer (02:15 server local time)."
echo "Check status with: systemctl list-timers pil-backup.timer"
echo "Inspect a run with: journalctl -u pil-backup.service"
echo "Configure PIL_BACKUP_ALERT_WEBHOOK_URL in $env_file to receive HTTPS failure alerts."
