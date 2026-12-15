# Invitationsmails – outbox og worker

Invitationer opretter nu en mailopgave i `InvitationEmailOutbox` i samme databasetransaktion som `TeachingRelationship` og audit-eventet. API'et forsøger ikke længere at sende mail synkront.

## Start worker

Kør worker-processen separat fra API-processen:

```sh
pnpm --filter @pil/api worker:invitations
```

Worker-processen bruger samme `DATABASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` og `WEB_ORIGIN` som API'et. Den kræver ikke Mistral eller Muse-konfiguration.

Konfigurer evt.:

- `INVITATION_EMAIL_POLL_MS` – pollinginterval, standard 5000 ms.
- `INVITATION_EMAIL_LEASE_MS` – leasevarighed, standard 900000 ms.
- `INVITATION_EMAIL_MAX_ATTEMPTS` – maksimalt antal automatiske forsøg, standard 6.

## Status og genforsøg

- `PENDING`: opgaven venter på behandling.
- `PROCESSING`: en worker har taget opgaven med en tidsbegrænset lease.
- `SENT`: SMTP-serveren har accepteret meddelelsen. Det beviser ikke levering til indbakken.
- `FAILED`: seneste forsøg fejlede. `nextAttemptAt` styrer automatisk backoff; `null` betyder, at automatiske forsøg er udtømte.

Worker'en øger attempt-tælleren atomisk ved claim. En udløbet PROCESSING-lease kan overtages af en anden worker. Retry-endpointet er begrænset til den inviterende lærer og genåbner kun en fejlet opgave. Invitationens relation og token-/loginmekanisme ændres ikke.

## Leveringsgaranti

Dette er en **at-least-once**-levering. Databasens lease forhindrer normal parallel behandling, men SMTP og databasen kan ikke indgå i én distribueret transaktion. Hvis SMTP accepterer mailen, og processen dør før SENT-status er gemt, kan en senere lease-overtagelse sende mailen igen. Systemet må derfor ikke love exactly-once-levering. Der lagres ingen magic-link-token i outboxen; invitationen peger på det almindelige loginflow.

SMTP-fravær eller -fejl bliver registreret som FAILED og genforsøgt med eksponentiel backoff (30 sekunder, fordobling, højst én time). Når forsøgene er udtømt, kan den inviterende lærer sætte opgaven i kø igen fra lærerportalen.
