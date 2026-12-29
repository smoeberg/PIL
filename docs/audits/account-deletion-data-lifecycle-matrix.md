# Account deletion and personal-data lifecycle matrix

- **Status:** Technical inventory of the current `main` implementation; not a legal determination or an approved retention policy.
- **Scope:** `DELETE /me`, related retention workers, and the Prisma data model.
- **Rule:** “Observed” describes code behavior only. “Decision required” means the data controller must approve the purpose, legal basis, retention period, and handling before production use.
- **No policy is inferred from a database cascade.** A cascade is a technical deletion mechanism, not a retention decision.

## Executive findings

1. `DELETE /me` ends active teaching relationships, deletes several student-owned records and the student's score layers, anonymizes the User row, and writes an audit event.
2. Audio metadata is deleted in the database transaction **before** object-storage deletion is attempted. If storage deletion fails, the request can fail after the database commit, while the storage key has been lost from the database. The current flow does not provide a durable retry record for that object.
3. The retention worker already exists. It purges expired audio, student score layers, and teacher lesson journal entries. The teacher journal default is 365 days after a relationship ends; audio retention is driven by each asset's `retentionUntil` (the GDPR docs describe 90 days as the standard).
4. The current account-deletion E2E covers a student note, empirical event, access grant, login token, relationship, audio objects, user anonymization, and preservation of the teacher's own audio. It does not prove complete deletion or retention behavior for every model.
5. The code and documentation do not establish an approved, complete lifecycle for practice sessions, reflections, feedback, progress evidence, assignments, memberships, invitations, external identities, audit events, or backups. These need explicit decisions and tests.

## Current implementation matrix

| Data / model | Observed behavior on `DELETE /me` or retention | Classification | Gap / required verification |
| --- | --- | --- | --- |
| `User` | Sets status to `DELETED`; clears `displayName` and `email`; keeps row and role. | Anonymized (partial) | Review all remaining user-linked identifiers and indirect re-identification risk. Decide whether role and timestamps remain necessary. |
| `TeachingRelationship` | Active relationships involving the user become `ENDED` with `endsAt`. | Retained, relationship closed | Confirm retention period and whether teacher/student identifiers can remain linked after account deletion. |
| `ScoreLayer` kind `STUDENT` | Student layers for assignments whose relationship has this student are deleted; revisions/proposals cascade. | Deleted | Verify assignments across ended relationships and whether historical teacher proposals contain student data outside the layer. |
| `ScoreLayer` kind `TEACHER` | Explicitly preserved by account deletion. | Retained | Confirm controller-approved purpose, access restrictions, and retention after student deletion. |
| `AudioAnalysisJob` / observations / interpretations | Jobs referencing student score revisions are deleted before those layers; audio-asset relations may also cascade when assets are deleted. | Partially deleted via explicit delete/cascade | Confirm all jobs and derived observations linked to the student are covered, including jobs not linked through a student score revision. |
| `AudioAsset` metadata | Rows uploaded by the deleting user are deleted in the transaction. | Deleted | Storage cleanup is not atomic or durably retryable; see critical finding below. |
| Audio object storage | `storage.remove(storageKey)` runs after DB commit. | Intended deletion | A failed remove leaves an orphan object without a durable DB reference. Add an outbox/tombstone or equivalent retryable deletion record before production. |
| `StudentNote` | Rows with `studentId = userId` are deleted. | Deleted | Check whether any other note-like fields or free-text columns exist in related models. |
| `EmpiricalEvent` / `LearningOutcome` | Events with `studentRef = userId` are deleted; outcomes cascade from events. | Deleted | Audit JSON/source references in other models for duplicated student identifiers or derived personal data. |
| `AccessGrant` | Grants where user is student or teacher are deleted. | Deleted | Confirm this covers every historical access grant and that no separate share-token table exists. |
| `LoginToken` | Tokens for user are deleted. | Deleted | Verify all authentication/session/token mechanisms, including external identity sessions and outstanding invitations. |
| `PracticeSession` and reflections | No explicit deletion in `DELETE /me`. | Not established | Inspect relation semantics and approve whether sessions/reflections are retained, pseudonymized, or deleted; define a retention period and access rules. |
| `Feedback` | No explicit deletion in `DELETE /me`; schema relates student, creator, assignment, interpretation, and optional audio. | Not established | Determine treatment separately for student-authored and teacher-authored feedback; preserve only if justified and minimize identifying links. |
| `ProgressEvidence`, progress assessments and teacher decisions | No explicit account-deletion handling shown in route. | Not established | Map foreign keys, actor/student identifiers, JSON payloads, and cascades. Decide which pedagogical records are necessary and for how long. |
| `Assignment`, pieces and source assets | No explicit account-deletion handling shown in route. | Not established | Establish ownership and shared-record rules. Do not delete shared teaching material merely because one participant leaves. Check source-file storage cleanup. |
| `Membership` and organization records | No explicit membership deactivation in `DELETE /me`. | Not established | Decide how deleted users are removed from organizations, invitations, admin rosters, and access-control queries. |
| `ExternalIdentity` | No explicit handling in `DELETE /me`. | Not established | Verify provider subject identifiers and revocation/deletion obligations. |
| `AuditEvent` | Writes `user.deleted` with actor and resource IDs; existing events are not explicitly purged here. | Retained | Define audit-log purpose, minimization, access, and retention. Avoid retaining direct identifiers longer than necessary. |
| Teacher lesson journal | Separate retention worker deletes records for ended relationships after `TEACHER_JOURNAL_RETENTION_DAYS` (default 365); writes metadata-only audit records. | Time-limited retention | Confirm 365 days with controller; confirm behavior for teacher account deletion and relation termination. |
| Student score layers | Separate retention worker deletes expired `STUDENT` layers when `retentionUntil` is set. | Configurable retention | `SCORE_LAYER_RETENTION_DAYS` is optional; without it, layers do not expire through this worker. |
| Audio retention | Worker deletes expired audio objects first, then metadata rows. | Time-limited retention | Confirm every audio upload sets `retentionUntil`; handle storage deletion failure without losing the retry key. |
| Backups, logs, exports and replicas | Not covered by `DELETE /me` or the inspected retention functions. | Not established | Define backup expiry, restore-time re-deletion/suppression, operational log retention, and export cleanup. |

