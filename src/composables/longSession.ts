import type { UnitPreferences, WorkoutSession } from "@/types/workout";
import { AVERAGE_OVER } from "./templateStats";
import { formatDate } from "./unitFormat";

/**
 * A session left running: completing it more than three hours after the start
 * asks how long the workout really was, instead of saving the whole stretch
 * (a session finished the next day would otherwise count a full day).
 */

export const LONG_SESSION_MINUTES = 180;

/** What the duration fields start at when the template has no usable history. */
export const FALLBACK_MINUTES = 60;

/** Whole minutes from `start` to `now`: the same figure for the threshold and the saved wall clock. */
export const minutesSince = (start: Date | string, now: number): number => Math.round((now - new Date(start).getTime()) / 60000);

export const isLongSession = (elapsedMinutes: number): boolean => elapsedMinutes > LONG_SESSION_MINUTES;

/**
 * Mean duration of the template's newest completed sessions, leaving out any
 * over the limit so an earlier forgotten session doesn't pull it up. Null when
 * there's nothing to go on.
 */
export const templateAverageMinutes = (sessions: WorkoutSession[], templateId: string | null | undefined): number | null => {
  if (!templateId) return null;
  const usable = sessions
    .filter((s) => s.isCompleted && s.templateId === templateId && s.duration > 0 && s.duration <= LONG_SESSION_MINUTES)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, AVERAGE_OVER);
  if (usable.length === 0) return null;
  return Math.round(usable.reduce((sum, s) => sum + s.duration, 0) / usable.length);
};

/**
 * What the fields start at: the template's usual duration, or the time already
 * logged when that's longer. Logged time over the limit is left out, since it's
 * usually a stopwatch that ran through the forgotten stretch.
 */
export const suggestedMinutes = (averageMinutes: number | null, loggedSeconds: number): number => {
  const usualMinutes = averageMinutes ?? FALLBACK_MINUTES;
  const loggedMinutes = Math.round(loggedSeconds / 60);

  if (isLongSession(loggedMinutes)) {
    return usualMinutes;
  }

  return Math.max(usualMinutes, loggedMinutes);
};

/**
 * Cardio rounds cut to fit a duration entered in the sheet, kept in order and
 * the latest cut first. Running or paused, a stopwatch left on a forgotten
 * session can't outlast the workout.
 */
export const capRoundSeconds = (roundSeconds: number[], durationMinutes: number): number[] => {
  let secondsLeft = durationMinutes * 60;

  return roundSeconds.map((seconds) => {
    const keptSeconds = Math.min(seconds, secondsLeft);
    secondsLeft -= keptSeconds;
    return keptSeconds;
  });
};

const digitsOf = (text: string): number => parseInt(text.replace(/\D/g, ""), 10) || 0;

/** Hours and minutes as typed: digits only, minutes capped at 59, empty is 0. */
export const minutesFromFields = (hoursText: string, minutesText: string): number =>
  digitsOf(hoursText) * 60 + Math.min(59, digitsOf(minutesText));

const startOfDay = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "today at 8:05", "yesterday at 18:06", "Sunday at 18:06" within the week, else "9 Nov at 18:06"; US with a 12-hour clock ("today at 8:05 AM"). */
export const startedLabel = (start: Date, now: Date, units: UnitPreferences): string => {
  // Rounded, so a DST change in between doesn't shift the day count
  const days = Math.round((startOfDay(now) - startOfDay(start)) / 86_400_000);

  let day = formatDate(start, units, { day: "numeric", month: "short" });
  if (days <= 0) {
    day = "today";
  } else if (days === 1) {
    day = "yesterday";
  } else if (days < 7) {
    day = formatDate(start, units, { weekday: "long" });
  }

  const clock = formatDate(start, units, { hour: "numeric", minute: "2-digit" });
  return `${day} at ${clock}`;
};

/**
 * The duration to save: what the user entered in the sheet, as entered. Else the
 * wall clock from the start, but never less than the logged active time — a
 * 90-minute match logged afterwards took 90 minutes, not the one it took to type in.
 */
export const finalDurationMinutes = (wallClockMinutes: number, activeSeconds: number, overrideMinutes?: number): number => {
  if (overrideMinutes !== undefined) {
    return overrideMinutes;
  }

  const activeMinutes = Math.round(activeSeconds / 60);
  return Math.max(wallClockMinutes, activeMinutes);
};
