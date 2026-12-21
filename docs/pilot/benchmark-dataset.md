# Muse benchmarkdatasæt — PIL-004

**Status:** Manifestskabelon og automatisk validering er implementeret. Der er ikke etableret eller godkendt et rigtigt datasæt, og der er ikke kørt en benchmark på rigtige optagelser.

## Formål og afgrænsning

Dette dokument fastlægger datagrundlaget for Muses performer-adskilte evaluering. Det er en protokol og en teknisk kontrakt, ikke en godkendelse af elevrettet feedback. Syntetiske fixtures kan bevise validering og runtimeintegration, men ikke musikalsk nøjagtighed eller kalibrering.

Der skal ikke committes rå optagelser, reference-MIDI, samtykker, kontaktoplysninger eller andre persondata til repository'et. Et reelt manifest oprettes først, når kildematerialet, rettigheder og adgang er godkendt.

## Manifestkontrakt

Manifestet er JSONL med én optagelse pr. linje. Schemaet står i [`apps/muse-runtime/manifest-schema.json`](../../apps/muse-runtime/manifest-schema.json), og den genbrugelige kontrol står i [`apps/muse-runtime/manifest.py`](../../apps/muse-runtime/manifest.py).

Hver post skal have:

| Felt | Betydning |
|---|---|
| `id` | Unikt, pseudonymt optagelses-ID |
| `split` | Præcis ét af `train`, `validation` eller `test` |
| `group_id` | Konstant pseudonymt performer-ID på tværs af sessioner |
| `audio` | Original lydfil, relativt til manifestet |
| `reference_midi` | Uafhængigt kvalitetssikret MIDI af det faktisk spillede |
| `instrument` | Instrument og relevant kontekst |
| `recording_device` | Optageenhed/mikrofontype og relevant opsætning |
| `room` | Rum og optagemiljø |
| `noise` | Valgfri eksplicit støjcondition; hvis den mangler, bruges `room` som fallback |
| `repertoire` | Stykke/passage og nodegrundlag |
| `level` | Performerens niveau eller kontrolleret testniveau |
| `annotation_uncertainty` | Eksplicit beskrivelse af usikre, ambigue eller manglende annotationer |
| `provenance` | Objekt med kilde-, rettigheds-, adgangs- og QC-oplysninger |

`provenance` skal have:

| Felt | Krav |
|---|---|
| `source` | Lovlig kilde eller kontrolleret syntetisk kilde og indsamlingsprotokol |
| `subject_type` | `adult`, `child` eller `synthetic` |
| `consent_status` | `approved` eller `not-applicable`; `child` kræver `approved` |
| `legal_basis` | Dokumenteret behandlingsgrundlag eller syntetisk grundlag |
| `access_approved` | Skal være `true`; ellers afvises posten |
| `retention` | Reference til opbevarings-, retention- og sletningsregel |
| `original_recording` | Skal være `true` for den originale optagelse |
| `reference_midi_qc.status` | Skal være `independent` |
| `reference_midi_qc.reviewer_id` | Pseudonymt ID på den uafhængige kvalitetskontrollør |

Valideringen afviser desuden manglende filer, dublerede ID'er og filreferencer, ugyldige splits, performer-leakage, absolute paths og paths, der bryder ud af manifestkatalogen, samt ufuldstændig provenance. Den kontrollerer tilstedeværelse og intern konsistens — den beviser ikke selv, at et samtykke eller en juridisk godkendelse er ægte. Det kræver den separate dataansvarlige godkendelse nedenfor.

## Dataadgang, samtykke, retention og sletning

Ingen elev- eller børneoptagelser må bruges, før samtykke, behandlingsgrundlag og adgang er godkendt. Indtil da bruges lovligt indsamlede voksne optagelser eller kontrollerede syntetiske testmaterialer.

Før et reelt datasæt oprettes, skal den dataansvarlige udfylde en separat godkendelsespost med:

- dataansvarlig og formål,
- kilde, rettigheder og eventuelle licens-/samtykkeforhold,
- behandlingsgrundlag og eventuelt samtykke for børn,
- hvem der har adgang, og hvordan adgangen kontrolleres,
- opbevaringssted, retention og konkret sletningsdato/regel,
- uafhængig annotatør og håndtering af uenighed/usikkerhed.

Disse oplysninger må ikke erstatte de faktiske godkendelser. Manifestet må kun indeholde pseudonyme referencer og nødvendig metadata, ikke navne, e-mailadresser, samtykker eller rå lyd.

## Performer-split og ground truth

- Alle optagelser fra samme `group_id` skal ligge i præcis ét split.
- Opdelingen sker på performer, ikke på tilfældige noter eller optagelser.
- `train` bruges kun til tilpasning; `validation` bruges til valg og feilanalyse; `test` forbliver urørt til den endelige evaluering.
- Reference-MIDI skal beskrive det faktisk spillede, ikke blot nodearkets tilsigtede toner, og skal kontrolleres uafhængigt.
- Usikre toner og uenighed mellem annotatører markeres eksplicit og må ikke stiltiende blive sikre labels.

## Validering og tests

Kør de fokuserede tests fra repository-roden:

```bash
python apps/muse-runtime/test_manifest.py
```

Testsene bruger kun midlertidige syntetiske dummy-filer. De dækker gyldige performer-adskilte splits samt afvisning af manglende filer, dubletter, ugyldige splits, performer-leakage, manglende metadata/provenance og ikke-godkendt børnedata. De er ikke en musikalsk evaluering.

Evaluatoren kalder samme validering før transskription:

```bash
python apps/muse-runtime/evaluate_transcriptions.py \
  --manifest ./dataset/manifest.jsonl \
  --runtime-url http://127.0.0.1:8001 \
  --output ./evaluation/report.json
```

## Næste gate

Et reelt `manifest.jsonl` kræver godkendt kildematerial, originale optagelser, uafhængigt kontrolleret reference-MIDI, komplet metadata og udfyldt dataadgangs-/retentionsdokumentation. Først derefter kan fase 1's datasætleverance siges at være færdig. Workerens afstå-regel ændres ikke af denne skabelon.
