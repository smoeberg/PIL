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

Tag backup til en separat destination, ikke kun til serverens lokale disk:

```bash
sudo bash scripts/backup-compose.sh /var/backups/pil
sudo bash scripts/test-compose-restore.sh /var/backups/pil/<tidsstempel>
```

En lokal restore-test er ikke en erstatning for en periodisk øvelse på en anden Ubuntu-server fra den eksterne, krypterede kopi. Følg organisationens godkendte retention- og slettepolitik, især før rigtige elevdata anvendes.\n\n### Gendannelse på en anden Ubuntu-server\n\n1. Installér samme PIL-version på destinationsserveren, og kontrollér at den nye installation er sund.\n2. Overfør backupmappen via en separat, adgangsbegrænset og krypteret kanal. Overfør aldrig backup eller hemmeligheder via offentlige links.\n3. Bevar destinationsserverens `POSTGRES_PASSWORD`, så den matcher dens allerede initialiserede PostgreSQL-volume.\n4. Overfør sikkert de nødvendige kildehemmeligheder til destinationskonfigurationen. Især `SMTP_CREDENTIALS_ENCRYPTION_KEY` og `ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY` skal matche kildeinstallationen, hvis gemte værdier skal kunne dekrypteres. Gennemgå også JWT-, S3- og mailindstillinger. En ændring af `JWT_SECRET` gør eksisterende login-sessioner ugyldige.\n5. Stop ikke PostgreSQL. Kør fra repositoryets rod:\n\n```bash\nPIL_RESTORE_CONFIRM=RESTORE-PIL sudo --preserve-env=PIL_RESTORE_CONFIRM bash scripts/restore-compose.sh /sti/til/backup\n```\n\nRestore erstatter destinationsdatabasen og hele `pil-filer`-volumenet. Brug kun på en frisk eller udtrykkeligt godkendt destination; eksisterende data på destinationen går tabt. Scriptet starter derefter alle ni services og venter på healthchecks.\n\nDen automatiserede cross-host-test dækker PostgreSQL-dump og lokal filvolumen. S3-objekter, krypteret off-site transport, overførsel af `.env`-hemmeligheder, reverse proxy/TLS og faktisk login-/rolle-/lydverifikation skal stadig testes og godkendes særskilt. Ved S3-konfiguration skal objektlageret have sin egen backup-/restore-procedure.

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
