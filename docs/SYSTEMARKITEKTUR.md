# Pil – systemarkitekturens fundament

**Status:** Arkitekturgrundlag og beslutningsoplæg  
**Mål:** Modulært, sikkert og testbart fundament  
**Princip:** Fastlæg domænegrænser og kontrakter før konkrete teknologier låses.

## 1. Arkitekturmål
1. Understøtte lærerens og elevens samlede arbejdsgang.
2. Adskille login, intern identitet og autorisation.
3. Gøre Musicalion til en udskiftelig integration, ikke et single point of failure.
4. Bevare originale nodefiler og knytte undervisningsdata til stabile musikalske koordinater.
5. Isolere OMR og lydanalyse, så motorer kan udskiftes.
6. Indbygge dataminimering, adgangskontrol, audit og slettepolitikker.
7. Starte som modulær monolit med særskilte worker-processer – ikke microservices overalt.

## 2. Logisk arkitektur
~~~text
Klienter: Lærerportal / Elevportal
              | HTTPS
              v
API og web-backend
  - Login callback og session
  - Autorisation og API-versionering
              |
Applikationsdomæner
  - Identity & Access
  - Organisationer og undervisningsrelationer
  - Repertoire og import
  - Music Model
  - Teaching & Assignments
  - Practice & Progress
  - Audio Analysis
  - Reporting & Audit
              |
Adaptere og joblag
  - Uni-Login adapter
  - Musicalion adapter
  - OMR adapter
  - Audio worker
              |
PostgreSQL | Privat objektlager | Jobkø
~~~

Dette er en logisk målarkitektur, ikke et krav om separate deploybare services fra dag ét.

## 3. Anbefalet teknisk form
### 3.1 Modulær monolit først
Start med én backend opdelt i veldefinerede moduler. OMR, lydanalyse og tunge filjobs køres i separate workers. Det giver enkel deployment, klare testgrænser og mulighed for senere at udskille komponenter. Undgå distribuerede transaktioner og kompleks event-infrastruktur før et konkret behov.

### 3.2 Teknologikandidater
| Område | Kandidat | Status |
|---|---|---|
| Webklient | TypeScript + React | Kandidat; test nodevisning og tilgængelighed |
| Nodevisning | OpenSheetMusicDisplay | Kandidat; test markeringer og navigation |
| Backend | TypeScript API eller Python API | Beslut efter teamkompetencer og proof-of-concept |
| Database | PostgreSQL | Foretrukken relationel database |
| Filopbevaring | S3-kompatibelt objektlager | Privat adgang via kortlivede links |
| Jobkø | PostgreSQL-baseret kø eller Redis | Vælg enkleste løsning med retries og status |
| Lydanalyse | Python worker | Separat runtime; Transkun kun evalueringskandidat |
| Login | Uni-Login Broker | OIO OIDC som foretrukken vej, underlagt STILs krav |
| Drift | Containerbaseret hosting | EU/EØS og databehandlerforhold afklares |

