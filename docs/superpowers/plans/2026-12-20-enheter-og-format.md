# Enheter og datoformat — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Brukeren velger kg/lbs, km/mi og UK/US i Profil. Alt utenfor aktiv økt vises i den valgte enheten og det valgte formatet, og aktiv økt får en km · mi-bryter per kondisjonsøvelse. Lagrede data og opptjent XP endres ikke.

**Architecture:** En ren modul, `src/composables/unitFormat.ts`, eier konstantene, omregningen og tall- og datoformateringen, alltid med enhetene som argument. Formatererne i `useSetMetrics` og regelfilene får enhetene sendt inn, slik regelfilene i dag får målene (`LevelContext.units`). `useUnits()` leser innstillingen (`user_metadata.units`, speilet i `localStorage`), bestemmer og lagrer standardvalget, og gir komponentene ferdig bundne formaterere. Deretter bytter Profil, aktiv økt og hver visning over, med `npm run type-check` som guide til hvert kallsted.

**Tech Stack:** Vue 3 (`<script setup>`), TypeScript, `Intl.NumberFormat`/`Intl.DateTimeFormat`, Supabase Auth (`user_metadata`).

**Spec:** `docs/superpowers/specs/2026-12-20-enheter-og-format-design.md`

## Global Constraints

- Ikke commit, stage, branch eller push. Commit-steg er utelatt.
- `my-vue-style`: ett steg per linje, `if` og løkker alltid med krøllparenteser, navngitte typer, få og korte kommentarer på engelsk.
- Følg stilen i hver fil (composables, History/Stats/SessionDetails/WeekDetails/Profile/Template*/Cardio*/Level*: doble fnutter og semikolon; WorkoutSession/ExerciseDetail: enkle fnutter, ingen semikolon; `types/workout.ts`: som linjene rundt). Ingen omformatering av hele filer, ingen flytting av SFC-blokker.
- Regelfilene (`unitFormat`, `useSetMetrics`, `levelRules`, `levelAchievements`, `goalStreak`, `templateStats`, `longSession`, `useCardioActivities`, `useCardioTimer`) importerer bare relativt ved kjøring og leser aldri Vue-tilstand. `import type` fra `@/types/workout` er greit. `unitFormat.ts` har ingen imports ved kjøring.
- Konstanter: `LBS_TO_KG = 0.45359237`, `MI_TO_M = 1609.344`. UK formaterer med `"en-GB"`, US med `"en-US"`. Uka starter mandag for alle.
- Alle summer og sammenligninger gjøres i kg og meter som i dag. Omregningen skjer én gang, rett før tallet vises. Ingen lagret verdi endres, og ingen SQL.
- Lagring: `user_metadata.units = { weight: "kg" | "lbs", distance: "km" | "mi", dateFormat: "uk" | "us" }`. Speilet i `localStorage` under `lift-units` som `{ userId, units, isSaved }`.
- Nye UI-tekster skrives på norsk (steg 3 oversetter).
- Verifisering: logikksjekken `check-units.mjs` i scratchpad, `npm run type-check`, `npm run build`. Skriving i Supabase bare på testbrukeren; Eivinds konto er bare til å se på. `updated_at = now()` på rader som endres for hånd.
- Ingen deploy. Steg 2 deployes sammen med steg 3, og Eivind deployer.

## Review Focus

1. **Bytte kg → lbs → kg i Profil uten å skrive noe:** kroppsvekten lagres uendret (82,5 forblir 82,5, ikke 82,51), og «Lagre endringer» sier «Ingen endringer å oppdatere». Pinnes i Task 6, steg 3.
2. **Et sett skrevet i lbs, vist med lbs som foretrukket:** Historikk, øktdetaljer og øvelsesdetaljer viser tallet som ble skrevet («135 lbs», aldri «134.9 lbs»), fordi visningene bruker `setWeightText`/`setWeightParts` og aldri regner om sett selv. Pinnes i `setWeightText`-testene i Task 1 og med et sådd sett i Task 6, steg 4.
3. **km → mi → km i arket etter at distansen er skrevet:** 5.02 km blir 5.02 mi og så 5.02 km igjen, uten drift, og tempo og sum følger enheten. Pinnes i `setExerciseDistanceUnit`-testen i Task 4 og i arket i Task 6, steg 5.
4. **Ukemålet for distanse lagret i mi og vist på nytt:** et mål på 10 mi vises som «10» etter omstart (ikke 9.9), og nøyaktig 10 mi når målet. Pinnes i `formatGoalKm`/`stepGoalDistance`/`evaluateWeek`-testene i Task 2.
5. **Første start for en bruker uten lagret innstilling:** appen viser metrisk til valget er tatt, XP scores ikke før enhetene er kjent, og standarden havner i `user_metadata` (testbrukeren har økter, så den får kg/km/UK). Sjekkes i koden i Task 3 og med SQL i Task 6, steg 6.

---

### Task 1: Kjernen — typer, `unitFormat.ts` og formatererne i `useSetMetrics`

**Files:**
- Create: `src/composables/unitFormat.ts`
- Modify: `src/types/workout.ts` (`WeightUnit` 130–131, `WorkoutSet` 133–150)
- Modify: `src/composables/useSetMetrics.ts` (import 1, `SetLike` 13–17, `LBS_TO_KG` 34, `formatDistance` 117–123, `setWeightParts`/`setWeightText` 125–137, `formatPace` 139–145)
- Scratchpad: `check/check-units.mjs`, `check/check-units-entry.ts`

**Interfaces:**
- Produces, i `src/types/workout.ts`:
  ```ts
  /** The unit a cardio distance was typed in. */
  export type DistanceUnit = 'km' | 'mi';
  export type DateFormatId = 'uk' | 'us';
  /** What the user prefers to see, from user_metadata.units. */
  export interface UnitPreferences { weight: WeightUnit; distance: DistanceUnit; dateFormat: DateFormatId }
  // WorkoutSet gets: distanceUnit?: DistanceUnit  — "Missing means km — every round logged before units existed."
  ```
