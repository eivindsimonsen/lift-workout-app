# Muskelgruppe-ID-er — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Muskelgruppene får faste engelske ID-er i kode og data, og navnet som vises slås opp fra ID-en. Ingenting på skjermen endres.

**Architecture:** En ny typet liste, `src/data/muscleGroups.ts`, erstatter `muscle-groups.json` og eier ID-er, navn og farger. Typer og regler (`goalStreak`, `levelRules`, `useTrainingGoals` …) bytter til ID-er først. Deretter bytter skjermene, med `npm run type-check` som guide til hvert sted. Til slutt gjør `18_` dataene i Supabase om til ID-er.

**Tech Stack:** Vue 3 (`<script setup>`), TypeScript, Supabase (Postgres, `auth.users`-metadata).

**Spec:** `docs/superpowers/specs/2026-12-20-muskelgruppe-id-design.md`

## Global Constraints

- Ikke commit, stage, branch eller push. Commit-steg er utelatt.
- `my-vue-style`: ett steg per linje, `if` og løkker med krøllparenteser, navngitte typer, få og korte kommentarer på engelsk.
- Følg stilen i hver fil (composables og History/Stats/SessionDetails/TemplateSheet/WeekGoalsSettings: doble fnutter og semikolon; WorkoutSession/TemplateForm/Exercise*-filene: enkle fnutter, ingen semikolon). Ingen omformatering av hele filer, ingen flytting av SFC-blokker.
- **Ingen synlig endring:** samme navn, farger, rekkefølge og tall på skjermen som før. UI-tekst er fortsatt norsk.
- Regelfilene (`goalStreak`, `templateStats`, `levelRules`) importerer den nye lista med relativ sti, `../data/muscleGroups`, aldri `@/`. `templateGroups.ts` forblir uten imports.
- Ingen støtte for gamle norske nøkler i koden.
- ID-er: `chest`, `back`, `legs`, `shoulders`, `biceps`, `triceps`, `core`, `cardio`; visningsgruppen `other`; kondisjonsmålene `cardioMinutes` og `cardioKm`.
- Verifisering: `npm run type-check`, og til slutt `npm run build`. Prosjektet har ingen testløper; logikksjekken i Task 2 er et skript i scratchpad, ikke i repoet.

## Review Focus

1. **Ukemålene etter migreringen:** forsiden, `/week`, aktiv økt og malarket viser samme mål, tall og ✓ som før. Sjekkes med før- og etterbilder av testbrukeren (Task 1 og 5).
2. **XP-linjer lagret før `18_`** (i IndexedDB til appen henter radene på nytt): en target-linje med «Bryst» vises som «Bryst», ikke tom eller feil. Pinnes i logikksjekken i Task 2.
3. **Prestasjon som ikke finnes i lista lenger:** XP-linja viser lagret navn. Pinnes i Task 2.
4. **Like mange sett i to grupper** (Statistikk, øktdetaljer, `/week`): rekkefølgen sorteres på det norske navnet som før, ikke på ID-en (`back` før `chest` ville snudd Rygg/Bryst). Sjekkes i koden i Task 3.
5. **Lagrede filtre med norske navn** i localStorage på telefonen: Historikk og Øvelser åpner uten filter og uten feil. Sjekkes i Task 5.

---

### Task 1: Før-bilder og den nye lista

**Files:**
- Create: `src/data/muscleGroups.ts`
- Scratchpad: `playwright/`, `before/`

**Interfaces:**
- Produces, i `src/data/muscleGroups.ts` (ingen imports):
  ```ts
  export type MuscleGroupId = "chest" | "back" | "legs" | "shoulders" | "biceps" | "triceps" | "core" | "cardio";
  export type StrengthMuscleGroupId = Exclude<MuscleGroupId, "cardio">;
  /** A muscle group, or `other` for an exercise the library can't resolve (a heading, never a choice). */
  export type MuscleGroupIdOrOther = MuscleGroupId | "other";
  /** Target or done sets per strength group. */
  export type MuscleGroupSets = Partial<Record<StrengthMuscleGroupId, number>>;
  export type MuscleGroup = { id: MuscleGroupId; label: string; color: string };

  export const MUSCLE_GROUPS: MuscleGroup[];
  export const CARDIO_MUSCLE_GROUP_ID: "cardio";
  export const MUSCLE_GROUP_IDS: MuscleGroupId[];
  export const STRENGTH_MUSCLE_GROUP_IDS: StrengthMuscleGroupId[];
  export const isMuscleGroupId: (value: unknown) => value is MuscleGroupId;
  export const isStrengthMuscleGroupId: (value: unknown) => value is StrengthMuscleGroupId;
  export const getMuscleGroupLabel: (id: MuscleGroupIdOrOther) => string;   // "Annet" for other
  export const getMuscleGroupColor: (id: MuscleGroupId) => string;
  ```

