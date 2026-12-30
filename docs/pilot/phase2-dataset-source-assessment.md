# Muse benchmark — vurdering af eksterne datasætkilder

**Vurderet:** 2026-12-30  
**Status:** Ingen af de undersøgte offentlige kilder er godkendt som produktionsbenchmark for PIL. Der er fortsat ikke et reelt benchmarkdatasæt, og der må ikke rapporteres modelresultater på baggrund af disse kilders omtale alene.

## Beslutningskriterier

Et datasæt kan kun indgå i Muse-benchmarken, hvis alle følgende forhold er dokumenteret:

1. Original klaverlyd og tilsvarende reference-MIDI for samme performance.
2. Reference-MIDI beskriver det faktisk spillede og er tilstrækkeligt nøjagtig til note-, onset- og offsetmåling.
3. Licens/rettigheder tillader den konkrete evaluering og den påtænkte kommercielle anvendelse, eller der foreligger særskilt skriftlig tilladelse.
4. Proveniens, performer-/sessionsplit, adgang, retention og sletning kan dokumenteres.
5. Datasættet repræsenterer de relevante færdighedsniveauer og optageforhold. En virtuos koncertsamling kan ikke stå alene som proxy for begynderelever.

En offentlig download eller en åben licens på MIDI-filerne er ikke i sig selv dokumentation for rettigheder til lydoptagelserne eller til PIL's tiltænkte brug.

## Undersøgte kilder

| Kilde | Dokumenteret indhold | Licens / begrænsning | Beslutning for PIL |
|---|---|---|---|
| [MAESTRO v3.0.0](https://magenta.tensorflow.org/datasets/maestro) | 1.276 virtuose klaverperformances, ca. 198,7 timer, parret WAV/MIDI, angivet ca. 3 ms alignment, pedaldata og train/validation/test-split. | CC BY-NC-SA 4.0. Ikke-kommerciel licens. Datasættet repræsenterer primært konkurrencepianister og klassisk repertoire. | **Ikke godkendt til PIL's kommercielle go/no-go-benchmark** uden særskilt rettighedstilladelse. Kan kun overvejes til afgrænset ikke-kommerciel teknisk forskning efter juridisk afklaring; ikke repræsentativt alene. |
| [ASAP v1.1](https://github.com/fosfrancesco/asap-dataset) | 222 digitale partiturer og 1.068 performances, over 92 timer; indeholder score-/performance-alignment og audio/MIDI-materiale i varierende omfang. | CC BY-NC-SA 4.0. Dokumentationen angiver også performances med manglende/fejlbehæftet alignment og scoreannoteringer, som kræver omtanke. | **Ikke godkendt til kommerciel benchmark** uden særskilt tilladelse. Eventuelle tekniske delmængder kræver særskilt kontrol af audio-tilgængelighed, referencekvalitet og licens. |
| [GiantMIDI-Piano](https://github.com/bytedance/GiantMIDI-Piano) | 10.855 MIDI-filer; MIDI'erne er automatisk transskriberet fra liveoptagelser. Projektet beskriver audiohentning via YouTube som en separat arbejdsgang. | Repository angiver CC BY 4.0 for datasættet, men det er ikke dokumentation for rettigheder til de oprindelige YouTube-lydoptagelser. MIDI'erne er automatisk transskriberede og er derfor ikke uafhængig ground truth. | **Afvist som note-ground-truth-benchmark.** En åben licensangivelse på de transskriberede MIDI-filer løser hverken audio-rettigheder eller referencefejl. |
| [PiJAMA](https://data.niaid.nih.gov/resources?id=zenodo_8354954) | Over 200 timer jazzklaver med automatisk MIDI-annotation; 2.777 performances fra 120 pianister. | CC BY-NC 4.0. MIDI er automatisk annoteret; kildebeskrivelsen dokumenterer ikke et kommercielt genbrugbart, uafhængigt kontrolleret audio/MIDI-referencegrundlag. | **Ikke godkendt** til kommerciel go/no-go. Ikke egnet som uafhængig note-ground truth uden ny annotation og særskilt rettighedsafklaring. |

### Kildereferencer

- MAESTRO's officielle datasætside angiver parret audio/MIDI, ca. 3 ms alignment, 1.276 performances i v3.0.0 og CC BY-NC-SA 4.0: https://magenta.tensorflow.org/datasets/maestro
- ASAP's officielle repository angiver datasætstørrelse og CC BY-NC-SA 4.0: https://github.com/fosfrancesco/asap-dataset
- GiantMIDI-Piano's repository beskriver MIDI'erne som transskriptioner fra liveoptagelser, YouTube-download som audio-workflow og CC BY 4.0: https://github.com/bytedance/GiantMIDI-Piano
- PiJAMA's katalogpost angiver CC BY-NC 4.0 og automatisk MIDI-annotation: https://data.niaid.nih.gov/resources?id=zenodo_8354954

Licensvurderingen her er en teknisk screening, ikke juridisk rådgivning eller en endelig fortolkning af tredjepartsrettigheder. Den dataansvarlige/juridiske rådgiver skal godkende konkret brug før download, lagring eller evaluering.

## Anbefalet indsamlingsvej

Den mest kontrollerbare vej til et PIL-relevant benchmark er et særskilt, rettighedsafklaret datasæt med voksne frivillige i første omgang:

1. Indgå skriftlig aftale med hver performer om optagelse, benchmarkformål, adgang, opbevaring, sletning og tilladt videre brug.
2. Optag den akustiske klaverperformance og fang MIDI samtidigt fra et instrument med MIDI-output (fx Disklavier eller tilsvarende). Bevar originale lyd- og MIDI-filer uændret.
3. Få reference-MIDI gennemgået uafhængigt mod lydoptagelsen; markér usikre toner, pedalhændelser og annotatøruenighed.
4. Rekruttér begyndere, mellemøvede og øvede voksne performere. Indsaml flere sessioner, tempi, repertoiretyper, rum og optageenheder.
5. Tildel performer-pseudonymer og lås performer-disjunkte train/validation/test-splits før tuning.
6. Opbevar lyd, MIDI og manifest i en godkendt privat placering. Kun pseudonymiseret manifestmetadata og aggregerede rapporter må overvejes til repository'et efter kontrol.

Voksne frivillige fjerner ikke behovet for rettigheds-, persondata- og adgangsvurdering. Børne-/elevoptagelser er fortsat blokeret, indtil GDPR/DPIA/DPA- og data-governance-gates er godkendt.

## Næste konkrete gate

Før benchmarkkørsel skal PIL have:

- en godkendt kilde-/performeraftale og dokumenteret rettighedsgrundlag;
- mindst én pilotoptagelse med original lyd og samtidigt MIDI;
- uafhængig reference-MIDI-QC;
- en privat datasætplacering med adgangs- og retentionkontrol;
- et performer-disjunkt manifest med train/validation/test.

Derefter kan det eksisterende validator- og evaluatorværktøj bruges som beskrevet i [dataset acquisition protocol](phase2-dataset-acquisition.md). Ingen tærskler må vælges på testdata, og workerens abstention-regel forbliver uændret.

## Go/no-go

**NO-GO for elevrettet Muse-feedback.** De undersøgte offentlige datasæt giver ikke i sig selv et rettighedsafklaret og repræsentativt grundlag for PIL's kommercielle produktionsbeslutning. Den tekniske CRF-prototype og syntetiske tests dokumenterer ikke notepræcision, timingnøjagtighed eller kalibrering på PIL-relevante optagelser.
