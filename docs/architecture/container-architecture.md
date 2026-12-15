# Containerarkitektur – Pil

**Status:** Målbillede og teknologikandidater. Ikke alle komponenter er implementeret eller valgt.

## Arkitekturens fire intelligens- og datalag

1. **Muse – lytteforståelse:** central motor for at omsætte elevens klaverlyd til musikalske hændelser.
2. **Pil – musikalsk og undervisningsmæssig kontekst:** nodeversion, normaliseret musikstruktur, lærerens markeringer, reference-lyd, lektie og elevens historik.
3. **Mistral AI – fortolkning og dialog:** fortolker udvalgte, strukturerede observationer i kontekst og formulerer forklaringer og forslag.
4. **Pil Empirical Learning – empiri og evaluering:** opsamler kvalitetssikrede hændelser og resultater, undersøger hvad der virker og stiller relevant, godkendt viden til rådighed for Mistral.

Muse er ikke en løs analyse-plugin i produktkonceptet. Muse er den centrale lyttekomponent. Den konkrete integrationsform skal dog valideres mod Muse-projektets aktuelle kode, licens og tekniske grænseflader.

## Komponenter

| Område | Ansvar | Teknisk placering/status |
|---|---|---|
| Webklient | Lærer- og elevoplevelse, nodevisning, lydafspiller og optagelse | Next.js/React; OSMD-kandidat kører i browseren |
| Pil API | Identitet, autorisation, domæneflows og orchestration | Fastify/TypeScript, eksisterende skelet |
| Musikalsk domæne | Nodeversioner, events, musikalske ankre og undervisningslag | PostgreSQL/Prisma |
| Fil- og lydlager | Originale noder, reference-lyd, elevoptagelser og afledte filer | Privat S3-kompatibelt objektlager; leverandør ikke valgt |
| Muse runtime/bridge | Kører Muse-pipelinen og returnerer strukturerede node-events | Python-service/worker er integrationsforslag; kræver validering |
| Muse-pipeline | [Demucs](https://github.com/adefossez/demucs), [Transkun V2](https://github.com/Yujia-Yan/Transkun) og [PM2S](https://github.com/cheriell/PM2S) som beskrevet i Muse-konceptet | Underkomponenter i Muse-pipelinen (alle tre MIT-licenserede, tjekket 2026-12-15); versioner/ydelse skal verificeres på reelle optagelser |
| Mistral-adapter | Sender afgrænset kontekst, håndterer struktureret output og fejl | Pil-backend; Mistral er ekstern service eller mulig senere selvhostet model |
| Empirical Learning Engine | Hændelsesopsamling, måling, evaluering, aggregering og vidensgrundlag | Pil-ejet domænemodul; første version regel-/analysebaseret |
| Joborkestrering | Kø, retries, status og behandling af lydjobs | PostgreSQL-kø eller Redis/RabbitMQ-kandidat; ikke valgt |
| Drift/monitorering | Logs, metrics, alarmer og audit | Leverandør og open source-stack ikke valgt |

## Containerdiagram

```mermaid
flowchart TB
  subgraph Clients[Klienter]
    Teacher[Lærer-web]
    Student[Elev-web]
    OSMD[Nodevisning og lydafspiller i browser]
    Teacher --> OSMD
    Student --> OSMD
  end

  subgraph Pil[Pil – egen platform]
    Web[Next.js webapp]
    API[Fastify API / modulær monolit]
    Domain[Musikalsk model og undervisningsdomæne]
    Audio[Audio Asset og Reference Audio]
    Empirical[Empirical Learning Engine]
    MistralAdapter[Mistral-adapter]
    Storage[(PostgreSQL)]
    Object[(Privat objektlager)]
    Queue[Jobkø]
    Web --> API
    API --> Domain
    Domain --> Storage
    API --> Audio
    Audio --> Object
    Audio --> Queue
    API --> MistralAdapter
    Domain --> Empirical
    Empirical --> Storage
    Empirical --> MistralAdapter
  end

  subgraph OpenSource[Open source – driftet/orkestreret af Pil]
    MuseBridge[Muse Python bridge / worker]
    MusePipeline[Muse pipeline: Demucs → Transkun V2 → PM2S]
    Queue --> MuseBridge
    MuseBridge --> MusePipeline
    MusePipeline --> API
  end

  subgraph External[Eksterne services]
    Musicalion[Musicalion]
    Mistral[Mistral AI]
  end

  API <--> Musicalion
  MistralAdapter <--> Mistral
```

## Vigtige grænser

- **Muse vs. Mistral:** Muse producerer musikalske observationer; Mistral fortolker dem i en undervisningskontekst. Mistral må ikke opfinde, hvad eleven spillede.
- **Pil vs. Mistral:** Pil ejer data, adgang, pædagogiske regler og feedbackens livscyklus. Mistral er en fortolkningsleverandør bag adapter.
- **Empiri vs. modeltræning:** Opsamling af empiri betyder ikke automatisk træning af Mistral. Først bygges et evalueret videnslag/retrieval-flow; modeltræning kræver særskilt beslutning og godkendte data.
- **Reference-lyd vs. elevoptagelse:** De er forskellige aktivtyper med forskellige ejere, formål, adgangsregler og retention.
- **Browser vs. server:** Nodevisning med OSMD er en browserkomponent; Muse og tunge lydjobs afvikles server-side/worker-side, hvis integrationen tillader det.

## Ikke fastlagt

Muse API/bridge, modelversioner, Mistral-model og driftsform, objektlager, jobkø, hostingregion, monitoring, licenser og databehandleraftaler kræver proof-of-concept og afklaring.
