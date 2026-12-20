import type { MuscleGroupId } from "@/data/muscleGroups";

// Core workout interfaces
export interface Exercise {
  id: string;
  name: string;
  sets: Set[];
}

export interface Set {
  id: string;
  reps: number;
  weight?: number;
  duration?: number; // in seconds
  distance?: number; // in meters
}

export interface Workout {
  id: string;
  name: string;
  date: Date;
  duration: number; // in minutes
  exercises: Exercise[];
  totalVolume?: number;
}

// Statistics and analytics
export interface WorkoutStats {
  totalWorkouts: number;
  totalVolume: number;
  averageWorkoutDuration: number;
  mostUsedExercises: Array<{ name: string; count: number }>;
  weeklyProgress: Array<{ week: string; volume: number }>;
}

// Exercise database and categorization
export interface ExerciseVariant {
  id: number;
  exerciseId: number;
  userId: string | null;
  name: string;
  equipment?: string;
}

/**
 * How an exercise is measured.
 * - `strength`: reps × weight
 * - `cardio`: duration, plus distance where it makes sense (a warm-up has none)
 */
export type ExerciseTrackingType = "strength" | "cardio";

export interface ExerciseData {
  id: number;
  userId: string | null;
  name: string;
  /** Primary muscle group id, e.g. `chest`; `cardio` for cardio. */
  category: MuscleGroupId;
  /** Defaults to "strength"; variants inherit it from their parent. */
  trackingType: ExerciseTrackingType;
  variants?: ExerciseVariant[];
}

// Template system
export interface WorkoutTemplate {
  id: string;
  name: string;
  /** One of the muscle-group colours (see templateColors.ts); null/missing = none, shown grey. */
  color?: string | null;
  exercises: ExerciseTemplate[];
}

export interface ExerciseTemplate {
  exerciseId: number;
  name: string;
}

// Session management
export interface WorkoutSession {
  id: string;
  templateId: string;
  templateName: string;
  date: Date;
  duration: number; // in minutes
  exercises: WorkoutExercise[];
  totalVolume?: number;
  isCompleted: boolean;
  /** XP earned, saved when the session is completed and never recomputed. Null until scored, and before the user's level start. */
  xp?: WorkoutSessionXp | null;
}

/** What a line of a session's XP came from. */
export type WorkoutSessionXpKind = "session" | "minutes" | "strengthSets" | "cardioMinutes" | "record" | "target" | "weekGoal" | "achievement";

export type WorkoutSessionXpRecordKind = "weight" | "distance" | "duration" | "pace";

/** One line of what a session earned. */
export interface WorkoutSessionXpEntry {
  kind: WorkoutSessionXpKind;
  /** Exercise, target id (`chest`, `cardioMinutes`, `cardioKm`) or achievement title; "" otherwise. */
  name: string;
  /** Minutes, sets, kg, metres, seconds, seconds per km, the target or the week number — after `kind`. */
  amount: number;
  recordKind: WorkoutSessionXpRecordKind | null;
  achievementId: string | null;
  xp: number;
}

/** The XP a session earned, stored in `workout_sessions.xp`. */
export interface WorkoutSessionXp {
  version: 1;
  entries: WorkoutSessionXpEntry[];
}

export interface WorkoutExercise {
  exerciseId: number;
  name: string;
  /**
   * Copied from the library when the session starts, so a logged session stays
   * readable even if the exercise is later renamed, retyped or deleted.
   * Missing on sessions logged before cardio support — treat as "strength".
   */
  trackingType?: ExerciseTrackingType;
  sets: WorkoutSet[];
  /** Cardio only: perceived effort, 1 (easy) – 10 (max). Absent when not rated. */
  effort?: number;
  /** Cardio only: free-text note, e.g. "pickup soccer" or "4×4 on the treadmill". */
  note?: string;
}

/** The unit `weight` was typed in — the machine's or the plates'. */
export type WeightUnit = 'kg' | 'lbs';

/** The unit a cardio distance was typed in. */
export type DistanceUnit = 'km' | 'mi';

export type DateFormatId = 'uk' | 'us';

/** What the user prefers to see, from user_metadata.units. */
export interface UnitPreferences {
  weight: WeightUnit;
  distance: DistanceUnit;
  dateFormat: DateFormatId;
}

export interface WorkoutSet {
  id: string;
  reps: number;
  /** As typed, in `weightUnit` — the extra load when `withBodyweight` is on. */
  weight?: number;
  /** Missing means kg — every set logged before units existed. */
  weightUnit?: WeightUnit;
  /** Dips, pull-ups: body weight is part of the load, `weight` is what's added. */
  withBodyweight?: boolean;
  /** Body weight in kg when the set was logged; only with `withBodyweight`. */
  bodyweight?: number;
  /** Seconds. For a cardio round with a running stopwatch, the time banked before the current stint. */
  duration?: number;
  /** Metres. */
  distance?: number;
  /** Missing means km — every round logged before units existed. */
  distanceUnit?: DistanceUnit;
  /** Cardio only: epoch ms when the stopwatch on this round was (re)started; absent when stopped. */
  timerStartedAt?: number | null;
  isCompleted: boolean;
}
