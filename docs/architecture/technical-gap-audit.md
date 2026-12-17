# Teknisk GAP-audit – PIL

**Auditdato:** 17. december 2026  
**Kodegennemgang:** `main` ved `007c6185fda07e112d7281e107e9642520ad1ecb`  
**PR-base:** `main` ved `c9fda3cd058dd6a67882af446ae1a27ce3cd725b` efter merge af PR #177 (dokumentationsændringer; ingen applikationskode ændret).  
**Afgrænsning:** Backend, analysepipeline, data/storage, drift, sikkerhed og compliance. GUI-filer og GUI-implementering er ikke ændret.

## Konklusion

PIL har et betydeligt teknisk fundament: Fastify API, PostgreSQL/Prisma, rolle- og relationsbaseret adgang, scorelag/revisioner, job-bridge, isolerede Transkun- og PM2S-runtimes, analyse-worker, retention- og mail-workers, Docker Compose samt CI for typecheck, tests, browseracceptance, images og backup/restore.

Det betyder dog **ikke**, at PIL er klar til pilot med rigtige elever. De væsentligste åbne områder er:

1. Musikalsk analyse producerer endnu ingen validerede musikalske observationer.
2. Docker-konfigurationen kobler ikke den implementerede S3-adapter på; retention-workeren bruger altid lokalt filsystem.
3. GDPR-/driftsforudsætninger for rigtige elevdata er ikke afsluttet.
4. Backup er verificerbar lokalt, men planlagt, krypteret og offsite backup samt retention for backups er ikke etableret.
5. Docker-CI bygger alle services, men starter kun PostgreSQL, API og web i sin runtime-smoketest; den beviser ikke den samlede worker-/analyse-/mailrejse.

CI og Docker app images var begge grønne på den auditerede `main`-commit. Det er et godt kode-/buildsignal, men ikke en fuld produktionsaccept.

## 1. Verificerede tekniske forhold

| Område | Status på main | Evidens |
|---|---|---|
| API og domæne | Implementeret | `apps/api/src/app.ts`, route-moduler |
| Database | PostgreSQL + Prisma med migrations | `packages/database/prisma/schema.prisma`, migrations |
| Login/session | Magic link og HttpOnly-cookie; JWT og aktiv-bruger-kontrol | `apps/api/src/app.ts`, auth-routes |
| Analysejob | Bridge, atomisk claim, lease/recovery, forsøg og audit-events | `apps/api/src/muse-bridge.ts`, `apps/worker/src/worker.ts` |
| Transkun | Isoleret runtime, pinned upstream commit, CRF-evidens og CPU smoke test | `apps/muse-runtime/`, `Dockerfile.muse-runtime` |
| PM2S | Isoleret ONNX-runtime med pinned modelartefakter og event-ID-mapping | `apps/pm2s-runtime/`, `Dockerfile.pm2s-runtime` |
| Scorealignment | Afgrænset monofonisk comparator med eksplicit abstention | `packages/music-analysis/`, `apps/api/src/score-performance-alignment.ts` |
| Mail | Separat invitation- og organisationsinvitation-outbox/worker | `apps/api/src/*invitation*worker.ts` |
| Retention | Lydpurge og valgfri elev-scorelag-purge | `apps/api/src/retention.ts`, `retention-worker.ts` |
| Docker | Compose med database, API, web, runtimes og workers | `docker-compose.yml` |
| CI | Lint, typecheck, tests, build, browseracceptance, Docker build/smoke og backup/restore-job | `.github/workflows/ci.yml`, `docker-app-images.yml` |

## 2. GAPs og prioritering

### T0 – Før rigtige elevdata / pilot

#### T0.1 – Musikalsk analyse er endnu ikke evidensbaseret aktiv

**VERIFIED:** Workerens produktions-entrypoint opretter Transkun/PM2S-pipelinen. Transkun-runtime returnerer `confidence: null` og markerer rå CRF-marginaler som ukalibrerede. `apps/worker/src/muse-pipeline.ts` sætter derfor performance-event confidence til `null`, kræver at alignment afstår og returnerer ingen observationer. Workeren kan afslutte jobbet uden forslag. Mistral kaldes kun efter observationer.

