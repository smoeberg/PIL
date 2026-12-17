#!/usr/bin/env bash
set -Eeuo pipefail

if (($# != 1)); then
  echo "Usage: bash scripts/test-compose-restore.sh <backup-directory>" >&2
  exit 2
fi

BACKUP_DIR="$(cd "$1" && pwd)"
DB_DUMP="$BACKUP_DIR/pil-db.dump"
FILES_TAR="$BACKUP_DIR/pil-files.tar.gz"
for file in "$DB_DUMP" "$FILES_TAR" "$BACKUP_DIR/SHA256SUMS"; do
  if [[ ! -s "$file" ]]; then
    echo "Missing or empty backup artifact: $file" >&2
    exit 1
  fi
done

(cd "$BACKUP_DIR" && sha256sum --check SHA256SUMS)
docker run --rm -v "$BACKUP_DIR:/backup:ro" postgres:17-alpine pg_restore --list /backup/pil-db.dump >/dev/null
tar -tzf "$FILES_TAR" >/dev/null

suffix="$(date +%s)-$$"
container="pil-restore-test-$suffix"
volume="pil-restore-files-$suffix"
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker volume create "$volume" >/dev/null
docker run -d --name "$container" \
  -e POSTGRES_USER=pil \
  -e POSTGRES_PASSWORD=restore-test-only \
  -e POSTGRES_DB=pil_restore \
  postgres:17-alpine >/dev/null

ready=0
for attempt in $(seq 1 60); do
  # The official image briefly starts a temporary server while initializing.
  # Wait for its init-complete marker before accepting a successful SQL probe.
  if docker logs "$container" 2>&1 | grep -q "PostgreSQL init process complete; ready for start up."; then
    if docker exec "$container" psql -U pil -d pil_restore -v ON_ERROR_STOP=1 -Atc "SELECT 1" >/dev/null 2>&1; then
      ready=1
      break
    fi
  fi
  sleep 1
done
if ((ready == 0)); then
  echo "Temporary PostgreSQL did not become ready." >&2
  exit 1
fi

cat "$DB_DUMP" | docker exec -i "$container" pg_restore -U pil -d pil_restore --no-owner --no-acl
table_count="$(docker exec "$container" psql -U pil -d pil_restore -Atc "SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'public';")"
if [[ ! "$table_count" =~ ^[0-9]+$ ]] || ((table_count == 0)); then
  echo "Database restore completed but no public tables were found." >&2
  exit 1
fi

# This is a PIL-specific restore check: require the core Prisma tables and
# migration history, not merely an arbitrary non-empty PostgreSQL database.
required_table_count="$(docker exec "$container" psql -U pil -d pil_restore -Atc "
  SELECT COUNT(*)
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename IN (
      'User',
      'TeachingRelationship',
      'Assignment',
      'PianoLevel',
      'LevelGoal',
      '_prisma_migrations'
    );
")"
if [[ "$required_table_count" != "6" ]]; then
  echo "Restored database is missing PIL core tables: found $required_table_count of 6." >&2
  exit 1
fi

migration_count="$(docker exec "$container" psql -U pil -d pil_restore -Atc "
  SELECT COUNT(*)
  FROM \"_prisma_migrations\"
  WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;
")"
if [[ ! "$migration_count" =~ ^[0-9]+$ ]] || ((migration_count == 0)); then
  echo "Restored database has no successfully applied Prisma migration history." >&2
  exit 1
fi

expected_files="$(tar -tzf "$FILES_TAR" | awk '!/\/$/ { count++ } END { print count+0 }')"
docker run --rm -v "$volume:/restore" -v "$BACKUP_DIR:/backup:ro" postgres:17-alpine \
  sh -c 'tar -xzf /backup/pil-files.tar.gz -C /restore'
restored_files="$(docker run --rm -v "$volume:/restore:ro" postgres:17-alpine sh -c 'find /restore -type f | wc -l' | tr -d ' ')"
if [[ "$expected_files" != "$restored_files" ]]; then
  echo "File restore count mismatch: archive=$expected_files restored=$restored_files" >&2
  exit 1
fi

echo "Restore test passed in isolated containers."
echo "Restored public database tables: $table_count (including all six required PIL tables)"\necho "Restored successful Prisma migrations: $migration_count"
echo "Restored files: $restored_files"
echo "No production volumes or databases were modified."
