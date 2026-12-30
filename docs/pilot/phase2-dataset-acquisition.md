# Phase 2 — Muse benchmark dataset acquisition protocol

Status: **ready for adult-volunteer data collection after source/legal approval; child and student recordings remain blocked.** No real student recordings are included in the repository.

This protocol turns the Phase 2 benchmark contract into an executable data-collection checklist. The repository must remain free of identifiable or otherwise restricted recordings.

## 1. Dataset unit

Each benchmark row represents exactly one recording paired with one independently reviewed reference MIDI:

- audio: original piano performance recording
- reference_midi: score/performance ground truth used for evaluation
- group_id: pseudonymous performer/session group
- split: train, validation, or test
- recording metadata: instrument, device, room, repertoire and level
- provenance: source, legal basis, retention, access approval and reference-MIDI QC

The manifest is JSONL and is validated by apps/muse-runtime/manifest.py against apps/muse-runtime/manifest-schema.json.

## 2. Collection order

1. **Approve source and legal basis before ingest.**
   - Start with adult volunteers and documented permission for benchmark evaluation.
   - The manifest validator accepts only `subject_type=adult` or `subject_type=synthetic`; adult recordings must have `consent_status=approved`.
   - Child recordings are rejected by both the runtime manifest validator and JSON Schema, even if a consent field is marked approved. Re-enabling child data requires a separate governance decision and reviewed code/schema change; consent alone is not sufficient.
   - Do not ingest real student recordings until the project GDPR/DPIA/DPA/data-governance gate is approved.
2. **Capture or obtain the original audio.**
   - Preserve the original file as the benchmark source.
   - Record instrument, recording device, room and repertoire metadata.
   - Keep identifying information outside the benchmark manifest.
3. **Create or obtain reference MIDI.**
   - Reference MIDI must describe the performed musical events, not merely a generic score when the performance differs materially.
   - An independent reviewer must verify the reference MIDI.
   - Record annotation uncertainty honestly.
4. **Assign a pseudonymous group_id.**
   - A performer/session group must never cross train/validation/test.
   - Do not put names, emails or student IDs in the manifest.
5. **Lock the test split.**
   - Select the test performers before threshold selection or calibration.
   - Do not move recordings between splits after evaluation begins.
6. **Run manifest validation.**
   - Verify files exist.
   - Verify paths remain inside the dataset directory.
   - Verify recording IDs and file references are unique.
   - Verify performer groups are split-disjoint.
   - Verify provenance and consent rules.
7. **Run the evaluator.**
   - Use the Phase 2 evaluator to produce per-split F1, precision/recall, timing error, raw-evidence coverage and recording-level bootstrap uncertainty.
   - Isotonic calibration remains evaluation-only.
8. **Review a teacher-blinded sample.**
   - Review false positives, false negatives and borderline cases.
   - Record qualitative failure modes separately from model metrics.

## 3. Minimum benchmark composition

Before treating the benchmark as a go/no-go result, target:

- at least 3 independent performer groups in each split;
- beginner, intermediate and advanced repertoire/performances represented in the overall dataset;
- multiple recording devices and rooms where available;
- enough test recordings to make the recording-level bootstrap interval useful;
- no performer/session group shared across splits.

These are collection targets, not claims about the current dataset.

## 4. Data-quality gate

A recording is **not benchmark-ready** if any of the following is true:

- reference MIDI has not received independent QC;
- performer identity cannot be represented by a stable pseudonymous group;
- legal basis/access approval is missing;
- adult consent is missing;
- the performer is a child (currently prohibited by the manifest contract);
- audio or MIDI is incomplete/corrupt;
- the reference MIDI does not represent the performed events sufficiently for note-level comparison;
- split assignment is ambiguous;
- identifying information is embedded in benchmark metadata.

Rejected recordings should remain outside the benchmark manifest.

## 5. Reproducibility

Keep the following with the private benchmark package, not in the public repository when restricted data is involved:

- immutable audio files;
- reference MIDI files;
- the final manifest;
- dataset version identifier;
- collection/review dates;
- reviewer records;
- evaluator command and configuration;
- generated evaluation report;
- calibration artifact, clearly marked evaluation-only.

The public repository should contain only schemas, validation logic, documentation and synthetic fixtures.

## 6. Execution command

From the repository root, with the Muse runtime available:

    python apps/muse-runtime/evaluate_transcriptions.py --manifest ./dataset/manifest.jsonl --runtime-url http://127.0.0.1:8001 --output ./evaluation/report.json --calibration-output ./evaluation/isotonic-evaluation-only.json

The evaluator currently keeps production confidence disabled. A successful benchmark therefore does **not** activate confidence in the worker.

## Exit condition

Phase 2 dataset collection is complete only when the benchmark has:

1. performer-disjoint train/validation/test splits;
2. independently reviewed reference MIDI;
3. approved provenance for every recording;
4. locked test data;
5. actual evaluation results with recording-level uncertainty;
6. documented failure modes;
7. teacher-blinded review;
8. an explicit go/no-go decision on whether any confidence signal may leave evaluation-only status.
