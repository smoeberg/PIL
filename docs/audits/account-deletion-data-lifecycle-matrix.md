# Account deletion and personal-data lifecycle matrix

- **Status:** Technical inventory of the current `main` implementation; not a legal determination or an approved retention policy.
- **Scope:** `DELETE /me`, related retention workers, and the Prisma data model.
- **Rule:** “Observed” describes code behavior only. “Decision required” means the data controller must approve the purpose, legal basis, retention period, and handling before production use.
- **No policy is inferred from a database cascade.** A cascade is a technical deletion mechanism, not a retention decision.
- **Controller decision brief:** `docs/gdpr/kontosletning-beslutningsoplaeg.md` structures the open decisions per model with test-verified current behavior.

## Executive findings

1. `DELETE /me` ends active teaching relationships, deletes several student-owned records and the student's score layers, anonymizes the User row, and writes an audit event.
2. Audio object deletion is now durably retryable: both `DELETE /me` and `DELETE /audio-assets/:id` write a `StorageDeletionJob` outbox row **in the same database transaction** as the asset row deletion, and the retention worker removes the object afterwards with lease, backoff, and retry. Failure and retry are covered by PostgreSQL integration tests.
3. The retention worker already exists. It purges expired audio, student score layers, and teacher lesson journal entries. The teacher journal default is 365 days after a relationship ends; audio retention is driven by each asset's `retentionUntil` (the GDPR docs describe 90 days as the standard).
4. PostgreSQL integration tests now verify the current behavior of every model that lacks an explicit deletion rule (practice sessions and reflections, feedback, teacher notes, lesson journal, memberships, and messages), so each open question below rests on observed, test-backed behavior rather than reading the code alone.
5. The code and documentation do not establish an approved, complete lifecycle for practice sessions, reflections, feedback, progress evidence, assignments, memberships, invitations, messages, external identities, audit events, or backups. These need explicit decisions and tests.

## Current implementation matrix

