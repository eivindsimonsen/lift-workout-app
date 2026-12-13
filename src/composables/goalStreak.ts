import type { TrainingGoals } from "./useTrainingGoals";
import type { ExerciseIndexEntry } from "./useHybridData";
import type { WorkoutSession } from "@/types/workout";
import { isCardioExercise, isSetCounted, setDistance, setDuration } from "./useSetMetrics";

/**
 * Pure rules for the weekly goals and the session streak: a week counts for the
 * streak when it has the planned number of sessions. Type-only imports from Vue
 * code keep this file runnable outside Vite.
 */

// Same as CARDIO_GROUP_NAME in useTrainingGoals, which can't be imported here.
const CARDIO_GROUP_NAME = "Kondisjon";

export const STREAK_MILESTONES = [3, 5, 10, 15, 30] as const;

/** Weeks shown in the chain on the home card, current week included. */
export const CHAIN_LENGTH = 10;

/** Goals that applied from the week starting `from` (Monday, "YYYY-MM-DD", local time). */
export interface GoalHistoryEntry {
  from: string;
  goals: TrainingGoals;
}

/** What a week contained, in the units the goals are set in. */
export interface WeekTally {
  setsByGroup: Record<string, number>;
  cardioSeconds: number;
  cardioMetres: number;
}

export type GoalGapKind = "strength" | "minutes" | "km";

/** A target the week hasn't reached yet. */
export interface GoalGap {
  name: string;
  kind: GoalGapKind;
  done: number;
  target: number;
  remaining: number;
}

export interface WeekEvaluation {
  hasGoals: boolean;
  approved: boolean;
  /** Mean of each target's progress, capped at 1 per target — 1 exactly when approved. */
  progress: number;
  gaps: GoalGap[];
  groupsMet: number;
  groupsTotal: number;
  remainingSets: number;
}