- Produces, i `src/composables/unitFormat.ts`:
  ```ts
  export const LBS_TO_KG = 0.45359237;          // moved here from useSetMetrics
  export const MI_TO_M = 1609.344;
  export const METRIC_UNITS: UnitPreferences;   // { weight: "kg", distance: "km", dateFormat: "uk" }
  export const IMPERIAL_UNITS: UnitPreferences; // { weight: "lbs", distance: "mi", dateFormat: "us" }
  /** null unless all three fields are valid. */
  export const normalizeUnits: (raw: unknown) => UnitPreferences | null;
  /** A user with sessions gets metric (what the app has shown so far); else the phone's region decides. */
  export const decideDefaultUnits: (hasSessions: boolean, language: string) => UnitPreferences;
  export const localeOf: (units: UnitPreferences) => "en-GB" | "en-US";
  export const formatNumber: (value: number, units: UnitPreferences, maximumFractionDigits?: number, minimumFractionDigits?: number) => string; // defaults 0, 0
  export const formatDate: (date: Date | string | number, units: UnitPreferences, options: Intl.DateTimeFormatOptions) => string;
  export const toWeightUnit: (kg: number, unit: WeightUnit) => number;
  export const fromWeightUnit: (value: number, unit: WeightUnit) => number;     // → kg
  export const toDistanceUnit: (metres: number, unit: DistanceUnit) => number;  // → km or mi
  export const fromDistanceUnit: (value: number, unit: DistanceUnit) => number; // → metres, not rounded
  /** One weight (PB, 1RM, body weight): kg with at most 2 decimals, lbs with at most 1. */
  export const formatWeight: (kg: number, units: UnitPreferences) => string;
  /** A sum of load: whole number and unit. */
  export const formatVolume: (kg: number, units: UnitPreferences) => string;
  ```
- Produces, i `src/composables/useSetMetrics.ts` (erstatter dagens signaturer):
  ```ts
  export const distanceUnitOf: (set: SetLike) => DistanceUnit; // "mi" only when set.distanceUnit === "mi"
  export const formatDistance: (metres: number, units: UnitPreferences) => string;
  export const formatPace: (seconds: number, metres: number, units: UnitPreferences) => string | null;
  export const setWeightParts: (set: SetLike, units: UnitPreferences) => { value: string; unit: string };
  export const setWeightText: (set: SetLike, units: UnitPreferences) => string;
  ```
  Regelen for arket, som viser enheten som ble skrevet: send `{ ...units, weight: weightUnitOf(set) }` eller `{ ...units, distance: distanceUnitOf(set) }`.

- [ ] **Step 1: Skriv logikksjekken.** `check/check-units.mjs` er en kopi av `check/check-muscle-groups.mjs` som bunter `check/check-units-entry.ts` (samme `test(name, body)`-hjelper, `node:assert`, skriver `ok` til slutt). `const spaces = (text) => text.replace(/\s/g, " ")`, fordi ICU setter U+202F foran «PM». Påstander:
  ```ts
  // formatDistance
  formatDistance(5200, METRIC_UNITS) === "5.20 km"
  formatDistance(800, METRIC_UNITS) === "800 m"
  formatDistance(12345678, METRIC_UNITS) === "12,345.68 km"
  formatDistance(0, IMPERIAL_UNITS) === "–"
  formatDistance(8047, IMPERIAL_UNITS) === "5.00 mi"
  formatDistance(805, IMPERIAL_UNITS) === "0.50 mi"
  // formatPace
  formatPace(1800, 5000, METRIC_UNITS) === "6:00 /km"
  formatPace(3000, 8047, IMPERIAL_UNITS) === "10:00 /mi"
  formatPace(0, 5000, METRIC_UNITS) === null
  // setWeightText: typed number in the preferred unit, converted otherwise
  setWeightText({ weight: 60, weightUnit: "kg" }, IMPERIAL_UNITS) === "132.3 lbs"
  setWeightText({ weight: 135, weightUnit: "lbs" }, IMPERIAL_UNITS) === "135 lbs"
  setWeightText({ weight: 135, weightUnit: "lbs" }, METRIC_UNITS) === "61.2 kg"
  setWeightText({ weight: 61.25 }, METRIC_UNITS) === "61.25 kg"
  setWeightText({ weight: 22.5, weightUnit: "lbs", withBodyweight: true, bodyweight: 80 }, IMPERIAL_UNITS) === "KV + 22.5 lbs"
  setWeightText({ weight: 0, withBodyweight: true, bodyweight: 80 }, IMPERIAL_UNITS) === "KV"
  // numbers and weights
  formatNumber(12400, METRIC_UNITS) === "12,400"
  formatNumber(82.46, IMPERIAL_UNITS, 1) === "82.5"
  formatWeight(82.5, IMPERIAL_UNITS) === "181.9 lbs"
  formatWeight(61.25, METRIC_UNITS) === "61.25 kg"
  formatVolume(12400, IMPERIAL_UNITS) === "27,337 lbs"
  // dates and clock
  const day = new Date(2026, 11, 20, 14, 5);
  formatDate(day, METRIC_UNITS, { day: "numeric", month: "short" }) === "20 Dec"
  formatDate(day, IMPERIAL_UNITS, { day: "numeric", month: "short" }) === "Dec 20"
  spaces(formatDate(day, METRIC_UNITS, { hour: "2-digit", minute: "2-digit" })) === "14:05"
  spaces(formatDate(day, IMPERIAL_UNITS, { hour: "2-digit", minute: "2-digit" })) === "02:05 PM"
  // default and stored value
  decideDefaultUnits(true, "en-US")  deepEqual METRIC_UNITS
  decideDefaultUnits(false, "en-US") deepEqual IMPERIAL_UNITS
  decideDefaultUnits(false, "nb-NO") deepEqual METRIC_UNITS
  decideDefaultUnits(false, "en")    deepEqual METRIC_UNITS
  normalizeUnits({ weight: "lbs", distance: "km", dateFormat: "us" }) deepEqual { weight: "lbs", distance: "km", dateFormat: "us" }
  normalizeUnits({ weight: "stone", distance: "km", dateFormat: "uk" }) === null
  normalizeUnits(undefined) === null
  ```
