/**
 * Pure rules for achievements: the list, and the first session each one was met
 * after. An achievement is earned once it's saved on a session, so these rules
 * only decide when it's first met.
 */

import type { UnitPreferences } from "@/types/workout";
import { MI_TO_M } from "./unitFormat";

export type LevelAchievementTier = "common" | "uncommon" | "rare" | "epic" | "legendary";

// One-time rewards, so they are worth a lot more than a session.
// The tier follows how long it takes: under a month, 1–4 months, 4–12 months,
// 1–2½ years, longer. One-off feats (a long run, a fast pace) by how hard they are.
// Legendary is one whole level once levels stop growing (16 000 XP from level 30 in levelRules).
export const LEVEL_ACHIEVEMENT_XP: Record<LevelAchievementTier, number> = {
  common: 1000,
  uncommon: 2000,
  rare: 4000,
  epic: 8000,
  legendary: 16000,
};

/** What one counted session added, oldest first. */
export type LevelAchievementFacts = {
  sessionId: string;
  date: Date;
  /** Session minutes, capped as for XP. */
  minutes: number;
  strengthSets: number;
  reps: number;
  /** Load × reps, as `setVolume`. */
  volumeKg: number;
  /** Reps in the ranges 1–5, 6–12 and 13+. */
  repsByRange: { strength: number; hypertrophy: number; endurance: number };
  setsByGroup: Record<string, number>;
  exerciseIds: number[];
  oneRepMaxExerciseIds: number[];
  cardioSets: number;
  cardioSeconds: number;
  cardioMetres: number;
  longestRoundMetres: number;
  longestRoundSeconds: number;
  /** Fastest round of at least 1 000 m. */
  bestRoundPaceSecPerKm: number | null;
  records: number;
  /** This session made its week's goals met. */
  goalWeekMet: boolean;
  /** The session streak when this session reached its week's count; 0 otherwise. */
  streakReached: number;
};

export type LevelAchievementEarned = {
  id: string;
  sessionId: string;
  date: Date;
};

export type LevelAchievementSaved = {
  id: string;
  xp: number;
  earnedAt: Date;
  sessionId: string;
};

export type LevelAchievementVisibility = {
  hasGoals: boolean;
  hasCardio: boolean;
};

export type LevelAchievement = {
  id: string;
  icon: string;
  title: string;
  description: string;
  tier: LevelAchievementTier;
  /** What it gave when earned, or what it would give. */
  xp: number;
  isEarned: boolean;
  earnedAt: Date | null;
  sessionId: string | null;
};

/** Everything counted so far, summed over the facts. */
type LevelAchievementTotals = {
  sessions: number;
  minutes: number;
  longestSessionMinutes: number;
  strengthSets: number;
  reps: number;
  volumeKg: number;
  repsByRange: { strength: number; hypertrophy: number; endurance: number };
  setsByGroup: Record<string, number>;
  exerciseIds: Set<number>;
  oneRepMaxExerciseIds: Set<number>;
  months: Set<string>;
  morningSessions: number;
  nightSessions: number;
  cardioSets: number;
  cardioSessions: number;
  cardioSeconds: number;
  cardioMetres: number;
  longestRoundMetres: number;
  longestRoundSeconds: number;
  bestRoundPaceSecPerKm: number | null;
  records: number;
  goalWeeksMet: number;
  bestStreak: number;
};

/** “always” shows for everyone; “goals” and “cardio” only for users who have them, or once earned. */
type LevelAchievementGroup = "always" | "goals" | "cardio";

type LevelAchievementCheck = (totals: LevelAchievementTotals) => boolean;

/** A round threshold in lbs or mi, used when that's the preferred unit. Same id and XP. */
type LevelAchievementImperial = {
  unit: "lbs" | "mi";
  title: string;
  description: string;
  isMet: LevelAchievementCheck;
};

type LevelAchievementDefinition = {
  id: string;
  icon: string;
  title: string;
  description: string;
  tier: LevelAchievementTier;
  group: LevelAchievementGroup;
  isMet: LevelAchievementCheck;
  imperial?: LevelAchievementImperial;
};

/** What the user sees and is judged by: the metric or the imperial variant. */
type LevelAchievementVariant = {
  title: string;
  description: string;
  isMet: LevelAchievementCheck;
};

/** The share badges can't be taken on a first session. */
const MIN_SHARE_REPS = 500;

