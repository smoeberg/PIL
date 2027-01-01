# Pil – lærerens arbejdsplads

**Status:** Første version af lærerens GUI er implementeret i [`apps/web/app/teacher/page.tsx`](../../apps/web/app/teacher/page.tsx), herunder elevprofil, lektier, kalender, feedback og AI-beslutningsflow. Dette dokument beskriver det tilsigtede sammenhængende flow; ikke alle funktioner er leveret. Se [GUI-dækningsregisteret](GUI-DAEKNINGSREGISTER.md) for den aktuelle kodebaserede status. Komplet lektieeditor, arkivering og valideret AI-feedback er fortsat åbne.

## Formål

Lærerens arbejdsplads skal gøre det let at planlægge undervisning, oprette meningsfulde lektier og følge elevens udvikling mod næste klaverniveau. Den skal samle elevrelationer, niveauprofil, repertoire, noder, lyd og progression.

## Primære områder

### 1. Oversigt
- Liste over elever med aktuel status, seneste øvning og næste lektion.
- Elevens samlede indbakke samler direkte beskeder, feedback og godkendt analysefeedback med ulæste markeringer og **Læs højt**.
- Lærer- og elevfladerne bruger mindst 16 px brødtekst, 18 px instruktioner og 44 × 44 px trykområder på de kontrollerede handlinger.
- Aktuelt niveau og målniveau for hver elev.
- Områder, hvor eleven har fremgang eller har brug for lærerens opmærksomhed.
- Lektier, der afventer elevens tilbagemelding.

### 2. Elevprofil
- Aktuelt arbejdsniveau og målniveau.
- Progression pr. område: skalaer/teknik, etuder, repertoire, bladspil, sammenspil, hørelære og teori.
- Aktive læringsmål, tidligere vurderinger og historik.
- Elevens refleksioner og delte optagelser.
- Lærerens private undervisningsnoter.

### Private undervisningsnoter

Lærerens private noter er en separat datakategori fra elevens egne noter og fra feedback, som deles med eleven.

- Noter er knyttet til en konkret lærer-elev-undervisningsrelation.
- Kun den lærer, der ejer relationen, kan læse, oprette, redigere og slette noterne.
- Eleven, andre lærere og organisationsadministratorer har ikke adgang.
- Noterne indgår ikke i elevens samlede læringshistorik og sendes ikke til AI-analyse.
- Adgang kontrolleres i API'et; skjulte GUI-elementer er ikke en sikkerhedsgrænse.
- Retention, eksport og sletning skal følge en særskilt fastlagt databeskyttelsespolitik.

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

### 5. Progressionsvurdering – AI-forslag og lærerens afgørelse
Lærerens visning er stedet, hvor AI'ens foreløbige progression gennemgås. Den skal samle:
- AI'ens vurdering pr. læringsmål og fagområde baseret på elevens optagelser, Muse-observationer, øvehistorik og svar på relevante faglige/refleksive spørgsmål.
- Konkrete evidensreferencer: hvilke optagelser, passager, observationer og elevsvar forslaget bygger på.
- Konfidens, usikkerhed, datamangler og model-/prompt-/pipelineversioner.
- Udvikling over tid frem for at konkludere ud fra én enkelt optagelse.
- Handlinger til at godkende, afvise, rette eller udsætte forslaget og eventuelt bede eleven om mere dokumentation.

Læreren kan markere et læringsmål som opnået og begrunde vurderingen. Niveauskift kræver altid en særskilt, eksplicit lærerbeslutning. AI-forslaget er ikke i sig selv en vurdering, som eleven ser som gældende progression.

## UX-principper
- Lærerens faglige dømmekraft er styrende.
- AI-progression og lærer-godkendt progression vises som to forskellige statusser; kun læreren kan ændre den godkendte status.
- Niveauvisning må ikke blive en konkurrence eller en misvisende samlet karakter.
- Skjul tekniske detaljer, men gør evidens og usikkerhed tilgængelig.
- Genbrug elevens eksisterende materialer og mål; undgå dobbeltindtastning.
- Elevdata vises kun ved gyldig undervisningsrelation og passende adgang.
