# S3-objektlager: backup, restore og leverandørskifte

**Status: implementeret og verificeret i CI.** S3-adapteren eksporterer objekter med SHA-256-manifest og gendanner dem til en tom bucket med bevarede keys. Compose-backup og age-flowet inkluderer S3-arkivet. Den 20. december 2026 bestod både RustFS roundtrip-testen og Ubuntu cross-host restore-workflowet (kildehost til uafhængig destinationshost). Dette dokumenterer den automatiserede tekniske accepttest – ikke en produktionsøvelse med en konkret installations egne data, credentials eller recovery-nøgler.

## 1. Hvorfor dette er nødvendigt

PIL kan bruge enten lokal fillagring eller et S3-kompatibelt objektlager. Når S3-konfiguration er aktiv, bruger API'ets storage factory S3-lageret til både lydfiler og node-/kilde-filer. Databasen gemmer storage keys, som bruges til at hente de faktiske bytes.

Compose-backup indeholder PostgreSQL-dump (`pil-db.dump`), arkiv af `pil-filer` (`pil-files.tar.gz`) og – når S3 er konfigureret – et objektarkiv (`pil-s3-objects.tar.gz`). Objektarkivet indeholder de oprindelige UUID-keys og et manifest med SHA-256 og byte-størrelser. Den krypterede backup krypterer også S3-arkivet med age.

Restore kræver, at destinationens S3-bucket er tom. Objektindhold og manifest verificeres, og hvert uploadet objekt læses tilbage og kontrolleres. Eksisterende objekter overskrives eller slettes ikke. S3-objekterne gendannes før database-dumpet, så en S3-fejl ikke efterlader en ny database, der peger på manglende objekter.

Kodehullet for S3-eksport/import i Compose- og age-backup er lukket. CI verificerer både S3 roundtrip med RustFS og et komplet backup-/restoreforløb på uafhængige Ubuntu-hosts. En konkret installation skal stadig gennemføre sin egen planlagte restore-øvelse, før den erklæres produktionsklar.

Rclone-destinationen for off-site-backup er et separat mål fra PIL's aktive objektbucket. Backup-scriptet eksporterer dog objekterne fra den aktive bucket til `pil-s3-objects.tar.gz`, når S3-storage er konfigureret; dette arkiv krypteres sammen med database- og filarkivet og uploades derefter til rclone-destinationen. Der udføres altså ikke en direkte bucket-replikering hos S3-leverandøren: det er PIL's konsistente backup-/eksportflow, der medtager objektdata. CI dækker eksport, kryptering, off-site-testkopi og cross-host restore med syntetiske data, ikke en konkret produktionskonto eller produktionsrestore.

## 2. Krav før S3-baseret drift kan godkendes

En installation med S3 som aktivt fillager må ikke betragtes som fuldt backup-/restore-beskyttet, før alle punkter er opfyldt:

1. Backup skal omfatte både database, lokale filer og alle objekter i den aktive PIL-bucket.
2. Objektbackup skal være konsistent med databasebackup. PIL's writers skal være stoppet eller på anden måde afgrænset, mens database og objektinventar/-indhold fastfryses.
3. Backup skal bevare hvert objekts storage key uændret. Databaseposter må fortsat pege på samme key efter restore.
4. Objektindhold skal verificeres med SHA-256 eller en tilsvarende stærk byte-verifikation. ETags må ikke antages at være SHA-256.
5. Objektarkivet skal krypteres med samme dokumenterede age-recipient-model som database- og filarkivet.
6. Restore skal kunne skrive objekterne til en ny, tom S3-kompatibel bucket med nye endpoint-/credential-værdier uden at ændre database keys.
7. Restore må ikke slette eller overskrive eksisterende destinationens objekter uden en eksplicit, særskilt godkendelse.
8. Manglende, ekstra eller checksum-afvigende objekter skal give en tydelig fejl. Restore må ikke melde succes, hvis databaseposter peger på utilgængelige filer.
9. Backup og restore må ikke kræve adgang til den oprindelige hostingkonto eller den oprindelige objektlagerleverandørs kontrolpanel.
10. Credentials og hemmeligheder må ikke indgå i backup-arkivet. Recovery af `.env`, S3 credentials og applikationsnøgler skal fortsat ske via separat, godkendt secret-recovery.

## 3. Krævet accepttest

Den implementerede løsning skal testes med et S3-kompatibelt testlager (fx RustFS i CI), ikke kun med lokal filstorage.

### Kildehost