const repShare = (totals: LevelAchievementTotals, reps: number): number => {
  const { strength, hypertrophy, endurance } = totals.repsByRange;
  const total = strength + hypertrophy + endurance;

  if (total < MIN_SHARE_REPS) {
    return 0;
  }

  return Math.round((reps / total) * 100);
};

const isBalanced = (totals: LevelAchievementTotals): boolean => {
  if (totals.reps < MIN_SHARE_REPS) {
    return false;
  }

  const groupSets = Object.values(totals.setsByGroup).filter((sets) => sets > 0);
  const totalSets = groupSets.reduce((sum, sets) => sum + sets, 0);
  if (groupSets.length < 3 || totalSets === 0) {
    return false;
  }

  const shares = groupSets.map((sets) => Math.round((sets / totalSets) * 100));
  const topShare = Math.max(...shares);
  const groupsAbove15 = shares.filter((share) => share >= 15).length;

  return topShare <= 40 && groupsAbove15 >= 3;
};

const hasPaceUnder = (totals: LevelAchievementTotals, secPerKm: number): boolean => {
  return totals.bestRoundPaceSecPerKm !== null && totals.bestRoundPaceSecPerKm <= secPerKm;
};

/**
 * In whole seconds per mile, as the pace is shown: a mile typed as 10:00 is stored
 * as 1 609 m, which is a hair over 10:00 per mi unrounded.
 */
const hasPaceUnderPerMile = (totals: LevelAchievementTotals, secPerMile: number): boolean => {
  if (totals.bestRoundPaceSecPerKm === null) {
    return false;
  }

  const paceSecPerMile = Math.round((totals.bestRoundPaceSecPerKm * MI_TO_M) / 1000);
  return paceSecPerMile <= secPerMile;
};

// ---------------------------------------------------------------------------
// The list, in the order it's shown
// ---------------------------------------------------------------------------

