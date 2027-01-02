# P0 technical readiness cross-check: operations and data lifecycle

**Status:** Technical documentation review of main; not a production verification, legal approval, or evidence that timers are installed on the pilot host.
**Scope:** B4 off-site backup and recovery, B5 operational objectives and monitoring, B6 retention and deletion.
**Purpose:** Reconcile the 2 January 2027 legal/operations decision brief with the implementation and operational documentation before real student data is enabled.

## Executive result

The repository contains substantial implementation and operational procedures for B4–B6. The remaining blockers are not simply missing scripts:

1. The actual production host must be configured and inspected. CI and repository scripts do not prove that backup, timers, webhook delivery, recovery keys, or monitoring are active there.
2. The decision brief and technical restore procedure disagree on restore-drill frequency: annual versus quarterly.
3. RPO/RTO, alarm ownership, escalation, recovery-key custodians, and the legal retention policy require explicit organizational approval.
4. Retention is category-specific and currently configurable. It is not a single approved policy. Account deletion does not erase historical backup sets; restore can therefore reintroduce data unless a post-restore suppression/re-deletion procedure is defined.

## B4 — Off-site backup and recovery keys

### Implemented/documented in the repository

- Daily Compose-consistent backup, encrypted with age, covering PostgreSQL, local files, and the active S3 object archive where configured.
- Off-site transfer through rclone; only encrypted archives and the encrypted checksum manifest are transferred.
- Separate recovery identity; the private identity is not stored on the PIL host or in the backup environment file.
- Root-only configuration requirements for /etc/pil/backup.env and /etc/rclone/rclone.conf.
- Backup freshness/integrity timer, retention timer, failure webhook handler, and a documented isolated restore procedure.
- Retention verifies the recovery points that will be kept before deleting expired points.

### Not yet evidenced for the actual production installation

- Approved off-site provider, region, account ownership, and contractual/data-location terms.
- Actual configured remote and credentials on the production host.
- Successful production backup and off-site byte verification.
- Recovery identity held separately, accessible to the authorized custodians, and successfully recovered.
- Installed/enabled systemd timers and successful webhook delivery to the named recipients.
- A completed restore from the real production backup onto a separate isolated host.

**Acceptance evidence:** redacted configuration inventory; systemctl timer/service status; journal excerpts without secrets or student data; backup timestamp and checksum result; documented recovery-key custody; and a signed restore report.

## B5 — RPO/RTO, restore drills, monitoring and response

### Existing technical coverage

- Daily backup is scheduled around 02:15 local time.
- Off-site freshness/integrity check runs four times daily; the default maximum age is 36 hours.
- Application operations health check runs every five minutes and covers the nine long-running Compose services, disk/inode capacity, and selected mail-outbox incidents.
- The application monitor does not prove end-user workflows or external SMTP delivery.
- The backup alert handler sends a minimal service-name notification through an HTTPS webhook. It does not create an on-call rota or escalation process.
- The monitoring documentation explicitly says inactive timers need separate monitoring; an OnFailure handler cannot detect a timer that is disabled or never starts.

### Decision brief discrepancy

The legal/operations brief proposes an annual restore exercise. The repository's detailed procedure, docs/operations/periodic-offsite-restore-drill.md, requires at least a **quarterly** exercise and after material backup/restore changes.

**Required resolution:** choose and record one organizational cadence. The technical procedure currently sets the stronger quarterly baseline; do not silently weaken it to annual. A restore exercise is passed only after decryption, isolated restore, application/data checks, and cleanup—not merely a green checksum.

### Decisions and evidence still required

- Approve RPO (brief proposal: no more than 24 hours) and RTO (brief proposal: no more than 8 hours during teaching hours).
- Name the primary and backup alarm recipients, service owner, response window, and escalation route, including outside teaching hours.
- Decide who monitors timer inactivity and webhook delivery.
- Execute and document the first real restore drill, measuring actual RPO/RTO rather than assuming the proposed targets are met.

## B6 — Retention, account deletion and backups

### Existing technical behavior documented in main

| Data category | Current technical behavior | Approval gap |
|---|---|---|
| Audio | Retention worker uses each asset's retentionUntil; GDPR overview describes 90 days as the standard. | Confirm purpose, exact period, and that every upload receives the intended expiry. |
| Teacher lesson journal | Default 365 days after a relationship ends, configurable through TEACHER_JOURNAL_RETENTION_DAYS. | Data controller must approve the period and scope. |
| Student score layers | Optional SCORE_LAYER_RETENTION_DAYS; without it, the worker does not expire these layers. | Decide whether indefinite retention is permitted and define the default. |
| Teacher notes | No dedicated retention worker is documented in the lifecycle matrix. | Decide delete/anonymize/retain and access after relationship end. |
| Account deletion | The model-by-model lifecycle matrix documents explicit deletion, partial anonymization, and retained records; several draft behaviors await controller approval. | Approve the per-model matrix before describing account deletion as a final policy. |
| Off-site backups | Technical standard keeps 30 daily and 12 monthly recovery points, plus the newest point. | Approve compatibility with the data controller's retention and legal obligations. |

### Critical restore/deletion gap

The lifecycle matrix explicitly states that backups, replicas, exports, and disaster-recovery copies are not erased by DELETE /me. It also asks how deleted data will be prevented from reappearing after an older backup is restored.

**Required decision and design:** define whether restore must replay a deletion ledger, apply a post-restore suppression list, or use another controlled mechanism before the restored system is exposed. This must cover database rows and object-storage keys and must be tested. Do not invent a retention rule or implement irreversible deletion behavior before the data controller approves the policy.

### Acceptance evidence

- Signed retention matrix by data category, including purpose, legal basis, period, access, deletion trigger, and treatment in backups.
- Mapping from each approved period to the actual environment variables and worker schedules.
- PostgreSQL tests for expiry and deletion behavior, plus storage retry tests.
- A tested restore procedure that reapplies approved deletion/suppression requirements before restored data becomes accessible.
- User-facing deletion information matching the behavior actually deployed.

## Cross-cutting release gate

B4–B6 are not production-approved until all of the following are true:

1. The data controller/organization has signed the applicable retention and deletion decisions.
2. Operations has selected the off-site destination, recovery-key custodians, RPO/RTO, alarm recipients, and escalation plan.
3. The actual host has installed and verified backup, health, retention, and application-monitoring timers.
4. A real isolated restore has passed and its measured recovery time/data point are recorded.
5. The restore-time treatment of previously deleted data has been implemented and tested against the approved policy.

## Evidence reviewed

- docs/operations/automated-offsite-backups.md
- docs/operations/offsite-backup-monitoring.md
- docs/operations/offsite-backup-retention.md
- docs/operations/periodic-offsite-restore-drill.md
- docs/operations/application-health-monitoring.md
- docs/gdpr/README.md
- docs/gdpr/kontosletning-beslutningsoplaeg.md
- docs/audits/account-deletion-data-lifecycle-matrix.md
- apps/api/src/purge-retention.ts and apps/api/src/retention.ts

This document is a technical cross-check, not legal advice, a completed DPIA, a production restore report, or approval to process real student data.
