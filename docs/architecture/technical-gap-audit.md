# PIL – teknisk produktionsrevision (P0.1)

**Auditdato:** 1. januar 2027  
**Auditeret ref:** `main`  
**Auditeret commit:** `5171f086c2758d4d56763405860843e5e1e90452` (merge af PR #475; indeholder også #474, #476 og #477)  
**Formål:** Et faktabaseret overblik over, hvad der findes i repository, hvad CI beviser, hvad der endnu ikke er valideret i realistisk drift, og hvilke blokeringer der skal lukkes før pilot/produktion.  
**Afgrænsning:** Teknisk arkitektur, backend, database, fil- og lydlagring, analysepipeline, AI-integration, sikkerhed, drift, installation, backup, test og dokumentation. GUI-implementering er ikke gennemgået eller ændret; GUI er et parallelt spor.

> **Samlet konklusion: PIL er et betydeligt implementeret og CI-verificeret teknisk fundament, men ikke produktionsgodkendt.** De væsentligste blokeringer er ikke længere blot manglende kode. De omfatter især manglende empirisk validering af Muse, uafsluttede juridiske/dataansvarlige beslutninger, manglende accept på en konkret produktionshost, og uafsluttet samlet brugerrejse-/sikkerhedsaccept.

## 1. Metode og evidensniveau

Revisionen er udført som statisk repository-gennemgang af den angivne `main`-commit. Den omfatter:

- Repository-træ: 494 filer, heraf 82 under `docs/`.
- 48 Prisma SQL-migrationer.
- Syv GitHub Actions-workflows.
- Docker Compose-konfigurationen og dens ni services.
- Relevante API-routes, PostgreSQL-racetests, storage-adaptere, Muse-runtimes samt arkitektur-, pilot-, GDPR-, deployment- og driftsdokumenter.
- Docker Compose-konfigurationen og dens ni services.
- Relevante arkitektur-, Muse-, pilot-, GDPR-, deployment- og driftsdokumenter.
- GitHub Actions-resultater for den auditerede commit.

Dette er **ikke** en lokal fuld testkørsel, penetrationstest, juridisk vurdering, live-serverinspektion eller test med rigtige elevoptagelser. Hvor sådanne beviser mangler, er status markeret som ikke valideret.

### Statusbetydning

| Status | Betydning |
|---|---|
| Implementeret | Kode eller konfiguration findes på den auditerede commit. |
| CI-testet | Automatiske tests/workflows har kørt for den konkrete kode eller en repræsentativ fixture. |
| Realistisk valideret | Afprøvet i et miljø og med data, der repræsenterer den tiltænkte drift. |
| Godkendt | Relevant teknisk, faglig, driftsmæssig eller juridisk ansvarlig har accepteret resultatet. |

En status på CI-testet må ikke opgraderes til realistisk valideret eller godkendt uden yderligere evidens.

## 2. Snapshot af main og CI

Auditeret commit er `5171f086c2758d4d56763405860843e5e1e90452`. PR #474, #476, #477 og #475 er bekræftet merged. Main-committen indeholder de fire merge commits i historikken.

GitHub Actions-resultater på denne commit ved revisionen:

| Workflow | Run | Resultat | Hvad det beviser |
|---|---:|---|---|
| CI | [53161153092](https://github.com/smoeberg/PIL/actions/runs/53161153092) | SUCCESS | Lint, typecheck, API/web/worker-tests, build, browseracceptance, backup/restore, Ubuntu-installationskontrakter og Compose API→Muse Golden Path bestod. |
| S3 storage integration | [53161153085](https://github.com/smoeberg/PIL/actions/runs/53161153085) | SUCCESS | Den automatiserede S3-integrationstest bestod. |
| Docker app images | [53161153327](https://github.com/smoeberg/PIL/actions/runs/53161153327) | IN PROGRESS ved auditens snapshot | Ubuntu 22.04 installer-/Compose/image-forløb var i gang; Ubuntu 24.04 var endnu queued. Dette workflow tælles ikke som bestået i denne audit. |

**Afgrænsning:** CI bruger syntetiske testdata, CI-secrets og midlertidige services. Grønne workflows beviser ikke, at en bestemt server, SMTP-konto, DNS/TLS-konfiguration, backupdestination, recovery-nøgle eller databehandleraftale er klar.

GitHub-integrationen kunne ikke læse branch protection for `main` (API returnerede 403). Branch protection og obligatoriske status checks er derfor **ikke verificeret i denne revision** og skal kontrolleres af repository-ejeren i GitHub-indstillingerne.

GitHub-listningen viste ingen åbne PR'er på snapshot-tidspunktet. GUI-arbejdet er fortsat et separat spor; denne audit ændrer ikke GUI og erklærer ikke GUI-sporet færdigt.

## 3. Arkitektur og implementeringsstatus

### 3.1 Applikationslag

| Område | Fund på main | Status / resterende arbejde |
|---|---|---|
| Web | Next.js 15/React 19, lærer-/elevområder, organisationsadmin og PIL-admin-områder findes. | Implementeret i betydelige dele. Komplet browser-, mobil-, tilgængeligheds- og UX-accept er et separat GUI-spor. |
| API | Fastify 5/TypeScript med modulopdelte routes for auth, brugere, relationer, organisationer, invitationer, opgaver, lyd, noter, scorelag, journal, kalender og admin. | Implementeret og dækket af API-tests. Ekstern sikkerheds-/autorisationsrevision mangler. |
| Database | PostgreSQL 17 + Prisma; 33 migrationer på snapshot. | Implementeret. Kræver dokumenteret upgrade-/rollback-prøve på en produktionslignende kopi og kontrol af migrationshistorik. |
| Analyse-worker | Jobclaim, leases, retries/recovery, Muse-orchestration, health endpoint og worker-tests. | Teknisk implementeret; musikalsk kvalitet er ikke valideret. |
| Mail-workers | Separate outbox-workers for lærer-/elevinvitationer og organisationsinvitationer, retries/leases og health. | Implementeret og CI-testet; rigtig SMTP-levering, bounce og inbox-placering er ikke accepteret. |
| Retention-worker | Oprydning af lyd, elev-scorelag og lærerjournal efter konfiguration. | Implementeret og CI-testet; retentionperioder og slettebeviser skal godkendes af dataansvarlig og afprøves i drift. |
| Administration | Admin-routes til brugere, organisationer, mail, audit og operationel status. | Implementeret i dele; rollegrænser og privilegerede handlinger kræver samlet sikkerhedsaccept. |

### 3.2 Identitet, roller og adgang

Implementeret på main omfatter blandt andet:

- Magic-link-login med hash af token, engangsindløsning og kort levetid.
- HttpOnly-session-cookie, Secure i produktion og SameSite-konfiguration.
- Rate limiting og sikkerhedsheaders.
- Aktiv-bruger-kontrol og logout/sessionhåndtering.
- Lærer-/elevrelationer, organisationsmedlemskaber og invitationer.
- Historikadgang via eksplicitte grants.
- Audit-events for udvalgte privilegerede og pædagogiske beslutninger.
- Adgangskontrol til private lyd-/nodefiler via API frem for offentlige fil-URL'er.

**Resterende accept:**

1. Uafhængig test af IDOR/BOLA, cross-tenant adgang og rolleeskalering på alle følsomme endpoints.
2. Verificér at global platformrolle og organisationsrolle er adskilt og ikke giver utilsigtet adgang på tværs af organisationer.
3. Test tilbagekaldelse af relationer/grants, slettede brugere, sessioner og allerede udstedte filadgange.
4. Test rate limits, brute-force, CSRF-/originforudsætninger, cookie-domæne og trusted-proxy-konfiguration i den endelige topologi.
5. Gennemfør ekstern penetrationstest eller tilsvarende uafhængig sikkerhedsgennemgang før rigtige elevdata.

Koden har relevante kontroller, men en testfil eller route-gennemgang er ikke i sig selv dokumentation for fuldstændig sikkerhed.

### 3.3 Database og domæne

Domænet omfatter bruger-/organisationsrelationer, repertoire/nodeversioner, opgaver/passager, øvesessioner, lydaktiver, analysejobs, feedback, scorelag/revisioner, journal, invitationer og audit.

De tre scorelag er et centralt integritetskrav:

- Immutable base score.
- Teacher correction layer.
- Student correction layer, som er effektiv/autoritative elevrettelse.

Lærerforslag skal kunne accepteres/afvises uden at overskrive grundnoderne. API-kontrakter og tests findes, men samlet brugeraccept og concurrency-/race-test af alle relevante revisioner bør være del af integrationstest.

**Resterende accept:** migrationsprøve fra tidligere understøttet schema, backup/restore af schema + data, samtidige revisioner/CAS, retention og sletning af relaterede data samt kontrol af dataintegritet efter restore.

### 3.4 Optagelse og fil-livscyklus

PR #308 er merged og indfører en eksplicit AudioAsset-livscyklus:

- DRAFT → UPLOADED.
- Eksisterende aktiver med en lagret fil backfilles til UPLOADED.
- Analyse kan ikke oprettes før uploadet fil er til stede.
- Flere samtidige aktive analysejobs for samme optagelse afvises.
- Færdige/fejlede jobs kan genkøres efter reglerne.
- Lydfilernes sletning og livscyklus er dokumenteret.

API-tests og storage-integration findes. S3 integration workflow bestod på auditeret commit.

PR #475 lukker en konkret race mellem lyd-upload og kontosletning: uploaden reserverer og gemmer storage key i databasen før PUT, reservation og kontosletning serialiseres på samme User-række, og en sen PUT efter kontosletning genåbner slettejobbet. Fejlede uploads køes til oprydning. Retention-workerens slettejob bruger unikke claim/fencing tokens, så en gammel worker ikke kan overskrive en nyere genåbnet jobtilstand. PostgreSQL-racetesten verificerer 409, PENDING-slettejob, fjernet AudioAsset og efterfølgende objektfjernelse.

**Resterende accept:** store/langvarige uploads, afbrudt upload, genoptagelse, dobbeltklik/retry, filtype-/størrelsesgrænser, checksum, autorisationsgrænser, retention og sletning skal afprøves på den konkrete valgte storage-tjeneste.

### 3.5 Objektlager og S3

Status er bedre end den tidligere audit fra 17. december:

- Der findes lokal storage-adapter og S3-kompatibel adapter.
- `storage-factory.ts` vælger fælles konfiguration og afviser delvis S3-konfiguration frem for stiltiende fallback.
- API og retention-worker bruger den fælles storage factory.
- Compose videresender S3-konfiguration til API og retention-worker.
- S3-adapteren har PUT/GET/DELETE, checksum samt funktioner til eksport/import af objekter til backup/recovery.
- S3 storage integration workflow bestod på auditeret commit.
- Cross-host restore-workflowet indeholder særskilt S3-probe og objektgendannelse i en separat testbucket.

**Konklusion:** Den tidligere påstand om, at Compose ikke videresendte S3-variabler, og at retention-worker altid brugte lokal storage, er forældet og gælder ikke den auditerede main.

**Resterende accept:** Den valgte produktionsbucket, credentials, region, endpoint, lifecycle/versioning, adgangspolitik, kryptering, backup af objekter og restore til en separat tom bucket skal verificeres med den faktiske leverandør. Ingen leverandør vælges af denne audit.

## 4. Muse, musikalsk analyse og AI

### 4.1 Muse-pipeline

På main findes:

- Isoleret Transkun V2 runtime med pinned upstream revision/checkpoint.
- Rå CRF-marginaler og event-/segmentproveniens.
- Isoleret PM2S ONNX runtime med pinned modelartefakter.
- Worker-orchestration mellem Transkun, PM2S og score-alignment.
- Event-ID-mapping og validering af runtime-kontrakter.
- Syntetiske inference-/serializer-smoketests.
- Evalueringsværktøj og manifestvalidering til real-recording benchmark.
- Compose E2E, der sender et syntetisk analysejob gennem stacken og forventer sikker abstention.

### 4.2 Kritisk begrænsning

Transkun leverer ikke kalibreret per-note confidence. Rå CRF-marginaler er diagnostiske evidensværdier, ikke sandsynligheder. Runtime returnerer `confidence: null`, og workerens pipeline afstår derfor fra at udsende musikalske observationer, når valideret evidens mangler.

Der er **ikke dokumenteret et gennemført benchmark på rigtige klaveroptagelser med uafhængigt kvalitetssikret reference-MIDI**. Ingen produktionsmæssig note-confidence eller præcision/recall er derfor bevist.

**Status: Teknisk integration CI-testet; musikalsk nøjagtighed ikke valideret; automatisk musikalsk feedback må fortsat være abstained/disabled.**

Næste nødvendige leverance er ikke at fjerne abstention. Det er at:

1. Etablere lovligt indsamlet og repræsentativt datasæt.
2. Have uafhængig ground truth for det faktisk spillede (ikke blot nodearket).
3. Opdele train/validation/test på performer-niveau.
4. Låse observationstyper, tolerancer og go/no-go-tærskler før test.
5. Måle note precision/recall/F1, onset/offset-fejl, evidensdækning, Brier/ECE og performer-cluster usikkerhedsintervaller.
6. Rapportere kritiske undergrupper og fejlklasser.
7. Gennemføre blindet lærerreview.
8. Træffe en særskilt dokumenteret GO/NO-GO-beslutning før nogen aktivering.

### 4.3 Mistral og feedback

Arkitekturen adskiller Muse's musikalske evidens fra Mistral's sproglige fortolkning. Rå lyd sendes ikke til Mistral; adapteren skal arbejde på strukturerede observationer og undervisningskontekst.

Lærerens godkendelse håndhæves i API'et og ikke kun i GUI. PR #316 er merged. Beslutningsendpointet kræver den aktive lærer, låser og genkontrollerer TeachingRelationship i transaktionen og bruger decisionVersion compare-and-set mod den version, læreren så. Elevprojektionen viser kun ACCEPTED og ADJUSTED; uafklarede, afviste og REQUEST_MORE_EVIDENCE-fortolkninger vises ikke. PostgreSQL-tests dækker konkurrerende beslutning, relationsafslutning og kontosletning under pending AI-beslutning.

P0.3 er dermed **implementeret og CI-/PostgreSQL-testet**. Det er ikke en godkendelse af Muse-confidence, Mistral-behandling eller elevrettet AI-feedback.

**Resterende accept:** Mistral-model/region/retention og databehandlerforhold, prompt-/modelversionering, outputvalidering, evidensproveniens, timeouts/retries, logning uden elevindhold og lærerens endelige beslutning skal testes samlet.

## 5. Drift, installation og recovery

### 5.1 Docker Compose og Ubuntu

Compose indeholder ni services:

1. PostgreSQL.
2. API.
3. Muse runtime.
4. PM2S runtime.
5. Analyse-worker.
6. Retention-worker.
7. Invitation-mailer.
8. Organisationsinvitation-mailer.
9. Web.

Der er healthchecks, restart-politikker, ressourcegrænser, non-root containerkontroller og persistente volumes. API-, web- og worker-images bygges separat.

Ubuntu-installationsmatrixen er Ubuntu Server 22.04/24.04 LTS, amd64. Installer og preflight scripts findes. Standard app-/databaseporte bindes til loopback; offentlig HTTPS/reverse proxy, DNS og firewall er bevidste installationsopgaver.

Docker-workflowet på auditeret commit bestod og omfatter:
- Kørsel af provider-neutral installer på rene Ubuntu runners.
- Compose config-validering.
- API readiness og web health/static asset kontrol.
- Kontrol af service-til-service-netværk.
- Start/verifikation af hele Compose-stacken.
- Syntetisk databasebaseret Muse abstention-journey.
- Non-root identity checks.
- Persistens efter API-restart.

**Resterende accept:** Ren installation på den faktiske valgte Ubuntu-host, reboot-/opgraderingsprøve, faktisk hardware-/ressourceprofil for Muse, offentlig ingress, DNS/TLS, firewall og host-hardening. CI matrix er ikke en fysisk accept af alle servere.

### 5.2 Backup, offsite og restore

Der findes nu et væsentligt mere komplet driftsfundament end den tidligere audit beskrev:

- Database- og filbackup.
- Kryptering med age.
- Offsite-kopi via rclone.
- Backup freshness/integrity-check.
- Backup-retention med kontrol af recovery points før sletning.
- S3-objekteksport/import og recovery.
- Systemd timers/installers for backup, health og retention.
- Konsolideret read-only operations readiness-rapport.
- CI backup/restore- og cross-host recovery workflows.

**Resterende accept på den faktiske deployment:**

1. Aftal og dokumentér RPO/RTO.
2. Aktivér timers på den rigtige host.
3. Brug en separat offsite destination og kontrollér adgangsrettigheder/region.
4. Opbevar age private identity og alle nødvendige secrets separat fra backup.
5. Gennemfør restore på en separat host fra den faktiske offsite-kopi.
6. Hvis S3 anvendes: gendan objekter til en separat tom bucket og kontrollér referencer/checksums.
7. Start den gendannede applikation og gennemfør en bruger-/fil-/analyse-smoketest.
8. Registrér varighed, fejl, RPO/RTO og godkendelse.

CI's syntetiske cross-host-test er vigtig, men den beviser ikke at recovery-nøgler og konti for en rigtig installation kan genskabes.

### 5.3 Monitorering og incident response

Implementeret i repository:

- Health endpoints og Compose healthchecks.
- Host-level kontrol af servicehelbred, disk bytes/inodes og mail-outbox.
- Deduplicerede webhook incidents og recovery-beskeder.
- Backup freshness/integrity monitorering.
- Systemd timer installers og samlet statusrapport.

Ikke bevist i produktion:

- At timerne er installeret/aktive på en faktisk host.
- At HTTPS webhook når en overvåget modtager og bliver håndteret.
- At eksterne brugere kan nå systemet under DNS/TLS/reverse proxy.
- At SMTP-mails lander i rigtige indbakker og bounce-håndtering virker.
- At der findes vagt-/incident-ejer, eskalering, runbooks og kommunikationsprocedure.
- At logs/metrics opbevares passende og ikke indeholder persondata/secrets.

### 5.4 Kapacitet og skalering

Compose har ressourcegrænser, men der foreligger ikke en dokumenteret belastnings-/kapacitetsrapport for samtidige optagelser, analysejobs, store filer, køventetid, CPU/RAM og diskforbrug på målserveren.

Før produktion skal der fastlægges forventet samtidighed, maksimal uploadstørrelse, acceptable analysetider, køgrænser, diskbudget, worker concurrency og alarmer. Testen skal identificere kapacitetsgrænser frem for blot at vise, at én fixture kan gennemføres.

## 6. GDPR, dataansvar og AI-governance

Repositoryet indeholder DPIA-input, risikovurdering, udkast til databehandleraftale, underdatabehandlerliste og AI Act-forhåndsvurdering.

Dokumenterne angiver selv, at følgende ikke er afsluttet:

- Dataansvarlig og kommunal godkendelse.
- Databehandleraftale og endelig DPIA.
- Hosting, database, objektlager, backup og e-mailleverandør.
- Endelig liste over underdatabehandlere og datalokation.
- Behandlingsgrundlag, forældreinformation/samtykke og procedurer for børn.
- Juridisk klassifikation og forpligtelser efter AI Act.
- Godkendelse af retention, sletning, backupopbevaring og recovery.

**Dette er en hård blokering for rigtige elev-/børnedata.** Kode kan ikke afgøre de juridiske beslutninger. De skal godkendes af dataansvarlig og relevante juridiske/databeskyttelsesansvarlige.

Ingen AI-funktion må aktiveres til elevvurdering, før datagrundlag, menneskelig kontrol, faglig kvalitet og relevante governance-krav er godkendt.

## 7. GUI og samlet produktaccept – afhængighed, ikke del af denne kodeaudit

GUI er et aktivt parallelt spor og er bevidst ikke ændret eller vurderet som færdigt i denne revision.

Repositoryet indeholder lærer-/elevområder, organisation- og platformadministration samt browseracceptance. Main-CI indeholder en browsertest af reflection-sharing og en Compose API→Muse Golden Path, men dette er ikke en fuld accept af alle fire roller, mobil/desktop, tilgængelighed og alle fejl-/tom-/indlæsningsstates. GUI er fortsat et separat spor og er ikke ændret i denne audit.

Før pilot skal en samlet Golden Path gennemføres i rigtig browser uden manuel databaseændring:

`Assignment → AudioAsset → AnalysisJob → Muse result/abstention → AI proposal → teacher decision → student-visible feedback`

Abstention er et gyldigt resultat. GUI-accept skal omfatte alle fire roller, mobil/desktop, fejl-/tom-/indlæsningsstatus, tastaturtilgængelighed og API-håndhævede adgangsgrænser. Dette skal koordineres med GUI-ejeren.

## 8. Prioriteret gap-register

| ID | Prioritet | GAP / næste leverance | Acceptbevis | Ejer / afhængighed |
|---|---|---|---|---|
| P0-01 | Kritisk | Muse real-recording benchmark og lærerreview | Reproducerbar rapport på urørt performer-splittet testdata; godkendte tærskler og GO/NO-GO | Data-/faglig ejer; lovligt datasæt |
| P0-02 | Kritisk | GDPR/DPIA/DPA/underdatabehandlere og børneflow | Skriftlig godkendelse fra dataansvarlig/jurist; godkendt datalokation og retention | Produktejer + dataansvarlig; eksterne beslutninger |
| P0-03 | Lukket teknisk | Lærerreview håndhæves i API | Aktiv lærer, relationship lock, decisionVersion CAS, student projection og PostgreSQL-racetests | PR #316 + efterfølgende migration og tests |
| P0-04 | Kritisk | Live installation og public ingress | Ren installation på valgt Ubuntu-host, reboot-test, HTTPS/DNS/firewall, alle ni services healthy | Drift/host-ejer; hostingvalg |
| P0-05 | Kritisk | Faktisk backup/recovery-accept | Restore på separat host fra rigtig offsite-kopi, inkl. secrets og S3-objekter, efterfulgt af app-smoketest | Drift/host-ejer; recovery credentials |
| P0-06 | Delvist lukket teknisk; gate åben | Udvid IDOR/BOLA-matrixen efter hver følsom routeændring; verificér faktisk bucket-IAM og få uafhængig ekstern review | PostgreSQL-matrix inkl. #473 platform-admin og #475 upload/sletning; ekstern rapport og produktions-IAM mangler | Backend + ekstern sikkerhedsreviewer + driftsansvarlig |
| P0-07 | Kritisk | Rigtig SMTP-/mailaccept | Magic-link og begge invitationstyper mod rigtige mailbokse; provider delivery/bounce og alarm verificeret | Drift/host-ejer; SMTP-valg |
| P0-08 | Kritisk | Faglig godkendelse af niveaumodel og læringsmål | Faglig gennemgang af 67 læringsmål, vurderingskriterier, konsistens og afprøvning med klaverlærer/elev | Faglig ejer; issue #61 |
| P1-01 | Høj | Samlet Golden Path/browseraccept for alle roller | Browserforløb uden manuel DB-ændring; GUI-ejer har godkendt desktop/mobil | GUI-spor + backend |
| P1-02 | Høj | Belastning og kapacitet | Målt samtidighed, køtid, analysevarighed, RAM/CPU/disk og definerede grænser | Backend/drift |
| P1-03 | Høj | Migration/rollback og opgraderingsprocedure | Upgrade og recovery af database på produktionslignende kopi | Backend/drift |
| P1-04 | Høj | Secrets-/nøglerotation og recovery | Øvet rotation af JWT, bridge/runtime, SMTP-kryptering, invitationstoken og age identity uden datatab | Drift/sikkerhed |
| P1-05 | Høj | Incident- og supportprocedure | Runbooks, ejerskab, eskalering, hændelseslog og brugerkommunikation | Produktejer/drift |
| P1-06 | Høj | AI governance og dokumentation | Godkendt model-/promptregister, begrænsninger, logs uden elevindhold og juridisk vurdering | Produktejer/juridisk |
| P1-07 | Høj | Arkitektur-/README-dokumentationssynkronisering | Én konsistent beskrivelse af aktuelle services, dataflows, runtime og teststatus | Engineering |

## 9. Anbefalet rækkefølge efter P0.1

P0.1 er denne revision. Den anbefalede næste rækkefølge er:

1. **P0.6 – Afslut den tekniske IDOR/BOLA-matrix:** lav endpoint-inventar mod alle aktuelle routes, tilføj manglende negative PostgreSQL-tests og verificér API-/objektadgang. Den uafhængige review og faktisk bucket-IAM forbliver eksterne gates.
2. **P0.4/P0.5/P0.7 – Installationsspecifik drift:** når hosting, SMTP og backupdestination er valgt, gennemfør ren host-installation, rigtige mailflows og separat restore fra faktisk offsite-kopi. Koden og provider-neutrale workflows er forberedt; ingen rigtig host er endnu accepteret.
3. **P0.2 – GDPR/DPIA/DPA og AI-governance:** fortsæt beslutningsregisteret i #477 med dataansvarlig/DPO/jurist; dette kan ikke lukkes af kode.
4. **P0-01 – Muse benchmark:** etabler lovligt datasæt med uafhængig reference-MIDI, performer-split og lærerreview; behold abstention indtil GO.
5. **P0-08 – Faglig niveaumodel:** få de 67 læringsmål og vurderingskriterier godkendt af klaverfaglig ejer.
6. **P1 – Belastning, migration/rollback, nøglerotation, incident og fuld GUI Golden Path:** luk før bredere produktion.

P0.3 er lukket teknisk; P0.1 er denne audit. Prioriteringen må ikke forveksles med, at eksterne gates er accepteret.

Afhængigheder kan køre parallelt, men ingen kritisk gate må springes over for at få en samlet status til at se grøn ud.

## 10. Beslutning

**PIL kan ikke erklæres produktionsklar på denne revision.**

Det, der kan erklæres:
- Main-CI run 53161153092 bestod lint, typecheck, API/web/worker-tests, build, browseracceptance, backup/restore, Ubuntu-installationskontrakter og Compose API→Muse Golden Path.
- S3 storage integration run 53161153085 bestod.
- Docker app images run 53161153327 var stadig i gang ved auditens snapshot og tælles ikke som bestået.
- PR #474 har gjort retention-health usund ved fejlede/retry-satte slettejobs; #475 har lukket upload/kontosletning-racen med PostgreSQL-regression.
- Lærerreview-gaten er implementeret med CAS og PostgreSQL-race-tests.
- Muse afstår fortsat sikkert fra musikalske påstande uden kalibreret evidens.

Det, der **ikke** kan erklæres:
- At Muse er musikalsk præcis på rigtige elevoptagelser.
- At AI-feedback er fagligt/juridisk godkendt til elever.
- At GDPR/DPIA/DPA og underdatabehandlere er godkendt.
- At en konkret produktionshost, SMTP, DNS/TLS, offsite backup og recovery er accepteret.
- At systemet har bestået en uafhængig penetrationstest eller belastningstest.
- At alle fire roller har gennemført en samlet GUI Golden Path.
- At branch protection på main er aktiveret og kræver de relevante status checks; GitHub API-adgangen gav ikke mulighed for at verificere den.

**Produktionsbeslutning: NO-GO for rigtige elev-/børnedata og offentlig produktion, indtil de tekniske, driftsmæssige, juridiske og faglige gates er dokumenteret lukket.** En afgrænset teknisk demo med syntetiske data kan fortsætte under de eksisterende sikkerhedsbegrænsninger. En afgrænset teknisk demo med syntetiske data kan fortsætte under de eksisterende sikkerhedsbegrænsninger.

---

## Kilder i repository

- `README.md`, `docker-compose.yml`, `.env.example`
- `docs/SYSTEMARKITEKTUR.md`, `docs/architecture/container-architecture.md`, `docs/architecture/dataflows.md`
- `docs/architecture/muse-confidence-evaluation.md`, `docs/pilot/muse-go-no-go.md`, `docs/pilot/PILOT-FINISHING-BACKLOG.md`
- `docs/operations/operations-readiness-audit.md`, `docs/operations/consolidated-operations-readiness.md`, `docs/operations/ubuntu-server-installation.md`
- `docs/gdpr/README.md`, `docs/gdpr/dpia-input.md`, `docs/gdpr/underdatabehandlere.md`, `docs/gdpr/ai-act-forhandsvurdering.md`
- `.github/workflows/ci.yml`, `.github/workflows/docker-app-images.yml`, `.github/workflows/s3-storage-integration.yml`, `.github/workflows/ubuntu-cross-host-restore.yml`
## 11. Statusopdatering: P0.3 lærerreview og beslutnings-races

P0.3 er ikke længere en åben kodeleverance. Main indeholder:
- API-håndhævelse af aktiv lærer som eneste beslutningstager.
- Student projection, der kun viser accepterede eller justerede fortolkninger.
- Genkontrol af TeachingRelationship under row lock.
- Compare-and-set på decisionVersion, så en gammel visning ikke kan overskrive en nyere beslutning.
- PostgreSQL-regression for konkurrerende beslutning, relationens afslutning og kontosletning under pending AI-beslutning.

Status: **implementeret og CI-/PostgreSQL-testet**. Muse-confidence, databehandlerforhold og faglig AI-godkendelse er fortsat særskilte gates.

## 12. Statusopdatering: P0-06 sikkerhed og tenant-isolation

PR #473 udvidede de negative PostgreSQL-tests for organisationsadministratorers adgang til platformglobale admin-overflader, herunder mail, drift, retention, storage og platformprofil. PR #475 tilføjede den deterministiske upload/kontosletning-race, så en sen objekt-PUT genåbner slettejobbet, og objektet kan fjernes af retention-workeren. PR #474 gør retention-health usund, når oprydning fejler og sættes til retry.

Dette reducerer konkrete tekniske risici, men lukker ikke P0-06. Den aktuelle IDOR/BOLA-matrix er stadig ikke et komplet route-for-route bevis, produktionsbucket/IAM er ikke verificeret, og en uafhængig ekstern sikkerhedsreview foreligger ikke.

## 13. Pilotgate #59/#60

PR #477 tilføjede en provider-neutral beslutnings- og evidensplan for GDPR og drift. Planen gør eksplicit, at hosting, objektlager, backup, e-mail, AI-behandling, RPO/RTO, DPIA og AI Act-afklaring stadig kræver navngivne ejere og skriftlig evidens. Dokumentet er en arbejdsplan – ikke en godkendelse eller deployment.

## 14. Samlet aktuel konklusion

PIL har et betydeligt implementeret fundament, og main-CI samt S3-integrationen er grønne på 5171f086. Docker-image-workflowet var fortsat i gang ved snapshot. De væsentlige resterende blokeringer er:
- Reel Muse-evaluering og blindet lærerreview (#57).
- Faglig godkendelse af niveaumodel/læringsmål (#61).
- GDPR/DPIA/DPA, datalokation og AI-governance (#59).
- Installation på en valgt host, offentlig ingress, SMTP og faktisk offsite-restore (#60).
- Uafhængig sikkerhedsreview og produktions-IAM/bucket-validering.
- Fuld GUI-accept i det separate GUI-spor.

**NO-GO for rigtige elev-/børnedata og offentlig produktion.** Grøn CI er ikke realistisk validering, juridisk godkendelse eller produktionsaccept.
