#!/usr/bin/env bash
set -Eeuo pipefail

if (($# != 1)); then
  echo "Usage: PIL_RESTORE_CONFIRM=RESTORE-PIL bash scripts/restore-compose.sh <backup-directory>" >&2
  exit 2
fi

if [[ "${PIL_RESTORE_CONFIRM:-}" != "RESTORE-PIL" ]]; then
  echo "Refusing destructive restore. Set PIL_RESTORE_CONFIRM=RESTORE-PIL after verifying the destination." >&2
  exit 2
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
BACKUP_DIR="$(cd "$1" && pwd)"
DB_DUMP="$BACKUP_DIR/pil-db.dump"
FILES_TAR="$BACKUP_DIR/pil-files.tar.gz"
S3_TAR="$BACKUP_DIR/pil-s3-objects.tar.gz"
S3_RESTORE_DIR=""
cleanup_s3_restore() {
  if [[ -n "$S3_RESTORE_DIR" && -d "$S3_RESTORE_DIR" ]]; then
    rm -rf "$S3_RESTORE_DIR"
  fi
}
trap cleanup_s3_restore EXIT

for file in "$DB_DUMP" "$FILES_TAR" "$BACKUP_DIR/SHA256SUMS"; do
  [[ -s "$file" ]] || { echo "Missing or empty backup artifact: $file" >&2; exit 1; }
done

(cd "$BACKUP_DIR" && sha256sum --check SHA256SUMS)
if [[ -e "$S3_TAR" ]] && ! grep -Eq '^[0-9a-f]{64}  pil-s3-objects\\.tar\\.gz --rm -v "$BACKUP_DIR:/backup:ro" postgres:17-alpine pg_restore --list /backup/pil-db.dump >/dev/null
tar -tzf "$FILES_TAR" >/dev/null
if [[ -e "$S3_TAR" ]]; then
  [[ -s "$S3_TAR" ]] || { echo "S3 object archive is empty." >&2; exit 1; }
  tar -tzf "$S3_TAR" >/dev/null
  while IFS= read -r entry; do
    case "$entry" in
      pil-s3-objects/|pil-s3-objects/manifest.json|pil-s3-objects/*.bin) ;;
      *) echo "Unexpected path in S3 object archive: $entry" >&2; exit 1 ;;
    esac
  done < <(tar -tzf "$S3_TAR")
  while IFS= read -r entry; do
    case "${entry:0:1}" in
      -|d) ;;
      *) echo "Unsupported entry type in S3 object archive." >&2; exit 1 ;;
    esac
  done < <(tar -tvzf "$S3_TAR")
  S3_RESTORE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/pil-s3-restore.XXXXXXXX")"
  chmod 700 "$S3_RESTORE_DIR"
  tar -xzf "$S3_TAR" -C "$S3_RESTORE_DIR" --no-same-owner --no-same-permissions
fi

# Reject archive paths that could write outside the destination volume.
while IFS= read -r entry; do
  case "$entry" in
    /*|..|../*|*/../*|*/..) 
      echo "Unsafe path in file archive: $entry" >&2
      exit 1
      ;;
  esac
done < <(tar -tzf "$FILES_TAR")

running_services="$(docker compose ps --status running --services)"
if ! grep -qx postgres <<<"$running_services"; then
  echo "Destination PostgreSQL must be running. Install PIL first; this script does not initialize a server." >&2
  exit 1
fi

file_volume="$(docker volume ls -q --filter label=com.docker.compose.volume=pil-filer | head -n 1)"
[[ -n "$file_volume" ]] || { echo "Destination pil-filer volume does not exist." >&2; exit 1; }

# Keep PostgreSQL running, but stop every application/runtime service so no
# process can write to the destination while its state is being replaced.
services_to_stop=(api web worker muse-runtime pm2s-runtime retention-worker invitation-mailer organization-invitation-mailer)
to_stop=()
for service in "${services_to_stop[@]}"; do
  if grep -qx "$service" <<<"$running_services"; then
    to_stop+=("$service")
  fi
done
if (("${#to_stop[@]}" > 0)); then
  docker compose stop "${to_stop[@]}"
fi

# Restore objects first. The CLI refuses a non-empty destination bucket and
# verifies every local object before uploading; DB keys are preserved unchanged.
if [[ -n "$S3_RESTORE_DIR" ]]; then
  docker compose run --rm --no-deps -T \
    -v "$S3_RESTORE_DIR:/restore:ro" \
    --entrypoint node api \
    /app/apps/api/dist/s3-object-storage-cli.js import /restore/pil-s3-objects
fi

echo "Restoring PostgreSQL into the destination PIL database."
docker compose exec -T postgres pg_restore -U pil -d pil --clean --if-exists --no-owner --no-acl --exit-on-error < "$DB_DUMP"

echo "Replacing destination file volume."
docker run --rm \
  -v "$file_volume:/restore" \
  -v "$BACKUP_DIR:/backup:ro" \
  postgres:17-alpine \
  sh -ec 'find /restore -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +; tar -xzf /backup/pil-files.tar.gz -C /restore'

echo "Starting and verifying the restored PIL stack."
bash scripts/verify-compose-stack.sh

echo "PIL restore completed and all nine services are healthy."
echo "Verify application login, representative records, recordings and access control before returning the destination to service."
 "$BACKUP_DIR/SHA256SUMS"; then
  echo "S3 object archive is not covered by SHA256SUMS." >&2
  exit 1
fi
docker run --rm -v "$BACKUP_DIR:/backup:ro" postgres:17-alpine pg_restore --list /backup/pil-db.dump >/dev/null
tar -tzf "$FILES_TAR" >/dev/null
if [[ -e "$S3_TAR" ]]; then
  [[ -s "$S3_TAR" ]] || { echo "S3 object archive is empty." >&2; exit 1; }
  tar -tzf "$S3_TAR" >/dev/null
  while IFS= read -r entry; do
    case "$entry" in
      pil-s3-objects/|pil-s3-objects/manifest.json|pil-s3-objects/*.bin) ;;
      *) echo "Unexpected path in S3 object archive: $entry" >&2; exit 1 ;;
    esac
  done < <(tar -tzf "$S3_TAR")
  while IFS= read -r entry; do
    case "${entry:0:1}" in
      -|d) ;;
      *) echo "Unsupported entry type in S3 object archive." >&2; exit 1 ;;
    esac
  done < <(tar -tvzf "$S3_TAR")
  S3_RESTORE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/pil-s3-restore.XXXXXXXX")"
  chmod 700 "$S3_RESTORE_DIR"
  tar -xzf "$S3_TAR" -C "$S3_RESTORE_DIR" --no-same-owner --no-same-permissions
fi

# Reject archive paths that could write outside the destination volume.
while IFS= read -r entry; do
  case "$entry" in
    /*|..|../*|*/../*|*/..) 
      echo "Unsafe path in file archive: $entry" >&2
      exit 1
      ;;
  esac
