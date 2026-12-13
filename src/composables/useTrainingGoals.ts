import { computed, ref, watch } from "vue";
import { useSupabase } from "./useSupabase";
import { useSupabaseData } from "./useSupabaseData";
import { useErrorHandler } from "./useErrorHandler";
import { goalsForThisWeek, hasStreakTarget as goalsHaveStreakTarget, msUntilNextWeek, planGoalSave, weekKeyOf, type GoalHistoryEntry } from "./goalStreak";
import { sessionHasCountedSets } from "./useSetMetrics";
import muscleGroupsData from "@/data/muscle-groups.json";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TrainingPlanId = "none" | "ppl" | "upper-lower" | "full-body" | "bro-split" | "ulppl" | "pplul" | "cardio" | "custom";

/**
 * Cardio is goal-set in time and distance. Counting "sets" of running is
 * technically possible but tells you nothing about the week.
 */
export interface CardioGoals {
  minutesPerWeek: number;
  kilometresPerWeek: number;
}

export interface TrainingGoals {
  planId: TrainingPlanId;
  /** Target number of completed sessions per week. 0 = no target. */
  sessionsPerWeek: number;
  /** Muscle group name → target sets per week, e.g. { Bryst: 16 }. Strength only. */
  setsPerMuscleGroup: Record<string, number>;
  cardio: CardioGoals;
}

export interface TrainingPlan {
  id: Exclude<TrainingPlanId, "none">;
  name: string;
  description: string;
  sessionsPerWeek: number;
  setsPerMuscleGroup: Record<string, number>;
  cardio: CardioGoals;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Muscle group names, sourced from the same JSON the rest of the app uses. */
export const MUSCLE_GROUP_NAMES: string[] = muscleGroupsData.muscleGroups.map((g) => g.name);

/** The group cardio work belongs to. Kept out of the set targets. */
export const CARDIO_GROUP_NAME = "Kondisjon";

/** Groups that take a weekly *set* target — cardio is measured differently. */
export const STRENGTH_MUSCLE_GROUP_NAMES: string[] = MUSCLE_GROUP_NAMES.filter((n) => n !== CARDIO_GROUP_NAME);

/** Muscle group name → accent colour. */
export const MUSCLE_GROUP_COLORS: Record<string, string> = Object.fromEntries(muscleGroupsData.muscleGroups.map((g) => [g.name, g.color]));

/**
 * Weekly set targets per plan. Numbers sit inside the 10–20 sets/week band that
 * hypertrophy research points to for the larger groups, scaled down for the
 * smaller ones and for plans with fewer sessions.
 */
export const TRAINING_PLANS: TrainingPlan[] = [
  {
    id: "ppl",
    name: "Push / Pull / Legs",
    description: "Bryst-skuldre-triceps, rygg-biceps og ben — hver muskelgruppe to ganger i uka.",
    sessionsPerWeek: 6,
    setsPerMuscleGroup: { Bryst: 16, Rygg: 18, Ben: 18, Skuldre: 14, Biceps: 12, Triceps: 12, Kjerne: 6 },
    cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 },
  },
  {
    id: "upper-lower",
    name: "Upper / Lower",
    description: "Overkropp og underkropp annenhver økt.",
    sessionsPerWeek: 4,
    setsPerMuscleGroup: { Bryst: 12, Rygg: 14, Ben: 14, Skuldre: 10, Biceps: 9, Triceps: 9, Kjerne: 6 },
    cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 },
  },
  {
    id: "full-body",
    name: "Full body",
    description: "Hele kroppen hver økt — færre økter, jevnere fordeling.",
    sessionsPerWeek: 3,
    setsPerMuscleGroup: { Bryst: 9, Rygg: 10, Ben: 12, Skuldre: 8, Biceps: 6, Triceps: 6, Kjerne: 6 },
    cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 },
  },
  {
    id: "bro-split",
    name: "Bro split",
    description: "Én muskelgruppe per økt, høyt volum per gang.",
    sessionsPerWeek: 5,
    setsPerMuscleGroup: { Bryst: 16, Rygg: 16, Ben: 16, Skuldre: 14, Biceps: 12, Triceps: 12, Kjerne: 6 },
    cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 },
  },
  {
    id: "ulppl",
    name: "Upper / Lower / Push / Pull / Legs",
    description: "ULPPL — starter uka med overkropp og underkropp, avslutter med PPL.",
    sessionsPerWeek: 5,
    setsPerMuscleGroup: { Bryst: 14, Rygg: 16, Ben: 16, Skuldre: 12, Biceps: 10, Triceps: 10, Kjerne: 6 },
    cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 },
  },
  {
    id: "pplul",
    name: "Push / Pull / Legs / Upper / Lower",
    description: "PPLUL — samme fem økter som ULPPL, men PPL først mens du er ferskest.",
    sessionsPerWeek: 5,
    setsPerMuscleGroup: { Bryst: 14, Rygg: 16, Ben: 16, Skuldre: 12, Biceps: 10, Triceps: 10, Kjerne: 6 },
    cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 },
  },
  {
    id: "cardio",
    name: "Kondisjon",
    description: "Kun kondisjon — mål settes i minutter og kilometer, ikke sett.",
    // A starting point: the streak needs a number of sessions per week.
    sessionsPerWeek: 3,
    setsPerMuscleGroup: {},
    cardio: { minutesPerWeek: 150, kilometresPerWeek: 25 },
  },
  {
    id: "custom",
    name: "Egendefinert",
    description: "Sett dine egne mål per muskelgruppe.",
    // No fixed session count — the user decides how often.
    sessionsPerWeek: 0,
    setsPerMuscleGroup: { Bryst: 12, Rygg: 12, Ben: 12, Skuldre: 10, Biceps: 8, Triceps: 8, Kjerne: 6 },
    cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 },
  },
];

