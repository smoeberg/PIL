# Score-performance alignment v1

**Status:** Første, afgrænsede tekniske comparator. Ikke produktionsklar automatisk feedback og ikke en fuld klaver-polyfoni-aligner.

## Formål

Sammenhold ét forventet, monofontisk score-staff/voice-forløb med en transskriberet performance-eventsekvens. Resultater peger på MusicXML-event-ID'er fra den præcise immutable PieceVersion; de bruger aldrig OSMD/SVG-koordinater.

## Kontrakt

Implementeringen ligger i `apps/api/src/score-performance-alignment.ts`:

- Input score: normaliserede MusicXML-events, taktvarigheder, part/staff/voice og `effectivePitch`.
- Input performance: stabile event-ID'er, onset/varighed i rationelle kvartnode-beats, MIDI-pitch og Transkun/transskriptions-confidence.
- Output: monotone score↔performance-match, pitch-/timingafvigelser, manglende scoreevents og ekstra performanceevents.
- Matchingen bruger en deterministisk sekvensalignment med indsættelses-/udeladelsesomkostning og normaliseret onset-/varighedsafstand. Det er en første-pass heuristik, ikke en statistisk sandsynlighed eller kalibreret alignment-confidence.
- Under minimum transskriptions-confidence (standard 0,75) returneres `ABSTAINED` uden musikalske observationer.

## Sikkerhedsgrænser

V1 accepterer kun én monofonisk stemme ad gangen. Overlappende events/chords i samme valgte voice afvises med `ABSTAINED/AMBIGUOUS_POLYPHONY`. Scoreevents uden opløst `effectivePitch` og tie-kæder afvises eksplicit; de må ikke omfortolkes som rene enkelttoner. Score- og performance-pitch skal allerede være i samme transpositionskonvention. Instrumenttransponering, polyfonisk/hånd-separeret alignment, gentagelses-/formgenkendelse, tempo-/rubato-model, kalibrering og empirisk validering er ikke del af v1.

Der genereres ingen Mistral-tekst, ingen AI-feedback og ingen persistente AnalysisObservation-poster i denne leverance. API/worker-integration sker først, når eventkilden og versionsbindingen til score/elevrevision er defineret. Tre scorelag og elevens godkendelsesflow ændres ikke.

## Næste validering

Før denne comparator bruges i elevfeedback, skal den testes mod virkelige klaveroptagelser og Transkun/PM2S-output, udvides til akkorder/flere stemmer og få en valideret alignment-usikkerhedsmodel. Indtil da er dens output kun teknisk alignment-evidens for understøttede monofone forløb.
