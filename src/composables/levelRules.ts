import type { ExerciseIndexEntry } from "./useHybridData";
import type { TrainingGoals } from "./useTrainingGoals";
import type {
  UnitPreferences,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSessionXp,
  WorkoutSessionXpEntry,
  WorkoutSessionXpKind,
} from "@/types/workout";
import {
  addSessionToTally,
  CARDIO_TARGET_IDS,
  emptyTally,
  evaluateWeek,
  getWeekTargetLabel,
  goalsForThisWeek,
  goalsForWeek,
  isStreakWeekReached,
  nextWeekKey,
  weekKeyOf,
  type GoalHistoryEntry,
  type WeekTargetId,
} from "./goalStreak";
import { STRENGTH_MUSCLE_GROUP_IDS, sumMuscleGroupSets } from "../data/muscleGroups";
import {
  formatDuration,
  isCardioExercise,
  isSetCounted,
  sessionHasCountedSets,
  setDistance,
  setDuration,
  setProgressKg,
  setReps,
  setVolume,
  setsText,
} from "./useSetMetrics";
import { evaluateLevelAchievements, findLevelAchievement, type LevelAchievementFacts } from "./levelAchievements";
import { MI_TO_M, formatNumber, toDistanceUnit, toWeightUnit } from "./unitFormat";

/**
 * Pure rules for levels and XP: what a session earns when it's completed, and
 * the level curve. Type-only imports from Vue code keep this file runnable outside Vite.
 */

export const LEVEL_XP_RULES = {
  session: 100,
  perSessionMinute: 5,
  maxSessionMinutes: 180,
  perStrengthSet: 30,
  perCardioMinute: 10,
  maxCardioMinutes: 180,
  record: 100,
  perTargetMet: 250,
  perGoalSet: 75,
  /** A minute goal counts as one set per three minutes. */
  cardioMinutesPerGoalSet: 3,
  goalSetsPerKm: 2,
  /** Same as MIN_PACE_DISTANCE_M in useCardioActivities, which can't be imported here. */
  minPaceRecordMetres: 400,
} as const;

export type LevelProgress = {
  level: number;
  title: string;
  totalXp: number;
  xpIntoLevel: number;
  xpForLevel: number;
  xpToNext: number;
  /** How far into the level, 0–1. */
  share: number;
};

/** Everything a session's XP is judged against. */
export type LevelContext = {
  /** Every session, in any order; only completed ones are read. */
  sessions: WorkoutSession[];
  exerciseIndex: Map<number, ExerciseIndexEntry>;
  goalHistory: GoalHistoryEntry[];
  /** The goals saved in the settings; this week's goals follow from them, the history and `now`. */
  savedGoals: TrainingGoals;
  now: Date;
  /** Week key of the level start; achievements only count sessions from this week on. */
  levelStart: string;
  /** The preferred units when the session is scored; they pick the achievement thresholds. */
  units: UnitPreferences;
};

export type LevelEntryText = {
  title: string;
  detail: string;
  chip: string;
};

/** One line of XP from a session. */
export type LevelLedgerItem = {
  sessionId: string;
  date: Date;
  weekKey: string;
  entry: WorkoutSessionXpEntry;
};

/** Every line of XP, oldest first. */
export type LevelLedger = {
  items: LevelLedgerItem[];
  totalXp: number;
};

// ---------------------------------------------------------------------------
// Level curve
// ---------------------------------------------------------------------------

const LEVEL_TITLES = ["Beginner", "Regular", "Dedicated", "Experienced", "Veteran", "Legend"];

// From this level on, every level costs the same, so a level-up keeps coming at a steady pace
const FLAT_COST_FROM_LEVEL = 30;

/** XP from the start of `level` to the next one. */
export const getXpForNextLevel = (level: number): number => {
  const pricedLevel = Math.min(level, FLAT_COST_FROM_LEVEL);
  return 1000 + 500 * pricedLevel;
};

/** Total XP at which `level` starts. */
export const getXpAtLevelStart = (level: number): number => {
  if (level <= FLAT_COST_FROM_LEVEL) {
    return (level - 1) * (1000 + 250 * level);
  }

  const xpAtFlatStart = getXpAtLevelStart(FLAT_COST_FROM_LEVEL);
  const levelsAboveFlatStart = level - FLAT_COST_FROM_LEVEL;

  return xpAtFlatStart + levelsAboveFlatStart * getXpForNextLevel(FLAT_COST_FROM_LEVEL);
};