**Konsekvens:** Lydjob-/runtime-infrastrukturen er koblet sammen, men PIL kan endnu ikke levere automatisk musikalsk feedback. Dette er tilsigtet fail-closed-adfærd, ikke en fejl der skal omgås.

**Næste tekniske leverance:** Real-recording-evaluering med lovligt indsamlede/pseudonymiserede optagelser og ground-truth MIDI; adskilte train/validation/test-splits pr. performer; måling af note-/onset-/offset-fejl; kalibrering på træningsdata og evaluering på holdout; lærerreview. Først derefter en særskilt, godkendt ændring af abstention-politikken. Ingen syntetisk smoke test må tælle som musikalsk validering.

#### T0.2 – S3 er ikke koblet korrekt på Docker-driften

**VERIFIED:** API-koden har en S3-adapter (`apps/api/src/s3-storage.ts`) og vælger den, hvis S3-variabler er tilgængelige. Men `docker-compose.yml` sender ikke `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT` eller `S3_REGION` til API-containeren. Compose kan derfor ikke aktivere S3 via den beskrevne .env-konfiguration. Retention-workeren opretter desuden altid `createLocalSourceStorage` og får ikke S3-variabler. Ved en fremtidig S3-aktivering ville API og retention derfor ikke nødvendigvis arbejde på samme lager.

**Konsekvens:** Den dokumenterede S3-mulighed er ikke operationelt tilsluttet Compose. Det kan føre til forkert lagervalg og manglende sletning af udløbne objekter, hvis S3 aktiveres delvist.

**Næste tekniske leverance:** Fælles storage-factory/configuration for API og retention-worker; eksplicit Compose-env-wiring; fail-fast ved delvis/ugyldig S3-konfiguration; tests for put/get/delete og retention mod samme storage-adapter. Backup/restore skal samtidig have en særskilt strategi for eksterne objekter. Dette kan udføres uden GUI-ændringer.

#### T0.3 – GDPR-/pilotforudsætninger er åbne

**VERIFIED i egne GDPR-dokumenter:** Forældresamtykke/onboarding for børn under 13 er ikke besluttet/implementeret og er markeret som høj rest-risiko. Hosting, database, objektlager, backup og mailleverandør er ikke endeligt valgt/godkendt i underdatabehandlerlisten. DPA og DPIA er udkast, der kræver kommunens gennemgang og beslutning.

**Konsekvens:** Teknisk kode kan færdiggøres, men rigtige elevdata må ikke tages i brug, før dataansvarlig, retsgrundlag, information/samtykke, databehandleraftaler, underdatabehandlere, hosting og slette-/retentionkrav er afklaret.

**Næste leverance:** Hold en teknisk compliance-checkliste opdateret, men markér kommunale/juridiske beslutninger som eksterne afhængigheder – ikke som kodeopgaver, PIL selv kan afgøre.

### T1 – Før produktionsdrift

#### T1.1 – Backup er testbar, men ikke en komplet driftsordning

**VERIFIED:** `backup-compose.sh` laver database- og filvolume-arkiv i en lokal backupmappe og SHA-256-checksummer. `test-compose-restore.sh` gendanner i isolerede containere og kontrollerer database-tabeller og filantal. CI tester backup/restore-scriptet.

**GAP:** Der er ikke i repository etableret en planlagt backup-job/scheduler, offsite-kopi, kryptering af backupfiler, rotations-/slettepolitik eller restore-øvelse med applikationsniveau-kontrol. Lokal backup alene beskytter ikke mod tab af server/volume.

**Næste leverance:** Aftal RPO/RTO og retention; implementér/konfigurér krypteret offsite backup og rotation; gennemfør periodisk restore inkl. applikationskontrol. Afstem backup-retention med sletning af elevdata.

#### T1.2 – Compose runtime-smoke dækker ikke alle services

