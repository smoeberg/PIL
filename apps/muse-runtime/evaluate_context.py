#!/usr/bin/env python3
"""Evaluate saved PM2S and score-alignment outputs against independent annotations.

This is an offline evaluator. It does not call inference services, fit confidence,
or change the production worker's abstention policy.
"""
from __future__ import annotations

import argparse
import json
import math
import random
import statistics
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

SCHEMA = "pil.muse-context-benchmark-manifest"
VERSION = 1


def _finite_times(value: Any, field: str, *, minimum: int = 0) -> list[float]:
    if not isinstance(value, list) or len(value) < minimum:
        raise ValueError(f"{field} must be a list with at least {minimum} values.")
    result: list[float] = []
    for item in value:
        if isinstance(item, bool) or not isinstance(item, (int, float)) or not math.isfinite(item) or item < 0:
            raise ValueError(f"{field} must contain finite non-negative numbers.")
        result.append(float(item))
    if any(right <= left for left, right in zip(result, result[1:])):
        raise ValueError(f"{field} must be strictly increasing.")
    return result


def _relative_file(root: Path, value: Any, field: str) -> Path:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} must be a non-empty relative path.")
    candidate = Path(value)
    if candidate.is_absolute():
        raise ValueError(f"{field} must be relative to the manifest.")
    resolved = (root / candidate).resolve()
    if not resolved.is_relative_to(root.resolve()):
        raise ValueError(f"{field} escapes the manifest directory.")
    if not resolved.is_file():
        raise FileNotFoundError(f"Missing {field}: {value}")
    return resolved


def load_manifest(path: Path) -> list[dict[str, Any]]:
    root = path.parent.resolve()
    entries: list[dict[str, Any]] = []
    seen: set[str] = set()
    groups: dict[str, str] = {}
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        try:
            item = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"Manifest line {line_number}: invalid JSON.") from exc
        if not isinstance(item, dict):
            raise ValueError(f"Manifest line {line_number}: expected an object.")
        for field in ("id", "group_id", "split", "prediction", "reference"):
            if not isinstance(item.get(field), str) or not item[field].strip():
                raise ValueError(f"Manifest line {line_number}: {field} is required.")
        if item["split"] not in {"train", "validation", "test"}:
            raise ValueError(f"Manifest line {line_number}: invalid split.")
        if item["id"] in seen:
            raise ValueError(f"Manifest line {line_number}: duplicate id.")
        seen.add(item["id"])
        previous = groups.setdefault(item["group_id"], item["split"])
        if previous != item["split"]:
            raise ValueError(f"Manifest line {line_number}: performer leakage across splits.")
        item["_prediction_path"] = _relative_file(root, item["prediction"], "prediction")
        item["_reference_path"] = _relative_file(root, item["reference"], "reference")
        entries.append(item)
    if not entries:
        raise ValueError("Context benchmark manifest is empty.")
    return entries


def _read_json(path: Path, label: str) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"Cannot read {label} JSON: {path}") from exc
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be a JSON object: {path}")
    return value


def _match_times(predicted: list[float], reference: list[float], tolerance: float) -> dict[str, Any]:
    # Sorted two-pointer matching maximizes one-to-one matches for ordered times.
    pairs: list[tuple[int, int, float]] = []
    pi = ri = 0
    while pi < len(predicted) and ri < len(reference):
        delta = predicted[pi] - reference[ri]
        if abs(delta) <= tolerance:
            pairs.append((pi, ri, abs(delta)))
            pi += 1
            ri += 1
        elif delta < -tolerance:
            pi += 1
        else:
            ri += 1
    tp = len(pairs)
    fp = len(predicted) - tp
    fn = len(reference) - tp
    precision = tp / (tp + fp) if tp + fp else (0.0 if fn else None)
    recall = tp / (tp + fn) if tp + fn else (0.0 if fp else None)
    f1 = 2 * precision * recall / (precision + recall) if precision is not None and recall is not None and precision + recall else (0.0 if precision is not None and recall is not None else None)
    errors = [item[2] for item in pairs]
    tempo_errors: list[float] = []
    ordered = sorted(pairs, key=lambda item: item[1])
    for left, right in zip(ordered, ordered[1:]):
        if right[0] == left[0] + 1 and right[1] == left[1] + 1:
            pred_interval = predicted[right[0]] - predicted[left[0]]
            ref_interval = reference[right[1]] - reference[left[1]]
            if ref_interval > 0:
                tempo_errors.append(abs(pred_interval - ref_interval) / ref_interval)
    return {
        "truePositives": tp, "falsePositives": fp, "falseNegatives": fn,
        "precision": precision, "recall": recall, "f1": f1,
        "medianAbsoluteErrorSeconds": statistics.median(errors) if errors else None,
        "p95AbsoluteErrorSeconds": sorted(errors)[min(len(errors) - 1, math.ceil(0.95 * len(errors)) - 1)] if errors else None,
        "medianRelativeTempoError": statistics.median(tempo_errors) if tempo_errors else None,
        "matchedPairs": len(pairs),
    }


