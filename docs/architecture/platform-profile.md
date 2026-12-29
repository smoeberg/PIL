# Platformprofil som identitetskilde

PIL's platformidentitet vedligeholdes alene i `PlatformProfile` via PIL-admins GUI.
Der må ikke findes virksomhedsnavne, CVR-numre, adresser eller kontaktoplysninger
som kodekonstanter, miljøvariabler, seed-data eller skjulte standardværdier.

## E-mail

- SMTP-konfigurationen indeholder kun transportoplysninger og den tekniske afsenderadresse.
- Afsenderens viste navn læses ved hver afsendelse fra `PlatformProfile.displayName`,
  med `legalName` som alternativ, hvis visningsnavnet ikke er udfyldt.
- Hvis begge navne mangler, fejler afsendelsen lukket; der bruges ikke et produktnavn
  eller en miljøbaseret fallback.
- Skabeloner kan bruge `{{companyDisplayName}}`, `{{companyLegalName}}`,
  `{{companyCvrNumber}}`, `{{companyAddressLine1}}`, `{{companyPostalCode}}`,
  `{{companyCity}}`, `{{companyRegion}}`, `{{companyCountry}}`,
  `{{companyContactName}}`, `{{companyContactEmail}}`, `{{companyContactPhone}}`
  og `{{companyWebsite}}`.
- Et manglende profilfelt vises som `Ikke konfigureret`. Det er ikke en juridisk
  erklæring og må ikke bruges til at færdiggøre eller underskrive aftaler.
- Profilværdier overskriver eventuelle tilsvarende variabler fra mailkaldere, så
  afsenderen ikke kan forfalskes gennem en jobpayload.
- Tidligere mailskabelonversioner bevarer deres tekst og version, men får den
  aktuelle virksomhedsprofil ved afsendelse. Hvis historisk afsenderidentitet skal
  kunne dokumenteres, kræver det en særskilt, revisionssikker snapshot-model.

## Dokumenter og juridisk status

De eksisterende filer under `docs/gdpr/` er fortsat arbejdsudkast, ikke
runtime-genererede dokumenter. Denne integration ændrer ikke deres juridiske
indhold eller fastslår dataansvarlig/databehandler. PDF-/aftalegenerering er
ikke implementeret i denne leverance. Før sådanne dokumenter kan udstedes,
skal en separat dokumentrenderer hente samme profilservice og blokere endelig
generering, når obligatoriske oplysninger eller juridiske godkendelser mangler.
