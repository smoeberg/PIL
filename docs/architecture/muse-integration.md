# Muse-integration: analysekontrakt (specifikation)

**Status pr. 2027-01-01:** PR #54 og #55 er merged, og Transkun V2 samt PM2S findes som isolerede Python-runtimes med en TypeScript-worker og API-bridge. Transkun-runtime eksponerer MIDI-events med rå CRF-intervalmarginaler og segmentproveniens; evaluator og syntetiske tests findes. Det er teknisk implementering – ikke empirisk validering. Der er endnu ikke dokumenteret benchmark på virkelige klaveroptagelser, uafhængig ground truth eller kalibreret confidence. Workerens nuværende pipeline afstår derfor bevidst fra musikalske observationer.

## Pilotstyring

- Golden Path og acceptance criteria: [docs/pilot/golden-path-acceptance.md](../pilot/golden-path-acceptance.md).
- Muse benchmark og go/no-go: [docs/pilot/muse-go-no-go.md](../pilot/muse-go-no-go.md).
- Samlet færdiggørelsesbacklog: [docs/pilot/PILOT-FINISHING-BACKLOG.md](../pilot/PILOT-FINISHING-BACKLOG.md).

## Problemstilling

PIL har en implementeret job-/bridge-/worker-kontrakt og isolerede Muse-runtimekomponenter. Workerens Muse-pipeline er koblet til runtime-kontrakterne, men den fælles sammenligning/alignment afstår, når Transkun ikke leverer valideret note-confidence. Den kontrollerede abstention er den forventede sikkerhedsadfærd – ikke dokumentation for, at lydanalyse er produktionsklar. Et Compose-E2E-forløb verificerer netop, at den nuværende pipeline ikke udsender observationer eller AI-fortolkninger.

## Kontraktens parter

| Part | Ansvar |
|---|---|
| Pil API | Ejer jobkø, adgang, audit og retention. Udleverer aldrig rå lyd eller `storageKey` uden om broen. |
| Worker (orchestration) | Claimer jobs atomisk, kalder Muse-pipelinen og Mistral-adapteren, skriver resultater tilbage via broen. TypeScript i dag; motoren kan være et andet sprog. |
| Muse-pipeline | Isolerede Transkun- og PM2S-runtimes, valgfri Demucs-separation samt TypeScript-orchestration findes. Transkun giver performance-MIDI og rå CRF-evidens; PM2S giver afledt score-/beatstruktur. Pipelinen må ikke udsende musikalske observationer, før event-evidens og alignment er empirisk valideret. |
| Mistral-adapter | Fortolker kun observationer, der kommer fra Muse. Må aldrig modtage en anmodning om at "gætte" uden observationer. |

## Verificeret upstream-kontrakt (kildekodegennemgang)

Dette afsnit beskriver upstream-adfærd i de offentlige repositories; det er **ikke** dokumentation for, at modellerne er installeret eller kørt i PIL.

### Transkun V2

- Den officielle CLI er `transkun <audioPath> <outPath>`; outputtet er en Standard MIDI-fil. Modellen kan også kaldes direkte via Python og returnerer note-events med start/slut, pitch, velocity samt flags for event-onset/-offset.
- Den officielle MIDI-serialisering skriver note-start, note-slut, pitch og velocity samt understøttede pedal-CC-events. Den serialiserer ikke et kalibreret confidence-felt pr. note.
- PIL må derfor ikke udfylde `PerformanceNoteEvent.confidence` med en konstant eller udlede en sandsynlighed af velocity. Runtime-prototypen eksponerer nu rå CRF-intervalmarginaler og bevarer mappingen fra endelige MIDI-events tilbage til de segmenterede CRF-intervaller, også når upstream fletter ufuldstændige events på tværs af segmenter. Rå marginaler er stadig ikke kalibreret confidence. Indtil real-recording-evaluering og kalibrering er gennemført, skal alignment afstå fra musikalske påstande.

### PM2S

- PM2S læser performance-MIDI som en onset-sorteret note-sekvens med pitch, onset i sekunder, varighed i sekunder og velocity.
- Dets særskilte processorer estimerer beats/downbeats, kvantiserede onset-/noteværdier, håndfordeling, toneart og taktart. `CRNNJointPM2S.convert()` omsætter dette til en ny, kvantiseret score-MIDI.
- Den færdige score-MIDI er ikke en event-for-event sammenligning med PIL's immutable nodegrundlag. PIL skal bevare den oprindelige Transkun-eventliste og en eksplicit indeks-/ID-mapping gennem PM2S-processorerne. De faktiske onset-/offsettider i sekunder skal bevares, så timingafvigelser ikke erstattes af kvantiserede værdier.

### Runtime- og reproducerbarhedsrisici

- Transkun og PM2S er separate Python/PyTorch-projekter; PM2S README angiver Python 3.8 og PyTorch 1.12.0 som det testede miljø. Fælles runtime må først vælges efter kompatibilitetstest.
- PM2S downloader som standard model-checkpoints fra Zenodo ved initialisering, hvis lokale vægte mangler. PIL's drift må pinne versioner/checksums og have vægte tilgængelige lokalt; jobkørsel må ikke være afhængig af implicitte downloads.
- Model-/vægtversioner, licens og eventuelle modelinterne confidence-signaler skal registreres i POC-resultatet før implementering.

