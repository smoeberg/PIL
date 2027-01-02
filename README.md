# Pil – Piano Learning

Pil er en online læringsplatform, der forbinder klaverundervisningen med elevens selvstændige øvning mellem lektionerne.

## Den centrale arbejdsgang
1. Læreren vælger eller importerer noder.
2. Læreren markerer passager og angiver hånd, tempo, fokus og øvemål.
3. Læreren knytter reference-lyd til lektien.
4. Pil omsætter instruktionerne til en trinvis øveplan.
5. Eleven lytter, øver, optager sig selv og registrerer status.
6. Muse-pipelinen er koblet til analysejobbene; indtil note-confidence er valideret, afstås musikalske observationer.
7. Mistral-adapteren kan fortolke validerede observationer, men må ikke gætte uden evidens.
8. Pil opsamler empiri om feedback, øvehandlinger og dokumenteret udvikling.

## Niveau- og progressionsmodel
Pil bruger en otte-trins klaverfaglig niveaumodel inspireret af den offentligt beskrevne EPTA-gradsstruktur. Eleven har et aktuelt niveau og arbejder mod det næste. Hvert niveau består af fagområder som skalaer/teknik, etuder, repertoire, bladspil, sammenspil, hørelære og teori. Læreren vælger konkrete skalaer, øvelser og stykker; Pil følger progressionen pr. fagområde og viser næste læringsmål.

**Progression godkendes altid af læreren.** AI kan bruges som beslutningsstøtte, når evidenskravene er opfyldt; indtil da vises ingen automatisk progressionsvurdering som gældende. Læreren kan godkende, afvise eller bede om mere dokumentation. Eleven ser kun den progression og de mål, læreren har godkendt. Programmet visualiserer progressionen – det træffer ikke den pædagogiske afgørelse.

Dette er Pils egen lærings- og progressionsfunktion – ikke EPTA-certificering, officiel prøveadministration eller en teknisk EPTA-integration. Se [niveau- og progressionsmodellen](docs/pedagogy/eight-level-progression.md).

## Pils intelligens
- **Muse:** samlet analysepipeline med bl.a. Transkun V2, PM2S og valgfri Demucs; den aktuelle pipeline afstår fra ikke-valideret note-confidence.
- **Pil:** ejer noder, musikalsk struktur, undervisningskontekst, adgang og pædagogiske regler.
- **Mistral AI:** fortolker strukturerede observationer via en adapter.
- **Pil Empirical Learning:** opsamler og evaluerer erfaringer; første version bruger kvalitetssikret viden/retrieval, ikke automatisk modeltræning.

## Brugeroplevelser
- [Lærerens arbejdsplads](docs/ux/teacher-experience.md)
- [Elevens øverum](docs/ux/student-experience.md)
- [Billedlogin-guide for børn](docs/ux/BILLEDLOGIN-GUIDE.md)
- [GUI-dækningsregister](docs/ux/GUI-DAEKNINGSREGISTER.md)

## Musikalske materialer
En lektie kan indeholde noder, undervisningsnoter, reference-lyd og elevoptagelser. Reference-lyd og elevoptagelser er separate aktiver med forskellige rettigheder, adgangsregler og retention.

## Grundprincipper
- Login sker via magic link til e-mailen; Pil ejer både identitet, roller og autorisation.
- Musicalion er en mulig nodekilde under forudsætning af skriftlig afklaring af vilkår.
- MusicXML/MXL-import skal fungere uafhængigt af Musicalion; PDF/OMR er kontrolleret fallback.
- Musikalske markeringer knyttes til stabile musikalske koordinater, ikke skærmpixels.
- Lyd- og AI-feedback er vejledende og skal kunne afstå fra vurdering ved lav sikkerhed.
- Elevoptagelser er ikke automatisk træningsdata.