def _id_set(value: Any, field: str) -> set[str]:
    if not isinstance(value, list) or any(not isinstance(item, str) or not item for item in value):
        raise ValueError(f"{field} must be an array of non-empty IDs.")
    if len(value) != len(set(value)):
        raise ValueError(f"{field} contains duplicate IDs.")
    return set(value)


def _alignment_metrics(prediction: Any, reference: Any) -> dict[str, Any]:
    if not isinstance(reference, dict):
        raise ValueError("reference.alignment must be an object.")
    expected_pairs = reference.get("matches")
    predicted_pairs = prediction.get("matches", []) if isinstance(prediction, dict) else []
    if not isinstance(expected_pairs, list) or not isinstance(predicted_pairs, list):
        raise ValueError("Alignment matches must be arrays.")
    def pairs(items: list[Any], field: str) -> set[tuple[str, str]]:
        output: set[tuple[str, str]] = set()
        score_ids: set[str] = set()
        performance_ids: set[str] = set()
        for item in items:
            if not isinstance(item, dict):
                raise ValueError(f"{field} entries must be objects.")
            score_id, performance_id = item.get("scoreEventId"), item.get("performanceEventId")
            if not isinstance(score_id, str) or not score_id or not isinstance(performance_id, str) or not performance_id:
                raise ValueError(f"{field} entries require scoreEventId and performanceEventId.")
            if score_id in score_ids or performance_id in performance_ids:
                raise ValueError(f"{field} must be a one-to-one event mapping.")
            score_ids.add(score_id)
            performance_ids.add(performance_id)
            output.add((score_id, performance_id))
        return output
    expected = pairs(expected_pairs, "reference.alignment.matches")
    predicted = pairs(predicted_pairs, "prediction.alignment.matches")
    if isinstance(prediction, dict) and prediction.get("status") not in {"ALIGNED", "ABSTAINED"}:
        raise ValueError("prediction.alignment.status must be ALIGNED or ABSTAINED.")
    if isinstance(prediction, dict) and prediction.get("status") == "ABSTAINED" and (predicted or prediction.get("missedScoreEventIds") or prediction.get("extraPerformanceEventIds")):
        raise ValueError("An abstained alignment must not contain event mappings or deviation IDs.")
    expected_missed = _id_set(reference.get("missedScoreEventIds", []), "reference.alignment.missedScoreEventIds")
    expected_extra = _id_set(reference.get("extraPerformanceEventIds", []), "reference.alignment.extraPerformanceEventIds")
    predicted_missed = _id_set(prediction.get("missedScoreEventIds", []), "prediction.alignment.missedScoreEventIds") if isinstance(prediction, dict) else set()
    predicted_extra = _id_set(prediction.get("extraPerformanceEventIds", []), "prediction.alignment.extraPerformanceEventIds") if isinstance(prediction, dict) else set()
    tp = len(expected & predicted)
    fp = len(predicted - expected)
    fn = len(expected - predicted)
    precision = tp / (tp + fp) if tp + fp else (0.0 if fn else None)
    recall = tp / (tp + fn) if tp + fn else (0.0 if fp else None)
    f1 = 2 * precision * recall / (precision + recall) if precision is not None and recall is not None and precision + recall else (0.0 if precision is not None and recall is not None else None)
    return {
        "status": prediction.get("status", "ABSTAINED") if isinstance(prediction, dict) else "ABSTAINED",
        "abstentionReason": prediction.get("reason") if isinstance(prediction, dict) else "MISSING_ALIGNMENT",
        "truePositives": tp, "falsePositives": fp, "falseNegatives": fn,
        "precision": precision, "recall": recall, "f1": f1,
        "missedScoreEventSetExact": predicted_missed == expected_missed,
        "extraPerformanceEventSetExact": predicted_extra == expected_extra,
        "missedScoreEventCountError": len(predicted_missed ^ expected_missed),
        "extraPerformanceEventCountError": len(predicted_extra ^ expected_extra),
    }


