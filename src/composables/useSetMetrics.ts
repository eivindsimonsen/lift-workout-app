import type { DistanceUnit, ExerciseTrackingType, UnitPreferences, WeightUnit, WorkoutExercise, WorkoutSession } from "@/types/workout";
import { LBS_TO_KG, formatNumber, fromDistanceUnit, toDistanceUnit, toWeightUnit } from "./unitFormat";

/**
 * Single source of truth for how the two kinds of exercise are measured.
 *
 * Strength and cardio disagree on what makes a set "done" and on whether it
 * contributes volume, and those rules are read from a dozen places — the active
 * session, the week view, session details, the stats page. Keeping them here
 * stops the definitions drifting apart.
 */

/** Anything with sets: a session exercise, or a template entry. */
type ExerciseLike = { trackingType?: ExerciseTrackingType | null } | null | undefined;
type SetLike =
  | {
      weight?: unknown;
      reps?: unknown;
      duration?: unknown;
      distance?: unknown;
      distanceUnit?: unknown;
      weightUnit?: unknown;
      withBodyweight?: unknown;
      bodyweight?: unknown;
    }
  | null
  | undefined;

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Sessions logged before cardio support carry no trackingType at all, and every
 * one of those is strength — so an absent value must mean strength, never
 * "unknown".
 */
export const trackingTypeOf = (exercise: ExerciseLike): ExerciseTrackingType =>
  exercise?.trackingType === "cardio" ? "cardio" : "strength";

export const isCardioExercise = (exercise: ExerciseLike): boolean => trackingTypeOf(exercise) === "cardio";

/** Sets logged before units existed have none, and all of those were kg. */
export const weightUnitOf = (set: SetLike): WeightUnit => (set?.weightUnit === "lbs" ? "lbs" : "kg");

/** Rounds logged before units existed have none, and all of those were km. */
export const distanceUnitOf = (set: SetLike): DistanceUnit => (set?.distanceUnit === "mi" ? "mi" : "km");

/**
 * Body weight is part of the load. `weightUnit: "bodyweight"` is how the first
 * uncommitted build stored "kg + body weight" — still read so test sessions stay right.
 */
export const hasBodyweight = (set: SetLike): boolean => set?.withBodyweight === true || set?.weightUnit === "bodyweight";

/**
 * A strength set is logged once it has reps and a weight — except on body
 * weight, where pull-ups with no extra load are a full set.
 */
export const isStrengthSetLogged = (set: SetLike): boolean => num(set?.reps) > 0 && (hasBodyweight(set) || num(set?.weight) > 0);

/**
 * A cardio set is logged as soon as *either* field is filled in — a 10 minute
 * warm-up has no distance, and a distance can be logged without a stopwatch.
 */
export const isCardioSetLogged = (set: SetLike): boolean => num(set?.duration) > 0 || num(set?.distance) > 0;

export const isSetLogged = (exercise: ExerciseLike, set: SetLike): boolean =>
  isCardioExercise(exercise) ? isCardioSetLogged(set) : isStrengthSetLogged(set);

/** Counts only sets that are both marked complete and actually filled in. */
export const isSetCounted = (exercise: ExerciseLike, set: SetLike & { isCompleted?: unknown }): boolean =>
  Boolean(set?.isCompleted) && isSetLogged(exercise, set);

/** A session counts for the streak, XP and achievements once it has a counted set. */
export const sessionHasCountedSets = (session: Pick<WorkoutSession, "exercises">): boolean => {
  const exercises = session.exercises ?? [];

  return exercises.some((exercise) => {
    const sets = exercise.sets ?? [];
    return sets.some((set) => isSetCounted(exercise, set));
  });
};

/** The weight on the bar or machine, in kg — body weight not included. */
const typedKg = (set: SetLike): number => (weightUnitOf(set) === "lbs" ? num(set?.weight) * LBS_TO_KG : num(set?.weight));

/** Everything moved, in kg: lbs converted, body weight added. What volume is built on. */
export const setLoadKg = (exercise: ExerciseLike, set: SetLike): number => {
  if (isCardioExercise(exercise)) return 0;
  return typedKg(set) + (hasBodyweight(set) ? num(set?.bodyweight) : 0);
};

/**
 * The kg that progress is measured in — heaviest set, PRs, 1RM, next-time hints.
 * Body weight sets count only the extra load, so they line up with the sets
 * logged as "10 kg" before units existed.
 */
export const setProgressKg = (exercise: ExerciseLike, set: SetLike): number => (isCardioExercise(exercise) ? 0 : typedKg(set));

/** Lifted volume in kg. Cardio contributes none — it isn't measured in kilos. */
export const setVolume = (exercise: ExerciseLike, set: SetLike): number => setLoadKg(exercise, set) * num(set?.reps);

/** Reps, for the metrics that average over them. Cardio has none. */
export const setReps = (exercise: ExerciseLike, set: SetLike): number =>
  isCardioExercise(exercise) ? 0 : num(set?.reps);

export const setDuration = (exercise: ExerciseLike, set: SetLike): number =>
  isCardioExercise(exercise) ? num(set?.duration) : 0;

