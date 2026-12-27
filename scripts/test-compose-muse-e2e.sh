#!/usr/bin/env bash
set -Eeuo pipefail

compose=(
  docker compose
  -f docker-compose.yml
  -f docker-compose.muse-e2e.yml
)
api_run() {
  "${compose[@]}" exec -T api sh -lc 'cd /app/apps/api && pnpm exec tsx src/compose-muse-e2e.ts "$1"' -- "$1"
}
cleanup() {
  api_run cleanup >/dev/null 2>&1 || true
  "${compose[@]}" stop worker muse-e2e-transkun muse-e2e-pm2s >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "Starting PostgreSQL and the API with isolated test-only login enabled."
"${compose[@]}" up -d postgres api

echo "Starting the actual worker and deterministic runtime fixtures without production model runtimes."
"${compose[@]}" up -d --build --no-deps worker muse-e2e-transkun muse-e2e-pm2s

echo "Seeding a synthetic recording and pinned student score revision in PostgreSQL."
api_run seed

echo "Waiting for the real worker process to call both runtime containers and finish by abstaining."
api_run wait

echo "Compose Muse end-to-end abstention flow passed."
