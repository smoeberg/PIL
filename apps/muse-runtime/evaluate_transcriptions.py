#!/usr/bin/env python3
"""Evaluate Transkun note events against paired reference MIDI.

The exported isotonic mapping is an evaluation artifact only. It is not loaded
by the production worker and must not be used as confidence until a held-out
real-recording study and teacher review have been approved.
"""
from __future__ import annotations

import argparse
import bisect
import json
import mimetypes
import random
import statistics
import urllib.request
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import pretty_midi
from scipy.optimize import linear_sum_assignment


def transcribe(runtime_url: str, audio_path: Path, timeout: int) -> dict[str, Any]:
    boundary = uuid.uuid4().hex
    content_type = mimetypes.guess_type(audio_path.name)[0] or "application/octet-stream"
    payload = audio_path.read_bytes()
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="audio"; filename="{audio_path.name}"\r\n'
        f"Content-Type: {content_type}\r\n\r\n"
    ).encode("utf-8") + payload + f"\r\n--{boundary}--\r\n".encode("utf-8")
    request = urllib.request.Request(
        runtime_url.rstrip("/") + "/v1/transcribe",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        result = json.loads(response.read())
    if result.get("schema") != "pil.transkun-performance-midi" or result.get("version") != 1:
        raise ValueError(f"Unexpected Transkun response schema for {audio_path.name}")
    return result


def reference_events(midi_path: Path) -> list[dict[str, float | int]]:
    midi = pretty_midi.PrettyMIDI(str(midi_path))
    return [
        {"pitch": note.pitch, "startSeconds": note.start, "endSeconds": note.end}
        for instrument in midi.instruments
        for note in instrument.notes
        if not instrument.is_drum
    ]


def raw_marginal_feature(event: dict[str, Any]) -> float | None:
    intervals = event.get("rawCrfEvidence")
    if not isinstance(intervals, list) or not intervals:
        return None
    values = [
        item.get("rawMarginal")
        for item in intervals
        if isinstance(item, dict)
        and isinstance(item.get("rawMarginal"), (int, float))
    ]
    if not values:
        return None
    # Conservative feature for merged notes: retain the weakest contributing
    # interval. It remains a raw model feature, not a probability of correctness.
    value = min(float(item) for item in values)
    return value if 0.0 <= value <= 1.0 else None


def match_events(
    predicted: list[dict[str, Any]],
    reference: list[dict[str, Any]],
    onset_match_tolerance: float,
) -> list[tuple[int, int, float, float]]:
    if not predicted or not reference:
        return []
    forbidden = 1_000_000.0
    cost = np.full((len(predicted), len(reference)), forbidden, dtype=np.float64)
    onset_errors = np.zeros_like(cost)
    offset_errors = np.zeros_like(cost)
    for pred_index, pred in enumerate(predicted):
        for ref_index, ref in enumerate(reference):
            if pred["pitch"] != ref["pitch"]:
                continue
            onset_error = abs(float(pred["startSeconds"]) - float(ref["startSeconds"]))
            offset_error = abs(float(pred["endSeconds"]) - float(ref["endSeconds"]))
            onset_errors[pred_index, ref_index] = onset_error
            offset_errors[pred_index, ref_index] = offset_error
            if onset_error <= onset_match_tolerance:
                cost[pred_index, ref_index] = onset_error + offset_error * 1e-4

    rows, columns = linear_sum_assignment(cost)
    return [
        (int(row), int(column), float(onset_errors[row, column]), float(offset_errors[row, column]))
        for row, column in zip(rows, columns)
        if cost[row, column] < forbidden
    ]


def evaluate_recording(
    predicted: list[dict[str, Any]],
    reference: list[dict[str, Any]],
    onset_match_tolerance: float,
    onset_correct_tolerance: float,
    offset_correct_tolerance: float,
) -> dict[str, Any]:
    matches = match_events(predicted, reference, onset_match_tolerance)
    labels: list[int] = []
    scores: list[float] = []
    evidence_count = 0

    for pred_index, event in enumerate(predicted):
        feature = raw_marginal_feature(event)
        if feature is not None:
            evidence_count += 1
        if feature is None:
            continue
        match = next((item for item in matches if item[0] == pred_index), None)
        correct = bool(
            match
            and match[2] <= onset_correct_tolerance
            and match[3] <= offset_correct_tolerance
        )
        scores.append(feature)
        labels.append(1 if correct else 0)

    true_positives = len(matches)
    false_positives = len(predicted) - true_positives
    false_negatives = len(reference) - true_positives
    precision = true_positives / (true_positives + false_positives) if true_positives + false_positives else 0.0
    recall = true_positives / (true_positives + false_negatives) if true_positives + false_negatives else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0

    return {
        "predictedNotes": len(predicted),
        "referenceNotes": len(reference),
        "matchedNotes": true_positives,
        "falsePositives": false_positives,
        "falseNegatives": false_negatives,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "onsetErrorsSeconds": [item[2] for item in matches],
        "offsetErrorsSeconds": [item[3] for item in matches],
        "medianOnsetErrorSeconds": statistics.median([item[2] for item in matches]) if matches else None,
        "medianOffsetErrorSeconds": statistics.median([item[3] for item in matches]) if matches else None,
        "rawEvidenceCoverage": evidence_count / len(predicted) if predicted else 1.0,
        "rawEvidenceCount": evidence_count,
        "calibrationScores": scores,
        "calibrationLabels": labels,
    }


def fit_isotonic(scores: list[float], labels: list[int]) -> dict[str, Any]:
    if len(scores) != len(labels) or not scores:
        raise ValueError("Isotonic calibration requires matching non-empty score and label arrays.")
    ordered = sorted(zip(scores, labels), key=lambda item: item[0])
    blocks: list[dict[str, float]] = []
    for score, label in ordered:
        blocks.append({"lower": score, "upper": score, "sum": float(label), "count": 1.0})
        while len(blocks) >= 2:
            previous, current = blocks[-2], blocks[-1]
            previous_mean = previous["sum"] / previous["count"]
            current_mean = current["sum"] / current["count"]
            if previous_mean <= current_mean:
                break
            blocks[-2:] = [{
                "lower": previous["lower"],
                "upper": current["upper"],
                "sum": previous["sum"] + current["sum"],
                "count": previous["count"] + current["count"],
            }]
    return {
        "thresholds": [block["upper"] for block in blocks],
        "values": [block["sum"] / block["count"] for block in blocks],
        "trainingEvents": len(scores),
        "trainingPositiveRate": sum(labels) / len(labels),
    }


def isotonic_predict(score: float, model: dict[str, Any]) -> float:
    index = bisect.bisect_left(model["thresholds"], score)
    return float(model["values"][min(index, len(model["values"]) - 1)])



def bootstrap_mean_ci(values: list[float], *, seed: int = 20261221, iterations: int = 2000) -> dict[str, float | int | None]:
    """Deterministic percentile bootstrap over independent recordings."""
    if not values:
        return {"count": 0, "mean": None, "lower95": None, "upper95": None}
    if len(values) == 1:
        value = float(values[0])
        return {"count": 1, "mean": value, "lower95": value, "upper95": value}
    rng = random.Random(seed)
    samples: list[float] = []
    count = len(values)
    for _ in range(iterations):
        samples.append(sum(values[rng.randrange(count)] for _ in range(count)) / count)
    samples.sort()
    lower = samples[max(0, int(0.025 * len(samples)) - 1)]
    upper = samples[min(len(samples) - 1, int(0.975 * len(samples)))]
    return {"count": count, "mean": sum(values) / count, "lower95": lower, "upper95": upper}

def calibration_metrics(scores: list[float], labels: list[int], bins: int = 10) -> dict[str, float | int | None]:
    if not scores:
        return {"count": 0, "brier": None, "ece": None}
    brier = sum((score - label) ** 2 for score, label in zip(scores, labels)) / len(scores)
    ece = 0.0
    for bin_index in range(bins):
        lower = bin_index / bins
        upper = (bin_index + 1) / bins
        members = [
            (score, label)
            for score, label in zip(scores, labels)
            if lower <= score < upper or (bin_index == bins - 1 and score == 1.0)
        ]
        if members:
            confidence = sum(item[0] for item in members) / len(members)
            accuracy = sum(item[1] for item in members) / len(members)
            ece += len(members) / len(scores) * abs(confidence - accuracy)
    return {"count": len(scores), "brier": brier, "ece": ece}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path, help="JSONL manifest with id, split, audio and reference_midi")
    parser.add_argument("--runtime-url", default="http://127.0.0.1:8001")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--calibration-output", type=Path)
    parser.add_argument("--timeout-seconds", type=int, default=900)
    parser.add_argument("--minimum-calibration-events", type=int, default=100)
    parser.add_argument("--onset-match-tolerance", type=float, default=0.10)
    parser.add_argument("--onset-correct-tolerance", type=float, default=0.05)
    parser.add_argument("--offset-correct-tolerance", type=float, default=0.10)
    args = parser.parse_args()

    manifest: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    group_splits: dict[str, str] = {}
    for line_number, line in enumerate(args.manifest.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        item = json.loads(line)
        if not all(isinstance(item.get(key), str) and item[key] for key in ("id", "split", "group_id", "audio", "reference_midi")):
            raise ValueError(f"Manifest line {line_number} requires id, split, group_id, audio and reference_midi.")
        if item["split"] not in {"train", "validation", "test"}:
            raise ValueError(f"Manifest line {line_number} has an invalid split.")
        if item["id"] in seen_ids:
            raise ValueError(f"Duplicate recording id in manifest: {item['id']}")
        seen_ids.add(item["id"])
        previous_split = group_splits.setdefault(item["group_id"], item["split"])
        if previous_split != item["split"]:
            raise ValueError(f"Performer/session group {item['group_id']} appears in multiple splits.")
        manifest.append(item)

    recordings: list[dict[str, Any]] = []
    for item in manifest:
        audio_path = (args.manifest.parent / item["audio"]).resolve()
        midi_path = (args.manifest.parent / item["reference_midi"]).resolve()
        if not audio_path.is_file() or not midi_path.is_file():
            raise FileNotFoundError(f"Missing audio or reference MIDI for recording {item['id']}")
        response = transcribe(args.runtime_url, audio_path, args.timeout_seconds)
        result = evaluate_recording(
            response["events"],
            reference_events(midi_path),
            args.onset_match_tolerance,
            args.onset_correct_tolerance,
            args.offset_correct_tolerance,
        )
        recordings.append({"id": item["id"], "split": item["split"], **result})

    calibration_model: dict[str, Any] | None = None
    required_splits = {"train", "validation", "test"}
    present_splits = {item["split"] for item in manifest}
    train_scores = [score for item in recordings if item["split"] == "train" for score in item["calibrationScores"]]
    train_labels = [label for item in recordings if item["split"] == "train" for label in item["calibrationLabels"]]
    calibration_status = "not-fitted"
    if not required_splits.issubset(present_splits):
        calibration_status = "missing-train-validation-or-test-split"
    elif len(train_scores) >= args.minimum_calibration_events and len(set(train_labels)) == 2:
        calibration_model = fit_isotonic(train_scores, train_labels)
        calibration_status = "evaluation-only-not-activated"
    elif len(train_scores) < args.minimum_calibration_events:
        calibration_status = "insufficient-training-events"
    else:
        calibration_status = "training-split-has-only-one-class"

    split_reports: dict[str, Any] = {}
    for split in ("train", "validation", "test"):
        subset = [item for item in recordings if item["split"] == split]
        if not subset:
            continue
        scores = [score for item in subset for score in item["calibrationScores"]]
        labels = [label for item in subset for label in item["calibrationLabels"]]
        true_positives = sum(item["matchedNotes"] for item in subset)
        false_positives = sum(item["falsePositives"] for item in subset)
        false_negatives = sum(item["falseNegatives"] for item in subset)
        precision = true_positives / (true_positives + false_positives) if true_positives + false_positives else 0.0
        recall = true_positives / (true_positives + false_negatives) if true_positives + false_negatives else 0.0
        onset_errors = [error for item in subset for error in item["onsetErrorsSeconds"]]
        offset_errors = [error for item in subset for error in item["offsetErrorsSeconds"]]
        recording_f1 = [float(item["f1"]) for item in subset]
        report: dict[str, Any] = {
            "recordings": len(subset),
            "predictedNotes": sum(item["predictedNotes"] for item in subset),
            "referenceNotes": sum(item["referenceNotes"] for item in subset),
            "matchedNotes": true_positives,
            "falsePositives": false_positives,
            "falseNegatives": false_negatives,
            "precision": precision,
            "recall": recall,
            "f1": 2 * precision * recall / (precision + recall) if precision + recall else 0.0,
            "rawEvidenceCoverage": (
                sum(item["rawEvidenceCount"] for item in subset)
                / sum(item["predictedNotes"] for item in subset)
                if sum(item["predictedNotes"] for item in subset) else 1.0
            ),
            "medianOnsetErrorSeconds": statistics.median(onset_errors) if onset_errors else None,
            "medianOffsetErrorSeconds": statistics.median(offset_errors) if offset_errors else None,
            "recordingF1Bootstrap95": bootstrap_mean_ci(recording_f1),
            "rawMarginalAsProbabilityDiagnosticOnly": calibration_metrics(scores, labels),
        }
        if calibration_model is not None:
            calibrated = [isotonic_predict(score, calibration_model) for score in scores]
            report["isotonicCalibrationEvaluationOnly"] = calibration_metrics(calibrated, labels)
        split_reports[split] = report

    output = {
        "schema": "pil.transkun-evaluation-report",
        "version": 1,
        "confidenceActivated": False,
        "calibrationStatus": calibration_status,
        "matching": {
            "onsetMatchToleranceSeconds": args.onset_match_tolerance,
            "onsetCorrectToleranceSeconds": args.onset_correct_tolerance,
            "offsetCorrectToleranceSeconds": args.offset_correct_tolerance,
        },
        "splits": split_reports,
        "recordings": [
            {key: value for key, value in item.items() if key not in {"calibrationScores", "calibrationLabels", "onsetErrorsSeconds", "offsetErrorsSeconds"}}
            for item in recordings
        ],
        "limitations": [
            "Raw CRF marginals are diagnostic model features, not calibrated note confidence.",
            "The isotonic mapping is evaluation-only and is never loaded by the production worker.",
            "Use independent recordings and keep train, validation and test splits disjoint.",
            "This report does not replace teacher review of real student performances.",
        ],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    if args.calibration_output and calibration_model is not None:
        artifact = {
            "schema": "pil.transkun-isotonic-calibration",
            "version": 1,
            "status": "evaluation-only-not-activated",
            "feature": "minimum rawCrfEvidence.rawMarginal per final MIDI event",
            "model": calibration_model,
        }
        args.calibration_output.parent.mkdir(parents=True, exist_ok=True)
        args.calibration_output.write_text(json.dumps(artifact, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({"report": str(args.output), "calibrationStatus": calibration_status, "splits": split_reports}, indent=2))


if __name__ == "__main__":
    main()
