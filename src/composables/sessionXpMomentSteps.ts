import type { WorkoutSessionXpEntry } from "@/types/workout";
import type { LevelAchievement } from "./levelAchievements";

/**
 * The steps of the moment after a session: the XP is counted chip by chip, then
 * achievement by achievement. Pure, so it can be checked without the app.
 */

export type SessionXpMomentStep =
  | {
      kind: "chip";
      entry: WorkoutSessionXpEntry;
      xp: number;
    }
  | {
      kind: "achievement";
      achievement: LevelAchievement;
      xp: number;
    };

export type SessionXpMomentPacing = {
  chipCountMs: number;
  chipPauseMs: number;
  achievementCountMs: number;
  achievementPauseMs: number;
};

// Each chip and achievement is counted, then held for a moment. Each group has a
// cap, so a session with many of them doesn't drag on.
const CHIP_COUNT_MS = 420;
const CHIP_PAUSE_MS = 160;
const CHIPS_MAX_MS = 3500;

const ACHIEVEMENT_COUNT_MS = 650;
const ACHIEVEMENT_PAUSE_MS = 700;
const ACHIEVEMENTS_MAX_MS = 6000;

/** Chips first, then achievements, each in saved order. An achievement no longer in the list has no card, so it's no step. */
export const buildSessionXpMomentSteps = (entries: WorkoutSessionXpEntry[], achievements: LevelAchievement[]): SessionXpMomentStep[] => {
  const achievementById = new Map(achievements.map((achievement) => [achievement.id, achievement]));

  const chipSteps: SessionXpMomentStep[] = [];
  const achievementSteps: SessionXpMomentStep[] = [];

  for (const entry of entries) {
    if (entry.kind !== "achievement") {
      chipSteps.push({
        kind: "chip",
        entry,
        xp: entry.xp,
      });
      continue;
    }

    const achievement = achievementById.get(entry.achievementId ?? "");
    if (!achievement) {
      continue;
    }

    achievementSteps.push({
      kind: "achievement",
      achievement,
      xp: entry.xp,
    });
  }

  return [...chipSteps, ...achievementSteps];
};

/** The share of the usual pace a group gets, so it stays within its cap. */
const getPaceShare = (count: number, stepMs: number, maxMs: number): number => {
  if (count === 0) {
    return 1;
  }

  return Math.min(1, maxMs / (count * stepMs));
};

/**
 * How far a count has come after `elapsedMs` of `countMs`, eased out, from 0 to 1.
 * An animation frame can be stamped a little before the count started, so time
 * before the start counts as 0 and never pulls the count below where it began.
 */
export const getCountShare = (elapsedMs: number, countMs: number): number => {
  if (countMs <= 0) {
    return 1;
  }

  const timeShare = Math.min(Math.max(elapsedMs / countMs, 0), 1);

  return 1 - Math.pow(1 - timeShare, 3);
};

export const getSessionXpMomentPacing = (chipCount: number, achievementCount: number): SessionXpMomentPacing => {
  const chipShare = getPaceShare(chipCount, CHIP_COUNT_MS + CHIP_PAUSE_MS, CHIPS_MAX_MS);
  const achievementShare = getPaceShare(achievementCount, ACHIEVEMENT_COUNT_MS + ACHIEVEMENT_PAUSE_MS, ACHIEVEMENTS_MAX_MS);

  return {
    chipCountMs: CHIP_COUNT_MS * chipShare,
    chipPauseMs: CHIP_PAUSE_MS * chipShare,
    achievementCountMs: ACHIEVEMENT_COUNT_MS * achievementShare,
    achievementPauseMs: ACHIEVEMENT_PAUSE_MS * achievementShare,
  };
};
