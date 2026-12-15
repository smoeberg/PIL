# Isolated Transkun runtime

PIL's Transkun V2 runtime is a separate CPU-only container. It is intentionally
not yet wired into the Muse worker's observation endpoint: Transkun emits
performance MIDI events, not calibrated per-note confidence or validated
score-comparison observations.

## Run locally

```bash
docker compose build muse-runtime
docker compose up -d muse-runtime
curl http://127.0.0.1:8001/healthz
```

Submit a supported audio file (WAV, MP3, FLAC, M4A, OGG, or WebM):

```bash
curl -F "audio=@performance.wav" http://127.0.0.1:8001/v1/transcribe
```

The response preserves MIDI pitch, velocity, raw onset/offset seconds, and
control-change events. Event IDs are stable only within the returned
transcription. Raw performance timing is not quantized by PM2S.

## Safety and limitations

- The upstream Transkun source is pinned to commit
  `c5cb8370e17b4a1650b5971ba87ee4b0d208e5b6`; its bundled V2 checkpoint is
  included at that revision. The upstream MIT license is retained in the
  source checkout inside the image.
- The upstream packaging metadata currently nests its requirements list;
  the image build applies a narrow packaging correction.
- The upstream CLI currently forces MP3 decoding; the image applies a narrow
  change to let ffmpeg identify the actual uploaded audio format.
- CPU-only PyTorch and torchaudio are installed on the same pinned release.
- The image build runs both serializer unit tests and a CPU inference smoke test
  using a deterministic, locally synthesized piano-like WAV. This verifies
  checkpoint loading, audio decoding, model inference, MIDI writing, and MIDI
  parsing; it is not an accuracy benchmark or a substitute for validation on
  real student recordings.
- The endpoint returns `confidence: null`. It must never be converted into
  an invented confidence score. Transkun output alone is not sufficient for
  categorical student feedback.
- The default checkpoint is documented upstream as trained without pedal
  extension. Control-change events are passed through if present; absence of
  pedal evidence must not be interpreted as a pedal error.
- This is an isolated transcription boundary, not the finished Muse pipeline.
  PM2S context, original-event index mapping, alignment, calibration, and
  evidence-based abstention remain separate subsequent milestones.
