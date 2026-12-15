import unittest

import pretty_midi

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
            "not-provided-by-transkun-checkpoint",
        )

    def test_serialization_maps_raw_crf_evidence_by_pitch_and_timing(self):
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


if __name__ == "__main__":
    unittest.main()
