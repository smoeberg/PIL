# Phase 2 benchmark preflight

Before a private benchmark run, validate the manifest and dataset readiness:

    python apps/muse-runtime/benchmark_preflight.py --manifest ./dataset/manifest.jsonl --output ./evaluation/preflight.json

The preflight requires, by default, at least three performer groups in each
train/validation/test split and coverage of beginner, intermediate and
advanced levels.

It validates the existing manifest contract first, including file existence,
provenance, independent reference-MIDI QC and performer-disjoint splits.

A `ready` result means the dataset satisfies these mechanical gates. It does
not mean the recordings are accurate, that Muse meets the acceptance targets,
or that confidence may be activated. The command produces no benchmark
quality metrics.

The preflight is intentionally suitable for the private benchmark package;
real student recordings must remain outside the public repository.