- Start en frisk PIL Compose-stack med S3-storage aktiveret.
- Opret mindst én node-/kilde-fil og én lydfil gennem de faktiske storage interfaces.
- Gem de resulterende storage keys og SHA-256-værdier.
- Tag en konsistent, krypteret backup af database, lokale filer og S3-objekter.
- Kopiér kun de krypterede backup-artefakter til et separat off-site-testmål.

### Uafhængig destinationshost

- Start en ny PIL-installation med en separat, tom S3-kompatibel bucket og destinationscredentials.
- Gendan database, lokale filer og S3-objekter fra backup'en.
- Kontrollér, at de oprindelige storage keys findes i destinationens bucket.
- Hent objekterne gennem PIL's faktiske storage interface og verificér byteindhold og SHA-256.
- Kontrollér databaseposter, der refererer til filerne.
- Kontrollér at adgang via PIL fortsat håndhæves af API'et; bucket må ikke være offentlig.

### Fejlscenarier

- Afbryd eller fjern et objekt fra backup'en: restore skal fejle.
- Ændr bytes i et objekt: checksum-verifikation skal fejle.
- Brug forkert S3 credential eller utilgængeligt endpoint: restore skal fejle tydeligt.
- Gentag restore mod en ikke-tom bucket: løsningen må ikke slette eller overskrive objekter stiltiende.

Testen skal køre på to uafhængige Ubuntu-hosts/runners. Den skal ikke kræve en bestemt cloud, konto eller S3-leverandør.

## 4. Leverandørneutral migrationsmodel

En leverandørflytning består af to uafhængige dele:

- **PIL-applikation og database:** gendannes fra de krypterede, portable backup-artefakter.
- **Objektdata:** kopieres/verificeres til den nye S3-kompatible bucket, hvorefter destinationens `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET` og credentials konfigureres separat.

Storage keys i databasen skal bevares. En ændring af endpoint, bucket eller credentials må ikke ændre key-navne. En overgang fra S3 til lokal fillagring eller omvendt er en særskilt dataflytning og må ikke ske ved blot at ændre eller fjerne S3-variablerne.

DNS, TLS, SMTP og applikationshemmeligheder kræver deres egne kontrollerede recovery-/cutover-trin. De er ikke indeholdt i objektarkivet.

## 5. Afgrænsning

Implementeringen og den automatiserede cross-host accepttest er bestået. Før en konkret installation godkendes til produktion, skal driftsansvarlig gennemføre og registrere en restore-øvelse med installationens egne krypterede backup-artefakter, recovery-nøgler, separat tom destination-bucket og gendannelsescredentials. Kontrollen skal omfatte database-referencer, hentning af lyd- og nodefiler gennem PIL's storage interface samt dokumenteret adgangskontrol. CI-resultater erstatter ikke denne installationsspecifikke øvelse.

Der vælges ikke leverandør, region, bucket-provider eller hostingudbyder her. PIL skal fortsat kunne flyttes mellem kompatible S3-implementeringer og almindelige Ubuntu-servere.


## 6. Automatiseret komplet cross-host recovery

Ubuntu-workflowet `.github/workflows/ubuntu-cross-host-restore.yml` tester nu alle tre datalag i samme recovery-forløb:

1. Kilde-runneren starter en isoleret RustFS-instans og konfigurerer PIL med en særskilt kildebucket.
2. Workflowet opretter et syntetisk S3-objekt gennem PIL's S3-adapter og gemmer objektets oprindelige storage key og SHA-256 i en database-proberegistrering. Der oprettes også en separat database-markør og en fil i det lokale fillager.
3. PIL's faktiske krypterede Compose-backup køres. Database, lokalt fillager og S3-objektarkiv overføres som krypteret artifact til en anden Ubuntu-runner. Den eksisterende lokale rclone-mirrorkontrol verificerer samtidig den krypterede off-site-kopi.
4. Destinationsrunneren starter en separat RustFS-instans med en anden, tom bucket og andre bucket-navne/endpoint-konfigurationer end kildens.
5. Den almindelige krypterede restore-procedure gendanner S3-objekterne før databasen og det lokale fillager.
6. Accepttesten kontrollerer database-markøren, filindholdet, databasepostens oprindelige S3-key og SHA-256 samt de faktiske hentede bytes fra destinationsbucket.

Testen bruger kun syntetiske data og kortlivede testnøgler. Den vælger ingen produktionsleverandør og ændrer ikke produktionsdata. Den dokumenterer teknisk cross-host recovery i CI; den erstatter fortsat ikke en restore-øvelse med en installations egne credentials, nøgler og backup.
