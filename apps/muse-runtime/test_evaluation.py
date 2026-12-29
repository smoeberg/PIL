from __future__ import annotations

import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import evaluate_transcriptions as evaluator
from evaluate_transcriptions import (
    build_evaluation_report,
    calibration_metrics,
    evaluate_recording,
    fit_calibration_model,
    fit_isotonic,
    isotonic_predict,
    parse_runtime_config,
    performer_cluster_bootstrap,
    raw_marginal_feature,
)


def make_event(
    pitch: int,
    start: float,
    end: float,
    score: float | None = 0.8,
) -> dict:
    return {
        "pitch": pitch,
        "startSeconds": start,
        "endSeconds": end,
        "rawCrfEvidence": [] if score is None else [{"rawMarginal": score}],
    }


def make_recording(
    recording_id: str,
    split: str,
    group_id: str,
    *,
    scores: list[float] | None = None,
    labels: list[int] | None = None,
    predicted: int = 2,
    reference: int = 2,
    matched: int = 2,
    level: str = "beginner",
    device: str = "phone",
    noise: str = "quiet",
) -> dict:
    scores = list(scores or [])
    labels = list(labels or [])
    false_positives = predicted - matched
    false_negatives = reference - matched
    precision = matched / (matched + false_positives) if matched + false_positives else 0.0
    recall = matched / (matched + false_negatives) if matched + false_negatives else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {
        "id": recording_id,
        "split": split,
        "group_id": group_id,
        "level": level,
        "recording_device": device,
        "room": f"{noise} room",
        "noise": noise,
        "predictedNotes": predicted,
        "referenceNotes": reference,
        "matchedNotes": matched,
        "falsePositives": false_positives,
        "falseNegatives": false_negatives,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "onsetErrorsSeconds": [0.0] * matched,
        "offsetErrorsSeconds": [0.0] * matched,
        "medianOnsetErrorSeconds": 0.0 if matched else None,
        "medianOffsetErrorSeconds": 0.0 if matched else None,
        "meanOnsetErrorSeconds": 0.0 if matched else None,
        "meanOffsetErrorSeconds": 0.0 if matched else None,
        "rawEvidenceCount": len(scores),
        "rawEvidenceCoverage": len(scores) / predicted if predicted else None,
        "rawEvidenceMissingCount": predicted - len(scores),
        "calibrationScores": scores,
        "calibrationLabels": labels,
        "calibrationLabelCounts": {
            "positive": sum(labels),
            "negative": len(labels) - sum(labels),
            "unscored": predicted - len(labels),
        },
    }


def runtime_metadata() -> dict:
    return {
        "url": "http://127.0.0.1:8001",
        "transkunCommit": "commit-test",
        "transkunCheckpoint": "checkpoint-test",
        "transkunCheckpointSha256": "a" * 64,
        "config": {"device": "cpu", "torch": "2.5.1"},
    }


def matching_tolerances() -> dict[str, float]:
    return {
        "onsetMatchToleranceSeconds": 0.1,
        "onsetCorrectToleranceSeconds": 0.05,
        "offsetCorrectToleranceSeconds": 0.1,
    }


def report_recordings() -> list[dict]:
    return [
        make_recording(
            "train-a", "train", "performer-a",
            scores=[0.1, 0.9], labels=[0, 1],
            level="beginner", device="phone", noise="quiet",
        ),
        make_recording(
            "validation-a", "validation", "performer-b",
            scores=[0.2, 0.8], labels=[1, 0],
            level="advanced", device="computer", noise="noisy",
        ),
        make_recording(
            "test-a", "test", "performer-c",
            scores=[0.3, 0.7], labels=[0, 1],
            level="beginner", device="phone", noise="noisy",
        ),
    ]


