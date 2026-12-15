# Pil – systemarkitekturens fundament

**Status:** Arkitekturgrundlag og beslutningsoplæg  
**Mål:** Modulært, sikkert og testbart fundament  
**Princip:** Fastlæg domænegrænser og kontrakter før konkrete teknologier låses.

## 1. Arkitekturmål
1. Understøtte lærerens og elevens samlede arbejdsgang.
2. Adskille login, intern identitet og autorisation.
3. Bevare originale nodefiler og knytte undervisningsdata til stabile musikalske koordinater.
4. Understøtte reference-lyd og elevoptagelser som særskilte materialer.
5. Placere Muse som central lytte- og transskriptionsmotor.
6. Bruge Mistral AI til fortolkning og dialog via en adapter.
7. Opsamle empiri om feedback, øvehandlinger og læringsresultater.
8. Starte som modulær monolit med særskilte workers – ikke microservices overalt.

## 2. Logisk arkitektur
```text
Lærerportal / Elevportal
        |
Next.js webklient (nodevisning, referenceafspiller, optagelse)
        |
Fastify API – identitet, autorisation og domæneflows
        |
Pil-domæne: Music Model | Assignments | Practice | Audio Assets
        |                         |
        |                         +--> Reference-lyd / elevoptagelser
        |
Muse bridge / Python runtime --> Muse pipeline
        |                         (Demucs -> Transkun V2 -> PM2S,
        |                          pipeline og output skal verificeres)
        |
Pil: validering og sammenligning med node-/undervisningskontekst
        |
Mistral-adapter <--> Mistral AI (ekstern fortolkning)
        |
Pil Empirical Learning: hændelser, evaluering, videnslag/retrieval
        |
PostgreSQL | Privat objektlager | Jobkø
```

Dette er en logisk målarkitektur, ikke et krav om separate deploybare services fra dag ét.

## 3. Ansvarsdeling
- **Muse lytter:** omsætter elevens lyd til estimerede musikalske events og konfidens.
- **Pil kontekstualiserer:** ejer nodeversion, musikalske ankre, lærerens intention, reference-lyd, øveplan, adgang og pædagogiske regler.
- **Mistral fortolker:** formulerer forklaringer, feedback og forslag ud fra strukturerede observationer og relevant kontekst. Mistral må ikke gætte på, hvad eleven spillede.
- **Pil Empirical Learning evaluerer:** opsamler kvalitetssikrede erfaringer, lærer-/elevvurderinger og senere resultater. Første version anvender et evalueret videnslag/retrieval; automatisk online-læring er ikke en del af MVP.

