# Pilotdrift – verificeret status og åbne beslutninger

**Status: arbejdsnotat – ikke en driftsgodkendelse.** Dokumentet beskriver implementeret kode og CI-verifikation samt det, der fortsat kræver installation, konkret miljøtest eller beslutning fra organisationen. Det erstatter hverken kommunens DPIA, databehandleraftale eller en restore-øvelse på det valgte driftsmiljø.

## 1. Nuværende driftsfundament

| Område | Implementeret i repository | Verificeret / begrænsning |
| --- | --- | --- |
| Applikation | Docker Compose med PostgreSQL 17, API, web, Muse/PM2S-runtime og workers | CI-app-image checks på Ubuntu 22.04 og 24.04 er bestået. Det er ikke en fysisk installation på enhver Ubuntu-server. |
| Ubuntu-installation | `scripts/install-ubuntu.sh`; Docker Engine, Compose, .env bootstrap og service-start | Ren CI-accept på Ubuntu 22.04/24.04 amd64 er bestået. ARM64 og andre versioner er ikke del af den verificerede matrix. |
| Database og filer | Named volumes `pil-postgres-data` og `pil-filer`; lokal privat fillagring og S3-adapter | CI har bestået S3 roundtrip og cross-host backup/restore med RustFS. Ingen konkret produktionskonto eller bucket er valgt/verificeret; en installationsspecifik restore-øvelse mangler. |
| Health | API `/health` og databaseafhængig `/ready`; Compose healthchecks | Backup health-check og systemd-installationsscript findes. Ekstern alarmmodtager/vagtplan er ikke konfigureret af PIL. |
| Retention af applikationsdata | `retention-worker` og eksisterende retention-indstillinger | Standardinterval og standard for lyddata skal vurderes mod organisationens godkendte slettepolitik. |
| E-mail | Invitations-workers, kø-/retry-konfiguration, dead-letter-/stuck-queue-alarm og mailadministration | Køalarmer er implementeret. Ingen valgt mailleverandør eller dokumenteret end-to-end leveringsaccept for et konkret domæne; bounce/complaint og inbox placement er ikke verificeret. |
| Krypteret backup | Age-kryptering af PostgreSQL, lokalt filarkiv og aktivt S3-objektarkiv (når S3 er aktiveret) | CI tester kryptering med syntetiske data og cross-host restore. Produktionsnøgler skal oprettes og opbevares separat; konkret produktionsrestore mangler. |
| Off-site-upload | `scripts/backup-offsite-compose.sh`, rclone, byte-verifikation og daglig systemd-timer | CI tester upload mod lokal rclone mirror. Ingen konkret produktionsdestination eller konto er valgt/verificeret. |
| Backup health | `scripts/check-offsite-backup.sh` og fire daglige systemd-kørsler | Script og timer-installation er testet i CI. Den faktiske timer skal installeres og kobles til organisationens alarmsetup. |
| Backup retention | `scripts/retain-offsite-backups.sh`; 30 daglige dage, 12 månedlige måneder, nyeste punkt altid | Dry-run, slettebeskyttelse og timer-installation har CI-tests. Faktisk serverinstallation og juridisk godkendelse mangler. |
| Restore | Krypteret restore-script og isolerede Compose restore-tests | CI har bestået restore af syntetiske data på uafhængig Ubuntu-runner. Det er ikke en restore-øvelse med produktionsbackup, produktionsnøgler eller valgt ekstern konto. |

## 2. Systemd-timere – implementeret, men skal installeres

Alle kommandoer køres fra PIL-repositoryets rod. Backupforudsætninger og root-only konfiguration er beskrevet i `automated-offsite-backups.md`.

| Funktion | Installationskommando | Plan |
| --- | --- | --- |
| Daglig krypteret off-site-backup | `sudo bash scripts/install-offsite-backup-timer.sh` | Dagligt ca. 02:15 lokal tid |
| Backup freshness/integrity | `sudo bash scripts/install-offsite-backup-health-timer.sh` | Fire gange dagligt ca. 00:15, 06:15, 12:15, 18:15 |
| Retention | `sudo bash scripts/install-offsite-backup-retention-timer.sh` | Dagligt ca. 03:15 lokal tid |

Timerne er uafhængige. Health-checken skal kontrollere backupservicen og dens output; retention-servicen skal overvåges særskilt. En implementeret installer betyder ikke, at timeren er aktiveret på en konkret server.

Readiness-rapporten (`bash scripts/report-pil-operations-readiness.sh`) kontrollerer også alderen på seneste vellykkede servicekørsel: højst 15 minutter for operations-health, 36 timer for daglig backup, 8 timer for backup-health og 36 timer for retention. En timer uden tidligere servicekørsel vises som `PENDING`; ugyldige eller fremtidige tidsstempler og for gamle kørsler giver `FAIL`. Grænserne overvåger timerdriften og erstatter ikke backupens separate 36-timers freshness-/integritetskontrol.

Kontrollér efter installation:

```bash
systemctl list-timers 'pil-backup*'
systemctl status pil-backup.service
systemctl status pil-backup-health.service
systemctl status pil-backup-retention.service
journalctl -u pil-backup.service -u pil-backup-health.service -u pil-backup-retention.service --since today --no-pager
```

Organisationens eksisterende overvågning skal alarmere ved fejlede services eller inaktive timere. PIL opretter ikke automatisk alarmmodtagere, vagtplan eller eskalation.

## 3. Backup- og restoreaccept

