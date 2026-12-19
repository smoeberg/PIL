#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'sudo rm -rf "$tmp"' EXIT
mkdir -p "$tmp/etc/pil" "$tmp/etc/rclone" "$tmp/units" "$tmp/bin"
printf 'PIL_BACKUP_RCLONE_DESTINATION=testremote:pil-backups\n' > "$tmp/etc/pil/backup.env"
printf '[test]\ntype = local\n' > "$tmp/etc/rclone/rclone.conf"
sudo chown -R root:root "$tmp/etc"

cat > "$tmp/bin/systemctl" <<'MOCK'
#!/usr/bin/env bash
set -Eeuo pipefail
printf '%s\n' "$*" >> "$PIL_SYSTEMCTL_LOG"
MOCK
chmod +x "$tmp/bin/systemctl"

export PIL_SYSTEMD_UNIT_DIR="$tmp/units"
export PIL_SYSTEMCTL_BIN="$tmp/bin/systemctl"
export PIL_BACKUP_ENV_FILE="$tmp/etc/pil/backup.env"
export PIL_RCLONE_CONFIG="$tmp/etc/rclone/rclone.conf"
export PIL_SYSTEMCTL_LOG="$tmp/systemctl.log"

sudo --preserve-env=PIL_SYSTEMD_UNIT_DIR,PIL_SYSTEMCTL_BIN,PIL_BACKUP_ENV_FILE,PIL_RCLONE_CONFIG,PIL_SYSTEMCTL_LOG \
  bash "$repo_root/scripts/install-offsite-backup-retention-timer.sh"

grep -Fq "ExecStart=/usr/bin/bash $repo_root/scripts/retain-offsite-backups.sh --apply" "$tmp/units/pil-backup-retention.service"
grep -Fq "EnvironmentFile=$tmp/etc/pil/backup.env" "$tmp/units/pil-backup-retention.service"
grep -Fq "Environment=RCLONE_CONFIG=$tmp/etc/rclone/rclone.conf" "$tmp/units/pil-backup-retention.service"
grep -Fq 'OnFailure=pil-backup-alert@%n.service' "$tmp/units/pil-backup-retention.service"
grep -Fq 'ExecStart=/usr/bin/python3 ' "$tmp/units/pil-backup-alert@.service"
grep -Fq "OnCalendar=*-*-* 03:15:00" "$tmp/units/pil-backup-retention.timer"
grep -Fq "RandomizedDelaySec=15m" "$tmp/units/pil-backup-retention.timer"
grep -Fq "daemon-reload" "$tmp/systemctl.log"
grep -Fq "enable --now pil-backup-retention.timer" "$tmp/systemctl.log"
[[ "$(stat -c '%u:%a' "$tmp/etc/pil/backup.env")" == "0:600" ]]
[[ "$(stat -c '%u:%a' "$tmp/etc/rclone/rclone.conf")" == "0:600" ]]

echo "Off-site backup retention timer installer tests passed."
