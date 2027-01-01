# PIL P1-02 — Belastning og kapacitetsbaseline

## Formål og status

Dette spor etablerer reproducerbar måling af PIL med et dimensioneringsmål på 100 lærere. Det er **ikke** en kapacitetsgodkendelse: kapacitet kan først erklæres, når testen er kørt på den konkrete pilot-/produktionslignende vært, resultaterne er gemt, og flaskehalse er vurderet.

Målingerne adskiller:
- API-latens og fejl under autentificeret lærertrafik.
- Analysejob-køtid, behandlingstid for seneste forsøg og samlet tid fra oprettelse til afslutning.
- CPU, RAM, PostgreSQL-/containerressourcer og disk/inodes.

Muse's empiriske kvalitet er en separat gate. Belastningstest med syntetiske lydfiler eller fixture-engine dokumenterer ikke musikalsk præcision og må ikke bruges til at aktivere elevrettet AI-feedback.

## API-belastningstest

Forudsætninger:
- Kør kun mod en isoleret staging-/testinstallation med syntetiske testdata.
- Opret mindst 100 særskilte, aktive testlærere og udsted ét JWT pr. bruger.
- Sørg for, at hver testbruger har et lille, repræsentativt datasæt; undgå at alle VU'er deler samme konto.
- Installer k6 på testmaskinen.

Eksempel:

```bash
export PIL_BASE_URL="https://pil-staging.example.invalid"
export PIL_LOAD_TOKENS="$(cat /secure/test-teacher-tokens.txt | paste -sd, -)"
mkdir -p artifacts
k6 run --summary-export=artifacts/p1-02-api-summary.json tests/load/pil-capacity.js
```

Scriptet ramper fra 5 til 10, 25, 50 og 100 samtidige virtuelle lærere. Hver virtuel bruger kalder `GET /me` og `GET /notifications` og holder cirka ét sekunds pause mellem iterationer. Det er en reproducerbar læsebelastning, ikke en komplet simulering af alle GUI-handlinger.

Gem k6-summary, k6-version, commit-SHA, dato, værtstype, antal testkonti og testprofil sammen med resultaterne. Rapportér request rate, p50/p90/p95/p99, fejlrate og eventuelle timeout-/429-svar.

## Analysejob og tidsmålinger

`AudioAnalysisJob` gemmer nu:
- `lastQueuedAt`: tidspunktet hvor jobbet sidst blev sat i kø (første køtid eller seneste retry).
- `lastStartedAt`: tidspunktet hvor seneste worker-forsøg blev claimet.
- `finishedAt`: tidspunktet hvor jobbet blev terminalt afsluttet eller permanent fejlet.

`scripts/pil-capacity-snapshot.sh` rapporterer:
- Aktuel PENDING/RUNNING/FAILED-kø og ældste ventende job.
- p50/p95 køtid for seneste forsøg.
- p50/p95 behandlingstid for seneste forsøg.
- p95 samlet tid fra joboprettelse til terminal status for de seneste 24 timer.

Kør snapshot efter en kontrolleret analysebatch:

```bash
mkdir -p artifacts
bash scripts/pil-capacity-snapshot.sh | tee artifacts/p1-02-resource-snapshot.txt
```

Brug den normale upload- og analysevej med dedikerede syntetiske testkonti og godkendte testoptagelser. Registrér særskilt antal jobs, lydvarighed, runtime/modelversion, worker-concurrency og om Muse reelt blev kørt eller afstod. En mock-/fixture-kørsel må kun rapporteres som pipeline-/køkapacitet.

## CPU, RAM og disk

Snapshot-scriptet indsamler `docker stats`, hostens hukommelse/load, `df -h` og `docker system df`. PIL's eksisterende diskmonitor dækker disk- og inodeforbrug for de konfigurerede filsystemer.

For hver test registreres:
- CPU- og RAM-forbrug pr. container samt hostens samlede forbrug.
- PostgreSQL-ressourceforbrug og tegn på connection-/lock-kø.
- Diskforbrug og inodes før/efter testen.
- Worker- og runtime-concurrency, retries, fejlede jobs og køens udvikling over tid.

Kør ikke `docker system prune` under en måling. Sørg for, at testdata og logfiler ikke indeholder rigtige elevoplysninger.

## Analyseprofil for 100 lærere

100 registrerede lærere er ikke det samme som 100 samtidige brugere. Denne baseline bruger 100 samtidige virtuelle lærere som en eksplicit belastningsprofil. Den skal suppleres med en realistisk arbejdsprofil for aktive timer, elevoptagelser og analysebatch, når pilotens brugsmønster er kendt.

Der fastsættes **ikke** vilkårlige p95-, fejlrate- eller CPU-go/no-go-grænser i denne første implementering. Efter første staging-kørsel skal vi:
1. gennemgå målinger og flaskehalse,
2. fastlægge accepterede SLO'er ud fra den faktiske pilotoplevelse,
3. gentage testen efter eventuelle optimeringer,
4. dokumentere headroom og anbefalet hardware/Compose-grænser.

## Begrænsninger

- API-scriptet måler autentificerede læsekald; det måler ikke browser-rendering, uploadbåndbredde eller fuld lærer/elev-Golden Path.
- Jobtider er seneste forsøg. Samlet tid inkluderer kø, retries og backoff.
- Containerstats er et øjebliksbillede; ved længere test skal der indsamles gentagne snapshots eller ekstern tidsserie.
- CPU-/RAM-lofter i Compose er hårde grænser, ikke dokumentation for tilstrækkelig kapacitet.
- Grøn CI og syntetiske fixtures er ikke bevis for kapacitet i produktion eller Muse-kvalitet.
