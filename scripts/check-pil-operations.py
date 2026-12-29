#!/usr/bin/env python3
"""Check PIL Compose services, mail queues and host disk space."""
from __future__ import annotations

import http.client
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from pil_disk_monitor import inspect_storage, monitored_storage_paths

EXPECTED_SERVICES = (
    "postgres",
    "api",
    "muse-runtime",
    "pm2s-runtime",
    "worker",
    "retention-worker",
    "invitation-mailer",
    "organization-invitation-mailer",
    "web",
)


def compose_services(repo: Path) -> list[str]:
    result = subprocess.run(
        ["docker", "compose", "-f", str(repo / "docker-compose.yml"), "ps", "--all", "--format", "json"],
        cwd=repo, text=True, capture_output=True, check=False, timeout=30,
    )
    if result.returncode:
        raise RuntimeError("docker compose ps failed; check Docker and Compose availability.")
    raw = result.stdout.strip()
    if not raw:
        return []
    try:
        payload = json.loads(raw)
        if isinstance(payload, list):
            rows = payload
        elif isinstance(payload, dict):
            rows = [payload]
        else:
            raise ValueError("unexpected JSON shape")
    except json.JSONDecodeError:
        try:
            rows = [json.loads(line) for line in raw.splitlines() if line.strip()]
        except json.JSONDecodeError as error:
            raise RuntimeError("docker compose ps returned invalid JSON.") from error
    return rows


def inspect_services(rows: list[dict]) -> list[str]:
    problems: list[str] = []
    for service in EXPECTED_SERVICES:
        matches = [row for row in rows if row.get("Service") == service]
        if not matches:
            problems.append(f"{service}: no container")
            continue
        for row in matches:
            name = row.get("Name") or service
            state = str(row.get("State", "")).lower()
            health = str(row.get("Health", "")).lower()
            if state != "running":
                problems.append(f"{name}: state={state or 'unknown'}")
            elif health and health != "healthy":
                problems.append(f"{name}: health={health}")
            elif not health:
                problems.append(f"{name}: health status unavailable")
    return problems


def inspect_mail_queues(repo: Path, age_threshold_seconds: int) -> list[str]:
    query = """
SELECT json_build_object(
  'invitation', json_build_object(
    'deadLetters', (SELECT count(*)::int FROM "InvitationEmailOutbox" WHERE "status" = 'FAILED' AND "nextAttemptAt" IS NULL),
    'expiredLeases', (SELECT count(*)::int FROM "InvitationEmailOutbox" WHERE "status" = 'PROCESSING' AND "leaseUntil" < NOW()),
    'oldestPendingAgeSeconds', (SELECT COALESCE(FLOOR(EXTRACT(EPOCH FROM (NOW() - MIN("createdAt"))))::int, 0) FROM "InvitationEmailOutbox" WHERE "status" = 'PENDING' OR ("status" = 'FAILED' AND "nextAttemptAt" <= NOW()))
  ),
  'organizationInvitation', json_build_object(
    'deadLetters', (SELECT count(*)::int FROM "OrganizationInvitationEmailOutbox" WHERE "status" = 'FAILED' AND "nextAttemptAt" IS NULL),
    'expiredLeases', (SELECT count(*)::int FROM "OrganizationInvitationEmailOutbox" WHERE "status" = 'PROCESSING' AND "leaseUntil" < NOW()),
    'oldestPendingAgeSeconds', (SELECT COALESCE(FLOOR(EXTRACT(EPOCH FROM (NOW() - MIN("createdAt"))))::int, 0) FROM "OrganizationInvitationEmailOutbox" WHERE "status" = 'PENDING' OR ("status" = 'FAILED' AND "nextAttemptAt" <= NOW()))
  )
)::text;
"""
    result = subprocess.run(
        [
            "docker", "compose", "-f", str(repo / "docker-compose.yml"),
            "exec", "-T", "postgres", "psql", "-X", "-qAt", "-U", "pil", "-d", "pil", "-c", query,
        ],
        cwd=repo, text=True, capture_output=True, check=False, timeout=30,
    )
    if result.returncode:
        raise RuntimeError("could not read mail queue health from the existing PostgreSQL service.")
    try:
        queues = json.loads(result.stdout.strip())
    except (json.JSONDecodeError, TypeError) as error:
        raise RuntimeError("mail queue health query returned invalid data.") from error

    problems: list[str] = []
    for label, key in (("invitation mail", "invitation"), ("organization invitation mail", "organizationInvitation")):
        queue = queues.get(key)
        if not isinstance(queue, dict):
            raise RuntimeError("mail queue health query returned an incomplete result.")
        dead_letters = int(queue.get("deadLetters", 0))
        expired_leases = int(queue.get("expiredLeases", 0))
        oldest_age = int(queue.get("oldestPendingAgeSeconds", 0))
        if dead_letters:
            problems.append(f"{label}: dead letters present")
        if expired_leases:
            problems.append(f"{label}: expired processing lease(s) present")
        if oldest_age > age_threshold_seconds:
            problems.append(f"{label}: oldest due message exceeds {age_threshold_seconds}s")
    return problems


