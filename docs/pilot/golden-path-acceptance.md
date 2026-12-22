# PIL Golden Path — acceptance specification

**Status:** arbejdsbaseline for fase 1; observationstyper og musikalske tolerancer kræver faglig godkendelse.
**Scope:** én lærer, én aktiv lærer-elev-relation, én nodeversion, én opgave, én elevoptagelse og ét lærer-godkendt feedbackresultat.
**Sikkerhedsregel:** indtil Muse benchmark-gaten er bestået, er det forventede analyseudfald abstention. Ingen musikalsk AI-påstand må vises til eleven.

## 1. Produktforløbet

1. **Lærer/elev-relation**
   - En lærer opretter eller inviterer en elev og har en aktiv relation til eleven.
   - Opgaver oprettes kun af den tilknyttede lærer.
   - Historik og optagelser følger PIL's relation-/adgangsregler; en anden lærer får ikke automatisk adgang til tidligere lærerens private materiale.

2. **Opgave**
   - Læreren vælger en eksisterende, immutable PieceVersion.
   - Opgaven knyttes til relationen og nodeversionen.
   - Læreren angiver titel/instruktion, ét konkret øvemål (levelGoalId, når relevant) og mindst én passage (AssignmentPassage.anchor) i formatet pil.musical-anchor v1.
   - Opgaven kan have en referenceoptagelse, hvis rettigheder og rightsStatus tillader anvendelsen. Reference og elevoptagelse må ikke forveksles.

3. **Elevens øvning og optagelse**
   - Eleven åbner opgaven, øver og optager.
   - Optagelsen oprettes som AudioAsset med kind=STUDENT_RECORDING, uploaderId, assignmentId, samme pieceVersionId som opgaven, format, checksum, sharing scope og retention.
   - Lydindhold og storageKey må kun tilgås via autoriserede API-/storageflows; storage-nøgler sendes ikke til browseren.

4. **Analysejob**
   - API opretter AudioAnalysisJob knyttet til optagelsen, opgavens PieceVersion og den fastlåste elev-score-revision (studentScoreLayerRevisionId).
   - Worker claimer jobbet via bridge, henter lyd og score-snapshot gennem bridge og registrerer runtime-/engine-version.
   - Persistente jobstatusser er PENDING, RUNNING, COMPLETED og FAILED; en separat phase beskriver pipeline-trinnet: QUEUED → RUNNING → TRANSCRIBING → ALIGNING → ANALYZING → COMPLETED/FAILED, med RETRYING og ABSTAINED som eksplicitte udfald.
   - ABSTAINED er fortsat en analysefase, ikke en terminal database-status: jobstatus bliver COMPLETED, mens phase=ABSTAINED gør teknisk completion og musikalsk evidensstatus entydigt forskellige. UI må derfor ikke oversætte COMPLETED til "musikalsk analyse bestået".
   - En reclaim nulstiller phase til QUEUED; maksimal forsøgsgrænse ender i FAILED.

5. **Muse og evidens**
   - Muse-pipelinen kalder Transkun og PM2S runtimekomponenter.
   - Transkun leverer performance-MIDI og rå CRF-evidens; rå marginaler er ikke sandsynligheder.
   - PM2S leverer afledt beat-/scoreinformation; dens kvantiserede output må ikke erstatte de oprindelige performance-tider.
   - Før benchmark-gaten er bestået, afstår pipeline fra at udsende AnalysisObservation.
   - Efter en eventuel godkendelse skal enhver observation have et tilladt kind, struktureret payload, evidens/proveniens og gyldigt passageanker, når fundet er stedbundet.

6. **AI-forslag**
   - Mistral må kun modtage godkendte, strukturerede observationer samt den nødvendige, tilladte opgavekontekst.
   - Forslaget skal referere de AnalysisObservation-ID'er, det bygger på, og registrere model- og promptversion.
   - Ingen observationer, modstridende observationer eller utilstrækkelig evidens betyder intet musikalsk forslag. Modellen må ikke udlede musikalske fakta fra optagelsen selv.

