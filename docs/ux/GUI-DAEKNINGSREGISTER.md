# PIL – GUI-dækningsregister

**Formål:** Dette register er den fælles kontroliste for, om PIL har en sammenhængende og dækkende brugerflade for alle brugerroller. Det beskriver både eksisterende GUI, kendte mangler og de kontroller, der skal gennemføres, før en funktion kan erklæres færdig.

**Baseline:** `main` ved seneste verificerede commit. Dette register opdateres løbende efter merge af GUI-slices; kodeverificerede funktioner er ikke automatisk browser-/accepttestede.  
**Auditmetode:** Statisk kildegennemgang af samtlige webapp-ruter, elev- og lærersider, klientens rolle-/API-lag, registrerede API-rutemoduler, relevante Prisma-modeller, udvalgte integrationstests og UX-/organisationsdokumentation. Status er kodeverificeret, men ikke browser-/accepttestet. CI på baseline-commit er grøn; det er ikke det samme som accepttest af brugerrejser.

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
| COM-03 | E-maillevering og invitation | Delvist | GUI viser korrekt leverings-/fejlstatus; invitation må ikke fremstilles som leveret, hvis mail ikke er sendt. API opretter atomisk invitation + outbox-opgave; lærersiden viser kø-/fejl-/SMTP-accepteret status. **Mangler før denne rettelse:** lærersiden genindlæste ikke status efter den asynkrone workerbehandling; læreren kunne derfor blive stående med “i kø”, selv efter afsendelse eller fejl. |
| COM-04 | Rollebaseret landing og navigation | Findes – kode- og enhedstestet | Magic-link-login, dev-login og portal-gates bruger samme rollebaserede landing: `PIL_ADMIN` til `/admin`, aktivt organisationsadmin-medlemskab til `/organization-admin`, ellers `TEACHER` til `/teacher` og `STUDENT` til `/student`. Ukendt rolle og organisationsadministrator uden aktivt medlemskab sendes til neutral indgang. Browseraccepttest af alle fire roller mangler fortsat. |
| COM-05 | Konto- og profilindstillinger | Mangler | Bruger kan se og ændre tilladte profiloplysninger og administrere konto. |
| COM-06 | Notifikationscenter | Mangler | Invitationer, feedback, nye lektier, analyseafslutning og vigtige systembeskeder kan ses og markeres læst. |
| COM-07 | Beskeder mellem lærer og elev | Delvist | Feedback findes; en samlet, sporbar besked-/kommunikationsoplevelse mangler. |
| COM-08 | Responsiv mobiloplevelse | Ikke verificeret | Centrale brugerrejser fungerer på mobil, tablet og desktop. |
| COM-09 | Tilgængelighed | Ikke verificeret | Tastaturbetjening, fokus, labels, skærmlæser, kontrast og fejlmeddelelser er testet. |
| COM-10 | Fejl-, tom- og indlæsningstilstande | Delvist | Alle lister og handlinger har tydelige loading-, empty-, success- og error-tilstande. |
| COM-11 | Sprog og terminologi | Delvist | Dansk terminologi er konsekvent og forståelig for børn, forældre og lærere. |
| COM-12 | Hjælp og onboarding | Mangler | Nye elever/lærere får kontekstuel hjælp og kan gennemføre første opsætning. |
| COM-13 | Samtykke, privatliv og datadeling | Delvist | Brugeren kan forstå, hvilke data der deles, med hvem, til hvilket formål og hvordan adgang tilbagekaldes. |

## 4. Elevens GUI

**Nuværende indgang:** `/student` – Mit øverum.

