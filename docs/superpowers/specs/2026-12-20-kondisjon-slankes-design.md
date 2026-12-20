# Kondisjon slankes — design

## Hvorfor

LIFT er en app for løft. Kondisjon kom inn fordi Eivind av og til byttet beindagen med en fotballkamp og ville ha den logget. Siden har kondisjon vokst til en egen gren med distanse, tempo, rekorder, innsats og 15 prestasjoner, og alt er bygd med løping i tankene. Appen vet ikke hvilken idrett en øvelse er, så en sykkeltur på 42 km gir «Marathon», nesten all sykling gir «Under 4:00 per km», og km svømming og km sykkel summeres i samme ukemål.

Vi vil ikke gjøre LIFT til en kondisjonsapp. Strava og Garmin eier det feltet. Det LIFT trenger, er at en fotballøkt, en løpetur eller en oppvarming på sykkelen **logges og teller** i uka, slik at en uke der fotball erstattet beindagen ikke bryter øktmålet eller streaken.

## Regelen

> **På tvers av kondisjonsøvelser teller bare tid. Én enkelt øvelse kan også vise distanse.**

Minutter fotball og minutter løping kan legges sammen. Km svømming og km sykkel kan ikke. Alt som i dag er urettferdig, kommer av at distanse eller tempo blandes på tvers av idretter. Tid har ikke det problemet.

## Mål, ikke-mål og anti-mål

**Mål**
- Kondisjon logges med tid (stoppeklokka som i dag), valgfri distanse og notat.
- Kondisjon teller fullt i uka: økten teller mot øktmålet og streaken, minuttene mot et ukentlig minuttmål og gir XP.
- Statistikk på tid: hvor mange minutter fotball, løping og så videre, totalt og per uke.
- Kondisjonsdelen av koden blir mindre og enklere.

**Ikke-mål**
- Ingen idrettstyper (løping, sykkel, svømming) på øvelsene.
- Ingen GPS, ruter, splitter, puls eller tempo.
- Ingen nye prestasjoner, verken for kondisjon eller som erstatning.
- Ingen endring i styrkedelen.

**Anti-mål**
- En uke der kondisjon erstattet en løfteøkt, skal aldri telle dårligere enn i dag.
- En uke som var nådd, skal aldri bli ikke nådd.
- Lagret XP skal ikke endres. Totalen Eivind har i dag, står.
- Ingen daglige mål. «30 minutter hver dag» er et ukemål på 210 minutter.

## Tilnærming

- **A (valgt): slank kondisjon med tid i sentrum.** Kondisjon beholdes som logget aktivitet med tid og valgfri distanse, teller i uka og har tidsstatistikk. Det som bygger på distanse eller tempo på tvers av idretter, fjernes. Prisen er at kondisjonsbrukere mister rekorder og prestasjoner. Det er greit, fordi appen ikke skal konkurrere på kondisjon.
- **B (valgt bort): idrettstyper.** Et `sport`-felt på kondisjonsøvelser med regler per idrett (tempo som min/km, km/t, min/100 m), prestasjoner og rekorder per idrett. Rettferdig, men det gjør LIFT til en kondisjonsapp, med mange regler å vedlikeholde for noe som ikke er kjernen.
- **C (valgt bort): fjerne kondisjon helt.** Enklest, men en fotballøkt forsvinner fra uka, og øktmålet og streaken kan brytes fordi man trente noe annet enn løft. Det straffer brukeren for å trene.
- **Idrett som muskelgruppe eller variant (valgt bort):** muskelgruppene bærer farger, målnøkler og ukepaneler, og en idrett der ville dratt inn i alle muskelgruppevisninger. Variantene navngir brukeren selv, så appen kan ikke bygge regler på dem («Fotball» ligger i dag som variant under «Løping»). Begge blir unødvendige når ingenting trenger å vite idretten.

## Hva som beholdes

