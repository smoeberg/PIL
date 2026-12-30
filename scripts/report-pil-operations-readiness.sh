#!/usr/bin/env bash
# Read-only snapshot of the existing PIL systemd operations timers.
set -Eeuo pipefail

systemctl_bin="${PIL_SYSTEMCTL_BIN:-systemctl}"
date_bin="${PIL_DATE_BIN:-date}"
failed=0

# Maximum age of the last successful service run. These limits include
# scheduling jitter and tolerate brief host maintenance/restarts:
# operations health: every 5 minutes; backup: daily; backup health: every 6h;
# retention: daily.
checks=(
  "pil-operations-health.timer|pil-operations-health.service|Compose, mail queues and host storage|900"
  "pil-backup.timer|pil-backup.service|Encrypted off-site backup|129600"
  "pil-backup-health.timer|pil-backup-health.service|Off-site backup freshness and checksums|28800"
  "pil-backup-retention.timer|pil-backup-retention.service|Off-site backup retention|129600"
)

check_unit() {
  local timer="$1" service="$2" description="$3" max_age="$4"
  local timer_state enabled result last_run status detail
  local last_run_epoch now_epoch age_seconds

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
  elif ! last_run_epoch="$("$date_bin" --date="$last_run" +%s 2>/dev/null)" ||
       [[ ! "$last_run_epoch" =~ ^[0-9]+$ ]]; then
    status="FAIL"
    detail="could not parse last service timestamp: $last_run"
  elif ! now_epoch="$("$date_bin" +%s 2>/dev/null)" ||
       [[ ! "$now_epoch" =~ ^[0-9]+$ ]]; then
    status="FAIL"
    detail="could not determine current system time"
  else
    age_seconds=$((now_epoch - last_run_epoch))
    if (( age_seconds < 0 )); then
      status="FAIL"
      detail="last service timestamp is in the future: $last_run"
    elif (( age_seconds > max_age )); then
      status="FAIL"
      detail="last successful run is stale: ${age_seconds}s old (maximum ${max_age}s)"
    else
      status="OK"
      detail="last service run succeeded ${age_seconds}s ago (maximum ${max_age}s)"
    fi
  fi

  printf '%-7s %-32s %s (%s) — %s\n' "$status" "$timer" "$description" "$service" "$detail"
  [[ "$status" == "OK" ]] || failed=1
}

echo "PIL operations readiness — read-only systemd snapshot"
echo "This report does not execute jobs or modify timers, services, state or alerts."
echo "Freshness limits: operations 15m; backup 36h; backup health 8h; retention 36h."
echo
for entry in "${checks[@]}"; do
  IFS='|' read -r timer service description max_age <<< "$entry"
  check_unit "$timer" "$service" "$description" "$max_age"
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