const STORAGE_KEY = "lift-training-goals";
const MAX_SETS_PER_GROUP = 60;
const MAX_SESSIONS_PER_WEEK = 14;
const MAX_CARDIO_MINUTES = 2000;
const MAX_CARDIO_KM = 500;

/** No plan chosen yet — no targets are shown (never 0 / 84): the home page offers «Sett opp», the Ukesmål page plain totals. */
export const EMPTY_GOALS: TrainingGoals = Object.freeze({
  planId: "none",
  sessionsPerWeek: 0,
  setsPerMuscleGroup: {},
  cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 },
}) as TrainingGoals;

// ---------------------------------------------------------------------------
// Normalisation & persistence
// ---------------------------------------------------------------------------

const clamp = (value: unknown, max: number): number => {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, max);
};

const VALID_PLAN_IDS: TrainingPlanId[] = ["none", "ppl", "upper-lower", "full-body", "bro-split", "ulppl", "pplul", "cardio", "custom"];

/**
 * Coerces anything read from storage or `user_metadata` into a valid shape.
 * Unknown muscle group names are dropped so a renamed group in muscle-groups.json
 * can never leak a stale target into the UI.
 */
const normalizeGoals = (raw: unknown): TrainingGoals => {
  const empty = (): TrainingGoals => ({ planId: "none", sessionsPerWeek: 0, setsPerMuscleGroup: {}, cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 } });
  if (!raw || typeof raw !== "object") return empty();

  const input = raw as Partial<TrainingGoals>;
  const planId = VALID_PLAN_IDS.includes(input.planId as TrainingPlanId) ? (input.planId as TrainingPlanId) : "none";

  const setsPerMuscleGroup: Record<string, number> = {};
  const rawSets = input.setsPerMuscleGroup;
  if (rawSets && typeof rawSets === "object") {
    // Strength groups only: a set target for Kondisjon would be silently ignored
    // by the UI, so drop it rather than keep a value nothing acts on.
    for (const name of STRENGTH_MUSCLE_GROUP_NAMES) {
      const target = clamp((rawSets as Record<string, unknown>)[name], MAX_SETS_PER_GROUP);
      if (target > 0) setsPerMuscleGroup[name] = target;
    }
  }

  const rawCardio = (input.cardio ?? {}) as Partial<CardioGoals>;

  return {
    planId,
    sessionsPerWeek: clamp(input.sessionsPerWeek, MAX_SESSIONS_PER_WEEK),
    setsPerMuscleGroup,
    cardio: {
      minutesPerWeek: clamp(rawCardio.minutesPerWeek, MAX_CARDIO_MINUTES),
      kilometresPerWeek: clamp(rawCardio.kilometresPerWeek, MAX_CARDIO_KM),
    },
  };
};

