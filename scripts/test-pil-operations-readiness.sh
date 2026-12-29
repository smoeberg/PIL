#!/usr/bin/env bash
set -Eeuo pipefail
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

cat > "$tmp/systemctl" <<'STUB'
#!/usr/bin/env bash
set -Eeuo pipefail
command="$1"
case "$command" in
  is-active)
    [[ "${PIL_TEST_INACTIVE_UNIT:-}" != "$3" ]]
    ;;
  is-enabled)
    [[ "${PIL_TEST_DISABLED_UNIT:-}" != "$3" ]]
    ;;
  show)
    property="$2"
    unit="$4"
    if [[ "$property" == "--property=Result" ]]; then
      if [[ "${PIL_TEST_FAILED_SERVICE:-}" == "$unit" ]]; then
        printf 'failed\n'
      else
        printf 'success\n'
      fi
    elif [[ "$property" == "--property=ExecMainExitTimestamp" ]]; then
      if [[ "${PIL_TEST_UNRUN_SERVICE:-}" == "$unit" ]]; then
        printf '\n'
      elif [[ "${PIL_TEST_INVALID_TIMESTAMP_SERVICE:-}" == "$unit" ]]; then
        printf 'not-a-systemd-timestamp\n'
      else
        age=0
        if [[ "${PIL_TEST_AGE_SERVICE:-}" == "$unit" ]]; then
          age="${PIL_TEST_AGE_SECONDS:-0}"
        fi
        printf '%s\n' "$(date -u -d "@$((PIL_TEST_NOW_EPOCH - age))" '+%a %Y-%m-%d %H:%M:%S UTC')"
      fi
    else
      exit 2
    fi
    ;;
  *) exit 2 ;;
esac
STUB
chmod +x "$tmp/systemctl"
export PIL_SYSTEMCTL_BIN="$tmp/systemctl"
export PIL_TEST_NOW_EPOCH="$(date +%s)"

bash "$repo_root/scripts/report-pil-operations-readiness.sh" > "$tmp/healthy.out"
for timer in pil-operations-health pil-backup pil-backup-health pil-backup-retention; do
  grep -q "^OK      $timer.timer" "$tmp/healthy.out"
done
grep -q 'Freshness limits: operations 15m; backup 36h; backup health 8h; retention 36h.' "$tmp/healthy.out"
grep -q 'Manual acceptance still required:' "$tmp/healthy.out"

expect_failure() {
  local expected="$1"
  shift
  if env "$@" bash "$repo_root/scripts/report-pil-operations-readiness.sh" > "$tmp/case.out"; then
    echo "Expected readiness failure containing: $expected" >&2
    exit 1
  fi
  grep -Fq "$expected" "$tmp/case.out"
}

expect_failure 'FAIL    pil-backup-health.timer' PIL_TEST_INACTIVE_UNIT=pil-backup-health.timer
expect_failure 'last service result: failed' PIL_TEST_FAILED_SERVICE=pil-backup.service
expect_failure 'PENDING pil-backup-retention.timer' PIL_TEST_UNRUN_SERVICE=pil-backup-retention.service

# Every timer has an independent freshness budget. Test just beyond each limit.
expect_failure 'last successful run is stale' PIL_TEST_AGE_SERVICE=pil-operations-health.service PIL_TEST_AGE_SECONDS=901
expect_failure 'last successful run is stale' PIL_TEST_AGE_SERVICE=pil-backup.service PIL_TEST_AGE_SECONDS=129601
expect_failure 'last successful run is stale' PIL_TEST_AGE_SERVICE=pil-backup-health.service PIL_TEST_AGE_SECONDS=28801
expect_failure 'last successful run is stale' PIL_TEST_AGE_SERVICE=pil-backup-retention.service PIL_TEST_AGE_SECONDS=129601

expect_failure 'could not parse last service timestamp' PIL_TEST_INVALID_TIMESTAMP_SERVICE=pil-backup.service
expect_failure 'last service timestamp is in the future' PIL_TEST_AGE_SERVICE=pil-backup-health.service PIL_TEST_AGE_SECONDS=-3600

echo "PIL consolidated operations readiness report tests passed."
