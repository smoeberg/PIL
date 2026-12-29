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
curl -H "x-api-key: $PIL_RUNTIME_API_KEY" \
  -F "audio=@performance.wav" http://127.0.0.1:8001/v1/transcribe
```

The response preserves MIDI pitch, velocity, raw onset/offset seconds, and
control-change events. Event IDs are stable only within the returned
transcription. Raw performance timing is not quantized by PM2S.

Each note also carries `rawCrfEvidence` when the mapping from the final MIDI
event back to the decoded Transkun CRF intervals is unambiguous. Every source
interval records its segment index, CRF track, frame boundaries, and raw
inclusion marginal. If Transkun merges an incomplete note across segment
boundaries, the final event retains the list of contributing source intervals;
the values are not averaged or collapsed. MIDI matching uses pitch and timing, not array order. Evidence is attached only
when the candidate is unique in both directions: one sidecar item for one MIDI
note and one MIDI note for that sidecar item. Repeated same-pitch notes or any
other ambiguous candidate group are left without evidence rather than resolved
with a greedy nearest-match heuristic.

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

Use paired original recordings and independently quality-controlled reference
MIDI in a JSONL manifest. `manifest.py` validates every entry, and
`manifest-schema.json` describes the required contract; see the
[benchmark dataset protocol](../../docs/pilot/benchmark-dataset.md).
Paths must be relative to the manifest file and stay inside its directory.
Recording IDs must be unique, file references must not be reused, and a
pseudonymous performer `group_id` may appear in only one split.

The following is a synthetic schema example, not a dataset or an approval:

```json
{"id":"synthetic-train-001","group_id":"synthetic-performer-a","split":"train","audio":"audio/synthetic-train-001.wav","reference_midi":"midi/synthetic-train-001.mid","instrument":"synthetic piano","recording_device":"synthetic fixture","room":"synthetic fixture","noise":"synthetic fixture","repertoire":"synthetic fixture","level":"controlled-test","annotation_uncertainty":"none-synthetic-fixture","provenance":{"source":"synthetic-fixture","subject_type":"synthetic","consent_status":"not-applicable","legal_basis":"synthetic-no-personal-data","access_approved":true,"retention":"test-fixture-only","original_recording":true,"reference_midi_qc":{"status":"independent","reviewer_id":"synthetic-reviewer"}}}
```

Create analogous validation and test entries with all required fields and
distinct performer groups. No real recordings or reference MIDI are included
in this repository. Child recordings require approved consent, a documented
legal basis and approved access; use lawful adult or synthetic material until
those gates are complete.

Run the manifest validation tests with:

```bash
python apps/muse-runtime/test_manifest.py
```

With the runtime available at `http://127.0.0.1:8001`, export the same
secret configured in the runtime container. The evaluator sends it as
`x-api-key` and never writes it to the report:

```bash
export PIL_RUNTIME_API_KEY="same-secret-as-runtime"
python apps/muse-runtime/evaluate_transcriptions.py \
  --manifest ./dataset/manifest.jsonl \
  --runtime-url http://127.0.0.1:8001 \
  --output ./evaluation/report.json \
  --calibration-output ./evaluation/isotonic-evaluation-only.json \
  --transkun-commit "$TRANSKUN_COMMIT" \
  --transkun-checkpoint "$TRANSKUN_CHECKPOINT" \
  --transkun-checkpoint-sha256 "$TRANSKUN_CHECKPOINT_SHA256" \
  --runtime-config "$PIL_RUNTIME_CONFIG"
```

Set those variables to the actual, non-secret runtime values. The report records
`evaluatorVersion`, `manifestSha256`, runtime metadata and a `metadataStatus`;
missing values are reported as `incomplete`, never invented. Sensitive runtime
configuration values are redacted.

The evaluator performs one-to-one pitch/onset matching against the reference
MIDI, reports note precision/recall/F1, false/missing notes and onset/offset
errors, and evaluates the conservative minimum raw interval marginal as a
diagnostic feature. If the training split has enough events and both
correct/incorrect examples, it fits isotonic regression on **train only** and
reports held-out validation/test Brier score and ECE. No isotonic metrics or
calibrated bootstrap intervals are emitted for `train`; `calibrationProtocol`
records the held-out evaluation split contract. `metricDefinitions` and
`calibrationLabelCounts` keep transcription matches separate from calibration
labels. Reports include `byLevel`, `byRecordingDevice` and `byNoiseCondition`
(the optional `noise` field falls back to `room`). Uncertainty intervals use a
deterministic performer-`group_id` cluster bootstrap; notes are not treated as
independent sampling units. Fewer than two performers yields null interval
bounds with `insufficient-performers` status. The calibration artifact is explicitly marked
`evaluation-only-not-activated`.

Keep the train, validation and test recordings disjoint. Prefer split
boundaries by student/performer and recording session, not by random note
events. The evaluator does not activate confidence in the worker. Production
activation still requires real student recordings across ability levels,
held-out performance, teacher review and an explicit separate change to the
worker's abstention policy.
