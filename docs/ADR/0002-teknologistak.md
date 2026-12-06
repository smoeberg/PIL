# ADR 0002: Første teknologistak

- **Status:** Foreslået – kræver proof-of-concept
- **Dato:** 2026-12-06

## Arbejdsforslag
- pnpm workspaces og TypeScript.
- Next.js/React til webklient.
- Fastify til API.
- PostgreSQL og Prisma.
- Python-worker til senere musik-/lydanalyse.
- GitHub Actions til CI.

## Begrundelse
En sammenhængende TypeScript-stack til webproduktet, mens Python-baseret signalbehandling kan isoleres.

## Forbehold
- Versionsnumre og dependency-kompatibilitet skal valideres ved installation.
- OpenSheetMusicDisplay skal afprøves med reelle MusicXML-filer og passageankre.
- Uni-Login og Musicalion skal afprøves i godkendte testmiljøer.
- Hosting, databehandlerforhold og region er endnu ikke valgt.
