#!/usr/bin/env bash
set -Eeuo pipefail

BACKUP_ROOT="${1:-./backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$BACKUP_ROOT/$STAMP"
mkdir -p "$DEST"
chmod 700 "$DEST"
umask 077

required=(postgres api web worker retention-worker invitation-mailer organization-invitation-mailer)
running_services="$(docker compose ps --status running --services)"
restart_services=()
for service in "${required[@]}"; do
  if grep -qx "$service" <<<"$running_services"; then
    restart_services+=("$service")
  fi
done

restart_stopped_services() {
  if (("${#restart_services[@]}" > 0)); then
    if ! docker compose start "${restart_services[@]}" >/dev/null; then
      echo "ERROR: Backup finished, but one or more previously running services did not restart." >&2
      exit 1
    fi
  fi
}
trap restart_stopped_services EXIT

if ! grep -qx postgres <<<"$running_services"; then
  echo "PostgreSQL must be running before a backup can be taken." >&2
  exit 1
fi
file_volume="$(docker volume ls -q --filter label=com.docker.compose.volume=pil-filer | head -n 1)"
if [[ -z "$file_volume" ]]; then
  echo "The Compose pil-filer volume does not exist; refusing to create an empty backup." >&2
  exit 1
fi

# Stop all application writers so the database snapshot and file archive
# represent the same quiescent application state.
writers=(api web worker retention-worker invitation-mailer organization-invitation-mailer)
to_stop=()
for service in "${writers[@]}"; do
  if grep -qx "$service" <<<"$running_services"; then
    to_stop+=("$service")
  fi
done
if (("${#to_stop[@]}" > 0)); then
  docker compose stop "${to_stop[@]}"
fi

docker compose exec -T postgres pg_dump -U pil -d pil -Fc --no-owner --no-acl > "$DEST/pil-db.dump"
# A one-off API service container mounts the same named pil-filer volume.
docker compose run --rm --no-deps -T --entrypoint sh api -c 'tar -czf - -C /data .' > "$DEST/pil-files.tar.gz"

# The one-off API container receives the same S3 configuration as the live API.
# Export is streamed to the mounted backup directory, then packaged as one artifact.
s3_archive_tmp="$DEST/pil-s3-objects.tar.gz.tmp"
docker compose run --rm --no-deps -T --entrypoint sh api -c '
  node /app/apps/api/dist/s3-object-storage-cli.js export /tmp/pil-s3-objects >&2
  if [ -d /tmp/pil-s3-objects ]; then
    tar -czf - -C /tmp pil-s3-objects
  fi
' > "$s3_archive_tmp"
if [[ -s "$s3_archive_tmp" ]]; then
  mv "$s3_archive_tmp" "$DEST/pil-s3-objects.tar.gz"
else
  rm -f "$s3_archive_tmp"
fi

backup_files=(pil-db.dump pil-files.tar.gz)
if [[ -s "$DEST/pil-s3-objects.tar.gz" ]]; then
  backup_files+=(pil-s3-objects.tar.gz)
fi
(
  cd "$DEST"
  sha256sum "${backup_files[@]}" > SHA256SUMS
)

echo "PIL backup completed: $DEST"
echo "Database archive: $DEST/pil-db.dump"
echo "File archive:     $DEST/pil-files.tar.gz"
echo "Checksums:        $DEST/SHA256SUMS"
