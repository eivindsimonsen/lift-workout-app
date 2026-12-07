-- 15_private_exercises.sql
-- Purpose: Make exercises and variants private. Each user sees, creates, changes
--          and deletes only their own, like sessions and templates.
--
-- Replaces the open policies from 09_ and 10_, where any signed-in user could
-- read, change and delete every exercise and variant. Don't run 09_ or 10_
-- again: they would open the library to everyone.
--
-- A variant can only belong to an exercise the same user owns.
--
-- Safe to run more than once. Run this in the Supabase SQL editor.

BEGIN;

-- ── exercises ───────────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "Authenticated users can view all exercises"    ON exercises;
DROP POLICY IF EXISTS "Authenticated users can insert exercises"      ON exercises;
DROP POLICY IF EXISTS "Authenticated users can update any exercise"   ON exercises;
DROP POLICY IF EXISTS "Authenticated users can delete any exercise"   ON exercises;
DROP POLICY IF EXISTS "Users can view own and global exercises"       ON exercises;
DROP POLICY IF EXISTS "Users can view own exercises"                  ON exercises;
DROP POLICY IF EXISTS "Users can insert own exercises"                ON exercises;
DROP POLICY IF EXISTS "Users can update own exercises"                ON exercises;
DROP POLICY IF EXISTS "Users can delete own exercises"                ON exercises;

ALTER TABLE exercises ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own exercises"
  ON exercises FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert own exercises"
  ON exercises FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can update own exercises"
  ON exercises FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can delete own exercises"
  ON exercises FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- ── exercise_variants ───────────────────────────────────────────────────────

DROP POLICY IF EXISTS "Authenticated users can view all variants"     ON exercise_variants;
DROP POLICY IF EXISTS "Authenticated users can insert variants"       ON exercise_variants;
DROP POLICY IF EXISTS "Authenticated users can update any variant"    ON exercise_variants;
DROP POLICY IF EXISTS "Authenticated users can delete any variant"    ON exercise_variants;
DROP POLICY IF EXISTS "Users can view own and global variants"        ON exercise_variants;
DROP POLICY IF EXISTS "Users can view own variants"                   ON exercise_variants;
DROP POLICY IF EXISTS "Users can insert own variants"                 ON exercise_variants;
DROP POLICY IF EXISTS "Users can update own variants"                 ON exercise_variants;
DROP POLICY IF EXISTS "Users can delete own variants"                 ON exercise_variants;

ALTER TABLE exercise_variants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own variants"
  ON exercise_variants FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- The parent exercise must be the user's own, also when a variant is moved.
CREATE POLICY "Users can insert own variants"
  ON exercise_variants FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM exercises
      WHERE exercises.id = exercise_variants.exercise_id
        AND exercises.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can update own variants"
  ON exercise_variants FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM exercises
      WHERE exercises.id = exercise_variants.exercise_id
        AND exercises.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can delete own variants"
  ON exercise_variants FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

COMMIT;
