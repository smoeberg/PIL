# Organisationsinvitationer og rolleafgrænsning

**Status:** Foreslået implementeringsbeslutning  
**Dato:** 15. december 2026  
**Omfang:** Organisationsadministratorens invitation af nye og eksisterende brugere

## Problem

PIL har to forskellige rollefelter:

- `User.role` er brugerens globale kontorolle. Den returneres af `GET /me`, styrer portalrouting og bruges af rolle-gates.
- `Membership.role` er brugerens rolle i én bestemt organisation.

De to felter er ikke udskiftelige. Den nuværende login- og portalmodel understøtter én global rolle pr. konto. En organisationsadministrator må derfor ikke ændre en eksisterende brugers `User.role` for at få en invitation til at passe. En sådan ændring kan påvirke brugerens adgang uden for organisationen.

Den nuværende `POST /relationships` er desuden en lærer-elev-invitation, ikke en organisationsinvitation. Den må ikke genbruges som medlemsinvitation: den opretter en undervisningsrelation og en invitation-email-outbox med andre rettigheder og livscyklus.

## Beslutning for første implementering

1. Organisationsinvitationer er selvstændige ressourcer med et eksplicit `organizationId`, e-mailadresse, inviterende administrator, ønsket organisationsrolle, status, udløbstidspunkt og sikker engangstoken-hash.
2. Tilladte invitationsroller er `TEACHER`, `STUDENT` og `ORGANIZATION_ADMIN`. `PIL_ADMIN` kan aldrig tildeles via en organisationsinvitation.
3. En invitation til en e-mail uden eksisterende konto må oprette kontoen ved accept – ikke blot ved at sende invitationen. Kontoens første globale rolle sættes da til invitationens rolle, og medlemskabet aktiveres først efter verificeret accept.
4. Hvis e-mailen allerede tilhører en konto, skal invitationens rolle matche kontoens eksisterende `User.role`. Ellers afvises invitationen med en konflikt, og den globale rolle ændres ikke. Understøttelse af flere aktive roller på samme konto kræver en separat arkitekturændring.
5. Accept kræver en gyldig, ubenyttet, ikke-udløbet invitation og bekræftelse af samme e-mailadresse. Token lagres kun som hash. Accept, oprettelse/aktivering af medlemskab og audit-event udføres atomisk.
6. Invitationer kan tilbagekaldes af en aktiv administrator i den samme organisation. Tilbagekaldelse og accept skal konkurrere atomisk, så en tilbagekaldt invitation ikke kan indløses.
7. Alle opslag og mutationer skal først kontrollere, at aktøren både har global rollen `ORGANIZATION_ADMIN` og et aktivt `ORGANIZATION_ADMIN`-medlemskab i den konkrete organisation.
8. Audit-event skal indeholde handling, organisation, invitation/medlemskab, aktør og tidspunkt. Audit-metadata må ikke indeholde invitationstoken eller andre hemmeligheder.

## Sikkerheds- og produktgrænser

- Et medlemskab giver ikke adgang til elevoptagelser, private noter, feedbackindhold eller lærerens private undervisningsnoter.
- En organisationsinvitation opretter ikke automatisk en `TeachingRelationship`. Lærer-elev-forbindelsen er fortsat et særskilt flow, hvor eleven accepterer.
- En organisation kan ikke invitere eller oprette en `PIL_ADMIN`.
- At invitationen er sendt er ikke det samme som, at modtageren har accepteret den.
- Der skal være særskilt status for invitation og e-maillevering; mailfejl må ikke aktivere et medlemskab.
- E-mail skal leveres via en vedvarende outbox/worker med retries, ikke ved at gøre HTTP-requestens succes afhængig af SMTP.

## Nødvendige leverancer

### Datamodel og API
- `OrganizationInvitation` med hashed token, e-mail, rolle, status, udløb, inviterende administrator og organisation.
- Outbox til invitationse-mail med lease, retries og idempotent afsendelse.
- Opret/list/tilbagekald invitationsendpoints, alle organisation-scoped.
- Acceptendpoint med tokenvalidering, verificeret e-mail og atomisk medlemskabsaktivering.
- Audit-events for oprettelse, afsendelse, accept og tilbagekaldelse.

### GUI
- Medlemsoversigt med aktive medlemskaber og invitationer separat.
- Invitation med e-mail og rolle.
- Leveringsstatus, udløb og tilbagekaldelse.
- Acceptside for inviterede personer uden konto samt eksisterende brugere.
- Fejl-, tom-, ventende- og successtatus.

### Tests
- Uautoriseret og forkert rolle får afslag.
- Administrator fra organisation A kan ikke se, invitere i eller tilbagekalde i organisation B.
- `PIL_ADMIN` kan ikke tildeles.
- Eksisterende brugers globale rolle ændres aldrig.
- Eksisterende konto med rolle-mismatch afvises.
- Ny konto oprettes først ved accept og får kun invitationens første rolle.
- Token er engangsbrug, hash-lagret og udløber.
- Samtidig accept/tilbagekaldelse kan ikke aktivere et tilbagekaldt medlemskab.
- Audit indeholder ikke token eller private læringsdata.

## Senere arkitekturarbejde

Hvis PIL skal understøtte, at én konto samtidig er eksempelvis underviser i én organisation, elev i en anden og organisationsadministrator i en tredje, skal portalens aktive rolle/organisation vælges eksplicit og valideres mod aktive medlemskaber på serveren. Det kræver ændringer i session-/JWT-kontrakt, `GET /me`, portalrouting og de rollebeskyttede API-ruter. Det må ikke løses ved at overskrive `User.role` ved invitation.

## Nuværende kodegrundlag

- `packages/database/prisma/schema.prisma`: `User.role` og `Membership.role`.
- `apps/api/src/routes/me-routes.ts`: `GET /me` returnerer global `User.role`.
- `apps/web/lib/auth.ts`: portal-gates bruger den globale rolle.
- `apps/api/src/routes/relationship-routes.ts`: eksisterende invitation er en lærer-elev-relation.
- `apps/api/src/routes/organization-admin-routes.ts`: organisationens administratoradgang kræver global rolle og aktivt medlemskab.
