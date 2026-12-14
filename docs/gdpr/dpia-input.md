# Input til forudgående konsekvensvurdering (DPIA)

- **Status:** Udkast – struktureret input til den dataansvarliges (kommunens) konsekvensvurdering efter GDPR art. 35. Dokumentet er skrevet af Pil-udvikleren som databehandler og skal gennemgås og udfyldes videre af kommunens databeskyttelsesrådgiver.
- **Hvorfor sandsynligvis påkrævet:** Flere af Datatilsynets kriterier er opfyldt samtidig – *sårbare datasubjekter* (børn), *innovativ teknologi* (AI-vurdering af læringsudbytte) og *data indsamlet i en elevrelation* (lydoptagelser af børns praksis). Se også [risikovurdering.md](risikovurdering.md).

Dette dokument følger art. 35.7's struktur: beskrivelse (a), nødvendighed og proportionalitet (b), risici (c) og foranstaltninger (d) – plus de spørgsmål, som kun kommunen kan besvare.

## 1. Systematisk beskrivelse af den planlagte behandling (art. 35.7.a)

**Formål:** Pil understøtter klaverskoleundervisning: læreren giver lektier og læringsmål, eleven øver og optager sig selv, læreren giver vejledning på optagelserne, og progression mod EPTA-alignede niveauer godkendes af læreren. En senere fase tilføjer AI-baseret analyse af optagelser (Muse) og fortolkning (Mistral) som beslutningsstøtte – aldrig som afgørelse.

**Registrerede:** Elever (børn i piloten) og deres undervisere. Forældremyndighedsindehavere samtykker på elevers vegne i det omfang kommunen beslutter (se spørgsmål i afsnit 5).

**Datakategorier:**

- Identifikation: navn (visningsnavn) og e-mail. Ingen CPR-numre, ingen særlige kategorier efter art. 9.
- Undervisningsdata: lektier, øvetrin, øvesessioner, refleksioner, noter, feedback, læringsmål og progressionsbeslutninger.
- Lydoptagelser: elevens praksisoptagelser og evt. referencelyd, gemt i privat fillagring med servergenererede nøgler.
- Nodefiler: MusicXML/MXL uploadet af stykkets skaber.
- Tekniske logs og auditlog (AuditEvent), herunder log af sletninger og progressionsbeslutninger.

**Behandlingsflow:**

1. Underviser inviterer eleven via e-mail; eleven accepterer og en undervisningsrelation aktiveres (højt én aktiv underviser pr. elev – ADR 0007).
2. Læreren opretter lektier med stykker, øvetrin og passageankre knyttet til læringsmål.
3. Eleven registrerer øvesessioner, sætter flueben på trin, skriver refleksion og uploader lydoptagelser (retention som standard 90 dage).
4. Læreren lytter og giver vejledning – **lærerens vejledning kommer altid før AI** (truffet produktbeslutning).
5. Senere: Muse udtrækker strukturerede observationer af lyden; Mistral fortolker observationerne; eleven/læreren accepterer, justerer eller afviser ethvert forslag, og hver beslutning logges som `EmpiricalEvent`. Rå lyd sendes aldrig til Mistral – kun strukturerede observationer (ADR 0004).
6. Progressionsbeslutninger træffes af læreren og auditlogges.

**Opbevaring:** Lyd slettes automatisk efter `retentionUntil` (standard 90 dage). Eleven kan slette sin konto selv (`DELETE /me`): brugeren anonymiseres, aktive relationer afsluttes, egne lydoptagelser, egne noter og egne hændelser slettes; øvesessioner og underviserens faglige bidrag bevares pseudonymt med ophav (ADR 0007-principperne). Auditlog gemmes som dokumentation.

**Synlighed:** Data er kun synlige for eleven selv og den aktuelle aktive underviser (rollebaseret adgangstjek på alle endpoints). Ingen offentlige eller delte lister; progressionsprocenter vises aldrig til eleven (ADR 0005).

## 2. Nødvendighed og proportionalitet (art. 35.7.b)

