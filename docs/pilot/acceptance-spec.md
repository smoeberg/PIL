# PIL – Fase 1: Pilot acceptance specification

**Status:** Arbejdsgrundlag for pilot  
**Dato:** 21. december 2026  
**Scope:** Golden Path + musikalske MVP-observationer + målekriterier + abstention + lærerens godkendelse

## 1. Formål

Fase 1 låser, hvad der skal være sandt, før PIL kan gå videre til empirisk validering og en pilot med rigtige elevoptagelser.

PIL skal ikke forsøge at lukke hele dækningsregisteret. Den prioriterede leverance er én komplet og målbar arbejdsgang:

> **Lærer opretter lektie → elev øver og optager → Muse analyserer → PIL gemmer strukturerede observationer → Mistral foreslår én øveanvisning → lærer vurderer/godkender → elev ser kun den godkendte/justerede feedback.**

Muse er eneste evidenskilde for musikalske observationer. Mistral må kun fortolke observationer og må ikke selv opfinde musikalske fund.

Dette er i overensstemmelse med den eksisterende Muse-kontrakt og ADR 0004.

## 2. Golden Path

### 2.1 Forudsætninger

En test/pilotcase skal have:

- én aktiv lærer-elev-relation,
- ét stykke med en gyldig PieceVersion og normaliseret MusicStructure,
- én lektie (Assignment),
- mindst én afgrænset passage med gyldigt pil.musical-anchor v1,
- ét konkret øvemål,
- én elevoptagelse (AudioAsset med STUDENT_RECORDING),
- et analysejob (AudioAnalysisJob) knyttet til optagelsen og nodegrundlaget.

Reference-lyd er **ikke** et krav for Golden Path v1. Den kan bruges som supplerende materiale, men må ikke være nødvendig for at gennemføre analyseflowet.

### 2.2 Forløb

1. **Lærer**
   - vælger/importerer nodegrundlag,
   - vælger en passage,
   - angiver øvemål og eventuelt tempo,
   - tildeler lektien.

2. **Elev**
   - åbner lektien,
   - øver passagen,
   - optager spillet,
   - uploader optagelsen,
   - kan se, at analysen er modtaget og behandles.

3. **Muse**
   - henter lyden via den eksisterende bridge,
   - transskriberer og analyserer,
   - producerer kun observationer, der opfylder evidens- og confidencekrav,
   - knytter stedbundne fund til gyldige musikalske ankre.

4. **Pil**
   - gemmer observationerne på analysejobbet,
   - bevarer motor-/pipelineversion,
   - sender kun strukturerede observationer og nødvendig kontekst til Mistral.

5. **Mistral**
   - producerer højst ét struktureret forslag til en konkret øveanvisning,
   - refererer de observationer, forslaget bygger på,
   - afstår hvis evidensen er utilstrækkelig eller modstridende.

6. **Lærer**
   - kan acceptere,
   - justere,
   - afvise,
   - eller bede om mere dokumentation via den eksisterende beslutningsmodel.

7. **Elev**
   - ser kun lærerens godkendte eller justerede resultat,
   - kan bruge feedbacken som næste øvehandling.

### 2.3 Golden Path er bestået når

En komplet case kan gennemføres fra lektie til elevsynlig feedback uden manuel databaseændring, og alle led kan spores:

Assignment → AudioAsset → AnalysisJob → Muse observations → AIInterpretation → teacher decision → Feedback

Hvis Muse ikke har tilstrækkelig evidens, er **abstention et gyldigt resultat** og ikke en fejl.

## 3. MVP-observationer

Fase 1 låser tre observationstyper:

| Kind | Hvad måles | Eksempel på payload |
|---|---|---|
| note_accuracy | Om forventede toner rammes korrekt | { "expectedNotes": 12, "matchedNotes": 11, "precision": 0.92, "recall": 0.92 } |
| rhythm | Timing-/rytmeafvigelser mod nodegrundlaget | { "expectedBpm": 72, "medianOnsetErrorMs": 38, "latePct": 17 } |
| tempo | Observeret tempo mod forventet tempo | { "expectedBpm": 72, "observedBpm": 68, "deviationPct": -5.6 } |

Regler:

- kind skal være et af de tre MVP-kinds ovenfor.
- Et nyt observation-kind kræver en separat ændring af denne spec.
- Stedbundne observationer skal have et gyldigt pil.musical-anchor v1.
- payload skal være deterministisk, struktureret JSON og indeholde målingen – ikke en sproglig vurdering.
- En observation må ikke udsendes alene på baggrund af filmetadata, filnavn, upload-tid eller andre ikke-musikalske data.

### 3.1 Hvad der ikke er MVP

Følgende er uden for Fase 1's analyseaccept:

- dynamics,
- pedal,
- håndfordeling,
- toneart/taktart som selvstændig elevfeedback,
- komplekse musikalske fortolkninger,
- automatisk progression/level-up,
- automatisk modeltræning.

Disse kan implementeres senere uden at ændre Golden Path-princippet.

## 4. Evidens- og confidencepolitik

Den eksisterende Muse-kontrakt gælder:

- observation-confidence er 0–1,
- under 0.50 skal motoren afstå fra observationen,
- scorealignment v1 kræver event-confidence på mindst 0.75,
- rå Transkun CRF-marginaler må **ikke** behandles som kalibreret confidence,
- velocity må ikke bruges som erstatning for confidence,
- manglende valideret confidence betyder abstention.

