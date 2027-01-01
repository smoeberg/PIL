# Staging-readiness-checkliste

**Status:** Arbejdsdokument — ikke en deploymentsgodkendelse.

**Formål:** Dokumentere go/no-go for et isoleret staging-miljø og adskille syntetiske testdata fra rigtige elevdata.

**Anvendelse:** Host-uafhængig skabelon. Den kan bruges på ethvert staging-miljø; dokumentér det faktiske miljøs konfiguration og evidens uden at binde accepten til en bestemt host.

**Nuværende vurdering:** P0-06 er ikke lukket. Kun syntetisk staging kan overvejes, når kontrollerne i afsnit 1 er bestået og dokumenteret.

En grøn CI eller en kørende Compose-stack er ikke i sig selv en staging- eller produktionsgodkendelse. Hvis et obligatorisk kontrolpunkt ikke kan verificeres, er beslutningen **NO-GO** for det pågældende miljø.

## 1. Obligatorisk for syntetisk staging

### Miljø og adgang

- [ ] Staging-miljøets driftmodel, region og dataplacering er dokumenteret uden en fast host som forudsætning.
- [ ] Staging er isoleret fra produktion: ingen delte databaser, volumes, object-storage-buckets, DNS eller mailintegrationer.
- [ ] Kun syntetiske brugere og data bruges. Der er ingen rigtige elev- eller børneoptagelser.
- [ ] Dev-login er deaktiveret; testkonti oprettes gennem en godkendt, dokumenteret provisioneringsproces.
- [ ] API, PostgreSQL og web er bundet til loopback eller en godkendt privat netværksgrænse. Kun en godkendt HTTPS reverse proxy er offentlig indgang.
- [ ] DNS, TLS, firewall og `TRUSTED_PROXIES` er verificeret for den konkrete netværks topologi.
- [ ] Staging har unikke hemmeligheder adskilt fra produktion. Hemmeligheder, private nøgler og storage keys er ikke i Git, logs eller rapporter.
- [ ] Udgående e-mail og øvrige eksterne integrationer er deaktiverede eller målrettet eksplicitte staging-mailboxe uden rigtige brugere.

### Installation og funktion

- [ ] Den præcise commit og Compose-konfiguration er registreret; `docker compose config --quiet` er bestået.
- [ ] Alle services er sunde, og loopback-kontrollerne for API `/health` og `/ready` samt web svarer.
- [ ] Genstart og persistens er kontrolleret uden at slette volumes.
- [ ] Et syntetisk Golden Path er gennemført: relation, opgave, optagelse, analyse med korrekt abstention, lærerreview og deling.
- [ ] Elev, lærer, uvedkommende og anden organisation er testet med negative adgangskald.
- [ ] Mailflow er testet mod staging-mailboxe, inklusive fejl, retry og dead-letter-alarm; ingen rigtige brugere modtager beskeder.

### Sikkerhed og data

- [ ] `CI=true pnpm --filter @pil/api test`, `pnpm --filter @pil/api typecheck` og `pnpm lint` er kørt på den præcise commit med registreret resultat.
- [ ] IDOR/BOLA-matrixens scenarier er kørt mod staging-PostgreSQL, inklusive fremmed ID i path, query og request body samt fler-organisation-medlemskaber.
- [ ] Relationsafslutning, grant-revocation, medlemskabsdeaktivering og kontosletning er verificeret mod staging-data; eksisterende sessioner mister adgang som tilsigtet.
- [ ] Hvis object storage bruges: anonym GET/LIST er afvist, IAM er least-privilege, og storage keys er ikke offentlige URLs.
- [ ] Logs, fejl og audit viser ikke credentials, storage keys eller følsomt indhold.
- [ ] Staging-data og retention er godkendt som syntetiske testdata; der er ikke indført rigtige elevdata.

### Drift og recovery

- [ ] Backup af database og filer — og S3-objekter, hvis relevant — er konfigureret med en separat off-site-destination.
- [ ] Recovery-nøgler og `.env` opbevares separat og sikkert.
- [ ] En faktisk restore-øvelse på en isoleret destination er gennemført med staging-backup; checksum alene tæller ikke.
- [ ] Operations-, backup-, health- og retention-timere er installerede, og alarmer er testet mod organisationens modtager.

## 2. Yderligere gates før rigtige elevdata

Disse punkter skal være bestået, før staging må bruges med rigtige elev- eller børnedata:

- [ ] P0-06 er formelt lukket, inklusive resterende IDOR/BOLA-scenarier og direkte API-tests mod det valgte private objektlager.
- [ ] En uafhængig ekstern sikkerhedsreviewer har gennemført reviewet og givet en skriftlig go/no-go-anbefaling; fund er afhjulpet.
- [ ] Dataansvarlig/DPO har godkendt retsgrundlag, retention, sletning, dataplacering og de relevante GDPR-dokumenter, herunder DPIA/databehandleraftale.
- [ ] Muse har et godkendt, lovligt datasæt med uafhængigt kontrolleret reference-MIDI og en dokumenteret musikfaglig go/no-go. Automatisk elevrettet musikalsk AI-feedback forbliver afstået indtil da.
- [ ] En produktionslignende restore med installationens egne data og recovery-nøgler er godkendt.
- [ ] Driftsansvarlig har godkendt hosting, overvågning, mail, adgangskontrol og incident-procedure.

## 3. Evidens og beslutning

Udfyld rapporten uden passwords, tokens, private nøgler eller unødvendige personoplysninger:

| Felt | Værdi |
| --- | --- |
| PIL commit/version | |
| Miljø/driftmodel og dataplacering | |
| Dataklasse | Syntetisk / rigtige elevdata |
| CI-run og resultat | |
| IDOR/BOLA- og race-tests | |
| Bucket/IAM-validering | |
| Ekstern sikkerhedsreview | |
| Restore-øvelse | |
| Ansvarlig operatør og godkender | |
| Dato og beslutning | GO syntetisk staging / NO-GO |

## Relaterede dokumenter

- [P0-06 tenant-isolation review](../security/p0-6-tenant-isolation-review.md)
- [P0-06 IDOR/BOLA-matrix](../security/p0-6-idor-bola-matrix.md)
- [Anmodning om ekstern sikkerhedsreview](../security/p0-06-external-review-request.md)
- [Docker-installation](../deployment/docker-installation.md)
- [Operations readiness audit](operations-readiness-audit.md)
- [Periodisk off-site restore-øvelse](periodic-offsite-restore-drill.md)
- [Muse go/no-go](../pilot/muse-go-no-go.md)
- [GDPR og pilotgodkendelse](../gdpr/README.md)
