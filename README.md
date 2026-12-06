# Pil – Piano Learning

Pil er en digital læringsplatform, der forbinder klaverundervisningen med elevens selvstændige øvning mellem lektionerne.

Platformens kerne er at gøre lærerens instruktioner til en konkret øveplan, som eleven kan følge trin for trin – og give læreren et bedre grundlag for næste lektion.

## Produktets centrale arbejdsgang

1. Læreren vælger et musikstykke eller en passage.
2. Læreren markerer, hvad eleven skal arbejde med, og angiver hånd, tempo og øvemål.
3. Eleven følger en trinvis øveplan knyttet til noderne.
4. Eleven øver og kan få vejledende feedback fra Pils lydanalyse.
5. Eleven registrerer, hvordan øvningen gik.
6. Læreren får overblik før næste lektion.

## Dokumentation

- [Fuld løsningsskitse og produktarkitektur](docs/PIL-LOESNINGSSKITSE.md)

## Centrale principper

- **Uni-Login og danske skolevilkår:** Elever og lærere logger ind via Uni-Login. Børn under 15 forvaltes gennem en forældreprofil; øveoptagelser kan ses af barnet selv.
- **Online-first:** Pil udvikles som online-platform til dansk skole- og musikskolekontekst.
- **Musicalion som indholdsbasis:** Ca. 76.000 noder via den tilknyttede Musicalion-integration, hvoraf flertallet findes som MusicXML.
- **MusicXML/MXL først:** Strukturerede nodedata er det primære grundlag. PDF kan importeres via OMR, når resultatet kan kontrolleres.
- **Originalen bevares:** Den oprindelige nodefil ændres ikke. Musikalsk struktur og undervisningsmarkeringer håndteres i separate lag.
- **Øveplanen er integreret med noderne:** Eleven skal ikke opleve nodevisning og øveplan som to adskilte systemer.
- **Lydanalyse er vejledende:** Usikre resultater skal kunne afvises; feedback er hjælp, ikke en dom.
- **Lærerens arbejdsgang styrer designet:** Det skal være hurtigere at give en god lektie i Pil end at skrive den i en besked.

## Projektstatus

Dette repository indeholder på nuværende tidspunkt produkt- og løsningsdokumentation. Projektet er ikke-kommercielt. Platformen udvikles som helhed med Musicalion som primær nodekilde og Uni-Login som login for elever og lærere; teknologivalg og licenser valideres løbende gennem tekniske tests og pilotforløb.