- [ ] **Step 2: Kjør den.** `node check-units.mjs` (i `check/`) → feiler i buntingen med «No matching export» for `unitFormat` eller `METRIC_UNITS`.
- [ ] **Step 3: Typene** i `types/workout.ts` som i Interfaces, med `distanceUnit` rett etter `distance` på `WorkoutSet`.
- [ ] **Step 4: `unitFormat.ts`.** Regionen er US når `language` slutter på `-US` eller `_US` (store eller små bokstaver). `formatDate` sender `options` uendret med `localeOf(units)`; den setter aldri `hour12`, så en-US gir 12-timersklokke av seg selv.
- [ ] **Step 5: `useSetMetrics`.** `LBS_TO_KG` importeres fra `./unitFormat`. `SetLike` får `distanceUnit?: unknown`. `formatDistance`: km som i dag (under 1 000 m i hele meter, ellers km med to desimaler), mi alltid med to desimaler, 0 → «–». `formatPace`: sekunder per 1 000 m eller per `MI_TO_M`, `/km` eller `/mi`. `setWeightParts`: skrevet i `units.weight` → tallet som ble skrevet, høyst 2 desimaler; ellers omregnet, høyst 1 desimal; «KV»-reglene som i dag, med `units.weight` som enhet.
- [ ] **Step 6: Kjør sjekken.** `node check-units.mjs` → alle `PASS`, til slutt `ok`.
- [ ] **Step 7: Verifiser.** `npm run type-check` → feil bare der de fire formatererne kalles: `CardioActivity`, `CardioActivitySummary`, `useCardioActivities`, `ExerciseDetail`, `History`, `SessionDetails`, `Stats`, `WeekDetails`, `WorkoutSession`.

### Task 2: Reglene får enhetene

**Files:**
- Modify: `src/composables/unitFormat.ts` (målhjelperne)
- Modify: `src/composables/useTrainingGoals.ts` (`clamp` 138–142, `normalizeGoals` 179)
- Modify: `src/composables/levelAchievements.ts` (`LevelAchievementDefinition` 111–119, `hasPaceUnder` 153–155, volum 521–575, `cardio-km-*` 703–729, `cardio-pace-*` 775–801, `findLevelAchievement` 808–820, `evaluateLevelAchievements` 904, `getLevelAchievementList` 931)
- Modify: `src/composables/levelRules.ts` (`LevelContext` 72–82, `buildAchievementEntries` 707–725, tekstene 918–980)
- Modify: `src/composables/templateStats.ts` (158–171, 257, 267–300), `src/composables/longSession.ts` (72–84), `src/composables/useCardioActivities.ts` (`activityPace` 133–138)

**Interfaces:**
- Consumes: alt fra Task 1.
- Produces, i `unitFormat.ts` (ukemålet for distanse lagres i km, vises og justeres i foretrukket enhet):
  ```ts
  /** Whole metres (3 decimals), at most `max`; 0 for anything invalid or negative. */
  export const clampGoalKm: (value: unknown, max: number) => number;
  /** km to store for a goal typed in `unit`; mi rounds down to whole metres. */
  export const goalKmFromUnit: (value: number, unit: DistanceUnit) => number;
  /** The number only, in the preferred unit, at most 1 decimal: 16.093 km → "10" with mi. */
  export const formatGoalKm: (km: number, units: UnitPreferences) => string;
  /** One step on the goal stepper, in whole km or whole mi; returns km to store. */
  export const stepGoalDistance: (km: number, unit: DistanceUnit, delta: 1 | -1) => number;
  ```
- Produces, i `levelAchievements.ts`:
  ```ts
  export const findLevelAchievement: (id: string, units: UnitPreferences) => { title: string; icon: string; xp: number } | null;
  export const evaluateLevelAchievements: (facts: LevelAchievementFacts[], units: UnitPreferences) => LevelAchievementEarned[];
  export const getLevelAchievementList: (saved: LevelAchievementSaved[], visibility: LevelAchievementVisibility, units: UnitPreferences) => LevelAchievement[];
  ```
- Produces, i `levelRules.ts`: `LevelContext.units: UnitPreferences` (foretrukket enhet når økta scores), `getLevelEntryText(entry, units)`, `getAchievementTitle(entry, units)`.
- Produces: `lastTrainedLabel(date, now, units)`, `templateGoalPlan(estimate, week, goals, units)`, `startedLabel(start, now, units)`, `activityPace(rounds, units)`.