| ID | Område/funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| STU-01 | Personligt overblik | Findes | Viser relevante næste handlinger, aktive lektier og seneste aktivitet. |
| STU-02 | Niveau og målniveau | Findes | Aktuelt niveau og målniveau vises korrekt. |
| STU-03 | Godkendt progression pr. fagområde | Findes | Kun lærer-godkendte statusser vises som gældende progression. |
| STU-04 | Progressionshistorik/tidslinje | Delvist | Eleven kan se ændringer over tid og hvem der traf afgørelsen. |
| STU-05 | Lærer og aktiv relation | Findes | Aktiv lærer og relationens status fremgår. |
| STU-06 | Modtage og acceptere lærerinvitation | Findes | Invitationens afsender og konsekvenser er tydelige. |
| STU-07 | Afvise invitation | Findes – PR #134 | Eleven kan afvise invitation uden at aktivere relationen; afvisningen registreres særskilt og auditeres. Browseraccepttest afventer. |
| STU-08 | Afslutte aktiv lærerrelation | Findes | Bekræftelse, konsekvens og historikbevarelse forklares. |
| STU-09 | Historikadgang for ny lærer | Findes | Eleven kan godkende og tilbagekalde AccessGrant og se status. |
| STU-10 | Historik over tidligere lærere | Delvist | Eleven kan se tidligere relationer og tilknyttede undervisningsforløb. |
| STU-11 | Lektieoversigt | Findes | Eleven ser aktive og tidligere lektier med status. |
| STU-12 | Lektiedetalje | Delvist | Samlet visning af mål, instruktioner, passager, nodeversion, reference-lyd og øvetrin. |
| STU-13 | Nodevisning | Findes | Nodevisning og relevante passageankre kan åbnes fra lektien. |
| STU-14 | Lærerens annotationer på noder | Delvist | Lærerens scorelag og elevens eget lag er adskilt og tydeligt markeret. |
| STU-15 | Start øvesession | Findes | Session knyttes til korrekt lektie og elev. |
| STU-16 | Pause/fortsæt/afslut session | Delvist | Eleven kan starte, markere trin og afslutte en session; afslutning gemmer tid, trin og refleksion. Pause/fortsæt og browseraccepttest mangler. |
| STU-17 | Markere øvetrin | Findes | Trinstatus gemmes og kan genoptages. |
| STU-18 | Samlet læringshistorik | Delvist – PR #136; CI/browsertest afventer | Kronologisk tidslinje samler afsluttede sessioner, lærerens delte feedback, elevens private noter og godkendte progressionsbeslutninger. Historikken viser seneste 40 hændelser; browseraccepttest afventer. |
| STU-19 | Refleksion efter øvning | Findes | Refleksion knyttes til den korrekte session og kan senere findes. |
| STU-20 | Private elevnoter | Findes | Noter kan oprettes, redigeres og slettes; de forbliver private. |
| STU-21 | Browseroptagelse af klaverspil | Findes – browserfunktion implementeret, accepttest afventer | Eleven kan optage direkte i understøttede browsere via `MediaRecorder`/mikrofonadgang. Mobil-/browserkompatibilitet, afbrudt optagelse og tilladelsesafslag skal stadig accepttestes. |
| STU-22 | Upload eksisterende lydfil | Findes | Filtype, størrelse, varighed og uploadstatus valideres og vises. |
| STU-23 | Optagelsesbibliotek | Delvist | Sortering, filtrering, afspilning, sletning og retentionstatus er tilgængelig. |
| STU-24 | Delingskontrol for lyd | Findes | Privat/delt med lærer vises og kan ændres efter en tydelig bekræftelse. |
| STU-25 | Analysejobstatus | Findes | Kø, behandling, fejl og færdig status vises. |
| STU-26 | Se musikalske analyseobservationer | Mangler | Resultater med node-/passagereference, konfidens og usikkerhed vises. Aktuel elev-GUI viser analysejobbets status, men ikke observationer eller fortolkninger. |
| STU-27 | AI-feedback til elev | Afklarer | Kun valideret, elev-egnet feedback vises; AI-forslag må ikke fremstilles som lærerafgørelser. |
| STU-28 | Lærerfeedback | Findes | Feedback kan læses og lydreferencer åbnes på korrekt position. |
| STU-29 | Ugeplan og kommende øveopgaver | Delvist | Eleven kan se dagens og ugens prioriterede plan. |
| STU-30 | Kalender og kommende lektioner | Mangler | Eleven kan se aftaler, ændringer og relevante deadlines. |
| STU-31 | Personlige mål og øvepræferencer | Mangler | Eleven kan registrere egne mål/præferencer uden at ændre lærerens godkendte progression. |
| STU-32 | Konto, e-mail og sletning | Mangler | Kontooplysninger, sikkerhed og kontosletning kan håndteres med tydelig konsekvensforklaring. |

## 5. Lærerens GUI

**Nuværende indgang:** `/teacher` – Lærerarbejdsplads.

