#!/usr/bin/env bash
set -euo pipefail

echo "== PIL analysis queue and timing (PostgreSQL) =="
docker compose exec -T postgres psql -X -v ON_ERROR_STOP=1 -U pil -d pil <<'SQL'
SELECT
  count(*) FILTER (WHERE status = 'PENDING') AS pending_jobs,
  count(*) FILTER (WHERE status = 'RUNNING') AS running_jobs,
  count(*) FILTER (WHERE status = 'FAILED') AS failed_jobs,
  round(extract(epoch FROM (now() - min("lastQueuedAt") FILTER (WHERE status = 'PENDING')))::numeric, 1)
    AS oldest_pending_seconds
FROM "AudioAnalysisJob";

SELECT
  status,
  count(*) AS samples,
  round((percentile_cont(0.50) WITHIN GROUP (
    ORDER BY extract(epoch FROM ("lastStartedAt" - "lastQueuedAt")) * 1000
  ))::numeric, 1) AS queue_wait_p50_ms,
  round((percentile_cont(0.95) WITHIN GROUP (
    ORDER BY extract(epoch FROM ("lastStartedAt" - "lastQueuedAt")) * 1000
  ))::numeric, 1) AS queue_wait_p95_ms,
  round((percentile_cont(0.50) WITHIN GROUP (
    ORDER BY extract(epoch FROM ("finishedAt" - "lastStartedAt")) * 1000
  ))::numeric, 1) AS last_attempt_p50_ms,
  round((percentile_cont(0.95) WITHIN GROUP (
    ORDER BY extract(epoch FROM ("finishedAt" - "lastStartedAt")) * 1000
  ))::numeric, 1) AS last_attempt_p95_ms,
  round((percentile_cont(0.95) WITHIN GROUP (
    ORDER BY extract(epoch FROM ("finishedAt" - "createdAt")) * 1000
  ))::numeric, 1) AS end_to_end_p95_ms
FROM "AudioAnalysisJob"
WHERE "finishedAt" >= now() - interval '24 hours'
  AND "lastStartedAt" IS NOT NULL
GROUP BY status
ORDER BY status;
SQL

echo
echo "== Container CPU and memory =="
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}'

echo
echo "== Host memory and load =="
free -h
uptime

echo
echo "== Filesystem capacity =="
df -h

echo
echo "== Docker disk usage =="
docker system df
