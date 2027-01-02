# Restore-time enforcement of account and data deletion

**Status:** Architecture proposal for review. No runtime behavior is changed by this document.
**Depends on:** Data-controller approval of the deletion/retention matrix and the approved backup/restore policy.
**Problem:** A restore from a recovery point created before a deletion can reintroduce records and objects that were legitimately deleted after that recovery point.

## 1. Problem statement

PIL's current account deletion is transactional inside the active PostgreSQL database. The route ends relationships, removes selected records, anonymizes the user, and writes an audit event. Audio object deletion is enrolled in the same transaction through the `StorageDeletionJob` outbox, then processed asynchronously.

That design provides durable deletion in the live system. It does not by itself provide deletion continuity across point-in-time restore:

- A backup taken before the deletion contains the pre-deletion database rows.
- The backup may also contain the corresponding local files or S3 objects.
- Restoring that backup replaces the newer database state.
- The restored database cannot contain deletion events that happened after the backup timestamp.

Therefore, replaying only the restored database's `AuditEvent` or `StorageDeletionJob` tables is insufficient.

## 2. Safety invariants

Any accepted design must satisfy all of these:

1. **Restore stays isolated:** restored services and users cannot access restored data until deletion reconciliation has completed successfully.
2. **Deletion evidence is outside the recovery point:** a deletion committed after backup time remains discoverable after restoring that backup.
3. **Fail closed:** if the external deletion evidence is unavailable, corrupt, incomplete, or cannot be authenticated, restore must not be exposed.
4. **Idempotency:** applying the same deletion record more than once has the same result as applying it once.
5. **Atomic account-deletion intent:** the account deletion must not report success unless its durable external suppression intent has been recorded, or the workflow must explicitly remain pending and retryable.
6. **Database and object storage:** reconciliation covers relational records, local storage keys, S3 objects, derived artifacts, and references—not just the User row.
7. **No silent policy invention:** the reconciliation engine follows a controller-approved, versioned data-category policy. It must not infer that every record linked to a user should be deleted if the approved policy says retain or anonymize.
8. **Auditable without unnecessary personal data:** the external ledger contains the minimum identifiers required to enforce the approved action and is itself access-controlled and retained under an approved policy.

## 3. Recommended architecture to evaluate

Use a **separate, append-only deletion/suppression journal** whose durability and access boundary are independent of the PIL database backup being restored.

The journal is not another application database and must not become a second source of general user/account state. It records only approved deletion/suppression operations and their progress.

### Record shape (logical, not a finalized schema)

Each event should carry:

- monotonically ordered journal sequence or immutable event ID;
- event schema version and approved deletion-policy version;
- operation type and scope (account deletion or an approved category-specific deletion);
- stable subject reference in a minimized/pseudonymous form;
- creation timestamp and integrity/authenticity proof;
- status/acknowledgement metadata kept outside the restored database.

Avoid storing names, email addresses, message bodies, audio contents, or raw user-facing data in the journal. If deterministic matching requires identifiers, evaluate keyed HMAC references with a key held separately from the backup and document key rotation/recovery. Do not assume a plain hash of UUIDs is anonymization.

### Write path

The write path must avoid a dual-write gap between PostgreSQL and the external journal. Evaluate one of these patterns:

A. **Deletion request state machine:** record a durable deletion request in the live database, append it to the independent journal, and only then perform/confirm the irreversible deletion. Retry safely after crashes. This requires a clear API response for pending versus completed deletion.

B. **External journal first:** append a signed, idempotent suppression intent to the independent journal before mutating PostgreSQL; then execute the database deletion transaction and mark the external event applied. A failed database transaction leaves a conservative suppression event that can be reconciled, but the workflow must avoid hiding data incorrectly until the database operation is resolved.

C. **Transactional outbox plus independent replication:** write a deletion outbox row atomically with the database deletion and continuously replicate it to independent immutable storage. This is not sufficient unless the product can guarantee that deletion is not considered complete and a backup cannot be treated as recoverable until the external copy is durable. A backup may otherwise race ahead of replication.

The selected pattern must be demonstrated under process crash, network outage, journal outage, retry, and backup concurrency. A database-only outbox copied only by the same backup is explicitly rejected.

## 4. Restore gate

The restore process should become a gated state machine:

