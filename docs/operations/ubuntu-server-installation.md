# Installation på Ubuntu Server

## Formål og supportgrænse

PIL installeres som en leverandørneutral Docker Compose-applikation. Installationen kræver ikke en bestemt cloud, hostingudbyder eller objektlagerleverandør.

Den verificerede første installationsmatrix er:

- Ubuntu Server 22.04 LTS eller 24.04 LTS.
- `amd64` / x86-64.
- Internetadgang under installation og image-build.
- Docker Engine og Docker Compose-plugin fra Dockers officielle Ubuntu-repository.

Andre Ubuntu-versioner og ARM64 er ikke erklæret understøttet af denne acceptmatrix. En server skal have tilstrækkelig RAM, CPU og disk til de valgte PIL-services; især Muse/Transkun kræver væsentlige ressourcer.

## Forudsætninger

1. Ubuntu Server 22.04 eller 24.04 LTS, x86-64.
2. En bruger med `sudo`-adgang.
3. Repositoryet er hentet til serveren, og kommandoerne køres fra repositoryets rod.
4. DNS-navn og HTTPS reverse proxy etableres før offentlig brug. Standardportene for web, API og PostgreSQL bindes kun til `127.0.0.1`.

## Installation

```bash
sudo bash scripts/install-ubuntu.sh
```

Installationsscriptet afviser OS-versioner og CPU-arkitekturer uden for supportmatrixen, installerer Docker Engine/Buildx/Compose, opretter `.env` fra `.env.example` med separate tilfældige hemmeligheder hvis filen mangler, afviser symlinkede eller ikke-regulære `.env`-paths, kræver at repository-mappen ikke er group/world-writable og håndhæver `root:root` samt mode `0600`, bevarer eksisterende konfiguration og hemmeligheder, validerer Compose-konfigurationen og bygger/starter services.

**Vigtigt om Docker-rettigheder:** Installationen tilføjer ikke længere automatisk den kaldende bruger til gruppen `docker`. Medlemskab af gruppen giver i praksis root-lignende adgang til serveren. Brug som standard `sudo docker compose ...`. Hvis administratoren bevidst accepterer denne sikkerhedskonsekvens, kan medlemskab tilvælges ved installation:

```bash
sudo env PIL_ADD_SUDO_USER_TO_DOCKER_GROUP=true bash scripts/install-ubuntu.sh
```

Dette tilvalg bør kun bruges til en betroet serveradministrator.

Scriptet ændrer ikke firewallregler, DNS, TLS, reverse proxy, SMTP eller eksterne backupdestinationer.

## Efter installation: ikke-destruktiv pilot-preflight

Kør først den samlede forhåndskontrol:

```bash
sudo bash scripts/pilot-preflight.sh
```

Kontrollen er read-only. Den kontrollerer Ubuntu-version/arkitektur, nødvendige værktøjer, Docker-daemon/Compose, `.env`-rettigheder, de seks påkrævede secrets og Compose-konfigurationen. Den viser også RAM- og diskplads som information; den godkender ikke hardwarekapacitet eller kommunens driftskrav.

Når PIL-stakken er startet, kan du også kontrollere alle ni Compose-services uden at starte, stoppe eller genstarte noget:

```bash
sudo bash scripts/pilot-preflight.sh --check-stack
```

Denne udvidede kontrol kræver, at alle ni services allerede har en container og rapporterer `running healthy`. Den er en øjebliksmåling; den erstatter ikke løbende overvågning eller den fulde ventende kontrol i `verify-compose-stack.sh`.

Preflight starter eller stopper ikke containere, ændrer ikke volumes, firewall, systemd eller eksterne tjenester. Den kræver, at `.env` allerede er oprettet og konfigureret. Ret alle `FAIL`-punkter før fortsættelse.

Når preflight er bestået, kontrollér den fulde stack og service-til-service-forbindelser:

```bash
sudo bash scripts/verify-compose-stack.sh
docker compose ps
```

Konfigurér derefter HTTPS reverse proxy, `WEB_ORIGIN`, `NEXT_PUBLIC_API_URL`, SMTP og eventuelt S3-kompatibelt fillager. `NEXT_PUBLIC_API_URL` er indbygget i web-imaget ved build, så web skal genbygges efter ændring.

Efter ændringer i `.env`:

```bash
sudo docker compose up -d --build
```

## Backup, overvågning og retention

Følg disse dokumenter i rækkefølge:

1. `docs/operations/automated-offsite-backups.md` – konfigurer age, rclone og daglig backup.
2. `docs/operations/offsite-backup-monitoring.md` – installer freshness/integrity-check og forbind den til eksisterende overvågning.
3. `docs/operations/offsite-backup-retention.md` – gennemgå retention-politikken og installer retention-timeren.
4. `docs/operations/encrypted-backups-and-secrets.md` – opbevaring af recovery-nøgler og gendannelse.

Backup-, health- og retention-timere installeres særskilt. En merged installer eller grøn CI betyder ikke, at timerne er aktiveret på en konkret server. Kontrollér systemd-status og logs efter installation.

Restore overskriver destinationens database og filvolume. Brug kun en frisk eller udtrykkeligt godkendt destination. Gennemfør en periodisk restore-øvelse på en separat Ubuntu-host fra den faktiske eksterne kopi med den godkendte recovery identity.

## Sikkerhedsgrænser

- Eksponér ikke PostgreSQL eller API direkte mod internettet.
- Behold unikke produktionshemmeligheder; del ikke `.env` eller backuparkiver.
- Brug HTTPS og en reverse proxy med korrekt host-/origin-konfiguration.
- Dev-login er ikke en produktionsadgangsmetode.
- Gennemfør GDPR/DPIA- og databehandlergodkendelse før rigtige elevdata eller pilotdrift.

## Supportstatus

| Platform | Status |
| --- | --- |
| Ubuntu Server 22.04 LTS, amd64 | CI-installations-/Compose-accept bestået |
| Ubuntu Server 24.04 LTS, amd64 | CI-installations-/Compose-accept bestået |
| Ubuntu ARM64 | Ikke verificeret / ikke del af første supportmatrix |
| Andre Ubuntu-udgaver | Ikke verificeret |

CI-accepten er gennemført på rene GitHub-hosted Ubuntu runners. Den er ikke en fysisk test på alle serverproducenter, hardwarekonfigurationer eller netværksmiljøer.