Fase 1 indfører derfor ikke en ny matematisk confidence-model. Den fastlægger i stedet, at kalibrering er et exit-kriterium fra Fase 2.

### 4.1 Absolutte sikkerhedsregler

Et resultat skal afstå hvis:

1. den nødvendige confidence ikke kan beregnes på en valideret måde,
2. confidence er under den relevante tærskel,
3. nodegrundlaget ikke kan alignes entydigt,
4. den musikalske evidens er modstridende,
5. optagelsen er for dårlig/ufuldstændig til den konkrete observation,
6. observationen ikke kan knyttes til det forventede musikalske grundlag.

Abstention skal være synlig som **"ingen sikker musikalsk vurdering"** med årsag – ikke som et gæt.

## 5. Måleprogram for Fase 2

Fase 1 definerer, hvad Fase 2 skal måle på et performer-adskilt benchmark.

### 5.1 Transskription

Minimumsmålinger:

- note precision,
- note recall,
- note F1,
- onset-fejl i millisekunder,
- offset-fejl i millisekunder,
- separat rapportering for polyfoniske passager.

Der skal rapporteres både samlet og pr. performer, så samme elev/performer ikke forekommer i både trænings-/kalibrerings- og testgrundlag.

### 5.2 Confidence

Minimumsmålinger:

- Brier score,
- Expected Calibration Error (ECE),
- reliability/calibration plots,
- abstention rate,
- precision blandt ikke-abstainerede observationer.

Kalibrering skal evalueres på et separat datasæt fra den endelige testmængde.

### 5.3 Foreløbige pilotmål

Følgende er **mål, der skal valideres eller justeres i Fase 2** – de er ikke påståede resultater:

| Område | Foreløbigt mål |
|---|---:|
| Note F1 på godkendte testoptagelser | ≥ 0.90 |
| Median onset-fejl | ≤ 50 ms |
| Brier score | ≤ 0.10 |
| ECE | ≤ 0.10 |
| Kritiske falske musikalske påstande | 0 |
| Lærer-vurderet nyttig AI-feedback | ≥ 80 % |
| AI-forslag uden sporbar Muse-evidens | 0 |

Hvis datasættets sværhedsgrad viser, at disse mål er urealistiske eller for svage, skal de ændres eksplicit og begrundes – ikke blot omgås.

## 6. Lærerens blinde evaluering

Før automatisk feedback åbnes for elever i pilot, skal en prøveserie vurderes af lærere uden at få vist systemets interne confidence-score som facit.

For hver foreslået feedback registreres mindst:

- korrekt musikalsk fund: ja/nej,
- relevant for det valgte øvemål: ja/nej,
- brugbar øveanvisning: ja/nej,
- kræver rettelse: ja/nej,
- ville læreren sende den til eleven: ja/nej,
- fri kommentar ved fejl.

En lærer må kunne markere **"ingen sikker vurdering"** som korrekt systemadfærd.

## 7. AI-forslag

Et Mistral-forslag er kun gyldigt hvis:

- der findes mindst én Muse-observation,
- alle refererede observationIds eksisterer på samme analysejob,
- forslaget kan spores til model- og promptversion,
- forslaget ikke indeholder et musikalsk fund, som ikke findes i observationerne,
- forslaget afstår ved utilstrækkelig eller modstridende evidens.

Mistral må ikke:

- analysere rå lyd,
- fremstille en note-/rytmefejl uden Muse-evidens,
- beslutte progression,
- overrule lærerens beslutning.

## 8. Lærerens godkendelse

AI-feedback bliver aldrig elevsynlig som automatisk sandhed.

Tilladte lærerresultater:

- ACCEPTED: forslag sendes videre uden ændring,
- ADJUSTED: læreren retter teksten, og den justerede tekst bevares,
- REJECTED: forslaget vises ikke som godkendt feedback,
- REQUEST_MORE_EVIDENCE: læreren beder om mere dokumentation.

Hver beslutning skal fortsat kunne spores til:

student → assignment → audio → analysis job → Muse observation → AI interpretation → teacher decision

## 9. Exit criteria for Fase 1

Fase 1 er færdig, når følgende er dokumenteret i repoet:

- [x] Golden Path er entydigt defineret.
- [x] Tre MVP-observationstyper er låst.
- [x] Absolutte abstention-regler er defineret.
- [x] Evalueringsmetrikker er defineret.
- [x] Foreløbige pilotmål er defineret og markeret som mål – ikke resultater.
- [x] Blind lærer-evaluering er defineret.
- [x] Mistral-evidenskrav er defineret.
- [x] Lærerens godkendelsespunkt er defineret.
- [ ] Fase 2-benchmark og faktiske måleresultater foreligger.

Det sidste punkt er bevidst **ikke** en del af Fase 1. Det er næste fase.

## 10. Beslutninger, der stadig blokerer pilot

Denne spec løser ikke de juridiske og driftsmæssige blokeringer, som allerede er identificeret:

- behandlingsgrundlag og forældresamtykke for børn,
- DPA/DPIA og underdatabehandlere,
- endeligt hosting-/dataplaceringsvalg,
- RPO/RTO og produktionsrestore,
- konkret mailleverandør/domæne,
- produktionsovervågning og alarmmodtager.

Der må derfor ikke lægges rigtige elevoptagelser i en produktionspilot alene fordi denne acceptance specification er færdig.
