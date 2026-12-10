# ADR 0006 – Datamodel og API for lærer-godkendt progression

- **Status:** Accepteret implementeringsbeslutning
- **Dato:** 2026-12-08

## Kontekst
Pil skal kunne bruge elevens øveaktivitet, elevsvar og musikalske observationer som evidens for AI-assisteret progressionsvurdering. Den gældende progression må fortsat kun ændres ved en eksplicit lærerbeslutning.

## Beslutning
- Pils otte niveauer, fagområder og læringsmål modelleres som PianoLevel, LevelArea og LevelGoal.
- En StudentLevelProfile knytter elevens niveau og målniveau til en aktiv TeachingRelationship.
- ProgressEvidence indeholder metadata og referencer til evidens. Selve lydfilen gemmes ikke i PostgreSQL; storageKey peger på et separat privat objektlager.
- AiProgressAssessment gemmer AI'ens foreløbige forslag, rationale, usikkerhed, konfidens samt provider-, model-, prompt- og pipelineversioner.
- TeacherProgressDecision er en separat beslutningshistorik. Kun lærerens beslutninger må opdatere StudentAreaProgress.
- Elevens læseprojektion returnerer kun den godkendte progressionsstatus. Lærerens projektion kan indeholde AI-vurderinger, evidens og beslutningshistorik.
- API-ruter modtager en autentificeringsfunktion som dependency. Brugeridentitet må komme fra en betroet loginintegration – aldrig fra et frit klientparameter eller en header, klienten selv kan vælge.
- AI har ingen route til at oprette TeacherProgressDecision.

## Sikkerhedsinvarianter
1. Eleven kan kun læse sin egen progression.
2. Læreren kan kun læse og beslutte progression for en elev med en aktiv undervisningsrelation.
3. En AI-vurdering ændrer aldrig elevens godkendte status.
4. En lærerbeslutning og den tilsvarende opdatering af StudentAreaProgress sker i samme databasetransaktion.
5. Evidens og AI-vurderinger knyttes til elevens progressionsprofil; en lærer kan ikke referere til en anden elevs evidens eller et forslag for et andet mål.

## Afgrænsning
Denne leverance indeholder Prisma-schema, PostgreSQL-migration, API-ruter, et Prisma-repository og route-tests. Den eksisterende server har endnu ikke en loginintegration, og ruterne skal derfor først aktiveres ved at injicere en betroet authenticator og Prisma-repository. Der er endnu ikke seedet et fuldt pædagogisk katalog med konkrete læringsmål, og ingen AI-/Muse-integration er aktiveret.
