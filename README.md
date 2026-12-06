# Pil – Piano Learning

Pil er en online læringsplatform, der forbinder klaverundervisningen med elevens selvstændige øvning mellem lektionerne.

## Den centrale arbejdsgang
1. Læreren vælger noder fra Musicalion eller importerer egne MusicXML/MXL-filer.
2. Læreren markerer passager og angiver hånd, tempo, fokus og øvemål.
3. Pil omsætter instruktionerne til en trinvis øveplan.
4. Eleven øver i en samlet node- og øveplansvisning.
5. Eleven registrerer øvning og kan få vejledende feedback fra lydanalyse.
6. Læreren får overblik før næste lektion.

## Grundprincipper
- **Uni-Login:** Elever og lærere i skolesammenhæng logger ind via Uni-Login. Ingen særskilt forældrekonto er en del af grundmodellen.
- **Roller og relationer:** Adgang styres af roller, organisationstilknytning og aktive undervisningsrelationer.
- **Musicalion:** Primær nodekilde, forudsat at integrations- og licensvilkår tillader den planlagte brug.
- **Åbne importveje:** MusicXML/MXL fra egne kilder skal fungere uafhængigt af Musicalion. PDF/OMR er en kontrolleret fallback.
- **Musikalske koordinater:** Markeringer knyttes til takt, slag, stemme og nodeidentitet – ikke skærmpixels.
- **Originalen bevares:** Kildematerialet er uforanderligt; musikalsk struktur og undervisningsdata ligger separat.
- **Online-first:** Internetadgang er en forudsætning i første version.
- **Lydanalyse er vejledende:** Systemet skal kunne afstå fra feedback, når sikkerheden er for lav.

## Teknisk fundament
- Web: Next.js og React med TypeScript.
- API: Fastify og TypeScript.
- Data: PostgreSQL og Prisma.
- Workspace: pnpm.
- CI: GitHub Actions.
- Senere analysekomponenter: separate workers, forventeligt Python-baserede.

Teknologivalgene er første arbejdsbeslutninger og skal valideres med proof-of-concepts. Uni-Login, Musicalion, nodevisning, OMR og lydanalyse er endnu ikke implementeret.

## Lokal udvikling
Forudsætter Node.js 22+, pnpm 10+ og Docker.

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm db:generate
pnpm dev:api
```

I en separat terminal:

```bash
pnpm dev:web
```

API'ets health endpoint: `http://localhost:4000/health`  
Webklient: `http://localhost:3000`

## Dokumentation
- [Produkt- og løsningskoncept](docs/PIL-LOESNINGSSKITSE.md)
- [Systemarkitektur – fundament](docs/SYSTEMARKITEKTUR.md)
- [Domænemodel og datagrundlag](docs/DOMAENEMODEL.md)
- [ADR 0001 – Modulær monolit](docs/ADR/0001-modulaer-monolit.md)
- [ADR 0002 – Teknologistak](docs/ADR/0002-teknologistak.md)

## Projektstatus
Repositoryet er i etableringsfasen. Der findes et første teknisk skelet, men endnu ingen produktionsfunktionalitet. Integrationer, databeskyttelse, licenser og teknologivalg skal valideres før pilot og produktionsbrug. Projektet er ikke-kommercielt i denne fase.
