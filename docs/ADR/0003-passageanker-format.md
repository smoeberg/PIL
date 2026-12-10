# ADR 0003: Passageanker-format for musikalske koordinater

- **Status:** Foreslået – skal afprøves i nodevisning-poc'en (OpenSheetMusicDisplay)
- **Dato:** 2026-12-06

## Kontekst

Alle undervisningsdata (markeringer, fingersætning, øvetrin, senere lydanalyse) refererer til passager i noderne via `AssignmentPassage.anchor` og `PracticeStep.anchor` (JSON-kolonner i Prisma-datamodellen).

Løsningsskissetens arkitekturregel (Lag 3 → Lag 2) kræver, at ankerne er **musikalske koordinater, ikke visuelle koordinater**. Hvis formatet ikke fastlægges før nodevisningen bygges, risikerer vi, at OSMD-poc'en og øveplanen bliver afhængige af DOM-positioner eller nodebilledkoordinater, som ikke overlever nodeskriftens ændringer.

Ankerne skal samtidig kunne repræsentere både "takt 5–8, højre hånd" (passage) og "takt 3, slag 2" (præcist punkt).

## Beslutning

Ankere gemmes som JSON med et eksplicit `formatVersion`-felt og følgende struktur:

```json
{
  "formatVersion": 1,
  "kind": "passage",
  "measureStart": 5,
  "beatStart": 1,
  "measureEnd": 8,
  "beatEnd": 4,
  "hand": "RH",
  "voice": null
}
```

| Felt | Type | Regler |
|---|---|---|
| `formatVersion` | int | Altid sat. Formatet kan udvides; ændringer der bryder kompatibilitet får ny versionsnummer, og gamle ankre migreres eller tolkes efter gammel regel. |
| `kind` | `"passage"` \| `"point"` | Passage (interval) eller punkt (enkelt slag). `point` bruger kun `measureStart`/`beatStart`. |
| `measureStart` / `measureEnd` | int | Taktnumre som de fremgår af MusicXML (`measure number`-attributten), ikke optælling fra 1. Gentagelser og voltas tælles som skrevet i filen. |
| `beatStart` / `beatEnd` | decimal | Slagposition inden for takten i **fjerdedels-enheder** (1 = taktens første slag), uafhængigt af taktsignatur og MusicXML `divisions`. |
| `hand` | `"RH"` \| `"LH"` \| `"both"` \| null | Kun vejledende – noder skal ikke filtreres efter hånd, det styrer øveplanens formulering. |
| `voice` | int \| null | Stemmenummer fra MusicXML, når relevant. |

**Opløsningsregel:** Et anker opløses mod Lag 2 (den normaliserede musikalske model). Kan ankeret ikke opløses (takten findes ikke, slagpositionen overskrider takten), degraderes brugeroplevelsen kontrolleret: øvetrinnet vises uden node-markering, og læreren kan rette ankeret. Der gættes aldrig.

**PDF-fallback:** PDF-import med visuelt overlay (inden OMR-kvalitetstærsklen er opnået) bruger et separat anker-format med visuelle koordinater (`kind: "pdf-overlay"`, side og position). Visuelle ankre kan ikke konverteres til musikalske ankre automatisk og markeres som lave-evne-data.

## Konsekvenser

- OSMD-poc'en skal kunne vise markering for et givet anker via OSMDs measure/voice-API'er – dette er en del af poc'ens succeskriterium.
- Lydanalyse (senere) kan sammenligne optagelser mod samme anker, når Lag 2 indeholder forventede toner.
- Slagposition i fjerdedels-enheder gør ankre læsbare for mennesker og uafhængige af `divisions`; konvertering fra/til MusicXML-tidspositioner sker ét sted i Lag 2-koden.
- `hand`-feltet er bevidst svagt: det må aldrig bruges til at udelade noder i visningen, da MusicXML-håndtildeling ofte er ufuldstændig.
