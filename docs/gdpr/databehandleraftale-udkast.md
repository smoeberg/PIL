# Databehandleraftale (udkast)

- **Status:** Udkast til afstemning med kommunen og dens jurister
- **Part:** [Den kommunale musikskole] (dataansvarlig) og [Pil-leverandøren] (databehandler)
- **Genstand:** Behandling af personoplysninger om elever og undervisere i forbindelse med klaverundervisning, øveflow, progression og lydanalyse i Pil

> Udkastet er skrevet ud fra GDPR art. 28 og er bevidst konkret om Pil's behandling, så kommunens rådgiver hurtigt kan se, **hvad** der behandles, **hvorfor** og **hvordan** det beskyttes. Firkantede parenteser markerer ting, der skal udfyldes/afgøres.

## 1. Behandlingens genstand og varighed

1.1. Databehandleren leverer platformen Pil: administration af lærer-elev-relationer, lektier, øvesessioner, noter, feedback, progression efter niveaumål, upload og afspilning af lydoptagelser og nodefiler samt (når aktiveret) AI-understøttet analyse af elevers optagelser.

1.2. Behandlingen varer fra pilotens start og indtil aftalen opsiges eller data returneres/slettes jf. § 8.

## 2. Kategorier af registrerede og personoplysninger

2.1. **Registrerede:** elever (typisk mindreårige, børn), forældre/forældremyndighedsindehavere (kontakt i det omfang kommunen anvender det), undervisere og evt. kommunale administratorer.

2.2. **Kategorier af oplysninger:**

- Identifikations- og kontaktoplysninger: navn (visningsnavn), e-mail (unik login-identifikator).
- Undervisningsdata: lektier, øvetrin, øvesessioner, refleksioner, noter, feedback, godkendte læringsmål og niveauprogression.
- **Lydoptagelser** af elevens spil (elevoptagelser og underviserens referencelyd) med rettighedsstatus, delingsomfang og retentionstidspunkt.
- Nodefiler (MusicXML/MXL) med rettighedsstatus.
- Tekniske logs og auditlog-hændelser (fx godkendte progressionstrin, konto-sletninger).

2.3. Platformen behandler **ikke** personnummer, CPR, helbredsoplysninger eller andre særlige kategorier efter GDPR art. 9. Fritekstfelter (refleksioner, noter, feedback) må af registrerede ikke udfyldes med sådanne oplysninger; dette fremgår af brugervejledningen.

## 3. Behandlingens formål og retsgrundlag

3.1. Formål: at understøtte klaverundervisningen – planlægning, øveflow, progression efter [EPTA-afstemt] niveaumodel, dokumentation og (når aktiveret) AI-understøttet vejledning til eleven og underviseren.

3.2. Retsgrundlag påhæfter dataansvarlig; forventet: art. 6.1(e) (offentlig myndigheds opgave – undervisningsoplægget) og/eller art. 6.1(a) (samtykke), herunder samtykke fra forældremyndighedsindehaver for elever under 13 år. **Dette afsnit besluttes af kommunen.**

## 4. Databehandlerens forpligtelser

4.1. Behandlingen sker kun efter dataansvarligens dokumenterede instrukser, herunder denne aftale.

4.2. Fortrolighed: alle med adgang er bundet af tavshedspligt.

4.3. Sikkerhedsforanstaltninger (dokumenteret i [risikovurderingen](risikovurdering.md)) omfatter blandt andet:

- Rollebaseret adgangskontrol koblet til undervisningsrelationer; højst én aktiv underviser pr. elev håndhævet i databasen.
- Kortlevet login (12 timer), rate limiting, sikkerhedsheaders, afvisning af deaktiverede konti.
- Privat fillagring for lyd og noder: filer serveres kun efter adgangskontrol, aldrig som offentligt webindhold; nøgler genereres af serveren, ikke af filnavne.
- Retention: lydoptagelser slettes automatisk efter [90] dage (konfigurerbart), medmindre de slettes før.
- Self-service sletning af konto med anonymisering og auditlog.
- Auditlog for progressionsbeslutninger og kontoændringer.
- Kryptering under transport (TLS [version]) og [under hvile – afgøres med driftsvalget].

4.4. Underdatabehandlere kun iht. § 6 og den aktuelle [underdatabehandlerliste](underdatabehandlere.md).

4.5. Dataansvarlige registers opdateres fortløbende; teknisk dokumentation (denne kodebase og dens ADR'er) er en del af grundlaget for art. 30-dokumentationen.

4.6. Databehandleren underretter dataansvarlig uden ugrundet udløb efter at være blevet klar over en persondatabrud og medvirker til anmeldelse efter art. 33/34.

4.7. Databehandleren bistår med art. 32–36 (sikkerhed, brud, DPIA, forudgående konsultation) og art. 15–22 (registreredes rettigheder). Self-service-sletning og adgang via egne profiler indfrielses teknisk af platformen; øvrige sager bistås manuelt.

## 5. Overførsel til tredjelande

5.1. [Afhængigt af driftsvalg:] Hosting sker i EU/EØS. [Hvis Mistral API bruges:] fortolkning af **strukturerede observationer** (ikke rå lyd, ikke fritekst-refleksioner) kan ske via Mistral AI; dataoverførslen er dækket af [Mistrals EU-dataservice/adekvat enhed] og dokumenteret på underdatabehandlerlisten. **Rå lydoptagelser overføres aldrig til AI-tjenester** uden fornyet skriftlig aftale med dataansvarlig.

## 6. Underdatabehandlere

6.1. Databehandleren må kun anvende underdatabehandlere på den af dataansvarlig godkendte liste (bilag A / [underdatabehandlere.md](underdatabehandlere.md)). Væsentlige ændringer varsles med mindst [30] dage, og dataansvarlig kan gøre indsigelse.

## 7. Kontrol og revision

7.1. Databehandleren pålægger dataansvarlig indsigt i: kildekoden (repoet), auditlogs, underdatabehandlerliste og driftsdokumentation. [Uddybende revisionsret aftales.]

## 8. Ophør og datas skæbne

8.1. Ved aftalens ophør returneres eller slettes personoplysninger efter dataansvarligens valg, herunder lyd- og nodefiler, databaseindhold og backup.

8.2. Platformens indbyggede sletningsmodel (anonymisering af bruger, sletning af lyd og elevnoter, pseudonym bevarelse af øvehistorik og underviserbidrag med bevaret ophav) er beskrevet i README og kan anvendes løbende ved elevers udtræden.

## 9. Signaturer

| [Den kommunale musikskole] | [Pil-leverandøren] |
| --- | --- |
| Dato/sted: | Dato/sted: |
| Navn/rolle: | Navn/rolle: |
