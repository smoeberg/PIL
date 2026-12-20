#!/usr/bin/env bash
set -Eeuo pipefail

if (($# != 1)); then
  echo "Usage: PIL_RESTORE_CONFIRM=RESTORE-PIL PIL_BACKUP_AGE_IDENTITY_FILE=/secure/path/identity.txt bash scripts/restore-encrypted-compose.sh <encrypted-backup-directory>" >&2
  exit 2
fi
if [[ "${PIL_RESTORE_CONFIRM:-}" != "RESTORE-PIL" ]]; then
  echo "Refusing destructive restore. Set PIL_RESTORE_CONFIRM=RESTORE-PIL only after verifying the destination." >&2
  exit 2
fi
identity="${PIL_BACKUP_AGE_IDENTITY_FILE:-}"
if [[ -z "$identity" || ! -f "$identity" || ! -r "$identity" ]]; then
  echo "Set PIL_BACKUP_AGE_IDENTITY_FILE to a readable age identity file stored separately from the backup." >&2
  exit 2
fi
if ! command -v age >/dev/null 2>&1; then
  echo "age is required. Install the age package on this Ubuntu host first." >&2
  exit 2
fi

encrypted_dir="$(cd "$1" && pwd)"
for file in "$encrypted_dir/pil-db.dump.age" "$encrypted_dir/pil-files.tar.gz.age" "$encrypted_dir/SHA256SUMS.age"; do
  [[ -s "$file" ]] || { echo "Missing or empty encrypted backup artifact: $file" >&2; exit 1; }
done
(cd "$encrypted_dir" && sha256sum --check SHA256SUMS.age)
if [[ -e "$encrypted_dir/pil-s3-objects.tar.gz.age" ]] &&
  ! grep -Eq '^[0-9a-f]{64}  pil-s3-objects\\.tar\\.gz\\.age 077
temporary_dir="$(mktemp -d "${TMPDIR:-/tmp}/pil-restore.XXXXXXXX")"
chmod 700 "$temporary_dir"
cleanup() { rm -rf "$temporary_dir"; }
trap cleanup EXIT

age -d -i "$identity" -o "$temporary_dir/pil-db.dump" "$encrypted_dir/pil-db.dump.age"
age -d -i "$identity" -o "$temporary_dir/pil-files.tar.gz" "$encrypted_dir/pil-files.tar.gz.age"
restored_payloads=(pil-db.dump pil-files.tar.gz)
if [[ -s "$encrypted_dir/pil-s3-objects.tar.gz.age" ]]; then
  age -d -i "$identity" -o "$temporary_dir/pil-s3-objects.tar.gz" "$encrypted_dir/pil-s3-objects.tar.gz.age"
  restored_payloads+=(pil-s3-objects.tar.gz)
fi
(
  cd "$temporary_dir"
  sha256sum "${restored_payloads[@]}" > SHA256SUMS
)
chmod 600 "$temporary_dir"/*

# The existing restore script performs archive validation, requires a running
# destination PostgreSQL service, and replaces the destination database/files.
PIL_RESTORE_CONFIRM=RESTORE-PIL bash scripts/restore-compose.sh "$temporary_dir"
 "$encrypted_dir/SHA256SUMS.age"; then
  echo "Encrypted S3 object archive is not covered by SHA256SUMS.age." >&2
  exit 1
fi

umask 077
temporary_dir="$(mktemp -d "${TMPDIR:-/tmp}/pil-restore.XXXXXXXX")"
chmod 700 "$temporary_dir"
cleanup() { rm -rf "$temporary_dir"; }
trap cleanup EXIT

age -d -i "$identity" -o "$temporary_dir/pil-db.dump" "$encrypted_dir/pil-db.dump.age"
age -d -i "$identity" -o "$temporary_dir/pil-files.tar.gz" "$encrypted_dir/pil-files.tar.gz.age"
restored_payloads=(pil-db.dump pil-files.tar.gz)
if [[ -s "$encrypted_dir/pil-s3-objects.tar.gz.age" ]]; then
  age -d -i "$identity" -o "$temporary_dir/pil-s3-objects.tar.gz" "$encrypted_dir/pil-s3-objects.tar.gz.age"
  restored_payloads+=(pil-s3-objects.tar.gz)
fi
(
  cd "$temporary_dir"
  sha256sum "${restored_payloads[@]}" > SHA256SUMS
)
chmod 600 "$temporary_dir"/*

# The existing restore script performs archive validation, requires a running
# destination PostgreSQL service, and replaces the destination database/files.
PIL_RESTORE_CONFIRM=RESTORE-PIL bash scripts/restore-compose.sh "$temporary_dir"