1. Restore database and object archives to an isolated environment with ingress disabled, mail disabled, and no production credentials.
2. Verify backup integrity and restore completion.
3. Fetch and authenticate the independent deletion journal through the backup's recovery timestamp and up to the latest committed journal sequence.
4. Apply each policy-approved deletion/suppression event idempotently to the restored database and storage.
5. Re-run referential-integrity checks, storage reconciliation, and approved privacy invariants.
6. Record the journal high-water mark and reconciliation report outside the restored database.
7. Only then allow an operator to authorize the restored system to become accessible.

If any step fails, the restored system remains isolated. The process must never silently skip an unknown event schema or policy version.

## 5. Scope of reconciliation

The implementation must be driven by the signed lifecycle matrix, but the technical inventory must consider at least:

- User identity, authentication tokens, external identities, child login credentials, notifications and memberships;
- teaching relationships, assignments, score layers/revisions/proposals, practice sessions, progress, notes, feedback, messages and audit metadata;
- audio metadata, analysis jobs, observations, interpretations and derived data;
- local audio/source files and S3 objects;
- object-deletion jobs and other storage keys;
- search/index/cache/exports or other replicas if introduced;
- backup retention and any separately retained recovery artifacts.

Do not use a naive cascade from User as the reconciliation algorithm. Some records are shared or teacher-authored and may have a different approved retention outcome. The journal event must refer to a versioned policy action (delete, anonymize, suppress access, or retain) with explicit scope.

## 6. Required failure and concurrency tests

Before production use, PostgreSQL and storage integration tests must prove:

- deletion after backup, followed by restore of the older backup, does not re-expose the deleted data;
- journal append succeeds but database deletion crashes, then retry converges safely;
- database deletion cannot be acknowledged complete while the independent journal is unavailable;
- backup begins concurrently with deletion and the restore still reconciles correctly;
- journal event is replayed twice without duplicate side effects;
- journal is unavailable, truncated, tampered with, or has an unknown schema/policy version: restore remains blocked;
- object storage contains the pre-deletion object: reconciliation removes it and verifies absence;
- storage deletion fails temporarily: restore remains blocked until required deletion is completed or the controller-approved safe suppression strategy is applied;
- shared teacher-owned material is handled according to the policy rather than indiscriminately deleted;
- no user can authenticate, access API routes, fetch audio, or receive messages before reconciliation is complete;
- the restore report contains no unnecessary personal data or secrets.

## 7. Operational and security decisions

Before implementation, the organization/data controller must decide:

1. Which deletion outcomes apply to each data category: erase, anonymize, suppress access, or retain.
2. Whether the journal may contain pseudonymous subject references and which key custodian controls the HMAC/signing key.
3. The independent journal storage provider, region, account owner, immutability controls, access policy, retention, and audit responsibility.
4. Who can append, read, reconcile, and acknowledge events; use separate least-privilege roles.
5. How journal availability and integrity are monitored and how incidents are escalated.
6. What happens when a legal hold or approved retention exception conflicts with a prior suppression event.
7. How the journal and keys are recovered during a disaster without relying on the failed production host.

These are not decisions for the developer to make unilaterally.

## 8. Proposed implementation sequence

1. Approve the per-category deletion/retention matrix and restore-time treatment.
2. Select the independent journal/write pattern and threat model.
3. Write an ADR and define the event schema, key management, and operational ownership.
4. Implement the journal append/retry path behind a feature flag; do not claim restore protection yet.
5. Implement restore gating and idempotent reconciliation for one approved data category at a time.
6. Add failure-injection PostgreSQL/storage tests, including deletion-vs-backup races.
7. Run an isolated end-to-end restore using synthetic data, then a controlled pilot-host restore exercise.
8. Update the operational runbook and user-facing deletion statement to match verified behavior.

## 9. Explicit non-goals

- This proposal does not choose a legal basis or retention period.
- It does not authorize an additional vendor or region.
- It does not require storing a second full user database.
- It does not claim the existing audit log is sufficient.
- It does not change current account-deletion behavior or production restore scripts.
- It does not authorize real student-data processing.

**Acceptance criterion:** a backup taken before a deletion can be restored in isolation, reconciled against an independently durable and authenticated deletion journal, and proven not to expose the deleted data before the restore is released.