- [ ] **Step 1: Før-bilder.** Sett opp Playwright i scratchpad som i minnet `visual-check-login` (testbrukeren, egen profilmappe, `serviceWorkers: "block"`, 390×844). Har testbrukeren ingen fullført økt denne uka, kopier dens nyeste fullførte økt til i dag med SQL (bare testbrukerens rader, ny `id`, `xp = null`, `updated_at = now()`). Ta bilder av: forsiden (Ukesmål), `/week`, Ukemål-innstillingene, `/exercises`, filterpanelet i `/history`, `/stats` (Muskelgrupper) og detaljsiden til økta. Lagre i `before/`. Dette må skje før koden endres.
- [ ] **Step 2: Lag `src/data/muscleGroups.ts`** med signaturene over. Lista, i denne rekkefølgen (navn og farger fra `muscle-groups.json`):

  | id | label | color |
  |---|---|---|
  | chest | Bryst | `#f97316` |
  | back | Rygg | `#3b82f6` |
  | legs | Ben | `#10b981` |
  | shoulders | Skuldre | `#9370DB` |
  | biceps | Biceps | `#f59e0b` |
  | triceps | Triceps | `#ec4899` |
  | core | Kjerne | `#ef4444` |
  | cardio | Kondisjon | `#06b6d4` |

  `muscle-groups.json` blir stående til Task 3 er ferdig.
- [ ] **Step 3: Verifiser.** `npm run type-check` → ingen feil.

### Task 2: Typer og regler bruker ID-er

**Files:**
- Modify: `src/types/workout.ts` (`ExerciseData.category` 54–55, kommentaren på `WorkoutSessionXpEntry.name`)
- Modify: `src/composables/useExercises.ts` (payload-typer 10–20, mapping 93 og 185)
- Modify: `src/composables/useHybridData.ts` (`ExerciseIndexEntry` 39–50, `getFlattenedExercises` 128–160)
- Modify: `src/composables/useTrainingGoals.ts` (konstanter 46–56, planer 62–129, `normalizeGoals` 160–190, `totalTargetSets`/`getTargetSets` 360–373)
- Modify: `src/composables/goalStreak.ts` (12–13, `WeekTally`/`GoalGap` 27–42, `hasAnyTarget` 81–83, `addSessionToTally` 122–145, `CARDIO_ROW_NAMES`/`evaluateWeek`/`sessionGoalRows` 235–335)
- Modify: `src/composables/templateStats.ts` (`LibraryEntry`/`CARDIO_GROUP` 27–31, `templateEstimate` 196–228, `TemplateGoalRow` 230–240, `templateGoalPlan` 266–275)
- Modify: `src/composables/levelRules.ts` (import 10–21, `getGoalSets` 157–163, `GoalTarget`/`listTargets`/`buildWeekGoalEntries` 418–490, `getLevelEntryText` 927–953)
- Modify: `src/composables/templateGroups.ts`, `src/composables/useWeekStats.ts` (import 3, `MuscleGroupWeekStat` 75–88, `muscleGroups` 263–303), `src/composables/useTemplateStats.ts` (57), `src/composables/templateColors.ts`, `src/composables/historyFilter.ts`, `src/composables/exerciseFilter.ts`
- Scratchpad: `check-muscle-groups.mjs`

