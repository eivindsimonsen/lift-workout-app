import { ref } from "vue";
import { useSupabase } from "./useSupabase";
import { useErrorHandler } from "./useErrorHandler";
import type { ExerciseData, ExerciseVariant, ExerciseTrackingType } from "@/types/workout";
import type { MuscleGroupId } from "@/data/muscleGroups";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CreateExercisePayload {
  name: string;
  category: MuscleGroupId;
  trackingType?: ExerciseTrackingType;
}

export interface UpdateExercisePayload {
  name?: string;
  category?: MuscleGroupId;
  trackingType?: ExerciseTrackingType;
}

export interface CreateVariantPayload {
  name: string;
  equipment?: string;
}

export interface UpdateVariantPayload {
  name?: string;
  equipment?: string;
  /** Move variant to a different parent exercise group. */
  exerciseId?: number;
}

// ---------------------------------------------------------------------------
// Singleton state — shared across all component instances
// ---------------------------------------------------------------------------

const _exercises = ref<ExerciseData[]>([]);
const _isLoading = ref(false);
let _loaded = false;

// Startup loading: once per signed-in user, one request at a time, retried after a failure.
let _inflight: Promise<void> | null = null;
let _inflightFor: string | null = null;
let _loadedFor: string | null = null;
let _failedFor: string | null = null;
/** The error toast is shown once per run of failures, not on every retry. */
let _errorShown = false;

// ---------------------------------------------------------------------------
// Composable
// ---------------------------------------------------------------------------

