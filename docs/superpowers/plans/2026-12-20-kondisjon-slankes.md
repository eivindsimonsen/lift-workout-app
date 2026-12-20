# Kondisjon slankes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kondisjon blir tidsbasert: km-målet, kondisjonsprestasjonene, kondisjonsrekordene, tempo, innsats og distanse summert på tvers av øvelser fjernes. Logging, minuttmålet, XP per minutt og tidsstatistikken står.

**Architecture:** Fire skjæringer gjennom alle lag, hver med `npm run type-check` som port: (1) km-målet, (2) prestasjoner og rekorder, (3) tempo og innsats, (4) distanse på tvers. Kompilatoren peker ut hvert sted som fortsatt bruker et fjernet felt. En logikksjekk i scratchpad pinner reglene. Til slutt dokumentasjon, build og visuell sjekk.

**Tech Stack:** Vue 3 (`<script setup>`), TypeScript, Vite.

**Spec:** `docs/superpowers/specs/2026-12-20-kondisjon-slankes-design.md`

## Global Constraints

- Ikke commit, stage, branch eller push. Commit-steg er utelatt. Eivind deployer.
- Last `my-vue-style` før første kodeendring. Ett steg per linje, `if` og løkker med krøllparenteser, få og korte kommentarer på engelsk.
- Følg stilen i hver fil (composables og History/TemplateSheet/TemplateCard/WeekGoalsSettings/WeekDetails/CardioActivity*: doble fnutter og semikolon; WorkoutSession/ExerciseDetail/Stats: enkle fnutter, ingen semikolon). Ingen omformatering av hele filer.
- UI-tekst på amerikansk engelsk.
- Regelen: **på tvers av kondisjonsøvelser teller bare tid; én enkelt øvelse kan også vise distanse.**
- Ingen SQL. Lagret XP og loggede økter endres ikke.
- Gamle XP-linjer skal fortsatt vises: prestasjoner som ikke finnes (lagret `name`), rekordlinjer med `recordKind` `distance`/`duration`/`pace`, og target-linja `cardioKm` («Distance»). Typen `WorkoutSessionXpRecordKind` beholder alle fire verdier.
- Verifisering: `npm run type-check` etter hver oppgave, `npm run build` til slutt. Prosjektet har ingen testløper. Logikksjekken er et skript i scratchpad, ikke i repoet.

## Review Focus

1. **En uke med bare fotball:** teller som økt mot øktmålet og streaken, og minuttene mot minuttmålet. Et mål med bare minutter gir fortsatt «Weekly goals»-panelet, ikke «Set up». Pinnes i logikksjekken (Task 2).
2. **Gamle XP-linjer** for `cardio-pace-5`, en `pace`-rekord og `cardioKm`-target vises med tekst, ikke tom eller krasj. Pinnes i logikksjekken (Task 2).
3. **Lagrede mål med `kilometresPerWeek`** (localStorage og `user_metadata`): målinnstillingene åpner uten km, og «endret»-sjekken reagerer ikke på et km-felt som ikke lenger finnes. Sjekkes i Task 5.
4. **Styrkerekorder står:** en tyngre løft gir fortsatt `weight`-rekord, mens en lengre løpetur ikke gir rekord. Pinnes i logikksjekken (Task 2).
5. **Gamle økter med distanse og innsats:** øktdetaljene viser distanse uten tempo og innsats, Historikk viser bare tid, øvelsessiden viser fortsatt distanse. Sjekkes i Task 5.

---

### Task 1: Km-målet ut

**Files:**
- Modify: `src/composables/useTrainingGoals.ts`, `src/composables/goalStreak.ts`, `src/composables/unitFormat.ts`, `src/composables/useUnits.ts`, `src/composables/templateStats.ts`, `src/composables/levelRules.ts`, `src/composables/useWeekStats.ts`, `src/composables/useTemplateStats.ts`
- Modify: `src/components/WeekGoalsSettings.vue`, `src/components/TemplateSheet.vue`, `src/views/WeekDetails.vue`, `src/views/WorkoutSession.vue`

