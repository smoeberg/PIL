#!/usr/bin/env python3
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

script = Path(__file__).with_name("check-pil-operations.py")
spec = importlib.util.spec_from_file_location("pil_operations_monitor", script)
monitor = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(monitor)

healthy = [
    {"Service": service, "Name": service + "-1", "State": "running", "Health": "healthy"}
    for service in monitor.EXPECTED_SERVICES
]
assert monitor.inspect_services(healthy) == []
unhealthy = [row.copy() for row in healthy]
unhealthy[1]["Health"] = "unhealthy"
unhealthy.pop()
problems = monitor.inspect_services(unhealthy)
assert any("api-1: health=unhealthy" in item for item in problems)
assert any("web: no container" in item for item in problems)
stopped = [row.copy() for row in healthy]
stopped[0]["State"] = "exited"
assert any("postgres-1: state=exited" in item for item in monitor.inspect_services(stopped))

queue_health = {
    "invitation": {"deadLetters": 2, "expiredLeases": 1, "oldestPendingAgeSeconds": 1200},
    "organizationInvitation": {"deadLetters": 0, "expiredLeases": 0, "oldestPendingAgeSeconds": 0},
}
with patch.object(
    monitor.subprocess, "run",
    return_value=subprocess.CompletedProcess(args=["docker"], returncode=0, stdout=json.dumps(queue_health), stderr=""),
) as query:
    queue_problems = monitor.inspect_mail_queues(Path("/srv/pil"), 900)
    assert queue_problems == [
        "invitation mail: dead letters present",
        "invitation mail: expired processing lease(s) present",
        "invitation mail: oldest due message exceeds 900s",
    ]
    command = query.call_args.args[0]
    assert command[:5] == ["docker", "compose", "-f", "/srv/pil/docker-compose.yml", "exec"]
    assert "postgres" in command and "psql" in command

healthy_queues = {
    "invitation": {"deadLetters": 0, "expiredLeases": 0, "oldestPendingAgeSeconds": 899},
    "organizationInvitation": {"deadLetters": 0, "expiredLeases": 0, "oldestPendingAgeSeconds": 0},
}
with patch.object(
    monitor.subprocess, "run",
    return_value=subprocess.CompletedProcess(args=["docker"], returncode=0, stdout=json.dumps(healthy_queues), stderr=""),
):
    assert monitor.inspect_mail_queues(Path("/srv/pil"), 900) == []

with patch.object(
    monitor.subprocess, "run",
    return_value=subprocess.CompletedProcess(args=["docker"], returncode=1, stdout="", stderr="database unavailable"),
):
    try:
        monitor.inspect_mail_queues(Path("/srv/pil"), 900)
    except RuntimeError as error:
        assert "existing PostgreSQL service" in str(error)
    else:
        raise AssertionError("mail queue query failures must be surfaced")

received = []
class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        received.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        self.send_response(204)
        self.end_headers()
    def log_message(self, *_args):
        pass

server = HTTPServer(("127.0.0.1", 0), Handler)
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    monitor.send_alert(f"http://127.0.0.1:{server.server_port}/hook", "PIL test alert")
    assert received == [{"text": "PIL test alert"}]

    # A peer can accept the TCP connection and then close it before sending
    # an HTTP response. The monitor must retry rather than lose the alert.
    dropped_attempts = []
    retry_received = []
    class DropFirstHandler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = self.rfile.read(int(self.headers["Content-Length"]))
            dropped_attempts.append(body)
            if len(dropped_attempts) == 1:
                self.connection.shutdown(2)
                self.connection.close()
                self.close_connection = True
                return
            retry_received.append(json.loads(body))
            self.send_response(204)
            self.end_headers()
        def log_message(self, *_args):
            pass

    retry_server = HTTPServer(("127.0.0.1", 0), DropFirstHandler)
    retry_thread = threading.Thread(target=retry_server.serve_forever, daemon=True)
    retry_thread.start()
    try:
        with patch.object(monitor.time, "sleep"):
            monitor.send_alert(f"http://127.0.0.1:{retry_server.server_port}/hook", "retry alert")
        assert len(dropped_attempts) == 2
        assert retry_received == [{"text": "retry alert"}]
    finally:
        retry_server.shutdown()
        retry_thread.join(timeout=2)
        retry_server.server_close()

    with tempfile.TemporaryDirectory() as directory:
        state = Path(directory) / "nested" / "state.json"
        monitor.write_state(state, ["api unhealthy"])
        assert json.loads(state.read_text()) == {"incidents": ["api unhealthy"]}
        assert (state.stat().st_mode & 0o777) == 0o600

    with tempfile.TemporaryDirectory() as directory:
        state = Path(directory) / "state.json"
        env = {
            "PIL_REPOSITORY_ROOT": directory,
            "PIL_OPERATIONS_MONITOR_STATE": str(state),
            "PIL_DISK_ALERT_THRESHOLD_PERCENT": "90",
            "PIL_MAIL_QUEUE_AGE_THRESHOLD_SECONDS": "900",
        }
        with patch.dict(os.environ, env, clear=False):
            os.environ.pop("PIL_BACKUP_ALERT_WEBHOOK_URL", None)
            usage = type("Usage", (), {"used": 20, "total": 100})()
            with patch.object(monitor, "compose_services", return_value=unhealthy), \
                 patch.object(monitor, "inspect_mail_queues", return_value=[]), \
                 patch.object(monitor, "monitored_storage_paths", return_value=([Path(directory)], [])), \
                 patch.object(monitor, "inspect_storage", return_value=([], ["storage test summary"])):
                assert monitor.main() == 1
                assert not state.exists()

                os.environ["PIL_BACKUP_ALERT_WEBHOOK_URL"] = f"http://127.0.0.1:{server.server_port}/hook"
                received.clear()
                assert monitor.main() == 1
                assert received == [{"text": "PIL operations alert: api-1: health=unhealthy; web: no container"}]
                assert json.loads(state.read_text()) == {
                    "incidents": ["api-1: health=unhealthy", "web: no container"]
                }
finally:
    server.shutdown()
    thread.join(timeout=2)
    server.server_close()

try:
    monitor.send_alert("http://example.com/hook", "must reject")
except RuntimeError as error:
    assert "HTTPS" in str(error)
else:
    raise AssertionError("non-local HTTP webhook must be rejected")

subprocess.run([sys.executable, str(Path(__file__).with_name("test-pil-disk-monitor.py"))], check=True)

print("PIL operations monitor tests passed.")