## 4. Teknologikandidater og komponentplacering
| Område | Kandidat | Status |
|---|---|---|
| Webklient | Next.js + React | Eksisterende skelet |
| Nodevisning | OpenSheetMusicDisplay | Kandidat; kører i browser |
| Backend | Fastify + TypeScript | Eksisterende skelet |
| Database | PostgreSQL + Prisma | Eksisterende skelet |
| Filopbevaring | Privat S3-kompatibelt objektlager | Ikke valgt |
| Lydanalyse | Muse via Python bridge/worker | Central produktkomponent; integration skal valideres |
| Muse-pipeline | Demucs, Transkun V2, PM2S | Pipeline af tre åbne projekter – se [Muse-pipelinen](#5-muse-pipelinen) |
| AI-fortolkning | Mistral AI via adapter | Ekstern service/modelvalg og databehandlerforhold udestår |
| Empiri | Pil-ejet modul og datalag | Skal designes og implementeres |
| Jobkø | PostgreSQL-baseret kø eller Redis/RabbitMQ | Ikke valgt |
| Login | Magic link via e-mail (SMTP) | Implementeret; e-mailleverandør vælges til drift |
| Nodekilde | Musicalion-adapter + direkte MusicXML/MXL | Musicalion-vilkår skal afklares |

## 5. Muse-pipelinen
**Muse er ikke et enkelt eksternt produkt** – det er Pil's navn for den samlede lydanalysepipeline, sammensat af tre åbne projekter. Navnet skal ikke forveksles med MusE-sequenceren (et selvstændigt DAW-projekt, som ikke indgår i Pil).

| Trin | Projekt | Link | Licens (kode) | Rolle |
|---|---|---|---|---|
| 1 (valgfrit) | Demucs | <https://github.com/adefossez/demucs> | MIT | Kildeseparator: fjerner baggrundslyd fra optagelser med støj |
| 2 | Transkun V2 | <https://github.com/Yujia-Yan/Transkun> | MIT | Klavertransskription: lyd → performance-MIDI (kernen i pipelinen) |
| 3 | PM2S | <https://github.com/cheriell/PM2S> | MIT | Performance-MIDI → score-repræsentation (rytmekvantisering, takt/beat), så resultatet kan sammenlignes med nodeversionen |

**Kendte begrænsninger (vigtige):**

- **Demucs er ikke en pålidelig klaverseparator.** Standardmodellerne adskiller vokal/trommer/bas/øvrige instrumenter; den eksperimentelle sekstkildemodel har klaver, men projektets egen dokumentation advarer om, at klaverseparationen ikke fungerer særlig godt. Demucs er derfor et **valgfrit forbehandlingstrin for støjfyldte optagelser** og er markeret eksperimentelt, indtil kvaliteten er dokumenteret på Pil's optagelser. For rene solo-klaveroptagelser springes trin 1 over, og lyden sendes direkte til Transkun.
- **Modelvægte:** alle tre repos er MIT for koden; tilgængelighed og licens for de konkrete modelvægte (især PM2S' checkpoints) verificeres i POC'en.

**Input, output og valideringskrav pr. trin:**

| Trin | Input | Output | Valideringskrav (POC) |
|---|---|---|---|
| Demucs (valgfrit) | WAV/MP3 fra telefon/computer | Klaverstem (16/48 kHz) | Separationskvalitet på reelle børneoptagelser med baggrundsstøj; ellers udelades |
| Transkun V2 | Klaverlyd | Performance-MIDI med estimeret pitch, onset, offset og velocity; standard-MIDI-outputtet indeholder ikke kalibreret konfidens pr. note | Nøjagtighed på børnespil (fejl, langsomt tempo, ujævn timing), på både telefon- og computerlyd; undersøg om modelinterne scores kan give valideret event-usikkerhed |
| PM2S | Performance-MIDI | Separate estimater for beat/downbeat, kvantisering, håndfordeling, toneart og taktart; `convert()` kan skrive en ny kvantiseret score-MIDI | Bevar mapping til de oprindelige Transkun-events; mål beat-/taktkvalitet mod kendt nodegrundlag uden at erstatte rå performance-timing |

Pil ejer konteksten omkring pipelinen: nodeversion, forventede events, passageankre og lærerens intention. Pipelinen producerer kun estimater – aldrig endelige bedømmelser (ADR 0005). Transkun V2's standard-MIDI-output indeholder ikke kalibreret konfidens pr. note; PIL må derfor afstå fra scorealignment, indtil en event-usikkerhedsmetode er valideret. PM2S' kvantiserede output må ikke erstatte de oprindelige performance-tider.

**Verificeret upstream-adfærd (kildekodegennemgang 2026-12-15, ikke lokal kørsel):** Transkun CLI'en `transkun <audioPath> <outPath.mid>` skriver Standard MIDI med note-start/-slut, pitch, velocity og understøttede pedal-CC-events. PM2S læser en onset-sorteret note-sekvens med pitch, onset/varighed i sekunder og velocity; dets processorer estimerer bl.a. beat/downbeat, kvantisering og håndfordeling. `CRNNJointPM2S.convert()` skriver en ny kvantiseret score-MIDI, ikke en event-for-event alignment til PIL's nodeversion. PIL skal bevare en stabil eventliste og ID-mapping gennem PM2S og bevare rå performance-tider til timingmålinger.

Transkun og PM2S har separate Python/PyTorch-afhængigheder. PM2S README angiver Python 3.8/PyTorch 1.12.0 som testet; kompatibilitet med Transkuns runtime er ikke verificeret. PM2S downloader som standard model-checkpoints fra Zenodo, hvis lokale vægte mangler. Produktionsruntime skal pinne versionsnumre og checksums og bruge lokalt tilgængelige vægte – ikke implicitte downloads ved første job. Se den opdaterede [Muse-POC-plan](architecture/muse-poc-plan.md).

Konkret POC-plan med optagematrix, succeskriterier og licenscheckliste til afprøvning på rigtige optagelser: [architecture/muse-poc-plan.md](architecture/muse-poc-plan.md).

## 6. Materialer og lyd
En lektie kan knytte fire særskilte materialetyper sammen:
1. Noder og nodeversion.
2. Undervisningsnoter, markeringer og øveplan.
3. Reference-lyd: lærerindspilning, licenseret/professionel lyd eller genereret lyd.
4. Elevoptagelser til øvning og Muse-analyse.

Reference-lyd og elevoptagelser har forskellige formål, rettigheder, adgangsregler og retention. Binære filer ligger i privat objektlager; PostgreSQL gemmer metadata og relationer. Alignment mellem lydtid og musikalske ankre er eksplicit og kan have usikkerhed.

## 7. Sikkerhed, empiri og databeskyttelse
- Send kun nødvendige, strukturerede data til Mistral; rå lyd sendes ikke til AI-fortolkeren som standard.
- Elevoptagelser er ikke automatisk træningsdata.
- Gem model-, prompt- og pipelineversioner, konfidens og evidensreferencer.
- Empiriske datasæt formålsbegrænses, minimeres og så vidt muligt pseudonymiseres/aggregeres.
- Lærerens vurdering og dokumenterede resultater skal indgå i kvalitetsmåling.
- Rå lyd får særskilt retention; sletning skal omfatte afledte data efter fastlagt politik.
- Afklar dataansvar, behandlingsgrundlag, børneinformation, databehandleraftaler og region før pilot.

## 8. Udviklingsrækkefølge
1. Stabilt node-/undervisningsdomæne og reference-lyd som materiale.
2. Muse proof-of-concept på reelle akustiske og digitale klaveroptagelser.
3. Muse bridge og valideret outputkontrakt.
4. Mistral-adapter med struktureret, evidensbundet output og fallback.
5. Empirisk hændelsesopsamling, lærerfeedback og outcome-evaluering.
6. Retrieval fra kvalitetssikret empirisk videnslag.
7. Først senere: vurdering af kontrolleret modeltilpasning.

Se [containerarkitektur](architecture/container-architecture.md), [system context](architecture/system-context.md), [dataflows](architecture/dataflows.md) og [ADR 0004](ADR/0004-muse-mistral-og-empiri.md).


## 9. Elev- og læreroplevelser samt niveauprogression
Pil har to rollebaserede arbejdsflader på samme domæne og datagrundlag.

### Lærerens arbejdsplads
Læreren skal kunne se elevoversigt, elevens aktuelle niveau og målniveau, status pr. fagområde, aktive lektier og seneste udvikling. Læreren opretter lektier ved at vælge noder/stykker, markere passager, tilføje skalaer/tekniske øvelser, angive tempo og instruktion samt knytte reference-lyd. Lærerens flow skal kunne gennemføres hurtigt og uden dobbeltregistrering.

### Elevens øverum
Eleven lander på dagens øveplan og kan se, hvordan hver opgave bidrager til målet for næste niveau. Nodevisning, reference-lyd, trinvis øveplan, optagelse, elevnoter og vejledende Muse/Pil-feedback samles i samme øveflow. Eleven kan se egen progression pr. fagområde uden at blive mødt af en misvisende samlet karakter.

### Niveauprogression
PianoLevel og LevelArea er produktdata, som Pil ejer. EPTA's offentligt beskrevne otte gradsniveauer er inspiration/reference; Pil kræver ikke EPTA-login, medlemskab, API eller partnerskab. Modellen må ikke fremstilles som officiel EPTA-prøveadministration eller certificering. Se `docs/pedagogy/eight-level-progression.md`.

### Arkitektonisk konsekvens
Niveauer og fagområder er uafhængige af Assignment. En lektie eller PracticeStep kan knyttes til ét eller flere LevelGoals, så samme stykke kan understøtte forskellige læringsmål for forskellige elever.

**Progression har to adskilte statusspor:**
- `AI-progression` er et foreløbigt maskinelt forslag fra Pil/Muse/Mistral baseret på elevens optagelser, strukturerede musikalske observationer, øvehistorik og elevens svar på spørgsmål. Forslaget indeholder evidensreferencer, konfidens/usikkerhed samt model-, prompt- og pipelineversioner.
- `Godkendt progression` er den status, læreren eksplicit har vurderet og godkendt. Det er den eneste progression, elevportalen må præsentere som opnået eller gældende niveau.

Pil gemmer AI-forslag og lærerbeslutninger separat. AI'en kan foreslå, prioritere og forklare; den kan aldrig godkende et læringsmål eller flytte elevens godkendte niveau. Læreren kan godkende, afvise, rette eller bede om mere evidens. En godkendelse registrerer lærer, tidspunkt, omfang og eventuel begrundelse. Elevens visning opdateres først efter lærerens godkendelse.
