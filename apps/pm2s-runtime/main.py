from __future__ import annotations

import math
import os
import secrets
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from beat_grid import extract_beat_grid

MODEL_FILES = {
    "beat": "pm2s-beat.onnx",
    "hand": "pm2s-hand.onnx",
    "key": "pm2s-key.onnx",
    "timesig": "pm2s-timesig.onnx",
}
KEY_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
MODEL_DIR = Path(os.environ.get("PM2S_MODEL_DIR", "/opt/pm2s-models"))
RUNTIME_API_KEY = os.getenv("PIL_RUNTIME_API_KEY", "")

app = FastAPI(title="PIL isolated PM2S context runtime", version="1.0.0")


def require_runtime_api_key(x_api_key: str | None = Header(default=None)) -> None:
    if not RUNTIME_API_KEY:
        raise HTTPException(status_code=503, detail="Runtime authentication is not configured")
    if not x_api_key or not secrets.compare_digest(x_api_key, RUNTIME_API_KEY):
        raise HTTPException(status_code=401, detail="Invalid runtime API key")


class PerformanceEvent(BaseModel):
    eventId: str = Field(min_length=1, max_length=256)
    instrumentIndex: int = Field(ge=0)
    pitch: int = Field(ge=0, le=127)
    velocity: int = Field(ge=0, le=127)
    startSeconds: float = Field(ge=0)
    endSeconds: float = Field(gt=0)


class ContextRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    schema_name: str = Field(alias="schema")
    version: int
    timeUnit: str
    events: list[PerformanceEvent] = Field(min_length=2, max_length=10000)


sessions: dict[str, ort.InferenceSession] = {}


def load_sessions() -> dict[str, ort.InferenceSession]:
    loaded: dict[str, ort.InferenceSession] = {}
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    for name, filename in MODEL_FILES.items():
        path = MODEL_DIR / filename
        if not path.is_file():
            raise RuntimeError(f"Required PM2S model is missing: {filename}")
        session = ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])
        inputs = session.get_inputs()
        if len(inputs) != 1 or inputs[0].name != "feat":
            raise RuntimeError(f"Unexpected {name} model input contract")
        loaded[name] = session
    return loaded


@app.on_event("startup")
def startup() -> None:
    global sessions
    sessions = load_sessions()


def encode_events(events: list[PerformanceEvent]) -> tuple[np.ndarray, list[PerformanceEvent]]:
    # Match PM2S read_note_sequence ordering while retaining an explicit event-ID map.
    ordered = sorted(events, key=lambda event: (event.startSeconds, event.instrumentIndex, event.eventId))
    if len({event.eventId for event in ordered}) != len(ordered):
        raise ValueError("Performance event IDs must be unique")
    previous_onset = 0.0
    features = np.zeros((1, len(ordered), 531), dtype=np.float32)
    for index, event in enumerate(ordered):
        if not math.isfinite(event.startSeconds) or not math.isfinite(event.endSeconds):
            raise ValueError("Performance event times must be finite")
        if event.endSeconds <= event.startSeconds:
            raise ValueError("Performance event duration must be positive")
        if index and event.startSeconds < previous_onset:
            raise ValueError("Performance events are not ordered")
        onset_shift = 0.0 if index == 0 else min(4.0, max(0.0, event.startSeconds - previous_onset))
        onset_bucket = int(round(onset_shift / 0.01))
        features[0, index, event.pitch] = 1.0
        features[0, index, 128 + onset_bucket] = 1.0
        features[0, index, 529] = event.endSeconds - event.startSeconds
        features[0, index, 530] = event.velocity / 127.0
        previous_onset = event.startSeconds
    return features, ordered


def _vector(output: np.ndarray, expected: int, name: str) -> np.ndarray:
    values = np.asarray(output, dtype=np.float32).reshape(-1)
    if values.shape[0] != expected or not np.isfinite(values).all():
        raise RuntimeError(f"PM2S {name} model returned invalid output")
    return values


def infer_context(events: list[PerformanceEvent], model_sessions: dict[str, ort.InferenceSession]) -> dict[str, Any]:
    features, ordered = encode_events(events)
    feed = {"feat": features}
    count = len(ordered)
    beat_out = model_sessions["beat"].run(None, feed)
    hand_out = model_sessions["hand"].run(None, feed)
    key_out = model_sessions["key"].run(None, feed)
    time_out = model_sessions["timesig"].run(None, feed)
    if len(beat_out) != 2:
        raise RuntimeError("PM2S beat model returned an invalid output contract")
    beat = _vector(beat_out[0], count, "beat")
    downbeat = _vector(beat_out[1], count, "downbeat")
    hand = _vector(hand_out[0], count, "hand")
    key_values = np.asarray(key_out[0], dtype=np.float32)
    if key_values.shape != (1, count, 12):
        raise RuntimeError("PM2S key model returned an invalid output contract")
    key_values = key_values[0]
    time_signature = _vector(time_out[0], count, "time-signature")
    if not all(np.isfinite(values).all() for values in (beat, downbeat, hand, key_values, time_signature)):
        raise RuntimeError("PM2S returned non-finite model outputs")

    beat_grid = extract_beat_grid(
        np.asarray([event.startSeconds for event in ordered], dtype=np.float64),
        beat,
        downbeat,
        [event.eventId for event in ordered],
    )

    by_id = []
    for index, event in enumerate(ordered):
        distribution = key_values[index]
        by_id.append({
            "eventId": event.eventId,
            "sequenceIndex": index,
            "beatProbability": float(beat[index]),
            "downbeatProbability": float(downbeat[index]),
            "handPartScore": float(hand[index]),
            "keyDistribution": [
                {"key": KEY_NAMES[key_index], "score": float(distribution[key_index])}
                for key_index in range(12)
            ],
            "threeBasedTimeSignatureScore": float(time_signature[index]),
        })
    return {
        "schema": "pil.pm2s-performance-context",
        "version": 1,
        "source": "PM2S-ONNX",
        "eventOrder": "startSeconds,instrumentIndex,eventId",
        "events": by_id,
        "beatGrid": beat_grid,
        "limitations": [
            "PM2S scores are model outputs, not calibrated confidence values.",
            "Beat, downbeat, hand, key and time-signature context do not establish score alignment.",
            "Raw Transkun event timing is unchanged and remains authoritative for performance timing.",
        ],
    }


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok", "runtime": "pm2s-onnx", "device": "cpu"}


@app.post("/v1/context")
def context(
    request: ContextRequest,
    _authorized: None = Depends(require_runtime_api_key),
) -> dict[str, Any]:
    if request.schema_name != "pil.transkun-performance-midi" or request.version != 1:
        raise HTTPException(status_code=400, detail="Unsupported performance MIDI schema")
    if request.timeUnit != "seconds":
        raise HTTPException(status_code=400, detail="Performance event times must be seconds")
    try:
        return infer_context(request.events, sessions)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail="PM2S context inference failed") from exc