- **Lydoptagelserne er nødvendige for kerneformålet:** klaverundervisning uden at høre elevens spil er ikke meningsfuld. Optagelserne er også grundlaget for den vejledning og senere AI-støtte, der erstatter manuel lyttedokumentation. Data-minimering er indbygget: kun elevens egne praksisoptagelser, kort retention, ingen rå lyd til AI.
- **Identifikationsdata er minimal:** navn og e-mail er nødvendige for invitation og adgangsstyring; intet andet indsamles ved tilmelding.
- **Proportionalitet i adgangsmodellen:** højt én aktiv underviser pr. elev, adgang stopper straks ved relationens afslutning, og elevens data kan slettes af eleven selv uden at bede om det.
- **AI er proportional og frivillig:** AI er beslutningsstøtte, der kan slås fra og altid kan tilgås/afvises af mennesker; vurderinger af læringsudbytte er aldrig automatiserede afgørelser. I piloten startes med lærerens vejledning alene.
- **Ingen dækkende overvågning:** optagelse sker kun ved elevens aktive handling, til undervisningsbrug, med retention og sletning.

## 3. Risici (art. 35.7.c)

Den fulde risikoanalyse findes i [risikovurdering.md](risikovurdering.md) (12 risici med sandsynlighed, konsekvens og afbødninger). De tre vigtigste for DPIA'en:

1. **Samtykke fra børn under 13 uden forældremyndighedsindehaverens samtykke** – højeste rest-risiko indtil kommunen har besluttet onboarding-flowet (risiko 8).
2. **Uvedkommende adgang til børns lydoptagelser** – afbødt af privat fillagring og adgangsstyring; resthandling er TLS og kryptering under hvile (risiko 1).
3. **AI-behandling ud over det nødvendige / upassende vurdering af et barn** – afbødt af kun strukturerede observationer, menneskelig godkendelse af alle forslag og auditlog; resthandling er AI-forordningsvurderingen (risiko 5).

## 4. Foranstaltninger (art. 35.7.d)

**Indbygget i Pil i dag:**

- Rollebaseret adgang via undervisningsrelationer; højt én aktiv underviser pr. elev håndhævet i databasen (ADR 0007).
- Kortlevet JWT (12 timer), rate limiting, sikkerhedsheaders, afvisning af ikke-`ACTIVE` brugere.
- Privat fillagring til lyd og noder med servergenererede nøgler; aldrig statisk webindhold.
- Retention på lyd (standard 90 dage) med automatisk purge-script.
- Self-service sletning (`DELETE /me`) med anonymisering og auditlog.
- Auditlog for progressionsbeslutninger og konto-sletninger.
- Rå lyd deles aldrig med Mistral; AI-forslag accepteres/justeres/afvises af mennesker med fuld logning.
- Musiker-forankrede passageankre (ADR 0003) i stedet for skærmbilleder/pixel-koordinater.

**Planlagt før pilot:**

- Onboarding-flow med forældresamtykke (kommunal beslutning + teknisk flow).
- TLS og kryptering under hvile ved valg af hosting og objektlager.
- Driftsovervågning, logning og backup-strategi med tilsvarende retention (færdiggørelseslisten: "Drift").
- Magic link-login med engangstokens og HttpOnly-cookie (`pil.token`) i stedet for localStorage (Uni-Login er et muligt fremtidigt valg).
- Databehandleraftale og underdatabehandlerliste på plads og underskrevet.

## 5. Spørgsmål, kun kommunen kan besvare

Disse skal besvares af kommunens databeskyttelsesrådgiver, før DPIA'en kan færdiggøres:

1. **Dataansvarlig og retsgrundlag:** Er kommunen formel dataansvarlig, og hvilket retsgrundlag vælges – art. 6.1(e) (offentlig opgave) og/eller art. 6.1(a) (samtykke) for de enkelte datakategorier?
2. **Alder og onboarding:** Hvordan sikres forældresamtykke for elever under 13 – gennem musikskolens eksisterende tilmelding, eller kræves et samtykke-trin i Pil?
3. **Hosting:** Må Pil hostes i EU/EØS hos leverandør efter kommunens valg (se [underdatabehandlere.md](underdatabehandlere.md)), og kræver kommunen hostet hos en af dens egne rammeaftaleleverandører?
4. **DPIA-procedure:** Har kommunen en DPIA-skabelon og en art. 36-procedure (forudgående konsultation hos Datatilsynet), der skal følges – og skal Pil's AI-vurdering behandles i samme dokument?
5. **Forældremateriale:** Hvem udarbejder informationsmaterialet til forældre og elever, og skal det godkendes af kommunen?
6. **Opbevaringsfrister:** Gælder kommunens opbevarings- og sletteregler for musikskolens elevdata også for Pil's data (øvesessioner, optagelser, auditlog), og med hvilke frister?
