#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "\${BASH_SOURCE[0]}")/.." && pwd)"
backup_root="\${PIL_BACKUP_LOCAL_ROOT:-/var/backups/pil}"
destination="\${PIL_BACKUP_RCLONE_DESTINATION:-}"
recipients="\${PIL_BACKUP_AGE_RECIPIENTS:-}"

if [[ -z "$recipients" ]]; then
  echo "PIL_BACKUP_AGE_RECIPIENTS is required." >&2
  exit 2
fi
if [[ -z "$destination" ]]; then
  echo "PIL_BACKUP_RCLONE_DESTINATION is required." >&2
  exit 2
fi
command -v age >/dev/null 2>&1 || { echo "age is required." >&2; exit 2; }
command -v rclone >/dev/null 2>&1 || { echo "rclone is required." >&2; exit 2; }

umask 077
mkdir -p "$backup_root"
chmod 700 "$backup_root"
log_file="$(mktemp)"
cleanup() { rm -f "$log_file"; }
trap cleanup EXIT

if ! (
  cd "$repo_root"
  bash scripts/backup-encrypted-compose.sh "$backup_root"
) 2>&1 | tee "$log_file"; then
  echo "Encrypted local backup failed; off-site upload was not attempted." >&2
  exit 1
fi

backup_dir="$(sed -n 's/^Encrypted PIL backup completed: //p' "$log_file" | tail -n 1)"
if [[ -z "$backup_dir" || ! -d "$backup_dir" ]]; then
  echo "Could not identify the encrypted backup directory." >&2
  exit 1
fi

cd "$repo_root"
PIL_BACKUP_RCLONE_DESTINATION="$destination" \
  bash scripts/upload-encrypted-backup.sh "$backup_dir"
