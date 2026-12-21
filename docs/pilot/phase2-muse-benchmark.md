# Phase 2 — Muse benchmark execution

**Status:** benchmark infrastructure is implemented; no real-recording result is claimed yet.

## Objective

Validate Transkun V2 + PM2S + score alignment on real piano recordings before any musical observation or AI feedback is activated.

## Dataset contract

Use paired:
- real piano recording;
- reference MIDI describing what was actually performed;
- pseudonymous performer/session group.

Required splits:
- train
- validation
- test

A performer/session group must occur in exactly one split. The test split is locked before threshold selection.

## Primary metrics

- note precision, recall and F1;
- median onset error;
- median offset error;
- raw CRF evidence coverage;
- diagnostic Brier/ECE for the raw marginal feature;
- held-out isotonic calibration, evaluation-only, reported only on validation/test;
- performer-cluster bootstrap 95% intervals for note metrics, evidence coverage and calibration diagnostics.

No isotonic metrics or calibrated bootstrap intervals are emitted for `train`. `calibrationProtocol` records `fitSplit: train`, `evaluationSplits: [validation, test]`, and the exclusion of training metrics from calibration evaluation. Raw marginal Brier/ECE remains a diagnostic, not activated confidence.

The bootstrap resamples complete performer `group_id` clusters with replacement. Recordings from the same performer stay together; individual notes are never treated as independent sampling units. Fewer than two performers yields `insufficient-performers` and null interval bounds rather than a misleading zero-width interval.

Each split also reports `byLevel`, `byRecordingDevice` and `byNoiseCondition`. The optional manifest `noise` field is used when present, with `room` as fallback. `metricDefinitions` distinguishes transcription matches from calibration labels, and `calibrationLabelCounts` shows positive, negative and unscored predictions.

## Current safety gate

The production worker MUST continue to abstain.

Transkun exposes raw CRF interval marginals but no calibrated per-note confidence. The evaluator may fit an isotonic mapping as an **evaluation-only artifact**; the production worker must not load it until a separate approval changes the abstention policy.

## Execution

Run:

```bash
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

Set the metadata variables to the actual, non-secret runtime values. The report records `evaluatorVersion`, `manifestSha256`, the Transkun commit/checkpoint/checksum, runtime configuration and `runtime.metadataStatus`. Missing metadata is reported as `incomplete`; it is never invented.

The dataset must not contain real student recordings until the legal/data-governance gate is approved.

## Exit criteria

Phase 2 is not green until:

1. real recordings exist across at least beginner, intermediate and advanced ability groups;
2. reference MIDI ground truth has been reviewed;
3. train/validation/test are performer-disjoint;
4. held-out metrics are reported with uncertainty;
5. confidence calibration is evaluated without leakage;
6. abstention behavior is measured;
7. a teacher-blinded sample review has been completed;
8. the production worker remains abstaining unless the explicit go/no-go decision is approved.
