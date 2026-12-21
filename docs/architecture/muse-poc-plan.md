# Muse-POC: afprøvning af pipelinen på rigtige optagelser

**Status:** Runtime-POC ikke kørt. Upstream-kildekode og fil-/modelkontrakter er gennemgået 2026-12-15; der mangler stadig kompatibilitets-, vægt- og lydkvalitetstest på rigtige optagelser.
**Kontekst:** [Muse-pipelinen i SYSTEMARKITEKTUR.md](../SYSTEMARKITEKTUR.md#5-muse-pipelinen) · [Analysekontrakt](muse-integration.md) · [ADR 0004](../ADR/0004-muse-mistral-og-empiri.md)

## Formål og afgrænsning

POC'en skal bevise eller afkræfte tre ting, **før** AI kobles på elevflowet (AI-vejledning starter med lærervejledning alene):

1. Transkun V2 kan transskribere **børnespil** (fejl, langsomt tempo, ujævn timing) fra telefon- og computerlyd med acceptabel kvalitet.
2. PM2S kan kvantisere performance-MIDI, så resultatet kan sammenlignes med nodeversionens score-events og passageankre.
3. Demucs' klaverseparation er god nok på støjfyldte optagelser til at være et valgfrit forbehandlingstrin – ellers udelades den.

POC'en fastlægger ikke den endelige integration: outputkontrakten for observationer ([muse-integration.md](muse-integration.md)) skærpes først, når resultatet foreligger.

## Faseopdelt POC-forløb

POC'en gennemføres i fire faser. Formålet er at dokumentere evidens og usikkerhed, ikke at aktivere automatisk elevfeedback.

### Fase 1 – Datagrundlag

- Udvælg optagelser fra matrixen nedenfor.
- Hver optagelse skal have original lyd, uafhængigt kontrolleret reference-MIDI, pseudonymt performer-ID og relevant metadata.
- Opdel data i `train`, `validation` og `test` efter performer.
- Brug voksne testpiloter, hvis samtykke og databeskyttelse for børn ikke er på plads.

**Leverance:** Et pseudonymt `manifest.jsonl` samt dokumentation for dataadgang, retention og sletning.

### Fase 2 – Isolérede runtimes

- Start Transkun og PM2S lokalt på loopback.
- Pin runtime-versioner, model-checkpoints og checksums; ingen implicitte downloads under analyse.
- Kør først en røgtest og derefter hele datasættet.
- Bevar rå event-ID'er, onset/offset og CRF-evidens. PM2S leverer kun beat-/taktkontekst.

### Fase 3 – Kvalitet og kalibrering

- Kør `apps/muse-runtime/evaluate_transcriptions.py` mod manifestet.
- Rapportér note precision, recall og F1, onset-/offsetfejl, evidensdækning, Brier score/ECE og resultater pr. undergruppe samt performer-baserede usikkerhedsintervaller.
- Fit isotonic regression kun på `train`; fastlæg grænser på `validation`, og åbn `test` til den endelige evaluering.

### Fase 4 – Lærerreview og go/no-go

- Lad lærere blindt vurdere et repræsentativt udsnit af transskriptioner og mulige observationer.
- Analysér falske rettelser og tvetydige beat-grid/mapping.
- De eksisterende succeskriterier er foreløbige og justeres efter første røgtest.
- Workerens afstå-regel ændres ikke i POC'en. Produktionsaktivering kræver separat godkendelse og kodeændring.

Den detaljerede tekniske fremgangsmåde står nedenfor. Kalibreringskravene er specificeret i [protokollen for note-evidens og kalibrering](muse-confidence-evaluation.md).

## Verificeret upstream-adfærd (kildekodegennemgang 2026-12-15)

Denne gennemgang er statisk læsning af upstream-kode og README'er; den er **ikke** en gennemført runtime-POC.

| Komponent | Faktisk input/output | Konsekvens for PIL |
|---|---|---|
| Transkun V2 | Audio → MIDI. Note-events indeholder pitch, start/slut og velocity. MIDI-skriveren bevarer også pedal-CC, men ikke et kalibreret confidence pr. note. | PIL skal bevare MIDI-eventernes rå tider. Ingen kunstig confidence (fx 1.0) må sættes på events. Undersøg eventuelle modelinterne scores eller kalibrér en separat usikkerhedsmetode. |
| PM2S | Performance-MIDI → beat/downbeat-, kvantiserings-, hånd-, tonearts- og taktartsestimater. `convert()` skriver en ny kvantiseret score-MIDI. | PM2S-outputtet er ikke alignment mod PIL's nodegrundlag. Brug processorerne til beat-/taktkontekst, mens den oprindelige Transkun-eventliste og ID-mapping bevares. |
| PM2S runtime | README angiver Python 3.8 / PyTorch 1.12.0 som testet; standardprocessorer downloader modelvægte fra Zenodo, hvis de mangler. | Pin runtime, modelversioner og checksums. Sørg for lokale vægte; ingen implicitte netværksdownloads under analysejob. |
| Transkun runtime | Officiel CLI: `transkun <audioPath> <outPath.mid>`; egen Python/PyTorch-stack og V2 checkpoint. | Runtime-kompatibilitet med PM2S er uafklaret og skal testes før fælles container vælges. |

### Krav til eventmapping og timing

- Læs Transkun-MIDI én gang til en kanonisk, onset-sorteret performance-eventliste med stabile PIL-event-ID'er.
- Kør PM2S-processorer på den samme note-sekvens, så kvantiseret onset, noteværdi, hånd og beatkontekst kan knyttes til præcis samme eventindeks. Brug ikke en separat sortering uden at bevise, at mappingen er identisk.
- Bevar Transkuns oprindelige onset/offset i sekunder. PM2S' kvantiserede positioner er rytmisk kontekst, ikke den målte performance-timing.
- Konverter sekunder til rationelle kvartnode-beats via den estimerede beat-grid med dokumenteret usikkerhed. Hvis beat-grid eller mapping er tvetydig, afstå fra scorealignment.
- Alignment v1 kræver `confidence` pr. performance-event. Da standard-MIDI-outputtet ikke indeholder dette, er det et åbent POC-stopkriterium; velocity må ikke bruges som confidence.

## Forudsætninger

| Forudsætning | Detalje |
|---|---|
| Runtime | GPU (mindst 8 GB VRAM) eller CPU-tolmodighed. Transkun og PM2S har separate Python/PyTorch-afhængigheder; PM2S' dokumenterede testmiljø er Python 3.8/PyTorch 1.12.0. Test kompatibilitet før valg af fælles runtime; isoler dem i separate miljøer/containere, hvis nødvendigt. Ingen del af pipelinen kører i Pils sandbox i denne fase. **Colab er en dokumenteret genvej:** Transkun har en officiel Colab-notebook med GPU, så POC'en kan køres uden egen hardware |
| Repos | [Demucs](https://github.com/adefossez/demucs), [Transkun](https://github.com/Yujia-Yan/Transkun) (checkpoint "V2 No Pedal Ext", `pip3 install transkun`), [PM2S](https://github.com/cheriell/PM2S) (Python 3.8 + PyTorch 1.12; v1.1 fra okt. 2024 med finere tempo-opløsning) |
| Nodegrundlag | 1–2 små stykker importeret i Pil (MusicXML), så score-events fra `MusicStructure` kan bruges som forventet svar |
| Lydformat | Transkun forudsætter 44,1 kHz – konvertér optagelser før analyse, hvis telefonen optager i 48 kHz |
| Optagelser | Se testmaterialet nedenfor – optag med samme apparater, som eleverne bruger (telefon og almindelig computer) |
| Databeskyttelse | POC-optagelser af børn må kun bruges med samtykke og slettes efter POC'en; brug i tvivlstilfælde en voksen "testpilot" med børnespil som reference |

## Testmateriale (optagematrix)

| # | Optagelse | Formål |
|---|---|---|
| 1 | Voksen, roligt tempo, ren solo, computer-mikrofon | Baseline: virker Transkun overhovedet på vores materiale? |
| 2 | Voksen, roligt tempo, ren solo, telefon (afstand ~2 m) | Telefonlydens indflydelse |
| 3 | Barn/begynder, langsomt og ujævnt tempo, enkelte fejlnoter | Kernen i brugsscenariet – kan fejl detekteres uden falske alarmer |
| 4 | Samme som 3, men med baggrundsstøj (tale, klimastøj, andre i lokalet) | Afgør om Demucs-trinnet har en værdi |
| 5 | Kort akkordpassage med pedal | Test af offset/pedal-håndtering i Transkun |

2–5 minutter pr. optagelse er nok. Brug stykker fra Parat-Start/grad 1, hvor nodegrundlaget er simpelt.

## Fremgangsmåde

1. **Setup:** Klon de tre repos, verificér licens- og vægtchecklisten (næste afsnit), kør hver pipeline-komponent på optagelse #1 som røgtest.
2. **Transkun V2 først (kernen):** Kør alle optagelser igennem. Mål med repoets eget eval-værktøj (`transkunEval` / `computeMetrics.py`, onset-tolerance 50 ms) mod det, der faktisk blev spillet (kend stykkerne). Notér: onset-precision/recall, falske noter, manglende noter, groft forkerte oktaver. **Referencepunkt fra Transkuns model card:** på Maestro V3 er note-onset F1 ≈ 0,98 og onset+offset ≈ 0,93 med standard-checkpointet – vores tal på børnespil og telefonlyd bør sammenlignes med disse. Undersøg særskilt om modelinterne scores kan udtrækkes på eventniveau; standard-MIDI-filen indeholder ikke kalibreret note-confidence.

   Bemærk om checkpointet: "V2 No Pedal Ext" er trænet **uden pedal-forlængelse** af noder og **med dataaugmentering** – forfatteren angiver selv, at det passer bedre til virkelige fremførelser. Det betyder dog også, at udholdte toner kan transskriberes kortere end spillet; notér effekten i optagelse #5 (pedal).
3. **PM2S:** Kør beat-, quantisation- og hand-part-processorer på den samme kanoniske note-sekvens fra Transkun. Bevar eventindeks og rå tider; sammenlign beat-/taktstruktur med nodeversionens score-events (fra `GET /piece-versions/:id/structure`). Notér: findes takt-/beat-strukturen, lander noter i forventede takter, og hvor stor er forskellen mellem rå performance-onset og forventet scoreposition? Brug ikke kun PM2S' færdige kvantiserede MIDI til timingmåling.
4. **Demucs (kun hvis optagelse #4 lyder dårligt):** Separér klaverstem og gentag trin 2–3 med og uden separation. Sammenlign. Hvis kvaliteten ikke forbedres mærkbart, anbefales trin 1 udeladt.
5. **Outputkontrakt:** Skitsér, hvordan observationer (`kind`, `anchor`, `confidence`, `payload`) kan afledes af Transkun-events plus PM2S beat-/taktkontekst. Dokumentér eventmapping og usikkerhed. Hvis event-confidence ikke kan kalibreres, skal alignment afstå; opfind ikke confidence. Afstem mod [analysekontrakten](muse-integration.md) – især ADR 0003-ankrene og afstå-reglen.

## Licens- og vægtcheckliste (udfyldes under POC)

| Komponent | Kodelicens | Modelvægte: navn + version | Vægtlicens/tilladelse verificeret | Kan hentes i driftsmiljøet |
|---|---|---|---|---|
| Demucs | MIT (verificeret) | _udfyldes_ | ☐ | ☐ |
| Transkun V2 | MIT (verificeret) | V2 No Pedal Ext (default, finjusteret fra V2 Aug; verificeret på repoets model card) | ☐ | ☐ |
| PM2S | MIT (verificeret) | _udfyldes_ | ☐ | ☐ |

**Stopkriterium:** Hvis en komponents modelvægte ikke kan hentes eller ikke må bruges i en kommune-drift, udfases komponenten eller erstattes – uanset teknisk kvalitet.

## Succeskriterier (vejledende grænser, justeres efter første røgtest)

| Trin | Grænse | Konsekvens hvis ikke opfyldt |
|---|---|---|
| Transkun onsets | ≥ 90 % korrekte på optagelse #1–2, ≥ 75 % på #3 | Muse udskydes; lærervejledning alene fortsætter |
| PM2S alignment | Noter lander i forventet takt i ≥ 80 % af passagerne | Score-sammenligning nedgraderes til onset-basis uden taktanker |
| Demucs | Målbar forbedring af Transkun-kvalitet på #4 | Demucs udelades fra pipelinen; ren solo sendes altid direkte til Transkun |

## Beslutningspunkter efter POC

1. **Go/no-go pr. trin** registreres i denne fil under "Resultat".
2. **Outputkontrakten** i [muse-integration.md](muse-integration.md) skærpes eller markeres "endnu ikke muligt".
3. **ADR 0004** og SYSTEMARKITEKTUR sektion 5 opdateres med de verificerede versioner af modelvægte og de målte kvaliteter.
4. **Demucs-markeringen** (eksperimentel ↔ inkluderet/udeladt) justeres.

## Resultat (udfyldes efter kørsel)

- _Ikke kørt endnu._
