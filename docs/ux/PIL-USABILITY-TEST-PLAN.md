# PIL – plan for bruger- og tilgængelighedstest

**Status: Ikke gennemført.** Denne plan er et forberedt acceptkrav, ikke dokumentation for gennemførte tests. Automatiserede browserchecks erstatter ikke test med mennesker eller en fuld skærmlæser-/WCAG-gennemgang.

## Formål

Verificere at elever, forældre, lærere og administratorer kan gennemføre deres vigtigste opgaver sikkert, og at brugere af hjælpemidler kan bruge de samme flows.

## Deltagere og samtykke

- Børn/elever i den aldersgruppe, piloten er beregnet for.
- Forældre/værger, lærere, organisationsadministratorer og PIL-administratorer.
- Brugere af skærmlæser, herunder mindst én test med NVDA/JAWS på Windows og én med VoiceOver på macOS/iOS.
- Der indhentes informeret samtykke fra deltager og, hvor relevant, værge. Deltagelse er frivillig, og der indsamles ikke unødvendige personoplysninger.
- Tests bruger kun syntetiske konti, syntetiske elevnavne og testdata. Der bruges ikke rigtige elevoptagelser, noter, refleksioner eller producentdata.
- Testmiljøet isoleres fra produktion. Optagelse af skærm eller lyd kræver særskilt samtykke og slettes efter godkendt retention.

## Scenarier

| Rolle | Scenarie |
|---|---|
| Elev | Find næste lektie, start et øvepas, markér et trin, skriv en refleksion og vælg deling. |
| Elev med billedlogin | En voksen aktiverer funktionen; eleven vælger selv 6–9 unikke billeder uden at læreren kender rækkefølgen. |
| Elev | Opret et personligt mål og gem ugentlige øvevaner uden at ændre lærerens godkendte progression. |
| Lærer | Opret en lektie, åbn elevprofilen, del feedback og forstå at private data ikke vises. |
| Organisationsadministrator | Hent en aggregeret rapport, administrér et medlemskab og kontrollér at private elevdata ikke eksponeres. |
| PIL-administrator | Skift en global rolle med bekræftelse, læs fillagerstatus og forstå at restore ikke startes fra GUI'en. |
| Skærmlæserbruger | Gennemfør login, navigation, skip-link, formularer, notifikationscenter og de vigtigste handlinger for egen rolle. |

## Testmetode

1. Gennemfør opgaverne uden hjælp fra testlederen, hvor det er muligt; noter spørgsmål og fejl.
2. Test tastatur alene: Tab, Shift+Tab, Enter, Space, Escape og synligt fokus. Skip-linket skal føre til hovedindholdet.
3. Test mobil ved 360 og 390 px, tablet ved 768 px og desktop ved 1280 px. Der må ikke være horisontalt overflow eller skjulte nødvendige handlinger.
4. Test 200 % zoom og tekststørrelsesindstillinger. Indhold og handlinger skal forblive brugbare.
5. Kontrollér kontrast mindst 4,5:1 for normal tekst og 3:1 for stor tekst samt interaktionsmål mindst 44 × 44 px.
6. Gennemfør skærmlæser-test med korrekte navne, labels, landmarks, heading-struktur, live-status og fejlmeddelelser.
7. Gentag kritiske flows med kun tastatur og skærmlæser. Automatiske kontroller dokumenteres separat fra menneskelige observationer.

## Foreslåede acceptkriterier og målinger

Disse tærskler skal godkendes af produkt- og tilgængelighedsansvarlig før testen anvendes som releasebevis.

- Mindst 90 % af voksne deltagere gennemfører deres primære rolleopgave uden hjælp.
- Mindst 80 % af børnene finder og starter næste lektie uden voksenhjælp.
- Ingen kritisk sikkerheds- eller privatlivsfejl må observeres.
- Ingen deltager må være blokeret af tastatur-, zoom- eller skærmlæserproblemer i et kritisk flow.
- Notér opgavens fuldførelse, tid, fejl, hjælp og deltagernes egne kommentarer. Brug en aldersegnet tilfredshedsskala for børn og SUS for voksne, hvor det er relevant.
- Alle kritiske fejl skal have ejer, status og gentest før release. Issue #114 kan først lukkes, når alle releasekriterier er dokumenteret.

## Automatiseret verifikation – ikke menneskelig accept

Den 2027-01-02 er der kørt automatiserede browserchecks på elev- og lærerportalen ved 360, 390, 768 og 1280 px. Checks dækker tilgængelige navne, kontrast på de konfigurerede portalflader, mindst 16 px tekst, 18 px børneinstruktioner og 44 × 44 px trykområder for knapper, links og formularfelter på elev- og lærersiderne.

Browserkæden dækker desuden:

- Elevens næste handling og start af et øvepas i to klik.
- Voksen aktivering, magic link, elevens egne seks billeder, ventestatus og senere billedlogin med route-mocks.
- Indbakke med beskeder, feedback og godkendt analyse, ulæst/læst-status, svar og en mocked oplæsningskontrol.

Disse resultater bruger syntetiske data og mocks. De erstatter ikke test med rigtige børn, voksne eller skærmlæsere, fuld WCAG-gennemgang, rigtige API-/PostgreSQL-forløb eller produktionsaccept. Menneskelig test og issue #114 forbliver åbne.

## Resultat- og fejlskabelon

| Dato | Rolle/deltager-id | Scenario | Enhed og zoom | Hjælpemiddel | Resultat | Observation/fejl | Alvor | Ejer/status |
|---|---|---|---|---|---|---|---|---|
|  |  |  |  |  | Bestået / delvist / fejlet |  | Kritisk/høj/mellem/lav |  |

**Gennemførelsesdato, testleder, deltagerantal og endelig accept:** Ikke udfyldt – testen er ikke gennemført.
