# Pil – Piano Learning

Pil er en online læringsplatform, der forbinder klaverundervisningen med elevens selvstændige øvning mellem lektionerne.

## Den centrale arbejdsgang
1. Læreren vælger noder fra Musicalion eller importerer egne MusicXML/MXL-filer.
2. Læreren markerer passager og angiver hånd, tempo, fokus og øvemål.
3. Pil omsætter instruktionerne til en trinvis øveplan.
4. Eleven øver i en samlet node- og øveplansvisning.
5. Eleven registrerer øvning og kan få vejledende feedback fra lydanalyse.
6. Læreren får overblik før næste lektion.

## Grundprincipper
- **Uni-Login:** Elever og lærere i skolesammenhæng logger ind via Uni-Login. Ingen særskilt forældrekonto er en del af grundmodellen.
- **Roller og relationer:** Adgang styres af roller, organisationstilknytning og aktive undervisningsrelationer.
- **Musicalion:** Primær nodekilde, forudsat at integrations- og licensvilkår tillader den planlagte brug.
- **Åbne importveje:** MusicXML/MXL fra egne kilder skal fungere uafhængigt af Musicalion. PDF/OMR er en kontrolleret fallback.
- **Musikalske koordinater:** Markeringer knyttes til takt, slag, stemme og nodeidentitet – ikke skærmpixels.
- **Originalen bevares:** Kildematerialet er uforanderligt; musikalsk struktur og undervisningsdata ligger separat.
- **Online-first:** Internetadgang er en forudsætning i første version.
- **Lydanalyse er vejledende:** Systemet skal kunne afstå fra feedback, når sikkerheden er for lav.

## Dokumentation
- [Produkt- og løsningskoncept](docs/PIL-LOESNINGSSKITSE.md)
- [Systemarkitektur – fundament](docs/SYSTEMARKITEKTUR.md)
- [Domænemodel og datagrundlag](docs/DOMAENEMODEL.md)

## Projektstatus
Repositoryet er i etableringsfasen. Dokumenterne er et arkitektur- og produktgrundlag, ikke en færdig kravspecifikation eller implementeret løsning. Integrationer, databeskyttelse, licenser og teknologivalg skal valideres før produktionsbrug. Projektet er ikke-kommercielt i denne fase.
