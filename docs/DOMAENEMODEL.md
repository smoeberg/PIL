# Pil – domænemodel og datagrundlag

**Status:** Første logiske datamodel – ikke en fysisk databasespecifikation.

## 1. Modellens principper
- Interne primærnøgler er tilfældige, stabile id'er (UUID eller tilsvarende).
- Eksterne id'er fra en godkendt ekstern kilde gemmes som eksterne referencer.
- Elevadgang styres af eksplicitte undervisningsrelationer.
- Kildemateriale, musikalsk struktur og undervisningsdata er adskilte.
- Reference-lyd og elevoptagelser er separate aktivtyper og må ikke blandes.
- Lydobservationer er adskilt fra elevens egen registrering.
- Empiriske observationer, feedbackforslag og dokumenterede resultater er adskilte data.
- Vigtige ændringer og tidsafhængige relationer kan spores.

## 2. Centrale entiteter
| Entitet | Formål | Vigtige relationer |
|---|---|---|
| User | Intern Pil-bruger | Har eksterne identiteter og roller |
| ExternalIdentity | Anden godkendt loginudbyder (ikke anvendt i første version) | Tilhører én User; unik på issuer + subject |
| Organization | Skole, musikskole eller aftalepart | Har medlemmer og relationer |
| Membership | Brugerens organisationsmedlemskab | User + Organization + rolle/status |
| TeachingRelationship | Aktiv lærer-elev-relation | Lærer + elev + organisation + gyldighed |
| Piece | Logisk musikværk | Har PieceVersion |
| PieceVersion | Bestemt node-/kildeversion | Har SourceAsset og MusicStructure |
| SourceAsset | Original MusicXML/MXL/PDF eller ekstern reference | Kilde, checksum, rettighedsstatus |
| MusicStructure | Normaliseret musikalsk struktur | Hører til PieceVersion |
| Measure / MusicalEvent | Takter og musikalske events | Stabile ankre inden for version |
| Assignment | Lærerens lektie | TeachingRelationship + PieceVersion |
| AssignmentPassage | Passage i lektien | Start-/slutankre og instruktion |
| PracticeStep | Trin i øveplanen | Tilhører Assignment |
| PracticeSession | Elevens øvesession | Elev + Assignment |
| StepProgress | Status for øveplantrin | PracticeSession + PracticeStep |
| StudentNote | Elevens private note | Elev + eventuelt passage/lektie |
| AudioAsset | Reference-lyd eller elevoptagelse | Ejer, formål, storage, rettigheder og retention |
| AudioAnalysisJob | Analyse af elevoptagelse | AudioAsset + Muse-version + status |
| AnalysisObservation | Strukturerede fund | Analysejob + musikalske ankre + konfidens |
| AIInterpretation | Mistral-fortolkning | Observationer + prompt/modelversion + feedbackforslag |
| EmpiricalEvent | Hændelse i øve-/feedbackforløb | Pseudonymiseret kontekst, handling og tidspunkt |
| LearningOutcome | Målt eller vurderet udvikling | EmpiricalEvent + evalueringsmetode |
| EmpiricalKnowledge | Kvalitetssikret aggregeret mønster | Kildegrundlag, evidensstyrke og godkendelse |
| Feedback | Pædagogisk feedback | Elev, lektie og delingsstatus |
| AuditEvent | Sikkerheds-/administrationshændelse | Aktør, handling, mål og tidspunkt |

## 3. Lydaktiver

Pil skal som minimum skelne mellem:

- **Reference-lyd:** lærerens egen indspilning, licenseret/professionel lyd eller genereret lyd fra MIDI/MusicXML.
- **Elevoptagelse:** elevens egen optagelse til øvning, refleksion eller analyse med Muse.

Metadata bør omfatte aktivtype, uploader/ejer, lektie, nodeversion, passageanker, filformat, varighed, checksum, objektlagerreference, kilde/proveniens, rettighedsstatus, delingsscope og retention. Alignment mellem lydtid og musikalske ankre er en separat, versionsstyret mapping; den må ikke antages at være til stede.

## 4. Empirisk datamodel

Empirien skal skelne mellem:
1. **Observation:** hvad Muse eller Pil registrerede, inkl. modelversion og konfidens.
2. **Fortolkning:** hvad Mistral foreslog, inkl. prompt-/modelversion og evidensreferencer.
3. **Menneskelig vurdering:** hvad elev eller lærer accepterede, afviste eller rettede.
4. **Handling:** hvad eleven faktisk gjorde efter feedback.
5. **Resultat:** hvad der senere kunne måles eller vurderes, inkl. evalueringsmetode.

Disse kategorier må ikke sammenblandes. Et AI-forslag er ikke i sig selv dokumentation for læring.

## 5. Forenklet relationsdiagram

