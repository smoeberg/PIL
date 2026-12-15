"""Experimental extraction of raw Transkun CRF interval marginals.

These values are model-internal posterior marginals, not calibrated note confidence.
The helper is deliberately separate from the production transcription response.
"""
from __future__ import annotations

from collections.abc import Sequence

import torch
from transkun.CRF.NeuralSemiCRFInterval import computeLogZ, forward_backward

Interval = tuple[int, int]


def decoded_interval_marginals(
    score: torch.Tensor,
    noise_score: torch.Tensor,
    decoded_intervals: Sequence[Sequence[Interval]],
) -> list[list[dict[str, float | int]]]:
    """Return CRF inclusion marginals for the exact decoded intervals.

    score follows Transkun's [end, begin, flattened-track] layout. Each
    decoded interval is (begin, end), matching NeuralSemiCRFInterval.decode.
    The returned list preserves both track order and interval order.

    Gradients are taken on detached score tensors with gradients explicitly
    enabled. This works when the caller's inference path has disabled autograd
    and does not populate gradients on model parameters or mutate the scores.
    """
    if score.ndim != 3 or score.shape[0] != score.shape[1]:
        raise ValueError("Transkun score must have shape [T, T, tracks].")
    if noise_score.ndim != 2 or noise_score.shape[0] != score.shape[0] - 1:
        raise ValueError("Transkun noise score must have shape [T-1, tracks].")
    if noise_score.shape[1] != score.shape[2]:
        raise ValueError("Score and noise-score track counts must match.")
    if len(decoded_intervals) != score.shape[2]:
        raise ValueError("Decoded interval track count must match CRF tracks.")

    frame_count = score.shape[0]
    for track in decoded_intervals:
        for begin, end in track:
            if not (0 <= begin <= end < frame_count):
                raise ValueError(f"Decoded interval {(begin, end)} is outside [0, {frame_count}).")

    # Use Transkun's own forward/backward implementation. It returns the exact
    # derivative of log Z without retaining an autograd graph across every
    # frame pair, which would be prohibitively expensive for full audio segments.
    _, marginal_matrix, _ = forward_backward(score.detach(), noise_score.detach())

    result: list[list[dict[str, float | int]]] = []
    for track_index, track in enumerate(decoded_intervals):
        track_result = []
        for begin, end in track:
            marginal = float(marginal_matrix[end, begin, track_index].detach().cpu())
            if not torch.isfinite(torch.tensor(marginal)) or marginal < -1e-6 or marginal > 1.0 + 1e-6:
                raise RuntimeError("Transkun CRF produced an invalid interval marginal.")
            track_result.append({
                "beginFrame": begin,
                "endFrame": end,
                "rawMarginal": marginal,
            })
        result.append(track_result)
    return result