class RuntimeRequestAuthenticationTests(unittest.TestCase):
    def test_transcribe_sends_runtime_api_key_header(self) -> None:
        class FakeResponse:
            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc_value, traceback):
                return False

            def read(self):
                return json.dumps({
                    "schema": "pil.transkun-performance-midi",
                    "version": 1,
                    "events": [],
                }).encode("utf-8")

        with tempfile.TemporaryDirectory() as directory:
            audio_path = Path(directory) / "performance.wav"
            audio_path.write_bytes(b"test-audio")
            with patch("evaluate_transcriptions.urllib.request.urlopen", return_value=FakeResponse()) as urlopen:
                result = evaluator.transcribe(
                    "http://127.0.0.1:8001/",
                    audio_path,
                    12,
                    "test-runtime-secret",
                )

        request = urlopen.call_args.args[0]
        self.assertEqual(request.full_url, "http://127.0.0.1:8001/v1/transcribe")
        self.assertEqual(request.get_header("X-api-key"), "test-runtime-secret")
        self.assertEqual(urlopen.call_args.kwargs["timeout"], 12)
        self.assertEqual(result["events"], [])


class TranscriptionEvaluationTests(unittest.TestCase):
    def test_raw_feature_uses_conservative_minimum_across_merged_intervals(self) -> None:
        event = {
            "rawCrfEvidence": [
                {"rawMarginal": 0.81},
                {"rawMarginal": 0.64},
                {"rawMarginal": 0.72},
            ],
        }
        self.assertEqual(raw_marginal_feature(event), 0.64)

    def test_matching_labels_note_accuracy_and_counts_false_positives(self) -> None:
        predicted = [
            {
                "pitch": 60, "startSeconds": 0.02, "endSeconds": 0.55,
                "rawCrfEvidence": [{"rawMarginal": 0.8}, {"rawMarginal": 0.7}],
            },
            {
                "pitch": 62, "startSeconds": 1.0, "endSeconds": 1.3,
                "rawCrfEvidence": [{"rawMarginal": 0.4}],
            },
            {
                "pitch": 65, "startSeconds": 3.0, "endSeconds": 3.4,
                "rawCrfEvidence": [{"rawMarginal": 0.9}],
            },
        ]
        reference = [
            {"pitch": 60, "startSeconds": 0.0, "endSeconds": 0.5},
            {"pitch": 62, "startSeconds": 1.0, "endSeconds": 1.5},
        ]

        result = evaluate_recording(predicted, reference, 0.1, 0.05, 0.1)

        self.assertEqual(result["matchedNotes"], 2)
        self.assertEqual(result["falsePositives"], 1)
        self.assertEqual(result["falseNegatives"], 0)
        self.assertEqual(result["calibrationLabels"], [1, 0, 0])
        self.assertEqual(result["calibrationScores"], [0.7, 0.4, 0.9])
        self.assertAlmostEqual(result["precision"], 2 / 3)
        self.assertEqual(result["rawEvidenceCoverage"], 1.0)

    def test_transcription_match_and_calibration_label_are_not_conflated(self) -> None:
        predicted = [
            make_event(60, 0.08, 0.8, 0.8),
            make_event(62, 1.0, 1.2, 0.4),
            make_event(65, 3.0, 3.4, None),
        ]
        reference = [
            {"pitch": 60, "startSeconds": 0.0, "endSeconds": 0.5},
            {"pitch": 67, "startSeconds": 2.0, "endSeconds": 2.5},
        ]

        result = evaluate_recording(predicted, reference, 0.1, 0.05, 0.1)

        self.assertEqual(result["matchedNotes"], 1)
        self.assertEqual(result["falsePositives"], 2)
        self.assertEqual(result["falseNegatives"], 1)
        self.assertAlmostEqual(result["precision"], 1 / 3)
        self.assertAlmostEqual(result["recall"], 1 / 2)
        self.assertEqual(result["calibrationLabels"], [0, 0])
        self.assertEqual(
            result["calibrationLabelCounts"],
            {"positive": 0, "negative": 2, "unscored": 1},
        )
        self.assertEqual(result["rawEvidenceCount"], 2)
        self.assertEqual(result["rawEvidenceMissingCount"], 1)
        self.assertAlmostEqual(result["meanOnsetErrorSeconds"], 0.08)
        self.assertAlmostEqual(result["meanOffsetErrorSeconds"], 0.3)

    def test_zero_predicted_notes_has_undefined_evidence_coverage(self) -> None:
        result = evaluate_recording([], [], 0.1, 0.05, 0.1)

        self.assertEqual(result["predictedNotes"], 0)
        self.assertIsNone(result["rawEvidenceCoverage"])
        self.assertEqual(result["rawEvidenceCount"], 0)

    def test_isotonic_fit_is_monotonic_and_exports_brier_and_ece(self) -> None:
        scores = [0.1, 0.2, 0.3, 0.4]
        labels = [0, 1, 0, 1]
        model = fit_isotonic(scores, labels)
        predictions = [isotonic_predict(score, model) for score in scores]

        self.assertEqual(predictions, sorted(predictions))
        metrics = calibration_metrics(predictions, labels)
        self.assertEqual(metrics["count"], 4)
        self.assertIsNotNone(metrics["brier"])
        self.assertIsNotNone(metrics["ece"])