**Interfaces:**
- Consumes: alt fra Task 1.
- Produces:
  - `ExerciseData.category`, `ExerciseIndexEntry.category`, `CreateExercisePayload.category`, `UpdateExercisePayload.category?`, `LibraryEntry.category`: `MuscleGroupId`.
  - `TrainingGoals.setsPerMuscleGroup`, `TrainingPlan.setsPerMuscleGroup`, `WeekTally.setsByGroup`: `MuscleGroupSets`.
  - `useTrainingGoals` eksporterer ikke lenger `MUSCLE_GROUP_NAMES`, `CARDIO_GROUP_NAME`, `STRENGTH_MUSCLE_GROUP_NAMES` eller `MUSCLE_GROUP_COLORS`. `getTargetSets(groupId: StrengthMuscleGroupId): number`.
  - I `goalStreak.ts`, i stedet for `CARDIO_ROW_NAMES`:
    ```ts
    export type WeekTargetId = StrengthMuscleGroupId | "cardioMinutes" | "cardioKm";
    export const CARDIO_TARGET_IDS: { minutes: "cardioMinutes"; km: "cardioKm" };
    /** Name of a target; anything unknown (XP lines saved before 18_) is returned as it is. */
    export const getWeekTargetLabel: (targetId: string) => string;
    export const getWeekTargetColor: (targetId: WeekTargetId) => string;
    ```
  - `GoalGap`, `SessionGoalRow` og `TemplateGoalRow` har `targetId: WeekTargetId` i stedet for `name`. `sessionGoalRows(before, today, groups: StrengthMuscleGroupId[], hasCardio, goals)`. `TemplateEstimate.groups: StrengthMuscleGroupId[]`.
  - `MuscleGroupWeekStat` får `id: StrengthMuscleGroupId`; `name` er fortsatt navnet som vises.
  - `templateGroups.ts`: `OTHER_GROUP = "other"`, og `groupTemplateExercises<T extends { exerciseId: number }, G extends string>(exercises: T[], categoryOf: (exerciseId: number) => G | undefined): { group: G | typeof OTHER_GROUP; exercises: T[] }[]`.
  - `loadHistoryGroups<T extends string>(userId: string, known: readonly T[]): T[]` og `loadExerciseCategories` med samme form.

