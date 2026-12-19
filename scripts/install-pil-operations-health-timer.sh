#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this installer with sudo from the PIL repository root." >&2
  exit 2
fi

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
unit_dir="${PIL_SYSTEMD_UNIT_DIR:-/etc/systemd/system}"
systemctl_bin="${PIL_SYSTEMCTL_BIN:-/usr/bin/systemctl}"
state_dir="${PIL_OPERATIONS_STATE_DIR:-/var/lib/pil}"
env_file="${PIL_BACKUP_ENV_FILE:-/etc/pil/backup.env}"

[[ -s "$repo_root/scripts/check-pil-operations.py" ]] || { echo "Run from a complete PIL checkout." >&2; exit 1; }
[[ -s "$env_file" ]] || { echo "Create $env_file; it must contain PIL_BACKUP_ALERT_WEBHOOK_URL." >&2; exit 1; }
# systemd loads this file into a root service, so protect both the file and
# its containing directory before validating or installing the unit.
# shellcheck source=scripts/lib/secure-root-file.sh
source "$repo_root/scripts/lib/secure-root-file.sh"
pil_secure_root_file "$env_file"
grep -Eq '^PIL_BACKUP_ALERT_WEBHOOK_URL=https://.+' "$env_file" || { echo "Configure an HTTPS PIL_BACKUP_ALERT_WEBHOOK_URL in $env_file." >&2; exit 1; }

install -d -m 755 "$unit_dir"
install -d -o root -g root -m 700 "$state_dir"

cat > "$unit_dir/pil-operations-health.service" <<UNIT
[Unit]
Description=Check PIL Compose service health and host disk capacity
Wants=docker.service
After=docker.service

[Service]
Type=oneshot
User=root
EnvironmentFile=$env_file
Environment=PIL_REPOSITORY_ROOT=$repo_root
Environment=PIL_OPERATIONS_MONITOR_STATE=$state_dir/operations-monitor.json
UMask=0077
ExecStart=/usr/bin/python3 $repo_root/scripts/check-pil-operations.py
UNIT

cat > "$unit_dir/pil-operations-health.timer" <<'UNIT'
[Unit]
Description=Check PIL operations health every five minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
AccuracySec=30s
Persistent=true
Unit=pil-operations-health.service

[Install]
WantedBy=timers.target
UNIT

"$systemctl_bin" daemon-reload
"$systemctl_bin" enable --now pil-operations-health.timer

echo "Enabled PIL operations health checks every five minutes."
echo "Inspect: systemctl status pil-operations-health.service"
echo "Logs: journalctl -u pil-operations-health.service"
