# PIL – GUI-dækningsregister

**Formål:** Dette register er den fælles kontroliste for, om PIL har en sammenhængende og dækkende brugerflade for alle brugerroller. Det beskriver både eksisterende GUI, kendte mangler og de kontroller, der skal gennemføres, før en funktion kan erklæres færdig.

**Baseline:** P0-arbejdet er integreret med `main` ved `e385352`; ældre afsnit bevarer deres historiske baseline. Dette register opdateres løbende efter merge af GUI-slices; kodeverificerede funktioner er ikke automatisk browser-/accepttestede.

**Auditmetode:** Statisk kildegennemgang af webapp-ruter, portalkomponenter, klientens rolle-/API-lag, API-rutemoduler, Prisma-modeller og tests. P0-branchen er lokal verificeret med `pnpm lint`, `pnpm typecheck`, API- og web-build, 174 webtests i 41 filer, 291 API-tests med embedded PostgreSQL og 50 anvendte migrationer, 33 worker-tests samt browseraccept, learning journey, P2-browserflow og billedlogin-browserflow. Browserkørslerne bruger loopback og route-mocks, og dækker ikke alle rolleflows, fejltilstande, menneskelig brugeraccept eller retentionpolitikkens godkendelse.

**Historik:** Afsnit 12 og 13A–26 er historik og må ikke læses som aktuel status. Gældende status står i afsnit 1–11 og 27–87; afsnit 13 er vedligeholdelsesvejledning.

## 1. Statusdefinitioner

| Status | Betydning |
|---|---|
| **Findes** | Funktionen er synlig i GUI og der er en konkret implementeret handling eller visning. Den er ikke dermed automatisk accepttestet. |
| **Delvist** | Noget af brugerrejsen findes, men den samlede opgave kan ikke gennemføres, eller der mangler væsentlig funktionalitet. |
| **Mangler** | Der er ikke fundet en brugbar GUI-funktion til opgaven. |
| **Afklares** | Produktbeslutning, rettighed, juridisk grundlag eller teknisk kontrakt skal fastlægges, før funktionen kan specificeres færdigt. |
| **Ikke verificeret** | Kodegennemgangen giver ikke tilstrækkeligt grundlag til at fastslå status. |

Status beskriver GUI-dækning – ikke alene om en model, API-rute eller databasekolonne eksisterer.

## 2. Roller og adgangsgrænser

| Rolle | Formål | Adgangsprincip |
|---|---|---|
| **Elev (STUDENT)** | Øve, følge egen udvikling og styre deling af egne data | Kan se egen profil, egne læringsdata og data delt med eleven. |
| **Lærer (TEACHER)** | Undervise, planlægge, give feedback og vurdere progression | Kan se elevens aktive undervisningsdata via den aktive relation og kun historik efter elevens godkendelse. |
| **Organisationsadministrator (ORGANIZATION_ADMIN)** | Administrere egen organisations brugere og organisatoriske opsætning | Afgrænset til egen organisation; ingen automatisk adgang til private elevoptagelser, elevnoter eller lærerens private faglige bidrag. |
| **PIL-administrator (PIL_ADMIN)** | Forvalte platform, sikkerhed og drift | Systemadministration med mindst mulige privilegier. Følsomt indhold kræver særskilt, begrundet og auditeret adgang. |

PIL skelner mellem brugerens globale konto-/portalrolle (`User.role`) og den konkrete organisationsrolle (`Membership.role`). En bruger kan derfor være fx underviser globalt og organisationsadministrator i én eller flere organisationer. Organisationsadministratoradgang afgøres altid af et aktivt `ORGANIZATION_ADMIN`-medlemskab i den konkrete organisation; den globale rolle giver ikke i sig selv organisationsadgang. `PIL_ADMIN` er fortsat en global platformrolle. Webklientens lærer- og elevportaler bruger fortsat den globale konto-/portalrolle. Landing prioriterer `PIL_ADMIN` som platformadministrator, derefter aktivt organisationsadministrator-medlemskab og til sidst den globale lærer-/elevrolle.

**Loginbeslutning:** PIL bruger magic link. Uni-Login er fravalgt og er ikke et krav eller et åbent GUI-mangelpunkt. OIDC/SAML med skoleidentitet indgår ikke i dette register.

## 3. Fælles platform – alle roller

| ID | Funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| COM-01 | Offentlig forside og indgang | Findes | Bruger kan forstå PIL's formål og finde login. |
| COM-02 | Magic-link-login | Findes | Login, udløb, genbrug, fejl og gensendt link er forståelige og sikre. |
| COM-03 | E-maillevering og invitation | Delvist | GUI viser korrekt leverings-/fejlstatus; invitation fremstilles ikke som leveret, hvis mail ikke er sendt. API opretter atomisk invitation + outbox-opgave; lærersiden viser kø-/fejl-/SMTP-accepteret status (QUEUED/SENT/FAILED) samt gensendelse ved fejl. Organisationsinvitationens køstatus er browseraccepttestet; reel ende-til-ende-verifikation af workerens asynkrone statusopdatering mangler fortsat. |
| COM-04 | Rollebaseret landing og navigation | Findes – kode, enhedstest og browseraccept | Magic-link-login, dev-login og portal-gates bruger samme rollebaserede landing: `PIL_ADMIN` til `/admin`, aktivt organisationsadmin-medlemskab til `/organization-admin`, ellers `TEACHER` til `/teacher` og `STUDENT` til `/student`. Ukendt rolle og organisationsadministrator uden aktivt medlemskab sendes til neutral indgang. Browseraccept verificerer magic-link, dev-login og portal-gates for de fire roller samt neutral indgang for organisationsadministrator uden medlemskab og ukendt rolle. |
| COM-05 | Konto- og profilindstillinger | Findes – konto- og profilflow | Brugeren kan se og ændre tilladte profiloplysninger samt administrere konto og sletning. E-mail- og sikkerhedsindstillinger er fortsat delvise under STU-32. |
| COM-06 | Notifikationscenter | Delvist – udvidet hændelsesdækning | Det fælles center kan markeres læst og viser invitationer, delt lærerfeedback, nye lektier samt afsluttede/fejlede analyser. Koden opretter også fejlnotifikationer ved retry-udtømning og stale-lease-genopretning uden tekniske fejltekster. Særlige systembeskeder, fuld reel E2E og brugertest mangler fortsat. |
| COM-07 | Beskeder mellem lærer og elev | Findes – samlet indbakke og oplæsning | Direkte beskeder, feedback og godkendt analysefeedback samles i elevens indbakke med ulæste markeringer og **Læs højt**. Komponent- og browser-tests verificerer samlingen og oplæsningsknappen; menneskelig test for børn uden flydende læsning mangler fortsat. |
| COM-08 | Responsiv mobiloplevelse | Delvist – udvidet mobilaccept | Automatiseret overflow- og fokuskontrol findes på udvalgte portaler, herunder elevprofilens historikfiltre, elevens `Tidligere lærere`-panel og lærerens reference-lydformular ved 360, 390, 768 og 1280 px. Fuld mobil- og skærmlæser-QA mangler fortsat. |
| COM-09 | Tilgængelighed | Delvist – automatiseret tilgængelighedskontrol | Tastatur/fokus, responsivitet, tilgængelige navne, billed-alt, positive tabindex, scoped kontrast, ét `<main>`-landmark med onboarding samt kontrollerede skriftstørrelser og 44 × 44 px trykområder er kontrolleret i browser-suites. Elev- og lærerfladerne bruger mindst 16 px brødtekst og 18 px instruktioner. Fuld skærmlæser-, WCAG- og menneskelig brugertest mangler fortsat. |
| COM-10 | Fejl-, tom- og indlæsningstilstande | Delvist – udvidet browseraccept | Alle lister og handlinger har tydelige loading-, empty-, success- og error-tilstande. Elevportalen viser fælles handling-notices kun én gang og holder note-specifik status adskilt; browser learning journey verificerer begge dele med route-mocks. Organisationsbrowseraccept verificerer også, at en fejlet invitationstilbagekaldelse viser fejlen og bevarer `PENDING` uden falsk success-notice. Lærerportalen adskiller feedback-notices fra den fælles `apiNote`, så lektie-/referencenotices ikke renderes to gange; browseraccept kontrollerer én reference-notice, og learning journey bevarer feedback-notice i `#progression`. Øvrige portaler og fulde fejlscenarier mangler fortsat fuld accept. |
| COM-11 | Sprog og terminologi | Delvist | Dansk terminologi er konsekvent og forståelig for børn, forældre og lærere. |
| COM-12 | Hjælp og onboarding | Findes – rollebaseret onboarding | Elev-, lærer-, organisationsadministrator- og PIL-administratorportalerne viser en foldbar `Kom godt i gang`-checkliste med links til eksisterende sider og ankre. Den ligger i hovedlandmarken. Menneskelig brugertest af første opsætning mangler fortsat. |
| COM-13 | Samtykke, privatliv og datadeling | Delvist | Brugeren kan forstå, hvilke data der deles, med hvem, til hvilket formål og hvordan adgang tilbagekaldes. |

## 4. Elevens GUI

**Nuværende indgang:** `/student` – Mit øverum.

| ID | Område/funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| STU-01 | Personligt overblik | Findes – forenklet P0-forside | Elevsiden har hovedhandlingerne **I dag**, **Min lærer** og **Øv nu** samt et tydeligt næste skridt. Historik, konto og tekniske indstillinger ligger under **Mere**. Browser learning journey verificerer navigationen og at kontoindstillinger først åbnes via **Mere**. |
| STU-02 | Niveau og målniveau | Findes | Aktuelt niveau og målniveau vises korrekt. |
| STU-03 | Godkendt progression pr. fagområde | Findes | Kun lærer-godkendte statusser vises som gældende progression. |
| STU-04 | Progressionshistorik/tidslinje | Delvist | Eleven kan se ændringer over tid og hvem der traf afgørelsen. |
| STU-05 | Lærer og aktiv relation | Findes – under Mere | Aktiv lærer og relationens status fremgår under **Mere**, så forsiden bevarer tre hovedhandlinger. |
| STU-06 | Modtage og acceptere lærerinvitation | Findes | Invitationens afsender og konsekvenser er tydelige. |
| STU-07 | Afvise invitation | Findes – PR #134, browseraccept af refresh-fejl | Eleven kan afvise invitation uden at aktivere relationen; afvisningen registreres særskilt og auditeres. Browseraccept verificerer bekræftelse/annullering og at den gemte DECLINED-status beholdes lokalt, hvis relation-refresh fejler. |
| STU-08 | Afslutte aktiv lærerrelation | Findes | Bekræftelse, konsekvens og historikbevarelse forklares. |
| STU-09 | Historikadgang for ny lærer | Findes | Eleven kan godkende og tilbagekalde AccessGrant og se status. |
| STU-10 | Historik over tidligere lærere | Delvist – tidligere relationer browseraccepttestet | Eleven kan åbne afsluttede relationer med lærer, periode og tilknyttede lektier i panelet `Tidligere lærere` under **Mere**. Browseraccept verificerer, at panelet er skjult før **Mere** åbnes, og at kun `ENDED`-relationer og deres egne lektier vises; aktive, afviste og tilbagekaldte relationer udelades. Fuld reel API/database-E2E for hele relationshistorikken mangler fortsat. |
| STU-11 | Lektieoversigt | Findes | Eleven ser aktive og tidligere lektier med status. |
| STU-12 | Lektiedetalje | Delvist – detaljer uden nodevisning browseraccepttestet | Samlet visning af mål, instruktioner, passager, nodeversion, reference-lyd og øvetrin findes delvist. Browseraccept verificerer mål, instruktion, nodeversion, kun lektiedelt referencelyd (privat reference udelades) og øvetrin i både lektieliste og øvecoach med route-mocks. Passagevisning i ScoreViewer, fulde relationsskiftaccept og reel API/database-E2E mangler fortsat. |
| STU-13 | Nodevisning | Findes | Nodevisning og relevante passageankre kan åbnes fra lektien. |
| STU-14 | Lærerens annotationer på noder | Findes – browseraccepttestet | Lærerens scorelag og elevens eget lag er adskilt og tydeligt markeret. Browseraccept for både lærer- og elevportalen verificerer de separat markerede paneler "Lærerlaget" og "Elevlaget" med revisionsnumre, lærerens noter og elevens egne rettelser (se TCH-24/TCH-25). |
| STU-15 | Start øvesession | Findes | Session knyttes til korrekt lektie og elev. |
| STU-16 | Pause/fortsæt/afslut session | Delvist | Eleven kan starte, markere trin og afslutte en session; afslutning gemmer tid, trin og refleksion. Pause/fortsæt og browseraccepttest mangler. |
| STU-17 | Markere øvetrin | Findes | Trinstatus gemmes og kan genoptages. |
| STU-18 | Samlet læringshistorik | Delvist – PR #136; browser learning journey bestået lokalt | Kronologisk tidslinje samler afsluttede sessioner, lærerens delte feedback, elevens private noter og godkendte progressionsbeslutninger. Den mock-baserede browser learning journey dækker session, refleksion, afslutning og feedback, og samlet `test:browser` bestod lokalt. Fulde historikfiltre og reel API/database-E2E for hele historikflowet mangler. |
| STU-19 | Refleksion efter øvning | Findes | Refleksion knyttes til den korrekte session og kan senere findes. |
| STU-20 | Private elevnoter | Findes | Noter kan oprettes, redigeres og slettes; de forbliver private. |
| STU-21 | Browseroptagelse af klaverspil | Findes – kode og browseraccept | Eleven kan optage direkte i understøttede browsere via `MediaRecorder`/mikrofonadgang. Browser learning journey verificerer start/stop, track-stop, varighed, kassér uden utilsigtet genstart og tilladelsesafslag med kontrollerede browser-mocks. Mobil-/browserkompatibilitet og afbrudt optagelse mangler fortsat fuld accept. |
| STU-22 | Upload eksisterende lydfil | Findes – kode, API/database- og real browser-tests | Fil kræves, før asset oprettes; uploadfejl vises ærligt, og retry genbruger samme asset. En ny valgt mindre fil bruges ved retry efter 413, og identiske bytes er idempotente mens en ændret fil afvises. Det er kontrolleret mod reel PostgreSQL, lokal fillager og det reale browser → API-flow. Mobil-/browserkompatibilitet, netværksafbrudt retry og filer tæt på grænsen mangler fortsat accept. |
| STU-23 | Optagelsesbibliotek | Findes – kode, API/database-, GUI- og browser-tests | Eleven kan se egne optagelser med afspilning, sortering efter dato/varighed, filter på lektie og delingsstatus samt retentiondato. Sletning kræver bekræftelse og fjerner fil, metadata og tilknyttede analysejobs; feedback beholdes uden lydreference. Browser learning journey verificerer bekræftet sletning og tomtilstand med route-mocks; fuld reel API/database-E2E for hele biblioteket mangler fortsat. |
| STU-24 | Delingskontrol for lyd | Findes – kode, API/database-, GUI- og browser-tests | Eleven kan ændre deling efter upload og tilbagekalde den med eksplicit bekræftelse. Browser learning journey verificerer deling til aktiv lærer og tilbagekaldelse til PRIVATE med route-mocks. API’et tillader kun ejeren at ændre scope; ny deling kræver en aktiv lektierelation, mens tilbagekaldelse også virker efter relationsophør. Fulde negative rettighedsscenarier og reel API/databaseaccept mangler fortsat. Rå analysedata eksponeres ikke. |
| STU-25 | Analysejobstatus | Findes – genindlæsning og live polling verificeret | Elevens egne analysejobs indlæses via `/student/analysis-jobs` og vises som kø, kører, gennemført eller fejlede. Aktive PENDING/RUNNING-job opdateres live hvert 5. sekund, mens terminale statusser stopper pollingen. Rå observationer og ikke-godkendte fortolkninger eksponeres ikke. |
| STU-26 | Se musikalske analyseobservationer | Mangler | Resultater med node-/passagereference, konfidens og usikkerhed vises. Aktuel elev-GUI viser analysejobbets status, men ikke observationer eller fortolkninger. |
| STU-27 | AI-feedback til elev | Afklarer | Kun valideret, elev-egnet feedback vises; AI-forslag må ikke fremstilles som lærerafgørelser. |
| STU-28 | Lærerfeedback | Findes | Feedback kan læses og lydreferencer åbnes på korrekt position. |
| STU-29 | Ugeplan og kommende øveopgaver | Delvist – uge-opdeling browseraccepttestet | Eleven kan se kommende undervisning grupperet i "I dag", "Denne uge" (næste 7 dage) og "Senere" efter kalenderdagen i lektionens egen tidszone, med tilknyttede lektier, instruktioner og frister; fortids- og aflyste tider vises ikke. Enhedstests og browseraccept dækker grupperingen. Ægte prioritetsmarkering pr. opgave kræver et prioritetsfelt i API/data-modellen og afventer kontraktbeslutning. |
| STU-30 | Kalender og kommende lektioner | Delvist – detaljer og relationsskift browseraccepttestet | Kommende lektioner og lektionstilknyttede lektier vises. Browseraccept verificerer titel, lærer, dato/tid i tidszone, lektietitel/instruktion, frist, tom lektieliste, relationsskift, loadfejl og tomtilstand med route-mocks; learning journey verificerer stadig aflysning/gennemførelse. Reel API/database-E2E for hele kalenderflowet mangler fortsat. |
| STU-31 | Personlige mål og øvepræferencer | Findes – teknisk P2-slice | Eleven kan oprette, fuldføre, genåbne og slette egne mål samt gemme/nulstille ugentlige øvevaner på `/account`. API'et håndhæver aktiv elev og ejerskab server-side, og indstillingerne ændrer ikke lærerens godkendte progression. Migrationen er anvendt i embedded PostgreSQL; fuld reel E2E og brugertest skal stadig verificeres før samlet P2-accept. |
| STU-32 | Konto, e-mail og sletning | Delvist – konto- og sletningsflow verificeret | Kontooplysninger og kontosletning findes under **Mere** i elevportalen med konsekvensforklaring, bekræftelse/annullering, loading/fejl og login-notice. Der er et eksplicit link til kontoindstillinger. Reel browser → API → PostgreSQL-/fillager-E2E er bestået, herunder audit og adgang efter sletning. E-mail- og sikkerhedsindstillinger mangler fortsat. |
| STU-33 | Billedlogin til børn | Findes – guide og browserflow | En voksen aktiverer tilvalget; eleven logger første gang ind med magic link og vælger selv 6–9 unikke billeder under **Konto og profil → Mit billedlogin**. Senere login bruger `/login/billeder`, og der er tilbagevej til almindeligt login. Browserflowet verificerer guiden, seks billedvalg, payload og redirect med route-mocks; API-tests dækker hashing, aktiv elev og rate limiting. Menneskelig børnetest mangler fortsat. |

## 5. Lærerens GUI

**Nuværende indgang:** `/teacher` – Lærerarbejdsplads.

