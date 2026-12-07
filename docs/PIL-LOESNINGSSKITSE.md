# Pil – produkt- og løsningskoncept

**Status:** Arbejdsgrundlag for produktudvikling og systemarkitektur  
**Produktretning:** Samlet online-platform til klaverundervisning og hjemmeøvning  
**Projektstatus:** Ikke-kommercielt i denne fase

## 1. Formål og pædagogisk kerne
Pil forbinder lærerens undervisning med elevens øvning mellem lektionerne. Eleven skal vide præcis, hvad der skal øves, hvordan det skal øves, kunne lytte til et musikalsk referenceeksempel og følge en overskuelig plan. Læreren skal kunne se elevens arbejde frem mod næste lektion.

**Central cyklus:** Læreren vælger noder og passager, tilføjer hånd, tempo og instruktion, knytter reference-lyd til lektien; Pil opretter en trinvis øveplan; eleven lytter, øver og registrerer status; elevens optagelser kan analyseres; læreren får overblik før næste lektion.

**Designregel:** Det skal være hurtigere at give en god lektie i Pil end at skrive den i en besked. Lektieoprettelse sigter mod under tre minutter.

## 2. Målgrupper, roller og login
- **Lærer:** Opretter elevrelationer, vælger noder, tilknytter reference-lyd, giver lektier og følger elevens aktivitet.
- **Elev:** Ser egne lektier, noder, reference-lyd, øveplaner, noter, optagelser og analyser.
- **Organisationsadministrator:** Kan administrere organisationstilknytning og aftalte administrative funktioner.
- **Pil-support:** Teknisk drift med begrænset, logget adgang efter behov.

**Uni-Login er identitet – ikke autorisation.** Uni-Login er loginfundament for elever og lærere i skolesammenhæng. Pil skal selv styre, hvilke elever en lærer må se, via aktive undervisningsrelationer, organisationstilknytning og roller.

Der etableres **ikke en særskilt forældrekonto eller forældreprofil som standardfunktion**. Eventuel information eller samtykke fra forældre/værge håndteres gennem skolens processer eller en særskilt samtykkefunktion uden almindelig Pil-bruger. Uni-Login fjerner ikke krav til behandlingsgrundlag, information, dataansvar eller eventuelt samtykke. Dette afklares med pilotorganisationen og juridisk rådgivning.

## 3. Nodekilder og import
### 3.1 Musicalion – mulig primær nodekilde
Musicalion er tænkt som katalog- og indholdskilde. Pil bruger kun det indhold, som integration og licens udtrykkeligt tillader.

**Forudsætning:** Ingen antagelse om ret til at kopiere, cache, vise, transformere eller dele noder, før dette er skriftligt afklaret. Elevadgang, lagring, eksport, undervisningsmarkeringer og eventuelle abonnementskrav afklares med Musicalion. Pil skal kunne fungere uden Musicalion.

### 3.2 MusicXML/MXL – direkte import
Lærere kan importere egne MusicXML- og MXL-filer. Denne vej skal fungere uafhængigt af Musicalion.

### 3.3 PDF og OMR – kontrolleret fallback
PDF kan vises med visuelle markeringer. OMR kan udlede strukturerede nodedata, men resultatet skal kvalitetskontrolleres og godkendes af læreren. Ved utilstrækkelig kvalitet bliver Pil i PDF-visning med visuelt overlay.

## 4. Musikalsk materiale: noder, noter og lyd
Elevens lektiemateriale består af sammenhængende, men særskilte aktiver:

1. **Noder:** MusicXML/MXL eller PDF, knyttet til en præcis PieceVersion.
2. **Undervisningsnoter:** Lærerens instruktioner, fingersætning, markeringer, tempo, øvemål og elevens egne noter.
3. **Reference-lyd:** Lærerens egen indspilning, licenseret/professionel indspilning eller genereret lyd fra MIDI/MusicXML.
4. **Elevoptagelser:** Elevens egne øveoptagelser, der kan analyseres af Muse.

Reference-lyd og elevoptagelser må ikke blandes. De har forskelligt formål, ejerskab, rettighedsgrundlag, delingsscope og retention. Lydfiler ligger i privat objektlager; PostgreSQL gemmer metadata og relationer. En mapping mellem lydtid og musikalske ankre kan synkronisere lyd og noder, men skal have eksplicit kvalitet/usikkerhed.

Eleven skal kunne afspille reference-lyd for hele stykket eller en passage. Loop, tempoændring, separat håndspor og node-synkronisering understøttes, når kilden og dens rettigheder tillader det.

## 5. Musikalsk og pædagogisk datagrundlag
Pil arbejder med tre adskilte lag:
1. **Kildelag:** Original nodefil og lydaktiver, bevaret med checksum, kilde og versionsoplysninger.
2. **Musikalsk struktur:** Normaliseret intern repræsentation af værk, dele, takter, stemmer, toner, rytmer og nodepositioner.
3. **Undervisningslag:** Lærerens markeringer, fingersætning, kommentarer, tempo, øvemål, øveplaner samt elevens status, noter og analyser.

Undervisningsdata refererer til stabile musikalske ankre – aldrig kun skærmkoordinater.

## 6. Pils musikalske intelligens: Muse, Pil og Mistral
### Muse – lytteforståelse
Muse er den centrale lytte- og transskriptionsmotor. Den tiltænkte pipeline beskrives som Demucs → Transkun V2 → PM2S, med strukturerede node-events som output. Outputfelter, API/bridge, licens, modelversioner og ydeevne skal verificeres mod Muse-projektet. Muse-resultater er estimater med konfidens, ikke en objektiv dom.

