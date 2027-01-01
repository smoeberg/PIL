# Pil – elevens øverum

**Status:** Første version af elevens GUI er implementeret i [`apps/web/app/student/page.tsx`](../../apps/web/app/student/page.tsx). Dette dokument beskriver den tilsigtede sammenhængende elevoplevelse; ikke alle funktioner er leveret. Se [GUI-dækningsregisteret](GUI-DAEKNINGSREGISTER.md) for den aktuelle kodebaserede status.

## Formål

Elevens øverum skal gøre det tydeligt, hvad eleven skal øve i dag, hvordan opgaven udføres, og hvordan den bidrager til elevens næste klaverniveau. Det skal føles som en sammenhængende øveoplevelse – ikke som et administrationssystem.

## Startside
Eleven ser:
- aktuelt niveau og målniveau
- et enkelt overblik over progression pr. fagområde
- dagens og ugens øveopgaver
- lærerens beskeder og fokus for næste lektion
- seneste øvning og egne refleksioner.

## Øveopgaven
En øveopgave kan indeholde:
- nodevisning med passage- og taktreferencer
- lærerens instruktion og fingersætning
- tempo og øvemål
- reference-lyd for hele stykket eller den valgte passage
- trinvis øveplan
- mulighed for at optage elevens egen udførelse
- elevens private noter og refleksion.

Eleven skal kunne se, hvilket læringsmål opgaven understøtter – fx en skala, en teknisk færdighed, bladspil eller et repertoiremål.

## Feedback
Muse-pipelinen er koblet til analysejobbene, men den aktuelle runtime afstår fra musikalske observationer, indtil note-confidence og event-mapping er valideret. Eleven ser kun lærer-godkendt eller justeret feedback; rå observationer og ikke-godkendte AI-forslag vises ikke som elevens progression.

Feedback skal være konkret, venlig og handlingsorienteret. Ved lav sikkerhed eller utilstrækkeligt grundlag skal Pil sige, at den ikke kan vurdere det sikkert. AI-feedback er vejledende og erstatter ikke lærerens vurdering.

## Progression
Eleven kan se udvikling pr. fagområde og forstå, hvad der mangler eller er næste skridt. Eleven ser udelukkende den senest lærer-godkendte progression – aldrig AI'ens foreløbige forslag som en opnået eller gældende status. Statusord skal være forståelige, fx:
- Ikke påbegyndt
- Arbejdes med
- Under udvikling
- Klar til lærerens vurdering
- Opnået
- Skal vedligeholdes

Eleven skal ikke presses til at opnå en samlet procent eller karakter. Læreren afgør, hvornår et mål er opnået, og hvornår eleven skifter niveau. Programmet visualiserer og formidler status; det godkender ikke progressionen. AI'ens analyse og forslag hører til lærerens arbejdsplads.

## UX-principper
- Vis én tydelig næste handling ad gangen.
- Gør øveplanen kort, konkret og overskuelig.
- Knyt altid opgaven til et musikalsk mål og en forklaring på, hvorfor den er valgt.
- Hold reference-lyd og elevens egne optagelser tydeligt adskilt.
- Giv eleven ejerskab over egne noter og refleksioner.
- Vis AI-usikkerhed ærligt i den feedback, eleven eventuelt får under øvning; opfind ikke fejl eller succeser.
- Vis kun lærer-godkendte mål som opnået progression. Skeln tydeligt mellem øvefeedback og formel progressionsgodkendelse.
