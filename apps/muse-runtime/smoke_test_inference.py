from __future__ import annotations

import json
import math
import os
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

import pretty_midi

from main import map_crf_evidence


def write_synthetic_piano_wav(path: Path) -> None:
    sample_rate = 44_100
    notes = [(261.63, 0.0), (329.63, 0.7), (392.00, 1.4), (523.25, 2.1)]
    duration = 3.2
    frames = bytearray()
    for index in range(int(sample_rate * duration)):
        time = index / sample_rate
        sample = 0.0
        for frequency, onset in notes:
            elapsed = time - onset
            if 0.0 <= elapsed < 0.65:
                envelope = min(1.0, elapsed / 0.012) * math.exp(-3.2 * elapsed)
                partials = sum(
                    (1.0 / harmonic) * math.sin(
                        2.0 * math.pi * frequency * harmonic * elapsed
                    )
                    for harmonic in range(1, 7)
                )
                sample += 0.22 * envelope * partials
        value = max(-1.0, min(1.0, sample))
        pcm = int(value * 32767)
        frames.extend(struct.pack("<hh", pcm, pcm))

    with wave.open(str(path), "wb") as output:
        output.setnchannels(2)
        output.setsampwidth(2)
        output.setframerate(sample_rate)
        output.writeframes(frames)


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="transkun-inference-smoke-") as directory:
        root = Path(directory)
        audio_path = root / "synthetic-piano.wav"
        midi_path = root / "transcription.mid"
        evidence_path = root / "evidence.json"
        write_synthetic_piano_wav(audio_path)

        subprocess.run(
            [
                "python", "-m", "transkun.transcribe",
                str(audio_path), str(midi_path),
                "--device", "cpu",
            ],
            check=True,
            timeout=900,
            env={**os.environ, "PIL_TRANSKUN_EVIDENCE_PATH": str(evidence_path)},
        )

        if not midi_path.is_file() or midi_path.stat().st_size <= 0:
            raise RuntimeError("Transkun did not produce a non-empty MIDI file")

        midi = pretty_midi.PrettyMIDI(str(midi_path))
        notes = [note for instrument in midi.instruments for note in instrument.notes]
        if not evidence_path.is_file():
            raise RuntimeError("Transkun did not write the requested CRF evidence sidecar")
        evidence = json.loads(evidence_path.read_text(encoding="utf-8"))
        if not isinstance(evidence, list) or len(evidence) != len(notes):
            raise RuntimeError("Transkun CRF sidecar does not match final MIDI note count")
        mapped = map_crf_evidence(midi, evidence)
        if len(mapped) != len(notes):
            raise RuntimeError("Not every final MIDI note retained its CRF interval provenance")
        for item in evidence:
            intervals = item.get("sourceIntervals")
            if not isinstance(intervals, list) or not intervals:
                raise RuntimeError("A final MIDI note has no source CRF intervals")
            for interval in intervals:
                marginal = interval.get("rawMarginal")
                if not isinstance(marginal, (int, float)) or not math.isfinite(marginal) or not 0 <= marginal <= 1:
                    raise RuntimeError("Transkun produced an invalid raw CRF marginal")
                if not isinstance(interval.get("segmentIndex"), int):
                    raise RuntimeError("Transkun CRF provenance is missing its segment index")
                if not isinstance(interval.get("forcedStartFrame"), int):
                    raise RuntimeError("Transkun CRF provenance is missing its forced start frame")
                if not isinstance(interval.get("hasOnset"), bool) or not isinstance(interval.get("hasOffset"), bool):
                    raise RuntimeError("Transkun CRF provenance is missing its boundary flags")
        for note in notes:
            if not (0 <= note.pitch <= 127):
                raise RuntimeError("Transkun produced an invalid MIDI pitch")
            if not (
                math.isfinite(note.start)
                and math.isfinite(note.end)
                and note.start >= 0
                and note.end > note.start
            ):
                raise RuntimeError("Transkun produced invalid note timing")

        print(
            "Transkun CPU inference smoke test passed; "
            f"parsed {len(notes)} note events from synthetic piano audio."
        )


if __name__ == "__main__":
    main()
