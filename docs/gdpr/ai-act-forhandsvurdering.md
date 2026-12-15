# AI Act: forhåndsvurdering af pil

Status: Forhåndsvurdering (ikke-juridisk rådgivning) – skal afklares med juridisk
rådgivning i fællesskab med kommunen, senest før kravene træder i kraft.

## Hvad spørgsmålet er

Pil bruger AI to steder: Muse-lydanalyse (observationer af elevens spil) og
Mistral-fortolkning (strukturerede forslag til læreren). Spørgsmålet er, om dette
er **højrisiko-AI efter AI-forordningens bilag III, punkt 3(a)** – AI-systemer,
der bruges til at vurdere læringsudbytte på uddannelsesinstitutioner – og i så
fald, hvilke krav der gælder.

## Vurdering

- Bilag III, 3(a) omfatter AI-systemer, der anvendes til at evaluere
  læringsudbyttet hos elever på uddannelsesinstitutioner. Pil's
  AI-forslag til progression er tæt på dette kernescenarie.
- **Afbødende forhold:** Pil's AI producerer kun beslutningsstøtte. Lærerens
  godkendelse er altid den endelige afgørelse (ADR 0005), AI-forslag skal
  udtrykkeligt accepteres/justeres/afvises af den aktive underviser, og eleven
  ser aldrig ubehandlede forslag. Det svækker dog ikke nødvendigvis selve
  klassificeringen – fordi systemet bruges til at vurdere læringsudbytte, er det
  formentlig omfattet, men de menneskelige foranstaltninger indfrier en del af
  kravene.
- **Åbent punkt for juristerne:** Om en kommunal musikskole er "uddannelses-
  institution" i forordningens forstand, og om pilotens omfang udløser
  kravene allerede nu. Kravene gælder efter den nuværende tidsplan fra
  **2. december 2027** (Digital Omnibus har foreslået justeringer – hold øje).

## Krav, hvis systemet er højrisiko (art. 9–17, 26, 27 m.fl.)

| Krav | Status i pil i dag |
| --- | --- |
| Menneskelig kontrol/tilsyn (art. 14) | ✅ Indbygget: lærerens godkendelse er altid endelig; hvert forslag kræver aktiv handling |
| Logning og sporbarhed (art. 12) | ⚠️ Delvist: `AuditEvent` for beslutninger, `EmpiricalEvent` med model- og promptversion; **ingen separat driftslog for AI-kald** |
| Teknisk dokumentation (art. 11) | ❌ Mangler: dokumentationsmappe med formål, model, træningsdata-kilder, begrænsninger |
| Datasynlighed/repræsentativitet (art. 10) | ✅ Ingen egen træning; kun eksterne modeller (Mistral) med fast prompt |
| Instruktioner til brugere (art. 13) | ⚠️ Delvist: reglerne for AI-forslag er dokumenteret i README, men ikke som brugerinstruktioner |
| Nøjagtighed/robusthed (art. 15) | ✅ Delvist: adapteren validerer output og falder tilbage til FAILED efter to forsøg |
| Registrering i EU-databasen (art. 71) | ❌ Ikke relevant endnu (vedkommende driftsstart) |

## Hvad vi skal gøre, uafhængigt af den endelige klassificering

Disse tiltag er fornuftige alligevel og lave at bygge fra start:

1. **Dokumentationsmappe for AI-funktionen** (`docs/ai/`): formål, modelversion,
   promptversion, begrænsninger, kendte fejltilstande, menneskelig kontrol.
2. **Driftslog af AI-kald**: hvilket job, hvilken model, hvilket svarresultat
   (COMPLETED/FAILED) – uden elevindhold i loggen.
3. **Klargør brugerinstruktioner** til lærere om, hvad AI-forslag er og ikke er.
4. **Hold underdatabehandler-listen ajour** med Mistral som AI-processor
   (se `underdatabehandlere.md`).

## Beslutningspunkter for den juridiske afklaring

1. Er musikskolen/kommunen omfattet af bilag III, 3(a) for denne brug?
2. Gælder kravene for piloten, eller først ved bredere udrulning?
3. Skal pil registreres som højrisiko-system (producent-rolle), eller er
   kommunen "deployer" og pil "provider" – og hvem bærer hvilke pligter?
4. Skal dokumentationspotten tilpasses, hvis kravene udskydes/justeres af
   Digital Omnibus?

> **Disclaimer:** Dette er en teknisk forhåndsvurdering lavet af udvikleren, ikke
> juridisk rådgivning. Klassificering og pligter afklares med jurist i fællesskab
> med kommunen.
