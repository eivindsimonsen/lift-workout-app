import type { ExerciseTrackingType } from "@/types/workout";

/**
 * Opens a Google image search for the exercise in a new tab, to see how it's done.
 * Shared by the exercise page and the quick view in an active session.
 */
export const openGoogleSearch = (exerciseName: string, trackingType: ExerciseTrackingType = "strength"): void => {
  if (!exerciseName) {
    return;
  }

  const kind = trackingType === "cardio" ? "cardio" : "strength training";
  const query = encodeURIComponent(`${exerciseName} ${kind} exercise`);

  window.open(`https://www.google.com/search?q=${query}&tbm=isch`, "_blank");
};
