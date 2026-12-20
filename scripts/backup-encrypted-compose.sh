#!/usr/bin/env bash
set -Eeuo pipefail

# Creates the existing consistent Compose backup, encrypts its payload with
# age recipients, and removes the plaintext payload after successful encryption.
BACKUP_ROOT="${1:-./backups}"
RECIPIENTS_TEXT="${PIL_BACKUP_AGE_RECIPIENTS:-}"
read -r -a recipients <<< "$RECIPIENTS_TEXT"
if (("${#recipients[@]}" == 0)); then
  echo "Set PIL_BACKUP_AGE_RECIPIENTS to one or more age recipients (age1...)." >&2
  exit 2
fi
if ! command -v age >/dev/null 2>&1; then
  echo "age is required. Install the age package on this Ubuntu host first." >&2
  exit 2
fi

umask 077
mkdir -p "$BACKUP_ROOT"
chmod 700 "$BACKUP_ROOT"
log_file="$(mktemp)"
cleanup() { rm -f "$log_file"; }
trap cleanup EXIT

if ! bash scripts/backup-compose.sh "$BACKUP_ROOT" >"$log_file" 2>&1; then
  cat "$log_file" >&2
  echo "Plaintext backup creation failed; no encrypted backup was produced." >&2
  exit 1
fi
cat "$log_file"
backup_dir="$(sed -n 's/^PIL backup completed: //p' "$log_file" | tail -n 1)"
if [[ -z "$backup_dir" || ! -d "$backup_dir" ]]; then
  echo "Could not identify the backup directory created by backup-compose.sh." >&2
  exit 1
fi

payloads=(pil-db.dump pil-files.tar.gz)
if [[ -s "$backup_dir/pil-s3-objects.tar.gz" ]]; then
  payloads+=(pil-s3-objects.tar.gz)
fi
for name in "${payloads[@]}"; do
  source_file="$backup_dir/$name"
  [[ -s "$source_file" ]] || { echo "Missing plaintext backup payload: $source_file" >&2; exit 1; }
  age_args=()
  for recipient in "${recipients[@]}"; do age_args+=(-r "$recipient"); done
  age "${age_args[@]}" -o "$source_file.age.tmp" "$source_file"
  chmod 600 "$source_file.age.tmp"
  mv "$source_file.age.tmp" "$source_file.age"
done

(
  cd "$backup_dir"
  encrypted_payloads=()
for name in "${payloads[@]}"; do encrypted_payloads+=("$name.age"); done
sha256sum "${encrypted_payloads[@]}" > SHA256SUMS.age
)
chmod 600 "$backup_dir/SHA256SUMS.age"

# Remove plaintext only after both encrypted payloads and their checksums exist.
rm -f "$backup_dir/pil-db.dump" "$backup_dir/pil-files.tar.gz" "$backup_dir/pil-s3-objects.tar.gz" "$backup_dir/SHA256SUMS"
echo "Encrypted PIL backup completed: $backup_dir"
echo "Encrypted artifacts: ${encrypted_payloads[*]}, SHA256SUMS.age"
echo "Keep the matching age identity offline and separately from this backup."
