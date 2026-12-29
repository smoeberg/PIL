from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest

from evaluate_context import _match_times, evaluate, load_manifest


def write_json(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value), encoding="utf-8")


class ContextBenchmarkTests(unittest.TestCase):
    def test_time_matching_maximizes_one_to_one_matches(self) -> None:
        result = _match_times([0.0, 0.09], [0.08, 0.17], 0.1)
        self.assertEqual(result["truePositives"], 2)
        self.assertEqual(result["falsePositives"], 0)
        self.assertEqual(result["falseNegatives"], 0)

    def make_dataset(self, root: Path, *, abstain: bool = False) -> Path:
        entries = []
        for split, group in (("train", "p1"), ("validation", "p2"), ("test", "p3")):
            prediction = {
                "pm2s": {"beatGrid": {
                    "status": "ABSTAINED" if abstain else "AVAILABLE",
                    "reason": "INSUFFICIENT_BEAT_ANCHORS" if abstain else None,
                    "beatTimesSeconds": [] if abstain else [0.0, 0.5, 1.0, 1.5],
                    "downbeatTimesSeconds": [] if abstain else [0.0, 1.0],
                }},
                "alignment": {
                    "status": "ABSTAINED" if abstain else "ALIGNED",
                    "reason": "TRANSCRIPTION_CONFIDENCE_UNAVAILABLE" if abstain else None,
                    "matches": [] if abstain else [
                        {"scoreEventId": "s1", "performanceEventId": "p1"},
                        {"scoreEventId": "s2", "performanceEventId": "p2"},
                    ],
                    "missedScoreEventIds": [], "extraPerformanceEventIds": [],
                },
            }
            reference = {
                "beatsSeconds": [0.0, 0.5, 1.0, 1.5],
                "downbeatsSeconds": [0.0, 1.0],
                "alignment": {
                    "matches": [
                        {"scoreEventId": "s1", "performanceEventId": "p1"},
                        {"scoreEventId": "s2", "performanceEventId": "p2"},
                    ],
                    "missedScoreEventIds": [], "extraPerformanceEventIds": [],
                },
            }
            write_json(root / f"pred-{split}.json", prediction)
            write_json(root / f"ref-{split}.json", reference)
            entries.append({
                "id": split, "group_id": group, "split": split,
                "prediction": f"pred-{split}.json", "reference": f"ref-{split}.json",
            })
        manifest = root / "context-manifest.jsonl"
        manifest.write_text("\n".join(json.dumps(item) for item in entries) + "\n", encoding="utf-8")
        return manifest

    def test_exact_predictions_score_perfectly(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            manifest = self.make_dataset(Path(directory))
            report = evaluate(load_manifest(manifest), bootstrap_samples=100)
        self.assertEqual(report["status"], "metrics-produced-not-a-go-decision")
        for split in ("train", "validation", "test"):
            self.assertEqual(report["splits"][split]["pm2sBeats"]["f1"], 1.0)
            self.assertEqual(report["splits"][split]["pm2sDownbeats"]["f1"], 1.0)
            self.assertEqual(report["splits"][split]["scoreAlignment"]["f1"], 1.0)
        self.assertEqual(report["splits"]["test"]["clusterBootstrap95"]["scoreAlignmentF1"]["status"], "insufficient-performers")

    def test_abstention_is_counted_as_missing_evidence(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            manifest = self.make_dataset(Path(directory), abstain=True)
            report = evaluate(load_manifest(manifest), bootstrap_samples=100)
        test = report["splits"]["test"]
        self.assertEqual(test["pm2sBeats"]["falseNegatives"], 4)
        self.assertEqual(test["pm2sBeats"]["f1"], 0.0)
        self.assertEqual(test["scoreAlignment"]["falseNegatives"], 2)
        self.assertEqual(test["scoreAlignment"]["f1"], 0.0)
        self.assertEqual(test["abstentions"]["alignment"], 1)
        self.assertIn("alignment:TRANSCRIPTION_CONFIDENCE_UNAVAILABLE", report["abstentionCountsByReason"])

    def test_manifest_rejects_performer_leakage(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            manifest = self.make_dataset(root)
            lines = manifest.read_text(encoding="utf-8").splitlines()
            first = json.loads(lines[0])
            second = json.loads(lines[1])
            second["group_id"] = first["group_id"]
            lines[1] = json.dumps(second)
            manifest.write_text("\n".join(lines), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "performer leakage"):
                load_manifest(manifest)

    def test_manifest_rejects_path_escape(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            manifest = self.make_dataset(root)
            lines = manifest.read_text(encoding="utf-8").splitlines()
            item = json.loads(lines[0])
            item["prediction"] = "../outside.json"
            lines[0] = json.dumps(item)
            manifest.write_text("\n".join(lines), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "escapes"):
                load_manifest(manifest)


if __name__ == "__main__":
    unittest.main()
