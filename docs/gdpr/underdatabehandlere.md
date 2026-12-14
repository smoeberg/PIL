# Underdatabehandlere

- **Status:** Levende liste. Rækker med "Valgt: ej endnu" skal låses, før piloten starter, og listen skal godkendes af den dataansvarlige (kommunen) som bilag til [databehandleraftalen](databehandleraftale-udkast.md).

| Tjeneste | Underleverandør | Formål | Data der behandles | Lokalisation | Status |
| --- | --- | --- | --- | --- | --- |
| Applikationshosting (API + web) | [ej valgt] | Drift af Pil's servere | Alle kategorier (databaseindhold, filer, logs) | Krav: EU/EØS | **Valgt: ej endnu** (blokerer for pilot) |
| Database (PostgreSQL) | [som hosting] | Lagring af alle data | Alle kategorier | EU/EØS | **Valgt: ej endnu** |
| Objektlager til lyd/noder | [ej valgt] | Privat lagring af lydoptagelser og nodefiler | Lydoptagelser, nodefiler | EU/EØS | **Valgt: ej endnu** |
| Backup | [som hosting] | Daglig backup af database + filer | Alle kategorier | EU/EØS | **Valgt: ej endnu** |
| AI-fortolkning (når aktiveret) | Mistral AI | Fortolkning af **strukturerede observationer** til feedback-forslag | Strukturerede musikalske observationer, læringsmål-kontekst. **Ingen rå lyd, ingen navne, ingen fritekst** | [EU-dataservice – verificeres] | **Valgt: ej endnu** – aktiveres kun efter aftale |
| Lydanalyse (når aktiveret) | [Muse – egen worker eller hosted] | Signalanalyse af lyd til observationer | Lydoptagelser (analyse in-house hvis worker er selv-hostet) | [afhænger af drift] | **Valgt: ej endnu** |
| E-mail-udsendelse (invitationer) | [ej valgt] | Invitationer til relationer | Navn, e-mail | EU/EØS | **Valgt: ej endnu** (kan i første version undlades – invitation via delt kode/link) |
| Kildekontrol / CI | GitHub (GitHub Actions) | Udvikling, ikke drift af persondata | Ingen persondata i drift; CI bruger syntetiske testdata | USA (EU Data Boundary verificeres) | Kun udviklingsmiljø – ikke drift. Bevidst: **ingen** rigtige elevdata i repo, test eller logs (`.pil-audio/` og `.pil-sources/` er git-ignoreret) |

## Principper for listen

1. **Data-minimering i kæden:** Mistral ser kun strukturerede observationer (taktpunkter, konfidens, målkontekst) – aldrig lyd, navne eller fritekst (ADR 0004). Muse-workeren, hvis den self-hostes, er ikke en underdatabehandler i juridisk forstand, men en del af databehandlerens teknologi.
2. **EU/EØS som udgangspunkt:** enhver tredjelandsoverførsel (fx USA) skal dokumenteres med adekvathedsvurdering, før den tages i brug.
3. **Én liste, én sandhed:** når driftsvalgene træffes (Fase 2 "Drift"), udfyldes denne liste, versioneres og vedhæftes som bilag A til databehandleraftalen. Kommunikations-/varsleringsregler (30 dage, indsigelsesret) står i aftalen § 6.
4. **Ingen rigtige data i udvikling:** seed- og testdata er syntetiske (`*.example.test`, `*.test.test`); CI kører mod tom database + seed.
