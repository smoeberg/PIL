# Pilotdrift – verificeret status og åbne beslutninger

**Status: arbejdsnotat – ikke en driftsgodkendelse.** Dokumentet beskriver den nuværende kode og de beslutninger, der stadig skal træffes, før PIL må bruges med rigtige elever. Det erstatter hverken kommunens DPIA, databehandleraftale eller en faktisk restore-øvelse på det valgte driftsmiljø.

## 1. Nuværende driftsfundament (verificeret i repository)

| Område | Det findes i koden | Hvad det ikke dokumenterer |
| --- | --- | --- |
| Applikation | Docker Compose med PostgreSQL 17, API, web, Muse/PM2S-runtime og workers | Ingen valgt hostingudbyder eller EU-region |
| Database og filer | Named volumes `pil-postgres-data` og `pil-filer`; API/retention-worker deler fillageret | Ingen dokumenteret ekstern/off-site kopi eller leverandørens kryptering |
| Health | API `/health` og databaseafhængig `/ready`; Compose healthchecks for web og workers | Ingen metrics, alarmer, tracing eller vagtprocedure |
| Retention | `retention-worker` kører `worker:retention`; standardinterval er 24 timer; lydstandard er 90 dage | Ingen dokumenteret kommunalt godkendt retention eller overvågning af fejlede kørsler |
| E-mail | Separate invitations-workers; mailopsætning administreres i PIL; kø-/retry-konfiguration findes | Ingen valgt mailleverandør, dokumenteret leverings-SLA eller end-to-end leveringsaccept |
| Objektlager | Lokal privat fillagring og S3-adapter; `apps/api/src/verify-s3.ts` tester PUT/GET/checksum/DELETE | Ingen valgt S3-udbyder eller gennemført verifikation mod den valgte konto |
| Backup | `scripts/backup-compose.sh` laver konsistent dump/filarkiv; `scripts/backup-encrypted-compose.sh` krypterer payloads; `scripts/backup-offsite-compose.sh` uploader via rclone og byte-verificerer destinationen; systemd-timer kan køre dagligt | Ekstern destination/dataplacering, retention, secrets-vault, alarmer og restore-øvelse på konkret driftsmiljø mangler |
| Restore | `scripts/test-compose-restore.sh` validerer checksums, PostgreSQL-arkiv, database-restore og filantal i isolerede containere | Filantal og tabelantal er ikke en fuld applikations-/dataintegritetskontrol |
| CI | Workflowet har en backup/restore-job med syntetisk fixture | Det er ikke en backup/restore-test af en reel PIL-database eller et valgt produktionsmiljø |

## 2. Eksisterende backup- og restore-kommandoer

Tag backup fra repositoryets rod, mens Docker Compose-miljøet kører:

```bash
bash scripts/backup-compose.sh ./backups
```

Scriptet opretter en tidsstemplet mappe med:

- `pil-db.dump` – PostgreSQL custom-format dump.
- `pil-files.tar.gz` – arkiv af indholdet i `pil-filer`.
- `SHA256SUMS` – checksums for begge arkiver.

Test en backup i isolerede containere:

```bash
bash scripts/test-compose-restore.sh ./backups/<tidsstempel>
```

**Krypteret off-site-backup:** Konfigurér age recipient og en root-only rclone remote, og installér `scripts/install-offsite-backup-timer.sh`. Se `docs/operations/automated-offsite-backups.md` og `docs/operations/encrypted-backups-and-secrets.md`. CI tester kryptering, upload-bytekontrol og restore på en separat Ubuntu-runner med syntetiske data. Produktionsdestination, retention, secrets-vault integration, alarmer og godkendt restore-procedure er stadig åbne. Brug ikke rigtige elevdata til at afprøve nye scripts uden en godkendt testprocedure.

## 3. P0-blokeringer før pilot

