# Periodisk restore-øvelse for off-site-backup

## Formål og accept

Den automatiske off-site health-check kontrollerer friskhed og checksums for krypterede artefakter. Den dekrypterer ikke backup'en og beviser derfor ikke, at PIL kan startes med de gendannede data.

Denne procedure er den installationsspecifikke kontrol af hele recovery-kæden: adgang til off-site-kopien, recovery af age-identiteten, dekryptering, restore til en isoleret destination og applikationskontrol. Den må aldrig udføres mod produktionsdatabasen, produktionsvolumener eller den aktive produktionsbucket.

Gennemfør øvelsen mindst kvartalsvist og efter væsentlige ændringer af backupformat, storage-konfiguration, secrets eller restore-procedure. Organisationen kan fastsætte en hyppigere kadence.

En øvelse er bestået, når alle relevante kontrolpunkter nedenfor er dokumenteret som bestået. En checksum-kontrol alene er ikke en bestået restore-øvelse.

## Sikkerhedsregler

- Brug en separat, isoleret Ubuntu-host eller et separat testmiljø, som ikke deler produktionsvolumener, database eller aktive S3-bucket.
- Brug en ny, tom destinationsbucket, når kilden bruger S3-storage. Restore-scriptet afviser ikke-tomme destinationer; forsøg ikke at omgå kontrollen.
- Brug mindst mulige, midlertidige destination credentials. Begræns netværksadgang til testmiljøet.
- Hent age private identity via organisationens godkendte secret-recovery-procedure. Den må ikke kopieres til backupdestinationen, PIL-repositoryet eller en almindelig log.
- Opbevar dekrypterede artefakter i et midlertidigt katalog med adgang kun for restore-operatøren. Slet dem sikkert efter øvelsen i overensstemmelse med organisationens politik.
- Brug ikke produktions-DNS eller send rigtige invitationer/e-mails fra testmiljøet. Deaktivér udgående e-mail og andre eksterne integrationer, hvor det er muligt.
- Planlæg ikke en restore på produktionshosten som en genvej. `restore-compose.sh` erstatter database- og filindhold og er destruktivt for destinationen.

## 1. Registrér øvelsen

Opret en øvelsesregistrering med:

- dato og ansvarlig operatør
- PIL-version/commit og restore-scriptversion
- valgt backup-timestamp og backupdestinationens identifikator (ikke credentials)
- om installationen bruger lokal filstorage eller S3-storage
- identifikation af separat restore-host og, hvis relevant, tom destinationsbucket
- resultat for hvert kontrolpunkt og eventuelle afvigelser

Registrér aldrig adgangskoder, tokens, private age-identiteter eller fulde secret-værdier i øvelsesrapporten.

## 2. Vælg og hent et backup-sæt

Vælg et nyligt recovery point fra den godkendte off-site-destination. Kontrollér først, at den automatiske health-check er grøn:

```bash
systemctl status pil-backup-health.service
journalctl -u pil-backup-health.service --since today --no-pager
```

Hent backup-sættet fra den konfigurerede rclone-destination til et beskyttet, midlertidigt katalog på restore-hosten. Brug den konkrete timestamp-mappe, som health-checken rapporterer. Eksempel (tilpas remote og timestamp):

```bash
sudo install -d -m 700 /var/tmp/pil-restore-drill
sudo rclone copy backupremote:pil-backups/20261223T021500Z /var/tmp/pil-restore-drill
sudo chown -R root:root /var/tmp/pil-restore-drill
sudo chmod -R go-rwx /var/tmp/pil-restore-drill
```

Kør checksum-kontrollen mod de krypterede artefakter:

```bash
cd /var/tmp/pil-restore-drill
sha256sum --check SHA256SUMS.age
```

Kontrollér, at de forventede artefakter er til stede og ikke tomme:
- `pil-db.dump.age`
- `pil-files.tar.gz.age`
- `SHA256SUMS.age`
- `pil-s3-objects.tar.gz.age`, hvis backup'en bruger S3-storage

Hvis checksum, filer eller timestamp ikke stemmer, stop øvelsen og registrér en fejl. Fortsæt ikke med et ufuldstændigt backup-sæt.

## 3. Gendan dekrypteringsadgang og dekryptér

Hent den age private identity fra den separate, godkendte recovery-kilde. Kontrollér, at identity svarer til en recipient, der blev brugt ved backup. Placér den midlertidigt på restore-hosten med stramme filrettigheder.

Dekryptér database- og filarkivet. Hvis S3-arkivet findes, dekryptér også det:

```bash
umask 077
age --decrypt --identity /secure/recovery/pil-age-identity.txt \
  --output pil-db.dump pil-db.dump.age
age --decrypt --identity /secure/recovery/pil-age-identity.txt \
  --output pil-files.tar.gz pil-files.tar.gz.age
```

For S3-baseret storage:

```bash
age --decrypt --identity /secure/recovery/pil-age-identity.txt \
  --output pil-s3-objects.tar.gz pil-s3-objects.tar.gz.age
```

