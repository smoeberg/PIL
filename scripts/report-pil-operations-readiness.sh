#!/usr/bin/env bash
# Read-only snapshot of the existing PIL systemd operations timers.
set -Eeuo pipefail

systemctl_bin="${PIL_SYSTEMCTL_BIN:-systemctl}"
failed=0

checks=(
  "pil-operations-health.timer|pil-operations-health.service|Compose, mail queues and host storage"
  "pil-backup.timer|pil-backup.service|Encrypted off-site backup"
  "pil-backup-health.timer|pil-backup-health.service|Off-site backup freshness and checksums"
  "pil-backup-retention.timer|pil-backup-retention.service|Off-site backup retention"
)

check_unit() {
  local timer="$1" service="$2" description="$3"
  local timer_state enabled result last_run status detail

  if "$systemctl_bin" is-active --quiet "$timer"; then
    timer_state="active"
  else
    timer_state="inactive"
  fi
  if "$systemctl_bin" is-enabled --quiet "$timer"; then
    enabled="enabled"
  else
    enabled="not-enabled"
  fi

  result="$("$systemctl_bin" show --property=Result --value "$service" 2>/dev/null || true)"
  last_run="$("$systemctl_bin" show --property=ExecMainExitTimestamp --value "$service" 2>/dev/null || true)"

  if [[ "$timer_state" != "active" || "$enabled" != "enabled" ]]; then
    status="FAIL"
    detail="timer $timer_state / $enabled"
  elif [[ -z "$last_run" ]]; then
    status="PENDING"
    detail="no completed service run recorded yet"
  elif [[ "$result" != "success" ]]; then
    status="FAIL"
    detail="last service result: ${result:-unknown}"
  else
    status="OK"
    detail="last service run succeeded at $last_run"
  fi

  printf '%-7s %-32s %s (%s) — %s\n' "$status" "$timer" "$description" "$service" "$detail"
  [[ "$status" == "OK" ]] || failed=1
}

echo "PIL operations readiness — read-only systemd snapshot"
echo "This report does not execute jobs or modify timers, services, state or alerts."
echo
for entry in "${checks[@]}"; do
  IFS='|' read -r timer service description <<< "$entry"
  check_unit "$timer" "$service" "$description"
done

echo
echo "Manual acceptance still required:"
echo "- Perform a separate-host restore drill, including database, local files and S3 objects if enabled."
echo "- Rehearse recovery of .env, age identity, rclone credentials and application encryption keys."
echo "- Verify real SMTP delivery, bounce handling and invitation/magic-link journeys."
echo "- Verify DNS, TLS, reverse proxy, firewall and external access from outside the host."
echo "- Review retention periods and data location with the responsible data controller."
echo
echo "Inspect timer schedule and last/next trigger with: systemctl list-timers --all"
echo "Inspect failures with: journalctl -u pil-operations-health.service -u pil-backup.service -u pil-backup-health.service -u pil-backup-retention.service"
exit "$failed"