const DEFINITIONS: LevelAchievementDefinition[] = [
  // Sessions
  {
    id: "first-workout",
    icon: "🎬",
    title: "First session",
    description: "Completed your first session.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.sessions >= 1,
  },
  {
    id: "workouts-10",
    icon: "🔟",
    title: "10 sessions",
    description: "Completed 10 sessions.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.sessions >= 10,
  },
  {
    id: "workouts-50",
    icon: "🏅",
    title: "50 sessions",
    description: "Completed 50 sessions.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.sessions >= 50,
  },
  {
    id: "workouts-100",
    icon: "🥇",
    title: "100 sessions",
    description: "Completed 100 sessions.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.sessions >= 100,
  },
  {
    id: "workouts-250",
    icon: "🏆",
    title: "250 sessions",
    description: "Completed 250 sessions.",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.sessions >= 250,
  },
  {
    id: "workouts-500",
    icon: "💯",
    title: "500 sessions",
    description: "Completed 500 sessions.",
    tier: "legendary",
    group: "always",
    isMet: (totals) => totals.sessions >= 500,
  },

  // Weekly goal and streak
  {
    id: "weeks-met-1",
    icon: "🎯",
    title: "First weekly goal",
    description: "Met your weekly goal for the first time.",
    tier: "common",
    group: "goals",
    isMet: (totals) => totals.goalWeeksMet >= 1,
  },
  {
    id: "weeks-met-10",
    icon: "📅",
    title: "10 weekly goals",
    description: "Met your weekly goal 10 times.",
    tier: "uncommon",
    group: "goals",
    isMet: (totals) => totals.goalWeeksMet >= 10,
  },
  {
    id: "weeks-met-25",
    icon: "🗓️",
    title: "25 weekly goals",
    description: "Met your weekly goal 25 times.",
    tier: "rare",
    group: "goals",
    isMet: (totals) => totals.goalWeeksMet >= 25,
  },
  {
    id: "weeks-met-52",
    icon: "🏆",
    title: "52 weekly goals",
    description: "Met your weekly goal 52 times.",
    tier: "epic",
    group: "goals",
    isMet: (totals) => totals.goalWeeksMet >= 52,
  },
  {
    id: "goal-streak-3",
    icon: "🔥",
    title: "3-week streak",
    description: "Completed all your sessions 3 weeks in a row.",
    tier: "common",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 3,
  },
  {
    id: "goal-streak-5",
    icon: "🔥",
    title: "5-week streak",
    description: "Completed all your sessions 5 weeks in a row.",
    tier: "uncommon",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 5,
  },
  {
    id: "goal-streak-10",
    icon: "⭐",
    title: "10-week streak",
    description: "Completed all your sessions 10 weeks in a row.",
    tier: "rare",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 10,
  },
  {
    id: "goal-streak-15",
    icon: "🌟",
    title: "15-week streak",
    description: "Completed all your sessions 15 weeks in a row.",
    tier: "rare",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 15,
  },
  {
    id: "goal-streak-30",
    icon: "💎",
    title: "30-week streak",
    description: "Completed all your sessions 30 weeks in a row.",
    tier: "epic",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 30,
  },

  // Records
  {
    id: "records-1",
    icon: "📈",
    title: "First record",
    description: "Beat your best result on an exercise.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.records >= 1,
  },
  {
    id: "records-10",
    icon: "📈",
    title: "10 records",
    description: "Beat your best result on an exercise 10 times.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.records >= 10,
  },
  {
    id: "records-50",
    icon: "🚀",
    title: "50 records",
    description: "Beat your best result on an exercise 50 times.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.records >= 50,
  },
  {
    id: "records-100",
    icon: "👑",
    title: "100 records",
    description: "Beat your best result on an exercise 100 times.",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.records >= 100,
  },

  // Time trained
  {
    id: "hours-10",
    icon: "⏳",
    title: "10 hours trained",
    description: "Trained 10 hours in total.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.minutes >= 600,
  },
  {
    id: "hours-50",
    icon: "⏳",
    title: "50 hours trained",
    description: "Trained 50 hours in total.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.minutes >= 3000,
  },
  {
    id: "hours-100",
    icon: "⌛",
    title: "100 hours trained",
    description: "Trained 100 hours in total.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.minutes >= 6000,
  },
  {
    id: "hours-250",
    icon: "🕰️",
    title: "250 hours trained",
    description: "Trained 250 hours in total.",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.minutes >= 15000,
  },
  {
    id: "marathon-session",
    icon: "⏰",
    title: "Marathon session",
    description: "A session that lasted over 2 hours.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.longestSessionMinutes >= 120,
  },
  {
    id: "morning-trainer",
    icon: "🌅",
    title: "Early bird",
    description: "5 sessions before 9 AM.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.morningSessions >= 5,
  },
  {
    id: "night-owl",
    icon: "🌙",
    title: "Night owl",
    description: "5 sessions after 8 PM.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.nightSessions >= 5,
  },
  {
    id: "consistency-champion",
    icon: "🎖️",
    title: "Consistency master",
    description: "Trained in 3 different months.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.months.size >= 3,
  },
  {
    id: "months-6",
    icon: "🗓️",
    title: "6 active months",
    description: "Trained in 6 different months.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.months.size >= 6,
  },
  {
    id: "months-12",
    icon: "🗓️",
    title: "12 active months",
    description: "Trained in 12 different months.",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.months.size >= 12,
  },

  // Strength. Sets and reps take the same steps, reps ×10 since a set is about 10 reps.
  {
    id: "sets-250",
    icon: "⚙️",
    title: "250 sets",
    description: "Completed 250 strength sets.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 250,
  },
  {
    id: "sets-500",
    icon: "⚙️",
    title: "500 sets",
    description: "Completed 500 strength sets.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 500,
  },
  {
    id: "sets-1000",
    icon: "⚙️",
    title: "1,000 sets",
    description: "Completed 1,000 strength sets.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 1000,
  },
  {
    id: "sets-2500",
    icon: "⚙️",
    title: "2,500 sets",
    description: "Completed 2,500 strength sets.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 2500,
  },
  {
    id: "sets-5000",
    icon: "🏭",
    title: "5,000 sets",
    description: "Completed 5,000 strength sets.",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 5000,
  },
  {
    id: "reps-2500",
    icon: "💪",
    title: "2,500 reps",
    description: "Completed 2,500 reps.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.reps >= 2500,
  },
  {
    id: "reps-5000",
    icon: "💪",
    title: "5,000 reps",
    description: "Completed 5,000 reps.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.reps >= 5000,
  },
  {
    id: "reps-10000",
    icon: "💪",
    title: "10,000 reps",
    description: "Completed 10,000 reps.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.reps >= 10000,
  },
  {
    id: "reps-25000",
    icon: "💪",
    title: "25,000 reps",
    description: "Completed 25,000 reps.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.reps >= 25000,
  },
  {
    id: "reps-50000",
    icon: "💪",
    title: "50,000 reps",
    description: "Completed 50,000 reps.",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.reps >= 50000,
  },
  {
    id: "volume-100k",
    icon: "🏗️",
    title: "100,000 kg total volume",
    description: "Lifted 100,000 kg in total.",
    tier: "common",
    group: "always",
    isMet: (totals) => Math.round(totals.volumeKg) >= 100000,
    imperial: {
      unit: "lbs",
      title: "250,000 lbs total volume",
      description: "Lifted 250,000 lbs in total.",
      isMet: (totals) => Math.round(totals.volumeKg) >= 113398,
    },
  },
  {
    id: "volume-250k",
    icon: "🏗️",
    title: "250,000 kg total volume",
    description: "Lifted 250,000 kg in total.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => Math.round(totals.volumeKg) >= 250000,
    imperial: {
      unit: "lbs",
      title: "500,000 lbs total volume",
      description: "Lifted 500,000 lbs in total.",
      isMet: (totals) => Math.round(totals.volumeKg) >= 226796,
    },
  },
  {
    id: "volume-500k",
    icon: "🏗️",
    title: "500,000 kg total volume",
    description: "Lifted 500,000 kg in total.",
    tier: "rare",
    group: "always",
    isMet: (totals) => Math.round(totals.volumeKg) >= 500000,
    imperial: {
      unit: "lbs",
      title: "1,000,000 lbs total volume",
      description: "Lifted 1,000,000 lbs in total.",
      isMet: (totals) => Math.round(totals.volumeKg) >= 453592,
    },
  },
  {
    id: "volume-1m",
    icon: "🏗️",
    title: "1,000,000 kg total volume",
    description: "Lifted 1,000,000 kg in total.",
    tier: "rare",
    group: "always",
    isMet: (totals) => Math.round(totals.volumeKg) >= 1000000,
    imperial: {
      unit: "lbs",
      title: "2,500,000 lbs total volume",
      description: "Lifted 2,500,000 lbs in total.",
      isMet: (totals) => Math.round(totals.volumeKg) >= 1133980,
    },
  },
  {
    id: "volume-2500k",
    icon: "🏗️",
    title: "2,500,000 kg total volume",
    description: "Lifted 2,500,000 kg in total.",
    tier: "epic",
    group: "always",
    isMet: (totals) => Math.round(totals.volumeKg) >= 2500000,
    imperial: {
      unit: "lbs",
      title: "5,000,000 lbs total volume",
      description: "Lifted 5,000,000 lbs in total.",
      isMet: (totals) => Math.round(totals.volumeKg) >= 2267961,
    },
  },
  {
    id: "volume-5m",
    icon: "🏆",
    title: "5,000,000 kg total volume",
    description: "Lifted 5,000,000 kg in total.",
    tier: "legendary",
    group: "always",
    isMet: (totals) => Math.round(totals.volumeKg) >= 5000000,
    imperial: {
      unit: "lbs",
      title: "10,000,000 lbs total volume",
      description: "Lifted 10,000,000 lbs in total.",
      isMet: (totals) => Math.round(totals.volumeKg) >= 4535923,
    },
  },
  {
    id: "1rm-1",
    icon: "🏋️",
    title: "1RM on 1 exercise",
    description: "Logged a 1-rep set.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.oneRepMaxExerciseIds.size >= 1,
  },
  {
    id: "1rm-3",
    icon: "🏋️",
    title: "1RM on 3 exercises",
    description: "Logged a 1-rep set on 3 different exercises.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.oneRepMaxExerciseIds.size >= 3,
  },
  {
    id: "1rm-5",
    icon: "💥",
    title: "1RM on 5 exercises",
    description: "Logged a 1-rep set on 5 different exercises.",
    tier: "rare",
    group: "always",
    isMet: (totals) => totals.oneRepMaxExerciseIds.size >= 5,
  },
  {
    id: "variety-10",
    icon: "🧩",
    title: "Variety 10+",
    description: "You've trained 10 different exercises.",
    tier: "common",
    group: "always",
    isMet: (totals) => totals.exerciseIds.size >= 10,
  },
  {
    id: "variety-20",
    icon: "🧩",
    title: "Variety 20+",
    description: "You've trained 20 different exercises.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => totals.exerciseIds.size >= 20,
  },
  {
    id: "balanced-training",
    icon: "⚖️",
    title: "Balanced training",
    description: "At least 15% of your sets on 3 muscle groups, none over 40%.",
    tier: "common",
    group: "always",
    isMet: isBalanced,
  },
  {
    id: "strength-focused",
    icon: "💪",
    title: "Strength focused",
    description: "At least half your reps in sets of 1–5 reps.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => repShare(totals, totals.repsByRange.strength) >= 50,
  },
  {
    id: "hypertrophy-expert",
    icon: "🎯",
    title: "Hypertrophy expert",
    description: "At least half your reps in sets of 6–12 reps.",
    tier: "common",
    group: "always",
    isMet: (totals) => repShare(totals, totals.repsByRange.hypertrophy) >= 50,
  },
  {
    id: "endurance-master",
    icon: "🏃",
    title: "Endurance master",
    description: "At least half your reps in sets of 13 reps or more.",
    tier: "uncommon",
    group: "always",
    isMet: (totals) => repShare(totals, totals.repsByRange.endurance) >= 50,
  },

  // Cardio
  {
    id: "cardio-first",
    icon: "🏃",
    title: "First cardio session",
    description: "Logged your first cardio activity.",
    tier: "common",
    group: "cardio",
    isMet: (totals) => totals.cardioSets >= 1,
  },
  {
    id: "cardio-10-sessions",
    icon: "👟",
    title: "10 cardio sessions",
    description: "Completed 10 sessions with cardio.",
    tier: "common",
    group: "cardio",
    isMet: (totals) => totals.cardioSessions >= 10,
  },
  {
    id: "cardio-minutes-60",
    icon: "⏱️",
    title: "1 hour of cardio",
    description: "60 minutes logged in total.",
    tier: "common",
    group: "cardio",
    isMet: (totals) => totals.cardioSeconds >= 60 * 60,
  },
  {
    id: "cardio-minutes-600",
    icon: "⏱️",
    title: "10 hours of cardio",
    description: "600 minutes logged in total.",
    tier: "uncommon",
    group: "cardio",
    isMet: (totals) => totals.cardioSeconds >= 600 * 60,
  },
  {
    id: "cardio-minutes-3000",
    icon: "⌛",
    title: "50 hours of cardio",
    description: "3,000 minutes logged in total.",
    tier: "rare",
    group: "cardio",
    isMet: (totals) => totals.cardioSeconds >= 3000 * 60,
  },
  {
    id: "cardio-km-10",
    icon: "📍",
    title: "10 km total",
    description: "10 km logged in total.",
    tier: "common",
    group: "cardio",
    isMet: (totals) => totals.cardioMetres >= 10000,
    imperial: {
      unit: "mi",
      title: "5 mi total",
      description: "5 mi logged in total.",
      isMet: (totals) => totals.cardioMetres >= 8046,
    },
  },
  {
    id: "cardio-km-100",
    icon: "🗺️",
    title: "100 km total",
    description: "100 km logged in total.",
    tier: "uncommon",
    group: "cardio",
    isMet: (totals) => totals.cardioMetres >= 100000,
    imperial: {
      unit: "mi",
      title: "50 mi total",
      description: "50 mi logged in total.",
      isMet: (totals) => totals.cardioMetres >= 80467,
    },
  },
  {
    id: "cardio-km-500",
    icon: "🧭",
    title: "500 km total",
    description: "500 km logged in total.",
    tier: "rare",
    group: "cardio",
    isMet: (totals) => totals.cardioMetres >= 500000,
    imperial: {
      unit: "mi",
      title: "250 mi total",
      description: "250 mi logged in total.",
      isMet: (totals) => totals.cardioMetres >= 402336,
    },
  },
  {
    id: "cardio-long-5k",
    icon: "🏅",
    title: "5 km in one go",
    description: "A single activity of 5 km or more.",
    tier: "common",
    group: "cardio",
    isMet: (totals) => totals.longestRoundMetres >= 5000,
  },
  {
    id: "cardio-long-10k",
    icon: "🥇",
    title: "10 km in one go",
    description: "A single activity of 10 km or more.",
    tier: "uncommon",
    group: "cardio",
    isMet: (totals) => totals.longestRoundMetres >= 10000,
  },
  {
    id: "cardio-half",
    icon: "🏔️",
    title: "Half marathon",
    description: "21.1 km in one go.",
    tier: "rare",
    group: "cardio",
    isMet: (totals) => totals.longestRoundMetres >= 21097,
  },
  {
    id: "cardio-marathon",
    icon: "🎽",
    title: "Marathon",
    description: "42.2 km in one go.",
    tier: "epic",
    group: "cardio",
    isMet: (totals) => totals.longestRoundMetres >= 42195,
  },
  {
    id: "cardio-long-hour",
    icon: "🕐",
    title: "Full hour",
    description: "A single activity of over an hour.",
    tier: "uncommon",
    group: "cardio",
    isMet: (totals) => totals.longestRoundSeconds >= 3600,
  },
  {
    id: "cardio-pace-6",
    icon: "💨",
    title: "Under 6:00 per km",
    description: "Held under 6:00 per km over an activity of at least 1 km.",
    tier: "common",
    group: "cardio",
    isMet: (totals) => hasPaceUnder(totals, 360),
    imperial: {
      unit: "mi",
      title: "Under 10:00 per mi",
      description: "Held under 10:00 per mi over an activity of at least 1 km.",
      isMet: (totals) => hasPaceUnderPerMile(totals, 600),
    },
  },
  {
    id: "cardio-pace-5",
    icon: "⚡",
    title: "Under 5:00 per km",
    description: "Held under 5:00 per km over an activity of at least 1 km.",
    tier: "uncommon",
    group: "cardio",
    isMet: (totals) => hasPaceUnder(totals, 300),
    imperial: {
      unit: "mi",
      title: "Under 8:00 per mi",
      description: "Held under 8:00 per mi over an activity of at least 1 km.",
      isMet: (totals) => hasPaceUnderPerMile(totals, 480),
    },
  },
  {
    id: "cardio-pace-4",
    icon: "🚀",
    title: "Under 4:00 per km",
    description: "Held under 4:00 per km over an activity of at least 1 km.",
    tier: "rare",
    group: "cardio",
    isMet: (totals) => hasPaceUnder(totals, 240),
    imperial: {
      unit: "mi",
      title: "Under 6:30 per mi",
      description: "Held under 6:30 per mi over an activity of at least 1 km.",
      isMet: (totals) => hasPaceUnderPerMile(totals, 390),
    },
  },
];

