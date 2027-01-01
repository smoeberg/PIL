# PIL – opdateret produktionsaudit og P0-rapport

**Auditdato:** 2026-12-28  
**Reference:** `main` @ `d2d8cd63032eb200f38e00a89b8adbc9af1c038f` (merge af PR #358)  
**Sammenligningsgrundlag:** oprindelig audit af `16b34b6`  
**Scope:** målrettet genverifikation af de 14 oprindelige fund samt P0-arbejdsplan. Dette er en kodebaseret reviewrapport, ikke en juridisk vurdering, penetrationstest eller produktionsgodkendelse.

## Aktuel statusopdatering – 2027-01-01

**Reference:** `main` @ `e5b55912d59670b18d074521eb15a930c670013a` (merge af PR #451).
**Formål:** Give en aktuel læsevejledning uden at skrive den historiske audit om. Afsnittene nedenfor er historiske og beskriver tidligere kode.

### Verificeret på den aktuelle reference
- PR #447 er merged og indeholder race-hardening omkring kontosletning og relation-revocation; se `docs/security/p0-6-tenant-isolation-review.md`.
- PR #448 tilføjede regressionstests for timeout-håndtering i Muse HTTP, Transkun og PM2S.
- PR #450 implementerede idempotent håndtering af Muse-observationer ved replay.
- PR #451 propagere workerens shutdown-signal gennem bridge-, Muse-/Transkun-/PM2S- og Mistral-kald. Aktive kald afbrydes ved shutdown; jobbet efterlades til eksisterende stale-lease recovery i stedet for at blive markeret fejlet eller retryet under nedlukning.
- Den eksisterende retry/backoff-politik er leveret i tidligere worker-arbejde, herunder PR #389. #451 ændrer Mistrals interne retry, så HTTP-, netværks-, timeout- og cancellation-fejl overlades til workerens retry-policy.
- Efter merge af #451 er Ubuntu 22.04/24.04-installationskontrakter, backup/restore, browser-reflection-sharing og Compose API-to-Muse Golden Path bestået i workflow-kørsel [53130489434](https://github.com/smoeberg/PIL/actions/runs/53130489434). Hovedjobbet `checks` var fortsat i gang ved denne statusopdatering; dette er derfor ikke en erklæring om fuldt grøn CI.

### Åbne gates
- Reel Muse-validering med lovligt indsamlede data, uafhængig reference-MIDI og musikfaglig go/no-go. Indtil den er gennemført, skal automatisk musikalsk feedback fortsat afstå ved utilstrækkelig evidens.
- Dataansvarliges godkendelse af retention, sletning og øvrig GDPR-dokumentation.
- Uafhængig ekstern sikkerhedsreview samt produktions-IAM og privat bucket-validering.
- Reel produktionsinstall, backup og off-site restore med installationens egne data.

P0.4 timeout-/shutdown-cancellation-arbejdet og P0.5 idempotente Muse-observationer er implementeret på denne reference. Det er ikke i sig selv dokumentation for musikalsk kvalitet eller samlet produktionsgodkendelse.

---

> **Historisk baseline:** Afsnittene nedenfor beskriver tilstanden ved `d2d8cd6` og er ikke aktuel status. De bevares som historik og skal læses sammen med opdateringen ovenfor.

## Konklusion

Flere væsentlige fund fra den oprindelige audit er stadig åbne. #357 har forbedret workerens lease fencing og heartbeat, og #358 har tilføjet et API-til-worker Compose Golden Path. Ingen af delene løser i sig selv almindelige job-retries, idempotens, GDPR-sletning eller musikalsk kvalitet.

**P0 før pilot med rigtige elevdata:**
1. Dataminimering og fuldstændig kontosletning.
2. Refleksionsdeling bundet til lektionens konkrete undervisningsrelation.
3. Fejltolerant sletning af lyd mellem database og objektlager.
4. Retry/timeout-politik for analysejobs.
5. Idempotente Muse-observationer og fortolkningsgrundlag.
6. Reelt valideret Muse-kvalitet på repræsentative optagelser (se separat evidenskrav nedenfor).

P0-punkterne skal leveres i separate, små PR'er. Dokumentations-PR'en må ikke bruges som erstatning for kode- og integrationstest.

## Status for oprindelige fund

Status betyder:
- **ÅBEN:** problemet kan stadig ses i aktuel kode eller mangler nødvendig dokumentation/test.
- **DELVIST LØST:** der er kommet en afgrænset forbedring, men den oprindelige risiko består.
- **LØST:** både implementering og relevant test dokumenterer, at problemet er lukket. Ingen af de oprindelige fund opfylder dette kriterium endnu.

| # | Fund | Status ved historisk reference | Genverifikation |
|---|---|---|---|
| 1 | Kontosletning ufuldstændig | **ÅBEN** | `me-routes.ts` afslutter relationer og anonymiserer brugeren. Elevlag, egne lydaktiver, empiriske hændelser, StudentNote, login-token og access grants håndteres. Men PracticeSession, Feedback, TeacherNote og TeacherLessonRecord slettes ikke eksplicit; relationer afsluttes frem for at blive slettet. Feedback kan derfor fortsat være knyttet til anonymiseret bruger-id. Der er ikke fundet en fuld datalivscyklus-/sletteoversigt. |
| 2 | Refleksion deles med forkert lærer | **ÅBEN** | `session-routes.ts` gemmer et konkret `reflectionSharedWithRelationshipId`, men PATCH finder fortsat `findFirst({ studentId, status: ACTIVE })`. Ved flere aktive relationer kan deling stadig målrettes en anden lærer end lektionens lærer. |
| 3 | Forældreløse lydfiler | **ÅBEN** | `me-routes.ts` sletter DB-rækker i transaktion før objektlager-filer fjernes. Fejl i `audioStorage.remove` kan efterlade filer uden DB-reference. `DELETE /audio-assets/:id` fjerner fil først og DB-række bagefter; fejl i DB-operationen kan efterlade en fil uden konsistent status. Ingen verificeret durable cleanup/outbox/reconciliation-job. |
| 4 | Analysefejl genforsøges ikke | **ÅBEN** | `worker.ts` kalder `failJob` i catch-blokken ved almindelige fejl. #357 heartbeat/lease fencing beskytter mod stale workers, men giver ikke retry af FAILED-job ved fx 429/5xx. |
| 5 | Observationer duplikeres ved genkørsel | **ÅBEN** | `muse-bridge.ts` bruger fortsat `analysisObservation.createMany` og returnerer alle observationer for jobbet. Lease fencing beskytter ejerskab, men gør ikke POST idempotent ved timeout/replay eller genkørsel. |
| 6 | Optagelser private som standard | **DELVIST LØST** | Schema default er stadig `PRIVATE`, men elevsiden viser et eksplicit delingsvalg. Det er en legitim privacy-first beslutning, ikke nødvendigvis en fejl. Pilotens UX skal forklare konsekvensen og teste, at eleven forstår valget. |
| 7 | Upload valideres ikke som lyd | **ÅBEN** | Upload-endpointet kontrollerer uploader, aktiv relation, tom body og eksisterende fil. Det validerer ikke WAV/MP3-container eller at indhold matcher deklareret format/varighed. Parser-/body-limit og 413-UX skal også verificeres med integrationstest. |
| 8 | Ingen timeouts i workerens eksterne kald | **ÅBEN** | `bridge-client.ts` og `mistral.ts` kalder `fetch` uden AbortSignal/timeout. Et hængende kald kan holde et job og worker-slot åbent, selv om heartbeat fortsætter. |
| 9 | Mistral-model ikke fastlåst | **ÅBEN** | `mistral.ts` bruger fortsat default `mistral-small-latest`. Worker gemmer `mistral:${adapter.model}`, men aliaset er ikke en uforanderlig modelrevision. |
| 10 | Øvesessioner ikke egnet til måling af øvetid | **ÅBEN** | `POST /practice-sessions` opretter uden at håndhæve én åben session pr. elev/lektion. PATCH accepterer klientens `endedAt` uden server-side tidsgrænser eller varighedsberegning. |
| 11 | Manglende paginering | **ÅBEN** | `/practice-sessions` og `/audio-assets` bruger fortsat ubegrænset `findMany`; teacher analysis job-list skal ligeledes kontrolleres. |
| 12 | Magic-link svagheder | **DELVIST LØST** | Ukendt/kendt e-mail får samme 202-respons, og endpointet har IP-rate-limit. Men kendt konto udfører DB- og mailarbejde synkront; tidligere ubrugte tokens slettes ved ny anmodning (mulig token-invalidation DoS); rate-limit er ikke pr. konto; logout rydder cookie, men tilbagekalder ikke allerede udstedt JWT. |
| 13 | Skrøbelig elevside | **DELVIST LØST** | Der er fortsat mange lokale states og sideeffekter. Aktuel kode opretter blob-URL og intervaltimer; der skal verificeres cleanup ved unmount/fejl og recovery efter reload. Fejlfeedback skal være synlig og optagelsen må ikke forsvinde lydløst. GUI er parallel arbejdsstrøm og skal ikke ændres i backend-PR'er. |
| 14 | Tekniske beskeder til børn | **ÅBEN** | Aktuel elevside indeholder stadig bl.a. “Optagelsen er uploadet og gemt i databasen” og “Pils analysemotor”. Dette er et UX-/GUI-fund, ikke en backend-P0. |

### Lav/vedligeholdelse

- Download læser stadig hele lydfilen i RAM og opretter audit-event pr. download. Acceptabelt kun med kendte pilotgrænser og dokumenteret max-størrelse.
- Progress kan ændres efter afsluttet session; skal låses når sessionens livscyklus er defineret.
- Fake Prisma-tests kan skjule DB-specifik adfærd. Kritiske CAS-, constraint-, cascade- og transaktionsscenarier skal testes mod PostgreSQL.
- Reference-lyd uden assignment kan fortsat oprettes af lærer med mindst én aktiv relation; produkt-/rettighedspolitik skal afklares.
- CSP er slået fra i API Helmet-konfigurationen. Web-appens CSP og deployment headers skal verificeres særskilt.

## P0-rapport: filer, reproduktion og acceptkriterier

### P0.1 – Kontosletning og datalivscyklus

**Berørte filer**
- `apps/api/src/routes/me-routes.ts`
- `packages/database/prisma/schema.prisma`
- relevante migrationsfiler under `packages/database/prisma/migrations/`
- `apps/api/src/app.test.ts`
- GDPR-/privacy-dokumentation under `docs/gdpr/`

**Reproduktionstest**
1. Opret elev, lærerrelation, assignment, PracticeSession med reflection, StepProgress, Feedback, TeacherNote og TeacherLessonRecord.
2. Opret uploadet AudioAsset med analysis job og observationer.
3. Kald `DELETE /me` som eleven.
4. Undersøg alle tabeller og objektlageret efter afsluttet sletteworkflow.
5. Gentag med en kontrolleret fejl i objektlagerets delete-operation.

**Acceptkriterier**
- Der findes en dokumenteret datakortlægning med behandlingsformål, retention og slette-/anonymiseringsregel for hver persondatamodel.
- Elevens refleksioner, feedback og andre personhenførbare elevdata fjernes eller anonymiseres efter en godkendt retentionregel.
- Lærernoter/journal håndteres eksplicit; de må ikke slettes ukritisk, hvis der er et dokumenteret selvstændigt behandlingsgrundlag.
- Sletteanmodningen bliver ikke rapporteret som fuldført, før alle nødvendige slettehandlinger er gennemført eller registreret til retry.
- Gentagne slettekørsler er idempotente.
- PostgreSQL-integrationstest verificerer både data og relationer; storage-failure test dokumenterer genopretning.

### P0.2 – Refleksion deles kun med lektionens lærer

**Berørte filer**
- `apps/api/src/routes/session-routes.ts`
- `apps/api/src/app.test.ts`
- evt. `packages/database/prisma/schema.prisma` hvis relationen mangler

**Reproduktionstest**
1. Opret én elev med to aktive TeachingRelationship-rækker til to forskellige lærere.
2. Opret to assignments, ét pr. relation, og en PracticeSession på assignment A.
3. Eleven gemmer refleksion og sætter `reflectionShared: true`.
4. Lærer A og B kalder `GET /practice-sessions`.

**Acceptkriterier**
- Delingsmålet udledes af `existing.assignment.relationshipId`, ikke af `findFirst` på elevens aktive relationer.
- Kun den lærer, der ejer sessionens assignment-relation, kan se refleksionen.
- Den anden lærer må ikke se refleksionen, heller ikke ved ændret rækkefølge på DB-resultater.
- Hvis relationen er afsluttet eller ikke længere gyldig, afvises deling eller tilbagekaldes efter en eksplicit politik.
- PostgreSQL-test dækker to samtidige relationer og historiske relationer.

### P0.3 – Konsistent lydsletning

**Berørte filer**
- `apps/api/src/routes/me-routes.ts`
- `apps/api/src/routes/audio-routes.ts`
- storage interface/implementering under `apps/api/src/`
- retention worker og tests

**Reproduktionstest**
1. Opret AudioAsset med fil i storage.
2. Injicér storage-delete-fejl under kontosletning og under `DELETE /audio-assets/:id`.
3. Kør oprydnings-/reconciliation-job igen.
4. Verificér at der hverken er en DB-række med manglende fil eller en fil uden gyldig DB-reference efter recovery.

**Acceptkriterier**
- DB- og objektlager-sletning koordineres via durable state/outbox eller tilsvarende retrybart workflow.
- Fejl kan genforsøges uden at miste storageKey eller slettebehov.
- Oprydningsjob kan identificere orphaned objects og manglende objekter.
- Sletteoperation er idempotent og audit-event beskriver korrekt status.
- Test dækker fejl før og efter hver side af DB/storage-grænsen.

### P0.4 – Retry og timeout for analysejobs

**Berørte filer**
- `apps/worker/src/worker.ts`
- `apps/worker/src/bridge-client.ts`
- `apps/worker/src/mistral.ts`
- `apps/api/src/muse-bridge.ts`
- `packages/database/prisma/schema.prisma` og migrations ved behov
- `apps/worker/src/worker.test.ts`

**Reproduktionstest**
1. Mistral fetch mock svarer 429 én gang og derefter 200.
2. Mistral/bridge fetch mock hænger længere end konfigureret timeout.
3. Muse returnerer permanent valideringsfejl.
4. Worker genstartes efter lease expiry.

**Acceptkriterier**
- Midlertidige fejl (429, 5xx, netværksfejl og timeout) får begrænset retry med backoff/jitter og max attempts.
- Permanente input-/valideringsfejl retryes ikke.
- Retry-state og nextAttemptAt er durable og synlig i operationsdata.
- AbortSignal/timeout frigiver worker-slot og stopper videre writes efter tabt lease.
- Ingen dobbelte observationer eller fortolkninger ved retry.
- Test verificerer max attempts, backoff, timeout, lease fencing og terminal status.

### P0.5 – Idempotente Muse-observationer

**Berørte filer**
- `apps/api/src/muse-bridge.ts`
- `apps/worker/src/bridge-client.ts`
- `apps/worker/src/worker.ts`
- `packages/database/prisma/schema.prisma` og migration
- `apps/api/src/app.test.ts`, `apps/worker/src/worker.test.ts`

**Reproduktionstest**
1. Send samme observation-request to gange med samme job og lease.
2. Simulér timeout efter DB-commit, før worker modtager HTTP-svar.
3. Genkør job med samme input.
4. Kontrollér observationer og AIInterpretation-reference.

**Acceptkriterier**
- Hver observation har en stabil idempotensidentitet (fx job + engine-run + observation key).
- Replay returnerer samme logiske resultater og opretter ikke dubletter.
- Fortolkningen refererer kun til observationer fra den aktuelle run/version.
- Gammel evidens må ikke blandes med ny run uden eksplicit versioneret politik.
- PostgreSQL-test verificerer unique constraint og concurrent replay.

### P0.6 – Reel Muse-validering (selvstændigt evidensspor)

**Berørte områder**
- Muse benchmark runner/manifest/reference-MIDI pipeline
- Transkun V2 og PM2S runtime adapters
- `packages/music-analysis/`
- benchmark-dokumentation og datasætmetadata

**Reproduktion/evidens**
- Kør versioneret, licensmæssigt godkendt datasæt med rigtige klaveroptagelser og reference-MIDI.
- Stratificér efter tempo, polyfoni, dynamik, pedal, optagekvalitet og sværhedsgrad.
- Rapportér note precision/recall/F1, onset/offset-fejl, alignment, abstention, kalibrering og bootstrap-konfidensintervaller.
- Medtag fejltyper og blindet lærerbedømmelse af feedbackens anvendelighed.

**Acceptkriterier**
- Resultater er reproducerbare fra commit, runtime/modelversion, manifest og datasætversion.
- Tærskler fastsættes før evaluering og godkendes af musikfaglig reviewer.
- Ingen påstand om musikalsk nøjagtighed baseret på syntetiske fixtures alene.
- Usikre/komplekse passager afstår kontrolleret; falsk sikker feedback måles særskilt.

## P1/P2 – efter P0

- P1: uploadformat-/varighedsvalidering og forståelige 413-fejl.
- P1: én aktiv PracticeSession, serverstyret sluttid og beregnet varighed.
- P1: modelversion pinning og registrering af konkret modelrevision.
- P1: magic-link abuse- og sessionsrevocation-design.
- P1: paginering med cursor og stabile sorteringsnøgler.
- P2: elevside cleanup og fejltilstande (GUI-ejer).
- P2: børnevenlig tekst (GUI-ejer).
- P2: streaming/download, CSP og fake-Prisma-reduktion.

## Arbejdsregler for implementering

1. Ét problem pr. PR; ingen blanding af GDPR, sessiondeling, storage og worker-ændringer.
2. Hver PR skal have reproduktionstest, regressionstest og konkret acceptkriterium.
3. Kritiske DB-adfærdsændringer skal have PostgreSQL-integrationstest – fake Prisma alene er ikke tilstrækkeligt.
4. CI skal være helt grøn før merge. Ingen test fjernes eller svækkes for at opnå grøn status.
5. Søren merger; ingen merge udføres af implementeringsagenten.
6. GUI-filer holdes uden for backend-PR'er og forbliver parallel arbejdsstrøm.
7. Muse-fixtures dokumenterer integration og abstention – aldrig reel musikalsk kvalitet.

## Historiske kildepunkter (2026-12-28)

- `apps/api/src/routes/me-routes.ts`: kontosletning og anonymisering.
- `apps/api/src/routes/session-routes.ts`: deling via `findFirst` og `reflectionSharedWithRelationshipId`.
- `apps/api/src/routes/audio-routes.ts`: upload, delete og storage operationer.
- `apps/api/src/muse-bridge.ts`: observationer oprettes med `createMany`.
- `apps/worker/src/worker.ts`: catch -> `failJob`; lease heartbeat.
- `apps/worker/src/bridge-client.ts`, `apps/worker/src/mistral.ts`: fetch uden timeout.
- `packages/database/prisma/schema.prisma`: PRIVATE default, PracticeSession, Feedback, TeacherNote, TeacherLessonRecord.
- `apps/web/app/student/page.tsx`: privat delingsdefault og tekniske elevbeskeder.
- #357: lease fencing/heartbeat. #358: API-to-Muse Compose Golden Path med deterministiske fixtures og abstention.

