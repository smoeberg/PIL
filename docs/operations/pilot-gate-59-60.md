# Pilotgate for issue #59 og #60

**Status:** Provider-neutral arbejdsplan – ikke en juridisk godkendelse, driftsgodkendelse eller pilotaccept.

## Formål og afgrænsning

Issue #59 (GDPR og AI-governance) og issue #60 (driftsberedskab) er fælles blokeringer før pilot med rigtige elevdata. Planen samler beslutninger og evidens, så arbejdet kan opdeles uden at vælge en leverandør på forhånd.

Denne plan vælger ikke hosting, objektlager, backup, e-mail eller AI-leverandør. Den deployer ikke noget, åbner ikke offentlige endpoints og aktiverer ikke musikalsk AI-feedback. Rigtige elev- og børneoptagelser må ikke bruges i nye testforløb, før de relevante godkendelser foreligger.

## Beslutningsregister

| Beslutning | Ansvarlig | Nuværende status og nødvendig evidens |
| --- | --- | --- |
| Dataansvarlig og signatur på databehandleraftale | Kommune/produktejer | Åben; navn på dataansvarlig, signatur og aftale skal dokumenteres. |
| Hosting og fysisk dataplacering | Produktejer og driftsansvarlig | Åben; vælg driftsmodel og dokumentér region, juridisk enhed og dataplacering. |
| Database, objektlager og off-site-backup | Driftsansvarlig | Åben; vælg leverandører og verificér adgang, eksport, region og exit. |
| E-mailleverandør | Driftsansvarlig | Åben; dokumentér dataplacering samt leverings-, bounce- og fejlflow. |
| Mistral og øvrig AI-behandling | Dataansvarlig og produksejer | Åben; AI forbliver deaktiveret/afstået, indtil dataflow og godkendelser er afklaret. |
| RPO, RTO, retention og sletning | Dataansvarlig og driftsansvarlig | Åben; fastlæg accepterede værdier og godkendt politik. |
| Behandlingsgrundlag, information og DPIA | Dataansvarlig/DPO | Åben; udfyld og godkend dokumenterne med kommunens rådgivere. |
| AI Act-vurdering | Dataansvarlig og juridisk rådgiver | Åben; færdiggør vurderingen før AI-funktionen aktiveres. |

## Første afgrænsede leverance

Udfyld beslutningsregisteret med ejer, dato og evidenshenvisning for hver række. Brug kun provider-neutrale oplysninger i repositoryet; hemmeligheder, private nøgler, kontonøgler og unødvendige personoplysninger må ikke indsættes.

Den tekniske indtastningsflade er `/admin/operations-settings`. Den gemmer kun ikke-følsomme driftsmetadata og er ikke en juridisk eller driftsmæssig godkendelse.

Herefter kan arbejdet opdeles i to spor:

### Spor A – drift under #60

1. Dokumentér det valgte driftsmiljø og opdatér [underdatabehandlerlisten](../gdpr/underdatabehandlere.md).
2. Fastlæg RPO/RTO og vælg en off-site-destination, som driftsansvarlig kan kontrollere uden leverandørens kontrolplan.
3. Installér og kontrollér de relevante timere på det faktiske miljø. Kobl health-, backup-, retention- og mailalarmer til organisationens godkendte modtager.
4. Gennemfør en installationsspecifik restore på en separat host med de faktiske recovery-nøgler og godkendt testdata. Dokumentér resultat, afvigelser og verifikation af login, relationer, lektier, filer og adgang.
5. Verificér e-mail-flowet ende-til-ende, retry og permanent fejl. En invitation må ikke fremstå leveret, når leveringen er fejlet.
6. Lad repository-ejeren verificere branch protection og produktionsadgang; integrationsadgang alene er ikke nok.

### Spor B – governance under #59

1. Send [GDPR-materialet](../gdpr/README.md) til kommunens databeskyttelsesrådgiver og aftal databehandleraftalen samt underdatabehandlerlisten.
2. Gennemfør [DPIA-input](../gdpr/dpia-input.md) og risikovurderingen sammen med dataansvarlig/DPO.
3. Fastlæg behandlingsgrundlag, forældre-/elevinformation og eventuelt samtykkeflow.
4. Færdiggør [AI Act-forhåndsvurderingen](../gdpr/ai-act-forhandsvurdering.md) med juridisk rådgivning.
5. Opdatér de godkendte dokumenter og log senere beslutninger som ADR'er. Udkast i repositoryet tæller ikke som godkendelse.

## Acceptkriterier for pilotgate’et

- #59 kan først lukkes, når de krævede aftaler, godkendelser og informationsmaterialer foreligger skriftligt.
- #60 kan først lukkes, når det valgte miljø har dokumenteret backup/restore, monitorering, retention og e-mailaccept.
- Ingen rigtige elevdata må behandles i pilot, før de relevante godkendelser er på plads.
- Musikalsk AI-feedback forbliver afstået, indtil også Muse-valideringen i #57 og de pædagogiske acceptkriterier i #61 er opfyldt.
- En grøn CI-kørsel eller en read-only statusrapport er ikke erstatning for installationsspecifik evidens.

## Relaterede dokumenter

- [Pilotdrift – verificeret status og åbne beslutninger](pilotdrift-status.md)
- [Staging-readiness-checkliste](staging-readiness-checklist.md)
- [Periodisk off-site restore-øvelse](periodic-offsite-restore-drill.md)
- [ADR 0008 – leverandøruafhængig driftsarkitektur](../ADR/0008-leverandoeruafhaengig-driftsarkitektur.md)
- [Muse go/no-go](../pilot/muse-go-no-go.md)
