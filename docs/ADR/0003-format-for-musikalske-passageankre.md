# ADR 0003: Format for musikalske passageankre

- **Status:** Foreslået – MusicXML-ankre er implementeret; PDF/OMR og yderligere reelle nodeeksempler afventer validering
- **Dato:** 2026-12-06
- **Beslutningsområde:** Fælles koordinatkontrakt for nodevisning, lektier, øvetrin og lydanalyse

## Kontekst

Pil skal kunne knytte undervisningsindhold til musikalske steder i en node. Et anker må ikke afhænge af skærmkoordinater, zoom, sideinddeling eller en bestemt nodevisningskomponent. Det skal kunne bruges på tværs af MusicXML/MXL og – med tydeligere usikkerhed – PDF/OMR.

Databasen har allerede generiske JSON-felter til ankere på blandt andet `AssignmentPassage` og `PracticeStep`. Der er derfor behov for en fælles, versionsstyret kontrakt, før disse felter tages i brug.

## Beslutning

### 1. Formatet er versionsstyret og nodeversionsbundet

Alle nye ankere følger en fælles envelope:

```json
{
  "schema": "pil.musical-anchor",
  "version": 1,
  "pieceVersionId": "piece-version-id",
  "selection": {
    "type": "range",
    "start": {
      "measureId": "measure-12",
      "offset": { "numerator": 0, "denominator": 1 },
      "staffId": "staff-1",
      "voiceId": "voice-1"
    },
    "end": {
      "measureId": "measure-14",
      "offset": { "numerator": 3, "denominator": 2 },
      "staffId": "staff-1",
      "voiceId": "voice-1"
    }
  },
  "hand": "right"
}
```

Eksemplet er illustrativt. Identifikatorer skal komme fra Pil's normaliserede musikalske model og må ikke udledes af skærmens position.

### 2. Koordinater

- `pieceVersionId` identificerer præcis den nodeversion, som ankeret blev oprettet mod. Et anker må ikke stiltiende flyttes til en ny version.
- `measureId` er en stabil intern identifikator for en takt i den normaliserede nodeversion. Det er **ikke** det trykte taktnummer; trykte taktnumre kan gentages, springe eller være tekst.
- `offset` er en rationel afstand fra taktens begyndelse målt i kvartnode-enheder. Brøken gemmes reduceret, hvor det er muligt. Den er uafhængig af MusicXML's `divisions` og nodevisningens pixels.
- `staffId` og `voiceId` er valgfrie, fordi nogle valg omfatter flere systemer/stemmer, og fordi visse kilder ikke har pålidelige stemmeidentifikatorer.
- `hand` er valgfri undervisningskontekst: `left`, `right` eller `both`. Den er ikke en erstatning for staff/voice og skal ikke udledes automatisk af nodeposition.

### 3. Valgtyper

Version 1 understøtter to valgtyper:

- `point`: et musikalsk sted, fx en enkelt node eller et startpunkt.
- `range`: et inklusivt start-/slutinterval. Slutpositionen er den musikalske grænse efter det sidste inkluderede materiale; implementeringen skal dokumentere den præcise inklusionsregel for node-/taktvalg.

En passage, der dækker flere takter, bruger start- og slutpositioner med hver sin `measureId`. Der gemmes ikke side-, system- eller pixelkoordinater i det kanoniske anker.

### 4. Event- og nodeidentifikatorer

Hvis den normaliserede model har stabile event-/note-ID'er, må en senere udvidelse tilføje eksplicitte referencer til dem. Version 1 baseres dog på takt + rationel tidsposition og valgfrie staff-/voice-ID'er, så ankret ikke bliver afhængigt af én bestemt MusicXML-producent eller OMR-motor.

### 5. Kildemapping og usikkerhed

Kildeafhængig information holdes adskilt fra det kanoniske anker. OMR-resultater, sidetal, bounding boxes, genkendelseskonfidens og mapping fra kildefilens elementer til Pil's normaliserede ID'er hører hjemme i et separat mapping-/provenienslag.

