# Pil (Piano Learning) – Fuld løsningsskitse

**Dokumenttype:** Produkt- og løsningsarkitektur  
**Status:** Arbejdsgrundlag – ikke en endelig kravspecifikation  
**Revision:** Konceptudvikling – fokus på udviklingen af den samlede platform

Dette dokument samler produktets centrale arbejdsgang, nodeimport, datamodel, lydanalyse, tekniske arkitektur og platformens moduler. Det skal bruges som grundlag for udviklingen af den samlede platform og den videre tekniske planlægning.

**Projektet er ikke-kommercielt på nuværende tidspunkt.** Der arbejdes ikke med forretningsmodeller eller prismodeller i denne fase.

---

## 1. Produktets kerne og arbejdsgang

**Pil løser ét konkret problem:** Eleven ved ikke præcis, hvordan lektien skal øves hjemme, og læreren mangler overblik over, hvad der sker mellem lektionerne.

**Den centrale cyklus:**

1. Læreren vælger noder (MusicXML, PDF med OMR eller Musicalion-import).
2. Læreren markerer takter/passager, angiver hånd, tempo og øvemål.
3. Eleven åbner lektien og følger en trinvis øveplan.
4. Eleven spiller – og Pil kan lytte og give feedback på toner, tempo og betoning.
5. Eleven registrerer resultatet.
6. Læreren ser elevens aktivitet før næste lektion.

**Pædagogisk vendepunkt:** Undervisningens fokus vendes, så progressionen bygges på den støtte, eleverne har i deres øvesituationer derhjemme. Pil er dermed ikke et supplement til undervisningen – det er bindeleddet, der gør hjemmeøvningen til en undervist og opfulgt del af forløbet.

---

## 2. Nodeimport og datamodel

### 2.1 Tre-lags datamodel

| Lag | Indhold | Ændres aldrig? |
|---|---|---|
| **Lag 1 – Original** | Den oprindelige MusicXML eller PDF | Ja – uforanderlig "source of truth" |
| **Lag 2 – Musikalsk struktur** | Normaliseret intern model (toner, takter, stemmer, hænder) | Bygges fra Lag 1; ændres kun ved bevidst musikalsk redigering |
| **Lag 3 – Undervisningslag** | Lærerens markeringer, fingersætning, kommentarer, øveplaner, elevens individuelle noter | Nej – versionsstyret og personligt |

Lag 3 refererer til Lag 2 via **musikalske koordinater** (takt, slag, stemme) – ikke visuelle koordinater – så markeringer overlever, at nodeskriften ændres.

### 2.2 Importveje

**A. Musicalion – primær indholdsbasis (tilknyttet)**

Musicalion er platformens primære nodekilde med ca. 76.000 stykker, hvoraf flertallet findes som MusicXML. Integrationen er allerede tilknyttet og fungerer sådan:

- Læreren åbner en Musicalion-søgning inde i Pil.
- Læreren logger ind med sin eksisterende Musicalion-konto.
- Læreren finder et stykke og importerer det til Pil som strukturerede nodedata (MusicXML).
- Eleven skal have sit eget Musicalion-medlemskab for at åbne stykket.

Dette er en integration via Musicalions egne adgangs- og licensvilkår – ikke en omgåelse af licensen. Vilkårene for brug i tredjepartsplatform (elevadgang, visning, lagring og undervisningsmarkeringer) dokumenteres skriftligt som led i platformudviklingen.

**B. MusicXML/MXL direkte import (lærerens egne filer)**

Til lærerens eget materiale og kilder uden for Musicalion. Ingen OMR-usikkerhed, og pipeline efter Lag 1 er identisk med Musicalion-importen.

**C. PDF med OMR-konvertering (fallback, kræver kontrol)**

OMR er musikalsk genkendelse, ikke simpel filkonvertering. Kvaliteten er variabel:

- Audiveris (AGPL-3.0) er et modent open source-værktøj med indbygget editor. En uafhængig evaluering omtalt i researchmaterialet viser høje fejlrater på scannede noder (CER 86,8 % på Mozarteum-datasættet).
- **Vigtig arkitekturregel:** Hvis OMR-konverteringen ikke opnår en aftalt kvalitetstærskel, skal Pil falde tilbage til PDF-visning med visuelle markeringer. Læreren skal bekræfte resultatet, før det bruges som struktureret nodeforlæg.

**Anbefalet OMR-prioritering:** Et Apache-2.0-licenseret værktøj (f.eks. score-reader) undersøges først på grund af den forventede kommercielle licensklarhed. Audiveris og homr er AGPL-3.0 og kræver juridisk afklaring, før de eventuelt indgår i en lukket platform. Licenser for kode, modeller, vægte og datasæt skal kontrolleres hver for sig.

