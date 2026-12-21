# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

LIFT is a training log built as a mobile-first PWA: Vue 3 (Composition API, `<script setup>`), TypeScript, Vite, Tailwind, with Supabase (Auth + Postgres + RLS) as the backend. It must work as an installed PWA in all major mobile and desktop browsers, so treat phone-sized, touch-driven use as the primary target. All UI text is American English (there is no translation library; the app is English only), and code comments are in English too.

The app has two real users with different training: one does strength training and the other mostly does cardio. Strength and cardio are both first-class, so never assume that a set means reps × weight.

## Commands

```bash
npm install          # also needed after pulling — prettier was added to devDependencies recently
npm run dev          # http://localhost:5173, bound to 0.0.0.0 (reachable from a phone on LAN / localtunnel)
npm run type-check   # vue-tsc --noEmit — currently passes clean; the main correctness gate
npm run build        # production build to dist/ (Netlify runs this; SPA fallback in netlify.toml)
npm run preview      # serve the built dist/
```

There is no test runner and no linter. Verify changes with `npm run type-check` and by running the app.

Prettier is configured in `.prettierrc.json` (no semicolons, single quotes, width 100, tailwind class sorting). So far only `src/App.vue` has been formatted with it, and the rest of the codebase mixes quote styles. Don't reformat whole files as a side effect of a change; ask first.

