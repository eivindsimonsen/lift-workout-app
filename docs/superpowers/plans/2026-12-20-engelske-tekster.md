# Engelske tekster — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** All tekst brukeren ser er på amerikansk engelsk, med samme ord for samme ting overalt. Logikk, lagrede data og lagret XP er uendret.

**Architecture:** Hver streng oversettes der den står, fil for fil. Et lite skannerskript i scratchpad finner norsk tekst i strenger og maltekst, og er testen for hver oppgave: rødt før, null treff etter. De rene regelfilene får i tillegg oppdaterte forventninger i logikksjekken `check-units.mjs` før tekstene byttes. Til slutt bilder av hver side i US og UK.

**Tech Stack:** Vue 3 (`<script setup>`), TypeScript, Node-skript (esbuild fra prosjektet), Playwright fra scratchpad.

**Spec:** `docs/superpowers/specs/2026-12-20-engelske-tekster-design.md`

## Global Constraints

- Ikke commit, stage, branch eller push. Commit-steg er utelatt. Ingen deploy: steg 2 og 3 deployes sammen, og Eivind deployer.
- Amerikansk engelsk. «Økt» heter «session». Ordlisten og «Mine valg» i spec-en gjelder for hver streng: sentence case, kort og direkte «you», «1 hr 13 min», «today» / «yesterday» / «6 days ago», «at 2:05 PM», `Mon`…`Sun`, flertall som «1 set» / «3 sets».
- Bare tekst endres. En linje som bytter tekst skal ikke endre hva som regnes, lagres eller sammenlignes. Unntak med egen linje i planen: sorteringslokale (`"no"` → `"en"`) og timeformatet i `startedLabel`.
- Ikke oversett brukerdata (navn på øvelser og maler), navn i koden, CSS-klasser, `console.*`-meldinger eller id-er. Kommentarer endres bare når de siterer en UI-tekst som endres.
- Følg stilen i hver fil (fnutter, semikolon, linjeskift CRLF/LF). Ingen omformatering av hele filer. `my-vue-style` for kode som skrives.
- Ikke steg 4: `lang`-attributter, CLAUDE.md, DESIGN.md og e-postene i Supabase Auth står urørt.
- Verifisering: skanneren `check-english.mjs`, logikksjekken `check-units.mjs` (begge i `C:/Users/78285eivsim/AppData/Local/Temp/claude/s/607076593865/scratchpad/check/`), `npm run type-check`, `npm run build`. Bilder med testbrukeren (`.env.test.local`); Eivinds konto er bare til å se på.

## Review Focus

1. **Lengre engelske tekster på 390 px:** knapper, brikker, segmentvalg og fanelinja bryter ikke over to linjer og skyver ikke ut ikoner. Pinnes med bilder av hver side og hvert ark i Task 10.
2. **Tekst som logikken leser:** feilmeldinger som fanges med `message.includes(...)` («not authenticated», «Session expired», «Please log in again») og verdier fra `confirm()` virker som før. En melding som kastes ett sted og matches et annet, byttes i begge eller ingen. Pinnes med grep-steget i Task 3 og Task 6.
3. **Entall og flertall ved tall:** aldri «1 sets», «1 weeks», «1 exercises». Pinnes med `templateStats`-testene i Task 2 og bildene i Task 10.
4. **Gamle lagrede data:** XP-linjer lagret med norsk prestasjonstittel viser den engelske tittelen så lenge id-en finnes. Pinnes med `getAchievementTitle`-testen i Task 2.
5. **Klokkeslett og relative datoer:** US får «at 2:05 PM», UK «at 14:05»; «today» og «yesterday» i begge. Pinnes med `startedLabel`- og `lastTrainedLabel`-testene i Task 2.

---

### Task 1: Skanneren og de felles ordene

