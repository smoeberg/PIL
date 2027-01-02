# Retention af krypterede off-site-backups

## Teknisk retention-standard — afventer organisatorisk godkendelse

PIL beholder:

- Den nyeste backup pr. UTC-dato for de seneste 30 kalenderdage.
- Den nyeste backup pr. UTC-måned for den resterende del af et 12-måneders vindue.
- Altid den nyeste backup, også hvis den er ældre end vinduet.

Når et recovery point ikke længere er omfattet af daglig eller månedlig retention, er det kandidat til sletning. Backups i den daglige periode bevares pr. dag; månedlige punkter vælges blandt de ældre backups i den pågældende måned. Standarderne kan kun ændres eksplicit via `PIL_BACKUP_RETENTION_DAILY_DAYS` og `PIL_BACKUP_RETENTION_MONTHLY_MONTHS` i root-only backupmiljøet.

Tidsvinduer og navngivning følger UTC, uafhængigt af serverens lokale tidszone.

## Sikkerhedsadfærd

`scripts/retain-offsite-backups.sh` er dry-run som standard. Den sletter intet uden `--apply`.

Før en eneste sletning foretages, henter scriptet alle recovery points, som skal bevares, og kontrollerer de tre krypterede artefakter samt `SHA256SUMS.age`. Hvis et bevaret punkt mangler en fil eller fejler checksum, afbrydes hele kørslen uden sletning. Scriptet bevarer altid nyeste timestamp og bruger en lås, så to retention-kørsler ikke overlapper.

Sletning udføres kun på præcise timestamp-mapper via `rclone purge`. Scriptet ignorerer mapper med andre navne og nægter at fortsætte, hvis destinationen eller datoerne er ugyldige.

## Forhåndsvisning og manuel kørsel

Fra PIL-repositoryets rod:

```bash
sudo bash -c 'set -a; source /etc/pil/backup.env; set +a; RCLONE_CONFIG=/etc/rclone/rclone.conf bash scripts/retain-offsite-backups.sh'
```

Gennemgå alle `KEEP`, `DELETE` og `VERIFIED` linjer. Først når planen er godkendt, kan den anvendes manuelt:

```bash
sudo bash -c 'set -a; source /etc/pil/backup.env; set +a; RCLONE_CONFIG=/etc/rclone/rclone.conf bash scripts/retain-offsite-backups.sh --apply'
```

## Automatisk kørsel

Installer den daglige timer:

```bash
sudo bash scripts/install-offsite-backup-retention-timer.sh
```

Timeren starter omkring 03:15 serverens lokale tid med op til 15 minutters tilfældig forsinkelse. Den daglige off-site-backup er planlagt omkring 02:15. Retention kan kontrolleres med:

```bash
systemctl list-timers pil-backup-retention.timer
systemctl status pil-backup-retention.service
journalctl -u pil-backup-retention.service --since today --no-pager
```

En fejl i verificeringen eller sletningen giver en fejlet systemd-service. Organisationens eksisterende overvågning skal alarmere på den service, på samme måde som backup- og health-services.

## Vigtige begrænsninger

- Kontrollen verificerer checksum for recovery points, der skal bevares, men dekrypterer eller gendanner dem ikke.
- Planlagte restore-øvelser på en separat Ubuntu-host er fortsat nødvendige.
- Politikken er en teknisk retention-standard; organisationens dataansvarlige skal stadig sikre, at opbevaringsperioden passer til lovkrav, aftaler og godkendt dataplacering.
- Retention sletter kun backups på den konfigurerede rclone-destination. Den ændrer ikke lokale backupmapper.
