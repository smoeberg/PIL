#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/remote/pil-backups"

cat > "$tmp/bin/rclone" <<'MOCK'
#!/usr/bin/env bash
set -Eeuo pipefail
command="$1"
shift
case "$command" in
  lsf)
    root="${PIL_RETENTION_TEST_REMOTE_ROOT}/${PIL_BACKUP_RCLONE_DESTINATION#*:}"
    find "$root" -mindepth 1 -maxdepth 1 -type d -printf '%f/\n' | sort
    ;;
  copy)
    source="$1"
    target="$2"
    shift 2
    root="${PIL_RETENTION_TEST_REMOTE_ROOT}/${source#*:}"
    mkdir -p "$target"
    includes=()
    while (($#)); do
      if [[ "$1" == "--include" ]]; then
        includes+=("$2")
        shift 2
      else
        shift
      fi
    done
    for artifact in "${includes[@]}"; do
      [[ ! -f "$root/$artifact" ]] || cp "$root/$artifact" "$target/"
    done
    ;;
  purge)
    target="$1"
    root="${PIL_RETENTION_TEST_REMOTE_ROOT}/${target#*:}"
    printf '%s\n' "$target" >> "$PIL_RETENTION_TEST_PURGES"
    rm -rf "$root"
    ;;
  *)
    echo "Unexpected mocked rclone command: $command" >&2
    exit 2
    ;;
esac
MOCK
chmod +x "$tmp/bin/rclone"

make_backup() {
  local name="$1"
  local include_s3="${2:-false}"
  local dir="$tmp/remote/pil-backups/$name"
  mkdir -p "$dir"
  printf 'synthetic database %s' "$name" > "$dir/pil-db.dump.age"
  printf 'synthetic files %s' "$name" > "$dir/pil-files.tar.gz.age"
  if [[ "$include_s3" == "true" ]]; then
    printf 'synthetic S3 objects %s' "$name" > "$dir/pil-s3-objects.tar.gz.age"
    (cd "$dir" && sha256sum pil-db.dump.age pil-files.tar.gz.age pil-s3-objects.tar.gz.age > SHA256SUMS.age)
  else
    (cd "$dir" && sha256sum pil-db.dump.age pil-files.tar.gz.age > SHA256SUMS.age)
  fi
}

today="$(date -u +%Y%m%d)"
today_name="${today}T000000Z"
two_days_ago="$(date -u -d '2 days ago' +%Y%m%d)T020000Z"
forty_days_ago="$(date -u -d '40 days ago' +%Y%m%d)T020000Z"
sixty_days_ago="$(date -u -d '60 days ago' +%Y%m%d)T020000Z"
old_month="$(date -u -d "$(date -u +%Y-%m-01) -13 months" +%Y%m)15T020000Z"
make_backup "$today_name" true
make_backup "$two_days_ago"
make_backup "$forty_days_ago"
make_backup "$sixty_days_ago"
make_backup "$old_month"

export PATH="$tmp/bin:$PATH"
export PIL_RETENTION_TEST_REMOTE_ROOT="$tmp/remote"
export PIL_BACKUP_RCLONE_DESTINATION="testremote:pil-backups"
export PIL_BACKUP_RETENTION_LOCK_FILE="$tmp/retention.lock"
export PIL_RETENTION_TEST_PURGES="$tmp/purges"
: > "$PIL_RETENTION_TEST_PURGES"

# Dry-run must verify retained points and must never delete anything.
bash "$repo_root/scripts/retain-offsite-backups.sh" > "$tmp/dry-run.log"
[[ ! -s "$PIL_RETENTION_TEST_PURGES" ]]
grep -Fq "KEEP  $today_name" "$tmp/dry-run.log"
grep -Fq "KEEP  $forty_days_ago" "$tmp/dry-run.log"
grep -Fq "DELETE $old_month" "$tmp/dry-run.log"

# Apply may delete only points outside both retention tiers.
bash "$repo_root/scripts/retain-offsite-backups.sh" --apply > "$tmp/apply.log"
grep -Fq "testremote:pil-backups/$old_month" "$PIL_RETENTION_TEST_PURGES"
[[ -d "$tmp/remote/pil-backups/$today_name" ]]
[[ -d "$tmp/remote/pil-backups/$forty_days_ago" ]]
[[ ! -d "$tmp/remote/pil-backups/$old_month" ]]

# A damaged retained point must abort the complete operation before any purge.
corrupt_old_month="$(date -u -d "$(date -u +%Y-%m-01) -14 months" +%Y%m)15T020000Z"
make_backup "$corrupt_old_month"
printf 'tampered' >> "$tmp/remote/pil-backups/$today_name/pil-db.dump.age"
: > "$PIL_RETENTION_TEST_PURGES"
if bash "$repo_root/scripts/retain-offsite-backups.sh" --apply > "$tmp/corrupt.log" 2>&1; then
  echo "Expected corrupt retained backup to stop retention." >&2
  exit 1
fi
[[ ! -s "$PIL_RETENTION_TEST_PURGES" ]]
grep -Fq "refusing all deletion" "$tmp/corrupt.log"

echo "Off-site backup retention tests passed."
