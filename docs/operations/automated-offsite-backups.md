# Automatisk krypteret off-site-backup

## Hvad løsningen gør

PIL's daglige systemd-job:

1. Stopper applikationens writers kortvarigt via den eksisterende konsistente Compose-backup.
2. Krypterer database og filarkiv med `age` og de konfigurerede offentlige recipients.
3. Fjerner plaintext-payloads fra backupmappen efter vellykket kryptering.
4. Kopierer kun de to krypterede arkiver og checksum-manifestet til den konfigurerede `rclone`-destination.
5. Henter data igen ved verifikationen og sammenligner bytes med den lokale krypterede backup.

Overførslen er leverandørneutral. `rclone` kan konfigureres til S3-kompatible tjenester, SFTP og andre understøttede backends. PIL vælger ikke leverandør eller region.

## Forudsætninger

- PIL er installeret fra et checkout, som bliver liggende på serveren.
- Docker Compose-stakken kører.
- `age` og `rclone` er installeret.
- En age private identity er genereret og opbevaret separat fra PIL-serveren.
- Den tilsvarende offentlige age recipient er konfigureret på serveren.
- En rclone remote er oprettet med separat konto/adgang til et eksternt backupmål.

Installer værktøjerne:

```bash
sudo apt-get update
sudo apt-get install -y age rclone
```

## Konfigurer rclone og age

Opret rclone-konfigurationen som root:

```bash
sudo install -d -m 700 /etc/rclone /etc/pil
sudo rclone config --config /etc/rclone/rclone.conf
sudo chmod 600 /etc/rclone/rclone.conf
```

Opret derefter `/etc/pil/backup.env`:

```bash
sudoedit /etc/pil/backup.env
```

Indhold (erstat eksempelværdierne):

```ini
PIL_BACKUP_AGE_RECIPIENTS="age1..."
PIL_BACKUP_RCLONE_DESTINATION="backupremote:pil-backups"
PIL_BACKUP_LOCAL_ROOT="/var/backups/pil"
```

Den private identity må ikke placeres i denne fil eller på PIL-serveren.

Beskyt filen:

```bash
sudo chown root:root /etc/pil/backup.env
sudo chmod 600 /etc/pil/backup.env
```

Backup-, health- og retention-installere afviser symlinkede filer og usikre overordnede mapper. De håndhæver derefter `root:root` og mode `0600` på både environment-filen og rclone-konfigurationen, før root-kørte systemd-services indlæser dem.

Destinationen skal pege på et eksternt, adgangsbegrænset lager i en godkendt dataplacering. En lokal sti kan bruges til CI-test, men er ikke off-site-backup.

## Installer den daglige timer

Kør fra PIL-repositoryets rod:

```bash
sudo bash scripts/install-offsite-backup-timer.sh
```

Timeren kører dagligt omkring kl. 02:15 efter serverens lokale tidszone med op til 15 minutters tilfældig forskydning.

Kør første backup manuelt for at teste konfigurationen:

```bash
sudo systemctl start pil-backup.service
sudo systemctl status pil-backup.service
sudo journalctl -u pil-backup.service --no-pager
```

Kontrollér den planlagte timer:

```bash
systemctl list-timers pil-backup.timer
```

## Overvågning

Installér freshness/integrity-timeren:

```bash
sudo bash scripts/install-offsite-backup-health-timer.sh
```

Den kører fire gange dagligt. Manuel kontrol:

```bash
sudo bash -c 'set -a; source /etc/pil/backup.env; set +a; RCLONE_CONFIG=/etc/rclone/rclone.conf bash scripts/check-offsite-backup.sh'
```

Kontrollen finder nyeste timestampede backup, fejler hvis den er ældre end 36 timer (standard), henter de tre forventede krypterede artefakter og kontrollerer checksum-manifestet. Exit code 0 betyder frisk og checksum-verificeret kopi; non-zero betyder driftsfejl. Den beviser ikke, at backup kan dekrypteres eller gendannes.

Se `docs/operations/offsite-backup-monitoring.md` for webhook-alarm ved fejl i backup, health-check og retention. Webhook konfigureres som `PIL_BACKUP_ALERT_WEBHOOK_URL` i `/etc/pil/backup.env`; uden denne værdi logges det, at ekstern alarm ikke er konfigureret.

## Retention

En separat retention-politik er implementeret: 30 daglige recovery points, 12 månedlige recovery points og altid den nyeste backup. Installer den særskilte timer:

```bash
sudo bash scripts/install-offsite-backup-retention-timer.sh
```

Timeren kører omkring 03:15 lokal tid. Scriptet verificerer alle recovery points, der skal bevares, før det sletter udløbne punkter; fejl i et bevaret punkt afbryder hele slettekørslen. Manuel kørsel er dry-run som standard. Se `docs/operations/offsite-backup-retention.md`.

Organisationen skal fortsat godkende, at den tekniske opbevaringsperiode passer til lovkrav, aftaler og databehov.

## Sikkerhedsgrænser

**Vigtigt ved aktiv S3-storage:** Den nuværende backup tager kun PostgreSQL og Compose-volumen `pil-filer` med. Den sikkerhedskopierer ikke objekterne i PIL's aktive S3-bucket. S3-baseret drift er derfor ikke fuldt dækket af denne backup endnu. Se `docs/operations/s3-object-storage-recovery.md` og betragt objektbackup/restore som et åbent krav.


- Kun krypterede .age-filer og `SHA256SUMS.age` kopieres off-site. .env, private age-identiteter og rclone-konfiguration uploades ikke.
- Private age-identiteter skal opbevares separat og have en afprøvet recovery-kopi.
- Rclone credentials er hemmeligheder og opbevares root-only i `/etc/rclone/rclone.conf`.
- `rclone check --download` verificerer byteindhold efter upload.
- `--immutable` forhindrer overskrivning af et eksisterende backup-sæt med samme timestampnavn.
- En vellykket upload beviser ikke, at en produktionsrestore virker. Gennemfør planlagte restore-øvelser på en separat Ubuntu-host.
- Kryptering og overførsel skal indgå i kommunens DPIA, databehandleraftaler og vurdering af dataplacering.

## CI-accept

Cross-host-workflowet opretter en syntetisk krypteret PIL-backup, kopierer den til et separat lokalt rclone-mål og bruger `rclone check --download` til bytekontrol. Derefter overføres backup-artifactet til en anden Ubuntu-runner, hvor restore verificeres. Den lokale CI-mappe er kun en testdestination; den dokumenterer ikke en bestemt produktionsleverandør.
