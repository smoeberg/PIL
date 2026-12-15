# OSMD og online nodeplatform i PIL – teknisk undersøgelse og beslutningsgrundlag

**Status:** Teknisk undersøgelse og beslutningsgrundlag. Ingen implementeringsbeslutning om editor eller ekstern nodekilde er truffet.  
**Undersøgt mod:** PIL main, commit 4bb0e639a6b76f4a7525c6b8cbf8d5e812d5def1 (15. december 2026).  
**Formål:** Fastlægge hvordan PIL kan tilbyde online nodevisning, redigering, lærer/elev-samarbejde, versionsstyring og musikalsk feedback ved at genbruge OpenSheetMusicDisplay (OSMD) og MusicXML – uden krav om MuseScore Studio på elevens computer.

## 1. Konklusion

**OSMD kan og bør bruges som foreløbig browserbaseret nodevisningsmotor. Den er allerede installeret og integreret i PIL.** Den aktuelle kode kan hente en nodefil fra PILs API, indlæse MusicXML/MXL i browseren, vise noderne og fremhæve takter ud fra PILs passageankre.

OSMD er derimod **ikke en fuld nodeeditor**. Projektets egen dokumentation beskriver det som en renderer og siger udtrykkeligt, at det ikke er beregnet til at flytte eller indsætte noder som i et komplet nodeprogram. OSMD opfylder derfor ikke alene kravet om, at lærer og elev skal kunne rette toner, rytmer og nodeindhold online.

Anbefalet retning:

1. Behold OSMD til visning, layout, nodegrafik, cursor og farvemarkering.
2. Behold MusicXML/MXL som udvekslings- og kanonisk nodeformat.
3. Lad PIL eje værker, udgaver, rettigheder, opgaver, redigeringstilladelser og versionshistorik.
4. Undersøg et separat redigeringslag eller en supplerende editor-komponent, som ændrer den musikalske model og gemmer en ny MusicXML-version. OSMDs SVG må ikke være den autoritative datakilde.
5. Lad Muse sammenligne elevens performance med præcis den nodeversion, som opgaven refererer til.

**Vigtig afgrænsning:** MusicXML.tools er et nyttigt eksempel på browserbaserede MusicXML-værktøjer, men det er ikke dokumenteret som en embeddable editor eller et bibliotek, PIL kan indlejre. Sitet beskriver, at værktøjerne kører i brugerens browser, og at filerne ikke uploades. Vi bør genbruge underliggende åbne biblioteker efter deres licenser – ikke gøre PIL afhængig af MusicXML.tools-websitet.

## 2. Produktkrav og brugeroplevelse

PIL er en online undervisningsplatform. Brugeren skal kunne arbejde fra en almindelig browser på computer eller tablet; installation af MuseScore Studio må ikke være en forudsætning.

### 2.1 Roller og arbejdsgang

**Underviser**
- Søger efter et værk eller vælger en nodefil, som underviseren har ret til at bruge.
- Vælger præcis udgave, arrangement, instrument/stemme og nodeformat.
- Importerer noden til PIL og kontrollerer, at den vises korrekt.
- Kan tilpasse noderne til eleven, fx ændre toner, rytmer, fingersætning, dynamik eller markere passager.
- Opretter en opgave på en bestemt, uforanderlig nodeversion.
- Kan se elevens rettelser og godkende eller afvise dem efter den valgte samarbejdsmodel.

**Elev**
- Logger ind på PIL og åbner opgaven i browseren.
- Ser samme tildelte nodeversion som underviseren.
- Kan – hvis underviseren har givet tilladelse – lave egne ændringer eller annoteringer.
- Kan øve, optage sin performance og se feedback knyttet til konkrete toner, rytmer og passager.

**Organisation/administrator**
- Kan administrere lærer- og elevadgange samt eventuelle licenser/abonnementer.
- Kan ikke antage, at et abonnement hos en nodeleverandør giver PIL ret til at hente, lagre, bearbejde eller distribuere alle katalogets noder.

### 2.2 Fastlagt produktbeslutning: tre adskilte scorelag

PIL skal holde originalnoder, lærerens input og elevens rettelser adskilt. Lagene må ikke skrives sammen til én fælles, destruktivt redigeret MusicXML-fil.

1. **Grundlaget – originale noder:** Den importerede nodekilde er uforanderlig. Den bevares med kilde, rettighedsoplysninger, checksum og præcis version. Ingen lærer- eller elevhandling må overskrive originalen.
2. **Lærerlaget – lærerens rettelser og vejledning:** Læreren har et selvstændigt overlay til kommentarer, markeringer, fingersætning, instruktioner og egne musikalske forslag. Lærerlaget ændrer ikke grundlaget eller elevens gældende rettelser.
3. **Elevlaget – elevens gældende rettelser:** Eleven har sit eget versionsstyrede overlay. Dette er den autoritative og gældende tilpasning for elevens arbejde. Elevens rettelser må ikke overskrives af lærerens handlinger.

**Lærerens forslag til en elevrettelse er en særskilt review-forespørgsel – ikke en direkte ændring af elevlaget.** Forslaget skal pege på den konkrete elevrettelse og den revision, det blev fremsat imod. Eleven kan acceptere eller afvise det:

