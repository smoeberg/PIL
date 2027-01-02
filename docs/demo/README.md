# PIL – lokal demo

Demoen bruger almindelige PIL-brugerrejser og syntetiske testkonti. Den er ikke en produktionsopsætning og indeholder ingen rigtige elevoplysninger eller lydoptagelser.

## Sikkerhedsgrænser

- Demo-seed er separat fra det almindelige `db:seed`; den ændrer ikke `prisma/seed.ts`.
- Scriptet bruger egne faste UUID'er og `@example.test`-adresser.
- Det opretter kun sine egne poster. Alle upserts har tom `update`, og eksisterende konti kontrolleres før første skrivning.
- Scriptet sletter aldrig data.
- Det kræver eksplicit `PIL_DEMO_SEED_ENABLED=true` og afviser altid `NODE_ENV=production`.
- Kør det kun mod en lokal, isoleret demo-/udviklingsdatabase. Brug aldrig en kundedatabase.
- Der oprettes ingen optagelse, analyseobservation eller AI-fortolkning. Muse fortsætter med at afstå fra ikke-valideret musikalsk feedback.

## Klargøring

1. Start en lokal PostgreSQL-instans og sæt `DATABASE_URL` i repoets `.env`.
2. Kør migrationerne:

   ```bash
   pnpm db:generate
   pnpm db:migrate:deploy
   ```

3. Slå demo-seed til eksplicit i den lokale `.env`:

   ```dotenv
   PIL_DEMO_SEED_ENABLED=true
   ```

4. Opret demo-data:

   ```bash
   pnpm db:seed:demo
   ```

Kommandoen kan køres igen. Den genbruger de samme demo-ID'er uden at overskrive eksisterende felter. Hvis en demo-e-mail eller et demo-ID allerede tilhører en anden konto, stopper scriptet før første skrivning.

## Docker-demo på Ubuntu Server

Den komplette Docker-demo er en separat, eksplicit lokal opsætning. Den bruger den almindelige PIL-stack, men tilføjer et overlay, som:

- binder web, API og PostgreSQL udelukkende til `127.0.0.1`, også hvis de almindelige portvariabler ændres
- aktiverer dev-login kun for denne lokale demo ved at starte API'et i development-mode
- kører demo-seed som en engangskommando efter API'ets migrations-/healthcheck
- opretter ikke sessioner, lydoptagelser eller AI-resultater

På en ren Ubuntu Server 22.04/24.04 amd64-installation:

1. Hent repoet og gå til repoets rodmappe.
2. Installer Docker Engine, Compose og generér serverens unikke secrets:

   ```bash
   sudo bash scripts/install-ubuntu.sh
   ```

3. Skift den lokale stack til demo-konfigurationen, seed demo-kontiene og verificér alle tjenester:

   ```bash
   sudo bash scripts/install-demo.sh
   ```

4. Åbn `http://localhost:3000/login` fra serveren selv. Hvis du vil åbne demoen fra en anden computer, skal du bruge en SSH-tunnel; demoens porte er med vilje ikke netværkseksponerede:

   ```bash
   ssh -L 3000:127.0.0.1:3000 -L 4000:127.0.0.1:4000 bruger@server
   ```

Demo-login-knapperne **Demo · Lærer** og **Demo · Elev** bruger de seedede testkonti. Dev-login er med vilje slået fra i den almindelige produktionsopsætning. Demo-overlayet ændrer API-containerens `NODE_ENV` til `development`; brug derfor aldrig `docker-compose.demo.yml` på en offentlig server eller sammen med rigtige elev-/kundedata.

For at kontrollere eller stoppe demoen:

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.demo.yml sudo -E docker compose ps
COMPOSE_FILE=docker-compose.yml:docker-compose.demo.yml sudo -E docker compose logs --tail=100
COMPOSE_FILE=docker-compose.yml:docker-compose.demo.yml sudo -E docker compose down
```

`down` bevarer de navngivne datavolumes. Der findes ingen demo-reset eller automatisk sletning. Den almindelige `docker compose down -v` må ikke bruges på en database med data, du vil bevare.

## Start portalerne lokalt

I repoets `.env` skal dev-login aktiveres særskilt:

```dotenv
DEV_LOGIN_ENABLED=true
```

Start API og web i hver sin terminal:

```bash
pnpm dev:api
pnpm dev:web
```

Åbn derefter `http://localhost:3000/login`. Brug knapperne **Demo · Lærer** og **Demo · Elev**. Dev-login er kun aktivt, når `DEV_LOGIN_ENABLED=true`, og API'et kører uden `NODE_ENV=production`. Hold tjenesterne bundet til loopback; eksponér ikke dev-login offentligt.

## Demo-konti

| Rolle | E-mail |
|---|---|
| Lærer | `demo.laerer@example.test` |
| Elev | `demo.elev@example.test` |

Login via dev-login kræver separat `DEV_LOGIN_ENABLED=true` i et ikke-produktionsmiljø. API-koden afviser dev-login, når `NODE_ENV=production`; denne sikkerhed må ikke omgås. Det almindelige Docker-image starter i production-mode og har dev-login slået fra. Kun det eksplicitte `docker-compose.demo.yml`-overlay ændrer API'et til development-mode, og overlayet håndhæver loopback-bindinger. Brug aldrig overlayet til offentlig drift.

## Indhold

Seedet opretter en demoorganisation, lærer/elev-medlemskaber, én aktiv undervisningsrelation, en planlagt lektion, et nodeværk med MusicXML-version, en lektie og tre øvetrin. Eleven skal selv gennemføre øveforløbet i GUI'en; der forfalskes ikke sessioner eller optagelser.

## Nulstilling

Der findes bevidst ingen automatisk reset- eller delete-kommando. Sletning af demo-data skal ske i en separat, eksplicit lokal testdatabase – aldrig ved at rydde generelle brugertabeller.