**Interfaces:**
- Produces:
  ```ts
  // useTrainingGoals.ts
  export interface CardioGoals { minutesPerWeek: number }
  // goalStreak.ts
  export interface WeekTally { setsByGroup: MuscleGroupSets; cardioSeconds: number }
  export type GoalGapKind = "strength" | "minutes";
  export type WeekTargetId = StrengthMuscleGroupId | "cardioMinutes";
  export const CARDIO_TARGET_IDS = { minutes: "cardioMinutes" } as const;
  /** Saved on XP target lines before the km goal was removed; still labelled. */
  export const LEGACY_KM_TARGET_ID = "cardioKm";
  // templateStats.ts
  export interface TemplateGoalPlan { rows; addSets; addMinutes; allMetNow; summary }   // addKm borte
  // useWeekStats.ts — cardioGoalProgress: { hasTarget, minutesDone, minutesTarget, minutesPct }
  ```

- [ ] **Step 1: Mål og normalisering.** I `useTrainingGoals.ts`: fjern `kilometresPerWeek` fra `CardioGoals`, fra alle planer, `EMPTY_GOALS`, `normalizeGoals` (inkludert `empty()`), `hasCardioGoal` og `MAX_CARDIO_KM`, og importen av `clampGoalKm`. Kondisjonsplanen: `cardio: { minutesPerWeek: 150 }`, beskrivelse `"Cardio only — the goal is time per week, not sets."`. Oppdater kommentaren over `CardioGoals` til tid.
- [ ] **Step 2: Reglene.** I `goalStreak.ts`: `cardioMetres` ut av `WeekTally`, `emptyTally` og `addSessionToTally` (fjern `setDistance`-importen). `hasAnyTarget` uten km. `evaluateWeek` og `sessionGoalRows` uten km-raden; `toKm` ut. `getWeekTargetLabel` sammenligner med `LEGACY_KM_TARGET_ID` og gir fortsatt `"Distance"`.
- [ ] **Step 3: XP for ukemålet.** I `levelRules.ts`: `getGoalSets` uten km-leddet, `goalSetsPerKm` ut av `LEVEL_XP_RULES`, `listTargets` uten km. Kommentaren på `getGoalSets`: «strength sets, plus cardio minutes turned into sets».
- [ ] **Step 4: Malestimatet.** I `templateStats.ts`: `templateEstimate` uten `cardioMetres` i tallyen; `templateGoalPlan` uten `addKm`, km-avrunding og km-delen av `summary` (kommentaren «+38 min · +6.2 km» blir «+38 min»). `formatGoalKm`-importen ut. I `useTemplateStats.ts:60`: `cardio: g.cardio.minutesPerWeek > 0 ? 1 : 0`.
- [ ] **Step 5: Enhetshjelpere.** I `unitFormat.ts`: fjern blokken for ukemål i distanse (`roundToMetres`, `clampGoalKm`, `goalKmFromUnit`, `shownGoal`, `formatGoalKm`, `stepGoalDistance`). I `useUnits.ts`: fjern `formatGoalKm`.
- [ ] **Step 6: Ukestatistikk.** I `useWeekStats.ts`: `cardioGoalProgress` uten `kmDone`, `kmTarget`, `kmPct`; kommentaren sier minutter.
- [ ] **Step 7: Skjermene.** `WeekGoalsSettings.vue`: km-raden, `nextDistanceGoal`, `canIncreaseDistance`, `adjustCardioDistance`, `distanceGoalLabel`, `distanceGoalText`, `isKmChanged` og km i `draft`/reset ut; hint-teksten blir `"Measured in time. Leave at zero if you don't do cardio."`, kommentaren på linje 171 sier tid. `WeekDetails.vue`: km-panelet (`kmTarget > 0`) ut. `TemplateSheet.vue` og `WorkoutSession.vue`: `row.kind === "km"`-grenene i `formatValue`/`goalUnit` og `goalRowUnit`/`goalRowValue` ut, og `formatGoalKm` fra `useUnits` ut.
- [ ] **Step 8: Type-sjekk.** Run: `npm run type-check`. Expected: ingen feil. Fiks det kompilatoren peker på innenfor km-målet.

