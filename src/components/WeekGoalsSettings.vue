<script setup lang="ts">
  // ---------------------------------------------------------------------------
  // Imports
  // ---------------------------------------------------------------------------
  import { ref, computed, watch } from "vue";
  import SlideOver from "@/components/SlideOver.vue";
  import { useTrainingGoals, TRAINING_PLANS, type TrainingGoals, type TrainingPlanId } from "@/composables/useTrainingGoals";
  import {
    CARDIO_MUSCLE_GROUP_ID,
    getMuscleGroupColor,
    getMuscleGroupLabel,
    STRENGTH_MUSCLE_GROUP_IDS,
    sumMuscleGroupSets,
    type StrengthMuscleGroupId,
  } from "@/data/muscleGroups";
  import { getIsoWeekNumber, startOfIsoWeek } from "@/composables/useWeekStats";
  import { stepGoalDistance } from "@/composables/unitFormat";
  import { useUnits } from "@/composables/useUnits";

  // ---------------------------------------------------------------------------
  // Props / Emits
  // ---------------------------------------------------------------------------

  const props = defineProps<{ visible: boolean }>();

  const emit = defineEmits<{
    (e: "update:visible", value: boolean): void;
    (e: "saved"): void;
  }>();

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const { goals, savedGoals, isWeekLocked, hasGoals, hasStreakTarget, buildFromPlan, saveGoals } = useTrainingGoals();
  const { units, formatGoalKm } = useUnits();

  const MAX_SETS = 60;
  const MAX_SESSIONS = 14;
  const MAX_CARDIO_MINUTES = 2000;
  const MAX_CARDIO_KM = 500;

  const isSaving = ref(false);

  /** Lets the user reveal the set targets on an otherwise cardio-only setup. */
  const showStrengthSets = ref(false);

  /** Working copy — nothing is persisted until the user hits "Save". */
  const draft = ref<TrainingGoals>({ planId: "none", sessionsPerWeek: 0, setsPerMuscleGroup: {}, cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 } });

  const cloneGoals = (source: TrainingGoals): TrainingGoals => ({
    planId: source.planId,
    sessionsPerWeek: source.sessionsPerWeek,
    setsPerMuscleGroup: { ...source.setsPerMuscleGroup },
    cardio: { ...source.cardio },
  });

  // Reset the draft each time the drawer opens so a cancelled edit is discarded.
  watch(
    () => props.visible,
    (open) => {
      if (!open) return;
      draft.value = cloneGoals(savedGoals.value);
      showStrengthSets.value = false;
      isSaving.value = false;
    },
    { immediate: true },
  );

  // ---------------------------------------------------------------------------
  // Computed
  // ---------------------------------------------------------------------------

  const totalTargetSets = computed(() => sumMuscleGroupSets(draft.value.setsPerMuscleGroup));

  const hasCardioTarget = computed(() => draft.value.cardio.minutesPerWeek > 0 || draft.value.cardio.kilometresPerWeek > 0);
  const hasAnyTarget = computed(() => totalTargetSets.value > 0 || hasCardioTarget.value);

  /**
   * Sets are meaningless for a pure cardio plan, so the section is hidden once
   * the only targets are cardio ones. Tied to the actual targets rather than the
   * plan name, because nudging a cardio stepper flips the plan to "custom".
   */
  const strengthSectionVisible = computed(
    () => showStrengthSets.value || totalTargetSets.value > 0 || !hasCardioTarget.value,
  );

  const activePlanName = computed(() => TRAINING_PLANS.find((p) => p.id === draft.value.planId)?.name ?? "No plan chosen");

  /** After the week's first session, changes wait for next Monday (the same rule as planGoalSave). */
  const isChangeDeferred = computed(() => {
    const hasThisWeeksGoals = hasGoals.value || hasStreakTarget.value;
    return isWeekLocked.value && hasThisWeeksGoals;
  });

  const nextWeekNumber = computed(() => {
    const nextMonday = startOfIsoWeek(new Date());
    nextMonday.setDate(nextMonday.getDate() + 7);

    return getIsoWeekNumber(nextMonday);
  });

  /** True when the draft's set or cardio targets differ from this week's goals. */
  const hasTargetChanges = computed(() => {
    const current = goals.value;

    for (const groupId of STRENGTH_MUSCLE_GROUP_IDS) {
      const currentSets = current.setsPerMuscleGroup[groupId] ?? 0;
      const draftSets = draft.value.setsPerMuscleGroup[groupId] ?? 0;

      if (currentSets !== draftSets) {
        return true;
      }
    }

    const isMinutesChanged = current.cardio.minutesPerWeek !== draft.value.cardio.minutesPerWeek;
    const isKmChanged = current.cardio.kilometresPerWeek !== draft.value.cardio.kilometresPerWeek;

    return isMinutesChanged || isKmChanged;
  });

  // A session count turned on from 0 applies at once, the rest waits (planGoalSave)
  const deferredNote = computed(() => {
    if (!isChangeDeferred.value) {
      return "";
    }

    const monday = `Monday (week ${nextWeekNumber.value})`;
    const isTurningOnStreak = goals.value.sessionsPerWeek === 0 && draft.value.sessionsPerWeek > 0;

    if (!isTurningOnStreak) {
      return `You've trained this week, so the changes apply from ${monday}.`;
    }

    if (!hasTargetChanges.value) {
      return "Sessions per week applies right away.";
    }

    return `Sessions per week applies right away. The rest applies from ${monday}, since you've trained this week.`;
  });

  const getSets = (groupId: StrengthMuscleGroupId): number => draft.value.setsPerMuscleGroup[groupId] ?? 0;

  // ---------------------------------------------------------------------------
  // Methods
  // ---------------------------------------------------------------------------

  const close = () => emit("update:visible", false);

  /** Applies a preset. "Egendefinert" keeps existing numbers when there are any. */
  const selectPlan = (planId: TrainingPlanId) => {
    showStrengthSets.value = false;
    if (planId === "custom" && hasAnyTarget.value) {
      draft.value = { ...draft.value, planId: "custom" };
      return;
    }
    draft.value = buildFromPlan(planId);
  };

  /** Any manual tweak means the numbers no longer match the preset. */
  const markCustom = () => {
    if (draft.value.planId !== "custom") draft.value.planId = "custom";
  };

  const adjustSets = (groupId: StrengthMuscleGroupId, delta: number) => {
    const next = Math.max(0, Math.min(MAX_SETS, getSets(groupId) + delta));
    draft.value.setsPerMuscleGroup = { ...draft.value.setsPerMuscleGroup, [groupId]: next };
    markCustom();
  };

  /** Cardio goals are time and distance; sets say nothing about a run. */
  const adjustCardioMinutes = (delta: number) => {
    const next = Math.max(0, Math.min(MAX_CARDIO_MINUTES, draft.value.cardio.minutesPerWeek + delta));
    draft.value.cardio = { ...draft.value.cardio, minutesPerWeek: next };
    markCustom();
  };

  /** The distance goal steps in whole km or whole mi, and is stored in km. */
  const nextDistanceGoal = (delta: 1 | -1): number => {
    return stepGoalDistance(draft.value.cardio.kilometresPerWeek, units.value.distance, delta);
  };

  const canIncreaseDistance = computed(() => nextDistanceGoal(1) <= MAX_CARDIO_KM);

  const adjustCardioDistance = (delta: 1 | -1) => {
    const next = nextDistanceGoal(delta);
    if (next > MAX_CARDIO_KM) {
      return;
    }

    draft.value.cardio = { ...draft.value.cardio, kilometresPerWeek: next };
    markCustom();
  };

  const distanceGoalLabel = computed(() => (units.value.distance === "mi" ? "Miles" : "Kilometers"));

  const distanceGoalText = computed(() => {
    const km = draft.value.cardio.kilometresPerWeek;
    if (km <= 0) {
      return "–";
    }

    return formatGoalKm(km);
  });

  const adjustSessions = (delta: number) => {
    draft.value.sessionsPerWeek = Math.max(0, Math.min(MAX_SESSIONS, draft.value.sessionsPerWeek + delta));
    markCustom();
  };

  /** Restores the numbers of whichever preset the plan started from. */
  const resetToPlanDefaults = () => {
    const planId = draft.value.planId === "none" ? "custom" : draft.value.planId;
    draft.value = buildFromPlan(planId);
  };

  /** Turns goal tracking off entirely — the home page then offers “Set up” instead of the streak, and the Weekly goals page shows plain totals. */
  const clearGoals = () => {
    draft.value = { planId: "none", sessionsPerWeek: 0, setsPerMuscleGroup: {}, cardio: { minutesPerWeek: 0, kilometresPerWeek: 0 } };
  };

  const save = async () => {
    isSaving.value = true;
    try {
      await saveGoals(draft.value);
      emit("saved");
      close();
    } finally {
      isSaving.value = false;
    }
  };