**Files:**
- Create: `scratchpad/check/check-english.mjs`, `scratchpad/check/english-fixture.vue`
- Modify: `src/data/muscleGroups.ts` (navnene), `src/composables/useWeekStats.ts` (`WEEK_DAYS` og annen tekst), `src/composables/useCardioActivities.ts` (129, `formatTotalTime`)
- Modify (bare sorteringslokalet): `src/components/ExerciseEditForm.vue:82`, `src/composables/useExercises.ts:105,193,302`, `src/composables/useWeekStats.ts:324`, `src/views/Exercises.vue:187`, `src/views/History.vue:164`

**Interfaces:**
- Produces: `node check-english.mjs [path ...]`: uten argument skannes alle `.vue`/`.ts` under `src` (ikke `vite-env.d.ts`). Skriver én linje per treff, `path:line: <tekst>`, siste linje `english ok` eller `N hits`, og avslutter med kode 1 ved treff. Leser unntak fra `english-allow.txt` (én linje `path|tekst`, med grunn etter `#`).

- [ ] **Step 1: Skanneren og testen dens.** Kandidater: i `<template>` tekstnoder og statiske verdier av `aria-label`, `title`, `placeholder`, `alt`, `label`; i `<script>` og `.ts` strengliteraler (`'…'`, `"…"`, de statiske delene av `` `…` ``), også i `{{ }}` og bundne attributter. Hoppes over: kommentarlinjer (`//`, `*`, `/*`, `<!--`), linjer med `console.`, `import`-linjer, `<style>`-blokker, `class`-attributter. Et treff er en kandidat med `[æøåÆØÅ]`, et helt ord fra lista under (skiller store og små bokstaver), eller en av delstrengene (uten hensyn til store og små bokstaver).
  - Ord: `og ikke til på er har du Du din ditt dine deg ny nye nytt Ny ingen Ingen alle uke uker Uke dag dager siden fra mot eller når hvis kan skal vil sett Sett runde runder Legg Fjern Endre Rediger Lukk Tilbake Neste Forrige Laster Lagre Velg velg Søk Avbryt Slett Ja Nei Feil Ukjent mangler Oppdater Sist sist Siste siste Hent Logg passord Glemt Husk meg Bryst Rygg Ben Skuldre Kjerne Styrke Kondisjon Tid Minutter totalt Totalt Snitt Volum Varighet Distanse Pund Kilo KV kl denne dette disse bare nå også mer enn gang mal maler`. Ikke `t` alene: det treffer engelske sammentrekninger («Couldn't»). Timeforkortelsen «t» byttes ved navn i Task 1 og Task 8.
  - Delstrenger: `trening hvile kondisjon muskel styrke distanse varighet anstreng oppvarm rekord prestasjon opptjen fremgang oversikt historikk statistikk kroppsvekt innlogg passord lagre slett rediger avbryt fullfør dager f.eks`
  - Fiksturen `english-fixture.vue` har tre norske strenger (en tekstnode, en `aria-label`, en literal i `<script>`), tre engelske, en norsk kommentar og en norsk `console.log`. Kjør `node check-english.mjs english-fixture.vue` → nøyaktig `3 hits`.
- [ ] **Step 2: Rødt.** `node check-english.mjs` → mange treff, blant dem `muscleGroups.ts`, `useWeekStats.ts` og `levelAchievements.ts`. Lagre tallet i ledgeren som utgangspunkt.
- [ ] **Step 3: Oversett.** Muskelgruppene etter ordlisten. `WEEK_DAYS` blir `["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]`. `formatTotalTime` gir `"1 hr"` / `"1 hr 13 min"`. Sorteringene bytter `"no"`/`'no'` med `"en"`/`'en'`, ellers urørt.
- [ ] **Step 4: Grønt.** `node check-english.mjs src/data/muscleGroups.ts src/composables/useWeekStats.ts src/composables/useCardioActivities.ts` → `english ok`. `npm run type-check` → ingen feil. `node check-units.mjs` → `ok`.

### Task 2: Regelfilene

**Files:**
- Modify: `src/composables/levelAchievements.ts`, `src/composables/levelRules.ts`, `src/composables/goalStreak.ts`, `src/composables/templateStats.ts`, `src/composables/longSession.ts`, `src/composables/useTrainingGoals.ts`, `src/composables/useSetMetrics.ts`, `src/composables/unitFormat.ts`
- Test: `scratchpad/check/check-units-entry.ts`

**Interfaces:**
- Consumes: `formatDate(date, units, options)` fra `unitFormat` (steg 2).
- Produces: ingen nye signaturer. `startedLabel(start, now, units)` gir `"today at 2:05 PM"` / `"today at 14:05"`.

- [ ] **Step 1: Skriv de nye forventningene.** Bytt i `check-units-entry.ts`:
  - `"250 000 lbs totalvolum"` → `"250,000 lbs total volume"` (to steder), `"100 000 kg totalvolum"` → `"100,000 kg total volume"`. Tusenskilletegn skrives rett i tittelen: både en-GB og en-US bruker komma.
  - `"KV + 22.5 lbs"` → `"BW + 22.5 lbs"`, `"KV"` → `"BW"`.
  - `startedLabel`-testen: `"Dec 10 kl. 02:05 PM"` → `"Dec 10 at 2:05 PM"`, og ny linje med `METRIC` → `"10 Dec at 14:05"`.
  - Nye tester: `startedLabel` samme dag → `"today at 2:05 PM"`, dagen før → `"yesterday at 2:05 PM"`; `lastTrainedLabel` for i dag og i går → `"today"` / `"yesterday"`; `templateGoalPlan` med ett sett igjen → summary `"+1 set toward goal"`, med ni → `"+9 sets toward goal"`; `getAchievementTitle({ kind: "achievement", name: "100 000 kg totalvolum", achievementId: "volume-100k", … }, METRIC)` → `"100,000 kg total volume"`.
- [ ] **Step 2: Rødt.** `node check-units.mjs` → de nye og endrede testene feiler på norsk tekst, resten består.
- [ ] **Step 3: Oversett.** Prestasjonene (titler og beskrivelser, også de imperiale) etter meningen; id, XP og terskler er urørt. Planene i `useTrainingGoals` («Kondisjon» → «Cardio», «Egendefinert» → «Custom», beskrivelsene). Kondisjonsplanen sier «goals are time and distance per week, not sets», så den passer både km og mi. `useSetMetrics` («KV» → «BW», ev. andre tekster). `longSession`: «kl.» → «at», og klokka formateres med `hour: "numeric"` i stedet for `"2-digit"`, så US får «2:05 PM» og UK «14:05». `templateStats`, `levelRules`, `goalStreak` (`getWeekTargetLabel`: «Distanse» → «Distance») og `unitFormat` etter ordlisten.
- [ ] **Step 4: Grønt.** `node check-units.mjs` → `ok`. `node check-english.mjs` på filene i oppgaven → `english ok`. `npm run type-check` → ingen feil (viser kallsteder som brukte en tekst som type, hvis noen).

### Task 3: Appskallet, datalaget og feilmeldingene

**Files:**
- Modify: `src/App.vue`, `src/router/index.ts`, `src/composables/useSupabaseData.ts`, `src/composables/useSupabase.ts`, `src/composables/useExercises.ts`, `src/composables/useIndexedDB.ts`, `src/composables/useErrorHandler.ts`, `src/composables/useLevelStart.ts`, `src/composables/useSessionXpSaver.ts`, `src/composables/useScrollToTop.ts`, `src/composables/useCardioTimer.ts`, `src/composables/useUnits.ts`, `src/composables/useHybridData.ts`, `src/composables/useGoalStreak.ts`, `src/composables/useBodyScrollLock.ts`, `src/composables/exerciseFilter.ts`, `src/composables/useTemplateStats.ts`, `src/components/ErrorBoundary.vue`, `src/components/ErrorToast.vue`, `src/components/OfflineIndicator.vue`, `src/components/MobileBrowserBanner.vue`, `src/components/SlideOver.vue`, `src/components/SwipeableCard.vue`, `src/components/ActiveSessionButton.vue`, `src/components/UpdateNotification.vue`

- [ ] **Step 1: Rødt.** `node check-english.mjs <filene over>` → treff (fanelinja i `App.vue`, feilmeldingene i datalaget, banneret).
- [ ] **Step 2: Grep før du bytter en melding.** `grep -rn "includes(\|=== \"\|=== '" src` for hver melding som kastes eller vises. Meldinger som matches et annet sted («not authenticated», «Session expired», «Please log in again» i `WorkoutSession.vue`) står urørt, eller byttes i begge ender i samme oppgave. Skriv i ledgeren hvilke par som fantes.
- [ ] **Step 3: Oversett.** Fanene: Sessions, Exercises, History, Stats, Profile. Feilmeldinger kort og konkret, med hva brukeren kan gjøre («Couldn't save. Check your connection and try again.»).
- [ ] **Step 4: Grønt.** Skanneren på filene → `english ok`. `npm run type-check` → ingen feil.

### Task 4: Innlogging og profil

**Files:**
- Modify: `src/views/Login.vue`, `src/views/ResetPassword.vue`, `src/views/Profile.vue`

- [ ] **Step 1: Rødt.** Skanneren på filene → treff.
- [ ] **Step 2: Oversett.** Profil: «Kroppsvekt» → «Bodyweight», plassholderne «e.g. 82.5» / «e.g. 182», `bodyweightRangeWarning` («Bodyweight must be between 30 and 300 kg»), «Ingen endringer å oppdatere» → «No changes to save», «Distanse», «Datoformat» → «Date format». Innlogging: «Husk meg» → «Remember me», «Glemt passord?» → «Forgot password?».
- [ ] **Step 3: Grønt.** Skanneren → `english ok`. `npm run type-check` → ingen feil.

### Task 5: Forsiden og malene

**Files:**
- Modify: `src/views/TemplateSessions.vue`, `src/components/TemplateCard.vue`, `src/components/TemplateSheet.vue`, `src/components/StreakInfoSheet.vue`, `src/components/LevelBadge.vue`, `src/components/LongSessionSheet.vue`, `src/components/StartCountdown.vue`, `src/views/TemplateForm.vue`

- [ ] **Step 1: Rødt.** Skanneren på filene → treff.
- [ ] **Step 2: Oversett.** «uker på rad» → «week streak», «Sett opp» → «Set up», «siste økt» → «last session», «sist trent» → «last trained», «øvelse/øvelser» → «exercise/exercises», «Start økt» → «Start session», `StreakInfoSheet`-reglene etter meningen.
- [ ] **Step 3: Grønt.** Skanneren → `english ok`. `npm run type-check` → ingen feil.

### Task 6: Aktiv økt

**Files:**
- Modify: `src/views/WorkoutSession.vue`, `src/components/CardioActivity.vue`, `src/components/ExerciseSearchPanel.vue`, `src/components/SessionXpMoment.vue`

- [ ] **Step 1: Rødt.** Skanneren på filene → treff.
- [ ] **Step 2: Grep.** Samme som Task 3, steg 2, for `alert`/`confirm`-tekster og feilmeldinger i `WorkoutSession.vue`. Matchingen på engelske Supabase-meldinger (1203–1205, 1259–1261, 1344–1346) står urørt.
- [ ] **Step 3: Oversett.** «Avbryt økt» → «Discard session», «Fullfør Økt» → «Finish session», «Sist» → «Last», «Neste gang» → «Next time», «Distanse» → «Distance», «Fjerne distanse fra alle rundene?» → «Remove distance from all rounds?», «Anstrengelse» → «Effort», «totalt» → «total». «Sist 8×60kg»-hintet får mellomrom som de andre vektene: «Last 8×60 kg».
- [ ] **Step 4: Grønt.** Skanneren → `english ok`. `npm run type-check` → ingen feil.

### Task 7: Øvelsesbiblioteket

**Files:**
- Modify: `src/views/Exercises.vue`, `src/components/ExerciseForm.vue`, `src/components/ExerciseEditForm.vue`, `src/views/ExerciseDetail.vue`

- [ ] **Step 1: Rødt.** Skanneren på filene → treff.
- [ ] **Step 2: Oversett.** «Ny gruppe» → «New group», «Stjerne = brukt i treningsprogram» → «Star = used in a template», «Ingen varianter ennå — legg til den første» → «No variants yet — add the first one», «Åpne i Google» → «Search on Google», «Fremgang» → «Progress», «Tyngste sett per uke» → «Heaviest set per week», «Kilo»/«Pund» → «Kilograms»/«Pounds», «Snittvekt» → «Avg weight», «Rekorder» → «Records».
- [ ] **Step 3: Grønt.** Skanneren → `english ok`. `npm run type-check` → ingen feil.

### Task 8: Historikk, statistikk og ukemål

**Files:**
- Modify: `src/views/History.vue`, `src/components/FilterModal.vue`, `src/views/SessionDetails.vue`, `src/views/Stats.vue`, `src/components/CardioWeeklyChart.vue`, `src/components/CardioActivitySummary.vue`, `src/views/WeekDetails.vue` (også den lokale `formatDuration`, 84–85: «t» → «hr»), `src/components/WeekGoalsSettings.vue`

- [ ] **Step 1: Rødt.** Skanneren på filene → treff.
- [ ] **Step 2: Oversett.** «Økt Detaljer» → «Session details», «Opptjent» → «Earned», «Per minutt» → «Per minute», «treningsdager · hviledager» → «training days · rest days», «Snitt volum (kg)» → «Avg volume (kg)», «forrige uke» → «last week», «denne uken» → «this week», «Styrkemål» → «Strength goals», «Rep-områder» → «Rep ranges», «Kilometer»/«Miles» står, «Minutter» → «Minutes», «Kondisjon per uke» → «Cardio per week».
- [ ] **Step 3: Grønt.** Skanneren → `english ok`. `npm run type-check` → ingen feil.

### Task 9: Nivåene

**Files:**
- Modify: `src/views/LevelDetails.vue`, `src/components/LevelWeeklyChart.vue`, `src/components/LevelAchievementList.vue`, `src/components/SessionXpPanel.vue`

- [ ] **Step 1: Rødt.** Skanneren på filene → treff.
- [ ] **Step 2: Oversett.** «Nivå 6» → «Level 6», «XP til nivå 7» → «XP to level 7», prestasjonsstatus og -datoer etter ordlisten.
- [ ] **Step 3: Grønt.** Skanneren → `english ok`. `npm run type-check` → ingen feil.

### Task 10: Hele appen

**Files:**
- Scratchpad: `playwright/english.mjs`, `after-english/`

- [ ] **Step 1: Hele `src`.** `node check-english.mjs` → `english ok`. Hver linje i `english-allow.txt` har en grunn. `node check-units.mjs` → `ok`. `npm run type-check` → ingen feil. `npm run build` → bygger.
- [ ] **Step 2: Bilder i US.** Testbrukeren med `lbs`/`mi`/`us` (sett i Profil), 390×844, `serviceWorkers: "block"`, ny profilmappe: forsiden, malarket, startnedtellingen, aktiv styrkeøkt med øvelsesarket, aktiv kondisjonsøkt med arket og distansebryteren, ukemålsarket, `/week`, `/history`, filteret, øktdetaljer, øvelsesbiblioteket, øvelsesdetaljer (via øktdetaljene), `/stats`, `/level`, Profil, innlogging (logget ut). Les hvert bilde: ingen norske ord, ingen tekst over to linjer i knapper, brikker, segmentvalg og fanelinja, entall og flertall riktig. Forkast økta etterpå.
- [ ] **Step 3: Bilder i UK.** Bytt til `kg`/`km`/`uk` i Profil og ta forsiden, `/history`, øktdetaljer og den aktive økta på nytt: «at 14:05», «Mon, 14 Dec».
- [ ] **Step 4: Rett det bildene viser.** Hvert funn får en linje i ledgeren og en ny kjøring av skanneren og type-check.
