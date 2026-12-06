# System context – Pil

**Status:** Foreslået målarkitektur; eksterne aftaler og tekniske proof-of-concepts udestår.

## Aktører og eksterne systemer

- **Klaverlærer:** vælger repertoire, opretter lektier, knytter reference-lyd til opgaver og vurderer elevens udvikling.
- **Elev:** ser noder, noter, instruktioner og reference-lyd; øver og kan indsende egne optagelser.
- **Uni-Login:** ekstern identitetsudbyder for relevante skolekontekster. Pil ejer fortsat intern bruger, roller og autorisation.
- **Musicalion:** mulig ekstern nodekilde. Brug afhænger af skriftlig afklaring af API-, visnings-, lagrings-, licens- og elevadgangsvilkår.
- **Mistral AI:** ekstern AI-tjeneste til fortolkning og formulering af feedback, lærerassistance og dialog. Bruges via Pil-adapter; databeskyttelse, databehandlerforhold, region og modelvalg skal afklares.
- **E-mail-/notifikationstjeneste:** mulig ekstern leverandør; ikke valgt.
- **Hosting- og objektlagerleverandør:** drift af Pils applikation, database og private filer; ikke valgt.

## Pil ejer

Pil ejer bruger- og adgangsmodellen, lektier, nodeversioner, undervisningsmarkeringer, øveplaner, elevens noter, lydmetadata, analysehistorik, empiriske hændelser og pædagogiske beslutninger. Eksterne tjenester må ikke blive system of record for disse domæner.

## Systemkontekst

```mermaid
flowchart LR
  Teacher[Klaverlærer] --> Pil[Pil-platform]
  Student[Elev] --> Pil
  Uni[Uni-Login] <--> |Autentifikation| Pil
  Mus[Musicalion] <--> |Godkendt nodeadgang| Pil
  Pil <--> |Afgrænset AI-anmodning og svar| Mistral[Mistral AI]
  Pil --> Mail[Mail/notifikation - mulig]
  Pil --> Hosting[Hosting og objektlager]
```

## Principper for eksterne relationer

1. Integrationer ligger bag adaptere og kontrakter i Pil.
2. Domænelogikken må ikke kende leverandørspecifikke API-formater.
3. Kun nødvendige data sendes til eksterne tjenester; lyd og børnedata kræver særskilt vurdering.
4. Eksterne svar valideres og registreres med kilde, tidspunkt og versionsoplysninger.
5. Hvis en ekstern tjeneste er utilgængelig, skal Pil håndtere det tydeligt og bevare egne data.
