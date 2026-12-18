#!/usr/bin/env python3
"""Check the health of every long-running PIL Compose service and host disk space."""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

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
        # Compose versions may emit one JSON object per line.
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
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            if not 200 <= response.status < 300:
                raise RuntimeError(f"Webhook returned HTTP {response.status}.")
    except (urllib.error.URLError, TimeoutError) as error:
        raise RuntimeError("Could not deliver PIL operations webhook alert.") from error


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
    if not 1 <= threshold <= 100:
        print("PIL_DISK_ALERT_THRESHOLD_PERCENT must be between 1 and 100.", file=sys.stderr)
        return 2

    try:
        rows = compose_services(repo)
        incidents = inspect_services(rows)
    except (OSError, subprocess.SubprocessError, RuntimeError) as error:
        incidents = [str(error)]

    usage = shutil.disk_usage(repo)
    disk_percent = int(usage.used * 100 / usage.total) if usage.total else 100
    if disk_percent >= threshold:
        incidents.append(f"repository filesystem usage is {disk_percent}% (threshold {threshold}%)")

    try:
        previous = json.loads(state_path.read_text(encoding="utf-8")).get("incidents", [])
    except FileNotFoundError:
        previous = []
    except (OSError, json.JSONDecodeError, AttributeError):
        previous = []

    webhook = os.environ.get("PIL_BACKUP_ALERT_WEBHOOK_URL", "").strip()
    if incidents != previous:
        if incidents:
            message = "PIL operations alert: " + "; ".join(incidents)
        else:
            message = "PIL operations recovered: all Compose services are healthy and disk usage is below threshold."
        if webhook:
            try:
                send_alert(webhook, message)
            except RuntimeError as error:
                print(str(error), file=sys.stderr)
                return 1
        elif incidents:
            print("PIL_BACKUP_ALERT_WEBHOOK_URL is not configured; no external alert sent.", file=sys.stderr)
        write_state(state_path, incidents)

    if incidents:
        print("PIL operations unhealthy: " + "; ".join(incidents), file=sys.stderr)
        return 1
    print(f"PIL operations healthy; all {len(EXPECTED_SERVICES)} Compose services running/healthy; disk {disk_percent}%.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