---

## 3. Lydanalyse – den digitale øvepartner

Lydanalyse er ikke tænkt som en fjern luksusfunktion. Den skal hjælpe elever, der øver alene uden kvalificeret voksenstøtte. Funktionen skal dog udvikles og valideres gradvist.

### 3.1 Teknisk pipeline

```
Mikrofonoptagelse (10–30 sek.)
        ↓
Transskription (fx Transkun V2 – skal valideres)
        ↓
Tone-events: pitch, onset, offset og eventuelt velocity
        ↓
Sammenligning med Lag 2 (forventede toner og rytme)
        ↓
Regelbaseret vurdering
        ↓
Pædagogisk feedback til eleven
```

**Transskriptionsmotoren:** Transkun er et open source piano-transskriptionssystem (MIT-licens ifølge projektets repository), der konverterer lyd til MIDI-lignende hændelser med pitch, onset, offset og velocity. Det er en kandidat til teknisk afprøvning – ikke et på forhånd godkendt produktionsvalg. Afhængigheder, checkpoints, datasæt og modellicenser skal kontrolleres særskilt.

### 3.2 Tre feedback-niveauer

**Niveau 1 – Tonekorrekthed (MVP-/beta-kandidat)**

Undersøg, om spillede toner kan sammenlignes pålideligt med noderne. Resultater kan vises som vejledende markeringer på nodebilledet. Det kræver ikke, at en generativ AI vurderer elevens spil; den musikalske sammenligning skal ske i en kontrollerbar analysekomponent.

**Niveau 2 – Tempo og timing (beta-kandidat)**

Sammenlign faktiske anslag med forventede musikalske positioner. Gennemsnitligt tempo og variation kan være nyttige signaler, men er ikke alene tilstrækkelige til at afgøre, om rytmen er korrekt.

**Niveau 3 – Betoning og dynamik (senere)**

Undersøg relative forskelle i anslagsstyrke og dynamik. Velocity-estimater fra lydtransskription er ikke det samme som en direkte måling af fysisk tangentanslagsstyrke, og mikrofon, rum og klaver påvirker resultatet.

**Vigtigt princip:** Feedback præsenteres som **hjælp, ikke dom**. Brug formuleringer som "Det ser ud til, at …" frem for "Du spiller forkert". Elevens egne optagelser og analyseresultater kan altid ses af eleven selv. Læreren skal kunne se relevante analyseresultater og styre, hvilken feedback eleven får.

### 3.3 Begrænsninger at være opmærksom på

Transkun og lignende modeller kan være følsomme over for klavertype, optager, rumakustik, mikrofonafstand og optageforhold. Derfor bør de første tests fokusere på korte, rene passager (fx 8–16 takter). Pil skal kunne undlade at give feedback, når optagelsen eller analysen er for usikker.

MIDI-input kan tilbydes som supplement for elever med digitale klaverer, men platformen må ikke være afhængig af det.

---

## 4. Platformarkitektur og teknologivalg

### 4.1 Overordnet struktur

Pil er en online-platform. Alle funktioner udvikles til brug med aktiv internetadgang; offline-understøttelse er ikke et mål.

```
┌─────────────────────────────────────────────────────┐
│                   Pil Web Platform                   │
│             Lærer- og elevportal                     │
├─────────────────────────────────────────────────────┤
│ Nodevisning: OpenSheetMusicDisplay (MusicXML)       │
│ eller PDF-visning med visuelt overlay                │
├─────────────────────────────────────────────────────┤
│ Backend API                                          │
│ ├── Import Service (MusicXML/MXL/PDF)                │
│ ├── OMR-motor (udskiftelig)                           │
│ ├── Lydanalyse (fx Transkun – Python, evalueres)      │
│ ├── Musikalsk sammenligning og feedback               │
│ └── Bruger- og rettighedsstyring                      │
├─────────────────────────────────────────────────────┤
│ Database: fx PostgreSQL                              │
│ Filer: fx objektlager                                 │
└─────────────────────────────────────────────────────┘
```

### 4.2 Nøglekomponenter

**Nodevisning:** OpenSheetMusicDisplay (OSMD) er et open source JavaScript-bibliotek, der renderer MusicXML i browseren og er baseret på VexFlow. Det er en kandidat til nodevisningen og kan undersøges sammen med behovet for markeringer oven på noderne.

**Musikalsk datamodel:** MusicXML 4.0 er den anbefalede udvekslingsstandard. Pil kan have behov for en normaliseret intern model til musikalske koordinater, øvelser og analyse, mens originalfilen bevares.