/** One title per ten levels. */
export const getLevelTitle = (level: number): string => {
  const band = Math.floor(level / 10);
  const lastBand = LEVEL_TITLES.length - 1;

  return LEVEL_TITLES[Math.min(band, lastBand)] ?? "Legend";
};

export const getLevelProgress = (totalXp: number): LevelProgress => {
  let level = 1;
  while (totalXp >= getXpAtLevelStart(level + 1)) {
    level += 1;
  }

  const xpIntoLevel = totalXp - getXpAtLevelStart(level);
  const xpForLevel = getXpForNextLevel(level);

  return {
    level,
    title: getLevelTitle(level),
    totalXp,
    xpIntoLevel,
    xpForLevel,
    xpToNext: xpForLevel - xpIntoLevel,
    share: xpIntoLevel / xpForLevel,
  };
};

/** The weekly goal in sets: strength sets, plus cardio minutes and km turned into sets. */
export const getGoalSets = (goals: TrainingGoals): number => {
  const strengthSets = sumMuscleGroupSets(goals.setsPerMuscleGroup);
  const cardioMinuteSets = goals.cardio.minutesPerWeek / LEVEL_XP_RULES.cardioMinutesPerGoalSet;
  const cardioKmSets = goals.cardio.kilometresPerWeek * LEVEL_XP_RULES.goalSetsPerKm;

  return strengthSets + cardioMinuteSets + cardioKmSets;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type XpEntryDetails = Partial<Pick<WorkoutSessionXpEntry, "name" | "amount" | "recordKind" | "achievementId">>;

const createXpEntry = (kind: WorkoutSessionXpKind, xp: number, details: XpEntryDetails = {}): WorkoutSessionXpEntry => {
  return {
    kind,
    name: details.name ?? "",
    amount: details.amount ?? 0,
    recordKind: details.recordKind ?? null,
    achievementId: details.achievementId ?? null,
    xp,
  };
};

const timeOf = (session: WorkoutSession): number => new Date(session.date).getTime();

const countedSetsOf = (exercise: WorkoutExercise) => {
  const sets = exercise.sets ?? [];
  return sets.filter((set) => isSetCounted(exercise, set));
};

/** ISO week number, Monday first. */
const isoWeekNumber = (date: Date): number => {
  const thursday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  thursday.setDate(thursday.getDate() + 3 - ((thursday.getDay() + 6) % 7));

  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  firstThursday.setDate(firstThursday.getDate() + 3 - ((firstThursday.getDay() + 6) % 7));

  const weeks = (thursday.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000);
  return 1 + Math.round(weeks);
};

// ---------------------------------------------------------------------------
// Showing up: the session, its minutes, and its sets or cardio minutes
// ---------------------------------------------------------------------------

const buildActivityEntries = (session: WorkoutSession): WorkoutSessionXpEntry[] => {
  const entries = [createXpEntry("session", LEVEL_XP_RULES.session)];

  const loggedMinutes = Math.round(Number(session.duration) || 0);
  const minutes = Math.min(loggedMinutes, LEVEL_XP_RULES.maxSessionMinutes);
  if (minutes > 0) {
    entries.push(createXpEntry("minutes", minutes * LEVEL_XP_RULES.perSessionMinute, { amount: minutes }));
  }

  let strengthSets = 0;
  let cardioSeconds = 0;

  for (const exercise of session.exercises ?? []) {
    const sets = countedSetsOf(exercise);

    if (isCardioExercise(exercise)) {
      cardioSeconds += sets.reduce((sum, set) => sum + setDuration(exercise, set), 0);
    } else {
      strengthSets += sets.length;
    }
  }

  if (strengthSets > 0) {
    entries.push(createXpEntry("strengthSets", strengthSets * LEVEL_XP_RULES.perStrengthSet, { amount: strengthSets }));
  }

  const cardioMinutes = Math.min(Math.round(cardioSeconds / 60), LEVEL_XP_RULES.maxCardioMinutes);
  if (cardioMinutes > 0) {
    entries.push(createXpEntry("cardioMinutes", cardioMinutes * LEVEL_XP_RULES.perCardioMinute, { amount: cardioMinutes }));
  }

  return entries;
};

// ---------------------------------------------------------------------------
// Records: beating an earlier result on the same exercise
// ---------------------------------------------------------------------------

/** One cardio exercise in one session: all its rounds together, and its fastest long-enough round. */
type CardioSummary = {
  seconds: number;
  metres: number;
  fastestPace: number | null;
};

type ExerciseBests = {
  strengthKg: Map<number, number>;
  cardio: Map<number, CardioSummary>;
};

type FoundRecord = Pick<WorkoutSessionXpEntry, "recordKind" | "amount">;

const summarizeCardio = (exercise: WorkoutExercise): CardioSummary => {
  const summary: CardioSummary = {
    seconds: 0,
    metres: 0,
    fastestPace: null,
  };

  for (const set of countedSetsOf(exercise)) {
    const seconds = setDuration(exercise, set);
    const metres = setDistance(exercise, set);

    summary.seconds += seconds;
    summary.metres += metres;

    const isPaceRound = metres >= LEVEL_XP_RULES.minPaceRecordMetres && seconds > 0;
    if (!isPaceRound) {
      continue;
    }

    const pace = (seconds / metres) * 1000;
    if (summary.fastestPace === null || pace < summary.fastestPace) {
      summary.fastestPace = pace;
    }
  }

  return summary;
};

const topKgOf = (exercise: WorkoutExercise): number => {
  const weights = countedSetsOf(exercise).map((set) => setProgressKg(exercise, set));
  return Math.max(0, ...weights);
};

const emptyBests = (): ExerciseBests => {
  return {
    strengthKg: new Map(),
    cardio: new Map(),
  };
};

/** Raises the bests with what `session` logged. */
const addSessionToBests = (bests: ExerciseBests, session: WorkoutSession): void => {
  for (const exercise of session.exercises ?? []) {
    const exerciseId = Number(exercise.exerciseId);
    if (!Number.isFinite(exerciseId)) {
      continue;
    }

    if (isCardioExercise(exercise)) {
      const summary = summarizeCardio(exercise);
      const best = bests.cardio.get(exerciseId);

      bests.cardio.set(exerciseId, {
        seconds: Math.max(best?.seconds ?? 0, summary.seconds),
        metres: Math.max(best?.metres ?? 0, summary.metres),
        fastestPace: fasterPace(best?.fastestPace ?? null, summary.fastestPace),
      });
      continue;
    }

    // As PR on the session page: only a weight above 0 is something to beat.
    const topKg = topKgOf(exercise);
    if (topKg > (bests.strengthKg.get(exerciseId) ?? 0)) {
      bests.strengthKg.set(exerciseId, topKg);
    }
  }
};

/** Best results per exercise over every completed session before `session`. */
const collectBestsBefore = (sessions: WorkoutSession[], session: WorkoutSession): ExerciseBests => {
  const bests = emptyBests();
  const sessionTime = timeOf(session);

  for (const other of sessions) {
    const isEarlier = other.isCompleted && other.id !== session.id && timeOf(other) < sessionTime;
    if (isEarlier) {
      addSessionToBests(bests, other);
    }
  }

  return bests;
};

const fasterPace = (a: number | null, b: number | null): number | null => {
  if (a === null) {
    return b;
  }
  if (b === null) {
    return a;
  }

  return Math.min(a, b);
};

/** Longer distance first, then longer time, then a faster round. A first time is never a record. */
const findCardioRecord = (summary: CardioSummary, previous: CardioSummary | undefined): FoundRecord | null => {
  if (!previous) {
    return null;
  }

  if (previous.metres > 0 && summary.metres > previous.metres) {
    return { recordKind: "distance", amount: summary.metres };
  }

  if (previous.seconds > 0 && summary.seconds > previous.seconds) {
    return { recordKind: "duration", amount: summary.seconds };
  }

  const isFasterRound = previous.fastestPace !== null && summary.fastestPace !== null && summary.fastestPace < previous.fastestPace;
  if (isFasterRound && summary.fastestPace !== null) {
    return { recordKind: "pace", amount: Math.round(summary.fastestPace) };
  }

  return null;
};

const findStrengthRecord = (exercise: WorkoutExercise, previousKg: number | undefined): FoundRecord | null => {
  const topKg = topKgOf(exercise);

  if (previousKg === undefined || topKg <= previousKg) {
    return null;
  }

  return { recordKind: "weight", amount: Math.round(topKg * 100) / 100 };
};

/** At most one record per exercise per session. */
const findRecordEntries = (session: WorkoutSession, bests: ExerciseBests): WorkoutSessionXpEntry[] => {
  const recordedIds = new Set<number>();
  const entries: WorkoutSessionXpEntry[] = [];

  for (const exercise of session.exercises ?? []) {
    const exerciseId = Number(exercise.exerciseId);
    if (!Number.isFinite(exerciseId) || recordedIds.has(exerciseId)) {
      continue;
    }

    const record = isCardioExercise(exercise)
      ? findCardioRecord(summarizeCardio(exercise), bests.cardio.get(exerciseId))
      : findStrengthRecord(exercise, bests.strengthKg.get(exerciseId));

    if (!record) {
      continue;
    }

    recordedIds.add(exerciseId);
    entries.push(createXpEntry("record", LEVEL_XP_RULES.record, { name: exercise.name, ...record }));
  }

  return entries;
};

const buildRecordEntries = (session: WorkoutSession, sessions: WorkoutSession[]): WorkoutSessionXpEntry[] => {
  const bests = collectBestsBefore(sessions, session);
  return findRecordEntries(session, bests);
};

// ---------------------------------------------------------------------------
// Weekly goal: each target, then the whole week, to the session that reaches it
// ---------------------------------------------------------------------------

type GoalTarget = {
  targetId: WeekTargetId;
  amount: number;
};

/** The goals week `key` is judged by. This week's come from the saved goals and the clock, never a cached copy. */
const goalsForContextWeek = (context: LevelContext, key: string): TrainingGoals => {
  const currentKey = weekKeyOf(context.now);
  const thisWeekGoals = goalsForThisWeek(context.goalHistory, context.savedGoals, currentKey);

  return goalsForWeek(context.goalHistory, thisWeekGoals, key, currentKey);
};

const listTargets = (goals: TrainingGoals): GoalTarget[] => {
  const targets: GoalTarget[] = [];

  for (const groupId of STRENGTH_MUSCLE_GROUP_IDS) {
    const sets = goals.setsPerMuscleGroup[groupId] ?? 0;
    if (sets > 0) {
      targets.push({ targetId: groupId, amount: sets });
    }
  }

  if (goals.cardio.minutesPerWeek > 0) {
    targets.push({ targetId: CARDIO_TARGET_IDS.minutes, amount: goals.cardio.minutesPerWeek });
  }

  if (goals.cardio.kilometresPerWeek > 0) {
    targets.push({ targetId: CARDIO_TARGET_IDS.km, amount: goals.cardio.kilometresPerWeek });
  }

  return targets;
};

const buildWeekGoalEntries = (session: WorkoutSession, context: LevelContext): WorkoutSessionXpEntry[] => {
  const sessionDate = new Date(session.date);
  const weekKey = weekKeyOf(sessionDate);
  const weekGoals = goalsForContextWeek(context, weekKey);

  const weekSessions = context.sessions.filter((other) => other.isCompleted && weekKeyOf(new Date(other.date)) === weekKey);

  // The week as it stood when this session ended
  const tally = emptyTally();
  for (const other of weekSessions) {
    if (timeOf(other) <= sessionDate.getTime()) {
      addSessionToTally(tally, other, context.exerciseIndex);
    }
  }

  const evaluation = evaluateWeek(tally, weekGoals);
  if (!evaluation.hasGoals) {
    return [];
  }

  // What the week's other sessions already hold is never given twice
  const savedElsewhere = weekSessions.filter((other) => other.id !== session.id).flatMap((other) => other.xp?.entries ?? []);
  // A target line keeps the target id in `name`
  const savedTargetIds = new Set(savedElsewhere.filter((entry) => entry.kind === "target").map((entry) => entry.name));
  const isWeekGoalSaved = savedElsewhere.some((entry) => entry.kind === "weekGoal");

  const unmetTargetIds = new Set<string>(evaluation.gaps.map((gap) => gap.targetId));
  const entries: WorkoutSessionXpEntry[] = [];

  for (const target of listTargets(weekGoals)) {
    const isNewlyMet = !unmetTargetIds.has(target.targetId) && !savedTargetIds.has(target.targetId);
    if (isNewlyMet) {
      const details = {
        name: target.targetId,
        amount: target.amount,
      };
      entries.push(createXpEntry("target", LEVEL_XP_RULES.perTargetMet, details));
    }
  }

  if (evaluation.approved && !isWeekGoalSaved) {
    const xp = Math.round(getGoalSets(weekGoals) * LEVEL_XP_RULES.perGoalSet);
    entries.push(createXpEntry("weekGoal", xp, { amount: isoWeekNumber(sessionDate) }));
  }

  return entries;
};

// ---------------------------------------------------------------------------
// Achievement facts: what each counted session added, from the level start on
// ---------------------------------------------------------------------------

type FactsFromHistory = Pick<LevelAchievementFacts, "records" | "goalWeekMet" | "streakReached">;

/** Completed sessions with something logged, oldest first. */
const listCountedSessions = (sessions: WorkoutSession[]): WorkoutSession[] => {
  const counted = sessions.filter((session) => session.isCompleted && sessionHasCountedSets(session));
  return counted.sort((a, b) => timeOf(a) - timeOf(b));
};

const isFromLevelStart = (session: WorkoutSession, levelStart: string): boolean => {
  return weekKeyOf(new Date(session.date)) >= levelStart;
};

/** Sessions per week key, keeping their order. */
const groupByWeek = (sessions: WorkoutSession[]): Map<string, WorkoutSession[]> => {
  const byWeek = new Map<string, WorkoutSession[]>();

  for (const session of sessions) {
    const key = weekKeyOf(new Date(session.date));
    const week = byWeek.get(key) ?? [];

    week.push(session);
    byWeek.set(key, week);
  }

  return byWeek;
};

/** Ids of the sessions that made their week's goals met. */
const findGoalWeekMetIds = (sessionsByWeek: Map<string, WorkoutSession[]>, context: LevelContext): Set<string> => {
  const metIds = new Set<string>();

  for (const [weekKey, weekSessions] of sessionsByWeek) {
    const weekGoals = goalsForContextWeek(context, weekKey);
    const tally = emptyTally();

    for (const session of weekSessions) {
      addSessionToTally(tally, session, context.exerciseIndex);

      if (evaluateWeek(tally, weekGoals).approved) {
        metIds.add(session.id);
        break;
      }
    }
  }

  return metIds;
};

/** Session id → the streak when that session reached its week's number of sessions. */
const findStreakReached = (sessions: WorkoutSession[], sessionsByWeek: Map<string, WorkoutSession[]>, context: LevelContext): Map<string, number> => {
  const streakBySession = new Map<string, number>();
  const first = sessions[0];
  const last = sessions[sessions.length - 1];
  if (!first || !last) {
    return streakBySession;
  }

  const lastKey = weekKeyOf(new Date(last.date));
  let streak = 0;

  // Every week in between, so a week without sessions breaks the streak
  for (let key = weekKeyOf(new Date(first.date)); key <= lastKey; key = nextWeekKey(key)) {
    const weekSessions = sessionsByWeek.get(key) ?? [];
    const weekGoals = goalsForContextWeek(context, key);

    if (!isStreakWeekReached(weekSessions.length, weekGoals)) {
      streak = 0;
      continue;
    }

    streak += 1;

    const reachingSession = weekSessions[weekGoals.sessionsPerWeek - 1];
    if (reachingSession) {
      streakBySession.set(reachingSession.id, streak);
    }
  }

  return streakBySession;
};

const buildSessionFacts = (session: WorkoutSession, index: Map<number, ExerciseIndexEntry>, fromHistory: FactsFromHistory): LevelAchievementFacts => {
  const facts: LevelAchievementFacts = {
    sessionId: session.id,
    date: new Date(session.date),
    minutes: Math.min(Math.round(Number(session.duration) || 0), LEVEL_XP_RULES.maxSessionMinutes),
    strengthSets: 0,
    reps: 0,
    volumeKg: 0,
    repsByRange: { strength: 0, hypertrophy: 0, endurance: 0 },
    setsByGroup: {},
    exerciseIds: [],
    oneRepMaxExerciseIds: [],
    cardioSets: 0,
    cardioSeconds: 0,
    cardioMetres: 0,
    longestRoundMetres: 0,
    longestRoundSeconds: 0,
    bestRoundPaceSecPerKm: null,
    ...fromHistory,
  };

  for (const exercise of session.exercises ?? []) {
    const sets = countedSetsOf(exercise);
    const exerciseId = Number(exercise.exerciseId);
    if (sets.length === 0) {
      continue;
    }

    if (Number.isFinite(exerciseId)) {
      facts.exerciseIds.push(exerciseId);
    }

    if (isCardioExercise(exercise)) {
      for (const set of sets) {
        const seconds = setDuration(exercise, set);
        const metres = setDistance(exercise, set);

        facts.cardioSets += 1;
        facts.cardioSeconds += seconds;
        facts.cardioMetres += metres;
        facts.longestRoundMetres = Math.max(facts.longestRoundMetres, metres);
        facts.longestRoundSeconds = Math.max(facts.longestRoundSeconds, seconds);

        // Pace badges only count rounds long enough for pace to mean anything
        if (metres >= 1000 && seconds > 0) {
          const pace = (seconds / metres) * 1000;
          facts.bestRoundPaceSecPerKm = Math.min(facts.bestRoundPaceSecPerKm ?? pace, pace);
        }
      }
      continue;
    }

    const group = index.get(exerciseId)?.category;

    for (const set of sets) {
      const reps = setReps(exercise, set);

      facts.strengthSets += 1;
      facts.reps += reps;
      facts.volumeKg += setVolume(exercise, set);

      if (reps <= 5) {
        facts.repsByRange.strength += reps;
      } else if (reps <= 12) {
        facts.repsByRange.hypertrophy += reps;
      } else {
        facts.repsByRange.endurance += reps;
      }

      if (group) {
        facts.setsByGroup[group] = (facts.setsByGroup[group] ?? 0) + 1;
      }

      if (reps === 1 && setProgressKg(exercise, set) > 0 && Number.isFinite(exerciseId)) {
        facts.oneRepMaxExerciseIds.push(exerciseId);
      }
    }
  }

  return facts;
};

/**
 * One entry of facts per counted session from the level start, oldest first.
 * Everyone starts over there, but a record still has to beat every earlier session.
 */
const buildLevelFacts = (context: LevelContext): LevelAchievementFacts[] => {
  const sessions = listCountedSessions(context.sessions);
  const sessionsFromStart = sessions.filter((session) => isFromLevelStart(session, context.levelStart));

  // Weeks met and the streak only count weeks from the start
  const sessionsByWeek = groupByWeek(sessionsFromStart);
  const goalWeekMetIds = findGoalWeekMetIds(sessionsByWeek, context);
  const streakBySession = findStreakReached(sessionsFromStart, sessionsByWeek, context);

  // Records in date order, each session against the bests before it
  const bests = emptyBests();
  const facts: LevelAchievementFacts[] = [];

  for (const session of sessions) {
    const records = findRecordEntries(session, bests).length;
    addSessionToBests(bests, session);

    if (!isFromLevelStart(session, context.levelStart)) {
      continue;
    }

    const fromHistory: FactsFromHistory = {
      records,
      goalWeekMet: goalWeekMetIds.has(session.id),
      streakReached: streakBySession.get(session.id) ?? 0,
    };
    facts.push(buildSessionFacts(session, context.exerciseIndex, fromHistory));
  }

  return facts;
};

/** Achievements met by the facts up to and including `sessionId`, minus those already saved. */
const buildAchievementEntries = (context: LevelContext, sessionId: string, savedAchievementIds: string[]): WorkoutSessionXpEntry[] => {
  const facts = buildLevelFacts(context);
  const position = facts.findIndex((sessionFacts) => sessionFacts.sessionId === sessionId);
  const factsSoFar = facts.slice(0, position + 1);

  const saved = new Set(savedAchievementIds);
  const entries: WorkoutSessionXpEntry[] = [];

  for (const achievement of evaluateLevelAchievements(factsSoFar, context.units)) {
    const definition = findLevelAchievement(achievement.id, context.units);
    if (!definition || saved.has(achievement.id)) {
      continue;
    }

    entries.push(createXpEntry("achievement", definition.xp, { name: definition.title, achievementId: achievement.id }));
  }

  return entries;
};

// ---------------------------------------------------------------------------
// A session's XP
// ---------------------------------------------------------------------------

/** What `sessionId` earned, given every other session's stored xp and the achievements saved elsewhere. */
export const buildSessionXp = (context: LevelContext, sessionId: string, savedAchievementIds: string[]): WorkoutSessionXp => {
  const session = context.sessions.find((candidate) => candidate.id === sessionId);

  // A session with nothing logged earns nothing
  if (!session || !session.isCompleted || !sessionHasCountedSets(session)) {
    return { version: 1, entries: [] };
  }

  const entries = [
    ...buildActivityEntries(session),
    ...buildRecordEntries(session, context.sessions),
    ...buildWeekGoalEntries(session, context),
    ...buildAchievementEntries(context, sessionId, savedAchievementIds),
  ];

  return { version: 1, entries };
};

// ---------------------------------------------------------------------------
// The total
// ---------------------------------------------------------------------------

/**
 * Every saved line of XP from the level start on. XP on an older session is left
 * out, so a start moved later can't be undone by a device that scored with the old one.
 */
export const buildLevelLedger = (sessions: WorkoutSession[], levelStart: string | null): LevelLedger => {
  const items: LevelLedgerItem[] = [];

  // Without a start nothing counts yet
  if (!levelStart) {
    return {
      items,
      totalXp: 0,
    };
  }

  for (const session of sessions) {
    const entries = session.xp?.entries;
    if (!session.isCompleted || !Array.isArray(entries) || !isFromLevelStart(session, levelStart)) {
      continue;
    }

    const date = new Date(session.date);
    for (const entry of entries) {
      items.push({ sessionId: session.id, date, weekKey: weekKeyOf(date), entry });
    }
  }

  items.sort((a, b) => a.date.getTime() - b.date.getTime());
  const totalXp = items.reduce((sum, item) => sum + item.entry.xp, 0);

  return { items, totalXp };
};

// ---------------------------------------------------------------------------
// What the level composables decide
// ---------------------------------------------------------------------------

/** What one session earned, and the level around it. */
export type SessionLevelXp = {
  entries: WorkoutSessionXpEntry[];
  xp: number;
  before: LevelProgress;
  after: LevelProgress;
};

export type LevelWeekXp = {
  weekKey: string;
  weekNumber: number;
  xp: number;
  isCurrent: boolean;
};

const entriesOf = (session: WorkoutSession): WorkoutSessionXpEntry[] => {
  const entries = session.xp?.entries;
  return Array.isArray(entries) ? entries : [];
};

const sumXp = (entries: WorkoutSessionXpEntry[]): number => {
  return entries.reduce((sum, entry) => sum + entry.xp, 0);
};

/** Completed sessions from the start week on that have no XP yet, oldest first. */
export const listUnscoredSessions = (sessions: WorkoutSession[], levelStart: string): WorkoutSession[] => {
  const unscored = sessions.filter((session) => {
    return session.isCompleted && isFromLevelStart(session, levelStart) && session.xp == null;
  });

  return unscored.sort((a, b) => timeOf(a) - timeOf(b));
};

/** Achievement ids saved on any session from the start but `exceptSessionId`. */
export const collectSavedAchievementIds = (sessions: WorkoutSession[], levelStart: string, exceptSessionId: string | null): string[] => {
  const ids = new Set<string>();

  for (const session of sessions) {
    if (session.id === exceptSessionId || !isFromLevelStart(session, levelStart)) {
      continue;
    }

    for (const entry of entriesOf(session)) {
      if (entry.achievementId) {
        ids.add(entry.achievementId);
      }
    }
  }

  return [...ids];
};

/** Null when the session has no saved XP lines. */
export const getSessionLevelXp = (ledger: LevelLedger, sessionId: string): SessionLevelXp | null => {
  const firstIndex = ledger.items.findIndex((item) => item.sessionId === sessionId);
  if (firstIndex === -1) {
    return null;
  }

  const entries = ledger.items.filter((item) => item.sessionId === sessionId).map((item) => item.entry);
  const itemsBefore = ledger.items.slice(0, firstIndex).map((item) => item.entry);

  const xp = sumXp(entries);
  const xpBefore = sumXp(itemsBefore);

  return {
    entries,
    xp,
    before: getLevelProgress(xpBefore),
    after: getLevelProgress(xpBefore + xp),
  };
};

/** The Monday a week key (“2026-12-07”) names, at local midnight. */
export const dateOfWeekKey = (key: string): Date => {
  const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
};

/** XP per week for the last `weekCount` weeks, the current one last. */
export const buildWeeklyXp = (ledger: LevelLedger, now: Date, weekCount: number): LevelWeekXp[] => {
  const xpByWeek = new Map<string, number>();

  for (const item of ledger.items) {
    xpByWeek.set(item.weekKey, (xpByWeek.get(item.weekKey) ?? 0) + item.entry.xp);
  }

  const currentKey = weekKeyOf(now);
  const firstDay = new Date(now);
  firstDay.setDate(firstDay.getDate() - (weekCount - 1) * 7);

  const weeks: LevelWeekXp[] = [];
  let key = weekKeyOf(firstDay);

  for (let i = 0; i < weekCount; i++) {
    weeks.push({
      weekKey: key,
      weekNumber: isoWeekNumber(dateOfWeekKey(key)),
      xp: xpByWeek.get(key) ?? 0,
      isCurrent: key === currentKey,
    });
    key = nextWeekKey(key);
  }

  return weeks;
};

/** Session XP since the start, per week, the current week included. */
export const getAverageWeekXp = (ledger: LevelLedger, levelStart: string, now: Date): number => {
  const currentKey = weekKeyOf(now);

  let weekCount = 0;
  for (let key = levelStart; key <= currentKey; key = nextWeekKey(key)) {
    weekCount += 1;
  }

  if (weekCount === 0) {
    return 0;
  }

  const entriesFromStart = ledger.items.filter((item) => item.weekKey >= levelStart).map((item) => item.entry);
  return Math.round(sumXp(entriesFromStart) / weekCount);
};

// ---------------------------------------------------------------------------
// Text for an entry, shared by the moment after a session and the session page
// ---------------------------------------------------------------------------

/** Amounts are saved in kg, metres and seconds per km; shown in `units`. */
const formatRecordAmount = (entry: WorkoutSessionXpEntry, units: UnitPreferences): string => {
  switch (entry.recordKind) {
    case "distance": {
      const distance = toDistanceUnit(entry.amount, units.distance);
      return `${formatNumber(distance, units, 1)} ${units.distance}`;
    }

    case "duration":
      return formatDuration(entry.amount);

    case "pace": {
      const unitKm = units.distance === "mi" ? MI_TO_M / 1000 : 1;
      return `${formatDuration(entry.amount * unitKm)} /${units.distance}`;
    }

    default: {
      const weight = toWeightUnit(entry.amount, units.weight);
      return `${formatNumber(weight, units, 1)} ${units.weight}`;
    }
  }
};

export const getLevelEntryText = (entry: WorkoutSessionXpEntry, units: UnitPreferences): LevelEntryText => {
  switch (entry.kind) {
    case "session":
      return { title: "Session completed", detail: "", chip: "Session" };

    case "minutes":
      return { title: "Time", detail: `${entry.amount} min`, chip: `${entry.amount} min` };

    case "strengthSets": {
      const sets = setsText(entry.amount);
      return { title: "Sets", detail: sets, chip: sets };
    }

    case "cardioMinutes":
      return { title: "Cardio", detail: `${entry.amount} min`, chip: `${entry.amount} min cardio` };

    case "record":
      return { title: entry.name, detail: formatRecordAmount(entry, units), chip: `PR ${entry.name}` };

    case "target": {
      const targetName = getWeekTargetLabel(entry.name);
      return { title: targetName, detail: "Goal met", chip: `${targetName} met` };
    }

    case "weekGoal":
      return { title: "Weekly goal met", detail: `Week ${entry.amount}`, chip: "Weekly goal met" };

    case "achievement": {
      const achievementTitle = getAchievementTitle(entry, units);
      return { title: achievementTitle, detail: "Achievement", chip: achievementTitle };
    }
  }
};

/** The title from the achievement list, in `units`; the saved name when the achievement is no longer there. */
export const getAchievementTitle = (entry: WorkoutSessionXpEntry, units: UnitPreferences): string => {
  const definition = findLevelAchievement(entry.achievementId ?? "", units);
  if (!definition) {
    return entry.name;
  }

  return definition.title;
};
