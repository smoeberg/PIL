# Installation på Ubuntu Server

## Formål og supportgrænse

PIL installeres som en leverandørneutral Docker Compose-applikation. Installationen kræver ikke en bestemt cloud, hostingudbyder eller objektlagerleverandør.

Den første automatiserede installationsprocedure understøtter:

- Ubuntu Server 22.04 LTS eller 24.04 LTS.
- `amd64` / x86-64.
- En server med internetadgang under installation og image-build.
- Docker Engine og Docker Compose-plugin fra Dockers officielle Ubuntu-repository.

Andre Ubuntu-versioner og ARM64 er ikke erklæret understøttet af denne første acceptmatrix. De kan tilføjes, når image-build og den fulde service-stack er testet på arkitekturen. En Ubuntu-server skal desuden have tilstrækkelig RAM, CPU og disk til de valgte PIL-services; især Muse/Transkun kræver væsentlige ressourcer. Compose-grænserne i `.env` er ressource-lofter, ikke anbefalede minimumskrav.

## Forudsætninger

1. En ren Ubuntu Server 22.04 eller 24.04 LTS, x86-64.
2. En bruger med `sudo`-adgang.
3. Repositoryet er hentet til serveren, og kommandoerne køres fra repositoryets rod.
4. DNS-navn og en HTTPS reverse proxy skal etableres før offentlig brug. Standardportene for web, API og PostgreSQL bindes kun til `127.0.0.1`.

## Installation

Kør fra repositoryets rod:

```bash
sudo bash scripts/install-ubuntu.sh
```

Installationsscriptet:

- Afviser andre OS-versioner og CPU-arkitekturer end den publicerede første supportmatrix.
- Installerer Docker Engine, Buildx og Docker Compose-plugin fra Dockers officielle Ubuntu-repository.
- Opretter `.env` fra `.env.example`, hvis filen ikke allerede findes.
- Genererer separate tilfældige hemmeligheder og beskytter `.env` med filrettigheder `0600`.
- Bevarer en eksisterende `.env` uden at overskrive brugerens indstillinger eller hemmeligheder.
- Validerer Compose-konfigurationen, bygger images og starter services.

Scriptet ændrer ikke firewallregler, DNS, TLS, reverse proxy, SMTP eller eksterne backupdestinationer. Disse skal konfigureres særskilt efter den lokale organisations driftskrav.

## Efter installation

Kontrollér alle ni services og deres interne forbindelser:

```bash
sudo bash scripts/verify-compose-stack.sh
docker compose ps
```

Alle services skal rapportere `healthy`, og workerens service-til-service-kald skal lykkes. Muse-runtime kan tage længere tid ved første opstart, fordi image og modeller skal hentes.

Konfigurér derefter:

- HTTPS reverse proxy til web/API efter den valgte netværksopsætning.
- `WEB_ORIGIN` og `NEXT_PUBLIC_API_URL` i `.env` til de faktiske adresser. `NEXT_PUBLIC_API_URL` er indbygget i web-imaget ved build, så web skal genbygges efter ændring.
- SMTP via PILs mailadministration og en godkendt mailleverandør.
- Eventuelt S3-kompatibelt fillager via `S3_*`-variablerne.
- Ekstern, krypteret backupdestination og en dokumenteret restore-procedure.

Efter ændringer i `.env`:

```bash
docker compose up -d --build
```

## Backup og restore

Tag en krypteret backup til en separat destination, ikke kun til serverens lokale disk. Installér først `age`, og konfigurer en eller flere offentlige recipients fra organisationens recovery-nøgler:

```bash
sudo apt-get update && sudo apt-get install -y age
PIL_BACKUP_AGE_RECIPIENTS="age1..." bash scripts/backup-encrypted-compose.sh /var/backups/pil
```

Brugeren, der kører scriptet, skal have adgang til Docker og skriveadgang til backupdestinationen. Den private age-identitet må ikke ligge på PIL-serveren eller sammen med backupfilerne. Se `docs/operations/encrypted-backups-and-secrets.md` for nøglemodel og secrets-recovery.

En lokal restore-test er ikke en erstatning for en periodisk øvelse på en anden Ubuntu-server fra den eksterne, krypterede kopi. Følg organisationens godkendte retention- og slettepolitik, især før rigtige elevdata anvendes.

