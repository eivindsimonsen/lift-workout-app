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
