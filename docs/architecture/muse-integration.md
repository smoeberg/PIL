# Muse-integration: analysekontrakt (specifikation)

**Status:** Forslag til afklaring før valg af Muse-motor. Denne spec fastlægger kontrakten mellem Pils API, analyse-workeren og den fremtidige Muse-motor, så AI-evidenskravene i ADR 0004 kan opfyldes.

## Problemstilling

Pil har i dag en fungerende pipeline: analysejob → bro → worker → Mistral-forslag → menneskelig vurdering → empirisk hændelse. Men workerens forslag bygger på optagelsens **metadata** (motornavn, version, filstørrelse) – ikke på optagelsens musikalske indhold. Et forslag, der ikke er baseret på reel analyse, må ikke fremstå som evidensbaseret musikalsk fund.

## Kontraktens parter

| Part | Ansvar |
|---|---|
| Pil API | Ejer jobkø, adgang, audit og retention. Udleverer aldrig rå lyd eller `storageKey` uden om broen. |
| Worker (orchestration) | Claimer jobs atomisk, kalder Muse-motoren og Mistral-adapteren, skriver resultater tilbage via broen. TypeScript i dag; motoren kan være et andet sprog. |
| Muse-motor | Analysere rå lyd og producerer **strukturerede musikalske observationer**. Motor ikke valgt endnu (kandidater beskrevet i SYSTEMARKITEKTUR: Demucs → Transkun V2 → PM2S). |
| Mistral-adapter | Fortolker kun observationer, der kommer fra Muse. Må aldrig modtage en anmodning om at "gætte" uden observationer. |

## Input til Muse-motoren

1. **Lyden:** rå fil (hentet via broen, maks. 25 MB, retention-tjekket).
2. **Kontekst (valgfri, kun hvis motoren understøtter det):** nodeversionens normaliserede struktur (`MusicStructure` med stabile `measureId`-værdier) og lektiens passageankre, så observationer kan peges præcist.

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

1. **Modtage observationer som input** – kaldet uden min. én observation fra Muse skal afvises, indtil en Motors fallback-flow er defineret og dokumenteret her.
2. Referere de observationer, forslaget bygger på (`observationIds`), så evidens-sporingen fra modelversion til menneskelig vurdering kan følges i den empiriske pipeline.
3. Angive `modelVersion` og `promptVersion`.
4. **Afstå** (returnere "ingen anbefaling" med begrundelse), når konfidensen er lav eller observationerne er modstridende – i stedet for at digte en øveanvisning.

## Evidenskrav

- Et AI-forslag uden tilknyttede observationer fra Muse må ikke vises som musikalsk analyse. Før motoren er koblet på, skal UI-klienter markere metadata-baserede forslag som *ikke-evidensbaserede* (eller slet ikke vise dem).
- Hver beslutning (accepter/juster/afvis) registreres som `EmpiricalEvent` og skal kunne spores tilbage til motorversion, modelversion og promptversion.
- Evaluering: forsøg skal kunne sammenholdes med lærerens rettelser over tid (Pil Empirical Learning).

## Fejltilstande og jobrobusthed

- Jobstatusser: `PENDING → RUNNING → COMPLETED | FAILED`. Skrivning af resultater kræver `RUNNING`.
- **Lease:** claim sætter `attempts` +1 og en lease (`ANALYSIS_LEASE_SECONDS`, standard 900 s). Udløber leasen (worker gået ned), sendes jobbet tilbage til `PENDING` af broens recovery-sweep.
- **Forsøgsgrænse:** efter `ANALYSIS_MAX_ATTEMPTS` (standard 3) mislykkede forsøg markeres jobbet `FAILED` med tydelig fejlbesked.
- **Idempotens:** ved reclaim (forsøg > 1) sletter broen joblets hidtidige observationer og `SUGGESTED`-fortolkninger, så gentaget behandling ikke duplikerer fund. Menneskelige beslutninger (`ACCEPTED`/`ADJUSTED`/`REJECTED`) slettes aldrig.
- Workerens `FAILED`-markering ved fejl skal indeholde en fejlbesked, der gør jobbet muligt at køre forfra.

## Valideringskriterier før Fase B (AI-flow i UI)

1. Motoren har analyseret reelle klaveroptagelser (mindst: begynder-, mellem- og øvet niveau) med nodegrundlag.
2. Observationer er knyttet til gyldige passageankre i den normaliserede struktur.
3. Konfidensværdier er kalibreret nok til, at afstå-reglen adskiller sikre fra usikre fund.
4. Mistral-forslag refererer reelt de observationer, de bygger på.
5. Lærere har vurderet en prøveserie af forslag, og vurderingerne er registreret som empiri.
