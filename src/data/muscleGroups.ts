/**
 * The muscle groups: a fixed English id, the name shown and the colour.
 * The id is what's stored and compared (exercises.category, goal keys, XP target
 * lines); the name is only shown. No imports, so the pure rule files can use it
 * outside Vite.
 */

export type MuscleGroupId = "chest" | "back" | "legs" | "shoulders" | "biceps" | "triceps" | "core" | "cardio";

export type StrengthMuscleGroupId = Exclude<MuscleGroupId, "cardio">;

/** A muscle group, or `other` for an exercise the library can't resolve (a heading, never a choice). */
export type MuscleGroupIdOrOther = MuscleGroupId | "other";

/** Target or done sets per strength group. */
export type MuscleGroupSets = Partial<Record<StrengthMuscleGroupId, number>>;

export type MuscleGroup = {
  id: MuscleGroupId;
  label: string;
  color: string;
};

/** In the order the app lists them. Template colours use the same codes in the same order. */
export const MUSCLE_GROUPS: MuscleGroup[] = [
  { id: "chest", label: "Bryst", color: "#f97316" },
  { id: "back", label: "Rygg", color: "#3b82f6" },
  { id: "legs", label: "Ben", color: "#10b981" },
  { id: "shoulders", label: "Skuldre", color: "#9370DB" },
  { id: "biceps", label: "Biceps", color: "#f59e0b" },
  { id: "triceps", label: "Triceps", color: "#ec4899" },
  { id: "core", label: "Kjerne", color: "#ef4444" },
  { id: "cardio", label: "Kondisjon", color: "#06b6d4" },
];

/** The group cardio exercises belong to. It never takes a set target. */
export const CARDIO_MUSCLE_GROUP_ID = "cardio";

const OTHER_GROUP_LABEL = "Annet";

export const MUSCLE_GROUP_IDS: MuscleGroupId[] = MUSCLE_GROUPS.map((group) => group.id);

export const isMuscleGroupId = (value: unknown): value is MuscleGroupId => {
  return MUSCLE_GROUP_IDS.includes(value as MuscleGroupId);
};

export const isStrengthMuscleGroupId = (value: unknown): value is StrengthMuscleGroupId => {
  return isMuscleGroupId(value) && value !== CARDIO_MUSCLE_GROUP_ID;
};

export const STRENGTH_MUSCLE_GROUP_IDS: StrengthMuscleGroupId[] = MUSCLE_GROUP_IDS.filter(isStrengthMuscleGroupId);

/** All sets in `sets`; a group that isn't there counts as 0. */
export const sumMuscleGroupSets = (sets: MuscleGroupSets): number => {
  let total = 0;
  for (const groupId of STRENGTH_MUSCLE_GROUP_IDS) {
    total += sets[groupId] ?? 0;
  }

  return total;
};

export const getMuscleGroupLabel = (id: MuscleGroupIdOrOther): string => {
  const group = MUSCLE_GROUPS.find((candidate) => candidate.id === id);
  if (!group) {
    return OTHER_GROUP_LABEL;
  }

  return group.label;
};

export const getMuscleGroupColor = (id: MuscleGroupId): string => {
  const group = MUSCLE_GROUPS.find((candidate) => candidate.id === id);
  if (!group) {
    return "#6b7280";
  }

  return group.color;
};
