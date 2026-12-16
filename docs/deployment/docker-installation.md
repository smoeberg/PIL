# Installation af PIL med Docker Compose

Denne vejledning beskriver en enkelt-server-installation af PIL. Compose starter PostgreSQL, API, web, Muse/Transkun-runtime, PM2S-runtime, analyse-worker, retention-worker og begge mail-workers.

## Forudsætninger

- Linux-server med Docker Engine og Docker Compose v2.
- Nok diskplads til Node/Python-images og de musikalske modelvægte, som runtime-images henter under build.
- Et domæne og en HTTPS reverse proxy (fx Caddy, Traefik eller Nginx) til offentlig drift.
- SMTP-adgang, som efter opstart konfigureres i PILs mailadministration.

## 1. Konfigurér miljøet

Kopiér skabelonen:

```bash
cp .env.example .env
```

Generér seks uafhængige hemmeligheder:

```bash
openssl rand -hex 32   # POSTGRES_PASSWORD
openssl rand -hex 32   # JWT_SECRET
openssl rand -hex 32   # MUSE_BRIDGE_API_KEY
openssl rand -hex 32   # PIL_RUNTIME_API_KEY (Muse/PM2S inference)
openssl rand -base64 32 # SMTP_CREDENTIALS_ENCRYPTION_KEY
openssl rand -base64 32 # ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY
```

Indsæt hver værdi i den tilsvarende variabel i `.env`. Brug aldrig samme værdi til flere formål. `PIL_RUNTIME_API_KEY` deles kun mellem analyse-workeren og de to inference-runtimes; den skal være forskellig fra `MUSE_BRIDGE_API_KEY`. Gem en sikker kopi af de to krypteringsnøgler: mister man dem, kan PIL ikke dekryptere eksisterende SMTP-adgangskoder eller ventende organisationsinvitationers leveringstokens.

Offentlig selvregistrering af lærere er slået fra som standard (`TEACHER_REGISTRATION_ENABLED=false`) og er hårdt deaktiveret i `NODE_ENV=production`, også hvis flaget fejlagtigt sættes til `true`. Opret produktionskonti via den godkendte onboarding-/provisioneringsproces; brug ikke offentlig selvregistrering som administrationsvej.

Til lokal installation kan standardadresserne i `.env.example` bruges. På en server med domæne skal mindst disse værdier ændres:

- `WEB_ORIGIN`: webappens offentlige origin, fx `https://pil.example.dk`.
- `NEXT_PUBLIC_API_URL`: API'ets offentlige HTTPS-adresse, fx `https://api.example.dk`. Værdien indbygges i web-imaget ved build.
- `POSTGRES_BIND_ADDRESS`, `API_BIND_ADDRESS`, `WEB_BIND_ADDRESS`: behold som `127.0.0.1`, når en reverse proxy på samme server skal være eneste offentlige indgang.

De publicerede PostgreSQL-, API- og webporte er som standard kun bundet til loopback. Eksponér ikke PostgreSQL direkte på internettet. Reverse proxy skal terminere HTTPS og videresende web- og API-domænet til henholdsvis port 3000 og 4000.

### Betroede reverse proxies og rate limiting

API'et stoler **ikke** på `X-Forwarded-For` eller andre forwarded headers som standard. Det beskytter mod, at en klient selv vælger sin IP-adresse og dermed omgår IP-baseret rate limiting. Rate limiteren bruger Fastifys `request.ip`, som kun tager forwarded headers i betragtning, når forbindelsen kommer fra en eksplicit betroet proxy.

Hvis installationen bruger en reverse proxy, kan `TRUSTED_PROXIES` sættes til en kommasepareret liste af præcise IP-adresser eller CIDR-net, fx:

```dotenv
TRUSTED_PROXIES="10.20.0.5"
```

Værdien skal være den **kildeadresse, som API-containeren faktisk ser på proxyforbindelsen** – ikke nødvendigvis proxyens adresse på værtsmaskinen. Ved Docker-netværk kan det være en gatewayadresse eller proxy-containerens netværksadresse. Fastlæg den ud fra den konkrete netværkstopologi, og giv reverse proxyen en stabil adresse, hvis muligt.