const DEFINITIONS_BY_ID = new Map(DEFINITIONS.map((definition) => [definition.id, definition]));

/** The imperial variant when its unit is the preferred one; else the metric one. */
const variantFor = (definition: LevelAchievementDefinition, units: UnitPreferences): LevelAchievementVariant => {
  const imperial = definition.imperial;
  const isImperialWeight = imperial?.unit === "lbs" && units.weight === "lbs";
  const isImperialDistance = imperial?.unit === "mi" && units.distance === "mi";

  if (imperial && (isImperialWeight || isImperialDistance)) {
    return imperial;
  }

  return definition;
};

/** Title and XP for an achievement id; null for ids no longer in the list. */
export const findLevelAchievement = (id: string, units: UnitPreferences): { title: string; icon: string; xp: number } | null => {
  const definition = DEFINITIONS_BY_ID.get(id);
  if (!definition) {
    return null;
  }

  return {
    title: variantFor(definition, units).title,
    icon: definition.icon,
    xp: LEVEL_ACHIEVEMENT_XP[definition.tier],
  };
};

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

const emptyTotals = (): LevelAchievementTotals => {
  return {
    sessions: 0,
    minutes: 0,
    longestSessionMinutes: 0,
    strengthSets: 0,
    reps: 0,
    volumeKg: 0,
    repsByRange: { strength: 0, hypertrophy: 0, endurance: 0 },
    setsByGroup: {},
    exerciseIds: new Set(),
    oneRepMaxExerciseIds: new Set(),
    months: new Set(),
    morningSessions: 0,
    nightSessions: 0,
    cardioSets: 0,
    cardioSessions: 0,
    cardioSeconds: 0,
    cardioMetres: 0,
    longestRoundMetres: 0,
    longestRoundSeconds: 0,
    bestRoundPaceSecPerKm: null,
    records: 0,
    goalWeeksMet: 0,
    bestStreak: 0,
  };
};