/** Drops malformed entries; every entry's goals go through `normalizeGoals`. */
const normalizeHistory = (raw: unknown): GoalHistoryEntry[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e) => e && typeof e === "object" && typeof e.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.from) && e.goals)
    .map((e) => ({ from: e.from as string, goals: normalizeGoals(e.goals) }))
    .sort((a, b) => a.from.localeCompare(b.from));
};

type StoredPayload = { userId: string | null; goals: TrainingGoals; history: GoalHistoryEntry[] };

const readFromStorage = (): StoredPayload => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { userId: null, goals: normalizeGoals(null), history: [] };
    const parsed = JSON.parse(raw) as Partial<StoredPayload>;
    return {
      userId: typeof parsed?.userId === "string" ? parsed.userId : null,
      goals: normalizeGoals(parsed?.goals),
      history: normalizeHistory(parsed?.history),
    };
  } catch {
    return { userId: null, goals: normalizeGoals(null), history: [] };
  }
};

const writeToStorage = (userId: string | null, goals: TrainingGoals, history: GoalHistoryEntry[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, goals, history }));
  } catch (e) {
    console.warn("⚠️ Kunne ikke lagre treningsmål lokalt:", e);
  }
};

// ---------------------------------------------------------------------------
// Singleton state — shared across all component instances
// ---------------------------------------------------------------------------

const initial = readFromStorage();
const _goals = ref<TrainingGoals>(initial.goals);
/** When the goals changed, so past weeks are judged by the goals they had. */
const _history = ref<GoalHistoryEntry[]>(initial.history);
let _storedUserId: string | null = initial.userId;
let _hydratedForUserId: string | null = null;
let _watcherStarted = false;

/**
 * This week's key, kept current: a PWA can stay in memory over Sunday night, and a
 * computed that read the clock once would judge Monday by last week's goals.
 */
const _weekKey = ref(weekKeyOf(new Date()));
let _weekKeyWatchStarted = false;

const refreshWeekKey = () => {
  const key = weekKeyOf(new Date());
  if (key !== _weekKey.value) {
    _weekKey.value = key;
  }
};

/** Refreshes the key at next Monday's midnight, then again every week. */
const scheduleWeekKeyRefresh = () => {
  // A second late, so the clock is safely in the new week
  const delay = msUntilNextWeek(new Date()) + 1000;

  window.setTimeout(() => {
    refreshWeekKey();
    scheduleWeekKeyRefresh();
  }, delay);
};

/** Timers don't run while the app is suspended, so the key is also checked when it comes back. */
const startWeekKeyWatch = () => {
  if (_weekKeyWatchStarted || typeof window === "undefined") {
    return;
  }

  _weekKeyWatchStarted = true;

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      refreshWeekKey();
    }
  });

  window.addEventListener("focus", refreshWeekKey);
  scheduleWeekKeyRefresh();
};

// ---------------------------------------------------------------------------
// Composable
// ---------------------------------------------------------------------------

