# ADR 0007 – Én aktiv underviser pr. elev

- **Status:** Accepteret produkt- og arkitekturprincip
- **Dato:** 2026-12-14

## Kontekst
Pil skal kunne følge en elev gennem hele læringsforløbet – også når eleven skifter underviser. Hvis en elev kan have flere samtidige undervisere, bliver det uklart, hvem der har ansvaret for elevens progression, hvem der godkender læringsmål, og hvilke tal og vurderinger eleven ser.

## Beslutning
**Eleven har højst én aktiv underviserrelation ad gangen, og reglen håndhæves i databasen.**

Principper for ejerskab og adgang:

1. Eleven har én permanent læringsprofil.
2. Eleven har højst én aktiv underviserrelation.
3. Eleven kan afslutte relationen og invitere en ny underviser.
4. En ny underviser får adgang til elevens historik først efter elevens eksplicitte godkendelse via `AccessGrant`.
5. Den tidligere underviser mister adgangen til elevens aktive profil, når relationen afsluttes.
6. Den tidligere undervisers egne faglige bidrag og dokumentation bevares efter gældende opbevarings- og databeskyttelsesregler.
7. Alle historiske bidrag beholder deres oprindelige ophav (`createdById`/`authorId` m.v.). En ny underviser kan aldrig overtage æren eller ansvaret for tidligere vurderinger.

Relationens livscyklus: **Ingen → Invitation (PENDING) → Aktiv (ACTIVE) → Afsluttet (ENDED/REVOKED) →** ny invitation. Eleven accepterer invitationen; eleven eller underviseren afslutter relationen.

## Konsekvenser
- Databasen håndhæver reglen med et delvist unikt indeks: højst én `TeachingRelationship` med `status = 'ACTIVE'` pr. `studentId` (migration `20261215130000_single_active_teacher`; delvist unikke indekser kan ikke udtrykkes i Prisma-schemat og bevares i migrationsfilerne).
- `POST /relationships` afviser en invitation, hvis eleven allerede har en aktiv underviser (409), og `POST /relationships/:id/accept` afviser accept, hvis en anden relation er aktiv – også ved samtidige kald, hvor databasen udløser begrænsningen (unikhedskonflikt → 409).
- Elevens vedvarende læringsdata, underviserens historiske faglige bidrag og den aktuelle undervisers adgang holdes adskilt: adgangsstyring går altid gennem relationens status, og historiske bidrag ændres ikke, når en relation afsluttes.
- Historikadgang for en ny underviser er implementeret som en separat `AccessGrant`-arbejdsgang: relationen kan aktiveres, men historikadgangen er først aktiv efter elevens godkendelse; eleven kan senere tilbagekalde den. Se [access-grant-routes.ts](../../apps/api/src/routes/access-grant-routes.ts) og elevens [øverum](../../apps/web/app/student/page.tsx).

## Lærerlaget ved relationsafslutning

Score-lagene ([osmd-online-score-platform.md](../architecture/osmd-online-score-platform.md)) er lektie-scoped overlays over det uforanderlige nodegrundlag (`ScoreLayer` med `ScoreLayerKind.TEACHER`/`STUDENT`). Sådan forholder de sig til en afsluttet relation:

1. **Lærerlaget er underviserens faglige bidrag og bevares.** Revisioner af lærerlaget slettes eller ændres ikke, når relationen afsluttes (princip 6 og 7). Hver revision bevarer sit ophav via `createdById`, så det altid kan ses, hvem der har skrevet hvad.
2. **Skriveadgangen forsvinder straks.** Kun en underviser med `status = ACTIVE` på lektiens relation kan oprette revisioner og forslag. Ved ENDED/REVOKED mister den tidligere underviser skriveadgangen omgående (princip 5).
3. **Læseadgangen følger lektiehistorikkens regel.** Eleven bevarer adgang til alle sine lektiers lag – også efter et underviserskifte. Den tidligere underviser mister læseadgangen, medmindre eleven har givet historikadgang via `AccessGrant`. En ny underviser kan dermed se tidligere lærerlags-bidrag – men først efter elevens godkendelse, og altid med bevaret ophav (princip 4 og 7).

## GDPR på elevlagets revisionshistorik

1. **Elevlaget er elevens personoplysninger.** Revisioner af elevlaget (`ScoreLayerRevision.content`) kan indeholde rettelser, øveinstruktioner og notater med personlige vurderinger, og lærerforslag og elevens accept/afvisning er ligeledes knyttet til personen. Revisionshistorikken behandles derfor som en del af elevens læringsdata og følger elevens permanente profil (princip 1) – ikke undervisningsrelationen.
2. **Ophav og godkendelse indgår i historikken.** Accepterede lærerforslag indgår i elevlaget med registreret ophav og elevens eksplicitte godkendelse; afviste forslag gemmes kun som beslutningshistorik med aktør og tidspunkt. Intet af det tilskrives en senere underviser.
3. **Sletning omfatter elevlaget.** Self-service-sletningen (`DELETE /me`) sletter elevlaget med dets revisioner og lærerforslag – samt analysejobs, der peger på elevlagsrevisioner – sammen med notater, lyd, empiriske events, login-tokens og `AccessGrant`, og anonymiserer brugeren. Underviserens eget lærerlag bevares med ophav (princip 6 og 7). Derudover kan en valgfri retention sættes med `SCORE_LAYER_RETENTION_DAYS`: purge-jobbet (`pnpm --filter @pil/api purge:retention`) sletter da elevlag, hvis `retentionUntil` er passeret; uden variablen bevares historikken. Kravet er ført ind i [docs/gdpr/README.md](../gdpr/README.md).
