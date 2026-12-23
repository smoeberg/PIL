# PIL operations readiness audit

**Audit date:** 2026-12-22  
**Scope:** Provider-neutral review of the operational code and documentation on `main` after PR #285.  
**Exclusions:** No hosting provider, region, SMTP vendor, object-storage vendor, DNS provider or monitoring platform is selected by this audit. No GUI work is included.

## Executive result

PIL has substantial operational building blocks in the repository. The following are implemented in code and have automated coverage in the repository's CI workflows:

- Compose-based application health checks for the nine long-running services.
- Host-level filesystem byte/inode and mail-outbox monitoring with deduplicated webhook incidents and recovery notifications.
- PostgreSQL, local file-volume and optional S3 object backup.
- Encrypted off-site backup upload through age and rclone.
- Remote backup freshness and encrypted-artifact checksum verification.
- Backup retention with verification of recovery points before deletion.
- Application retention worker for expired audio, student score layers and teacher journal records.
- Mail outbox workers with retries, leases and terminal failure states.

**Overall status: implementation substantially present; production deployment and recovery acceptance remain unverified.** A green CI run proves the tested synthetic workflows, not the operation of a real installation with production data, credentials, external services and recovery keys.

## Readiness matrix

| Area | Repository evidence | Status | Remaining acceptance |
|---|---|---|---|
| Application services | `docker-compose.yml`; health endpoints and healthchecks for PostgreSQL, API, Muse/PM2S runtimes, workers, mailers and web | Implemented; CI-covered | Install on the selected Ubuntu host and verify all services remain healthy after reboot and deployment. |
| Host monitoring | `scripts/check-pil-operations.py`; `scripts/install-pil-operations-health-timer.sh`; `docs/operations/application-health-monitoring.md` | Implemented; CI-covered | Install the five-minute timer on the real host and verify alert and recovery delivery. The monitor covers the checkout filesystem and Docker data-root; additional relevant mounted filesystems must be configured explicitly. |
| Mail queue monitoring | Same host monitor; checks dead letters, expired processing leases and old due messages for both invitation outboxes | Implemented; CI-covered | Verify alert delivery and queue recovery on the live deployment. This does not prove SMTP inbox delivery, bounce handling or inbox placement. |
| Database and local-file backup | `scripts/backup-compose.sh`, `scripts/restore-compose.sh`, `scripts/test-compose-restore.sh` | Implemented; CI-covered | Run and record a restore exercise using the actual deployment's backup, on an isolated destination. |
| S3 object backup | Encrypted object archive and restore support; `docs/operations/s3-object-storage-recovery.md` | Implemented; RustFS/CI-covered | Verify against the chosen S3-compatible service and credentials; restore into a separate empty bucket. |
| Encrypted off-site copy | `scripts/backup-offsite-compose.sh`, `scripts/upload-encrypted-backup.sh`; age + rclone | Implemented; CI-covered | Configure a real remote destination and verify access controls, location, lifecycle and restore access. A local rclone test destination is not off-site production storage. |
| Backup freshness/integrity | `scripts/check-offsite-backup.sh` and health timer | Implemented; CI-covered | Install the timer and verify the external alert path. The check verifies presence, age and encrypted-artifact checksums; it does not decrypt or restore the backup. |
| Backup retention | `scripts/retain-offsite-backups.sh` and retention timer | Implemented; CI-covered | Confirm the 30-daily/12-monthly policy is approved by the data controller and matches contracts and legal obligations. |
| Application data retention | `apps/api/src/retention-worker.ts` in Compose; worker health endpoint | Implemented; CI-covered | Confirm configured retention periods and deletion behavior against the approved data-retention policy on the real deployment. |
| SMTP delivery | Database-managed SMTP configuration, verification, mail outboxes, retry/backoff and admin status | Implemented; integration-tested | Select/configure SMTP, verify sender/domain authentication, send real test messages, complete magic-link and both invitation journeys, and inspect provider delivery/bounce behavior. |
| Secrets recovery | Root-protected server env and separately stored age private identity documented | Procedure documented; not operationally proven | Establish an approved secrets vault/recovery copy and rehearse recovery of `.env`, age identity and encryption keys. A database/files backup alone is not a complete recovery. |
| Public ingress | Installer binds app ports to loopback by default; deployment guide expects HTTPS access | Not provisioned by installer | Configure and verify DNS, TLS/reverse proxy, firewall and external access controls on the chosen host. |
| Real server installation | Ubuntu 22.04/24.04 amd64 installer and preflight; PR #287 contract matrix | Script contract CI-covered; real installation unverified | Perform a clean installation on the selected Ubuntu server and retain the acceptance evidence. |

## Important boundaries

### Backup and restore

The CI cross-host workflow uses synthetic data and separate runners. It validates the tested backup artifacts and restore path, including S3-compatible object roundtrip where configured. It does not validate production credentials, actual user data, the chosen external storage account, the private age recovery identity or the destination server's operational configuration.

The normal encrypted backup deliberately excludes `.env`, private age identities and rclone credentials. These must be recovered separately. In particular, the source values of `SMTP_CREDENTIALS_ENCRYPTION_KEY` and `ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY` are needed to decrypt existing database values. The PostgreSQL password must also match the initialized destination volume.

### Monitoring

The Compose monitor is a host-local timer, not an external uptime monitor. It checks container health, mail queue conditions, filesystem byte capacity and inode capacity on the checkout, Docker data-root and explicitly configured mount paths. The backup health timer checks freshness and checksums. Neither is a substitute for an actual restore exercise or end-to-end user journey.

Webhook delivery is a dependency: without a configured HTTPS webhook, external incident notification is not available. The systemd units log failures, but that is not an independent notification channel.

### Email

A successful SMTP `sendMail` means the SMTP server accepted the message; it does not prove delivery to the recipient's inbox. Production acceptance must include a real mailbox test and the provider's delivery/bounce signals. The repository does not select an SMTP provider.

## Recommended next steps

The following order avoids provider lock-in and separates code work from deployment acceptance:

1. **Keep the implementation provider-neutral.** Do not add a vendor-specific dependency before the owner selects a provider.
2. **Prepare a real-host acceptance record.** On the selected Ubuntu 22.04/24.04 amd64 server, record preflight, installation, service health, reboot behavior, HTTPS ingress and mail-flow results.
3. **Run a production-like restore rehearsal.** Use a fresh isolated host and separate empty S3 bucket if S3 is enabled. Verify database, local files and object data, then verify the recovered application can start.
4. **Rehearse secrets recovery.** Confirm the approved recovery copy of the age identity and application secrets is accessible to designated recovery personnel without placing private keys on the application host.
5. **Approve retention and data location.** The technical defaults must be signed off by the responsible organization and reflected in its data-processing and privacy documentation.
6. **Record mail acceptance.** Test magic links, teacher invitations and organization invitations using real mailboxes; verify failure, retry and dead-letter alerts.

## Evidence references

- `docs/operations/automated-offsite-backups.md`
- `docs/operations/encrypted-backups-and-secrets.md`
- `docs/operations/offsite-backup-monitoring.md`
- `docs/operations/offsite-backup-retention.md`
- `docs/operations/application-health-monitoring.md`
- `docs/operations/ubuntu-server-installation.md`
- `docs/deployment/docker-installation.md`
- `scripts/backup-compose.sh`, `scripts/restore-compose.sh`, `scripts/check-offsite-backup.sh`
- `scripts/retain-offsite-backups.sh`, `scripts/check-pil-operations.py`
- `docker-compose.yml`

This audit is a repository-based readiness assessment. It is not a production security review, legal approval, provider assessment or proof of a completed live deployment.
