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
    destination="${@: -1}"
    root="${PIL_BACKUP_TEST_REMOTE_ROOT}/${destination#*:}"
    find "$root" -mindepth 1 -maxdepth 1 -type d -printf '%f/\\n' | sort
    ;;
  copy)
    source="$1"
    target="$2"
    root="${PIL_BACKUP_TEST_REMOTE_ROOT}/${source#*:}"
    mkdir -p "$target"
    cp "$root"/pil-db.dump.age "$root"/pil-files.tar.gz.age "$root"/SHA256SUMS.age "$target"/
    if [[ -f "$root/pil-s3-objects.tar.gz.age" ]]; then
      cp "$root/pil-s3-objects.tar.gz.age" "$target"/
    fi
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
  printf 'synthetic database' > "$dir/pil-db.dump.age"
  printf 'synthetic files' > "$dir/pil-files.tar.gz.age"
  if [[ "$include_s3" == "true" ]]; then
    printf 'synthetic S3 objects' > "$dir/pil-s3-objects.tar.gz.age"
    (cd "$dir" && sha256sum pil-db.dump.age pil-files.tar.gz.age pil-s3-objects.tar.gz.age > SHA256SUMS.age)
  else
    (cd "$dir" && sha256sum pil-db.dump.age pil-files.tar.gz.age > SHA256SUMS.age)
  fi
}

fresh="$(date -u +%Y%m%dT%H%M%SZ)"
make_backup "$fresh" true

export PATH="$tmp/bin:$PATH"
export PIL_BACKUP_TEST_REMOTE_ROOT="$tmp/remote"
export PIL_BACKUP_RCLONE_DESTINATION="testremote:pil-backups"
export PIL_BACKUP_MAX_AGE_SECONDS=3600

# A complete S3-backed backup must pass, including its encrypted object archive.
bash "$repo_root/scripts/check-offsite-backup.sh"

# If the S3 archive is missing remotely, the manifest must make health-check fail.
rm "$tmp/remote/pil-backups/$fresh/pil-s3-objects.tar.gz.age"
if bash "$repo_root/scripts/check-offsite-backup.sh"; then
  echo "Expected missing S3 object archive to fail checksum verification." >&2
  exit 1
fi

stale="$(date -u -d '2 days ago' +%Y%m%dT%H%M%SZ)"
make_backup "$stale"
rm -rf "$tmp/remote/pil-backups/$fresh"
if bash "$repo_root/scripts/check-offsite-backup.sh"; then
  echo "Expected stale backup check to fail." >&2
  exit 1
fi

echo "Off-site backup health-check tests passed."