---

### Task 2: Kondisjonsprestasjoner og -rekorder ut, pluss logikksjekk

**Files:**
- Modify: `src/composables/levelAchievements.ts`, `src/composables/levelRules.ts`, `src/composables/useLevel.ts`
- Scratchpad: `check-cardio-slim.mjs`

**Interfaces:**
- Consumes: `WeekTally`, `CARDIO_TARGET_IDS`, `LEGACY_KM_TARGET_ID` fra Task 1.
- Produces:
  ```ts
  // levelAchievements.ts
  export type LevelAchievementVisibility = { hasGoals: boolean };
  type LevelAchievementGroup = "always" | "goals";
  type LevelAchievementImperial = { unit: "lbs"; title; description; isMet };
  // LevelAchievementFacts og LevelAchievementTotals uten: cardioSets, cardioSessions,
  // cardioSeconds, cardioMetres, longestRoundMetres, longestRoundSeconds, bestRoundPaceSecPerKm
  ```

- [ ] **Step 1: Prestasjonslista.** I `levelAchievements.ts`: fjern alle definisjoner med `group: "cardio"` (15 stk, fra `cardio-first` til `cardio-pace-4`, med imperiale varianter), `hasPaceUnder`, `hasPaceUnderPerMile`, kondisjonsfeltene i facts/totals/`emptyTotals`/`addFacts`, `"cardio"` fra gruppetypen og `hasCardio` fra synligheten. `variantFor` sjekker bare lbs. `MI_TO_M`-importen ut hvis ubrukt. Kommentaren øverst: «One-off feats (a long session) by how hard they are.»
- [ ] **Step 2: Rekorder og facts.** I `levelRules.ts`: fjern `CardioSummary`, `summarizeCardio`, `fasterPace`, `findCardioRecord`, `cardio` fra `ExerciseBests`/`emptyBests`/`addSessionToBests` og `minPaceRecordMetres`. `findRecordEntries` og `addSessionToBests` hopper over kondisjonsøvelser (`if (isCardioExercise(exercise)) { continue; }`). `buildSessionFacts` legger fortsatt øvelsens id i `exerciseIds`, men hopper deretter over kondisjonsøvelser uten å telle noe. `formatRecordAmount` beholder `distance`, `duration` og `pace` for gamle linjer.
- [ ] **Step 3: Synlighet.** I `useLevel.ts`: `hasCardio` ut; `visibility = { hasGoals: hasGoals.value }`. Fjern ubrukte imports.
- [ ] **Step 4: Type-sjekk.** Run: `npm run type-check`. Expected: ingen feil.
- [ ] **Step 5: Logikksjekk.** Skriv `check-cardio-slim.mjs` i scratchpad på samme måte som i `docs/superpowers/plans/2026-12-20-muskelgruppe-id.md` Task 2: bunt `goalStreak.ts` og `levelRules.ts` med `node_modules/.bin/esbuild` (format esm, platform node) og kjør med Node. Påstander:
  1. `evaluateWeek({ setsByGroup: {}, cardioSeconds: 90 * 60 }, goals)` med `planId: "custom"`, `cardio: { minutesPerWeek: 60 }`, ingen sett → `hasGoals === true` og `approved === true`.
  2. `isStreakWeekReached(1, goals)` med `sessionsPerWeek: 1` → `true`.
  3. `getLevelEntryText` med lagret `{ kind: "achievement", achievementId: "cardio-pace-5", name: "Under 5:00 per km" }` → `title === "Under 5:00 per km"`.
  4. `getLevelEntryText` med `{ kind: "record", recordKind: "pace", amount: 300, name: "Running" }` og km-enheter → `detail === "5:00 /km"`.
  5. `getLevelEntryText` med `{ kind: "target", name: "cardioKm" }` → `title === "Distance"`.
  6. `buildSessionXp` for en økt der løping (cardio) har lengre distanse og tid enn forrige økt, og benkpress har tyngre toppsett enn forrige → nøyaktig én `record`-linje, med `recordKind === "weight"`.
  7. Samme kontekst, 42,2 km løping i én runde → ingen `achievement`-linje med id som starter på `cardio-`.
  Expected: alle sju skriver OK.

