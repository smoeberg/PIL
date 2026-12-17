# Overvågning af krypteret off-site-backup

## Formål

Den eksisterende `scripts/check-offsite-backup.sh` kontrollerer, at den nyeste krypterede backup på rclone-destinationen er frisk, indeholder de forventede tre artefakter og består checksum-kontrollen. Denne guide installerer en systemd-timer, så kontrollen ikke afhænger af manuel kørsel.

Kontrollen er read-only: den sletter, overskriver eller dekrypterer ikke backups.

## Installation

Forudsætninger:

- Den daglige backup er konfigureret med `scripts/install-offsite-backup-timer.sh`.
- `/etc/pil/backup.env` indeholder `PIL_BACKUP_RCLONE_DESTINATION`.
- `/etc/rclone/rclone.conf` indeholder den root-beskyttede rclone-konfiguration.
- `age` og `rclone` er installeret.

Fra PIL-repositoryets rod:

```bash
sudo bash scripts/install-offsite-backup-health-timer.sh
```

Timeren kører fire gange i døgnet omkring 00:15, 06:15, 12:15 og 18:15 (serverens lokale tidszone) med op til fem minutters tilfældig forskydning. Den genbruger den eksisterende friskhedsgrænse på 36 timer; grænsen kan ændres med `PIL_BACKUP_MAX_AGE_SECONDS` i `/etc/pil/backup.env`.

## Kontrol og fejlhåndtering

```bash
systemctl list-timers pil-backup-health.timer
systemctl status pil-backup-health.service
journalctl -u pil-backup-health.service --since today --no-pager
```

En vellykket kontrol afslutter med exit code 0. En manglende, for gammel eller checksum-fejlet backup giver non-zero exit code, så systemd markerer servicekørslen som fejlet.

Kobl organisationens eksisterende overvågning på systemd-resultatet. Den kan fx kontrollere hvert femte minut:

```bash
systemctl show pil-backup-health.service --property=Result --value
systemctl is-failed --quiet pil-backup-health.service
```

Overvågningen skal udløse en alarm ved `Result=exit-code` eller når `systemctl is-failed` returnerer succes. Den skal også alarmere, hvis timeren ikke er aktiv. En ny timerkørsel nulstiller service-resultatet, så overvågningen bør poll'e hyppigere end seks timer for at fange en fejl mellem kørslerne.

Dette installerer ikke en ny alarmplatform eller sender data til en tredjepart. Alarmmodtager, vagtplan og eskalation konfigureres i organisationens eksisterende overvågning. PIL vælger ikke leverandør.

## Hvad kontrollen beviser – og ikke beviser

- Den beviser, at seneste off-site-kopi findes, er inden for friskhedsgrænsen, og at de hentede krypterede artefakter matcher checksum-manifestet.
- Den beviser ikke, at backup kan dekrypteres eller gendannes.
- Den erstatter ikke en periodisk restore-øvelse på en separat Ubuntu-host.
- Den kontrollerer ikke applikationens tilgængelighed, diskplads, mailkøer eller retention-worker. Disse skal overvåges særskilt via eksisterende health endpoints og driftsmålinger.

## Retention og sletning

Denne ændring indfører ingen backup-retention eller automatisk sletning. Den eksisterende backup-løsning beholder ældre recovery-punkter. En slettepolitik kræver først en eksplicit beslutning om RPO/RTO, minimum antal daglige/ugentlige/månedlige kopier, samlet opbevaringsperiode, juridiske krav, immutable/object-lock-perioder og hvem der godkender sletning. Indtil den beslutning foreligger, er automatisk sletning slået fra.
