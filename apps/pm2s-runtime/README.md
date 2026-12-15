# Isolated PM2S ONNX context runtime

This service runs the PM2S beat, downbeat, hand-part, key-signature and
time-signature models separately from Transkun. It accepts the versioned
Transkun performance-MIDI event contract and returns context keyed by the
original Transkun `eventId`.

## Models and licensing

The four ONNX models are pinned to Hugging Face repository
`bulpara/piano-to-score-onnx`, revision
`abf8e4481008a8ffe36149ea4d7d0dc5a65d1296`. The build downloads only these
four files and verifies exact byte sizes and SHA-256 digests before the image
can be built. The source repository identifies the PM2S checkpoints as CC BY
4.0 and the original PM2S code as MIT; attribution and license notices must
be retained. The model image does not download weights at runtime.

## Run locally

```bash
docker compose build pm2s-runtime
docker compose up -d pm2s-runtime
curl http://127.0.0.1:8002/healthz
```

The service exposes `POST /v1/context`. Its request is the
`pil.transkun-performance-midi` v1 response with `events` containing
`eventId`, `instrumentIndex`, `pitch`, `velocity`, `startSeconds` and
`endSeconds`.

## Event mapping and limits

- PM2S input rows are ordered by onset, instrument index and event ID. The
  response includes that sequence index and the original event ID for every
  prediction; duplicate event IDs are rejected.
- The 531-dimensional input encoder follows PM2S: 128-way pitch, 401-way
  onset-shift bucket (10 ms resolution, capped at 4 s), raw duration and
  normalized velocity.
- The output includes a `beatGrid` derived from PM2S beat/downbeat scores
  using the upstream PM2S-style local thresholding and beat-complement
  post-processing. It contains detected/inferred beat anchor times in seconds,
  plus the detected downbeat times. A grid is returned as `AVAILABLE`
  only when at least two strictly increasing anchors remain and every interval
  is within the model's documented 40–240 BPM range; otherwise it explicitly
  returns `ABSTAINED` with a reason.
- The beat/downbeat scores remain model outputs, not calibrated confidence
  values. The beat grid is a temporal aid, not a confidence estimate or score
  alignment result. It must not be used to bypass the separate transcription
  confidence gate.
- Raw Transkun start/end seconds and event IDs are not modified, quantized or
  replaced. Beat anchors are additional context only. This endpoint does not
  generate score MIDI and does not perform score alignment.
- Empty or one-event input is rejected rather than manufacturing context.
- Docker build runs unit tests and a real CPU inference smoke test using
  deterministic MIDI events. This verifies model loading and inference, not
  musical accuracy on student recordings.

This service is not yet connected to the worker or the final Muse observation
contract. That is a later integration milestone after alignment and abstention
rules are implemented and tested.
