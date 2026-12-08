# Pil – Piano Learning

Pil er en online læringsplatform, der forbinder klaverundervisningen med elevens selvstændige øvning mellem lektionerne.

## Den centrale arbejdsgang
1. Læreren vælger eller importerer noder.
2. Læreren markerer passager og angiver hånd, tempo, fokus og øvemål.
3. Læreren knytter reference-lyd til lektien.
4. Pil omsætter instruktionerne til en trinvis øveplan.
5. Eleven lytter, øver, optager sig selv og registrerer status.
6. Muse analyserer elevens klaverspil; Pil sammenholder analysen med node- og undervisningskonteksten.
7. Mistral AI hjælper med at fortolke resultater og formulere feedback.
8. Pil opsamler empiri om feedback, øvehandlinger og dokumenteret udvikling.

## Niveau- og progressionsmodel
Pil bruger en otte-trins klaverfaglig niveaumodel inspireret af den offentligt beskrevne EPTA-gradsstruktur. Eleven har et aktuelt niveau og arbejder mod det næste. Hvert niveau består af fagområder som skalaer/teknik, etuder, repertoire, bladspil, sammenspil, hørelære og teori. Læreren vælger konkrete skalaer, øvelser og stykker; Pil følger progressionen pr. fagområde og viser næste læringsmål.

**Progression godkendes altid af læreren.** AI'en analyserer elevens optagelser, øvehistorik og svar på spørgsmål og viser læreren en foreløbig, evidensbaseret progressionsvurdering. Læreren kan godkende, afvise eller bede om mere dokumentation. Eleven ser kun den progression og de mål, læreren har godkendt. Programmet visualiserer progressionen – det træffer ikke den pædagogiske afgørelse.

Dette er Pils egen lærings- og progressionsfunktion – ikke EPTA-certificering, officiel prøveadministration eller en teknisk EPTA-integration. Se [niveau- og progressionsmodellen](docs/pedagogy/eight-level-progression.md).

## Progressionsbackend

Datamodellen for Pils otte niveauer, fagområder, læringsmål, elevprofiler, evidens, AI-vurderinger og lærerbeslutninger ligger i Prisma-schemaet. PostgreSQL-migrationen opretter de tilhørende tabeller. API-ruterne er forberedt til at blive monteret med en betroet autentificeringsfunktion og et Prisma-repository. Elevens læseprojektion indeholder ikke AI-forslag; lærerens projektion indeholder AI-vurderinger og evidens. Serverens loginintegration er endnu ikke implementeret, så ruterne er ikke aktiveret i standardserveren.

Se [ADR 0006 – Datamodel og API for progression](docs/ADR/0006-datamodel-og-api-for-progression.md).

## Pils intelligens
- **Muse:** central lytte- og transskriptionsmotor.
- **Pil:** ejer noder, musikalsk struktur, undervisningskontekst, adgang og pædagogiske regler.
- **Mistral AI:** fortolker strukturerede observationer via en adapter.
- **Pil Empirical Learning:** opsamler og evaluerer erfaringer; første version bruger kvalitetssikret viden/retrieval, ikke automatisk modeltræning.

## Brugeroplevelser
- [Lærerens arbejdsplads](docs/ux/teacher-experience.md)
- [Elevens øverum](docs/ux/student-experience.md)

## Musikalske materialer
En lektie kan indeholde noder, undervisningsnoter, reference-lyd og elevoptagelser. Reference-lyd og elevoptagelser er separate aktiver med forskellige rettigheder, adgangsregler og retention.

## Grundprincipper
- Uni-Login er loginfundament i relevante skolekontekster; Pil ejer autorisationen.
- Musicalion er en mulig nodekilde under forudsætning af skriftlig afklaring af vilkår.
- MusicXML/MXL-import skal fungere uafhængigt af Musicalion; PDF/OMR er kontrolleret fallback.
- Musikalske markeringer knyttes til stabile musikalske koordinater, ikke skærmpixels.
- Lyd- og AI-feedback er vejledende og skal kunne afstå fra vurdering ved lav sikkerhed.
- Elevoptagelser er ikke automatisk træningsdata.

## Teknisk fundament
- Web: Next.js og React med TypeScript.
- API: Fastify og TypeScript.
- Data: PostgreSQL og Prisma.
- Workspace: pnpm.
- CI: GitHub Actions.
- Muse-bridge og lydbehandling forventes Python-baseret, men skal valideres.
- Objektlager, jobkø, hosting og Mistral-driftsform er ikke endeligt valgt.

## Første webprototype

Webprototypen indeholder en indgangsside samt to rollebaserede visninger:
- `/teacher` – lærerens arbejdsplads med elevoversigt, fokusområder og en lokal lektiekladde.
- `/student` – elevens øverum med dagens opgaver, niveauprogression og refleksion.

Visningerne bruger bevidst eksempeldata og lokal komponenttilstand. Login, API-/databasepersistens, rigtige noder, reference-lyd, optagelser og Muse-analyse er endnu ikke forbundet.

## Lokal udvikling
Forudsætter Node.js 22+, pnpm 10+ og Docker.

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm --filter @pil/database seed
pnpm dev:api
```

I en separat terminal:

```bash
pnpm dev:web
```

API'ets health endpoint: `http://localhost:4000/health`  
Webklient: `http://localhost:3000`  
Lærerportal: `http://localhost:3000/teacher`  
Elevportal: `http://localhost:3000/student`

## Dokumentation
- [Produkt- og løsningskoncept](docs/PIL-LOESNINGSSKITSE.md)
- [Systemarkitektur – fundament](docs/SYSTEMARKITEKTUR.md)
- [System context](docs/architecture/system-context.md)
- [Containerarkitektur](docs/architecture/container-architecture.md)
- [Dataflows](docs/architecture/dataflows.md)
- [Domænemodel og datagrundlag](docs/DOMAENEMODEL.md)
- [Niveau- og progressionsmodel](docs/pedagogy/eight-level-progression.md)
- [ADR 0005 – Lærerens godkendelse af progression](docs/ADR/0005-laerer-godkender-progression.md)
- [ADR 0006 – Datamodel og API for progression](docs/ADR/0006-datamodel-og-api-for-progression.md)
- [Lærerens arbejdsplads](docs/ux/teacher-experience.md)
- [Elevens øverum](docs/ux/student-experience.md)
- [ADR 0001 – Modulær monolit](docs/ADR/0001-modulaer-monolit.md)
- [ADR 0002 – Teknologistak](docs/ADR/0002-teknologistak.md)
- [ADR 0003 – Musikalske passageankre](docs/ADR/0003-format-for-musikalske-passageankre.md)
- [ADR 0004 – Muse, Mistral og empiri](docs/ADR/0004-muse-mistral-og-empiri.md)

## Projektstatus
Repositoryet indeholder et første teknisk skelet, et arkitekturgrundlag og en første webprototype af lærer- og elevoplevelsen. Webvisningerne er endnu ikke forbundet til login eller database og anvender kun eksempeldata. API'et har første læseendpoints for niveaukataloget: `GET /levels` og `GET /levels/:level`. Muse, Mistral, lydlagring, empirisk læring og eksterne integrationer er endnu ikke implementeret. Tekniske, juridiske, licensmæssige og pædagogiske forhold skal valideres før pilot og produktionsbrug.
