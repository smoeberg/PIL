# PIL pilot: færdiggørelsesbacklog

**Formål:** gøre én lærer/elev-Golden Path pilotklar og dokumentere, at musikalske observationer er pålidelige, før de bruges i elevrettet AI-feedback.

**Historisk baseline:** `main` ved `8092e1e00e2ccaabb24685939d1cb9aab610df89` (21. december 2026).
**Styrende princip:** ingen nye store features uden for denne backlog, før Muse har bestået den empiriske gate i fase 2.
**Status:** backlog/specifikation; opgaverne er ikke i sig selv dokumentation for, at acceptance criteria er opfyldt.

**Fase 1 status:** acceptance- og go/no-go-dokumenter er udarbejdet i PR'en for PIL-001–003. Faglig godkendelse af observationstyper og numeriske tærskler udestår; fase 1 er derfor ikke lukket alene ved dokumentationsarbejdet.

## Aktuel statusopdatering – 2027-01-01

**Reference:** `main` @ `d2405e7` (merge af #450).

- Tekniske P0.4/P0.5-ændringer er merged via #448 og #450. Det lukker ikke i sig selv fase 2's empiriske gate.
- Kontosletning, datalivscyklus og race-hardening er videreført gennem tekniske PR'er; retention- og sletningspolitikken kræver stadig den dataansvarliges godkendelse.
- Muse-manifest og evaluatorinfrastruktur findes, men der er ikke etableret et godkendt datasæt med reelle optagelser og uafhængigt kontrolleret reference-MIDI. Tærsklerne i `muse-go-no-go.md` er ikke godkendt, og benchmark er **IKKE KØRT**.
- P0-06 er fortsat åben: resterende IDOR/BOLA-scenarier, produktions-IAM/privat bucket og uafhængig ekstern sikkerhedsreview mangler.
- Reel produktionsinstall, backup og off-site restore samt DPIA/databehandleraftale og øvrige juridiske godkendelser mangler.

De historiske baseline og opgavetekster nedenfor bevares som specifikation. Læs dem sammen med denne status; en merged PR eller grøn CI er ikke i sig selv en pilotgodkendelse.

## Kendt udgangspunkt

Allerede implementeret:
- Transkun V2 isoleret runtime, rå CRF-marginaler med proveniens og syntetisk CPU-smoketest.
- Evaluator i `apps/muse-runtime/evaluate_transcriptions.py` med pitch/onset-match, note precision/recall/F1, timingfejl og isotonic-fit på train-split.
- PM2S runtime og TypeScript-orchestrering i `apps/worker/src/muse-pipeline.ts`.
- Scorealignment-pakke i `packages/music-analysis`.
- Muse bridge/jobkø med lease/recovery og analyseobservationer.
- Opgaver, passager, feedbackankre, lærerreview og elevvisning findes allerede i dele af API/UI.
- Retention, krypteret off-site backup og backupintegritetskontrol findes.

Kritiske kendte huller:
- Der er ikke dokumenteret evaluering på virkelige klaveroptagelser.
- Rå CRF-marginaler er ikke kalibreret confidence.
- Worker afstår bevidst fra musikalske observationer; produktions-entrypoint skal ikke omgå denne sikkerhed.
- S3-objekter fra den aktive PIL-bucket eksporteres til `pil-s3-objects.tar.gz`, når S3-storage er aktivt, og indgår derefter i den age-krypterede backup og off-site-upload. CI verificerer dette med syntetiske data og cross-host restore. Det er ikke det samme som en automatisk kopi af bucketten hos S3-leverandøren eller en verificeret produktionsrestore: konkret produktionskonto/destination, recovery credentials og separat-host restore med installationens egne data mangler stadig.
- Backupkontrol af checksum er ikke det samme som en gennemført produktionsrestore.

## Prioritering og gates

| Fase | Formål | Gate |
|---|---|---|
| 1 | Golden Path og målbar acceptance specification | Lærer-/faglig godkendelse af observationstyper, labels og måleprotokol |
| 2 | Muse benchmark og validering | Reelle, uafhængigt annoterede optagelser; fastlagte tærskler bestået på urørt testdata |
| 3 | Robust analyse- og feedback-loop | Job, evidens, AI-forslag og lærerbeslutning kan spores ende-til-ende |
| 4 | Minimal lærer/elev-UX | En lærer og elev kan gennemføre Golden Path uden admin-/supportindgreb |
| 5 | Security, GDPR og drift | Adgangs-, slette-, backup- og restore-tests bestået; juridiske godkendelser foreligger |
| 6 | Kontrolleret pilot | Pilotmålinger og stopkriterier følges og dokumenteres |

Fase 3-4 må gerne forberedes med kontrakter og UI for status/abstention, men elevrettet musikalsk AI-feedback må ikke aktiveres før fase 2-gaten.

---

# Fase 1 — Lås Golden Path

## PIL-001 — Golden Path acceptance specification
**Type:** dokumentation / beslutning  
**Filer:** `docs/pilot/golden-path-acceptance.md` (ny), links fra `docs/architecture/muse-integration.md`.

Indhold:
- Én konkret lærer/elev-relation, én nodeversion, én opgave, én passage, ét øvemål og én reference.
- Optagelse, analysejob, Muse-resultat, Mistral-forslag, lærerens approve/reject og elevens feedbackvisning.
- Hvilke dataobjekter og statusser der oprettes i hvert trin.
- Fejl- og abstention paths; ingen falsk successtatus.

**Acceptance:** Hvert trin har ansvarlig komponent, API/UI-entrypoint, persistens, adgangskrav og testbar succes-/fejltilstand.

## PIL-002 — Afgræns MVP-observationer og beslutningsregler
**Type:** faglig beslutning + kontrakt  
**Filer:** `docs/architecture/muse-integration.md`, `docs/ADR/0004-muse-mistral-og-empiri.md`.

Foreslåede kandidater til faglig godkendelse:
1. Tone/pitch i forhold til nodegrundlaget.
2. Rytmisk timing/onset i forhold til nodegrundlaget.
3. Tempo som samlet passageobservation, hvis beat-grid er stabilt.

Dette er kandidater, ikke godkendte produktpåstande. Hver type skal have:
- præcis labeldefinition og tolerancer,
- evidenskrav og passageanker,
- kendte fejlkilder,
- konsekvens ved falsk positiv,
- abstention-regel og forklaring til lærer.

**Acceptance:** Ingen fri tekst-observation uden kendt type og evidensreferencer. Fagligt ansvarlig har godkendt definitionerne. Hvis ingen type kan valideres, vises ingen musikalsk påstand.

## PIL-003 — Metrics og go/no-go-protokol
**Type:** dokumentation / beslutning  
**Filer:** `docs/architecture/muse-confidence-evaluation.md`, ny `docs/pilot/muse-go-no-go.md`.

Fastlæg før test:
- matching- og korrekthedstolerancer,
- minimumskrav til antal uafhængige performere/optagelser og repræsentation,
- acceptable precision/recall/F1 pr. observationstype og kritisk undergruppe,
- maksimal timingfejl,
- minimum evidensdækning,
- kalibreringsmål og usikkerhedsintervaller,
- acceptable falsk-positive/abstention-rater,
- lærerreview-protokol og beslutningsregel.

**Vigtigt:** Numeriske tærskler må ikke opfindes ud fra mavefornemmelse. De fastsættes efter faglig risikovurdering og pilotdatasæt, før det urørte testsæt åbnes.

**Acceptance:** Go/no-go kan afgøres entydigt ud fra rapporten uden efterfølgende at ændre tærskler.

---

# Fase 2 — Muse: benchmark før produktionspåstande

## PIL-004 — Etabler lovligt benchmarkdatasæt og manifest
**Type:** data/protokol  
**Filer:** `apps/muse-runtime/README.md`, ny `docs/pilot/benchmark-dataset.md`, manifest-schema under `apps/muse-runtime`.

- Pseudonyme performer-ID'er; performer må kun forekomme i ét split.
- Train/validation/test opdelt på performer, ikke tilfældige noter.
- Original optagelse og uafhængigt kvalitetssikret reference-MIDI af det faktisk spillede.
- Metadata for instrument, optageenhed, rum, repertoire, niveau og annoteringsusikkerhed.
- Ingen elev-/børneoptagelser før samtykke, behandlingsgrundlag og adgang er godkendt; brug lovligt indsamlede voksenoptagelser eller kontrollerede testoptagelser indtil da.

**Acceptance:** Manifestvalidering afviser manglende filer, dubletter, ugyldige splits, performer-leakage og ufuldstændig provenance.

## PIL-005 — Gør evaluatorrapporten komplet og reproducerbar
**Type:** kode + tests  
**Filer:** `apps/muse-runtime/evaluate_transcriptions.py`, `apps/muse-runtime/test_evaluation.py`.

Kontrollér og implementér, hvor det mangler:
- note precision/recall/F1, falske/manglende toner og onset/offset-fejl,
- rå evidensdækning, Brier/ECE som diagnostik og kalibreret Brier/ECE,
- performer-cluster bootstrap for usikkerhedsintervaller,
- rapportering pr. niveau, optageenhed og støjforhold,
- tydelig adskillelse mellem transskriptionsmatch og kalibreringslabel,
- registrering af Transkun commit/checkpoint-checksum, runtime-konfiguration og evaluator-version.

**Acceptance:** Deterministisk rapport fra samme manifest/runtime; test sikrer ingen split-leakage og ingen kalibreringsfit på validation/test.

## PIL-006 — Kør benchmark og dokumentér fejlklasser
**Type:** empirisk validering / manuel faglig review  
**Filer:** ny rapport under `docs/pilot/results/` (ingen persondata eller rå optagelser i Git).

- Kør fastlåst runtime på alle splits.
- Gennemgå gentagne toner, akkorder, pedal, svagt anslag, støj, langsomt/ujævnt tempo og segmentoverlap.
- Rapportér samlet og pr. kritisk undergruppe med performer-baserede intervaller.
- Få lærere til blindet at gennemgå et repræsentativt udsnit af transskriptioner og foreslåede observationer.

**Acceptance:** Signeret go/no-go-rapport efter PIL-003. Ved no-go forbliver worker i abstain-mode; fejlårsager bliver konkrete opgaver, ikke skjulte tærskelændringer.

## PIL-007 — Kalibrerings- og abstention-gate
**Type:** kode + tests, kun efter PIL-006 go  
**Filer:** `apps/worker/src/muse-pipeline.ts`, Muse runtime-kontrakt og relevante worker-tests.

- Rå marginal må aldrig bruges direkte som sandsynlighed.
- Kalibreringsartefakt skal være versioneret og knyttet til runtime/checkpoint/evaluator.
- Manglende evidens, out-of-domain input, lav confidence, tvetydig mapping eller ustabil beat-grid giver abstention.
- Feature flag/configuration skal have fail-closed default.
- Separat kodeændring og review kræves for at aktivere observationer.

**Acceptance:** Negative tests beviser, at ingen observation udsendes ved manglende/ugyldig evidens eller ukendt kalibreringsversion. Ingen aktivering uden godkendt PIL-006-rapport.

---

# Fase 3 — Én komplet feedback-loop

## PIL-008 — Dokumentér og test analysejob-state machine
**Type:** backend + tests  
**Filer:** `apps/api/src/muse-bridge.ts`, `apps/worker/src/worker.ts`, `apps/worker/src/muse-pipeline.ts`, Prisma-modeller/migrationer efter behov.

- Bevar eksisterende PENDING/RUNNING/COMPLETED/FAILED-kontrakt, lease, retry og idempotens.
- Registrér interne stadier (fx TRANSCRIBING/ALIGNING/ANALYZING) som events/progress, medmindre der er et konkret behov for at ændre den persistente jobstatus.
- Registrér timestamps, attempt, runtime/model/prompt-version og årsagskode uden at lække rå fejl eller lydindhold.
- Definér ABSTAINED som et gyldigt afsluttet analyseudfald, ikke en teknisk fejl.

**Acceptance:** Test af crash, udløbet lease, retry, duplikatresultat, permanent fejl og abstention; menneskelige beslutninger overskrives aldrig ved retry.

## PIL-009 — Observationer med evidensproveniens
**Type:** database/API + tests  
**Filer:** Prisma schema, `apps/api/src/muse-bridge.ts`, observation-/interpretation-modeller og API-tests.

- Hver observation har fast `kind`, struktureret payload, confidence-status, passageanker og kilde-/modelversion.
- Hver AI-fortolkning refererer én eller flere observation-ID'er.
- API validerer observationstype, payloadschema, ankerversion og ejerskab.
- Ingen Mistral-kald uden mindst én godkendt observation.

**Acceptance:** API afviser ukendt kind, ugyldigt anker, tom evidens, fremmed job og gentaget resultat. Audit kan gå fra lærerbeslutning til forslag, observation, runtime og job.

## PIL-010 — Mistral-forslag og lærerbeslutning
**Type:** worker/API + tests  
**Filer:** eksisterende Mistral-adapter, worker orchestration, interpretation-/feedback-routes og tests (find præcise entrypoints ved implementation).

- Mistral modtager kun validerede, strukturerede observationer og tilladt opgavekontekst.
- Output er et forslag med observation-ID'er, modelversion og promptversion.
- Forslag kan godkendes, redigeres eller afvises af den ansvarlige lærer.
- Eleven ser kun delt/godkendt feedback; afviste og interne forslag er ikke synlige.

**Acceptance:** End-to-end API-test beviser evidenskæde og lærerens autorisation; Mistral kan ikke skabe musikalske fakta uden observationer.

---

# Fase 4 — Minimal Golden Path UX

## PIL-011 — Lærerflow
**Type:** web + browser-tests  
**Filer:** eksisterende teacher assignment, student, analysis-review og score UI; præcise filer fastlægges ved implementering.

- Vælg elev/relation og nodeversion.
- Opret opgave med passage, mål og reference.
- Se elevoptagelse og analysetilstand.
- Se observationer med evidens/anker og tydelig abstention.
- Godkend, redigér eller afvis forslag.

**Acceptance:** Browser-journey fra lærerlogin til delt feedback; læreren kan se hvorfor en analyse afstod.

## PIL-012 — Elevflow
**Type:** web + browser-tests  
**Filer:** eksisterende student assignment/audio/analysis/feedback UI.

- Se opgave og passage.
- Øv og optag; upload med tydelig status og fejlmulighed.
- Se analysejobstatus uden at forveksle teknisk gennemført med musikalsk sikker.
- Se kun lærer-godkendt feedback og gentag opgaven.

**Acceptance:** Browser-journey fra elevlogin til optagelse og godkendt feedback; ingen forslag vises før lærerens deling.

## PIL-013 — Samlet E2E Golden Path
**Type:** integration/browser tests  
**Filer:** nye/eksisterende scripts under `apps/web/scripts`, API/worker integration tests.

**Acceptance:** Én automatiseret rejse med deterministisk test-engine dækker lærer → opgave → elevoptagelse → job → observation → forslag → lærerbeslutning → elevvisning. Separat Muse-runtime-test beviser den faktiske modelvej; mock må ikke tælle som Muse-validering.

---

# Fase 5 — Security, GDPR og produktion

## PIL-014 — Adgangsmatrix og negative tests
**Type:** security/API tests  
**Filer:** API-routes for audio, assignments, analysis, feedback; relevante testfiler.

Test mindst:
- elev A forsøger at læse elev B's optagelse,
- lærer A forsøger at læse elev B uden aktiv relation/adgangsgrant,
- tidligere lærer efter afsluttet/fjernet relation,
- udløbet invitation og replay af magic link,
- direkte objekt-/download-URL uden autorisation,
- adgang på tværs af organisationer,
- deaktiveret konto og tilbagekaldt adgang.

**Acceptance:** Alle negative scenarier returnerer korrekt afvisning uden metadata-/indholdslæk; audit-events findes hvor krævet.

## PIL-015 — Data lifecycle og sletning
**Type:** backend/ops + dokumentation  
**Filer:** `apps/api/src/retention.ts`, `apps/api/src/purge-retention.ts`, storage-adaptere, GDPR-dokumenter.

- Kortlæg lyd, MIDI/nodeversion, observationer, forslag, feedback, audit og backups.
- Definér ejerskab, adgang, retention, sletning og backup-udløb for hvert objekt.
- Test sletning gennem aktiv storage og verificér at backupkopier udløber efter godkendt politik.
- Dokumentér særskilt om data bruges til modeltræning: default er ingen træning uden særskilt lovligt grundlag og eksplicit beslutning.

**Acceptance:** Sletteforløb kan dokumenteres ende-til-ende; ingen forældreløse objekter eller utilsigtet adgang efter sletning.

## PIL-016 — S3 backup/restore og driftsalarmer
**Type:** operations + integration tests  
**Filer:** `docs/operations/s3-object-storage-recovery.md`, backup scripts, Compose/CI workflows.

- Luk det dokumenterede hul: aktiv S3-bucket skal sikkerhedskopieres eller have en godkendt separat recovery-strategi.
- Gennemfør restore af database **og** lyd-/objektlager til isoleret miljø.
- Verificér referentiel integritet, checksum, dekryptering, applikationsstart og adgangskontrol.
- Test alarmer for worker, fejlede jobs, disk/storage, backup freshness og restore-kontrol.

**Acceptance:** Tidsstemplet restore-rapport med miljø, versioner, datamængder, fejl og godkendelse. CI's syntetiske restore tæller ikke som produktionsrestore.

## PIL-017 — GDPR og pilotgodkendelse
**Type:** governance / dokumentation  
**Filer:** `docs/gdpr/* `, pilot runbook.

- Databehandleraftale, underdatabehandlere, DPIA, information/samtykke og slettepolitik afstemmes med dataansvarlig/DPO.
- Bekræft hostingregion, adgangslogning, retention og supportprocedure.
- Ingen elevpilot før formelle godkendelser foreligger.

**Acceptance:** Dokumenteret godkendelse fra dataansvarlig og nødvendige interessenter; teknisk test alene kan ikke lukke opgaven.

---

# Fase 6 — Kontrolleret pilot

## PIL-018 — Pilotprotokol og stopkriterier
**Type:** produkt/operations  
**Filer:** ny `docs/pilot/pilot-runbook.md`.

- Afgrænset pilotgruppe (foreslået 3–5 lærere og 10–20 elever, hvis godkendt).
- Baseline, onboarding, supportansvar, incident-procedure og ugentlig review.
- Mål analyse: precision/recall, timing, abstention, læreraccept og fejl pr. undergruppe.
- Mål produkt: gennemførte opgaver, optagelser, feedbackforståelse og gentagelse.
- Mål drift: jobfejl, latenstid, retries og manuelle indgreb.
- Stop automatisk AI-feedback ved kritiske falske påstande, databrud, uforklaret kvalitetsfald eller driftssvigt.

**Acceptance:** Pilotrapport med målinger, hændelser, lærerfeedback, elevoplevelse og beslutning om fortsættelse/ændring/stop.

---

## Implementeringsrækkefølge

1. PIL-001 til PIL-003: lås definitioner og mål.
2. PIL-004: etablér det godkendte datasæt; PIL-005's evaluator og benchmarkinfrastruktur er implementeret, men reel kørsel afventer datasæt og faglige gates.
3. PIL-006: kør benchmark og træf go/no-go.
4. PIL-007: kun hvis benchmark er bestået.
5. PIL-008 til PIL-013: færdiggør end-to-end loop og minimal UX.
6. PIL-014 til PIL-017: sikkerhed, GDPR og produktionsbevis.
7. PIL-018: pilot.

## Arbejdsregler

- Én afgrænset PR ad gangen; hver PR har tests og acceptance criteria.
- Ingen thresholds ændres efter at test-sættet er åbnet.
- Ingen elevrettet musikalsk AI-påstand uden valideret evidens og sporbar observation.
- `ABSTAINED` er et legitimt produktresultat og skal vises forståeligt.
- Ingen personhenførbare optagelser, benchmarkdata eller rapporter med persondata committes til Git.
- En grøn CI beviser kodekontrakter; den beviser ikke musikalsk kvalitet, GDPR-godkendelse eller produktionsrestore.
