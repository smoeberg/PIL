# S3-objektlager: backup, restore og leverandørskifte

**Status: delvist implementeret – kræver CI og cross-host accepttest.** S3-adapteren kan eksportere objekter med SHA-256-manifest og gendanne dem til en tom bucket med bevarede keys. Compose-backup og age-flowet er koblet til denne funktion i den aktuelle ændringsgren. Det er endnu ikke godkendt til produktion, før CI og den fulde cross-host test er grønne.

## 1. Hvorfor dette er nødvendigt

PIL kan bruge enten lokal fillagring eller et S3-kompatibelt objektlager. Når S3-konfiguration er aktiv, bruger API'ets storage factory S3-lageret til både lydfiler og node-/kilde-filer. Databasen gemmer storage keys, som bruges til at hente de faktiske bytes.

Compose-backup indeholder PostgreSQL-dump (`pil-db.dump`), arkiv af `pil-filer` (`pil-files.tar.gz`) og – når S3 er konfigureret – et objektarkiv (`pil-s3-objects.tar.gz`). Objektarkivet indeholder de oprindelige UUID-keys og et manifest med SHA-256 og byte-størrelser. Den krypterede backup krypterer også S3-arkivet med age.

Restore kræver, at destinationens S3-bucket er tom. Objektindhold og manifest verificeres, og hvert uploadet objekt læses tilbage og kontrolleres. Eksisterende objekter overskrives eller slettes ikke. S3-objekterne gendannes før database-dumpet, så en S3-fejl ikke efterlader en ny database, der peger på manglende objekter.

Dette lukker kodehullet for selve eksport-/importforløbet, men en grøn lokal RustFS-test er ikke i sig selv bevis for en fuld cross-host gendannelse.

Rclone-destinationen for off-site-backup er et separat mål. At backup-arkiverne uploades til en S3-kompatibel destination betyder ikke, at PIL's aktive objektbucket automatisk bliver sikkerhedskopieret.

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

Den aktuelle implementering er endnu ikke endeligt godkendt til S3-baseret produktion. Før godkendelse skal Compose-, age- og restoreforløbene bestå CI samt en uafhængig cross-host Ubuntu-test med separat tom S3-kompatibel destination. Fejlscenarierne i afsnit 3 skal også være dækket.

Der vælges ikke leverandør, region, bucket-provider eller hostingudbyder her. PIL skal fortsat kunne flyttes mellem kompatible S3-implementeringer og almindelige Ubuntu-servere.
