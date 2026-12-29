#!/usr/bin/env python3
"""Evaluate Transkun note events against paired reference MIDI.

The exported isotonic mapping is an evaluation artifact only. It is not loaded
by the production worker and must not be used as confidence until a held-out
real-recording study and teacher review have been approved.
"""
from __future__ import annotations

import argparse
import bisect
import hashlib
import json
import mimetypes
import os
import random
import statistics
import urllib.request
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import pretty_midi
from scipy.optimize import linear_sum_assignment

from manifest import load_manifest, resolve_manifest_path

EVALUATOR_VERSION = "1.1.0"
SPLIT_NAMES = ("train", "validation", "test")
DEFAULT_BOOTSTRAP_SEED = 20261221
DEFAULT_BOOTSTRAP_ITERATIONS = 2000
DEFAULT_BOOTSTRAP_METRICS = (
    "precision",
    "recall",
    "f1",
    "rawEvidenceCoverage",
    "brier",
    "ece",
)


def transcribe(runtime_url: str, audio_path: Path, timeout: int, api_key: str) -> dict[str, Any]:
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
        headers={
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "x-api-key": api_key,
        },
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
    onset_errors = [item[2] for item in matches]
    offset_errors = [item[3] for item in matches]

    return {
        "predictedNotes": len(predicted),
        "referenceNotes": len(reference),
        "matchedNotes": true_positives,
        "falsePositives": false_positives,
        "falseNegatives": false_negatives,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "onsetErrorsSeconds": onset_errors,
        "offsetErrorsSeconds": offset_errors,
        "medianOnsetErrorSeconds": statistics.median(onset_errors) if onset_errors else None,
        "medianOffsetErrorSeconds": statistics.median(offset_errors) if offset_errors else None,
        "meanOnsetErrorSeconds": statistics.mean(onset_errors) if onset_errors else None,
        "meanOffsetErrorSeconds": statistics.mean(offset_errors) if offset_errors else None,
        "rawEvidenceCoverage": evidence_count / len(predicted) if predicted else None,
        "rawEvidenceCount": evidence_count,
        "rawEvidenceMissingCount": len(predicted) - evidence_count,
        "calibrationScores": scores,
        "calibrationLabels": labels,
        "calibrationLabelCounts": {
            "positive": sum(labels),
            "negative": len(labels) - sum(labels),
            "unscored": len(predicted) - len(labels),
        },
    }


def fit_isotonic(scores: list[float], labels: list[int]) -> dict[str, Any]:
    if len(scores) != len(labels) or not scores:
        raise ValueError("Isotonic calibration requires matching non-empty score and label arrays.")
    ordered = sorted(zip(scores, labels), key=lambda item: (item[0], item[1]))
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


def _bootstrap_interval(samples: list[float]) -> dict[str, float | int | None]:
    if not samples:
        return {"count": 0, "mean": None, "lower95": None, "upper95": None}
    ordered = sorted(samples)
    lower = ordered[max(0, int(0.025 * len(ordered)) - 1)]
    upper = ordered[min(len(ordered) - 1, int(0.975 * len(ordered)))]
    return {
        "count": len(ordered),
        "mean": sum(ordered) / len(ordered),
        "lower95": lower,
        "upper95": upper,
    }


def bootstrap_mean_ci(values: list[float], *, seed: int = DEFAULT_BOOTSTRAP_SEED, iterations: int = DEFAULT_BOOTSTRAP_ITERATIONS) -> dict[str, float | int | None]:
    """Deterministic percentile bootstrap over independent values."""
    if not values:
        return _bootstrap_interval([])
    if len(values) == 1:
        value = float(values[0])
        return {"count": 1, "mean": value, "lower95": value, "upper95": value}
    if iterations <= 0:
        raise ValueError("Bootstrap iterations must be positive.")
    rng = random.Random(seed)
    samples: list[float] = []
    count = len(values)
    for _ in range(iterations):
        samples.append(sum(values[rng.randrange(count)] for _ in range(count)) / count)
    interval = _bootstrap_interval(samples)
    return {
        "count": count,
        "mean": sum(values) / count,
        "lower95": interval["lower95"],
        "upper95": interval["upper95"],
    }