def _sum_counts(rows: list[dict[str, Any]]) -> dict[str, int]:
    return {key: sum(row[key] for row in rows) for key in ("truePositives", "falsePositives", "falseNegatives")}


def _prf(counts: dict[str, int]) -> dict[str, float | None]:
    tp, fp, fn = counts["truePositives"], counts["falsePositives"], counts["falseNegatives"]
    precision = tp / (tp + fp) if tp + fp else (0.0 if fn else None)
    recall = tp / (tp + fn) if tp + fn else (0.0 if fp else None)
    f1 = 2 * precision * recall / (precision + recall) if precision is not None and recall is not None and precision + recall else (0.0 if precision is not None and recall is not None else None)
    return {"truePositives": tp, "falsePositives": fp, "falseNegatives": fn, "precision": precision, "recall": recall, "f1": f1}


def _cluster_interval(rows: list[dict[str, Any]], metric: str, *, seed: int, samples: int) -> dict[str, Any]:
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        groups[row["group_id"]].append(row)
    if len(groups) < 2:
        return {"status": "insufficient-performers", "lower": None, "upper": None, "performers": len(groups)}
    names = sorted(groups)
    rng = random.Random(seed)
    values: list[float] = []
    for _ in range(samples):
        selected = [rng.choice(names) for _ in names]
        sampled = [row for name in selected for row in groups[name]]
        counts = _sum_counts([row[metric] for row in sampled])
        value = _prf(counts)["f1"]
        if value is not None:
            values.append(value)
    if not values:
        return {"status": "unavailable", "lower": None, "upper": None, "performers": len(groups)}
    values.sort()
    return {
        "status": "available", "lower": values[max(0, math.floor(0.025 * len(values)))],
        "upper": values[min(len(values) - 1, math.ceil(0.975 * len(values)) - 1)],
        "performers": len(groups), "samples": samples, "seed": seed,
    }