- [ ] **Step 1: Typer og datalag.** `ExerciseData.category: MuscleGroupId` (kommentaren: «Primary muscle group id, e.g. `chest`; `cardio` for cardio»). Kommentaren på `WorkoutSessionXpEntry.name` nevner target-ID-er (`chest`, `cardioMinutes`) i stedet for «Bryst». I `useExercises` gjøres `row.category` og `data.category` om til `MuscleGroupId` uten egen sjekk, med én kommentar om at CHECK-en i `18_` garanterer verdien. `useHybridData` får `MuscleGroupId` der `category` og `muscleGroups` står.
- [ ] **Step 2: `useTrainingGoals`.** Fjern de fire konstantene og importen av JSON-fila. Planene skrives med ID-er (`{ chest: 16, back: 18, legs: 18, shoulders: 14, biceps: 12, triceps: 12, core: 6 }` osv., samme tall). `normalizeGoals` løper over `STRENGTH_MUSCLE_GROUP_IDS`. `totalTargetSets` og andre summer over `setsPerMuscleGroup` regner en manglende gruppe som 0.
- [ ] **Step 3: `goalStreak`.** `addSessionToTally` teller sett bare når `isStrengthMuscleGroupId(category)`. `evaluateWeek` og `sessionGoalRows` løper over `STRENGTH_MUSCLE_GROUP_IDS` (ikke `Object.entries`), og kondisjonsradene bruker `CARDIO_TARGET_IDS`. `getWeekTargetLabel`: `cardioMinutes` → `getMuscleGroupLabel("cardio")`, `cardioKm` → «Distanse», en styrke-ID → gruppens navn, alt annet → verdien selv. `getWeekTargetColor`: styrke → gruppens farge, kondisjonsmålene → kondisjonsfargen.
- [ ] **Step 4: `templateStats`, `levelRules`, `templateGroups`.** `templateEstimate` hopper over kategorier som ikke er styrkegrupper (i stedet for `CARDIO_GROUP`). `TemplateGoalRow.targetId`. I `levelRules` får `GoalTarget` feltet `targetId`, og target-linjene lagrer `targetId` i `name`. `getLevelEntryText`: `target` → `getWeekTargetLabel(entry.name)` (både `title` og chip-teksten), `achievement` → `findLevelAchievement(entry.achievementId ?? "")?.title ?? entry.name`. `templateGroups` blir generisk som over.
- [ ] **Step 5: `useWeekStats`, `useTemplateStats`, `templateColors`, filtrene.** `muscleGroups` i `useWeekStats` nøkles på `StrengthMuscleGroupId`, setter `id`, `name: getMuscleGroupLabel(id)` og `color: getMuscleGroupColor(id)`, og sorterer like antall sett på `name` (det norske navnet) som før. `templateColors` leser fargene fra `MUSCLE_GROUPS` (samme rekkefølge). `loadHistoryGroups`/`loadExerciseCategories` blir generiske.
- [ ] **Step 6: Logikksjekk.** Skriv `check-muscle-groups.mjs` i scratchpad: bunt `goalStreak.ts`, `levelRules.ts` og `templateGroups.ts` med `node_modules/.bin/esbuild` (format esm, platform node) og kjør med Node. Påstander:
  ```js
  const goals = { planId: "custom", sessionsPerWeek: 0, setsPerMuscleGroup: { chest: 12, legs: 10 }, cardio: { minutesPerWeek: 60, kilometresPerWeek: 5 } };
  const week = { setsByGroup: { chest: 12, legs: 4 }, cardioSeconds: 1800, cardioMetres: 5000 };
  // evaluateWeek(week, goals).gaps → targetId "legs" (remaining 6) and "cardioMinutes" (remaining 30); no gap for chest or cardioKm
  // getWeekTargetLabel: "chest" → "Bryst", "cardioMinutes" → "Kondisjon", "cardioKm" → "Distanse", "Bryst" → "Bryst"
  // addSessionToTally with an index entry { category: "cardio", trackingType: "strength" } and one counted set → setsByGroup stays {}
  // getLevelEntryText({ kind: "target", name: "legs", amount: 10, recordKind: null, achievementId: null, xp: 0 }).title → "Ben"
  // getLevelEntryText({ kind: "achievement", name: "Gammel tittel", amount: 0, recordKind: null, achievementId: "finnes-ikke", xp: 0 }).title → "Gammel tittel"
  // getLevelEntryText({ kind: "achievement", name: "", ..., achievementId: "first-workout" }).title → "Første økt"
  // groupTemplateExercises([{ exerciseId: 1 }, { exerciseId: 2 }], (id) => (id === 1 ? "chest" : undefined)) → groups "chest" and "other"
  ```
  Kjør: `node check-muscle-groups.mjs` → `ok`, ingen påstand feiler.
- [ ] **Step 7: Verifiser.** `npm run type-check` → feil bare i filene Task 3 endrer (skjermene og komponentene der), ikke i noen fil fra denne oppgaven.

### Task 3: Skjermene viser navnet fra ID-en

**Files:**
- Modify: `src/components/ExerciseForm.vue` (import 9, kategorivalg 65–90, lagring 130–136, `<select>` 305–313)
- Modify: `src/components/ExerciseEditForm.vue` (import 8–9, konstanter 42–52, `categoryOptions`/`groupedAllGroups` 64–89, `getCategoryColor` 96–97, skjema 113–143, lagring 167–171, mal 218–261 og 286–291)
- Modify: `src/components/ExerciseSearchPanel.vue` (import 8, 35–110, mal 174–206)
- Modify: `src/views/Exercises.vue` (import 18, 56–67, 74, 192–200, mal 331–393)
- Modify: `src/views/ExerciseDetail.vue` (import 26, `groupColor` 136, mal 584–587)
- Modify: `src/views/TemplateForm.vue` (import 10, 121–139)
- Modify: `src/components/TemplateSheet.vue` (import 9, 74, 84–88, mal 183–185 og 205–208)
- Modify: `src/views/History.vue` (import 21, 50–52, 72–73, 78, 112–121, 199–211, mal 342–343 og 439–447)
- Modify: `src/views/SessionDetails.vue` (import 14, 140–166), `src/views/Stats.vue` (import 9, 223–251)
- Modify: `src/components/WeekGoalsSettings.vue` (import 7, 93–107, 132–134, 157–160, mal 272–290, 320, 346)
- Modify: `src/views/WorkoutSession.vue` (import 10 og 45, 379–389, 413–419, 1007–1016, mal 1709, 1899–1900)
- Modify: `src/components/SessionXpPanel.vue` (`createAchievementRow` 85–94)
- Delete: `src/data/muscle-groups.json`