- [ ] **Step 1: Utvid logikksjekken.** `goalsWith(km)` er `{ planId: "custom", sessionsPerWeek: 0, setsPerMuscleGroup: {}, cardio: { minutesPerWeek: 0, kilometresPerWeek: km } }`. `makeFacts(overrides)` bygger én `LevelAchievementFacts` med `sessionId: "a"`, `date: new Date(2026, 11, 20)`, alle tall 0, tomme lister, `setsByGroup: {}`, `repsByRange` med nuller, `bestRoundPaceSecPerKm: null` og `goalWeekMet: false`. `record(kind, amount)` er `{ kind: "record", name: "Benkpress", amount, recordKind: kind, achievementId: null, xp: 0 }`. Påstander:
  ```ts
  // weekly distance goal
  clampGoalKm(16.0934, 500) === 16.093;  clampGoalKm(600, 500) === 500
  clampGoalKm("x", 500) === 0;           clampGoalKm(-2, 500) === 0
  goalKmFromUnit(10, "mi") === 16.093;   goalKmFromUnit(25, "km") === 25
  formatGoalKm(16.093, IMPERIAL_UNITS) === "10"
  formatGoalKm(25, IMPERIAL_UNITS) === "15.5"
  formatGoalKm(25, METRIC_UNITS) === "25"
  stepGoalDistance(25, "mi", 1) === 25.749
  stepGoalDistance(25, "mi", -1) === 24.14
  stepGoalDistance(16.093, "mi", 1) === 17.702
  stepGoalDistance(16.093, "km", 1) === 17
  stepGoalDistance(5, "km", -1) === 4
  stepGoalDistance(0, "mi", -1) === 0
  // exactly 10 mi meets a 10 mi goal
  evaluateWeek({ setsByGroup: {}, cardioSeconds: 3600, cardioMetres: 16093 }, goalsWith(goalKmFromUnit(10, "mi"))).gaps has no targetId "cardioKm"
  // achievements: the threshold follows the preferred unit
  ids(evaluateLevelAchievements([makeFacts({ volumeKg: 113398.1 })], IMPERIAL_UNITS)) includes "volume-100k"
  ids(evaluateLevelAchievements([makeFacts({ volumeKg: 113398.1 })], METRIC_UNITS)) excludes "volume-100k"
  ids(evaluateLevelAchievements([makeFacts({ volumeKg: 100000 })], METRIC_UNITS)) includes "volume-100k"
  ids(evaluateLevelAchievements([makeFacts({ cardioMetres: 8046 })], IMPERIAL_UNITS)) includes "cardio-km-10"
  ids(evaluateLevelAchievements([makeFacts({ bestRoundPaceSecPerKm: (600 / 1609) * 1000 })], IMPERIAL_UNITS)) includes "cardio-pace-6"
  ids(evaluateLevelAchievements([makeFacts({ bestRoundPaceSecPerKm: (601 / 1609) * 1000 })], IMPERIAL_UNITS)) excludes "cardio-pace-6"
  findLevelAchievement("volume-100k", IMPERIAL_UNITS).title === "250 000 lbs totalvolum"
  findLevelAchievement("volume-100k", METRIC_UNITS).title === "100 000 kg totalvolum"
  findLevelAchievement("cardio-pace-4", IMPERIAL_UNITS).title === "Under 6:30 per mi"
  // earned under kg, shown with lbs: still earned, with the lbs title
  const list = getLevelAchievementList([{ id: "volume-100k", xp: 50, earnedAt: new Date(), sessionId: "a" }], { hasGoals: false, hasCardio: false }, IMPERIAL_UNITS)
  list.find((a) => a.id === "volume-100k") → isEarned === true, title === "250 000 lbs totalvolum"
  // XP lines
  getLevelEntryText(record("weight", 61.23), IMPERIAL_UNITS).detail === "135 lbs"
  getLevelEntryText(record("weight", 61.23), METRIC_UNITS).detail === "61.2 kg"
  getLevelEntryText(record("distance", 8047), IMPERIAL_UNITS).detail === "5 mi"
  getLevelEntryText(record("distance", 5200), METRIC_UNITS).detail === "5.2 km"
  getLevelEntryText(record("pace", 360), IMPERIAL_UNITS).detail === "9:39 /mi"
  getLevelEntryText(record("pace", 360), METRIC_UNITS).detail === "6:00 /km"
  getAchievementTitle({ kind: "achievement", name: "100 000 kg totalvolum", amount: 0, recordKind: null, achievementId: "volume-100k", xp: 50 }, IMPERIAL_UNITS) === "250 000 lbs totalvolum"
  // template sheet and labels
  lastTrainedLabel(new Date(2026, 11, 10), new Date(2026, 11, 20, 12), IMPERIAL_UNITS) === "Dec 10"
  lastTrainedLabel(new Date(2026, 11, 10), new Date(2026, 11, 20, 12), METRIC_UNITS) === "10 Dec"
  const estimate = { tally: { setsByGroup: {}, cardioSeconds: 0, cardioMetres: 8047 }, groups: [], hasCardio: true }
  const week = { setsByGroup: {}, cardioSeconds: 0, cardioMetres: 0 }
  templateGoalPlan(estimate, week, goalsWith(20), IMPERIAL_UNITS).summary === "+5 mi"
  templateGoalPlan(estimate, week, goalsWith(20), METRIC_UNITS).summary === "+8 km"
  spaces(startedLabel(new Date(2026, 11, 10, 14, 5), new Date(2026, 11, 20, 12), IMPERIAL_UNITS)) === "Dec 10 kl. 02:05 PM"
  ```
