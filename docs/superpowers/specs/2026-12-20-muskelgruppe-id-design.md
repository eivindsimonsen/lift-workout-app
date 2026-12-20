# Muskelgruppe-ID-er — design

## Hvorfor

Appen skal oversettes til engelsk (bare engelsk) før App Store. I dag er de norske visningsnavnene («Bryst», «Kondisjon», «Annet») også ID-en til muskelgruppene, både i koden og i lagrede data. Oversetter vi navnene, endrer vi ID-ene. Dette steget skiller de to: muskelgruppene får faste engelske ID-er, og navnet som vises slås opp fra ID-en. Det er steg 1 av oversettelsen. Selve tekstene oversettes i et senere steg.

## Hva

- **De åtte gruppene beholdes**, én til én. Eivind bruker øvelser (Calfs, Hamstring, Quads …) som undergrupper, så lista trenger ikke deles opp.

  | Navn i dag | ID |
  |---|---|
  | Bryst | `chest` |
  | Rygg | `back` |
  | Ben | `legs` |
  | Skuldre | `shoulders` |
  | Biceps | `biceps` |
  | Triceps | `triceps` |
  | Kjerne | `core` |
  | Kondisjon | `cardio` |
  | Annet (bare visning) | `other` |

- **En typet liste i TypeScript**, `src/data/muscleGroups.ts`, erstatter `src/data/muscle-groups.json`. Den har typene `MuscleGroupId` og `StrengthMuscleGroupId` (alle utenom `cardio`), lista med ID, navn og farge i dagens rekkefølge, og oppslag for navn og farge. Fila importerer ingenting, så regelfilene (`goalStreak`, `templateStats`, `levelRules`) kan bruke den. Deres egne kopier av «Kondisjon» forsvinner, og det samme gjør oppslagene som sammenligner navn i hver view.
- **`other`** er en visningsgruppe, ikke en muskelgruppe. Øvelser i en mal som ikke kan slås opp, havner der med navnet «Annet», som i dag. Den kan ikke velges i skjemaene og teller ikke mot noe mål.
- **Øvelser:** `ExerciseData.category` får typen `MuscleGroupId`. Skjemaene for øvelser lagrer ID-en og viser navnet.
- **Mål og treningsplaner:** `setsPerMuscleGroup` bruker `StrengthMuscleGroupId` som nøkkel, og planene i `useTrainingGoals` skrives om med ID-er. `normalizeGoals` godtar bare de nye ID-ene.
- **Ukemål og XP for mål:** hvert mål får en ID. Et styrkemål har gruppens ID. Kondisjonsmålene får `cardioMinutes` og `cardioKm` (i dag «Kondisjon» og «Distanse», som også er navnet de vises med). Disse ID-ene erstatter `CARDIO_ROW_NAMES`. Radene i aktiv økt og i malarket, hullene (`gaps`) og XP-linjene av typen `target` lagrer ID-en, og visningen slår opp navnet.
- **Prestasjoner i XP-linjer:** tittelen som vises, slås opp fra `achievementId` (`findLevelAchievement`). Lagret `name` brukes bare om prestasjonen ikke finnes lenger. Nye linjer lagrer fortsatt tittelen i `name`.
- **Ingen synlig endring.** Navnene er fortsatt norske til tekststeget, og alt skal se ut og telle som før. Det er slik vi ser at steget virker.

## Data: `supabase-setup/18_muscle_group_ids.sql`

- **`exercises.category`:** de norske navnene byttes til ID-er, med `updated_at = now()`. En CHECK (`exercises_category_check`, samme mønster som i `12_`) godtar bare de åtte ID-ene. En ny gruppe senere krever at CHECK-en endres.
- **`auth.users.raw_user_meta_data`:** nøklene i `trainingGoals.setsPerMuscleGroup` og i hver `trainingGoalsHistory[].goals.setsPerMuscleGroup` byttes til ID-er.
- **`workout_sessions.xp`:** linjer med `kind = 'target'` får ID-en i `name` («Bryst» → `chest`, «Kondisjon» → `cardioMinutes`, «Distanse» → `cardioKm`). Radene får `updated_at = now()`, så appen henter dem på nytt.
- Fila bytter bare norske verdier, så den kan kjøres flere ganger.
- Omfang i dag: 26 øvelser (Eivinds og testbrukerens), mål hos to brukere og to target-linjer.

## Rekkefølge

Lokal utvikling og den publiserte appen bruker samme database, så koden og SQL-en hører sammen.

1. Koden skrives, og `npm run type-check` går rent.
2. Claude kjører SQL-en via Supabase-connectoren. Avviser connectoren endringen i `auth.users` (det skjedde 2026-12-13), kjører Eivind fila i SQL-editoren.
3. Eivind logger ut og inn, fordi metadataene til den innloggede brukeren kan være en time gamle. Han tester lokalt og deployer.

Mellom steg 2 og deploy viser den publiserte appen rå ID-er og bommer på ukemålene. Det er greit, siden Eivind er eneste bruker. Filtrene i Historikk og Øvelser nullstilles én gang, fordi de lagrede norske navnene ikke lenger finnes i lista.

## Tilnærming

- **A (valgt): typet liste i TypeScript.** Med `MuscleGroupId` som type peker `npm run type-check` på hvert sted som fortsatt bruker et norsk navn, også nøklene i treningsplanene. Prisen er flere endrede typesignaturer.
- **B (valgt bort): beholde JSON-fila og vanlige strenger.** Færre linjer endres, men kompilatoren kan ikke hjelpe. En glemt sammenligning feiler stille, for eksempel en gruppe som alltid viser 0 sett, og prosjektet har ingen tester.
- **Oversette navnene og beholde dem som ID (valgt bort):** da er visningstekst ID igjen.

## Ikke-mål

- Ingen oversettelse av tekster. Gruppene heter fortsatt «Bryst» osv. til tekststeget.
- Ingen nye, delte eller underordnede muskelgrupper.
- Ingen støtte for gamle norske nøkler i koden.
- Ingen endring i reglene for mål, streak, XP eller prestasjoner.
- Ingen omformatering av hele filer.

## Ellers i samme runde

- `CLAUDE.md` (linja om at kategorinavnene er norske), `DESIGN.md` (lenka til `muscle-groups.json`) og kommentaren på `ExerciseData.category` i `src/types/workout.ts` oppdateres.
- Malfargene i `templateColors.ts` leses fra den nye lista. Rekkefølgen og fargekodene er uendret, så lagrede malfarger treffer fortsatt.

## Valg Claude tok

- CHECK-en på `exercises.category`, så databasen avviser en ukjent gruppe.
- `useExercises` gjør `category` om til `MuscleGroupId` ett sted, uten egen sjekk, fordi CHECK-en garanterer verdien.
- ID-ene `cardioMinutes` og `cardioKm` for kondisjonsmålene.
- Tittelen på prestasjoner slås opp fra ID-en, med lagret navn som reserve.
- Plassering og navn på den nye fila.

## Overlatt til den som bygger

- Navn på typer og hjelpere i den nye fila, innenfor `my-vue-style`.
- Rekkefølgen filene endres i.
