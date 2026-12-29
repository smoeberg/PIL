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

Installationsscriptet opretter og aktiverer systemd service og timer samt en fælles `OnFailure`-handler. Ved fejl i backup, health-check eller retention forsøger systemd at sende en webhook-alarm. Der installeres ikke en ekstern overvågningsplatform.

## Konfigurer webhook-alarm

Tilføj en HTTPS-webhook til den root-beskyttede `/etc/pil/backup.env`:

```ini
PIL_BACKUP_ALERT_WEBHOOK_URL="https://example.invalid/your-incoming-webhook"
```

Brug en webhook-modtager, der accepterer JSON med et `text`-felt. Beskyt filen med `root:root` og mode `0600`; webhook-URL'en er en hemmelighed. Geninstaller de tre relevante timere, så deres systemd-units og fælles alarm-handler bliver oprettet/opdateret:

```bash
sudo bash scripts/install-offsite-backup-timer.sh
sudo bash scripts/install-offsite-backup-health-timer.sh
sudo bash scripts/install-offsite-backup-retention-timer.sh
```

Ved fejl sendes kun navnet på den fejlede systemd-service – ikke logs, backupindhold eller credentials. Webhook-kaldet bruger HTTPS, JSON og en timeout på 10 sekunder. Ved netværksfejl eller HTTP-fejl forsøges leveringen op til tre gange med henholdsvis ét og to sekunders pause mellem forsøgene. Hvis alle forsøg fejler, returnerer alarmservicen en fejl, og detaljerne kan ses i journalen for den tilhørende `pil-backup-alert@...`-service. Hvis URL ikke er konfigureret, skrives en tydelig besked i journalen, men der sendes ingen ekstern alarm.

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

Alarmér også på inaktiv timer: `OnFailure` reagerer på fejlede servicekørsler, men opdager ikke, hvis en timer deaktiveres eller aldrig starter. Webhook-modtagerens vagtplan og eskalation skal stadig konfigureres hos organisationen.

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
