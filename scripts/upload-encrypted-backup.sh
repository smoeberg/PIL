#!/usr/bin/env bash
set -Eeuo pipefail

if (($# != 1)); then
  echo "Usage: PIL_BACKUP_RCLONE_DESTINATION=remote:path bash scripts/upload-encrypted-backup.sh <encrypted-backup-directory>" >&2
  exit 2
fi
backup_dir="$(cd "$1" && pwd)"
destination="${PIL_BACKUP_RCLONE_DESTINATION:-}"
if [[ -z "$destination" ]]; then
  echo "Set PIL_BACKUP_RCLONE_DESTINATION to a configured rclone destination (for example: s3remote:pil-backups)." >&2
  exit 2
fi
if ! command -v rclone >/dev/null 2>&1; then
  echo "rclone is required. Install rclone and configure its remote before uploading." >&2
  exit 2
fi

required_artifacts=(pil-db.dump.age pil-files.tar.gz.age SHA256SUMS.age)
include_args=(--include "pil-db.dump.age" --include "pil-files.tar.gz.age" --include "SHA256SUMS.age")
if [[ -e "$backup_dir/pil-s3-objects.tar.gz.age" ]]; then
  required_artifacts+=(pil-s3-objects.tar.gz.age)
  include_args+=(--include "pil-s3-objects.tar.gz.age")
fi
for name in "${required_artifacts[@]}"; do
  [[ -s "$backup_dir/$name" ]] || { echo "Missing or empty encrypted backup artifact: $backup_dir/$name" >&2; exit 1; }
done
(cd "$backup_dir" && sha256sum --check SHA256SUMS.age)

backup_name="$(basename "$backup_dir")"
target="${destination%/}/$backup_name"
rclone copy "$backup_dir" "$target" "${include_args[@]}" \
  --immutable \
  --retries 3 \
  --low-level-retries 10
rclone check "$backup_dir" "$target" --one-way --download
echo "Encrypted PIL backup uploaded and byte-verified: $target"
