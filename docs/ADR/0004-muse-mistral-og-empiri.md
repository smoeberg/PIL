# ADR 0004: Muse, Mistral AI og empirisk læringsloop

- **Status:** Foreslået – kræver teknisk, juridisk og pædagogisk validering
- **Dato:** 2026-12-06

## Kontekst

Pil skal forbinde elevens faktiske klaverspil med nodegrundlag og lærerens undervisningsintention. Systemet skal desuden forbedre kvaliteten af feedback gennem systematisk opsamling og evaluering af erfaringer.

## Beslutning / arbejdsretning

- Muse er den centrale lytte- og transskriptionsmotor i Pils lydforståelse. Den skal ikke sidestilles med en tilfældig udskiftelig analyse-worker.
- Muse er Pils interne betegnelse for den samlede lydanalyse-pipeline, sammensat af tre open source-projekter:
  - [Demucs](https://github.com/adefossez/demucs) (MIT) – kildeseparator, der adskiller klaversporet fra baggrundslyd.
  - [Transkun V2](https://github.com/Yujia-Yan/Transkun) (MIT) – automatisk klavertransskription: lyd → performance-MIDI.
  - [PM2S](https://github.com/cheriell/PM2S) (MIT) – performance-MIDI → nodeagtig repræsentation, så observationer kan sammenholdes med nodeversionen og passageankrene.
- Muse integreres gennem en afgrænset runtime/bridge; den konkrete outputkontrakt er beskrevet i `docs/architecture/muse-integration.md`. Versioner, ydelse og outputkvalitet skal valideres på reelle klaveroptagelser; licenserne er verificeret mod projekternes repositories (MIT, tjekket 2026-12-15).
- Pil ejer den musikalske og pædagogiske kontekst: nodeversion, forventede events, passage, tempo, lærerens instruktioner og elevens progression.
- Mistral AI bruges som fortolknings- og dialogkomponent via en adapter. Mistral modtager strukturerede observationer og nødvendig kontekst; den skal ikke gætte på rå lyd eller erstatte Muse.
- Pil Empirical Learning opsamler kvalitetssikrede hændelser, feedback, lærerrettelser og efterfølgende resultater.
- Første forbedringsmekanisme er retrieval fra et evalueret videnslag. Automatisk online-læring eller automatisk modeltræning indgår ikke i første version.

## Datagrundlag og kvalitet

Hver AI-fortolkning bør kunne spores til Muse-job, modelversion, prompt-/instruktionsversion, nodeversion, passageanker og de observationer, den bygger på. Feedback skal kunne afstå fra vurdering ved lav sikkerhed eller utilstrækkelig evidens.

## Databeskyttelse

Elevoptagelser og øvehistorik er personoplysninger. Rå lyd er ikke automatisk træningsdata. Formål, behandlingsgrundlag, retention, adgang, pseudonymisering, sletning og eventuel databehandleraftale skal afklares før pilot. Kun nødvendige oplysninger sendes til eksterne AI-tjenester.

## Konsekvenser

- Tydelig ansvarsdeling mellem lytning (Muse), undervisningskontekst (Pil), fortolkning (Mistral) og empirisk evaluering (Pil).
- Mistral kan udskiftes uden at omskrive Pils domæne.
- Empiri kan forbedre prompts/retrieval og danne grundlag for senere kontrolleret modeludvikling.
- Kræver versionsstyring, evalueringsdatasæt, samtykke-/informationsprocesser og governance.
- Muse-pipeline og Mistral-service er ikke implementeret alene ved denne beslutning.
