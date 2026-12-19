#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'sudo rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/units" "$tmp/state" "$tmp/etc/pil"
cat > "$tmp/bin/systemctl" <<'STUB'
#!/usr/bin/env bash
set -Eeuo pipefail
printf '%s\n' "$*" >> "$PIL_SYSTEMCTL_LOG"
STUB
chmod +x "$tmp/bin/systemctl"
printf 'PIL_BACKUP_ALERT_WEBHOOK_URL=https://hooks.example.invalid/test\n' > "$tmp/etc/pil/backup.env"
chmod 600 "$tmp/etc/pil/backup.env"
sudo chown -R root:root "$tmp/etc"

export PIL_SYSTEMD_UNIT_DIR="$tmp/units"
export PIL_SYSTEMCTL_BIN="$tmp/bin/systemctl"
export PIL_OPERATIONS_STATE_DIR="$tmp/state"
export PIL_BACKUP_ENV_FILE="$tmp/etc/pil/backup.env"
export PIL_SYSTEMCTL_LOG="$tmp/systemctl.log"

sudo --preserve-env=PIL_SYSTEMD_UNIT_DIR,PIL_SYSTEMCTL_BIN,PIL_OPERATIONS_STATE_DIR,PIL_BACKUP_ENV_FILE,PIL_SYSTEMCTL_LOG \
  bash "$repo_root/scripts/install-pil-operations-health-timer.sh"

grep -Fq "ExecStart=/usr/bin/python3 $repo_root/scripts/check-pil-operations.py" "$tmp/units/pil-operations-health.service"
grep -Fq "EnvironmentFile=$tmp/etc/pil/backup.env" "$tmp/units/pil-operations-health.service"
grep -Fq "PIL_OPERATIONS_MONITOR_STATE=$tmp/state/operations-monitor.json" "$tmp/units/pil-operations-health.service"
grep -Fq 'OnUnitActiveSec=5min' "$tmp/units/pil-operations-health.timer"
grep -Fq 'OnBootSec=2min' "$tmp/units/pil-operations-health.timer"
grep -Fq 'daemon-reload' "$tmp/systemctl.log"
grep -Fq 'enable --now pil-operations-health.timer' "$tmp/systemctl.log"
[[ "$(stat -c '%a' "$tmp/state")" == 700 ]]
[[ "$(stat -c '%u:%a' "$tmp/etc/pil/backup.env")" == "0:600" ]]

echo "PIL operations health timer installer tests passed."
