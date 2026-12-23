# PIL application health monitoring

## Scope

This host-level check reuses the existing HTTPS webhook setting from the backup alert setup. It checks all nine long-running services declared in `docker-compose.yml` (database, API, both runtimes, workers, mailers and web) through Docker Compose health status. Storage monitoring covers the PIL checkout filesystem, Docker's reported data-root filesystem, and additional absolute paths explicitly configured by the operator. Both byte capacity and inode capacity are checked.

It does not add a monitoring platform, database, GUI, or production auto-restart policy. Docker Compose remains responsible for its existing `restart: unless-stopped` behavior.

## Install

Prerequisites:
- PIL is deployed from a complete repository checkout.
- Docker Compose v2 is installed and the current host can run `docker compose ps`.
- The existing root-protected `/etc/pil/backup.env` contains `PIL_BACKUP_ALERT_WEBHOOK_URL=https://…`.
- The installer rejects symlinked secret files and untrusted parent directories, then enforces `root:root` ownership and mode `0600` on the environment file before systemd loads it.

Install from the repository root:

```bash
sudo bash scripts/install-pil-operations-health-timer.sh
```

The installer creates a root-owned state directory at `/var/lib/pil`, installs a systemd oneshot service and enables a timer that runs every five minutes. It does not restart or modify application containers.

Optional setting in `/etc/pil/backup.env`:

```ini
PIL_DISK_ALERT_THRESHOLD_PERCENT=90
```

The default disk threshold is 90%. Optional storage settings in the same file:

```ini
PIL_INODE_ALERT_THRESHOLD_PERCENT=90
PIL_MONITOR_FILESYSTEM_PATHS=/srv/pil-data:/mnt/pil-archive
```

`PIL_MONITOR_FILESYSTEM_PATHS` is a path-separator-delimited list (`:` on Linux) of absolute directories on additional filesystems that matter to the deployment. Docker's data-root is discovered from `docker info`; it is not necessary to configure it separately. The monitor deduplicates paths on the same filesystem, and reports unavailable or inaccessible configured paths as incidents rather than silently skipping them. Do not list transient or optional mounts unless their absence should page the operator.\n\nOptional mail queue threshold in the same file:\n\n```ini\nPIL_MAIL_QUEUE_AGE_THRESHOLD_SECONDS=900\n```\n\nThe default is 15 minutes; accepted values are 60 seconds through 7 days.

## Alerts and recovery

The first unhealthy result and each change in the incident list trigger one webhook message. Repeated identical failures are deduplicated using a root-only state file. A recovery message is sent when all services return to healthy, mail queues recover and disk usage falls below the threshold. Only service names, health states, queue incident categories and disk percentage are sent; no recipient addresses, message bodies, logs, database contents, or credentials are included.\n\nThe check queries the existing PostgreSQL container with `docker compose exec` and the existing `pil` database role. It alerts when either invitation outbox has terminal failed rows (dead letters), expired processing leases, or due messages older than the configured age threshold. It does not create another database, service, credential, or monitoring platform. The queue query is read-only.

The webhook must use HTTPS. HTTP is accepted only for localhost in automated tests. If webhook delivery fails, the state is not advanced so the next run retries delivery. If no incident has changed, no message is sent.

## Operations

```bash
systemctl list-timers pil-operations-health.timer
systemctl status pil-operations-health.service
journalctl -u pil-operations-health.service --since today --no-pager
```

An unhealthy result exits non-zero and is visible in the systemd journal. The timer continues to run and will send a recovery notification after the condition clears.

## Limitations

- A healthy container healthcheck proves only the configured in-container probe succeeded; it does not prove end-user workflows or external SMTP delivery.
- Queue alerting detects terminal failures, expired processing leases and old due messages. It does not verify external SMTP delivery, bounce handling, or inbox placement.
- Automatic discovery covers Docker's data-root and the checkout filesystem; other mounted filesystems must be listed explicitly in `PIL_MONITOR_FILESYSTEM_PATHS`. It intentionally does not scan every mount, since transient, container and system mounts would create noisy alerts.\n- This is not a backup restore test, external uptime monitor, disk-capacity forecast, or GDPR/production approval.
- The timer must be installed and verified on the actual pilot host; CI only tests the script and installer behavior.