- [ ] **Step 2: Kjør den.** `node check-units.mjs` → bunting feiler på de nye eksportene, eller påstandene feiler (en terskel som ikke følger enheten).
- [ ] **Step 3: Målhjelperne og `normalizeGoals`.** `stepGoalDistance`: vis verdien i `unit` rundet til én desimal; er den hel, gå ±1, ellers opp til neste hele eller ned til forrige hele; aldri under 0; lagre via `goalKmFromUnit`. `normalizeGoals` bruker `clampGoalKm` for `kilometresPerWeek`; `clamp` for sett, minutter og økter er uendret.
- [ ] **Step 4: Prestasjonene.** Definisjonen får `imperial?: { unit: "lbs" | "mi"; title: string; description: string; isMet: (totals: LevelAchievementTotals) => boolean }`. En hjelper velger den imperiale varianten når `unit` er `"lbs"` og `units.weight === "lbs"`, eller `"mi"` og `units.distance === "mi"`. Den brukes av `evaluateLevelAchievements`, `findLevelAchievement` og `getLevelAchievementList`. ID, ikon, nivå og XP er de samme. Tersklene er rundet ned til hele kg og meter:

  | id | imperial `isMet` | tittel / beskrivelse |
  |---|---|---|
  | `volume-100k` | `Math.round(totals.volumeKg) >= 113398` | «250 000 lbs totalvolum» / «Løftet 250 000 lbs totalt.» |
  | `volume-250k` | `>= 226796` | «500 000 lbs …» |
  | `volume-500k` | `>= 453592` | «1 000 000 lbs …» |
  | `volume-1m` | `>= 1133980` | «2 500 000 lbs …» |
  | `volume-2500k` | `>= 2267961` | «5 000 000 lbs …» |
  | `volume-5m` | `>= 4535923` | «10 000 000 lbs …» |
  | `cardio-km-10` | `totals.cardioMetres >= 8046` | «5 mi totalt» / «Totalt 5 mi logget.» |
  | `cardio-km-100` | `>= 80467` | «50 mi totalt» |
  | `cardio-km-500` | `>= 402336` | «250 mi totalt» |
  | `cardio-pace-6` | `hasPaceUnderPerMile(totals, 600)` | «Under 10:00 per mi» / «Holdt under 10:00 per mi på et drag på minst 1 km.» |
  | `cardio-pace-5` | `hasPaceUnderPerMile(totals, 480)` | «Under 8:00 per mi» |
  | `cardio-pace-4` | `hasPaceUnderPerMile(totals, 390)` | «Under 6:30 per mi» |

  `hasPaceUnderPerMile`: `bestRoundPaceSecPerKm !== null && Math.round(bestRoundPaceSecPerKm * MI_TO_M / 1000) <= secPerMile`. Hele sekunder per mi, slik tempoet vises, så en runde på 1 mi skrevet som 10:00 (lagret som 1 609 m) når terskelen. De metriske definisjonene er uendret.
- [ ] **Step 5: `levelRules`.** `buildAchievementEntries` sender `context.units` til `evaluateLevelAchievements` og `findLevelAchievement`. Den lokale `formatNumber` erstattes av den i `unitFormat`. `formatRecordAmount(entry, units)`: vekt `toWeightUnit` med 1 desimal og `units.weight`; distanse `toDistanceUnit` med 1 desimal og `units.distance`; tempo omregnet til sekunder per mi når `units.distance === "mi"`, så `formatDuration` og `/mi`; varighet som i dag.
- [ ] **Step 6: `templateStats`, `longSession`, `useCardioActivities`.** Dato- og ukedagsformatene bygges per kall med `formatDate(…, units, samme options som i dag)`. Summen i `templateGoalPlan` bruker `formatGoalKm(addKm, units)` og `units.distance`. Klokka i `startedLabel` blir `formatDate(start, units, { hour: "2-digit", minute: "2-digit" })`, så US får 12-timersklokke. `activityPace` sender `units` videre til `formatPace`.
- [ ] **Step 7: Kjør sjekken.** `node check-units.mjs` → alle `PASS`, `ok`. Påstandene fra Task 1 består fortsatt.
- [ ] **Step 8: Verifiser.** `npm run type-check` → ingen feil i filene fra denne oppgaven; nye feil bare der de endrede funksjonene kalles (`useLevel`, `useSessionXpSaver`, `useTemplateStats`, `LongSessionSheet`, `SessionXpMoment`, `SessionXpPanel`, `CardioActivity`, `CardioActivitySummary`, `ExerciseDetail`).

### Task 3: `useUnits`, lagringen og Profil

**Files:**
- Create: `src/composables/useUnits.ts`
- Modify: `src/composables/useSessionXpSaver.ts` (`SaverDependencies` 16–20, `isReadyToScore` 27–36, `buildContext` 44–53, der avhengighetene settes opp)
- Modify: `src/composables/useLevel.ts` (81), `src/composables/useTemplateStats.ts` (75–77)
- Modify: `src/views/Profile.vue` (script 22–30 og 64–125, mal 256–260, ny stil for bryterne)

**Interfaces:**
- Consumes: Task 1 og 2.
- Produces, i `src/composables/useUnits.ts`:
  ```ts
  export const useUnits: () => {
    /** The preference; METRIC_UNITS until it's known. */
    units: ComputedRef<UnitPreferences>;
    isUnitsKnown: ComputedRef<boolean>;
    /** After Profile has saved user_metadata.units: state and mirror at once. */
    applyUnits: (next: UnitPreferences) => void;
    // Bound to `units`, so templates and computeds re-run when it changes
    formatNumber: (value: number, maximumFractionDigits?: number, minimumFractionDigits?: number) => string;
    formatDate: (date: Date | string | number, options: Intl.DateTimeFormatOptions) => string;
    formatWeight: (kg: number) => string;
    formatVolume: (kg: number) => string;
    formatDistance: (metres: number) => string;
    formatPace: (seconds: number, metres: number) => string | null;
    formatGoalKm: (km: number) => string;
    setWeightText: (set: WorkoutSet) => string;
    setWeightParts: (set: WorkoutSet) => { value: string; unit: string };
  };
  ```

- [ ] **Step 1: `useUnits.ts`**, singleton som `useTrainingGoals` (modulnivå-ref, watchers satt opp én gang):
  1. Når brukeren byttes (watch på bruker-ID, `immediate`): gyldig `normalizeUnits(user_metadata.units)` → den, og speilet skrives med `isSaved: true`. Ellers speilet hvis `userId` stemmer. Ellers ukjent (`null`). Ingen bruker eller en annen bruker → ukjent.
  2. Standardvalget: når brukeren er kjent, enhetene ukjente, og `localDataReady` og `isSessionHistoryComplete` begge er sanne → `decideDefaultUnits(sessions.length > 0, navigator.language)`, i speilet med `isSaved: false`. Venter på hele historikken fordi en ny telefon har tom cache før første synk.
  3. Et speil med `isSaved: false` sendes med `supabase.auth.updateUser({ data: { units } })` én gang per oppstart. Lykkes det → `isSaved: true` og `currentUser.value = data.user`; feiler det → `console.warn`, nytt forsøk neste oppstart.
