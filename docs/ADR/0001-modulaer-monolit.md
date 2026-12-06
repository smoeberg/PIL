# ADR 0001: Modulær monolit som startarkitektur

- **Status:** Foreslået
- **Dato:** 2026-12-06

## Kontekst
Pil er i en tidlig fase uden dokumenteret skaleringsbehov eller separate driftsteams.

## Beslutning
Start med en modulær backend-applikation og separate worker-processer til tunge jobs som OMR og lydanalyse. Domænegrænser og adaptere holdes eksplicitte.

## Konsekvenser
- Enkel deployment og lokal udvikling.
- Domænegrænser kan testes uden distribueret kompleksitet.
- Senere udskillelse er mulig, hvis belastning eller ejerskab begrunder det.
- Microservices og event-bus indføres ikke uden konkret behov.