- Ved accept oprettes en ny elevlagsrevision. Den eksisterende revision bevares, og den nye revision registrerer lærerforslaget som ophav samt elevens eksplicitte godkendelse.
- Ved afvisning forbliver elevens gældende revision uændret. Afvisningen registreres i historikken med aktør og tidspunkt.
- Hvis elevlaget er ændret, efter lærerforslaget blev oprettet, må forslaget ikke anvendes stiltiende på den nye revision. Det skal markeres som forældet/konflikt og vurderes på ny.

PIL skal kunne vise historikken på tværs af lagene: original nodeversion, lærerens selvstændige input, elevens revisioner, lærerens forslag til konkrete elevrettelser og elevens accept/afvisning.

### 2.3 Konsekvenser og afgrænsninger

- Musikalske ændringer skal repræsenteres som domæneændringer med stabile event-id'er eller robuste musikalske ankre (part/staff/voice, takt og rationel position). SVG-elementer, pixelkoordinater og OSMD's genererede DOM må aldrig være sandhedskilden.
- Annotationer og musikalske ændringer skal kunne skelnes. En kommentar eller markering bliver ikke automatisk en ændring af de forventede toner.
- **Muse analyserer den effektive elevscore:** uforanderligt grundlag plus elevens aktuelt godkendte/gældende musikalske rettelser. Lærerens selvstændige annotationslag og afventende forslag indgår ikke i analysegrundlaget. Et lærerforslag påvirker først elevens score og Muse-grundlag, når eleven har accepteret det.
- En opgave og en analyse skal fastholde præcis de score- og elevlagsrevisioner, de blev oprettet på. Senere rettelser må ikke ændre historiske resultater bagudrettet.
- Første samarbejdsmodel er sekventiel og versionsstyret. Real-time co-editing er ikke en forudsætning og kræver en særskilt produktbeslutning.

### 2.4 Produktbeslutninger, der fortsat er åbne

- Om lærer og elev skal kunne redigere samtidigt (real-time collaboration) på et senere tidspunkt.
- Hvilke musikalske ændringer editoren skal understøtte i første version.
- Hvilke nodekilder PIL skal understøtte først, og hvilke adgangs-/downloadrettigheder de giver.
- Om PILs nodeeditor skal være fuld notation eller begynde med en begrænset, undervisningsorienteret editor.

Disse valg skal træffes eksplicit før editorimplementering.

## 3. Hvad OSMD faktisk leverer

OSMD er et TypeScript/JavaScript-bibliotek, der læser MusicXML og tegner nodebilledet i browseren. Den aktuelle officielle dokumentation angiver:
- Indlæsning af MusicXML som URL, streng, XML-dokument eller Blob.
- Understøttelse af almindelige .musicxml/.xml-filer og komprimerede .mxl-filer.
- SVG-rendering i browseren og mulighed for headless rendering i Node.js.
- Responsivt layout og genrendering ved ændret containerstørrelse.
- Cursor, trinvis gennemgang af noder, opslag af node ved klik og farvning af nodeelementer.
- Mulighed for at skjule instrumenter/stemmer og transponere.
- TypeScript-typer.

OSMDs officielle begrænsninger er lige så vigtige:
- Det er en renderer, ikke en fuld interaktiv nodeeditor.
- Det er ikke lavet til hurtigt at flytte/indsætte noder eller redigere partiturets musikalske indhold.
- Ikke alle MusicXML-elementer og attributter er fuldt understøttet.
- Nogle avancerede notationselementer kan være begrænsede eller afhænge af særskilte early-access/sponsor-funktioner.

PIL skal derfor teste de nodeformater og notationstyper, som reelle klavernoder i undervisningen bruger – ikke antage, at alle MusicXML-filer gengives identisk med MuseScore.

### 3.1 OSMD som visningsmotor – ikke datalager

OSMDs SVG er et præsentationslag. PIL må ikke gemme SVG-koordinater som musikalske sandheder eller bruge skærmpixels som ankre.

PILs eksisterende princip om stabile musikalske ankre (takt + rationel position) skal fortsætte. Farvning af SVG-elementer er en visuel effekt, der skal kunne genopbygges efter genrendering, resize eller genindlæsning.

OSMDs OnRender-callback kaldes efter rendering; dokumentationen oplyser, at rendering erstatter SVG-elementerne. Derfor skal PIL genanvende farver, klik-handlers og andre visuelle markeringer efter hver rendering. Direkte DOM/SVG-manipulation er ikke en holdbar redigeringsmodel.

## 4. Hvad MusicXML.tools betyder for PIL

MusicXML.tools drives af PhonicScore, som også vedligeholder OSMD. Sitet beskriver en række værktøjer, der kører direkte i browserfanen; brugerens fil uploades ikke til sitet og gemmes ikke ifølge deres egen privacy-beskrivelse.

Det gør MusicXML.tools relevant som:
- reference for en browserbaseret MusicXML-oplevelse,
- demonstrationsmiljø til at teste import, visning, validering, transponering og andre filoperationer,
- kilde til at identificere åbne biblioteker, som sitet selv angiver at bruge.

