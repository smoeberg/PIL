import unittest

import pretty_midi

from main import serialize_midi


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

    def test_empty_midi_is_an_explicit_empty_transcription(self):
        result = serialize_midi(pretty_midi.PrettyMIDI())
        self.assertEqual(result["events"], [])
        self.assertEqual(result["controlChanges"], [])
        self.assertIsNone(result["confidence"])


if __name__ == "__main__":
    unittest.main()