| ID | Område/funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| TCH-01 | Lærer-dashboard | Findes | Viser aktive elever, lektier, øveaktivitet og opmærksomhedspunkter. |
| TCH-02 | Elevoversigt | Findes | Viser aktive elever og relevante statusser. |
| TCH-03 | Individuel elevprofil | Findes – PR #118 | Lærerens elevliste åbner en samlet profil med niveau, målstatus, lektier, øvesessioner, feedback og godkendt progressionshistorik. Browseraccepttest mangler. |
| TCH-04 | Elevens permanente læringsprofil | Delvist | Historik følger eleven på tværs af lærerskift og er ikke bundet til relationen. |
| TCH-05 | Elevens læringshistorik | Delvist – PR #118 | Profilen viser godkendte progressionsbeslutninger, lektier, øvesessioner, refleksioner og feedback. Samlet evidens-/undervisningsjournal og browseraccepttest mangler. |
| TCH-06 | Tidligere lærerrelationer | Delvist | Læreren kan se lovligt tilgængelig relation-/forløbshistorik uden at få uberettiget adgang til tidligere lærers private noter. |
| TCH-07 | Invitere elev | Findes | Invitation oprettes, afsendelse spores, og fejl vises korrekt. |
| TCH-08 | Afslutte relation | Findes | Afslutning er bekræftet, auditeret og afskærer fremtidig adgang efter reglerne. |
| TCH-09 | Adgang til elevhistorik | Delvist | Lærer kan anmode om adgang; status og begrænsninger er tydelige indtil elevens godkendelse. |
| TCH-10 | Elevens øvesessioner | Delvist | Lærer kan se delte sessioner, tidslinje, varighed og elevens fremskridt. |
| TCH-11 | Elevens refleksioner | Delvist – implementeret i kode, CI/browseraccepttest afventer | Refleksioner er private som standard; eleven kan dele en refleksion med sin aktuelle undervisningsrelation og tilbagekalde delingen. Delte historiske refleksioner vises uden at åbne adgang til resten af den gamle session. |
| TCH-12 | Lærerens private undervisningsnoter | Delvist – PR under review | Læreren kan oprette, læse, redigere og slette egne noter på den aktive elevprofil. API kontrollerer lærerrolle, aktiv relation og noteophav; noter er adskilt fra elevens noter og historik. Browseraccepttest, retentionpolitik og audit-review mangler. |
| TCH-13 | Undervisningsjournal | Delvist – PR #195 | Strukturerede, private registreringer med dato, opsummering, faglige observationer, aftaler og næste skridt. Append-only; adskilt fra private kladdenoter og elevens refleksioner. Retention efter afsluttet relation implementeres med konfigurerbar frist; bredere browseraccept på tværs af enheder mangler fortsat. |
| TCH-14 | Kalender og planlægning | Mangler | Lærer kan planlægge lektioner, se kommende aftaler og håndtere ændringer. |
| TCH-15 | Repertoireoversigt | Findes | Lærer kan oprette og se egne stykker. |
| TCH-16 | Redigere repertoire og nodeversioner | Delvist | Metadata og versioner kan vedligeholdes uden at ændre historisk anvendt nodegrundlag. |
| TCH-17 | Importere MusicXML/MXL | Delvist | GUI-flow til import, validering, fejlrapport og oprettelse af version. |
| TCH-18 | PDF-import/OMR | Afklarer | Omfang og kvalitet fastlægges; må ikke antages som pilotkrav. |
| TCH-19 | Licens og kildeproveniens | Delvist | Kilde, ophav, rettighedsstatus og tilladt anvendelse vises før deling. |
| TCH-20 | Oprette lektie | Findes | Kan vælge elev, nodeversion, mål, titel og øvetrin. |
| TCH-21 | Komplet lektieeditor | Delvist | Kan angive passager, instruktion, hånd, tempo, fokus, reference-lyd og mål. |
| TCH-22 | Redigere lektie | Delvist | Alle relevante felter kan redigeres med versions-/historikregler. |
| TCH-23 | Slette/arkivere lektie | Delvist | Sletning og arkivering følger historik- og retentionregler. |
| TCH-24 | Lærerens scorelag/annotationer | Delvist | API/datamodel understøtter versionsstyrede lærer-scorelag, men portalen har endnu ikke editor eller visning af laget. |
| TCH-25 | Elevens scorelag og forslag | Delvist | API/datamodel understøtter elevens separate scorelag og lærerforslag, som eleven accepterer/afviser; portalernes redigerings- og beslutningsflow mangler. |
| TCH-26 | Reference-lyd | Findes | Kan uploades/tilknyttes med kilde og delingsscope. |
| TCH-27 | Elevoptagelser | Findes | Lærer kan kun afspille optagelser, som eleven har delt og givet adgang til. |
| TCH-28 | Feedback | Findes | Lærer kan skrive, tidsfæste, kladde og udgive feedback. |
| TCH-29 | Progressionsvurdering | Findes | Lærer kan ændre målstatus og foretage eksplicit niveaubeslutning. |
| TCH-30 | AI-forslag og evidensgennemgang | Mangler | Viser observationer, kilder, usikkerhed, model-/pipelineversion og forslag separat fra godkendt progression. |
| TCH-31 | Acceptér/ret/afvis AI-forslag | Delvist | API-beslutninger findes; komplet, forståeligt GUI-flow mangler. |
| TCH-32 | Bed om mere evidens | Delvist | Lærer kan anmode om ny optagelse eller anden dokumentation og følge op. |
| TCH-33 | Lærerens egne læringsmål/materialer | Mangler | Lærer kan oprette lokale mål/øvelser uden at ændre det fælles katalog. |
| TCH-34 | Elevkommunikation og notifikationer | Delvist | Feedback findes; samlet indbakke og opfølgningsflow mangler. |
| TCH-35 | Rapport/eksport | Mangler | Lærer kan eksportere relevant elevrapport med adgangs- og databeskyttelsesregler. |

## 6. Organisationsadministratorens GUI

**Nuværende indgang:** `/admin/mail` – PIL-administratorens mailserver- og skabelonadministration. Der er endnu ikke et samlet platformdashboard.

| ID | Område/funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| ORG-01 | Organisationsdashboard | Delvist – PR #121 | Første read-only oversigt viser kun egne organisationer, medlemstal, lærer-/elevtal, aktive relationer og afventende invitationer. Organisationsprofil og administrative handlinger mangler. |
| ORG-02 | Organisationsprofil | Delvist – denne PR | Organisationsadministrator kan ændre organisationens navn; kontaktoplysninger, øvrige indstillinger og status mangler fortsat. Navneændringen er organisationsafgrænset og auditeret. |
| ORG-03 | Invitere medlemmer | Findes – organisationsinvitationer implementeret | Organisationsadministrator kan invitere med organisationsrolle, se udløb og mailstatus samt tilbagekalde afventende invitationer. Invitationen er afgrænset til egen organisation. |
| ORG-04 | Medlemsoversigt | Delvist – PR #121; søgning/filtrering i PR under review | Aktive medlemmer, e-mail, rolle og kontostatus vises inden for egen organisation. Navn/e-mail-søgning samt filtre for medlemsrolle og kontostatus er implementeret i denne PR. Rolleændring hører under ORG-05. |
| ORG-05 | Medlemsroller | Mangler | Tildeling/fjernelse af organisationsroller med auditspor. |
| ORG-06 | Læreradministration | Mangler | Tilknyt/fraknyt lærere organisatorisk uden at ændre elevens læringshistorik. |
| ORG-07 | Elevadministration | Mangler | Administrere organisatorisk tilhørsforhold uden automatisk at få privat dataadgang. |
| ORG-08 | Undervisningsgrupper/hold | Afklarer | Skal kun bygges, hvis organisationsbehovet kræver hold-/klassefunktioner. |
| ORG-09 | Organisationsrapporter | Afklarer | Aggregerede rapporter uden unødvendig adgang til personfølsomt indhold. |
| ORG-10 | Fakturering/abonnement | Afklarer | Produkt- og betalingsmodel fastlægges før GUI. |
| ORG-11 | Organisationens databeskyttelsesopsætning | Mangler | Kontaktpersoner, databehandlerinformation og relevante indstillinger. |
| ORG-12 | Audit over administrative handlinger | Mangler | Administrator kan se egne organisatoriske handlinger og ændringer. |

