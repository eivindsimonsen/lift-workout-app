# Engelske tekster — design

## Hvorfor

Appen skal ut i App Store på engelsk. Dette er steg 3 av oversettelsen. Steg 1 (muskelgruppe-ID-er) er ute. Steg 2 (enheter og datoformat) er committet, men ikke deployet: **steg 2 og 3 deployes sammen**, så ingen ser engelske datoer i et norsk grensesnitt. Steg 4 tar `lang`-attributtene, CLAUDE.md og e-postene fra Supabase Auth.

## Mål

- All tekst brukeren ser eller hører er på amerikansk engelsk. Det gjelder teksten i maler, `aria-label`, `title`, `placeholder`, `confirm`/`alert`, toast-meldinger og feilmeldinger som vises.
- Samme ting heter det samme overalt. Ordlisten under bestemmer.
- Tekstene som steg 2 lot stå, blir engelske: «Pund», «kl. 02:05 PM», «250 000 lbs», «t» for timer, `Man`…`Søn`, og planteksten som sier «kilometer».

## Ikke mål

- `lang="no"` i `index.html`, linja «All UI text is Norwegian» i CLAUDE.md, eksemplene i DESIGN.md og e-postmalene i Supabase Auth. Det er steg 4.
- Flere språk, eller et bibliotek for oversettelse (vue-i18n). Eivind valgte bare engelsk.
- Brukerens egne data: navn på øvelser, maler og varianter står som brukeren skrev dem («Benkpress» forblir «Benkpress»).
- Navn i koden (funksjoner, variabler, CSS-klasser) og kodekommentarer. Kommentarene er allerede engelske, og en kommentar som siterer norsk UI-tekst oppdateres bare når teksten den siterer endres.
- `console.log`-meldinger. De er ikke for brukeren.

## Anti-mål

- At lagrede data eller lagret XP endres. Prestasjonene slås opp på `achievementId`, så de nye titlene vises også på gamle økter. Den lagrede tittelen i `name` er bare reserve for en ukjent id.
- At logikken endres mens teksten byttes. En linje som endrer tekst skal ikke endre hva som regnes, lagres eller sammenlignes.
- Halvt oversatte sider: en fil er ferdig når den ikke har norsk tekst igjen som brukeren ser.

## Begrensninger

- Ingen database-endring. Planene lagres med `planId`, prestasjonene med `achievementId`, muskelgruppene med engelske id-er (steg 1).
- Tall skrevet med komma godtas fortsatt i feltene. Det er parsing, ikke tekst, og en europeisk bruker skriver komma.
- Regelfilene (`levelRules.ts`, `levelAchievements.ts`, `goalStreak.ts`, `templateStats.ts`) er rene. Tekstene bor der de bor i dag. Ingen ny tekstfil trengs.

## Tilnærming

Valgt: **oversette på stedet, fil for fil.** Hver streng byttes der den står. Eivind valgte bare engelsk og ingen vue-i18n i starten av arbeidet. Gjennomgangen blir lett å lese: hver endring er norsk inn, engelsk ut, i samme fil.

Forkastet:

- **Samle tekstene i en egen fil eller vue-i18n.** Gjør flere språk mulig senere, men flytter tusen strenger bort fra der de brukes, og gjør diffen mye større enn oversettelsen selv. Kan legges inn senere hvis et nytt språk blir aktuelt.

## Eivinds valg

- **«Økt» heter «session»** overalt: «Start session», «Finish session», fanen «Sessions».
- **Amerikansk engelsk**: «color», «favorite», «meters», «PR».

## Ordliste

| Norsk | Engelsk |
|---|---|
| økt / økter (fane) | session / Sessions |
| mal | template |
| øvelse / Øvelser (fane) | exercise / Exercises |
| variant | variant |
| sett | set |
| runde | round |
| reps | reps |
| volum | volume |
| styrke | strength |
| kondisjon | cardio |
| muskelgruppe | muscle group |
| Bryst, Rygg, Ben, Skuldre, Biceps, Triceps, Kjerne, Kondisjon | Chest, Back, Legs, Shoulders, Biceps, Triceps, Core, Cardio |
| Ukesmål | Weekly goals |
| uke / Uke 51 | week / Week 51 |
| uker på rad | week streak («2-week streak») |
| mål | goal |
| snitt | average / avg (der plassen er trang) |
| varighet | duration |
| distanse | distance |
| tempo | pace |
| anstrengelse | effort |
| rekord / PR | record / PR |
| prestasjon | achievement |
| nivå | level |
| kroppsvekt (KV) | bodyweight (BW) |
| oppvarming | warm-up |
| Sist | Last |
| Neste gang | Next time |
| Start økt / Fullfør økt | Start session / Finish session |
| Avbryt økt | Discard session |
| Lagre / Lagre endringer | Save / Save changes |
| Avbryt (lukker uten å lagre) | Cancel |
| Slett | Delete |
| Historikk / Statistikk / Profil | History / Stats / Profile |
| Egendefinert (plan) | Custom |
| Kondisjon (plan) | Cardio |

## Mine valg (rettes hvis de er feil)

- **Store og små bokstaver:** sentence case som i dag («Start session», «Weekly goals»), ikke Title Case. Overskrifter med versaler i CSS (`STYRKEMÅL`) får bare ordet byttet.
- **Tone:** kort og direkte, «you» der norsk sier «du». Ingen utropstegn utover de som finnes i dag.
- **Tid:** «1 hr 13 min» og «45 min» (som Apple Fitness), «today», «yesterday», «6 days ago», «at 2:05 PM».
- **Ukedager:** `WEEK_DAYS` blir `Mon`…`Sun`. Uka starter fortsatt mandag.
- **Flertall:** «1 exercise» / «2 exercises», «1 set» / «3 sets», som de norske parene i dag.
- **Prestasjonene:** titler og beskrivelser oversettes etter meningen, ikke ord for ord. Et ordspill som ikke virker på engelsk skrives om. Id, XP og terskler er uendret. Tallene i titlene går gjennom formatereren, så «250,000 lbs total volume».
- **Sortering:** `localeCompare(…, "no")` blir `"en"`. Med bare engelsk tekst er det den naturlige rekkefølgen. Norske navn med æøå sorteres litt annerledes for Eivind.
- **Feilmeldinger:** meldinger fra Supabase som vises til brukeren, får engelsk tekst der appen i dag lager norsk. Meldinger appen bare sender videre, står som Supabase skrev dem (de er engelske allerede).

## Til den som bygger

- Rekkefølgen på filene, og hvor mange filer per oppgave.
- Ordlyden i hver streng innenfor ordlisten og reglene over.
- Hvordan det sjekkes at ingen norsk tekst er igjen. Et søk etter æøå og vanlige norske ord i strenger, fulgt av skjermbilder av hver side, er nok.