**Interfaces:**
- Consumes: alt fra Task 1 og 2.

- [ ] **Step 1: Øvelsesbiblioteket.** Skjemaene lagrer ID-en og viser navnet: `ExerciseForm` får `category: MuscleGroupId | ''` i skjemaet, valgene er `[CARDIO_MUSCLE_GROUP_ID]` eller `STRENGTH_MUSCLE_GROUP_IDS`, `<option :value="id">{{ getMuscleGroupLabel(id) }}</option>`, og lagringen sender bare en ikke-tom ID. Samme i `ExerciseEditForm` (`selectedCategory`). Listene i `ExerciseEditForm`, `ExerciseSearchPanel` og `Exercises.vue` grupperes i `MUSCLE_GROUP_IDS`-rekkefølge med `getMuscleGroupLabel`/`getMuscleGroupColor`; «Annet»-bøtta og løkka for «kategorier utenfor rekkefølgen» fjernes, fordi `category` alltid er en ID. Filterbrikkene har ID som verdi og navn som tekst. `ExerciseDetail` og `TemplateForm` viser `getMuscleGroupLabel` og farge fra ID-en; `TemplateForm` beholder `#64748b` for en øvelse som ikke finnes.
- [ ] **Step 2: Mal og historikk.** `TemplateSheet`: målrader viser `getWeekTargetLabel(row.targetId)` med farge `getWeekTargetColor(row.targetId)` og nøkkel `row.kind + row.targetId`; gruppeoverskriftene viser `getMuscleGroupLabel(group.group)`, og fargen er `OTHER_COLOR` (`#475569`) for `OTHER_GROUP`, ellers gruppens farge. `History`: `selectedGroups: MuscleGroupId[]`, filterlista bygges fra `MUSCLE_GROUPS`, pillene viser navnet, og `loadHistoryGroups(id, MUSCLE_GROUP_IDS)`.
- [ ] **Step 3: Statistikk, øktdetaljer, ukemål.** `SessionDetails` og `Stats` nøkler radene på ID, setter `name: getMuscleGroupLabel(id)` og `color: getMuscleGroupColor(id)`, og sorterer like antall på `name` som før. `WeekGoalsSettings` løper over `STRENGTH_MUSCLE_GROUP_IDS` (også i `hasTargetChanges`), viser navnet i raden og i `aria-label`, og bruker `getMuscleGroupColor("cardio")` på kondisjonsradene.
- [ ] **Step 4: Aktiv økt og XP.** `WorkoutSession`: `sessionGroups` er `StrengthMuscleGroupId[]` (med `isStrengthMuscleGroupId`), `goalRowColor` blir `getWeekTargetColor(row.targetId)`, `metGroupNames` og målradene viser `getWeekTargetLabel(row.targetId)`. `getExerciseMuscleGroups` og den lokale `getMuscleGroupColor` (1007–1016) erstattes av `getExerciseColor(exerciseId: number): string` (kategoriens farge, `#6b7280` når øvelsen ikke finnes), brukt på linje 1709. `SessionXpPanel`: `title: achievement?.title ?? entry.name`.
- [ ] **Step 5: Slett JSON-fila** `src/data/muscle-groups.json`.
- [ ] **Step 6: Verifiser.** `npm run type-check` → ingen feil. `grep -rn "muscle-groups\|MUSCLE_GROUP_COLORS\|_GROUP_NAME\|CARDIO_ROW_NAMES" src` → ingen treff. `grep -rnE "['\"](Bryst|Rygg|Ben|Skuldre|Kjerne|Kondisjon|Annet|Distanse)['\"]" src` → bare navnene i `muscleGroups.ts`, «Distanse» i `getWeekTargetLabel`, og UI-tekst som ikke er en nøkkel (flisa «Kondisjon» i aktiv økt, «Kondisjon» i `getLevelEntryText`, planen «Kondisjon» i `TRAINING_PLANS`, knappen i `ExerciseForm`).