def evaluate(entries: list[dict[str, Any]], *, beat_tolerance_seconds: float = 0.07, bootstrap_samples: int = 1000, seed: int = 20261229) -> dict[str, Any]:
    if not math.isfinite(beat_tolerance_seconds) or beat_tolerance_seconds <= 0:
        raise ValueError("beat_tolerance_seconds must be positive.")
    if bootstrap_samples < 100:
        raise ValueError("bootstrap_samples must be at least 100.")
    rows: list[dict[str, Any]] = []
    abstentions: Counter[str] = Counter()
    for entry in entries:
        prediction = _read_json(entry["_prediction_path"], "prediction")
        reference = _read_json(entry["_reference_path"], "reference")
        pm2s = prediction.get("pm2s")
        grid = pm2s.get("beatGrid") if isinstance(pm2s, dict) else None
        if not isinstance(grid, dict):
            raise ValueError(f"{entry['id']}: prediction.pm2s.beatGrid is required.")
        if grid.get("status") == "AVAILABLE":
            beats = _finite_times(grid.get("beatTimesSeconds"), "prediction beatTimesSeconds", minimum=2)
            downbeats = _finite_times(grid.get("downbeatTimesSeconds", []), "prediction downbeatTimesSeconds")
        elif grid.get("status") == "ABSTAINED":
            beats, downbeats = [], []
            abstentions[f"pm2s:{grid.get('reason', 'UNSPECIFIED')}"] += 1
        else:
            raise ValueError(f"{entry['id']}: unknown PM2S beat-grid status.")
        ref_beats = _finite_times(reference.get("beatsSeconds"), "reference beatsSeconds", minimum=2)
        ref_downbeats = _finite_times(reference.get("downbeatsSeconds"), "reference downbeatsSeconds")
        alignment = prediction.get("alignment")
        if not isinstance(alignment, dict) or alignment.get("status") == "ABSTAINED":
            reason = alignment.get("reason", "UNSPECIFIED") if isinstance(alignment, dict) else "MISSING_ALIGNMENT"
            abstentions[f"alignment:{reason}"] += 1
        rows.append({
            "id": entry["id"], "group_id": entry["group_id"], "split": entry["split"],
            "beats": _match_times(beats, ref_beats, beat_tolerance_seconds),
            "downbeats": _match_times(downbeats, ref_downbeats, beat_tolerance_seconds),
            "alignment": _alignment_metrics(alignment, reference.get("alignment")),
        })
    reports: dict[str, Any] = {}
    for split in ("train", "validation", "test"):
        subset = [row for row in rows if row["split"] == split]
        if not subset:
            reports[split] = {"recordings": 0, "status": "not-present"}
            continue
        reports[split] = {
            "recordings": len(subset), "performers": len({row["group_id"] for row in subset}),
            "pm2sBeats": _prf(_sum_counts([row["beats"] for row in subset])),
            "pm2sDownbeats": _prf(_sum_counts([row["downbeats"] for row in subset])),
            "scoreAlignment": _prf(_sum_counts([row["alignment"] for row in subset])),
            "pm2sBeatMedianAbsoluteErrorSeconds": statistics.median([row["beats"]["medianAbsoluteErrorSeconds"] for row in subset if row["beats"]["medianAbsoluteErrorSeconds"] is not None]) if any(row["beats"]["medianAbsoluteErrorSeconds"] is not None for row in subset) else None,
            "pm2sBeatMedianRelativeTempoError": statistics.median([row["beats"]["medianRelativeTempoError"] for row in subset if row["beats"]["medianRelativeTempoError"] is not None]) if any(row["beats"]["medianRelativeTempoError"] is not None for row in subset) else None,
            "abstentions": {
                "pm2s": sum(1 for row in subset if row["beats"]["matchedPairs"] == 0),
                "alignment": sum(1 for row in subset if row["alignment"]["status"] == "ABSTAINED"),
            },
            "clusterBootstrap95": {
                "pm2sBeatF1": _cluster_interval(subset, "beats", seed=seed, samples=bootstrap_samples),
                "pm2sDownbeatF1": _cluster_interval(subset, "downbeats", seed=seed + 1, samples=bootstrap_samples),
                "scoreAlignmentF1": _cluster_interval(subset, "alignment", seed=seed + 2, samples=bootstrap_samples),
            },
        }
    return {
        "schema": "pil.muse-context-benchmark-report", "version": 1,
        "status": "metrics-produced-not-a-go-decision",
        "manifestSchema": SCHEMA, "manifestVersion": VERSION,
        "recordings": len(rows), "performers": len({row["group_id"] for row in rows}),
        "beatToleranceSeconds": beat_tolerance_seconds,
        "bootstrap": {"method": "performer-group-cluster-resampling", "samples": bootstrap_samples, "seed": seed, "confidenceLevel": 0.95},
        "abstentionCountsByReason": dict(sorted(abstentions.items())),
        "splits": reports,
        "limitations": [
            "Offline evaluation of saved outputs; it does not invoke Transkun or PM2S.",
            "Beat and downbeat matches use one-to-one nearest-time matching within the configured tolerance.",
            "Alignment mapping is scored by exact scoreEventId/performanceEventId pair agreement.",
            "This evaluator does not calibrate confidence or change production abstention.",
            "A benchmark report is not a go decision; real-data, annotation, teacher-review and governance gates remain separate.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--beat-tolerance-ms", type=float, default=70.0)
    parser.add_argument("--bootstrap-samples", type=int, default=1000)
    parser.add_argument("--seed", type=int, default=20261229)
    args = parser.parse_args()
    try:
        entries = load_manifest(args.manifest)
        report = evaluate(entries, beat_tolerance_seconds=args.beat_tolerance_ms / 1000.0,
                          bootstrap_samples=args.bootstrap_samples, seed=args.seed)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    serialized = json.dumps(report, indent=2, sort_keys=True, allow_nan=False) + "\n"
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(serialized, encoding="utf-8")
    print(serialized, end="")


if __name__ == "__main__":
    main()
