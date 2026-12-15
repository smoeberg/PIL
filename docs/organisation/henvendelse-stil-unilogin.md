# STIL/Uni-Login – research (på hold, ikke afsendt)

**Beslutning:** Uni-Login er droppet i første omgang. Magic link med SMTP er
loginvejen i piloten, og brevet til STIL er derfor **ikke afsendt**. Dokumentet
er bevaret som research: datamodellen (`ExternalIdentity`) og OIDC-flowet er
designet til det, så integrationen kan genoptages uden fornyet arbejde, hvis
behovet opstår.

## Baggrund

Pil bruger i dag magic link (e-mail) som login. Det er sikkert og fungerer i piloten,
men hvis musikskolen skal bruge PIL bredere, er det oplagt at genbruge den identitet,
som eleverne allerede har gennem skolevæsenet – Uni-Login.

## Hvad forskningen viser

- Uni-Login udstedes til elever i folkeskolen og styres af institutionerne via STIL
  (Statens IT's selvbetjeningsløsning for institutioner).
- Musik-/kulturskoler er **ikke** folkeskoler. STIL's officielle beskrivelse nævner
  skoler og dagtilbud – det er uafklaret, om en musikskole kan bestille adgang for
  sine elever, og om kommunens folkeskoleelever kan genbruge deres eksisterende
  Uni-Login hos en anden aktør.
- Institutioner bestiller selv adgang via STIL; det er altså en administrativ
  proces hos kommunen, ikke en teknisk barriere hos os.
- Dataminimering er mulig: adgangen kan begrænses, så der kun udveksles et
  pseudonym/ID – ikke CPR eller adresser.
- Loginvælgeren (minlogind) understøtter også lokale logins og NemLog-in, så en
  musikskoleløsning kan eksistere side om side med det eksisterende.

## Konsekvenser for Pil

- Datamodellen har allerede `ExternalIdentity` (provider + subject), og der er
  defineret en OIDC-flow i login-arkitekturen. Vi kan tilkoble Uni-Login som OIDC
  identity provider uden skematisk ændring, når afklaringen ligger.
- Indtil da er magic link den primære loginvej – piloten er ikke blokeret.
- Afgørelsen påvirker kun login-flowet, ikke datamodellen, progressionen eller
  GDPR-filerne (databehandleraftalen skal dog nævne identitetsudbyderen, hvis den
  tages i brug).

## Spørgsmål til STIL

1. Kan en kommunal musik-/kulturskole bestille Uni-Login-adgang for sine elever
   via STIL, selv om musikskolen ikke er en folkeskole?
2. Kan elever, der allerede har et Uni-Login fra folkeskolen, genbruge det til en
   tredjepartsservice (PIL) bestilt af musikskolen – og hvordan gives adgang?
3. Hvilke attributter kan minimeres til? Vi har kun brug for et stabilt pseudonym
   og eventuelt klassetrin – ikke CPR.
4. Er der andre musik-/kulturskoler, der allerede bruger Uni-Login til
   elevsystemer, og hvordan har de gjort (alternativt Speedadmin-lignende login)?
5. Hvad er processen og leveringstiden for en bestilling, hvis svaret er ja?

## Afsendelsesklart brev

> **Emne:** Uni-Login til elever på kommunal musikskole – afklaring
>
> Hej STIL,
>
> Vi udvikler Pil, et klaverundervisningssystem til en kommunal musikskole, der
> skal piloteres med en gruppe elever. Systemet bruger i dag magic link på e-mail,
> men vi vil gerne understøtte Uni-Login, hvis det er muligt for musikskoleelever.
>
> Vi har fem spørgsmål:
>
> 1. Kan en kommunal musik-/kulturskole bestille Uni-Login-adgang via STIL for
>    sine elever, selv om skolen ikke er en folkeskole?
> 2. Kan elever med eksisterende Uni-Login fra folkeskolen genbruge det til en
>    service, som musikskolen bestiller – og hvad kræver det administrativt?
> 3. Hvilke attributter kan udveksles, hvis vi dataminimerer til et stabilt
>    pseudonym (og eventuelt klassetrin)?
> 4. Kender I musik-/kulturskoler, der allerede bruger Uni-Login til
>    elevsystemer?
> 5. Hvad er processen og leveringstiden, hvis adgangen kan bestilles?
>
> Vi understreger, at eleverne formentlig er børn, og at vi derfor kun vil
> udveksle absolut nødvendige data.
>
> Med venlig hilsen,
> [navn] – [musikskole/kommune]
> [e-mail]
