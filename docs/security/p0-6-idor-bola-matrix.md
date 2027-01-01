# P0-06 — IDOR/BOLA-testmatrix

**Status:** Delvis, testverificeret dækning. P0-06 er **ikke lukket**.

Matrixen bruger to adskilte tenants, direkte API-kald og PostgreSQL-assertioner. Den er ikke en erstatning for produktions-IAM-validering eller en uafhængig ekstern sikkerhedsreview.

## Dækkede scenarier

| Område | Fremmed-ID-/tenants scenarie | Verificeret resultat | Evidens |
| --- | --- | --- | --- |
| Organisationsadministrator | Fremmed organisationsaudit, organisations-PATCH, medlems-PATCH/DELETE samt invitation create/list/revoke | 404/403; organisationsdata, medlemskab og invitation forbliver uændrede | `tenant-isolation.postgres.integration.test.ts` |
| Fler-organisation | Samme bruger er admin i Tenant A og lærer i Tenant B; en anden bruger er elevmedlem i både Tenant A og B, men har kun aktiv undervisningsrelation i A | Admin-overview/audit/organisations-PATCH er afgrænset til A; lærerens uvedkommende B-opgave afvises, mens egen opgave via aktiv relation tillades; elevens B-medlemskab alene giver ikke adgang til B-opgaven; øvrige admin-/revocation-forløb bevares | `tenant-isolation.postgres.integration.test.ts` |
| Opgaver og scorelag | Fremmed læsning, redigering, sletning og lærer-revision | 403; opgavens titel, scorelag og revisionstal forbliver uændrede | `tenant-isolation.postgres.integration.test.ts` |
| Lyd, analysejobs, AI og feedback | Fremmed filadgang, joboprettelse, AI-beslutning, delingsændring, sletning og feedback-sletning | 403; filadgang, job, AI-status og feedback forbliver uændrede | `tenant-isolation.postgres.integration.test.ts` |
| Øvesessioner, relationer, progression og nodeversioner | Fremmed sessionopdatering, relationsafslutning, progression-profile og node score/structure | 403/404; relationen forbliver aktiv, og ingen fremmed data ændres | `tenant-isolation.postgres.integration.test.ts` |
| Progressionsrapporter | Lærerrapport for elev med tidligere afsluttet relation | Opgaver, øvesessioner og delt feedback fra tidligere relation udelades uden en aktiv historikgrant; PENDING-grant giver ikke adgang | `report-relationship-scope.postgres.integration.test.ts` |
| Elev-/lærernoter, journal og lektioner | Fremmed note-redigering/sletning, journal læsning/skrivning og lektionsændring | 403/404; noter, journal og lektion forbliver uændrede; lister udelader fremmed data | `tenant-isolation.postgres.integration.test.ts` |
| Beskeder | Fremmed trådslæsning, beskedoprettelse og læsestatus | 403; ingen ny besked og ingen ændret `readAt` | `tenant-isolation.postgres.integration.test.ts` |
| Billedlogin | Organisationsadministrator fra Tenant A forsøger at læse, aktivere eller deaktivere billedlogin for elev i Tenant B | 403; ingen loginindstilling oprettes eller ændres; samme administrator kan administrere elev i egen tenant | `tenant-isolation.postgres.integration.test.ts` |
| Platformadministration | Organisationsadministrator forsøger at læse globale brugere, organisationer, audit, relationer, mailkonfiguration/-skabeloner, driftsstatus/-retention/-storage og platformprofil samt ændre brugerstatus, oprette organisation, ændre mailkonfiguration/-skabelon eller platformprofil og sende/verificere mail | 403 på de testede platform-admin-routes; brugerstatus, organisationsdata, mailkonfiguration, skabelonantal og platformprofil forbliver uændrede | `tenant-isolation.postgres.integration.test.ts` |
| Historikgrants og notifikationer | Fremmed approve/revoke og notifikationslæsning | Grant forbliver `PENDING`; notifikation returnerer `updated: 0` og forbliver ulæst; lister er brugerafgrænsede | `tenant-isolation.postgres.integration.test.ts` |
| Upload og kontosletning | En elevupload færdiggøres efter DELETE /me har vundet kapløbet | Uploaden returnerer 409; AudioAsset er slettet; den reserverede key genåbner et PENDING-slettejob, og retention-worker fjerner objektet | audio-access-race.postgres.integration.test.ts / PR #475 |
| Samtidighed og tilbagekaldelse | Relationafslutning og kontosletning under pending writes | Eksisterende deterministiske PostgreSQL-racer verificerer afviste writes og uændrede ressourcer | `organization-admin-race.postgres.integration.test.ts`, `audio-access-race.postgres.integration.test.ts`, `audio-sharing-race.postgres.integration.test.ts`, `message-lesson-account-race.postgres.integration.test.ts`, `feedback-ai-account-race.postgres.integration.test.ts`, `score-layer-account-race.postgres.integration.test.ts` |

## Åbne gates

- Matrixen dækker ikke automatisk nye eller ændrede endpoints; nye følsomme routes skal tilføjes som negative scenarier.
- Flere kombinationer af samme bruger med medlemskaber i flere organisationer skal fortsat dækkes systematisk på PostgreSQL; regressionen dækker nu både læreradgang via en konkret aktiv relation i Tenant B og afvisning af elevadgang, hvor Tenant B-medlemskab ikke ledsages af en aktiv relation.
- Den faktiske private bucket, objekt-IAM og direkte objekt-URL-adgang skal valideres i det valgte produktionsmiljø.
- En uafhængig ekstern sikkerhedsreviewer skal gennemføre og dokumentere reviewet; denne matrix kan ikke erstatte det.

## Kørsel

```bash
pnpm db:generate
CI=true pnpm --filter @pil/api test
```
