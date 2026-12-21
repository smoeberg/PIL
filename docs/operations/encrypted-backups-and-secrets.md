# Krypteret PIL-backup og håndtering af nøgler

## Afgrænsning

PIL's backupflow laver et konsistent PostgreSQL-dump og et arkiv af det lokale fillager. Når S3-storage er aktivt, medtages også et arkiv af objekterne i den aktive PIL-bucket. Backup-arkiver og checksum-manifest krypteres med age og kan uploades til en konfigureret rclone-destination. Backup, upload, freshness/integrity-check og retention er separate trin med separate systemd-timere.

Kryptering er kun ét lag. Backupdestinationen skal være separat fra serveren, adgangsbegrænset og omfattet af organisationens databehandler-, dataplacerings- og slettekrav.

**S3-storage:** Objektarkivet indgår nu i Compose- og age-backup, og restore genskaber objekterne før database-dumpet til en separat, tom S3-kompatibel bucket. Objektindhold og storage keys verificeres. RustFS roundtrip og cross-host restore er testet i CI. En konkret installation skal stadig gennemføre en restore-øvelse med egne data, credentials og recovery-nøgler. Se `docs/operations/s3-object-storage-recovery.md`.

## Nøglemodel

- Brug `age` og en eller flere offentlige age-recipients (`age1...`).
- Generér private age-identiteter på en separat, betroet administrationsmaskine – ikke på PIL-serveren.
- Opbevar private identiteter offline eller i organisationens godkendte secrets vault. Begræns adgang, og hav en dokumenteret, separat recovery-kopi.
- Kun den offentlige recipientstreng placeres på backupserveren.
- Flere recipients kan angives, så flere udpegede recovery-ansvarlige kan dekryptere backup.
- Mistet privat nøgle betyder, at backup ikke kan dekrypteres. Afprøv recovery-nøglen før backup sættes i drift.

Eksempel på separat administrationsmaskine:

```bash
age-keygen -o pil-backup-identity.txt
chmod 600 pil-backup-identity.txt
age-keygen -y pil-backup-identity.txt
```

Gem den viste recipient i den beskyttede driftskonfiguration. Del eller upload aldrig den private identity til PIL-serveren som del af den normale backup.

## Automatisk backup og upload

Den daglige backup konfigureres med `/etc/pil/backup.env` og root-only rclone-konfiguration i `/etc/rclone/rclone.conf`. Se `docs/operations/automated-offsite-backups.md` for komplet installation.

Timeren installeres fra repositoryets rod:

```bash
sudo bash scripts/install-offsite-backup-timer.sh
```

Den kører dagligt omkring 02:15 lokal tid. Uploadjobbet kopierer kun krypterede payloads og checksum-manifestet og kontrollerer destinationens bytes efter upload. Det er ikke tilstrækkeligt blot at se, at systemd-timeren er installeret; kontrollér servicehistorik og seneste recovery point.

## Retention

Den implementerede tekniske standard er:
- Seneste backup pr. UTC-dato i 30 dage.
- Seneste backup pr. UTC-måned for den resterende del af et 12-måneders vindue.
- Den nyeste backup bevares altid.

Retention-scriptet er dry-run som standard ved manuel kørsel. Automatisk systemd-kørsel anvender eksplicit apply-mode. Før nogen sletning verificeres de krævede krypterede artefakter og checksum-manifestet for alle recovery points, der skal bevares. Hvis et bevaret punkt mangler eller fejler checksum, afbrydes hele slettekørslen.

Installér timeren særskilt:

```bash
sudo bash scripts/install-offsite-backup-retention-timer.sh
```

Den kører omkring 03:15 lokal tid. Se `docs/operations/offsite-backup-retention.md` for præcis adfærd og manuel dry-run. Den tekniske standard skal stadig godkendes af den dataansvarlige i forhold til lovkrav, aftaler og databehov.

## Gendan krypteret backup

Overfør den krypterede backup til en frisk, separat PIL-installation. Overfør den private identity via organisationens godkendte secrets/recovery-kanal, ikke via backup-artifactet.

```bash
PIL_RESTORE_CONFIRM=RESTORE-PIL \
PIL_BACKUP_AGE_IDENTITY_FILE=/secure/recovery/pil-backup-identity.txt \
bash scripts/restore-encrypted-compose.sh /sti/til/krypteret-backup
```

Restore-wrapperen kontrollerer checksums, dekrypterer til en midlertidig mappe med begrænsede filrettigheder og kalder derefter den eksisterende destruktive restore-procedure. Destinationens PostgreSQL skal allerede køre, og restore overskriver destinationens database og filvolume. Brug kun på en frisk eller udtrykkeligt godkendt destination.

## Applikationshemmeligheder (`.env`)

Age-backup af database og filer indeholder ikke serverens `.env`. Hemmeligheder skal have en separat, kontrolleret recovery-procedure:

- Opbevar produktionshemmeligheder i organisationens godkendte secrets vault eller som en separat age-krypteret konfigurationskopi med samme nøgleadskillelse.
- Læg aldrig `.env`, private age-identiteter eller dekrypterede secret-filer i Git, GitHub Actions artifacts eller samme offentlige/off-site backupmappe som applikationsbackup.
- Overfør aldrig hele kilde-`.env` direkte oven i destinations-`.env`. Destinationsserverens `POSTGRES_PASSWORD` skal fortsat matche dens allerede initialiserede PostgreSQL-volume.
- Ved restore skal relevante kildeværdier genskabes kontrolleret. Især `SMTP_CREDENTIALS_ENCRYPTION_KEY` og `ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY` skal matche kildeinstallationen for at dekryptere eksisterende værdier. `JWT_SECRET` skal bevares, hvis eksisterende sessioner skal fortsætte; ellers bliver de ugyldige. Gennemgå også `MUSE_BRIDGE_API_KEY`, `PIL_RUNTIME_API_KEY` og eventuelle S3-/SMTP-/Mistral-hemmeligheder.
- Rotér en hemmelighed ved mistanke om kompromittering, og planlæg konsekvenserne for krypterede databaseværdier og aktive sessioner.

Denne løsning automatiserer kryptering, off-site-upload, freshness/integrity-check og teknisk retention via separate scripts og systemd-installere. Den automatiserer **ikke** secrets-vault integration eller `.env`-recovery, nøgle-rotation, ekstern alarmmodtager eller juridisk godkendelse af dataplacering og retention.

## CI-test og begrænsninger

CI-workflowet opretter syntetiske data, krypterer backup på én Ubuntu-runner og gendanner på en separat runner. Cross-host-testen verificerer også upload-/download-byteindhold med en lokal rclone mirror. Det dokumenterer ikke en konkret produktionsleverandør, produktionskonto eller fysisk server.

CI-testene anvender kortlivede testidentiteter til syntetiske data. Det er ikke den anbefalede produktionsnøglemodel. En grøn CI-run beviser heller ikke, at produktionsnøgler, `.env` eller en konkret ekstern backupdestination kan gendannes.