### Task 4: SQL-fila og dokumentasjonen

**Files:**
- Create: `supabase-setup/18_muscle_group_ids.sql`
- Modify: `CLAUDE.md` (linje 55, og «the next number» under Database changes), `DESIGN.md` (linje 49)

- [ ] **Step 1: Skriv `18_muscle_group_ids.sql`** med dette innholdet:
  ```sql
  -- 18_muscle_group_ids.sql
  -- Purpose: muscle groups get fixed English ids instead of their Norwegian names.
  --   exercises.category, the goal keys in user_metadata and the target lines in
  --   workout_sessions.xp change from 'Bryst' to 'chest' and so on, and a CHECK keeps
  --   exercises.category to the eight ids. The names the app shows come from
  --   src/data/muscleGroups.ts.
  --
  -- Safe to re-run: only Norwegian values are replaced.

  -- Norwegian name → id; anything else is returned as it is
  CREATE FUNCTION pg_temp.muscle_group_id(name TEXT) RETURNS TEXT
  LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE name
      WHEN 'Bryst' THEN 'chest'
      WHEN 'Rygg' THEN 'back'
      WHEN 'Ben' THEN 'legs'
      WHEN 'Skuldre' THEN 'shoulders'
      WHEN 'Biceps' THEN 'biceps'
      WHEN 'Triceps' THEN 'triceps'
      WHEN 'Kjerne' THEN 'core'
      WHEN 'Kondisjon' THEN 'cardio'
      ELSE name
    END
  $$;

  -- A weekly target: a strength group, or one of the two cardio targets
  CREATE FUNCTION pg_temp.week_target_id(name TEXT) RETURNS TEXT
  LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE name
      WHEN 'Kondisjon' THEN 'cardioMinutes'
      WHEN 'Distanse' THEN 'cardioKm'
      ELSE pg_temp.muscle_group_id(name)
    END
  $$;

  -- The keys of one setsPerMuscleGroup object
  CREATE FUNCTION pg_temp.rename_group_keys(sets JSONB) RETURNS JSONB
  LANGUAGE sql IMMUTABLE AS $$
    SELECT COALESCE(jsonb_object_agg(pg_temp.muscle_group_id(key), value), '{}'::jsonb)
    FROM jsonb_each(COALESCE(sets, '{}'::jsonb))
  $$;

  -- 1. Exercises
  UPDATE exercises
  SET category = pg_temp.muscle_group_id(category),
      updated_at = now()
  WHERE category IN ('Bryst', 'Rygg', 'Ben', 'Skuldre', 'Biceps', 'Triceps', 'Kjerne', 'Kondisjon');

  DO $$
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'exercises_category_check'
    ) THEN
      ALTER TABLE exercises
        ADD CONSTRAINT exercises_category_check
        CHECK (category IN ('chest', 'back', 'legs', 'shoulders', 'biceps', 'triceps', 'core', 'cardio'));
    END IF;
  END$$;

  -- 2. Goals and goal history in user_metadata
  UPDATE auth.users
  SET raw_user_meta_data = jsonb_set(
    raw_user_meta_data,
    '{trainingGoals,setsPerMuscleGroup}',
    pg_temp.rename_group_keys(raw_user_meta_data #> '{trainingGoals,setsPerMuscleGroup}')
  )
  WHERE raw_user_meta_data #> '{trainingGoals,setsPerMuscleGroup}' IS NOT NULL;

  -- An empty history is left alone: jsonb_agg over nothing is NULL
  UPDATE auth.users
  SET raw_user_meta_data = jsonb_set(
    raw_user_meta_data,
    '{trainingGoalsHistory}',
    (
      SELECT jsonb_agg(
        CASE
          WHEN entry #> '{goals,setsPerMuscleGroup}' IS NULL THEN entry
          ELSE jsonb_set(entry, '{goals,setsPerMuscleGroup}', pg_temp.rename_group_keys(entry #> '{goals,setsPerMuscleGroup}'))
        END
        ORDER BY position
      )
      FROM jsonb_array_elements(raw_user_meta_data -> 'trainingGoalsHistory') WITH ORDINALITY AS history(entry, position)
    )
  )
  WHERE jsonb_typeof(raw_user_meta_data -> 'trainingGoalsHistory') = 'array'
    AND jsonb_array_length(raw_user_meta_data -> 'trainingGoalsHistory') > 0;

  -- 3. Target lines in saved XP; updated_at so the app fetches the rows again
  UPDATE workout_sessions
  SET xp = jsonb_set(
        xp,
        '{entries}',
        (
          SELECT jsonb_agg(
            CASE
              WHEN line ->> 'kind' = 'target' THEN jsonb_set(line, '{name}', to_jsonb(pg_temp.week_target_id(line ->> 'name')))
              ELSE line
            END
            ORDER BY position
          )
          FROM jsonb_array_elements(xp -> 'entries') WITH ORDINALITY AS lines(line, position)
        )
      ),
      updated_at = now()
  WHERE EXISTS (
    SELECT 1
    FROM jsonb_array_elements(xp -> 'entries') AS line
    WHERE line ->> 'kind' = 'target'
      AND line ->> 'name' IN ('Bryst', 'Rygg', 'Ben', 'Skuldre', 'Biceps', 'Triceps', 'Kjerne', 'Kondisjon', 'Distanse')
  );
  ```