def send_alert(url: str, message: str) -> None:
    parsed = urllib.parse.urlparse(url)
    local_test = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    if parsed.scheme != "https" and not (parsed.scheme == "http" and local_test):
        raise RuntimeError("PIL_BACKUP_ALERT_WEBHOOK_URL must use HTTPS.")
    if not parsed.netloc:
        raise RuntimeError("PIL_BACKUP_ALERT_WEBHOOK_URL is invalid.")
    request = urllib.request.Request(
        url, data=json.dumps({"text": message}).encode("utf-8"),
        headers={"Content-Type": "application/json"}, method="POST",
    )
    last_error: BaseException | None = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                if 200 <= response.status < 300:
                    return
                raise RuntimeError(f"Webhook returned HTTP {response.status}.")
        except urllib.error.HTTPError as error:
            # Retry rate limits and server-side failures; a permanent client
            # rejection cannot be fixed by sending the same alert again.
            if error.code not in (408, 429) and error.code < 500:
                raise RuntimeError(f"Webhook rejected PIL operations alert (HTTP {error.code}).") from error
            last_error = error
        except (urllib.error.URLError, OSError, http.client.HTTPException, TimeoutError) as error:
            last_error = error

        if attempt < 2:
            time.sleep(2 ** attempt)

    raise RuntimeError("Could not deliver PIL operations webhook alert after 3 attempts.") from last_error


def write_state(path: Path, incidents: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".pil-operations-", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump({"incidents": incidents}, handle)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(temporary, 0o600)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def main() -> int:
    repo = Path(os.environ.get("PIL_REPOSITORY_ROOT", Path(__file__).resolve().parent.parent))
    state_path = Path(os.environ.get("PIL_OPERATIONS_MONITOR_STATE", "/var/lib/pil/operations-monitor.json"))
    threshold = int(os.environ.get("PIL_DISK_ALERT_THRESHOLD_PERCENT", "90"))
    mail_age_threshold = int(os.environ.get("PIL_MAIL_QUEUE_AGE_THRESHOLD_SECONDS", "900"))
    inode_threshold = int(os.environ.get("PIL_INODE_ALERT_THRESHOLD_PERCENT", "90"))
    if not 1 <= threshold <= 100:
        print("PIL_DISK_ALERT_THRESHOLD_PERCENT must be between 1 and 100.", file=sys.stderr)
        return 2
    if not 60 <= mail_age_threshold <= 604800:
        print("PIL_MAIL_QUEUE_AGE_THRESHOLD_SECONDS must be between 60 and 604800.", file=sys.stderr)
        return 2
    if not 1 <= inode_threshold <= 100:
        print("PIL_INODE_ALERT_THRESHOLD_PERCENT must be between 1 and 100.", file=sys.stderr)
        return 2

    try:
        rows = compose_services(repo)
        incidents = inspect_services(rows)
    except (OSError, subprocess.SubprocessError, RuntimeError) as error:
        incidents = [str(error)]

    try:
        incidents.extend(inspect_mail_queues(repo, mail_age_threshold))
    except (OSError, subprocess.SubprocessError, RuntimeError) as error:
        incidents.append(f"mail queue health check failed: {error}")

    storage_paths, path_problems = monitored_storage_paths(repo)
    storage_incidents, storage_summary = inspect_storage(storage_paths, threshold, inode_threshold)
    incidents.extend(path_problems)
    incidents.extend(storage_incidents)

    try:
        previous = json.loads(state_path.read_text(encoding="utf-8")).get("incidents", [])
    except FileNotFoundError:
        previous = []
    except (OSError, json.JSONDecodeError, AttributeError):
        previous = []

    webhook = os.environ.get("PIL_BACKUP_ALERT_WEBHOOK_URL", "").strip()
    if incidents != previous:
        if not webhook:
            print("PIL_BACKUP_ALERT_WEBHOOK_URL is not configured; incident state was not advanced.", file=sys.stderr)
            return 1
        if incidents:
            message = "PIL operations alert: " + "; ".join(incidents)
        else:
            message = "PIL operations recovered: all Compose services and mail queues are healthy and disk usage is below threshold."
        try:
            send_alert(webhook, message)
        except RuntimeError as error:
            print(str(error), file=sys.stderr)
            return 1
        write_state(state_path, incidents)

    if incidents:
        print("PIL operations unhealthy: " + "; ".join(incidents), file=sys.stderr)
        return 1
    print(f"PIL operations healthy; all {len(EXPECTED_SERVICES)} Compose services running/healthy; mail queues healthy; storage: {'; '.join(storage_summary)}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
