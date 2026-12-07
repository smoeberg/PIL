# ADR 0005 – Læreren godkender progression

- **Status:** Accepteret produkt- og arkitekturprincip
- **Dato:** 2026-12-07

## Kontekst
Pil bruger AI til at analysere elevens klaverspil og hjælpe læreren med at følge elevens udvikling. Analysegrundlaget kan omfatte elevens egne optagelser, Muse-observationer, øvehistorik og elevens svar på faglige eller refleksive spørgsmål.

En automatisk AI-vurdering er usikker og kan ikke stå alene som pædagogisk afgørelse. Elevens gældende progression skal derfor være adskilt fra maskinens foreløbige vurdering.

## Beslutning
**Pil visualiserer progressionen; det er alene læreren, der kan godkende den.**

Der findes to adskilte statusspor:

1. **AI-analyseret progression – lærerens visning.** Pil samler AI'ens foreløbige vurdering pr. fagområde og læringsmål. Den viser evidens, fx relevante elevoptagelser, musikalske observationer, øvehistorik og svar på spørgsmål, samt konfidens, usikkerhed og model-/prompt-/pipelineversioner.
2. **Lærer-godkendt progression – elevens visning.** Eleven ser kun den progression, som læreren eksplicit har godkendt: opnåede mål, aktuelle fokusområder og næste læringsmål. AI-forslag, interne scorer og uafklarede vurderinger vises ikke som gældende progression.

Læreren kan godkende, afvise, rette eller udsætte et AI-forslag og bede om mere evidens. Niveauskift kræver en særskilt, eksplicit lærerbeslutning.

AI'en må aldrig selv godkende et mål, erklære eleven bestået eller ændre elevens godkendte niveau. Gennemførte opgaver og høje AI-scorer er heller ikke automatisk kompetencebevis.

## Konsekvenser
- AI-forslag og lærerbeslutninger gemmes separat og kan spores over tid.
- En lærerbeslutning registrerer mindst aktør, tidspunkt, mål/status, afgørelsestype og eventuel begrundelse.
- Elevens progression opdateres først efter lærerens godkendelse.
- Lærerens visning gør evidens og usikkerhed tilgængelig.
- Systemet kan afstå fra at foreslå en konklusion ved lav konfidens eller utilstrækkelig evidens.
- AI-analyse og løbende øvefeedback er adskilt fra formel progressionsgodkendelse.

## Fravalg
- Automatisk niveauflytning baseret på Muse-/Mistral-score.
- At vise AI-estimeret status til eleven som lærer-godkendt.
- At behandle én optagelse eller gennemført lektie som tilstrækkeligt bevis for varig kompetence.

## Implementeringsnote
Dette er et bindende produkt- og arkitekturprincip. Den nuværende webprototype anvender eksempeldata og lokal tilstand; adskillelsen skal implementeres i datamodel, API, adgangskontrol og brugerflader, før funktionen er operationel.
