#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this installer with sudo from the PIL repository root." >&2
  exit 2
fi

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
env_file="${PIL_BACKUP_ENV_FILE:-/etc/pil/backup.env}"
rclone_config="${PIL_RCLONE_CONFIG:-/etc/rclone/rclone.conf}"
unit_dir="${PIL_SYSTEMD_UNIT_DIR:-/etc/systemd/system}"
systemctl_bin="${PIL_SYSTEMCTL_BIN:-/usr/bin/systemctl}"

[[ -s "$repo_root/scripts/check-offsite-backup.sh" ]] || { echo "Run from a complete PIL checkout." >&2; exit 1; }
[[ -s "$repo_root/scripts/send-backup-failure-alert.py" ]] || { echo "Missing backup alert sender." >&2; exit 1; }
[[ -s "$env_file" ]] || { echo "Create $env_file with PIL_BACKUP_RCLONE_DESTINATION first." >&2; exit 1; }
[[ -s "$rclone_config" ]] || { echo "Configure the rclone remote in $rclone_config first." >&2; exit 1; }
# Both files are consumed by root systemd services; reject symlinks and
# untrusted parent directories, then normalize owner and mode.
# shellcheck source=scripts/lib/secure-root-file.sh
source "$repo_root/scripts/lib/secure-root-file.sh"
pil_secure_root_file "$env_file"
pil_secure_root_file "$rclone_config"
grep -Eq '^PIL_BACKUP_RCLONE_DESTINATION=.+$' "$env_file" || { echo "Missing rclone destination in $env_file." >&2; exit 1; }

install -d -m 755 "$unit_dir"
cat > "$unit_dir/pil-backup-alert@.service" <<UNIT
[Unit]
Description=Send a PIL backup failure alert for %i

[Service]
Type=oneshot
User=root
EnvironmentFile=-$env_file
UMask=0077
ExecStart=/usr/bin/python3 $repo_root/scripts/send-backup-failure-alert.py %i
UNIT

cat > "$unit_dir/pil-backup-health.service" <<UNIT
[Unit]
Description=Verify freshness and integrity of the latest PIL off-site backup
Wants=network-online.target
After=network-online.target
OnFailure=pil-backup-alert@%n.service

[Service]
Type=oneshot
User=root
EnvironmentFile=$env_file
Environment=RCLONE_CONFIG=$rclone_config
UMask=0077
ExecStart=/usr/bin/bash $repo_root/scripts/check-offsite-backup.sh
UNIT

cat > "$unit_dir/pil-backup-health.timer" <<'UNIT'
[Unit]
Description=Check PIL off-site backup health every six hours

[Timer]
OnCalendar=*-*-* 00,06,12,18:15:00
RandomizedDelaySec=5m
Persistent=true
Unit=pil-backup-health.service

[Install]
WantedBy=timers.target
UNIT

"$systemctl_bin" daemon-reload
"$systemctl_bin" enable --now pil-backup-health.timer

echo "Enabled PIL off-site backup health checks every six hours."
echo "Inspect the latest result with: systemctl status pil-backup-health.service"
echo "Read check output with: journalctl -u pil-backup-health.service"
echo "Configure PIL_BACKUP_ALERT_WEBHOOK_URL in $env_file to receive HTTPS failure alerts."