## Input til Muse-pipelinen

1. **Lyden:** rå fil (hentet via broen, maks. 25 MB, retention-tjekket).
2. **Kontekst (valgfri, kun hvis motoren understøtter det):** nodeversionens normaliserede struktur (`MusicStructure` med stabile `measureId`-værdier) og lektiens passageankre, så observationer kan peges præcist.

**Særligt for scorealignment v1:** Hver performance-note kræver en gyldig event-confidence på mindst 0,75, før den kan indgå i alignment. Dette er strengere end den generelle minimumsgrænse for at udsende andre observationstyper. Transkun-standard-MIDI indeholder ikke denne confidence; indtil en event-usikkerhedsmetode er valideret, må PIL ikke konstruere værdien ud fra velocity eller sætte den til 1.0. I sådanne tilfælde skal scorealignment afstå.

## Outputkontrakt: observationer

Hver observation er én post, som broen gemmer som `AnalysisObservation`:

| Felt | Krav |
|---|---|
| `kind` | Fast, afgrænset vokabular (fx `tempo`, `note_accuracy`, `rhythm`, `pitch`, `dynamics`, `pedal`, `stall`). Nyt `kind` kræver en opdatering af denne spec – ikke fri tekst. |
| `anchor` | Valgfri, men påkrævet for stedbundne fund: `pil.musical-anchor` v. 1 (ADR 0003) – takt + rationel tidsposition i den normaliserede struktur, aldrig skærmpixels eller trykte taktnumre. Valideres af API'et ved skrivning. |
| `confidence` | 0–1. Under 0,5 skal motoren **afstå** fra at udsende observationen (vejledende ved lav sikkerhed, jf. README's grundprincipper). |
| `payload` | Struktureret JSON med det målte: fx `{ "expectedBpm": 72, "observedBpm": 58, "deviationPct": -19 }`. Frit format pr. `kind`, men deterministisk og maskinlæsbart. |

## Outputkontrakt: fortolkning

Mistral-adapteren skal:

1. **Modtage observationer som input** – kaldet uden min. én observation fra Muse skal afvises, indtil pipelinens fallback-flow er defineret og dokumenteret her.
2. Referere de observationer, forslaget bygger på (`observationIds`), så evidens-sporingen fra modelversion til menneskelig vurdering kan følges i den empiriske pipeline.
3. Angive `modelVersion` og `promptVersion`.
4. **Afstå** (returnere "ingen anbefaling" med begrundelse), når konfidensen er lav eller observationerne er modstridende – i stedet for at digte en øveanvisning.

## Evidenskrav

- Et AI-forslag uden tilknyttede observationer fra Muse må ikke vises som musikalsk analyse. Før motoren er koblet på, skal UI-klienter markere metadata-baserede forslag som *ikke-evidensbaserede* (eller slet ikke vise dem).
- Hver beslutning (accepter/juster/afvis) registreres som `EmpiricalEvent` og skal kunne spores tilbage til motorversion, modelversion og promptversion.
- Evaluering: forsøg skal kunne sammenholdes med lærerens rettelser over tid (Pil Empirical Learning).

## Fejltilstande og jobrobusthed

- Persistente jobstatusser er fortsat `PENDING → RUNNING → COMPLETED | FAILED`; et separat `phase`-felt gør pipeline-stadier observerbare: `QUEUED → RUNNING → TRANSCRIBING → ALIGNING → ANALYZING → COMPLETED | FAILED`, med `RETRYING` og `ABSTAINED` som eksplicitte faser.
- **Abstention:** Muse kan afslutte teknisk som `COMPLETED` med `phase=ABSTAINED`; det er ikke det samme som valideret musikalsk analyse.
- **Lease:** claim sætter `attempts` +1, `phase=RUNNING` og en lease (`ANALYSIS_LEASE_SECONDS`, standard 900 s). Udløber leasen (worker gået ned), sendes jobbet tilbage til `PENDING` med `phase=QUEUED` af broens recovery-sweep.
- **Forsøgsgrænse:** efter `ANALYSIS_MAX_ATTEMPTS` (standard 3) markeres jobbet `FAILED` og `phase=FAILED` med tydelig fejlbesked.
- **Idempotens:** ved reclaim (forsøg > 1) sletter broen joblets hidtidige observationer og `SUGGESTED`-fortolkninger, så gentaget behandling ikke duplikerer fund. Menneskelige beslutninger (`ACCEPTED`/`ADJUSTED`/`REJECTED`) slettes aldrig.
- Workerens `FAILED`-markering ved fejl skal indeholde en fejlbesked, der gør jobbet muligt at køre forfra.

## Valideringskriterier før Fase B (AI-flow i UI)

1. Motoren har analyseret reelle klaveroptagelser (mindst: begynder-, mellem- og øvet niveau) med nodegrundlag.
2. Observationer er knyttet til gyldige passageankre i den normaliserede struktur.
3. Konfidensværdier er kalibreret nok til, at afstå-reglen adskiller sikre fra usikre fund.
4. Mistral-forslag refererer reelt de observationer, de bygger på.
5. Lærere har vurderet en prøveserie af forslag, og vurderingerne er registreret som empiri.
