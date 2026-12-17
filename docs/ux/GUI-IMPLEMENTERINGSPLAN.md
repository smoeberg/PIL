# PIL – GUI-implementeringsplan efter kildeverificering

**Baseline:** `main` – `1dd81f59562d0415fcdc518de0bd306352ecec6a` (15. december 2026).  
**Formål:** Omsætte det rollebaserede GUI-dækningsregister til en gennemførlig rækkefølge med klare afhængigheder og acceptkriterier.  
**Afgrænsning:** Dette er en kildebaseret plan. Der ændres ikke applikationskode i denne PR. Browser-/accepttest af alle flows er ikke gennemført.

## 1. Hvad den aktuelle kode faktisk viser

| Område | Verificeret status | Kilder |
|---|---|---|
| Elevportal | Implementeret første version: lektier, progression, relation, historikadgang, noter, refleksion, filupload, afspilning og analysejobstatus. | [Student page](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/app/student/page.tsx#L220-L386) |
| Lærerportal | Implementeret første version: elevoversigt, invitationer, relationer, repertoire, lektier, nodevisning, reference-lyd, elevoptagelser, feedback og progression. | [Teacher page](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/app/teacher/page.tsx#L329-L511) |
| Scorelag | Versionsstyret API for lærer-/elevlag og forslag er implementeret i PR #71; editor og portalintegration er udtrykkeligt ikke med i PR'en. | [PR #71](https://github.com/smoeberg/PIL/pull/71) · [score-layer-routes.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/score-layer-routes.ts#L90-L308) |
| Relationer og historikadgang | Invitation, accept, afslutning samt elevens godkendelse/tilbagekaldelse af historikadgang findes i API; elevfladen viser centrale handlinger. | [relationship-routes.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/relationship-routes.ts#L39-L315) · [access-grant-routes.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/access-grant-routes.ts#L1-L88) |
| Administration | `ORGANIZATION_ADMIN`, `PIL_ADMIN`, `Organization` og `Membership` findes i datamodellen. Ingen admin-side eller admin-rutemodul er registreret i webapp/API'ens aktuelle entrypoints. | [schema.prisma](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/packages/database/prisma/schema.prisma#L23-L25) · [Organization/Membership](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/packages/database/prisma/schema.prisma#L189-L210) · [API registration](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/app.ts#L148-L158) |
| Testdækning | Webtests dækker primært auth/role-gate-adfærd; scorelag har kontrakt- og API-integrationstests. Der er ikke fundet browserbaserede E2E-tests i den aktuelle webteststruktur. | [auth.test.tsx](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/tests/auth.test.tsx) · [db.test.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/db.test.ts) · [score-layer-contract.test.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/score-layer-contract.test.ts) |

## 2. Bekræftede problemer, der skal løses før større GUI-udbygning

### P0 – Rolle-gate er ikke fail-closed

I `apps/web/lib/auth.ts` er adgang til elevsiden defineret som `!isTeacher`. Det betyder, at `ORGANIZATION_ADMIN` og `PIL_ADMIN` også bliver klassificeret som elev i klientens route-gate. API'et returnerer brugerens faktiske rolle fra `/me`, og Prisma har fire roller.

Dette er en forkert rollegrænse. Det er ikke i sig selv bevis for, at administratorer kan læse andre brugeres data; API-ruterne har yderligere adgangskontrol. Men GUI-routing skal være eksplicit og afvisende som standard.

**Leverance**
- Udvid klientens rolleunion til de fire faktiske roller.
- Erstat negativ klassifikation med eksakte allow-lists: `TEACHER` kun på lærerfladen og `STUDENT` kun på elevfladen.
- Ukendte roller og adminroller sendes til en neutral adgangsafvist-/adminindgang – aldrig til elevsiden.
- Tilføj tests for alle fire roller på begge gates.
- Gennemgå API-ruter for eksplicit rolle-/ressourcekontrol; skjulte GUI-knapper må ikke være sikkerhedsgrænse.

**Kilder:** [useRoleGate](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/lib/auth.ts#L450-L480), [/me](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/me-routes.ts#L55-L86), [UserRole](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/packages/database/prisma/schema.prisma#L23-L25).

### P0 – Invitationsmail kan fejle, mens GUI'en melder succes

`relationship-routes.ts` fanger fejl fra `mailer.sendMail`, logger fejlen og returnerer stadig HTTP 201. Lærerportalen fortolker oprettelsen af relationen som en sendt e-mail og viser “Invitationen er sendt”. En invitation kan derfor stå som pending, uden at eleven er blevet informeret.

**Leverance**
- Adskil oprettelse af invitation fra mailleveringens status.
- Returnér en sandfærdig status til GUI'en; “oprettet” må ikke betyde “leveret”.
- Indfør pålidelig leveringsmekanisme med retry/outbox eller tilsvarende, idempotens og synlig fejlstatus.
- Giv læreren mulighed for at gensende/tilbagekalde en invitation.
- Test SMTP-fejl, timeout, retry og dobbeltklik.

**Kilder:** [invitation route](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/relationship-routes.ts#L39-L113), [teacher invitation UI](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/app/teacher/page.tsx#L360-L380). Relateret driftsarbejde: [issue #60](https://github.com/smoeberg/PIL/issues/60).

### P0 – Elevens invitation mangler afvisning

Elevportalen viser en pending invitation og knappen “Accepter invitation”. Der er ingen elevhandling til at afvise. API'ets afslutningsrute tillader kun læreren at tilbagekalde en pending invitation.

**Leverance**
- Tilføj eksplicit afvisningshandling for den inviterede elev.
- Registrér afvisning som en auditeret relationstilstand/hændelse; genbrug ikke `REVOKED`, hvis det sammenblander lærerens tilbagekaldelse med elevens afvisning.
- Vis lærer og elev korrekt status og mulighed for ny invitation efter gældende regler.
- Test at uvedkommende ikke kan afvise, og at afvisning ikke aktiverer relation eller historikadgang.

**Kilder:** [student invitation UI](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/app/student/page.tsx#L277-L289), [relationship routes](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/relationship-routes.ts#L151-L315).

### P0 – Øvesession kan ikke afsluttes i elev-GUI

Backendens `PATCH /practice-sessions/:id` accepterer `endedAt`, men elevportalen har kun start, trinstatus og refleksion. Den viser statistik over afsluttede sessioner, men der er ingen knap til at afslutte den aktive session.

**Leverance**
- Tilføj “Afslut øvesession” med bekræftelse og gemt sluttid.
- Definér om session automatisk afsluttes, når alle trin er gennemført, eller om eleven altid skal bekræfte.
- Afsluttede sessioner skal være skrivebeskyttede, medmindre en eksplicit redigeringsregel besluttes.
- Vis varighed, trin og refleksion i elevens historik.
- Test gentagen afslutning, tom refleksion, netværksfejl og adgang efter relationens ophør.

**Kilder:** [student session UI](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/app/student/page.tsx#L180-L220) · [session API](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/session-routes.ts#L111-L143).

## 3. Implementeringsrækkefølge

| Fase | Leverance | Afhængighed | Afslutningskriterium |
|---|---|---|---|
| 0. Sikker rollegrænse | Fail-closed role gate, rolletyper og tests for STUDENT/TEACHER/ORG_ADMIN/PIL_ADMIN. | Ingen | Adminroller kan ikke lande på elev-/lærerfladen; alle tests dækker de fire roller. |
| 1. Kerneflow – relation | Sandfærdig e-mailstatus, retry/gensend, elevens afvisning af invitation. | Mailer-/outbox-beslutning | Elev og lærer ser samme korrekte relationstilstand; ingen falsk succes. |
| 2. Kerneflow – øvning | Afslut session, historik/tidslinje og tydelige fejl-/tomtilstande. | Eksisterende session API | Elev kan gennemføre start → øv → reflektér → afslut → genfind historik. |
| 3. Scorelag i portaler | Integrér lærerlag, elevlag og lærerforslag i nodeviseren. | PR #71 API; event-normalisering for sikker identitet | Original PieceVersion er uændret; lag er versionsstyrede; eleven godkender/afviser lærerforslag; stale writes håndteres. |
| 4. Elevprofil og lærerens elevdetalje | Selvstændig elevprofil, historik, mål, sessioner, delte optagelser, feedback og private lærerbidrag med korrekt scope. | Rolle-/historikadgang | Historikken følger eleven; gamle lærere mister aktiv adgang; ophav bevares. |
| 5. Organisationsadministration | Medlemsliste, invitationer, roller, organisationsprofil og audit. | Afklaring af organisationsscope og API-policy | Administrator kan kun administrere egen organisation; ingen automatisk adgang til private elev-/lærerdata. |
| 6. PIL-administration | Platformdrift, bruger-/organisationsadministration, job/mail/lager/retention/audit og tidsbegrænset supportadgang. | Sikker admin-rolle, audit og driftskontrakter | Alle privilegerede handlinger er mindst-privilegerede, begrundede og auditerede. |
| 7. AI-evidens og lærerafgørelse | Observationer, evidens, konfidens, AI-forslag og lærerens accept/ret/afvis. | Reel Muse-engine og validerede musikalske observationer | AI foreslår; læreren afgør; elevens progression ændres aldrig automatisk. |
| 8. Kvalitet og tilgængelighed | Browser-/accepttests, mobil, tastatur, skærmlæser, fokus, kontrast, loading/error/empty states. | Faser 0–7 løbende | Kritiske brugerrejser er testet på desktop og mobil; dokumentation følger implementeringen. |

## 4. Scorelag: særskilt integrationsopgave

PR #71 leverer API-kontrakten, ikke brugeroplevelsen. GUI-arbejdet skal derfor ikke genopfinde datamodellen eller skrive direkte i den oprindelige nodefil.

- `PieceVersion` er uforanderligt nodegrundlag.
- Lærerens og elevens scorelag er separate og assignment-specifikke.
- Hver ændring opretter en ny revision med compare-and-swap på forventet revision.
- Lærerforslag målrettes en konkret elevrevision og bliver først aktive efter elevens accept.
- Afvisning må ikke ændre elevens scorelag.
- Stale forslag skal udløbe/afvises tydeligt.
- Nodeviseren skal vise, hvem der har lavet annotation/forslag, hvilken revision den bygger på, og hvad der er gældende.
- Event-ankre er strukturelt valideret; reelt event-eksistenscheck er ikke inkluderet i PR #71. GUI må ikke fremstille usikre ankre som valideret nodeidentitet.

## 5. Administration: to forskellige produkter

**Organisationsadministrator**
- Arbejder inden for én organisation og dens `Membership`-relationer.
- Administrerer medlemmer, invitationer og organisatorisk tilknytning.
- Får ikke adgang til private elevnoter, private optagelser, ikke-delte refleksioner eller lærerens private faglige noter alene via organisationsmedlemskab.

**PIL-administrator**
- Arbejder på tværs af platformens drift og sikkerhed.
- Kan ikke bruge en generel adminrolle som genvej til at læse privat undervisningsindhold.
- Support-/indholdsadgang kræver tidsbegrænset, begrundet, mindst-privilegeret og auditeret adgang.

Der skal være separate route guards, navigationer og API-policyer. De to roller må ikke samles i én generisk “Admin”-rolle.

## 6. Afhængigheder og bevidste stopklodser

- **Muse før AI-evidens-UI:** Issue [#57](https://github.com/smoeberg/PIL/issues/57) beskriver, at reel musikalsk lydanalyse endnu ikke er valgt/integreret. Issue [#58](https://github.com/smoeberg/PIL/issues/58) beskriver det manglende AI-beslutningsflow. Byg ikke et panel, der præsenterer filmetadata eller Mistral-tekst som musikalsk evidens.
- **Juridisk pilotgate:** Issue [#59](https://github.com/smoeberg/PIL/issues/59) er fortsat åben; aftaler, DPIA, behandlingsgrundlag og AI Act-vurdering skal godkendes før pilot.
- **Driftsgate:** Issue [#60](https://github.com/smoeberg/PIL/issues/60) omfatter hosting, backup/restore, monitorering, retention og e-maillevering.
- **Faglig kvalitet:** Issue [#61](https://github.com/smoeberg/PIL/issues/61) omhandler validering af læringsmål og niveaumodel.
- **Dokumentationskonsistens:** Issue [#62](https://github.com/smoeberg/PIL/issues/62) dækker bl.a. forældet UX-status, testantal og ADR-status. Denne dokumentationsændring retter de konkrete GUI-/Uni-Login-/ADR 0007-modsigelser, men ikke hele README/testtalsrevisionen.

## 7. Arbejdsform og kvalitetskrav

1. Én afgrænset leverance pr. branch/PR.
2. Start altid fra aktuel `main`; ingen direkte ændringer på `main`.
3. Opdatér registerets stabile ID'er og kildehenvisninger i samme PR som GUI-funktionen.
4. API-adgangskontrol testes uafhængigt af skjulte knapper eller route guards.
5. Ingen status ændres til “Findes – verificeret” uden automatiske tests og relevante browser-/accepttests.
6. Ingen AI-forslag må ændre godkendt progression uden en eksplicit lærerbeslutning.
7. Historik, ophav, elevens delingsvalg og én aktiv underviser pr. elev skal bevares.

**Anbefalet næste kodeleverance:** Fase 0 – luk rolle-gaten og tilføj tests for alle fire roller. Det er den nødvendige sikkerhedsforudsætning, før administrationsfladerne bygges.


## 7. Statusrevision – 17. december 2026

Dette afsnit supersederer ældre statuspåstande i planen, som beskriver forhold før de seneste merges. Kodebasen er siden udbygget betydeligt:

- Rolle-gates er nu eksplicitte; adminroller falder ikke igennem til elevportalen.
- Invitationens mailstatus kan opdateres i lærerfladen efter workerbehandling (PR #175).
- Elevens invitationsafvisning og eksplicitte afslutning af øvesession er implementeret.
- Scorelag er ikke længere kun API: lærer- og elevportalerne bruger `ScoreLayersPanel` med separate lag, revisioner, annotationer, elevforslag og lærerbeslutninger.
- Lærerens AI-review viser observationer, konfidens og fortolkninger og understøtter godkendelse, justering og afvisning. Dette er ikke dokumentation for musikalsk validitet af analyseoutput.
- Organisationsadministratorens GUI indeholder organisationsoversigt, profilnavn, invitationer, medlemsliste, søgning/filtrering, rolleadministration og hændelsesvisning.
- PIL-administrationen indeholder mail-, drifts- og brugeradministrationssider.

### Næste tekniske leverance

Den primære åbne leverance er nu ikke rolle-gates eller grundlæggende portaloprettelse. Det er en automatiseret, browserbaseret accepttest af den sammenhængende brugerrejse:

`Lærer opretter lektie → elev åbner node → elev øver og optager → lærer ser delt optagelse og analyse → lærer vurderer → lærer deler feedback → elev følger op.`

Testen skal anvende isolerede testkonti og testdata, kontrollere API-rettigheder uafhængigt af GUI'en og verificere, at private noter/optagelser ikke lækkes, AI-forslag ikke ændrer progression uden lærerbeslutning, og versionskonflikter i scorelag ikke overskriver nyere revisioner.

Den eksisterende `apps/web/scripts/browser-acceptance.mjs` dækker endnu ikke dette scenarie. Den aktuelle test dækker forside/login, redirect for ikke-autentificeret lærer samt organisationsadministratorens medlemsrolleændring og auditvisning. Først når det udvidede scenarie er gennemført i browser, kan kerneflowet markeres som accepttestet.
