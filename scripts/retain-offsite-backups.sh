#!/usr/bin/env bash
set -Eeuo pipefail

usage() {
  echo "Usage: PIL_BACKUP_RCLONE_DESTINATION=remote:path [RCLONE_CONFIG=...] bash scripts/retain-offsite-backups.sh [--apply]" >&2
  echo "Without --apply, the script only reports the retention plan." >&2
}

apply=0
if (($# > 1)); then usage; exit 2; fi
if (($# == 1)); then
  [[ "$1" == "--apply" ]] || { usage; exit 2; }
  apply=1
fi

destination="${PIL_BACKUP_RCLONE_DESTINATION:-}"
daily_days="${PIL_BACKUP_RETENTION_DAILY_DAYS:-30}"
monthly_months="${PIL_BACKUP_RETENTION_MONTHLY_MONTHS:-12}"

if [[ -z "$destination" || "$destination" != *:* || "${destination#*:}" == "" || "$destination" =~ [[:space:]] ]]; then
  echo "PIL_BACKUP_RCLONE_DESTINATION must be a configured rclone remote and non-empty path." >&2
  exit 2
fi
if ! [[ "$daily_days" =~ ^[0-9]+$ ]] || ((daily_days < 1)); then
  echo "PIL_BACKUP_RETENTION_DAILY_DAYS must be a positive integer." >&2
  exit 2
fi
if ! [[ "$monthly_months" =~ ^[0-9]+$ ]] || ((monthly_months < 1)); then
  echo "PIL_BACKUP_RETENTION_MONTHLY_MONTHS must be a positive integer." >&2
  exit 2
fi
command -v rclone >/dev/null 2>&1 || { echo "rclone is required." >&2; exit 2; }
command -v sha256sum >/dev/null 2>&1 || { echo "sha256sum is required." >&2; exit 2; }
command -v flock >/dev/null 2>&1 || { echo "flock is required." >&2; exit 2; }

lock_file="${PIL_BACKUP_RETENTION_LOCK_FILE:-/var/lock/pil-backup-retention.lock}"
mkdir -p "$(dirname "$lock_file")"
exec 9>"$lock_file"
flock -n 9 || { echo "Another PIL backup-retention run is active." >&2; exit 1; }

today="$(date -u +%Y-%m-%d)"
daily_cutoff="$(date -u -d "$today -$((daily_days - 1)) days" +%Y%m%d)"
monthly_cutoff="$(date -u -d "$(date -u +%Y-%m-01) -$((monthly_months - 1)) months" +%Y%m)"

listing="$(rclone lsf --dirs-only "$destination")"
declare -a backups=()
while IFS= read -r entry; do
  name="${entry%/}"
  [[ -z "$name" ]] && continue
  if [[ "$name" =~ ^[0-9]{8}T[0-9]{6}Z$ ]]; then
    backup_date="${name:0:8}"
    backup_epoch="$(date -u -d "${name:0:8} ${name:9:2}:${name:11:2}:${name:13:2}" +%s)"
    now_epoch="$(date -u +%s)"
    if ((backup_epoch > now_epoch + 300)); then
      echo "Future-dated backup found ($name); refusing to prune anything." >&2
      exit 1
    fi
    backups+=("$name")
  else
    echo "Ignoring non-timestamped remote directory: $name" >&2
  fi
done <<< "$listing"

if (("${#backups[@]}" == 0)); then
  echo "No timestamped backups found at $destination; refusing retention." >&2
  exit 1
fi

IFS=$'\n' backups=($(printf '%s\n' "${backups[@]}" | sort))
unset IFS

declare -A keep=()
declare -A newest_daily=()
declare -A newest_monthly=()
latest="${backups[-1]}"

for name in "${backups[@]}"; do
  date_key="${name:0:8}"
  month_key="${name:0:6}"
  if [[ "$date_key" > "$daily_cutoff" || "$date_key" == "$daily_cutoff" ]]; then
    newest_daily["$date_key"]="$name"
  elif [[ "$month_key" > "$monthly_cutoff" || "$month_key" == "$monthly_cutoff" ]]; then
    newest_monthly["$month_key"]="$name"
  fi
done

if ((${#newest_daily[@]} > 0)); then
  for day in "${!newest_daily[@]}"; do
    name="${newest_daily[$day]}"
    keep["$name"]=1
  done
fi
if ((${#newest_monthly[@]} > 0)); then
  for month in "${!newest_monthly[@]}"; do
    name="${newest_monthly[$month]}"
    keep["$name"]=1
  done
fi
keep["$latest"]=1

declare -a retained=()
declare -a prune=()
for name in "${backups[@]}"; do
  if [[ -n "${keep[$name]:-}" ]]; then
    retained+=("$name")
  else
    prune+=("$name")
  fi
done

tmp_dir="$(mktemp -d)"
cleanup() { rm -rf "$tmp_dir"; }
trap cleanup EXIT

echo "PIL off-site backup retention plan (UTC)"
echo "Policy: newest backup per day for $daily_days days; newest backup per month for the preceding months in a $monthly_months-month window."
echo "Destination: $destination"
echo "Retained recovery points: ${#retained[@]}"
for name in "${retained[@]}"; do echo "  KEEP  $name"; done
echo "Candidates for deletion: ${#prune[@]}"
for name in "${prune[@]}"; do echo "  DELETE $name"; done

# Verify every recovery point that will remain before deleting any remote data.
for name in "${retained[@]}"; do
  target="$tmp_dir/$name"
  mkdir -p "$target"
  rclone copy "${destination%/}/$name" "$target" \
    --include "pil-db.dump.age" \
    --include "pil-files.tar.gz.age" \
    --include "pil-s3-objects.tar.gz.age" \
    --include "SHA256SUMS.age"
  for artifact in pil-db.dump.age pil-files.tar.gz.age SHA256SUMS.age; do
    [[ -s "$target/$artifact" ]] || {
      echo "Retained backup $name is missing or has an empty artifact: $artifact; refusing all deletion." >&2
      exit 1
    }
  done
  if ! (cd "$target" && sha256sum --check --status SHA256SUMS.age); then
    echo "Retained backup $name failed checksum verification; refusing all deletion." >&2
    exit 1
  fi
  echo "  VERIFIED $name"
done

if ((apply == 0)); then
  echo "Dry run only. Re-run with --apply to delete the listed candidates."
  exit 0
fi

if (("${#prune[@]}" == 0)); then
  echo "No backups are eligible for deletion."
  exit 0
fi

for name in "${prune[@]}"; do
  echo "Deleting $name"
  rclone purge "${destination%/}/$name"
done

echo "PIL off-site backup retention completed. Deleted ${#prune[@]} backup directories."
