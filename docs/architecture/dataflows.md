# Dataflows – noder, reference-lyd, elevoptagelse og empiri

## 1. Lærer opretter lektie

1. Læreren vælger en nodeversion fra godkendt kilde eller importerer MusicXML/MXL/PDF.
2. Pil bevarer originalfilen og opretter/tilknytter normaliseret musikalsk struktur.
3. Læreren markerer passager med versionsbundne musikalske ankre og tilføjer hånd, tempo, instruktion og øvemål.
4. Læreren tilknytter én eller flere reference-lydfiler: egen indspilning, licenseret/professionel lyd eller genereret lyd fra MIDI/MusicXML.
5. Pil gemmer metadata og adgangsrelationer; binære filer ligger i privat objektlager.
6. Eleven får adgang via lektien og aktiv undervisningsrelation.

## 2. Elev lytter og øver

- Eleven kan afspille hele referenceindspilningen eller en passage.
- Hvis der findes tids-/nodealignment, kan afspilning synkroniseres med noder og passageankre.
- Tempoændring, loop og separate håndspor tilbydes kun, når lydkilden teknisk og rettighedsmæssigt tillader det.
- Referencefilen ændres ikke; afspilningsindstillinger gemmes som brugerpræferencer, ikke som en ny original.

## 3. Elevoptagelse → Muse → Mistral → feedback

1. Eleven optager eller uploader en øvepassage. Pil kontrollerer filtype, størrelse, rettighed/formål og adgang.
2. Lydfilen gemmes privat og knyttes til elev, lektie, nodeversion og eventuelt passageanker.
3. Pil opretter et analysejob med begrænset input og jobstatus.
4. Muse behandler lyd og returnerer strukturerede events, fx pitch, onset, offset, velocity, hånd/stemme-estimat og konfidens. Den faktiske outputkontrakt skal verificeres med Muse.
5. Pil validerer Muse-resultatet og sammenholder det med den forventede nodepassage, tempo og lærerens instruktion.
6. Pil udvælger relevante observationer og sender en dataminimeret kontekst gennem Mistral-adapteren.
7. Mistral returnerer et struktureret forslag til forklaring/feedback. Pil validerer format, evidensreferencer og sikkerhed, før feedback eventuelt vises.
8. Usikre resultater giver ingen kategorisk vurdering; Pil kan bede eleven optage igen eller vise, at analysen ikke kunne afgøres.

## 4. Empirisk læringsloop

Pil registrerer ikke kun AI-svaret, men også forløbet omkring det:

- Hvilken udfordring og passage var i fokus?
- Hvilke observationer og konfidensniveauer kom fra Muse?
- Hvilken model-/promptversion producerede fortolkningen?
- Hvilket feedbackforslag blev vist?
- Blev det accepteret, afvist eller ændret af lærer/elev?
- Hvilken øvehandling fulgte?
- Hvilket resultat kunne observeres ved senere forsøg eller lærerens vurdering?

Empiriske data behandles med pseudonymisering, formålsbegrænsning, adgangskontrol og retention. Elevens lyd er ikke automatisk træningsdata. Pil skal kunne fungere med aggregeret/anonymiseret viden, og rå optagelser skal have særskilt kort retention.

## 5. Kontrolleret forbedring af Mistral-fortolkning

Første fase er evalueret retrieval: Mistral får relevante, kvalitetssikrede mønstre og undervisningseksempler fra Pils empiriske videnslag. Pil måler kvaliteten af svar mod lærerfeedback og dokumenterede elevresultater.

Senere kan Pil undersøge finjustering eller anden modeltilpasning. Det kræver et særskilt datasæt, dokumenteret lovligt grundlag, kvalitetskontrol, evaluering mod holdout-data og en godkendelsesproces. Modellen må ikke selv ændre sin produktionsadfærd ud fra enkelte elevsessioner.

## 6. Fejl og fallback

- Muse-job fejler: vis status og tilbyd ny optagelse; ingen AI-vurdering uden analysegrundlag.
- Mistral er utilgængelig: gem Muse-observationerne sikkert og udsæt fortolkning; kernefunktionerne i Pil fortsætter.
- Reference-lyd mangler: noder og instruktioner fungerer fortsat.
- Alignment er usikker: afspil hele filen eller passage manuelt; foregiv ikke præcis synkronisering.
