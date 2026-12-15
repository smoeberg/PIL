# Muse-POC: afprøvning af pipelinen på rigtige optagelser

**Status:** Plan – ikke kørt endnu. POC'en kræver GPU/runtime uden for Pils udviklingsmiljø og rigtige optagelser.
**Kontekst:** [Muse-pipelinen i SYSTEMARKITEKTUR.md](../SYSTEMARKITEKTUR.md#5-muse-pipelinen) · [Analysekontrakt](muse-integration.md) · [ADR 0004](../ADR/0004-muse-mistral-og-empiri.md)

## Formål og afgrænsning

POC'en skal bevise eller afkræfte tre ting, **før** AI kobles på elevflowet (AI-vejledning starter med lærervejledning alene):

1. Transkun V2 kan transskribere **børnespil** (fejl, langsomt tempo, ujævn timing) fra telefon- og computerlyd med acceptabel kvalitet.
2. PM2S kan kvantisere performance-MIDI, så resultatet kan sammenlignes med nodeversionens score-events og passageankre.
3. Demucs' klaverseparation er god nok på støjfyldte optagelser til at være et valgfrit forbehandlingstrin – ellers udelades den.

POC'en fastlægger ikke den endelige integration: outputkontrakten for observationer ([muse-integration.md](muse-integration.md)) skærpes først, når resultatet foreligger.

## Forudsætninger

| Forudsætning | Detalje |
|---|---|
| Runtime | GPU (mindst 8 GB VRAM) eller CPU-tolmodighed; Python 3.10+; ingen del af pipelinen kører i Pils sandbox i denne fase. **Colab er en dokumenteret genvej:** Transkun giver en officiel Colab-notebook med GPU, så POC'en kan køres uden egen hardware |
| Repos | [Demucs](https://github.com/adefossez/demucs), [Transkun](https://github.com/Yujia-Yan/Transkun) (checkpoint "V2 No Pedal Ext", `pip3 install transkun`), [PM2S](https://github.com/cheriell/PM2S) (Python 3.8 + PyTorch 1.12, præ-trænet model via demo.ipynb) |
| Lydformat | Transkun forudsætter 44,1 kHz – konvertér optagelser før analyse, hvis telefonen optager i 48 kHz |
| Nodegrundlag | 1–2 små stykker importeret i Pil (MusicXML), så score-events fra `MusicStructure` kan bruges som forventet svar |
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
2. **Transkun V2 først (kernen):** Kør alle optagelser igennem. Mål med repoets eget eval-værktøj (`transkunEval` / `computeMetrics.py`, onset-tolerance 50 ms) mod det, der faktisk blev spillet (kend stykkerne). Notér: onset-precision/recall, falske noter, manglende noter, groft forkerte oktaver. **Referencepunkt fra Transkuns model card:** på Maestro V3 er note-onset F1 ≈ 0,98 og onset+offset ≈ 0,93 med standard-checkpointet – vores tal på børnespil og telefonlyd bør sammenlignes med disse.

   Bemærk om checkpointet: "V2 No Pedal Ext" er trænet **uden pedal-forlængelse** af noder og **med dataaugmentering** – forfatteren angiver selv, at det passer bedre til virkelige fremførelser. Det betyder dog også, at udholdte toner kan transskriberes kortere end spillet; notér effekten i optagelse #5 (pedal).
3. **PM2S:** Kvantisér Transkun-output'et og sammenlign med nodeversionens score-events (fra `GET /piece-versions/:id/structure`). Notér: findes takt-/beat-strukturen, lander noter i forventede takter, hvor stor er tidsafvigelsen.
4. **Demucs (kun hvis optagelse #4 lyder dårligt):** Separér klaverstem og gentag trin 2–3 med og uden separation. Sammenlign. Hvis kvaliteten ikke forbedres mærkbart, anbefales trin 1 udeladt.
5. **Outputkontrakt:** Skitsér, hvordan observationer (`kind`, `anchor`, `confidence`, `payload`) kan afledes af PM2S-output'et, og afstem mod [analysekontrakten](muse-integration.md) – især ADR 0003-ankrene og afstå-reglen ved lav konfidens.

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
