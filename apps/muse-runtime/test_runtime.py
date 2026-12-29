import unittest
from types import SimpleNamespace
from unittest.mock import patch

import pretty_midi
from fastapi.testclient import TestClient
from fastapi import HTTPException
import main

from main import map_crf_evidence, serialize_midi


class RuntimeSerializationTests(unittest.TestCase):
    def test_serialization_preserves_note_timing_pitch_velocity_and_control_changes(self):
        midi = pretty_midi.PrettyMIDI()
        instrument = pretty_midi.Instrument(program=0)
        instrument.notes.append(pretty_midi.Note(
            velocity=87, pitch=60, start=0.125, end=0.875
        ))
        instrument.control_changes.append(pretty_midi.ControlChange(
            number=64, value=127, time=0.5
        ))
        midi.instruments.append(instrument)

        result = serialize_midi(midi)

        self.assertEqual(result["schema"], "pil.transkun-performance-midi")
        self.assertEqual(result["version"], 1)
        self.assertEqual(result["events"][0]["pitch"], 60)
        self.assertEqual(result["events"][0]["velocity"], 87)
        self.assertEqual(result["events"][0]["startSeconds"], 0.125)
        self.assertEqual(result["events"][0]["endSeconds"], 0.875)
        self.assertEqual(result["controlChanges"][0]["number"], 64)
        self.assertEqual(result["controlChanges"][0]["value"], 127)
        self.assertIsNone(result["confidence"])
        self.assertEqual(
            result["confidenceStatus"],
            "raw-crf-marginals-not-calibrated",
        )

    def test_serialization_maps_unambiguous_raw_crf_evidence_by_pitch_and_timing(self):
        midi = pretty_midi.PrettyMIDI()
        instrument = pretty_midi.Instrument(program=0)
        instrument.notes.extend([
            pretty_midi.Note(velocity=80, pitch=64, start=1.0, end=1.5),
            pretty_midi.Note(velocity=75, pitch=60, start=0.0, end=0.5),
        ])
        midi.instruments.append(instrument)
        evidence = [
            {
                "pitch": 60,
                "startSeconds": 0.0,
                "endSeconds": 0.5,
                "sourceIntervals": [{"segmentIndex": 0, "beginFrame": 0, "endFrame": 20, "rawMarginal": 0.81}],
            },
            {
                "pitch": 64,
                "startSeconds": 1.0,
                "endSeconds": 1.5,
                "sourceIntervals": [
                    {"segmentIndex": 0, "beginFrame": 40, "endFrame": 60, "rawMarginal": 0.74},
                    {"segmentIndex": 1, "beginFrame": 0, "endFrame": 20, "rawMarginal": 0.69},
                ],
            },
        ]

        result = serialize_midi(midi, evidence)

        self.assertEqual(result["events"][0]["pitch"], 60)
        self.assertEqual(result["events"][0]["rawCrfEvidence"][0]["rawMarginal"], 0.81)
        self.assertEqual(result["events"][1]["pitch"], 64)
        self.assertEqual(result["events"][1]["rawCrfEvidence"][0]["rawMarginal"], 0.74)
        self.assertEqual(result["confidence"], None)
        self.assertEqual(result["confidenceStatus"], "raw-crf-marginals-not-calibrated")

    def test_ambiguous_repeated_pitch_events_abstain_instead_of_greedy_mismatch(self):
        midi = pretty_midi.PrettyMIDI()
        instrument = pretty_midi.Instrument(program=0)
        instrument.notes.extend([
            pretty_midi.Note(velocity=80, pitch=60, start=1.000, end=1.500),
            pretty_midi.Note(velocity=80, pitch=60, start=1.010, end=1.510),
        ])
        midi.instruments.append(instrument)
        evidence = [
            {
                "pitch": 60,
                "startSeconds": 1.004,
                "endSeconds": 1.504,
                "sourceIntervals": [{"segmentIndex": 0, "rawMarginal": 0.91}],
            },
            {
                "pitch": 60,
                "startSeconds": 1.006,
                "endSeconds": 1.506,
                "sourceIntervals": [{"segmentIndex": 1, "rawMarginal": 0.72}],
            },
        ]

        result = serialize_midi(midi, evidence)

        self.assertEqual(len(result["events"]), 2)
        self.assertTrue(all(event["rawCrfEvidence"] == [] for event in result["events"]))
        self.assertTrue(all(event["rawCrfEvidenceStatus"] == "unavailable" for event in result["events"]))

    def test_one_evidence_item_matching_two_notes_is_not_attached_to_either(self):
        midi = pretty_midi.PrettyMIDI()
        first = pretty_midi.Instrument(program=0)
        second = pretty_midi.Instrument(program=40)
        first.notes.append(pretty_midi.Note(velocity=80, pitch=60, start=1.0, end=1.5))
        second.notes.append(pretty_midi.Note(velocity=80, pitch=60, start=1.0, end=1.5))
        midi.instruments.extend([first, second])
        evidence = [{
            "pitch": 60,
            "startSeconds": 1.0,
            "endSeconds": 1.5,
            "sourceIntervals": [{"segmentIndex": 0, "rawMarginal": 0.9}],
        }]

        result = serialize_midi(midi, evidence)

        self.assertEqual(len(result["events"]), 2)
        self.assertTrue(all(event["rawCrfEvidence"] == [] for event in result["events"]))

    def test_non_finite_evidence_timestamps_are_ignored(self):
        midi = pretty_midi.PrettyMIDI()
        instrument = pretty_midi.Instrument(program=0)
        instrument.notes.append(pretty_midi.Note(velocity=80, pitch=60, start=1.0, end=1.5))
        midi.instruments.append(instrument)
        evidence = [{
            "pitch": 60,
            "startSeconds": float("nan"),
            "endSeconds": 1.5,
            "sourceIntervals": [{"rawMarginal": 0.99}],
        }]

        result = serialize_midi(midi, evidence)

        self.assertEqual(result["events"][0]["rawCrfEvidence"], [])

    def test_invalid_matching_tolerance_is_rejected(self):
        midi = pretty_midi.PrettyMIDI()
        with self.assertRaisesRegex(ValueError, "finite and non-negative"):
            map_crf_evidence(midi, [], float("nan"))

    def test_unmatched_raw_crf_evidence_is_not_attached_to_a_different_note(self):
        midi = pretty_midi.PrettyMIDI()
        instrument = pretty_midi.Instrument(program=0)
        instrument.notes.append(pretty_midi.Note(velocity=80, pitch=64, start=1.0, end=1.5))
        midi.instruments.append(instrument)
        evidence = [{
            "pitch": 60,
            "startSeconds": 0.0,
            "endSeconds": 0.5,
            "sourceIntervals": [{"rawMarginal": 0.99}],
        }]

        result = serialize_midi(midi, evidence)

        self.assertEqual(result["events"][0]["rawCrfEvidence"], [])
        self.assertEqual(result["events"][0]["rawCrfEvidenceStatus"], "unavailable")

    def test_empty_midi_is_an_explicit_empty_transcription(self):
        result = serialize_midi(pretty_midi.PrettyMIDI())
        self.assertEqual(result["events"], [])
        self.assertEqual(result["controlChanges"], [])
        self.assertIsNone(result["confidence"])


class RuntimeAuthenticationTests(unittest.TestCase):
    def test_transcribe_http_route_requires_key_and_accepts_valid_key(self):
        previous = main.RUNTIME_API_KEY
        main.RUNTIME_API_KEY = "expected-secret"

        def fake_transkun(command, **kwargs):
            pretty_midi.PrettyMIDI().write(command[4])
            return SimpleNamespace(returncode=0)

        try:
            client = TestClient(main.app)
            upload = {"audio": ("performance.wav", b"test-audio", "audio/wav")}

            missing = client.post("/v1/transcribe", files=upload)
            wrong = client.post(
                "/v1/transcribe",
                files=upload,
                headers={"x-api-key": "wrong-secret"},
            )
            with patch("main.subprocess.run", side_effect=fake_transkun):
                accepted = client.post(
                    "/v1/transcribe",
                    files=upload,
                    headers={"x-api-key": "expected-secret"},
                )

            self.assertEqual(missing.status_code, 401)
            self.assertEqual(wrong.status_code, 401)
            self.assertEqual(accepted.status_code, 200)
            self.assertEqual(accepted.json()["events"], [])
        finally:
            main.RUNTIME_API_KEY = previous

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
