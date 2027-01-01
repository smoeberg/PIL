# GDPR: aftaler og vurderinger forud for piloten

Den kommunale musikskolen er **dataansvarlig** for behandlingen af elevernes personoplysninger. Pil er **databehandler** (og i sidste ende underleverandør til kommunen). Denne mappe indeholder de dokumenter, der skal på plads **før første optagelse og første rigtige elev**, og som skal fremsendes til kommunens databeskyttelsesrådgiver tidligt – gerne før pilotstart, ikke efter.

## Indhold

| Dokument | Formål | Status |
| --- | --- | --- |
| [Databehandleraftale (udkast)](databehandleraftale-udkast.md) | Udkast til aftale iht. GDPR art. 28 mellem kommunen (dataansvarlig) og Pil | Udkast – afstemmes med kommunens jurister |
| [Underdatabehandlere](underdatabehandlere.md) | Liste over underleverandører med formål, data og opbevaring | Levende liste – opdateres ved driftsvalg |
| [Risikovurdering](risikovurdering.md) | Risikoanalyse for behandlingen med eksisterende og planlagte afbødninger | Udkast – input til kommunens vurdering |
| [Input til konsekvensvurdering (DPIA)](dpia-input.md) | Struktureret input til kommunens forudgående konsekvensvurdering efter art. 35 | Udkast – børn, lyd og AI udløser sandsynligvis DPIA-pligt |
| [AI Act-forhåndsvurdering](ai-act-forhandsvurdering.md) | Teknisk vurdering af, om pil's AI-funktioner er højrisiko efter bilag III, med status pr. krav | Forhåndsvurdering – afklares juridisk før 2. dec. 2027 |

## Hvorfor konsekvensvurdering sandsynligvis er påkrævet

Datatilsynets og WP29's kriterier for, hvornår en DPIA er påkrævet, er opfyldt på flere punkter samtidig:

- **Sårbare datasubjekter:** piloten bruger børn fra en kommunal musikskole.
- **Innovativ teknologi:** brug af AI (Muse-lydanalyse og Mistral-fortolkning) til at vurdere elevers læringsudbytte – dette kan desuden være højrisiko-AI efter AI-forordningens bilag III (uddannelse), som vurderes separat (se færdiggørelseslisten).
- **Data af særlig følsom karakter i praksis:** lydoptagelser af børn er kendetegnet ved deres personlige natur, selv om de ikke er "særlige kategorier" efter art. 9.

## Hvad Pil allerede har indbygget (til brug i vurderingerne)

- Rollebaseret adgang via undervisningsrelationer; højst én aktiv underviser pr. elev, håndhævet i databasen (ADR 0007).
- Kortlevet JWT (12 timer), rate limiting, sikkerhedsheaders, afvisning af brugere der ikke længere er `ACTIVE`.
- Self-service sletning (`DELETE /me`) med anonymisering og auditlog; sletningen rydder også udløste og ubrugte login-tokens og alle elevgodkendte historikadgange (`AccessGrant`) i begge retninger, så ingen beholder adgang til en slettet brugers data; lyd retention (standard 90 dage) med purge-script.
- Auditlog for progressionsbeslutninger og konto-sletninger (`AuditEvent`).
- Rå lyd deles aldrig med Mistral: only strukturerede observationer sendes via broen (ADR 0004); broen er deaktiveret uden API-nøgle.
- Lyd- og nodefiler gemmes aldrig som statisk webindhold og serveres kun med adgangskontrol.

## Åbne kodehuller før første rigtige elev

- ~~Elevlagets revisionshistorik slettes ikke i dag~~ **Lukket:** self-service-sletningen (`DELETE /me`) omfatter nu elevlaget med dets revisioner og lærerforslag (samt analysejobs, der peger på elevlagsrevisioner). Underviserens eget lærerlag bevares med ophav (ADR 0007). Derudover kan en valgfri retention sættes med `SCORE_LAYER_RETENTION_DAYS`, så purge-jobbet sletter elevlag efter et konfigureret antal dage; uden variablen bevares historikken.

## Handlingsplan (foreslået rækkefølge)

Den fælles, provider-neutrale prioritering for issue #59 og #60 står i [Pilotgate for issue #59 og #60](../operations/pilot-gate-59-60.md).

1. **Kontakt databeskyttelsesrådgiveren** med en kort henvendelse (punkterne under "Spørgsmål til kommunen" nedenfor) og fremsend denne mappe.
2. Afstem **databehandleraftalen** – kommunen er dataansvarlig; aftalen skal omfatte lydoptagelser, nodefiler og AI-fortolkning.
3. Lås **driftsvalg** (hosting, objektlager, backup) så underdatabehandlerlisten kan gøres endelig; opdater [underdatabehandlere](underdatabehandlere.md).
4. Gennemfør **DPIA** i fællesskab med kommunen på baggrund af [dpia-input.md](dpia-input.md) og [risikovurdering.md](risikovurdering.md).
5. Før pilotstart: forældresamtykke-/informationsmateriale på plads (alder 13-grænsen i Danmark for samtykke til informationssamfundstjenester – beneath that, forældremyndighedsindehaver samtykker).
6. Log beslutningerne som nye ADR'er, når de træffes.

## Spørgsmål til kommunen (til den første henvendelse)

1. Hvem er formel dataansvarlig (skolen, kulturens/hjemmeområdet eller det kommunale it-fællesskab), og hvem underskriver databehandleraftalen?
2. Kan kommunen tilbyde hosting i egen eller EU-baseret drift (fx kommunens datacenter eller et eksisterende EU-hostingframework), så underdatabehandlerlisten holdes kort?
3. Hvordan håndterer kommunen allerede lydoptagelser af elever i dag (fx til prøver), og hvilke skabeloner til forældreinformation findes?
4. Hvad er kommunens procedure for DPIA (skabelon, hvem godkender, hvor lang sagsbehandling)?
5. Skal piloten omfattes af kommunens eksisterende databehandleraftaler (fx med skoleadministrativ systemleverandør), eller kræves en særskilt aftale?
6. Kræver kommunen datalokalisation, krypteringskrav eller logudtræk ud over de indbyggede `AuditEvent`-logs?

> **Bemærk:** Dokumenterne her er teknisk grundlag og udkast – de erstatter ikke juridisk rådgivning. Endelig ordlyd afstemmes med kommunen og dens rådgivere.