def _calibration_arrays(recordings: list[dict[str, Any]]) -> tuple[list[float], list[int]]:
    scores = [
        float(score)
        for item in recordings
        for score in item.get("calibrationScores", [])
    ]
    labels = [
        int(label)
        for item in recordings
        for label in item.get("calibrationLabels", [])
    ]
    if len(scores) != len(labels):
        raise ValueError("Calibration scores and labels must have matching lengths.")
    return scores, labels


def _note_totals(recordings: list[dict[str, Any]]) -> dict[str, int]:
    return {
        "predictedNotes": sum(int(item["predictedNotes"]) for item in recordings),
        "referenceNotes": sum(int(item["referenceNotes"]) for item in recordings),
        "matchedNotes": sum(int(item["matchedNotes"]) for item in recordings),
        "falsePositives": sum(int(item["falsePositives"]) for item in recordings),
        "falseNegatives": sum(int(item["falseNegatives"]) for item in recordings),
    }


def _note_metrics(recordings: list[dict[str, Any]]) -> dict[str, float | int]:
    totals = _note_totals(recordings)
    true_positives = totals["matchedNotes"]
    false_positives = totals["falsePositives"]
    false_negatives = totals["falseNegatives"]
    precision = true_positives / (true_positives + false_positives) if true_positives + false_positives else 0.0
    recall = true_positives / (true_positives + false_negatives) if true_positives + false_negatives else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {**totals, "precision": precision, "recall": recall, "f1": f1}


def _metric_value(
    recordings: list[dict[str, Any]],
    metric: str,
    calibration_model: dict[str, Any] | None,
) -> float | None:
    if metric in {"precision", "recall", "f1"}:
        return float(_note_metrics(recordings)[metric])
    if metric == "rawEvidenceCoverage":
        predicted = sum(int(item["predictedNotes"]) for item in recordings)
        evidence = sum(int(item.get("rawEvidenceCount", 0)) for item in recordings)
        return evidence / predicted if predicted else None
    if metric in {"brier", "ece"}:
        scores, labels = _calibration_arrays(recordings)
        value = calibration_metrics(scores, labels)[metric]
        return float(value) if value is not None else None
    if metric in {"calibratedBrier", "calibratedEce"}:
        if calibration_model is None:
            return None
        scores, labels = _calibration_arrays(recordings)
        calibrated = [isotonic_predict(score, calibration_model) for score in scores]
        key = "brier" if metric == "calibratedBrier" else "ece"
        value = calibration_metrics(calibrated, labels)[key]
        return float(value) if value is not None else None
    raise ValueError(f"Unsupported bootstrap metric: {metric}")


