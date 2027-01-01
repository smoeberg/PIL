# ADR 0004: Muse, Mistral AI og empirisk læringsloop

- **Status:** Delvist implementeret – bridge, worker og runtime-kontrakter findes; teknisk, juridisk og pædagogisk validering åbner
- **Dato:** 2026-12-06

## Kontekst

Pil skal forbinde elevens faktiske klaverspil med nodegrundlag og lærerens undervisningsintention. Systemet skal desuden forbedre kvaliteten af feedback gennem systematisk opsamling og evaluering af erfaringer.

## Beslutning / arbejdsretning

- Muse er Pils samlede analysepipeline for lydforståelse, ikke en tilfældig udskiftelig analyse-worker.
- **Muse er navnet på Pil's samlede analysepipeline, ikke et enkelt eksternt produkt.** Pipelinen består af tre åbne projekter: [Demucs](https://github.com/adefossez/demucs) (valgfri kildeseparator for støjfyldte optagelser – klaverseparation er eksperimentel og skal kvalitetsdokumenteres før brug), [Transkun V2](https://github.com/Yujia-Yan/Transkun) (klavertransskription: lyd → performance-MIDI) og [PM2S](https://github.com/cheriell/PM2S) (performance-MIDI → score-repræsentation). Navnet må ikke forveksles med MusE-sequenceren, et selvstændigt DAW-projekt uden relation til Pil. Se detaljer og valideringskrav i [SYSTEMARKITEKTUR.md, afsnit 5](../SYSTEMARKITEKTUR.md#5-muse-pipelinen).
- Muse integreres gennem en afgrænset runtime/bridge. Koden i alle tre pipelinerepos er MIT-licenseret; licens og tilgængelighed for de konkrete modelvægte (særligt PM2S' checkpoints) verificeres i POC'en, ligesom versionsstabilitet. Outputkontrakten for observationer (kind-vokabular, ankre, konfidens med afstå-regel) er specificeret i [Muse-integration: analysekontrakt](../architecture/muse-integration.md).
- Pil ejer den musikalske og pædagogiske kontekst: nodeversion, forventede events, passage, tempo, lærerens instruktioner og elevens progression.
- Mistral AI bruges som fortolknings- og dialogkomponent via en adapter. Mistral modtager strukturerede observationer og nødvendig kontekst; den skal ikke gætte på rå lyd eller erstatte Muse.
- Pil Empirical Learning opsamler kvalitetssikrede hændelser, feedback, lærerrettelser og efterfølgende resultater.
- Første forbedringsmekanisme er retrieval fra et evalueret videnslag. Automatisk online-læring eller automatisk modeltræning indgår ikke i første version.

## Implementeringsstatus

PR #54 og #55 er merged, og PIL har nu en API-nøglebeskyttet bridge, en TypeScript-worker og isolerede Transkun V2-/PM2S-runtimes. Den aktuelle pipeline afstår fra musikalske observationer, fordi kalibreret note-confidence og event-mapping ikke er valideret. Teknisk implementering er derfor ikke det samme som godkendt musikalsk feedback; issue #57, #59 og #61 forbliver åbne.

## Datagrundlag og kvalitet

Hver AI-fortolkning bør kunne spores til Muse-job, modelversion, prompt-/instruktionsversion, nodeversion, passageanker og de observationer, den bygger på. Feedback skal kunne afstå fra vurdering ved lav sikkerhed eller utilstrækkelig evidens.

## Databeskyttelse

Elevoptagelser og øvehistorik er personoplysninger. Rå lyd er ikke automatisk træningsdata. Formål, behandlingsgrundlag, retention, adgang, pseudonymisering, sletning og eventuel databehandleraftale skal afklares før pilot. Kun nødvendige oplysninger sendes til eksterne AI-tjenester.

## Konsekvenser

- Tydelig ansvarsdeling mellem lytning (Muse), undervisningskontekst (Pil), fortolkning (Mistral) og empirisk evaluering (Pil).
- Mistral kan udskiftes uden at omskrive Pils domæne.
- Empiri kan forbedre prompts/retrieval og danne grundlag for senere kontrolleret modeludvikling.
- Kræver versionsstyring, evalueringsdatasæt, samtykke-/informationsprocesser og governance.
- Beslutningen alene implementerer ikke Muse-pipelinen eller Mistral-service. Nuværende implementering er delvis, og produktionsbrug kræver de åbne validerings- og governance-krav.
