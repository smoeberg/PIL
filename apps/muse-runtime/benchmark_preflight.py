#!/usr/bin/env python3
"""Preflight a private Muse benchmark dataset before an evaluation run.

This command validates the manifest contract and applies the Phase 2 dataset
readiness gates. It does not transcribe audio and it never reports benchmark
quality metrics.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from manifest import load_manifest


def build_preflight_report(
    manifest_path: Path,
    recordings: list[dict[str, Any]],
    *,
    minimum_performers_per_split: int = 3,
) -> dict[str, Any]:
    if minimum_performers_per_split <= 0:
        raise ValueError("minimum_performers_per_split must be positive")

    split_report: dict[str, dict[str, Any]] = {}
    failures: list[str] = []

    for split in ("train", "validation", "test"):
        subset = [item for item in recordings if item["split"] == split]
        performers = sorted({item["group_id"] for item in subset})
        levels = sorted({item["level"] for item in subset})
        devices = sorted({item["recording_device"] for item in subset})
        if len(performers) < minimum_performers_per_split:
            failures.append(
                f"{split} has {len(performers)} performer groups; "
                f"minimum is {minimum_performers_per_split}"
            )
        split_report[split] = {
            "recordings": len(subset),
            "performers": len(performers),
            "performerGroups": performers,
            "levels": levels,
            "recordingDevices": devices,
        }

    all_levels = {item["level"] for item in recordings}
    expected_levels = {"beginner", "intermediate", "advanced"}
    missing_levels = sorted(expected_levels - all_levels)
    if missing_levels:
        failures.append(
            "dataset is missing level coverage: " + ", ".join(missing_levels)
        )

    report = {
        "schema": "pil.muse-benchmark-preflight-report",
        "version": 1,
        "status": "ready" if not failures else "blocked",
        "manifest": str(manifest_path),
        "recordings": len(recordings),
        "performers": len({item["group_id"] for item in recordings}),
        "minimumPerformersPerSplit": minimum_performers_per_split,
        "levelCoverage": sorted(all_levels),
        "missingRequiredLevels": missing_levels,
        "splits": split_report,
        "failures": failures,
        "benchmarkMetricsProduced": False,
    }
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--minimum-performers-per-split", type=int, default=3)
    args = parser.parse_args()

    try:
        recordings = load_manifest(args.manifest, check_files=True)
        report = build_preflight_report(
            args.manifest,
            recordings,
            minimum_performers_per_split=args.minimum_performers_per_split,
        )
    except (OSError, ValueError) as exc:
        parser.error(str(exc))

    serialized = json.dumps(report, indent=2, sort_keys=True) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(serialized, encoding="utf-8")
    print(serialized, end="")

    if report["status"] != "ready":
        raise SystemExit(2)


if __name__ == "__main__":
    main()
