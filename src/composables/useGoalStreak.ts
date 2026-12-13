import { computed } from "vue";
import { useHybridData } from "./useHybridData";
import { useTrainingGoals, type TrainingGoals } from "./useTrainingGoals";
import { startOfIsoWeek } from "./useWeekStats";
import { sessionHasCountedSets } from "./useSetMetrics";
import {
  addSessionToTally,
  emptyTally,
  CHAIN_LENGTH,
  evaluateWeek,
  goalsForWeek,
  isStreakWeekReached,
  nextMilestone as milestoneAfter,
  streakFromWeeks,
  streakWeekProgress,
  weekKeyOf,
} from "./goalStreak";

/** One week of the streak: its sessions and the goals it was judged by. */
type StreakWeek = {
  key: string;
  sessions: number;
  goals: TrainingGoals;
  isReached: boolean;
};

export type ThisWeekStreak = {
  sessions: number;
  target: number;
  isReached: boolean;
};

export interface ChainLink {
  key: string;
  approved: boolean;
  isCurrent: boolean;
  progress: number;
}

// The counting rules live in goalStreak; re-exported for WorkoutSession.vue.
export { addSessionToTally, emptyTally };

/**
 * The session streak — consecutive weeks with the planned number of sessions,
 * each week judged by the goals that applied to it — and this week's goal
 * tallies, which count the same way as `useWeekStats`.
 */
export const useGoalStreak = () => {
  const workoutData = useHybridData();
  const { goals, goalHistory } = useTrainingGoals();

  /** The goal tallies need muscle groups, so they wait for the exercise library. */
  const ready = computed(() => workoutData.exerciseIndex.value.size > 0);

  /** The streak only counts sessions, so the sessions read from the phone are enough. */
  const streakReady = computed(() => workoutData.localDataReady.value);

  const completedSessions = computed(() => workoutData.sessions.value.filter((session) => session.isCompleted));

  /** Week key → completed sessions with something logged. */
  const sessionCounts = computed(() => {
    const byWeek = new Map<string, number>();

    for (const session of completedSessions.value) {
      if (!sessionHasCountedSets(session)) {
        continue;
      }

      const key = weekKeyOf(new Date(session.date));
      byWeek.set(key, (byWeek.get(key) ?? 0) + 1);
    }

    return byWeek;
  });

  /** Every week from the first session (or at least a full chain back) to now, oldest first. */
  const weeks = computed(() => {
    const thisMonday = startOfIsoWeek(new Date());
    const currentKey = weekKeyOf(thisMonday);

    const first = new Date(thisMonday);
    first.setDate(first.getDate() - (CHAIN_LENGTH - 1) * 7);

    for (const key of sessionCounts.value.keys()) {
      const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
      const monday = new Date(year, month - 1, day);

      if (monday < first) {
        first.setTime(monday.getTime());
      }
    }

    const result: StreakWeek[] = [];
    for (const monday = first; monday <= thisMonday; monday.setDate(monday.getDate() + 7)) {
      const key = weekKeyOf(monday);
      const sessions = sessionCounts.value.get(key) ?? 0;
      const weekGoals = goalsForWeek(goalHistory.value, goals.value, key, currentKey);

      result.push({
        key,
        sessions,
        goals: weekGoals,
        isReached: isStreakWeekReached(sessions, weekGoals),
      });
    }

    return result;
  });

  const streak = computed(() => streakFromWeeks(weeks.value.map((week) => week.isReached)));
  const current = computed(() => streak.value.current);
  const best = computed(() => streak.value.best);
  const nextMilestone = computed(() => milestoneAfter(current.value));

  const chain = computed<ChainLink[]>(() => {
    const recent = weeks.value.slice(-CHAIN_LENGTH);

    return recent.map((week, i) => ({
      key: week.key,
      approved: week.isReached,
      isCurrent: i === recent.length - 1,
      progress: streakWeekProgress(week.sessions, week.goals),
    }));
  });

  const currentWeek = computed(() => weeks.value[weeks.value.length - 1]);

  const thisWeekStreak = computed<ThisWeekStreak>(() => {
    const week = currentWeek.value;

    return {
      sessions: week.sessions,
      target: week.goals.sessionsPerWeek,
      isReached: week.isReached,
    };
  });

  const thisWeekKey = computed(() => currentWeek.value.key);

  /** Completed sessions so far this week — the live session adds itself on top. */
  const thisWeekTally = computed(() => {
    const tally = emptyTally();
    const index = workoutData.exerciseIndex.value;

    for (const session of completedSessions.value) {
      const isThisWeek = weekKeyOf(new Date(session.date)) === thisWeekKey.value;
      if (isThisWeek) {
        addSessionToTally(tally, session, index);
      }
    }

    return tally;
  });

  /** This week's goals, judged against what the week holds so far. */
  const thisWeek = computed(() => evaluateWeek(thisWeekTally.value, goals.value));

  return { ready, streakReady, current, best, nextMilestone, chain, thisWeek, thisWeekKey, thisWeekTally, thisWeekStreak };
};
