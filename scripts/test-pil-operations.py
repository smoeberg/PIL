#!/usr/bin/env python3
import importlib.util
import json
import os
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

    with tempfile.TemporaryDirectory() as directory:
        state = Path(directory) / "nested" / "state.json"
        monitor.write_state(state, ["api unhealthy"])
        assert json.loads(state.read_text()) == {"incidents": ["api unhealthy"]}
        assert (state.stat().st_mode & 0o777) == 0o600

    # A missing webhook must not mark an incident as notified. Once configured,
    # the same incident must still trigger delivery and only then advance state.
    with tempfile.TemporaryDirectory() as directory:
        state = Path(directory) / "state.json"
        env = {
            "PIL_REPOSITORY_ROOT": directory,
            "PIL_OPERATIONS_MONITOR_STATE": str(state),
            "PIL_DISK_ALERT_THRESHOLD_PERCENT": "90",
        }
        with patch.dict(os.environ, env, clear=False):
            os.environ.pop("PIL_BACKUP_ALERT_WEBHOOK_URL", None)
            usage = type("Usage", (), {"used": 20, "total": 100})()
            with patch.object(monitor, "compose_services", return_value=unhealthy), \
                 patch.object(monitor.shutil, "disk_usage", return_value=usage):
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

print("PIL operations monitor tests passed.")