**Sikkerhedsregel:** Organisationsmedlemskab må ikke i sig selv give adgang til elevens private noter, private lydoptagelser, ikke-delte refleksioner eller lærerens private undervisningsnoter.

## 7. PIL-administratorens GUI

**Nuværende indgang:** Ingen verificeret administrationsside.

| ID | Område/funktion | Baseline | Acceptkriterium |
|---|---|---|---|
| ADM-01 | PIL-admin dashboard | Delvist – denne PR | `/admin` samler links til bruger-, e-mail- og driftsadministration og viser aggregeret worker-/køstatus fra `/admin/operations`. Brugeradministration, audit og øvrige driftskontroller vurderes fortsat særskilt. |
| ADM-02 | Brugeradministration | Delvist | `/admin/users` understøtter søgning, filtrering, rollevisning og deaktivering/genaktivering med audit. Kontosletning og den fulde livscyklus efter politik mangler. |
| ADM-03 | Rolle- og adgangsadministration | Mangler | Tildeling af PIL_ADMIN/ORG_ADMIN med stærk beskyttelse og audit. |
| ADM-04 | Organisationer | Mangler | Opret, deaktivér og vedligehold organisationer. |
| ADM-05 | Undervisningsrelationer | Mangler | Fejlsøgning af invitationer/relationer uden at omgå elevens rettigheder. |
| ADM-06 | Auditlog | Mangler | Søgbar log over sikkerheds- og administrative handlinger. |
| ADM-07 | Analysejob og worker | Mangler | Kø, retries, lease, fejl, motorversion og jobhistorik. |
| ADM-08 | Muse/Mistral-konfiguration | Mangler | Kontrolleret konfiguration, versioner og status uden at eksponere hemmeligheder. |
| ADM-09 | E-maillevering | Delvist | Mailserver, afsender og mailskabeloner kan konfigureres i `/admin/mail`; samlet overvågning af outbox, retries og fejlsøgning mangler. |
| ADM-10 | Fillager | Mangler | Kapacitet, fejlede uploads, checksum og retentionstatus. |
| ADM-11 | Retention og slettejobs | Mangler | Status for planlagte og gennemførte oprydninger. |
| ADM-12 | Backup og restore | Mangler | Backupstatus og dokumenterede restore-kontroller. |
| ADM-13 | Systemmonitorering | Mangler | Metrics, alarmer, healthchecks og afhængigheder. |
| ADM-14 | Fagligt katalog | Delvist | Niveauer/mål kan ses i lærerfladen; administrativ redigering, versionering og publicering mangler. |
| ADM-15 | Katalogændringshistorik | Mangler | Ændringer har ophav, begrundelse, version og mulighed for rollback. |
| ADM-16 | GDPR-anmodninger | Mangler | Søgning, eksport, sletning, status og dokumentation efter godkendt proces. |
| ADM-17 | Databehandlere og compliance | Mangler | Dokumentation, versioner, godkendelser og reviewdatoer. |
| ADM-18 | Feature flags og driftsindstillinger | Afklarer | Kun hvis der er et konkret behov; ændringer skal auditeres. |
| ADM-19 | Support-/fejlsøgningsadgang | Afklarer | Tidsbegrænset, begrundet, mindst privilegeret og fuldt auditeret adgang. |

## 8. Tværgående faglige og tekniske brugerrejser

| ID | Brugerrejse | Baseline | Krav til færdig rejse |
|---|---|---|---|
| FLOW-01 | Ny elev: invitation → magic link → accept → første øverum | Delvist | Hele flowet inklusive e-mailfejl og onboarding. |
| FLOW-02 | Ny lærer: login → profil → invitér elev → elev accepterer | Delvist | Korrekt rollelanding og synlig relationsstatus. |
| FLOW-03 | Underviserskift | Delvist | Afslut gammel relation, invitér ny lærer, elev godkender historikadgang; én aktiv lærer ad gangen. |
| FLOW-04 | Opret lektie → elev øver → elev reflekterer → lærer følger op | Delvist | Data kan spores gennem hele forløbet. |
| FLOW-05 | Nodeimport → nodeversion → passage → lektie | Delvist | Importfejl, versionering, ankre og rettigheder er synlige. |
| FLOW-06 | Elevoptagelse → Muse-analyse → evidens → AI-forslag | Delvist | AI modtager faktisk musikalsk analysegrundlag; ingen konklusion ud fra filmetadata alene. |
| FLOW-07 | AI-forslag → lærerens afgørelse → elevens progression | Delvist | Forslag, evidens og lærerafgørelse er adskilte og auditerede. |
| FLOW-08 | Lærerfeedback → elev læser → opfølgende øvning | Delvist | Feedback kan forbindes til opgave, passage og efterfølgende session. |
| FLOW-09 | Konto-/dataanmodning → eksport/sletning → audit | Delvist | Brugeroplevelse og administrative trin er dokumenterede. |
| FLOW-10 | Organisation inviterer lærer/elev → medlemskab → adgang | Mangler | Organisationens grænser håndhæves gennem hele flowet. |
| FLOW-11 | Admin håndterer driftsfejl → genopretter → dokumenterer | Mangler | Ingen skjulte manuelle databaseindgreb som normal arbejdsgang. |

