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
