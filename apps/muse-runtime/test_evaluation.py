from __future__ import annotations

import unittest

from evaluate_transcriptions import (
    calibration_metrics,
    evaluate_recording,
    fit_isotonic,
    isotonic_predict,
    raw_marginal_feature,
)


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

    def test_isotonic_model_can_be_applied_only_to_held_out_splits(self) -> None:
        scores = [0.1, 0.2, 0.3, 0.4]
        labels = [0, 1, 0, 1]
        model = fit_isotonic(scores, labels)

        self.assertEqual(model["trainingEvents"], len(scores))
        train_metrics = calibration_metrics(
            [isotonic_predict(score, model) for score in scores], labels
        )
        held_out_scores = [0.15, 0.35, 0.45]
        held_out_labels = [0, 1, 1]
        held_out_metrics = calibration_metrics(
            [isotonic_predict(score, model) for score in held_out_scores], held_out_labels
        )

        self.assertEqual(train_metrics["count"], 4)
        self.assertEqual(held_out_metrics["count"], 3)
        self.assertNotEqual(train_metrics["count"], held_out_metrics["count"])


if __name__ == "__main__":
    unittest.main()