Teknologierne er forslag, ikke bindende valg. Opret korte proof-of-concepts og Architecture Decision Records (ADR'er), før valg låses.

## 4. Domænemoduler og ansvar
### Identity & Access
Modtager autentifikation fra Uni-Login, mapper ekstern identitet til intern bruger, håndterer roller/organisationer og udfører server-side policy checks. UNI-ID bør ikke være eneste interne primærnøgle.

### Organisationer og undervisningsrelationer
Modellerer skole/musikskole, lærer, elev og aktive relationer. En lærer ser kun elever med aktiv relation og relevant scope. Relationer har start-/slutdato og auditspor.

### Repertoire & Import
Adaptere til Musicalion og direkte upload af MusicXML/MXL/PDF. Gem kilde, rettighedsstatus, ekstern reference og version. Importjobs skal være idempotente.

### Music Model
Normaliseret repræsentation af værker, versioner, dele, takter, stemmer og events. MusicXML er udvekslingsformat, ikke nødvendigvis intern databaseform. PDF-only ankre er visuelle/approksimative og må ikke forveksles med semantiske node-events.

### Teaching & Assignments
Lærerens opgaver, passagevalg, instruktioner, fingersætning, tempo og øvemål. Ændringer versionsstyres, og lektien peger på en bestemt nodeversion.

### Practice & Progress
Elevens trinstatus, refleksioner og sessioner. Skeln mellem elevens egen registrering og maskinelt analyserede observationer.

### Audio Analysis
Modtager en tidsbegrænset lydreference og et analysejob. Returnerer strukturerede observationer, konfidens, modelversion og fejlkoder. Analysekomponenten har ikke adgang til andre elevdata eller autorisationsansvar.

### Reporting & Audit
Lærerens overblik bygger på tilladte hændelser. Auditlogger adgang til følsomme data og administrative ændringer.

## 5. Identitet, login og autorisation
### Uni-Login-flow
1. Klienten sender brugeren til Uni-Login Broker.
2. Broker returnerer OIDC authorization response.
3. Backend validerer issuer, audience, signatur, state, nonce og tidsclaims.
4. Ekstern identitet mappes til intern Pil-bruger.
5. Pil opretter egen session med sikre cookie-indstillinger.
6. Hver API-anmodning autoriseres mod rolle, organisation og aktive relationer.

Brug intern tilfældig bruger-id. Eksterne identifikatorer gemmes i separat identitetsmapping med begrænset adgang.

### Konti uden Uni-Login
Private lærere eller brugere uden relevant Uni-Login kan kræve supplerende login. Dette afgrænses før pilot og må ikke skabe en parallel forældreprofil som standard.

### Autorisationsregler
- Elev: egne lektier, noter, optagelser og fremskridt.
- Lærer: kun elever og lektier i aktive undervisningsrelationer.
- Organisationsadministrator: kun aftalte administrative data.
- Support: ingen almindelig adgang til elevindhold; nødadgang kræver begrundelse, logning og begrænset varighed.

Adgangskontrol udføres server-side for hver ressource. Skjulte UI-elementer er ikke adgangskontrol.

## 6. Data- og fillagring
- PostgreSQL gemmer relationelle data og metadata.
- Objektlager gemmer original MusicXML/MXL/PDF, previews og eventuelle lydfiler.
- Originalfilens checksum og kilde gemmes ved import.
- Filer er private; klienten får kun kortlivede links efter autorisation.
- Lydoptagelser får særskilt retention og slettes hurtigere end almindelige undervisningsdata.
- Backup, restore, sletning og retention skal testes, også for afledte filer og jobkøer.

## 7. API- og integrationsprincipper
- Versioneret JSON API, eksempelvis /api/v1.
- Domænebaserede endpoints; eksponér ikke databasetabeller direkte.
- Server-side inputvalidering.
- Idempotency keys for import- og analysejobs.
- Eksterne integrationer kapsles i adaptere.
- Callback/webhook-signaturer og replay-beskyttelse, hvor relevant.
- Jobstatus: queued, processing, completed, failed.
- Brugervenlige fejlbeskeder; tekniske logs uden unødige personoplysninger.

## 8. Sikkerhed og databeskyttelse
- TLS overalt og kryptering i hvile hos hosting-/storageleverandøren.
- Secrets i secret manager, aldrig i repository eller klientkode.
- Mindste privilegium for servicekonti og medarbejdere.
- Adskilte development-, test/staging- og productionmiljøer.
- Ingen produktionsdata i udvikling uden dokumenteret behov og beskyttelse.
- Audit af login, rolleændringer, relationer, adgang til optagelser og adminhandlinger.
- Dataminimering, eksport, sletning og retention.
- Afklar dataansvar, databehandlerrolle, behandlingsgrundlag, børneinformation, samtykke hvor relevant, aftaler og eventuel konsekvensanalyse før pilot.
- Uni-Login er autentifikation og erstatter ikke Pils egne forpligtelser.

## 9. Observability og test
- Strukturerede logs med request-id/job-id; ingen lydindhold eller tokens i logs.
- Metrics for API-latens, fejlrate, importtid, kølængde og analysejobs.
- Health/readiness endpoints og dokumenteret backup/restore.
- Enhedstests af domæne- og autorisationsregler.
- Integrationstests af database, objektlager og jobkø.
- Kontraktstests af Uni-Login- og Musicalion-adaptere.
- Golden-file-tests for MusicXML-import og normalisering.
- Regressionstests for musikalske ankre.
- Benchmark af OMR og lydanalyse på repræsentative data.
- End-to-end-tests af lærerens og elevens arbejdsgange.
- Sikkerhedstests for IDOR, rolleeskalering, sessioner og filadgang.
- Slette- og restoreprøver.

## 10. Udviklingsrækkefølge
**Trin 0 – Beslutningsgrundlag:** Uni-Login-vej, pilotorganisation, Musicalion-vilkår, dataansvar og teknologistak.

**Trin 1 – Teknisk skelet:** Repositorystruktur, CI, lint, test, miljøkonfiguration, backend health endpoint, database-migrationer og klientnavigation.

**Trin 2 – Identitet og domæne:** Uni-Login testintegration, intern bruger, roller, organisation, undervisningsrelation og audit.

**Trin 3 – Noder og musikalsk model:** MusicXML/MXL upload, originalfilslagring, normaliseret model, nodevisning og passageankre.

**Trin 4 – Undervisningscyklus:** Lektieoprettelse, markeringer, øveplan, elevstatus og læreroversigt.

**Trin 5 – Eksterne og avancerede tjenester:** Musicalion efter skriftlig godkendelse, PDF/OMR og lydanalyse som afgrænsede workers.

## 11. Første arkitekturbeslutninger (ADR-kandidater)
| ADR | Beslutning | Foreløbig retning |
|---|---|---|
| 001 | Applikationsform | Modulær monolit + separate workers |
| 002 | Database | PostgreSQL |
| 003 | Identitet | Uni-Login Broker; intern id adskilt fra ekstern identitet |
| 004 | Musikalsk sandhedskilde | Originalfil + normaliseret model + undervisningslag |
| 005 | Nodekilder | Musicalion-adapter + direkte MusicXML/MXL |
| 006 | Filopbevaring | Privat objektlager med kortlivede links |
| 007 | Lydanalyse | Separat worker; udskiftelig model; konfidensbaseret feedback |

ADR'erne er foreløbige og godkendes efter proof-of-concept og juridisk afklaring.