Det dokumenterer **ikke**:
- at hele MusicXML.tools er open source,
- at sitets brugerflade eller backend må kopieres,
- at værktøjerne kan indlejres som en komponent i PIL,
- at sitet tilbyder et stabilt, offentligt API til PIL,
- at dets funktioner må bruges kommercielt uden særskilt aftale.

PIL bør derfor ikke basere en produktionskritisk funktion på scraping, iframe-embedding eller uofficielle endpoints fra musicxml.tools. Hvis PhonicScore tilbyder et særskilt SDK, API eller kommercielt produkt, skal vilkår, pris, databehandling og teknisk kontrakt undersøges separat.

## 5. Aktuel PIL-implementering – verificeret i main

Undersøgelsen er foretaget på commit 4bb0e639a6b76f4a7525c6b8cbf8d5e812d5def1.

### 5.1 Webapp og afhængighed

apps/web/package.json:
- Next.js 15 / React 19.
- opensheetmusicdisplay ^3.0.0.
- Webappen har test-, typecheck- og build-scripts.

OSMD er således allerede en direkte webafhængighed. Det er ikke nødvendigt at indføre en separat OSMD-server eller desktopapplikation for at vise noder.

### 5.2 Eksisterende ScoreViewer

Fil: apps/web/app/score-viewer.tsx.

Den nuværende komponent:
1. Modtager pieceVersionId, titel og passageankre.
2. Henter nodefilen gennem fetchScore(pieceVersionId).
3. Importerer OSMD dynamisk i en React useEffect, så browserafhængig kode ikke evalueres som server-side rendering.
4. Opretter OpenSheetMusicDisplay på en DOM-container.
5. Kalder load(score) og render().
6. Oversætter PILs passageankre til taktindeks og tegner en visuel highlight over de relevante takter.
7. Rydder containeren ved cleanup.

Det er et reelt, fungerende integrationsskelet. Det er dog ikke en komplet nodekomponent:
- Den nuværende highlight er på taktniveau, ikke præcis note-/hændelsesniveau.
- Den bruger OSMDs interne grafiske mål/positioner til at tegne rektangler. Det skal indkapsles og testes ved OSMD-opgraderinger.
- Komponenten viser loading/error/ready, men har endnu ikke en komplet cursor-/playback-/note-selection-interaktion.
- Der er ingen redigering eller lagring af musikalske ændringer i komponenten.

### 5.3 API og nodeimport

Fil: apps/api/src/routes/piece-routes.ts.

Eksisterende routes omfatter:
- POST /pieces: opretter værk og første PieceVersion for en aktiv underviser.
- POST /piece-versions/:id/score: modtager filbytes, identificerer ZIP/MXL eller MusicXML, validerer/normaliserer, gemmer originalfilen og opdaterer versionens kilde/checksum.
- GET /piece-versions/:id/score: returnerer original nodefil for en autoriseret bruger.
- GET /piece-versions/:id/structure: returnerer normaliseret nodestruktur.

Upload er i den aktuelle kode begrænset til værkets opretter. Der er ikke dokumenteret en færdig lærerportal-uploadoplevelse eller en online nodekatalogssøgning.

### 5.4 MusicXML-parser og MXL-import

Filer:
- apps/api/src/musicxml.ts
- apps/api/src/mxl-import.ts

Parseren producerer en normaliseret struktur med schema pil.music-structure, version 1, parts, measures og events. Eventlaget udtrækker deterministiske, scoreversionsbundne event-id'er samt part, takt, staff, voice, rationel onset og duration, skrevet tonehøjde, effektiv skrevet tonehøjde, pause/grace/chord-status og tie start/stop. Event-id'er er kun stabile inden for den uforanderlige PieceVersion, de er genereret fra.

**Tonehøjde-normalisering:** Parseren bevarer den rå MusicXML-pitch i `pitch` og tilføjer `effectivePitch`, hvor standard tonearter med -7 til +7 fortegn, eksplicitte nodealtereringer og lokale accidental-markeringer er opløst. Lokale accidentaler gælder samme staff, tonebogstav og oktav på tværs af stemmer indtil taktstregen; de nulstilles ved ny takt. Toneartsændringer undervejs i partituret opdateres. Effektiv tonehøjde er fortsat skrevet tonehøjde – instrumenttransposition til klingende tonehøjde er ikke foretaget. Ikke-traditionelle/custom key signatures og ikke-understøttede accidental-typer afvises eksplicit i stedet for at blive fortolket som naturlige toner.

**Afgrænsning:** Artikulation, dynamik, pedal, enharmonisk normalisering, instrumenttransposition og fuld tie-sammenkædning er endnu ikke normaliseret. Eventmodellen er derfor et strukturelt og tonehøjdenormaliseret grundlag – ikke endnu en komplet, valideret expected-performance-model. Muse må fortsat afstå fra kategorisk feedback, når score-/performance-alignment eller transskriptionssikkerhed er utilstrækkelig.