CI har verificeret følgende med syntetiske data:
- Kryptering af database-, lokal fil- og S3-objektbackup (når S3 er aktiveret).
- Upload til en separat testdestination og byte-verifikation.
- Restore på en uafhængig Ubuntu-runner.
- Freshness-/checksum-check.
- Retention dry-run, sletning af udløbet punkt og fail-closed ved korrupt bevaret punkt.
- Ubuntu 22.04 og 24.04 amd64 installations-/Compose-accept.

Det beviser ikke:
- At en bestemt ekstern leverandør, konto, region eller bucket er konfigureret.
- At produktionsnøgler og `.env` er sikkert opbevaret og kan genskabes.
- At timere er installeret på en faktisk driftsserver.
- At en backup med rigtige data kan dekrypteres, gendannes og bruges af PIL.
- At login, elev-/lærerrelationer, lektier, lydfiler og adgangskontrol fungerer efter en konkret produktionsrestore.

En godkendt restore-øvelse skal udføres på en separat Ubuntu-host fra den valgte eksterne kopi. Brug ikke rigtige elevdata til nye testforløb uden en godkendt procedure.

## 4. P0-blokeringer før pilot

### Hosting og dataplacering
- [ ] Vælg konkret driftsmiljø (egen Ubuntu-server, kommunal IT eller ekstern hosting) og dokumentér fysisk dataplacering.
- [ ] Afklar om objektlager, mail og backup ligger i samme eller andre regioner; dokumentér faktiske databehandlere og underleverandører.
- [ ] Dokumentér kryptering under transport og hvile, nøgleansvar og adgangsstyring.
- [ ] Opdatér `docs/gdpr/underdatabehandlere.md` med verificerede leverandør- og lokalitetsoplysninger.

### Backup og gendannelse
- [ ] Beslut RPO (maksimalt accepteret datatab) og RTO (maksimal gendannelsestid).
- [ ] Vælg og konfigurér konkret off-site-destination og opbevar recovery-identiteter i godkendt separat vault/offline recovery.
- [ ] Installér og kontrollér de tre systemd-timere på den faktiske server.
- [ ] Gennemfør restore på separat host fra den eksterne kopi med de faktiske recovery-nøgler.
- [ ] Verificér migrationstilstand, login, relationer, lektier, lyd-/nodefiler og adgangskontrol efter restore.
- [ ] Dokumentér ansvarlig, tidspunkt, resultat og afvigelser.

### Overvågning og hændelser
- [ ] Kobl backup-, health- og retention-services samt mailkø-alarmer til organisationens eksisterende alarmmodtagere.
- [ ] Verificér alarmer for utilgængelig API/database, stoppede workers, dead-letter-/stuck mailkøer, fejlet retention og disk-/lagerkapacitet på den faktiske server.
- [ ] Fastlæg logretention, logadgang og procedure ved persondatabrud.
- [ ] Afklar driftslogning af AI-kald i den tekniske AI-forhåndsvurdering.

### E-mail
- [ ] Vælg leverandør og verificér dataplacering/databehandlerforhold.
- [ ] Test invitation og magic link ende til ende, herunder afvisning, timeout, retry og permanent fejl.
- [ ] Bekræft at brugerstatus ikke fremstiller en invitation som leveret, når providerlevering er fejlet.
- [ ] Dokumentér afsenderdomæne, SPF, DKIM, DMARC og bounce/complaint-håndtering.

### Adgang til produktion
- [ ] Kontrollér branch protection på `main`: påkrævet CI og review.
- [ ] Kontrollér unikke produktionshemmeligheder og sikker rotationsprocedure.
- [ ] Kontrollér at dev-login er deaktiveret og at database-/API-porte ikke er offentligt eksponeret uden godkendt proxy/TLS.

## 5. Beslutninger, der kræver produktejer/kommune/leverandør

Følgende kan ikke afgøres sikkert af kodeændringer alene:

1. Konkret driftsmiljø og fysisk dataplacering.
2. Objektlager-, backup- og mailleverandør.
3. RPO/RTO og juridisk godkendt retention/slettepolitik.
4. Kommunens krav til logning, dataplacering, kryptering og hændelsesvarsling.
5. Dataansvarlig, behandlingsgrundlag, forældreinformations-/samtykkeflow og godkendelse af DPIA/databehandleraftale.

Disse valg skal afspejles i `docs/gdpr/underdatabehandlere.md`, `docs/gdpr/dpia-input.md`, risikovurderingen og databehandleraftalen. Dokumenterne er udkast, indtil kommunen og dens rådgivere har godkendt dem.

## 6. Relaterede dokumenter

- [Pilotgate for issue #59 og #60](pilot-gate-59-60.md)
- `docs/operations/ubuntu-server-installation.md`
- `docs/operations/automated-offsite-backups.md`
- `docs/operations/encrypted-backups-and-secrets.md`
- `docs/operations/offsite-backup-monitoring.md`
- `docs/operations/offsite-backup-retention.md`
- `docs/gdpr/README.md`
- `docs/gdpr/underdatabehandlere.md`
- `docs/gdpr/dpia-input.md`
- `docs/gdpr/risikovurdering.md`
- `docs/gdpr/ai-act-forhandsvurdering.md`

PIL er leverandørneutral og målrettet almindelig Ubuntu Server med Docker Engine og Docker Compose. Den verificerede installationsmatrix og dens begrænsninger er beskrevet i `ubuntu-server-installation.md`.
