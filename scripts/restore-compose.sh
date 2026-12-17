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

for file in "$DB_DUMP" "$FILES_TAR" "$BACKUP_DIR/SHA256SUMS"; do
  [[ -s "$file" ]] || { echo "Missing or empty backup artifact: $file" >&2; exit 1; }
done

(cd "$BACKUP_DIR" && sha256sum --check SHA256SUMS)
docker run --rm -v "$BACKUP_DIR:/backup:ro" postgres:17-alpine pg_restore --list /backup/pil-db.dump >/dev/null
tar -tzf "$FILES_TAR" >/dev/null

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
