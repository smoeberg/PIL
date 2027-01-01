# P0-06 – API tenant-isolation og adgangskontrol: kodegennemgang

**Dato:** 27. december 2026  
**Gennemgået ref:** `main`  
**Commit:** `0f41d26ee39da2eadb11f61f4962dc9ecb481623` (merge af #330)  
**Status:** Delvis kodegennemgang gennemført. P0-06 er **ikke lukket**.

**P0.3-opdatering (31. december 2026):** Der er tilføjet deterministiske PostgreSQL-racer for samtidig medlemskabsrevocation under organisations-PATCH, invitations-oprettelse og -tilbagekaldelse samt medlemsrolleændring og -fraknytning. Derudover testes fuld `DELETE /me` parallelt med organisations-PATCH, invitations-oprettelse, medlemsrolleændring og -fraknytning. PR #435 tilføjer også en deterministisk PostgreSQL-race for assignment-redigering under fuld kontosletning. Testene verificerer, at de samtidige writes afvises, og at målressourcerne ikke ændres. En deterministisk audio-download-race reproducerede desuden, at en slettet lærer kunne hente en privat fil efter kontosletning; route’en kontrollerer nu bruger, asset og relation igen efter storage-read og før audit/respons. En audio-delings-race reproducerede desuden, at en delingsændring kunne gennemføres efter relationafslutning; `PATCH /audio-assets/:id` genkontrollerer nu bruger, asset og relation under transaktionslås. En scorelag-race verificerer desuden, at en pending lærerlag-revision afvises efter fuld `DELETE /me`-kontosletning. Message- og lesson-racer verificerer desuden, at pending message- og lesson-oprettelse afvises efter fuld kontosletning. Feedback- og AI-beslutnings-racer verificerer desuden, at pending feedback- og AI-writes afvises efter fuld kontosletning uden nye records eller audit-hændelser. P0-06 forbliver åben på grund af de resterende tværgående scenarier, produktions-IAM/bucket-validering og den uafhængige eksterne sikkerhedsreview.

## Formål og afgrænsning

Denne gennemgang undersøger de vigtigste API-grænser mellem organisationer, undervisningsrelationer, brugere, opgaver, lydfiler, analysejobs, feedback og scorelag. Den er baseret på statisk læsning af API-routes og eksisterende tests.

Dette er ikke en penetrationstest, en uafhængig ekstern sikkerhedsrevision eller en fuld runtime-test mod PostgreSQL og en produktionskonfigureret S3-tjeneste. Ingen konklusion her må bruges som produktionsgodkendelse.

## Kontroller fundet i koden

| Område | Observeret kontrol | Kodegrundlag |
|---|---|---|
| Organisationsadministrator | Adgang udledes af aktive `ORGANIZATION_ADMIN`-medlemskaber. Hver organisationshandling kontrollerer, at den ønskede organisation er blandt administratorens medlemskaber. | `organization-admin-routes.ts` |
| Organisationsdata | Oversigter, medlemslister, invitationer og audit-forespørgsler filtreres på den autoriserede organisations ID. Medlemsrolleændringer genkontrollerer administratorens aktive medlemskab i transaktionen. | `organization-admin-routes.ts` |
| Invitationer | Organisationsinvitationer er organisationsafgrænsede; token hashes lagres, og accept er engangsbaseret. Tests kontrollerer afvisning af invitation/læsning i en anden organisation. | `organization-invitation-routes.ts`, `organization-invitation-routes.test.ts` |
| Opgaver | Oprettelse kræver den tilknyttede aktive lærerrelation. Læsning kontrollerer lærer/elev eller et eksplicit historikgrant. Redigering kræver opretter og aktiv relation. | `assignment-routes.ts` |
| Lydaktiver | Oprettelse knyttes til relationens lærer/elev og aktiv status. Kun uploader kan uploade, ændre deling eller slette. Deling kræver aktiv relation og korrekt ejerrolle. | `audio-routes.ts` |
| Lydfiler | Filadgang går gennem autentificeret API. Adgang kontrolleres før storage-read; svar er `private, no-store`. Storage key udelades fra almindelige API-responser. | `audio-routes.ts`, `source-storage.ts`, `s3-storage.ts` |
| Analysejobs | Elevprojektionen begrænses til elevens egne optagelser og accepterede/justerede fortolkninger. Læreroversigten filtreres til aktive relationer og delte optagelser. Detaljeadgang kræver aktiv lærer og delingsscope. | `audio-routes.ts` |
| AI-beslutninger | Beslutning kræver aktiv tilknyttet lærer. Elevens uploader-adgang alene giver ikke ret til at træffe lærerbeslutning. Beslutninger bruger compare-and-set/versionering. | `audio-routes.ts` |
| Scorelag | Lærer- og elevlag kan kun redigeres af den respektive ejer. Lærerforslag kræver aktiv lærer; eleven alene kan beslutte forslag. Lærerhistorik kan følge eksplicit grant. | `score-layer-routes.ts` |

## Eksisterende testbeviser

Følgende tests blev fundet i den gennemgåede revision:

- `apps/api/src/app.test.ts`: afvisning af outsider på opgave-/lyd-/analyseadgang, private kontra delte lydfiler, elevens historik efter afsluttet relation, lærerjournal, notes, analysefeedback og organisationsaudit.
- `apps/api/src/organization-invitation-routes.test.ts`: administrator kan ikke invitere eller læse i anden organisation; global brugerkonto-rolle ændres ikke ved accept af organisationsrolle.
- `apps/api/src/score-layer-contract.test.ts`: score-layer kontrakt og valideringsregler.
- `apps/api/src/s3-storage.test.ts`: S3-signering, objektlagring, eksport/import og kontrol af objektnøgler.
- `apps/api/src/organization-admin-race.postgres.integration.test.ts`: deterministic PostgreSQL-racer for organisations-PATCH, invitations-oprettelse og -tilbagekaldelse, medlemsrolleændring og -fraknytning ved samtidig medlemskabsrevocation samt fuld `DELETE /me`-kontosletning under alle fire mutationstyper; kontrollerer afvist write og fravær af audit-hændelse.
- `apps/api/src/audio-access-race.postgres.integration.test.ts`: reproducerer og verificerer afvisning af audio-download, når lærerkontoen slettes mens filen hentes fra storage.
- `apps/api/src/audio-sharing-race.postgres.integration.test.ts`: reproducerer og verificerer afvisning af en delingsændring, når relationen afsluttes samtidig; asset og audit forbliver uændrede.
- `apps/api/src/message-lesson-account-race.postgres.integration.test.ts`: verificerer at pending message- og lesson-oprettelse afvises efter samtidig fuld `DELETE /me`-kontosletning, uden nye records eller audit-hændelser.
- `apps/api/src/feedback-ai-account-race.postgres.integration.test.ts`: verificerer at pending feedback-oprettelse og AI-beslutning afvises efter samtidig fuld kontosletning, med uændret interpretation og fravær af empirical events/audit.
- `apps/api/src/score-layer-account-race.postgres.integration.test.ts`: verificerer at en pending teacher score-layer-revision afvises efter samtidig fuld `DELETE /me`-kontosletning, og at revisionstallet forbliver uændret.
- `apps/api/src/tenant-isolation.postgres.integration.test.ts` / PR #435: fuld `DELETE /me` samtidig med assignment-redigering efter indledende læsning af den aktive relation; kontrollerer 409, uændret assignment, afsluttet relation, slettet lærer og fravær af `assignment.updated` audit-hændelse.
- `scripts/test-compose-muse-e2e.sh` / PR #326: API-oprettet opgave, elevoptagelse og analysejob gennem Compose-worker; teacher/student/outsider-grænser i Golden Path. Testen bruger deterministiske runtime-fixtures og abstention og beviser ikke musikalsk kvalitet.

Testene giver relevant regressionsevidens, men flere route-tests bruger fake Prisma. De beviser derfor ikke alene PostgreSQL-querysemantik, isolation mellem samtidige requests eller produktionsmiljøets IAM-/bucket-politik.

## Forhold der kræver eksplicit afklaring eller yderligere test

### 1. Uafhængig BOLA/IDOR-test på tværs af hele API'et

Der findes nu en systematisk to-tenant matrix i [P0-06 IDOR/BOLA-testmatrix](p0-6-idor-bola-matrix.md), inklusive samme bruger med medlemskaber i flere organisationer. Den verificerer de dækkede scenarier med direkte API-kald og PostgreSQL-assertioner. Matrixen er ikke en komplet dækning af alle fremtidige routes eller produktionsmiljøet.

Følgende scenarier skal fortsat dækkes eller valideres:
- Nye og ændrede følsomme endpoints tilføjes til matrixen med ID'er fra en anden bruger, relation og organisation i path, query og request body.
- Den faktiske private bucket og objekt-IAM valideres separat.

### 2. Relationer, grants og tilbagekaldelse

Bekræft på PostgreSQL, at afslutning af relation, tilbagekaldelse af historikgrant, deaktivering af medlemskab og deaktivering/sletning af bruger straks ændrer adgang som tilsigtet. Test eksisterende sessioner og allerede kendte resource-ID'er.

Koden tillader bevidst elevens egen historik efter afsluttet relation og eksplicit lærerhistorik via grant. Den konkrete politik for elevens fortsatte adgang til egen lydfil efter afslutning skal være konsistent med retention- og slettepolitikken.

### 3. Lydlager og objektadgang

API'et proxy'er lydfiler og udsteder ikke en offentlig fil-URL i de gennemgåede routes. Dette er positivt, men den faktiske bucket-policy er ikke verificeret her.

Før accept skal det bevises, at:
- bucket er privat og ikke tillader anonym GET/LIST;
- API/worker/retention-credentials har mindst mulige rettigheder;
- storage keys ikke kan bruges som direkte offentlige URLs;
- læsning af et kendt key/asset-ID stadig kræver API-autorisering;
- logs, fejl og audit ikke eksponerer credentials, storage keys eller lydindhold.

### 4. Database og samtidighed

De følsomme adgangstests kører mod rigtig PostgreSQL. `tenant-isolation.postgres.integration.test.ts` dækker desuden parallelle requests omkring grant-revocation, relation statusændring, AI-beslutning, score-layer revision, beskeder, lektioner, feedback og assignment-mutations. De nye organizations-racer viser, at organisations-PATCH, invitations-skrivning samt medlemsrolleændring og -fraknytning genkontrollerer administrator-medlemskabet inde i serializable-transaktionen og afviser skrivningen ved samtidig revocation eller fuld `DELETE /me`-kontosletning på alle fire mutationstyper.

Audio-file-download kontrollerer nu brugerstatus, asset og relation igen efter storage-read, så en samtidig kontosletning eller relationsafslutning ikke kan udnytte en forældet autorisationsbeslutning. PR #435 dokumenterer tilsvarende, at assignment-redigering genkontrollerer relationen under transaktionslås og afvises uden assignment-ændring eller audit-hændelse, hvis lærerkontoen slettes samtidig. Audio-deling genkontrollerer nu brugerstatus, asset og relation under transaktionslås, så en samtidig relationsafslutning ikke kan udnytte en forældet autorisationsbeslutning. Message- og lesson-oprettelse bruger ligeledes relationship-lock og genkontrol og er verificeret med pending writes under fuld kontosletning. Feedback- og AI-beslutnings-writes er verificeret med samme kontosletningsrace og efterlader ingen nye records eller audit-hændelser. Scorelag-revision bruger relationship-lock og genkontrol og er verificeret med en pending revision under fuld kontosletning.

Der mangler stadig systematisk dækning af medlemskabsdeaktivering og brugersletning på samtlige følsomme routes, validering af det valgte private objektlager og dets IAM-/bucket-politik, samt den uafhængige eksterne sikkerhedsreview. Autorisation må ikke alene baseres på en tidligere læst relation, hvis adgang kan tilbagekaldes samtidig.

### 5. Uafhængig sikkerhedsvurdering

Der er ikke fundet dokumentation for en uafhængig penetrationstest eller ekstern sikkerhedsrapport. Denne kodegennemgang kan ikke erstatte den. P0-06 kræver en anden reviewer/sikkerhedsansvarlig, som gennemfører og dokumenterer testene.

## Statusopdatering 1. januar 2027

- PR #473 udvidede PostgreSQL-matrixen med læse- og skriveafvisning på flere platform-admin-overflader for organisationsadministratorer.
- PR #475 tilføjede en PostgreSQL-race, hvor uploadens PUT afsluttes efter kontosletning. API'et afviser finaliseringen, genåbner et PENDING-slettejob for den reserverede storage key og retention-workeren fjerner objektet. Workerens claim-token forhindrer en gammel sletteworker i at overskrive en nyere genåbnet jobtilstand.
- PR #474 gør retention-health usund, når slettejobs fejler og sættes til retry.

Disse ændringer udvider den tekniske regressionsevidens. De lukker ikke den uafhængige eksterne sikkerhedsreview eller validering af den konkrete produktionsbucket og dens IAM-politik. P0-06 forbliver åben.

## Konklusion

**Ingen konkret kritisk sårbarhed er bekræftet af denne afgrænsede statiske gennemgang. Det er ikke det samme som at have bevist, at systemet er sikkert.**

Koden indeholder meningsfulde adgangskontroller for organisationsmedlemskaber, lærer/elevrelationer, private lydfiler, analysejobs, lærerbeslutninger og scorelag. Der findes regressionstests for flere af disse grænser.

P0-06 forbliver **åben** indtil:
1. de resterende tværgående IDOR/BOLA-scenarier er dækket;
2. kritiske scenarier er kørt mod PostgreSQL og det valgte private objektlager;
3. rolle-, relation-, grant- og sletteforløb er afprøvet med direkte API-kald;
4. en uafhængig sikkerhedsreviewer har gennemgået resultaterne og godkendt afhjælpninger.

Der må ikke bruges rigtige elev-/børneoptagelser på baggrund af denne gennemgang alene.