- [ ] **Step 2: Scoringen venter på enhetene.** `SaverDependencies` får `units: ReturnType<typeof useUnits>`, `isReadyToScore` krever `units.isUnitsKnown.value`, og `buildContext` setter `units: units.units.value`. `useLevel` sender `units.value` til `getLevelAchievementList`; `useTemplateStats` sender den til `lastTrainedLabel` og `templateGoalPlan`.
- [ ] **Step 3: Profil (skisse B).**
  - Etiketten blir «Kroppsvekt» (uten «(kg)»), med feltet og en kg/lbs-bryter (pille med to valg, valgt i oransje tone som i skissen) på samme rad. Under: radene «Distanse» (km | mi) og «Datoformat», der valgene viser dagens dato i hvert format (`formatDate(new Date(), { ...draftUnits, dateFormat: "uk" }, { day: "numeric", month: "short" })`, og tilsvarende for `"us"`).
  - `draftUnits` starter som `units.value`. Kroppsvekten holdes som `bodyweightKg: number | null`, og feltet er bare visningen: inntasting tolkes (komma og punktum) i `draftUnits.weight` og regnes til kg uten avrunding; bytte av vektenhet skriver feltet på nytt fra `bodyweightKg` med `formatNumber(…, 1)`. Uten inntasting endres `bodyweightKg` aldri, så kg → lbs → kg gir ingen endring.
  - Lagring: kroppsvekt rundet til 0,01 kg; gyldig område sjekkes i kg (30–300), og meldingen viser grensene i valgt enhet: «Kroppsvekt må være mellom 30 og 300 kg» eller «… mellom 67 og 661 lbs» (`Math.ceil` og `Math.floor` av grensene i lbs). `units` sendes i samme `updateUser` som navn, telefon og kroppsvekt, og en endret innstilling teller som en endring. Etter lagring: `applyUnits(draftUnits)`.
- [ ] **Step 4: Kjør sjekken.** `node check-units.mjs` → `ok` (uendret, beskytter Task 1 og 2).
- [ ] **Step 5: Verifiser.** `npm run type-check` → ingen feil i `useUnits`, `useSessionXpSaver`, `useLevel`, `useTemplateStats` eller `Profile`; gjenværende feil bare i filene Task 4 og 5 endrer.

### Task 4: Aktiv økt

**Files:**
- Modify: `src/composables/useCardioTimer.ts` (`createRound` 45–52, `setRoundDistance` 118–123, nye funksjoner)
- Modify: `src/composables/useSupabaseData.ts` (settkopien i `updateWorkoutSessionOffline` 897–908)
- Modify: `src/components/CardioActivity.vue` (props, `kmOf` 135–138, `onDistanceInput` 151–156, `toggleDistance` 162–170, oppsummering og tempo 74–80 og 178–183, mal 270–352)
- Modify: `src/views/WorkoutSession.vue` (historikk i arket 110–116, «Sist»-hint 315–330, flisa 360, målrader 407–412, `openExerciseSheet` 785–797, `formatKgShort` 818, `getLastPerformance` 915–948, `formatNumber`/`formatDate` 889–900, mal 1644, 1811, 2047, 2078, 2110, 2119, 2209)

**Interfaces:**
- Consumes: Task 1–3 (`useUnits`, `distanceUnitOf`, `toDistanceUnit`, `fromDistanceUnit`).
- Produces, i `useCardioTimer.ts`:
  ```ts
  /** The unit the exercise's rounds are typed in: the first round that has one, else `fallback`. */
  export const exerciseDistanceUnit: (exercise: WorkoutExercise, fallback: DistanceUnit) => DistanceUnit;
  /** Sets distance and the unit it was typed in. */
  export const setRoundDistance: (exercise: WorkoutExercise, index: number, metres: number, unit: DistanceUnit) => void;
  /** Every round to `unit`; a typed distance keeps its number, read in the new unit (5.02 km → 5.02 mi). */
  export const setExerciseDistanceUnit: (exercise: WorkoutExercise, unit: DistanceUnit) => void;
  /** Input text: at most 3 decimals, decimal point, "" for none. */
  export const distanceInputText: (metres: number, unit: DistanceUnit) => string;
  ```
- Produces: `CardioActivity` får prop `defaultDistanceUnit: DistanceUnit`.

- [ ] **Step 1: Utvid logikksjekken.** `cardio()` er en `WorkoutExercise` med `trackingType: "cardio"` og `sets: []`. Påstander:
  ```ts
  const exercise = cardio()
  addRound(exercise)
  setRoundDistance(exercise, 0, fromDistanceUnit(5.02, "km"), "km")
  exercise.sets[0].distance === 5020 && exercise.sets[0].distanceUnit === "km"
  setExerciseDistanceUnit(exercise, "mi")
  exercise.sets[0].distance === 8079 && exercise.sets[0].distanceUnit === "mi"
  distanceInputText(8079, "mi") === "5.02"
  setExerciseDistanceUnit(exercise, "km")
  exercise.sets[0].distance === 5020                        // no drift
  addRound(exercise)
  exercise.sets[1].distanceUnit === "km"                    // a new round takes the exercise's unit
  exerciseDistanceUnit({ ...cardio(), sets: [{ id: "a", reps: 0, isCompleted: false }] }, "mi") === "mi"
  distanceInputText(0, "km") === ""
  distanceInputText(5020, "km") === "5.02"
  ```