MXL-importeren åbner ZIP-containeren, kontrollerer filstier, entry-størrelser, kompressionsforhold, CRC og rootfile og sender den indeholdte MusicXML videre til parseren. Der er grænser for filstørrelse, antal entries og samlet ukomprimeret indhold.

Dette er et godt sikkerheds- og importfundament, men strukturen er endnu ikke et komplet musikalsk score-event-model.

### 5.5 Datamodel

packages/database/prisma/schema.prisma indeholder allerede bl.a.:
- Piece og PieceVersion.
- SourceAsset med filtype, storageKey, sourceRef, checksum og rightsStatus.
- MusicStructure knyttet til en PieceVersion.
- Assignment knyttet til en bestemt PieceVersion.
- AssignmentPassage med musikalske ankre, hånd, tempo og instruktion.
- AudioAsset, AudioAnalysisJob, AnalysisObservation og AIInterpretation.

Det er vigtigt at genbruge disse domæner, hvor de passer. En ny parallel nodebiblioteksdatabase bør ikke indføres uden dokumenteret behov.

### 5.6 Kendte datamodel-/flowhuller, der skal afklares

- API'ets upload-flow opretter et SourceAsset og opdaterer checksum/sourceKind på PieceVersion, men det er ikke i sig selv en komplet, uforanderlig versionshistorik for hver nodeændring.
- MusicStructure gemmer i den nuværende parser kun taktstruktur – ikke en komplet normaliseret note-event-liste.
- SourceAsset.rightsStatus findes i datamodellen, men det gennemgåede upload-flow udfylder ikke tydeligt rettighedsstatus, licensreference eller dokumentation for tilladt brug.
- Der blev ikke fundet et færdigt provider-/kataloginterface til eksterne nodebiblioteker i de gennemgåede filer.
- Der blev ikke fundet en fuld browserbaseret nodeeditor eller kollaborativ redigeringsmodel.
- API'ets score-upload er knyttet til værkets opretter; lærer-/elevrettigheder til redigering skal designes eksplicit.
- Et upload af en ny fil til samme PieceVersion må ikke utilsigtet ændre den nodeversion, en allerede tildelt opgave forventer. Det kræver immutable versionsregler og tests.

## 6. Anbefalet målarkitektur

Browser / PIL Next.js:
- Score Workspace.
- OSMD renderer: MusicXML/MXL til SVG.
- PIL interaction layer: selection, cursor og note colors.
- Editor layer: musikalske operationer; skal vælges/designes.
- Collaboration/presence layer: kun hvis real-time er et udtrykkeligt krav.

PIL Fastify API:
- Piece / PieceVersion.
- SourceAsset med rettigheder og provenance.
- MusicStructure og normaliserede score events.
- Edit sessions / revision history; design kræves.
- Assignment knyttet til immutable PieceVersion.
- Autoriseret MusicXML/MXL import og eksport.

Muse worker:
- Lyd til performance events (Transkun-pipeline).
- Target score events fra samme tildelte PieceVersion.
- Alignment og sammenligning.
- Observationer med confidence og stabile musikalske ankre.

### 6.1 Ansvarsgrænser

| Komponent | Ejer/ansvar |
|---|---|
| OSMD | Notation rendering, layout, SVG, cursor-/grafikfunktioner |
| PIL Editor | Brugerhandlinger, validering af musikalske ændringer, undo/redo og eksport af ny MusicXML |
| PIL API | Autorisation, validering, versionsoprettelse, audit, import/export og rettigheder |
| PIL Database | Værker, udgaver, kilder, checksums, musikalske ankre, opgaver og historik |
| MusicXML/MXL | Portabel node-repræsentation og udvekslingsformat |
| Muse | Lydanalyse, performance events, alignment og sammenligning |
| Mistral | Sproglig/pædagogisk fortolkning af valideret evidens – ikke opfindelse af nodefund |

### 6.2 Mulige redigeringsretninger

**A. PIL-ejet, begrænset editor oven på OSMD**
- OSMD viser noderne.
- PIL implementerer et begrænset sæt musikalske operationer, fx ændre tonehøjde, varighed, pause, takt, fingersætning og dynamik.
- Operationerne anvendes på en struktureret musikalsk model og serialiseres til MusicXML.
- Fordel: fuld kontrol over PIL-arbejdsgang og datamodel.
- Ulempe: notation er kompleks; selv en begrænset editor kræver betydelig domænelogik og omfattende tests.

**B. Genbrug af en anden open-source nodeeditor**
- Undersøg om en editor med reel MusicXML-redigering, browser-understøttelse og passende licens kan integreres.
- Fordel: muligvis mindre egen editor-kode.
- Ulempe: kompatibilitet, vedligeholdelse, licens, UI-integration og datamodel kan være vanskelig.
- Krav: proof-of-concept og licensreview før valg.

**C. Ekstern editor som service/SDK**
- En leverandør leverer embeddable editor eller API.
- Fordel: potentielt hurtigere adgang til fuld notation.
- Ulempe: pris, vendor lock-in, dataflow, elevdata, databehandleraftale, licens og afhængighed af ekstern tjeneste.
- MusicXML.tools er ikke dokumenteret som sådan en service på undersøgelsestidspunktet.