| Data / model | Observed behavior on `DELETE /me` or retention | Classification | Gap / required verification |
| --- | --- | --- | --- |
| `User` | Sets status to `DELETED` and clears `displayName` and `email`; authentication rejects non-ACTIVE users. The row, id, role, and timestamps remain. No further schema change is implemented in this draft. Verified by PostgreSQL integration test. | Anonymized (partial; further minimization pending) | The controller must decide whether role, timestamps, and remaining id links are necessary. Deleting the row is restricted by existing relations, and the role enum has no anonymized value. |
| `TeachingRelationship` | Active relationships involving the user become `ENDED` with `endsAt`; teacher/student IDs remain because they are required User relations and historical authorship is preserved under ADR 0007. No safe delete or pseudonymization is implemented in this draft. Verified by PostgreSQL integration test. | Retained, relationship closed (decision pending) | The controller must decide the retention period and whether a separate pseudonymization design is required. Do not delete relationships blindly: assignments and scheduled lessons have restrictive relations. |
| `ScoreLayer` kind `STUDENT` | Student layers for assignments whose relationship has this student are deleted; revisions/proposals cascade. | Deleted | Verify assignments across ended relationships and whether historical teacher proposals contain student data outside the layer. |
| `ScoreLayer` kind `TEACHER` | Explicitly preserved by account deletion. | Retained | Confirm controller-approved purpose, access restrictions, and retention after student deletion. |
| `AudioAnalysisJob` / observations / interpretations | Jobs referencing student score revisions are deleted before those layers; audio-asset relations may also cascade when assets are deleted. | Partially deleted via explicit delete/cascade | Confirm all jobs and derived observations linked to the student are covered, including jobs not linked through a student score revision. |
| `AudioAsset` metadata | Rows uploaded by the deleting user are deleted in the transaction, together with a `StorageDeletionJob` outbox row per storage key. `DELETE /audio-assets/:id` uses the same outbox pattern. | Deleted | Verify that every deletion path enqueues the outbox row atomically; covered by PostgreSQL tests. |
| Audio object storage | The retention worker claims due `StorageDeletionJob` rows with a lease, removes the object, and marks the job `COMPLETED`; failures are persisted as `FAILED` with `lastError` and exponential `nextAttemptAt` backoff for retry. | Durable, retryable deletion | Failure and retry are covered by PostgreSQL integration tests, including storage outage followed by successful retry. |
| `StudentNote` | Rows with `studentId = userId` are deleted. | Deleted | Check whether any other note-like fields or free-text columns exist in related models. |
| `EmpiricalEvent` / `LearningOutcome` | Events with `studentRef = userId` are deleted; outcomes cascade from events. | Deleted | Audit JSON/source references in other models for duplicated student identifiers or derived personal data. |
| `AccessGrant` | Grants where user is student or teacher are deleted. | Deleted | Confirm this covers every historical access grant and that no separate share-token table exists. |
| `LoginToken` | Tokens for user are deleted. | Deleted | Verify all authentication/session/token mechanisms, including external identity sessions and outstanding invitations. |
| `PracticeSession` and reflections | `DELETE /me` deletes the student's practice sessions; reflections and step progress cascade. The implementation is a draft pending the controller's approval of the delete option. Verified by PostgreSQL integration test. | Deleted (pending approval) | If the controller chooses retain or anonymize instead, adjust the implementation and tests before merge. Define retention and access rules for any retained aggregates. |
| `Feedback` | `DELETE /me` deletes feedback where the user is the student or the creator. The implementation is a draft pending the controller's approval of the delete option. Verified by PostgreSQL integration test. | Deleted (pending approval) | If the controller chooses retain or anonymize instead, adjust the implementation and tests before merge. Determine treatment separately for student-authored and teacher-authored feedback. |
| `ProgressEvidence`, progress assessments and teacher decisions | `DELETE /me` deletes the deleting teacher's own decisions and AI assessments, then deletes the deleting student's level profile; profile-owned evidence, assessments, decisions, and area progress cascade-delete. The implementation is a draft pending the controller's approval of the delete option. Verified by PostgreSQL integration test. | Deleted (pending approval) | If the controller chooses retain or anonymize instead, adjust the implementation and tests before merge. Decide retention for teacher-authored records on other students' profiles, evidence not owned by the deleting student, and cleanup of any `ProgressEvidence.storageKey` objects through a storage-deletion outbox. |
| `Assignment`, pieces and source assets | No explicit account-deletion handling shown in route. | Not established | Establish ownership and shared-record rules. Do not delete shared teaching material merely because one participant leaves. Check source-file storage cleanup. |
| `Membership` and organization records | `DELETE /me` deactivates active memberships for the deleting user; membership rows and organization records are retained. The implementation is a draft pending the controller's approval of the deactivation option. Verified by PostgreSQL integration test. | Deactivated (pending approval) | If the controller chooses deletion, anonymization, or retention instead, adjust the implementation and tests before merge. Decide handling of organization rosters, access-control queries, and an organization's last active administrator. |
| `OrganizationInvitation` / email outbox | `DELETE /me` deletes invitations where the user is the inviter or the recipient's normalized email matches; the email outbox cascade-deletes with the invitation. The implementation is a draft pending the controller's approval of the delete option. Verified by PostgreSQL integration test. | Deleted (pending approval) | If the controller chooses revoke, anonymize, or retention instead, adjust the implementation and tests before merge. Decide treatment of accepted/revoked invitation history and whether normalized email matching is sufficient. |
| `TeacherNote` | `DELETE /me` deletes notes in relationships where the user is the teacher or the student. The implementation is a draft pending the controller's approval of the delete option. Unlike the lesson journal, no retention worker covers teacher notes. Verified by PostgreSQL integration test. | Deleted (pending approval) | If the controller chooses retain, anonymize, or time-limited retention instead, adjust the implementation and tests before merge. Decide whether notes need the same retention treatment as the lesson journal. |
| `MessageThread` / `Message` | `DELETE /me` deletes message threads where the user is the teacher or the student; messages cascade-delete with their thread. This also removes the other participant's copy of the conversation. The implementation is a draft pending the controller's approval of the delete option. Verified by PostgreSQL integration test. | Deleted (pending approval) | If the controller chooses anonymization or retention instead, adjust the implementation and tests before merge. Decide retention, read state, sender identifiers, and the effect on the other participant. |
| `ExternalIdentity` | `DELETE /me` deletes external identity rows for the user. The implementation is a draft pending the controller's approval of the delete option. Verified by PostgreSQL integration test. | Deleted (pending approval) | If the controller chooses provider revocation or retention instead, adjust the implementation and tests before merge. Verify issuer/subject identifier handling and provider-side revocation obligations. |
| `AuditEvent` | Existing events are retained; `user.deleted` writes `actorId` and `resourceId` with the user id. No minimization is implemented in this draft. Verified by PostgreSQL integration test. | Retained (minimization decision pending) | The controller must decide audit purpose and retention. Pseudonymization must cover JSON metadata such as `studentId`, `teacherId`, and `relationshipId`, not only the direct id columns. |
| Teacher lesson journal | Separate retention worker deletes records for ended relationships after `TEACHER_JOURNAL_RETENTION_DAYS` (default 365); writes metadata-only audit records. | Time-limited retention | Confirm 365 days with controller; confirm behavior for teacher account deletion and relation termination. |
| Student score layers | Separate retention worker deletes expired `STUDENT` layers when `retentionUntil` is set. | Configurable retention | `SCORE_LAYER_RETENTION_DAYS` is optional; without it, layers do not expire through this worker. |
| Audio retention | Worker deletes expired audio objects first, then metadata rows. | Time-limited retention | Confirm every audio upload sets `retentionUntil`; handle storage deletion failure without losing the retry key. |
| Backups, logs, exports and replicas | Not covered by `DELETE /me` or the inspected retention functions. | Not established | Define backup expiry, restore-time re-deletion/suppression, operational log retention, and export cleanup. |

