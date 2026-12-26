# Recording lifecycle

Status: implemented as part of Phase 3.

A student recording has an explicit upload lifecycle:

- `DRAFT`: metadata exists, but no audio file is attached.
- `UPLOADED`: the audio file is stored and the recording is eligible for analysis.

The API backfills existing assets with a storage key to `UPLOADED` during migration.

## Analysis gate

A recording cannot create an analysis job until it is `UPLOADED` and has a storage key. This prevents workers from claiming jobs that have no audio payload.

A recording may have only one active analysis job at a time (`PENDING` or `RUNNING`). A completed or failed job may be followed by a new analysis run when needed.

## User-visible behavior

The student recording library shows whether the file is uploaded and only offers analysis when the recording is ready. Analysis progress is still represented by the persisted `AnalysisJobPhase` state machine.

## Deletion

Deleting an audio asset removes its stored file first and then deletes the database asset. Cascading relations remove its analysis jobs and observations. Feedback keeps its record but loses the optional audio reference through the existing `SetNull` relation.