---

### Task 3: Tempo og innsats ut

**Files:**
- Modify: `src/composables/useSetMetrics.ts`, `src/composables/useUnits.ts`, `src/composables/useCardioActivities.ts`, `src/composables/useSupabaseData.ts`, `src/types/workout.ts`
- Modify: `src/components/CardioActivity.vue`, `src/components/CardioActivitySummary.vue`, `src/views/WeekDetails.vue`, `src/views/Stats.vue`, `src/views/ExerciseDetail.vue`, `src/views/WorkoutSession.vue`

**Interfaces:**
- Produces:
  ```ts
  // useCardioActivities.ts — CardioActivity uten `effort`;
  // CardioRecords = { longest; farthest; bestWeek }  (fastestPace ut; farthest går i Task 4)
  // types/workout.ts — WorkoutExercise uten `effort`
  ```

- [ ] **Step 1: Hjelperne.** Fjern `formatPace` fra `useSetMetrics.ts` og `useUnits.ts`. I `useCardioActivities.ts`: fjern `MIN_PACE_DISTANCE_M`, hele innsatsblokken (`EFFORT_LEVELS`, `effortLabel`, `formatEffort`, `validEffort`, `averageEffort`), `activityPace`, `effort` fra `CardioActivity` og `collectCardioActivities`, og `fastestPace` fra `CardioRecords`/`cardioRecords`.
- [ ] **Step 2: Typen og lagringen.** Fjern `effort` fra `WorkoutExercise` i `types/workout.ts` og linja `effort: ex.effort` i `useSupabaseData.ts`.
- [ ] **Step 3: Aktiv økt.** `CardioActivity.vue`: `pace` ut av sammendraget, innsatsvalget ut (mal, `onEffort`, CSS `.cardio__effort*`); seksjonen heter `"Note"`. Kommentaren øverst: «a stopwatch with rounds, optional distance and a note». `WorkoutSession.vue`: `effort` ut av `getLastPerformance` (begge grener) og `lastPerformanceLabel`; kommentaren blir `"Last 45:00 · 7.20 km"`.
- [ ] **Step 4: Øktdetaljer.** `CardioActivitySummary.vue`: `pace`, `effort` og `round.pace` ut, med malen og CSS for `.act__effort` og `.act__round-pace`. Distanse og runder står.
- [ ] **Step 5: Uke, statistikk, øvelse.** `WeekDetails.vue`: «Avg pace»-tallet, `paceSecondsPerKm`, `formatPaceValue` og `lowerIsBetter`-valget i `vsLastWeek` (med kommentaren om det) ut. `Stats.vue`: `formatEffortAverage`, «Avg effort» og `effort` i radene per aktivitet ut. `ExerciseDetail.vue`: «Avg effort» og `averageEffort`-importen ut.
- [ ] **Step 6: Type-sjekk.** Run: `npm run type-check`. Expected: ingen feil.

---

### Task 4: Distanse summert på tvers ut

**Files:**
- Modify: `src/composables/templateStats.ts`, `src/composables/useCardioActivities.ts`, `src/composables/useWeekStats.ts`
- Modify: `src/components/TemplateCard.vue`, `src/components/TemplateSheet.vue`, `src/components/CardioWeeklyChart.vue`, `src/views/History.vue`, `src/views/WeekDetails.vue`, `src/views/Stats.vue`

**Interfaces:**
- Produces:
  ```ts
  // templateStats.ts — SessionSummary uten cardioMetres; TemplateHistory uten avgCardioMetres
  // useCardioActivities.ts — CardioRecords = { longest; bestWeek }
  // CardioWeeklyChart.vue — ny prop: timeOnly?: boolean (default false); true skjuler km/mi-valget
  ```

