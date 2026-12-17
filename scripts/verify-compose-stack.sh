#!/usr/bin/env bash
set -Eeuo pipefail

services=(
  postgres
  api
  web
  worker
  muse-runtime
  pm2s-runtime
  retention-worker
  invitation-mailer
  organization-invitation-mailer
)

echo "Starting the complete PIL Compose stack."
docker compose up -d

deadline=$((SECONDS + 360))
while (( SECONDS < deadline )); do
  all_healthy=1
  for service in "${services[@]}"; do
    container_id="$(docker compose ps -q "$service")"
    if [[ -z "$container_id" ]]; then
      echo "Service $service has no container." >&2
      all_healthy=0
      continue
    fi

    health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}' "$container_id")"
    if [[ "$health" != "healthy" ]]; then
      all_healthy=0
      break
    fi
  done

  if (( all_healthy == 1 )); then
    break
  fi
  sleep 5
done

if (( SECONDS >= deadline )); then
  echo "The complete PIL Compose stack did not become healthy within 360 seconds." >&2
  docker compose ps
  exit 1
fi

echo "All nine Compose services report healthy."

# Exercise service-to-service DNS and HTTP from the actual worker container.
docker compose exec -T worker node --input-type=module -e '
const checks = [
  ["API", "http://api:4000/health"],
  ["Transkun runtime", "http://muse-runtime:8000/healthz"],
  ["PM2S runtime", "http://pm2s-runtime:8000/healthz"],
];
for (const [name, url] of checks) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`${name} returned HTTP ${response.status}`);
  console.log(`${name}: HTTP ${response.status}`);
}
'
