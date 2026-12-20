# Muse: protokol for evaluering af note-evidens og kalibrering

**Status pr. 2026-12-20:** Transkun-runtime, udtræk af rå CRF-marginaler og et evalueringsværktøj er implementeret og har automatiske tests. Der er endnu ikke dokumenteret en evaluering på rigtige klaveroptagelser. Der er derfor ingen valideret note-confidence, og Muse skal fortsat afstå fra musikalske observationer til elever.

Dette dokument beskriver den empiriske evaluering, der skal gennemføres, før rå CRF-evidens eventuelt må omdannes til en kalibreret sandsynlighed for, at en transskriberet note er korrekt. Det er ikke en godkendelse af produktionsaktivering.

## 1. Hvad der allerede er implementeret

- `crf_marginals.py` beregner Transkuns CRF-inclusion-marginal for de præcist dekodede intervaller. Beregningen følger hvert tracks faktiske forced start-position.
- `patch_transkun_evidence.py` bevarer proveniens gennem Transkuns segmentoverlap og event-merge. Hver endelig MIDI-note kan have flere kildeintervaller.
- `main.py` matcher evidens til MIDI-noter via pitch og timing – ikke array-rækkefølge – og returnerer den som `rawCrfEvidence`. Status er eksplicit `available-not-calibrated`; overordnet `confidence` er fortsat `null`.
- `evaluate_transcriptions.py` sammenholder output med reference-MIDI, beregner note-/timingmål og kan tilpasse isotonic regression på træningssættet. Kalibreringsartefaktet er mærket `evaluation-only-not-activated` og indlæses ikke af worker.
- Unit tests og syntetisk CPU-smoketest kontrollerer beregning, mapping og serialisering. De dokumenterer ikke transskriptionskvalitet eller kalibrering på virkelige klaveroptagelser.

## 2. Datagrundlag og ground truth

Hver optagelse skal have:
- Den originale lydfil i det format og med den optagevej, som PIL forventes at modtage.
- En uafhængigt kontrolleret reference-MIDI, som beskriver **det, der faktisk blev spillet** – ikke blot nodearkets tilsigtede toner.
- Pseudonymt performer-ID (`group_id`), optage-session, enhed/mikrofontype, optagemiljø, repertoire-/sværhedsgrad og relevante spilleforhold.
- Dokumentation for annoteringsmetode og eventuelle usikre/ambigue toner.

Reference-MIDI skal kvalitetssikres af en person, der kan høre eller inspicere optagelsen. Uenighed mellem annotatører og usikre passager skal markeres; de må ikke stiltiende blive til sikre labels.

Optagelser af børn må kun indsamles og anvendes med nødvendigt samtykke og passende databeskyttelse. Brug voksne testpiloter, hvis dette ikke kan sikres. Begræns adgang, opbevaringstid og datasæt til det nødvendige.

## 3. Opdeling uden datalækage

- Opdel på **performer/elevniveau**, ikke på note- eller tilfældig optagelsesniveau. Alle optagelser fra samme performer skal være i præcis ét split.
- Brug tre adskilte sæt: `train`, `validation` og `test`. Evalueringsmanifestets `group_id` skal identificere performeren konsekvent på tværs af sessioner.
- Træningssættet bruges alene til at tilpasse kalibreringsmodellen.
- Valideringssættet bruges til at vurdere kalibrering, fastlægge eventuelle driftsgrænser og analysere fejl. Det må ikke bruges til at genfitte modellen uden at oprette et nyt, urørt testsæt.
- Testsættet åbnes først, når metode og grænser er fastlagt. Det må ikke bruges til løbende model- eller tærskeltilpasning.
- Sørg for repræsentation af begyndere/børn (hvis lovligt og samtykket), forskellige evneniveauer, langsomt og ujævnt tempo, telefon/computer, afstand, rumstøj, akkorder og pedal. Rapportér resultater pr. relevant undergruppe; et godt samlet gennemsnit må ikke skjule en svag gruppe.

Den nuværende evaluator kontrollerer, at et `group_id` ikke optræder i flere splits. Dens standardkrav på 100 træningsevents er alene en teknisk minimumskontrol – **ikke** dokumentation for tilstrækkelig statistisk styrke eller repræsentativitet. Fastlæg datasætstørrelse ud fra pilotdata, usikkerhed og antal uafhængige performere.

## 4. Labels og målinger

Evaluer mindst to forskellige spørgsmål, og bland dem ikke sammen:

1. **Transskriptionskvalitet:** Én-til-én-match af pitch og onset mod reference. Rapportér precision, recall, F1, falske/manglende toner samt onset- og offsetfejl. Angiv match- og korrekthedstolerancer eksplicit.
2. **Note-evidens:** For hver forudsagt note er label positiv, hvis pitch, onset og offset opfylder de på forhånd fastlagte tolerancer; ellers negativ. En falsk ekstra note er negativ. En manglende reference-note har ingen forudsagt note og indgår derfor i transskriptions-recall, ikke som et selvstændigt CRF-scorepunkt.