`.env.local` must define `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. If either is missing, `useSupabase` falls back to a mock client where every auth and DB call returns an error, so the app loads but you can't log in.

The service worker is enabled in dev (`devOptions.enabled` in `vite.config.ts`, output in `dev-dist/`). If changes don't show up in the browser, a cached SW is a likely cause. The app version is set in three places that must change together: `package.json`, and both `version` fields in `vite.config.ts`.

## Architecture

### Data layer (`src/composables/`)

Three layers. Views and components should use the top layer.

1. **`useSupabase`**: a module-level singleton Supabase client. All fetches have a 10s timeout. The session is stored in `localStorage` or `sessionStorage` depending on the `rememberMe` choice from Login (storage key `lift-auth`). That choice is read on every write (`rememberMeStorage`), so the client is created once and never replaced: other modules keep the client they got at setup, and a second client once left sign-out unable to remove the session. Sign-out uses `scope: "local"`, so it ends only the current device's session. `main.ts` calls `initSupabase()` before anything else.
2. **`useSupabaseData`**: a module-level singleton that owns `templates`, `sessions` and the current user, together with offline caching and sync. **`useExercises`**: separate module-level state for the exercise library, loaded straight from Supabase and *not* cached offline. It loads once per signed-in user as soon as the user is known (`ensureExercisesLoaded`, wired in `useHybridData`), in parallel with the cache read and sync, and a failed load is retried on `online` and when the app comes back into view.
3. **`useHybridData`**: the facade that views call. It isn't a singleton itself, but it wraps the singletons, so it's cheap to call in any component. It adds exercise lookups (`getExerciseById`, `exerciseIndex`, `getFlattenedExercises`).

Boot order: `main.ts` → `initSupabase` → `useHybridData().initializeAuth()` (fire-and-forget: session check and IndexedDB open together, then the user is published and cached data is read; exercises start as soon as the user is known) → `router.isReady()` → `whenAuthResolved()` → mount. There is no app-level loader: pages render at once and show placeholders (`.skeleton` in `style.css`) until their data is there — `localDataReady` (templates/sessions read from cache) and a non-empty `exerciseIndex` are the two startup signals. The router guard in `src/router/index.ts` checks the Supabase session on every route unless `meta.requiresAuth === false`.

### Offline-first sync (`useSupabaseData` + `useIndexedDB`)

- IndexedDB database `LIFTDB` has two stores: `userData` (a per-user snapshot of templates, sessions and user) and `pendingChanges` (a queue of template and session saves not yet in Supabase).
- `loadData` reads the cache first, then sends any queued saves. It only pulls from the network when forced, or when 30 minutes have passed since the last sync, and **never while pending changes exist**. Sessions are fetched 300 per page, with the remaining pages backfilled in the background.
- Template and session saves (`updateTemplateOffline`, `updateWorkoutSessionOffline`, and completing a session) are optimistic: update the reactive state, write the IndexedDB snapshot, then queue the whole row in `pendingChanges`, replacing any older entry for that row. The queue is sent right away when online, and again at start, when the app comes back into view and when the connection returns. An entry leaves the queue only when Supabase accepts it; it is never dropped. The replay (`writeTemplateRow`/`writeSessionRow`) writes only to Supabase, never to the local state. Starting, resuming, deleting and abandoning a session, and creating or deleting a template, still call Supabase directly and need a connection.
- Every mutation must also update the IndexedDB snapshot. Skipping it makes completed sessions show up as active again after the app reopens (see `fixed-bugs/CACHING_FIX_README.md`). The existing CRUD functions already do this, so follow their pattern.

### Data model

- `workout_templates` and `workout_sessions` have snake_case columns, with `exercises` stored as camelCase JSONB. The column-to-TypeScript mapping lives in `useSupabaseData` (`formatSessions` and the CRUD functions). Types are in `src/types/workout.ts`.
- A template has an optional `color` (column since `14_`): one of the muscle-group colours, picked by the user; `NULL` means none and shows grey (`templateColors.ts`). It colours the dot on the template tile on the home page (the tile itself is plain glass), the dot and the “Start session” button in its sheet (orange fallback), the ring and number of the start countdown (`StartCountdown.vue`, orange fallback), the active-session panel on the home page (ring and live dot only; orange/cyan when the template has no colour), the dot before each session in History and in WeekDetails' session list (grey fallback) and the days in the Stats calendar (orange fallback, split when a day has sessions from several templates), nothing else.
- A template is a name plus exercises. There is no workout type (Push/Pull/…) any more: what a template or session trains follows from its exercises' muscle groups. The old `workout_type` columns are still in the database (nullable since `13_`) but the app neither reads nor writes them.
- `exercises` and `exercise_variants` hold each user's own exercise library. Like sessions and templates, it is private: RLS (`15_`) lets a user see, create, change and delete only their own rows, and add a variant only under their own exercise. A new user starts with an empty library.
- Profile data and training goals live in Supabase Auth `user_metadata`; there are no profile tables. Goals are also mirrored in `localStorage` (`useTrainingGoals`).
- Muscle groups are defined in `src/data/muscleGroups.ts`: a fixed English id (`chest`, `back`, `legs`, `shoulders`, `biceps`, `triceps`, `core`, `cardio`), the name shown and the colour. The id is what's stored and compared (`exercises.category`, goal keys, XP target lines); never use the name as a key. Cardio exercises use `cardio`. A CHECK from `18_` keeps `exercises.category` to these ids, so a new group needs SQL too.

**Exercise ids:** an `exerciseId` stored in a session or template is an integer that refers to either an exercise (if it has no variants) or a variant. The two tables use separate `SERIAL` sequences, so the same number can be both an exercise id and a variant id. For bulk lookups (week or stats aggregation), use the `exerciseIndex` Map. `getExerciseById` scans the whole list on every call. Ids that can't be resolved are reported (see `unresolvedSets` in `useWeekStats`) and never matched by name.

### Strength vs cardio

- `trackingType: 'strength' | 'cardio'` is set on the library exercise. Variants inherit it from their parent. When a session starts, the value is copied onto each `WorkoutExercise`, so logged history stays correct if the library changes later. A missing value means `strength`, because sessions from before cardio support have none.
- **`useSetMetrics.ts` is the single source of truth** for when a set counts as logged or counted, and for its volume, reps, duration, distance and the display formatting. Use those helpers instead of computing `weight * reps` inline.
- **Weight units:** a strength set stores `weight` as typed, in `weightUnit` (`'kg' | 'lbs'`; missing means kg, which is every set from before units existed). `withBodyweight` makes `weight` the extra load on top of a `bodyweight` kg snapshot (from `user_metadata.bodyweight`). Never read `set.weight` as kg directly:
  - volume and `totalVolume` go through `setLoadKg` (lbs converted, body weight added);
  - heaviest set, PR, 1RM and next-time hints go through `setProgressKg` (lbs converted, extra load only, so old dips logged as "10 kg" stay comparable);
  - display outside the active-session sheet goes through `setWeightText` / `setWeightParts` and the other formatters in `useSetMetrics`/`unitFormat`, in the user's preferred unit (`useUnits()`, stored in `user_metadata.units` as `{ weight, distance, dateFormat }` and mirrored in localStorage). A set typed in the preferred unit shows the typed number. The sheet itself shows the unit that was typed.
- Cardio rounds store `distance` in metres plus `distanceUnit` (`'km' | 'mi'`, missing means km). Rule files get the units as an argument (`LevelContext.units`), like goals; achievements with a weight have a rounded lbs threshold with the same id and XP.
- **Cardio is time-based.** LIFT is a lifting app: cardio is logged and counts fully toward the week (sessions, streak, minutes goal, XP per minute), but the app doesn't know the sport. So across cardio exercises only time adds up; distance is shown only where the numbers belong to one exercise (the active session, session details, the exercise page, a row per activity in Stats). There is no pace, no effort rating, no cardio records and no cardio achievements. Don't add them back, or a distance goal, without Eivind asking.
- Cardio goals are minutes per week, not sets (`useTrainingGoals`). Old XP lines from before this (cardio achievements, `distance`/`duration`/`pace` records, the `cardioKm` target) are still shown as saved.

### Weekly view and goals

`useWeekStats` (ISO weeks starting Monday, labels `Mon`…`Sun`) and `useTrainingGoals` (plans with weekly set targets per muscle group, plus cardio targets) power `TemplateSessions.vue` (home) and `WeekDetails.vue` (titled “Weekly goals” in the UI). The week is the unit of progress. Rest days are planned, so don't add daily streaks or "days in a row" mechanics. The weekly session streak (`useGoalStreak`: consecutive weeks with at least `sessionsPerWeek` completed sessions that have a counted set, judged against the goals that applied that week via the goal history in `user_metadata`) is the exception. Sets and minutes drive XP, not the streak; `sessionsPerWeek` 0 means no streak.

- **Goals lock after the week's first session** (`planGoalSave` in `goalStreak.ts`). Until then a save applies at once; after it, the new goals get a history entry from next Monday, so a met week can never become unmet. First goals ever, and a session count turned on from 0, apply at once. `useTrainingGoals().goals` is this week's goals (what every view judges by); `savedGoals` is what the settings edit. The week key behind them follows the clock (refreshed when the app comes back into view and at Monday midnight), and the XP rules derive the week's goals from `savedGoals` and the history themselves.
- **Home page:** the “Weekly goals” panel holds the streak, the chain of recent weeks and the day track (the only place the day track appears). An (i) after the streak opens `StreakInfoSheet` with the rules and the record. Without goals, or without a session count, the panel ends with “Set up” instead. Both lead to `WeekGoalsSettings`. The panel is a `<section>` with the link to `/week` as a layer over it, so these buttons are never inside the link.
- **`WeekDetails.vue`:** any of the last six weeks, without streak or day track. Key figures compare with the week before; pace compares inverted, since lower is faster. Then come the goal panels and the session list. The gear opens `WeekGoalsSettings`.

### Levels and XP

- **Rules are pure:** `levelRules.ts` (XP amounts in `LEVEL_XP_RULES`, the level curve, `buildSessionXp` and the ledger) and `levelAchievements.ts` (the achievement list and `LEVEL_ACHIEVEMENT_XP`). They import only each other, `goalStreak`, `useSetMetrics`, `unitFormat` and `src/data/muscleGroups.ts` at runtime.
- **Stored XP is never recomputed.** Each completed session gets its lines in the `xp` JSONB column (`17_`), saved with the completion itself. Changing a rule only affects sessions completed after the change. Resuming a session sets `xp` to null, so it is scored again when it is completed. Every other save sends the local `xp` only when there is one, so a copy without XP (an older app version, or a save queued before scoring) never clears it.
- **`levelStart`** (the Monday of the week levels were first opened) lives in `user_metadata`, written once by `useLevelStart`. The start in Supabase always wins. The app checks it with `getUser()` when it opens, when it comes back into view and when the connection returns (the signed-in user's metadata can be an hour old, so it isn't used). The localStorage copy only ever holds a start Supabase confirmed, or one the phone created after Supabase said there was none; it is shown until the check is back and fills in a save that failed. Scoring of older sessions (`useSessionXpSaver`) waits for a successful check since the app started; a session completed offline is scored with the last confirmed start. The service worker doesn't cache `/auth/`, so an offline check fails instead of returning an old user. **To move the start in the database:** set `levelStart` to the new Monday (never delete the key, or a phone uploads its copy again), and set `xp` to null, with `updated_at = now()`, on sessions from the new start week on, so they are scored again. **Everyone starts over there:** XP saved on a session from before the start is ignored, and achievements only count sessions from the start week on (sessions, sets, kg, hours, weeks met, the streak). A record still has to beat every earlier session, the old ones included. The old `levelOpening` key (achievements carried over from before the start) is no longer read.
- `useSessionXpSaver` (called in `App.vue`) scores completed sessions from the start week on that have no `xp`, for example ones completed while the library or the full history was still loading. `useLevel` is the read side: the total, level, achievements and XP per week. `SessionXpMoment` (in `App.vue`, like `StartCountdown`) shows the XP after “Finish session”.
- Scoring needs the whole session history. When the first sync stops before the last page, `lift-session-history-incomplete:<userId>` in localStorage marks it, and the next start does a full sync.

### Active workout (`src/views/WorkoutSession.vue`)

- When a session is completed, `cleanupSessionData` removes sets that don't pass `isSetCounted`, and exercises left with no sets, before saving (see `fixed-bugs/WORKOUT_CLEANUP_README.md`).
- Number inputs avoid `v-model.number`. Values are parsed by hand, and a comma is read as a decimal point, since many phone keyboards type one.
- The scroll position is saved under `workout-scroll-<id>` (session/local storage) and restored by `scrollBehavior` and `afterEach` in the router. Changes to one side need to match the other.

### PWA and styling

- `vite-plugin-pwa` uses `registerType: 'prompt'`. `src/sw.ts` dispatches `sw-update-available`, which `UpdateNotification.vue` uses to ask the user to reload. Supabase requests are cached NetworkFirst for 7 days.
- Tailwind adds custom `primary` (orange) and `dark` (slate) palettes. Shared component classes (`btn-primary`, `btn-secondary`, `btn-danger`, `card`, `input-field`) and the safe-area and PWA navigation rules are in `src/style.css`.
- **Read [DESIGN.md](DESIGN.md) before any UI work.** It defines the visual style that new and redesigned views follow (panels, colors, type scale, patterns), with `WeekDetails.vue` and `SessionDetails.vue` as the reference pages. The older `.card`-based views are listed there as known deviations, so don't copy their style.
- **[WISHLIST.md](WISHLIST.md)** lists features Eivind wants some day, with notes from the code, and the ideas he turned down. Don't suggest the turned-down ones again unless he raises them.

## Database changes (`supabase-setup/`)

There is no migration tooling. The SQL files are numbered and run by hand in the Supabase SQL editor; a new change gets the next number (`19_…`). Since `16_`, deleting a user in Supabase Auth also deletes all their rows in the four tables (`ON DELETE CASCADE`). `17_` adds the `xp` column on `workout_sessions`; the app with levels can't save sessions until it has run. `18_` turned the Norwegian muscle group names into ids (`exercises.category`, the goal keys in `user_metadata` and the target lines in `xp`). Some existing files are destructive: `04_` truncates all workouts and `11_` wipes the exercise library. `09_` and `10_` open the exercise library to every user, so running either again undoes `15_`. Never run or suggest running them without explicit confirmation.

The Node scripts there (`node supabase-setup/<name>.mjs`) read `.env.local` and prompt for a login. `migrate-exercise-ids.mjs` is a dry run unless you pass `--apply`.

`supabase-setup/README.md` only covers `02_`/`03_`, and `JSON_DATA_STRUCTURE.md` describes a `src/data/exercises.json` that no longer exists (exercises now live in Supabase). Trust the SQL files and `src/types/workout.ts` over those docs.
