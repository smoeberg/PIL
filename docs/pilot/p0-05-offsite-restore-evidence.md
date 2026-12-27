# P0-05 — faktisk restore fra off-site backup

## Formål

P0-05 er først **Produktionsgodkendt**, når PIL er gendannet fra et faktisk off-site backup-sæt på en separat, isoleret destination og den gendannede installation er funktionelt verificeret.

Kode, CI-tests, checksum-health-checks og et dokumenteret restore-runbook er nødvendige forudsætninger, men er **ikke** evidens for en faktisk produktionsrestore.

## Statusmodel

| Niveau | Krav | Status |
| --- | --- | --- |
| Implementeret | Backup, off-site-kopi, kryptering og restore-workflow findes i repositoryet | Ja |
| Testet | Automatiske backup/restore-tests og cross-host CI er grønne | Ja, jf. CI |
| Valideret | Et faktisk off-site backup-sæt er hentet og restored på en separat host | **Mangler evidens** |
| Produktionsgodkendt | Restore er gennemført, funktionelt verificeret, rapporteret og accepteret af ansvarlig | **Blokeret** |

## Acceptance criteria

En P0-05 restore-øvelse må kun markeres som bestået, hvis alle punkter er dokumenteret:

1. Et konkret backup-timestamp fra den godkendte off-site destination er valgt.
2. Backup-sættets checksums er verificeret.
3. Den faktiske age identity/recovery-procedure er anvendt uden at eksponere secrets.
4. Database og filarkiv er dekrypteret.
5. Hvis installationen bruger S3-storage, er S3-arkivet også dekrypteret og restored til en **ny, tom** destinationsbucket.
6. Restore er udført på en separat og isoleret Ubuntu-host/testinstallation.
7. Restore-scriptet er kørt mod den isolerede destination.
8. PostgreSQL, filstorage og eventuel S3-storage er gendannet.
9. Compose-stackens services er sunde efter restore.
10. Login, adgangskontrol, repræsentative database-relationer og repræsentative lyd-/filobjekter er verificeret.
11. For S3-storage er storage keys og SHA-256-indhold verificeret mod backup-manifestet.
12. Ingen produktionsmail, produktions-DNS eller andre produktionsintegrationer er blevet aktiveret under øvelsen.
13. Restore-miljø, dekrypterede artefakter og midlertidige identities er ryddet op efter organisationens procedure.
14. En øvelsesrapport er gemt uden passwords, tokens, private keys eller unødvendige personoplysninger.

## Evidence record

Udfyld denne sektion efter den faktiske øvelse:

- **Dato/tid (UTC):** TODO
- **Ansvarlig operatør:** TODO
- **PIL commit/version:** TODO
- **Backup timestamp:** TODO
- **Off-site destination:** TODO (identifikator, ikke credentials)
- **Storage mode:** TODO (local / S3)
- **Restore host:** TODO
- **Destination bucket:** TODO / N/A
- **Backup checksum:** PASS / FAIL
- **Age decrypt:** PASS / FAIL
- **Database restore:** PASS / FAIL
- **File restore:** PASS / FAIL
- **S3 restore:** PASS / FAIL / N/A
- **Compose health:** PASS / FAIL
- **Application login:** PASS / FAIL
- **Authorization checks:** PASS / FAIL
- **Representative data verification:** PASS / FAIL
- **Representative audio/file verification:** PASS / FAIL
- **S3 SHA-256 verification:** PASS / FAIL / N/A
- **External integrations isolated:** PASS / FAIL
- **Cleanup complete:** PASS / FAIL
- **Restore duration:** TODO
- **Observed deviations:** TODO
- **Follow-up actions / owner / due date:** TODO

### Approval

- **Restore exercise result:** PASS / FAIL
- **Technical reviewer:** TODO
- **Operations owner:** TODO
- **Production-readiness decision:** APPROVED / BLOCKED
- **Decision date:** TODO

## Execution reference

The authoritative execution procedure is `docs/operations/periodic-offsite-restore-drill.md`.

The procedure requires an isolated destination and states that a checksum/health check alone is not a successful restore exercise.

## Why this remains a production blocker

The repository can prove that the restore mechanism is implemented and automatically exercised against synthetic infrastructure. It cannot prove that the organisation's actual off-site account, age recovery material, production secrets, data location, backup contents, and real deployment host work together.

Therefore this file must not be changed to `PASS` until the evidence record describes a **real** off-site restore. The evidence must come from the actual installation/operations environment, not from a repository-only test.

## P0-05 exit rule

P0-05 closes only when:

**actual off-site backup → isolated restore → application verification → evidence record → technical/operations approval**

has been completed successfully.

A green CI run does not close P0-05.