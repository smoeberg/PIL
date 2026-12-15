# Organisation: henvendelser og afklaringer før piloten

Denne mappe samler de **afsendelsesklare henvendelser** og afklaringsdokumenter, der hører til færdiggørelsens organisatoriske punkter. Ingen af punkterne kan løses i kode – de kræver kontakt til eksterne parter. Udkastene er skrevet, så de kan sendes som de er; udfyld pladsholderne i `⟨klammer⟩` inden afsendelse.

| Henvendelse | Til | Formål | Afhænger af |
| --- | --- | --- | --- |
| [Kommunen – GDPR-pakke og pilotforberedelse](henvendelse-kommunen.md) | Musikskolens ledelse / kommunens databeskyttelsesrådgiver | Databehandleraftale, DPIA, hosting | `docs/gdpr/` (udkast klare) |
| ~~STIL – Uni-Login (arkiveret research)~~ | – | Historisk research, ikke en planlagt integration | **Fravalgt:** PIL bruger magic link. Dokumentet bevares alene som historisk materiale. |
| [EPTA – gradsprøveprogram og brugsvilkår](henvendelse-epta.md) | EPTA Danmark | Parat-Start/Plus-grader, lov til at gengive pensum | Niveaumodellen 1–8 kører |
| [AI Act – forhåndsvurdering](../gdpr/ai-act-forhandsvurdering.md) | Intern + juridisk rådgiver | Klassificering, krav, tidsplan | – |

## Anbefalet rækkefølge

1. **Kommunen først** (uge 1): databehandleraftalen og DPIA har længst sagsbehandling, og hosting-beslutningen afhænger af svaret.
2. **EPTA** (uge 1–2): afklaringen kan tage uger og blokerer ikke pilotens start – niveauerne Parat-Start A/B og 1–8 kører med egne mål indtil videre.
3. **AI Act-vurderingen** som input til DPIA'en (uge 2–3): forhåndsvurderingen i `docs/gdpr/ai-act-forhandsvurdering.md` er klar; den endelige vurdering bør godkendes af jurist.

> **Beslutning:** Uni-Login er fravalgt. PIL bruger magic link som loginmetode. Der er ingen plan om Uni-Login, OIDC eller SAML som skoleidentitetsintegration. `henvendelse-stil-unilogin.md` er arkiveret historisk research og må ikke læses som et roadmap-punkt.

## Status fra kode-siden

Magic-link-login og de centrale lærer-/elevroller er implementeret. E-mailleverandør, faktisk levering og driftsmæssige genforsøg skal stadig verificeres før pilot. Organisations- og PIL-administratorroller findes i datamodellen, men der er endnu ikke fundet en tilsvarende administrations-GUI eller et komplet administrations-API. Analysepipeline og Mistral-adapter findes, men en reel Muse-lydanalyseengine er endnu ikke valgt og integreret (se [Muse-issue #57](https://github.com/smoeberg/PIL/issues/57)). Niveaukataloget i piloten dækker Parat-Start A/B og grad 1–8; faglig validering af mål er fortsat et særskilt arbejde.