- [ ] **Step 2: Dokumentasjon.** `CLAUDE.md` linje 55 blir: «Muscle groups are defined in `src/data/muscleGroups.ts`: a fixed English id (`chest`, `back`, `legs`, `shoulders`, `biceps`, `triceps`, `core`, `cardio`), the name shown and the colour. The id is what's stored and compared (`exercises.category`, goal keys, XP target lines); never use the name as a key. Cardio exercises use `cardio`. A CHECK from `18_` keeps `exercises.category` to these ids, so a new group needs SQL too.» Under Database changes blir neste nummer `19_…`, og en setning sier at `18_` gjorde de norske gruppenavnene om til ID-er. `DESIGN.md` linje 49 lenker til `src/data/muscleGroups.ts`.
- [ ] **Step 3: Verifiser.** `npm run build` → bygger uten feil.

### Task 5: Kjør SQL-en og sammenlign

- [ ] **Step 1: Kjør `18_`** med `mcp__claude_ai_Supabase__execute_sql` (prosjekt `bbjyomgbuxellwpyghfl`), hele fila i ett kall. Avviser connectoren kallet, si nøyaktig hva som ble stoppet, og be Eivind kjøre fila i SQL-editoren.
- [ ] **Step 2: Sjekk dataene.**
  - `SELECT category, count(*) FROM exercises GROUP BY 1` → bare ID-er.
  - `SELECT id, raw_user_meta_data #> '{trainingGoals,setsPerMuscleGroup}', raw_user_meta_data -> 'trainingGoalsHistory' FROM auth.users WHERE raw_user_meta_data ? 'trainingGoals'` → bare ID-er som nøkler, samme tall som før.
  - Target-linjene i `workout_sessions.xp` → bare ID-er i `name` (Eivinds to linjer var «Ben» og «Bryst»), og antall linjer per økt er uendret.
- [ ] **Step 3: Etter-bilder.** Slett testbrukerens Playwright-profil (så appen henter fra Supabase, ikke IndexedDB), logg inn på nytt og ta de samme bildene som i Task 1. Sammenlign med `before/`: navn, farger, rekkefølge og tall skal være like.
- [ ] **Step 4: Gamle filtre.** Sett `lift-history-groups:<testbrukerens id>` til `["Bryst"]` og `lift-exercise-categories:<testbrukerens id>` til `["Bryst"]` i localStorage med `page.evaluate`, og last siden på nytt. `/history` og `/exercises` åpner uten filter, viser alt, og konsollen har ingen feil.
- [ ] **Step 5: Overlevering.** Eivind logger ut og inn, tester lokalt og deployer. Til deploy viser den publiserte appen rå ID-er.