Evaluatorens nuværende kalibreringslabel kræver pitch/onset-match samt både onset- og offsettolerance. Dens almindelige precision/recall/F1 bygger på pitch/onset-match; disse mål er derfor ikke identiske med den strengere kalibreringslabel.

Rapportér:
- Note precision/recall/F1 og onset-/offsetfejl.
- Dækning: andel af forudsagte noter med mappet CRF-evidens.
- Brier score og ECE for rå marginal som **diagnostisk baseline**, ikke som sandsynlighed.
- Brier score og ECE efter isotonic calibration på validation og test.
- Antal optagelser, uafhængige performere, noter, positive/negative labels og evidensdækning pr. split og undergruppe.
- Usikkerhedsintervaller, beregnet ved resampling på performer-niveau (cluster bootstrap), ikke ved at behandle alle noter som uafhængige observationer.

Noter uden evidens må ikke forsvinde fra rapporteringen: de tæller med i evidensdækningen og skal fortsat behandles som manglende evidens i enhver fremtidig beslutningsregel. Kalibrering kun på noter med evidens kan ellers give et misvisende billede af samlet dækning.

## 5. Kalibreringsprocedure

1. Kør den samme fastlåste Transkun-checkpoint/runtime på alle splits. Registrér commit, checkpoint-identitet/checksum, runtime-konfiguration og evaluator-version.
2. Beregn den konservative feature, der allerede er implementeret: minimum `rawMarginal` blandt alle kildeintervaller for en endelig note. Dette er én kandidatfeature, ikke en påstand om at den er optimal.
3. Fit isotonic regression på træningssættet alene. Ingen information fra validation/test må påvirke fit.
4. Evaluer rå feature og kalibreret output separat på validation og test. Sammenlign mod baseline og rapportér dækning samt undergrupper.
5. Undersøg fejl systematisk: især overlap/merge, gentagne toner, akkorder, pedal, svagt anslag, støj og begyndertempo. En god kalibreringskurve kan ikke kompensere for utilstrækkelig transskriptionskvalitet.
6. Hvis der vælges en beslutningsgrænse til en fremtidig worker-politik, skal den fastlægges på validation ud fra konsekvensen af falske elevrettelser kontra at afstå. Testgrænsen må ikke ændres efter at testresultatet er set.

Isotonic regression kan overtilpasse små eller skævt fordelte datasæt. Sammenlign derfor med ukalibreret baseline, undersøg kalibrering pr. undergruppe, og rapportér usikkerhedsintervaller. Et minimum på 100 noter er ikke i sig selv et go-kriterium.

## 6. Go/no-go før produktionsaktivering

Produktionsaktivering kræver en separat beslutning og en separat kodeændring. Som minimum skal alle følgende forhold være opfyldt:

- Reelle optagelser fra målgruppen og de forventede enheder/optagemiljøer er evalueret med uafhængig ground truth.
- Transskriptionskvaliteten er acceptabel på både samlet datasæt og kritiske undergrupper; fejltyper og begrænsninger er dokumenteret.
- Kalibreringen er vurderet på urørt testdata med Brier/ECE, dækning og performer-baserede usikkerhedsintervaller.
- Lærere har gennemgået et blindet, repræsentativt udsnit af transskriptioner og foreslåede observationer; falske rettelser er analyseret.
- Der er fastlagt en konservativ afstå-politik for manglende evidens, lav sikkerhed, dårlig beat-grid, tvetydig mapping og optagelser uden for evalueret område.
- Data-/samtykkegrundlag, retention og sletning er godkendt.

**Indtil alle punkter er opfyldt, skal worker fortsat afstå fra musikalske observationer.** Der må ikke sættes `confidence = 1`, bruges velocity som confidence eller behandles rå CRF-marginaler som kalibrerede sandsynligheder.

## 7. Aktuel konklusion

| Område | Status |
|---|---|
| Transkun inference og MIDI-output | Implementeret; syntetisk runtime-smoketest findes |
| CRF-marginaler og proveniens | Implementeret; unit tests findes |
| Eventmapping til MIDI | Implementeret; syntetisk smoke validerer dækning |
| Evalueringsværktøj og isotonic fit | Implementeret; unit tests findes |
| Evaluering på rigtige klaveroptagelser | Ikke dokumenteret/kørt |
| Kalibrering på uafhængige virkelige optagelser | Ikke udført |
| Lærergennemgang og produktionsgodkendelse | Ikke udført |
| Elevrettet automatisk feedback fra Muse | Fortsat afstået |

Næste empiriske skridt er at etablere et lovligt, repræsentativt datasæt med kontrolleret reference-MIDI og gennemføre protokollen. Mere produktionskode til confidence er ikke næste skridt, før resultaterne foreligger.
