#!/usr/bin/env python3
"""Send a minimal, secret-free PIL systemd failure notification to a webhook."""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def main() -> int:
    if len(sys.argv) != 2 or not sys.argv[1]:
        print("Usage: send-backup-failure-alert.py FAILED_SYSTEMD_UNIT", file=sys.stderr)
        return 2

    url = os.environ.get("PIL_BACKUP_ALERT_WEBHOOK_URL", "").strip()
    if not url:
        print("PIL_BACKUP_ALERT_WEBHOOK_URL is not configured; no webhook alert sent.", file=sys.stderr)
        return 0

    parsed = urllib.parse.urlparse(url)
    local_test = parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    if parsed.scheme != "https" and not (parsed.scheme == "http" and local_test):
        print("Backup alert webhook must use HTTPS.", file=sys.stderr)
        return 2
    if not parsed.netloc:
        print("Backup alert webhook URL is invalid.", file=sys.stderr)
        return 2

    payload = json.dumps(
        {"text": f"PIL backup alert: systemd unit {sys.argv[1]} failed."}
    ).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            if not 200 <= response.status < 300:
                raise RuntimeError(f"Webhook returned HTTP {response.status}")
    except (urllib.error.URLError, TimeoutError, RuntimeError) as error:
        print("Could not deliver PIL backup failure alert (network or HTTP error).", file=sys.stderr)
        return 1

    print(f"Delivered PIL backup failure alert for {sys.argv[1]}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
