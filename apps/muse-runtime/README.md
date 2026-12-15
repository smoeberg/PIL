# Isolated Transkun runtime

PIL's Transkun V2 runtime is a separate CPU-only container. The Muse worker
orchestrates it with the isolated PM2S context runtime and the shared score
alignment package. Because Transkun does not provide calibrated per-note
confidence, the current pipeline abstains instead of emitting musical claims.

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

Each note also carries `rawCrfEvidence` when the mapping from the final MIDI
event back to the decoded Transkun CRF intervals is unambiguous. Every source
interval records its segment index, CRF track, frame boundaries, and raw
inclusion marginal. If Transkun merges an incomplete note across segment
boundaries, the final event retains the list of contributing source intervals;
the values are not averaged or collapsed. MIDI matching uses pitch and timing,
not array order, and unmatched evidence is omitted rather than attached to the
wrong note.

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
- The endpoint returns `confidence: null`. Raw CRF inclusion marginals are
  exposed only as `rawCrfEvidence`; they are not calibrated confidence and
  must never be promoted into `confidence` or used as a categorical feedback
  threshold. Transkun output alone is not sufficient for student feedback.
- The CRF evidence is computed with Transkun's optimized forward/backward
  algorithm, conditioned on each track's actual forced segment start, and mapped
  through the pinned upstream segment-merge path.
  Synthetic inference smoke verifies execution and serialization, not accuracy
  or calibration. Real-recording validation and calibration remain mandatory
  before the worker may emit musical observations.
- The default checkpoint is documented upstream as trained without pedal
  extension. Control-change events are passed through if present; absence of
  pedal evidence must not be interpreted as a pedal error.
- The worker now orchestrates this endpoint with PM2S context and shared score
  alignment. The current pipeline still abstains from musical observations
  because Transkun does not provide calibrated per-note confidence. Calibration
  and real-recording validation remain open.

## Real-recording evaluation (not production activation)

Use paired recordings and ground-truth MIDI in a JSONL manifest. Paths are
relative to the manifest file; recording IDs and pseudonymous performer
`group_id` values must be unique per split. A performer group may appear in
only one split:

```json
{"id":"piano-train-001","group_id":"performer-a","split":"train","audio":"audio/train-001.wav","reference_midi":"midi/train-001.mid"}
{"id":"piano-validation-001","group_id":"performer-b","split":"validation","audio":"audio/validation-001.wav","reference_midi":"midi/validation-001.mid"}
{"id":"piano-test-001","group_id":"performer-c","split":"test","audio":"audio/test-001.wav","reference_midi":"midi/test-001.mid"}
```

With the runtime available at `http://127.0.0.1:8001`:

```bash
python apps/muse-runtime/evaluate_transcriptions.py \
  --manifest ./dataset/manifest.jsonl \
  --runtime-url http://127.0.0.1:8001 \
  --output ./evaluation/report.json \
  --calibration-output ./evaluation/isotonic-evaluation-only.json
```

The evaluator performs one-to-one pitch/onset matching against the reference
MIDI, reports note precision/recall/F1 and onset/offset errors, and evaluates
the conservative minimum raw interval marginal as a diagnostic feature. If
the training split has enough events and both correct/incorrect examples, it
fits isotonic regression on **train only** and reports held-out validation/test
Brier score and ECE. The calibration artifact is explicitly marked
`evaluation-only-not-activated`.

Keep the train, validation and test recordings disjoint. Prefer split
boundaries by student/performer and recording session, not by random note
events. The evaluator does not activate confidence in the worker. Production
activation still requires real student recordings across ability levels,
held-out performance, teacher review and an explicit separate change to the
worker's abstention policy.
