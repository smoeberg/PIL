# Risikovurdering

- **Status:** Udkast – input til den dataansvarliges (kommunens) risikovurdering og [konsekvensvurdering](dpia-input.md)
- **Metode:** trussel → sandsynlighed × konsekvens for registrerede (børn) → eksisterende afbødning i Pil → evt. resthandling

Skala: Sandsynlighed og konsekvens angives Lav/Mellem/Høj. Risici vurderes **efter** eksisterende afbødninger ("rest-risiko").

| # | Risiko | S | K | Rest-vurdering | Eksisterende afbødning i Pil | Eventuel resthandling |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Uvedkommende får adgang til en børns lydoptagelser (fx via lækket link eller offentlig mappe) | Lav | Høj | **Mellem** | Filer i privat lagring (`.pil-audio`), aldrig statisk webindhold; adgang via JWT + delingsregler (PRIVATE/TEACHER/ASSIGNMENT); nøgler servergenererede | TLS + kryptering under hvile ved driftsvalg; adgangslogs |
| 2 | Elevs lydoptagelser bevares længere end nødvendigt | Lav | Mellem | **Lav** | `retentionUntil` (standard 90 dage) + purge-script; manuel sletning af aktiver; `DELETE /me` sletter egne optagelser | Kommunal beslutning om standard-retention (fx kortere for pilot) |
| 3 | Barnets data tilgås af en tidligere underviser efter relationens afslutning | Lav | Høj | **Lav** | ADR 0007: forholdet afsluttes → adgang stopper straks (tjek af `ACTIVE` på alle endpoints); højst én aktiv underviser håndhævet i databasen; underviserens egne bidrag bevares pseudonymt med ophav | Informationsmateriale til forældre om adgangsmodellen |
| 4 | Fritekstfelter (refleksioner, noter, feedback) indeholder følsomme oplysninger om barnet | Mellem | Mellem | **Mellem** | Platformen opfordrer ikke til helbredsdata; elevens noter er private; feedback-kladder er skjulte til de udgives | Vejledning til undervisere; evt. inputfiltrering |
| 5 | AI (Mistral) behandler flere data end nødvendigt eller genererer upassende vurdering af barnet | Lav | Høj | **Mellem** | ADR 0004: kun strukturerede observationer sendes; mennesker (elev/lærer) accepterer/justerer/afviser alle forslag; hver beslutning logges som `EmpiricalEvent`; broen er deaktiveret uden API-nøgle | AI-forordningsvurdering (færdiggørelseslisten); lærerens vejledning før AI (truffet beslutning) |
| 6 | Elever/undervisere logger hinandens konti eller rolleforvirring | Lav | Mellem | **Lav** | Rollegating (`useRoleGate`), dev-login kun i ikke-produktion med eksplicit tilvalg, 12-timers tokens, `authenticate` afviser ikke-`ACTIVE` brugere | **Implementeret:** magic link-login med engangstokens + HttpOnly-cookie (`pil.token`) i stedet for localStorage. Uni-Login er et fremtidigt valg |
| 7 | Bruteforce/automatiseret misbrug af API'et | Mellem | Mellem | **Lav** | Rate limiting 300/min globalt, 10/min på login; JSON-skemavalidering på alle endpoints | Overvågning/logning i drift (Fase 2 "Drift") |
| 8 | Børn under 13 samtykker uden forældremyndighedsindehavers samtykke | Mellem | Høj | **Høj indtil håndteret** | Platformen håndhæver ikke alder i dag | **Kommunen skal beslutte onboarding-flow** (forældresamtykke ved invitation) – skal på plads før pilot. Se [dpia-input.md](dpia-input.md) |
| 9 | Databrud hos en underdatabehandler (hosting/AI) | Lav | Høj | **Mellem** | Underdatabehandlerliste kun med godkendte leverandører; EU/EØS-krav; ingen rå lyd til AI | Aftaleklause om brudvarsel; driftsovervågning |
| 10 | Nodefiler med tredjeparts ophavsret lægges op og deles bredt | Lav | Lav (GDPR) / Mellem (ophavsret) | **Lav** | Retningslinjer: `rightsStatus` på nodeaktiver; kun stykkets skaber uploader | Klare brugerregler om kun egne/licenserede noder |
| 11 | Data (inkl. lyd) committes til det offentlige GitHub-repo | Lav | Høj | **Lav** | `.pil-audio/` og `.pil-sources/` git-ignoreret; CI bruger syntetiske data; seed bruger `*.example.test`-emails | Rutine: gennemgang af `git status` ved testkørsel (allerede kommunikeret) |
| 12 | Backup indeholder optagelser uden tilsvarende sletning | Mellem | Mellem | **Mellem** | Sletningsmodel dækker database + fillagring | Driftsvalg: backup med tilsvarende retention/slette-horison (Fase 2 "Drift") |

## Prioriteret restliste (før pilot)

1. **Onboarding med forældresamtykke** (risiko 8) – kommunal beslutning + teknisk flow (evt. simpelt: invitation accepteres kun efter samtykke-flag fra skolen).
2. **Kryptering under hvile og TLS** (risiko 1) – fastlægges med hosting- og objektlagervalg.
3. **Driftsovervågning og logning** (risici 7, 9) – Fase 2 "Drift".
4. **Backup-strategi med retention-overensstemmelse** (risiko 12) – Fase 2 "Drift".
