# Consolidated PIL operations readiness report

## Purpose
Use one read-only report to inspect the four existing systemd operations timers and the result of their most recent service runs. This reuses the existing monitoring and backup jobs; it does not add a daemon, database, alert channel, timer, hosting dependency or GUI.

Run from the PIL repository root:

```bash
sudo bash scripts/report-pil-operations-readiness.sh
```

The report checks:

| Existing timer | Existing service | Coverage |
|---|---|---|
| `pil-operations-health.timer` | `pil-operations-health.service` | Compose service health, invitation mail queues, filesystem bytes and inodes |
| `pil-backup.timer` | `pil-backup.service` | Encrypted database, local-file and optional S3 off-site backup |
| `pil-backup-health.timer` | `pil-backup-health.service` | Latest off-site backup freshness and encrypted-artifact checksums |
| `pil-backup-retention.timer` | `pil-backup-retention.service` | Approved off-site recovery-point retention |

For each pair, the report verifies that the timer is both enabled and active, that the service has completed at least once, that its last recorded systemd result is `success`, and that the last successful run is recent enough. The current maximum ages are:

| Service | Maximum age |
|---|---:|
| `pil-operations-health.service` | 15 minutes |
| `pil-backup.service` | 36 hours |
| `pil-backup-health.service` | 8 hours |
| `pil-backup-retention.service` | 36 hours |

A timer that has not run yet is reported as `PENDING`, not healthy. Any inactive/disabled timer, missing run, unsuccessful last result, unparseable timestamp or stale run makes the report exit non-zero.

The report is a read-only snapshot, not a replacement for the individual checks. It does not execute backup, restore, retention, mail or monitoring jobs, and it does not verify that a successful job delivered an external alert. Individual job output remains in the systemd journal.

## Manual acceptance remains mandatory

A successful report does **not** prove:

- A real backup can be decrypted and restored on a separate host, including S3 objects when enabled.
- The private age identity, `.env`, rclone credentials and application encryption keys can be recovered.
- SMTP messages reach real recipient inboxes, or that bounce handling and invitation/magic-link journeys work end to end.
- DNS, TLS, reverse proxy, firewall and public ingress are correctly configured.
- The configured retention periods and data location have been approved by the responsible data controller.

These items require installation-specific operational evidence. In particular, CI and a green report must not be presented as production restore acceptance.

## Troubleshooting

Inspect schedule and last/next trigger:

```bash
systemctl list-timers --all
```

Inspect the four existing services:

```bash
journalctl -u pil-operations-health.service -u pil-backup.service -u pil-backup-health.service -u pil-backup-retention.service --since today --no-pager
```

The report is read-only. It does not alter timer enablement, service state, monitor state files, backup data, secrets or webhook delivery.
