#!/usr/bin/env python3
import importlib.util
import os
import tempfile
from pathlib import Path
from unittest.mock import patch

script = Path(__file__).with_name("pil_disk_monitor.py")
spec = importlib.util.spec_from_file_location("pil_disk_monitor", script)
monitor = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(monitor)

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    mount_a = root / "mount-a"
    mount_b = root / "mount-b"
    mount_a.mkdir()
    mount_b.mkdir()
    with patch.dict(os.environ, {"PIL_MONITOR_FILESYSTEM_PATHS": f"{mount_a}{os.pathsep}{mount_b}"}), patch.object(
        monitor.subprocess, "run",
        return_value=type("Result", (), {"returncode": 0, "stdout": str(mount_a), "stderr": ""})(),
    ):
        paths, problems = monitor.monitored_storage_paths(root)
        assert not problems
        assert paths == [root.resolve(), mount_a.resolve(), mount_b.resolve()]

    usage = type("Usage", (), {"used": 95, "total": 100})()
    stats = type("Stats", (), {"f_files": 100, "f_ffree": 5})()
    with patch.object(monitor.shutil, "disk_usage", return_value=usage), patch.object(
        monitor.os, "statvfs", return_value=stats
    ):
        incidents, summaries = monitor.inspect_storage([mount_a], 90, 90)
        assert len(incidents) == 2, incidents
        assert "disk usage is 95%" in incidents[0]
        assert "inode usage is 95%" in incidents[1]
        assert summaries == [f"{mount_a}: disk 95%, inodes 95%"]

    missing = root / "missing"
    incidents, summaries = monitor.inspect_storage([missing], 90, 90)
    assert incidents == [f"storage path unavailable: {missing}"]
    assert summaries == []

    with patch.object(monitor.shutil, "disk_usage", side_effect=PermissionError), patch.object(
        monitor.os, "statvfs", return_value=stats
    ):
        incidents, _ = monitor.inspect_storage([mount_a], 90, 90)
        assert incidents == [f"storage path inaccessible: {mount_a}"]

    with patch.object(monitor.shutil, "disk_usage", return_value=usage), patch.object(
        monitor.os, "statvfs", return_value=stats
    ):
        incidents, summaries = monitor.inspect_storage([mount_a, mount_b], 90, 90)
        assert len(incidents) == 2
        assert len(summaries) == 1, "same filesystem must only be reported once"

print("PIL disk and inode monitor tests passed.")
