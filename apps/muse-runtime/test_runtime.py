import pretty_midi

from main import serialize_midi


def test_serialization_preserves_note_timing_pitch_velocity_and_control_changes():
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

    assert result["schema"] == "pil.transkun-performance-midi"
    assert result["version"] == 1
    assert result["events"] == [{
        "eventId": "transkun:0:0",
        "instrumentIndex": 0,
        "program": 0,
        "isDrum": False,
        "pitch": 60,
        "velocity": 87,
        "startSeconds": 0.125,
        "endSeconds": 0.875,
    }]
    assert result["controlChanges"][0]["number"] == 64
    assert result["controlChanges"][0]["value"] == 127
    assert result["confidence"] is None
    assert result["confidenceStatus"] == "not-provided-by-transkun-checkpoint"


def test_empty_midi_is_an_explicit_empty_transcription():
    result = serialize_midi(pretty_midi.PrettyMIDI())
    assert result["events"] == []
    assert result["controlChanges"] == []
    assert result["confidence"] is None
