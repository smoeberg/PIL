from __future__ import annotations

import unittest

import numpy as np
from fastapi import HTTPException
import main

from beat_grid import extract_beat_grid
from main import PerformanceEvent, encode_events, infer_context


class FakeSession:
    def __init__(self, outputs):
        self.outputs = outputs

    def run(self, _names, _feed):
        return self.outputs


class PM2SRuntimeTests(unittest.TestCase):
    def events(self):
        return [
            PerformanceEvent(eventId="evt-b", instrumentIndex=0, pitch=64, velocity=90, startSeconds=0.5, endSeconds=1.0),
            PerformanceEvent(eventId="evt-a", instrumentIndex=0, pitch=60, velocity=80, startSeconds=0.0, endSeconds=0.4),
        ]

    def test_encoder_matches_531_feature_contract_and_keeps_ids(self):
        features, ordered = encode_events(self.events())
        self.assertEqual(features.shape, (1, 2, 531))
        self.assertEqual([event.eventId for event in ordered], ["evt-a", "evt-b"])
        self.assertEqual(features[0, 0, 60], 1.0)
        self.assertEqual(features[0, 0, 128], 1.0)
        self.assertEqual(features[0, 1, 64], 1.0)
        self.assertEqual(features[0, 1, 128 + 50], 1.0)
        self.assertAlmostEqual(float(features[0, 1, 530]), 90 / 127)

    def test_context_maps_every_prediction_back_to_original_event_id(self):
        beat = np.array([[0.1, 0.9]], dtype=np.float32)
        downbeat = np.array([[0.8, 0.2]], dtype=np.float32)
        hand = np.array([[0.2, 0.9]], dtype=np.float32)
        key = np.zeros((1, 2, 12), dtype=np.float32)
        key[0, :, 0] = 1.0
        timesig = np.array([[0.1, 0.8]], dtype=np.float32)
        fake = {
            "beat": FakeSession([beat, downbeat]),
            "hand": FakeSession([hand]),
            "key": FakeSession([key]),
            "timesig": FakeSession([timesig]),
        }
        result = infer_context(self.events(), fake)
        self.assertEqual([event["eventId"] for event in result["events"]], ["evt-a", "evt-b"])
        self.assertEqual([event["sequenceIndex"] for event in result["events"]], [0, 1])
        self.assertAlmostEqual(result["events"][0]["handPartScore"], 0.2)
        self.assertAlmostEqual(result["events"][1]["handPartScore"], 0.9)
        self.assertEqual(result["events"][0]["keyDistribution"][0]["key"], "C")

    def test_first_onset_shift_is_zero_even_when_first_note_starts_late(self):
        event = PerformanceEvent(eventId="late", instrumentIndex=0, pitch=60, velocity=80, startSeconds=0.75, endSeconds=1.0)
        features, _ = encode_events([event, PerformanceEvent(eventId="later", instrumentIndex=0, pitch=62, velocity=80, startSeconds=1.0, endSeconds=1.2)])
        self.assertEqual(features[0, 0, 128], 1.0)
        self.assertEqual(features[0, 0, 203], 0.0)

    def test_beat_grid_uses_detected_anchors_and_fills_missing_beats(self):
        result = extract_beat_grid(
            np.asarray([0.0, 0.5, 1.5, 2.0]),
            np.asarray([0.9, 0.8, 0.8, 0.8]),
            np.asarray([0.9, 0.0, 0.0, 0.0]),
            ["e0", "e1", "e2", "e3"],
        )
        self.assertEqual(result["status"], "AVAILABLE")
        self.assertEqual(result["beatTimesSeconds"], [0.0, 0.5, 1.0, 1.5, 2.0])
        self.assertEqual(result["beatAnchors"][0]["sourceEventIds"], ["e0"])
        self.assertEqual(result["beatAnchors"][2]["kind"], "INTERPOLATED")
        self.assertEqual(result["downbeatTimesSeconds"], [0.0])

    def test_beat_grid_abstains_without_model_beat_evidence(self):
        result = extract_beat_grid(
            np.asarray([0.0, 0.5, 1.0]),
            np.zeros(3),
            np.zeros(3),
            ["e0", "e1", "e2"],
        )
        self.assertEqual(result["status"], "ABSTAINED")
        self.assertEqual(result["reason"], "INSUFFICIENT_BEAT_ANCHORS")
        self.assertEqual(result["beatTimesSeconds"], [])

    def test_beat_grid_abstains_outside_supported_tempo_range(self):
        result = extract_beat_grid(
            np.asarray([0.0, 0.2, 0.4, 0.6]),
            np.asarray([0.9, 0.8, 0.9, 0.8]),
            np.zeros(4),
            ["e0", "e1", "e2", "e3"],
        )
        self.assertEqual(result["status"], "ABSTAINED")
        self.assertEqual(result["reason"], "BEAT_INTERVAL_OUT_OF_SUPPORTED_TEMPO_RANGE")

    def test_context_includes_beat_grid_without_losing_event_ids(self):
        beat = np.asarray([[0.9, 0.1]], dtype=np.float32)
        downbeat = np.asarray([[0.8, 0.1]], dtype=np.float32)
        hand = np.asarray([[0.2, 0.9]], dtype=np.float32)
        key = np.zeros((1, 2, 12), dtype=np.float32)
        key[0, :, 0] = 1.0
        timesig = np.asarray([[0.1, 0.8]], dtype=np.float32)
        fake = {
            "beat": FakeSession([beat, downbeat]),
            "hand": FakeSession([hand]),
            "key": FakeSession([key]),
            "timesig": FakeSession([timesig]),
        }
        result = infer_context(self.events(), fake)
        self.assertEqual([event["eventId"] for event in result["events"]], ["evt-a", "evt-b"])
        self.assertEqual(result["beatGrid"]["status"], "ABSTAINED")

    def test_duplicate_event_ids_are_rejected(self):
        events = self.events()
        events[1].eventId = events[0].eventId
        with self.assertRaises(ValueError):
            encode_events(events)


class RuntimeAuthenticationTests(unittest.TestCase):
    def test_inference_authentication_fails_closed_and_compares_keys(self):
        previous = main.RUNTIME_API_KEY
        try:
            main.RUNTIME_API_KEY = ""
            with self.assertRaises(HTTPException) as missing_config:
                main.require_runtime_api_key("test-key")
            self.assertEqual(missing_config.exception.status_code, 503)

            main.RUNTIME_API_KEY = "expected-secret"
            with self.assertRaises(HTTPException) as missing_header:
                main.require_runtime_api_key(None)
            self.assertEqual(missing_header.exception.status_code, 401)
            with self.assertRaises(HTTPException) as wrong_header:
                main.require_runtime_api_key("wrong-secret")
            self.assertEqual(wrong_header.exception.status_code, 401)
            self.assertIsNone(main.require_runtime_api_key("expected-secret"))
        finally:
            main.RUNTIME_API_KEY = previous


if __name__ == "__main__":
    unittest.main()
