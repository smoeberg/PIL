# Overvågning af krypteret off-site-backup

## Formål

PIL har separate systemd-timere til daglig krypteret off-site-backup, kontrol af backupfriskhed/integritet og retention. Denne guide beskriver installation og kontrol af health-timeren. Retention er beskrevet i `docs/operations/offsite-backup-retention.md`.

Kontrollen i `scripts/check-offsite-backup.sh` er read-only: den sletter, overskriver eller dekrypterer ikke backups.

## Forudsætninger

- Daglig backup er konfigureret med `scripts/install-offsite-backup-timer.sh`.
- `/etc/pil/backup.env` indeholder `PIL_BACKUP_RCLONE_DESTINATION`.
- `/etc/rclone/rclone.conf` indeholder root-beskyttet rclone-konfiguration.
- `age` og `rclone` er installeret.
- PIL-repositoryet er tilgængeligt på serveren.

## Installation

Fra PIL-repositoryets rod:

```bash
sudo bash scripts/install-offsite-backup-health-timer.sh
```

Timeren kører fire gange i døgnet omkring 00:15, 06:15, 12:15 og 18:15 i serverens lokale tidszone med op til fem minutters tilfældig forskydning. Standardfriskhedsgrænsen er 36 timer og kan ændres med `PIL_BACKUP_MAX_AGE_SECONDS` i `/etc/pil/backup.env`.

Installationsscriptet opretter og aktiverer systemd service og timer. Det installerer ikke en alarmmodtager eller en ekstern overvågningsplatform.

## Kontrol og fejlhåndtering

```bash
systemctl list-timers pil-backup-health.timer
systemctl status pil-backup-health.service
journalctl -u pil-backup-health.service --since today --no-pager
```

En vellykket kontrol afslutter med exit code 0. Manglende, for gammel eller checksum-fejlet backup giver non-zero exit code.

Organisationens eksisterende overvågning kan kontrollere systemd-resultatet:

```bash
systemctl show pil-backup-health.service --property=Result --value
systemctl is-failed --quiet pil-backup-health.service
systemctl is-active --quiet pil-backup-health.timer
```

Alarmér ved fejlet service eller inaktiv timer. Poll hyppigere end timerens seks-timers interval, så fejl opdages mellem kørsler. Alarmmodtager, vagtplan og eskalation konfigureres i organisationens eksisterende overvågning.

Retention-servicen skal overvåges tilsvarende:

```bash
systemctl status pil-backup-retention.service
journalctl -u pil-backup-retention.service --since today --no-pager
systemctl is-active --quiet pil-backup-retention.timer
```

## Hvad kontrollen beviser – og ikke beviser

- Health-checken beviser, at seneste off-site-kopi findes, er inden for friskhedsgrænsen, og at de hentede krypterede artefakter matcher checksum-manifestet.
- Retention-scriptet kontrollerer artefakter og checksums for de recovery points, der skal bevares, før det sletter udløbne punkter.
- Ingen af kontrollerne beviser, at backup kan dekrypteres eller gendannes.
- De erstatter ikke en periodisk restore-øvelse på en separat Ubuntu-host.
- De overvåger ikke automatisk applikationens tilgængelighed, diskplads, mailkøer eller retention-worker. Disse kræver særskilte checks i organisationens eksisterende overvågning.

## Retention og sletning

Den implementerede standardpolitik er 30 daglige recovery points og 12 månedlige recovery points, og den nyeste backup bevares altid. Se `docs/operations/offsite-backup-retention.md`.

Retention-scriptet kører dry-run som standard ved manuel kørsel; automatisk timerkørsel bruger den eksplicitte apply-mode. Før sletning verificeres alle recovery points, der skal bevares. Hvis et af dem mangler eller fejler checksum, afbrydes hele slettekørslen. Timeren installeres særskilt:

```bash
sudo bash scripts/install-offsite-backup-retention-timer.sh
```

Timeren er planlagt omkring 03:15 lokal tid, efter den daglige backup omkring 02:15. At scripts og CI-tests findes, betyder ikke, at timerne allerede er installeret på en konkret produktionsserver. Kontrollér timerstatus efter installation.

Den tekniske retention-standard erstatter ikke organisationens juridiske vurdering og godkendelse af opbevaringsperioden.
