# PIL – GUI-releasekriterier

## Formål

PIL går ikke til installations-/pilotaccept, før alle centrale brugerrejser kan gennemføres gennem en sammenhængende, forståelig og visuelt færdig brugerflade. API-endpoints, datamodeller og skjulte funktioner tæller ikke som leveret GUI.

## Produktoplevelse

PIL skal opleves som ét produkt med fire tydeligt adskilte arbejdsområder:

1. **Elevens øverum** – enkelt, trygt og motiverende. Eleven skal altid kunne se, hvad næste handling er, hvad der skal øves, hvordan en session afsluttes, og hvad der er lærer-godkendt progression.
2. **Lærerens arbejdsplads** – effektiv og fagligt orienteret. Læreren skal kunne finde en elev, forstå elevens situation, planlægge undervisning, oprette lektier, følge delte optagelser og træffe dokumenterede beslutninger.
3. **Organisationsadministration** – medlemskaber, invitationer, roller og organisationens administrative historik. Adgangen er begrænset til egen organisation.
4. **PIL-platformadministration** – drift, e-mail, brugere, organisationer, audit, analysejobs og lagring. Platformadministration må ikke være en genvej til privat elev- eller lærerindhold.

Den offentlige forside, login, invitation og accept skal føles som en sammenhængende indgang til de fire arbejdsområder.

## Visuel retning

- Rolig, moderne og varm nordisk visuel identitet; klaver-/musikoplevelsen skal være tydelig uden at ligne et traditionelt skoleadministrationssystem.
- Konsistent typografi, farver, afstande, kort, formularer, statusmærker, knapper og feedback på tværs af alle roller.
- Tydelig informationshierarki: én primær handling pr. skærmområde; sekundære handlinger må ikke konkurrere med den.
- Elevfladen bruger enkelt og opmuntrende sprog. Lærerfladen må gerne være mere informationsrig, men skal stadig være overskuelig.
- Ingen rå tekniske fejl, interne statuskoder eller JSON-payloads i brugerfladen.
- Ingen succesmeddelelse, før handlingen reelt er gennemført. Oprettet invitation er ikke det samme som sendt mail.

## Fælles funktionelle krav

- Samme responsive navigation og visuelle komponenter på tværs af portalerne.
- Korrekt aktiv navigation og fungerende ankre/ruter.
- Desktop, tablet og mobil; mobilnavigation skal have synlige og tilgængelige labels.
- Tastaturbetjening, tydeligt fokus, semantiske overskrifter, labels og skærmlæservenlige statusbeskeder.
- Alle dataområder skal have indlæsning, tom, succes og fejl.
- Formularer skal validere input og vise, hvad der mangler, før brugeren sender.
- Destruktive handlinger skal forklare konsekvensen og kræve bekræftelse.
- API'et håndhæver alle rettigheder uafhængigt af GUI'en.
- Elevens private noter, private optagelser og ikke-delte refleksioner er aldrig synlige for lærer eller organisation uden en særskilt, gyldig delings-/adgangsregel.

## Centrale brugerrejser – releasegate

### Fælles
- [ ] Offentlig forside → login → magic link → korrekt rollebaseret landing.
- [ ] Ugyldigt/udløbet link, mailfejl og ikke-autoriseret rolle giver forståelig vej videre.
- [ ] Log ud og sessionudløb fungerer fra alle portaler.

### Elev
- [ ] Modtag, forstå, accepter eller afvis en lærerinvitation.
- [ ] Se lærer, lektier, progression og feedback.
- [ ] Åbn lektie og nodevisning; forstå passage, instruktion og øvetrin.
- [ ] Start øvesession → markér trin → skriv refleksion → afslut → find sessionen i historikken.
- [ ] Optag via mikrofon eller upload lyd; afspil og styr deling.
- [ ] Se analysejobstatus uden at AI-usikre forslag præsenteres som sikre resultater.
- [ ] Godkend/tilbagekald historikadgang for ny lærer.

### Lærer
- [ ] Se dashboard og elevliste; åbne en individuel elevprofil.
- [ ] Invitere elev, se korrekt leveringsstatus, gensende eller tilbagekalde invitation.
- [ ] Se elevens aktive undervisningsdata og kun historik med gyldig adgang.
- [ ] Oprette/vedligeholde repertoire og nodeversion.
- [ ] Oprette og tildele lektie med mål, passager, instruktion og øvetrin.
- [ ] Se delte optagelser og analysegrundlag; afspille lyd.
- [ ] Give tidsstemplet/nodeforankret feedback.
- [ ] Gennemgå AI-forslag, se evidens/usikkerhed og træffe eksplicit lærerbeslutning.
- [ ] Se at progression først ændres efter lærerens godkendelse.

### Organisationsadministrator
- [ ] Se egne organisationer og medlemsoversigt.
- [ ] Invitere lærer/elev/organisationsadministrator; se status og udløb.
- [ ] Gensende/tilbagekalde invitation efter gældende regler.
- [ ] Se og forstå administrative hændelser.
- [ ] Forsøg på adgang til anden organisation eller privat undervisningsindhold afvises.

### PIL-administrator
- [ ] Se platformens administrative indgang og mailkonfiguration.
- [ ] Teste SMTP-forbindelse og sende testmail.
- [ ] Administrere mailskabeloner og versioner.
- [ ] Se driftsstatus, køer, fejlede jobs, maillevering og audit, når disse moduler er implementeret.
- [ ] Privilegerede handlinger er begrundede og auditerede.

## Visuel og teknisk accept

En brugerrejse er først færdig, når:
- [ ] Den er gennemført i en rigtig browser – ikke kun gennem API- eller komponenttests.
- [ ] Den er kontrolleret på desktop og mobil.
- [ ] Navigation og alle knapper virker; ingen døde links eller tomme ankre.
- [ ] Indlæsning, tomme data, fejl, succes og netværksafbrydelse er gennemgået.
- [ ] Tastatur og fokus er kontrolleret.
- [ ] Tekster og terminologi er på dansk og forståelige for målgruppen.
- [ ] Rettighedsgrænser er testet i API'et.
- [ ] Der er automatiserede regressionstests for det centrale flow.
- [ ] GUI-dækningsregisteret er opdateret med den faktiske status.

## Aktuel retning

PR #131 etablerer et fælles navigationsfundament for elev, lærer, organisationsadministrator og PIL-administrator. Det er kun første leverance. Derefter skal vi arbejde i denne rækkefølge:

1. Færdiggøre og visuelt QA-teste elevens kerneflow.
2. Opdele lærerens lange arbejdsflade i klare arbejdsområder og færdiggøre lektie-/elevflow.
3. Færdiggøre organisationsadministratorens medlems- og invitationsarbejde.
4. Udbygge PIL-administrationens driftsflade ud over mail.
5. Gennemføre browser-/mobilaccepttest af alle ovenstående rejser.

Funktioner som fakturering, avanceret kalender, skoleintegration og avanceret rapportering er ikke en del af minimumskravet til første installation, medmindre produktbeslutningen ændres. De må ikke bruges som undskyldning for at lade de centrale elev-, lærer- og adminflows være ufærdige.