**Anbefaling:** Vælg ikke A, B eller C endnu. Først skal der laves en afgrænset teknisk sammenligning med samme testscore og de samme redigeringsopgaver.

## 7. MusicXML som kanonisk nodeformat

MusicXML er velegnet som udvekslingsformat mellem notationprogrammer og PIL. MXL er den komprimerede ZIP-baserede MusicXML-variant.

PIL bør bevare:
- original importeret fil uændret,
- normaliseret og valideret node-event-model,
- den konkrete MusicXML/MXL-fil for hver godkendt PieceVersion,
- checksum og kilde/provenance,
- licens-/rettighedsstatus og tilladt anvendelse,
- relationer fra opgaver, passager og optagelser til præcis PieceVersion.

MusicXML er ikke automatisk en komplet runtime-model for alle analyseformål. Muse har brug for en deterministisk, normaliseret eventrepræsentation med bl.a.:
- part/staff/voice,
- pitch (inkl. alterering og oktav),
- onset og varighed som rationelle værdier,
- takt og beat,
- chord membership,
- ties og grace notes,
- rests,
- tempo-/taktartsændringer,
- instrumenttransposition,
- eventuelle pedal-/dynamikmarkeringer, hvor kilden faktisk indeholder dem.

Parseren skal håndtere eller eksplicit afvise notationselementer, den ikke understøtter. Den må aldrig stiltiende forsimple en node, så Muse sammenligner mod et forkert nodegrundlag.

## 8. Versionsstyring og samarbejde

### 8.1 Uforanderlige versioner

En tildelt opgave skal pege på en bestemt PieceVersion, som ikke ændres bag om opgaven. En redigering opretter en ny version eller et eksplicit revisionsobjekt, og lærerens godkendelse afgør, hvilken version der bliver tildelt.

Minimumskrav:
- immutable version-id,
- parent version/revision,
- forfatter og rolle,
- tidspunkt,
- ændringsresume/diff,
- originalfil og checksum,
- rights/provenance,
- status (kladde, til review, godkendt, publiceret/assigned),
- audit trail.

### 8.2 Lærer/elev-redigering

Første samarbejdsmodel er sekventiel med optimistic concurrency/version check. Hvis en bruger forsøger at gemme mod en revision, der er ændret siden indlæsningen, må PIL ikke overskrive den nyere revision lydløst. Brugeren skal kunne sammenligne og genindlæse eller oprette et nyt forslag.

Real-time co-editing (CRDT/OT, presence, cursor sharing) er ikke et krav for første version. Det kan tilføjes senere efter en særskilt produktbeslutning.

### 8.3 Elevens godkendelse af lærerforslag

Et lærerforslag til elevlaget skal mindst indeholde:
- målrettet elevlags-id og præcis target revision,
- de musikalske event-id'er/ankre, som forslaget vedrører,
- foreslåede før-/efterværdier eller en validerbar ændringsoperation,
- lærer-id, oprettelsestidspunkt og eventuel begrundelse,
- status: pending, accepted, rejected, superseded eller expired.

Elevens beslutning skal være eksplicit og auditérbar. Accept opretter en ny elevlagsrevision; den ændrer aldrig den historiske revision in-place. Afvisning ændrer ikke elevens aktive score. Begge beslutninger gemmes med elev-id og tidspunkt.

Et forslag må kun accepteres mod den revision, det blev lavet til. Hvis elevens målrettede rettelse er ændret siden, kræves en ny vurdering, så et gammelt forslag ikke utilsigtet overskriver nyere elevarbejde.

### 8.4 Adskillelse mellem annotation og musikalsk ændring

- **Annotation:** kommentar, fingersætning, farve, øveinstruktion eller markering. Den tilhører lærerlaget eller elevlaget, men ændrer ikke i sig selv de forventede score-events.
- **Musikalsk ændring:** pitch, rytme, varighed, takt, stemme eller anden notationel ændring. Den gemmes som en versionsstyret operation i det relevante lag.
- Lærerens annotationslag er vejledning og indgår ikke automatisk i elevens effektive score.
- Elevens aktive musikalske ændringer indgår i elevens effektive score. Accepterede lærerforslag bliver elevændringer med sporbar provenance.

## 9. Muse-integration og præcis feedback

PILs mål er ikke blot at generere MIDI. PIL skal vise:
1. hvad eleven skulle spille,
2. hvad eleven faktisk spillede,
3. hvor og hvordan de to adskiller sig,
4. hvilken øvelse der kan træne den konkrete udfordring.

Det kræver, at Muse får både lyd/performance og den præcise score-version.

### 9.1 Forventede events og performance events

- **Expected score events:** afledes fra det uforanderlige nodegrundlag plus elevens aktuelt gældende elevlagsrevision – præcis de revisioner, analysen blev oprettet på. Lærerens annotationslag og afventende lærerforslag indgår ikke.
- **Performance events:** estimeres fra elevens lyd via Transkun V2 og efterfølgende behandling.
- **Alignment:** matcher performance events til score events under hensyn til tempo, rubato, pauser, gentagelser, udeladelser og ekstra toner.
- **Comparison:** klassificerer sandsynlige pitch-, onset-, varigheds- og rytmeafvigelser.
- **Confidence/abstention:** hvis transskription eller alignment er usikker, skal PIL afstå fra en kategorisk fejlmarkering og eventuelt bede om en ny optagelse.

