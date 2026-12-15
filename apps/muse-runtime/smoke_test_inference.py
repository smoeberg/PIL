from __future__ import annotations

import math
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

import pretty_midi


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
        write_synthetic_piano_wav(audio_path)

        subprocess.run(
            [
                "python", "-m", "transkun.transcribe",
                str(audio_path), str(midi_path),
                "--device", "cpu",
            ],
            check=True,
            timeout=900,
        )

        if not midi_path.is_file() or midi_path.stat().st_size <= 0:
            raise RuntimeError("Transkun did not produce a non-empty MIDI file")

        midi = pretty_midi.PrettyMIDI(str(midi_path))
        notes = [note for instrument in midi.instruments for note in instrument.notes]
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