</script>

<template>
  <SlideOver
    :is-open="props.visible"
    title="Weekly goals"
    @close="close">
    <div class="space-y-6">
      <!-- Plan picker -->
      <section>
        <h4 class="goals__heading">Training plan</h4>
        <p class="goals__hint">Choose the plan you follow, and the recommended set goals fill in automatically.</p>

        <div class="mt-3 space-y-2">
          <button
            v-for="plan in TRAINING_PLANS"
            :key="plan.id"
            type="button"
            class="goals__plan"
            :class="{ 'goals__plan--active': draft.planId === plan.id }"
            @click="selectPlan(plan.id)">
            <span class="goals__plan-radio">
              <span
                v-if="draft.planId === plan.id"
                class="goals__plan-radio-dot"></span>
            </span>
            <span class="goals__plan-body">
              <span class="goals__plan-name">{{ plan.name }}</span>
              <span class="goals__plan-desc">{{ plan.description }}</span>
            </span>
            <span
              v-if="plan.sessionsPerWeek > 0"
              class="goals__plan-count">
              {{ plan.sessionsPerWeek }}×
            </span>
          </button>
        </div>
      </section>

      <!-- Sessions per week -->
      <section>
        <h4 class="goals__heading">Sessions per week</h4>
        <div class="goals__row mt-3">
          <span class="goals__row-label">Goal</span>
          <div class="goals__stepper">
            <button
              type="button"
              class="goals__step-btn"
              :disabled="draft.sessionsPerWeek <= 0"
              aria-label="Fewer sessions"
              @click="adjustSessions(-1)">
              −
            </button>
            <span class="goals__step-value">{{ draft.sessionsPerWeek || "–" }}</span>
            <button
              type="button"
              class="goals__step-btn"
              :disabled="draft.sessionsPerWeek >= MAX_SESSIONS"
              aria-label="More sessions"
              @click="adjustSessions(1)">
              +
            </button>
          </div>
        </div>
      </section>

      <!-- Sets per muscle group — hidden for a cardio-only setup -->
      <section v-if="strengthSectionVisible">
        <div class="flex items-baseline justify-between">
          <h4 class="goals__heading">Sets per week</h4>
          <span class="goals__total">{{ totalTargetSets }} total</span>
        </div>
        <p class="goals__hint">10–20 sets a week per muscle group is a common starting point for muscle growth.</p>

        <div class="mt-3 space-y-2">
          <div
            v-for="groupId in STRENGTH_MUSCLE_GROUP_IDS"
            :key="groupId"
            class="goals__row">
            <span
              class="goals__dot"
              :style="{ backgroundColor: getMuscleGroupColor(groupId) }"></span>
            <span class="goals__row-label">{{ getMuscleGroupLabel(groupId) }}</span>
            <div class="goals__stepper">
              <button
                type="button"
                class="goals__step-btn"
                :disabled="getSets(groupId) <= 0"
                :aria-label="`Fewer sets for ${getMuscleGroupLabel(groupId)}`"
                @click="adjustSets(groupId, -1)">
                −
              </button>
              <span class="goals__step-value">{{ getSets(groupId) || "–" }}</span>
              <button
                type="button"
                class="goals__step-btn"
                :disabled="getSets(groupId) >= MAX_SETS"
                :aria-label="`More sets for ${getMuscleGroupLabel(groupId)}`"
                @click="adjustSets(groupId, 1)">
                +
              </button>
            </div>
          </div>
        </div>
      </section>

      <button
        v-if="!strengthSectionVisible"
        type="button"
        class="goals__link"
        @click="showStrengthSets = true">
        + Add strength goal
      </button>

      <!-- Cardio goals -->
      <section>
        <h4 class="goals__heading">Cardio per week</h4>
        <p class="goals__hint">Measured in time and distance. Leave at zero if you don't do cardio.</p>

        <div class="mt-3 space-y-2">
          <div class="goals__row">
            <span
              class="goals__dot"
              :style="{ backgroundColor: getMuscleGroupColor(CARDIO_MUSCLE_GROUP_ID) }"></span>
            <span class="goals__row-label">Minutes</span>
            <div class="goals__stepper">
              <button
                type="button"
                class="goals__step-btn"
                :disabled="draft.cardio.minutesPerWeek <= 0"
                aria-label="Fewer minutes"
                @click="adjustCardioMinutes(-10)">
                −
              </button>
              <span class="goals__step-value">{{ draft.cardio.minutesPerWeek || "–" }}</span>
              <button
                type="button"
                class="goals__step-btn"
                :disabled="draft.cardio.minutesPerWeek >= MAX_CARDIO_MINUTES"
                aria-label="More minutes"
                @click="adjustCardioMinutes(10)">
                +
              </button>
            </div>
          </div>

          <div class="goals__row">
            <span
              class="goals__dot"
              :style="{ backgroundColor: getMuscleGroupColor(CARDIO_MUSCLE_GROUP_ID) }"></span>
            <span class="goals__row-label">{{ distanceGoalLabel }}</span>
            <div class="goals__stepper">
              <button
                type="button"
                class="goals__step-btn"
                :disabled="draft.cardio.kilometresPerWeek <= 0"
                :aria-label="`Fewer ${distanceGoalLabel.toLowerCase()}`"
                @click="adjustCardioDistance(-1)">
                −
              </button>
              <span class="goals__step-value">{{ distanceGoalText }}</span>
              <button
                type="button"
                class="goals__step-btn"
                :disabled="!canIncreaseDistance"
                :aria-label="`More ${distanceGoalLabel.toLowerCase()}`"
                @click="adjustCardioDistance(1)">
                +
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Secondary actions -->
      <section class="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          class="goals__link"
          @click="resetToPlanDefaults">
          Reset to {{ activePlanName }}
        </button>
        <button
          v-if="hasAnyTarget"
          type="button"
          class="goals__link goals__link--muted"
          @click="clearGoals">
          Remove goals
        </button>
      </section>
    </div>

    <template #footer>
      <p v-if="deferredNote" class="goals__deferred">{{ deferredNote }}</p>
      <div class="flex gap-3">
        <button
          type="button"
          class="btn-secondary flex-1"
          @click="close">
          Cancel
        </button>
        <button
          type="button"
          class="btn-primary flex-1"
          :disabled="isSaving"
          @click="save">
          {{ isSaving ? "Saving…" : "Save" }}
        </button>
      </div>
    </template>
  </SlideOver>