**Lydanalyse:** Transkun kan afprøves som separat Python-tjeneste. Behandlingstid, driftsomkostninger, databeskyttelse og præcision på almindelige akustiske klaverer skal måles, før arkitekturen fastlægges.

**AI-fortolkning:** I første version bør selve vurderingen være regelbaseret og sporbar. En sprogmodel kan eventuelt hjælpe med at formulere resultater pædagogisk, men må ikke opfinde sikkerhed eller erstatte den musikalske analyse.

---

## 5. Platformens moduler og udviklingsrækkefølge

Fokus er udviklingen af **den samlede platform**. Tabellen beskriver platformens moduler og den rækkefølge, hvorind de bliver funktionelle – ikke en nedskæring af ambitionen.

| # | Modul | Indhold | Bemærkning |
|---|---|---|---|
| 1 | Identitet og konti | Uni-Login (OIO OIDC) for elever og lærere; forældreprofil for børn under 15; invitation af lærere via link | Databehandleraftale med hver skole/kommune |
| 2 | Nodebibliotek | Musicalion-søgning og import (primær indholdsbasis, ca. 76.000 stykker); MusicXML/MXL direkte import; PDF med OMR som teknisk beta med kvalitetskontrol og fallback | Musicalion-vilkår dokumenteres skriftligt |
| 3 | Musikalsk struktur (Lag 2) | Normaliseret intern model, musikalske koordinater (takt, slag, stemme) | Fundamentet for markeringer og lydanalyse |
| 4 | Undervisningslag (Lag 3) | Markering af takter/passager, fingersætning, kommentarer, tempo, øvemål, øveplaner | Versionsstyret og personligt |
| 5 | Elevens øveplan | Nodebillede + sidepanel, trinvise trin, "hjælp", afkrydsning, elevens tilbagemelding | Integreret med nodevisningen |
| 6 | Lydanalyse | Pipeline med tre niveauer (tonekorrekthed, tempo/timing, betoning) – valideres løbende på rigtige elevoptagelser | "Hjælp, ikke dom" |
| 7 | Lærerens overblik | "Før næste lektion"-visning med elevens aktivitet og delte analyseresultater | |
| 8 | Roller og forældrevisning | Lærer/elev/forælder; børn under 15 forvaltes via forældreprofil; øveoptagelser kan ses af barnet selv | Forældre ser status, ikke lydoptagelser som standard |
| 9 | Data og aftaler | Logning, opbevaring, databehandleraftaler (Uni-Login, optagelser), brugsrettigheder | Juridisk gennemgang forud for pilot |

**Rækkefølge:** Modul 1–2 først (identitet og nodebibliotek), da resten af platformen bygger på dem. Modul 3–5 danner den centrale lærer–elev-cyklus. Modul 6–7 tilføjes, som analysen valideres. Modul 8–9 løbende, men færdiggjort før pilot med rigtige elever.

---

## 6. Elevens øveplan – den centrale oplevelse

Øveplanen er **et lag oven på noderne**, ikke en separat skærm.

**Standardvisning:** Nodebilledet med lærerens markeringer og et sidepanel med øveplanen.

**Øveplanens struktur (eksempel):**

> **Lektie: Minuet i G – takt 1–16**
>
> - [ ] 1. Lyt til stykket
> - [ ] 2. Øv højre hånd, takt 1–8, 60 BPM (hjælp)
> - [ ] 3. Øv venstre hånd, takt 1–8, 60 BPM
> - [ ] 4. Sæt hænderne sammen, takt 1–8, 60 BPM
> - [ ] 5. Øv takt 9–16, højre hånd
> - [ ] 6. Øv takt 9–16, venstre hånd
> - [ ] 7. Sæt hænderne sammen, takt 9–16
> - [ ] 8. Spil hele stykket, 60 BPM
> - [ ] 9. Spil hele stykket, 80 BPM
>
> **Spil for Pil** (valgfrit): Eleven optager en kort passage. Pil analyserer kun de forhold, som den aktuelle beta kan vurdere med tilstrækkelig sikkerhed.

Hvert trin kan have:

- Kort instruktion fra læreren.
- Henvisning til markerede takter i noderne.
- Tempoangivelse.
- "Hjælp"-knap med en enkel forklaring.
- Afkrydsningsboks.

**Designregel:** Øveplanen skal være enkel nok til, at et barn kan følge den uden voksenhjælp.

---

## 7. Roller og ejerskab

| Rolle | Adgang |
|---|---|
| **Lærer** | Egne elever, egne materialer, egne lektier. Kan se elevens øveaktivitet og de analyseresultater, der deles med læreren. |
| **Elev** | Egne lektier, egne noter og egen øvehistorik. Mulighed for eksport af personlige data skal afklares og specificeres. |
| **Forælder** | Forvalter elevkontoen, når eleven er under 15. Ser status ("lektie åbnet" / "øvet"). Adgang til lydoptagelser gives ikke som standard – optagelserne kan ses af barnet selv. |

