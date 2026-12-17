# Krypteret PIL-backup og håndtering af nøgler

## Afgrænsning

PIL's almindelige \`scripts/backup-compose.sh\` laver et konsistent PostgreSQL-dump og et arkiv af \`pil-filer\`. Det nye age-wrapperlag krypterer begge filer, før de kan kopieres til off-site-lager. Det ændrer ikke den eksisterende backup-/restoremekanisme.

Kryptering er kun ét lag. Backupdestinationen skal stadig være separat fra serveren, adgangsbegrænset, have passende retention og være omfattet af organisationens databehandler- og slettekrav.

## Nøglemodel

- Brug \`age\` (Ubuntu-pakken \`age\`) og en eller flere age-modtagere (\`age1...\`).
- Generér private age-identiteter på en separat, betroet administrationsmaskine – ikke på PIL-serveren.
- Opbevar private identiteter offline eller i organisationens godkendte secrets vault. Begræns adgang, og hav en dokumenteret, separat recovery-kopi.
- Kun den offentlige recipientstreng placeres på backupserveren. Den er ikke hemmelig.
- Flere recipients kan angives, så flere udpegede recovery-ansvarlige kan dekryptere backup. Fjernelse af en recipient påvirker ikke allerede eksisterende backups.
- Mistet privat nøgle betyder, at backup ikke kan dekrypteres. Afprøv recovery-nøglen før backup sættes i drift.

Eksempel på separat administrationsmaskine:

\`\`\`bash
age-keygen -o pil-backup-identity.txt
chmod 600 pil-backup-identity.txt
age-keygen -y pil-backup-identity.txt
\`\`\`

Gem den viste \`age1...\` recipient på PIL-serveren i en beskyttet driftskonfiguration. Del eller upload aldrig \`pil-backup-identity.txt\` til serveren som del af den normale backup.

## Opret krypteret backup

Installer \`age\` på Ubuntu-serveren, og kør fra repositoryets rod som en bruger med adgang til Docker:

\`\`\`bash
sudo apt-get update
sudo apt-get install -y age
PIL_BACKUP_AGE_RECIPIENTS="age1..." bash scripts/backup-encrypted-compose.sh /var/backups/pil
\`\`\`

\`PIL_BACKUP_AGE_RECIPIENTS\` kan indeholde flere recipients adskilt af mellemrum. Wrapperen:

1. Kører den eksisterende konsistente Compose-backup.
2. Krypterer database- og filarkivet hver for sig med alle recipients.
3. Skriver \`SHA256SUMS.age\` for de krypterede filer.
4. Fjerner de ukrypterede filer fra backupmappen, når begge krypteringer og checksums er lykkedes.

Upload kun \`*.age\`-filerne til off-site-destinationen. Kopiér ikke private identities eller \`.env\` til samme offentlige/off-site backupmappe.

**Vigtigt om sletning:** Fjernelse af plaintext-filer er ikke en garanti for fysisk overskrivning på SSD'er, copy-on-write-filsystemer, snapshots eller underliggende storage. Brug en adgangsbegrænset backup-/staging-disk og passende kryptering af serverens disk. Begræns adgang til backupmappen.

## Gendan krypteret backup

Overfør den krypterede backup til en frisk, separat PIL-installation. Overfør den private identity via organisationens godkendte secrets/recovery-kanal, ikke via backup-artifactet.

\`\`\`bash
PIL_RESTORE_CONFIRM=RESTORE-PIL \
PIL_BACKUP_AGE_IDENTITY_FILE=/secure/recovery/pil-backup-identity.txt \
bash scripts/restore-encrypted-compose.sh /sti/til/krypteret-backup
\`\`\`

Restore-wrapperen kontrollerer checksums, dekrypterer til en midlertidig mappe med begrænsede filrettigheder og kalder derefter den eksisterende destruktive restore-procedure. Destinationens PostgreSQL skal allerede køre, og restore overskriver destinationens database og filvolume. Brug kun på en frisk eller udtrykkeligt godkendt destination.

## Applikationshemmeligheder (\`.env\`)

Age-backup af database og filer indeholder ikke serverens \`.env\`. Hemmeligheder skal have en separat, kontrolleret recovery-procedure:

- Opbevar produktionshemmeligheder i organisationens godkendte secrets vault eller som en separat age-krypteret konfigurationskopi med samme nøgleadskillelse.
- Læg aldrig \`.env\`, private age-identiteter eller dekrypterede secret-filer i Git, GitHub Actions artifacts eller samme offentlige/off-site backupmappe som applikationsbackup.
- Overfør aldrig hele kilde-\`.env\` direkte oven i destinations-\`.env\`. Destinationsserverens \`POSTGRES_PASSWORD\` skal fortsat matche dens allerede initialiserede PostgreSQL-volume.
- Ved restore skal de relevante kildeværdier genskabes kontrolleret. Især \`SMTP_CREDENTIALS_ENCRYPTION_KEY\` og \`ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY\` skal matche kildeinstallationen for at dekryptere eksisterende værdier. \`JWT_SECRET\` skal bevares, hvis eksisterende sessioner skal fortsætte; ellers bliver de ugyldige. Gennemgå også \`MUSE_BRIDGE_API_KEY\`, \`PIL_RUNTIME_API_KEY\` og eventuelle S3-/SMTP-/Mistral-hemmeligheder.
- Rotér en hemmelighed ved mistanke om kompromittering, og planlæg konsekvenserne for krypterede databaseværdier og aktive sessioner.

Denne PR automatiserer kryptering af database- og filbackup. Den automatiserer **ikke** secrets-vault integration, \`.env\`-recovery, nøgle-rotation, off-site upload, retention eller alarmer. Disse skal godkendes og testes særskilt før pilotdrift.

## CI-test

Workflowet \`.github/workflows/ubuntu-cross-host-restore.yml\` genererer en kortlivet age-identitet til syntetiske testdata, krypterer backup på én Ubuntu-runner og gendanner den på en separat runner. Den private testidentitet overføres kun som et kortlivet CI-artifact for at teste denne syntetiske fixture; det er ikke den anbefalede produktionsnøglemodel.
