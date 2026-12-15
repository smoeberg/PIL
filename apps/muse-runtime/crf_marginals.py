"""Experimental extraction of raw Transkun CRF interval marginals.

These values are model-internal posterior marginals, not calibrated note confidence.
The helper is deliberately separate from the production transcription response.
"""
from __future__ import annotations

from collections.abc import Sequence

import torch
from transkun.CRF.NeuralSemiCRFInterval import forward_backward

Interval = tuple[int, int]


def decoded_interval_marginals(
    score: torch.Tensor,
    noise_score: torch.Tensor,
    decoded_intervals: Sequence[Sequence[Interval]],
    forced_start_positions: Sequence[int] | None = None,
) -> list[list[dict[str, float | int]]]:
    """Return CRF inclusion marginals for the exact decoded intervals.

    score follows Transkun's [end, begin, flattened-track] layout. Each
    decoded interval is (begin, end), matching NeuralSemiCRFInterval.decode.
    The returned list preserves both track order and interval order.

    Transkun's optimized forward/backward pass returns the derivative of log Z
    directly. It avoids retaining a large autograd graph for full audio segments
    and does not mutate the model scores.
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
    starts = list(forced_start_positions) if forced_start_positions is not None else [0] * score.shape[2]
    if len(starts) != score.shape[2]:
        raise ValueError("Forced start-position count must match CRF tracks.")
    for track_index, track in enumerate(decoded_intervals):
        start = starts[track_index]
        if not isinstance(start, int) or not (0 <= start < frame_count):
            raise ValueError(f"Forced start position {start!r} is outside [0, {frame_count}).")
        for begin, end in track:
            if not (start <= begin <= end < frame_count):
                raise ValueError(f"Decoded interval {(begin, end)} is outside forced suffix [{start}, {frame_count}).")

    # Match Transkun's viterbiBackward(forcedStartPos=...) exactly: each track's
    # posterior is computed only on the suffix from its forced start frame.
    # Group tracks sharing a start frame to retain vectorized forward/backward.
    result: list[list[dict[str, float | int]] | None] = [None] * score.shape[2]
    for start in sorted(set(starts)):
        track_indices = [index for index, value in enumerate(starts) if value == start]
        index_tensor = torch.tensor(track_indices, dtype=torch.long, device=score.device)
        suffix_score = score[start:, start:, :].index_select(2, index_tensor).contiguous()
        suffix_noise = noise_score[start:, :].index_select(1, index_tensor).contiguous()
        _, marginal_matrix, _ = forward_backward(suffix_score.detach(), suffix_noise.detach())

        for local_index, track_index in enumerate(track_indices):
            track_result = []
            for begin, end in decoded_intervals[track_index]:
                marginal = float(marginal_matrix[end - start, begin - start, local_index].detach().cpu())
                if not torch.isfinite(torch.tensor(marginal)) or marginal < -1e-6 or marginal > 1.0 + 1e-6:
                    raise RuntimeError("Transkun CRF produced an invalid interval marginal.")
                track_result.append({
                    "beginFrame": begin,
                    "endFrame": end,
                    "rawMarginal": marginal,
                })
            result[track_index] = track_result
    return [track if track is not None else [] for track in result]
