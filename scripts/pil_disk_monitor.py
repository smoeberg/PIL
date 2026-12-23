"""Provider-neutral monitoring of PIL and Docker storage filesystems."""
from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path


def monitored_storage_paths(repo: Path) -> tuple[list[Path], list[str]]:
    """Return unique existing paths for the checkout, Docker data-root and explicit mounts."""
    paths: list[Path] = [repo]
    problems: list[str] = []
    try:
        result = subprocess.run(
            ["docker", "info", "--format", "{{.DockerRootDir}}"],
            cwd=repo, text=True, capture_output=True, check=False, timeout=15,
        )
        if result.returncode == 0 and result.stdout.strip():
            paths.append(Path(result.stdout.strip()))
    except (OSError, subprocess.SubprocessError):
        # Compose health checking already reports daemon failures. Avoid duplicate alerts.
        pass

    configured = os.environ.get("PIL_MONITOR_FILESYSTEM_PATHS", "")
    for raw_path in configured.split(os.pathsep):
        value = raw_path.strip()
        if value:
            candidate = Path(value)
            if not candidate.is_absolute():
                problems.append(f"configured storage path is not absolute: {value}")
            else:
                paths.append(candidate)

    unique: list[Path] = []
    seen: set[str] = set()
    for path in paths:
        normalized = str(path.resolve(strict=False))
        if normalized not in seen:
            seen.add(normalized)
            unique.append(Path(normalized))
    return unique, problems


def inspect_storage(paths: list[Path], disk_threshold: int, inode_threshold: int) -> tuple[list[str], list[str]]:
    """Check byte and inode exhaustion for each configured storage filesystem."""
    incidents: list[str] = []
    summaries: list[str] = []
    checked_devices: set[int] = set()
    for path in paths:
        if not path.exists() or not path.is_dir():
            incidents.append(f"storage path unavailable: {path}")
            continue
        try:
            usage = shutil.disk_usage(path)
            stats = os.statvfs(path)
        except OSError:
            incidents.append(f"storage path inaccessible: {path}")
            continue
        try:
            device = path.stat().st_dev
        except OSError:
            incidents.append(f"storage path inaccessible: {path}")
            continue
        if device in checked_devices:
            continue
        checked_devices.add(device)
        disk_percent = int(usage.used * 100 / usage.total) if usage.total else 100
        inode_total = stats.f_files
        inode_used = inode_total - stats.f_ffree if inode_total else 0
        inode_percent = int(inode_used * 100 / inode_total) if inode_total else 0
        summaries.append(f"{path}: disk {disk_percent}%, inodes {inode_percent}%")
        if disk_percent >= disk_threshold:
            incidents.append(f"filesystem {path} disk usage is {disk_percent}% (threshold {disk_threshold}%)")
        if inode_total and inode_percent >= inode_threshold:
            incidents.append(f"filesystem {path} inode usage is {inode_percent}% (threshold {inode_threshold}%)")
    return incidents, summaries