/** Key for the ISO week containing `date`: its Monday, formatted from local time. */
export const weekKeyOf = (date: Date): string => {
  const d = new Date(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  // Local getters, not toISOString — UTC would shift the date near midnight.
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Key for the week after the week `key`. */
export const nextWeekKey = (key: string): string => {
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);

  const nextMonday = new Date(year, month - 1, day);
  nextMonday.setDate(nextMonday.getDate() + 7);

  return weekKeyOf(nextMonday);
};

/** Milliseconds from `now` until next Monday at local midnight, when the week key changes. */
export const msUntilNextWeek = (now: Date): number => {
  const [year = 0, month = 1, day = 1] = nextWeekKey(weekKeyOf(now)).split("-").map(Number);
  const nextMonday = new Date(year, month - 1, day);

  return nextMonday.getTime() - now.getTime();
};

const hasAnyTarget = (goals: TrainingGoals): boolean =>
  goals.planId !== "none" &&
  (Object.values(goals.setsPerMuscleGroup).some((n) => n > 0) || goals.cardio.minutesPerWeek > 0 || goals.cardio.kilometresPerWeek > 0);

/** The streak needs a number of sessions per week; without one there is no streak. */
export const hasStreakTarget = (goals: TrainingGoals): boolean => {
  return goals.planId !== "none" && goals.sessionsPerWeek > 0;
};

/** True when `sessions` completed sessions reach the week's planned number. */
export const isStreakWeekReached = (sessions: number, goals: TrainingGoals): boolean => {
  if (!hasStreakTarget(goals)) {
    return false;
  }

  return sessions >= goals.sessionsPerWeek;
};

/** How far a week is towards its planned sessions, 0–1. */
export const streakWeekProgress = (sessions: number, goals: TrainingGoals): number => {
  if (!hasStreakTarget(goals)) {
    return 0;
  }

  return Math.min(1, sessions / goals.sessionsPerWeek);
};

/** Any weekly goal at all: a target or a number of sessions. */
const hasAnyGoal = (goals: TrainingGoals): boolean => {
  return hasAnyTarget(goals) || hasStreakTarget(goals);
};

/** A week with nothing in it yet. */
export const emptyTally = (): WeekTally => {
  return {
    setsByGroup: {},
    cardioSeconds: 0,
    cardioMetres: 0,
  };
};

/** Adds a session's counted sets to `tally` — the one counting rule the goals, XP and the live session share. */
export const addSessionToTally = (tally: WeekTally, session: Pick<WorkoutSession, "exercises">, index: Map<number, ExerciseIndexEntry>): void => {
  const exercises = session.exercises ?? [];

  for (const exercise of exercises) {
    const isCardio = isCardioExercise(exercise);
    const category = isCardio ? null : index.get(Number(exercise.exerciseId))?.category;
    const sets = exercise.sets ?? [];

    for (const set of sets) {
      if (!isSetCounted(exercise, set)) {
        continue;
      }

      tally.cardioSeconds += setDuration(exercise, set);
      tally.cardioMetres += setDistance(exercise, set);

      if (category && category !== CARDIO_GROUP_NAME) {
        tally.setsByGroup[category] = (tally.setsByGroup[category] ?? 0) + 1;
      }
    }
  }
};

/**
 * The goals a week is judged by. The current week always uses the goals the app
 * shows — history can lag if another client saved goals without it. Weeks
 * before the first entry use the oldest one.
 */
export const goalsForWeek = (history: GoalHistoryEntry[], current: TrainingGoals, key: string, currentKey: string): TrainingGoals => {
  if (history.length === 0 || key >= currentKey) return current;
  let match = history[0];
  for (const entry of history) {
    if (entry.from <= key) match = entry;
  }
  return match.goals;
};

/**
 * History after saving `next` in week `key`. The first save also records the
 * goals in force until now, so raising a target can't re-judge older weeks.
 */
export const appendGoalHistory = (history: GoalHistoryEntry[], previous: TrainingGoals, next: TrainingGoals, key: string): GoalHistoryEntry[] => {
  const base = history.length === 0 && hasAnyGoal(previous) ? [{ from: "0000-01-01", goals: previous }] : history;
  return [...base.filter((e) => e.from !== key), { from: key, goals: next }].sort((a, b) => a.from.localeCompare(b.from));
};

/** Goals for week `key` from the history alone: the latest entry from `key` or before, else the oldest. */
export const goalsFromHistory = (history: GoalHistoryEntry[], key: string): TrainingGoals | null => {
  const sorted = [...history].sort((a, b) => a.from.localeCompare(b.from));
  const [oldest] = sorted;
  if (!oldest) {
    return null;
  }

  let match = oldest;
  for (const entry of sorted) {
    if (entry.from <= key) {
      match = entry;
    }
  }

  return match.goals;
};

/** This week's goals: the saved ones, unless saved goals wait for a later week. */
export const goalsForThisWeek = (history: GoalHistoryEntry[], saved: TrainingGoals, currentKey: string): TrainingGoals => {
  const hasPendingGoals = history.some((entry) => entry.from > currentKey);
  if (!hasPendingGoals) {
    return saved;
  }

  return goalsFromHistory(history, currentKey) ?? saved;
};

/**
 * History after saving `next` in week `currentKey`. Once the week has a session
 * its goals are locked and `next` starts next Monday — except the first goals
 * ever, and a session count turned on from 0, which apply at once.
 */
export const planGoalSave = (
  history: GoalHistoryEntry[],
  previous: TrainingGoals,
  next: TrainingGoals,
  currentKey: string,
  hasTrainedThisWeek: boolean,
): GoalHistoryEntry[] => {
  const isLocked = hasTrainedThisWeek && hasAnyGoal(previous);
  if (!isLocked) {
    // Goals saved earlier for next week would otherwise replace these on Monday
    const withoutPending = history.filter((entry) => entry.from <= currentKey);
    return appendGoalHistory(withoutPending, previous, next, currentKey);
  }

  const planned = appendGoalHistory(history, previous, next, nextWeekKey(currentKey));

  const isTurningOnStreak = previous.sessionsPerWeek === 0 && next.sessionsPerWeek > 0;
  if (!isTurningOnStreak) {
    return planned;
  }

  const thisWeek: TrainingGoals = {
    ...previous,
    sessionsPerWeek: next.sessionsPerWeek,
  };

  return appendGoalHistory(planned, previous, thisWeek, currentKey);
};

// Same rounding as cardioGoalProgress in useWeekStats, so every view agrees.
const toMinutes = (seconds: number): number => Math.round(seconds / 60);
const toKm = (metres: number): number => Math.round(metres / 100) / 10;

/** Names of the cardio targets, as they appear in gaps and goal rows. */
export const CARDIO_ROW_NAMES = { minutes: "Kondisjon", km: "Distanse" } as const;

export const evaluateWeek = (tally: WeekTally, goals: TrainingGoals): WeekEvaluation => {
  const hasGoals = hasAnyTarget(goals);
  const gaps: GoalGap[] = [];
  const ratios: number[] = [];
  let groupsMet = 0;
  let groupsTotal = 0;

  if (hasGoals) {
    for (const [name, target] of Object.entries(goals.setsPerMuscleGroup)) {
      if (target <= 0) continue;
      const done = tally.setsByGroup[name] ?? 0;
      groupsTotal += 1;
      ratios.push(Math.min(1, done / target));
      if (done >= target) groupsMet += 1;
      else gaps.push({ name, kind: "strength", done, target, remaining: target - done });
    }

    const cardio: [GoalGapKind, string, number, number][] = [
      ["minutes", CARDIO_ROW_NAMES.minutes, toMinutes(tally.cardioSeconds), goals.cardio.minutesPerWeek],
      ["km", CARDIO_ROW_NAMES.km, toKm(tally.cardioMetres), goals.cardio.kilometresPerWeek],
    ];
    for (const [kind, name, done, target] of cardio) {
      if (target <= 0) continue;
      ratios.push(Math.min(1, done / target));
      if (done < target) gaps.push({ name, kind, done, target, remaining: Math.round((target - done) * 10) / 10 });
    }
  }

  return {
    hasGoals,
    approved: hasGoals && gaps.length === 0,
    progress: ratios.length > 0 ? ratios.reduce((sum, r) => sum + r, 0) / ratios.length : 0,
    gaps,
    groupsMet,
    groupsTotal,
    remainingSets: gaps.reduce((sum, gap) => (gap.kind === "strength" ? sum + gap.remaining : sum), 0),
  };
};

/** One bar in the active session: what the week had before it, and what it adds. */
export interface SessionGoalRow {
  name: string;
  kind: GoalGapKind;
  before: number;
  today: number;
  target: number;
  met: boolean;
  /** Parts of the bar, capped so the two never pass the target together. */
  beforeShare: number;
  todayShare: number;
}

/**
 * Goal rows for the groups a session trains (`groups`, in session order) plus
 * cardio when the session has any. Whether a row is met comes from
 * `evaluateWeek` on the combined week, so it matches the home card.
 */
export const sessionGoalRows = (before: WeekTally, today: WeekTally, groups: string[], hasCardio: boolean, goals: TrainingGoals): SessionGoalRow[] => {
  if (!hasAnyTarget(goals)) return [];

  const sum: WeekTally = {
    setsByGroup: { ...before.setsByGroup },
    cardioSeconds: before.cardioSeconds + today.cardioSeconds,
    cardioMetres: before.cardioMetres + today.cardioMetres,
  };
  for (const [name, n] of Object.entries(today.setsByGroup)) sum.setsByGroup[name] = (sum.setsByGroup[name] ?? 0) + n;
  const gaps = evaluateWeek(sum, goals).gaps;

  const row = (name: string, kind: GoalGapKind, done: number, total: number, target: number): SessionGoalRow => {
    const beforeShare = Math.min(done, target) / target;
    return {
      name,
      kind,
      before: done,
      today: Math.round((total - done) * 10) / 10,
      target,
      met: !gaps.some((gap) => gap.kind === kind && gap.name === name),
      beforeShare,
      todayShare: Math.min(total, target) / target - beforeShare,
    };
  };

  const rows = groups
    .filter((name) => (goals.setsPerMuscleGroup[name] ?? 0) > 0)
    .map((name) => {
      const done = before.setsByGroup[name] ?? 0;
      return row(name, "strength", done, done + (today.setsByGroup[name] ?? 0), goals.setsPerMuscleGroup[name]);
    });

  if (hasCardio && goals.cardio.minutesPerWeek > 0) {
    rows.push(row(CARDIO_ROW_NAMES.minutes, "minutes", toMinutes(before.cardioSeconds), toMinutes(sum.cardioSeconds), goals.cardio.minutesPerWeek));
  }
  if (hasCardio && goals.cardio.kilometresPerWeek > 0) {
    rows.push(row(CARDIO_ROW_NAMES.km, "km", toKm(before.cardioMetres), toKm(sum.cardioMetres), goals.cardio.kilometresPerWeek));
  }
  return rows;
};

/**
 * `approved` runs oldest → newest and ends with the current week, which only
 * adds to the streak — a week still in progress can't break it.
 */
export const streakFromWeeks = (approved: boolean[]): { current: number; best: number } => {
  let best = 0;
  let run = 0;
  for (const ok of approved) {
    run = ok ? run + 1 : 0;
    best = Math.max(best, run);
  }

  let current = 0;
  const start = approved[approved.length - 1] ? approved.length - 1 : approved.length - 2;
  for (let i = start; i >= 0 && approved[i]; i--) current += 1;

  return { current, best };
};

export const nextMilestone = (streak: number): number | null => STREAK_MILESTONES.find((m) => m > streak) ?? null;