PM2S er performance-MIDI-til-score/kvantisering; den er ikke i sig selv PILs score-vs-performance-comparator. PIL skal have et særskilt alignment- og comparison-lag.

### 9.2 Noteidentitet og visuel markering

En analyseobservation skal referere til stabile musikalske koordinater eller event-id'er, aldrig SVG-element-id'er eller pixels. UI-laget oversætter disse koordinater til de aktuelle OSMD-grafikelementer efter rendering.

Eksempel:
- forventet: E4 på beat 2 i takt 3,
- spillet: D4 med høj transskriptionssikkerhed,
- observation: sandsynlig forkert tone,
- UI: fremhæv den konkrete E4 i nodebilledet og vis den estimerede D4,
- feedback: øv den afgrænsede passage langsomt tre gange.

Pedalfeedback må kun gives, hvis optagelsen og analysemodellen faktisk kan dokumentere pedalbrug. Et MusicXML-pedaltegn viser den foreskrevne pedal, ikke hvad eleven fysisk gjorde.

## 10. Online nodebibliotek og rettigheder

Nodevisning og nodekatalog er to separate integrationsproblemer.

OSMD løser ikke:
- søgning i MuseScore.com eller andre kataloger,
- autentificering mod en nodeleverandør,
- bruger-/abonnementsstyring,
- køb/download,
- ret til at lagre en node i PIL,
- ret til at ændre, analysere eller dele en node med elever.

PIL skal have en kilde-/providerstrategi, der dokumenterer:
- om leverandøren har et officielt API eller en godkendt eksportfunktion,
- om brugerens abonnement giver download af MusicXML/MXL eller kun PDF,
- om download må ske på vegne af en lærer/elev,
- om PIL må lagre filen og oprette bearbejdede versioner,
- om eleven må få adgang via PIL,
- om PIL må analysere optagelser mod værket,
- licensens varighed, geografiske begrænsninger og ophør,
- attribution og eventuelle begrænsninger på kommerciel anvendelse.

Hvis en kilde kun tilbyder PDF, er det en særskilt OMR-importproces. OMR-resultatet skal valideres af læreren før brug som analysegrundlag.

PIL må ikke bruge uofficiel scraping eller omgå login-/downloadbegrænsninger.

## 11. Sikkerhed, privatliv og drift

- MusicXML/MXL er brugerleveret input og skal behandles som ikke-betroet indhold.
- Bevar de nuværende størrelses-, ZIP-path-, decompression- og XML-parsergrænser; test dem med adversarial input.
- Filopbevaring skal være privat og autorisationskontrolleret.
- API'et skal kontrollere relation, rolle og adgang for hvert værk, hver version og hver fil.
- Rettigheder skal kontrolleres før import, eksport, deling og AI-analyse.
- Auditér upload, download, redigering, godkendelse, tildeling og deling.
- Elevoptagelser og nodefiler skal have klare retention-/slettepolitikker.
- Hvis eksterne node- eller editorleverandører behandler persondata, skal dataflow, databehandlerforhold, lokation og underdatabehandlere vurderes.
- Browserbaseret rendering betyder ikke automatisk, at al behandling er lokal: PIL henter fortsat filer fra sit API. MusicXML.tools' egen lokale behandling gælder deres eget site og må ikke forveksles med PILs dataflow.

## 12. Licens- og afhængighedsvurdering

OSMD-projektet og npm-pakken angiver BSD-3-Clause. Det er en permissiv licens, som normalt kan bruges som dependency i PIL, når licens- og copyrightmeddelelser bevares og licensvilkårene overholdes.

PIL-webappen angiver AGPL-3.0. Den aktuelle OSMD-afhængighed er ikke i sig selv grund til at ændre PILs licens. Der skal dog laves en samlet dependency/license inventory, og eventuelle andre editorbiblioteker, skrifttyper, lydsamples, plugins og modelvægte skal vurderes separat.

Før produktionsvalg:
- pin OSMD-version og test opgraderinger,
- registrér licens og copyright i software bill of materials,
- gennemgå OSMD 3.0 breaking changes,
- undgå at afhænge af sponsor-/early-access-funktioner uden skriftlig afklaring,
- gennemgå licens for en eventuel editor separat fra OSMD.

## 13. Teknisk proof-of-concept – før editorvalg

Der skal laves en lille, isoleret POC – ikke produktionsimplementering – med følgende testmateriale:
1. enkel klaversats med to hænder og akkorder,
2. flere systemer og sideskift,
3. pickup/anacrusis og taktartsændring,
4. bindebuer, punkteringer, pauser og trioler,
5. dynamik, pedal, fingersætning og artikulation,
6. flere stemmer/staffs,
7. en stor nodefil og en fejlformet/for stor fil.

### 13.1 POC-tests

