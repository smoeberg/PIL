from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from benchmark_preflight import build_preflight_report


def entry(recording_id: str, split: str, group_id: str, level: str) -> dict:
    return {
        "id": recording_id,
        "split": split,
        "group_id": group_id,
        "audio": f"audio/{recording_id}.wav",
        "reference_midi": f"midi/{recording_id}.mid",
        "instrument": "piano",
        "recording_device": "phone",
        "room": "quiet",
        "repertoire": "fixture",
        "level": level,
        "annotation_uncertainty": "none",
        "provenance": {
            "source": "synthetic-fixture",
            "legal_basis": "synthetic-no-personal-data",
            "retention": "test-only",
            "subject_type": "synthetic",
            "consent_status": "not-applicable",
            "access_approved": True,
            "original_recording": True,
            "reference_midi_qc": {
                "status": "independent",
                "reviewer_id": "fixture",
            },
        },
    }


class BenchmarkPreflightTests(unittest.TestCase):
    def test_ready_requires_three_performers_per_split_and_level_coverage(self) -> None:
        recordings = []
        levels = ["beginner", "intermediate", "advanced"]
        for split in ("train", "validation", "test"):
            for index in range(3):
                recordings.append(
                    entry(
                        f"{split}-{index}",
                        split,
                        f"{split}-performer-{index}",
                        levels[index],
                    )
                )

        report = build_preflight_report(
            Path("dataset/manifest.jsonl"),
            recordings,
            minimum_performers_per_split=3,
        )

        self.assertEqual(report["status"], "ready")
        self.assertEqual(report["recordings"], 9)
        self.assertEqual(report["performers"], 9)
        self.assertEqual(report["missingRequiredLevels"], [])
        self.assertFalse(report["benchmarkMetricsProduced"])

    def test_blocked_reports_missing_performers_and_levels(self) -> None:
        recordings = [
            entry("train-a", "train", "performer-a", "beginner"),
            entry("validation-a", "validation", "performer-b", "beginner"),
            entry("test-a", "test", "performer-c", "beginner"),
        ]

        report = build_preflight_report(
            Path("dataset/manifest.jsonl"),
            recordings,
            minimum_performers_per_split=3,
        )

        self.assertEqual(report["status"], "blocked")
        self.assertEqual(report["missingRequiredLevels"], ["advanced", "intermediate"])
        self.assertEqual(len(report["failures"]), 5)

    def test_report_is_json_serializable(self) -> None:
        report = build_preflight_report(
            Path("manifest.jsonl"),
            [
                entry("a", "train", "p-a", "beginner"),
                entry("b", "validation", "p-b", "intermediate"),
                entry("c", "test", "p-c", "advanced"),
            ],
            minimum_performers_per_split=1,
        )
        self.assertEqual(json.loads(json.dumps(report))["status"], "ready")


if __name__ == "__main__":
    unittest.main()