def _performer_clusters(recordings: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    clusters: dict[str, list[dict[str, Any]]] = {}
    for item in recordings:
        group_id = item.get("group_id")
        if not isinstance(group_id, str) or not group_id:
            raise ValueError("Performer bootstrap requires a non-empty group_id.")
        clusters.setdefault(group_id, []).append(item)
    for cluster in clusters.values():
        cluster.sort(key=lambda item: item["id"])
    return {group_id: clusters[group_id] for group_id in sorted(clusters)}


def performer_cluster_bootstrap(
    recordings: list[dict[str, Any]],
    *,
    metrics: tuple[str, ...] = ("f1",),
    calibration_model: dict[str, Any] | None = None,
    seed: int = DEFAULT_BOOTSTRAP_SEED,
    iterations: int = DEFAULT_BOOTSTRAP_ITERATIONS,
) -> dict[str, Any]:
    """Resample complete performer clusters, never individual notes."""
    if iterations <= 0:
        raise ValueError("Bootstrap iterations must be positive.")
    if not metrics:
        raise ValueError("At least one bootstrap metric is required.")
    _validate_recording_splits(recordings)
    clusters = _performer_clusters(recordings)
    if not clusters:
        return {
            "method": "performer-cluster-percentile",
            "unit": "group_id",
            "resampling": "with-replacement",
            "performers": 0,
            "recordings": 0,
            "iterations": iterations,
            "seed": seed,
            "status": "empty",
            "metrics": {
                metric: {
                    "count": 0,
                    "mean": None,
                    "lower95": None,
                    "upper95": None,
                    "observed": None,
                }
                for metric in metrics
            },
        }
    if len(clusters) == 1:
        metric_reports = {}
        for metric in metrics:
            interval = _bootstrap_interval([])
            interval["observed"] = _metric_value(recordings, metric, calibration_model)
            metric_reports[metric] = interval
        return {
            "method": "performer-cluster-percentile",
            "unit": "group_id",
            "resampling": "with-replacement",
            "performers": 1,
            "recordings": len(recordings),
            "iterations": iterations,
            "seed": seed,
            "status": "insufficient-performers",
            "metrics": metric_reports,
        }
    cluster_ids = list(clusters)
    samples: dict[str, list[float]] = {metric: [] for metric in metrics}
    rng = random.Random(seed)
    for _ in range(iterations):
        sampled_ids = [
            cluster_ids[rng.randrange(len(cluster_ids))]
            for _ in cluster_ids
        ]
        sampled = [
            item
            for cluster_id in sampled_ids
            for item in clusters[cluster_id]
        ]
        for metric in metrics:
            value = _metric_value(sampled, metric, calibration_model)
            if value is not None:
                samples[metric].append(value)
    metric_reports: dict[str, Any] = {}
    for metric in metrics:
        interval = _bootstrap_interval(samples[metric])
        interval["observed"] = _metric_value(recordings, metric, calibration_model)
        metric_reports[metric] = interval
    return {
        "method": "performer-cluster-percentile",
        "unit": "group_id",
        "resampling": "with-replacement",
        "performers": len(clusters),
        "recordings": len(recordings),
        "iterations": iterations,
        "seed": seed,
        "status": "ok",
        "metrics": metric_reports,
    }


def calibration_metrics(scores: list[float], labels: list[int], bins: int = 10) -> dict[str, float | int | None]:
    if len(scores) != len(labels):
        raise ValueError("Calibration scores and labels must have matching lengths.")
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


def _validate_recording_splits(recordings: list[dict[str, Any]]) -> None:
    group_splits: dict[str, str] = {}
    for item in recordings:
        group_id = item["group_id"]
        previous_split = group_splits.setdefault(group_id, item["split"])
        if previous_split != item["split"]:
            raise ValueError(f"Performer group {group_id!r} appears in multiple splits.")


def fit_calibration_model(
    recordings: list[dict[str, Any]],
    minimum_events: int,
) -> tuple[dict[str, Any] | None, str, dict[str, Any]]:
    _validate_recording_splits(recordings)
    if minimum_events < 0:
        raise ValueError("minimum_events cannot be negative.")
    present_splits = {item["split"] for item in recordings}
    train = sorted(
        (item for item in recordings if item["split"] == "train"),
        key=lambda item: item["id"],
    )
    train_scores, train_labels = _calibration_arrays(train)
    info = {
        "fitSplit": "train",
        "minimumEvents": minimum_events,
        "trainingEvents": len(train_scores),
        "trainingPositiveRate": sum(train_labels) / len(train_labels) if train_labels else None,
    }
    if not set(SPLIT_NAMES).issubset(present_splits):
        return None, "missing-train-validation-or-test-split", info
    if len(train_scores) >= minimum_events and len(set(train_labels)) == 2:
        return fit_isotonic(train_scores, train_labels), "evaluation-only-not-activated", info
    if len(train_scores) < minimum_events:
        return None, "insufficient-training-events", info
    return None, "training-split-has-only-one-class", info


def _summarize_recordings(
    recordings: list[dict[str, Any]],
    *,
    calibration_model: dict[str, Any] | None,
    bootstrap_seed: int,
    bootstrap_iterations: int,
    bootstrap_metrics: tuple[str, ...],
) -> dict[str, Any]:
    ordered = sorted(recordings, key=lambda item: item["id"])
    note_metrics = _note_metrics(ordered)
    onset_errors = [error for item in ordered for error in item.get("onsetErrorsSeconds", [])]
    offset_errors = [error for item in ordered for error in item.get("offsetErrorsSeconds", [])]
    scores, labels = _calibration_arrays(ordered)
    predicted = note_metrics["predictedNotes"]
    evidence_count = sum(int(item.get("rawEvidenceCount", 0)) for item in ordered)
    positive = sum(labels)
    report: dict[str, Any] = {
        "performers": len({item["group_id"] for item in ordered}),
        "recordings": len(ordered),
        **note_metrics,
        "medianOnsetErrorSeconds": statistics.median(onset_errors) if onset_errors else None,
        "medianOffsetErrorSeconds": statistics.median(offset_errors) if offset_errors else None,
        "meanOnsetErrorSeconds": statistics.mean(onset_errors) if onset_errors else None,
        "meanOffsetErrorSeconds": statistics.mean(offset_errors) if offset_errors else None,
        "timingMatches": len(onset_errors),
        "rawEvidenceCoverage": evidence_count / predicted if predicted else None,
        "rawEvidenceCount": evidence_count,
        "rawEvidenceMissingCount": predicted - evidence_count,
        "calibrationLabelCounts": {
            "positive": positive,
            "negative": len(labels) - positive,
            "unscored": predicted - len(labels),
        },
        "rawMarginalAsProbabilityDiagnosticOnly": calibration_metrics(scores, labels),
    }
    split = ordered[0]["split"] if ordered else None
    evaluation_model = calibration_model if split in {"validation", "test"} else None
    if evaluation_model is not None:
        calibrated = [isotonic_predict(score, evaluation_model) for score in scores]
        report["isotonicCalibrationEvaluationOnly"] = calibration_metrics(calibrated, labels)
    selected_bootstrap_metrics = tuple(
        metric
        for metric in bootstrap_metrics
        if evaluation_model is not None or metric not in {"calibratedBrier", "calibratedEce"}
    )
    report["performerClusterBootstrap95"] = performer_cluster_bootstrap(
        ordered,
        metrics=selected_bootstrap_metrics,
        calibration_model=evaluation_model,
        seed=bootstrap_seed,
        iterations=bootstrap_iterations,
    )
    return report


def _noise_condition(item: dict[str, Any]) -> str:
    return str(item.get("noise") or item["room"])


def _split_report(
    recordings: list[dict[str, Any]],
    *,
    calibration_model: dict[str, Any] | None,
    bootstrap_seed: int,
    bootstrap_iterations: int,
    bootstrap_metrics: tuple[str, ...],
) -> dict[str, Any]:
    report = _summarize_recordings(
        recordings,
        calibration_model=calibration_model,
        bootstrap_seed=bootstrap_seed,
        bootstrap_iterations=bootstrap_iterations,
        bootstrap_metrics=bootstrap_metrics,
    )
    subgroup_fields = (
        ("byLevel", "level"),
        ("byRecordingDevice", "recording_device"),
        ("byNoiseCondition", None),
    )
    for output_field, input_field in subgroup_fields:
        groups: dict[str, list[dict[str, Any]]] = {}
        for item in recordings:
            value = _noise_condition(item) if input_field is None else str(item[input_field])
            groups.setdefault(value, []).append(item)
        report[output_field] = {
            value: _summarize_recordings(
                groups[value],
                calibration_model=calibration_model,
                bootstrap_seed=bootstrap_seed,
                bootstrap_iterations=bootstrap_iterations,
                bootstrap_metrics=("f1",),
            )
            for value in sorted(groups)
        }
    return report


def _runtime_metadata_status(runtime: dict[str, Any]) -> str:
    required = ("transkunCommit", "transkunCheckpoint", "transkunCheckpointSha256")
    complete = all(runtime.get(key) not in (None, "") for key in required) and bool(runtime.get("config"))
    return "complete" if complete else "incomplete"


def build_evaluation_report(
    recordings: list[dict[str, Any]],
    *,
    runtime: dict[str, Any],
    matching: dict[str, float],
    minimum_calibration_events: int = 100,
    bootstrap_seed: int = DEFAULT_BOOTSTRAP_SEED,
    bootstrap_iterations: int = DEFAULT_BOOTSTRAP_ITERATIONS,
    manifest_sha256: str | None = None,
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    _validate_recording_splits(recordings)
    ordered = sorted(recordings, key=lambda item: (item["split"], item["group_id"], item["id"]))
    calibration_model, calibration_status, calibration_info = fit_calibration_model(
        ordered, minimum_calibration_events
    )
    bootstrap_metrics = list(DEFAULT_BOOTSTRAP_METRICS)
    if calibration_model is not None:
        bootstrap_metrics.extend(("calibratedBrier", "calibratedEce"))
    split_reports: dict[str, Any] = {}
    for split in SPLIT_NAMES:
        subset = [item for item in ordered if item["split"] == split]
        if subset:
            split_reports[split] = _split_report(
                subset,
                calibration_model=calibration_model,
                bootstrap_seed=bootstrap_seed,
                bootstrap_iterations=bootstrap_iterations,
                bootstrap_metrics=tuple(bootstrap_metrics),
            )
    output = {
        "schema": "pil.transkun-evaluation-report",
        "version": 1,
        "evaluatorVersion": EVALUATOR_VERSION,
        "confidenceActivated": False,
        "calibrationStatus": calibration_status,
        "calibration": calibration_info,
        "calibrationProtocol": {
            "fitSplit": "train",
            "evaluationSplits": ["validation", "test"],
            "trainingMetricsExcludedFromCalibrationEvaluation": True,
        },
        "manifestSha256": manifest_sha256,
        "dataset": {
            "recordings": len(ordered),
            "performers": len({item["group_id"] for item in ordered}),
            "splits": {
                split: sum(1 for item in ordered if item["split"] == split)
                for split in SPLIT_NAMES
            },
        },
        "runtime": {**runtime, "metadataStatus": _runtime_metadata_status(runtime)},
        "matching": matching,
        "metricDefinitions": {
            "transcriptionMatch": "One-to-one pitch match with onset error within onsetMatchToleranceSeconds; offset error is reported separately.",
            "calibrationLabel": "Positive only when a transcription match also satisfies onsetCorrectToleranceSeconds and offsetCorrectToleranceSeconds; only predicted notes with raw evidence are scored.",
            "falsePositives": "Predicted notes without a transcription match.",
            "falseNegatives": "Reference notes without a transcription match.",
            "uncertainty": "Percentile bootstrap resamples performer group_id clusters with replacement; all recordings from a selected performer stay together.",
        },
        "splits": split_reports,
        "recordings": [
            {
                key: value
                for key, value in item.items()
                if key not in {"calibrationScores", "calibrationLabels", "onsetErrorsSeconds", "offsetErrorsSeconds"}
            }
            for item in ordered
        ],
        "limitations": [
            "Raw CRF marginals are diagnostic model features, not calibrated note confidence.",
            "The isotonic mapping is evaluation-only and is never loaded by the production worker.",
            "Calibration is fitted on train and evaluated only on held-out validation/test events.",
            "Use independent recordings and keep train, validation and test splits disjoint.",
            "Performer-cluster intervals describe sampling uncertainty, not musical validity.",
            "Incomplete runtime metadata means the run is not fully reproducible.",
            "This report does not replace teacher review of real student performances.",
        ],
    }
    return output, calibration_model


def _redact_sensitive_config(value: Any) -> Any:
    sensitive_parts = ("secret", "token", "password", "credential", "api_key", "apikey", "authorization")
    if isinstance(value, dict):
        redacted: dict[str, Any] = {}
        for key, item in value.items():
            if any(part in key.lower() for part in sensitive_parts):
                redacted[key] = "[redacted]"
            else:
                redacted[key] = _redact_sensitive_config(item)
        return redacted
    if isinstance(value, list):
        return [_redact_sensitive_config(item) for item in value]
    return value


def parse_runtime_config(value: str) -> dict[str, Any]:
    if not value.strip():
        return {}
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError as exc:
        raise ValueError("Runtime config must be valid JSON.") from exc
    if not isinstance(parsed, dict):
        raise ValueError("Runtime config must be a JSON object.")
    return _redact_sensitive_config(parsed)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path, help="Validated JSONL benchmark manifest")
    parser.add_argument("--runtime-url", default="http://127.0.0.1:8001")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--calibration-output", type=Path)
    parser.add_argument("--timeout-seconds", type=int, default=900)
    parser.add_argument("--minimum-calibration-events", type=int, default=100)
    parser.add_argument("--onset-match-tolerance", type=float, default=0.10)
    parser.add_argument("--onset-correct-tolerance", type=float, default=0.05)
    parser.add_argument("--offset-correct-tolerance", type=float, default=0.10)
    parser.add_argument("--transkun-commit", default=os.getenv("TRANSKUN_COMMIT", ""))
    parser.add_argument("--transkun-checkpoint", default=os.getenv("TRANSKUN_CHECKPOINT", ""))
    parser.add_argument("--transkun-checkpoint-sha256", default=os.getenv("TRANSKUN_CHECKPOINT_SHA256", ""))
    parser.add_argument("--runtime-config", default=os.getenv("PIL_RUNTIME_CONFIG", "{}"), help="Non-secret JSON object describing the runtime")
    parser.add_argument("--bootstrap-seed", type=int, default=DEFAULT_BOOTSTRAP_SEED)
    parser.add_argument("--bootstrap-iterations", type=int, default=DEFAULT_BOOTSTRAP_ITERATIONS)
    args = parser.parse_args()
    if args.bootstrap_iterations <= 0:
        parser.error("--bootstrap-iterations must be positive")
    try:
        runtime_config = parse_runtime_config(args.runtime_config)
    except ValueError as exc:
        parser.error(str(exc))

    runtime_api_key = os.getenv("PIL_RUNTIME_API_KEY", "")
    if not runtime_api_key:
        parser.error("PIL_RUNTIME_API_KEY must be set to authenticate with the Transkun runtime")

    manifest = load_manifest(args.manifest)
    manifest_sha256 = hashlib.sha256(args.manifest.read_bytes()).hexdigest()
    recordings: list[dict[str, Any]] = []
    for item in manifest:
        audio_path = resolve_manifest_path(args.manifest, item["audio"])
        midi_path = resolve_manifest_path(args.manifest, item["reference_midi"])
        response = transcribe(args.runtime_url, audio_path, args.timeout_seconds, runtime_api_key)
        result = evaluate_recording(
            response["events"],
            reference_events(midi_path),
            args.onset_match_tolerance,
            args.onset_correct_tolerance,
            args.offset_correct_tolerance,
        )
        recordings.append({
            "id": item["id"],
            "split": item["split"],
            "group_id": item["group_id"],
            "level": item["level"],
            "recording_device": item["recording_device"],
            "room": item["room"],
            "noise": item.get("noise") or item["room"],
            **result,
        })

    runtime = {
        "url": args.runtime_url,
        "transkunCommit": args.transkun_commit or None,
        "transkunCheckpoint": args.transkun_checkpoint or None,
        "transkunCheckpointSha256": args.transkun_checkpoint_sha256 or None,
        "config": runtime_config,
    }
    matching = {
        "onsetMatchToleranceSeconds": args.onset_match_tolerance,
        "onsetCorrectToleranceSeconds": args.onset_correct_tolerance,
        "offsetCorrectToleranceSeconds": args.offset_correct_tolerance,
    }
    output, calibration_model = build_evaluation_report(
        recordings,
        runtime=runtime,
        matching=matching,
        minimum_calibration_events=args.minimum_calibration_events,
        bootstrap_seed=args.bootstrap_seed,
        bootstrap_iterations=args.bootstrap_iterations,
        manifest_sha256=manifest_sha256,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, indent=2, sort_keys=True, allow_nan=False) + "\n", encoding="utf-8")
    if args.calibration_output and calibration_model is not None:
        artifact = {
            "schema": "pil.transkun-isotonic-calibration",
            "version": 1,
            "status": "evaluation-only-not-activated",
            "fitSplit": "train",
            "evaluationSplits": ["validation", "test"],
            "evaluatorVersion": EVALUATOR_VERSION,
            "manifestSha256": manifest_sha256,
            "runtime": output["runtime"],
            "feature": "minimum rawCrfEvidence.rawMarginal per final MIDI event",
            "model": calibration_model,
        }
        args.calibration_output.parent.mkdir(parents=True, exist_ok=True)
        args.calibration_output.write_text(json.dumps(artifact, indent=2, sort_keys=True, allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({"report": str(args.output), "calibrationStatus": output["calibrationStatus"], "splits": output["splits"]}, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
