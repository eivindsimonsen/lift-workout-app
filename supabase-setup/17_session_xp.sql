-- 17_session_xp.sql
-- Purpose: Stores the XP a session earned, for levels in the app.
--
-- The app writes it when a session is completed and never changes it after
-- that. NULL means the session isn't scored yet, or is from before the user's
-- level start. Deleting a session removes its XP with it.
--
-- Run this before the app version with levels is used: until the column
-- exists, Supabase rejects every session save from that version, and the
-- saves wait in the offline queue.
--
-- Safe to run more than once. Run this in the Supabase SQL editor.

ALTER TABLE public.workout_sessions
  ADD COLUMN IF NOT EXISTS xp jsonb;