## Critical technical defect: audio deletion is not retry-safe

The current route:

1. Reads the user's audio storage keys.
2. Deletes the `AudioAsset` rows inside a database transaction.
3. Commits the transaction.
4. Attempts to remove each object from storage.

If step 4 fails, the database no longer contains the key needed to retry. A retry of `DELETE /me` cannot find that object because the user is already `DELETED` and the route returns 404 for non-active users.

The retention function has a related ordering risk: it removes storage objects before deleting metadata rows. If one object removal fails, the batch stops before metadata deletion, which is retryable only if the storage provider's remove semantics are idempotent and the failed key remains in the database.

**Acceptance criteria for a later implementation PR:**

- Persist a deletion job/tombstone containing the storage key and minimal required metadata before losing the asset row.
- Make object deletion idempotent and retryable across process restarts.
- Do not report the whole deletion as complete while required object deletion is pending.
- Keep deletion-job access tightly restricted; do not copy audio content or unnecessary user identifiers into logs.
- Test: storage failure after DB commit; process restart; retry success; repeated deletion; already-missing object; mixed success/failure batch.
- Add equivalent coverage for retention purges.

## Controller decisions required before changing retention policy

The following are deliberately **not** decided by this technical inventory:

1. Which entity is the formal data controller and what legal basis applies to each category?
2. Which pedagogical records must be retained after a student leaves, and for what documented period?
3. May teacher-authored feedback, lesson journals, progress evidence, or score layers remain linked to a pseudonymous student record? Who may access them?
4. Which records must be erased immediately on account deletion, and which may remain under a documented legal obligation or educational purpose?
5. What retention applies to audit logs, backups, replicas, exports, and disaster-recovery copies?
6. What process ensures deleted data is not reintroduced when an older backup is restored?
7. How are parent/guardian rights and requests handled for minors?

The controller should approve these decisions through the DPIA and data-processing agreement. A developer must not select the legal basis or invent retention periods.

## Implementation sequence

1. **Approve the policy:** controller signs off on the data-category matrix, purposes, legal bases, access, and retention periods.
2. **Complete the model inventory:** inspect all Prisma models, foreign keys, JSON/free-text fields, object-storage keys, external services, and operational copies against the approved policy.
3. **Fix durable storage deletion:** implement retryable object deletion with PostgreSQL integration tests. Keep this isolated from policy changes.
4. **Implement model-by-model deletion/retention:** one bounded PR per coherent data domain, preserving shared teacher-owned material only where the approved policy permits it.
5. **Test full lifecycle:** account deletion, retention expiry, storage outage, worker restart, backup restore, and cross-tenant access after deletion.
6. **Update user-facing and controller documentation:** ensure the product's deletion notice matches actual behavior, not intended behavior.

## Evidence inspected

- `apps/api/src/routes/me-routes.ts` — `DELETE /me` implementation.
- `apps/api/src/account-deletion-e2e.ts` — current browser/PostgreSQL/storage deletion journey and its assertions.
- `apps/api/src/retention.ts` and `apps/api/src/retention-worker.ts` — audio, student score-layer, and teacher journal retention.
- `packages/database/prisma/schema.prisma` — model relations and cascade behavior.
- `docs/gdpr/README.md`, `docs/gdpr/dpia-input.md`, and `docs/gdpr/databehandleraftale-udkast.md` — current draft statements and assumptions.

This document is a technical inventory, not legal advice, a completed DPIA, a penetration test, or a production-readiness approval.