Kør følgende i det samme midlertidige backup-katalog efter dekrypteringen. `restore-compose.sh` kræver et almindeligt `SHA256SUMS`-manifest for de dekrypterede payloads; det automatiske `restore-encrypted-compose.sh` opretter dette automatisk, men den manuelle fremgangsmåde her skal gøre det eksplicit:

```bash
payloads=(pil-db.dump pil-files.tar.gz)
if [[ -s pil-s3-objects.tar.gz ]]; then
  payloads+=(pil-s3-objects.tar.gz)
fi
sha256sum "${payloads[@]}" > SHA256SUMS
chmod 600 SHA256SUMS
```

En fejl i dekryptering er en fejl i recovery-kæden. Stop, undersøg recipient-/identity-recovery og registrér resultatet. Skriv ikke private nøgler eller dekrypterede data i logs.

## 4. Forbered en isoleret destination

Installér den samme PIL-version på en separat Ubuntu-host efter den almindelige installationsvejledning. Destinationen skal have:

- en frisk Compose-stack med PostgreSQL og `pil-filer`-volumen
- nødvendige applikationshemmeligheder gendannet via separat secret-recovery
- ingen produktions-DNS, brugere eller udgående e-mail
- ved S3-storage: separat endpoint og credentials samt en tom bucket
- netværks- og adgangskontrol, der holder testdata isoleret

Kopiér de dekrypterede `pil-db.dump`, `pil-files.tar.gz` og eventuelle `pil-s3-objects.tar.gz` til et beskyttet backup-katalog på destinationen. Brug ikke en eksisterende installation med data, der skal bevares.

Før restore skal operatøren visuelt og via konfiguration verificere, at destinationen er den isolerede testinstallation, og at dens database, filvolumen og S3-bucket ikke deles med produktion.

## 5. Kør restore

Kør restore-scriptet fra den tilsvarende PIL-checkout på destinationen. Kommandoen er bevidst destruktiv for destinationens database og filvolumen:

```bash
PIL_RESTORE_CONFIRM=RESTORE-PIL \
  bash scripts/restore-compose.sh /path/to/decrypted-backup
```

Scriptet kontrollerer backupchecksums, PostgreSQL-dump, filarkiv og eventuelt S3-arkiv. Det stopper applikationens writers, gendanner S3-objekter før databasen og gendanner derefter filvolumen. Det kontrollerer til sidst, at Compose-stakkens services er sunde.

Ved fejl: stop øvelsen, gem relevante fejlmeddelelser uden secrets og undersøg årsagen. Genkør ikke mod en destination, der kan indeholde delvist gendannede data, uden først at kassere og genoprette det isolerede miljø.

## 6. Verificér gendannede data og funktion

En grøn Compose-health-status er nødvendig, men ikke tilstrækkelig. Kontrollér mindst:

1. Alle forventede services er `running/healthy`.
2. En testadministrator kan logge ind i det isolerede miljø.
3. Repræsentative organisationer, brugere, relationer, opgaver og node-/scoredata findes.
4. Repræsentative lydoptagelser og andre filobjekter kan hentes gennem PIL's API/storage interface.
5. For S3-storage: oprindelige storage keys findes i den nye bucket, objekter kan læses, og indholdets SHA-256 svarer til backup-manifestet.
6. Adgangskontrol er stadig håndhævet gennem API'et; objektbucket er ikke offentlig.
7. E-mail og andre eksterne integrationer er fortsat isoleret og har ikke sendt beskeder til rigtige brugere.

Brug syntetiske testkonti til login- og adgangskontroltest. Registrér ikke personoplysninger eller indhold fra backup'en i en rapport.

## 7. Afslut og ryd op

- Stop og kassér det isolerede restore-miljø efter godkendt test.
- Slet dekrypterede artefakter og den midlertidige private identity efter organisationens sikkerhedsprocedure.
- Bevar kun den godkendte øvelsesrapport uden secrets eller unødvendige personoplysninger.
- Registrér varighed, backupens alder, eventuelle manuelle trin, fejl og forbedringspunkter.
- Hvis restore ikke lykkes, opret en driftsafvigelse med ansvarlig og frist. En mislykket øvelse må ikke markeres som bestået alene fordi backup-checksum er grøn.

## 8. Hvad CI allerede dækker

Workflowet `.github/workflows/ubuntu-cross-host-restore.yml` tester et syntetisk komplet forløb på uafhængige Ubuntu-runners med separate RustFS-buckets. Det kontrollerer database-markør, lokal fil, database-linket S3-key og de gendannede S3-bytes.

CI tester kode og et syntetisk recovery-forløb. Den kan ikke verificere organisationens faktiske off-site-konto, private age identity, gendannede produktionshemmeligheder, dataplacering eller konkrete server. Denne procedure lukker ikke disse huller automatisk; den beskriver den manuelle, installationsspecifikke øvelse, der skal udføres og dokumenteres.

## Relaterede vejledninger

- `docs/operations/automated-offsite-backups.md`
- `docs/operations/offsite-backup-monitoring.md`
- `docs/operations/encrypted-backups-and-secrets.md`
- `docs/operations/s3-object-storage-recovery.md`
- `docs/operations/ubuntu-server-installation.md`
- `docs/deployment/docker-installation.md`