**VERIFIED:** Docker-workflowet bygger alle Compose-images, men starter i smoke-delen kun `postgres api web`. Det kontrollerer ikke, at worker, Transkun, PM2S, retention og begge mail-workers starter og kan kommunikere som samlet stack. De enkelte Python-images har egne syntetiske inference-smoke tests under build.

**Næste leverance:** En separat Compose integrationstest, der starter alle services, verificerer healthchecks, sender et syntetisk analysejob gennem worker → Transkun → PM2S → abstention, kontrollerer retention og afprøver mail-outbox med test-mailer. Den skal eksplicit forvente abstention – ikke musikalsk feedback.

#### T1.3 – Sikkerhed og driftsovervågning

**VERIFIED:** Der er rate limiting, Helmet, aktiv-bruger-kontrol, eksplicit trusted-proxy-konfiguration, private filnøgler, bridge/runtime API-nøgler og healthchecks.

**GAP:** Repository-dokumentationen fastlægger ikke en komplet produktionsmæssig log-/alarm-/incident-procedure, adgangsreview, nøgle-rotation eller dokumenteret TLS-/kryptering-under-hvile-konfiguration. Reverse proxy og HTTPS er installationsforudsætninger, men leverandør/topologi er ikke valgt.

**Næste leverance:** Konkret deployment-hardening-checkliste, nøgle-rotation, logredaktion (ingen tokens/persondata), alarmer på worker/queue/backup-fejl og verificeret TLS/storage-encryption på valgt hosting.

### T2 – Teknisk oprydning og dokumentationskonsistens

#### T2.1 – Arkitektur- og runtime-dokumentation er delvist forældet

**VERIFIED:** `docs/architecture/container-architecture.md` beskriver fortsat flere komponenter som forslag/ikke valgt, selv om runtime- og worker-kode findes. `docs/architecture/muse-integration.md` siger, at runtime ikke er implementeret/worker-entrypoint ikke har MuseEngine, mens `apps/worker/src/index.ts` nu opretter `createMusePipelineEngine`. PM2S-runtime README siger, at den ikke er koblet til workeren, mens workeren kalder PM2S. README beskriver desuden Compose som fire tjenester, mens den aktuelle Compose-fil har flere.

**Næste leverance:** Opdatér arkitektur-, README- og runtime-status ud fra faktisk kode. Dokumentér tydeligt forskellen mellem runtime-smoke, teknisk integration og musikalsk validering.

## 3. Foreslået teknisk rækkefølge

| Rækkefølge | Leverance | GUI-påvirkning | Afhængighed |
|---|---|---|---|
| 1 | Fælles S3/local storage-konfiguration + retention-konsistens | Ingen | Teknisk kodeopgave |
| 2 | Fuldt Compose integration-smoke for alle services | Ingen | Stabil servicekonfiguration |
| 3 | Backup/offsite/rotation/restore-kontrol | Ingen | Hosting- og RPO/RTO-valg |
| 4 | Runtime/arkitektur-dokumentation synkroniseres | Ingen | Kan ske efter kodeverifikation |
| 5 | Real-recording evalueringsforløb for Muse | Ingen | Lovligt datasæt og lærerreview |
| 6 | Produktions-hardening og compliance-afhængigheder | Ingen GUI | Hosting-/kommunale beslutninger |

## 4. Arbejdsregler for dette spor

- Alle branches oprettes fra seneste `main`.
- Én afgrænset leverance pr. PR; ingen ændringer i GUI-dækningsregisteret.
- Undersøg root cause og eksisterende tests før kodeændringer.
- Ingen ændring, der omgår Muse-afståreglen eller gør ukalibrerede modeloutputs til musikalsk evidens.
- CI skal være grøn på den præcise PR-head, før en leverance meldes klar.
- PR'er merges af produktejeren – ikke af agenten.

## 5. Hvad denne audit ikke beviser

Auditten er en statisk gennemgang af repository-kode, workflows og dokumentation på den angivne commit. Den er ikke en live deployment-test, penetrationstest, juridisk vurdering, test med rigtige elevoptagelser eller produktionsaccept. Alle fund skal fortsat valideres med målrettede tests, når de implementeres.
