# Muse benchmark — go/no-go-protokol

**Status:** protokolskabelon; ingen tærskler er godkendt, og ingen virkelige optagelser er her erklæret evalueret.
**Formål:** beslutte, om en afgrænset Muse-observationstype må udsendes til lærerreview. Dette dokument giver ikke i sig selv tilladelse til elevrettet AI-feedback.

## 1. Observationstyper — forslag til faglig beslutning

Start med højst to kandidater:

1. **Pitch/noteafvigelse:** sammenligning af identificerede performance-noter med immutable nodegrundlag inden for en passage.
2. **Rytmisk onset-afvigelse:** sammenligning af performance-onsets med forventede onset-positioner, kun når score-/beatmapping er tilstrækkeligt stabil.

**Tempo som samlet passageobservation** udskydes fra første benchmark, indtil beat-grid og PM2S' stabilitet er dokumenteret. Det kan tilføjes som separat observationstype med egen labeldefinition og go/no-go.

For hver godkendt type udfyldes før datasættets test-split åbnes:
- musikalsk betydning og formulering, som læreren må se,
- præcis positiv/negativ/ambig labeldefinition,
- pitch-, onset- og eventuelle offsettolerancer,
- hvilke performance-/scoreevents der kan matches,
- nødvendige evidensfelter og passageanker,
- kendte out-of-domain-forhold,
- konsekvensen af falsk positiv og falsk negativ,
- regel for abstention.

Ingen kandidat bliver godkendt alene ved at være teknisk målbar.

## 2. Datasæt og annotation

- Optagelser skal være lovligt indsamlet og have dokumenteret behandlingsgrundlag, rettigheder og retention.
- Hver optagelse skal have reference-MIDI, som beskriver **det faktisk spillede**; nodearkets tilsigtede MIDI er ikke ground truth for elevens performance.
- Annotation udføres eller kontrolleres uafhængigt af mindst én kvalificeret annotatør; uenighed/ambiguitet markeres eksplicit.
- Alle optagelser fra samme performer placeres i præcis ét af train/validation/test.
- Repertoire, niveau, instrument, optageenhed, rum/støj, tempo, akkorder, pedal og optageafstand registreres som relevante undergrupper.
- Test-sættet låses før endelig threshold-beslutning og må ikke bruges til tuning.

Datasætstørrelse fastlægges ud fra ønsket præcision i usikkerhedsintervaller og antal uafhængige performere – ikke et vilkårligt minimum af noter.

## 3. Målinger

Rapportér pr. observationstype, samlet og for kritiske undergrupper:

| Måling | Definition / formål |
|---|---|
| Note precision / recall / F1 | Kvalitet af transskriptionsmatch mod reference |
| False-positive rate | Hvor ofte systemet påstår en afvigelse, der ikke findes |
| False-negative rate | Hvor ofte en reel afvigelse overses |
| Onset-/offset-fejl | Timingnøjagtighed i millisekunder eller beatfraktion |
| Evidensdækning | Andel af relevante fund/events med komplet kildeproveniens |
| Abstention rate | Andel af tilfælde, hvor systemet korrekt undlader en påstand |
| Brier score / ECE | Kalibrering af sandsynligheder, kun efter korrekt label- og split-protokol |
| Cluster-bootstrap interval | Usikkerhed beregnet på performer-niveau, ikke som om noter var uafhængige |

Rå CRF-marginaler må kun rapporteres som diagnostiske features. De må ikke omtales som confidence eller sammenlignes med en sandsynlighedsgrænse, før kalibreringen er valideret.

## 4. Tærskelregister — udfyldes og låses før test

| Beslutning | Godkendt værdi | Begrundelse / ejer |
|---|---|---|
| Pitch-match tolerance | Ikke fastlagt | Faglig ejer skal fastlægge |
| Onset-match tolerance | Ikke fastlagt | Faglig ejer skal fastlægge |
| Offset-match tolerance | Ikke fastlagt | Faglig ejer skal fastlægge |
| Minimum precision pr. type | Ikke fastlagt | Risikoanalyse + lærerreview |
| Minimum recall pr. type | Ikke fastlagt | Risikoanalyse + lærerreview |
| Maksimal falsk-positiv-rate | Ikke fastlagt | Falsk elevrettelse er højrisiko |
| Minimum evidensdækning | Ikke fastlagt | Teknisk/faglig ejer |
| Kalibreringsmål og interval | Ikke fastlagt | Statistisk metode skal godkendes |
| Maksimal timingfejl | Ikke fastlagt | Faglig ejer skal fastlægge |
| Maksimal acceptabel abstention | Ikke fastlagt | Afvejning af sikkerhed og nytte |
| Kritiske undergrupper | Skal navngives | Faglig ejer + dataansvarlig |
| Test-split låst dato/hash | Ikke fastlagt | Benchmarkansvarlig |

Tærskler underskrives/versioneres før test-sættet åbnes. Efter testresultaterne er set, må tærskler ikke justeres; ændringer kræver ny protokolversion og et nyt urørt testsæt.

## 5. Go/no-go-beslutning

**GO til lærerreview** kræver alle følgende:
- Datasæt, ground truth, performer-split og provenance er godkendt.
- Transskriptionskvalitet opfylder de fastlåste krav på samlet datasæt og kritiske undergrupper.
- Falske positive er under den godkendte risikogrænse.
- Kalibrering og usikkerhedsintervaller er acceptable, og evidensdækning er tilstrækkelig.
- Out-of-domain, manglende evidens, ustabil beat-grid og tvetydig mapping giver abstention.
- Blindet lærerreview bekræfter, at observationerne er forståelige og musikalsk meningsfulde.
- Runtime, checkpoint, evaluator, manifest og rapport er reproducerbare.

**GO til elevrettet feedback** kræver derudover:
- separat pædagogisk og produktmæssig godkendelse,
- evidensbundet Mistral-forslag,
- lærerens eksplicitte godkendelse,
- adgangs-, GDPR- og driftsgates bestået.

**NO-GO** hvis et kritisk krav fejler, datagrundlaget er utilstrækkeligt, eller resultatet kun ser godt ud samlet men fejler i en vigtig undergruppe. Worker forbliver i abstention-mode.

## 6. Resultatrapport — udfyldes efter benchmark

- Protokolversion:
- Datasætmanifest SHA-256:
- Antal uafhængige performere pr. split:
- Antal optagelser pr. split:
- Transkun commit/checkpoint/checksum:
- PM2S commit/checkpoint/checksum:
- Runtime/container-version:
- Evaluator-version:
- Resultater pr. observationstype:
- Resultater pr. kritisk undergruppe:
- Cluster-bootstrap-intervaller:
- Fejlanalyse:
- Blindet lærerreview:
- Afvigelser fra protokollen:
- Beslutning: **IKKE KØRT / NO-GO / GO TIL LÆRERREVIEW**
- Godkendere og dato:

Indtil rapporten er udfyldt og godkendt, er status **IKKE KØRT**. Syntetiske fixtures og Compose E2E beviser runtimeintegration og sikker abstention – ikke musikalsk nøjagtighed.
