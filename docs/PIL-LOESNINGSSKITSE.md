# Pil (Piano Learning) – Fuld løsningsskitse

**Dokumenttype:** Produkt- og løsningsarkitektur  
**Status:** Arbejdsgrundlag – ikke en endelig kravspecifikation

Dette dokument samler produktets centrale arbejdsgang, nodeimport, datamodel, lydanalyse, tekniske arkitektur og MVP-afgrænsning. Det skal bruges som grundlag for en særskilt MVP-brief og den videre tekniske planlægning.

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

**A. MusicXML/MXL direkte import (primær, garanteret)**

Den mest pålidelige vej. Ingen OMR-usikkerhed. Bruges når læreren allerede har strukturerede nodedata.

**B. Musicalion API-integration (sekundær, lærerdrevet)**

Musicalion tilbyder en API, der giver softwareadgang til deres database forudsat at slutbrugeren har et Musicalion-medlemskab. Integrationen er tænkt sådan:

- Læreren åbner en Musicalion-søgning inde i Pil.
- Læreren logger ind med sin eksisterende Musicalion-konto.
- Læreren finder et stykke og importerer det til Pil.
- Eleven skal have sit eget Musicalion-abonnement for at åbne stykket.

Dette er tænkt som en integration via Musicalions egne adgangs- og licensvilkår – ikke som en omgåelse af licensen. Det kræver skriftlig afklaring med Musicalion om brug i en tredjepartsplatform, herunder elevadgang, visning, lagring og undervisningsmarkeringer.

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

**Vigtigt princip:** Feedback præsenteres som **hjælp, ikke dom**. Brug formuleringer som "Det ser ud til, at …" frem for "Du spiller forkert". Læreren skal kunne se relevante analyseresultater og styre, hvilken feedback eleven får.

### 3.3 Begrænsninger at være opmærksom på

Transkun og lignende modeller kan være følsomme over for klavertype, optager, rumakustik, mikrofonafstand og optageforhold. Derfor bør de første tests fokusere på korte, rene passager (fx 8–16 takter). Pil skal kunne undlade at give feedback, når optagelsen eller analysen er for usikker.

MIDI-input kan tilbydes som supplement for elever med digitale klaverer, men platformen må ikke være afhængig af det.

---

## 4. Platformarkitektur og teknologivalg

### 4.1 Overordnet struktur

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

## 5. MVP-afgrænsning (arbejdsforslag)

| Funktion | MVP | Kommentar |
|---|---|---|
| Lærer- og elevkonti | Ja | Enkel invitation via link |
| MusicXML/MXL direkte import | Ja | Primær struktureret importvej |
| Musicalion API-søgning | Kun hvis aftale på plads | Lærer logger ind med egen konto; vilkår skal afklares |
| PDF-upload med OMR | Teknisk beta | Med kvalitetskontrol og fallback til PDF-visning |
| Markering af takter/passager | Ja | Knyttes til musikalske koordinater ved MusicXML; visuelt overlay ved PDF |
| Fingersætning og kommentarer | Ja | Undervisningslag |
| Tempo og øvemål | Ja | Vises i øveplan |
| Elevens trinvise øveplan | Ja | Integreret med nodevisningen |
| Elevens tilbagemelding | Ja | Enkel "øvet"-status og kort refleksion |
| Lærerens overblik | Ja | "Før næste lektion"-visning |
| Lydanalyse niveau 1–2 | Teknisk pilot/beta | Afhænger af validering på rigtige elevoptagelser |
| AI-forklaringer | Begrænset | Enkle forklaringer/opslag først |
| Avanceret nodeeditor | Nej | Senere |
| Stort fælles musikbibliotek | Nej | Kræver særskilt rettighedsgrundlag |
| Musikskoleadministration | Nej | Senere |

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
> - [ ] 9. Spil hele stykket, 80 BPM>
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
| **Forælder** | Eventuel begrænset visning (fx "lektie åbnet" / "øvet"). Adgang til lydoptagelser bør ikke gives som standard. |

**Foreslåede ejerskabsprincipper – skal besluttes og juridisk gennemgås:**

- Elevens personlige øvehistorik kan følge elevens konto.
- Mulighed for at tage noter og historik med ved lærerskift.
- Tidligere lærers adgang bør ophøre, når undervisningsrelationen afsluttes, medmindre andet lovligt er aftalt.
- Lærerens undervisningsmateriale forbliver lærerens.
- Original MusicXML/PDF bevares uændret.
- Brugsrettigheder til uploadet materiale, lydoptagelser og analyser skal beskrives tydeligt.

---

## 8. Næste skridt – konkret rækkefølge

1. **Juridisk afklaring med Musicalion** – få skriftlig accept på API-brug i en tredjepartsplatform, hvis integrationen ønskes.
2. **Teknisk test af Transkun V2** på 5–10 realistiske elevoptagelser fra almindelige akustiske klaverer. Vurder, om toneanalyse er pålidelig nok til en beta.
3. **OMR-test** på 20–30 stykker fra målgruppen (både rene PDF'er og scanninger). Sammenlign flere motorer, og beslut, om PDF-import er moden nok til MVP.
4. **Byg prototype af lærerens lektieoprettelse.** Test, om læreren kan give en lektie på under 3 minutter.
5. **Byg prototype af elevens øveplan.** Test, om et barn kan forstå, hvad der skal øves, uden at spørge en voksen.

**Den vigtigste designregel for hele løsningen:**

> **Pil skal gøre det nemmere at give en god lektie, end det er at skrive den i en besked.**

Hvis en funktion ikke styrker denne arbejdsgang, bør den ikke være med i første version. AI og lydanalyse skal understøtte cyklussen – ikke konkurrere med den om at være produktets hovedformål.

---

## 9. Beslutninger, der stadig er åbne

- Endelig OMR-motor og licensstrategi.
- Om Musicalion-integrationen kan og skal indgå.
- Browser-, server- eller lokal behandling af lydoptagelser.
- Præcise krav til elevdata, lydopbevaring, historik og adgang ved lærerskift.
- Den interne musikalske datamodel ud over MusicXML.
- Kvalitetstærskler og fallback-regler for OMR og lydanalyse.
- Endelig MVP-afgrænsning efter teknisk proof of concept og pilotfeedback.
