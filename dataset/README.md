# Muse benchmark dataset

This directory is intentionally empty in the public repository.

Real or restricted recordings must be stored in the approved private benchmark location after the GDPR/DPIA/DPA/data-governance gate is complete.

Expected private layout:

    dataset/
      manifest.jsonl
      audio/
        <recording-id>.wav
      midi/
        <recording-id>.mid

Use the manifest schema and validator in:

- apps/muse-runtime/manifest.py
- apps/muse-runtime/manifest-schema.json
- docs/pilot/phase2-muse-benchmark.md
- docs/pilot/phase2-dataset-acquisition.md

Do not commit real student recordings, names, email addresses, student IDs, or other identifying metadata.

Synthetic fixtures may be used in automated tests; they are not benchmark results.