## 9. Kendte konkrete GUI-/dokumentationsproblemer

Disse punkter skal genkontrolleres mod den aktuelle kode, når de rettes:

1. Lærerens navigation har et link til `#lektier`, mens lektiesektionen i den gennemgåede side har id `lektier-api`. Link og sektion skal bringes i overensstemmelse.
2. Elevens progression-navigation skal have et eksisterende anker, også når progression endnu ikke er oprettet.
3. UX-dokumenterne `docs/ux/teacher-experience.md` og `docs/ux/student-experience.md` siger begge, at GUI'en ikke er implementeret. Det er forældet; dokumenterne skal beskrive nuværende funktioner og linke til dette register.
4. `docs/organisation/README.md` indeholder fortsat Uni-Login som en mulig senere integration og beskriver OIDC/ExternalIdentity som noget, der kan genoptages. Dette er i konflikt med den aktuelle produktbeslutning om at droppe Uni-Login og skal ryddes op i separat dokumentationsændring.
5. API-/datamodelrollerne omfatter organisations- og PIL-administrator, men der er ikke fundet tilsvarende web-GUI. Rollen må ikke anses som leveret alene fordi den findes i databasen.
6. Lærersiden er i høj grad én lang side. Funktionerne bør opdeles i tydelige arbejdsområder og individuelle elev-/lektiedetaljer frem for blot at tilføje flere paneler.
7. Rolle-gates er siden rettet til eksakte rollekrav: kun `TEACHER` kan åbne lærerportalen, og kun `STUDENT` kan åbne elevportalen. `ORGANIZATION_ADMIN` og `PIL_ADMIN` sendes ikke ind i elevportalen. Der mangler fortsat en egentlig organisationsadministratorportal og en samlet PIL-administratorportal.
8. Invitationer bruger nu en outbox-/købaseret leveringsstatus. GUI'en skal fortsat accepttestes mod kø, afsendelse, fejl og genforsøg, så oprettelse af invitation ikke forveksles med faktisk levering.
9. PR #71 har tilføjet score-layer API og revisionsmodeller, men PR'en udelukker eksplicit editor/UI. De nye API-funktioner må derfor ikke tælles som leveret GUI.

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

### P0 – luk hullerne i de eksisterende kerneflows
1. Ret navigation, rollelanding og forældet login-/UX-tekst.
2. Byg individuelle elevprofiler og samlet læringshistorik.
3. Færdiggør elevens øvesession fra start til afslutning.
4. Færdiggør lektieeditor og node-/passageflow.
5. Byg AI-evidensvisning og lærerens beslutningsflow, når Muse leverer reelle musikalske observationer.
6. Afklar og implementér administrationsroller og sikre route-/API-grænser.

### P1 – komplette arbejdspladser
7. Lærerens kalender, undervisningsjournal og private noter.
8. Elevens historik, optagelsesbibliotek, ugeplan og kontoindstillinger.
9. Organisationsadministratorens medlems- og rolleadministration.
10. Fælles notifikationer, kommunikation, onboarding og tilgængelighed.

### P2 – platformens administration og rapportering
11. PIL-admin dashboard for drift, jobs, mail, lager, retention og audit.
12. Fagligt katalog med versionering og publicering.
13. GDPR-/compliance-arbejdsgange og kontrolleret supportadgang.
14. Rapportering og eksport efter dokumenterede adgangsregler.

## 12. Kildeverificering på main `1dd81f5`

Følgende links er de konkrete kodekilder for den aktuelle baseline. Linjeankre er pejlemærker; ved større ændringer skal de genkontrolleres.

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

**Verifikationsgrænse:** Kilderne bekræfter kode og API-kontrakter. De bekræfter ikke, at alle skærmbilleder, responsivt layout, tastaturflow eller brugerrejser er browser-/accepttestet. Den aktuelle CI-kørsel på baseline-commit er gennemført med `success`.

## 13. Sådan vedligeholdes registeret

- Hvert punkt har et stabilt ID. Bevar ID'et, når status eller implementering ændres.
- Ændr ikke status alene på baggrund af en backend-rute eller database-model.
- Tilføj links til relevante sider, komponenter, API-ruter, tests og PR'er, når de er verificeret.
- Registrér beslutninger under **Afklares** i en ADR eller produktbeslutning.
- Gennemgå registeret ved hver større GUI-PR og før pilotrelease.
- Hold rollegrænser og elevens kontrol med historikadgang intakte ved alle ændringer.

