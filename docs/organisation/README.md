# Organisation: henvendelser og afklaringer før piloten

Denne mappe samler de **afsendelsesklare henvendelser** og afklaringsdokumenter, der hører til færdiggørelsens organisatoriske punkter. Ingen af punkterne kan løses i kode – de kræver kontakt til eksterne parter. Udkastene er skrevet, så de kan sendes som de er; udfyld pladsholderne i `⟨klammer⟩` inden afsendelse.

| Henvendelse | Til | Formål | Afhænger af |
| --- | --- | --- | --- |
| [Kommunen – GDPR-pakke og pilotforberedelse](henvendelse-kommunen.md) | Musikskolens ledelse / kommunens databeskyttelsesrådgiver | Databehandleraftale, DPIA, hosting | `docs/gdpr/` (udkast klare) |
| ~~STIL – Uni-Login~~ | Styrelsen for It og Læring / kommunens it-afdeling | Kan musikskoleelever få Uni-Login? | **På hold** – magic link er loginvejen; researchen ligger i [dokumentet](henvendelse-stil-unilogin.md) til senere |
| [EPTA – gradsprøveprogram og brugsvilkår](henvendelse-epta.md) | EPTA Danmark | Parat-Start/Plus-grader, lov til at gengive pensum | Niveaumodellen 1–8 kører |
| [AI Act – forhåndsvurdering](../gdpr/ai-act-forhandsvurdering.md) | Intern + juridisk rådgiver | Klassificering, krav, tidsplan | – |

## Anbefalet rækkefølge

1. **Kommunen først** (uge 1): databehandleraftalen og DPIA har længst sagsbehandling, og hosting-beslutningen afhænger af svaret.
2. **EPTA** (uge 1–2): afklaringen kan tage uger og blokerer ikke pilotens start – niveauerne Parat-Start A/B og 1–8 kører med egne mål indtil videre.
3. **AI Act-vurderingen** som input til DPIA'en (uge 2–3): forhåndsvurderingen i `docs/gdpr/ai-act-forhandsvurdering.md` er klar; den endelige vurdering bør godkendes af jurist.

> **Beslutning:** Uni-Login er droppet i første omgang. Magic link med SMTP er loginvejen i piloten. STIL-henvendelsen er ikke afsendt; dokumentet er bevaret som research, så integrationen (OIDC via `ExternalIdentity`) kan genoptages uden fornyet arbejde, hvis behovet opstår.

## Status fra kode-siden

Alt, der kan bygges uden disse svar, er bygget: magic link med SMTP, roller og adgangskontrol, lyd med retention, Muse-worker med Mistral-adapter, sletteret med fuld oprydning og auditlog. Niveaukataloget i piloten dækker Parat-Start A/B og grad 1–8 (målene formuleres selv, indtil EPTA har givet tilladelse til at gengive pensum); Grad 1 Plus–3 Plus og Uni-Login-integration (OIDC via `ExternalIdentity`-tabellen) er **bevidst ikke bygget**, til vilkårene er afklaret.