class EvaluationReportTests(unittest.TestCase):
    def test_calibration_fit_uses_train_only(self) -> None:
        recordings = report_recordings()
        with patch("evaluate_transcriptions.fit_isotonic", wraps=fit_isotonic) as fit:
            output, model = build_evaluation_report(
                recordings,
                runtime=runtime_metadata(),
                matching=matching_tolerances(),
                minimum_calibration_events=2,
                bootstrap_iterations=5,
                manifest_sha256="manifest-test-hash",
            )

        self.assertIsNotNone(model)
        fit.assert_called_once()
        self.assertEqual(fit.call_args.args[0], [0.1, 0.9])
        self.assertEqual(fit.call_args.args[1], [0, 1])
        self.assertEqual(output["calibration"]["fitSplit"], "train")
        self.assertEqual(output["calibration"]["trainingEvents"], 2)
        self.assertEqual(output["calibrationProtocol"]["fitSplit"], "train")
        self.assertEqual(output["calibrationProtocol"]["evaluationSplits"], ["validation", "test"])
        self.assertTrue(output["calibrationProtocol"]["trainingMetricsExcludedFromCalibrationEvaluation"])
        self.assertNotIn("isotonicCalibrationEvaluationOnly", output["splits"]["train"])
        self.assertIn("isotonicCalibrationEvaluationOnly", output["splits"]["validation"])
        self.assertIn("isotonicCalibrationEvaluationOnly", output["splits"]["test"])
        train_bootstrap_metrics = output["splits"]["train"]["performerClusterBootstrap95"]["metrics"]
        held_out_bootstrap_metrics = output["splits"]["validation"]["performerClusterBootstrap95"]["metrics"]
        self.assertNotIn("calibratedBrier", train_bootstrap_metrics)
        self.assertNotIn("calibratedEce", train_bootstrap_metrics)
        self.assertIn("calibratedBrier", held_out_bootstrap_metrics)
        self.assertIn("calibratedEce", held_out_bootstrap_metrics)

    def test_validation_and_test_cannot_rescue_insufficient_training_data(self) -> None:
        with patch("evaluate_transcriptions.fit_isotonic") as fit:
            model, status, info = fit_calibration_model(report_recordings(), minimum_events=3)

        self.assertIsNone(model)
        self.assertEqual(status, "insufficient-training-events")
        self.assertEqual(info["trainingEvents"], 2)
        fit.assert_not_called()

    def test_performer_leakage_is_rejected_before_calibration(self) -> None:
        recordings = report_recordings()
        recordings[2]["group_id"] = "performer-a"
        with patch("evaluate_transcriptions.fit_isotonic") as fit:
            with self.assertRaisesRegex(ValueError, "multiple splits"):
                build_evaluation_report(
                    recordings,
                    runtime=runtime_metadata(),
                    matching=matching_tolerances(),
                    minimum_calibration_events=2,
                    bootstrap_iterations=5,
                )
        fit.assert_not_called()
        with self.assertRaisesRegex(ValueError, "multiple splits"):
            performer_cluster_bootstrap(recordings, iterations=2)

    def test_performer_bootstrap_is_deterministic_and_uses_clusters(self) -> None:
        recordings = [
            make_recording("a1", "train", "performer-a", matched=2),
            make_recording("a2", "train", "performer-a", matched=1),
            make_recording("b1", "train", "performer-b", matched=0),
        ]

        first = performer_cluster_bootstrap(
            recordings, metrics=("f1", "rawEvidenceCoverage"), iterations=100, seed=42
        )
        second = performer_cluster_bootstrap(
            list(reversed(recordings)), metrics=("f1", "rawEvidenceCoverage"), iterations=100, seed=42
        )

        self.assertEqual(first, second)
        self.assertEqual(first["unit"], "group_id")
        self.assertEqual(first["performers"], 2)
        self.assertEqual(first["recordings"], 3)
        self.assertIn("f1", first["metrics"])
        self.assertIn("rawEvidenceCoverage", first["metrics"])

        empty = performer_cluster_bootstrap([], iterations=2)
        self.assertEqual(empty["status"], "empty")
        self.assertEqual(empty["metrics"]["f1"]["count"], 0)
        self.assertIsNone(empty["metrics"]["f1"]["mean"])
        self.assertIsNone(empty["metrics"]["f1"]["observed"])

        single = performer_cluster_bootstrap(recordings[:1], iterations=2)
        self.assertEqual(single["status"], "insufficient-performers")
        self.assertIsNone(single["metrics"]["f1"]["lower95"])
        self.assertIsNone(single["metrics"]["f1"]["upper95"])

    def test_zero_prediction_split_does_not_report_perfect_evidence_coverage(self) -> None:
        recordings = report_recordings()
        for item in recordings:
            item["predictedNotes"] = 0
            item["referenceNotes"] = 1
            item["matchedNotes"] = 0
            item["falsePositives"] = 0
            item["falseNegatives"] = 1
            item["rawEvidenceCount"] = 0
            item["rawEvidenceMissingCount"] = 0
            item["rawEvidenceCoverage"] = None
            item["calibrationScores"] = []
            item["calibrationLabels"] = []
            item["precision"] = 0.0
            item["recall"] = 0.0
            item["f1"] = 0.0
            item["onsetErrorsSeconds"] = []
            item["offsetErrorsSeconds"] = []

        output, _ = build_evaluation_report(
            recordings,
            runtime=runtime_metadata(),
            matching=matching_tolerances(),
            minimum_calibration_events=2,
            bootstrap_iterations=5,
        )

        for split in ("train", "validation", "test"):
            report = output["splits"][split]
            self.assertIsNone(report["rawEvidenceCoverage"])
            bootstrap = report["performerClusterBootstrap95"]["metrics"]["rawEvidenceCoverage"]
            self.assertIsNone(bootstrap["observed"])
            self.assertEqual(bootstrap["count"], 0)

    def test_report_is_deterministic_and_contains_subgroups_and_provenance(self) -> None:
        recordings = report_recordings()
        del recordings[1]["noise"]
        first, _ = build_evaluation_report(
            recordings,
            runtime=runtime_metadata(),
            matching=matching_tolerances(),
            minimum_calibration_events=2,
            bootstrap_iterations=10,
            manifest_sha256="manifest-test-hash",
        )
        second, _ = build_evaluation_report(
            list(reversed(recordings)),
            runtime=runtime_metadata(),
            matching=matching_tolerances(),
            minimum_calibration_events=2,
            bootstrap_iterations=10,
            manifest_sha256="manifest-test-hash",
        )

        self.assertEqual(
            json.dumps(first, sort_keys=True, allow_nan=False),
            json.dumps(second, sort_keys=True, allow_nan=False),
        )
        self.assertEqual(first["evaluatorVersion"], "1.1.0")
        self.assertEqual(first["manifestSha256"], "manifest-test-hash")
        self.assertEqual(first["runtime"]["metadataStatus"], "complete")
        self.assertEqual(first["runtime"]["transkunCommit"], "commit-test")
        self.assertIn("transcriptionMatch", first["metricDefinitions"])
        self.assertIn("calibrationLabel", first["metricDefinitions"])
        self.assertIn("byLevel", first["splits"]["test"])
        self.assertIn("beginner", first["splits"]["test"]["byLevel"])
        self.assertIn("byRecordingDevice", first["splits"]["validation"])
        self.assertIn("computer", first["splits"]["validation"]["byRecordingDevice"])
        self.assertIn("byNoiseCondition", first["splits"]["test"])
        self.assertIn("noisy", first["splits"]["test"]["byNoiseCondition"])
        self.assertIn("noisy room", first["splits"]["validation"]["byNoiseCondition"])
        self.assertEqual(
            first["splits"]["test"]["performerClusterBootstrap95"]["unit"],
            "group_id",
        )

    def test_main_writes_byte_deterministic_report(self) -> None:
        predicted = [make_event(60, 0.0, 0.5, 0.8)]
        reference = [{"pitch": 60, "startSeconds": 0.0, "endSeconds": 0.5}]
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            entries = []
            for split in ("train", "validation", "test"):
                audio = f"audio/{split}.wav"
                reference_midi = f"midi/{split}.mid"
                for relative in (audio, reference_midi):
                    path = root / relative
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(b"synthetic fixture")
                entries.append({
                    "id": f"{split}-a",
                    "split": split,
                    "group_id": f"performer-{split}",
                    "audio": audio,
                    "reference_midi": reference_midi,
                    "instrument": "synthetic piano",
                    "recording_device": "phone",
                    "room": "quiet",
                    "noise": "quiet",
                    "repertoire": "synthetic fixture",
                    "level": "beginner",
                    "annotation_uncertainty": "none-synthetic-fixture",
                    "provenance": {
                        "source": "synthetic-fixture",
                        "subject_type": "synthetic",
                        "consent_status": "not-applicable",
                        "legal_basis": "synthetic-no-personal-data",
                        "access_approved": True,
                        "retention": "test-fixture-only",
                        "original_recording": True,
                        "reference_midi_qc": {
                            "status": "independent",
                            "reviewer_id": "synthetic-reviewer",
                        },
                    },
                })
            manifest = root / "manifest.jsonl"
            manifest.write_text(
                "\n".join(json.dumps(entry) for entry in entries) + "\n",
                encoding="utf-8",
            )
            output_bytes = []
            for filename in ("first.json", "second.json"):
                output = root / filename
                argv = [
                    "evaluate_transcriptions.py",
                    "--manifest", str(manifest),
                    "--output", str(output),
                    "--runtime-config", '{"device":"cpu"}',
                    "--transkun-commit", "commit-test",
                    "--transkun-checkpoint", "checkpoint-test",
                    "--transkun-checkpoint-sha256", "a" * 64,
                    "--bootstrap-iterations", "5",
                ]
                with (
                    patch("sys.argv", argv),
                    patch.dict("os.environ", {"PIL_RUNTIME_API_KEY": "test-runtime-secret"}),
                    patch.object(evaluator, "transcribe", return_value={"events": predicted}),
                    patch.object(evaluator, "reference_events", return_value=reference),
                    patch("builtins.print"),
                ):
                    evaluator.main()
                output_bytes.append(output.read_bytes())

            self.assertEqual(output_bytes[0], output_bytes[1])
            report = json.loads(output_bytes[0])
            self.assertEqual(
                report["manifestSha256"],
                hashlib.sha256(manifest.read_bytes()).hexdigest(),
            )
            self.assertEqual(report["runtime"]["metadataStatus"], "complete")
            self.assertEqual(report["dataset"]["splits"], {"train": 1, "validation": 1, "test": 1})

    def test_runtime_config_redacts_sensitive_values(self) -> None:
        self.assertEqual(parse_runtime_config(""), {})
        config = parse_runtime_config(
            '{"device":"cpu","apiKey":"do-not-print","nested":{"token":"also-secret"}}'
        )

        self.assertEqual(config["device"], "cpu")
        self.assertEqual(config["apiKey"], "[redacted]")
        self.assertEqual(config["nested"]["token"], "[redacted]")
        self.assertNotIn("do-not-print", json.dumps(config))
        self.assertNotIn("also-secret", json.dumps(config))


if __name__ == "__main__":
    unittest.main()
