# Administreret e-mail i PIL

## Formål

SMTP-konfiguration og systemets e-mailskabeloner skal administreres fra PIL's administrations-GUI. De må ikke være en lærerindstilling eller en organisationsindstilling. Den globale mailkonfiguration ejes af PIL-platformen.

## Adgang og afgrænsning

- Kun brugere med rollen `PIL_ADMIN` må læse eller ændre global SMTP-konfiguration og globale systemskabeloner.
- `ORGANIZATION_ADMIN`, `TEACHER` og `STUDENT` skal afvises af API'et med 403. Skjulning af navigation i webappen er ikke en adgangskontrol.
- SMTP-hemmeligheder må aldrig returneres fra API'et, skrives i logs eller medtages i auditmetadata.
- En gemt adgangskode vises kun som en indikator (`configured: true/false`). Tom adgangskode ved opdatering betyder "behold eksisterende"; særskilt handling kan rydde den.

## Datamodel

### MailServerConfig

En singleton-række for den globale server:

- host, port, secure/TLS
- username og krypteret password
- fromEmail (teknisk afsenderadresse); afsendernavn læses fra PlatformProfile
- enabled
- updatedAt

Adgangskoden krypteres med AES-256-GCM. Nøglen leveres via en separat deployment-secret, fx `SMTP_CREDENTIALS_ENCRYPTION_KEY` (32 bytes, base64). Nøglen må aldrig gemmes i databasen eller i repoet. Hvis nøglen mangler eller er ugyldig, skal gemning af en adgangskode og afsendelse fejle lukket med en tydelig, ikke-følsom fejl.

### EmailTemplate

En skabelon identificeres af `key + locale` og indeholder:

- subject
- textBody
- htmlBody (valgfri)
- version
- updatedAt

Minimumsskabeloner:
- `magic_link` – variabel `{{link}}`
- `invitation` – variabler `{{teacherName}}` og `{{loginUrl}}`

Virksomhedsprofilens variabler er tilgængelige i alle skabeloner: `{{companyDisplayName}}`, `{{companyLegalName}}`, `{{companyCvrNumber}}`, `{{companyAddressLine1}}`, `{{companyPostalCode}}`, `{{companyCity}}`, `{{companyRegion}}`, `{{companyCountry}}`, `{{companyContactName}}`, `{{companyContactEmail}}`, `{{companyContactPhone}}` og `{{companyWebsite}}`. Manglende felter vises eksplicit som `Ikke konfigureret`.

Virksomhedsprofilens variabler er tilgængelige i alle skabeloner: `{{companyDisplayName}}`, `{{companyLegalName}}`, `{{companyCvrNumber}}`, `{{companyAddressLine1}}`, `{{companyPostalCode}}`, `{{companyCity}}`, `{{companyRegion}}`, `{{companyCountry}}`, `{{companyContactName}}`, `{{companyContactEmail}}`, `{{companyContactPhone}}` og `{{companyWebsite}}`. Manglende felter vises eksplicit som `Ikke konfigureret`.

Skabelonrenderer skal escape HTML-variabler i HTML-versionen, afvise ukendte variabler og ikke evaluere kode eller udtryk. Tekstversionen må ikke fortolkes som HTML.

## Runtime

- API og invitations-worker skal bruge samme databasebaserede mailservice.
- Mailkonfigurationen og PlatformProfile indlæses ved afsendelse, så ændringer fra administrationen træder i kraft uden genstart. Afsendernavnet er displayName eller, hvis dette mangler, legalName. Hvis begge mangler, fejler afsendelsen lukket; der findes ingen standardafsender. Profilværdier overskriver variabler fra jobpayloads.
- En manglende databasekonfiguration kan i en overgangsperiode falde tilbage til eksisterende miljøvariabler i lokale miljøer. En eksplicit deaktiveret databasekonfiguration må aldrig falde tilbage til miljøvariabler.
- Magic-link-mails bruger den aktive skabelon ved afsendelse. Invitations-outboxen gemmer skabelonversionen ved køoprettelse; worker bruger den fastlåste version, også hvis administratoren redigerer skabelonen, før mailen sendes.
- Outboxen gemmer ikke SMTP-hemmeligheder eller rå magic-link-token.
- SMTP-serverens accept er ikke dokumentation for levering til modtagerens indbakke.

## Administrationens GUI

Navigation: **Administration → E-mail**

1. Mailserver
   - SMTP-host, port, TLS/SSL, brugernavn, adgangskode og teknisk afsenderadresse
   - Afsendernavn hentes fra Administration → Virksomhedsprofil. Afsendernavn kommer fra virksomhedsprofilen.
   - Aktiver/deaktiver
   - Test forbindelse (SMTP verify)
   - Send testmail til den aktuelle PIL-administrators adresse
   - Status for seneste test uden at eksponere credentials

2. Mailskabeloner
   - Vælg skabelon og sprog
   - Rediger emne, tekst og HTML
   - Vis tilgængelige variabler
   - Forhåndsvisning med testdata
   - Send testmail
   - Versionshistorik og publicering

## API-kontrakt

Alle ruter kræver autentificering og server-side `PIL_ADMIN`-kontrol:

- `GET /admin/mail` – sikker konfiguration (aldrig password/ciphertext) og skabeloner
- `PUT /admin/mail/config` – opret/opdater serverkonfiguration
- `POST /admin/mail/verify` – verificer SMTP-forbindelse
- `POST /admin/mail/test` – send testmail til administratorens egen registrerede adresse
- `PUT /admin/mail/templates/:key` – opret ny version af en skabelon
- `GET /admin/mail/templates/:key/revisions` – hent tidligere versioner
- `POST /admin/mail/templates/:key/test` – send den aktive skabelon med testdata til administratoren

Alle ændringer registreres i `AuditEvent` med actor, handling og ressource. Auditmetadata må kun indeholde ikke-hemmelige felter og versionsnumre.

## Acceptkriterier

- Ikke-administratorroller kan ikke læse eller ændre mailindstillinger, heller ikke ved direkte API-kald.
- SMTP-password og krypterede credentials er aldrig synlige i API-responser, logs eller auditdata.
- API og worker anvender samme aktive konfiguration og skabeloner.
- Testforbindelse og testmail giver sandfærdig status; SMTP-accept omtales ikke som indbakk leveret.
- Magic-link og invitation fungerer med standard-skabeloner, også før administratoren har tilpasset dem.
- Skabelonversioner kan spores og rulles tilbage.
- Migration og deployment dokumenterer håndtering af krypteringsnøglen.
- Der findes automatiske tests for rolle-gate, kryptering/dekryptering, skabelonrendering, SMTP-fejl og workerens brug af den databasebaserede mailservice.

## Udrulning

1. Generér en nøgle med `openssl rand -base64 32`; gem resultatet som `SMTP_CREDENTIALS_ENCRYPTION_KEY` i deployment-secret store. Brug samme nøgle til API og invitations-worker. Gem en sikker backup; mister man nøglen, kan SMTP-adgangskoden ikke dekrypteres.
2. Kør database migrationerne `20261219120000_admin_managed_email` og `20261219130000_invitation_email_template_snapshot`.
3. Sørg for, at mindst én betroet platformkonto har rollen `PIL_ADMIN` via en kontrolleret database-/administrativ bootstrap-procedure.
4. Deploy API og invitations-worker med samme secret.
5. Konfigurer SMTP i Administration → E-mail, verificér forbindelsen, og send testmail.
6. Bekræft invitations- og magic-link-flow i et testmiljø.
7. Fjern først derefter SMTP-miljøvariabler fra produktion.
