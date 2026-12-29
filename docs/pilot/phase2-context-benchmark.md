# PM2S and score-alignment benchmark

**Status:** Offline evaluator implemented; no real recording results are claimed.

## Purpose

This phase evaluates the musical context stage separately from transcription:
- PM2S beat and downbeat timing against independent time annotations.
- Score-alignment event mapping against independently reviewed score/performance event pairs.
- Abstention frequency and reasons, including the current expected Transkun-confidence abstention.

It does not call inference services, fit confidence, activate observations, or change the worker's safety policy.

## Input contract

Create a private JSONL manifest. Each row has a unique `id`, pseudonymous `group_id`, `split` (`train`, `validation`, or `test`), and relative `prediction` and `reference` JSON paths. Performer groups must be exclusive to one split. Files must remain inside the manifest directory.

A prediction file contains:
- `pm2s.beatGrid.status`: `AVAILABLE` or `ABSTAINED`;
- `pm2s.beatGrid.beatTimesSeconds` and `downbeatTimesSeconds`;
- `alignment`: the existing `pil.score-performance-alignment` output, including status, matches, missed IDs and extra IDs.

A reference file contains:
- `beatsSeconds` and `downbeatsSeconds`, independently annotated in recording time;
- `alignment.matches`: the reviewed expected `scoreEventId` / `performanceEventId` pairs;
- `alignment.missedScoreEventIds` and `alignment.extraPerformanceEventIds`.

The reference MIDI remains the ground truth for transcription evaluation. The context reference is a separate annotation layer: beat/downbeat times and score-to-performance event mapping. Do not derive it from PM2S predictions or from the score-alignment output being evaluated.

No recordings, MIDI, annotations, consent records or personal data belong in the repository. Keep the manifest and referenced files in the approved private dataset location.

## Metrics

- Beat and downbeat: one-to-one nearest-time matching, default tolerance 70 ms; precision, recall and F1. A full abstention is scored as missing evidence, not silently excluded.
- Beat timing: median and 95th-percentile absolute matched onset error.
- Tempo: median relative interval error, calculated only across adjacent correctly matched beat pairs.
- Score alignment: exact event-pair precision, recall and F1; exact-set checks and count errors for missed score events and extra performance events.
- Abstention: counts by reason and per-split abstention totals.
- Uncertainty: deterministic 95% performer-group cluster-bootstrap intervals for beat, downbeat and alignment F1. Fewer than two performers produces null interval bounds with `insufficient-performers`, not a false zero-width interval.

The evaluator reports train, validation and test separately. Test remains locked until protocol and thresholds are frozen. A report is diagnostic and is never a go/no-go decision by itself.

## Run

From the repository root:

```bash
python apps/muse-runtime/test_evaluate_context.py
python apps/muse-runtime/evaluate_context.py \
  --manifest /approved/private/context-manifest.jsonl \
  --output /approved/private/context-report.json \
  --beat-tolerance-ms 70 \
  --bootstrap-samples 1000
```

## Current safety gate

The production worker continues to abstain because Transkun V2 does not provide calibrated per-note confidence. PM2S model scores are not calibrated confidence and do not establish score alignment. This evaluator does not modify that behavior.

A real benchmark still requires an approved dataset, independent annotations, performer-disjoint splits, held-out results, uncertainty analysis and blinded teacher review. Synthetic tests validate metric behavior only; they do not establish musical accuracy.