Hvis en position ikke kan bestemmes pålideligt, skal systemet markere ankret som uafklaret eller bede brugeren vælge igen. Det må ikke opfinde en præcis musikalsk position ud fra en usikker pixelmapping. PDF/OMR kan derfor have et visuelt overlay som fallback uden at foregive, at det er et sikkert musikalsk anker.

### 6. Validering

Ved skrivning og læsning skal systemet kontrollere:

- kendt `schema` og understøttet `version`;
- at `pieceVersionId` findes og matcher den nodeversion, konteksten viser;
- at alle `measureId`-værdier findes i den pågældende normaliserede nodeversion;
- at nævneren i `offset` er større end nul, og at positionen ligger inden for taktens gyldige tidsområde;
- at startposition ikke ligger efter slutposition;
- at eventuelle staff-/voice-ID'er findes i den relevante nodeversion.

Ugyldige eller forældede ankere skal give en synlig fejl-/genvælgelsessti; de må ikke stiltiende fortolkes mod en anden nodeversion.

## Konsekvenser

### Positive

- Samme musikalske koordinatkontrakt kan anvendes af lærerens markeringer, elevens øvetrin og senere lydanalyse.
- Ankrene er uafhængige af OSMD, sideopsætning, zoom og skærmstørrelse.
- Rationelle tidspositioner undgår flydende afrundingsfejl og afhængighed af MusicXML `divisions`.
- Kildespecifik OMR-usikkerhed kan håndteres uden at forurene den kanoniske koordinatmodel.

### Omkostninger og begrænsninger

- Der skal etableres en normaliseret nodeidentitet med stabile `measureId`-værdier.
- Taktbaserede koordinater er ikke tilstrækkelige alene til at identificere alle nodehændelser i komplekse polyfone passager; staff-/voice-kontekst og senere eventreferencer kan være nødvendige.
- Ved ny nodeversion kræves eksplicit migration, re-ankring eller manuel genvælgelse.
- PDF/OMR kan ikke altid levere samme præcision som struktureret MusicXML.

## Implementeringskrav før OSMD-proof-of-concept

1. Definér den normaliserede models stabile `measureId`, `staffId` og `voiceId`.
2. Implementér parsing/serialisering og validering af version 1-formatet uafhængigt af UI.
3. Afprøv mindst ét MusicXML-eksempel med pickup-takt, flere stemmer og gentagne/ikke-numeriske trykte taktnumre.
4. Afprøv en passage på tværs af taktgrænser og verificér, at den kan genfindes efter ændring af zoom og sideopsætning.
5. Dokumentér hvordan OSMD's node-/tidsobjekter mappes til Pil's normaliserede ID'er; OSMD-ID'er må ikke blive den persistente identitet.
6. Registrér særskilt hvad der sker, når PDF/OMR ikke kan levere en sikker mapping.

## Fravalgte alternativer

- **Pixel-/bounding-box-ankre som primær identitet:** afvist, fordi de bryder ved reflow, zoom og ændret nodevisning.
- **Kun trykte taktnumre:** afvist, fordi de ikke nødvendigvis er unikke eller numeriske.
- **OSMD-specifikke objekt-ID'er:** afvist som persistent kontrakt, fordi nodevisningsbiblioteket skal kunne udskiftes.
- **Flydende decimaltal for beat-position:** afvist til fordel for rationelle brøker, som kan repræsentere underdelinger præcist.

## Åbne spørgsmål til proof-of-concept

- Skal v1 udvides med event-/note-ID'er, når vi har testet MusicXML-filer fra flere kilder?
- Hvordan repræsenteres ankre, der bevidst dækker flere staff-/voice-kombinationer?
- Hvilken normaliseringsstrategi giver stabile ID'er ved import af reviderede MusicXML-filer?
- Hvilke OMR-resultater er gode nok til automatisk at oprette musikalske ankre?

Disse spørgsmål skal afgøres på baggrund af reelle nodeeksempler; de ændrer ikke den grundlæggende beslutning om formatneutral, versionsbundet og tidsbaseret koordinering.
