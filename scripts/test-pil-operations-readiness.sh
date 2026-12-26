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
      else
        printf 'Wed 2026-12-23 06:15:00 CET\n'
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

bash "$repo_root/scripts/report-pil-operations-readiness.sh" > "$tmp/healthy.out"
grep -q '^OK      pil-operations-health.timer' "$tmp/healthy.out"
grep -q '^OK      pil-backup.timer' "$tmp/healthy.out"
grep -q 'Manual acceptance still required:' "$tmp/healthy.out"

if PIL_TEST_INACTIVE_UNIT=pil-backup-health.timer bash "$repo_root/scripts/report-pil-operations-readiness.sh" > "$tmp/inactive.out"; then
  echo "Expected inactive timer to fail readiness report." >&2
  exit 1
fi
grep -q '^FAIL    pil-backup-health.timer' "$tmp/inactive.out"

if PIL_TEST_FAILED_SERVICE=pil-backup.service bash "$repo_root/scripts/report-pil-operations-readiness.sh" > "$tmp/failed.out"; then
  echo "Expected failed service result to fail readiness report." >&2
  exit 1
fi
grep -q 'last service result: failed' "$tmp/failed.out"

if PIL_TEST_UNRUN_SERVICE=pil-backup-retention.service bash "$repo_root/scripts/report-pil-operations-readiness.sh" > "$tmp/pending.out"; then
  echo "Expected a service that has never run to remain pending." >&2
  exit 1
fi
grep -q '^PENDING pil-backup-retention.timer' "$tmp/pending.out"

echo "PIL consolidated operations readiness report tests passed."
