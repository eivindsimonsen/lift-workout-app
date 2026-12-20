import { computed, ref, watch } from "vue";
import type { UnitPreferences, WorkoutSet } from "@/types/workout";
import { useSupabase } from "./useSupabase";
import { useSupabaseData } from "./useSupabaseData";
import {
  METRIC_UNITS,
  decideDefaultUnits,
  formatDate as formatDateIn,
  formatGoalKm as formatGoalKmIn,
  formatNumber as formatNumberIn,
  formatVolume as formatVolumeIn,
  formatVolumeNumber as formatVolumeNumberIn,
  formatWeight as formatWeightIn,
  formatWeightNumber as formatWeightNumberIn,
  normalizeUnits,
} from "./unitFormat";
import { formatDistance as formatDistanceIn, formatPace as formatPaceIn, setWeightParts as setWeightPartsIn, setWeightText as setWeightTextIn } from "./useSetMetrics";

/**
 * The units and date format the user prefers (Profil), and formatters bound to them.
 *
 * Stored in user_metadata.units and mirrored in localStorage, so they're known when
 * the app starts offline. The copy in user_metadata wins at start, like the goals.
 * A user without one gets a default the first time the app runs, saved so every
 * device shows and scores the same.
 */

const STORAGE_KEY = "lift-units";

type StoredUnits = {
  userId: string;
  units: UnitPreferences;
  /** False for a default that isn't in user_metadata yet: decided offline, or the save failed. */
  isSaved: boolean;
};

type SupabaseClient = ReturnType<typeof useSupabase>["supabase"];
type UserData = ReturnType<typeof useSupabaseData>;

const readFromStorage = (): StoredUnits | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<StoredUnits>;
    const units = normalizeUnits(parsed?.units);
    if (typeof parsed?.userId !== "string" || !units) {
      return null;
    }

    return {
      userId: parsed.userId,
      units,
      isSaved: parsed.isSaved === true,
    };
  } catch {
    return null;
  }
};

const writeToStorage = (stored: StoredUnits) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch (e) {
    console.warn("⚠️ Kunne ikke lagre enhetene lokalt:", e);
  }
};

// ---------------------------------------------------------------------------
// Singleton state — shared across all component instances
// ---------------------------------------------------------------------------

/** null until known for the signed-in user. */
const _units = ref<UnitPreferences | null>(null);
let _unitsUserId: string | null = null;
let _isSaved = false;
let _hasTriedSave = false;
let _watcherStarted = false;

const setUnits = (userId: string, units: UnitPreferences, isSaved: boolean) => {
  _units.value = units;
  _unitsUserId = userId;
  _isSaved = isSaved;

  writeToStorage({
    userId,
    units,
    isSaved,
  });
};

/** user_metadata first, then this device's mirror; else unknown until the default is decided. */
const hydrate = (userId: string, metadataUnits: unknown) => {
  _unitsUserId = userId;
  _hasTriedSave = false;

  const remote = normalizeUnits(metadataUnits);
  if (remote) {
    setUnits(userId, remote, true);
    return;
  }

  const stored = readFromStorage();
  if (stored && stored.userId === userId) {
    _units.value = stored.units;
    _isSaved = stored.isSaved;
    return;
  }

  _units.value = null;
  _isSaved = false;
};

/**
 * Sends a default that isn't in user_metadata yet, once per start. The user is read
 * fresh first: the signed-in copy can be an hour old, and units saved on another
 * device since then must win over this device's default.
 */
const saveDefault = async (supabase: SupabaseClient, userData: UserData) => {
  const userId = _unitsUserId;
  const units = _units.value;
  if (!userId || !units || _isSaved || _hasTriedSave) {
    return;
  }

  _hasTriedSave = true;

  const { data: fresh, error: readError } = await supabase.auth.getUser();
  if (readError || !fresh.user || fresh.user.id !== userId) {
    console.warn("⚠️ Kunne ikke lese enhetene fra Supabase:", readError);
    return;
  }

  const remote = normalizeUnits(fresh.user.user_metadata?.units);
  if (remote) {
    setUnits(userId, remote, true);
    userData.currentUser.value = fresh.user;
    return;
  }

  const { data, error } = await supabase.auth.updateUser({ data: { units } });
  if (error || !data.user) {
    console.warn("⚠️ Kunne ikke lagre enhetene i Supabase:", error);
    return;
  }

  // Profile may have saved other units while this was on its way
  if (_unitsUserId === userId && _units.value === units) {
    setUnits(userId, units, true);
    userData.currentUser.value = data.user;
  }
};

// ---------------------------------------------------------------------------
// Composable
// ---------------------------------------------------------------------------

export const useUnits = () => {
  const { supabase } = useSupabase();
  const userData = useSupabaseData();

  if (!_watcherStarted) {
    _watcherStarted = true;

    watch(
      () => [userData.currentUser.value?.id, userData.localDataReady.value, userData.isSessionHistoryComplete.value] as const,
      ([userId, isLocalDataReady, isHistoryComplete]) => {
        if (!userId) {
          _units.value = null;
          _unitsUserId = null;
          return;
        }

        if (userId !== _unitsUserId) {
          hydrate(userId, userData.currentUser.value?.user_metadata?.units);
        }

        // A new phone has an empty cache until the first sync, so wait for the whole history
        if (!_units.value && isLocalDataReady && isHistoryComplete) {
          const hasSessions = userData.sessions.value.length > 0;
          setUnits(userId, decideDefaultUnits(hasSessions, navigator.language), false);
        }

        void saveDefault(supabase, userData);
      },
      { immediate: true },
    );
  }

  /** The preference; metric until it's known. */
  const units = computed<UnitPreferences>(() => _units.value ?? METRIC_UNITS);
  const isUnitsKnown = computed(() => _units.value !== null);

  /** After Profile has saved user_metadata.units: state and mirror at once. */
  const applyUnits = (next: UnitPreferences) => {
    const userId = userData.currentUser.value?.id;
    if (!userId) {
      return;
    }

    setUnits(userId, { ...next }, true);
  };

  // Bound to `units`, so templates and computeds re-run when it changes
  const formatNumber = (value: number, maximumFractionDigits = 0, minimumFractionDigits = 0): string => {
    return formatNumberIn(value, units.value, maximumFractionDigits, minimumFractionDigits);
  };

  const formatDate = (date: Date | string | number, options: Intl.DateTimeFormatOptions): string => {
    return formatDateIn(date, units.value, options);
  };

  const formatWeight = (kg: number): string => formatWeightIn(kg, units.value);
  const formatWeightNumber = (kg: number): string => formatWeightNumberIn(kg, units.value);
  const formatVolume = (kg: number): string => formatVolumeIn(kg, units.value);
  const formatVolumeNumber = (kg: number): string => formatVolumeNumberIn(kg, units.value);
  const formatDistance = (metres: number): string => formatDistanceIn(metres, units.value);
  const formatPace = (seconds: number, metres: number): string | null => formatPaceIn(seconds, metres, units.value);
  const formatGoalKm = (km: number): string => formatGoalKmIn(km, units.value);
  const setWeightText = (set: WorkoutSet): string => setWeightTextIn(set, units.value);
  const setWeightParts = (set: WorkoutSet): { value: string; unit: string } => setWeightPartsIn(set, units.value);

  return {
    units,
    isUnitsKnown,
    applyUnits,
    formatNumber,
    formatDate,
    formatWeight,
    formatWeightNumber,
    formatVolume,
    formatVolumeNumber,
    formatDistance,
    formatPace,
    formatGoalKm,
    setWeightText,
    setWeightParts,
  };
};