- [ ] **Step 2: Kjør den.** `node check-units.mjs` → feiler på `setExerciseDistanceUnit`/`distanceInputText` som ikke finnes.
- [ ] **Step 3: `useCardioTimer`.** `createRound` setter `distanceUnit` fra første runde som har en (ellers ingen). `setExerciseDistanceUnit`: for hver runde med distanse, tallet som ble skrevet (`toDistanceUnit` i rundens gamle enhet, rundet til 3 desimaler) lagres på nytt i hele meter i den nye enheten; alle rundene får `distanceUnit = unit`; fullført-status oppdateres som i `setRoundDistance`.
- [ ] **Step 4: Kjør sjekken.** `node check-units.mjs` → `ok`.
- [ ] **Step 5: Kopien i `useSupabaseData`.** `distanceUnit: set.distanceUnit` rett etter `distance` i `updateWorkoutSessionOffline`.
- [ ] **Step 6: `CardioActivity`.** Øvelsens enhet er `exerciseDistanceUnit(exercise, defaultDistanceUnit)`. Når distanse er slått på, står en understreket km · mi-bryter over rundene, med samme utseende som `.ex-unit` i `WorkoutSession` (skisse A); den kaller `setExerciseDistanceUnit` og `commit()`. Feltene viser `distanceInputText`, inntasting tolkes med komma eller punktum og lagres med `setRoundDistance(…, fromDistanceUnit(value, unit), unit)`. Brikken «Km» heter «Distanse», plassholderen er enheten, `aria-label` «Distanse», og bekreftelsen «Fjerne distanse fra alle rundene?». Summen under rundene og tempoet vises i øvelsens enhet: de ubundne `formatDistance` (`useSetMetrics`) og `activityPace` (`useCardioActivities`) med `{ ...units.value, distance: unit }`.
- [ ] **Step 7: `WorkoutSession`.**
  - `openExerciseSheet`: en styrkeøvelse som åpnes første gang (ingen sett med enhet eller kroppsvekt) får enheten fra forrige gang, eller `units.weight` hvis den aldri er logget. Skriv bare når enheten ikke er kg eller kroppsvekt er på, som i dag.
  - `getLastPerformance` for kondisjon gir også `distanceUnit`: enheten på første runde med distanse forrige gang, eller `null` uten distanse. `defaultDistanceUnit` til `CardioActivity` er den, ellers `units.distance`.
  - Enheten som ble skrevet, med de ubundne formatererne og overstyrte enheter: «Sist 8×60kg»-hintet (uendret), kondisjonshintet med `formatDistance(metres, { ...units.value, distance: last.distanceUnit })`, og kroppsvektlinja med `formatWeight(profileBodyweight, { ...units.value, weight: activeUnit })` fra `unitFormat`.
  - Foretrukket enhet: historikken i arket (`setWeightText(set)` fra `useUnits`), PB (2047) og beste løft (1811) med `formatWeight`, flisa «Volum (kg)», toppen (1644), kolonneoverskriften og verdiene i volumkolonnen, og summen i bunnen, med `units.weight` i teksten. `formatKgShort` fjernes.
  - Målradene: km-radene med `formatGoalKm` og ` ${units.distance}`; `goalKmFormat` fjernes. Den lokale `formatNumber`/`formatDate` erstattes av dem fra `useUnits`, med samme `options`.
- [ ] **Step 8: Verifiser.** `npm run type-check` → ingen feil i `useCardioTimer`, `useSupabaseData`, `CardioActivity` eller `WorkoutSession`. `grep -n "no-NO\|formatKgShort\|goalKmFormat" src/views/WorkoutSession.vue src/components/CardioActivity.vue` → ingen treff.

### Task 5: Visningene

**Files:**
- Modify: `src/views/History.vue` (220–231, 262, 279), `src/views/SessionDetails.vue` (31–45, 372, 384, 397), `src/views/ExerciseDetail.vue` (113–128, 239, 279–280, 337, 406, 461, 502, 528, 699–700, 760–837), `src/views/Stats.vue` (46–49, 84, 217–220), `src/views/WeekDetails.vue` (77, 89, 121–122, 158–159, 182, 203, 454–460), `src/views/LevelDetails.vue` (25)
- Modify: `src/components/TemplateCard.vue` (24–54), `src/components/TemplateSheet.vue` (37–75), `src/components/CardioWeeklyChart.vue` (36–38, 120–125), `src/components/CardioActivitySummary.vue` (27–36, 85), `src/components/WeekGoalsSettings.vue` (38, 169–175, 350–370), `src/components/LongSessionSheet.vue` (55), `src/components/LevelAchievementList.vue` (57–70), `src/components/LevelWeeklyChart.vue` (19, 139), `src/components/SessionXpMoment.vue` (69, 112), `src/components/SessionXpPanel.vue` (51, 71, 86, 91)
- Modify: `src/composables/useWeekStats.ts` (43), `src/composables/useSupabaseData.ts` (955)

**Interfaces:**
- Consumes: `useUnits()` fra Task 3 og funksjonene fra Task 1–2.

Reglene for hver fil: sett vises med `setWeightText`/`setWeightParts`, aldri omregnet i visningen. Én vekt (PB, 1RM, tyngste sett) går gjennom `formatWeight`, en sum gjennom `formatVolume` eller `toWeightUnit` + `formatNumber` med `units.weight` i etiketten («Volum (lbs)»). Distanse går gjennom `formatDistance`, ukemål i km gjennom `formatGoalKm` + `units.distance`, tempo gjennom `formatPace`. Datoer går gjennom `formatDate` med samme `options` som i dag, også klokkeslett, slik at US får 12-timersklokke. Grafer får seriene regnet om (`toWeightUnit`, `toDistanceUnit`) og enheten i akse og verktøytips. Lokale `formatNumber`/`formatKg`/`formatDate` fjernes til fordel for dem fra `useUnits`.

