# Automatisk krypteret off-site-backup

## Hvad løsningen gør

PIL's daglige systemd-job:

1. Stopper applikationens writers kortvarigt via den eksisterende konsistente Compose-backup.
2. Krypterer database og filarkiv med `age` og de konfigurerede offentlige recipients.
3. Fjerner plaintext-payloads fra backupmappen efter vellykket kryptering.
4. Kopierer kun de to krypterede arkiver og checksum-manifestet til den konfigurerede `rclone`-destination.
5. Henter data igen ved verifikationen og sammenligner bytes med den lokale krypterede backup.

Overførslen er leverandørneutral. `rclone` kan konfigureres til S3-kompatible tjenester, SFTP og andre understøttede backends. PIL vælger ikke leverandør eller region.

Jobbet sletter ikke ældre off-site-backups. Det er bevidst: automatisk sletning/retention skal følge en særskilt godkendt politik, så en fejlkonfiguration ikke rydder alle recovery-punkter.

## Forudsætninger

- PIL er installeret fra et checkout, som bliver liggende på serveren.
- Docker Compose-stakken kører.
- `age` og `rclone` er installeret.
- En age private identity er genereret og opbevaret separat fra PIL-serveren, fx i organisationens godkendte secrets vault/offline recovery.
- Den tilsvarende offentlige age recipient er konfigureret på serveren.
- En `rclone` remote er oprettet med en separat konto/adgang til et eksternt backupmål.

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

Konfigurér en remote, fx et S3-kompatibelt lager eller SFTP. Remote-konfigurationen indeholder adgangsoplysninger og må kun kunne læses af root.

Opret derefter /etc/pil/backup.env:

```bash
sudoedit /etc/pil/backup.env
```

Indhold (erstat eksempelværdierne):

```ini
PIL_BACKUP_AGE_RECIPIENTS="age1..."
PIL_BACKUP_RCLONE_DESTINATION="backupremote:pil-backups"
PIL_BACKUP_LOCAL_ROOT="/var/backups/pil"
```

Flere offentlige age recipients kan angives adskilt af mellemrum. Den private identity må ikke placeres i denne fil eller på PIL-serveren.

Beskyt filen:

```bash
sudo chown root:root /etc/pil/backup.env
sudo chmod 600 /etc/pil/backup.env
```

`PIL_BACKUP_RCLONE_DESTINATION` er en rclone destination i formen `remote:sti`. Den skal pege på et eksternt, adgangsbegrænset lager i en godkendt dataplacering. En lokal sti kan bruges til CI-test, men er ikke off-site-backup.

## Installer den daglige timer

Kør fra PIL-repositoryets rod:

```bash
sudo bash scripts/install-offsite-backup-timer.sh
```

Timeren kører dagligt omkring kl. 02:15 efter serverens lokale tidszone med op til 15 minutters tilfældig forskydning. Hvis serveren har været slukket på det planlagte tidspunkt, forsøger `Persistent=true` at indhente kørslen efter opstart.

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

En vellykket kørsel skal slutte med `Encrypted PIL backup uploaded and byte-verified`. Fejler backup eller upload, fejler systemd-servicen; der oprettes ikke et falsk succesresultat.

## Overvågning af off-site-backup

Kør den nye kontrol fra PIL-repositoryets rod med samme root-only konfiguration som backupjobbet:

```bash
sudo bash -c 'set -a; source /etc/pil/backup.env; set +a; RCLONE_CONFIG=/etc/rclone/rclone.conf bash scripts/check-offsite-backup.sh'
```

Kontrollen:

- finder den nyeste timestampede backupmappe på den konfigurerede remote;
- fejler, hvis backup er ældre end 36 timer (standard);
- henter de tre forventede krypterede artefakter;
- kontrollerer at alle artefakter findes og er ikke-tomme;
- verificerer `SHA256SUMS.age` mod de hentede krypterede filer.

Exit code 0 betyder, at den seneste off-site-kopi er til stede, frisk og checksum-verificeret. En non-zero exit code betyder, at kontrollen skal behandles som en driftsfejl. Den kan køres af organisationens eksisterende overvågning eller som et planlagt eksternt check. Timeout-grænsen kan ændres med `PIL_BACKUP_MAX_AGE_SECONDS`; `PIL_BACKUP_CLOCK_SKEW_SECONDS` styrer accepteret forskel på serverens ur og backup-timestamp.

Kontrollen beviser ikke, at backup kan dekrypteres eller gendannes. Det kræver fortsat en separat restore-øvelse med recovery-identiteten på en anden host.

## Sikkerhedsgrænser

- Kun krypterede .age-filer og `SHA256SUMS.age` kopieres off-site. .env, private age-identiteter og rclone-konfiguration uploades ikke.
- Private age-identiteter skal opbevares separat og have en afprøvet recovery-kopi. Mistet nøgle betyder tab af adgang til backup.
- Rclone credentials er hemmeligheder og opbevares root-only i /etc/rclone/rclone.conf.
- `rclone check --download` verificerer byteindhold efter upload, også for remotes uden native checksums.
- `--immutable` forhindrer overskrivning af et eksisterende backup-sæt med samme timestampnavn.
- Jobbet sletter ikke gamle backups. Beslut retention, juridisk slettefrist, immutability/object lock og restore-punktmål særskilt.
- En vellykket upload beviser ikke, at en produktionsrestore virker. Gennemfør planlagte restore-øvelser på en separat Ubuntu-host.
- Kryptering og overførsel skal stadig indgå i kommunens DPIA, databehandleraftaler og vurdering af dataplacering.

## CI-accept

`.github/workflows/ubuntu-cross-host-restore.yml` opretter en syntetisk krypteret PIL-backup, kopierer den til et separat lokalt rclone-mål og bruger `rclone check --download` til at kontrollere byteindholdet. Derefter overføres backup-artifactet til en anden Ubuntu-runner, hvor den krypteres/dekrypteres og database-/filmarkører verificeres. Den lokale CI-mappe er kun en testdestination; den dokumenterer ikke en bestemt produktionsleverandør.
