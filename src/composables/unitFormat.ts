import type { DateFormatId, DistanceUnit, UnitPreferences, WeightUnit } from "@/types/workout";

/**
 * The units and formats a user prefers, and the conversions between them.
 *
 * Everything is stored and summed in kg and metres; these helpers convert once,
 * right before a number is shown. No imports at runtime, so the rule files can
 * use it outside Vite.
 */

export const LBS_TO_KG = 0.45359237;
export const MI_TO_M = 1609.344;

export const METRIC_UNITS: UnitPreferences = {
  weight: "kg",
  distance: "km",
  dateFormat: "uk",
};

export const IMPERIAL_UNITS: UnitPreferences = {
  weight: "lbs",
  distance: "mi",
  dateFormat: "us",
};

const WEIGHT_UNITS: WeightUnit[] = ["kg", "lbs"];
const DISTANCE_UNITS: DistanceUnit[] = ["km", "mi"];
const DATE_FORMATS: DateFormatId[] = ["uk", "us"];

/** "en-US", "es-US", "en_US": a phone set to the US. */
const US_REGION = /[-_]US$/i;

type StoredUnits = Partial<Record<keyof UnitPreferences, unknown>>;

// ---------------------------------------------------------------------------
// The preference
// ---------------------------------------------------------------------------

/** null unless all three fields are valid. */
export const normalizeUnits = (raw: unknown): UnitPreferences | null => {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const input = raw as StoredUnits;
  const weight = WEIGHT_UNITS.find((unit) => unit === input.weight);
  const distance = DISTANCE_UNITS.find((unit) => unit === input.distance);
  const dateFormat = DATE_FORMATS.find((format) => format === input.dateFormat);

  if (!weight || !distance || !dateFormat) {
    return null;
  }

  return {
    weight,
    distance,
    dateFormat,
  };
};

/** A user with sessions gets metric (what the app has shown so far); else the phone's region decides. */
export const decideDefaultUnits = (hasSessions: boolean, language: string): UnitPreferences => {
  if (hasSessions) {
    return { ...METRIC_UNITS };
  }

  if (US_REGION.test(language)) {
    return { ...IMPERIAL_UNITS };
  }

  return { ...METRIC_UNITS };
};

export const localeOf = (units: UnitPreferences): "en-GB" | "en-US" => {
  return units.dateFormat === "us" ? "en-US" : "en-GB";
};

// ---------------------------------------------------------------------------
// Numbers and dates
// ---------------------------------------------------------------------------

export const formatNumber = (value: number, units: UnitPreferences, maximumFractionDigits = 0, minimumFractionDigits = 0): string => {
  const format = new Intl.NumberFormat(localeOf(units), {
    minimumFractionDigits,
    maximumFractionDigits,
  });

  return format.format(value);
};

/** Same options as `Intl.DateTimeFormat`; en-US gives a 12-hour clock by itself. */
export const formatDate = (date: Date | string | number, units: UnitPreferences, options: Intl.DateTimeFormatOptions): string => {
  // A 24-hour clock reads 09:05; a 12-hour one reads 9:05 AM
  const isTwentyFourHour = units.dateFormat === "uk" && options.hour === "numeric";
  const clockOptions: Intl.DateTimeFormatOptions = isTwentyFourHour ? { ...options, hour: "2-digit" } : options;

  const format = new Intl.DateTimeFormat(localeOf(units), clockOptions);
  return format.format(new Date(date));
};

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------

export const toWeightUnit = (kg: number, unit: WeightUnit): number => {
  return unit === "lbs" ? kg / LBS_TO_KG : kg;
};

/** A weight in `unit` → kg. */
export const fromWeightUnit = (value: number, unit: WeightUnit): number => {
  return unit === "lbs" ? value * LBS_TO_KG : value;
};

/** Metres → km or mi. */
export const toDistanceUnit = (metres: number, unit: DistanceUnit): number => {
  return unit === "mi" ? metres / MI_TO_M : metres / 1000;
};

/** km or mi → metres, not rounded. */
export const fromDistanceUnit = (value: number, unit: DistanceUnit): number => {
  return unit === "mi" ? value * MI_TO_M : value * 1000;
};

// ---------------------------------------------------------------------------
// Weights
// ---------------------------------------------------------------------------

/** One weight without the unit, for layouts that set it in smaller type: kg with at most 2 decimals, lbs with at most 1. */
export const formatWeightNumber = (kg: number, units: UnitPreferences): string => {
  const decimals = units.weight === "lbs" ? 1 : 2;
  return formatNumber(toWeightUnit(kg, units.weight), units, decimals);
};

/** An average weight to the nearest half, rounded in the unit shown so 135 lbs stays "135". */
export const formatAverageWeightNumber = (kg: number, units: UnitPreferences): string => {
  const weight = toWeightUnit(kg, units.weight);
  const rounded = Math.round(weight * 2) / 2;
  return formatNumber(rounded, units, 1);
};

/** One weight (PB, 1RM, body weight): "61.25 kg", "181.9 lbs". */
export const formatWeight = (kg: number, units: UnitPreferences): string => {
  return `${formatWeightNumber(kg, units)} ${units.weight}`;
};

/** A sum of load without the unit, for a tile or column that says it: "12,400". */
export const formatVolumeNumber = (kg: number, units: UnitPreferences): string => {
  return formatNumber(toWeightUnit(kg, units.weight), units);
};

/** A sum of load: whole number and unit, "12,400 kg". */
export const formatVolume = (kg: number, units: UnitPreferences): string => {
  return `${formatVolumeNumber(kg, units)} ${units.weight}`;
};

// ---------------------------------------------------------------------------
// The weekly distance goal: stored in km, shown and stepped in the preferred unit
// ---------------------------------------------------------------------------

const roundToMetres = (km: number): number => Math.round(km * 1000) / 1000;

/** Whole metres (3 decimals), at most `max`; 0 for anything invalid or negative. */
export const clampGoalKm = (value: unknown, max: number): number => {
  const km = roundToMetres(Number(value));
  if (!Number.isFinite(km) || km <= 0) {
    return 0;
  }

  return Math.min(km, max);
};

/** km to store for a goal typed in `unit`; mi rounds down to whole metres, so 10 mi is met by 10 mi. */
export const goalKmFromUnit = (value: number, unit: DistanceUnit): number => {
  // The epsilon absorbs float noise: 1.005 * 1000 is 1004.999…
  const metres = Math.floor(fromDistanceUnit(value, unit) + 1e-9);
  return metres / 1000;
};

/** The goal in `unit` as shown: one decimal, so 16.093 km reads as 10 mi. */
const shownGoal = (km: number, unit: DistanceUnit): number => {
  const value = toDistanceUnit(km * 1000, unit);
  return Math.round(value * 10) / 10;
};

/** The number only, in the preferred unit, at most 1 decimal: 16.093 km → "10" with mi. */
export const formatGoalKm = (km: number, units: UnitPreferences): string => {
  return formatNumber(shownGoal(km, units.distance), units, 1);
};

/** One step on the goal stepper, in whole km or whole mi; returns km to store. */
export const stepGoalDistance = (km: number, unit: DistanceUnit, delta: 1 | -1): number => {
  const shown = shownGoal(km, unit);
  const isWhole = Number.isInteger(shown);

  let next = shown + delta;
  if (!isWhole) {
    next = delta > 0 ? Math.ceil(shown) : Math.floor(shown);
  }

  if (next <= 0) {
    return 0;
  }

  return goalKmFromUnit(next, unit);
};