| ID | Område/funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| TCH-01 | Lærer-dashboard | Findes | Viser aktive elever, lektier, øveaktivitet og opmærksomhedspunkter. |
| TCH-02 | Elevoversigt | Findes | Viser aktive elever og relevante statusser. |
| TCH-03 | Individuel elevprofil | Findes – browseraccept og udvalgt reel API/database-E2E | Lærerens elevliste åbner en samlet profil med niveau, målstatus, lektier, øvesessioner, feedback og godkendt progressionshistorik. Browseraccept verificerer profilåbning/lukning, relevante måltal og at data fra andre relationer, elever og ikke-delte refleksioner ikke vises. Den reelle browser → API → PostgreSQL-rejse verificerer nu også lektie, øvesession, målniveau, delt refleksion og lærerens relationsbundne private note samt isolation ved lærerskift (PR #427). PR #431 udvider den reelle rejse med lærerens deling af feedback, elevhistorik og notifikationsoprettelse. PR #440 tilføjer synlig fejl- og retry-tilstand, når lærerens status for elevens tidligere historik ikke kan hentes. Fuld reel E2E-dækning af alle profilsektioner og øvrige historik-/fejltilstande mangler fortsat. |
| TCH-04 | Elevens permanente læringsprofil | Delvist | Historik følger eleven på tværs af lærerskift og er ikke bundet til relationen. |
| TCH-05 | Elevens læringshistorik | Delvist – historikfiltre browseraccepttestet | Profilen viser godkendte progressionsbeslutninger, lektier, øvesessioner, refleksioner, feedback og undervisningsjournal. Browseraccept verificerer filtre for alle hændelser, øvesessioner, progression, feedback og journal samt en ærlig tomfiltertilstand. Adgang ved lærerskift for noter og progression er API-testet (se TCH-06); reel API/database-E2E for hele historikflowet mangler fortsat. |
| TCH-06 | Tidligere lærerrelationer | Delvist – API- og browseraccepttestet | Læreren kan se lovligt tilgængelig relation-/forløbshistorik uden at få uberettiget adgang til tidligere læreres private noter. PostgreSQL-integrationstests verificerer, at kun den aktive lærers noter returneres, at tidligere lærere og lærere uden relation får 404, at elever får 403, og at progression kræver aktiv relation. Browseraccept verificerer lærerprofilen ved lærerskift uden tidligere læreres noter og uden profiladgang for tidligere lærere. |
| TCH-07 | Invitere elev | Findes | Invitation oprettes, afsendelse spores, og fejl vises korrekt. |
| TCH-08 | Afslutte relation | Findes | Afslutning er bekræftet, auditeret og afskærer fremtidig adgang efter reglerne. |
| TCH-09 | Adgang til elevhistorik | Delvist – browseraccepttestet | Lærer kan anmode om adgang; status og begrænsninger er tydelige indtil elevens godkendelse. Elevens godkendelsesflow findes, og lærerens elevprofil viser nu adgangsstatus fra `/access-grants`: afventer godkendelse (med note om at aktiv relations data er synlig), godkendt og tilbagekaldt. Browseraccept verificerer alle tre statuser. |
| TCH-10 | Elevens øvesessioner | Findes – browseraccepttestet | Læreren kan se delte sessioner i elevprofilens historie med tidslinje, varighed og gennemførte trin samt elevens fremskridt. Browseraccept verificerer sessionens varighed (20 min.), trinstatus ("1 af 1 trin gennemført") og delte refleksion samt at private refleksioner og anden elevs/relations data ikke vises. |
| TCH-11 | Elevens refleksioner | Delvist – browseraccepttestet | Refleksioner er private som standard; eleven kan dele en refleksion med sin aktuelle undervisningsrelation og tilbagekalde delingen. Browser learning journey verificerer deling, lærerens synlighed i elevprofilen, tilbagekaldelse og fravær af teksten i lærerens projektion efter tilbagekaldelse med route-mocks. Fulde historikfiltre og reel API/database-E2E for hele portalflowet mangler fortsat. |
| TCH-12 | Lærerens private undervisningsnoter | Delvist – browseraccepttestet | Læreren kan oprette, læse, redigere og slette egne noter på den aktive elevprofil. API kontrollerer lærerrolle, aktiv relation og noteophav. Browseraccept verificerer opret, redigering og sletning med bekræftelse samt tomtilstand med route-mocks. Retentionpolitik og audit-review mangler fortsat. |
| TCH-13 | Undervisningsjournal | Findes – kode, API-, retention- og browser-tests; politik og reel upload-/journalfejl afventer | Strukturerede private journalposter er adskilt fra kladdenoter og elevrefleksioner. Nye poster kræver en gennemført lektion via `scheduledLessonId`; historiske poster uden link bevares. Post og audit er atomiske, dubletjournalføring returnerer 409, og elev-/fremmed-/tidligere-læreradgang er testet. Reel PostgreSQL-retention sletter udløbne poster med metadata-only audit. Browseraccept verificerer tomtilstand, gemfejl med bevaret kladde og vellykket retry samt loadfejl uden falsk tomtilstand og gendannelse efter reload; komponenttests verificerer load-/lektionsfejl og bevarede poster. Retentionpolitikkens godkendelse, reel upload-/journalfejl og tværs enheder mangler fortsat fuld accept. |
| TCH-14 | Kalender og planlægning | Findes – kode, API- og browser-tests | Lærer kan planlægge lektioner, markere gennemført/aflyst og oprette eller knytte lektier. Browseraccept verificerer undervisningstidens oprettelse, aflysning/gennemførsel samt lektieoprettelse og -knytning med route-mocks; enhedstests dækker også refresh-fejl. Fuld reel API/databaseaccept for hele kalenderflowet mangler fortsat. |
| TCH-15 | Repertoireoversigt | Findes | Lærer kan oprette og se egne stykker. |
| TCH-16 | Redigere repertoire og nodeversioner | Delvist | Metadata og versioner kan vedligeholdes uden at ændre historisk anvendt nodegrundlag. |
| TCH-17 | Importere MusicXML/MXL | Delvist | GUI-flow til import, validering, fejlrapport og oprettelse af version. |
| TCH-18 | PDF-import/OMR | Afklarer | Omfang og kvalitet fastlægges; må ikke antages som pilotkrav. |
| TCH-19 | Licens og kildeproveniens | Delvist – reference-lyd browseraccepttestet | Læreren kan angive kilde/proveniens og rettighedsstatus (`UNKNOWN`, `OWN_WORK`, `LICENSED`, `THIRD_PARTY`) før reference-lyd tilknyttes. Browseraccept verificerer standard `UNKNOWN`, POST med `LICENSED`, nulstilling til `UNKNOWN` og synlig licens/proveniens/deling i lydlisten. Øvrige repertoire-/licensflows og reel API/database-E2E mangler fortsat. |
| TCH-20 | Oprette lektie | Findes | Kan vælge elev, nodeversion, mål, titel og øvetrin. |
| TCH-21 | Komplet lektieeditor | Delvist | Kan angive passager, instruktion, hånd, tempo, fokus, reference-lyd og mål. |
| TCH-22 | Redigere lektie | Delvist – editor browseraccepttestet | Læreren kan redigere lektiens titel, instruktioner, frist og læringsmål i en editorformular; gem sender PATCH med alle felter (tom frist/mål som null), og ændringerne persisteres efter reload. Browseraccept verificerer payload og visning. Passager/trin/tempo/hånd og arkivering (TCH-23) mangler fortsat. |
| TCH-23 | Slette/arkivere lektie | Delvist – sletning testet | Sletning følger historik- og retentionreglerne: PostgreSQL-tests verificerer 403 for ikke-forfatter, 409 ved afsluttet relation og ved øvesessioner samt 204 med audit ved succes. Browseraccept verificerer bekræftelsesflowet og at lektien bevares ved fejl. Arkivering findes ikke i API'et og afventer kontraktbeslutning. |
| TCH-24 | Lærerens scorelag/annotationer | Findes – kode og browseraccept | `ScoreLayersPanel` understøtter lærerlag, rettelser, annotationer og revisionshistorik. Browseraccept verificerer visning af begge lag, tonehøjderettelse og note i lærerlaget med revisions-CAS, revisionshistorik, forslag til eleven, konfliktnotice med genindlæsning og ærlig loadfejl. Nodegrundlaget forbliver uændret. |
| TCH-25 | Elevens scorelag og forslag | Findes – kode og browseraccept | Elevlaget og lærerforslag kan vises, og eleven kan godkende eller afvise. Browseraccept verificerer visning af begge lag og lærerens noter, godkendelse med ny gældende revision, afvisning uden ændring, udløbne forslag ved konflikt (409) samt elevens egen rettelse i elevlaget og ærlig loadfejl. Komplet nodeforankret flow mangler fortsat. |
| TCH-26 | Reference-lyd | Findes – kode og browseraccept | Læreren kan tilknytte reference-lyd med kilde, rettighedsstatus og delingsscope samt uploade en fil. Browseraccept verificerer metadata-only og filupload med mislykket første upload, retry på samme asset, præcist payload og synlig licens/afspilningsknap. Reel API/database-/fillager-E2E for hele uploadflowet mangler fortsat. |
| TCH-27 | Elevoptagelser | Findes | Lærer kan kun afspille optagelser, som eleven har delt og givet adgang til. |
| TCH-28 | Feedback | Findes | Lærer kan skrive, tidsfæste, kladde og udgive feedback. |
| TCH-29 | Progressionsvurdering | Findes | Lærer kan ændre målstatus og foretage eksplicit niveaubeslutning. |
| TCH-30 | AI-forslag og evidensgennemgang | Findes – kode; validering afventer issue #57 | Analyse-review viser observationer, kilder, konfidens og fortolkninger for læreren. Det beviser ikke musikalsk validering, og elevvisning af rå data må ikke åbnes. |
| TCH-31 | Acceptér/ret/afvis AI-forslag | Findes – kode, API-, real analyse-E2E og browser-tests | Læreren kan godkende, justere og afvise forslag. Browseraccept verificerer alle tre beslutninger samt validering af tom justering med route-mocks. Rå detail er forbeholdt aktiv underviser, og eleven kan kun afvise egne forslag. Det reale flow verificerer rå-adgang og elevens godkendte feedback; fuld reel GUI→API→databaseaccept for alle beslutningstyper mangler fortsat. |
| TCH-32 | Bed om mere evidens | Delvist – browseraccepttestet | Læreren kan anmode om ny optagelse eller anden dokumentation. Browseraccept verificerer `REQUEST_MORE_EVIDENCE`-payload, den eksplicitte notice og låst status uden elevfeedback. Fuld opfølgning og reel API/database-E2E mangler fortsat. |
| TCH-33 | Lærerens egne læringsmål/materialer | Mangler | Lærer kan oprette lokale mål/øvelser uden at ændre det fælles katalog. |
| TCH-34 | Elevkommunikation og notifikationer | Findes – samlet elevindbakke | Elevens indbakke samler direkte beskeder, feedback og godkendt analysefeedback med ulæste markeringer og **Læs højt**. Lærerens notifikationscenter og feedbackflow findes; fuld opfølgnings- og reel E2E-accept mangler fortsat. |
| TCH-35 | Rapport/eksport | Findes – kode, API- og browseraccept | Læreren kan se et kompakt overblik over aktive elevers niveau, lektier, øvning og delt feedback samt downloade `pil-elevrapport.csv`. Browseraccept verificerer måltal, CSV-download, tomtilstand samt ærlige load- og eksportfejl; loadfejl viser ikke længere en falsk tomtilstand. API-testen kontrollerer rolleadgang og minimal CSV uden feedbackindhold, observationer eller AI-prompt; rapporten henter ikke private noter eller rå analysedata. Fuld reel API/database-E2E for hele rapportflowet mangler fortsat. |

## 6. Organisationsadministratorens GUI

**Nuværende indgang:** `/organization-admin` – organisationsafgrænset oversigt med medlemmer, invitationer, roller og hændelser.

| ID | Område/funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| ORG-01 | Organisationsdashboard | Findes – kode | Organisationsafgrænset oversigt viser egne organisationer, medlemstal, lærer-/elevtal, aktive relationer og afventende invitationer. Øvrige profil- og administrationshandlinger er delvise. |
| ORG-02 | Organisationsprofil | Delvist – navn og kontaktoplysninger browseraccepttestet | Organisationsadministrator kan ændre organisationens navn og kontaktoplysninger (kontaktperson, e-mail, telefon) via PATCH `/organization-admin/organizations/:id`; browseraccept verificerer PATCH-payloads, de opdaterede værdier og audit hændelsen med route-mocks. Øvrige indstillinger og status mangler fortsat. Ændringerne er organisationsafgrænsede og auditerede. |
| ORG-03 | Invitere medlemmer | Findes – kode, API- og browser-tests | Organisationsadministrator kan invitere med organisationsrolle, se udløb og mailstatus samt tilbagekalde afventende invitationer. Browseraccept verificerer oprettelse med rolle og QUEUED-mailstatus, tilbagekaldelse til REVOKED samt fejlet tilbagekaldelse med fejltekst og bevaret PENDING med route-mocks. Invitationen er afgrænset til egen organisation; fuld reel API/databaseaccept mangler fortsat. |
| ORG-04 | Medlemsoversigt | Findes – kode, enhedstest og browseraccept | Aktive medlemmer, e-mail, rolle og kontostatus vises inden for egen organisation. Browseraccept verificerer navn/e-mail-søgning, tomt søgeresultat samt filtre for medlemsrolle og kontostatus med route-mocks. Rolleændring hører under ORG-05. |
| ORG-05 | Medlemsroller | Findes – kode og browseraccept | Rolleændring og fraknytning findes med auditspor. Aktiv undervisningsrelation og organisationens sidste aktive administrator blokeres. |
| ORG-06 | Læreradministration | Delvist – browseraccepttestet | Invitationsbaseret tilknytning og fraknytning findes. Browseraccept verificerer rolleændring fra `TEACHER` til `STUDENT` og tilbage til `TEACHER` for en eksisterende bruger samt fraknytning med audit med route-mocks. Fulde adgangsgrænser og reel API/database-E2E mangler fortsat. |
| ORG-07 | Elevadministration | Delvist – browseraccepttestet | Invitationsbaseret tilknytning og fraknytning findes. Browseraccept verificerer, at en `TEACHER` med aktivt `ORGANIZATION_ADMIN`-medlemskab redirectes fra `/student` til `/organization-admin`, og at private elevsektioner ikke renderes. Organisatorisk tilhørsforhold giver ikke automatisk adgang til privat elevindhold; reel API/database-E2E mangler fortsat. |
| ORG-08 | Undervisningsgrupper/hold | Afklarer | Skal kun bygges, hvis organisationsbehovet kræver hold-/klassefunktioner. |
| ORG-09 | Organisationsrapporter | Delvist – aggregeret rapport | `/organization-admin` kan på forespørgsel hente organisationsafgrænsede aggregerede tal for medlemmer, relationer, gennemførte øvesessioner og delt feedback. Der returneres ikke optagelser, noter, refleksioner, feedbacktekster eller e-mails. Brugerdefinerede rapporter og databeskyttelsesopsætning er fortsat åbne produkt-/juridiske beslutninger. |
| ORG-10 | Fakturering/abonnement | Afklarer | Produkt- og betalingsmodel fastlægges før GUI. |
| ORG-11 | Organisationens databeskyttelsesopsætning | Mangler | Kontaktpersoner, databehandlerinformation og relevante indstillinger. |
| ORG-12 | Audit over administrative handlinger | Delvist – udvidet browseraccept | Relationelle, invitations-, medlems- og organisationshændelser vises. Browseraccept verificerer, at oprettelse og tilbagekaldelse af organisationsinvitationer opdaterer auditlisten uden genindlæsning, at afviste elevinvitationer (`relationship.declined`) vises med etiketten “Elev afviste invitation”, at invitations-e-mail sendt/accept har danske etiketter, og at medlemsfraknytning vises uden genindlæsning. Fuld audit for alle administrative handlinger, herunder mailfejl og platformhandlinger, mangler fortsat. |

**Sikkerhedsregel:** Organisationsmedlemskab må ikke i sig selv give adgang til elevens private noter, private lydoptagelser, ikke-delte refleksioner eller lærerens private undervisningsnoter.

## 7. PIL-administratorens GUI

**Nuværende indgang:** `/admin` – fælles administrationsnavigation med overblik, brugere, e-mail, driftsstatus og auditlog.

| ID | Område/funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| ADM-01 | PIL-admin dashboard | Findes – kode og browseraccept | `/admin` samler links til bruger-, e-mail- og driftsadministration og viser aggregeret worker-/køstatus fra `/admin/operations`. Øvrige driftskontroller mangler fortsat. |
| ADM-02 | Brugeradministration | Delvist – browseraccepttestet | `/admin/users` understøtter søgning, filtrering, rollevisning og deaktivering/genaktivering med audit. Browseraccept verificerer søgeparametre, rolle-/statusfiltre, tomtilstand samt bekræftet deaktivering/genaktivering med route-mocks. Kontosletning og den fulde livscyklus efter politik mangler. |
| ADM-03 | Rolle- og adgangsadministration | Delvist – global rolleændring | `/admin/users` kan ændre en global rolle med bekræftelse og audit. API'et blokerer selvændring, deaktiverede konti, sidste aktive PIL-admin og aktive undervisningsrelationer; organisationsmedlemskaber ændres ikke. Racetest for sidste admin, fuld reel E2E og kontrolleret supportadgang mangler fortsat. |
| ADM-04 | Organisationer | Delvist – oprettelse browseraccepttestet | PIL-administratorer kan oprette en `MUSIC_SCHOOL` via `POST /admin/organizations` og en formular på `/admin/organizations`. Oprettelsen validerer og trimner navnet, opdaterer listen og logger `organization.created` atomisk. Deaktivering og vedligeholdelse mangler fortsat. |
| ADM-05 | Undervisningsrelationer | Delvist – read-only API og browseraccept | PIL-administratorer kan søge og filtrere relationsmetadata via `/admin/relationships`; API’et eksponerer kun sikre id’er, statusser og visningsnavne. Private noter, optagelser, feedback, analyse og invitationsfejltekst er ikke eksponeret. Ændring af relationer og rettigheder er fortsat uden for scope. |
| ADM-06 | Auditlog | Findes – kode og browseraccept | Seneste platformshændelser vises uden audit-metadata; klient-side søgning på aktør, hændelse og ressource samt filter på hændelsestype er implementeret og browseraccepttestet. Browseraccept verificerer også danske etiketter for platformprofil- og mailadministrationens hændelser. |
| ADM-07 | Analysejob og worker | Delvist – read-only browseraccept | Aggregeret kø-/workerstatus og seneste fejl vises. Read-only driftstatus på `/admin/operations` er browseraccepttestet: kømetrics, dead letters, retries, udløbne leases, ældste ventende samt seneste analysejob med lease/retention, inkl. opdatering, tom- og fejltilstand. Jobliste med retries, lease-håndtering og genkørsel mangler fortsat. |
| ADM-08 | Muse/Mistral-konfiguration | Mangler | Kontrolleret konfiguration, versioner og status uden at eksponere hemmeligheder. |
| ADM-09 | E-maillevering | Delvist – browseraccepttestet | Mailserver, afsender og mailskabeloner kan konfigureres i `/admin/mail`. Browseraccept verificerer konfiguration, gemning uden password-eksponering, forbindelsestest, testmail, skabelonforhåndsvisning med variabel-erstatning, revisionsindlæsning, ny skabelonversion og ærlig loadfejltilstand uden falsk konfiguration. Auditloggen viser danske etiketter for mailserver-, testmail- og skabelonhændelser. Samlet overvågning af outbox, retries og fejlsøgning mangler fortsat. |
| ADM-10 | Fillager | Delvist – read-only lagerstatus | `/admin/storage` viser aggregerede asset-, delings-, retention- og sletningstal samt backupkonfigurationsstatus uden filnøgler, checksum eller elevidentitet. Faktisk kapacitet, fillagerfriskhed og checksum-kontrol skal følges i driftsmonitorering; GUI'en starter ikke backup eller restore. |
| ADM-11 | Retention og slettejobs | Delvist – read-only browseraccept | Retention-workerstatus vises under Driftsstatus, og `/admin/retention` viser de seneste 25 planlagte, behandlede, fejlede og gennemførte sletningsjob med tekniske tidspunkter og forsøg. Browseraccept verificerer joblisten, tomtilstand og ærlig loadfejl uden falsk tomtilstand. Fillager-nøgler, elevidentitet og fejltekster eksponeres ikke. Ældre jobhistorik og reel worker-E2E mangler fortsat. |
| ADM-12 | Backup og restore | Delvist – dokumentation og read-only status | Eksisterende operationsdokumentation beskriver offsite-backup, kryptering og restore-øvelser. `/admin/storage` linker til retention og forklarer, at restore kræver installationsspecifik verifikation på en isoleret, udtrykkeligt godkendt destination. En faktisk restore-øvelse er ikke gennemført her. |
| ADM-13 | Systemmonitorering | Delvist – read-only browseraccept | Basis workerstatus og kømetrics vises på `/admin/operations` og er browseraccepttestet uden eksponering af private data; alarmer og afhængigheder mangler. |
| ADM-14 | Fagligt katalog | Delvist | Niveauer/mål kan ses i lærerfladen; administrativ redigering, versionering og publicering mangler. |
| ADM-15 | Katalogændringshistorik | Mangler | Ændringer har ophav, begrundelse, version og mulighed for rollback. |
| ADM-16 | GDPR-anmodninger | Mangler | Søgning, eksport, sletning, status og dokumentation efter godkendt proces. |
| ADM-17 | Databehandlere og compliance | Mangler | Dokumentation, versioner, godkendelser og reviewdatoer. |
| ADM-18 | Feature flags og driftsindstillinger | Afklarer | Kun hvis der er et konkret behov; ændringer skal auditeres. |
| ADM-19 | Support-/fejlsøgningsadgang | Afklarer | Tidsbegrænset, begrundet, mindst privilegeret og fuldt auditeret adgang. |
| ADM-20 | Adminnavigation og rollebaseret redirect | Findes – kode og browseraccept | Alle adminsider bruger den fælles rollebaserede landing for ikke-administratorer. Bruger-, organisations-, mail-, drifts- og auditundersider linker til `/admin`; elevredirect og samtlige tilbage-links er browseraccepttestet. |

## 8. Tværgående faglige og tekniske brugerrejser

| ID | Brugerrejse | Baseline | Krav til færdig rejse |
|---|---|---|---|
| FLOW-01 | Ny elev: invitation → magic link → accept → første øverum | Delvist | Hele flowet inklusive e-mailfejl og onboarding. |
| FLOW-02 | Ny lærer: login → profil → invitér elev → elev accepterer | Delvist | Korrekt rollelanding og synlig relationsstatus. |
| FLOW-03 | Underviserskift | Delvist | Afslut gammel relation, invitér ny lærer, elev godkender historikadgang; én aktiv lærer ad gangen. |
| FLOW-04 | Opret lektie → elev øver → elev reflekterer → lærer følger op | Delvist – browser learning journey bestået lokalt | Den mock-baserede browser learning journey dækker lektie, øvning, refleksion, afslutning og feedback, og samlet `test:browser` bestod lokalt. Node, lyd, analyse, opfølgende øvning og reel API/database-E2E for hele rejsen mangler. |
| FLOW-05 | Nodeimport → nodeversion → passage → lektie | Delvist | Importfejl, versionering, ankre og rettigheder er synlige. |
| FLOW-06 | Elevoptagelse → Muse-analyse → evidens → AI-forslag | Delvist | AI modtager faktisk musikalsk analysegrundlag; ingen konklusion ud fra filmetadata alene. |
| FLOW-07 | AI-forslag → lærerens afgørelse → elevens progression | Delvist | Forslag, evidens og lærerafgørelse er adskilte og auditerede. |
| FLOW-08 | Lærerfeedback → elev læser → opfølgende øvning | Delvist | Feedback kan forbindes til opgave, passage og efterfølgende session. |
| FLOW-09 | Konto-/dataanmodning → eksport/sletning → audit | Delvist | Brugeroplevelse og administrative trin er dokumenterede. |
| FLOW-10 | Organisation inviterer lærer/elev → medlemskab → adgang | Delvist | Invitationsbaseret medlemskab findes; samlet acceptflow og adgangsgrænser skal accepttestes. |
| FLOW-11 | Admin håndterer driftsfejl → genopretter → dokumenterer | Mangler | Ingen skjulte manuelle databaseindgreb som normal arbejdsgang. |
| FLOW-12 | Voksen aktiverer billedlogin → elev vælger egne billeder → senere billedlogin | Findes – automatiseret browserflow | Guiden beskriver magic link, eget billedvalg og tilbagevej til almindeligt login. Browserflowet verificerer seks billedvalg, payload og redirect med route-mocks; reel mail-/API-E2E og børnetest mangler fortsat. |

## 9. Kendte konkrete GUI-/dokumentationsproblemer

Disse punkter er kontrolleret mod baseline `cd170dfae56e469d34f8c3f1780a022fd101d76e`; historiske CI-fejl er adskilt fra de aktuelle lokale testresultater.

1. Lærersiden er fortsat én lang side; elevprofilen skal gøres til et samlet arbejdsområde uden at blande private og delte data.
2. Den tidligere CI-log viste 404 og `TypeError: Cannot read properties of undefined (reading 'slice')` i lærerportalen, efterfulgt af timeout i journalflowet. Fejlen kunne ikke reproduceres på merged main `f85db0b`: browseraccept og learning journey bestod lokalt, og den separate reale journal-E2E bestod. Browseraccept bruger dog fortsat mocks i flere portalflows, så vedvarende reel API/database-dækning er fortsat nødvendig.

## 10. Fælles acceptkrav for at lukke et registerpunkt

Et punkt må først ændres til **Findes – verificeret**, når alle relevante kriterier er opfyldt:

- [ ] Rollen kan finde funktionen via tydelig navigation.
- [ ] Hele brugerrejsen kan gennemføres uden manuel database-/API-manipulation.
- [ ] Loading-, tom-, succes- og fejltilstande er forståelige.
- [ ] Backend håndhæver samme adgangsregler som GUI'en; skjulte knapper er ikke adgangskontrol.
- [ ] Data gemmes med korrekt ejer/ophav, relation, scope og historik.
- [ ] Relevante handlinger auditeres.
- [ ] Privatliv, sletning og retention er håndteret.
- [ ] Automatiserede tests dækker adgangskontrol og centrale flows.
- [ ] Browser-/accepttest er gennemført på desktop og mobil, hvor relevant.
- [ ] Dokumentation og skærmbilleder afspejler den aktuelle funktion.

## 11. Anbefalet implementeringsrækkefølge

### P0 – browserfejl, sikkerhed og dataintegritet først
1. Afstem journalens retentionpolitik og udvid med reale negative rettigheds- og fejlscenarier.
2. Udvid det reale analyse-/upload-flow med former underviser, netværksafbrudt retry og filer tæt på størrelsesgrænsen; 413/retry og outsideradgang er allerede verificeret.

### P1 – komplette kerneflows
3. Lydbibliotek med deling, sletning og retention er nu verificeret i dette slice.
4. Opdatér elevens relationer og journalens fejl-/tomtilstande; ret organisationsinvitationernes mutationsfejl.
5. Udvid browseraccept af hele lærer→elev→analyse→feedback-forløbet og fejlscenarier.

### P2 – arbejdspladser og platformadministration
6. Gør lærerens elevprofil til et samlet arbejdsområde og færdiggør lektie-/repertoireflow.
7. Færdiggør elevens konto, mål, kalender, notifikationer og tilgængelighed.
8. Færdiggør organisationsmedlemslivscyklus, databeskyttelse og rapportering.
9. Udbyg PIL-admin med rolle-/organisationsadministration, job-/lager-/backupstyring og kontrolleret supportadgang.
10. Færdiggør fælles onboarding, notifikationscenter og mobilaccept; automatiserede tilgængelighedskontroller er tilføjet, men fuld WCAG-/skærmlæser- og menneskelig brugertest skal stadig gennemføres.

## 12. Historisk kildeverificering på main `1dd81f5`

Følgende links tilhører den historiske baseline `1dd81f5`. De må ikke bruges som aktuel status; aktuel baseline, kilder og konklusion står i afsnit 24.

| Område | Kildegrundlag |
|---|---|
| Elevportal og elevhandlinger | [Student page](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/app/student/page.tsx#L220-L386) |
| Lærerportal og navigation | [Teacher page](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/app/teacher/page.tsx#L329-L511) |
| Rolle-gate og klientens rolletype | [auth.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/lib/auth.ts#L1-L35) · [useRoleGate](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/lib/auth.ts#L450-L480) |
| API-ruteregistrering | [app.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/app.ts#L148-L184) |
| Invitation, accept og afslut relation | [relationship-routes.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/relationship-routes.ts#L39-L315) |
| Øvesessionens backend-livscyklus | [session-routes.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/session-routes.ts#L55-L180) |
| Historikadgang | [access-grant-routes.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/access-grant-routes.ts#L1-L88) |
| Score-layer API | [score-layer-routes.ts](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/routes/score-layer-routes.ts#L90-L308) |
| Roller, organisation, medlemskab, relationer og scorelag | [schema.prisma](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/packages/database/prisma/schema.prisma#L23-L25) · [User/Organization/Membership](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/packages/database/prisma/schema.prisma#L123-L230) · [PracticeSession](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/packages/database/prisma/schema.prisma#L310-L330) · [ScoreLayer](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/packages/database/prisma/schema.prisma#L704-L763) |
| Rolle-/login-tests og scorelagstests | [Web auth tests](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/web/tests/auth.test.tsx) · [API database tests](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/db.test.ts) · [Score-layer contract tests](https://github.com/smoeberg/PIL/blob/1dd81f59562d0415fcdc518de0bd306352ecec6a/apps/api/src/score-layer-contract.test.ts) |

**Historisk verifikationsgrænse:** Kilderne bekræfter kode og API-kontrakter på den daværende baseline. De bekræfter ikke, at alle skærmbilleder, responsivt layout, tastaturflow eller brugerrejser er browser-/accepttestet. Aktuel verifikationsstatus står i afsnit 24.

## 13. Sådan vedligeholdes registeret

- Hvert punkt har et stabilt ID. Bevar ID'et, når status eller implementering ændres.
- Ændr ikke status alene på baggrund af en backend-rute eller database-model.
- Tilføj links til relevante sider, komponenter, API-ruter, tests og PR'er, når de er verificeret.
- Registrér beslutninger under **Afklares** i en ADR eller produktbeslutning.
- Gennemgå registeret ved hver større GUI-PR og før pilotrelease.
- Hold rollegrænser og elevens kontrol med historikadgang intakte ved alle ændringer.


## 13A. Historik – statusopdatering efter PR #104–#112 (15. december 2026)

Denne baseline indarbejder de seneste merges, men er fortsat en statisk kildeaudit – ikke en godkendt release-/browseraccepttest.

| Ændring | Betydning for GUI-dækningen |
|---|---|
| PR #104 | Lærerens AI-analyse-reviewflow er tilføjet: læreren kan gennemgå og beslutte over analyseforslag. Det gør ikke AI-resultater automatisk produktionsvaliderede. |
| PR #106 | Elevens godkendte progression og aktuelle/næste fokusmål vises i elevportalen. |
| PR #107 | Elevens tidslinje over lærerens progressionsbeslutninger vises uden private lærerbegrundelser eller interne AI-data. |
| PR #109 | Et dokumenteret E2E-kerneløb er tilføjet. Det skal ikke forveksles med browserbaseret E2E-test af alle roller. |
| PR #110 | Alignment afstår fra musikalske matches, når brugbar Transkun-confidence mangler. Dette er en sikkerhedsgrænse i analyseflowet, ikke en ny GUI-funktion. |
| PR #111 | PM2S leverer et konservativt beat-grid med eksplicit abstention; GUI'en må ikke præsentere det som sikker musikalsk vurdering. |
| PR #112 | Direkte mikrofonoptagelse i elevportalen er implementeret. Browser-/mobilaccepttest mangler. |

**Daværende rollekonklusion:** Elev- og lærerportalerne har betydelig funktionalitet, men mangler stadig sammenhængende arbejdsforløb og accepttest. PIL-administratoren har en afgrænset mailadministrationsside. Organisationsadministratoren har fortsat ingen selvstændig GUI. Rolle-gates er eksplicitte, men det er ikke det samme som komplet admin-routing eller administrationsfunktionalitet.

**Næste tekniske leverancer:** Afslut elevens sessionflow (PR #113 – endnu ikke merged), opbyg lærerens individuelle elevprofil, implementér organisationsadministratorens medlems-/rolleadministration med organisationsscope, og udbyg PIL-administrationen med bruger-, organisations-, audit- og driftsvisninger.

## 14. Historik – status efter PR #118 og organisationsadministratorens første leverance

**Baseline:** `main` ved `c46adb9391c6b1d41fdef1317c910517f9be3d52`. PR #121 er en draft og skal først tælles som leveret efter merge og grøn CI.

| Ændring | Betydning for GUI-dækningen |
|---|---|
| PR #118 | Lærerens individuelle elevprofil er implementeret med samlet visning af elevens niveau, målniveau, målstatus, lektier, sessioner, refleksioner, feedback og lærerens godkendte progressionsbeslutninger. Adgang til progression er kontrolleret gennem aktiv lærer-elev-relation. |
| PR #121 (draft) | Første organisationsadministratorarbejdsplads: organisationsafgrænset, read-only overblik over egne organisationer, aktive medlemmer og aggregerede relationstal. API'et kræver både global `ORGANIZATION_ADMIN`-rolle og aktivt administrator-medlemskab i den enkelte organisation. |
| PR #121 (draft) | Login-routing sender nu `STUDENT`, `TEACHER`, `ORGANIZATION_ADMIN` og `PIL_ADMIN` til deres respektive indgange. PIL-administratorens indgang er fortsat den afgrænsede mailadministration, ikke et fuldt admin-dashboard. |

**Sikkerhedsgrænse:** Organisationsoversigten henter ikke elevoptagelser, private noter, feedbackindhold, lærerens private noter eller analysepayloads. Organisationsmedlemskab giver ikke automatisk adgang til disse data.

**Resterende organisationsarbejde:** organisationsprofil, invitation og tilbagekaldelse af medlemsinvitationer, søgning/filtrering, auditeret rolleadministration, organisatorisk tilknytning af undervisere/elever samt accepttest af adgangsgrænser. Disse funktioner er ikke implementeret i PR #121.

## 15. Historik – organisationsadministrator – afgrænset revisionshistorik

Efter PR #121 er næste organisationsleverance implementeret i draft PR #122:

- Organisationsadministratoren kan se op til 50 seneste hændelser for undervisningsrelationer i egne organisationer.
- Hændelserne er filtreret via relationernes `organizationId`; et resource-ID fra en anden organisation kan ikke bruges til opslag.
- Visningen omfatter handling, tidspunkt og aktørens navn/e-mail.
- Audit-metadata, elevoptagelser, private noter, feedbackindhold og analysepayloads returneres ikke.
- API-test dækker uautoriseret adgang, adgang til anden organisation og udeladelse af audit-metadata.

**Begrænsning:** Historikken dækker kun de relationelle hændelser, der allerede skrives til `AuditEvent` (`relationship.invited`, `relationship.accepted`, `relationship.revoked`, `relationship.ended`). Den er ikke en komplet organisationsauditlog. Medlemsændringer, rolleændringer og invitationsadministration kræver særskilte modeller og auditerede flows.


## 16. Historik – elevinvitation – afvisning

Den nye elevfunktion til afvisning af en lærerinvitation tilføjer en særskilt status `DECLINED`, et student-ejet API-endpoint og en auditeret hændelse `relationship.declined`. Elevens GUI viser både accept og afvisning med bekræftelse. Afvisning må ikke genbruges som lærerens tilbagekaldelse (`REVOKED`) eller som afslutning af en aktiv relation (`ENDED`). Status må først ændres til **Findes**, når CI og browseraccepttest er gennemført.


## 17. Historik – seneste GUI-ændringer efter baseline

- **PR #134:** Elevens afvisning af lærerinvitation er merged. Status `DECLINED` er adskilt fra tilbagekaldelse og afslutning af en aktiv relation. Browseraccepttest mangler.
- **PR #136:** Samlet elevhistorik samler afsluttede øvesessioner, lærerens delte feedback, elevens private noter og lærerens godkendte progressionsbeslutninger i én kronologisk visning. Private elevnoter forbliver elevens egne og deles ikke gennem denne visning med læreren.


## 18. Historik – lærerens samlede elevhistorik – PR #140

- **PR #136:** Elevens egen samlede historik er merged. Elevens private noter vises alene i elevens portal.
- **PR #140 (draft):** Lærerens individuelle elevprofil samler øvesessioner, sessionstilknyttede elevrefleksioner, feedback og lærer-godkendte progressionsbeslutninger i én kronologisk historik.
- Feedbackstatus vises eksplicit som kladde, delt eller set af eleven.
- Lærerportalen henter ikke elevens private noter. De eksisterende elevnoter er fortsat beskyttet af et elev-ejet API-endpoint.
- CI og browseraccepttest afventer. Status må først ændres til **Findes** efter grøn CI og gennemført accepttest.


## 19. Historik – organisationsmedlemsoversigt – søgning og filtrering

- **PR under review:** Organisationsadministratorens medlemsliste kan søges på navn og e-mail og filtreres på organisationsrolle og kontostatus.
- Filtreringen foregår på de allerede hentede medlemmer for den valgte organisation; den giver ikke adgang til andre organisationers data og ændrer ikke medlemsdata.
- Rolleændring er fortsat en separat leverance under ORG-05 og ændrer aldrig brugerens globale portalrolle.
- Søgning/filtrering er dækket af enhedstests. Browseraccepttest af den samlede organisationsadministratorrejse er fortsat nødvendig.

## 20. Historisk kodeverificeret status – 17. december 2026

**Historisk baseline:** `main` ved `007c6185fda07e112d7281e107e9642520ad1ecb`. Dette afsnit er historik for de områder, der blev kontrolleret i den daværende kildegennemgang. Gældende status står i afsnit 24.

### Bekræftet i den daværende kode

- **Rollegrænser:** `useRoleGate` afviser andre roller end den eksplicit tilladte portalrolle. Organisationsadmin kontrolleres gennem aktivt organisationsmedlemskab.
- **Invitationer:** lærerfladen viser leveringsstatus, og PR #175 opdaterer visningen efter asynkron mailbehandling. Status `SENT` er SMTP-accept, ikke garanti for indbakkelevering.
- **Elevens session:** elevfladen understøtter start, trinstatus, refleksion og eksplicit afslutning; historik hentes separat.
- **Scorelag:** `ScoreLayersPanel` bruges i både lærer- og elevportal. Det understøtter separate lag, rettelser, annotationer, elevforslag, lærerbeslutninger og revisionshistorik. Nodegrundlaget forbliver uændret.
- **AI-review:** lærerfladen viser analysejob, observationer, konfidens og fortolkninger samt handlingerne godkend, justér og afvis. Dette beviser ikke i sig selv, at analyseoutputtet er musikalsk valideret.
- **Organisationsadmin:** oversigt, profilnavn, invitationer, medlemsoversigt, søgning/filtrering, rolleadministration og hændelsesvisning findes i GUI.
- **PIL-admin:** mail, driftsoverblik og brugeradministration har særskilte sider. Brugeradministrationen understøtter søgning/filtre og aktivering/deaktivering.

### Fortsat manglende eller ikke accepttestet

- Elevens egen visning af musikalske analyseobservationer og elev-egnet feedback.
- Kalender-/lektionsplanlægning. Undervisningsjournalen er implementeret i lærerens elevtidslinje via PR #191 og #193; retention er implementeret via PR #195.
- Komplet nodeforankret, samlet læringsrejse fra elevoptagelse til lærerfeedback og elevens opfølgning.
- Komplet platformadministration, herunder rolle-/adgangsadministration, organisationer og fuld job-/lagerdrift. Platformauditlog er implementeret via PR #199; retention- og backupfunktioner findes, men den samlede driftsflade er ikke komplet.
- Browseraccept af hele lærer→elev→analyse→feedback-rejsen, alle fire roller, mobil, tastatur og fejl-/netværkstilstande.

### Teststatus må ikke overfortolkes

Webappens `test:browser` kører `apps/web/scripts/browser-acceptance.mjs`. Den nuværende browsertest dækker offentlig forside/login, redirect for ikke-autentificeret lærer, organisationsadministratorens medlemsrolleændring/audit og fravær af ukontrollerede browserfejl. Den gennemfører **ikke** den fulde elev-/lærerrejse beskrevet i releasekriterierne. Derfor står den samlede kernebrugerrejse fortsat som ikke accepttestet.


## 21. Historik – PIL-administratorens platformauditlog

- **PR #199 (merged):** `/admin/audit` er en skrivebeskyttet oversigt over de seneste 100 platformshændelser.
- API'et kræver en aktiv `PIL_ADMIN`-konto og kontrollerer rollen på serversiden ved hvert opslag.
- Visningen indeholder tidspunkt, hændelsestype, aktør og ressource. Audit-metadata returneres ikke til browseren, så private noter, journaltekst, tokens og øvrige metadata ikke eksponeres via denne flade.
- Organisationsafgrænsede auditvisninger forbliver adskilt; platformauditloggen giver ikke adgang til underliggende undervisningsindhold.
- API-test dækker rolle-/kontostatuskontrol, begrænsning af antal hændelser og fravær af metadata. Produktionens browseraccepttest dækker navigation og visning.
- PR #199 er merged. Funktionen er dækket af API- og browseraccepttest; se også den samlede status i afsnit 22.


## 22. Historik – opdateret kode- og mergeverificeret status – 17. december 2026

**Historisk baseline:** `main` ved `a3a0a18f945330a39ae52e24f36eb6bcea56ee9e` (PR #217; efter PR #218). Denne historiske status var afstemt mod de daværende merges og webapp-rutestrukturen. Gældende status står i afsnit 24.

### Verificerede leverancer siden afsnit 20

| Område | Leverance | Daværende vurdering |
|---|---|---|
| Elev/lærer – deling af refleksioner | PR #186 | Browseraccepttest dækker privat standard, eksplicit deling, tilbagekaldelse og lærerens adgangsgrænse. |
| PIL-admin – driftsindgang | PR #189 | `/admin` viser driftsstatus og indgange til bruger-, mail- og driftsadministration. |
| Lærer – undervisningsjournal | PR #191 og #193 | Struktureret privat journal vises i lærerens elevtidslinje sammen med øvrige relevante læringshændelser. |
| Journal-retention | PR #195 | Daglig retention-worker sletter journalposter efter relationens ophør og konfigureret frist. Standard er 365 dage; skal afstemmes med godkendt privatlivs-/retentionpolitik før produktion. |
| Responsivitet og tastatur | PR #196 | Automatiseret kontrol af horisontalt overflow ved 390/768/1280 px og synligt første tastaturfokus på de testede portaler. Dette er ikke en fuld skærmlæser-/WCAG-audit. |
| PIL-admin – platformaudit | PR #199 | `/admin/audit` viser seneste platformshændelser uden audit-metadata; serveren kræver aktiv PIL_ADMIN. |
| Design System | PR #201 | Tokens, fælles grundkomponenter og referencekatalog på `/design-system`. |
| Design System i portaler | PR #203 | Fælles shell-styling med design tokens anvendes på elev-, lærer-, organisations- og PIL-adminportalerne. |
| Elev – kontekst til godkendt analysefeedback | PR #211 | Elevens godkendte feedback viser lektietitel, optagelsesdato, varighed og lærerens endelige feedback. Det tilføjer ikke en elevvisning af rå eller strukturerede analyseobservationer. |
| Lærer/elev – undervisningskalender | PR #215, #216 og #218 | Planlagte lektioner, lærerens kalender og elevens kommende lektioner med lektionstilknyttede lektier er implementeret. CI og Docker-build var grønne på PR #218-mergecommittet. |

### Daværende vurdering pr. rolle

- **Elev:** Elevens øveflow, session/refleksion, egne noter, lydoptagelser, scorelag og progression er implementeret. Refleksionsdeling er browseraccepttestet. PR #211 giver kontekst til lærer-godkendt analysefeedback. Eleven har fortsat ikke en særskilt visning af musikalske analyseobservationer. Denne visning er blokeret af den faglige/evidensmæssige P0-afklaring i [issue #57](https://github.com/smoeberg/PIL/issues/57): Muse-pipelinen afstår aktuelt fra observationer, når note-confidence ikke er valideret. UI må ikke fremstille rå payloads, modelkonfidens eller uvaliderede ankre som musikalske fund.
- **Lærer:** Elevprofil, læringstidslinje, delte refleksioner, private noter, struktureret undervisningsjournal, scorelag, analyse-review, feedback samt lektionsmodel/API findes. Lærerens kalender-GUI er implementeret via PR #216. Elevens kommende lektions-/lektievisning er implementeret via PR #218. Samlet indbakke/notifikationer og komplet eksport mangler også. Historikadgang ved lærerskift skal fortsat testes mod elevens konkrete adgangsgodkendelse.
- **Organisation:** Organisationsafgrænset overblik, profilnavn, invitationer, medlemsliste, søgning/filtrering, rolleadministration og relationel hændelsesvisning findes. Fortsat mangler bl.a. fuld organisatorisk tilknytning/fraknytning af lærere og elever, databeskyttelsesopsætning og rapportering. Organisationsrolle må ikke give adgang til privat elev- eller lærerindhold.
- **PIL-admin:** Dashboard, brugeradministration, mailkonfiguration, driftsoversigt og platformauditlog findes. Rolle-/privilegieadministration, organisationers fulde livscyklus og dybere job-/lager-/backupstyring i GUI er ikke komplet.

### Daværende accepttest – præcis afgrænsning

- PR #180 dækker en browserbaseret lærer→elev-rejse med lektie, øvesession, refleksion og feedback.
- PR #186 dækker browserbaseret refleksionsdeling og tilbagekaldelse.
- PR #196 dækker responsive mål og tastaturfokus på de omfattede portalsider.
- PR #199 dækker platformauditvisning i browseren.
- PR #203 dækker designkatalog og fælles portal-shells.
- PR #211 dækker elevens visning af lærer-godkendt feedback med optagelseskontekst; den dækker ikke musikalske observationer eller nodeforankret feedback.
- Disse tests udgør ikke en komplet E2E-godkendelse af alle funktioner, alle fejltilstande, skærmlæser, alle mobilbrowsere eller samtlige fire rolles fulde arbejdsrejser.

### Daværende prioriteret næste GUI-slice

1. **Elevens sikre analysevisning – afhænger af issue #57:** implementér først en observation-/nodevisning, når note-usikkerhed, event-mapping og observationstyper er valideret, og lærerens beslutningsmodel giver et tilstrækkeligt evidensgrundlag. Indtil da vises kun den lærer-godkendte feedbacktekst fra PR #211 med optagelseskontekst. Rå forslag, modelpayloads, modelkonfidens og ikke-godkendte fortolkninger forbliver skjult.
2. **Lærerens lektieoprettelse fra lektion:** kalenderen skal kunne oprette en ny lektie direkte på den valgte planlagte lektion. Lektien skal have stykke/version, titel og valgfri instruktioner/øvetrin; den må ikke oprettes som en uafhængig deadline. Eksisterende lektier kan fortsat knyttes til lektionen.
3. **Organisationsadministration:** komplet tilknytning/fraknytning og databeskyttelsesopsætning.
4. **PIL-admin:** udbyg driftskontrol for backup, lager, analysejob og retention uden at eksponere hemmeligheder.

**Daværende anbefalet handling:** færdiggør og verificér elevens lektionsvisning og dens adgangs-/browseraccepttests. Lærerens kalender er merged i PR #216. Issue #57 er fortsat en separat faglig/teknisk forudsætning for en musikalsk observationsvisning. Elev-API'et skal fortsat være en særskilt, minimal projektion – aldrig en direkte eksponering af lærerens analyse-review-endpoint.


## 23. Historik – lektier oprettes direkte fra undervisningstiden

**Baseline:** `main` ved `a3a0a18f945330a39ae52e24f36eb6bcea56ee9e`, før implementeringen af dette slice.

- Lærerkalenderen kan allerede oprette enkeltstående undervisningstider og knytte eksisterende lektier til en planlagt lektion.
- Assignment-API'et understøtter allerede `lessonId` ved oprettelse og kontrollerer, at lektionen tilhører samme aktive lærer-elev-relation og stadig er planlagt.
- Den manglende GUI-handling er oprettelse af en ny lektie fra den konkrete lektion. Den nye formular skal vælge et stykke og en version fra lærerens repertoire og sende `relationshipId` og `lessonId` fra den aktuelle lektion sammen med titel, instruktioner og øvetrin.
- Der tilføjes ingen separat deadline eller selvstændig lektiekalender. Elevens lektie vises under den undervisningstid, den er oprettet til.
- Private journalnoter er fortsat en separat funktion og må ikke indgå i elevens lektievisning.


### Historisk opfølgning – journal koblet til undervisningstid

Nye journalregistreringer vælges fra lærerens gennemførte undervisningstider og gemmes med et obligatorisk `scheduledLessonId` (unik relation); databasefeltet er nullable alene for at bevare historiske journalposter uden lektionlink. API afviser lektioner, der ikke tilhører den aktive lærer-elev-relation eller ikke er markeret gennemført. Historiske journalposter uden lektionlink bevares. Journalindhold forbliver privat for den oprindelige lærerrelation; elevens lektier og elevhistorik ændres ikke.


## 24. Historik – status efter PR #228 – baseline `a5987ce`

**Baseline:** `main` ved `a5987ce78f579b8b581cc80d0645bf8095844720` (efter merged PR #228). Dette afsnit beskriver det historiske PR #228-arbejde. Den aktuelle status for elevkonto-slicet står i afsnit 25.

### PR #222 – journal koblet til gennemført lektion

- Nye private undervisningsjournaler kræver `scheduledLessonId` og en gennemført lektion i den aktive lærer-elev-relation.
- Journalens dato udledes fra lektionens starts tidspunkt og lektionens IANA-tidszone.
- Historiske journalposter uden lektionlink bevares; databasefeltet er derfor nullable for historik, men kræves ved ny oprettelse.
- Lærerens journalformular viser gennemførte lektioner og forhindrer, at samme lektion journalføres to gange.
- API-tests og lokal browseraccept dækker hovedflowet. En separat reel loopback-E2E uden route-mocks verificerede browser → API → PostgreSQL, herunder lektionsbaseret journal-dato og audit-hændelse. Retention, fejltilstande, negative rettighedsscenarier og tværs enheder er ikke fuldt accepttestet.

### Verificeret på baseline

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test` – 106 bestået.
- `CI=true pnpm --filter @pil/api test` – 173 bestået, 0 fejlede, 0 sprunget over med embedded PostgreSQL, migrationer og seed.
- `pnpm --filter @pil/web test:browser` – browseraccept, learning journey og upload-retry bestået lokalt med installeret Playwright.
- `test:browser:real:analysis` – otte reale loopback-kontroller bestået for GUI-upload, idempotens, 413/retry med ny mindre fil, rå-/outsideradgang, elevens beslutningsgrænse og godkendt feedback uden route-mocks.
- Journal-P0 – atomisk post/audit, dublet-409, negative rolletests og reel PostgreSQL-retention med metadata-only audit bestået; fire GUI-tests dækker load-, gemfejl og tomtilstande.
- Separat midlertidig loopback-E2E uden route-mocks – reel browser → API → PostgreSQL-journalflow bestået; journalpostens felter, lektionsbaserede dato og audit-hændelse blev kontrolleret direkte i databasen.

### Centrale kilder på baseline

- [PR #222](https://github.com/smoeberg/PIL/pull/222)
- [PR #228](https://github.com/smoeberg/PIL/pull/228)
- [PR #233](https://github.com/smoeberg/PIL/pull/233)
- [PR #235](https://github.com/smoeberg/PIL/pull/235)
- [PR #237](https://github.com/smoeberg/PIL/pull/237)
- [PR #238](https://github.com/smoeberg/PIL/pull/238)
- [PR #239](https://github.com/smoeberg/PIL/pull/239)
- [Journal-API](https://github.com/smoeberg/PIL/blob/a5987ce78f579b8b581cc80d0645bf8095844720/apps/api/src/routes/teacher-lesson-journal-routes.ts)
- [Journalformular](https://github.com/smoeberg/PIL/blob/a5987ce78f579b8b581cc80d0645bf8095844720/apps/web/app/teacher/teacher-lesson-journal.tsx)
- [Analyse-API](https://github.com/smoeberg/PIL/blob/a5987ce78f579b8b581cc80d0645bf8095844720/apps/api/src/routes/audio-routes.ts)
- [Browseraccepttest](https://github.com/smoeberg/PIL/blob/a5987ce78f579b8b581cc80d0645bf8095844720/apps/web/scripts/browser-acceptance.mjs)

### PR #228 – stabilisering af lærerportalen

PR #228 er merged efter en kontraktmæssig revision. Den beholder null-sikkerhed for manglende sessions-/profilarrays og journalfelter samt tilhørende tests. Den forældede `lessonDate`-POST og browseracceptændringer blev fjernet, fordi `main` allerede kræver `scheduledLessonId` og har de nødvendige route-fixtures. Registerbaselinen er opdateret til den faktiske `main`.

### Rollekonklusion på baseline

- **Elev:** Øveflow, session/refleksion, noter, lyd, scorelag, progression og kommende lektioner findes. Eleven bruger det eksisterende sikre `/student/analysis-jobs`-endpoint og kan afvise egne AI-forslag. Den fulde rå analyse-detail er forbeholdt aktiv underviser. Upload kræver nu en fil, viser fejl ærligt og genbruger samme asset ved retry; identiske filbytes er idempotente, mens en ændret fil afvises med 409; idempotensen er verificeret mod reel PostgreSQL, lokal fillager og det reale browser → API-flow; 413/retry med en ny mindre fil samt outsider- og elevbeslutningsadgang er også verificeret. Analysejobstatus ved reload, lydbibliotek, kontoindstillinger, notifikationer og sikker musikalsk analysevisning mangler eller er fortsat delvise.
- **Lærer:** Elevprofil, kalender, undervisningsjournal, scorelag, analyse-review og feedback findes i kode. Kun aktiv underviser kan hente den rå analyse-detail for delte optagelser; kun aktiv underviser kan acceptere eller justere et forslag. Journalens hovedflow er lokalt verificeret med reel browser → API → PostgreSQL; atomisk post/audit, dublet-409, negative rolletests og reel retention er desuden testet. Retentionpolitikkens godkendelse samt reale fejl- og negative browserscenarier mangler fortsat fuld accept. Elevprofilen skal gøres til et samlet arbejdsområde; komplet lektie-/repertoireflow, rapportering og notifikationer mangler.
- **Organisation:** Oversigt, profilnavn, invitationer, medlemsoversigt, søgning/filtrering, rolleadministration, fraknytning og hændelsesvisning findes. Komplet medlemslivscyklus, databeskyttelsesopsætning og rapportering mangler. Organisationsadgang giver ikke adgang til private optagelser, noter eller analysepayloads.
- **PIL-admin:** Dashboard, brugeradministration, mail, driftsstatus og platformaudit findes. Rolle-/organisationsadministration, dybere job-/lager-/backupstyring og kontrolleret supportadgang mangler. Platformadministration må ikke blive en genvej til privat undervisningsindhold.

### Næste prioriterede slices

1. **P0:** Afstem journalens retentionpolitik og udvid med reale negative rettigheds- og fejlscenarier.
2. **P0:** Udvid det reale analyse-/upload-flow med former underviser, netværksafbrudt retry og filer tæt på størrelsesgrænsen; 413/retry og outsideradgang er allerede verificeret.
3. **P1:** Indlæs elevens analysejobstatus sikkert, færdiggør lydbibliotek og ret relations-/journal-/invitationfejl.
4. **P1:** Udvid browseraccept med negative rettigheds- og fejlscenarier.
5. **P2:** Færdiggør resten af arbejdspladserne og platformadministrationen. Issue #57, #59, #60 og #61 forbliver separate release gates.


## 25. Historik – elevkonto, sletning og reel accept (P1)

**Baseline:** `main` ved `a88b8f67cc8845f5d5a6ac895cd44b1005de92a9` (efter merged PR #244). Dette afsnit beskriver det historiske konto-slice. Den aktuelle status for analysejobstatus ved reload står i afsnit 26.

- Elevportalen har et `#konto`-område med kontooplysninger, konsekvensforklaring, bekræftelse/annullering, loading og fejlvisning.
- Bekræftet sletning kalder det eksisterende `DELETE /me`-endpoint og omdirigerer til login med en forklarende notice. API’et afslutter aktive relationer, sletter elevens egne data og rydder sessionscookie’en.
- Den fælles mobile portalnavigation kan bryde navigationspunkterne over flere linjer, så det ekstra konto-punkt ikke skaber horisontalt overflow ved 390 px.
- `test:browser:real:account` verificerer det reale browser → API → PostgreSQL-/fillager-flow med isolerede testbrugere, herunder audit, gammel session og lærerens fortsatte konto.
- E-mail- og sikkerhedsindstillinger står fortsat som åbne P1-arbejder.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test` – 109 bestået i 21 testfiler, herunder tre nye konto-tests.
- `CI=true pnpm --filter @pil/api test` – 174 bestået med embedded PostgreSQL.
- `PLAYWRIGHT_MODULE_PATH=/tmp/pil-playwright/node_modules/playwright pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået, herunder mobil overflow-kontrol og kontoens bekræftelse/annullering.
- `pnpm --filter @pil/api test:browser:real:account` – reel browser → API → embedded PostgreSQL-/lokal-fillager-flow bestået med isolerede fixtures og oprydning.


## 26. Historik – elevens analysejobstatus ved reload (P1)

**Baseline:** `main` ved `78311adf8c428ae17218ca80a871d189fd166d54` (efter merged PR #248). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Elevportalen henter elevens analysejobs via den sikre `/student/analysis-jobs`-projektion, når portalen indlæses, og mapper kun job-id, optagelses-id og status til optagelseslisten.
- Status for PENDING, RUNNING, COMPLETED og FAILED vises derfor også efter reload. Rå observationer, motormetadata og ikke-godkendte fortolkninger eksponeres ikke.
- Mens status hentes, vises ingen “Start analyse”-knap; ved hentefejl vises en fejl og knappen forbliver skjult for at undgå dubletjobs.
- Live-opdatering af jobstatus og visning af musikalske observationer er fortsat separate åbne punkter.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 110 bestået i 22 testfiler, herunder den nye sikre statusmapping.
- `CI=true pnpm --filter @pil/api test` – 175 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-learning-journey.mjs` – bestået separat, herunder elevportalens responsive kontrol.
- `pnpm --filter @pil/web test:browser` – stoppet i browseraccept ved en uafhængig organisation-admin-overflow ved 390 px (`document:459, body:459`); fejlen er ikke forårsaget af dette slice.
- `pnpm --filter @pil/web test:browser:real:analysis` – reel browser → API → PostgreSQL-flow bestået, herunder analysejobstatus efter reload og godkendt feedback uden rå analysedata.


## 27. Aktuel status – elevens lydbibliotek og delingskontrol (P1)

**Baseline:** `main` ved `6a858f36b5a9754d1b4b18f60a5986045897638d` (efter merged PR #250). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Elevportalen viser kun elevens egne optagelser i biblioteket og holder reference-lyd adskilt fra elevens egne optagelser.
- Biblioteket har sortering efter nyeste/ældste og varighed samt filter på lektie og delingsstatus. Retentiondato vises for hvert aktiv.
- Eleven kan ændre deling efter upload og tilbagekalde den med eksplicit bekræftelse. API’et kontrollerer ejerskab og kræver en aktiv lektierelation for ny deling; tilbagekaldelse til `PRIVATE` er også tilladt efter relationsophør.
- Sletning kræver bekræftelse. API’et fjerner filen i det private lager, sletter metadata og tilknyttede analysejobs og efterlader feedback uden lydreference. Begge handlinger auditlogges.
- Mobil-/browseraccept af det samlede bibliotek og netværksfejl under delings-/sletningshandlinger mangler fortsat fuld accept.

### Verifikation af dette slice

- Målrettede API- og GUI-tests – bestået, herunder ejerregler, deling/tilbagekaldelse, filter/sortering, retention og sletningsbekræftelse.
- `CI=true pnpm --filter @pil/api test` – 178 bestået med embedded PostgreSQL, herunder reel Prisma-kaskade og fillagersletning.
- `pnpm --filter @pil/web test` – 114 bestået i 23 testfiler.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-learning-journey.mjs` – bestået, herunder mobil overflow-kontrol ved 390 px og upload-retry.
- `pnpm --filter @pil/web test:browser` – stoppet i browseraccept ved den uafhængige organisation-admin-overflow ved 390 px (`document:459, body:459` i `browser-acceptance.mjs:214`); fejlen er ikke forårsaget af dette slice.


## 28. Aktuel status – PIL-adminnavigation og rollebaseret redirect

**Baseline:** `main` ved `6448480cc4b3fbb255ef408d86c6131c757b3479`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `/admin`, `/admin/users`, `/admin/organizations`, `/admin/mail`, `/admin/operations` og `/admin/audit` bruger nu den eksisterende `destinationForMe`-logik, når en autentificeret bruger ikke har PIL-adminrollen. Eleven sendes derfor til `/student` i stedet for den offentlige forside; organisationsadministratorer og undervisere følger samme rollebaserede landing som login.
- Bruger-, organisations-, mail-, drifts- og auditundersider har et ensartet **Tilbage til PIL-admin**-link til `/admin`. Driftsstatus og auditlog beholder deres eksisterende opdateringsknapper.
- Browseraccepten verificerer elevredirect fra samtlige seks adminsider samt tilbage-links fra alle fem undersider og navigerer tilbage til platformsoverblikket. Regressions-testen fejlede før rettelsen, fordi `/admin` sendte eleven til `/`.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 124 bestået i 25 testfiler.
- `CI=true pnpm --filter @pil/api test` – 178 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder de nye admin-navigationstests og mobil overflow-kontrol.
- `node scripts/browser-learning-journey.mjs` – bestået separat med loopback Next.js og Playwright.


## 29. Aktuel status – elevens live analysejobstatus (P1)

**Baseline:** `main` ved `f6d754c5a592528917c9eb55e9d65ada209b433b`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `useStudentAnalysisJobs` samler elevens sikre analysejobstatus i én hook og bruges af elevportalen. Den henter via `fetchStudentAnalysisJobStatuses()`, som kun mapper job-id, audioAssetId og status fra `/student/analysis-jobs`.
- PENDING- og RUNNING-job polles hvert 5. sekund. COMPLETED og FAILED stopper pollingen, mens en fejlet polling retries og rydder fejlen ved næste succes. Hooken rydder timere og afbryder sene svar ved deaktivering eller unmount.
- Nystartede jobs og sletning af optagelser opdaterer samme statusstate. Rå observationer og ikke-godkendte fortolkninger eksponeres ikke; godkendt analysefeedback forbliver en separat visning.
- Browser learning journey verificerer med route-mocks, at status skifter fra **Analyse kører** til **Analyse gennemført** uden reload. Hook-tests dækker aktiv polling, stop ved terminal status, retry efter netværksfejl, nystartede jobs, sletning og deaktiveret portal.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 178 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder live status uden reload og mobil overflow-kontrol.


## 30. Aktuel status – elevens lydbibliotekskontroller (P1)

**Baseline:** `main` ved `578e0c2a180a5159955c853c20e4a4498339f273`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browser learning journey dækker nu hele elevens kontrollerede lydflow: upload, live analysejobstatus, deling til den aktive lærer, tilbagekaldelse til PRIVATE og sletning efter eksplicit bekræftelse.
- Sletningsflowet kontrollerer også tomtilstanden efter at optagelsen er fjernet. API-kaldene er route-mocks, så browseraccepten verificerer GUI og klientstate; eksisterende enhedstests dækker bekræftelse og fejltilstande, mens reel API/databaseaccept for hele biblioteket fortsat mangler.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec node scripts/browser-learning-journey.mjs` – bestået med loopback Next.js og Playwright, herunder deling, tilbagekaldelse og bekræftet sletning.
- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 178 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder deling, tilbagekaldelse og bekræftet sletning.


## 31. Aktuel status – entydig statusvisning i elevportalen (P1)

**Baseline:** `main` ved `10dc2841d4b927e6da8face321029a416937f954`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Elevportalen har adskilt den fælles `apiNote` fra en ny `noteStatus`. Fælles handlinger som deling, upload og sessionsændringer renderes derfor kun én gang ved lektieområdet, mens note-specifikke succes- og fejlbeskeder kun vises ved private noter.
- Browser learning journey kræver én synlig notice for en delingshandling og verificerer desuden, at en gemt note ikke efterlader en note-besked ved lektierne. Sessionens start- og refleksionsnotices bruger den fælles statusplacering.

### Verifikation af dette slice

- Regressionstesten fejlede før rettelsen med to identiske notices og bestod efter adskillelsen.
- `pnpm --filter @pil/web exec node scripts/browser-learning-journey.mjs` – bestået med loopback Next.js og Playwright, herunder entydig notice og note-status.
- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 178 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder entydig notice og note-status.


## 32. Aktuel status – elevens afvisning af lærerinvitation (P1)

**Baseline:** `main` ved `d0fed5ce5458cb080fe7243306bcd9d4bd761ecf`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `declineInvite` anvender nu det returnerede `DECLINED`-relationship lokalt, før relationlisten genindlæses. Hvis refresh fejler, vises derfor **“Invitationen er afvist, men listen kunne ikke opdateres. Genindlæs siden.”** i stedet for en falsk afvisningsfejl.
- Invitationsboksen fjernes lokalt efter den gemte afvisning, og der oprettes ingen aktiv lærerrelation. Bekræftelse og annullering er også browseraccepttestet.
- De eksisterende API-tests dækker `DECLINED` og audit-hændelsen `relationship.declined`; browsertesten bruger route-mocks og ændrer ikke API’ets rettighedsmodel.

### Verifikation af dette slice

- Regressionstesten fejlede før rettelsen med timeout på den forkerte fejlbesked og bestod efter lokal opdatering af den gemte afvisning.
- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 179 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder afvist invitation ved refresh-fejl.


## 33. Aktuel status – organisationsinvitationer i browseraccept (P1)

**Baseline:** `main` ved `fa68272d5ebc9d4be0ddc00e237cecff4549957b`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept dækker organisationsadministratorens fulde invitationshandling: opret en STUDENT-invitation, kontroller rolle og `QUEUED`-mailstatus i listen, og tilbagekald derefter den afventende invitation.
- Efter tilbagekaldelse vises `REVOKED`, og handlingen **Tilbagekald** fjernes. API-kaldene er route-mocks; eksisterende enhedstests dækker også refresh-fejl, mens fuld reel API/databaseaccept fortsat mangler.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 179 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder organisationsinvitation oprettelse og tilbagekaldelse.


## 34. Aktuel status – lærerens AI-beslutninger i browseraccept (P1)

**Baseline:** `main` ved `ae0e1344771e8b0f843e1defdb696ba19af6dfa3`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept dækker lærerens tre beslutninger i analysevisningen: **Godkend forslag**, **Gem justering** og **Afvis forslag**. Beslutningspayloads og de lukkede statusvisninger kontrolleres efter genindlæsning.
- En tom faglig justering afvises lokalt uden API-kald, før den gyldige justeringstekst gemmes. API-kaldene er route-mocks; rå analysedata forbliver forbeholdt lærerens visning, mens elevens sikre projektion er uændret.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 180 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder godkendelse, justering og afvisning af AI-forslag.


## 35. Aktuel status – lærerens kalender i browseraccept (P1)

**Baseline:** `main` ved `cd170dfae56e469d34f8c3f1780a022fd101d76e`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Et separat kalenderbrowserflow opretter en undervisningstid med relation, titel og gyldige start-/sluttider, aflyser en planlagt lektion og opretter samt markerer en anden lektion som gennemført.
- Oprettelses- og statuspayloads samt de opdaterede visninger kontrolleres efter refresh. API-kaldene er route-mocks; eksisterende enhedstests dækker lektieoprettelse/knytning og refresh-fejl, mens fuld reel API/databaseaccept fortsat mangler.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 180 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder kalenderoprettelse, aflysning og gennemførsel.


## 36. Aktuel status – rollebaseret landing i browseraccept (P1)

**Baseline:** `main` ved `58d137c8ce2805e0b01825ee166f09589dde1abb`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept verificerer magic-link-login for `PIL_ADMIN`, aktiv organisationsadministrator, lærer og elev. Den kontrollerer også neutral indgang for organisationsadministrator uden medlemskab og for en ukendt rolle.
- Dev-login for lærer og elev samt portal-gates for de fire roller bruger de samme destinationer. API-kaldene er route-mocks; der er ikke ændret produktionskode i dette slice.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 180 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder rollebaseret landing og portal-gates.


## 37. Aktuel status – kalenderens lektieflow i browseraccept (P1)

**Baseline:** `main` ved `7f70a12b05b24a63d07d096983b6a9edb3adeb58`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Et isoleret browserflow opretter en lektie direkte på en planlagt undervisningstid med stykke, titel, instruktioner og øvetrin. POST-payload, `lessonId`-knytning og den opdaterede lektieliste efter refresh kontrolleres.
- En eksisterende, ikke-knyttet lektie vælges og knyttes via `PATCH /assignments/:id`. Payload og den opdaterede visning kontrolleres. API-kaldene er route-mocks; der er ikke ændret produktionskode i dette slice.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 180 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder kalenderens lektieoprettelse og -knytning.


## 38. Aktuel status – organisationsprofil i browseraccept (P1)

**Baseline:** `main` ved `667c4a37b8a0dd99db9da85af69673e17027e405`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept ændrer organisationsnavnet via `PATCH /organization-admin/organizations/org-1` og kontrollerer payload, det synlige navn og audit hændelsen `organization.updated`.
- API-kaldene er route-mocks; der er ikke ændret produktionskode i dette slice. Kontaktoplysninger, øvrige indstillinger og organisationsstatus er fortsat uden for dette afgrænsede flow.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 180 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder organisationsnavneændring og audit.


## 39. Aktuel status – lærerens private noter i browseraccept (P1)

**Baseline:** `main` ved `400c0a3337cd651d1adc0e6c470fbca1e25552b2`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept opretter, redigerer og sletter en privat undervisningsnote på den aktive elevprofil. POST-, PATCH- og DELETE-kaldene samt de opdaterede notervisninger kontrolleres.
- Sletning verificeres både ved annullering og bekræftelse, herunder tomtilstanden bagefter. API-kaldene er route-mocks; der er ikke ændret produktionskode i dette slice. Retentionpolitik og audit-review ligger fortsat uden for dette flow.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 180 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder private undervisningsnoter.


## 40. Aktuel status – organisationsmedlemmer i browseraccept (P1)

**Baseline:** `main` ved `0fd85ec311ce0a1b1d333dedcb6086ed1b9b86eb`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept søger på medlems e-mail, kontrollerer tomtilstanden ved et uden match og nulstiller søgningen.
- Filtrering efter medlemsrolle og kontostatus kontrolleres med både matchende og tomme resultater. API-kaldene er route-mocks; der er ikke ændret produktionskode i dette slice.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 180 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder organisationsmedlemmers søgning og filtrering.


## 40. Aktuel status – organisationsprofilens kontaktoplysninger (ORG-02, P1)

**Status:** Implementeret og merged i PR #305 på `main` (merge commit `99ffe62a5697b06f286056188db98d1c3035e749`).

- Organisationsadministratoren kan redigere kontaktperson, kontakt-e-mail og telefonnummer på organisationens profil. Felterne er valgfrie og kan nulstilles.
- Kontaktoplysninger gemmes på `Organization` med en additiv Prisma-migration.
- API'et returnerer kontaktfelterne i organisationsoversigten, validerer e-mailformat og feltlængder, afviser tomme PATCH-payloads og logger ændrede felter i `organization.updated`.
- Adgangen er afgrænset til aktive organisationsadministrator-medlemskaber for den konkrete organisation. ORG-11 er uden for scope.
- Browseracceptance dækker redigering af kontaktoplysninger og mobilvisning.

### Verifikation

- PR #305's obligatoriske CI blev gennemført før merge.


## 41. Aktuel status – brugeradministration i browseraccept (P1)

**Baseline:** `main` ved `99ffe62a5697b06f286056188db98d1c3035e749`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept søger på navn/e-mail og kontrollerer `q`-parameteren samt tomtilstanden ved et uden match.
- Rolle- og kontostatusfiltre kontrolleres via deres API-parametre. Deaktivering og genaktivering verificeres med bekræftelse, PATCH-payloads og den synlige kontostatus. API-kaldene er route-mocks; der er ikke ændret produktionskode i dette slice.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 filer.
- `CI=true pnpm --filter @pil/api test` – 180 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder brugeradministrationens søgning, filtre og kontostatus.


## 42. Aktuel status – browseroptagelse i learning journey (P1)

**Baseline:** `main` ved `879580a4f7e5e148862d2168e51813be17cb752a`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browser learning journey bruger kontrollerede `MediaRecorder`- og `getUserMedia`-mocks til at verificere start, stop, track-stop, varighed, kassér og tilladelsesafslag uden oprettelse af et lydasset.
- Regressionen afslørede, at mikrofonknapperne lå i en `<label>`, så `Kassér` også aktiverede `Start optagelse`. Kontrollerne er flyttet til en `<div>`, så kassér kun kasserer den aktuelle optagelse.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 184 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder browseroptagelse og tilladelsesafslag.


## 43. Aktuel status – refleksionsdeling i learning journey (P1)

**Baseline:** `main` ved `d517eb921a502777afc0e9c967770bd1fde54fe3`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browser learning journey deler en gemt refleksion med den aktive lærer, kontrollerer synligheden i lærerens elevprofil og tilbagekalder derefter delingen.
- Mock-API’et projicerer refleksionsteksten kun for eleven eller når delingen er aktiv. Efter tilbagekaldelse kontrolleres det, at teksten ikke længere vises i lærerens projektion. Der er ikke ændret produktionskode i dette slice.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 184 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder refleksionsdeling og tilbagekaldelse.


## 44. Aktuel status – elevens kalenderændringer i learning journey (P1)

**Baseline:** `main` ved `d4c0143941c687433534220e997361e176c7cca0`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Learning journey ændrer lektionens status via `PATCH /lessons/lesson-1` og kontrollerer, at en aflyst eller gennemført lektion forsvinder fra elevens kommende undervisning, mens tomtilstanden vises efter refresh.
- Gendannelse til `SCHEDULED` kontrolleres også, så flowet viser både statusændring og efterfølgende visning. API-kaldene er route-mocks; der er ikke ændret produktionskode i dette slice.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 129 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 184 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder elevens kalenderændringer.


## 45. Aktuel status – organisationsinvitationens fejltilstand (P1)

**Baseline:** `main` ved `caa934c0abced5720ca03b69550bfc5fd005aa4d`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept opretter en ny afventende invitation og simulerer HTTP 500 på `revoke`. Det kontrollerer den eksakte fejltekst, at invitationen forbliver `PENDING` med tilbagekald-knappen, og at der ikke vises en falsk success-notice.
- API-kaldene er route-mocks; der er ikke ændret produktionskode i dette slice. COM-10 og ORG-03 er opdateret med den nye fejlaccept.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 130 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 184 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder organisationsinvitationens fejltilstand.


## 46. Aktuel status – opret organisation i PIL-admin (P1)

**Baseline:** `main` ved `f1c722c3f6886b486d7db6fff4416d6af0d3d1cc`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `POST /admin/organizations` kræver en aktiv PIL-administrator, validerer `name` og `kind`, trimner navnet og opretter organisationen og `organization.created`-audit-hændelsen atomisk. Responsen indeholder kun organisationsmetadata, og auditloggen viser hændelsen som “Organisation oprettet”.
- `/admin/organizations` har en oprettelsesformular med loading, fejl og success. Browseraccept kontrollerer navnetrimning, at den nye række vises efter refresh, og at en fejlet POST viser fejl uden at tilføje en række. Deaktivering og vedligeholdelse er fortsat uden for dette slice.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 130 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 185 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder organisationoprettelse og fejltilstand.


## 47. Aktuel status – organisationsmedlemmers roller og adgangsgrænser (P1)

**Baseline:** `main` ved `c22b88b4a9ec94a1083cbe874b2306aee5743edd`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept verificerer, at en eksisterende medlemsrolle kan ændres fra `TEACHER` til `STUDENT` og tilbage til `TEACHER`, samt at fraknytning fortsat kræver den auditerede DELETE-handling med route-mocks.
- En `TEACHER` med aktivt `ORGANIZATION_ADMIN`-medlemskab redirectes fra `/student` til `/organization-admin`; private elevsektioner som optagelser og konto renderes ikke. Der er ikke ændret produktionskode i dette slice, og reel API/database-E2E mangler fortsat.

### Verifikation af dette slice

- `pnpm lint` og `pnpm typecheck` – bestået.
- `pnpm --filter @pil/web test` – 130 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 185 bestået med embedded PostgreSQL.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået med loopback Next.js og Playwright, herunder medlemsroller og privat elevadgang.


## 48. Aktuel status – administrativ relationsfejlsøgning (P1)

**Baseline:** `main` ved `43cdaa04d9a7525cc76acbc193a26bb3b7e64294`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `GET /admin/relationships` kræver en aktiv PIL-administrator og understøtter statusfilter. Responsen er begrænset til 100 relationer sorteret efter oprettelsestidspunkt og indeholder kun relations-id’er, organisations-id, status, tidsstempler, invitationsstatus/forsøg samt lærerens og elevens `{ id, displayName }`.
- Responsen eksponerer ikke invitationsfejltekst, e-mailadresser, private noter, optagelser, feedback eller analyseresultater. En focused API-test verificerer `401` for uautentificerede, `403` for undervisere, statusfilter og fravær af privat fixture-data.
- `/admin/relationships` har read-only søgning, statusfilter, tabel samt loading-, fejl-, tom- og privatlivstilstand. Dashboardlinket hedder `Undervisningsrelationer`.
- Browseraccept verificerer dashboardlink, søgning, statusfilter og at private fixture-værdier ikke vises. Relationer kan ikke ændres gennem denne side; ændring af rettigheder er fortsat uden for scope.

### Verifikation af dette slice

- Focused API-test `admin relationship troubleshooting is PIL-admin-only and exposes only safe metadata` – bestået.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået; `/admin/relationships` er med i Next.js `15.5.29`-buildet.
- `pnpm --filter @pil/web test` – 130 bestået i 26 testfiler.
- `CI=true pnpm --filter @pil/api test` – 186 bestået med embedded PostgreSQL.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder ADM-05-flowet og kontrol for uafangede browser-JavaScripter.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 49. Aktuel status – lærerens rapport og CSV-eksport (P1)

**Baseline:** `main` ved `2a07cf9efa20c87c0bb08334a0c466cbf717fff7` (efter merged PR #324). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `/teacher` viser panelet `Rapporter og eksport` med elevmetadata og aggregerede måltal for niveau, lektier, øvesessioner, afsluttede sessioner, delt feedback og seneste øvesession.
- `Eksportér CSV` henter `/teacher/reports/progress.csv` og downloader filen som `pil-elevrapport.csv`. Browseraccept verificerer både selve download-hændelsen og filnavnet samt en ærlig fejlbesked, hvis exporten fejler.
- En focused komponenttest afslørede, at en loadfejl også viste tomtilstanden `Ingen aktive elever at rapportere på.` Rapportpanelet har nu en separat `loadFailed`-tilstand, så fejl og tomtilstand ikke vises samtidig.
- Browseraccept verificerer desuden rapportens måltal, tomtilstand og loadfejl uden falsk tomtilstand. API-testen kontrollerer rolleadgang og minimal CSV uden feedbackindhold, observationer eller AI-prompt; rapporten henter ikke private noter eller rå analysedata. Der er ikke ændret API-kontrakt i dette slice.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/teacher-reports-panel.test.tsx` – 4 bestået.
- `pnpm --filter @pil/web test` – 134 bestået i 27 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået med embedded PostgreSQL efter `pnpm db:generate`.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder rapportvisning, CSV-download, tom- og fejltilstande.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 50. Aktuel status – individuel elevprofil (P1)

**Baseline:** `main` ved `853dab639952d78b8f08511252ff7b12ced37501` (efter merged PR #327). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept åbner elevprofilen via `Vis profil` og verificerer aktuelt niveau, målniveau, godkendt målstatus, lektier, øvesession, delt refleksion, feedback og godkendt progressionshistorik.
- Fixture-data inkluderer en anden relation, en anden elev og en ikke-delt ældre refleksion. Accepten kontrollerer, at disse data ikke vises i den valgte elevprofil, og at profilen kan lukkes igen.
- De eksisterende fokuserede tests for relationsfiltrering og historik er bestået. Der er ikke ændret produktionskode eller API-kontrakt i dette slice; fulde historikfiltre og reel API/database-E2E mangler fortsat.

### Verifikation af dette slice

- `cd apps/api && pnpm exec tsx --test ../web/app/teacher/student-profile-data.test.ts ../web/app/teacher/teacher-student-history.test.ts` – 6 bestået.
- `pnpm --filter @pil/web test` – 134 bestået i 27 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået med embedded PostgreSQL efter `pnpm db:generate`.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder det komplette elevprofilflow.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 51. Aktuel status – filtre for elevens undervisningshistorik (P1)

**Baseline:** `main` ved `deff7cb3bf83447b0692785f6a443bbdc3863ae1` (efter merged PR #328). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `filterTeacherStudentHistory` understøtter `ALL` samt `practice`, `progression`, `feedback` og `journal`, uden at ændre den eksisterende datorækkefølge.
- Elevprofilen har en tilgængelig filtergruppe med knapperne `Alle`, `Øvesessioner`, `Progression`, `Feedback` og `Journal`. Antallet følger det aktive filter med korrekt ental/flertal, og visningsgrænsen på 40 gælder det filtrerede resultat.
- Når et filter ikke har hændelser, vises `Ingen hændelser matcher filteret.` i stedet for at påstå, at eleven slet ingen historik har.
- Browseraccept verificerer feedbackfilter, journalens tomfiltertilstand og tilbagevenden til alle hændelser. De eksisterende kontroller for relations- og elevadskillelse køres stadig. Der er ikke ændret API-kontrakt eller datamodel; adgang ved lærerskift og reel API/database-E2E mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/teacher-history-filter.test.ts` – 3 bestået.
- `cd apps/api && pnpm exec tsx --test ../web/app/teacher/student-profile-data.test.ts ../web/app/teacher/teacher-student-history.test.ts` – 6 bestået.
- `pnpm --filter @pil/web test` – 137 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 186 bestået og 1 fejlet: `muse bridge drives an analysis job against a real database` (`apps/api/src/db.test.ts:969`, forventet `[200, 409]`, faktisk `[200, 200]`). Fejlen er i den eksisterende AI-concurrency-test og er ikke ændret i dette GUI-slice.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder historikfiltrene.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 52. Aktuel status – mobil og tastatur for elevprofilens historikfiltre (P1)

**Baseline:** `main` ved `8b9bbe08706ae2f60b9161fabc1f6c84b97d6bea` (efter merged PR #329 og efterfølgende `main`-opdateringer). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept aktiverer `Feedback`-filteret med Enter og kontrollerer, at dets `aria-pressed` bliver `true`.
- Efter tilbagevenden til `Alle` kontrolleres både det korrekte hændelsesantal og `aria-pressed="true"` på `Alle`-knappen.
- `assertResponsiveAndKeyboard` kontrollerer ingen horisontal overflow ved 390, 768 og 1280 px samt et synligt tastaturfokus for den åbne elevprofil med historikfiltre.
- Der er ikke ændret produktionskode, API-kontrakt eller datamodel i dette slice. Fuld skærmlæser-, kontrast- og WCAG-gennemgang samt reel API/database-E2E mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 137 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået med embedded PostgreSQL efter `pnpm db:generate`.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder tastatur- og responsive kontrol af historikfiltrene.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 53. Aktuel status – evidensanmodning i analyse-review (P1)

**Baseline:** `main` ved `8aaf7bf2fb683911eed597a2f12e3b177add6d3e` (efter merged PR #335). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Læreren kan vælge `Bed om mere evidens` for et AI-forslag i analyse-review. Handlingen bruger den eksisterende beslutningsroute med status `REQUEST_MORE_EVIDENCE` og uden `adjustedText`.
- Den fokuserede klienttest kontrollerer det præcise payload og cookie-autentificering. Browseraccept verificerer notice’en `Der er anmodet om mere evidens. Der sendes ikke feedback til eleven.` samt den låste status `Afventer mere evidens; ingen elevfeedback er sendt.`
- Der er ikke ændret produktionskode eller API-kontrakt i dette slice. Fuld opfølgning på den efterspurgte dokumentation og reel API/database-E2E mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/analysis-review.test.ts` – 3 bestået.
- `pnpm --filter @pil/web test` – 138 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået og 1 fejlet ud af 188: `muse bridge drives an analysis job against a real database` (`apps/api/src/db.test.ts:969`, forventet `[200, 409]`, faktisk `[200, 200]`). Fejlen er i den eksisterende AI-concurrency-test og er ikke ændret i dette GUI-slice.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder evidensanmodningen.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 54. Aktuel status – elevens historik over tidligere lærere (P1)

**Baseline:** `main` ved `f0322c49539b4fee7075bad7a9e836ad6f6561ee` (efter merged PR #337). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Elevportalen viser panelet `Tidligere lærere` for relationer med status `ENDED`, med lærerens visningsnavn/e-mail, relationsperiode og de lektier, hvis `relationship.id` matcher relationen.
- `buildPreviousTeacherHistory` udelader aktive, afviste, tilbagekaldte og afventende relationer samt deres lektier. Der er ikke ændret API-kontrakt eller datamodel; fuld reel API/database-E2E for hele relationshistorikken mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/student-history.test.ts` – 4 bestået.
- `pnpm --filter @pil/web test` – 140 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 188 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder previous-teacher-flowet og kontrollen af, at aktive/afviste relationer ikke medtages.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 55. Aktuel status – journalens gemfejl og retry i browseraccept (P1)

**Baseline:** `main` ved `4c72c420ed026a3b3b15b68b38bbd29bbe9fbe4c` (efter merged PR #338). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept kontrollerer journalens tomtilstand og derefter et mislykket POST med route-mock. Den viser den eksakte fejl `Registreringen kunne ikke gemmes. Kontrollér din aktive elevrelation, og prøv igen.`, bevarer både valgt lektion og opsummering, viser ikke falsk success og beholder tomtilstanden.
- Efter retry uden fejlmock gemmes samme payload, og den eksisterende accept af den strukturerede journalpost består stadig. Der er ikke ændret produktionskode eller API-kontrakt i dette slice; de fokuserede komponenttests dækker også load-/lektionsfejl og bevarede poster.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/teacher-lesson-journal.test.tsx` – 4 bestået.
- `pnpm --filter @pil/web test` – 140 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået og 1 fejlet ud af 188: `muse bridge drives an analysis job against a real database` (`apps/api/src/db.test.ts:969`, forventet `[200, 409]`, faktisk `[200, 200]`). Fejlen er i den eksisterende AI-concurrency-test og er ikke ændret i dette GUI-slice.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder `PASS teacher keeps the journal draft and empty state when saving fails` og den efterfølgende vellykkede retry.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 56. Aktuel status – elevens lektiedetaljer uden nodevisning (P1)

**Baseline:** `main` ved `22b1e1101d078998353cc690352ad435a630c165` (efter merged PR #339). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept bruger en lektie med mål, instruktioner, nodeversion, to øvetrin og to referencelignende lydfiler. Detaljerne kontrolleres både i `#mine-lektier` og i øvecoachen.
- Kun lyd med `kind: REFERENCE`, matchende `assignmentId`, `sharingScope: ASSIGNMENT` og et checksum vises som referencelyd; en `PRIVATE` reference udelades. Der er ikke ændret produktionskode eller API-kontrakt i dette slice. Passagevisning i ScoreViewer, fulde relationsskiftaccept og reel API/database-E2E mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/reference-audio.test.ts tests/practice-coach.test.tsx` – 7 bestået.
- `pnpm --filter @pil/web test` – 140 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 188 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder `PASS student sees assignment goal, instructions, score version, reference audio and practice steps`.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 57. Aktuel status – licens og proveniens for reference-lyd (P1)

**Baseline:** `main` ved `c75de75732f016f1289118c17781a27400a741e9` (efter merged PR #340). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Lærerens `#lyd`-formular har nu kilde/proveniens, en `Rettighedsstatus`-vælger med sikker standard `UNKNOWN` og delingsvalg. `AudioAssetInput` og POST-payloadet understøtter `rightsStatus`, som allerede findes i API’et. Lydlisten viser rettighedsstatus sammen med delingsstatus og proveniens.
- Browseraccept verificerer tomtilstand, det præcise payload med `LICENSED`, synlig `Licenseret`/`Delt på lektien`/proveniens og nulstilling til `UNKNOWN` efter gemning. Den kontrollerer også, at success-noticen kun vises én gang.
- Browseraccept afslørede, at samme `apiNote` blev renderet i både `#lektier-api` og `#progression`. Feedbackhandlinger bruger nu separat `feedbackNote` i `#progression`, mens øvrige lærerhandlinger bevarer `apiNote` i `#lektier-api`. Learning journey bekræfter begge placeringer. Der er ikke ændret API-kontrakt eller datamodel; reel filupload og fuld licens-E2E mangler fortsat.

### Verifikation af dette slice

- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder `PASS teacher adds reference audio with provenance, rights status and assignment sharing`.
- `pnpm --filter @pil/web test` – 140 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået og 1 fejlet ud af 188: `muse bridge drives an analysis job against a real database` (`apps/api/src/db.test.ts:969`, forventet `[200, 409]`, faktisk `[200, 200]`). Fejlen er i den eksisterende AI-concurrency-test og er ikke ændret i dette GUI-slice.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 58. Aktuel status – reference-lyd filupload og retry (P1)

**Baseline:** `main` ved `888d62a805c9d7ce9bd76ef8969e475938d453e9` (efter merged PR #341). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Lærerens `#lyd`-flow bruger `AudioUploadSession` for filupload, mens metadata-only reference-lyd fortsat oprettes via `postAudioAsset`. Et pending asset og fil genbruges ved retry; en ny valgt fil erstatter den pending fil på samme asset. Knapperne viser `Gemmer…` og `Prøv upload igen`, og den gamle fejl ryddes ved retry.
- Browseraccept bruger en gyldig WAV-fil, lader første filupload fejle og derefter lykkes. Den kontrollerer kun ét asset-POST, to fil-POSTs på samme asset, det præcise payload med varighed og rettigheder samt success-notice og afspilningsknap. De fokuserede `AudioUploadSession`-tests dækker også tomfil og retry med ny fil.
- Der er ikke ændret API-kontrakt eller datamodel. Reel API/database-/fillager-E2E for hele uploadflowet mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/audio-upload.test.ts` – 3 bestået.
- `pnpm --filter @pil/web test` – 140 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået og 1 fejlet ud af 188: `muse bridge drives an analysis job against a real database` (`apps/api/src/db.test.ts:969`, forventet `[200, 409]`, faktisk `[200, 200]`). Fejlen er i den eksisterende AI-concurrency-test og er ikke ændret i dette GUI-slice.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder `PASS teacher retries reference audio file upload on the same asset`.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 59. Aktuel status – elevens kalenderdetaljer og relationsskift (P1)

**Baseline:** `main` ved `aa66bf1527fe266163eb0cb70f2baadcbf416ce8` (efter merged PR #342). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept verificerer lektionstitel, lærer, dato og tid i `Europe/Copenhagen`, lektietitel/instruktion, frist samt en ærlig tom lektieliste for en anden lektion.
- Efter relationsskift vises den nye lærer og lektion uden den gamle i kalenderpanelet. Et mislykket `/lessons`-kald viser den eksakte loadfejl uden falsk tomtilstand, og en tom respons viser den forventede empty state. Der er ikke ændret produktionskode eller API-kontrakt i dette slice; reel API/database-E2E mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/student-lesson-schedule.test.tsx` – 3 bestået.
- `pnpm --filter @pil/web test` – 140 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået og 1 fejlet ud af 188: `muse bridge drives an analysis job against a real database` (`apps/api/src/db.test.ts:969`, forventet `[200, 409]`, faktisk `[200, 200]`). Fejlen er i den eksisterende AI-concurrency-test og er ikke ændret i dette GUI-slice.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder fuld kalenderdetalje, relationsskift, loadfejl og empty state.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 60. Aktuel status – journalens loadfejl og gendannelse (P1)

**Baseline:** `main` ved `c24c48e3fc3505efb83243f425d561ea1ac9bdc7` (efter merged PR #343). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept lader journalens GET fejle efter en vellykket registrering. Den viser den eksakte fejl `Undervisningsjournalen kunne ikke hentes.`, uden falsk tomtilstand og uden den tidligere post. Efter reload uden fejlmock vises den gemte journalpost igen.
- Der er ikke ændret produktionskode eller API-kontrakt i dette slice. De fokuserede komponenttests dækker load-/lektionsfejl og bevarede poster; reel API/database-E2E for hele journalflowet mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web exec vitest run tests/teacher-lesson-journal.test.tsx` – 4 bestået.
- `pnpm --filter @pil/web test` – 140 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 187 bestået og 1 fejlet ud af 188: `muse bridge drives an analysis job against a real database` (`apps/api/src/db.test.ts:969`, forventet `[200, 409]`, faktisk `[200, 200]`). Fejlen er i den eksisterende AI-concurrency-test og er ikke ændret i dette GUI-slice.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder `PASS teacher sees an honest journal load error without a false empty state` og `PASS teacher journal recovers after a successful reload`.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.


## 61. Aktuel status – mobil og tastatur for tidligere lærere og reference-lyd (P1)

**Baseline:** `main` ved `c720734f2dedf6e652d138fcb5dae65d555dd60d` (efter merged PR #344). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `assertResponsiveAndKeyboard` køres nu på elevens `#tidligere-laerere`-panel og lærerens `#lyd`-formular ved 390, 768 og 1280 px. Begge kontrollerer ingen horisontal overflow og et synligt tastaturfokus.
- Der er ikke ændret produktionskode eller API-kontrakt i dette slice. Fuld skærmlæser-, kontrast- og WCAG-gennemgang samt reel API/database-E2E mangler fortsat.

### Verifikation af dette slice

- `node scripts/browser-acceptance.mjs` – bestået med loopback Next.js og Playwright, herunder `PASS Student previous teachers is responsive at mobile/tablet/desktop widths and keyboard-focusable` og `PASS Teacher reference audio is responsive at mobile/tablet/desktop widths and keyboard-focusable`.
- `pnpm --filter @pil/web test` – 140 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 188 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright.

## 62. Aktuel status – organisationsaudit for invitationshændelser (P2)

**Baseline:** `main` ved `2b4574a8c2420caa6ebd97a6a1fe61f0395e2ae6` (efter merged PR #345). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `OrganizationInvitations` kalder nu en valgfri `onChanged`-callback efter vellykket oprettelse og tilbagekaldelse. Organisationssiden genindlæser auditlisten via `refreshOrganizationAudit`, så hændelserne “Organisationsinvitation oprettet” og “Organisationsinvitation tilbagekaldt” vises uden genindlæsning af siden. Audit-genindlæsningen kaster ikke fejl videre til invitationsflowet, så en fejlet auditopdatering ikke giver en falsk invitationsfejl.
- Auditetiketten for `relationship.declined` er tilføjet som “Elev afviste invitation”, så afviste elevinvitationer ikke længere vises som generisk “Administrativ hændelse”.
- Fokuseret enhedstest verificerer callback'en efter både oprettelse og tilbagekaldelse. Browseraccept verificerer de tre auditvisninger: afvist invitation ved indlæsning samt oprettet/tilbagekaldt invitation uden reload.
- Der er ikke ændret API-kontrakt eller datamodel i dette slice. Fuld audit for alle administrative handlinger (herunder mailfejl og platformhandlinger) mangler fortsat under ORG-12.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 141 bestået i 28 testfiler, herunder den nye onChanged-regressionstest.
- `CI=true pnpm --filter @pil/api test` – 188 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright, herunder `PASS organization audit labels a declined student invitation`, `PASS organization audit shows the created invitation event without reload` og `PASS organization audit shows the revoked invitation event without reload`.

## 63. Aktuel status – read-only driftmonitorering i PIL-admin (P2)

**Baseline:** `main` ved `d36567702995a4c7833a5844e6168d695de05d99` (efter merged PR #346). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept dækker nu selve `/admin/operations`-siden: workerstatus (sund/ikke tilgængelig/ikke konfigureret), køpaneler for Muse-analyse, undervisningsinvitationer og organisationsinvitationer (afventer, behandles/kører, sendt/fuldført, fejlet, dead letters, udløbne leases, ældste ventende og planlagte retries) samt seneste analysejob med motor, forsøg, lydmetadata, lease og retention og seneste fejlede job.
- Accepten verificerer også opdatering af snapshot'et via knappen "Opdatér status", tomtilstanden for analysejob og fejltilstanden uden falske metrics. Den kontrollerer desuden, at ingen konto-e-mails eller private data vises på driftssiden.
- Der er ikke ændret produktionskode eller API-kontrakt i dette slice. Jobliste med retries, lease-håndtering og genkørsel (ADM-07), alarmer og afhængigheder (ADM-13) samt samlet mail-outbox-fejlsøgning (ADM-09) mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 141 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 188 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright, herunder `PASS PIL administrator can inspect read-only operations queues, workers and recent jobs`, `PASS operations refresh reloads the monitoring snapshot`, `PASS operations recent jobs empty state` og `PASS operations load error does not show false metrics`.

## 64. Aktuel status – mailadministration og ærlige fejltilstande (P2)

**Baseline:** `main` ved `6531987a978a52d522d65b3474810313e76cc795` (efter merged PR #347). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept for `/admin/mail` dækker mailserverkonfiguration (felter, AKTIVERET-status og adgangskode-placeholder uden at vise hemmeligheden), gemning af indstillinger, forbindelsestest, testmail, skabelonredigering med forhåndsvisning, revisionsindlæsning, ny skabelonversion, skabelontest samt loadfejl uden falsk konfiguration.
- To produktionsfejl er rettet: skabelonforhåndsvisningens variabel-erstatning brugte en regex med `\\s`, så `{{link}}` og øvrige variabler aldrig blev erstattet; regex'en er rettet til `\s`. Ved loadfejl blev den tomme konfiguration desuden renderet med falsk status; panelerne vises nu kun efter succesfuld indlæsning, mens handlingsfejl fortsat bevarer det indlæste indhold.
- Samlet overvågning af outbox, retries og fejlsøgning (ADM-09) mangler fortsat; driftsoversigten på `/admin/operations` viser kømetrics.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 141 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 188 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright, herunder 7 nye mail-PASS og `PASS mail admin load error does not show a false configuration`.

## 65. Aktuel status – lærerens scorelag i browseraccept (P2)

**Baseline:** `main` ved `e376d76bd9a61eb44121efbd4c08867240d06ddc` (efter merged PR #348 og #349). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Ny isoleret browseraccept for `ScoreLayersPanel` i lærerportalen (åbnet via "Vis noder"): visning af lærer- og elevlaget, tonehøjderettelse og note i lærerlaget med forventet revision i payload'en, revisionshistorik med startrevision, forslag til elevens rettelse med begrundelse, konfliktnotice (409) med genindlæsning og ærlig loadfejl med "Prøv igen".
- Der er ikke ændret produktionskode eller API-kontrakt i dette slice. Elevens godkendelse/afvisning af forslag (TCH-25) og det komplette nodeforankrede flow mangler fortsat.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 141 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 188 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright, herunder 7 nye scorelag-PASS.

## 66. Aktuel status – elevens scorelag og forslag i browseraccept (P2)

**Baseline:** `main` ved `9256e170d731020a7cfa8c2da0c86d2866f8052c` (efter merged PR #352). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Ny isoleret browseraccept for `ScoreLayersPanel` i elevportalen (åbnet via "Vis noder"): visning af begge lag, lærerens noter og lærerens ventende forslag med begrundelse; godkendelse af forslag med ny gældende elevrevision og besluttet-status; afvisning uden ændring af nodevia; udløbt forslag ved konflikt (409); elevens egen tonehøjderettelse i elevlaget med revisions-CAS; ærlig loadfejl med "Prøv igen".
- Der er ikke ændret produktionskode eller API-kontrakt i dette slice. Det komplette nodeforankrede flow mangler fortsat.
- Browseracceptens pageerror-handlers er nu mærket med kilde-side, så en intermitterende clientside-fejl kan spores til den præcise side ved et evt. tilbagefald.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 141 bestået i 28 testfiler.
- `CI=true pnpm --filter @pil/api test` – 188 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright, herunder 6 nye elev-scorelag-PASS.

## 67. Aktuel status – registerkorrektion for organisationsprofil (P3)

**Baseline:** `main` ved `765ea632f69aadb1aaa74893590880044125ccef` (efter merged PR #355). Dokumentationsændring uden kodeændringer.

- ORG-02-rækken er rettet: kontaktoplysninger (kontaktperson, e-mail, telefon) er allerede understøttet af PATCH `/organization-admin/organizations/:id` og GUI'en, og browseraccept verificerer payload'en `{ contactPerson, contactEmail, contactPhone }` samt de opdaterede værdier (`PASS organization administrator updates contact person, e-mail and phone`). Rækken sagde tidligere fejlagtigt, at kontaktoplysninger manglede.
- Verifikation af denne ændring: genlæsning af registeret mod `apps/api/src/routes/organization-admin-routes.ts` og `apps/web/scripts/browser-acceptance.mjs`; ingen kodeændret, så test-suites er ikke påkrævet.

## 68. Aktuel status – lærerens adgang ved lærerskift (P2)

**Baseline:** `main` ved `c01ace8fa40c7274e508c22038749ddd3503c948` (efter merged PR #356 og #357). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Ny PostgreSQL-integrationstest (`teacher-change-access.postgres.integration.test.ts`) verificerer safe projection ved lærerskift: ny lærer ser kun egne relationsnoter, tidligere lærer og lærer uden relation får 404, elev får 403, uautentificerede får 401, ny lærer kan ikke redigere tidligere lærers note, og progression kræver aktiv relation.
- Ny browseraccept for lærerprofilen ved lærerskift: ny lærer ser aktuelle lektier og egne private noter uden tidligere læreres noter, afsluttede relationer vises som historik, og tidligere lærer uden aktiv relation kan ikke åbne elevprofilen.
- Rettet produktionsfejl: elevprofilens lektieliste crashede på lektier uden nodeversion (`pieceVersion` er nullable); visningen bruger nu optional chaining med fallback.

### Verifikation af dette slice

- `CI=true pnpm --filter @pil/api test` – 196 bestået med embedded PostgreSQL (188 eksisterende + 8 nye).
- `pnpm --filter @pil/web test` – 141 bestået i 28 testfiler.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright, herunder 2 nye lærerskift-PASS.

## 69. Aktuel status – registerkorrektion for elevens scorelag (P3)

**Baseline:** `main` ved `b1dbbafd1509b17e6e6f57411efa860a20c280b3` (efter merged PR #359 og #360). Dokumentationsændring uden kodeændringer.

- STU-14-rækken er opdateret fra "Delvist" til "Findes – browseraccepttestet": adskillelsen mellem lærerens scorelag og elevens eget lag er verificeret i browseraccept for begge portaler (TCH-24/TCH-25), hvor "Lærerlaget" og "Elevlaget" vises separat markeret med revisionsnumre.
- Verifikation af denne ændring: genlæsning af registeret mod assertionerne i `apps/web/scripts/browser-acceptance.mjs`; ingen kodeændret, så test-suites er ikke påkrævet.

## 70. Aktuel status – elevens ugeplan med dag-/ugeopdeling (P2)

**Baseline:** `main` ved `f7332954880e18d297b6c7457acf8392f41cf69c` (efter merged PR #362). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- `StudentLessonSchedule` grupperer nu kommende undervisningstider i "I dag", "Denne uge" (næste 7 kalenderdage) og "Senere" via den rene funktion `groupLessonsByPeriod` i `lesson-schedule-groups.ts`. Grupperingen bruger kalenderdagen i hver lektions egen tidszone, udelader tomme grupper og bevarer kronologisk rækkefølge. Fortids- og aflyste tider filtreres som før.
- Ny enhedstest `lesson-schedule-groups.test.ts` (5 tests) dækker gruppegrænser (dag 7/8), tidszoneforskelle, tomme grupper og rækkefølge.
- Ny browseraccept verificerer de tre grupper med lektioner og lektier/frister samt at fortids- og aflyste tider ikke vises (deterministisk dato via Playwright Date-init-script).
- Ægte prioritetsmarkering pr. opgave er bevidst ikke medtaget: det kræver et prioritetsfelt i API/data-modellen og afventer kontraktbeslutning.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 146 bestået i 29 testfiler (141 eksisterende + 5 nye).
- `CI=true pnpm --filter @pil/api test` – 196 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright, herunder `PASS student sees today, this week and later lesson groups with homework`.

## 71. Aktuel status – lærerens visning af historikadgang (P2)

**Baseline:** `main` ved `753450231f89b3d421446aa5fa0afc43b0c4455c` (efter merged PR #363). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Lærerens elevprofil henter nu `/access-grants` og viser adgangsstatus for elevens tidligere historik ved siden af historie-sektionen: "afventer elevens godkendelse" (med note om at data fra den aktive relation er synlig), "godkendt" og "tilbagekaldt". Panelet vises kun, når der findes en anmodning for eleven.
- Browseraccept verificerer alle tre statuser gennem reloads med route-mocks i lærerskift-flowet. Ingen API-ændringer; elevens eget godkendelsesflow er uændret.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 146 bestået i 29 testfiler.
- `CI=true pnpm --filter @pil/api test` – 198 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey med loopback Next.js og Playwright, herunder 3 nye adgangsstatus-PASS.

## 72. Aktuel status – lærerens visning af elevens øvesessioner (P3)

**Baseline:** `main` ved `afbf9a8aa6d8fdeec5ab811cd2ae6be245ee598b` (efter merged PR #365). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- TCH-10-rækken er opdateret til "Findes – browseraccepttestet": elevprofilens historie viser delte øvesessioner med tidslinje, varighed og gennemførte trin. Browseraccepten er styrket med en assertion på sessionens varighed ("20 min.") og trinstatus ("1 af 1 trin gennemført") ud over de eksisterende checks for delte refleksioner og safe projection.
- Ingen produktionskode ændret.

### Verifikation af dette slice

- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey (130 PASS), herunder den styrkede profil-accept med varighed og trinstatus.
- `pnpm --filter @pil/web test` – 146 bestået i 29 testfiler.
- `CI=true pnpm --filter @pil/api test` – 198 bestået med embedded PostgreSQL.
- `pnpm lint` og `pnpm typecheck` – bestået. Ingen produktionskode ændret, så build er ikke påkrævet.

## 73. Aktuel status – registerpræcisering for e-maillevering (P3)

**Baseline:** `main` ved `19196e2bd178be1083617c9596f579d3665b4d00` (efter merged PR #366). Dokumentationsændring uden kodeændringer.

- COM-03-rækken er præciseret: den forældede historiknote om manglende genindlæsning efter workerbehandling er fjernet, og rækken beskriver nu den aktuelle verificerede statusvisning (QUEUED/SENT/FAILED samt gensendelse ved fejl) og organisationsinvitationens browseraccepttestede køstatus. Reel ende-til-ende-verifikation af workerens asynkrone statusopdatering står fortsat som åbent punkt.
- Verifikation af denne ændring: genlæsning af registeret mod statusvisningen i `apps/web/app/teacher/page.tsx` og organisationsflowets browseraccept; ingen kodeændret, så test-suites er ikke påkrævet.

## 74. Aktuel status – lektie-editor med instruktioner, frist og mål (P2)

**Baseline:** `main` ved `19196e2bd178be1083617c9596f579d3665b4d00` (efter merged PR #368). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Lærerportalen har nu en editorformular (`AssignmentEditForm`) til redigering af lektiens titel, instruktioner, frist (`datetime-local`) og læringsmål (valgfri, fra elevens progression via `goalsFromProgression`). Gem sender `PATCH /assignments/:id` med alle felter via `buildAssignmentPatch` (tom instruktion/frist/mål som null); API'et understøtter allerede felterne, så ingen API-ændring er nødvendig.
- `Assignment`-typen er udvidet med valgfri `dueAt`, og `patchAssignment` understøtter nu `levelGoalId`.
- Ny enhedstest `assignment-edit.test.ts` (5 tests) dækker datetime-konvertering, payload-bygning og mål-samling. Browseraccept verificerer forudfyldte felter, PATCH-payload, opdateret visning og persistence efter reload.
- Ikke medtaget: passager/trin/tempo/hånd og arkivering (TCH-23) — separate slices.

### Verifikation af dette slice

- `pnpm --filter @pil/web test` – 151 bestået i 30 testfiler (146 eksisterende + 5 nye).
- `CI=true pnpm --filter @pil/api test` – 198 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey (132 PASS), herunder `PASS teacher edits lesson title, instructions, deadline and goal` og `PASS edited lesson persists after reload`.

## 75. Aktuel status – central virksomhedsprofil for PIL-platformen (P1)

- Platformens virksomhedsidentitet er adskilt fra kundernes `Organization`-poster. Den gemmes i den globale `PlatformProfile`-model, som er en singleton med databasehåndhævet id=1.
- Der oprettes ingen profilrække og indlæses ingen standardværdier ved migration, seed eller opstart. Navn, juridisk navn, CVR, adresse, land og kontaktoplysninger er tomme, indtil en aktiv PIL-administrator gemmer dem i `/admin/platform-profile`.
- API'et eksponerer kun læsning og opdatering for aktive `PIL_ADMIN`-brugere. Opdateringer registreres i platformens auditlog med ændrede feltnavne – ikke de indtastede person- eller virksomhedsoplysninger.
- Profilen er konfiguration, ikke en juridisk afgørelse: datafelterne fastslår ikke i sig selv, hvem der er dataansvarlig, databehandler eller kontraktpart. Disse roller skal godkendes særskilt.
- Accept: tom database giver tom formular; ingen virksomhedsidentitet vises før administratorindtastning; CVR kan stå tomt; data kan læses tilbage; ugyldig e-mail afvises; andre roller får 403; auditloggen indeholder kun feltnavne.
## 76. Aktuel status – sletning af lektier med historikregler (P2)

**Baseline:** `main` ved `d6c447e9517966d64b57b56a80085b72d8ee5493` (efter merged PR #371). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Ny PostgreSQL-integrationstest (`assignment-delete.postgres.integration.test.ts`) verificerer sletningsreglerne: uautentificeret 401, ikke-forfatter 403, øvesessioner 409, afsluttet relation 409 og succes 204 med `assignment.deleted`-audithændelse.
- Ny browseraccept verificerer bekræftelsesflowet (Slet → Bekræft sletning?), at lektien fjernes ved succes, og at lektien bevares med ærlig fejlbesked når sletningen fejler på grund af øvesessioner.
- Arkivering (TCH-23's andet halvdel) findes ikke i API'et og afventer kontraktbeslutning; ingen produktionskode ændret i dette slice.

### Verifikation af dette slice

- `CI=true pnpm --filter @pil/api test` – 204 bestået med embedded PostgreSQL (198 eksisterende + 6 nye).
- `pnpm --filter @pil/web test` – 151 bestået i 30 testfiler.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey (134 PASS), herunder 2 nye sletnings-PASS.


## 77. Aktuel status – browseraccept af virksomhedsprofilen i PIL-admin (P2)

**Baseline:** `main` ved `a440143186e792a8b49e06fa2132f1536fd0f22f` (efter merged PR #372). Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Ny browseraccept for `/admin/platform-profile` (introduceret i PR #371/#373): tom tilstand uden forudfyldte oplysninger ("Ikke konfigureret"), gem med fuld PUT-payload og notice, "Oplysninger indtastet"-status, persistence efter reload ("Sidst gemt"), ærlige gem- og loadfejl samt redirect for ikke-administratorer.
- Ingen produktionskode eller API-kontrakt ændret i dette slice; accepten dokumenterer den eksisterende side fra afsnit 75.

### Verifikation af dette slice

- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey (140 PASS), herunder 6 nye platform-profile-PASS.
- `pnpm --filter @pil/web test` – 151 bestået i 30 testfiler.
- `CI=true pnpm --filter @pil/api test` – 208 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.

## 78. Aktuel status – danske audit-etiketter for mail og virksomhedsprofil (P2)

**Baseline:** `main` ved `65673d94f89c04f1f3a3555602983b8b8cab2050`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Platformens auditlog oversætter nu de eksisterende hændelser `platform_profile.updated`, `admin.mail.config.updated`, `admin.mail.server.verified`, `admin.mail.test.sent`, `admin.mail.template.updated` og `admin.mail.template.test.sent` til danske etiketter.
- Browseraccept verificerer etiketterne i hændelsestabellen, filter på hver hændelse og søgning på den danske etiket. Ingen API-kontrakt eller audit-metadata er ændret, og rå metadata eksponeres fortsat ikke.

### Verifikation af dette slice

- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey, herunder `PASS PIL administrator sees Danish labels for mail and platform profile audit events`.
- `pnpm --filter @pil/web test` – 151 bestået i 30 testfiler.
- `CI=true pnpm --filter @pil/api test` – 208 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.

## 79. Aktuel status – organisationsaudit for medlemsfraknytning og e-maillevering (P2)

**Baseline:** `main` ved `d8a02de5ecbaabdf8d95423f9275a2dcfe8baac4`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Browseraccept verificerer de eksisterende danske etiketter for `organization.invitation.email_sent` og `organization.invitation.accepted`.
- Browseraccept verificerer også, at `organization.member_removed` vises med etiketten “Medlem fraknyttet organisation” efter det auditerede DELETE-flow uden genindlæsning.
- Ingen produktionskode, API-kontrakt eller audit-metadata er ændret. Mailfejl og platformhandlinger er fortsat ikke fuldt dækket af organisationsauditen.

### Verifikation af dette slice

- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey, herunder `PASS organization audit labels invitation email delivery and acceptance` og `PASS organization audit shows member removal without reload`.
- `pnpm --filter @pil/web test` – 151 bestået i 30 testfiler.
- `CI=true pnpm --filter @pil/api test` – 208 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.

## 80. Aktuel status – virksomhedsprofil som afsenderidentitet i e-mail (P1)

- Den globale SMTP-konfiguration gemmer kun teknisk transportopsætning og afsenderadresse. Det tidligere separate `fromName`-felt er fjernet, så der ikke findes en konkurrerende afsenderidentitet.
- Afsendernavnet læses ved hver afsendelse fra `PlatformProfile.displayName`, ellers `PlatformProfile.legalName`. Hvis begge mangler, fejler afsendelsen lukket; der bruges ikke produktnavn eller miljøfallback.
- Mailskabeloner kan anvende profilfelter for visningsnavn, juridisk navn, CVR, adresse, land, kontaktperson, e-mail, telefon og website. Ikke udfyldte værdier vises eksplicit som `Ikke konfigureret`. Profilværdier har forrang over eventuelle jobpayload-værdier.
- Administration → E-mail viser den tekniske afsenderadresse og linker brugeren til virksomhedsprofilen for afsendernavnet. Skabeloneditoren viser alle tilgængelige profilvariabler.
- Accept: API og begge invitations-workers bruger samme databasebaserede mailservice; manglende virksomhedsnavn blokerer afsendelse; HTML-variabler escapes; ukendte variabler afvises; ingen virksomhedsværdier seedes eller hardcodes.
- Afgrænsning: GDPR-filerne er fortsat statiske arbejdsudkast. PDF-/aftalegenerering og juridisk godkendelse er ikke del af dette slice og skal bruge samme profilservice i en separat dokumentrenderer.

## 81. Aktuel status – read-only retention og sletningsjob i PIL-admin (P2)

**Baseline:** `main` ved `fc21a40ffa801b8d17378a6b4850a2999d9d461e`. Ændringerne i denne branch tælles først som merged efter PR og grøn CI.

- Ny read-only side `/admin/retention` viser de seneste 25 storage deletion jobs med status, forsøg, næste forsøg, lease, gennemførelsestidspunkt og oprettelsestidspunkt.
- Ny `GET /admin/retention` er beskyttet af samme aktive `PIL_ADMIN`-kontrol som driftsstatus. Den eksponerer bevidst ikke `storageKey`, `lastError`, elevidentitet eller filindhold.
- Adminnavigation og administrations overblik linker til retention. Browseraccept verificerer planlagte/gennemførte job, tomtilstand og ærlig loadfejl uden falsk tomtilstand; API-testen verificerer adgangskontrol, tomt resultat og sikker projektion.

### Verifikation af dette slice

- `pnpm --filter @pil/web test:browser` – bestået for browseraccept og learning journey, herunder `PASS admin sees scheduled and completed retention jobs without storage keys`, `PASS retention shows an empty state` og `PASS retention load error does not show a false empty state`.
- `pnpm --filter @pil/web test` – 151 bestået i 30 testfiler.
- `CI=true pnpm --filter @pil/api test` – 209 bestået med embedded PostgreSQL.
- `pnpm lint`, `pnpm typecheck` og `pnpm --filter @pil/web build` – bestået.


 main


## 82. Aktuel status – fælles notifikationscenter (COM-06, P2)

**Baseline:** `main` ved `1be823ac84aca13a7e9b8fa4b6f019fcfd3daf8b`. Status er opdateret efter merged PR #415 og #419. På baseline-committen er S3 storage integration grøn; CI kører fortsat, og Docker app images afventer.

- Fælles notifikationscenter er tilføjet i `PortalShell`, så lærer-, elev-, organisations- og PIL-adminportaler får samme adgang via sidepanelet.
- Listen henter brugerens notifikationer fra `GET /notifications`, viser ulæst-tæller og understøtter markering af enkelt-notifikation samt alle notifikationer som læst.
- UI har eksplicitte indlæsnings-, tom-, fejl- og genforsøgstilstande. Interne destinationslinks valideres, og eksterne/ugyldige href-værdier falder tilbage til kontosiden. Responsivt panel, tastaturfokus og status-/fejlsemantik er medtaget.
- **Implementerede domænehændelser:**
  - Lærerinvitation opretter atomisk `RELATIONSHIP_INVITATION` til eleven i samme transaktion som relation, mail-outbox og audit-event (PR #415).
  - Delt lærerfeedback opretter `TEACHER_FEEDBACK_SHARED` til eleven, når feedback oprettes direkte som delt eller en kladde publiceres. Kladder og allerede delt feedback udløser ikke dubletter; notifikationen indeholder ikke feedbackteksten (PR #419).
- **Fortsat åbent:** Notifikationer ved nye lektier, afsluttede analysejob og vigtige systembeskeder. COM-06 er derfor **Delvist**, ikke færdigt.
- API- og UI-grundlaget er dækket af tests. På baseline-committen `1be823ac84aca13a7e9b8fa4b6f019fcfd3daf8b` er S3 storage integration grøn; CI er fortsat i gang, og Docker app images-workflowet står i kø. Dette dokument ændrer ikke produktionskode eller API-kontrakter.


## 83. Aktuel status – TCH-03 reel browser-/PostgreSQL-verifikation

**Baseline:** `main` efter merged PR #427 (merge commit `18bc768f7f06367ee4a6d306ce7cfdb910d9c4be`). Dokumentationsændring uden produktionskode eller API-kontraktændringer.

- `browser-reflection-sharing.mjs` kører nu den udvidede lærer-/elevrejse mod den reelle API og PostgreSQL: elevens refleksion er privat som standard, eleven deler den eksplicit, og den aktive lærer ser den i elevprofilen.
- Profilens lektie, øvesession og målniveau kontrolleres mod seedede data og en reel progression-opdatering.
- Den aktive lærer kan oprette en privat undervisningsnote; efter relationsophør kan en ny lærer ikke se den tidligere lærers note eller elevens ikke-delte refleksion. Når eleven deler refleksionen igen, får den nye lærer kun den delte refleksion – ikke den tidligere lærers private note eller den gamle relations øve-/lektiehistorik.
- PR #431 tilføjer et feedbackscenarie, hvor læreren deler feedback fra lærerportalen. Accepten skal verificere, at feedbacken vises i lærerens elevprofil og elevens samlede historik efter genindlæsning, og at eleven får en `TEACHER_FEEDBACK_SHARED`-notifikation uden at feedbackteksten lægges i notifikationspayloaden.
- Testen kontrollerer også, at browseren ikke producerer ukontrollerede JavaScript-fejl.
- Dette lukker det tidligere generelle hul for reel API/database-verifikation af TCH-03's centrale profil- og adgangsgrænser. Det er ikke en påstand om fuld E2E af alle profilsektioner: øvrige profilsektioner samt de resterende historik-/fejltilstande skal fortsat verificeres særskilt.

### Verifikation

- PR #427: `test(web): verify TCH-03 student profile against PostgreSQL` – merged.
- På PR #427's merge-commit bestod `browser-reflection-sharing`, Compose API-to-Muse Golden Path, backup/restore, S3-roundtrip og Ubuntu 22.04/24.04 install contracts. Øvrige checks og image-builds var stadig i gang ved seneste kontrol; fuld post-merge CI-status skal derfor ikke betegnes som grøn endnu.
- PR #431 tilføjer feedback-E2E-assertionerne og afventer CI på den opdaterede PR-head.


## 84. Aktuel status – robust indlæsning af historikadgang i elevprofilen (TCH-03, P2)

**Baseline:** `main` efter merged PR #431 (merge commit `795ae868125ce7381572544e4b6bf803d4405479`). Dette slice ændrer kun lærerprofilens frontend og browseraccept; ingen API-rute, database eller API-kontrakt ændres.

- Elevprofilen viser nu en tydelig indlæsningsstatus, mens `GET /access-grants` hentes.
- Hvis kaldet fejler, vises en eksplicit fejl i stedet for at fejlen forsvinder lydløst. Profilen viser ikke en misvisende status for historikadgang, mens svaret mangler.
- Læreren kan genindlæse status med **Prøv igen**. Ved succes fjernes fejltilstanden, og profilens øvrige data forbliver tilgængelige.
- Browseracceptens profilscenario simulerer et første HTTP 503-svar og derefter et succesfuldt retry; den kontrollerer, at andet kald faktisk foretages, og at fejlvisningen forsvinder.
- Formålet er at gøre fejltilstanden ærlig og genoprettelig; den ændrer ikke elevens adgangsrettigheder eller dataadgang.

### Verifikation

- Kildegennemgang: `loadAccessGrants` håndterer loading/success/error separat; retry kalder samme API-funktion. Fejlstatus vises kun ved fejlet kald, og statusmeddelelse vises først efter et vellykket svar.
- Browseraccept er udvidet, men er endnu ikke kørt. Ingen testresultater eller grøn CI påstås i denne branch.


## 85. Aktuel status – genforsøg direkte i undervisningsjournalen (TCH-03, P2)

**Baseline:** `main` ved seneste kildegennemgang 2027-01-01. Dette slice ændrer kun lærerens journalvisning og dens browseraccept.

- Når indlæsning af journalposter eller gennemførte undervisningstider fejler, vises den eksisterende fejlbesked fortsat, og fejltilstanden forveksles ikke med en tom journal.
- Læreren kan nu vælge **Prøv igen** direkte i elevprofilen. Genindlæsningen henter journal og undervisningstider igen uden at lukke eller genindlæse elevprofilen; knappen er deaktiveret, mens kaldet kører.
- Browseraccepten er ændret fra fuld sidegenindlæsning til at verificere fejltilstand og genopretning via den synlige retry-handling.
- Ingen API-ruter, adgangsregler, datamodeller eller lagrede data ændres.

### Verifikation

- Kildegennemgang: retry genbruger den eksisterende indlæsningssekvens, og fejl-/tomtilstandene bevares.
- Browseraccept er opdateret, men er endnu ikke kørt. Ingen testresultater eller grøn CI påstås.

## 86. Aktuel status – fælles portalskal og tilgængelighed (COM-08, COM-09, P2)

**Baseline:** `main` ved `0045a5e`. Dette slice ændrer ikke API, datamodel eller adgangsregler.

- `portal-shell.css` er nu den kanoniske kilde til fælles portalskal, mobilnavigation og fokusregler; de modsatrettede shell-regler er fjernet fra `globals.css`.
- `PortalShell` har et skip-link til det fokusbare hovedindholdsområde `#portal-main`.
- Fælles tokens definerer 16 px brødtekst, 14 px sekundær tekst og 44 px interaktionsmål. Browseraccept kontrollerer navigationslabels samt 44 px navigations- og knapmål ved 390, 768 og 1280 px.
- Designsystem-referencens lokale ankre peger på eksisterende sektioner og kontrolleres i browseraccept.
- Automatiserede kontroller erstatter ikke brugertest med børn, forældre, lærere og administratorer eller fuld skærmlæser-/WCAG-gennemgang. Disse er fortsat åbne acceptkrav.

### Verifikation

- `pnpm --filter @pil/web test` – 168 tests bestået i 38 filer.
- `pnpm --filter @pil/web typecheck` – bestået.
- `pnpm lint` – bestået.
- `pnpm --filter @pil/web build` – bestået.
- `pnpm typecheck` – bestået for hele workspace'et.
- `CI=true pnpm --filter @pil/api test` – 273 tests bestået med embedded PostgreSQL.
- `pnpm --filter @pil/worker test` – 33 tests bestået. Databasen har ingen separate tests konfigureret.
- `PLAYWRIGHT_MODULE_PATH=/tmp/pil-playwright/node_modules/playwright pnpm --filter @pil/web test:browser` – browseraccept og learning journey bestået lokalt, herunder nye kontroller for skip-link, lokale designsystem-ankre og 44 px mål ved 390, 768 og 1280 px.
- CI afventer den endelige PR-kørsel.

## 87. Aktuel status – teknisk P2-slice for arbejdspladser og administration (2027-01-01)

**Baseline:** `main` ved `f05ffbc`. Branch: `vibe/p2-complete-502ea7`. Issue #114 forbliver åben, og dette slice er ikke en erklæring om, at hele P2 eller alle fire roller er færdige.

### Implementeret teknisk scope

- Notifikationer oprettes ved nye lektier samt afsluttede/fejlede analyser. Fejl ved retry-udtømning og stale-lease-genopretning bruger samme sikre notifikationstekster uden analysens indhold eller tekniske fejltekster.
- Rollebaseret `Kom godt i gang`-onboarding findes på alle fire portaler og ligger i hovedlandmarken.
- Eleven kan administrere private personlige mål og øvepræferencer via `/account` og nye server-side kontrollerede API-ruter.
- Organisationsadministratoren kan på forespørgsel hente aggregerede rapporter uden private elevoplysninger.
- PIL-administratoren kan ændre globale roller med sikkerhedsspærrer og audit samt se read-only aggregeret fillager-/backupstatus.
- Browser-suites kontrollerer tilgængelige navne, billed-alt, positive tabindex, scoped kontrast, hovedlandmark og eksisterende responsive/tastaturflows. Notifikationscenterets tekst og læstetilstand er gjort mere læselige.

### Åbne acceptkrav

- Fulde menneskelige brugertests med børn, forældre, lærere, administratorer og skærmlæserbrugere er **ikke gennemført**. Se [PIL-USABILITY-TEST-PLAN.md](PIL-USABILITY-TEST-PLAN.md).
- Fuld WCAG-/skærmlæsergennemgang, reale E2E-rejser for alle roller og grøn CI på den endelige PR-head mangler stadig at blive dokumenteret.
- Lærerens komplette lektie-/repertoireeditor og arkivering, elevens pause/fortsæt og e-mail/sikkerhed, rå analysedata og AI-præsentation samt organisations databeskyttelse og brugerdefinerede rapporter er ikke løst af dette slice.
- PIL-admins organisationslivscyklus, Muse/Mistral-konfiguration, katalogversionering/rollback, GDPR-workflow, compliance og kontrolleret supportadgang forbliver åbne eller afklares.
- Issue #57, #59, #60, #61, #62 og #114 må ikke lukkes alene på baggrund af dette tekniske slice.

### Verifikation af dette slice

- `pnpm lint`, `pnpm typecheck`, `pnpm --filter @pil/api build` og `pnpm --filter @pil/web build` – bestået lokalt.
- `pnpm --filter @pil/web test` – 172 tests bestået i 40 filer. `CI=true pnpm --filter @pil/api test` – 283 tests bestået med embedded PostgreSQL og 48 anvendte migrationer. `pnpm --filter @pil/worker test` – 33 tests bestået.
- `pnpm --filter @pil/web test:browser` – browseraccept, learning journey og `browser-p2.mjs` bestået lokalt med loopback og route-mocks, herunder nye accessibility-kontroller.
- CI afventer den endelige PR-kørsel. Ingen menneskelig accept eller produktionsrestore er påstået.

## 88. Aktuel status – PIL-admin driftsindstillinger (2027-01-01)

**Baseline:** `main` ved `7654099`. Dette er et afgrænset administrationsslice; issue #114 forbliver åben.

- Ny `/admin/operations-settings`-formular lader aktive PIL-administratorer indtaste leverandører, dataplacering, RPO/RTO og retention via nullable databasefelter. En ny installation starter uden forudfyldte værdier.
- GET/PUT-endpointet kræver aktiv `PIL_ADMIN`-rolle og registrerer ændringer i audit uden at gemme indtastede værdier i auditmetadata.
- Formularen gemmer ikke passwords, API-nøgler eller personoplysninger. Den aktiverer ikke leverandører og er ikke en juridisk eller driftsmæssig godkendelse; #59, #60 og #114 forbliver åbne.

### Verifikation

- `CI=true pnpm --filter @pil/api test` – 290 tests bestået med embedded PostgreSQL og 49 anvendte migrationer, herunder reel PostgreSQL-test af driftsindstillingerne.
- `pnpm --filter @pil/web test` – 173 tests bestået i 41 filer.
- `pnpm --filter @pil/worker test` – 33 tests bestået.
- `pnpm lint`, `pnpm typecheck` og `pnpm build` – bestået, herunder build af `/admin/operations-settings`.

## 89. Aktuel status – admin- og organisationsdesignsystem (2027-01-02)

**Baseline:** `main` ved `89fb37b` (merge af #492). Dette slice migrerer kun administrationsfladernes visuelle stilregler; issue #114 forbliver åben.

- Alle inline `style={{ ... }}`-attributter i `/admin/*` og `/organization-admin/*` er fjernet (287 forekomster gennemgået). Statiske styles er erstattet med delte `admin-ui-*`-klasser i det nye `apps/web/app/design-system/admin.css`, importeret globalt efter `portal-shell.css`.
- Dynamiske tilstande (f.eks. aktive faner, statuser, disabled buttons) bruger betingede klasser i stedet for inline styles. CSS'en følger reglerne i `PIL-DESIGN-SYSTEM.md`: designtokens, `admin-ui-*`-præfix, højere specificitet for tabelceller og eksplicitte `input./select./textarea.admin-ui-field`- samt `label.admin-ui-*`-selectorer.
- Responsive rettelser: `.admin-ui-row-between` kan wrappe, mobilgrids går til én kolonne ved `max-width: 700px`, og admin-sidehoveder wrappes med `overflow-wrap: anywhere` for lange overskrifter. Det lukkede reelle vandrette overflows fundet ved 360 px på platform profile, users og organizations.
- `browser-acceptance.mjs` har nu `assertNoHorizontalOverflow`, som kontrollerer både `documentElement.scrollWidth` og `body.scrollWidth` ved 360/390/768/1280 px på otte admin-sider (audit log, retention, operations, mail, platform profile, users, organizations, relationships). Viewport nulstilles til 1280×900 efter hver kontrol.

### Åbne acceptkrav (uændrede)

- Menneskelige brugertests, fuld WCAG-/skærmlæsergennemgang, reale API-/produktionsflows og accept på alle fire roller er **ikke** en del af dette slice. `PIL-USABILITY-TEST-PLAN.md` står fortsat som "Ikke gennemført".
- Issue #57, #59, #60, #61 og #114 forbliver åbne; dette CSS-/test-slice lukker dem ikke.

### Verifikation (lokal, denne branch)

- `pnpm lint`, `pnpm --filter @pil/web typecheck`, `pnpm --filter @pil/web exec vitest run` (42 filer / 177 tests) og `pnpm build` – bestået.
- `pnpm --filter @pil/web test:browser` – bestået med loopback og route-mocks, herunder de otte nye responsive kontroller og "no uncaught browser JavaScript errors".
- CI afventer den endelige PR-kørsel. Ingen menneskelig accept eller produktionsrestore er påstået.

## 90. Samlet status efter #496 og #500 (2027-01-02)

**Baseline:** `main` ved `274b30e` (merge af #500). Denne sektion er en statusopdatering; de ældre sektioner står som historik.

- **Inline-style-migreringen er nu komplet på codesiden.** #496 (merged) fjernede alle inline styles i `/admin/*` og `/organization-admin/*` til fordel for `admin-ui-*`-klasser i `design-system/admin.css`. #500 (merged) fjernede de sidste to inline styles i elev- og lærerportalerne (`app/student/page.tsx`, `app/teacher/page.tsx`) ved at erstatte dynamiske progress-bredder med native `<progress value max>`-elementer stylet udelukkende via CSS. Der er nu ingen `style={{ ... }}`-attributter tilbage i admin-, organizations-admin-, student- eller teacher-portalerne.
- **Responsive kontrol:** `browser-acceptance.mjs` kontrollerer vandret overflow ved 360/390/768/1280 px på otte admin-sider; de fundne overflows på platform profile, users og organizations ved 360 px er rettet.
- **Retention-sprog i elevfladen:** der findes ingen automatisk-sletnings-/retentionstekst i elevens portal på aktuel main; punktet fra den ældre restliste er ikke længere gældende.
- **Regressionstest:** `apps/web/tests/portal-design-system.test.ts` kontrollerer, at elev- og lærerportalerne ikke indeholder inline style-attributter, og at progress vises via native elementer og CSS.

### Åbne acceptkrav (uændrede)

- Menneskelige brugertests med børn, forældre, lærere og administratorer samt fuld WCAG-/skærmlæsergennemgang er **ikke gennemført**. Se [PIL-USABILITY-TEST-PLAN.md](PIL-USABILITY-TEST-PLAN.md).
- Reale API-/produktionsflows, driftsaccept og accept på alle fire roller mangler stadig.
- Issue **#57, #59, #60, #61 og #114 forbliver åbne**; de kræver faglig, juridisk, driftsmæssig og menneskelig validering, ikke yderligere CSS-arbejde.
- Åbne PR'er **#490** (API-test af practice session races) og **#491** (lokal demo seed) er separate og uafhængige af dette register.

### Verifikation

- Docs-only opdatering. Kodemæssig verifikation er dokumenteret på #496 (177 web-tests, API 295 tests, build og fuld browserkæde) og #500 (lint, typecheck, 179 tests, build og fuld browserkæde med 188 PASS).
- Ingen menneskelig accept eller produktionsrestore er påstået.
