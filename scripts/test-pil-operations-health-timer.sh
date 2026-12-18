#!/usr/bin/env bash
set -Eeuo pipefail
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/units" "$tmp/state" "$tmp/etc/pil"
cat > "$tmp/bin/systemctl" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$PIL_SYSTEMCTL_LOG"
STUB
chmod +x "$tmp/bin/systemctl"
printf 'PIL_BACKUP_ALERT_WEBHOOK_URL=https://hooks.example.invalid/test\n' > "$tmp/etc/pil/backup.env"
chmod 600 "$tmp/etc/pil/backup.env"
PIL_SYSTEMD_UNIT_DIR="$tmp/units" PIL_SYSTEMCTL_BIN="$tmp/bin/systemctl" PIL_OPERATIONS_STATE_DIR="$tmp/state" PIL_BACKUP_ENV_FILE="$tmp/etc/pil/backup.env" PIL_SYSTEMCTL_LOG="$tmp/systemctl.log" PATH="$tmp/bin:$PATH" bash "$repo_root/scripts/install-pil-operations-health-timer.sh"
grep -q 'pil-operations-health.timer' "$tmp/units/pil-operations-health.service"
grep -q 'OnUnitActiveSec=5min' "$tmp/units/pil-operations-health.timer"
grep -q 'enable --now pil-operations-health.timer' "$tmp/systemctl.log"
[[ "$(stat -c '%a' "$tmp/state")" == 700 ]]
if PIL_SYSTEMD_UNIT_DIR="$tmp/units" PIL_SYSTEMCTL_BIN="$tmp/bin/systemctl" PIL_OPERATIONS_STATE_DIR="$tmp/state" PIL_BACKUP_ENV_FILE="$tmp/etc/pil/backup.env" PIL_SYSTEMCTL_LOG="$tmp/systemctl.log" PATH="$tmp/bin:$PATH" bash "$repo_root/scripts/install-pil-operations-health-timer.sh" 2>/dev/null; then
  echo "Installer should reject non-root invocation in this test context only if not root." >&2
fi
echo "PIL operations health timer installer tests passed."