### Gendannelse på en anden Ubuntu-server

1. Installér samme PIL-version på destinationsserveren, og kontrollér at den nye installation er sund.
2. Overfør backupmappen via en separat, adgangsbegrænset og krypteret kanal. Overfør aldrig backup eller hemmeligheder via offentlige links.
3. Bevar destinationsserverens `POSTGRES_PASSWORD`, så den matcher dens allerede initialiserede PostgreSQL-volume.
4. Overfør sikkert de nødvendige kildehemmeligheder til destinationskonfigurationen. Især `SMTP_CREDENTIALS_ENCRYPTION_KEY` og `ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY` skal matche kildeinstallationen, hvis gemte værdier skal kunne dekrypteres. Gennemgå også JWT-, S3- og mailindstillinger. En ændring af `JWT_SECRET` gør eksisterende login-sessioner ugyldige.
5. Stop ikke PostgreSQL. Kør fra repositoryets rod:

```bash
PIL_RESTORE_CONFIRM=RESTORE-PIL PIL_BACKUP_AGE_IDENTITY_FILE=/secure/recovery/pil-backup-identity.txt bash scripts/restore-encrypted-compose.sh /sti/til/krypteret-backup
```

Restore erstatter destinationsdatabasen og hele `pil-filer`-volumenet. Brug kun på en frisk eller udtrykkeligt godkendt destination; eksisterende data på destinationen går tabt. Scriptet starter derefter alle ni services og venter på healthchecks.

Den automatiserede cross-host-test krypterer nu PostgreSQL-dump og filarkiv med en kortlivet age-identitet til syntetiske testdata, og gendanner på en separat Ubuntu-runner. Produktionsnøgler, off-site-upload, S3-objekter, `.env`-recovery, reverse proxy/TLS og faktisk login-/rolle-/lydverifikation skal stadig testes og godkendes særskilt. Ved S3-konfiguration skal objektlageret have sin egen backup-/restore-procedure.

## Sikkerhedsgrænser

- Eksponér ikke PostgreSQL eller API direkte mod internettet.
- Behold unikke produktionshemmeligheder; del ikke `.env` eller backuparkiver.
- Brug HTTPS og en reverse proxy med korrekt host-/origin-konfiguration.
- Dev-login er ikke en produktionsadgangsmetode.
- Gennemfør GDPR/DPIA- og databehandlergodkendelse før rigtige elevdata eller pilotdrift.

## Supportstatus

| Platform | Status |
| --- | --- |
| Ubuntu Server 22.04 LTS, amd64 | Mål for første installationsaccept; skal bestå CI/manuel ren-server-test før endelig supportpåstand |
| Ubuntu Server 24.04 LTS, amd64 | Mål for første installationsaccept; skal bestå CI/manuel ren-server-test før endelig supportpåstand |
| Ubuntu ARM64 | Ikke verificeret / ikke del af første supportmatrix |
| Andre Ubuntu-udgaver | Ikke verificeret |

Denne matrix beskriver den tilsigtede acceptgrænse. En grøn GitHub-build på `ubuntu-latest` alene beviser ikke, at installationen er gennemført på begge LTS-versioner.


## Automatisk krypteret off-site-backup

Efter at have konfigureret en offentlig age recipient og en root-only rclone remote kan den daglige backup installeres fra PIL-repositoryets rod:

```bash
sudo apt-get update
sudo apt-get install -y age rclone
sudo install -d -m 700 /etc/pil /etc/rclone
sudo rclone config --config /etc/rclone/rclone.conf
sudoedit /etc/pil/backup.env
sudo chmod 600 /etc/pil/backup.env /etc/rclone/rclone.conf
sudo bash scripts/install-offsite-backup-timer.sh
```

Backupmiljøfilen skal indeholde `PIL_BACKUP_AGE_RECIPIENTS`, `PIL_BACKUP_RCLONE_DESTINATION` og eventuelt `PIL_BACKUP_LOCAL_ROOT`. Den private age identity må ikke ligge på serveren. Se `docs/operations/automated-offsite-backups.md` for komplet opsætning, kontrol og fejlsøgning. Timeren kører dagligt omkring 02:15 serverens lokale tid. Jobbet uploader kun krypterede filer og byte-verificerer destinationen; det sletter ikke ældre kopier.
