# Pil – produkt- og løsningskoncept

**Status:** Arbejdsgrundlag for produktudvikling og systemarkitektur  
**Produktretning:** Samlet online-platform til klaverundervisning og hjemmeøvning  
**Projektstatus:** Ikke-kommercielt i denne fase

## 1. Formål og pædagogisk kerne
Pil forbinder lærerens undervisning med elevens øvning mellem lektionerne. Eleven skal vide præcis, hvad der skal øves, hvordan det skal øves, og kunne følge en overskuelig plan uden konstant voksenhjælp. Læreren skal kunne se elevens arbejde frem mod næste lektion.

**Central cyklus:** Læreren vælger noder og passager, tilføjer hånd, tempo og instruktion; Pil opretter en trinvis øveplan; eleven øver og registrerer status; læreren får overblik før næste lektion.

**Designregel:** Det skal være hurtigere at give en god lektie i Pil end at skrive den i en besked. Lektieoprettelse sigter mod under tre minutter.

## 2. Målgrupper, roller og login
- **Lærer:** Opretter elevrelationer, vælger noder, giver lektier og følger elevens aktivitet.
- **Elev:** Ser egne lektier, øveplaner, noter, optagelser og analyser.
- **Organisationsadministrator:** Kan administrere organisationstilknytning og aftalte administrative funktioner.
- **Pil-support:** Teknisk drift med begrænset, logget adgang efter behov.

**Uni-Login er identitet – ikke autorisation.** Uni-Login er loginfundament for elever og lærere i skolesammenhæng. Pil skal selv styre, hvilke elever en lærer må se, via aktive undervisningsrelationer, organisationstilknytning og roller.

Der etableres **ikke en særskilt forældrekonto eller forældreprofil som standardfunktion**. Eventuel information eller samtykke fra forældre/værge håndteres gennem skolens processer eller en særskilt samtykkefunktion uden almindelig Pil-bruger. Uni-Login fjerner ikke krav til behandlingsgrundlag, information, dataansvar eller eventuelt samtykke. Dette afklares med pilotorganisationen og juridisk rådgivning.

## 3. Nodekilder og import
### 3.1 Musicalion – primær nodekilde
Musicalion er tænkt som primær katalog- og indholdskilde med en oplyst samling på ca. 76.000 stykker. Læreren søger og autentificerer sig via Musicalions godkendte flow. Pil bruger kun det indhold, som integration og licens udtrykkeligt tillader.

**Forudsætning:** Ingen antagelse om ret til at kopiere, cache, vise, transformere eller dele noder, før dette er skriftligt afklaret. Elevadgang, lagring, eksport, undervisningsmarkeringer og eventuelle abonnementskrav afklares med Musicalion. Pil skal kunne fungere uden Musicalion.

### 3.2 MusicXML/MXL – direkte import
Lærere kan importere egne MusicXML- og MXL-filer. Denne vej skal fungere uafhængigt af Musicalion.

### 3.3 PDF og OMR – kontrolleret fallback
PDF kan vises med visuelle markeringer. OMR kan udlede strukturerede nodedata, men resultatet skal kvalitetskontrolleres og godkendes af læreren. Ved utilstrækkelig kvalitet bliver Pil i PDF-visning med visuelt overlay. OMR-motoren skal kunne udskiftes. Licenser for kode, modeller, vægte og datasæt kontrolleres særskilt.

## 4. Musikalsk og pædagogisk datagrundlag
Pil arbejder med tre adskilte lag:
1. **Kildelag:** Original MusicXML/MXL eller PDF, bevaret uændret med checksum, kilde og versionsoplysninger.
2. **Musikalsk struktur:** Normaliseret intern repræsentation af værk, dele, takter, stemmer, toner, rytmer og nodepositioner.
3. **Undervisningslag:** Lærerens markeringer, fingersætning, kommentarer, tempo, øvemål, øveplaner samt elevens status, noter og analyser.

Undervisningsdata refererer til stabile musikalske ankre (værk/version, takt, slag, stemme og om muligt node-/event-id). Skærmkoordinater må aldrig være eneste identitet for en markering.