| Test | Forventet resultat |
|---|---|
| Import MusicXML | Korrekt indlæsning eller præcis fejl – ingen tavs korruption |
| Import MXL | Korrekt rootfile og samme musikalske resultat som ukomprimeret XML |
| OSMD rendering | Noder kan læses på desktop og tablet |
| Resize/zoom | Layout genberegnes, markeringer bevares/genopbygges |
| Cursor | Kan følge takt/note-position uden pixelbaserede ankre |
| Note highlighting | En specifik note/akkord kan markeres efter genrendering |
| Export round-trip | Musikalsk indhold bevares gennem import → redigering → export → import |
| Versioning | En redigering ændrer ikke en allerede tildelt version |
| Authorization | Elev kan kun se/redigere efter eksplicit tilladelse |
| Unsupported notation | Brugeren får advarsel/afvisning frem for forkert nodevisning |
| Performance | Store nodefiler indlæses uden uacceptabel blokering |
| Accessibility | Tastatur, kontrast, zoom og skærmlæserforhold undersøges |

### 13.2 POC's beslutningskriterier

POC skal dokumentere:
- hvilke funktioner OSMD løser direkte,
- hvilke der kræver PIL-kode,
- om OSMDs interne model er stabil nok til note-level mapping,
- om en supplerende editor kan serialisere MusicXML uden tab,
- hvor meget notation der understøttes,
- browser- og tabletkompatibilitet,
- licens og vedligeholdelsesrisiko,
- realistisk implementeringsomfang.

## 14. Foreslåede dokumentations-/udviklingsfaser

Dette afsnit er en anbefalet rækkefølge – ikke en godkendelse af at starte udvikling.

**Fase 0 – dokumentation og beslutninger**
- Tre-lagsmodellen og elevens godkendelsesflow er besluttet og dokumenteret.
- Afklar resterende editor- og samarbejdsvalg.
- Afklar nodekilder og rettigheder.
- Fastlæg MusicXML-event-kontrakten.
- Sammenlign editoralternativer.
- Godkend POC-testkriterier.

**Fase 1 – visningsfundament**
- Gør eksisterende OSMD-viewer robust.
- Test MusicXML/MXL-varianter og notation.
- Implementér note-/event-identifikation og stabil visuel markering.
- Færdiggør lærerens importflow.

**Fase 2 – versionering og redigering**
- Uforanderlige scoreversioner.
- Redigeringssessioner og audit.
- Valgt editor/operationer.
- Export og round-trip-tests.

**Fase 3 – lærer/elev-samarbejde**
- Tilladelser og review-flow.
- Konflikthåndtering.
- Eventuelt real-time collaboration efter særskilt beslutning.

**Fase 4 – Muse**
- Normaliseret score-event-model for grundlag og elevlag.
- Performance-event-model.
- Alignment og sammenligning mod elevens effektive score (grundlag + gældende elevlagsrevision).
- Evidensbundet note-level feedback.

## 15. Åbne spørgsmål og beslutningslog

| ID | Spørgsmål | Hvorfor det betyder noget | Status |
|---|---|---|---|
| D1 | Må eleven ændre den fælles node, eller kun lave forslag/kopi? | Versionering, rettigheder og lærerens kontrol | Besluttet: separat, autoritativt elevlag |
| D2 | Er real-time co-editing et krav fra første version? | Valg af samarbejdsarkitektur | Åben |
| D3 | Hvilke musikalske ændringer skal editoren understøtte i første version? | Afgrænser editor og datamodel | Åben |
| D4 | Hvilke nodekilder skal PIL understøtte, og med hvilke rettigheder? | Katalogintegration og compliance | Åben |
| D5 | Er OSMD tilstrækkelig som renderer for PILs konkrete repertoire? | Skal bevises med repræsentative noder | POC kræves |
| D6 | Hvilken editor kan ændre og eksportere MusicXML uden tab? | Kritisk teknisk komponent | Undersøges |
| D7 | Skal annotationslag kunne deles separat fra nodeindhold? | Samarbejde og revisionshistorik | Besluttet: separate lag; annotationer ændrer ikke score-events |
| D8 | Hvilke formater ud over MusicXML/MXL skal understøttes? | Importstrategi og OMR-behov | Åben |

## 16. Kilder

Officielle/primære kilder kontrolleret 15. december 2026:

- OSMD hjemmeside og funktionsoversigt: https://opensheetmusicdisplay.org/
- OSMD getting started: https://opensheetmusicdisplay.org/docs/
- OSMD API reference: https://opensheetmusicdisplay.github.io/classdoc/
- OSMD GitHub og licens: https://github.com/opensheetmusicdisplay/opensheetmusicdisplay
- OSMD 3.0 upgrade notes: https://github.com/opensheetmusicdisplay/opensheetmusicdisplay/wiki/Upgrading
- MusicXML.tools om tjenesten og lokal browserbehandling: https://musicxml.tools/about/
- MusicXML 4.0 compressed MXL-format: https://www.w3.org/2021/06/musicxml40/tutorial/compressed-mxl-files/
- MusicXML 4.0 version history: https://www.w3.org/2021/06/musicxml40/version-history/40/