### Pil – musikalsk og undervisningsmæssig kontekst
Pil ejer nodegrundlaget, lærerens intention, passageankre, tempo, øveplan og elevens progression. Pil validerer Muse-resultater og sammenholder dem med det, eleven skulle øve.

### Mistral AI – fortolkning og dialog
Mistral modtager afgrænsede, strukturerede observationer fra Muse/Pil og hjælper med at forklare musikalske udfordringer, formulere elevvenlig feedback, foreslå øvetrin og assistere læreren. Mistral skal ikke gætte på, hvad eleven spillede; den fortolker evidens, som Pil sender. Integration sker gennem en adapter, så model/leverandør kan skiftes.

## 7. Empiri og løbende forbedring
Pil skal opsamle et empirisk grundlag om, hvad der hjælper elever med at øve og lære. Det er ikke nok at registrere AI-svar; Pil skal også registrere lærerens vurdering, elevens efterfølgende handling og senere resultat.

Empirien skelner mellem:
- Muse-observationer og konfidens.
- Mistral-fortolkning, model- og promptversion.
- Feedback vist til eleven.
- Elevens/lærerens accept, afvisning eller rettelse.
- Øvehandlinger og senere målte/vurderede resultater.

Første forbedringsmekanisme er et kvalitetssikret, aggregeret videnslag, som Mistral kan hente relevant viden fra. Automatisk online-læring og modeltræning er ikke en del af første version. Rå elevoptagelser er ikke automatisk træningsdata.

## 8. Platformprincipper
- Online-first og webbaseret lærer-/elevoplevelse.
- Uni-Login via relevant broker/protokol, når Pil er godkendt og tilsluttet.
- Intern brugeridentitet og adgangsstyring adskilt fra ekstern autentifikation.
- API-baseret backend med tydelige domænegrænser.
- Originale nodefiler, reference-lyd, elevoptagelser, normaliseret musik og undervisningsdata holdes adskilt.
- Muse er central lyttekomponent; Mistral er fortolkningsadapter; Pil ejer empiri og pædagogisk beslutning.
- Dataminimering, sletning, adgangslogning og gennemsigtighed bygges ind fra starten.

## 9. MVP-retning
- Lærer-/elevkonti og undervisningsrelationer.
- MusicXML/MXL-import og PDF-visning/OMR-fallback.
- Nodepassager, fingersætning, kommentarer, tempo og øvemål.
- Reference-lyd knyttet til nodeversion, lektie og passage.
- Elevafspilning af reference-lyd og elevens egne optagelser.
- Elevens øveplan, noter, status og refleksion.
- Lærerens overblik.
- Muse-baseret lydanalyse-beta efter teknisk validering.
- Mistral-fortolkning af strukturerede resultater med validering og fallback.
- Empirisk hændelsesopsamling og første evalueringsdashboard.

## 10. Åbne beslutninger
- Musicalions API-, visnings-, lagrings- og elevadgangsvilkår.
- Uni-Login-tilslutning og login for private lærere/musikskoler uden for skolekontekst.
- Muse-kodebase, licens, integrationsform, outputkontrakt, hardwarebehov og kvalitet på reelle klaveroptagelser.
- Mistral-model, API kontra selvhosting, databehandleraftale, region, retention og omfang af dataoverførsel.
- Reference-lydens licenser, download-/streamingrettigheder og mulighed for tempoændring/afspilning af spor.
- Objektlager, jobkø, hosting og retention.
- Empirisk evalueringsdesign, pseudonymisering, samtykke/information og senere modeludvikling.


## 11. Niveau- og progressionsmodel (otte niveauer)
Pil skal have en gennemgående progression i otte klaverfaglige niveauer, inspireret af den offentligt beskrevne EPTA-gradsstruktur. Formålet er at give eleven et tydeligt næste mål og læreren et fælles planlægningsgrundlag – ikke at administrere EPTA-prøver eller udstede EPTA-certifikater.

Eleven har:
- Et aktuelt arbejdsniveau.
- Et målniveau, normalt næste niveau.
- Individuel progression pr. fagområde.
- En portefølje af skalaer, tekniske øvelser, etuder og repertoirestykker.
- Lærerens vurderinger og konkrete kriterier for, hvornår et mål er opnået.

Fagområderne modelleres særskilt: skalaer og teknik, etuder, repertoire/solospil, bladspil, sammenspil, hørelære og teori. Fagområder kan udvides eller tilpasses i Pils egen model. Niveauetiketter er ikke i sig selv en detaljeret officiel pensumoversigt.

**Læreren vælger indholdet.** Pil skal ikke automatisk påstå, at et bestemt stykke eller en bestemt skala er et officielt krav, medmindre det er verificeret og lovligt at gengive. Læreren kan knytte egne materialer, åbent tilgængelige oplysninger eller licenserede nodeudgaver til et læringsmål.

Progression er ikke én samlet procent. Eleven kan være stærk i repertoire og stadig have et udviklingsbehov i bladspil eller skalaer. UI viser derfor status pr. område, seneste evidens, lærerens vurdering og næste konkrete handling. Muse-analyse kan bidrage med observationer, men kan ikke alene erklære et niveau bestået.

Se `docs/pedagogy/eight-level-progression.md` for datakoncept, progression og afgrænsninger.
