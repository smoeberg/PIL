#!/usr/bin/env bash
set -Eeuo pipefail

destination="${PIL_BACKUP_RCLONE_DESTINATION:-}"
max_age_seconds="${PIL_BACKUP_MAX_AGE_SECONDS:-129600}"
clock_skew_seconds="${PIL_BACKUP_CLOCK_SKEW_SECONDS:-300}"

if [[ -z "$destination" ]]; then
  echo "PIL_BACKUP_RCLONE_DESTINATION is required." >&2
  exit 2
fi
if ! [[ "$max_age_seconds" =~ ^[0-9]+$ ]] || ((max_age_seconds < 1)); then
  echo "PIL_BACKUP_MAX_AGE_SECONDS must be a positive integer." >&2
  exit 2
fi
if ! [[ "$clock_skew_seconds" =~ ^[0-9]+$ ]]; then
  echo "PIL_BACKUP_CLOCK_SKEW_SECONDS must be a non-negative integer." >&2
  exit 2
fi
command -v rclone >/dev/null 2>&1 || { echo "rclone is required." >&2; exit 2; }
command -v sha256sum >/dev/null 2>&1 || { echo "sha256sum is required." >&2; exit 2; }

tmp_dir="$(mktemp -d)"
cleanup() { rm -rf "$tmp_dir"; }
trap cleanup EXIT

listing="$(rclone lsf --dirs-only "$destination")"
latest=""
while IFS= read -r entry; do
  name="${entry%/}"
  if [[ "$name" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] && [[ "$name" > "$latest" ]]; then
    latest="$name"
  fi
done <<< "$listing"

if [[ -z "$latest" ]]; then
  echo "No timestamped PIL backup directory found at the configured destination." >&2
  exit 1
fi

backup_epoch="$(date -u -d "${latest:0:8} ${latest:9:2}:${latest:11:2}:${latest:13:2}" +%s)"
now_epoch="$(date -u +%s)"
age_seconds=$((now_epoch - backup_epoch))
if ((age_seconds < -clock_skew_seconds)); then
  echo "Latest PIL backup timestamp is unexpectedly in the future: $latest" >&2
  exit 1
fi
if ((age_seconds > max_age_seconds)); then
  echo "Latest PIL backup is stale: $latest (age ${age_seconds}s; maximum ${max_age_seconds}s)." >&2
  exit 1
fi

remote_backup="${destination%/}/$latest"
rclone copy "$remote_backup" "$tmp_dir" \
  --include "pil-db.dump.age" \
  --include "pil-files.tar.gz.age" \
  --include "pil-s3-objects.tar.gz.age" \
  --include "SHA256SUMS.age"

for name in pil-db.dump.age pil-files.tar.gz.age SHA256SUMS.age; do
  [[ -s "$tmp_dir/$name" ]] || { echo "Remote backup is missing or has an empty artifact: $name" >&2; exit 1; }
done
# The S3 archive is optional for local-storage installations. If it is listed
# in SHA256SUMS.age, the checksum verification below requires it to be present.
if ! (cd "$tmp_dir" && sha256sum --check --status SHA256SUMS.age); then
  echo "Latest remote PIL backup failed its encrypted-artifact checksum verification: $latest" >&2
  exit 1
fi

echo "PIL off-site backup healthy: latest=$latest age_seconds=$age_seconds"