## Storage deletion: durable outbox (implemented and test-verified)

Both `DELETE /me` and `DELETE /audio-assets/:id` now write a `StorageDeletionJob` row **in the same database transaction** as the `AudioAsset` row deletion, so the storage key is never lost before it has a durable retry record. The retention worker (`processStorageDeletionJobs`) then:

1. Claims due jobs (`PENDING`, retryable `FAILED`, or expired `PROCESSING` leases) with a compare-and-set lease.
2. Removes the object from storage outside the database transaction; storage removal is idempotent, so repeating it after a crash is safe.
3. Marks the job `COMPLETED`, or persists `FAILED` with `lastError` and exponential `nextAttemptAt` backoff for a later retry.

PostgreSQL integration tests cover the full account-deletion flow and a storage outage followed by a successful retry (`db.test.ts`). Remaining verification opportunities: process restart mid-claim, already-missing objects, and mixed success/failure batches.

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
2. **Complete the model inventory:** inspect all Prisma models, foreign keys, JSON/free-text fields, object-storage keys, external services, and operational copies against the approved policy. The current behavior of models without an explicit deletion rule is now verified by PostgreSQL integration tests.
3. ~~Fix durable storage deletion~~ **Done:** retryable object deletion through the `StorageDeletionJob` outbox, with PostgreSQL integration tests for the failure and retry paths.
4. **Implement model-by-model deletion/retention:** one bounded PR per coherent data domain, preserving shared teacher-owned material only where the approved policy permits it.
5. **Test full lifecycle:** account deletion, retention expiry, storage outage, worker restart, backup restore, and cross-tenant access after deletion.
6. **Update user-facing and controller documentation:** ensure the product's deletion notice matches actual behavior, not intended behavior.

## Evidence inspected

- `apps/api/src/routes/me-routes.ts` — `DELETE /me` implementation.
- `apps/api/src/routes/audio-routes.ts` — `DELETE /audio-assets/:id` outbox enrollment.
- `apps/api/src/db.test.ts` — PostgreSQL integration tests for the full deletion flow, model-by-model current behavior, and storage outbox failure/retry.
- `apps/api/src/account-deletion-e2e.ts` — current browser/PostgreSQL/storage deletion journey and its assertions.
- `apps/api/src/retention.ts` and `apps/api/src/retention-worker.ts` — audio, student score-layer, and teacher journal retention.
- `packages/database/prisma/schema.prisma` — model relations and cascade behavior.
- `docs/gdpr/README.md`, `docs/gdpr/dpia-input.md`, and `docs/gdpr/databehandleraftale-udkast.md` — current draft statements and assumptions.

This document is a technical inventory, not legal advice, a completed DPIA, a penetration test, or a production-readiness approval.