- **Logging i aktiv økt (`CardioActivity.vue`):** runder med tid og stoppeklokke, valgfri distanse per runde og notat. Hintet «sist gang» kan vise tid og distanse, siden det gjelder én øvelse.
- **Øktdetaljer (`CardioActivitySummary.vue`):** tid, distanse og rundene for den ene aktiviteten, uten tempo og innsats.
- **Ukemål:** minutter kondisjon per uke (`goals.cardio.minutesPerWeek`). Det teller mot ukas mål, XP for nådd ukemål og streaken som i dag.
- **XP:** XP per kondisjonsminutt (`cardioMinutes`-linja) og målet i minutter (`cardioMinutes`-target) som i dag.
- **Statistikk-siden:** antall aktiviteter, total tid, lengste aktivitet (tid), beste uke (tid), ukegrafen for tid og «tid per aktivitet» (en rad per øvelse, som kan vise distanse fordi den gjelder én øvelse).
- **Øvelsessiden for en kondisjonsøvelse:** total tid, antall økter, distanse for denne øvelsen og ukegrafen med valget tid/distanse.
- **Enhetsvalget for distanse (km/mi)** i profilen, siden distanse fortsatt logges og vises.
- **De generelle prestasjonene** for timer trent, antall økter og lang økt. De regner fra øktas varighet, så en fotballøkt teller allerede der.

## Hva som fjernes

**Prestasjoner (`levelAchievements.ts`):** hele gruppa `cardio`, 15 prestasjoner med sine imperiale varianter:
`cardio-first`, `cardio-10-sessions`, `cardio-minutes-60/600/3000`, `cardio-km-10/100/500`, `cardio-long-5k`, `cardio-long-10k`, `cardio-half`, `cardio-marathon`, `cardio-long-hour` og `cardio-pace-6/5/4`. Med dem går totalene og faktaene som bare de brukte (`cardioSets`, `cardioSessions`, `cardioSeconds`, `cardioMetres`, `longestRoundMetres`, `longestRoundSeconds`, `bestRoundPaceSecPerKm`), hjelperne `hasPaceUnder`/`hasPaceUnderPerMile` og synligheten `hasCardio` i `useLevel`.

**Rekorder:**
- Kondisjonsrekorder i XP (`findCardioRecord`, `summarizeCardio` og `bests.cardio` i `levelRules.ts`). Rekorder for styrke (vekt) står.
- Flisa «Longest distance» på Statistikk-siden. `cardioRecords` i `useCardioActivities.ts` mister `farthest` og `fastestPace` (som regnes ut, men aldri vises), og beholder `longest` og `bestWeek`, siden de er rene tidstall.
- Prestasjonene `records-1/10/50/100` teller rekorder ut fra hele historikken med dagens regler (`findRecordEntries` i `buildLevelFacts`). Etter endringen teller de bare styrkerekorder. Allerede tjente prestasjoner påvirkes ikke.

**Tempo, overalt:** `formatPace` i `useSetMetrics` og `useUnits`, `activityPace`, tempo i aktiv økt, i øktdetaljene, per runde og «Avg pace» med sammenligning i `WeekDetails.vue`.

**Distanse summert på tvers av øvelser:**
- Km-målet i uka: `kilometresPerWeek`, target-ID-en `cardioKm` som nytt mål, `goalSetsPerKm` i XP-regnestykket for ukemålet, km-raden i målradene i aktiv økt og i malarket, km-panelet i `WeekDetails.vue` og km-feltet i `WeekGoalsSettings.vue`.
- Distanse-tallet på uka i `WeekDetails.vue`, og distansen i øktlista der.
- «Distance» i oversikten på Statistikk-siden, og distansevalget i ukegrafen der (bare tid).
- Distanse i radene i Historikk (`History.vue`), i «last session» på malflisa (`TemplateCard.vue`) og «Avg distance» i malarket (`TemplateSheet.vue`). Malarket viser allerede «Avg time» for kondisjon, så den som bygger velger hva den ledige plassen fyller, eller lar arket ha tre tall.

**Innsats (1–10):** valget i `CardioActivity.vue`, visningen i øktdetaljene og i hintet «sist gang», snittet på Statistikk-siden og på øvelsessiden (`ExerciseDetail.vue`) og hjelperne i `useCardioActivities.ts`. Appen slutter å lese og skrive `effort`.

## Data

