import { ref } from "vue";

/** A new object for every request, so the same session asked for twice is still two requests. */
export type SessionXpMomentRequest = {
  sessionId: string;
};

// Module-level: the workout page asks for the moment, and SessionXpMoment in App.vue shows it,
// so it can stay over the session page the workout page navigates to.
const momentRequest = ref<SessionXpMomentRequest | null>(null);

export const useSessionXpMoment = () => {
  const showSessionXpMoment = (sessionId: string): void => {
    momentRequest.value = {
      sessionId,
    };
  };

  return {
    momentRequest,
    showSessionXpMoment,
  };
};