const addFacts = (totals: LevelAchievementTotals, facts: LevelAchievementFacts): void => {
  totals.sessions += 1;
  totals.minutes += facts.minutes;
  totals.longestSessionMinutes = Math.max(totals.longestSessionMinutes, facts.minutes);

  totals.strengthSets += facts.strengthSets;
  totals.reps += facts.reps;
  totals.volumeKg += facts.volumeKg;
  totals.repsByRange.strength += facts.repsByRange.strength;
  totals.repsByRange.hypertrophy += facts.repsByRange.hypertrophy;
  totals.repsByRange.endurance += facts.repsByRange.endurance;

  for (const [group, sets] of Object.entries(facts.setsByGroup)) {
    totals.setsByGroup[group] = (totals.setsByGroup[group] ?? 0) + sets;
  }

  facts.exerciseIds.forEach((id) => totals.exerciseIds.add(id));
  facts.oneRepMaxExerciseIds.forEach((id) => totals.oneRepMaxExerciseIds.add(id));

  // Local time: a session at 07:00 is a morning session wherever the phone is
  const hour = facts.date.getHours();
  totals.months.add(`${facts.date.getFullYear()}-${facts.date.getMonth()}`);
  if (hour >= 5 && hour < 9) {
    totals.morningSessions += 1;
  }
  if (hour >= 20 && hour <= 23) {
    totals.nightSessions += 1;
  }

  totals.cardioSets += facts.cardioSets;
  if (facts.cardioSets > 0) {
    totals.cardioSessions += 1;
  }
  totals.cardioSeconds += facts.cardioSeconds;
  totals.cardioMetres += facts.cardioMetres;
  totals.longestRoundMetres = Math.max(totals.longestRoundMetres, facts.longestRoundMetres);
  totals.longestRoundSeconds = Math.max(totals.longestRoundSeconds, facts.longestRoundSeconds);

  const pace = facts.bestRoundPaceSecPerKm;
  if (pace !== null && (totals.bestRoundPaceSecPerKm === null || pace < totals.bestRoundPaceSecPerKm)) {
    totals.bestRoundPaceSecPerKm = pace;
  }

  totals.records += facts.records;
  if (facts.goalWeekMet) {
    totals.goalWeeksMet += 1;
  }
  totals.bestStreak = Math.max(totals.bestStreak, facts.streakReached);
};