- **Ingen SQL.** Ingenting i databasen endres.
- **Loggede økter** beholder `distance` og `distanceUnit` i JSONB, og distanse vises fortsatt der regelen tillater det. `effort` blir liggende ulest til økta lagres på nytt. `updateWorkoutSessionOffline` bygger øvelsene felt for felt, så feltet faller bort da. Det er greit.
- **Lagret XP endres ikke.** Linjer for fjernede prestasjoner, kondisjonsrekorder og `cardioKm`-mål blir stående og teller i totalen. Visningen av gamle XP-linjer må derfor fortsatt kunne vise dem: prestasjonslinjer bruker lagret `name` når ID-en ikke finnes lenger (finnes fra `18_`), rekordlinjer av typen `distance`, `duration` og `pace` og target-linja `cardioKm` får fortsatt tekst. Typene `WorkoutSessionXpRecordKind` og `WeekTargetId` beholder verdiene for lagrede data.
- **Mål i `user_metadata`:** `normalizeGoals` dropper `kilometresPerWeek`. Siden `saveGoals` laster opp de normaliserte målene og hele historikken, forsvinner feltet fra metadataene ved neste lagring av mål. Det er greit.
- **Uker med bare km-mål:** en uke der km var det eneste målet, ville mistet målet helt og gått fra nådd til ikke nådd (`hasAnyTarget` i `goalStreak.ts`, `hasGoals` i `useTrainingGoals.ts`). Sjekket i databasen 2026-12-20: ingen bruker har noen gang hatt et km-mål over 0, verken nå eller i historikken. Derfor trengs ingen omregning eller spesialtilfelle.
- I dag gjelder dette Eivind og testbrukeren. Eivind har tjent `cardio-first`, `cardio-km-10`, `cardio-long-5k`, `cardio-minutes-60`, `cardio-pace-5` og `cardio-pace-6`, i tillegg til to distanserekorder og én temporekord på «Løping».

## Ellers i samme runde

- **`CLAUDE.md`:** delen «Strength vs cardio» (km-mål, distanseenhet i regelfilene, prestasjoner med enhet), «Weekly view and goals» og lista over hva malfargen farger, der det nevnes kondisjon. Regelen om tid på tvers og distanse per øvelse skrives inn.
- **`WISHLIST.md`:** «Kondisjonsrekorder» flyttes til ideene som er valgt bort, med en linje om hvorfor.
- **Planene i `useTrainingGoals`:** kondisjonsplanen (`kilometresPerWeek: 25`) beholder 150 minutter og mister km-målet. Beskrivelsen («time and distance per week») skrives om til bare tid.
- **Teksten i `StreakInfoSheet` og i målinnstillingene** sjekkes for omtale av km.

## Valg Claude tok

- Distanse vises der det gjelder én øvelse (aktiv økt, øktdetaljer, øvelsessiden, raden per aktivitet på Statistikk-siden) og fjernes der det summeres (uke, økt i lista, mal, Historikk, oversikten på Statistikk).
- `effort` fjernes fra typen `WorkoutExercise` og fra mappingen i `useSupabaseData`, selv om det sletter feltet fra økter som lagres på nytt.
- Km-målet slettes fra metadataene ved neste lagring av mål, uten å bæres videre.
- `records-N` teller bare styrkerekorder fra nå av, i stedet for å lese lagrede rekordlinjer.
- Visningen av gamle XP-linjer beholdes, så historikken ser lik ut.
- Ingen SQL-opprydding i lagret XP eller metadata.

## Overlatt til den som bygger

- Om `useCardioActivities.ts` slankes eller slås sammen med noe annet, så lenge aktiviteter, uker og `formatTotalTime` finnes.
- Om `CardioWeeklyChart.vue` får en prop som slår av distansevalget, eller om valget flyttes ut til øvelsessiden.
- Rekkefølgen filene endres i, innenfor `my-vue-style`.
- Ingen omformatering av hele filer.

## Ferdig når

- `npm run type-check` går rent.
- En økt med bare fotball teller som økt i uka og mot streaken, og minuttene teller mot minuttmålet.
- Ingen visning summerer distanse på tvers av øvelser, og ingen viser tempo.
- Prestasjonslista har ingen kondisjonsgruppe, og XP-totalen er den samme som før.
- Gamle økter med kondisjonsrekorder og km-mål i XP vises uten feil.