export const setDistance = (exercise: ExerciseLike, set: SetLike): number =>
  isCardioExercise(exercise) ? num(set?.distance) : 0;

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

/** "set" for one, "sets" for any other count. */
export const setsWord = (count: number): string => {
  if (count === 1) {
    return "set";
  }

  return "sets";
};

/** The count with its word: "1 set", "12 sets". */
export const setsText = (count: number): string => {
  return `${count} ${setsWord(count)}`;
};

/** Seconds → "4:05" (or "1:04:05" once past an hour). */
export const formatDuration = (seconds: number): string => {
  const total = Math.max(0, Math.round(num(seconds)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
};

/** Metres → "5.20 km", or "800 m" below a kilometre; with miles always "5.00 mi" or "0.50 mi". */
export const formatDistance = (metres: number, units: UnitPreferences): string => {
  const m = Math.max(0, Math.round(num(metres)));
  if (m === 0) {
    return "–";
  }

  if (units.distance === "mi") {
    return `${formatNumber(toDistanceUnit(m, "mi"), units, 2, 2)} mi`;
  }

  if (m < 1000) {
    return `${m} m`;
  }

  return `${formatNumber(toDistanceUnit(m, "km"), units, 2, 2)} km`;
};

/**
 * A strength set's weight in `units.weight`, split for layouts that set the unit in smaller type.
 * Typed in that unit, it's the number as typed; else converted with one decimal (60 kg → 132.3 lbs).
 */
export const setWeightParts = (set: SetLike, units: UnitPreferences): { value: string; unit: string } => {
  const unit = units.weight;
  const isTypedUnit = weightUnitOf(set) === unit;
  const weight = isTypedUnit ? num(set?.weight) : toWeightUnit(typedKg(set), unit);
  const text = formatNumber(weight, units, isTypedUnit ? 2 : 1);

  if (!hasBodyweight(set)) {
    return { value: text, unit };
  }

  if (num(set?.weight) > 0) {
    return { value: `BW + ${text}`, unit };
  }

  return { value: "BW", unit: "" };
};

/** A strength set's weight for lists: "77.5 kg", "132.3 lbs" (from kg), "BW + 10 kg", "BW". */
export const setWeightText = (set: SetLike, units: UnitPreferences): string => {
  const { value, unit } = setWeightParts(set, units);
  return unit ? `${value} ${unit}` : value;
};

/** Pace as "5:30 /km" or "8:51 /mi", or null when it can't be derived. */
export const formatPace = (seconds: number, metres: number, units: UnitPreferences): string | null => {
  const s = num(seconds);
  const m = num(metres);
  if (s <= 0 || m <= 0) {
    return null;
  }

  const unitMetres = fromDistanceUnit(1, units.distance);
  return `${formatDuration((s / m) * unitMetres)} /${units.distance}`;
};

// ---------------------------------------------------------------------------
// Last time — what "last time" means for an exercise
// ---------------------------------------------------------------------------

/** Empty sets a strength exercise starts with when it has never been logged. */
export const DEFAULT_STRENGTH_SETS = 3;

export type LastLogged = { session: WorkoutSession; exercise: WorkoutExercise };

/** Completed sessions, newest first — filtered into a new array, so the caller's order is untouched. */
const completedNewestFirst = (sessions: WorkoutSession[]): WorkoutSession[] =>
  sessions.filter((session) => session.isCompleted).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

const hasCountedSet = (exercise: WorkoutExercise): boolean => exercise.sets.some((set) => isSetCounted(exercise, set));

/**
 * Most recent completed session in which the exercise has at least one counted
 * set. The "Last …" hint and the starting set count both read this, so they
 * always point at the same session.
 */
export const findLastLogged = (sessions: WorkoutSession[], exerciseId: number): LastLogged | null => {
  const id = Number(exerciseId);
  for (const session of completedNewestFirst(sessions)) {
    const exercise = session.exercises.find((e) => Number(e.exerciseId) === id && hasCountedSet(e));
    if (exercise) return { session, exercise };
  }
  return null;
};

/**
 * `findLastLogged` for every exercise in one pass, keyed by exercise id — for views
 * that look up many exercises on every render (the active session).
 */
export const lastLoggedByExercise = (sessions: WorkoutSession[]): Map<number, LastLogged> => {
  const index = new Map<number, LastLogged>();
  for (const session of completedNewestFirst(sessions)) {
    for (const exercise of session.exercises) {
      const id = Number(exercise.exerciseId);
      if (!index.has(id) && hasCountedSet(exercise)) index.set(id, { session, exercise });
    }
  }
  return index;
};

/** Empty sets a strength exercise starts with: as many as were counted last time, else DEFAULT_STRENGTH_SETS. */
export const startingSetCount = (sessions: WorkoutSession[], exerciseId: number): number => {
  const last = findLastLogged(sessions, exerciseId);
  if (!last) return DEFAULT_STRENGTH_SETS;
  return last.exercise.sets.filter((set) => isSetCounted(last.exercise, set)).length;
};
