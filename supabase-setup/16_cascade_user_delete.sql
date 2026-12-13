-- 16_cascade_user_delete.sql
-- Purpose: Deleting a user in Supabase Auth also deletes their sessions and
--          templates, as it already does for exercises and variants (07_).
--
-- Before this, user_id on these two tables had no foreign key, so a deleted
-- user's sessions and templates were left behind. The app always saves rows
-- with the signed-in user's own id, so it is not affected.
--
-- Fails if a row points to a user that no longer exists. There were none when
-- this was written (2026-12-12).
--
-- Safe to run more than once. Run this in the Supabase SQL editor.

BEGIN;

ALTER TABLE public.workout_templates
  DROP CONSTRAINT IF EXISTS workout_templates_user_id_fkey;

ALTER TABLE public.workout_templates
  ADD CONSTRAINT workout_templates_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;

ALTER TABLE public.workout_sessions
  DROP CONSTRAINT IF EXISTS workout_sessions_user_id_fkey;

ALTER TABLE public.workout_sessions
  ADD CONSTRAINT workout_sessions_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE;

COMMIT;
