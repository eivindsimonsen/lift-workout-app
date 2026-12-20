import type { TrainingGoals } from "./useTrainingGoals";
import type { ExerciseIndexEntry } from "./useHybridData";
import type { WorkoutSession } from "@/types/workout";
import { isCardioExercise, isSetCounted, setDistance, setDuration } from "./useSetMetrics";
import {
  CARDIO_MUSCLE_GROUP_ID,
  getMuscleGroupColor,
  getMuscleGroupLabel,
  isStrengthMuscleGroupId,
  STRENGTH_MUSCLE_GROUP_IDS,
  sumMuscleGroupSets,
  type MuscleGroupSets,
  type StrengthMuscleGroupId,
} from "../data/muscleGroups";

/**
 * Pure rules for the weekly goals and the session streak: a week counts for the
 * streak when it has the planned number of sessions. Type-only imports from Vue
 * code keep this file runnable outside Vite.
 */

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
  setsByGroup: MuscleGroupSets;
  cardioSeconds: number;
  cardioMetres: number;
}

export type GoalGapKind = "strength" | "minutes" | "km";

/** A weekly target: a strength group's sets, or the cardio minutes or km. */
export type WeekTargetId = StrengthMuscleGroupId | "cardioMinutes" | "cardioKm";

export const CARDIO_TARGET_IDS = { minutes: "cardioMinutes", km: "cardioKm" } as const;

/** Name of a target; anything unknown (XP lines saved before 18_) is returned as it is. */
export const getWeekTargetLabel = (targetId: string): string => {
  if (targetId === CARDIO_TARGET_IDS.minutes) {
    return getMuscleGroupLabel(CARDIO_MUSCLE_GROUP_ID);
  }

  if (targetId === CARDIO_TARGET_IDS.km) {
    return "Distance";
  }

  if (isStrengthMuscleGroupId(targetId)) {
    return getMuscleGroupLabel(targetId);
  }

  return targetId;
};

export const getWeekTargetColor = (targetId: WeekTargetId): string => {
  if (isStrengthMuscleGroupId(targetId)) {
    return getMuscleGroupColor(targetId);
  }

  return getMuscleGroupColor(CARDIO_MUSCLE_GROUP_ID);
};

/** A target the week hasn't reached yet. */
export interface GoalGap {
  targetId: WeekTargetId;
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
  (sumMuscleGroupSets(goals.setsPerMuscleGroup) > 0 || goals.cardio.minutesPerWeek > 0 || goals.cardio.kilometresPerWeek > 0);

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

      if (isStrengthMuscleGroupId(category)) {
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

export const evaluateWeek = (tally: WeekTally, goals: TrainingGoals): WeekEvaluation => {
  const hasGoals = hasAnyTarget(goals);
  const gaps: GoalGap[] = [];
  const ratios: number[] = [];
  let groupsMet = 0;
  let groupsTotal = 0;

  if (hasGoals) {
    for (const groupId of STRENGTH_MUSCLE_GROUP_IDS) {
      const target = goals.setsPerMuscleGroup[groupId] ?? 0;
      if (target <= 0) {
        continue;
      }

      const done = tally.setsByGroup[groupId] ?? 0;
      groupsTotal += 1;
      ratios.push(Math.min(1, done / target));

      if (done >= target) {
        groupsMet += 1;
      } else {
        gaps.push({ targetId: groupId, kind: "strength", done, target, remaining: target - done });
      }
    }

    const cardio: [GoalGapKind, WeekTargetId, number, number][] = [
      ["minutes", CARDIO_TARGET_IDS.minutes, toMinutes(tally.cardioSeconds), goals.cardio.minutesPerWeek],
      ["km", CARDIO_TARGET_IDS.km, toKm(tally.cardioMetres), goals.cardio.kilometresPerWeek],
    ];
    for (const [kind, targetId, done, target] of cardio) {
      if (target <= 0) continue;
      ratios.push(Math.min(1, done / target));
      if (done < target) gaps.push({ targetId, kind, done, target, remaining: Math.round((target - done) * 10) / 10 });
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
  targetId: WeekTargetId;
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
export const sessionGoalRows = (
  before: WeekTally,
  today: WeekTally,
  groups: StrengthMuscleGroupId[],
  hasCardio: boolean,
  goals: TrainingGoals,
): SessionGoalRow[] => {
  if (!hasAnyTarget(goals)) return [];

  const sum: WeekTally = {
    setsByGroup: { ...before.setsByGroup },
    cardioSeconds: before.cardioSeconds + today.cardioSeconds,
    cardioMetres: before.cardioMetres + today.cardioMetres,
  };
  for (const groupId of STRENGTH_MUSCLE_GROUP_IDS) {
    const todaySets = today.setsByGroup[groupId];
    if (todaySets !== undefined) {
      sum.setsByGroup[groupId] = (sum.setsByGroup[groupId] ?? 0) + todaySets;
    }
  }
  const gaps = evaluateWeek(sum, goals).gaps;

  const row = (targetId: WeekTargetId, kind: GoalGapKind, done: number, total: number, target: number): SessionGoalRow => {
    const beforeShare = Math.min(done, target) / target;
    return {
      targetId,
      kind,
      before: done,
      today: Math.round((total - done) * 10) / 10,
      target,
      met: !gaps.some((gap) => gap.kind === kind && gap.targetId === targetId),
      beforeShare,
      todayShare: Math.min(total, target) / target - beforeShare,
    };
  };

  const rows: SessionGoalRow[] = [];
  for (const groupId of groups) {
    const target = goals.setsPerMuscleGroup[groupId] ?? 0;
    if (target <= 0) {
      continue;
    }

    const done = before.setsByGroup[groupId] ?? 0;
    const total = done + (today.setsByGroup[groupId] ?? 0);
    rows.push(row(groupId, "strength", done, total, target));
  }

  if (hasCardio && goals.cardio.minutesPerWeek > 0) {
    rows.push(row(CARDIO_TARGET_IDS.minutes, "minutes", toMinutes(before.cardioSeconds), toMinutes(sum.cardioSeconds), goals.cardio.minutesPerWeek));
  }
  if (hasCardio && goals.cardio.kilometresPerWeek > 0) {
    rows.push(row(CARDIO_TARGET_IDS.km, "km", toKm(before.cardioMetres), toKm(sum.cardioMetres), goals.cardio.kilometresPerWeek));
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
