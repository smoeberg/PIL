// Selvformulerede læringsmål for niveau 1-8. Målene er skrevet til Pil og er
// IKKE gengivet fra EPTA's prøveprogram, som endnu ikke er tilladt kopieret.
export type LevelGoalSeed = {
  area: string;
  code: string;
  title: string;
  description: string | null;
};

export const levelGoalsCatalog: Record<number, LevelGoalSeed[]> = {
  1: [
    { area: "SCALES_TECHNIQUE", code: "ST1-1", title: "C-, G- og F-dur skalaer", description: "To oktaver, hver h\u00e5nd for sig, j\u00e6vn og rolig puls." },
    { area: "SCALES_TECHNIQUE", code: "ST1-2", title: "Tommelfingerens underkrydsning", description: "S\u00e6tter tommelfingeren under uden at h\u00e5ndleddet sk\u00e6vvrider eller pulsen stopper." },
    { area: "SCALES_TECHNIQUE", code: "ST1-3", title: "Legato og non-legato touch", description: "Skifter bevidst mellem bunden touch og l\u00f8ftet touch i enkle \u00f8velser." },
    { area: "REPERTOIRE", code: "RP1-1", title: "Et begynderstykke opf\u00f8rt sikkert", description: "Spiller et lille stykke fra begyndelsen til slutningen uden at stoppe op." },
    { area: "REPERTOIRE", code: "RP1-2", title: "Balancen mellem h\u00e6nderne", description: "Lader melodien st\u00e5 frem, n\u00e5r h\u00f8jre og venstre h\u00e5nd spiller sammen." },
    { area: "SIGHT_READING", code: "BS1-1", title: "Enkle femfingerstykker fra noder", description: "L\u00e6ser et lille stykke i C-stilling uden at kigge p\u00e5 h\u00e6nderne hele tiden." },
    { area: "AURAL_THEORY", code: "HT1-1", title: "Rytmer klappt og genkendt", description: "Klapper og genkender rytmer med hele, halve, fjerdedele og ottendedele." },
    { area: "AURAL_THEORY", code: "HT1-2", title: "Tonerne i C-dur", description: "Navngiver tonerne i C-dur fra nodebilledet og finder dem p\u00e5 klaveret." },
  ],
  2: [
    { area: "SCALES_TECHNIQUE", code: "ST2-1", title: "Skalaer i dur og mol", description: "Spiller skalaer op til \u00e9t fortegn, ogs\u00e5 harmonisk a-mol, begge h\u00e6nder." },
    { area: "SCALES_TECHNIQUE", code: "ST2-2", title: "C-dur treklang som arpeggio", description: "Spiller arpeggio over to oktaver med rolig h\u00e5ndledsbev\u00e6gelse." },
    { area: "ETUDES", code: "ET2-1", title: "Enkel etude med j\u00e6vn v\u00e6gt", description: "Arbejder med en lille etude, hvor fingerne b\u00e6rer tonen uden at presse." },
    { area: "REPERTOIRE", code: "RP2-1", title: "Et stykke med to selvst\u00e6ndige stemmer", description: "Holder en melodi fri, mens den anden h\u00e5nd f\u00f8lger med i baggrunden." },
    { area: "REPERTOIRE", code: "RP2-2", title: "Grundl\u00e6ggende dynamik", description: "Bruger piano og fort\u00e6bevidst som udtryk i et hele stykke." },
    { area: "SIGHT_READING", code: "BS2-1", title: "L\u00e6se med uafh\u00e6ngige h\u00e6nder", description: "L\u00e6ser et enkelt stykke, hvor h\u00e6nderne ikke spiller det samme." },
    { area: "AURAL_THEORY", code: "HT2-1", title: "Tonearter op til to fortegn", description: "Forklarer og spiller tonarter med h\u00f8jst to fortegn og deres kendskabstegn." },
    { area: "AURAL_THEORY", code: "HT2-2", title: "Genkende dur og mol p\u00e5 \u00f8ret", description: "H\u00f8rer forskellen p\u00e5 dur og mol i korte melodier og akkorder." },
  ],
  3: [
    { area: "SCALES_TECHNIQUE", code: "ST3-1", title: "Molskalaer i harmonisk form", description: "Spiller harmoniske molskalaer op til to fortegn, begge h\u00e6nder, to oktaver." },
    { area: "SCALES_TECHNIQUE", code: "ST3-2", title: "Omvendte treklangsstillinger", description: "Spiller omvendte stillinger af treklangen i korte \u00f8velser med l\u00f8st greb." },
    { area: "ETUDES", code: "ET3-1", title: "Bevidst legato og staccato", description: "Skifter mellem legato og staccato i samme etude med klart touch." },
    { area: "REPERTOIRE", code: "RP3-1", title: "Et stykke i barok eller klassisk stil", description: "Opf\u00f8rer et mindre v\u00e6rk med forst\u00e5else for tidens spillestil og pr\u00e6gning." },
    { area: "REPERTOIRE", code: "RP3-2", title: "Frasering i l\u00e6ngere linjer", description: "Former to- og firetaktsfraser og spiller til slutningen af en frase." },
    { area: "SIGHT_READING", code: "BS3-1", title: "Prima vista i roligt tempo", description: "Spiller et ukendt, enkelt stykke igennem i fast tempo uden at g\u00e5 i st\u00e5." },
    { area: "ENSEMBLE", code: "SP3-1", title: "Fireh\u00e6ndet spil med en partner", description: "Spiller sin stemme i et fireh\u00e6ndet stykke og holder sammen om tempoet." },
    { area: "AURAL_THEORY", code: "HT3-1", title: "Sunge og efterspille korte melodier", description: "Singer en kort melodi efter geh\u00f8r og finder den p\u00e5 klaveret." },
    { area: "AURAL_THEORY", code: "HT3-2", title: "Grundakkorderne I, IV og V", description: "Genkender og spiller grundakkorderne i en enkel toneart." },
  ],
  4: [
    { area: "SCALES_TECHNIQUE", code: "ST4-1", title: "Parallelle tonearter", description: "Spiller dur og mol af samme grundtone og h\u00f8rer forskellen i praktikken." },
    { area: "SCALES_TECHNIQUE", code: "ST4-2", title: "Arpeggioer i omvendte stillinger", description: "Spiller arpeggioer med omvendte stillinger i roligt, sikkert tempo." },
    { area: "ETUDES", code: "ET4-1", title: "Etude med dobbeltgreb", description: "Arbejder med etuder, hvor to stemmer eller intervaller spilles samtidig." },
    { area: "REPERTOIRE", code: "RP4-1", title: "En sats af en sonatine", description: "Opf\u00f8rer en sats med klare vendinger og f\u00f8ler satsens form." },
    { area: "REPERTOIRE", code: "RP4-2", title: "Pedal med \u00f8re", description: "Bruger venstrepedalen (una corda) og h\u00f8jrepedalen bevidst til farve og sammenh\u00e6ng." },
    { area: "SIGHT_READING", code: "BS4-1", title: "L\u00e6se i forskellige tonearter", description: "L\u00e6ser enkle stykker med op til fire fortegn uden at miste pulsen." },
    { area: "ENSEMBLE", code: "SP4-1", title: "Akkompagnere en melodi", description: "Spiller en enkel akkompagnementstemme til en sanger eller en anden melodi." },
    { area: "AURAL_THEORY", code: "HT4-1", title: "Kadencen I-IV-V-I", description: "Spiller og genkender kadencen I-IV-V-I i flere tonearter." },
    { area: "AURAL_THEORY", code: "HT4-2", title: "Intervaller op til oktaven", description: "Genkender intervaller op til oktaven, b\u00e5de spillet og sunget." },
  ],
  5: [
    { area: "SCALES_TECHNIQUE", code: "ST5-1", title: "Oktavteknik grundlag", description: "Spiller oktav\u00f8velser med l\u00f8st h\u00e5ndled og uden sp\u00e6nding." },
    { area: "SCALES_TECHNIQUE", code: "ST5-2", title: "Skalaer i alle greb", description: "Spiller skalaer op til fire fortegn i b\u00e5de dur og mol med sikkert greb." },
    { area: "ETUDES", code: "ET5-1", title: "Etude i m\u00e6rkbar tempo", description: "Spiller en teknisk etude op til tempoet med bevaret kontrol og ro." },
    { area: "REPERTOIRE", code: "RP5-1", title: "Et romantisk mindre v\u00e6rk", description: "Opf\u00f8rer et romantisk stykke med farve, pedal og personlig udtryk." },
    { area: "REPERTOIRE", code: "RP5-2", title: "Stilforst\u00e5else i valget af pr\u00e6gning", description: "Forklarer og viser, hvordan pr\u00e6gning og tempo afspejler stykkets stil." },
    { area: "SIGHT_READING", code: "BS5-1", title: "L\u00e6se i forskellige stilarter", description: "L\u00e6ser enkle stykker fra flere perioder og finder hurtigt stykkets karakter." },
    { area: "ENSEMBLE", code: "SP5-1", title: "Selvst\u00e6ndig stemme i sammenspil", description: "Holder sin stemme, mens en partner spiller noget andet, og reagerer p\u00e5 hinanden." },
    { area: "AURAL_THEORY", code: "HT5-1", title: "Analysere enkel form", description: "Beskriver opbygningen af et stykke, fx vers, omkv\u00e6d eller trefaktform." },
    { area: "AURAL_THEORY", code: "HT5-2", title: "Akkordgenkendelse p\u00e5 \u00f8ret", description: "Genkender dur- og molakkorder samt forvandede akkorder i spillet musik." },
  ],
  6: [
    { area: "SCALES_TECHNIQUE", code: "ST6-1", title: "Tonearter op til seks fortegn", description: "Spiller dur og mol op til seks fortegn med sikkert greb og j\u00e6vn lyd." },
    { area: "SCALES_TECHNIQUE", code: "ST6-2", title: "Oktaver i musik", description: "Bruger oktavpassager i stykker med kontrolleret klang og bevarelse af puls." },
    { area: "ETUDES", code: "ET6-1", title: "Etude med teknisk s\u00e6rpr\u00e6g", description: "V\u00e6lger og arbejder med en etude, der m\u00e5ler en bestemt teknisk udfordring." },
    { area: "REPERTOIRE", code: "RP6-1", title: "En hel sats af en sonate", description: "Opf\u00f8rer en sonatesats med overblik over form, stemmer og dynamik." },
    { area: "REPERTOIRE", code: "RP6-2", title: "Nuanceret fortolkning", description: "Argumenterer for egne fortolkningsvalg ud fra nodeteksten og stilen." },
    { area: "SIGHT_READING", code: "BS6-1", title: "Transponere enkle stykker", description: "L\u00e6ser et lille stykke og transponerer det til en n\u00e6rliggende toneart." },
    { area: "ENSEMBLE", code: "SP6-1", title: "Sammenspil med ledende rolle", description: "B\u00e6rer ansvaret for tempo og vendinger i et sammenspilningsnummer." },
    { area: "AURAL_THEORY", code: "HT6-1", title: "Harmonisk analyse af en sats", description: "Analyserer akkorder og kadencer i et kortere stykke og spiller analysen ud." },
  ],
  7: [
    { area: "SCALES_TECHNIQUE", code: "ST7-1", title: "Kromatisk skala og spring", description: "Spiller den kromatiske skala begge h\u00e6nder og behersker spring i \u00f8velser." },
    { area: "SCALES_TECHNIQUE", code: "ST7-2", title: "Terts- og sekstgange i \u00f8velse", description: "Arbejder med terts- og sekstpassager i langsomt, kontrolleret tempo." },
    { area: "ETUDES", code: "ET7-1", title: "Koncertetude", description: "Opf\u00f8rer en etude, hvor teknik og musikalsk formning spiller sammen." },
    { area: "REPERTOIRE", code: "RP7-1", title: "Et st\u00f8rre v\u00e6rk i sin helhed", description: "Arbejder med et st\u00f8rre v\u00e6rk og opf\u00f8rer det med et overbevisende helhedssyn." },
    { area: "REPERTOIRE", code: "RP7-2", title: "Selvst\u00e6ndige musikalske valg", description: "Foresl\u00e5r og forsvarer egne valg af tempo, pr\u00e6gning og fortolkning." },
    { area: "SIGHT_READING", code: "BS7-1", title: "L\u00e6se flerstemmigt materiale", description: "L\u00e6ser flerstemmige passager og bevarer overblikket over stemmerne." },
    { area: "ENSEMBLE", code: "SP7-1", title: "Kammermusik med ansvar", description: "Indg\u00e5r i et kammermusiksk forl\u00f8b og f\u00f8lger med i andres stemmer." },
    { area: "AURAL_THEORY", code: "HT7-1", title: "Stilhistorisk placering", description: "Placerer et v\u00e6rk i sin periode og forklarer de musikalske kendetegn." },
  ],
  8: [
    { area: "SCALES_TECHNIQUE", code: "ST8-1", title: "Teknik i tjeneste for musikken", description: "Demonstrerer sikker teknik i alle tonearter og v\u00e6lger greb selvst\u00e6ndigt." },
    { area: "SCALES_TECHNIQUE", code: "ST8-2", title: "Virtuose passager med ro", description: "Behersker kr\u00e6vende passager med l\u00f8s bev\u00e6gelse og bevaret musikalsk linje." },
    { area: "ETUDES", code: "ET8-1", title: "Teknik og musik som \u00e9t", description: "Opf\u00f8rer en kr\u00e6vende etude, hvor det tekniske er usynligt i udtrykket." },
    { area: "REPERTOIRE", code: "RP8-1", title: "En mindre koncertprogram-del", description: "Opf\u00f8rer flere v\u00e6rker fra forskellige perioder i sammenh\u00e6ngende program." },
    { area: "REPERTOIRE", code: "RP8-2", title: "Moden, personlig fortolkning", description: "L\u00e6gger egne, begrundede fortolkningsvalg til et v\u00e6rk p\u00e5 h\u00f8jt niveau." },
    { area: "SIGHT_READING", code: "BS8-1", title: "Sikker prima vista p\u00e5 niveau", description: "Spiller ukendte stykker p\u00e5 niveau med overbevisende resultat f\u00f8rste gang." },
    { area: "ENSEMBLE", code: "SP8-1", title: "Sammenspil p\u00e5 h\u00f8jt niveau", description: "Indg\u00e5r som ligev\u00e6rdig partner i kr\u00e6vende sammenspil og st\u00f8tter helheden." },
    { area: "AURAL_THEORY", code: "HT8-1", title: "Avanceret analyse og geh\u00f8r", description: "Analyserer avancerede v\u00e6rker og transponerer efter geh\u00f8r med sikkerhed." },
  ],
};