- [ ] **Step 1: Malene.** `templateStats.ts`: `cardioMetres` ut av `SessionSummary` og `avgCardioMetres` ut av `TemplateHistory` (fjern `setDistance` hvis ubrukt). `TemplateCard.vue`: kondisjonsgrenen har `label: "last session"`; `formatDistance` ut. `TemplateSheet.vue`: kondisjonsgrenen viser `{ "Avg cardio", formatTotalTime(avgCardioSeconds) }`, `{ "Avg time", formatTotalTime(avgMinutes * 60) }`, `lastTrained`, `count`; `toDistanceUnit`-importen ut; kommentaren: «volume for strength (and mixed), cardio time for cardio».
- [ ] **Step 2: Historikk.** `History.vue` `rowFor`: ingen `cardioMetres`; `hasCardio` er sann når en kondisjonsøvelse har et talt sett; kondisjonsraden har `label: "cardio"`. Fjern ubrukte imports (`setDistance`, `formatDistance`).
- [ ] **Step 3: Uka.** `WeekDetails.vue`: «Distance»-tallet ut av `keyFigures`; `sessionMeta` uten distanse, og kommentaren over den mister km-delen. `useWeekStats.ts`: fjern `cardioMetres` fra ukesummene hvis ingenting leser det lenger.
- [ ] **Step 4: Statistikk.** `Stats.vue`: `cardioStats` uten `metres`; oversikten er «Activities» og «Total time»; «Longest distance»-flisa ut; `<CardioWeeklyChart :weeks="cardioWeeklyStats" time-only />`. Radene per aktivitet beholder distansen. `useCardioActivities.ts`: `farthest` ut av `cardioRecords`.
- [ ] **Step 5: Grafen.** `CardioWeeklyChart.vue`: prop `timeOnly`; når den er sann, vises ikke km/mi-valget og grafen viser tid. Øvelsessiden sender den ikke, så valget står der.
- [ ] **Step 6: Type-sjekk.** Run: `npm run type-check`. Expected: ingen feil.
- [ ] **Step 7: Søk etter rester.** Søk i `src/` etter `kilometresPerWeek`, `formatPace`, `effort`, `cardioMetres`, `bestRoundPace`, `avgCardioMetres`. Expected: bare kommentarer eller gamle XP-visninger som skal stå (`formatRecordAmount`, `LEGACY_KM_TARGET_ID`).

---

### Task 5: Dokumentasjon, build og sjekk i appen

**Files:**
- Modify: `CLAUDE.md`, `WISHLIST.md`

- [ ] **Step 1: CLAUDE.md.** I «Strength vs cardio»: legg inn regelen (tid på tvers, distanse per øvelse); «Cardio goals are minutes per week, not sets»; setningen om at prestasjoner med enhet har en imperial terskel gjelder nå bare lbs; `LevelContext.units` står. Fjern omtale av km-målet der det står.
- [ ] **Step 2: WISHLIST.md.** Flytt «Kondisjonsrekorder» til «Vurdert og valgt bort» som én linje med dato 2026-12-20 og grunnen (LIFT er en løfteapp; kondisjon er tidsbasert). Ta «anstrengelse» ut av CSV-punktet.
- [ ] **Step 3: Build.** Run: `npm run build`. Expected: ferdig uten feil.
- [ ] **Step 4: Sjekk i appen** med testbrukeren (`.env.test.local`, Playwright i scratchpad som før; Eivinds konto bare se). Logg en økt med bare en kondisjonsøvelse (60 min) og sjekk: forsiden og `/week` teller den som økt og mot minuttmålet; `/week` har ingen km, distanse eller tempo; Statistikk viser Activities, Total time, Longest activity, Best week, grafen uten km-valg og raden per aktivitet; øktdetaljene viser tid og distanse uten tempo og innsats; øvelsessiden har fortsatt distanse og km-valget i grafen; målinnstillingene har bare minutter; prestasjonslista har ingen kondisjonsprestasjoner.
- [ ] **Step 5: Gjennomgang.** En fersk agent går gjennom hele diffen mot specen og Review Focus. Rett det som er reelle feil, og rapporter resten til Eivind.