done < <(tar -tzf "$FILES_TAR")

running_services="$(docker compose ps --status running --services)"
if ! grep -qx postgres <<<"$running_services"; then
  echo "Destination PostgreSQL must be running. Install PIL first; this script does not initialize a server." >&2
  exit 1
fi

file_volume="$(docker volume ls -q --filter label=com.docker.compose.volume=pil-filer | head -n 1)"
[[ -n "$file_volume" ]] || { echo "Destination pil-filer volume does not exist." >&2; exit 1; }

# Keep PostgreSQL running, but stop every application/runtime service so no
# process can write to the destination while its state is being replaced.
services_to_stop=(api web worker muse-runtime pm2s-runtime retention-worker invitation-mailer organization-invitation-mailer)
to_stop=()
for service in "${services_to_stop[@]}"; do
  if grep -qx "$service" <<<"$running_services"; then
    to_stop+=("$service")
  fi
done
if (("${#to_stop[@]}" > 0)); then
  docker compose stop "${to_stop[@]}"
fi

# Restore objects first. The CLI refuses a non-empty destination bucket and
# verifies every local object before uploading; DB keys are preserved unchanged.
if [[ -n "$S3_RESTORE_DIR" ]]; then
  docker compose run --rm --no-deps -T \
    -v "$S3_RESTORE_DIR:/restore:ro" \
    --entrypoint node api \
    /app/apps/api/dist/s3-object-storage-cli.js import /restore/pil-s3-objects
fi

echo "Restoring PostgreSQL into the destination PIL database."
docker compose exec -T postgres pg_restore -U pil -d pil --clean --if-exists --no-owner --no-acl --exit-on-error < "$DB_DUMP"

echo "Replacing destination file volume."
docker run --rm \
  -v "$file_volume:/restore" \
  -v "$BACKUP_DIR:/backup:ro" \
  postgres:17-alpine \
  sh -ec 'find /restore -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +; tar -xzf /backup/pil-files.tar.gz -C /restore'

echo "Starting and verifying the restored PIL stack."
bash scripts/verify-compose-stack.sh

echo "PIL restore completed and all nine services are healthy."
echo "Verify application login, representative records, recordings and access control before returning the destination to service."
