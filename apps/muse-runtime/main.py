from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import pretty_midi
from fastapi import FastAPI, File, HTTPException, UploadFile

MAX_AUDIO_BYTES = 25 * 1024 * 1024
TRANSKUN_TIMEOUT_SECONDS = int(os.getenv("TRANSKUN_TIMEOUT_SECONDS", "900"))
TRANSKUN_DEVICE = os.getenv("TRANSKUN_DEVICE", "cpu")

app = FastAPI(title="PIL isolated Transkun runtime", version="1.0.0")


def serialize_midi(midi: pretty_midi.PrettyMIDI) -> dict[str, Any]:
    events: list[dict[str, Any]] = []
    controls: list[dict[str, Any]] = []
    for instrument_index, instrument in enumerate(midi.instruments):
        for note_index, note in enumerate(instrument.notes):
            events.append({
                "eventId": f"transkun:{instrument_index}:{note_index}",
                "instrumentIndex": instrument_index,
                "program": instrument.program,
                "isDrum": instrument.is_drum,
                "pitch": note.pitch,
                "velocity": note.velocity,
                "startSeconds": note.start,
                "endSeconds": note.end,
            })
        for control_index, control in enumerate(instrument.control_changes):
            controls.append({
                "controlId": f"transkun:{instrument_index}:cc:{control_index}",
                "instrumentIndex": instrument_index,
                "number": control.number,
                "value": control.value,
                "timeSeconds": control.time,
            })
    events.sort(key=lambda event: (event["startSeconds"], event["instrumentIndex"], event["eventId"]))
    controls.sort(key=lambda event: (event["timeSeconds"], event["instrumentIndex"], event["controlId"]))
    return {
        "schema": "pil.transkun-performance-midi",
        "version": 1,
        "timeUnit": "seconds",
        "pitchConvention": "midi-note-number",
        "events": events,
        "controlChanges": controls,
        "confidence": None,
        "confidenceStatus": "not-provided-by-transkun-checkpoint",
    }


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok", "runtime": "transkun-v2", "device": TRANSKUN_DEVICE}


@app.post("/v1/transcribe")
async def transcribe(audio: UploadFile = File(...)) -> dict[str, Any]:
    suffix = Path(audio.filename or "audio.wav").suffix.lower()
    if suffix not in {".wav", ".mp3", ".flac", ".m4a", ".ogg"}:
        raise HTTPException(status_code=415, detail="Unsupported audio format")
    content = await audio.read(MAX_AUDIO_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Audio file is empty")
    if len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio exceeds 25 MiB limit")

    with tempfile.TemporaryDirectory(prefix="pil-transkun-") as directory:
        input_path = Path(directory) / f"input{suffix}"
        output_path = Path(directory) / "performance.mid"
        input_path.write_bytes(content)
        command = [
            "python", "-m", "transkun.transcribe",
            str(input_path), str(output_path),
            "--device", TRANSKUN_DEVICE,
        ]
        try:
            result = subprocess.run(
                command, capture_output=True, text=True,
                timeout=TRANSKUN_TIMEOUT_SECONDS, check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(status_code=504, detail="Transkun transcription timed out") from exc
        if result.returncode != 0 or not output_path.is_file():
            # Do not expose paths, environment details, or raw subprocess output to callers.
            app.logger if hasattr(app, "logger") else None
            raise HTTPException(status_code=502, detail="Transkun transcription failed")
        try:
            midi = pretty_midi.PrettyMIDI(str(output_path))
        except Exception as exc:
            raise HTTPException(status_code=502, detail="Transkun produced invalid MIDI") from exc
        return serialize_midi(midi)