7. **Lærerreview**
   - Den ansvarlige lærer kan gennemgå evidens og forslag, godkende, redigere, afvise eller bede om mere evidens.
   - Lærerbeslutningen gemmes separat fra AI-forslaget og kan spores til job, observationer, model/prompt-version og aktør.
   - En retry må aldrig overskrive en menneskelig beslutning.

8. **Elevfeedback**
   - Eleven ser kun feedback, som læreren eksplicit har delt/godkendt.
   - Eleven må ikke se interne observationer, rå confidence, afviste forslag eller uafklarede AI-vurderinger.
   - Feedback skal kunne knyttes til opgave, passage/anker og eventuelt relevant lydposition.

## 2. Eksisterende API-/komponentindgange

| Trin | Implementeret indgang | Centrale data |
|---|---|---|
| Opret opgave | POST /assignments | Assignment, AssignmentPassage, relation, PieceVersion, øvemål |
| Hent opgaver | GET /assignments, GET /assignments/:id | Relation og opgaveadgang |
| Opret optagelse | POST /audio-assets | AudioAsset |
| Start analyse | POST /audio-assets/:id/analysis-jobs | AudioAnalysisJob, score-revision |
| Elevens godkendte analysevisning | GET /student/analysis-jobs | Elevprojektion; skjuler rå observationer og ikke-godkendte forslag |
| Lærerens analysevisning | GET /teacher/analysis-jobs, GET /analysis-jobs/:id | Job, optagelse, observationer og fortolkninger efter adgangskontrol |
| Lærerbeslutning | POST /analysis-jobs/:id/interpretations/:interpretationId/decision | AI-fortolkning og audit |
| Opret/del feedback | POST /assignments/:id/feedback, PATCH /feedback/:id | Feedback med status og eventuelle evidensreferencer |

Disse er API-route paths; deploymentens API-prefix kan komme uden om dem. UI-ruter og den fulde brugerrejse skal verificeres med browseracceptancetest, ikke udledes alene af at API'et findes.

## 3. Golden Path exit criteria

For at erklære den funktionelle Golden Path gennemført skal alle punkter være opfyldt:

- En lærer kan gennemføre oprettelse af opgave med relation, nodeversion, passage og øvemål.
- Eleven kan finde opgaven og uploade en optagelse, som er knyttet til korrekt opgave og nodeversion.
- Jobbet kan gennemløbe claim, behandling, afslutning og audit; fejl/retry giver ikke dubletter.
- Lærerens visning skelner teknisk jobstatus fra musikalsk evidensstatus.
- Ved abstention får læreren en forståelig forklaring; eleven får ingen opdigtet musikalsk feedback.
- Når benchmark og aktiveringsgate senere er bestået, kan lærerreview gennemføres og kun godkendt feedback deles med eleven.
- Adgangskontrol testes for elev, ansvarlig lærer, uvedkommende lærer og anden organisation.
- Browser-E2E dækker hele rejsen med deterministiske fixtures; separat runtime-benchmark beviser reel Muse-kvalitet.

## 4. Ikke-mål i denne pilotsti

- Intet stort dashboard eller bred adminudvidelse.
- Ingen automatisk godkendelse af progression eller kompetenceniveau.
- Ingen automatisk modeltræning eller online learning.
- Ingen AI-feedback uden sporbar evidens.
- Ingen produktionsaktivering alene på baggrund af syntetisk test eller grøn CI.

## 5. Kendte åbne forhold

- Den nuværende Muse-pipeline afstår fra musikalske observationer, fordi note-confidence ikke er valideret.
- Den nuværende jobmodel har ikke en særskilt ABSTAINED-status; UI-kontrakten skal beskrive abstention uden at forveksle den med fejl eller succesfuld musikalsk analyse.
- Faglig godkendelse mangler af observationstyper, tolerancer, annoteringsregler og go/no-go-grænser.
- Den konkrete lærer/elev-browserrejse skal bevises med automatiseret E2E på den aktuelle main-branch.
