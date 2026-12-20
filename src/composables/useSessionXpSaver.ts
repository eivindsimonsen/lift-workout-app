import { watch } from "vue";
import { useHybridData } from "./useHybridData";
import { useTrainingGoals } from "./useTrainingGoals";
import { useLevelStart } from "./useLevelStart";
import { useUnits } from "./useUnits";
import { weekKeyOf } from "./goalStreak";
import { buildSessionXp, collectSavedAchievementIds, listUnscoredSessions, type LevelContext } from "./levelRules";
import type { WorkoutSession, WorkoutSessionXp } from "@/types/workout";

/**
 * Scores sessions: a session being completed gets its XP in the same save
 * (`getCompletionXp`), and a watcher fills in completed sessions that have none —
 * completed while something wasn't loaded, by an older app version, or on
 * another device. Saved XP is never recomputed.
 */

type SaverDependencies = {
  workoutData: ReturnType<typeof useHybridData>;
  trainingGoals: ReturnType<typeof useTrainingGoals>;
  levelStart: ReturnType<typeof useLevelStart>;
  units: ReturnType<typeof useUnits>;
};

let _dependencies: SaverDependencies | null = null;
let _isRunning = false;
let _hasPendingRun = false;

/** Every session, the exercise library, a level start (from this check or the last one), and the units (they pick the achievement thresholds). */
const isReadyToScore = (dependencies: SaverDependencies): boolean => {
  const { workoutData, levelStart, units } = dependencies;

  const hasUser = Boolean(workoutData.currentUser.value);
  const hasHistory = workoutData.localDataReady.value && workoutData.isSessionHistoryComplete.value;
  const hasLibrary = workoutData.exerciseIndex.value.size > 0;
  const hasStart = levelStart.levelStart.value !== null;
  const hasUnits = units.isUnitsKnown.value;

  return hasUser && hasHistory && hasLibrary && hasStart && hasUnits;
};

// Older sessions also wait for Supabase to confirm the start since the app started,
// so a start moved in the database is never scored with the old one
const isReadyToScoreOlder = (dependencies: SaverDependencies): boolean => {
  return isReadyToScore(dependencies) && dependencies.levelStart.isLevelStartConfirmed.value;
};

const buildContext = (dependencies: SaverDependencies, sessions: WorkoutSession[], levelStart: string): LevelContext => {
  return {
    sessions,
    exerciseIndex: dependencies.workoutData.exerciseIndex.value,
    goalHistory: dependencies.trainingGoals.goalHistory.value,
    savedGoals: dependencies.trainingGoals.savedGoals.value,
    now: new Date(),
    levelStart,
    units: dependencies.units.units.value,
  };
};

const scoreSession = (dependencies: SaverDependencies, sessions: WorkoutSession[], sessionId: string, levelStart: string): WorkoutSessionXp => {
  const savedAchievementIds = collectSavedAchievementIds(sessions, levelStart, sessionId);
  const context = buildContext(dependencies, sessions, levelStart);

  return buildSessionXp(context, sessionId, savedAchievementIds);
};

/** XP for a session being completed now; null when something isn't loaded yet or the week is before the start. */
export const getCompletionXp = (completed: WorkoutSession): WorkoutSessionXp | null => {
  const dependencies = _dependencies;
  if (!dependencies || !isReadyToScore(dependencies)) {
    return null;
  }

  const levelStart = dependencies.levelStart.levelStart.value;
  if (!levelStart) {
    return null;
  }

  const isBeforeStart = weekKeyOf(new Date(completed.date)) < levelStart;
  if (isBeforeStart) {
    return null;
  }

  // The session as it will be saved, in place of the copy that is still active
  const sessions = dependencies.workoutData.sessions.value.map((session) => (session.id === completed.id ? completed : session));

  return scoreSession(dependencies, sessions, completed.id, levelStart);
};

/** Scores unscored sessions one at a time, oldest first, so each sees the XP saved before it. */
const scoreUnscoredSessions = async (dependencies: SaverDependencies) => {
  if (_isRunning) {
    _hasPendingRun = true;
    return;
  }
  _isRunning = true;

  try {
    do {
      _hasPendingRun = false;

      const levelStart = dependencies.levelStart.levelStart.value;
      if (!isReadyToScoreOlder(dependencies) || !levelStart) {
        break;
      }

      const unscored = listUnscoredSessions(dependencies.workoutData.sessions.value, levelStart);

      for (const { id } of unscored) {
        // The start moved meanwhile: start over with the new one
        if (dependencies.levelStart.levelStart.value !== levelStart) {
          _hasPendingRun = true;
          break;
        }

        // Signed out, or the session changed meanwhile
        const sessions = dependencies.workoutData.sessions.value;
        const session = sessions.find((candidate) => candidate.id === id);
        if (!isReadyToScoreOlder(dependencies) || !session || !session.isCompleted || session.xp != null) {
          continue;
        }

        const xp = scoreSession(dependencies, sessions, id, levelStart);
        await dependencies.workoutData.updateWorkoutSessionOffline(id, { xp });
      }
    } while (_hasPendingRun);
  } catch (e) {
    // Tried again when the sessions or the readiness change
    console.warn("⚠️ Kunne ikke lagre XP for en økt:", e);
  } finally {
    _isRunning = false;
  }
};

/** Starts the watcher once; call from App.vue. */
export const useSessionXpSaver = () => {
  if (_dependencies) {
    return;
  }

  const dependencies: SaverDependencies = {
    workoutData: useHybridData(),
    trainingGoals: useTrainingGoals(),
    levelStart: useLevelStart(),
    units: useUnits(),
  };
  _dependencies = dependencies;

  // Ids of the sessions waiting for XP; empty until everything is loaded
  const unscoredIds = () => {
    const levelStart = dependencies.levelStart.levelStart.value;
    if (!isReadyToScoreOlder(dependencies) || !levelStart) {
      return "";
    }

    const unscored = listUnscoredSessions(dependencies.workoutData.sessions.value, levelStart);
    return unscored.map((session) => session.id).join("|");
  };

  watch(
    unscoredIds,
    (ids) => {
      if (ids) {
        void scoreUnscoredSessions(dependencies);
      }
    },
    { immediate: true },
  );
};