</template>

<style scoped>
  .goals__heading {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #6b7280;
  }

  .goals__hint {
    margin-top: 0.375rem;
    font-size: 0.75rem;
    line-height: 1.4;
    color: #64748b;
  }

  .goals__deferred {
    margin-bottom: 0.75rem;
    font-size: 0.75rem;
    line-height: 1.4;
    color: #94a3b8;
  }

  .goals__total {
    font-size: 0.75rem;
    font-weight: 600;
    color: #f97316;
  }

  /* ── Plan picker ─────────────────────────────────────────────────────────── */

  .goals__plan {
    width: 100%;
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.75rem;
    text-align: left;
    background: #0d1117;
    border: 1px solid #1f2937;
    border-radius: 0.75rem;
    cursor: pointer;
    transition:
      border-color 0.15s,
      background 0.15s;
  }

  .goals__plan--active {
    border-color: #f97316;
    background: #f9731610;
  }

  .goals__plan-radio {
    flex-shrink: 0;
    width: 1.125rem;
    height: 1.125rem;
    margin-top: 0.125rem;
    border-radius: 50%;
    border: 2px solid #334155;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .goals__plan--active .goals__plan-radio {
    border-color: #f97316;
  }

  .goals__plan-radio-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: #f97316;
  }

  .goals__plan-body {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
    flex: 1;
  }

  .goals__plan-name {
    font-size: 0.875rem;
    font-weight: 600;
    color: #fff;
  }

  .goals__plan-desc {
    font-size: 0.6875rem;
    line-height: 1.35;
    color: #64748b;
  }

  .goals__plan-count {
    flex-shrink: 0;
    font-size: 0.75rem;
    font-weight: 700;
    color: #475569;
  }

  /* ── Stepper rows ────────────────────────────────────────────────────────── */

  .goals__row {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.5rem 0.75rem;
    background: #0d1117;
    border: 1px solid #1f2937;
    border-radius: 0.625rem;
  }

  .goals__dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .goals__row-label {
    flex: 1;
    font-size: 0.875rem;
    color: #e2e8f0;
  }

  .goals__stepper {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
  }

  .goals__step-btn {
    width: 2rem;
    height: 2rem;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.125rem;
    line-height: 1;
    color: #fff;
    background: #1e293b;
    border: none;
    border-radius: 0.5rem;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    transition: background 0.15s;
  }

  .goals__step-btn:active {
    background: #334155;
  }

  .goals__step-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .goals__step-value {
    min-width: 2rem;
    text-align: center;
    font-size: 0.9375rem;
    font-weight: 700;
    color: #fff;
    font-variant-numeric: tabular-nums;
  }

  /* ── Text actions ────────────────────────────────────────────────────────── */

  .goals__link {
    font-size: 0.75rem;
    color: #f97316;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
  }

  .goals__link--muted {
    color: #64748b;
  }
</style>
