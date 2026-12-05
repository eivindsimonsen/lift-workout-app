import { ref } from "vue";

/** A new object for every start, so starting the same template twice is still two requests. */
type CountdownRequest = {
  templateId: string;
};

// Module-level: the home page asks for the countdown, and StartCountdown in App.vue runs it.
// It lives there so it can fade out over the workout page after the home page is gone.
const countdownRequest = ref<CountdownRequest | null>(null);

export const useStartCountdown = () => {
  const startCountdown = (templateId: string): void => {
    countdownRequest.value = { templateId };
  };

  return {
    countdownRequest,
    startCountdown,
  };
};
