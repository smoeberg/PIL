from __future__ import annotations

import math
import unittest

import torch

from crf_marginals import decoded_interval_marginals
from transkun.CRF.NeuralSemiCRFInterval import computeLogZ, forward_backward


class DecodedIntervalMarginalTests(unittest.TestCase):
    def test_two_frame_crf_returns_known_marginals_for_decoded_intervals(self) -> None:
        score = torch.zeros((2, 2, 1), dtype=torch.float64)
        noise_score = torch.zeros((1, 1), dtype=torch.float64)
        decoded = [[(0, 0), (0, 1), (1, 1)]]

        with torch.no_grad():
            result = decoded_interval_marginals(score, noise_score, decoded)

        self.assertEqual(
            [(item["beginFrame"], item["endFrame"]) for item in result[0]],
            decoded[0],
        )
        for item in result[0]:
            self.assertAlmostEqual(float(item["rawMarginal"]), 0.5, places=7)
        self.assertFalse(score.requires_grad)

    def test_interval_marginals_match_known_competing_path_probabilities(self) -> None:
        score = torch.zeros((2, 2, 2), dtype=torch.float64)
        noise_score = torch.zeros((1, 2), dtype=torch.float64)
        score[1, 0, 0] = math.log(3.0)
        noise_score[0, 1] = math.log(3.0)
        decoded = [[(0, 1)], [(0, 1)]]

        result = decoded_interval_marginals(score, noise_score, decoded)

        self.assertAlmostEqual(float(result[0][0]["rawMarginal"]), 0.75, places=7)
        self.assertAlmostEqual(float(result[1][0]["rawMarginal"]), 0.25, places=7)

    def test_fast_forward_backward_marginals_match_autograd_partition_gradient(self) -> None:
        torch.manual_seed(7)
        score = torch.randn((5, 5, 2), dtype=torch.float64)
        noise_score = torch.randn((4, 2), dtype=torch.float64)
        score_for_grad = score.detach().requires_grad_(True)
        partition = computeLogZ(score_for_grad, noise_score)
        reference, = torch.autograd.grad(partition.sum(), score_for_grad)
        _, actual, _ = forward_backward(score, noise_score)
        torch.testing.assert_close(actual, reference, rtol=1e-7, atol=1e-8)

    def test_marginals_are_conditioned_on_each_track_forced_start(self) -> None:
        torch.manual_seed(11)
        score = torch.randn((3, 3, 2), dtype=torch.float64)
        noise_score = torch.randn((2, 2), dtype=torch.float64)
        starts = [1, 2]
        decoded = [[(1, 2)], [(2, 2)]]

        actual = decoded_interval_marginals(score, noise_score, decoded, starts)

        for track_index, start in enumerate(starts):
            suffix_score = score[start:, start:, track_index:track_index + 1].contiguous().requires_grad_(True)
            suffix_noise = noise_score[start:, track_index:track_index + 1].contiguous()
            partition = computeLogZ(suffix_score, suffix_noise)
            reference, = torch.autograd.grad(partition.sum(), suffix_score)
            begin, end = decoded[track_index][0]
            self.assertAlmostEqual(
                float(actual[track_index][0]["rawMarginal"]),
                float(reference[end - start, begin - start, 0]),
                places=7,
            )

    def test_rejects_mismatched_track_count_and_out_of_range_intervals(self) -> None:
        score = torch.zeros((2, 2, 1))
        noise_score = torch.zeros((1, 1))
        with self.assertRaisesRegex(ValueError, "track count"):
            decoded_interval_marginals(score, noise_score, [[], []])
        with self.assertRaisesRegex(ValueError, "outside"):
            decoded_interval_marginals(score, noise_score, [[(0, 2)]])


if __name__ == "__main__":
    unittest.main()
