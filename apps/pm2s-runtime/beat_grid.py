from __future__ import annotations

import math

import numpy as np

MIN_BPM = 40.0
MAX_BPM = 240.0
BEAT_TOLERANCE_SECONDS = 0.07


def _cluster_times(values: np.ndarray, tolerance: float) -> np.ndarray:
    if values.size == 0:
        return values.astype(np.float64)
    clusters: list[list[float]] = [[float(values[0])]]
    for value in values[1:]:
        if float(value) - clusters[-1][-1] <= tolerance * 2:
            clusters[-1].append(float(value))
        else:
            clusters.append([float(value)])
    return np.asarray([sum(cluster) / len(cluster) for cluster in clusters], dtype=np.float64)


def _beat_complement_dp(beats: np.ndarray, penalty: float = 1.0) -> np.ndarray:
    if len(beats) < 2:
        return np.asarray([], dtype=np.float64)

    intervals = np.diff(beats)
    filled: list[float] = []
    for index, interval in enumerate(intervals):
        filled.append(float(beats[index]))
        nearby = intervals[max(0, index - 5):min(len(intervals), index + 6)]
        median = float(np.median(nearby))
        if median <= 0:
            continue
        for ratio in (2, 3, 4):
            if abs(interval / median - ratio) / ratio < 0.15:
                filled.extend(float(beats[index] + step * interval / ratio) for step in range(1, ratio))
    filled.append(float(beats[-1]))
    candidates = np.sort(np.asarray(filled, dtype=np.float64))
    if len(candidates) < 2:
        return np.asarray([], dtype=np.float64)

    states: list[list[float]] = [[float(candidates[0]), float(candidates[1])] for _ in range(4)]
    costs = [0.0, 0.0, 0.0, 0.0]
    for index in range(2, len(candidates)):
        next_states: list[list[float]] = [[] for _ in range(4)]
        next_costs = [math.inf] * 4
        for inserted in range(4):
            interval = (candidates[index] - candidates[index - 1]) / (inserted + 1)
            options: list[float] = []
            for previous in range(4):
                previous_interval = states[previous][-1] - states[previous][-2]
                if previous_interval <= 0 or interval <= 0:
                    options.append(math.inf)
                else:
                    options.append(costs[previous] + abs(math.log(interval / previous_interval)) + penalty * inserted)
            best = int(np.argmin(options))
            next_states[inserted] = (
                states[best]
                + [float(candidates[index - 1] + interval * step) for step in range(1, inserted + 1)]
                + [float(candidates[index])]
            )
            next_costs[inserted] = options[best]
        states, costs = next_states, next_costs
    return np.asarray(states[int(np.argmin(costs))], dtype=np.float64)


def extract_beat_grid(
    onsets: np.ndarray,
    beat_scores: np.ndarray,
    downbeat_scores: np.ndarray,
) -> dict[str, object]:
    """Apply PM2S-style beat post-processing, returning anchors only (never confidence)."""
    onsets = np.asarray(onsets, dtype=np.float64)
    beat_scores = np.asarray(beat_scores, dtype=np.float64)
    downbeat_scores = np.asarray(downbeat_scores, dtype=np.float64)
    if onsets.ndim != 1 or len(onsets) < 2 or beat_scores.shape != onsets.shape or downbeat_scores.shape != onsets.shape:
        raise ValueError("Beat-grid inputs must be matching one-dimensional event arrays.")
    if not (np.isfinite(onsets).all() and np.isfinite(beat_scores).all() and np.isfinite(downbeat_scores).all()):
        raise ValueError("Beat-grid inputs must be finite.")
    if np.any(np.diff(onsets) < 0) or np.any(onsets < 0):
        raise ValueError("Beat-grid onsets must be non-negative and sorted.")
    if np.any((beat_scores < 0) | (beat_scores > 1)) or np.any((downbeat_scores < 0) | (downbeat_scores > 1)):
        raise ValueError("PM2S beat model outputs must be in [0, 1].")

    def candidates(scores: np.ndarray, window_seconds: float) -> np.ndarray:
        selected: list[float] = []
        left = right = 0
        for index, onset in enumerate(onsets):
            while left < len(onsets) and onsets[left] < onset - window_seconds / 2:
                left += 1
            right = max(right, index)
            while right < len(onsets) and onsets[right] < onset + window_seconds / 2:
                right += 1
            local_max = float(np.max(scores[left:right])) if right > left else 0.0
            if scores[index] > local_max * 0.5 and scores[index] > 0:
                selected.append(float(onset))
        return _cluster_times(np.asarray(selected, dtype=np.float64), BEAT_TOLERANCE_SECONDS)

    beats = candidates(beat_scores, (60.0 / MIN_BPM) * 4)
    downbeats = candidates(downbeat_scores, (60.0 / MIN_BPM) * 8)
    if len(downbeats):
        additions = [value for value in downbeats if len(beats) == 0 or np.min(np.abs(beats - value)) > BEAT_TOLERANCE_SECONDS * 2]
        if additions:
            beats = np.sort(np.concatenate([beats, np.asarray(additions, dtype=np.float64)]))

    if len(beats) < 2:
        return {
            "status": "ABSTAINED",
            "reason": "INSUFFICIENT_BEAT_ANCHORS",
            "beatTimesSeconds": [],
            "downbeatTimesSeconds": [float(value) for value in downbeats],
        }

    completed = _beat_complement_dp(beats)
    if len(completed) < 2 or not np.isfinite(completed).all() or np.any(np.diff(completed) <= 0):
        return {
            "status": "ABSTAINED",
            "reason": "INVALID_BEAT_SEQUENCE",
            "beatTimesSeconds": [],
            "downbeatTimesSeconds": [float(value) for value in downbeats],
        }

    intervals = np.diff(completed)
    minimum_interval = 60.0 / MAX_BPM
    maximum_interval = 60.0 / MIN_BPM
    if np.any(intervals < minimum_interval - 1e-9) or np.any(intervals > maximum_interval + 1e-9):
        return {
            "status": "ABSTAINED",
            "reason": "BEAT_INTERVAL_OUT_OF_SUPPORTED_TEMPO_RANGE",
            "beatTimesSeconds": [],
            "downbeatTimesSeconds": [float(value) for value in downbeats],
        }

    return {
        "status": "AVAILABLE",
        "reason": None,
        "beatTimesSeconds": [float(value) for value in completed],
        "downbeatTimesSeconds": [float(value) for value in downbeats],
    }