- [ ] **Step 1: XP og nivåer.** `SessionXpMoment` og `SessionXpPanel` sender `units.value` til `getLevelEntryText`, `findLevelAchievement` og `getAchievementTitle`; XP-tall i alle nivåkomponentene og `LevelDetails` går gjennom `formatNumber`; datoene i `LevelAchievementList` gjennom `formatDate`.
- [ ] **Step 2: Historikk og øktdetaljer.** Tall, datoer, klokkeslett, månedsoverskrifter, volum og settvekter etter reglene.
- [ ] **Step 3: Øvelsesdetaljer og statistikk.** Rekorder, 1RM, grafer, tempo, distanse og datoer etter reglene. Anstrengelsen (502) blir `formatNumber(effort, 1)`.
- [ ] **Step 4: Ukemål, maler og kondisjon.** `WeekDetails`: «Snitt volum»/«Volum» med enheten, distansemålet som `formatGoalKm(kmDone) / formatGoalKm(kmTarget) units.distance`. `TemplateCard`/`TemplateSheet`: volum, snittdistanse og målrader etter reglene. `CardioWeeklyChart`: distanseserien i foretrukket enhet, brikken heter «Km» eller «Mi». `WeekGoalsSettings`: raden heter «Kilometer» eller «Miles», viser `formatGoalKm` (eller «–» for 0), stepperen bruker `stepGoalDistance(km, units.distance, ±1)` og er sperret oppover når neste steg ville gå over `MAX_CARDIO_KM`. `LongSessionSheet` sender `units.value` til `startedLabel`. `useWeekStats` (43) bygger dag-og-måned med `formatDate`.
- [ ] **Step 5: `weeklyProgress` i `useSupabaseData` (955).** Ingen visning leser `workoutStats`; etiketten blir ISO-datoen (`YYYY-MM-DD`) i stedet for en norsk dato, så datalaget ikke trenger enhetene.
- [ ] **Step 6: Verifiser.** `npm run type-check` → ingen feil. `grep -rn "no-NO" src` → ingen treff. `grep -rnE "\(kg\)|[0-9}] ?kg\b|\bkm\b" src --include=*.vue` → treffene som er igjen er kommentarer, «Sist 8×60kg»-hintet og enhetsvalgene i arket og Profil. `node check-units.mjs` → `ok`.

### Task 6: Dokumentasjon og visuell sjekk

**Files:**
- Modify: `CLAUDE.md` (63–67), `DESIGN.md` (56)
- Scratchpad: `playwright/units.mjs`, `after-units/`

- [ ] **Step 1: Dokumentasjon.** I `CLAUDE.md` blir den tredje underpunktlinja under «Weight units»: «display outside the active-session sheet goes through `setWeightText` / `setWeightParts` and the other formatters in `useSetMetrics`/`unitFormat`, in the user's preferred unit (`useUnits()`, stored in `user_metadata.units` as `{ weight, distance, dateFormat }` and mirrored in localStorage). A set typed in the preferred unit shows the typed number. The sheet itself shows the unit that was typed.» Ny linje etter den: «Cardio rounds store `distance` in metres plus `distanceUnit` (`'km' | 'mi'`, missing means km). Rule files get the units as an argument (`LevelContext.units`), like goals; achievements with a unit have a rounded imperial threshold with the same id and XP.» Linja om kondisjonsmål: «Cardio goals are minutes and km per week, not sets (`useTrainingGoals`); the km goal is shown and stepped in the preferred unit.» I `DESIGN.md` (56): «Tallene formateres med `Intl` og brukerens format (en-GB eller en-US via `useUnits`): komma i tusener og desimalpunktum («12,400 kg», «77.5»).»
- [ ] **Step 2: Bygg.** `npm run build` → bygger uten feil.
- [ ] **Step 3: Profil uten endring.** Playwright som i minnet `visual-check-login` (testbrukeren, egen profilmappe, `serviceWorkers: "block"`, 390×844). I Profil: bytt kg → lbs → kg uten å skrive, trykk «Lagre endringer» → advarselen «Ingen endringer å oppdatere». Kroppsvektfeltet viser samme tall før og etter.
- [ ] **Step 4: Metrisk og imperialt.** Så ett styrkesett på 135 lbs i testbrukerens nyeste fullførte økt med SQL (`weightUnit: "lbs"`, `updated_at = now()`). Bilder i metrisk av forsiden, `/week`, `/history`, øktdetaljene for den økta, øvelsesdetaljene for øvelsen, `/stats` og Profil → tall med komma i tusener og punktum («12,400»), datoer som «20 Dec», settet som «61.2 kg». Velg lbs, mi og US i Profil og lagre; SQL viser `raw_user_meta_data -> 'units'` = `{"weight": "lbs", "distance": "mi", "dateFormat": "us"}` for testbrukeren. Samme bilder igjen → «Dec 20», «lbs» og «mi», settet som «135 lbs», og 12-timersklokke i Historikk og øktdetaljer.
- [ ] **Step 5: Arket.** Start en økt med en kondisjonsøvelse for testbrukeren, slå på distanse, skriv 5.02 og bytt til mi → feltet viser 5.02, summen «5.02 mi» og tempoet `/mi`; bytt tilbake → 5.02 km. Forkast økta.
- [ ] **Step 6: Standardvalget lagres.** Fjern innstillingen for testbrukeren med SQL (`raw_user_meta_data = raw_user_meta_data - 'units'`), tøm `lift-units` i `localStorage`, last appen på nytt og vent til historikken er lastet → SQL viser `{"weight": "kg", "distance": "km", "dateFormat": "uk"}` (testbrukeren har økter).