## 5. Elevens øveoplevelse
Nodevisning og øveplan er én samlet oplevelse. Nodebilledet viser lærerens markeringer; øveplanen viser korte trin; eleven kan hoppe direkte til passagen, se tempo/hånd/fokus, markere trin gennemført og give en kort tilbagemelding. Hjælp skal forklare, hvordan en passage kan øves.

## 6. Lydanalyse – gradvis og udskiftelig
Lydanalyse understøtter hjemmeøvning, men må aldrig udstede bastante domme. En separat analysekomponent returnerer tone-events, konfidens, modelversion og diagnostik. En kontrollerbar sammenligningskomponent sammenholder resultatet med nodegrundlaget. Feedback vises kun, når kvaliteten er tilstrækkelig.

- Niveau 1: Tonekorrekthed.
- Niveau 2: Timing og tempo.
- Niveau 3: Betoning og dynamik.

Transkun V2 er kandidat til afprøvning, ikke et fastlagt produktionsvalg. Test skal omfatte akustiske klaverer, forskellige mikrofoner og rum. Systemet skal kunne svare utilstrækkeligt grundlag. MIDI-input kan være et supplement.

## 7. Platformprincipper
- Online-first og webbaseret lærer-/elevoplevelse.
- Uni-Login via relevant broker/protokol, når Pil er godkendt og tilsluttet.
- Intern brugeridentitet og adgangsstyring adskilt fra ekstern autentifikation.
- API-baseret backend med tydelige domænegrænser.
- Originale nodefiler, normaliseret musik og undervisningsdata holdes adskilt.
- Lydanalyse og OMR er isolerede, udskiftelige komponenter.
- Integrationer har fallback, så Pil ikke afhænger af én leverandør.
- Dataminimering, sletning, adgangslogning og gennemsigtighed bygges ind fra starten.

## 8. Platformens moduler og rækkefølge
| # | Modul | Omfang |
|---|---|---|
| 1 | Identitet og adgang | Uni-Login, interne brugere, roller, organisationer og undervisningsrelationer |
| 2 | Nodebibliotek og import | Musicalion, MusicXML/MXL, PDF-visning og OMR-fallback |
| 3 | Musikalsk domænemodel | Værker, versioner, takt-/nodeankre og normaliserede events |
| 4 | Undervisningslag | Markeringer, fingersætning, kommentarer, tempo og øvemål |
| 5 | Lektier og øveplan | Lærerens oprettelse, elevens trin og status |
| 6 | Lydanalyse | Optagelse, analysejob, sammenligning og sikker feedback |
| 7 | Lærerens overblik | Aktivitet, gennemførte trin og delte analyser |
| 8 | Administration og compliance | Organisationstilknytning, samtykke-/informationsprocesser, audit og retention |

Modul 1–3 udgør fundamentet. Modul 4–5 realiserer produktets kerne. Modul 6 afprøves parallelt, men aktiveres først, når kvalitet og databeskyttelse er godkendt. Modul 7–8 færdiggøres til pilot.

## 9. Pilotens arbejdshypoteser
- Læreren kan oprette en lektie med øveplan på under tre minutter.
- Eleven kan forklare, hvad der skal øves, uden voksenhjælp.
- Eleven bruger øveplanens trin regelmæssigt.
- Læreren bruger aktivitetsoversigten før næste lektion.
- Musicalion- og direkte MusicXML-import fungerer på aftalt pilotrepertoire.
- Lydanalyse giver kun feedback ved tilstrækkelig målt præcision.

Måltal som 70 % ugentlig aktivitet eller brug af oversigten før fire ud af fem lektioner er hypoteser, der fastlægges og måles i pilotens evalueringsdesign.

## 10. Åbne beslutninger
- Musicalions API-, visnings-, lagrings- og elevadgangsvilkår.
- Uni-Login-tilslutning, brugerattributter, organisationsmodel og adgang for private lærere/musikskoler uden for skolekontekst.
- Pilotorganisationens dataansvar, databehandlerrolle og behandlingsgrundlag for børns data og lyd.
- Intern musikalsk model og stabil identitet for node-events.
- OMR-motor, kvalitetsmål og licenser.
- Lydanalyseplacering, retention, deling og sletteflow.
- Endelig teknologistak, hosting og driftssetup.
