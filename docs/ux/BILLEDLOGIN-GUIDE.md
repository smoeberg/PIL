# Billedlogin til børn

Billedlogin er et tilvalg for elevkonti. Det er ikke en adgangskode, som læreren eller en administrator vælger for barnet.

## Forløb

1. **En voksen aktiverer tilvalget.** En aktiv lærer, organisationsadministrator eller PIL-administrator slår billedlogin til i elevens profil.
2. **Eleven logger ind første gang med magic link.** Eleven åbner det almindelige login, skriver sin e-mail og åbner login-linket.
3. **Eleven vælger sine egne billeder.** Under **Konto og profil → Mit billedlogin** vælger eleven 6–9 forskellige billeder i en rækkefølge, kun eleven kan huske. Status er **Venter på elev**, indtil billederne er gemt.
4. **Senere kan eleven bruge billedlogin.** Eleven åbner **Børn: Log ind med billeder**, skriver sin e-mail og vælger billederne i samme rækkefølge.

Hvis billedlogin ikke er aktiveret, eller eleven ikke har gemt sine billeder endnu, kan eleven fortsat bruge **Tilbage til almindeligt login** og magic link.

## Sikkerhed

- En voksen må ikke kende eller vælge barnets billedrækkefølge.
- Rækkefølgen gemmes kun som en saltet scrypt-hash.
- Billedlogin er kun til berettigede elevkonti og er rate limited.
- En lærer kan fjerne tilvalget, men kan ikke læse barnets billedrækkefølge.

## Verificering

Automatiske tests dækker aktivering, eget billedvalg, login og tilbagevej til almindeligt login. Test med rigtige børn og voksne er en separat brugbarhedsaccept og er ikke dokumenteret som gennemført her.