## Teknisk fundament
- Web: Next.js og React med TypeScript.
- API: Fastify og TypeScript.
- Data: PostgreSQL og Prisma.
- Workspace: pnpm.
- CI: GitHub Actions.
- Kvalitetssikring: ESLint (`pnpm lint`) over hele workspace'et, API-tests med node:test (291 tests, målt 2027-01-01) og webtests med Vitest + Testing Library (174 tests i 41 filer); databasetestene kører i CI mod en indlejret PostgreSQL, som testrunneren (`apps/api/src/test-postgres.ts`) starter: den booter databasen, kører migreringer og seed, kører testene og stopper databasen igen. Testene nægter stadig at blive sprunget over i CI – de fejler, hvis den indlejrede database ikke kan startes eller nås. Uden for CI (lokal udvikling) springes databasetestene over, når `DATABASE_URL` mangler. Worker-tests: 33. Testtallene er et øjebliksbillede og opdateres sammen med kode-, ADR- og UX-status i samme PR; se [dokumentationsvedligeholdelse](docs/DOCUMENTATION.md).
- Muse-bridge og worker er TypeScript; Transkun V2 og PM2S kører som isolerede Python-runtimes, mens validering af note-confidence stadig åbner (issue #57).
- Lokal fillagring, S3-kompatibel adapter og analyse-jobkø findes. Hosting, objektlagerleverandør og Mistral-driftsform er fortsat ikke endeligt valgt (issue #60).

## Webbaserede portaler

Webprototypen indeholder en indgangsside samt rollebaserede visninger for lærer, elev, organisationsadministrator og PIL-administrator:
- `/login` – log ind via **magic link**: brugeren skriver sin e-mail og modtager et engangs-link (gyldigt i 15 minutter). API'et gemmer kun en SHA-256-hash af linkets token (`LoginToken`), svarer altid ens uanset om e-mailen findes (mod gætningsangreb) og afviser genbrug af et link. Endpoints: `POST /auth/magic-link` (rate limited til 5 kald/min.) og `POST /auth/magic-link/verify`. Linket sendes med e-mail via SMTP (nodemailer, se `SMTP_*` i Miljøvariabler); uden SMTP-konfiguration logges en advarsel, og uden for produktion logges linket til serverloggen og returneres også som `devLink` i svaret – i produktion logges og returneres linket aldrig. Indløsning sker atomisk i databasen (`updateMany` med `usedAt: null`), så to samtidige requests aldrig kan udstede to sessioner på samme link.
- Sessionen lever som **HttpOnly-cookie** (`pil.token`, `SameSite=Lax`, `Secure` i produktion, 12 timer) i stedet for en token i `localStorage`. Webklienten kalder API'et med `credentials: "include"`, og `WEB_ORIGIN` skal derfor pege på samme site (fx underdomæner af samme domæne) som API'et. `POST /auth/logout` rydder cookien.
- Børne-login med billeder er et separat tilvalg for elevkonti. En aktiv lærer, organisationsadministrator eller PIL-administrator slår det til i elevens profil eller under administration. Eleven logger første gang ind med magic link og vælger selv 6–9 forskellige billeder under **Konto og profil → Mit billedlogin**. Senere kan eleven bruge `/login/billeder` med e-mail og sin egen billedrækkefølge. Rækkefølgen gemmes kun som en saltet scrypt-hash, så læreren ikke kender den. Billedlogin kræver en aktiv elevkonto og har rate limiting. Se [guide og forløb](docs/ux/BILLEDLOGIN-GUIDE.md).
- Dev-login er stadig tilgængeligt til prototypen med de brugere, seed-scriptet opretter (fx `maria@example.test` og `alma@example.test`). Det er slået fra som standard og kræver `DEV_LOGIN_ENABLED="true"` i `.env`; i produktion er det altid deaktiveret.
- `/teacher` – lærerens arbejdsplads med elevoversigt, niveaukatalog, lektier og repertoire, feedback, nodevisning og lyd – hentet fra og oprettet i API'et. Under "Invitationer og relationer" inviteres nye elever via e-mail (brugeren oprettes, hvis den ikke findes), versende invitationer kan trækkes tilbage, og aktive relationer kan afsluttes.
- `/student` – elevens øverum med tre hovedhandlinger: **I dag**, **Min lærer** og **Øv nu**. Et tydeligt næste skridt fører til det guidede øvepas; historik, konto og tekniske indstillinger ligger under **Mere**. Siden indeholder dagens opgaver, egne lektier, øvesessioner (start, flueben, refleksion), optagelser, noder og progression fra API'et. Versende invitationer accepteres øverst på siden, og en aktiv lærerrelation kan afsluttes under **Mere** (én aktiv lærer pr. elev; en ny lærer inviterer dig via din e-mail). Lektier, øvesessioner og progression følger eleven på tværs af afsluttede relationer – historikken forsvinder ikke ved et underviserskifte, mens den tidligere lærer straks mister adgangen.

Portalene kræver login, og rolle-/adgangskontrol sker server-side. `PIL_ADMIN` går til `/admin`, aktivt organisationsadministrator-medlemskab til `/organization-admin`, ellers `TEACHER` til `/teacher` og `STUDENT` til `/student`. En udløbet session sendes til `/login?udloebet=1`. Portalerne har en log ud-knap.

Alle visninger er forbundet til API'et og databasen – der er ikke længere eksempeldata i elev- og lærerportalerne (landingssidens niveau-track er illustrativt). Noder, reference-lyd, optagelser og passageankre er forbundet. Worker og Muse-bridge findes; den aktuelle pipeline afstår fra musikalske observationer, indtil note-confidence er valideret.

## Miljøvariabler

`.env` i repo-roden læses af både API'et (via dotenv ved start af `apps/api`) og Prisma CLI (via de `.env`-bevidste scripts i `packages/database`). Se `.env.example` for alle variabler, herunder `JWT_SECRET`, som er påkrævet altid – serveren nægter at starte uden den – samt `MUSE_BRIDGE_API_KEY` til Muse-broen. Script-vagten i `packages/database` forudsætter et POSIX-shell (bash/sh); på Windows anvendes WSL eller Git Bash.

CORS tillader GET, HEAD, POST, PUT, PATCH og DELETE mod `WEB_ORIGIN`, så browseren kan kalde alle endepunkter.

API'et sætter sikkerhedsheaders via `@fastify/helmet` (CSP er deaktiveret, da API'et kun serverer JSON) og er rate limited via `@fastify/rate-limit`: 300 kald pr. minut globalt, 10 kald pr. minut pr. IP på `/auth/dev-login` og 5 kald pr. minut på `POST /auth/magic-link`.

API'et er organiseret i routemoduler: `apps/api/src/app.ts` samler kun plugins, JWT-godkendelse og registrering af modulerne i `apps/api/src/routes/` (auth, me, levels, relationships, pieces inkl. noder, assignments inkl. feedback, practice-sessions, notes, audio inkl. analysejobs), mens progression (`progression-routes.ts`) og Muse-broen (`muse-bridge.ts`) har deres egne moduler.

Elevoptagelser gemmes lokalt i `apps/api/.pil-audio` (kan ændres med `AUDIO_STORAGE_DIR`); mappen er ignoreret af git og må aldrig committes. I drift vælges i stedet et S3-kompatibelt objektlager (AWS S3, MinIO m.fl.) ved at sætte `S3_BUCKET`, `S3_ACCESS_KEY_ID` og `S3_SECRET_ACCESS_KEY` (evt. også `S3_ENDPOINT` og `S3_REGION`, som som standard peger på AWS eu-central-1). Alle PUT/GET/DELETE-signeres med AWS Signature Version 4, nøglerne genereres af serveren (aldrig fra filnavne), og lageret er aldrig offentligt læsbart – adgangsstyringen sker fortsat via API'et. S3-adapteren kan verificeres før drift med `pnpm --filter @pil/api exec tsx src/verify-s3.ts` (samme `S3_*`-variabler): scriptet laver en put/get/remove-roundtrip og kontrollerer checksum, indholdsidentitet og sletning.

## Drift med Docker

API'et, webklienten, analyse-worker'en, Muse-runtime-tjenesterne og de øvrige baggrundsworkere kan bygges og køres i containere. `Dockerfile.api` bygger databasepakken og API'et i to trin og kører `db:migrate:deploy` ved start, så containerens skema altid matcher koden. `Dockerfile.web` bygger Next.js-klienten med `NEXT_PUBLIC_API_URL` som build-argument (den bages ind ved build-tid, ikke ved kørsel). `Dockerfile.worker` bygger `apps/worker`, som poller broen, claimer analysejobs atomisk og stopper pænt ved SIGTERM/SIGINT, når igangværende job er færdigbehandlet.

Udfyld først de krævede værdier i `.env` efter `.env.example`, herunder database-, API-, runtime- og krypteringsnøgler. Derefter startes stacken med:

```bash
docker compose up --build
```

Compose-filen starter ni tjenester: `postgres` (med vedvarende datavolume), `api` (port 4000), `muse-runtime` (Transkun V2), `pm2s-runtime`, `worker`, `retention-worker`, `invitation-mailer`, `organization-invitation-mailer` og `web` (port 3000). API'et venter på, at `postgres` er klar via healthcheck. `worker` venter også på begge runtime-tjenester, mens `web`, retention-worker og mail-workerne venter på `api`. Når `MISTRAL_API_KEY` er sat, skal `MISTRAL_MODEL` også være sat eksplicit; ellers afslutter workeren med en tydelig fejlbesked. Lyd og nodefiler ligger i volume `pil-filer` under `/data`, så de overlever genstarter – medtag i backup-strategien sammen med `pil-postgres-data`.

**Jobrobusthed:** et analysejob claimes med en lease (`ANALYSIS_LEASE_SECONDS`, standard 900 s) og tæller forsøg. Går en worker ned under behandlingen, sender broens recovery-sweep jobbet tilbage til `PENDING`, når leasen udløber; efter `ANALYSIS_MAX_ATTEMPTS` (standard 3) forsøg markeres jobbet `FAILED`. Midlertidige fejl (HTTP 429/5xx, netværk og timeouts) sendes via workerens retry-kald tilbage til `PENDING` med eksponentiel backoff (`nextAttemptAt`), mens permanente fejl markeres direkte `FAILED`. Observation-posts er idempotente via `Idempotency-Key`. Ved reclaim slettes joblets hidtidige observationer og `SUGGESTED`-fortolkninger, så gentaget behandling ikke duplikerer fund. Kontrakten for hele integrationen står i [Muse-integration: analysekontrakt](docs/architecture/muse-integration.md).

Der er to helseendepunkter: `/health` svarer altid, hvis processen lever, mens `/ready` laver et rigtigt opslag mod databasen (`SELECT 1`) og svarer 503, hvis den ikke kan nås – brug `/ready` i load balancere og containar-orkestrering. Logniveauet styres med `LOG_LEVEL` (standard `info`). Serveren lukker pænt ned ved `SIGTERM` og `SIGINT`: den stopper med at tage imod nye kald og afslutter åbne forbindelser inden processen stopper, så færdige requests ikke skæres af ved hver deploy.

## Lokal udvikling
Forudsætter Node.js 22+, pnpm 10+ og Docker.

```bash
cp .env.example .env
```

Slå dev-login til i `.env` ved at udkommentere og sætte `DEV_LOGIN_ENABLED="true"`, og vælg gerne en egen værdi for `JWT_SECRET`. Uden dette trin når login-siden ikke ind – den viser i stedet beskeden om, at dev-login er deaktiveret.

```bash
docker compose up -d postgres
pnpm install
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev:api
```

I en separat terminal:

```bash
pnpm dev:web
```

API'ets health endpoint: `http://localhost:4000/health`  
Webklient: `http://localhost:3000`  
Lærerportal: `http://localhost:3000/teacher`  
Elevportal: `http://localhost:3000/student`

## E2E-kerneløb

Scriptet `apps/api/scripts/e2e-kerneloeb.mjs` gennemfører hele forløbet mod en kørende API: invitation og accept, stykke med MusicXML-upload, lektie med passager og ankre, øvesession, lydupload, feedback med tidsstempel og nodeanker, målgodkendelse – og derefter et helt lærerskifte med magic link og elevgodkendt historikadgang (ADR 0007).

Kerneløbet dækker også de tre nodevia-lag: elevens rettelse i elevlaget, lærerens forslag mod elevens correction, elevens accept med ny revision og provenance, stale-revisioner og stale forslag (som udløber i stedet for at blive rebaseret) samt adskillelsen fra lærerlaget.

Kør det mod en server med dev-login slået til:

```bash
cd apps/api
node scripts/e2e-kerneloeb.mjs
```

Scriptet kræver `API_PORT`-serveren (som standard port 4100 – justér `BASE` øverst i filen) og bruger demo-lærerne Maria og Kaj fra seed. Nye elever får unik e-mail pr. kørsel, så scriptet kan køres flere gange mod samme database.

## Reel browser-E2E for analyse og upload

`test:browser:real:analysis` kører elevens GUI-upload, idempotens, oversize-413 med retry på en ny valgt mindre fil, rå og outsider-adgang, lærerens godkendelse, elevens godkendte feedback og analysejobstatus efter reload mod en kørende API og reel PostgreSQL uden route-mocks. Elevportalen opdaterer desuden aktive analysejobstatusser live hvert 5. sekund via samme sikre projektion; browser learning journey verificerer skiftet fra kørende til gennemført uden reload med route-mocks. Kør det kun mod en lokal testdatabase, da scriptet opretter en lektie, to optagelser og et analysejob. Det kræver seedede demobbrugere, dev-login, en loopback-only API- og webserver samt `MUSE_BRIDGE_API_KEY` og `PLAYWRIGHT_MODULE_PATH`:

```bash
export PLAYWRIGHT_MODULE_PATH="/sti/til/playwright"
export MUSE_BRIDGE_API_KEY="din-test-nøgle"
pnpm --filter @pil/web test:browser:real:analysis
```

`NEXT_PUBLIC_API_URL` og `PIL_BROWSER_BASE_URL` kan pege på de lokale tjenester. API'ets `WEB_ORIGIN` skal matche webserverens loopback-origin. Tjenesterne må kun eksponeres på loopback under testkørslen.

## Reel browser-E2E for kontosletning

`pnpm --filter @pil/api test:browser:real:account` kører elevens GUI-sletning mod en kørende loopback-API og webserver uden route-mocks. Scriptet opretter egne testbrugere og rydder dem op før og efter kørslen, så demodata ikke ændres. Det kræver en loopback-only PostgreSQL med kørt migration, dev-login, lokal `AUDIO_STORAGE_DIR` og `PLAYWRIGHT_MODULE_PATH`. `DATABASE_URL`, `NEXT_PUBLIC_API_URL` og `PIL_BROWSER_BASE_URL` må kun pege på loopback; S3-brug er ikke understøttet af denne test.

Testen kontrollerer bekræftelse og login-notice, ryddet sessionscookie, afsluttet undervisningsrelation, sletning af elevens noter, empiriske hændelser, adgangstildelinger, login-tokens og lydassets samt fillager. Den kontrollerer også audit-hændelsen, at den gamle session og e-mail ikke kan logge ind igen, og at lærerens egen konto og lyd bevares.

```bash
export PLAYWRIGHT_MODULE_PATH="/sti/til/playwright"
export NEXT_PUBLIC_API_URL="http://127.0.0.1:4000"
export PIL_BROWSER_BASE_URL="http://127.0.0.1:3100"
pnpm --filter @pil/api test:browser:real:account
```

## Dokumentation
- [Produkt- og løsningskoncept](docs/PIL-LOESNINGSSKITSE.md)
- [Systemarkitektur – fundament](docs/SYSTEMARKITEKTUR.md)
- [System context](docs/architecture/system-context.md)
- [Containerarkitektur](docs/architecture/container-architecture.md)
- [Dataflows](docs/architecture/dataflows.md)
- [Muse-integration: analysekontrakt](docs/architecture/muse-integration.md)
- [Domænemodel og datagrundlag](docs/DOMAENEMODEL.md)
- [Niveau- og progressionsmodel](docs/pedagogy/eight-level-progression.md)
- [ADR 0005 – Lærerens godkendelse af progression](docs/ADR/0005-laerer-godkender-progression.md)
- [ADR 0006 – Datamodel og API for progression](docs/ADR/0006-datamodel-og-api-for-progression.md)
- [ADR 0007 – Én aktiv underviser pr. elev](docs/ADR/0007-en-aktiv-underviser-pr-elev.md)
- [Lærerens arbejdsplads](docs/ux/teacher-experience.md)
- [Elevens øverum](docs/ux/student-experience.md)
- [ADR 0001 – Modulær monolit](docs/ADR/0001-modulaer-monolit.md)
- [ADR 0002 – Teknologistak](docs/ADR/0002-teknologistak.md)
- [ADR 0003 – Musikalske passageankre](docs/ADR/0003-format-for-musikalske-passageankre.md)
- [ADR 0004 – Muse, Mistral og empiri](docs/ADR/0004-muse-mistral-og-empiri.md)
- [GDPR: aftaler og vurderinger](docs/gdpr/README.md) (databehandleraftale, underdatabehandlere, risikovurdering, DPIA-input)
- [Lokal demoopsætning](docs/demo/README.md)
- [Vedligeholdelse af dokumentation](docs/DOCUMENTATION.md)

## Domænemodellen i databasen
Ud over lektier, øvesessioner og progression dækker datamodel og API nu også resten af domænemodellen: `SourceAsset` og `MusicStructure` knytter noder og normaliseret struktur til nodeversioner, `StudentNote` giver eleven private noter med valgfrit lektie- og passageanker, `AudioAsset` og `AudioAnalysisJob` håndterer reference-lyd og elevoptagelser som metadata med rettigheder, delingsscope og retention, og `AnalysisObservation`, `AIInterpretation`, `EmpiricalEvent`, `LearningOutcome` og `EmpiricalKnowledge` lægger grundlaget for den empiriske pipeline (observation → fortolkning → menneskelig vurdering → handling → resultat) fra domænemodel og ADR 0004. Lærerens `Feedback` kobles til elev og lektie – og valgfrit til et sted i elevens optagelse: `POST /assignments/:id/feedback` og `PATCH /feedback/:id` accepterer `audioAssetId` og `positionSec` (sekunder), hvor optagelsen skal tilhøre samme lektie, ikke være privat for en anden bruger, og stedet ikke må ligge uden for optagelsens længde. Lærerportalen vælger elevoptagelse i feedbackformularen, kan sætte stedet direkte fra afspilleren, og elevportalen viser feedbacken med tidsstemplet og et "Afspil herfra"-link, der starter afspilningen netop der. API'et dækker noter (`/notes`), lydmetadata og analysejobs (`/audio-assets`, `/analysis-jobs`) og feedback (`/assignments/:id/feedback`); rå filer uploades ikke til databasen, og analyseobservationer og AI-fortolkninger skrives via Muse-broen (se afsnittet ovenfor).

## Muse-broen og analysepipeline
Analysesiden af domænemodellen er nu skrivbar gennem en afgrænset worker-bro iht. ADR 0004: en analyse-worker autentificerer med `MUSE_BRIDGE_API_KEY` (`x-api-key`-header) og henter køen på `GET /bridge/analysis-jobs`, **claimer et job atomisk** med `POST /bridge/analysis-jobs/:id/claim` (to workers kan aldrig få samme job; jobbet skal være i `PENDING`), henter elevens lydfil via `GET /bridge/analysis-jobs/:id/audio` (samme private lager som elevens afspiller; udløbet retention giver 410), opdaterer status på `PATCH /bridge/analysis-jobs/:id/status` (kun `COMPLETED`/`FAILED`, og kun fra `RUNNING` – et job kan ikke springe direkte fra `PENDING` til `FAILED` uden fejlbeskrivelse), gemmer strukturerede fund på `POST /bridge/analysis-jobs/:id/observations` (kind, musikalsk anker, konfidens og payload) og leverer Mistral-fortolkninger på `POST /bridge/analysis-jobs/:id/interpretations` med model-/promptversion og reference til de observationer, forslaget bygger på. Workerens fil- og statushentninger auditlogges (`analysis_job.claimed`, `audio_asset.worker_downloaded`). Endpoint-kontrakten tillader strukturerede observationer og fortolkninger, men den aktuelle runtime sender ikke validerede musikalske observationer, før issue #57 er løst.

## Muse-worker og Mistral-adapteren
`apps/worker` er den første faktiske worker: den poller broen på `GET /bridge/analysis-jobs?status=PENDING`, claimer hvert job atomisk og henter elevoptagelsen via broen. **Muse-pipelinen er det eneste gyldige evidensgrundlag**: Transkun/PM2S kan producere performance-MIDI og rå evidens, men PIL må først udsende musikalske observationer, når event-mapping og confidence er valideret. Workeren gemmer via broen og sender til Mistral-adapteren (`src/mistral.ts`), som udelukkende **fortolker** dem til ét struktureret JSON-forslag (`response_format: json_object`): én konkret øveanvisning på dansk og en konfidens. Fortolkningen **refererer Muse-observationerne som evidens** (`observationIds`), så hvert forslag kan spores tilbage til de fund, det bygger på – Mistral producerer aldrig selv observationer, og et forslag uden musikalsk evidens afvises. Adapteren forsøger igen én gang med en korrigerende besked ved ugyldigt svar; **fallback** er at markere jobbet som `FAILED` med en tydelig fejlbesked, så jobbet kan køres forfra. Er Muse-pipelinen ikke koblet på, markeres jobbet `FAILED` i stedet for at fremstille metadata-baserede forslag som analyse. Workeren konfigureres med `MUSE_BRIDGE_URL`, `MUSE_BRIDGE_API_KEY`, `MISTRAL_API_KEY`, `MISTRAL_MODEL` og `MUSE_WORKER_INTERVAL_MS` (se `.env.example`). Integrationens fulde kontrakt står i [Muse-integration: analysekontrakt](docs/architecture/muse-integration.md).

## Regler for AI-forslag
AI er kun beslutningsstøtte (ADR 0005): **kun elevens aktive underviser kan acceptere eller justere et AI-forslag** (`POST /analysis-jobs/:id/interpretations/:interpretationId/decision`); eleven kan kun afvise (`REJECTED`) forslag til egne optagelser. Rå detailvisning via `GET /analysis-jobs/:id` er forbeholdt den aktive underviser for delte optagelser; eleven bruger `GET /student/analysis-jobs` til godkendt eller justeret feedback. En justering (`ADJUSTED`) kræver en `adjustedText`, der gemmes på fortolkningen (`adjustedSuggestion`), så det justerede indhold bevares med fuldt ophav; først en endelig beslutning (`ACCEPTED`/`REJECTED`) låser fortolkningen. Hver beslutning registreres som `EmpiricalEvent` med oplysning om, hvorvidt den var justeret, og kan stadig kobles til lærerens feedback via `interpretationId`. Lærerens feedback kan kobles direkte til en fortolkning via `interpretationId` på `POST /assignments/:id/feedback` og mærkes da som `AI_SUGGESTION`. Broen er deaktiveret, hvis nøglen ikke er sat, og der overføres aldrig rå lyd eller `storageKey` gennem API'et. Lydfiler kan nu også uploads og afspilles: uploaderen lægger filen på `POST /audio-assets/:id/file` (op til 25 MB), og filen hentes via `GET /audio-assets/:id/file` med samme delingsregler som metadata – gemt i privat lokal fillagring (`AUDIO_STORAGE_DIR`), aldrig som statisk webindhold. Elev- og lærerportalen uploader og afspiller lyd direkte i panelerne. Gentagne upload af samme filbytes er idempotent på samme asset; en anden fil afvises.

## Noder: upload, visning og passageankre
Aktive lærere kan uploade en nodefil til en nodeversion med `POST /piece-versions/:id/score` (octet-stream, op til 5 MB): MXL-arkiver og rå MusicXML understøttes. Filen parses og normaliseres (takter, stemmer, systemer), originalen gemmes som privat `SourceAsset` (`SOURCE_STORAGE_DIR`, aldrig statisk webindhold), og den normaliserede struktur gemmes som `MusicStructure` i samme transaktion. Filen hentes igen med `GET /piece-versions/:id/score`, og den normaliserede taktstruktur med stabile `measureId`-værdier på `GET /piece-versions/:id/structure` – kun stykkets skaber og deltagere i lektier på versionen har adgang.

Nodevisningen bruger OpenSheetMusicDisplay i browseren: læreren kan åbne "Vis noder" for en lektie, og eleven kan vise noden under øvesessionen. Ankrede passager fra lektiens passager og øvetrin fremhæves i nodebilledet (visningsfri oversættelse af taktkoordinater; selve ankret i databasen ændres ikke).

Passageankre følger ADR 0003: et anker er versionsstyret (`pil.musical-anchor` v. 1), nodeversionsbundet (`pieceVersionId`) og peger på takter og rationelle tidspositioner i den normaliserede struktur – aldrig på trykte taktnumre eller skærmkoordinater. API'et validerer ankre ved skrivning på lektiers passager og øvetrin, noter og lydaktiver: ukendt takt, forkert nodeversion, manglende nodestruktur eller vilkårlige objekter afvises med 400.

## Sletning af konto og retention for lyd
Enhver indlogget bruger kan slette sin egen konto med `DELETE /me`. Sletningen anonymiserer i stedet for at slette: brugeren får status `DELETED`, `displayName` og `email` nulstilles, og e-mailen frigøres så den kan geninviteres. Alle aktive undervisningsrelationer afsluttes i begge retninger (jf. ADR 0007), og der skrives en `AuditEvent` (`user.deleted`) som dokumentation for sletningen. Der slettes brugerens egne lydaktiver (metadata og filer), empiriske hændelser med elevens rå id (`EmpiricalEvent.studentRef`), elevens noter, alle brugerens login-tokens og alle elevgodkendte historikadgange (`AccessGrant`) i begge retninger, så ingen beholder adgang til en slettet brugers data. Sletter en elev sin konto, slettes desuden elevlaget med dets revisioner og lærerforslag – samt de analysejobs, der peger på elevlagsrevisioner – mens underviserens lærerlag bevares med ophav (ADR 0007). Øvesessioner, lærerens faglige bidrag og auditloggen bevares pseudonymt iht. ADR 0007's ejerskabs- og adgangsprincipper. Tokens udstedt før sletningen afvises straks, og dev-login finder ikke længere brugeren.

Lydfiler bevares højst `AUDIO_RETENTION_DAYS` dage (standard 90) efter upload; datoen gemmes som `retentionUntil` på lydaktivet. Elevlaget får også en `retentionUntil`, hvis `SCORE_LAYER_RETENTION_DAYS` er sat – uden variablen bevares elevens nodehistorik. Scriptet `pnpm --filter @pil/api purge:retention` sletter udløbne filer, metadata og elevlag (analysejobs og videnskab kaskaderer med aktivet) og er beregnet til at køre som cron-job eller ved opstart i drift.

## Progressionsflow
Progressionen er datamodel og API iht. ADR 0005 og 0006: eleven har én permanent `StudentLevelProfile` (knyttet til elevens brugeridentitet, ikke til undervisningsrelationen) med nuværende og målrettet niveau – et underviserskifte nulstiller aldrig progression eller godkendte mål, og eleven kan se sin progression, også uden aktiv underviser (jf. ADR 0007). Læreren kan godkende mål (`APPROVE_GOAL`/`SET_GOAL_STATUS`), anmode om mere empiri (`REQUEST_MORE_EVIDENCE`) og flytte eleven op (`ADVANCE_LEVEL`) via `POST /teacher/students/:studentId/progression-decisions`. Eleven ser sin godkendte progression på `GET /students/:studentId/progression`, læreren ser den fulde oversigt med AI-vurderinger på `GET /teacher/students/:studentId/progression`. Kun en aktiv underviser på relationen kan træffe beslutninger og se lærervisningen; en afsluttet underviser mister adgangen straks. Hver lærerbeslutning auditlogges som `AuditEvent` (`progression.approve_goal`, `progression.set_goal_status`, `progression.request_more_evidence`, `progression.reject_ai_suggestion` og `progression.advance_level`) med lærer, elev og mål i metadata; AI-forslag (`AiProgressAssessment`) er endnu ikke koblet til Muse/Mistral.

Seed-scriptet fylder niveaukataloget med 67 selvformulerede læringsmål (kodet `ST`, `ET`, `RP`, `BS`, `SP` og `HT` pr. niveau), så “Godkend mål” har noget at vælge imellem fra niveau 1. Målene er skrevet til Pil og er bevidst IKKE gengivet fra EPTA's prøveprogram; de revideres, når EPTA har svaret om brugsvilkår, og registrering af EPTA's prøveresultat som evidens følger samme svar.

## Brugerrolle og e-maillevering
Hver bruger har en global rolle (`TEACHER`, `STUDENT`, `ORGANIZATION_ADMIN` eller `PIL_ADMIN` på `User.role`), adskilt fra organisationsmedlemskaber og undervisningsrelationer. Landing og portaladgang bruger rollen fra `GET /me` samt aktive medlemskaber; PIL-administratorer kan ændre globale roller med sikkerhedsspærrer og audit. Nye elever inviteres som `STUDENT`, mens organisationsroller administreres separat.

E-mails sendes via SMTP med nodemailer: magic links (`magicLinkEmail`) og undervisningsinvitationer (`invitationEmail`). Undervisnings- og organisationsinvitationer har outbox-status, retries og synlig leverings-/fejlstatus. Uden `SMTP_HOST` sendes intet, og API'et logger en tydelig advarsel – produktion skal have en leverandør sat op (se Miljøvariabler og issue #60).

## Rettighedsgennemgang (ACTIVE konsekvent)
Alle endpoints der læser data via en undervisningsrelation, kræver nu `status: "ACTIVE"` for underviserens vedkommende: stykker og noder (`GET /pieces`, `GET/POST /piece-versions/:id/score`, `GET /piece-versions/:id/structure`), lyd (`GET /audio-assets`, fil-download og analysejobs via fælles adgangskontrol) og progression. En afsluttet underviser mister dermed straks adgangen til elevens repertoire, noder og optagelser (ADR 0007, princip 5). To undtagelser følger samme principper: elevens egne data (lektier, øvesessioner, stykker, noter, egne optagelser) følger eleven på tværs af afsluttede relationer, og en underviser med elevgodkendt historikadgang (`AccessGrant` i tilstanden `GRANTED`) får læseadgang til elevens tidligere lektier, øvesessioner, stykker og noder – aldrig skriveadgang.

## Elevgodkendt historikadgang
Når en undervisningsrelation aktiveres, oprettes der automatisk en `AccessGrant` i tilstanden `PENDING` mellem eleven og den nye underviser. Eleven ser anmodningen under "Adgang til din historik" på elevsiden og kan godkende (`POST /access-grants/:id/approve`) eller – når som helst senere – tilbagekalde (`POST /access-grants/:id/revoke`) adgangen. Alle beslutninger auditlogges som `AuditEvent` (`history_access.granted` og `history_access.revoked`).

En underviser med en godkendt adgang kan læse elevens tidligere lektier og øvesessioner (`GET /assignments` og `GET /practice-sessions` udvides med de godkendte elevers historik), men kan ikke skrive noget: oprettelse og redigering kræver stadig en aktiv undervisningsrelation. Eleven ser altid sin egen historik uanset tilbagekaldelser. Datamodellen ligger i `AccessGrant`-tabellen med unik kombination af elev og underviser (ADR 0007).

## Projektstatus
Repositoryet indeholder en fungerende API-, worker- og webprototype med lærer-, elev-, organisationsadministrator- og PIL-adminportaler. API'et persisterer i PostgreSQL via Prisma med migrationer og seed, har dev-login med JWT, CORS og rollebaseret autorisation via globale roller, organisationsmedlemskaber og undervisningsrelationer, og serverer niveaukatalog (`GET /levels`), relationer (`POST /relationships` med invitation, accept og afslutning – højst én aktiv underviser pr. elev, håndhævet i databasen ift. ADR 0007), lektier (`/assignments` med redigering og sletning for oprettende lærer og kobling af lektier til læringsmål på elevens nuværende eller målniveau, noter med redigering/sletning og feedback-kladder der kan udgives), øvesessioner (`/practice-sessions`), progression (`/students/:studentId/progression` og lærerendepunkterne fra ADR 0006), noter (`/notes`), lydaktiver og analysejobs (`/audio-assets`, `/analysis-jobs`), feedback (`/assignments/:id/feedback`), profil (`GET /me`), sletning af egen konto (`DELETE /me`, se afsnittet om sletning og retention) og stykker (`GET /pieces` med ejerskab og `POST /pieces` for aktive lærere). Webklienten logger ind, henter niveaukatalog og lektier og opretter lektier i databasen. Bridge-kontrakten tillader observationer og AI-fortolkninger via `/bridge/*`, men den aktuelle runtime afstår fra ikke-validerede musikalske observationer. Lærer/elev kan vurdere godkendte forslag, mens hver beslutning registreres som empirisk hændelse. Nodeimport og analysebridge findes, men valideret Muse-lydanalyse og empirisk læring i praksis er endnu ikke implementeret; lydlagringen kører som lokal udviklingsadapter eller S3-kompatibelt objektlager (se Miljøvariabler). Tekniske, juridiske, licensmæssige og pædagogiske forhold skal valideres før pilot og produktionsbrug.

## Licens
PIL udgives under **GNU Affero General Public License v3.0 (AGPL-3.0)** – se [LICENSE](LICENSE). Valget betyder, at koden er åben, og at ændringer i en hostet udgave skal deles tilbage til fællesskabet. Copyright © 2026 WM-group development – Eira. Underdatabehandlere og leveret tjeneste (herunder Muse-analyse og Mistral) skal vurdere deres egen licenskompatibilitet inden produktion.