**Baselinekonklusion:** Elevens øverum og lærerens arbejdsplads har implementeret grundfunktioner, men er ikke fuldt dækkende. Organisationsadministrator og PIL-administrator har ingen verificeret selvstændig GUI. Dette register er derfor en startbaseline, som skal suppleres med browser-/accepttest og konkrete kode-/testlinks, før det kan bruges som endelig release-godkendelse.
## 13. Statusopdatering efter PR #104–#112 (15. december 2026)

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

**Aktuel rollekonklusion:** Elev- og lærerportalerne har betydelig funktionalitet, men mangler stadig sammenhængende arbejdsforløb og accepttest. PIL-administratoren har en afgrænset mailadministrationsside. Organisationsadministratoren har fortsat ingen selvstændig GUI. Rolle-gates er eksplicitte, men det er ikke det samme som komplet admin-routing eller administrationsfunktionalitet.

**Næste tekniske leverancer:** Afslut elevens sessionflow (PR #113 – endnu ikke merged), opbyg lærerens individuelle elevprofil, implementér organisationsadministratorens medlems-/rolleadministration med organisationsscope, og udbyg PIL-administrationen med bruger-, organisations-, audit- og driftsvisninger.

## 14. Status efter PR #118 og organisationsadministratorens første leverance

**Baseline:** `main` ved `c46adb9391c6b1d41fdef1317c910517f9be3d52`. PR #121 er en draft og skal først tælles som leveret efter merge og grøn CI.

| Ændring | Betydning for GUI-dækningen |
|---|---|
| PR #118 | Lærerens individuelle elevprofil er implementeret med samlet visning af elevens niveau, målniveau, målstatus, lektier, sessioner, refleksioner, feedback og lærerens godkendte progressionsbeslutninger. Adgang til progression er kontrolleret gennem aktiv lærer-elev-relation. |
| PR #121 (draft) | Første organisationsadministratorarbejdsplads: organisationsafgrænset, read-only overblik over egne organisationer, aktive medlemmer og aggregerede relationstal. API'et kræver både global `ORGANIZATION_ADMIN`-rolle og aktivt administrator-medlemskab i den enkelte organisation. |
| PR #121 (draft) | Login-routing sender nu `STUDENT`, `TEACHER`, `ORGANIZATION_ADMIN` og `PIL_ADMIN` til deres respektive indgange. PIL-administratorens indgang er fortsat den afgrænsede mailadministration, ikke et fuldt admin-dashboard. |

**Sikkerhedsgrænse:** Organisationsoversigten henter ikke elevoptagelser, private noter, feedbackindhold, lærerens private noter eller analysepayloads. Organisationsmedlemskab giver ikke automatisk adgang til disse data.

**Resterende organisationsarbejde:** organisationsprofil, invitation og tilbagekaldelse af medlemsinvitationer, søgning/filtrering, auditeret rolleadministration, organisatorisk tilknytning af undervisere/elever samt accepttest af adgangsgrænser. Disse funktioner er ikke implementeret i PR #121.

## 15. Organisationsadministrator – afgrænset revisionshistorik

Efter PR #121 er næste organisationsleverance implementeret i draft PR #122:

- Organisationsadministratoren kan se op til 50 seneste hændelser for undervisningsrelationer i egne organisationer.
- Hændelserne er filtreret via relationernes `organizationId`; et resource-ID fra en anden organisation kan ikke bruges til opslag.
- Visningen omfatter handling, tidspunkt og aktørens navn/e-mail.
- Audit-metadata, elevoptagelser, private noter, feedbackindhold og analysepayloads returneres ikke.
- API-test dækker uautoriseret adgang, adgang til anden organisation og udeladelse af audit-metadata.

**Begrænsning:** Historikken dækker kun de relationelle hændelser, der allerede skrives til `AuditEvent` (`relationship.invited`, `relationship.accepted`, `relationship.revoked`, `relationship.ended`). Den er ikke en komplet organisationsauditlog. Medlemsændringer, rolleændringer og invitationsadministration kræver særskilte modeller og auditerede flows.


## 16. Elevinvitation – afvisning

Den nye elevfunktion til afvisning af en lærerinvitation tilføjer en særskilt status `DECLINED`, et student-ejet API-endpoint og en auditeret hændelse `relationship.declined`. Elevens GUI viser både accept og afvisning med bekræftelse. Afvisning må ikke genbruges som lærerens tilbagekaldelse (`REVOKED`) eller som afslutning af en aktiv relation (`ENDED`). Status må først ændres til **Findes**, når CI og browseraccepttest er gennemført.


## 17. Seneste GUI-ændringer efter baseline

- **PR #134:** Elevens afvisning af lærerinvitation er merged. Status `DECLINED` er adskilt fra tilbagekaldelse og afslutning af en aktiv relation. Browseraccepttest mangler.
- **PR #136:** Samlet elevhistorik samler afsluttede øvesessioner, lærerens delte feedback, elevens private noter og lærerens godkendte progressionsbeslutninger i én kronologisk visning. Private elevnoter forbliver elevens egne og deles ikke gennem denne visning med læreren.


## 18. Lærerens samlede elevhistorik – PR #140

- **PR #136:** Elevens egen samlede historik er merged. Elevens private noter vises alene i elevens portal.
- **PR #140 (draft):** Lærerens individuelle elevprofil samler øvesessioner, sessionstilknyttede elevrefleksioner, feedback og lærer-godkendte progressionsbeslutninger i én kronologisk historik.
- Feedbackstatus vises eksplicit som kladde, delt eller set af eleven.
- Lærerportalen henter ikke elevens private noter. De eksisterende elevnoter er fortsat beskyttet af et elev-ejet API-endpoint.
- CI og browseraccepttest afventer. Status må først ændres til **Findes** efter grøn CI og gennemført accepttest.


## 19. Organisationsmedlemsoversigt – søgning og filtrering

- **PR under review:** Organisationsadministratorens medlemsliste kan søges på navn og e-mail og filtreres på organisationsrolle og kontostatus.
- Filtreringen foregår på de allerede hentede medlemmer for den valgte organisation; den giver ikke adgang til andre organisationers data og ændrer ikke medlemsdata.
- Rolleændring er fortsat en separat leverance under ORG-05 og ændrer aldrig brugerens globale portalrolle.
- Søgning/filtrering er dækket af enhedstests. Browseraccepttest af den samlede organisationsadministratorrejse er fortsat nødvendig.

## 20. Aktuel kodeverificeret status – 17. december 2026

**Historisk baseline:** `main` ved `007c6185fda07e112d7281e107e9642520ad1ecb`. Se afsnit 22 for seneste verificerede baseline. Dette afsnit er den gældende status for de områder, der er kontrolleret i den aktuelle kildegennemgang. Ældre statusafsnit ovenfor er historik og må ikke læses som aktuel implementeringsstatus.

### Bekræftet i den aktuelle kode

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


## 21. PIL-administratorens platformauditlog

- **PR #199 (merged):** `/admin/audit` er en skrivebeskyttet oversigt over de seneste 100 platformshændelser.
- API'et kræver en aktiv `PIL_ADMIN`-konto og kontrollerer rollen på serversiden ved hvert opslag.
- Visningen indeholder tidspunkt, hændelsestype, aktør og ressource. Audit-metadata returneres ikke til browseren, så private noter, journaltekst, tokens og øvrige metadata ikke eksponeres via denne flade.
- Organisationsafgrænsede auditvisninger forbliver adskilt; platformauditloggen giver ikke adgang til underliggende undervisningsindhold.
- API-test dækker rolle-/kontostatuskontrol, begrænsning af antal hændelser og fravær af metadata. Produktionens browseraccepttest dækker navigation og visning.
- PR #199 er merged. Funktionen er dækket af API- og browseraccepttest; se også den samlede status i afsnit 22.


## 22. Opdateret kode- og mergeverificeret status – 17. december 2026

**Baseline:** `main` ved `a3a0a18f945330a39ae52e24f36eb6bcea56ee9e` (PR #217; efter PR #218). Denne status er afstemt mod de seneste merges og den aktuelle webapp-rutestruktur. Den erstatter ældre PR-/draft-statusser ovenfor, hvor de er i konflikt.

### Verificerede leverancer siden afsnit 20

| Område | Leverance | Aktuel vurdering |
|---|---|---|
| Elev/lærer – deling af refleksioner | PR #186 | Browseraccepttest dækker privat standard, eksplicit deling, tilbagekaldelse og lærerens adgangsgrænse. |
| PIL-admin – driftsindgang | PR #189 | `/admin` viser driftsstatus og indgange til bruger-, mail- og driftsadministration. |
| Lærer – undervisningsjournal | PR #191 og #193 | Struktureret privat journal vises i lærerens elevtidslinje sammen med øvrige relevante læringshændelser. |
| Journal-retention | PR #195 | Daglig retention-worker sletter journalposter efter relationens ophør og konfigureret frist. Standard er 365 dage; skal afstemmes med godkendt privatlivs-/retentionpolitik før produktion. |
| Responsivitet og tastatur | PR #196 | Automatiseret kontrol af horisontalt overflow ved 390/768/1280 px og synligt første tastaturfokus på de testede portaler. Dette er ikke en fuld skærmlæser-/WCAG-audit. |
| PIL-admin – platformaudit | PR #199 | `/admin/audit` viser seneste platformshændelser uden audit-metadata; serveren kræver aktiv PIL_ADMIN. |
| Design System | PR #201 | Tokens, fælles grundkomponenter og referencekatalog på `/design-system`. |
| Design System i portaler | PR #203 | Fælles shell-styling med design tokens anvendes på elev-, lærer-, organisations- og PIL-adminportalerne. |
| Elev – kontekst til godkendt analysefeedback | PR #211 | Elevens godkendte feedback viser lektietitel, optagelsesdato, varighed og lærerens endelige feedback. Det tilføjer ikke en elevvisning af rå eller strukturerede analyseobservationer. |\n| Lærer/elev – undervisningskalender | PR #215, #216 og #218 | Planlagte lektioner, lærerens kalender og elevens kommende lektioner med lektionstilknyttede lektier er implementeret. CI og Docker-build var grønne på PR #218-mergecommittet. |

### Aktuel vurdering pr. rolle

- **Elev:** Elevens øveflow, session/refleksion, egne noter, lydoptagelser, scorelag og progression er implementeret. Refleksionsdeling er browseraccepttestet. PR #211 giver kontekst til lærer-godkendt analysefeedback. Eleven har fortsat ikke en særskilt visning af musikalske analyseobservationer. Denne visning er blokeret af den faglige/evidensmæssige P0-afklaring i [issue #57](https://github.com/smoeberg/PIL/issues/57): Muse-pipelinen afstår aktuelt fra observationer, når note-confidence ikke er valideret. UI må ikke fremstille rå payloads, modelkonfidens eller uvaliderede ankre som musikalske fund.
- **Lærer:** Elevprofil, læringstidslinje, delte refleksioner, private noter, struktureret undervisningsjournal, scorelag, analyse-review, feedback samt lektionsmodel/API findes. Lærerens kalender-GUI er implementeret via PR #216. Elevens kommende lektions-/lektievisning er implementeret via PR #218. Samlet indbakke/notifikationer og komplet eksport mangler også. Historikadgang ved lærerskift skal fortsat testes mod elevens konkrete adgangsgodkendelse.
- **Organisation:** Organisationsafgrænset overblik, profilnavn, invitationer, medlemsliste, søgning/filtrering, rolleadministration og relationel hændelsesvisning findes. Fortsat mangler bl.a. fuld organisatorisk tilknytning/fraknytning af lærere og elever, databeskyttelsesopsætning og rapportering. Organisationsrolle må ikke give adgang til privat elev- eller lærerindhold.
- **PIL-admin:** Dashboard, brugeradministration, mailkonfiguration, driftsoversigt og platformauditlog findes. Rolle-/privilegieadministration, organisationers fulde livscyklus og dybere job-/lager-/backupstyring i GUI er ikke komplet.

### Accepttest – præcis afgrænsning

- PR #180 dækker en browserbaseret lærer→elev-rejse med lektie, øvesession, refleksion og feedback.
- PR #186 dækker browserbaseret refleksionsdeling og tilbagekaldelse.
- PR #196 dækker responsive mål og tastaturfokus på de omfattede portalsider.
- PR #199 dækker platformauditvisning i browseren.
- PR #203 dækker designkatalog og fælles portal-shells.
- PR #211 dækker elevens visning af lærer-godkendt feedback med optagelseskontekst; den dækker ikke musikalske observationer eller nodeforankret feedback.
- Disse tests udgør ikke en komplet E2E-godkendelse af alle funktioner, alle fejltilstande, skærmlæser, alle mobilbrowsere eller samtlige fire rolles fulde arbejdsrejser.

### Prioriteret næste GUI-slice

1. **Elevens sikre analysevisning – afhænger af issue #57:** implementér først en observation-/nodevisning, når note-usikkerhed, event-mapping og observationstyper er valideret, og lærerens beslutningsmodel giver et tilstrækkeligt evidensgrundlag. Indtil da vises kun den lærer-godkendte feedbacktekst fra PR #211 med optagelseskontekst. Rå forslag, modelpayloads, modelkonfidens og ikke-godkendte fortolkninger forbliver skjult.
2. **Lærerens lektieoprettelse fra lektion:** kalenderen skal kunne oprette en ny lektie direkte på den valgte planlagte lektion. Lektien skal have stykke/version, titel og valgfri instruktioner/øvetrin; den må ikke oprettes som en uafhængig deadline. Eksisterende lektier kan fortsat knyttes til lektionen.
3. **Organisationsadministration:** komplet tilknytning/fraknytning og databeskyttelsesopsætning.
4. **PIL-admin:** udbyg driftskontrol for backup, lager, analysejob og retention uden at eksponere hemmeligheder.

**Næste anbefalede handling:** færdiggør og verificér elevens lektionsvisning og dens adgangs-/browseraccepttests. Lærerens kalender er merged i PR #216. Issue #57 er fortsat en separat faglig/teknisk forudsætning for en musikalsk observationsvisning. Elev-API'et skal fortsat være en særskilt, minimal projektion – aldrig en direkte eksponering af lærerens analyse-review-endpoint.


## 23. Lektier oprettes direkte fra undervisningstiden

**Baseline:** `main` ved `a3a0a18f945330a39ae52e24f36eb6bcea56ee9e`, før implementeringen af dette slice.

- Lærerkalenderen kan allerede oprette enkeltstående undervisningstider og knytte eksisterende lektier til en planlagt lektion.
- Assignment-API'et understøtter allerede `lessonId` ved oprettelse og kontrollerer, at lektionen tilhører samme aktive lærer-elev-relation og stadig er planlagt.
- Den manglende GUI-handling er oprettelse af en ny lektie fra den konkrete lektion. Den nye formular skal vælge et stykke og en version fra lærerens repertoire og sende `relationshipId` og `lessonId` fra den aktuelle lektion sammen med titel, instruktioner og øvetrin.
- Der tilføjes ingen separat deadline eller selvstændig lektiekalender. Elevens lektie vises under den undervisningstid, den er oprettet til.
- Private journalnoter er fortsat en separat funktion og må ikke indgå i elevens lektievisning.


### Opfølgning – journal koblet til undervisningstid

Nye journalregistreringer vælges fra lærerens gennemførte undervisningstider og gemmes med et obligatorisk `scheduledLessonId` (unik relation); databasefeltet er nullable alene for at bevare historiske journalposter uden lektionlink. API afviser lektioner, der ikke tilhører den aktive lærer-elev-relation eller ikke er markeret gennemført. Historiske journalposter uden lektionlink bevares. Journalindhold forbliver privat for den oprindelige lærerrelation; elevens lektier og elevhistorik ændres ikke.
