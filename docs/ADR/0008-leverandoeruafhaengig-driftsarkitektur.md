# ADR 0008 – Leverandøruafhængig driftsarkitektur

- **Status:** Accepteret
- **Dato:** 2026-12-19
- **Beslutningsejer:** Produktejer
- **Relateret:** Issue #60 – Driftsberedskab

## Kontekst

PIL skal kunne drives sikkert på almindelige Ubuntu-servere og kunne flyttes mellem hostingudbydere eller til egen/institutionel infrastruktur uden ændringer i applikationens domænelogik.

At vælge en hostingudbyder må ikke samtidig betyde, at PIL bindes til udbyderens proprietære compute-, database-, storage-, netværks- eller deployments-API'er. Leverandøruafhængighed betyder dog ikke, at drift er uden eksterne afhængigheder: en hostingudbyder behandler data og stiller fysisk infrastruktur til rådighed, og en flytning kræver planlagt migration, DNS-ændring og restore.

PIL har allerede et Ubuntu/Docker Compose-installationsspor, PostgreSQL, krypteret backup med age, off-site-overførsel via rclone og en S3-kompatibel storage-adapter. Disse komponenter er delvist CI-verificerede. CI er ikke dokumentation for en faktisk produktionsinstallation, EU-dataplacering eller en gennemført migration mellem leverandører.

## Beslutning

PIL anvender følgende leverandøruafhængige driftskontrakt:

1. **Compute og deployment**
   - Standard Linux-servere med Ubuntu LTS, Docker Engine og Docker Compose.
   - PIL's egne Dockerfiles, Compose-konfigurationer og installationsscripts er deployment-kontrakten.
   - Ingen afhængighed af en bestemt cloududbyders kontrolplan, proprietære VM API, serverless-platform eller orkestreringsprodukt.
   - Første verificerede platformmatrix er Ubuntu 22.04/24.04 LTS på amd64. Andre platforme kræver særskilt accepttest.

2. **Database**
   - PostgreSQL er den vedvarende database og driftes som standard af PIL i den kontrollerede Compose-stack.
   - Backup og restore skal kunne udføres med PostgreSQL-standardværktøjer og dokumenterede formater.
   - En udbyders proprietære databaseprodukt må ikke være en forudsætning for at starte eller gendanne PIL.

3. **Objekt- og fillagring**
   - Applikationens eksterne objektlagergrænse er S3-kompatibel API, konfigureret via endpoint, region, bucket og credentials.
   - Ingen applikationskode må afhænge af en bestemt leverandørs SDK eller kontrolplan.
   - Den nuværende adapter anvender path-style object URLs. En konkret S3-tjeneste skal derfor bestå PIL's kompatibilitetstest; betegnelsen S3-kompatibel er ikke i sig selv tilstrækkelig dokumentation.
   - Lokal privat fillagring kan anvendes i den eksisterende Compose-installation. Flytning mellem lokal lagring og objektlager kræver en dokumenteret dataflytning og verifikation af metadata og filer.

4. **Backup og recovery**
   - Backup af database og filer skal kunne eksporteres i dokumenterede, leverandøruafhængige formater.
   - Backup krypteres med age, hvor recovery-identiteter kontrolleres af PIL's driftsansvarlige og opbevares separat fra server og backupdestination.
   - Off-site-overførsel anvender rclone-konfigurerede remotes; destinationen må ikke være bundet til hostingudbyderens egen compute-konto.
   - En backup er først operationelt accepteret, når den er dekrypteret og gendannet på en separat, ren Ubuntu-host, og PIL's data og funktioner er verificeret.

5. **Netværk, domæne og identitet**
   - Domæne, DNS, TLS-certifikater og administratoradgange skal kunne kontrolleres uafhængigt af hostingudbyderen.
   - Offentlig trafik går gennem en standard HTTPS reverse proxy. PostgreSQL og interne services eksponeres ikke direkte på internettet.
   - Flytning må ikke kræve, at brugernes identitet eller adgangsdata oprettes på ny hos en hostingudbyder.