PIL-filer gennemgået:
- apps/web/package.json
- apps/web/app/score-viewer.tsx
- apps/api/src/routes/piece-routes.ts
- apps/api/src/musicxml.ts
- apps/api/src/mxl-import.ts
- packages/database/prisma/schema.prisma
- docs/architecture/muse-integration.md
- docs/SYSTEMARKITEKTUR.md

---

**Beslutningsforslag:** Behold OSMD som den foreløbige browser-renderer. Godkend ikke en nodeeditor, real-time collaboration eller en bestemt ekstern nodekilde, før POC, rettighedsundersøgelse og de åbne produktbeslutninger er afsluttet.


## 9.1 Fælles indholdskontrakt for scorelag (v1)

Datakontrakten implementeres i `packages/database/src/score-layer-contract.ts` og eksporteres fra `@pil/database`. Den validerer JSON-indholdet, som gemmes i de eksisterende `ScoreLayerRevision.content` og `ScoreLayerProposal.changes`. Den ændrer ikke Prisma-modeller eller databaseformatet.

### Revisionens indhold

Alle revisioner bruger:

- `schema: "pil.score-layer-content"`
- `version: 1`
- `entries: []`

Hver entry har et stabilt, revisionsuafhængigt `id` og er enten:

- `annotation`: `kind` er `comment`, `fingering`, `highlight` eller `instruction`; indholdet er tekst og et musikalsk anker.
- `correction`: en eksplicit musikalsk operation med stabilt id og mål.

Lærerens og elevens indhold bruger samme strukturelle kontrakt, men deres betydning følger lagets rolle. Lærerens annotationer og egne rettelser gemmes kun i TEACHER-laget. Elevens gældende rettelser gemmes kun i STUDENT-laget. En lærerforslags-payload må aldrig skrives direkte ind i elevlaget.

### Musikalske ankre

Ankre er knyttet til en bestemt `pieceVersionId` og identificerer musikalsk placering – aldrig SVG, DOM eller skærmpixels:

- `measure`: part + measure.
- `position`: part + measure + staff + voice + rationel onset-position i takten.
- `event`: samme kontekst samt et stabilt `eventId` fra den normaliserede score-event-model.

Rationelle værdier gemmes som reducerede heltal `{ numerator, denominator }`; onset må være nul, varighed skal være positiv. MusicXML-parserens normaliserede note- og pauseevents gemmes i `MusicStructure.events`. Event-id'er er deterministiske inden for den præcise immutable `PieceVersion` og må aldrig genbruges på tværs af nodeversioner. API'et slår hvert event-anker op og kontrollerer både event-id og part-, takt-, staff- og voice-kontekst. Ældre MusicStructure-rækker får en tom eventliste ved migration; eventbaserede rettelser afvises derfor sikkert, indtil nodegrundlaget er genimporteret til en ny nodeversion. Position-ankre må ikke foregive at identificere én bestemt node, når flere events kan ligge samme sted.

### Understøttede korrektionsoperationer

- `set_pitch`: ændrer tonehøjde på et eksisterende event-id.
- `set_duration`: ændrer varighed på et eksisterende event-id.
- `remove_event`: fjerner et eksisterende event-id.
- `insert_note`: indsætter en node ved et position-anker med pitch og rationel varighed.

Pitch repræsenteres diatonisk (`step`, `alter`, `octave`), ikke som en visuel nodeposition. Ukendte operationer og ugyldige ankre afvises; de må ikke ignoreres eller fortolkes som fritekst.

### Lærerforslag til elevrettelser

Forslag bruger `schema: "pil.score-layer-proposal"`, `version: 1`, `targetEntryId` og en ikke-tom liste af strukturerede `changes`. Databasens `targetRevisionId` binder forslaget til en bestemt elevlagsrevision. `targetEntryId` binder det yderligere til den konkrete elevrettelse i revisionen.

Ved accept skal API'et kontrollere, at:
1. mållaget er STUDENT,
2. mållaget tilhører samme assignment,
3. den aktuelle elevrevision stadig er den revision, forslaget blev oprettet imod,
4. `targetEntryId` findes og er en correction-entry i den bundne revision,
5. alle ændringsankre refererer til lagets `basePieceVersionId`.

Accept opretter en ny elevrevision og registrerer proposal-id som provenance; den eksisterende revision overskrives aldrig. Afvisning ændrer ikke elevrevisionen. Hvis revisionen har flyttet sig, afvises accept som konflikt/forældet forslag; der må ikke foretages automatisk rebase.

### Valideringsgrænser

Den fælles TypeScript-kontrakt validerer form, typer, størrelser, unikke entry-id'er, rationelle værdier og operationernes ankerkrav. API-laget kontrollerer derudover event-id'er mod `MusicStructure.events` for både lagrevisioner, lærerforslag og lærerforslag ved accept. Det kontrollerer samtidig assignment, rolle, baseversion og aktuel revision.

V1 er bevidst et begrænset operationelt sæt – ikke et komplet MusicXML-editorformat. Udvidelser skal versionsstyres og må ikke ændre betydningen af eksisterende v1-payloads.
