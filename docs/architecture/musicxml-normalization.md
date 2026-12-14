# MusicXML-normalisering – første implementeringstrin

## Formål
Dette dokument beskriver den første parser- og normaliseringsgrænse for MusicXML i Pil. Den er et fundament for import og passageankre, ikke en fuld MusicXML-validator eller en node-renderer.

## Afgrænsning
- Første implementering læser score-partwise MusicXML.
- MXL-containerfiler, filupload, originalfil-lagring og browserbaseret nodevisning er separate næste trin.
- Eksterne DTD'er hentes aldrig. En ekstern MusicXML-DOCTYPE kan ignoreres, mens interne DTD-subsets og entity-deklarationer afvises.
- Parseren har faste grænser for inputstørrelse, antal XML-elementer, dybde, takter og noder.
- Original MusicXML skal bevares som et separat SourceAsset; normaliseret struktur erstatter ikke kildefilen.
- Nodevisning skal bruge den originale MusicXML gennem en dedikeret renderer. Den normaliserede struktur bruges til identitet og koordinater.

## Normaliseret kontrakt
parseMusicXml producerer pil.music-structure version 1 med:
- parts med kilde-ID og valgfrit navn;
- en unik, versionslokal measureId baseret på part- og taktposition – aldrig det trykte taktnummer;
- trykt taktnummer som separat, valgfri label;
- taktvarighed som reduceret rationel værdi i kvartnode-enheder;
- staff-/voice-identifikatorer til passageankre;
- noteantal til diagnostik.

Varighed beregnes ud fra MusicXML divisions, duration, backup, forward og chord-markeringer. Pickup-takter og ikke-numeriske eller gentagne trykte taktnumre er ikke afhængige af et simpelt løbenummer.

## Begrænsninger, der stadig skal afklares
- Importflowet skal knytte strukturen til en ny PieceVersion og gemme originalfilen via en valgt privat storage-adapter.
- MXL kræver sikker ZIP-containerhåndtering, herunder grænser for komprimeret og dekomprimeret størrelse, entry count, path traversal og valg af META-INF/container.xml-rootfile.
- MusicXML's fulde semantik, instrument-/partmapping, polymetrik, multiple staves, transponering, tuplets og divisionsændringer skal testes mod virkelige nodefiler.
- measureId er stabilt inden for den importerede version; reimport/revision skal oprette en ny version og må ikke stiltiende flytte eksisterende ankre.
- Før OSMD-integrationen skal mappingen fra rendererens takt-/tidsobjekter til Pils ID'er verificeres med pickup-takt, flere stemmer og passage på tværs af taktgrænser.

## Testkrav
Parseren testes med MusicXML-DOCTYPE, pickup-takt, flere stemmer/staffs, chords, backup/forward, gentagne/tekstlige taktnumre, ugyldige varigheder, ugyldig XML og grænser for inputstørrelse.