### 7.1 Login og identitet

**Uni-Login (grundlag for elever og lærere i skoleregi):**

- Pil tilsluttes **Unilogin Broker** via OIO OIDC (alternativt OIOSAML 3.0.3), jf. STILs servicebeskrivelse.
- Tilslutning kræver registrering i Udbyderregisteret, oprettelse af tjenesten på tilslutning.stil.dk og en administrator med MitID Erhverv.
- Identifikation sker via UNI-ID.
- Skolerne er dataansvarlige, og Pil optræder som databehandler – der skal databehandleraftale med hver skole/kommune.
- Musikskoleelever har typisk Uni-Login via deres folkeskole, så login kan ske uden nye kodeord.

**Børn under 15 og forældreprofil:**

- Elev under 15 kobles til en forældreprofil, der forvalter elevkontoen.
- Øveoptagelser og øvehistorik kan ses af barnet selv.
- Forælderen ser statusniveauer ("lektie åbnet" / "øvet"); adgang til lydoptagelser gives ikke som standard.

**Fallback:** Forældre har ikke Uni-Login. Forældreprofiler og lærere uden skoletilknytning oprettes via e-mail-invitation i første omgang.

**Foreslåede ejerskabsprincipper – skal besluttes og juridisk gennemgås:**

- Elevens personlige øvehistorik kan følge elevens konto.
- Mulighed for at tage noter og historik med ved lærerskift.
- Tidligere lærers adgang bør ophøre, når undervisningsrelationen afsluttes, medmindre andet lovligt er aftalt.
- Lærerens undervisningsmateriale forbliver lærerens.
- Original MusicXML/PDF bevares uændret.
- Brugsrettigheder til uploadet materiale, lydoptagelser og analyser skal beskrives tydeligt.

---

## 8. Næste skridt – konkret rækkefølge

1. **Fastsæt platformens tekniske fundament** – arkitektur, datamodel, hosting og udviklingsmiljø.
2. **Tilslut Unilogin Broker (OIO OIDC)** i testmiljø – registrering i Udbyderregisteret og databehandleraftale med pilotskole/musikskole.
3. **Byg nodebiblioteket** – Musicalion-import som primær indholdsbasis samt MusicXML/MXL direkte import; dokumentér Musicalions vilkår skriftligt.
4. **Byg undervisningslaget og lærerens lektieoprettelse** – test, om læreren kan give en lektie på under 3 minutter.
5. **Byg elevens øveplan** – test, om et barn kan forstå, hvad der skal øves, uden at spørge en voksen.
6. **Teknisk test af Transkun V2** på 5–10 realistiske elevoptagelser fra almindelige akustiske klaverer, parallelt med platformudviklingen.
7. **OMR-test** på 20–30 stykker fra målgruppen (både rene PDF'er og scanninger) som baggrund for PDF-betaen.

**Succeskriterier for pilotforløbet (arbejdsforslag – justeres ved pilotstart):**

- Læreren kan oprette en lektie med øveplan på under 3 minutter.
- Mindst 70 % af eleverne afkrydser mindst 3 øveplan-trin pr. uge i pilotperioden.
- Læreren bruger "før næste lektion"-visningen før mindst 4 ud af 5 lektioner.
- Eleverne kan forklare, hvad de skal øve, uden voksenhjælp.
- Import af Musicalion-stykker i pilotens repertoar fungerer uden kritiske fejl.

**Den vigtigste designregel for hele løsningen:**

> **Pil skal gøre det nemmere at give en god lektie, end det er at skrive den i en besked.**

Hvis en funktion ikke styrker denne arbejdsgang, bør den ikke være med i første version. AI og lydanalyse skal understøtte cyklussen – ikke konkurrere med den om at være produktets hovedformål.

---

## 9. Beslutninger, der stadig er åbne

- Endelig OMR-motor og licensstrategi.
- Endelig aftaleform og vilkårsdokumentation for Musicalion-integrationen.
- Uni-Login-tilslutning: tidslinje hos STIL/Udbyderregisteret og databehandleraftaler med pilotkommuner.
- Behandlingssted for lyd (browser eller server) – online-first er afgjort, placeringen af analysen ikke.
- Præcise krav til elevdata, lydopbevaring, historik og adgang ved lærerskift.
- Den interne musikalske datamodel ud over MusicXML.
- Kvalitetstærskler og fallback-regler for OMR og lydanalyse.
- Modulprioritering og pilotomfang for den samlede platform efter teknisk proof of concept og pilotfeedback.
