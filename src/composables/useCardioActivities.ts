import type { WorkoutExercise, WorkoutSession } from "@/types/workout";
import { isCardioExercise, isSetCounted, setDuration, setDistance } from "./useSetMetrics";
import { startOfIsoWeek, getIsoWeekNumber } from "./useWeekStats";

/**
 * Cardio seen as activities rather than sets: one activity is one cardio
 * exercise in one completed session — a football match, a run, an interval
 * workout — and its sets are the rounds within it. This is the shape every
 * cardio statistic is built from, so session details, the exercise page and
 * the stats page agree on what "an activity" and "a record" mean.
 */

export interface CardioRound {
  seconds: number;
  metres: number;
}

export interface CardioActivity {
  /** Stable identity: one exercise within one session. */
  key: string;
  sessionId: string;
  sessionName: string;
  date: Date;
  exerciseId: number;
  name: string;
  seconds: number;
  metres: number;
  rounds: CardioRound[];
  note: string | null;
}

export interface CardioWeek {
  weekStart: Date;
  weekNumber: number;
  seconds: number;
  metres: number;
  activities: number;
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------

/** Counted rounds of one cardio exercise, with totals. */
export const summarizeCardioExercise = (exercise: WorkoutExercise): { seconds: number; metres: number; rounds: CardioRound[] } => {
  const rounds: CardioRound[] = [];
  exercise.sets?.forEach((set) => {
    if (!isSetCounted(exercise, set)) return;
    rounds.push({ seconds: setDuration(exercise, set), metres: setDistance(exercise, set) });
  });
  return {
    seconds: rounds.reduce((sum, r) => sum + r.seconds, 0),
    metres: rounds.reduce((sum, r) => sum + r.metres, 0),
    rounds,
  };
};

/** Every cardio activity in completed sessions, newest first. */
export const collectCardioActivities = (sessions: WorkoutSession[]): CardioActivity[] => {
  const activities: CardioActivity[] = [];

  sessions.forEach((session) => {
    if (!session.isCompleted) return;
    session.exercises?.forEach((exercise) => {
      if (!isCardioExercise(exercise)) return;
      const summary = summarizeCardioExercise(exercise);
      if (summary.rounds.length === 0) return;

      activities.push({
        key: `${session.id}:${exercise.exerciseId}`,
        sessionId: session.id,
        sessionName: session.templateName,
        date: new Date(session.date),
        exerciseId: Number(exercise.exerciseId),
        name: exercise.name,
        ...summary,
        note: exercise.note?.trim() || null,
      });
    });
  });

  return activities.sort((a, b) => b.date.getTime() - a.date.getTime());
};

/**
 * Accumulated time for totals: "45 min", "3 hr 5 min". A single activity reads
 * better as a clock ("1:32:10"); a week's or a year's worth doesn't.
 */
export const formatTotalTime = (seconds: number): string => {
  const totalMinutes = Math.round(Math.max(0, seconds) / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
};

// ---------------------------------------------------------------------------
// Weeks and records
// ---------------------------------------------------------------------------

/**
 * The `count` ISO weeks ending with the week of `endDate`, oldest first —
 * including empty weeks, so a gap in training shows as a gap in the chart.
 */
export const cardioWeeks = (activities: CardioActivity[], endDate: Date, count = 12): CardioWeek[] => {
  const byWeek = new Map<number, CardioWeek>();
  const end = startOfIsoWeek(endDate);

  for (let i = count - 1; i >= 0; i--) {
    const weekStart = new Date(end);
    weekStart.setDate(weekStart.getDate() - i * 7);
    byWeek.set(weekStart.getTime(), { weekStart, weekNumber: getIsoWeekNumber(weekStart), seconds: 0, metres: 0, activities: 0 });
  }

  activities.forEach((activity) => {
    const week = byWeek.get(startOfIsoWeek(activity.date).getTime());
    if (!week) return;
    week.seconds += activity.seconds;
    week.metres += activity.metres;
    week.activities += 1;
  });

  return [...byWeek.values()];
};

export interface CardioRecords {
  longest: CardioActivity | null;
  bestWeek: { weekStart: Date; weekNumber: number; seconds: number } | null;
}

export const cardioRecords = (activities: CardioActivity[]): CardioRecords => {
  let longest: CardioActivity | null = null;
  const weekSeconds = new Map<number, number>();

  activities.forEach((activity) => {
    if (!longest || activity.seconds > longest.seconds) longest = activity;

    const week = startOfIsoWeek(activity.date).getTime();
    weekSeconds.set(week, (weekSeconds.get(week) ?? 0) + activity.seconds);
  });

  let bestWeek: CardioRecords["bestWeek"] = null;
  weekSeconds.forEach((seconds, week) => {
    if (!bestWeek || seconds > bestWeek.seconds) {
      const weekStart = new Date(week);
      bestWeek = { weekStart, weekNumber: getIsoWeekNumber(weekStart), seconds };
    }
  });

  return { longest, bestWeek };
};