export const useExercises = () => {
  const { supabase } = useSupabase();
  const { showError } = useErrorHandler();

  // --------------------------------------------------------------------------
  // Load
  // --------------------------------------------------------------------------

  /**
   * Fetches all exercises (global + current user's own) with their variants.
   * Returns whether it succeeded; `quiet` skips the error toast.
   */
  const fetchExercises = async (quiet = false): Promise<boolean> => {
    _isLoading.value = true;
    try {
      const { data, error } = await supabase
        .from("exercises")
        .select(`
          id,
          user_id,
          name,
          category,
          tracking_type,
          exercise_variants (
            id,
            exercise_id,
            user_id,
            name,
            equipment
          )
        `)
        .order("name");

      if (error) throw error;

      _exercises.value = (data ?? []).map((row: any) => ({
        id: row.id as number,
        userId: row.user_id as string | null,
        name: row.name as string,
        // The CHECK from 18_ keeps the column to the muscle group ids
        category: row.category as MuscleGroupId,
        trackingType: (row.tracking_type ?? "strength") as ExerciseTrackingType,
        variants: ((row.exercise_variants ?? []) as any[])
          .map((v) => ({
            id: v.id as number,
            exerciseId: v.exercise_id as number,
            userId: v.user_id as string | null,
            name: v.name as string,
            equipment: v.equipment as string | undefined,
          }))
          .sort((a, b) => a.name.localeCompare(b.name, "en")),
      }));

      _loaded = true;
      return true;
    } catch (err: any) {
      if (!quiet) showError("Couldn't load your exercises.");
      console.error(err);
      return false;
    } finally {
      _isLoading.value = false;
    }
  };

  const loadExercises = async (force = false) => {
    if (_loaded && !force) return;
    await fetchExercises();
  };

  /** Loads the library once per signed-in user; concurrent calls share one request. */
  const ensureExercisesLoaded = (userId: string): Promise<void> => {
    if (_loadedFor === userId) return Promise.resolve();
    if (_inflight && _inflightFor === userId) return _inflight;
    // A load for another user is running: wait for it, then load for this one.
    if (_inflight) return _inflight.then(() => ensureExercisesLoaded(userId));

    _inflightFor = userId;
    _inflight = fetchExercises(_errorShown)
      .then((ok) => {
        if (ok) {
          _loadedFor = userId;
          _failedFor = null;
          _errorShown = false;
        } else {
          _failedFor = userId;
          _errorShown = true;
        }
      })
      .finally(() => {
        _inflight = null;
        _inflightFor = null;
      });
    return _inflight;
  };

  /**
   * Retries a failed load, but only for the user who is signed in now — a retry
   * after signing out would run anonymously, get an empty list from RLS and mark
   * it as loaded. No-op if nothing failed for that user.
   */
  const retryExercisesIfFailed = (currentUserId: string | undefined): Promise<void> =>
    currentUserId && _failedFor === currentUserId && !_inflight
      ? ensureExercisesLoaded(currentUserId)
      : Promise.resolve();

  // --------------------------------------------------------------------------
  // Exercise CRUD
  // --------------------------------------------------------------------------

  /** Create a new user-owned exercise. Returns the created exercise or null. */
  const createExercise = async (
    userId: string,
    payload: CreateExercisePayload
  ): Promise<ExerciseData | null> => {
    try {
      const { data, error } = await supabase
        .from("exercises")
        .insert({
          user_id: userId,
          name: payload.name.trim(),
          category: payload.category,
          tracking_type: payload.trackingType ?? "strength",
        })
        .select(`id, user_id, name, category, tracking_type`)
        .single();

      if (error) throw error;

      const newExercise: ExerciseData = {
        id: data.id,
        userId: data.user_id,
        name: data.name,
        category: data.category as MuscleGroupId,
        trackingType: (data.tracking_type ?? "strength") as ExerciseTrackingType,
        variants: [],
      };

      _exercises.value = [..._exercises.value, newExercise].sort((a, b) =>
        a.name.localeCompare(b.name, "en")
      );

      return newExercise;
    } catch (err: any) {
      showError("Couldn't create the exercise.");
      console.error(err);
      return null;
    }
  };

  /** Update a user-owned exercise. */
  const updateExercise = async (
    id: number,
    payload: UpdateExercisePayload
  ): Promise<boolean> => {
    try {
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (payload.name !== undefined) updates.name = payload.name.trim();
      if (payload.category !== undefined) updates.category = payload.category;
      if (payload.trackingType !== undefined)
        updates.tracking_type = payload.trackingType;

      const { error } = await supabase
        .from("exercises")
        .update(updates)
        .eq("id", id);

      if (error) throw error;

      const idx = _exercises.value.findIndex((e) => e.id === id);
      if (idx !== -1) {
        _exercises.value[idx] = { ..._exercises.value[idx], ...payload };
        _exercises.value = [..._exercises.value];
      }

      return true;
    } catch (err: any) {
      showError("Couldn't update the exercise.");
      console.error(err);
      return false;
    }
  };

  /** Delete an exercise (cascades to its variants). */
  const deleteExercise = async (id: number): Promise<boolean> => {
    try {
      const { data, error } = await supabase
        .from("exercises")
        .delete()
        .eq("id", id)
        .select("id"); // returns deleted rows; empty array means RLS blocked it

      if (error) throw error;

      if (!data || data.length === 0) {
        throw new Error(
          "Nothing was deleted: the exercise doesn't exist or belongs to another user."
        );
      }

      _exercises.value = _exercises.value.filter((e) => e.id !== id);
      return true;
    } catch (err: any) {
      showError("Couldn't delete the exercise. Check the permissions in Supabase.");
      console.error(err);
      return false;
    }
  };

  // --------------------------------------------------------------------------
  // Variant CRUD
  // --------------------------------------------------------------------------

  /** Add a variant to an exercise. */
  const createVariant = async (
    exerciseId: number,
    userId: string | null,
    payload: CreateVariantPayload
  ): Promise<ExerciseVariant | null> => {
    try {
      const { data, error } = await supabase
        .from("exercise_variants")
        .insert({
          exercise_id: exerciseId,
          user_id: userId,
          name: payload.name.trim(),
          equipment: payload.equipment?.trim() || null,
        })
        .select(`id, exercise_id, user_id, name, equipment`)
        .single();

      if (error) throw error;

      const newVariant: ExerciseVariant = {
        id: data.id,
        exerciseId: data.exercise_id,
        userId: data.user_id,
        name: data.name,
        equipment: data.equipment ?? undefined,
      };

      const idx = _exercises.value.findIndex((e) => e.id === exerciseId);
      if (idx !== -1) {
        const variants = [
          ...(_exercises.value[idx].variants ?? []),
          newVariant,
        ].sort((a, b) => a.name.localeCompare(b.name, "en"));
        _exercises.value[idx] = { ..._exercises.value[idx], variants };
        _exercises.value = [..._exercises.value];
      }

      return newVariant;
    } catch (err: any) {
      showError("Couldn't add the variant.");
      console.error(err);
      return null;
    }
  };

  /** Update an existing variant. Supports moving to a different parent group via payload.exerciseId. */
  const updateVariant = async (
    id: number,
    exerciseId: number,
    payload: UpdateVariantPayload
  ): Promise<boolean> => {
    try {
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (payload.name !== undefined) updates.name = payload.name.trim();
      if (payload.equipment !== undefined)
        updates.equipment = payload.equipment?.trim() || null;
      if (payload.exerciseId !== undefined && payload.exerciseId !== exerciseId)
        updates.exercise_id = payload.exerciseId;

      const { error } = await supabase
        .from("exercise_variants")
        .update(updates)
        .eq("id", id);

      if (error) throw error;

      // Update local state — handle parent group change if needed
      const newParentId = payload.exerciseId ?? exerciseId;
      const oldIdx = _exercises.value.findIndex((e) => e.id === exerciseId);
      const newIdx = _exercises.value.findIndex((e) => e.id === newParentId);

      if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
        // Moving to a different group: remove from old, append to new
        const variant = (_exercises.value[oldIdx].variants ?? []).find((v) => v.id === id);
        const updatedVariant = variant ? { ...variant, ...payload } : null;

        _exercises.value[oldIdx] = {
          ..._exercises.value[oldIdx],
          variants: (_exercises.value[oldIdx].variants ?? []).filter((v) => v.id !== id),
        };
        if (updatedVariant && newIdx !== -1) {
          _exercises.value[newIdx] = {
            ..._exercises.value[newIdx],
            variants: [...(_exercises.value[newIdx].variants ?? []), updatedVariant],
          };
        }
      } else if (oldIdx !== -1) {
        // Same group — just update in place
        _exercises.value[oldIdx] = {
          ..._exercises.value[oldIdx],
          variants: (_exercises.value[oldIdx].variants ?? []).map((v) =>
            v.id === id ? { ...v, ...payload } : v
          ),
        };
      }

      _exercises.value = [..._exercises.value];
      return true;
    } catch (err: any) {
      showError("Couldn't update the variant.");
      console.error(err);
      return false;
    }
  };

  /** Delete a variant. */
  const deleteVariant = async (
    id: number,
    exerciseId: number
  ): Promise<boolean> => {
    try {
      const { data, error } = await supabase
        .from("exercise_variants")
        .delete()
        .eq("id", id)
        .select("id"); // returns deleted rows; empty array means RLS blocked it

      if (error) throw error;

      if (!data || data.length === 0) {
        throw new Error(
          "Nothing was deleted: the variant doesn't exist or belongs to another user."
        );
      }

      const exIdx = _exercises.value.findIndex((e) => e.id === exerciseId);
      if (exIdx !== -1) {
        const variants = (_exercises.value[exIdx].variants ?? []).filter(
          (v) => v.id !== id
        );
        _exercises.value[exIdx] = { ..._exercises.value[exIdx], variants };
        _exercises.value = [..._exercises.value];
      }

      return true;
    } catch (err: any) {
      showError("Couldn't delete the variant. Check the permissions in Supabase.");
      console.error(err);
      return false;
    }
  };

  return {
    exercises: _exercises,
    isLoadingExercises: _isLoading,
    loadExercises,
    ensureExercisesLoaded,
    retryExercisesIfFailed,
    createExercise,
    updateExercise,
    deleteExercise,
    createVariant,
    updateVariant,
    deleteVariant,
  };
};