export const useTrainingGoals = () => {
  const { supabase } = useSupabase();
  const userData = useSupabaseData();
  const { showWarning } = useErrorHandler();

  // Hydrate from the signed-in user's metadata once auth is ready. The server
  // wins over the local mirror; the mirror only exists to paint instantly and
  // to survive being offline.
  if (!_watcherStarted) {
    _watcherStarted = true;
    watch(
      () => userData.currentUser.value?.id as string | undefined,
      (userId) => {
        if (!userId || _hydratedForUserId === userId) return;
        _hydratedForUserId = userId;

        const metadata = userData.currentUser.value?.user_metadata;
        const remote = metadata?.trainingGoals;

        if (remote) {
          _goals.value = normalizeGoals(remote);
          _history.value = normalizeHistory(metadata?.trainingGoalsHistory);
        } else if (_storedUserId && _storedUserId !== userId) {
          // Different account on this device and nothing stored server-side —
          // don't show the previous user's targets.
          _goals.value = normalizeGoals(null);
          _history.value = [];
        }

        _storedUserId = userId;
        writeToStorage(userId, _goals.value, _history.value);
      },
      { immediate: true },
    );
  }

  startWeekKeyWatch();

  // Checked again here, in case the week turned while no event fired
  const currentWeekKey = () => {
    refreshWeekKey();
    return _weekKey.value;
  };

  /** This week's goals — what every view judges by. Saved changes can wait for next Monday. */
  const goals = computed(() => goalsForThisWeek(_history.value, _goals.value, _weekKey.value));

  /** The latest saved goals — what the settings edit. */
  const savedGoals = computed(() => _goals.value);

  /** The Monday the saved goals start, when that is after this week. */
  const pendingFromWeekKey = computed(() => {
    const key = _weekKey.value;
    const pending = _history.value.find((entry) => entry.from > key);

    return pending?.from ?? null;
  });

  /** The week's goals are locked once it has a completed session with something logged. */
  const isWeekLocked = computed(() => {
    const key = _weekKey.value;

    return userData.sessions.value.some((session) => {
      if (!session.isCompleted) {
        return false;
      }

      const isThisWeek = weekKeyOf(new Date(session.date)) === key;
      return isThisWeek && sessionHasCountedSets(session);
    });
  });

  /** Total target sets across every muscle group. */
  const totalTargetSets = computed(() => Object.values(goals.value.setsPerMuscleGroup).reduce((sum, n) => sum + n, 0));

  const hasCardioGoal = computed(() => goals.value.cardio.minutesPerWeek > 0 || goals.value.cardio.kilometresPerWeek > 0);

  /** True once the user has chosen a plan with at least one target of any kind. */
  const hasGoals = computed(() => goals.value.planId !== "none" && (totalTargetSets.value > 0 || hasCardioGoal.value));

  /** True when this week has a number of sessions to reach — the streak needs one. */
  const hasStreakTarget = computed(() => goalsHaveStreakTarget(goals.value));

  const activePlan = computed<TrainingPlan | null>(() => TRAINING_PLANS.find((p) => p.id === goals.value.planId) ?? null);

  /** Target sets for a muscle group, or 0 when none is set. */
  const getTargetSets = (muscleGroup: string): number => goals.value.setsPerMuscleGroup[muscleGroup] ?? 0;

  /** Builds a goals object from a preset without persisting it. */
  const buildFromPlan = (planId: TrainingPlanId): TrainingGoals => {
    const plan = TRAINING_PLANS.find((p) => p.id === planId);
    if (!plan) return normalizeGoals(null);
    return normalizeGoals({
      planId: plan.id,
      sessionsPerWeek: plan.sessionsPerWeek,
      setsPerMuscleGroup: { ...plan.setsPerMuscleGroup },
      cardio: { ...plan.cardio },
    });
  };

  /**
   * Persists goals locally, then to Supabase `user_metadata`. After the week's
   * first session they apply from next Monday (`planGoalSave`).
   * Returns true when the remote write succeeded. A failed sync is a warning,
   * not an error — the values are already saved on this device.
   */
  const saveGoals = async (next: TrainingGoals): Promise<boolean> => {
    const normalized = normalizeGoals(next);

    // The key first, so this week's goals and the lock are read for the right week
    const weekKey = currentWeekKey();
    const history = planGoalSave(_history.value, goals.value, normalized, weekKey, isWeekLocked.value);
    _goals.value = normalized;
    _history.value = history;

    const userId = (userData.currentUser.value?.id as string | undefined) ?? null;
    _storedUserId = userId;
    writeToStorage(userId, normalized, history);

    if (!userId) return false;

    try {
      // The whole history goes up every time, so a failed sync catches up on the next save.
      const { data, error } = await supabase.auth.updateUser({ data: { trainingGoals: normalized, trainingGoalsHistory: history } });
      if (error) throw error;

      // Keep the in-memory user in sync so a later hydrate doesn't undo this.
      if (data?.user) userData.currentUser.value = data.user;
      return true;
    } catch (err) {
      console.error("❌ Kunne ikke lagre treningsmål i Supabase:", err);
      showWarning("Målene er lagret på denne enheten, men ikke synkronisert ennå.");
      return false;
    }
  };

  const goalHistory = computed(() => _history.value);

  return {
    goals,
    savedGoals,
    pendingFromWeekKey,
    isWeekLocked,
    hasStreakTarget,
    goalHistory,
    hasGoals,
    hasCardioGoal,
    activePlan,
    totalTargetSets,
    getTargetSets,
    buildFromPlan,
    saveGoals,
  };
};
