# PIL application health monitoring

## Scope

This host-level check reuses the existing HTTPS webhook setting from the backup alert setup. It checks all nine long-running services declared in `docker-compose.yml` (database, API, both runtimes, workers, mailers and web) through Docker Compose health status, and checks disk usage on the filesystem containing the PIL checkout.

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

The default disk threshold is 90%. The check measures the filesystem containing the repository checkout, not every mounted filesystem or the Docker data-root if it is elsewhere.

## Alerts and recovery

The first unhealthy result and each change in the incident list trigger one webhook message. Repeated identical failures are deduplicated using a root-only state file. A recovery message is sent when all services return to healthy and disk usage falls below the threshold. Only service names, health states and disk percentage are sent; no logs, database contents, or credentials are included.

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
- Mail queue depth, oldest pending mail age, and dead letters remain available from the existing admin operations API but are not queried by this host-level check.
- This is not a backup restore test, external uptime monitor, disk-capacity forecast, or GDPR/production approval.
- The timer must be installed and verified on the actual pilot host; CI only tests the script and installer behavior.
