/**
 * Pure rules for achievements: the list, and the first session each one was met
 * after. An achievement is earned once it's saved on a session, so these rules
 * only decide when it's first met.
 */

export type LevelAchievementTier = "easy" | "medium" | "hard" | "epic" | "legendary";

// One-time rewards, so they are worth a lot more than a session.
// The tier follows how long it takes: under a month, 1–4 months, 4–12 months,
// 1–2½ years, longer. One-off feats (a long run, a fast pace) by how hard they are.
export const LEVEL_ACHIEVEMENT_XP: Record<LevelAchievementTier, number> = {
  easy: 500,
  medium: 1000,
  hard: 2500,
  epic: 5000,
  legendary: 10000,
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

/** «always» shows for everyone; «goals» and «cardio» only for users who have them, or once earned. */
type LevelAchievementGroup = "always" | "goals" | "cardio";

type LevelAchievementDefinition = {
  id: string;
  icon: string;
  title: string;
  description: string;
  tier: LevelAchievementTier;
  group: LevelAchievementGroup;
  isMet: (totals: LevelAchievementTotals) => boolean;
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

// ---------------------------------------------------------------------------
// The list, in the order it's shown
// ---------------------------------------------------------------------------

const DEFINITIONS: LevelAchievementDefinition[] = [
  // Sessions
  {
    id: "first-workout",
    icon: "🎬",
    title: "Første økt",
    description: "Du fullførte din første økt!",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.sessions >= 1,
  },
  {
    id: "workouts-10",
    icon: "🔟",
    title: "10 økter",
    description: "To-sifret antall økter!",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.sessions >= 10,
  },
  {
    id: "workouts-50",
    icon: "🏅",
    title: "50 økter",
    description: "Solid mengde arbeid!",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.sessions >= 50,
  },
  {
    id: "workouts-100",
    icon: "🥇",
    title: "100 økter",
    description: "Tresifret — imponerende!",
    tier: "hard",
    group: "always",
    isMet: (totals) => totals.sessions >= 100,
  },
  {
    id: "workouts-250",
    icon: "🏆",
    title: "250 økter",
    description: "Kvart tusen økter!",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.sessions >= 250,
  },
  {
    id: "workouts-500",
    icon: "💯",
    title: "500 økter",
    description: "Fem hundre økter. Hatten av.",
    tier: "legendary",
    group: "always",
    isMet: (totals) => totals.sessions >= 500,
  },

  // Weekly goal and streak
  {
    id: "weeks-met-1",
    icon: "🎯",
    title: "Første ukesmål",
    description: "Ukesmålet nådd for første gang.",
    tier: "easy",
    group: "goals",
    isMet: (totals) => totals.goalWeeksMet >= 1,
  },
  {
    id: "weeks-met-10",
    icon: "📅",
    title: "10 ukesmål",
    description: "Ukesmålet nådd ti uker totalt.",
    tier: "medium",
    group: "goals",
    isMet: (totals) => totals.goalWeeksMet >= 10,
  },
  {
    id: "weeks-met-25",
    icon: "🗓️",
    title: "25 ukesmål",
    description: "Tjuefem uker med målet nådd.",
    tier: "hard",
    group: "goals",
    isMet: (totals) => totals.goalWeeksMet >= 25,
  },
  {
    id: "weeks-met-52",
    icon: "🏆",
    title: "52 ukesmål",
    description: "Et helt års uker med målet nådd.",
    tier: "epic",
    group: "goals",
    isMet: (totals) => totals.goalWeeksMet >= 52,
  },
  {
    id: "goal-streak-3",
    icon: "🔥",
    title: "3 uker på rad",
    description: "Alle øktene fullført tre uker på rad.",
    tier: "medium",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 3,
  },
  {
    id: "goal-streak-5",
    icon: "🔥",
    title: "5 uker på rad",
    description: "Alle øktene fullført fem uker på rad.",
    tier: "medium",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 5,
  },
  {
    id: "goal-streak-10",
    icon: "⭐",
    title: "10 uker på rad",
    description: "Alle øktene fullført ti uker på rad.",
    tier: "hard",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 10,
  },
  {
    id: "goal-streak-15",
    icon: "🌟",
    title: "15 uker på rad",
    description: "Alle øktene fullført femten uker på rad.",
    tier: "hard",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 15,
  },
  {
    id: "goal-streak-30",
    icon: "💎",
    title: "30 uker på rad",
    description: "Alle øktene fullført tretti uker på rad.",
    tier: "epic",
    group: "goals",
    isMet: (totals) => totals.bestStreak >= 30,
  },

  // Records
  {
    id: "records-1",
    icon: "📈",
    title: "Første rekord",
    description: "Du slo et tidligere resultat.",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.records >= 1,
  },
  {
    id: "records-10",
    icon: "📈",
    title: "10 rekorder",
    description: "Ti ganger bedre enn før.",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.records >= 10,
  },
  {
    id: "records-50",
    icon: "🚀",
    title: "50 rekorder",
    description: "Femti rekorder. Det går framover.",
    tier: "hard",
    group: "always",
    isMet: (totals) => totals.records >= 50,
  },
  {
    id: "records-100",
    icon: "👑",
    title: "100 rekorder",
    description: "Hundre rekorder!",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.records >= 100,
  },

  // Time trained
  {
    id: "hours-10",
    icon: "⏳",
    title: "10 timer trent",
    description: "Ti timer med økter.",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.minutes >= 600,
  },
  {
    id: "hours-50",
    icon: "⏳",
    title: "50 timer trent",
    description: "Femti timer i treningstøyet.",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.minutes >= 3000,
  },
  {
    id: "hours-100",
    icon: "⌛",
    title: "100 timer trent",
    description: "Hundre timer!",
    tier: "hard",
    group: "always",
    isMet: (totals) => totals.minutes >= 6000,
  },
  {
    id: "hours-250",
    icon: "🕰️",
    title: "250 timer trent",
    description: "To hundre og femti timer. Respekt.",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.minutes >= 15000,
  },
  {
    id: "marathon-session",
    icon: "⏰",
    title: "Maratonøkt",
    description: "En økt som varte over 2 timer.",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.longestSessionMinutes >= 120,
  },
  {
    id: "morning-trainer",
    icon: "🌅",
    title: "Morgenhelt",
    description: "5 økter før kl 09.",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.morningSessions >= 5,
  },
  {
    id: "night-owl",
    icon: "🌙",
    title: "Nattugle",
    description: "5 økter etter kl 20.",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.nightSessions >= 5,
  },
  {
    id: "consistency-champion",
    icon: "🎖️",
    title: "Konsistensmester",
    description: "Trent i 3 forskjellige måneder.",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.months.size >= 3,
  },
  {
    id: "months-6",
    icon: "🗓️",
    title: "6 aktive måneder",
    description: "Halvt år med aktivitet!",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.months.size >= 6,
  },
  {
    id: "months-12",
    icon: "🗓️",
    title: "12 aktive måneder",
    description: "Et helt år med trening!",
    tier: "hard",
    group: "always",
    isMet: (totals) => totals.months.size >= 12,
  },

  // Strength
  {
    id: "sets-500",
    icon: "⚙️",
    title: "500 sett",
    description: "Du har fullført 500 sett!",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 500,
  },
  {
    id: "sets-2000",
    icon: "⚙️",
    title: "2000 sett",
    description: "Maskineri i arbeid!",
    tier: "hard",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 2000,
  },
  {
    id: "sets-5000",
    icon: "⚙️",
    title: "5000 sett",
    description: "Fem tusen sett i boks.",
    tier: "epic",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 5000,
  },
  {
    id: "sets-10000",
    icon: "🏭",
    title: "10 000 sett",
    description: "Ti tusen sett. Maskin.",
    tier: "legendary",
    group: "always",
    isMet: (totals) => totals.strengthSets >= 10000,
  },
  {
    id: "reps-1000",
    icon: "💪",
    title: "1000 reps",
    description: "Fire siffer med reps!",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.reps >= 1000,
  },
  {
    id: "reps-5000",
    icon: "💪",
    title: "5000 reps",
    description: "Fem siffer med reps!",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.reps >= 5000,
  },
  {
    id: "volume-king",
    icon: "👑",
    title: "Volumkonge",
    description: "Løftet over 500 000 kg totalt!",
    tier: "hard",
    group: "always",
    isMet: (totals) => Math.round(totals.volumeKg) >= 500000,
  },
  {
    id: "volume-1m",
    icon: "🏆",
    title: "1 000 000 kg totalvolum",
    description: "En million kilo løftet!",
    tier: "epic",
    group: "always",
    isMet: (totals) => Math.round(totals.volumeKg) >= 1000000,
  },
  {
    id: "1rm-first",
    icon: "🧱",
    title: "Første 1RM",
    description: "Du har logget en 1RM-økt (1 rep).",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.oneRepMaxExerciseIds.size >= 1,
  },
  {
    id: "power-lifter",
    icon: "💥",
    title: "Powerlifter",
    description: "Logget 1RM på 4 øvelser.",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.oneRepMaxExerciseIds.size >= 4,
  },
  {
    id: "1rm-5-exercises",
    icon: "🏋️",
    title: "1RM på 5 øvelser",
    description: "Bred styrketesting!",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.oneRepMaxExerciseIds.size >= 5,
  },
  {
    id: "variety-10",
    icon: "🧩",
    title: "Variasjon 10+",
    description: "Du har trent 10 forskjellige øvelser.",
    tier: "easy",
    group: "always",
    isMet: (totals) => totals.exerciseIds.size >= 10,
  },
  {
    id: "variety-20",
    icon: "🧩",
    title: "Variasjon 20+",
    description: "Bredt øvelsesutvalg!",
    tier: "medium",
    group: "always",
    isMet: (totals) => totals.exerciseIds.size >= 20,
  },
  {
    id: "balanced-training",
    icon: "⚖️",
    title: "Balansert trening",
    description: "God fordeling mellom muskelgrupper.",
    tier: "medium",
    group: "always",
    isMet: isBalanced,
  },
  {
    id: "strength-focused",
    icon: "💪",
    title: "Styrke-fokusert",
    description: "Over 50 % av reps i styrkeområdet.",
    tier: "medium",
    group: "always",
    isMet: (totals) => repShare(totals, totals.repsByRange.strength) >= 50,
  },
  {
    id: "hypertrophy-expert",
    icon: "🎯",
    title: "Hypertrofi-ekspert",
    description: "Over 50 % av reps i hypertrofiområdet.",
    tier: "medium",
    group: "always",
    isMet: (totals) => repShare(totals, totals.repsByRange.hypertrophy) >= 50,
  },
  {
    id: "endurance-master",
    icon: "🏃",
    title: "Utholdenhetsmester",
    description: "Over 50 % av reps i utholdenhetsområdet.",
    tier: "medium",
    group: "always",
    isMet: (totals) => repShare(totals, totals.repsByRange.endurance) >= 50,
  },

  // Cardio
  {
    id: "cardio-first",
    icon: "🏃",
    title: "Første kondisjonsøkt",
    description: "Du logget ditt første kondisjonsdrag!",
    tier: "easy",
    group: "cardio",
    isMet: (totals) => totals.cardioSets >= 1,
  },
  {
    id: "cardio-10-sessions",
    icon: "👟",
    title: "10 kondisjonsøkter",
    description: "Kondisjon er blitt en vane.",
    tier: "easy",
    group: "cardio",
    isMet: (totals) => totals.cardioSessions >= 10,
  },
  {
    id: "cardio-minutes-60",
    icon: "⏱️",
    title: "1 time kondisjon",
    description: "Totalt 60 minutter logget.",
    tier: "easy",
    group: "cardio",
    isMet: (totals) => totals.cardioSeconds >= 60 * 60,
  },
  {
    id: "cardio-minutes-600",
    icon: "⏱️",
    title: "10 timer kondisjon",
    description: "Totalt 600 minutter logget.",
    tier: "medium",
    group: "cardio",
    isMet: (totals) => totals.cardioSeconds >= 600 * 60,
  },
  {
    id: "cardio-minutes-3000",
    icon: "⌛",
    title: "50 timer kondisjon",
    description: "Det begynner å bli en del tid på beina.",
    tier: "epic",
    group: "cardio",
    isMet: (totals) => totals.cardioSeconds >= 3000 * 60,
  },
  {
    id: "cardio-km-10",
    icon: "📍",
    title: "10 km totalt",
    description: "De første ti kilometerne er unnagjort.",
    tier: "easy",
    group: "cardio",
    isMet: (totals) => totals.cardioMetres >= 10000,
  },
  {
    id: "cardio-km-100",
    icon: "🗺️",
    title: "100 km totalt",
    description: "Tresifret distanse!",
    tier: "medium",
    group: "cardio",
    isMet: (totals) => totals.cardioMetres >= 100000,
  },
  {
    id: "cardio-km-500",
    icon: "🧭",
    title: "500 km totalt",
    description: "Oslo–Trondheim på egne bein.",
    tier: "epic",
    group: "cardio",
    isMet: (totals) => totals.cardioMetres >= 500000,
  },
  {
    id: "cardio-long-5k",
    icon: "🏅",
    title: "5 km i strekk",
    description: "Ett enkelt drag på 5 km eller mer.",
    tier: "medium",
    group: "cardio",
    isMet: (totals) => totals.longestRoundMetres >= 5000,
  },
  {
    id: "cardio-long-10k",
    icon: "🥇",
    title: "10 km i strekk",
    description: "Ett enkelt drag på 10 km eller mer.",
    tier: "hard",
    group: "cardio",
    isMet: (totals) => totals.longestRoundMetres >= 10000,
  },
  {
    id: "cardio-half",
    icon: "🏔️",
    title: "Halvmaraton",
    description: "21,1 km i ett strekk!",
    tier: "epic",
    group: "cardio",
    isMet: (totals) => totals.longestRoundMetres >= 21097,
  },
  {
    id: "cardio-marathon",
    icon: "🎽",
    title: "Maraton",
    description: "42,2 km i ett strekk. Respekt.",
    tier: "legendary",
    group: "cardio",
    isMet: (totals) => totals.longestRoundMetres >= 42195,
  },
  {
    id: "cardio-long-hour",
    icon: "🕐",
    title: "Timesøkta",
    description: "Ett drag på over en time.",
    tier: "medium",
    group: "cardio",
    isMet: (totals) => totals.longestRoundSeconds >= 3600,
  },
  {
    id: "cardio-pace-6",
    icon: "💨",
    title: "Under 6:00 per km",
    description: "Holdt tempoet på et drag over 1 km.",
    tier: "easy",
    group: "cardio",
    isMet: (totals) => hasPaceUnder(totals, 360),
  },
  {
    id: "cardio-pace-5",
    icon: "⚡",
    title: "Under 5:00 per km",
    description: "Det begynner å gå fort.",
    tier: "medium",
    group: "cardio",
    isMet: (totals) => hasPaceUnder(totals, 300),
  },
  {
    id: "cardio-pace-4",
    icon: "🚀",
    title: "Under 4:00 per km",
    description: "Rått tempo!",
    tier: "hard",
    group: "cardio",
    isMet: (totals) => hasPaceUnder(totals, 240),
  },
];

const DEFINITIONS_BY_ID = new Map(DEFINITIONS.map((definition) => [definition.id, definition]));

/** Title and XP for an achievement id; null for ids no longer in the list. */
export const findLevelAchievement = (id: string): { title: string; icon: string; xp: number } | null => {
  const definition = DEFINITIONS_BY_ID.get(id);
  if (!definition) {
    return null;
  }

  return {
    title: definition.title,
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

/** For each achievement met at some point, the first session it was met after. */
export const evaluateLevelAchievements = (facts: LevelAchievementFacts[]): LevelAchievementEarned[] => {
  const ordered = [...facts].sort((a, b) => a.date.getTime() - b.date.getTime());
  const totals = emptyTotals();
  const earned: LevelAchievementEarned[] = [];
  const earnedIds = new Set<string>();

  for (const sessionFacts of ordered) {
    addFacts(totals, sessionFacts);

    for (const definition of DEFINITIONS) {
      if (earnedIds.has(definition.id) || !definition.isMet(totals)) {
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

/** The whole list for display: saved ones as earned, with the XP they gave. */
export const getLevelAchievementList = (saved: LevelAchievementSaved[], visibility: LevelAchievementVisibility): LevelAchievement[] => {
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

    list.push({
      id: definition.id,
      icon: definition.icon,
      title: definition.title,
      description: definition.description,
      tier: definition.tier,
      xp: earned?.xp ?? LEVEL_ACHIEVEMENT_XP[definition.tier],
      isEarned: earned !== undefined,
      earnedAt: earned?.earnedAt ?? null,
      sessionId: earned?.sessionId ?? null,
    });
  }

  return list;
};