6. **Dataplacering og underdatabehandlere**
   - Før pilot skal hosting, database, objektlager, backup, e-mail og eventuelle eksterne AI-tjenester vurderes hver for sig.
   - Produktionsdata skal placeres i EU/EØS som udgangspunkt og i overensstemmelse med den dataansvarliges godkendte krav.
   - Faktisk juridisk enhed, datacenterregion, supportadgang, underdatabehandlere, backupregion og eventuelle tredjelandsoverførsler dokumenteres i underdatabehandlerlisten.
   - En leverandørs markedsføring eller valg af EU-region er ikke alene tilstrækkelig dokumentation for dataresidency eller GDPR-godkendelse.

## Krav før en hostingudbyder kan vælges

En kandidat skal kunne opfylde alle følgende krav:

- Tilbyde almindelig Ubuntu LTS-server eller tilsvarende standard Linux-miljø med Docker Engine og Compose.
- Give PIL kontrol over OS, firewall, netværk, disk og backup-adgang.
- Dokumentere fysisk dataplacering og relevante juridiske enheder for alle tjenester, der behandler PIL-data.
- Tillade eksport af database og filer uden proprietært format.
- Understøtte separat off-site-backup, som PIL kan hente og gendanne uden udbyderens kontrolplan.
- Tillade at domæne/DNS og krypteringsnøgler kontrolleres uafhængigt.
- Have en dokumenteret exit- og sletteprocedure, herunder håndtering af snapshots og backupkopier.

En hostingudbyder vælges først efter en særskilt sammenligning og produktejerens beslutning. Denne ADR vælger ingen leverandør, region, konto eller kontrakt.

## Portabilitetsaccept

Leverandøruafhængighed er ikke dokumenteret alene ved arkitekturdiagrammer. Følgende skal kunne gennemføres og registreres:

1. Installer PIL på en ren Ubuntu 22.04 eller 24.04 amd64-host uden udbyderspecifikke API-kald.
2. Start hele Compose-stakken med dokumenteret konfiguration og private secrets.
3. Tag en konsistent database- og filbackup, krypter den med PIL-kontrollerede nøgler, og overfør den til en uafhængig destination.
4. Gendan backup på en anden ren Ubuntu-host uden adgang til kildens hostingkonto.
5. Verificér databaseintegritet, filantal/checksums, login, relationer, lektier, lyd-/nodefiler og adgangskontrol.
6. Verificér objektlageradapteren mod den konkrete kandidat med PUT, GET, checksum, DELETE og forventet 404 efter sletning.
7. Registrér tidsforbrug, afvigelser, nødvendige manuelle trin og eventuel datatabsmargin.

CI-tests med syntetiske data er nyttige deltests, men erstatter ikke denne portabilitetsøvelse med de valgte driftskomponenter.

## Konsekvenser

**Fordele**
- Hosting kan udskiftes uden at omskrive PIL's domæne- eller brugerflows.
- Database, filer og backup kan eksporteres med standardværktøjer og åbne formater.
- Hostingvalg bliver en drifts- og kontraktbeslutning frem for en arkitekturlåsning.

**Omkostninger og begrænsninger**
- PIL har selv ansvar for OS-opdateringer, Docker, PostgreSQL, overvågning, backup, recovery og kapacitetsstyring.
- Flytning er ikke automatisk: DNS, secrets, TLS, datakopiering og restore skal planlægges og testes.
- S3-kompatible implementationer kan afvige i endpoint-adressering, bucket-administration, versionering og øvrige features. Hver kandidat skal testes mod den funktionalitet PIL faktisk bruger.
- Eksterne tjenester som e-mail og AI-fortolkning er særskilte afhængigheder og kræver egne adapter-/exitbeslutninger.

## Ikke besluttet i denne ADR

- Hostingudbyder, fysisk datacenter og region.
- Objektlager- og off-site-backupleverandør.
- E-mailleverandør og AI-databehandler.
- RPO/RTO, kapacitetsniveau og driftsbudget.
- Endelig produktionsgodkendelse, DPIA og databehandleraftaler.

Disse forhold forbliver åbne P0-beslutninger under issue #60 og skal dokumenteres i `docs/gdpr/underdatabehandlere.md`, når de er verificeret.
