# Vedligeholdelse af dokumentation

Dokumentationen skal beskrive den kode, der faktisk findes på `main`, ikke kun den tiltænkte løsning. README, UX-dokumentation, arkitektur og ADR'er rettes derfor sammen, når en ændring påvirker dem.

## Dokumentationskort

- [README](../README.md) er indgangen til produktet, tekniske grundprincipper, lokal drift og de målte testantal.
- [Lærerens arbejdsplads](ux/teacher-experience.md) og [elevens øverum](ux/student-experience.md) beskriver brugerflows og skelner mellem implementerede funktioner og åbne krav.
- [GUI-dækningsregisteret](ux/GUI-DAEKNINGSREGISTER.md) er kilden til den konkrete GUI-status pr. rolle og funktion.
- [Brugbarhedsplanen](ux/PIL-USABILITY-TEST-PLAN.md) beskriver planlagte tests; en plan er ikke dokumentation for, at testene er udført.
- [Billedlogin-guiden](ux/BILLEDLOGIN-GUIDE.md) beskriver voksenaktivering, barnets eget billedvalg og tilbagevej til almindeligt login.
- [Muse-integration](architecture/muse-integration.md) beskriver pipeline, runtime-komponenter, kontrakter og evidenskrav.
- [ADR'er](ADR/) registrerer arkitekturbeslutninger og deres status.

## Obligatorisk opdateringsregel

Når en ændring påvirker testomfang, brugerflow, implementeringsstatus eller en arkitekturbeslutning, skal de berørte dokumenter opdateres i samme PR som koden:

1. Mål testantallet med de relevante testkommandoer og notér dato og omfang. Enheds-, integration- og browsertests må ikke blandes sammen.
2. Opdatér README's testantal og statusafsnit, så de stemmer med resultaterne.
3. Opdatér UX-dokumentationen, når en funktion bliver implementeret, ændret eller fortsat er åben. Link til GUI-dækningsregisteret ved behov.
4. Opdatér den berørte ADR's status. Brug `Foreslået`, `Accepteret`, `Delvist implementeret` eller en anden præcis status, og beskriv hvad der faktisk er implementeret samt hvilke valideringer der stadig åbner.
5. Kontrollér links, terminologi og at dokumentationen ikke hævder tests, godkendelse eller drift, der ikke er verificeret.

En ADR må ikke markeres som accepteret eller implementeret alene på baggrund af en plan eller et udviklingsarbejde, der er sammenflettet, hvis de aftalte acceptkriterier stadig åbner.

## Verifikation ved dokumentationsændringer

Kør de smalle relevante kontroller før PR:

```bash
git diff --check
pnpm lint
CI=true pnpm --filter @pil/api test
pnpm --filter @pil/web test
pnpm --filter @pil/worker test
```

Hvis kun dokumentation ændres, kan testkørslerne udelades, men så skal PR'en tydeligt angive, at koden ikke er ændret. Testantal må kun ændres efter en faktisk måling. Browser-, brugbarheds-, skærmlæser- og gendannelsestests kræver deres egne dokumenterede kørsler og må ikke udledes af unit-testresultater.
