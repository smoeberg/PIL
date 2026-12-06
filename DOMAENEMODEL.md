# Pil – domænemodel og datagrundlag

**Status:** Første logiske datamodel – ikke en fysisk databasespecifikation.

## 1. Modellens principper
- Interne primærnøgler er tilfældige, stabile id'er (UUID eller tilsvarende).
- Eksterne id'er fra Uni-Login og Musicalion gemmes som eksterne referencer.
- Elevadgang styres af eksplicitte undervisningsrelationer.
- Kildemateriale, musikalsk struktur og undervisningsdata er adskilte.
- Lydobservationer er adskilt fra elevens egen registrering.
- Vigtige ændringer og tidsafhængige relationer kan spores.

## 2. Centrale entiteter
| Entitet | Formål | Vigtige relationer |
|---|---|---|
| User | Intern Pil-bruger | Har eksterne identiteter og roller |
| ExternalIdentity | Uni-Login eller anden godkendt loginudbyder | Tilhører én User; unik på issuer + subject |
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
| AudioAsset | Elevens lydoptagelse | Elev, formål, retention og storage |
| AnalysisJob | Analyseforsøg | AudioAsset + PieceVersion + modelversion |
| AnalysisObservation | Strukturerede analysefund | AnalysisJob + musikalske ankre |
| Feedback | Pædagogisk feedback | Elev, lektie og delingsstatus |
| AuditEvent | Sikkerheds-/administrationshændelse | Aktør, handling, mål og tidspunkt |

## 3. Musikalske ankre
Et undervisningsanker bør som minimum kunne identificere:
- piece_version_id
- part_id eller stemme
- intern measure-id og visningsnummer
- position i takten som rationel beat-position
- event-id, når et konkret node-/lyd-event er kendt

Ankeret kan suppleres med start/slutposition og hånd. Hånd er undervisningsmetadata og er ikke nødvendigvis lig med en MusicXML-stemme.

PDF-only materiale har ikke nødvendigvis semantiske node-events. Et anker kan derfor bestå af side, område og eventuelt taktinterval. Det skal markeres som visuelt/approksimativt og må ikke bruges til præcis automatisk nodeanalyse uden verificering.

## 4. Forenklet relationsdiagram
~~~mermaid
erDiagram
  USER ||--o{ EXTERNAL_IDENTITY : authenticates_with
  USER ||--o{ MEMBERSHIP : belongs_to
  ORGANIZATION ||--o{ MEMBERSHIP : contains
  USER ||--o{ TEACHING_RELATIONSHIP : teacher
  USER ||--o{ TEACHING_RELATIONSHIP : student
  PIECE ||--o{ PIECE_VERSION : has
  PIECE_VERSION ||--o{ SOURCE_ASSET : sourced_from
  PIECE_VERSION ||--|| MUSIC_STRUCTURE : normalized_as
  MUSIC_STRUCTURE ||--o{ MUSICAL_EVENT : contains
  TEACHING_RELATIONSHIP ||--o{ ASSIGNMENT : contextualizes
  PIECE_VERSION ||--o{ ASSIGNMENT : assigned_version
  ASSIGNMENT ||--o{ ASSIGNMENT_PASSAGE : selects
  ASSIGNMENT ||--o{ PRACTICE_STEP : guides
  ASSIGNMENT ||--o{ PRACTICE_SESSION : practiced_in
  PRACTICE_SESSION ||--o{ STEP_PROGRESS : records
  USER ||--o{ AUDIO_ASSET : records
  AUDIO_ASSET ||--o{ ANALYSIS_JOB : analyzed_by
  ANALYSIS_JOB ||--o{ ANALYSIS_OBSERVATION : produces
~~~

## 5. Adgangsregler
- Elevens noter og optagelser er private for eleven som standard.
- Læreren får adgang via aktiv undervisningsrelation og konkret delingsformål.
- Når relationen afsluttes, ophører almindelig adgang; historik følger særskilt retention-/aftalepolitik.
- Organisationsadministratorers adgang er begrænset til aftalte administrative funktioner.
- Supportadgang er ikke standardadgang til indhold og skal være tidsbegrænset og auditeret.
- Forældre er ikke en standardrolle i Pil. Eventuelle lovpligtige samtykke-/informationsprocesser håndteres uden forældrebruger, medmindre et senere særskilt produktkrav begrunder andet.

## 6. Hændelser og status
Skeln mellem:
- **Brugerhandlinger:** Eleven markerer et trin gennemført.
- **Systemhændelser:** Importjob afsluttes.
- **Analyseobservationer:** Modellen estimerer tone eller timing.
- **Feedback:** Pil vælger at vise en pædagogisk kommentar.

En analyseobservation må ikke automatisk omskrive elevens status eller registreres som en sikker brugerhandling. Gem modelnavn, modelversion, konfidens og tidspunkt.
