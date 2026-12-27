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

echo "Waiting for the API and database to become ready."
ready=0
for attempt in $(seq 1 60); do
  if "${compose[@]}" exec -T api wget -qO- http://127.0.0.1:4000/ready >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [[ "$ready" != "1" ]]; then
  "${compose[@]}" logs api postgres
  echo "API and PostgreSQL did not become ready." >&2
  exit 1
fi

echo "Starting deterministic runtime fixtures and waiting for their health checks."
"${compose[@]}" up -d --build --no-deps --wait --wait-timeout 90 muse-e2e-transkun muse-e2e-pm2s

echo "Starting the actual worker without production model runtimes."
"${compose[@]}" up -d --build --no-deps worker

echo "Seeding a synthetic recording through the public API."
api_run seed

echo "Waiting for the real worker process to call both runtime containers and finish by abstaining."
api_run wait

echo "Compose Muse end-to-end abstention flow passed."
