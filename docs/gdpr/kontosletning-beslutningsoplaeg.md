# Beslutningsoplæg: datalivscyklus ved kontosletning (P0.2)

**Status:** Beslutningsgrundlag til den dataansvarlige — ikke en godkendt politik.
**Baggrund:** `docs/audits/account-deletion-data-lifecycle-matrix.md` (komplet modelmatrix) og PostgreSQL-integrations-tests i `apps/api/src/db.test.ts`, som verificerer den nuværende adfærd for hver model nedenfor.
**Formål:** Give den dataansvarlige et struktureret grundlag for at beslutte slette-, anonymiserings- og retentionregler, før implementation påbegyndes. Udviklingen må ikke vælge retsgrundlag eller retentionperioder på organisationens vegne.

## Sådan læses oplægget

For hver model beskrives:
1. **Nuværende adfærd** ved `DELETE /me` — verificeret af integrationstest, ikke antaget.
2. **Beslutningsmuligheder:** slet, anonymisér, eller behold med begrundet retention.
3. **Spørgsmål** den dataansvarlige skal tage stilling til.

## Modeller med åbne beslutninger

### 1. PracticeSession og refleksioner
- **Nuværende adfærd:** Et draft-implementation sletter elevens øvesessioner, refleksioner og trin-status ved `DELETE /me` og afventer den dataansvarliges godkendelse (se tilhørende draft-PR). Før draft'et blev sessionerne bevaret. Adfærden er verificeret ved test.
- **Muligheder:** Slet alle sessioner (draft'et); anonymisér (fjern refleksionstekst, behold agregater); behold pædagogisk historik med retention.
- **Spørgsmål:** Skal elevens refleksionstekster slettes ved kontosletning? Hvor længe må øvehistorik bevares, og til hvilket pædagogisk formål? Hvem må se den efter elevens exit?

### 2. Feedback (lærer- og AI-skabt)
- **Nuværende adfærd:** Et draft-implementation sletter feedback, hvor brugeren er elev eller forfatter, ved `DELETE /me` og afventer den dataansvarliges godkendelse (se tilhørende draft-PR). Før draft'et blev feedback-rækker bevaret med relation til anonymiseret elev og lærer. Adfærden er verificeret ved test.
- **Muligheder:** Slet alle feedback-rækker hvor brugeren er elev eller forfatter (draft'et); anonymisér elev-link; behold som pædagogisk dokumentation.
- **Spørgsmål:** Skelner politikken mellem lærer-skabt og AI-skabt feedback? Må feedback bevares, når eleven ikke længere er aktiv? Hvordan minimeres identifikationslinks?

### 3. TeacherNote (private undervisernoter)
- **Nuværende adfærd:** Et draft-implementation sletter private undervisernoter i relationer, hvor brugeren er lærer eller elev, ved `DELETE /me` og afventer den dataansvarliges godkendelse (se tilhørende draft-PR). Før draft'et blev noter bevaret, mens relationsrækken findes; relationen afsluttes, men slettes ikke. I modsætning til lektionsjournalen findes **ingen retention-worker for noter**. Adfærden er verificeret ved test.
- **Muligheder:** Slet noter i relationer, hvor brugeren er lærer eller elev (draft'et); indfør retention-worker svarende til journalen; anonymisér eller behold med begrundelse.
- **Spørgsmål:** Skal private undervisernoter have samme retention som lektionsjournalen (365 dage), eller slettes tidligere? Hvem har adgang efter elevens exit?

### 4. TeacherLessonRecord (lektionsjournal)
- **Nuværende adfærd:** Bevares indtil retention-workeren sletter efter 365 dage efter relations ophør (konfigurerbart via `TEACHER_JOURNAL_RETENTION_DAYS`). Verificeret ved test.
- **Spørgsmål:** Er 365 dage godkendt af den dataansvarlige? Gælder reglen også ved lærerens kontosletning?

### 5. Membership og organisationsdata
- **Nuværende adfærd:** Et draft-implementation deaktiverer brugerens aktive medlemskaber ved `DELETE /me`, mens medlems- og organisationsrækker bevares, og afventer den dataansvarliges godkendelse (se tilhørende draft-PR). Før draft'et blev aktive medlemskaber bevaret uændret. Adfærden er verificeret ved test.
- **Muligheder:** Deaktivér aktive medlemskaber ved sletning (draft'et); slet medlemsrækker; anonymisér bruger-link; behold med begrundelse.
- **Spørgsmål:** Hvordan fjernes slettede brugere fra organisationsrosters og adgangskontrolforespørgsler? Hvad sker der med en organisations sidste aktive administrator?

#### OrganizationInvitation og mail-outbox
- **Nuværende adfærd:** Et draft-implementation sletter invitationer, hvor brugeren er inviter, eller hvor modtagerens normaliserede e-mail matcher brugerens e-mail, ved `DELETE /me`. Mail-outbox slettes via cascading med invitationen. Implementeringen afventer den dataansvarliges godkendelse (se tilhørende draft-PR). Før draft'et blev invitationer og outbox-rækker bevaret. Adfærden er verificeret ved test for både afsendte og modtagne invitationer.
- **Muligheder:** Slet invitationer sendt af eller adresseret til brugeren (draft'et); revokér åbne invitationer; anonymisér eller behold med retention.
- **Spørgsmål:** Skal accepterede og tilbagekaldte invitationshistorik også slettes? Er match på normaliseret e-mail tilstrækkeligt, og hvordan håndteres outbox-rækker med allerede sendte tokens?

### 6. MessageThread og Message (lærer-elev-beskeder)
- **Nuværende adfærd:** Et draft-implementation sletter samtaler (`MessageThread`), hvor brugeren er lærer eller elev, ved `DELETE /me`; beskeder (`Message`) slettes via cascading med samtalen. Det fjerner også den anden parts kopi af samtalen. Implementeringen afventer den dataansvarliges godkendelse (se tilhørende draft-PR). Før draft'et blev samtaler og beskeder bevaret med relation til anonymiseret bruger. Adfærden er verificeret ved test.
- **Muligheder:** Slet samtaler og beskeder for brugerens deltagelse (draft'et); anonymisér; behold med retention.
- **Spørgsmål:** Hvad er behandlingsgrundlaget for at bevare beskeder efter kontosletning? Hvordan håndteres læse-status og afsender-id, og skal den anden parts kopi af samtalen også slettes?

### 7. TeachingRelationship (identifikatorer efter ophør)
- **Nuværende adfærd:** Aktive relationer sættes til `ENDED` med `endsAt`; lærer-/elev-id'er bevares på rækken. Dette er verificeret ved PostgreSQL-test. Der er **ikke** lavet en kodeændring i dette beslutningsudkast: relationens id'er er påkrævede User-relationer, og ADR 0007 kræver bevaret ophav for historiske bidrag. Samtidig har `Assignment` og `ScheduledLesson` restrictive relationer, så en blind sletning kan fejle eller fjerne faglig historik.
- **Muligheder:** Behold relationen med en godkendt retentionperiode; design en separat pseudonymiseringsløsning med schema- og historikafklaring; slet kun efter en konkret relations- og retentionanalyse.
- **Spørgsmål:** Hvor længe må lærer/elev-parringen bevares efter ophør? Kan id'erne pseudonymiseres uden at bryde ADR 0007's krav om ophav og de restrictive relationer?

### 8. User-rækken (delvis anonymisering)
- **Nuværende adfærd:** `status=DELETED`, og `displayName` samt `email` ryddes. Autentificering afviser ikke-aktive brugere. Rækken, id, rolle og timestamps bevares; dette er verificeret ved PostgreSQL-test. Der er **ikke** lavet en yderligere schemaændring i dette beslutningsudkast, fordi rækken har restrictive relationer, og role-enum’et ikke har en anonymiseret værdi.
- **Muligheder:** Behold den delvise anonymisering med en godkendt begrundelse; design en separat pseudonymiserings-/schema-løsning; slet rækken først efter en komplet relations- og retentionanalyse.
- **Spørgsmål:** Er rolle, timestamps og de tilbageværende id-links nødvendige? Hvordan vurderes den indirekte re-identifikationsrisiko gennem de øvrige modeller?

### 9. ProgressEvidence og progressionsbeslutninger
- **Nuværende adfærd:** Et draft-implementation sletter den slettede lærers egne `TeacherProgressDecision`- og `AiProgressAssessment`-rækker. Derefter slettes den slettede elevs `StudentLevelProfile`, så profilens `ProgressEvidence`, vurderinger, beslutninger og områdeprogress cascading slettes. Implementeringen afventer den dataansvarliges godkendelse (se tilhørende draft-PR). Før draft'et blev progressionen bevaret uden eksplicit håndtering i `DELETE /me`. Adfærden er verificeret ved test.
- **Muligheder:** Slet lærerens egne rækker og elevens profil med tilknyttet progression (draft'et); anonymisér; behold med retention.
- **Spørgsmål:** Hvilke progressionsevidens og lærerbeslutninger er nødvendige at bevare, og i hvor lang tid? Skal lærerens rækker på andre elevers profiler også slettes, hvordan håndteres evidens, som eleven ikke ejer, og skal `ProgressEvidence.storageKey`-objekter slettes via storage outbox?

### 10. AuditEvent
- **Nuværende adfærd:** Eksisterende hændelser bevares, og `user.deleted` skrives med actor- og ressource-id. Dette er verificeret ved PostgreSQL-test. Der er **ikke** lavet en minimering i dette beslutningsudkast: audit-loggen har både direkte id-kolonner og JSON-metadata med blandt andet `studentId`, `teacherId` og `relationshipId`.
- **Muligheder:** Behold loggen med en godkendt retentionperiode; design en metadata-bevidst pseudonymisering; slet hændelser kun med dokumenteret retsgrundlag og uden at miste nødvendig sporbarhed.
- **Spørgsmål:** Hvad er formålet med audit-loggen, og hvor længe må direkte identifikatorer bevares? Hvordan pseudonymiseres både `actorId`/`resourceId` og id-værdier i metadata uden at bryde sporbarheden?

### 11. ExternalIdentity
- **Nuværende adfærd:** Et draft-implementation sletter brugerens `ExternalIdentity`-rækker ved `DELETE /me` og afventer den dataansvarliges godkendelse (se tilhørende draft-PR). Før draft'et blev issuer- og subject-identifikatorer bevaret. Adfærden er verificeret ved test.
- **Muligheder:** Slet identitetsrækkerne (draft'et); revokér ved identity-provider; behold med begrundet retention.
- **Spørgsmål:** Skal provider-side revocation gennemføres før eller efter databasesletning? Hvilke issuer/subject-identifikatorer må bevares til audit eller sikkerhedsformål?

## Tværgående spørgsmål til den dataansvarlige

1. Hvilken enhed er formel dataansvarlig, og hvilket retsgrundlag gælder for hver datakategori?
2. Hvilke pædagogiske optegnelser skal bevares efter en elev forlader, og i hvilken dokumenteret periode?
3. Må lærer-skabt feedback, journaler og progressionsevidens forblive knyttet til en pseudonym elevpost? Hvem må tilgå dem?
4. Hvilke oplysninger skal slettes straks, og hvilke må bevares under dokumenteret retsforpligtelse eller pædagogisk formål?
5. Hvilken retention gælder for audit-logs, backups, replicas, eksporter og disaster-recovery-kopier? Hvordan sikres det, at slettet data ikke genindføres ved restore af ældre backup?
6. Hvordan håndteres forældremyndighedsrettigheder og anmodninger for mindreårige?

Disse spørgsmål skal godkendes gennem DPIA og databehandleraftalen. Se `docs/gdpr/dpia-input.md` og `docs/gdpr/databehandleraftale-udkast.md`.

## Næste skridt efter beslutning

1. Den dataansvarlige godkender regelsættet pr. model (slet / anonymisér / behold + retention + adgang).
2. Implementation sker domænevis i afgrænsede PR'er, ét datadomæne ad gangen, med PostgreSQL-tests der verificerer den godkendte adfærd.
3. Elevens sletningsinformation i produktet opdateres, så den matcher den faktiske — ikke den tiltænkte — adfærd.

Dette dokument er et teknisk beslutningsgrundlag, ikke juridisk rådgivning, en færdig DPIA eller en produktionsgodkendelse.
