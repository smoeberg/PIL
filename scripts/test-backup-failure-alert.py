#!/usr/bin/env python3
import json
import os
import socket
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

script = Path(__file__).with_name("send-backup-failure-alert.py")
received = {}
response_statuses = [204]
request_count = 0


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        global request_count
        request_count += 1
        received["path"] = self.path
        received["content_type"] = self.headers.get("Content-Type")
        received["body"] = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        status = response_statuses.pop(0) if response_statuses else 204
        if status is None:
            # Simulate a peer dropping an established connection before it
            # sends an HTTP response (RemoteDisconnected on the client).
            self.close_connection = True
            self.connection.shutdown(socket.SHUT_RDWR)
            self.connection.close()
            return
        self.send_response(status)
        self.end_headers()

    def log_message(self, *_args):
        pass


server = HTTPServer(("127.0.0.1", 0), Handler)
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    env = os.environ.copy()
    env["PIL_BACKUP_ALERT_WEBHOOK_URL"] = f"http://127.0.0.1:{server.server_port}/alerts"
    result = subprocess.run(
        [sys.executable, str(script), "pil-backup-health.service"],
        env=env, text=True, capture_output=True, check=False,
    )
    assert result.returncode == 0, result.stderr
    assert received == {
        "path": "/alerts",
        "content_type": "application/json",
        "body": {"text": "PIL backup alert: systemd unit pil-backup-health.service failed."},
    }, received
    assert request_count == 1, request_count

    # A transient server error must be retried, then accepted as delivered.
    received.clear()
    response_statuses[:] = [503, 204]
    request_count = 0
    result = subprocess.run(
        [sys.executable, str(script), "pil-backup.service"],
        env=env, text=True, capture_output=True, check=False,
    )
    assert result.returncode == 0, result.stderr
    assert request_count == 2, request_count
    assert "attempt 2" in result.stdout, result.stdout
    assert received["body"] == {"text": "PIL backup alert: systemd unit pil-backup.service failed."}

    # A dropped connection must also be retried, not terminate the sender.
    received.clear()
    response_statuses[:] = [None, 204]
    request_count = 0
    result = subprocess.run(
        [sys.executable, str(script), "pil-backup-retention.service"],
        env=env, text=True, capture_output=True, check=False,
    )
    assert result.returncode == 0, result.stderr
    assert request_count == 2, request_count
    assert "attempt 2" in result.stdout, result.stdout
    assert received["body"] == {
        "text": "PIL backup alert: systemd unit pil-backup-retention.service failed."
    }

    missing = env.copy()
    missing.pop("PIL_BACKUP_ALERT_WEBHOOK_URL")
    result = subprocess.run(
        [sys.executable, str(script), "pil-backup.service"],
        env=missing, text=True, capture_output=True, check=False,
    )
    assert result.returncode == 0 and "not configured" in result.stderr

    insecure = env.copy()
    insecure["PIL_BACKUP_ALERT_WEBHOOK_URL"] = "http://example.com/hook"
    result = subprocess.run(
        [sys.executable, str(script), "pil-backup.service"],
        env=insecure, text=True, capture_output=True, check=False,
    )
    assert result.returncode == 2 and "HTTPS" in result.stderr
finally:
    server.shutdown()
    thread.join(timeout=2)
    server.server_close()

print("Backup failure webhook alert tests passed.")
