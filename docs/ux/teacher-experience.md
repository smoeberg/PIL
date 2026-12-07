# Pil – lærerens arbejdsplads

**Status:** UX- og funktionsspecifikation; ikke implementeret GUI.

## Formål

Lærerens arbejdsplads skal gøre det let at planlægge undervisning, oprette meningsfulde lektier og følge elevens udvikling mod næste klaverniveau. Den skal samle elevrelationer, niveauprofil, repertoire, noder, lyd og progression.

## Primære områder

### 1. Oversigt
- Liste over elever med aktuel status, seneste øvning og næste lektion.
- Aktuelt niveau og målniveau for hver elev.
- Områder, hvor eleven har fremgang eller har brug for lærerens opmærksomhed.
- Lektier, der afventer elevens tilbagemelding.

### 2. Elevprofil
- Aktuelt arbejdsniveau og målniveau.
- Progression pr. område: skalaer/teknik, etuder, repertoire, bladspil, sammenspil, hørelære og teori.
- Aktive læringsmål, tidligere vurderinger og historik.
- Elevens refleksioner og delte optagelser.
- Lærerens private undervisningsnoter.

### 3. Niveauplanlægning
Læreren skal kunne åbne målniveauet, se fagområder og læringsmål og vælge, hvad eleven skal arbejde med. Læreren kan tilføje:
- skalaer, arpeggioer og tekniske øvelser
- etuder
- repertoirestykker
- bladspilsopgaver
- sammenspilsopgaver
- hørelære- og teoriopgaver.

Pil må gerne foreslå relevante mål ud fra elevens profil, men læreren vælger og godkender altid indholdet. Der skal være mulighed for at oprette egne mål og materialer.

### 4. Lektieoprettelse
Et sammenhængende flow:
1. Vælg stykke/øvelse eller importér MusicXML/MXL/PDF.
2. Vælg nodeversion og markér passager.
3. Knyt materialet til et eller flere læringsmål.
4. Angiv hånd, tempo, fokus, instruktion og øvetrin.
5. Tilknyt reference-lyd, hvis relevant.
6. Tildel lektien til eleven.

Målet er, at en almindelig lektie kan oprettes på under 2–3 minutter, uden at læreren skal udfylde unødvendige felter.

### 5. Progressionsvurdering
- Vis elevens øveaktivitet og relevante evidens.
- Vis Muse-observationer med konfidens og tydelig usikkerhed.
- Giv læreren mulighed for at acceptere, afvise eller rette feedback.
- Læreren kan markere et læringsmål som opnået og begrunde vurderingen.
- Niveauskift kræver en eksplicit lærerbeslutning.

## UX-principper
- Lærerens faglige dømmekraft er styrende.
- Niveauvisning må ikke blive en konkurrence eller en misvisende samlet karakter.
- Skjul tekniske detaljer, men gør evidens og usikkerhed tilgængelig.
- Genbrug elevens eksisterende materialer og mål; undgå dobbeltindtastning.
- Elevdata vises kun ved gyldig undervisningsrelation og passende adgang.