- Lad variablen være tom/udeladt, indtil proxyens faktiske kildeadresse er kendt. Standard er ingen betroede proxies.
- Betro kun proxy-adresser, der er under din kontrol og er de eneste, som kan videresende trafik med forwarded headers.
- Betro ikke ukritisk hele et Docker bridge-subnet, et privat netværk eller `0.0.0.0/0`; andre containere/klienter på samme net kan ellers forfalske klient-IP.
- Sørg for, at API-porten ikke kan nås direkte fra netværk, der ikke er betroet, uden om reverse proxyen.

Efter ændring af `TRUSTED_PROXIES` skal API-containeren genstartes. Hvis proxyens netværksadresse eller netværkstopologi ændres, skal værdien gennemgås igen.

`MISTRAL_API_KEY` er valgfri ved opstart. Uden den kan Muse-workeren køre, men Mistral-fortolkning er deaktiveret.

## 2. Kontrollér og byg

Kør fra repository-roden:

```bash
docker compose config --quiet
docker compose build
```

Første build kan tage lang tid, fordi Muse- og PM2S-runtime-images installerer Python-afhængigheder og henter modelartefakter. Vent på, at alle images er bygget, før installationen startes.

## 2a. Ressourcegrænser

Compose sætter eksplicitte CPU- og hukommelsesgrænser for alle services. Standardværdierne er konservative startlofter, ikke kapacitetsgarantier:

| Service | Hukommelsesloft | CPU-loft |
| --- | ---: | ---: |
| PostgreSQL | 1 GiB | 1,5 |
| API | 1 GiB | 1,5 |
| Muse/Transkun | 8 GiB | 4 |
| PM2S | 3 GiB | 2 |
| Analyse-worker | 1 GiB | 1 |
| Retention-worker | 512 MiB | 0,5 |
| Hver mail-worker | 256 MiB | 0,25 |
| Web | 512 MiB | 1 |

Standardlofterne summerer til ca. 15,5 GiB, hvis alle services rammer deres loft samtidigt. Vælg derfor værdier efter serverens RAM, CPU'er og samtidige analysebelastning; Muse/Transkun er den vigtigste service at dimensionere. Et for lavt hukommelsesloft kan afbryde et analysejob ved OOM. CPU-tal er maksimale CPU-andele og reserverer ikke CPU-kapacitet.

Alle værdier kan overskrives i `.env` med variablerne `PIL_<SERVICE>_MEMORY_LIMIT` og `PIL_<SERVICE>_CPU_LIMIT`; de konkrete navne og standarder står i `.env.example`. Eksempel:

```dotenv
PIL_MUSE_RUNTIME_MEMORY_LIMIT=10G
PIL_MUSE_RUNTIME_CPU_LIMIT=6.0
PIL_PM2S_RUNTIME_MEMORY_LIMIT=4G
```

Kontrollér den endelige Compose-konfiguration efter ændringer:

```bash
docker compose config --quiet
docker compose config
```

Kontrollér efter opstart faktisk forbrug og eventuelle OOM-hændelser med `docker stats` og `docker inspect`. Justér grænserne efter målinger fra repræsentative analysejobs, før systemet dimensioneres til produktion.

## 3. Start PIL

```bash
docker compose up -d
docker compose ps
```

API-containeren kører Prisma-migrationer før serveren starter. De øvrige services venter på API'ets readiness-check; analyse-workeren venter desuden på begge runtime-services.

Kontrollér:

```bash
curl --fail http://127.0.0.1:4000/health
curl --fail http://127.0.0.1:4000/ready
curl --fail http://127.0.0.1:3000/
docker compose ps
```

Se logfiler ved fejl:

```bash
docker compose logs --tail=200 api web worker retention-worker muse-runtime pm2s-runtime invitation-mailer organization-invitation-mailer
```

## 4. Konfigurér mail og invitationer

Når PIL er startet:

1. Log ind med en administratorkonto, der er oprettet via den aftalte onboarding/provisionering.
2. Åbn mailadministrationen og konfigurér SMTP-vært, port, afsender og eventuelle loginoplysninger.
3. Gem og verificér SMTP-konfigurationen.
4. Kontrollér, at `invitation-mailer` og `organization-invitation-mailer` kører uden gentagne fejl i loggen.
5. Send en testinvitation, kontrollér at mailen modtages, og gennemfør acceptflowet.

SMTP-adgangskoder gemmes krypteret med `SMTP_CREDENTIALS_ENCRYPTION_KEY`. Organisationsinvitationers leveringstokens krypteres separat med `ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY`. Begge nøgler skal være stabile på tværs af genstarter og deployments.

## 5. Opdatering og backup

Opdatering af kode/images:

```bash
git pull
docker compose build
docker compose up -d
docker compose ps
```

Slet ikke volumes ved normal opdatering. `docker compose down -v` sletter persistente data og må ikke bruges som almindelig stop-/deploy-kommando.

**Første opdatering til non-root-containere:** API, retention-worker, web, analyse-worker og begge Python-runtimes kører nu som ikke-root-brugere. På en helt ny installation får filvolumet de korrekte rettigheder automatisk. Hvis `pil-filer` allerede findes fra en tidligere root-baseret installation, skal ejerskabet rettes én gang, før de nye containere startes. Tag først en backup, og kør derefter:

```bash
docker compose stop api retention-worker
docker compose run --rm --no-deps --user root api sh -c 'chown -R node:node /data'
docker compose up -d
```

Kommandoen ændrer kun ejerskab i filvolumet; den sletter eller overskriver ikke lyd- eller nodefiler. Kør den ikke mod et volume, som ikke er PILs `pil-filer`.

Backup skal omfatte både PostgreSQL og det private filvolume. Brug de medfølgende scripts fra repository-roden:

```bash
bash scripts/backup-compose.sh
```

Backup-scriptet stopper først API, web, analyse-worker, retention-worker og mail-workers, hvis de kører. Dermed tages databasebackup og filarkiv fra en quiescent applikationstilstand. Det tager en custom-format `pg_dump`, arkiverer `/data` fra det eksisterende `pil-filer`-volume, skriver SHA-256-checksummer og genstarter kun de services, der var kørende før backup. Backupmappen får begrænsede filrettigheder. Opbevar den krypteret og uden for serveren.

En backup er først accepteret, når den er gendannet i et isoleret miljø:

```bash
bash scripts/test-compose-restore.sh ./backups/ÅÅÅÅMMDDTHHMMSSZ
```

Restore-testen verificerer checksums, gendanner databasen i en midlertidig PostgreSQL-container og gendanner filarkivet i et midlertidigt Docker-volume. Den kontrollerer, at databasen indeholder tabeller, og at filantallet stemmer med arkivet. Den ændrer ikke PILs produktionsdatabase eller volumes. Slet ikke testbackup'en, før testen er bestået.

Opbevar `.env` og især krypteringsnøgler sikkert og separat fra serveren. En database- og filbackup uden de tilhørende krypteringsnøgler er ikke en komplet gendannelsesmulighed.

## 6. Testplan for installationsdagen

- [ ] Alle services er startet og bliver `healthy`, hvor healthchecks findes.
- [ ] API `/health` og `/ready` svarer.
- [ ] Webappen kan åbnes via HTTPS-domænet.
- [ ] Login/magic link virker med SMTP.
- [ ] Lærer kan invitere en elev; mail modtages og invitationen kan accepteres.
- [ ] Organisationsadministrator kan invitere en bruger; mail modtages, accept aktiverer medlemskabet, og invitationen kan ikke bruges igen.
- [ ] Elev kan optage lyd; filen kan afspilles efter genindlæsning.
- [ ] Lyd og nodefiler er stadig til stede efter genstart af containere.
- [ ] Analyse-worker kan nå Muse- og PM2S-runtime; et testjob gennemløber pipeline.
- [ ] Backup af database og filvolumet er gennemført.

En grøn containerstatus er ikke i sig selv en godkendt produktionsaccepttest. Gennemfør hele brugerflowet og verificér mail, filpersistens og analyse separat.