/** For each achievement met at some point, the first session it was met after, by the thresholds of `units`. */
export const evaluateLevelAchievements = (facts: LevelAchievementFacts[], units: UnitPreferences): LevelAchievementEarned[] => {
  const ordered = [...facts].sort((a, b) => a.date.getTime() - b.date.getTime());
  const totals = emptyTotals();
  const earned: LevelAchievementEarned[] = [];
  const earnedIds = new Set<string>();

  for (const sessionFacts of ordered) {
    addFacts(totals, sessionFacts);

    for (const definition of DEFINITIONS) {
      if (earnedIds.has(definition.id) || !variantFor(definition, units).isMet(totals)) {
        continue;
      }

      earnedIds.add(definition.id);
      earned.push({
        id: definition.id,
        sessionId: sessionFacts.sessionId,
        date: sessionFacts.date,
      });
    }
  }

  return earned;
};

/** The whole list for display: saved ones as earned, with the XP they gave, titled in `units`. */
export const getLevelAchievementList = (
  saved: LevelAchievementSaved[],
  visibility: LevelAchievementVisibility,
  units: UnitPreferences,
): LevelAchievement[] => {
  const savedById = new Map(saved.map((achievement) => [achievement.id, achievement]));
  const list: LevelAchievement[] = [];

  for (const definition of DEFINITIONS) {
    const earned = savedById.get(definition.id);

    const isVisible =
      earned !== undefined ||
      definition.group === "always" ||
      (definition.group === "goals" && visibility.hasGoals) ||
      (definition.group === "cardio" && visibility.hasCardio);

    if (!isVisible) {
      continue;
    }

    const variant = variantFor(definition, units);

    list.push({
      id: definition.id,
      icon: definition.icon,
      title: variant.title,
      description: variant.description,
      tier: definition.tier,
      xp: earned?.xp ?? LEVEL_ACHIEVEMENT_XP[definition.tier],
      isEarned: earned !== undefined,
      earnedAt: earned?.earnedAt ?? null,
      sessionId: earned?.sessionId ?? null,
    });
  }

  return list;
};
