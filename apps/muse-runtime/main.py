from __future__ import annotations

import json
import math
import os
import secrets
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import pretty_midi
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile

MAX_AUDIO_BYTES = 25 * 1024 * 1024
TRANSKUN_TIMEOUT_SECONDS = int(os.getenv("TRANSKUN_TIMEOUT_SECONDS", "900"))
TRANSKUN_DEVICE = os.getenv("TRANSKUN_DEVICE", "cpu")
RUNTIME_API_KEY = os.getenv("PIL_RUNTIME_API_KEY", "")

app = FastAPI(title="PIL isolated Transkun runtime", version="1.0.0")


def require_runtime_api_key(x_api_key: str | None = Header(default=None)) -> None:
    if not RUNTIME_API_KEY:
        raise HTTPException(status_code=503, detail="Runtime authentication is not configured")
    if not x_api_key or not secrets.compare_digest(x_api_key, RUNTIME_API_KEY):
        raise HTTPException(status_code=401, detail="Invalid runtime API key")


def map_crf_evidence(
    midi: pretty_midi.PrettyMIDI,
    evidence: list[dict[str, Any]],
    tolerance_seconds: float = 0.03,
) -> dict[tuple[int, int], list[dict[str, Any]]]:
    """Attach evidence only where pitch/timing identifies one unique event pair.

    Ambiguous candidate groups are deliberately left unmapped. A greedy nearest
    match can silently swap evidence between repeated notes of the same pitch,
    particularly when MIDI serialization slightly changes event boundaries.
    """
    if not math.isfinite(tolerance_seconds) or tolerance_seconds < 0:
        raise ValueError("Evidence matching tolerance must be finite and non-negative.")

    notes = [
        (instrument_index, note_index, note)
        for instrument_index, instrument in enumerate(midi.instruments)
        for note_index, note in enumerate(instrument.notes)
    ]
    candidates_by_note: dict[tuple[int, int], list[int]] = {}
    notes_by_evidence: dict[int, list[tuple[int, int]]] = {}

    for instrument_index, note_index, note in notes:
        note_key = (instrument_index, note_index)
        candidates: list[int] = []
        for evidence_index, item in enumerate(evidence):
            if item.get("pitch") != note.pitch:
                continue
            start = item.get("startSeconds")
            end = item.get("endSeconds")
            if (
                isinstance(start, bool)
                or isinstance(end, bool)
                or not isinstance(start, (int, float))
                or not isinstance(end, (int, float))
                or not math.isfinite(float(start))
                or not math.isfinite(float(end))
            ):
                continue
            distance = abs(float(start) - note.start) + abs(float(end) - note.end)
            if distance <= tolerance_seconds:
                candidates.append(evidence_index)
                notes_by_evidence.setdefault(evidence_index, []).append(note_key)
        candidates_by_note[note_key] = candidates

    mapped: dict[tuple[int, int], list[dict[str, Any]]] = {}
    for note_key, candidates in candidates_by_note.items():
        # Require a one-to-one candidate in both directions. If either the MIDI
        # note or the sidecar item has multiple plausible partners, abstain.
        if len(candidates) != 1:
            continue
        evidence_index = candidates[0]
        if len(notes_by_evidence.get(evidence_index, [])) != 1:
            continue
        source_intervals = evidence[evidence_index].get("sourceIntervals")
        if isinstance(source_intervals, list) and source_intervals:
            mapped[note_key] = source_intervals
    return mapped


def serialize_midi(
    midi: pretty_midi.PrettyMIDI,
    evidence: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    events: list[dict[str, Any]] = []
    evidence_by_event = map_crf_evidence(midi, evidence or [])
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
                "rawCrfEvidence": evidence_by_event.get((instrument_index, note_index), []),
                "rawCrfEvidenceStatus": (
                    "available-not-calibrated"
                    if evidence_by_event.get((instrument_index, note_index))
                    else "unavailable"
                ),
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
        "confidenceStatus": "raw-crf-marginals-not-calibrated",
    }


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok", "runtime": "transkun-v2", "device": TRANSKUN_DEVICE}


@app.post("/v1/transcribe")
async def transcribe(
    audio: UploadFile = File(...),
    _authorized: None = Depends(require_runtime_api_key),
) -> dict[str, Any]:
    suffix = Path(audio.filename or "audio.wav").suffix.lower()
    if suffix not in {".wav", ".mp3", ".flac", ".m4a", ".ogg", ".webm"}:
        raise HTTPException(status_code=415, detail="Unsupported audio format")
    content = await audio.read(MAX_AUDIO_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="Audio file is empty")
    if len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio exceeds 25 MiB limit")

    with tempfile.TemporaryDirectory(prefix="pil-transkun-") as directory:
        input_path = Path(directory) / f"input{suffix}"
        output_path = Path(directory) / "performance.mid"
        evidence_path = Path(directory) / "evidence.json"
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
                env={**os.environ, "PIL_TRANSKUN_EVIDENCE_PATH": str(evidence_path)},
            )
        except subprocess.TimeoutExpired as exc:
            raise HTTPException(status_code=504, detail="Transkun transcription timed out") from exc
        if result.returncode != 0 or not output_path.is_file():
            # Do not expose paths, environment details, or raw subprocess output to callers.
            raise HTTPException(status_code=502, detail="Transkun transcription failed")
        try:
            midi = pretty_midi.PrettyMIDI(str(output_path))
        except Exception as exc:
            raise HTTPException(status_code=502, detail="Transkun produced invalid MIDI") from exc
        raw_evidence: list[dict[str, Any]] = []
        if evidence_path.is_file():
            try:
                loaded_evidence = json.loads(evidence_path.read_text(encoding="utf-8"))
                if isinstance(loaded_evidence, list):
                    raw_evidence = [item for item in loaded_evidence if isinstance(item, dict)]
            except (OSError, json.JSONDecodeError):
                # The transcription remains usable, but its evidence mapping is absent.
                raw_evidence = []
        return serialize_midi(midi, raw_evidence)
