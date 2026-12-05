<script setup lang="ts">
  /**
   * The countdown from 3 before a session starts. The session is created while it counts,
   * and at the end it fades out over the workout page.
   */
  import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
  import { useRouter } from "vue-router";
  import { useHybridData } from "@/composables/useHybridData";
  import { useStartCountdown } from "@/composables/useStartCountdown";
  import { useBodyScrollLock } from "@/composables/useBodyScrollLock";
  import { vibrate } from "@/composables/useHaptics";
  import { DEFAULT_TEMPLATE_COLOR, templateColorOf } from "@/composables/templateColors";

  type CountdownStep = {
    number: number;
    word: string;
    subtext: string;
  };

  const STEPS: CountdownStep[] = [
    { number: 3, word: "Fokus!", subtext: "Konsentrer deg om formen" },
    { number: 2, word: "Nesten der!", subtext: "Gjør deg klar til å løfte" },
    { number: 1, word: "Løft!", subtext: "La oss gjøre dette!" },
  ];

  const STEP_MS = 1000;
  const COUNTDOWN_MS = STEPS.length * STEP_MS;

  // The last number lifts away before the workout page takes over
  const LIFT_MS = 300;

  const router = useRouter();
  const workoutData = useHybridData();
  const { countdownRequest } = useStartCountdown();

  const overlayEl = ref<HTMLElement | null>(null);
  const isOpen = ref(false);
  const stepIndex = ref(0);
  const isLifting = ref(false);

  // Ring and number in the template's colour; a template without one keeps orange, like its start button
  const color = ref(DEFAULT_TEMPLATE_COLOR);

  const step = computed(() => STEPS[stepIndex.value]);

  const overlayStyle = computed(() => {
    return {
      "--countdown-ms": `${COUNTDOWN_MS}ms`,
      "--countdown-color": color.value,
    };
  });

  useBodyScrollLock(() => isOpen.value, overlayEl);

  // ---------------------------------------------------------------------------
  // Timing
  // ---------------------------------------------------------------------------

  // Every run gets a number, so a cancelled run can tell it's no longer the current one
  let currentRun = 0;
  let timers: number[] = [];
  let sessionRequest: Promise<string | null> | null = null;

  /** Resolves after `ms`, unless the timers are cleared first; then it never does. */
  const wait = (ms: number): Promise<void> => {
    return new Promise((resolve) => {
      const timer = window.setTimeout(resolve, ms);
      timers.push(timer);
    });
  };

  const clearTimers = () => {
    for (const timer of timers) {
      clearTimeout(timer);
    }

    timers = [];
  };

  // ---------------------------------------------------------------------------
  // Session
  // ---------------------------------------------------------------------------

  /** The new session's id, or null when it couldn't be started. */
  const createSession = async (templateId: string): Promise<string | null> => {
    try {
      const session = await workoutData.startWorkoutSession(templateId);
      if (!session) {
        return null;
      }

      // Best effort: a failed refresh shouldn't stop the session
      workoutData.refreshUIData?.().catch((error: unknown) => console.warn("refreshUIData failed (non-fatal):", error));

      return session.id;
    } catch (error) {
      console.error("Error starting workout:", error);
      return null;
    }
  };

  // ---------------------------------------------------------------------------
  // Run, fail and cancel
  // ---------------------------------------------------------------------------

  const close = () => {
    clearTimers();
    isOpen.value = false;
  };

  const run = async (templateId: string) => {
    currentRun += 1;
    const thisRun = currentRun;
    const isStale = () => thisRun !== currentRun;

    const template = workoutData.templates.value.find((t) => t.id === templateId);
    color.value = templateColorOf(template, DEFAULT_TEMPLATE_COLOR);

    clearTimers();
    stepIndex.value = 0;
    isLifting.value = false;
    isOpen.value = true;
    vibrate(100);

    // Created while the numbers count, so nothing waits for the database before the countdown shows
    const request = createSession(templateId);
    sessionRequest = request;

    // A start that fails stops the countdown at once
    request.then((sessionId) => {
      if (!sessionId && !isStale()) {
        fail();
      }
    });

    for (let index = 1; index < STEPS.length; index++) {
      await wait(STEP_MS);
      stepIndex.value = index;
      vibrate(50);
    }

    await wait(STEP_MS);

    // On a slow network the ring stays full on «1» until the session is there
    const sessionId = await request;
    if (isStale() || !sessionId) {
      return;
    }

    isLifting.value = true;
    vibrate([100, 50, 100]);
    await wait(LIFT_MS);

    // On its way to the workout page: «Avbryt» can no longer remove the session
    sessionRequest = null;
    await router.push(`/workout/${sessionId}`);
    await nextTick();
    if (isStale()) {
      return;
    }

    // The workout page is drawn underneath now, and the countdown fades out over it
    close();
  };

  const fail = () => {
    currentRun += 1;
    sessionRequest = null;
    close();

    vibrate([200, 100, 200]);
    alert("Kunne ikke starte økt. Prøv igjen.");
  };

  /** «Avbryt» removes the session again, also when it's still being created. */
  const cancel = () => {
    currentRun += 1;
    close();
    vibrate([200, 100, 200]);

    const request = sessionRequest;
    sessionRequest = null;
    if (!request) {
      return;
    }

    request.then(async (sessionId) => {
      if (!sessionId) {
        return;
      }

      try {
        await workoutData.abandonWorkoutSession(sessionId);
      } catch (error) {
        console.error("Error abandoning workout session:", error);
      }
    });
  };

  watch(countdownRequest, (request) => {
    if (request) {
      run(request.templateId);
    }
  });

  onBeforeUnmount(clearTimers);