~~~mermaid
erDiagram
  USER ||--o{ AUDIO_ASSET : owns_or_uploads
  ASSIGNMENT ||--o{ AUDIO_ASSET : references
  PIECE_VERSION ||--o{ AUDIO_ASSET : contextualizes
  AUDIO_ASSET ||--o{ AUDIO_ANALYSIS_JOB : analyzed_by
  AUDIO_ANALYSIS_JOB ||--o{ ANALYSIS_OBSERVATION : produces
  ANALYSIS_OBSERVATION ||--o{ AI_INTERPRETATION : interpreted_in
  AI_INTERPRETATION ||--o{ EMPIRICAL_EVENT : informs
  EMPIRICAL_EVENT ||--o{ LEARNING_OUTCOME : evaluates
~~~

## 6. Adgang, databeskyttelse og kvalitet
- Elevens noter og optagelser er private for eleven som standard.
- Læreren får adgang via aktiv undervisningsrelation og konkret delingsformål.
- Reference-lyd har rettigheds- og licensmetadata; adgang må følge kildevilkår.
- Rå elevoptagelser får særskilt og kort retention; afledte data skal have dokumenteret retention.
- Elevoptagelser er ikke automatisk træningsdata.
- Empiriske datasæt skal formålsbegrænses, minimeres og så vidt muligt pseudonymiseres/aggregeres.
- Lærerens vurdering og dokumenterede elevresultater vægtes i kvalitetsevaluering.
- Analyseobservationer må ikke automatisk omskrive elevens egen status.
- Forældre er ikke en standardrolle i Pil; informations- og samtykkeprocesser afklares særskilt.

## 7. Hændelser og status
Skeln mellem brugerhandlinger, systemhændelser, analyseobservationer, AI-fortolkninger, feedback, menneskelig vurdering og læringsresultater. Gem kilde, modelnavn, modelversion, promptversion, konfidens og tidspunkt, hvor relevant.


## 8. Niveauer, kompetenceområder og progression

| Entitet | Formål | Vigtige relationer |
|---|---|---|
| PianoLevel | Pils otte interne niveauer | Har LevelArea og LevelGoal |
| LevelArea | Kompetenceområde på et niveau | Fx skalaer/teknik, etuder, repertoire, bladspil, sammenspil, hørelære, teori |
| LevelGoal | Konkret læringsmål/kriterium | Tilhører LevelArea; kan versionsstyres |
| StudentLevelProfile | Elevens aktuelle niveau og målniveau | Elev + lærer/undervisningsrelation + status |
| StudentAreaProgress | Elevens progression i ét fagområde | Profil + LevelArea + evidens/status |
| LearningResource | Skala, øvelse, etude, stykke eller andet materiale | Kan knyttes til LevelGoal og Piece/PieceVersion |
| LevelAssessment | Lærerens vurdering af elevens parathed | Profil + område + kriterier + vurderer |
| ProgressionProposal | AI'ens foreløbige forslag til status/ændring | Analysegrundlag + mål + model-/promptversion + konfidens |
| ProgressionDecision | Lærerens eksplicitte afgørelse | Forslag/vurdering + lærer + afgørelse + begrundelse + tidspunkt |
| ProgressionSnapshot | Den aktuelt offentliggjorte, lærer-godkendte progression | Elevprofil + godkendte mål/statusser + versionshistorik |
| ProgressEvidence | Evidens for udvikling | Lærerobservation, elevrefleksion, øvesession eller Muse-observation |

### Progressionsregler
- Et niveau er et arbejds- og læringsmål i Pil, ikke automatisk en officiel prøve eller certificering.
- Aktuelt niveau og målniveau gemmes særskilt.
- Progression registreres pr. fagområde; én samlet procent må ikke skjule ujævn udvikling.
- **Programmet viser progressionen; det godkender den ikke.** AI-/systemberegnet progression er et forslag til lærerens vurdering, aldrig en autoritativ elevstatus.
- AI-forslag og lærer-godkendt progression gemmes separat og må ikke overskrive hinanden.
- Læreren har den eksklusive pædagogiske beslutningsret til at godkende, afvise eller udsætte et mål og til at ændre elevens godkendte niveau.
- Elevens visning læser kun den senest lærer-godkendte progression og lærerens delte kommentarer. AI-forslag og ikke-godkendte statusændringer vises ikke som opnået progression.
- Lærerens visning viser AI'ens foreløbige progression med evidens, konfidens, usikkerhed og mulighed for at gennemgå relevante optagelser og elevsvar.
- AI-forslag kan baseres på elevoptagelser, Muse-observationer, øvehistorik og elevens svar på faglige/refleksive spørgsmål. Hvert forslag skal kunne spores til sit grundlag og sine model-/promptversioner.
- Ved utilstrækkelig evidens skal systemet kunne undlade at foreslå en vurdering eller markere den som usikker.
- Et mål bliver først synligt som opnået for eleven, når læreren eksplicit har godkendt det. Niveauskift kræver en særskilt eksplicit lærerbeslutning.
- AI-forslag, lærerbeslutninger og elevens efterfølgende handlinger gemmes som separate, auditerbare hændelser.
- Læringsressourcer kan være lærerens egne, elevens, åbent tilgængelige eller licenserede; proveniens og rettigheder registreres.
- Officielle EPTA-lister, nodeudgaver, detaljerede pensumtekster og grafiske kendetegn må ikke kopieres uden afklaring af rettigheder og vilkår.
