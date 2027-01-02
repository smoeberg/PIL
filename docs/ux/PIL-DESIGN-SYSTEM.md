# PIL Design System

## Formål
PIL skal opleves som ét sammenhængende produkt på tværs af elev-, lærer-, organisationsadministrator- og PIL-administratorportalerne. Dette dokument er den fælles designkontrakt for web-GUI'en.

## Visuel retning
Første version bevarer den eksisterende PIL-identitet: skovgrøn navigation, lys varm-neutral arbejdsflade, afdæmpet grøn accent og tydelig typografisk hierarki. Der introduceres ikke et nyt visuelt brand i denne fase.

## Designprincipper
1. **Læring først:** Indhold og næste handling skal være tydeligere end dekoration.
2. **Rolig konsistens:** Samme komponent betyder samme udseende og adfærd i alle portaler.
3. **Privatliv er synligt:** Delingsstatus, ejerskab og adgangsgrænser skal kunne forstås i brugerfladen.
4. **Tilgængelighed som standard:** Semantisk HTML, labels, tastaturbetjening, synligt fokus og reduceret bevægelse.
5. **Responsivt uden skjult funktionalitet:** Mobil må omarrangere indhold, men ikke fjerne nødvendige handlinger.
6. **Tilstande er designet:** Loading, tom, fejl, succes og deaktiveret er en del af hver relevant komponent.

## Tokens
Kanoniske tokens ligger i apps/web/app/design-system/tokens.css og bruger --pil-* navnerummet. Eksisterende CSS-variabler bevares som kompatibilitetsaliaser, så indførelsen ikke ændrer eksisterende sider utilsigtet. Fælles tokens inkluderer brødtekst (16 px), sekundær tekst (14 px) og interaktionsmål (44 px). Fokus bruger `--pil-color-focus` på lyse overflader og `--pil-color-focus-inverse` i den mørke navigation.

Kategorier: farver (brand, accent, tekst, overflade, kant, status); typografi (display, body, monospace); afstand (4-pixel baseret skala); form (radius og skygger); layout (indholdsbredde og navigation); interaktion (fokusindikator).

## Komponenter
Første fundament indeholder Button (primary, secondary, quiet), Badge (success, warning, danger, neutral), Card samt referencekataloget på /design-system. Komponenterne skal være semantiske og tilgængelige. Nye varianter skal begrundes i et konkret brugerbehov, ikke i en enkelt sides lokale styling.

## Arbejdsgang
1. Udvid tokens og komponenter her – undgå nye ad hoc-farver og afstande.
2. Brug komponenterne i en afgrænset portalslice.
3. Test komponentens normal-, loading-, tom-, fejl- og disabled-tilstande, hvor relevant.
4. Kontroller mobil, tablet, desktop, tastatur og fokus.
5. Kør lint, typecheck, unit/integration, build og browseraccepttests.
6. Merge først efter alle relevante checks er grønne på den præcise PR-head SHA.

## Portalskal og cascade
`apps/web/app/design-system/portal-shell.css` er den kanoniske kilde til `.app-shell`, navigation, mobil layout, hovedindhold og fælles fokus-/interaktionsregler. `apps/web/app/globals.css` må ikke genindføre modsatrettede shell- eller mobilnavneregler. `PortalShell` har et skip-link til `#portal-main`, som er ét fokusbart `<main>`-landmark; rollebaseret onboarding renders indeni dette landmark. Browseraccept kontrollerer synlige navigationslabels, 44 px navigations- og knapmål, tilgængelige navne, billed-alt, positive tabindex, scoped kontrast og gyldige lokale ankre.

## Admin- og organisationsflader
`apps/web/app/design-system/admin.css` er den fælles kilde til `admin-ui-*`-klasser for PIL-admin og organizations-admin. Den indeholder paneler, kort, tabeller, formularfelter, knapper, metrics, statusfarver og responsive layoutregler. De statiske inline-stilarter i `apps/web/app/admin` og `apps/web/app/organization-admin` er flyttet hertil; dynamisk tilstand styres med conditional klasser som selected, error, success og disabled. Mobilreglerne folder faste grid-layout og lange admin-headings, mens tabeller beholder deres lokale horisontale scrollcontainer.

## Fremskridtsvisning i elev- og lærerportalerne
Elevens dags-plan og lærerens elevoversigt bruger native `<progress>`-elementer med `value`/`max` i stedet for inline `style`-bredder. Bredden styles udelukkende gennem CSS (`progress.progress-track` i `globals.css` og `progress.portal-progress` i `portal-shell.css`), så elev- og lærerportalerne ikke indeholder `style={{ ... }}`-attributter. Regressionstesten `apps/web/tests/portal-design-system.test.ts` kontrollerer dette.

## Status
Dette er fundamentet og den første visuelle reference, ikke en påstand om at alle eksisterende sider allerede er migreret. Migrering sker gradvist, og eksisterende funktionalitet og adgangskontrol skal bevares. De fælles onboarding-, personlige indstillings-, organisationsrapport- og adminstatuskomponenter bruger de kanoniske tokens og 44 px kontroller. Automatiserede kontroller erstatter ikke brugertest med børn, forældre, lærere og administratorer eller en fuld skærmlæser-/WCAG-gennemgang. Den forberedte, men **ikke gennemførte** testplan ligger i [PIL-USABILITY-TEST-PLAN.md](PIL-USABILITY-TEST-PLAN.md).
