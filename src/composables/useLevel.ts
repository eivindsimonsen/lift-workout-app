import { computed } from "vue";
import { useHybridData } from "./useHybridData";
import { useTrainingGoals } from "./useTrainingGoals";
import { useLevelStart } from "./useLevelStart";
import { useUnits } from "./useUnits";
import { isCardioExercise, isSetCounted } from "./useSetMetrics";
import {
  buildLevelLedger,
  buildWeeklyXp,
  getAverageWeekXp,
  getLevelProgress,
  getSessionLevelXp,
  type LevelWeekXp,
  type SessionLevelXp,
} from "./levelRules";
import { getLevelAchievementList, type LevelAchievement, type LevelAchievementSaved } from "./levelAchievements";

/** What one session earned, with the achievements it unlocked. */
export type LevelSessionXp = SessionLevelXp & {
  achievements: LevelAchievement[];
};

export type { LevelWeekXp };

/** Weeks in the “XP per week” chart, the current one included. */
const CHART_WEEKS = 12;

/**
 * Levels for the views: the total, the level, the achievements and XP per week —
 * all read from the XP saved on the sessions, never recomputed.
 */
export const useLevel = () => {
  const workoutData = useHybridData();
  const { hasGoals } = useTrainingGoals();
  const { levelStart } = useLevelStart();
  const { units } = useUnits();

  /** The sessions are read and the start is known; until then views show placeholders. */
  const ready = computed(() => workoutData.localDataReady.value && levelStart.value !== null);

  const ledger = computed(() => buildLevelLedger(workoutData.sessions.value, levelStart.value));

  const progress = computed(() => getLevelProgress(ledger.value.totalXp));

  const savedAchievements = computed<LevelAchievementSaved[]>(() => {
    const saved: LevelAchievementSaved[] = [];

    for (const item of ledger.value.items) {
      const { kind, achievementId, xp } = item.entry;
      if (kind !== "achievement" || !achievementId) {
        continue;
      }

      saved.push({
        id: achievementId,
        xp,
        earnedAt: item.date,
        sessionId: item.sessionId,
      });
    }

    return saved;
  });

  const hasCardio = computed(() => {
    return workoutData.sessions.value.some((session) => {
      if (!session.isCompleted) {
        return false;
      }

      return session.exercises.some((exercise) => {
        return isCardioExercise(exercise) && exercise.sets.some((set) => isSetCounted(exercise, set));
      });
    });
  });

  const achievements = computed(() => {
    const visibility = {
      hasGoals: hasGoals.value,
      hasCardio: hasCardio.value,
    };

    return getLevelAchievementList(savedAchievements.value, visibility, units.value);
  });

  const weeklyXp = computed(() => buildWeeklyXp(ledger.value, new Date(), CHART_WEEKS));

  const thisWeekXp = computed(() => {
    const currentWeek = weeklyXp.value[weeklyXp.value.length - 1];
    return currentWeek?.xp ?? 0;
  });

  const averageWeekXp = computed(() => {
    if (!levelStart.value) {
      return 0;
    }

    return getAverageWeekXp(ledger.value, levelStart.value, new Date());
  });

  /** Null when the session has no saved XP (from before the start, or not scored yet). */
  const getSessionXp = (sessionId: string): LevelSessionXp | null => {
    const sessionXp = getSessionLevelXp(ledger.value, sessionId);
    if (!sessionXp) {
      return null;
    }

    const achievementIds = new Set(sessionXp.entries.map((entry) => entry.achievementId));
    const sessionAchievements = achievements.value.filter((achievement) => achievementIds.has(achievement.id));

    return {
      ...sessionXp,
      achievements: sessionAchievements,
    };
  };

  return {
    ready,
    progress,
    achievements,
    levelStart,
    weeklyXp,
    thisWeekXp,
    averageWeekXp,
    getSessionXp,
  };
};