### Hosting og dataplacering
- [ ] Vælg det konkrete driftsmiljø (egen Ubuntu-server, kommunal IT eller ekstern hosting) og dokumentér fysisk dataplacering.
- [ ] PIL har ikke krav om en bestemt hostingudbyder: standardinstallationen skal kunne køre på understøttede Ubuntu Server-versioner med Docker Engine og Compose.
- [ ] Afklar om objektlager, mail og backup ligger i samme eller andre regioner, og dokumentér de faktiske databehandlere.
- [ ] Dokumentér kryptering under transport og hvile, nøgleansvar, adgangsstyring og underleverandører.
- [ ] Opdatér `docs/gdpr/underdatabehandlere.md` med verificerede leverandør- og lokalitetsoplysninger for det valgte konkrete miljø.

### Backup og gendannelse
- [ ] Beslut RPO (maksimalt accepteret datatab) og RTO (maksimal gendannelsestid).
- [ ] Beslut backupfrekvens, off-site-kopi, kryptering, adgang, retention og sletning.
- [ ] Gennemfør restore på det valgte miljø fra den eksterne kopi – både database og filer.
- [ ] Verificér efter restore: migrationstilstand, login, relationer, lektier, lyd-/nodefiler og adgangskontrol.
- [ ] Dokumentér ansvarlig, tidspunkt, resultat og afvigelser fra restore-øvelsen.

### Overvågning og hændelser
- [ ] Vælg metrics-/alarmmekanisme og modtagere.
- [ ] Alarmér på utilgængelig API/database, stoppede workers, gentagne mailfejl, fejlet retention og disk-/lagerkapacitet.
- [ ] Fastlæg logretention, adgang til logs og procedure ved persondatabrud.
- [ ] Afklar om AI-kald kræver en separat driftslog; den tekniske AI-forhåndsvurdering markerer dette som et åbent punkt.

### E-mail
- [ ] Vælg leverandør og verificér dataplacering/databehandlerforhold.
- [ ] Test invitation og magic link fra ende til ende, herunder afvisning, timeout, retry og permanent fejl.
- [ ] Bekræft at brugerstatus ikke fremstiller en invitation som leveret, når SMTP-/providerlevering er fejlet.
- [ ] Dokumentér afsenderdomæne, SPF, DKIM, DMARC og håndtering af bounce/complaint.

### Adgang til produktion
- [ ] Kontrollér branch protection på `main`: påkrævet CI og review.
- [ ] Kontrollér at produktionshemmeligheder er unikke, ikke ligger i repoet og kan roteres.
- [ ] Kontrollér at dev-login er deaktiveret og at database-/API-porte ikke er offentligt eksponeret uden godkendt proxy/TLS.

## 4. Beslutninger, der kræver produktejer/kommune/leverandør

Følgende kan ikke afgøres sikkert af kodeændringer alene:

1. Det konkrete driftsmiljø og den faktiske dataplacering (ikke en bestemt hostingudbyder).
2. Eventuel objektlager- og backupudbyder.
3. Mailleverandør.
4. RPO/RTO og godkendt backup-/slettepolitik.
5. Kommunens krav til logning, dataplacering, kryptering og hændelsesvarsling.
6. Dataansvarlig, behandlingsgrundlag, forældreinformations-/samtykkeflow og godkendelse af DPIA/databehandleraftale.

Disse valg skal afspejles i `docs/gdpr/underdatabehandlere.md`, `docs/gdpr/dpia-input.md`, risikovurderingen og databehandleraftalen. Dokumenterne er udkast, indtil kommunen og dens rådgivere har godkendt dem.

## 5. Relaterede kilder

- `docker-compose.yml`
- `scripts/backup-compose.sh`
- `scripts/test-compose-restore.sh`
- `.env.example`
- `apps/api/src/verify-s3.ts`
- `.github/workflows/ci.yml`
- `docs/gdpr/README.md`
- `docs/gdpr/underdatabehandlere.md`
- `docs/gdpr/dpia-input.md`
- `docs/gdpr/risikovurdering.md`
- `docs/gdpr/ai-act-forhandsvurdering.md`


## 6. Leverandørneutral Ubuntu-installation

PIL's tekniske installationsmål er en almindelig Ubuntu Server med Docker Engine og Docker Compose – ikke en bestemt cloud eller hostingudbyder. Den første automatiserede installationsprocedure og dens foreløbige supportmatrix er beskrevet i `docs/operations/ubuntu-server-installation.md`. De angivne Ubuntu-versioner er mål for accept og må først betegnes som verificeret support, når ren-server-testene er gennemført.
