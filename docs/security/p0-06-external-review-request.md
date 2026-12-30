# P0-06 – anmodning om uafhængig ekstern sikkerhedsreview

**Status:** Internt udkast til godkendelse – ikke sendt til en ekstern reviewer.  
**Dato:** 30. december 2026  
**Gennemgået commit:** `4e3878eb0047ae050514c3d5d17a7a4dd0541761` (`main`, merge af #428)  
**Formål:** Få en uafhængig vurdering af tenant-isolation og adgangskontrol, før der bruges rigtige elev- og børnedata i piloten.

## Afgrænsning og sikkerhed

Dette dokument er en review-bestilling, ikke en penetrationstest, produktionsgodkendelse eller juridisk vurdering. Der skal kun bruges syntetiske testdata og testmiljøer. Der må ikke udleveres credentials, storage keys, rigtige elevoptagelser eller produktionsdata som led i reviewet.

Den eksterne reviewer bedes være uafhængig af udviklingen og dokumentere egne fund, reproduktionstrin og en eksplicit anbefaling til P0-06.

## Implementerede kontroller og testbeviser

Følgende kontroller findes i koden og regressionstests:

- Organisationsadministratoradgang udledes af aktive, organisationsafgrænsede `ORGANIZATION_ADMIN`-medlemskaber.
- Lærer-/elevrelationer, historikgrants, private lydaktiver, analysejobs, feedback, scorelag og organisationsdata har route-specifik adgangskontrol.
- `apps/api/src/tenant-isolation.postgres.integration.test.ts` dækker fremmed-ID-adgang, filadgang, relationafslutning, grant-revocation og en række deterministiske race-forhold mod PostgreSQL.
- `apps/api/src/organization-admin-race.postgres.integration.test.ts` dækker samtidig medlemskabsrevocation under organisations-PATCH samt invitations-oprettelse og -tilbagekaldelse. Racerne reproducerede usikre writes før fix i #428 og verificerer nu afvist write og fravær af audit-hændelse.
- Organisations-PATCH samt invitations-oprettelse og -tilbagekaldelse genkontrollerer det aktive administrator-medlemskab inde i serializable-transaktioner.

## Verifikationskommandoer

Følgende kommandoer er kørt mod den nævnte kode:

```bash
CI=true pnpm --filter @pil/api test
pnpm --filter @pil/api typecheck
pnpm lint
```

Resultat: **242 API-tests bestået**, typecheck og lint uden fejl. Databasetests kører mod embedded PostgreSQL i CI-miljøet.

## Områder reviewer bedes undersøge

1. **BOLA/IDOR på tværs af API'et:** Prøv lærer A mod elev B's opgaver, optagelser, analysejobs, feedback, journal og scorelag; elev A mod elev B's ressourcer; organisationsadministrator A mod organisation B's medlemmer, invitationer, relationer og audit. Manipulér ID'er i path, query og request body.
2. **Samtidighed og tilbagekaldelse:** Test parallelle requests omkring medlemskabsdeaktivering, brugersletning, grant-revocation, relationsafslutning, AI-beslutning og scorelag-revision. Kontroller at autorisation ikke alene bygger på en forældet læsning.
3. **Objektlager:** Hvis et testmiljø med det valgte private bucket er tilgængeligt, verificér at anonym GET/LIST er afvist, at API/worker/retention kun har nødvendige rettigheder, og at kendte keys/asset-ID'er stadig kræver API-autorisation. Ellers markér dette som ikke testet.
4. **Log- og fejludslip:** Kontrollér at credentials, storage keys og følsomt indhold ikke eksponeres i logs, fejl eller audit-svar.

## Åbne gates – ikke dækket af dette udkast

- Systematisk dækning af medlemskabsdeaktivering og brugersletning på samtlige følsomme routes.
- Validering af det faktiske produktionsvalgte objektlager, bucket-policy og IAM-roller.
- Den uafhængige eksterne sikkerhedsreview selv; denne bestilling erstatter den ikke.
- Reel Muse-validering og produktionsaccept er separate P0-gates og indgår ikke i denne review.

## Ønsket reviewer-output

Bed reviewer om et skriftligt notat med:

- omfang, commit og testmiljø
- fund med alvorlighed, reproductionstrin og bevis
- afvigelser fra de forventede adgangsregler
- anbefaling til afhjælpning og en eksplicit go/no-go-vurdering for P0-06

P0-06 må først lukkes, når revieweren har gennemgået resultaterne, og de resterende tekniske og organisatoriske gates er dokumenteret som bestået.