</script>

<template>
  <Transition name="countdown">
    <div
      v-if="isOpen"
      ref="overlayEl"
      class="countdown"
      :style="overlayStyle"
      role="dialog"
      aria-modal="true"
      aria-label="Økta starter"
    >
      <div class="countdown__stage">
        <div class="countdown__dial">
          <svg class="countdown__ring" viewBox="0 0 200 200" aria-hidden="true">
            <circle class="countdown__track" cx="100" cy="100" r="90" />
            <circle class="countdown__progress" cx="100" cy="100" r="90" />
          </svg>

          <!-- The numbers cross-fade; the last one lifts away instead -->
          <Transition :name="isLifting ? 'countdown-lift' : 'countdown-number'" appear>
            <span v-if="!isLifting" :key="step.number" class="countdown__number">{{ step.number }}</span>
          </Transition>
        </div>

        <!-- Fixed height, so the text swaps without moving anything around it -->
        <div class="countdown__text-slot" aria-live="polite">
          <Transition name="countdown-text" mode="out-in">
            <div :key="step.number">
              <h2 class="countdown__word">{{ step.word }}</h2>
              <p class="countdown__subtext">{{ step.subtext }}</p>
            </div>
          </Transition>
        </div>

        <button type="button" class="countdown__cancel" @click="cancel">Avbryt</button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
  /* Above the bottom bar (z-50) */
  .countdown {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem;
    background: rgb(0 0 0 / 0.9);
  }

  .countdown__stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    max-width: 28rem;
    text-align: center;
  }

  /* ── Ring and number ─────────────────────────────────────────────────────── */

  .countdown__dial {
    position: relative;
    width: 13.5rem;
    height: 13.5rem;
  }

  /* Turned a quarter, so the ring fills from twelve o'clock */
  .countdown__ring {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }

  .countdown__track,
  .countdown__progress {
    fill: none;
    stroke-width: 8;
  }

  .countdown__track {
    stroke: #1f2937;
  }

  /* 565.49 is the circumference (2π × 90): the ring fills at an even pace over the whole countdown */
  .countdown__progress {
    stroke: var(--countdown-color);
    stroke-linecap: round;
    stroke-dasharray: 565.49;
    stroke-dashoffset: 565.49;
    animation: countdown-ring var(--countdown-ms) linear forwards;
  }

  @keyframes countdown-ring {
    to {
      stroke-dashoffset: 0;
    }
  }

  .countdown__number {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 6rem;
    font-weight: 700;
    line-height: 1;
    color: var(--countdown-color);
  }

  /* ── Text ────────────────────────────────────────────────────────────────── */

  .countdown__text-slot {
    height: 7rem;
    margin-top: 2rem;
  }

  .countdown__word {
    font-size: 2.25rem;
    font-weight: 700;
    line-height: 1.2;
    color: #fff;
  }

  .countdown__subtext {
    margin-top: 0.5rem;
    font-size: 1.125rem;
    color: #cbd5e1;
  }

  .countdown__cancel {
    margin-top: 1rem;
    padding: 0.75rem 1.5rem;
    font-size: 1rem;
    color: #94a3b8;
    background: none;
    border: 0;
    border-radius: 0.5rem;
    cursor: pointer;
  }

  @media (hover: hover) {
    .countdown__cancel:hover {
      color: #fff;
    }
  }

  /* ── Transitions ─────────────────────────────────────────────────────────── */

  /* The overlay: quick in, a little slower out over the workout page */
  .countdown-enter-active {
    transition: opacity 0.24s ease-out;
  }

  .countdown-leave-active {
    transition: opacity 0.34s ease-in;
  }

  .countdown-enter-from,
  .countdown-leave-to {
    opacity: 0;
  }

  /* A number comes in from slightly larger, the one before it shrinks away */
  .countdown-number-enter-active {
    transition:
      opacity 0.38s cubic-bezier(0.2, 0.8, 0.2, 1),
      transform 0.38s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .countdown-number-leave-active {
    transition:
      opacity 0.26s ease-in,
      transform 0.26s ease-in;
  }

  .countdown-number-enter-from {
    opacity: 0;
    transform: scale(1.25);
  }

  .countdown-number-leave-to {
    opacity: 0;
    transform: scale(0.7);
  }

  .countdown-lift-leave-active {
    transition:
      opacity 0.3s ease-in,
      transform 0.3s ease-in;
  }

  .countdown-lift-leave-to {
    opacity: 0;
    transform: scale(1.6);
  }

  .countdown-text-enter-active {
    transition:
      opacity 0.24s ease-out,
      transform 0.24s ease-out;
  }

  .countdown-text-leave-active {
    transition:
      opacity 0.14s ease-in,
      transform 0.14s ease-in;
  }

  .countdown-text-enter-from {
    opacity: 0;
    transform: translateY(6px);
  }

  .countdown-text-leave-to {
    opacity: 0;
    transform: translateY(-6px);
  }

  /* Fades only, without zoom or glide */
  @media (prefers-reduced-motion: reduce) {
    .countdown-number-enter-from,
    .countdown-number-leave-to,
    .countdown-lift-leave-to,
    .countdown-text-enter-from,
    .countdown-text-leave-to {
      transform: none;
    }
  }
</style>
