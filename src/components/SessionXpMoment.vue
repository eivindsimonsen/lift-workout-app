<script lang="ts" setup>
  /**
   * The moment after a session: the XP counts up chip by chip, then each new
   * achievement slides into a row and adds its XP. The ring follows the count.
   */
  import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
  import { useLevel, type LevelSessionXp } from "@/composables/useLevel";
  import { useGoalStreak } from "@/composables/useGoalStreak";
  import { useSessionXpMoment } from "@/composables/useSessionXpMoment";
  import { useBodyScrollLock } from "@/composables/useBodyScrollLock";
  import { vibrate } from "@/composables/useHaptics";
  import { useUnits } from "@/composables/useUnits";
  import { getLevelEntryText, getLevelProgress, type LevelProgress } from "@/composables/levelRules";
  import {
    buildSessionXpMomentSteps,
    getCountShare,
    getSessionXpMomentPacing,
    type SessionXpMomentStep,
  } from "@/composables/sessionXpMomentSteps";
  import type { LevelAchievement } from "@/composables/levelAchievements";

  type MomentChip = {
    key: string;
    text: string;
    xp: number;
  };

  type ChipStep = Extract<SessionXpMomentStep, { kind: "chip" }>;
  type AchievementStep = Extract<SessionXpMomentStep, { kind: "achievement" }>;

  /** How long the session's XP may take to appear before the moment is skipped. */
  const XP_WAIT_MS = 3000;

  // Pauses around the counting; the pace of each step is in sessionXpMomentSteps
  const START_PAUSE_MS = 450;
  const BEFORE_ACHIEVEMENTS_PAUSE_MS = 650;

  const { ready, getSessionXp } = useLevel();
  const { thisWeekStreak, current: streakWeeks } = useGoalStreak();
  const { momentRequest } = useSessionXpMoment();

  const overlayEl = ref<HTMLElement | null>(null);
  const cardRowEl = ref<HTMLElement | null>(null);
  const isOpen = ref(false);

  // Where the session started, and how much of its XP has been counted so far
  const xpBefore = ref(0);
  const levelBefore = ref(1);
  const shareBefore = ref(0);
  const countedXp = ref(0);
  const isCounting = ref(false);

  const finalLine = ref("");
  const chips = ref<MomentChip[]>([]);
  const litChipCount = ref(0);

  // Every card is in the row from the start, hidden until its turn, so the row has its full height at once
  const cards = ref<LevelAchievement[]>([]);
  const shownCardCount = ref(0);
  const shownCards = computed(() => cards.value.slice(0, shownCardCount.value));
  const activeCardIndex = ref(0);

  useBodyScrollLock(() => isOpen.value, overlayEl);

  // ---------------------------------------------------------------------------
  // Text
  // ---------------------------------------------------------------------------

  const { units, formatNumber } = useUnits();

  const formatPlus = (value: number): string => {
    return `+${formatNumber(value)}`;
  };

  const toNextLevelText = (after: LevelProgress): string => {
    return `${formatNumber(after.xpToNext)} XP to level ${after.level + 1}`;
  };

  const weeksInRowText = (weeks: number): string => {
    return `${weeks}-week streak`;
  };

  /** The line under the XP once it's counted: the week goal, the session count, a new level, or what's left. */
  const buildSessionLine = (sessionXp: LevelSessionXp): string => {
    const hasWeekGoal = sessionXp.entries.some((entry) => entry.kind === "weekGoal");
    if (hasWeekGoal) {
      return `Weekly goal met · ${toNextLevelText(sessionXp.after)}`;
    }

    const streak = thisWeekStreak.value;
    const isSessionCountReached = streak.isReached && streak.sessions === streak.target;
    if (isSessionCountReached) {
      const sessionsWord = streak.target === 1 ? "session" : "sessions";
      return `${streak.sessions} of ${streak.target} ${sessionsWord} · ${weeksInRowText(streakWeeks.value)}`;
    }

    const isNewLevel = sessionXp.after.level > sessionXp.before.level;
    if (isNewLevel) {
      return "New level!";
    }

    return toNextLevelText(sessionXp.after);
  };

  const buildChip = (step: ChipStep, index: number): MomentChip => {
    return {
      key: `${step.entry.kind}-${index}`,
      text: getLevelEntryText(step.entry, units.value).chip,
      xp: step.xp,
    };
  };

  // ---------------------------------------------------------------------------
  // The count, with the ring and the line drawn from it
  // ---------------------------------------------------------------------------

  // Whole XP only, so the number and the line never show decimals mid-count
  const shownXp = computed(() => Math.round(countedXp.value));

  const progress = computed(() => getLevelProgress(xpBefore.value + shownXp.value));

  const ringLevel = computed(() => progress.value.level);
  const ringShare = computed(() => progress.value.share);

  // The muted part from before the session, until the count reaches a new level
  const ringBase = computed(() => {
    if (ringLevel.value !== levelBefore.value) {
      return 0;
    }

    return shareBefore.value;
  });

  const xpText = computed(() => `${formatPlus(shownXp.value)} XP`);

  const line = computed(() => {
    if (!isCounting.value) {
      return finalLine.value;
    }

    if (ringLevel.value > levelBefore.value) {
      return "New level!";
    }

    return toNextLevelText(progress.value);
  });

  // Muted part from before the session, then the new XP after it; pathLength is 100
  const baseDash = computed(() => `${ringBase.value * 100} 100`);
  const gainDash = computed(() => `${Math.max(ringShare.value - ringBase.value, 0) * 100} 100`);
  const gainOffset = computed(() => -ringBase.value * 100);

  // Round caps draw a dot even for a zero-length dash
  const hasBase = computed(() => ringBase.value > 0);
  const hasGain = computed(() => ringShare.value > ringBase.value);

  const isReducedMotion = (): boolean => {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  };

  // Every run gets a number, so a closed or replaced run can tell it's no longer current
  let currentRun = 0;
  let timers: number[] = [];
  let frame = 0;

  const isStale = (run: number): boolean => {
    return run !== currentRun;
  };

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
    cancelAnimationFrame(frame);
  };

  /** Adds `xp` to the count over `ms`. A new level on the way gives a buzz. */
  const countUp = (xp: number, ms: number, run: number): Promise<void> => {
    const from = countedXp.value;
    const startTime = performance.now();

    return new Promise((resolve) => {
      const step = (now: number) => {
        if (isStale(run)) {
          resolve();
          return;
        }

        const elapsedMs = now - startTime;
        const levelBeforeFrame = ringLevel.value;

        countedXp.value = from + xp * getCountShare(elapsedMs, ms);

        if (ringLevel.value > levelBeforeFrame) {
          vibrate([100, 50, 100]);
        }

        if (elapsedMs < ms) {
          frame = requestAnimationFrame(step);
          return;
        }

        resolve();
      };

      frame = requestAnimationFrame(step);
    });
  };

  // ---------------------------------------------------------------------------
  // The achievement row
  // ---------------------------------------------------------------------------

  /** Scrolls the row so the card at `index` sits in the middle. */
  const scrollToCard = (index: number) => {
    const row = cardRowEl.value;
    const cardEl = row?.children.item(index);
    if (!row || !(cardEl instanceof HTMLElement)) {
      return;
    }

    const left = cardEl.offsetLeft - (row.clientWidth - cardEl.clientWidth) / 2;

    row.scrollTo({
      left,
      behavior: isReducedMotion() ? "auto" : "smooth",
    });
    activeCardIndex.value = index;
  };

  /** The dots follow the card nearest the middle while the row is swiped. */
  const onCardRowScroll = () => {
    const row = cardRowEl.value;
    if (!row) {
      return;
    }

    const rowMiddle = row.scrollLeft + row.clientWidth / 2;
    let nearestIndex = 0;
    let nearestDistance = Infinity;

    Array.from(row.children).forEach((child, index) => {
      if (!(child instanceof HTMLElement)) {
        return;
      }

      const cardMiddle = child.offsetLeft + child.clientWidth / 2;
      const distance = Math.abs(cardMiddle - rowMiddle);

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });

    // The hidden cards further out never count as the active one
    const lastShownIndex = Math.max(shownCardCount.value - 1, 0);
    activeCardIndex.value = Math.min(nearestIndex, lastShownIndex);
  };

  const getCardClasses = (index: number) => {
    const isShown = index < shownCardCount.value;
    const isNew = isCounting.value && index === shownCardCount.value - 1;

    return [
      "moment__card",
      {
        "moment__card--shown": isShown,
        "moment__card--new": isNew,
      },
    ];
  };

  const showNextCard = async () => {
    shownCardCount.value += 1;

    await nextTick();
    scrollToCard(shownCardCount.value - 1);
  };

  // ---------------------------------------------------------------------------
  // Open, run and close
  // ---------------------------------------------------------------------------

  const open = (sessionXp: LevelSessionXp, chipSteps: ChipStep[], achievementSteps: AchievementStep[]): number => {
    currentRun += 1;
    clearTimers();

    xpBefore.value = sessionXp.before.totalXp;
    levelBefore.value = sessionXp.before.level;
    shareBefore.value = sessionXp.before.share;
    countedXp.value = 0;
    isCounting.value = true;

    finalLine.value = buildSessionLine(sessionXp);
    chips.value = chipSteps.map(buildChip);
    litChipCount.value = 0;
    cards.value = achievementSteps.map((step) => step.achievement);
    shownCardCount.value = 0;
    activeCardIndex.value = 0;

    isOpen.value = true;
    vibrate(100);

    return currentRun;
  };

  /** The count lands on the saved XP, which also holds achievements that no longer have a card. */
  const finish = (sessionXp: LevelSessionXp) => {
    countedXp.value = sessionXp.xp;
    isCounting.value = false;
  };

  /** Without motion: everything as it ends, at once. */
  const showEnd = (sessionXp: LevelSessionXp) => {
    litChipCount.value = chips.value.length;
    shownCardCount.value = cards.value.length;
    finish(sessionXp);

    const isNewLevel = sessionXp.after.level > sessionXp.before.level;
    if (isNewLevel) {
      vibrate([100, 50, 100]);
    }
  };

  /** Resolves with the session's XP once it's saved and the level data is read, or null after the wait. */
  const waitForSessionXp = (sessionId: string): Promise<LevelSessionXp | null> => {
    const findXp = () => {
      if (!ready.value) {
        return null;
      }

      return getSessionXp(sessionId);
    };

    const found = findXp();
    if (found) {
      return Promise.resolve(found);
    }

    return new Promise((resolve) => {
      let stopWatch = () => {};

      const timer = window.setTimeout(() => {
        stopWatch();
        resolve(null);
      }, XP_WAIT_MS);

      stopWatch = watch(findXp, (sessionXp) => {
        if (!sessionXp) {
          return;
        }

        clearTimeout(timer);
        stopWatch();
        resolve(sessionXp);
      });
    });
  };

  const runSession = async (sessionId: string) => {
    const sessionXp = await waitForSessionXp(sessionId);
    if (!sessionXp || sessionXp.xp <= 0) {
      return;
    }

    const steps = buildSessionXpMomentSteps(sessionXp.entries, sessionXp.achievements);
    const chipSteps = steps.filter((step): step is ChipStep => step.kind === "chip");
    const achievementSteps = steps.filter((step): step is AchievementStep => step.kind === "achievement");

    const run = open(sessionXp, chipSteps, achievementSteps);

    if (isReducedMotion()) {
      showEnd(sessionXp);
      return;
    }

    const pacing = getSessionXpMomentPacing(chipSteps.length, achievementSteps.length);

    // The XP from the session itself, chip by chip
    await wait(START_PAUSE_MS);

    for (const step of chipSteps) {
      if (isStale(run)) {
        return;
      }

      litChipCount.value += 1;
      await countUp(step.xp, pacing.chipCountMs, run);
      await wait(pacing.chipPauseMs);
    }

    // Then each new achievement slides in and adds its XP
    if (achievementSteps.length > 0) {
      await wait(BEFORE_ACHIEVEMENTS_PAUSE_MS);
    }

    for (const step of achievementSteps) {
      if (isStale(run)) {
        return;
      }

      await showNextCard();
      vibrate([60, 40, 60]);
      await countUp(step.xp, pacing.achievementCountMs, run);
      await wait(pacing.achievementPauseMs);
    }

    if (isStale(run)) {
      return;
    }

    finish(sessionXp);
  };

  /** “Continue” closes, also in the middle of the count. */
  const close = () => {
    currentRun += 1;
    clearTimers();

    isOpen.value = false;
  };

  watch(momentRequest, (request) => {
    if (!request) {
      return;
    }

    void runSession(request.sessionId);
  });

  onBeforeUnmount(clearTimers);
</script>

<template>
  <Transition name="moment">
    <div v-if="isOpen" ref="overlayEl" class="moment" role="dialog" aria-modal="true" aria-label="XP for the session">
      <div class="moment__stage">
        <div class="moment__dial">
          <svg class="moment__ring" viewBox="0 0 200 200" aria-hidden="true">
            <circle class="moment__track" cx="100" cy="100" r="90" />
            <circle v-if="hasBase" class="moment__base" cx="100" cy="100" r="90" pathLength="100" :stroke-dasharray="baseDash" />
            <circle
              v-if="hasGain"
              class="moment__gain"
              cx="100"
              cy="100"
              r="90"
              pathLength="100"
              :stroke-dasharray="gainDash"
              :stroke-dashoffset="gainOffset" />
          </svg>

          <!-- The level rolls over: the new number comes up from below -->
          <div class="moment__level">
            <Transition name="moment-level">
              <span :key="ringLevel" class="moment__number">{{ ringLevel }}</span>
            </Transition>
          </div>
          <span class="moment__level-label">Level</span>
        </div>

        <p class="moment__xp">{{ xpText }}</p>
        <!-- Quiet while it changes every frame, so a screen reader reads it once, when the count is done -->
        <p class="moment__line" :aria-live="isCounting ? 'off' : 'polite'">{{ line }}</p>

        <ul v-if="chips.length > 0" class="moment__chips">
          <li v-for="(chip, index) in chips" :key="chip.key" :class="['moment__chip', { 'moment__chip--lit': index < litChipCount }]">
            {{ chip.text }}
            <span class="moment__chip-xp">{{ formatPlus(chip.xp) }}</span>
          </li>
        </ul>

        <!-- New achievements: every card holds its place from the start and slides in on its turn,
             so nothing above moves. The row can be swiped once the count is done. -->
        <div v-if="cards.length > 0" class="moment__achievements">
          <div
            ref="cardRowEl"
            :class="['moment__cards', { 'moment__cards--counting': isCounting }]"
            aria-live="polite"
            @scroll.passive="onCardRowScroll">
            <div v-for="(achievement, index) in cards" :key="achievement.id" :class="getCardClasses(index)">
              <span class="moment__card-icon" aria-hidden="true">{{ achievement.icon }}</span>

              <div class="moment__card-text">
                <span class="moment__card-label">New achievement</span>
                <span class="moment__card-title">{{ achievement.title }}</span>
                <span class="moment__card-desc">{{ achievement.description }}</span>
              </div>

              <span class="moment__card-xp">{{ formatPlus(achievement.xp) }}</span>
            </div>
          </div>

          <!-- The line for the dots is kept from the start when there will be two cards or more -->
          <div v-if="cards.length > 1" class="moment__dots">
            <template v-if="shownCards.length > 1">
              <button
                v-for="(achievement, index) in shownCards"
                :key="achievement.id"
                type="button"
                :class="['moment__dot', { 'moment__dot--active': index === activeCardIndex }]"
                :aria-label="`Achievement ${index + 1} of ${shownCards.length}`"
                @click="scrollToCard(index)"></button>
            </template>
          </div>
        </div>

        <button type="button" class="moment__continue" @click="close">Continue</button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
  /* Above the bottom bar (z-50), like the start countdown */
  .moment {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.25rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    background: rgb(0 0 0 / 0.9);
  }

  .moment__stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    max-width: 28rem;
    margin: auto;
    text-align: center;
  }

  /* ── Ring and level ──────────────────────────────────────────────────────── */

  .moment__dial {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 13.5rem;
    height: 13.5rem;
    flex-shrink: 0;
  }

  /* Turned a quarter, so the ring fills from twelve o'clock */
  .moment__ring {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }

  .moment__track,
  .moment__base,
  .moment__gain {
    fill: none;
    stroke-width: 8;
  }

  .moment__track {
    stroke: #1f2937;
  }

  .moment__base {
    stroke: #1f6b3a;
    stroke-linecap: round;
  }

  .moment__gain {
    stroke: #22c55e;
    stroke-linecap: round;
  }

  .moment__level {
    position: relative;
    width: 100%;
    height: 6rem;
    overflow: hidden;
  }

  .moment__number {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 6rem;
    font-weight: 700;
    line-height: 1;
    color: #4ade80;
  }

  .moment__level-label {
    position: relative;
    margin-top: 0.25rem;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94a3b8;
  }

  /* ── Text and chips ──────────────────────────────────────────────────────── */

  /* Tabular figures, so the number doesn't jitter while it counts */
  .moment__xp {
    margin-top: 1.75rem;
    font-size: 2.25rem;
    font-weight: 700;
    line-height: 1.2;
    color: #fff;
    font-variant-numeric: tabular-nums;
  }

  .moment__line {
    margin-top: 0.5rem;
    font-size: 1.125rem;
    color: #cbd5e1;
  }

  .moment__chips {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.375rem;
    margin-top: 1rem;
  }

  /* Muted until its XP is counted */
  .moment__chip {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.25rem 0.625rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: #64748b;
    background: #111827;
    border-radius: 999px;
    transition:
      color 0.2s ease-out,
      background-color 0.2s ease-out;
  }

  .moment__chip-xp {
    color: #475569;
    transition: color 0.2s ease-out;
  }

  .moment__chip--lit {
    color: #cbd5e1;
    background: #1f2937;
    animation: moment-chip-lit 0.3s ease-out;
  }

  .moment__chip--lit .moment__chip-xp {
    color: #4ade80;
  }

  @keyframes moment-chip-lit {
    50% {
      transform: scale(1.06);
    }
  }

  /* ── Achievement row ─────────────────────────────────────────────────────── */

  .moment__achievements {
    width: 100%;
    margin-top: 1.25rem;
  }

  /* The row runs to the screen edges, past the overlay's padding, so the cards get room */
  .moment__cards {
    position: relative;
    display: flex;
    gap: 0.5rem;
    margin: 0 -1.25rem;
    padding: 0.375rem 0;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }

  /* Spacers at both ends let a lone, first or last card rest in the middle.
     Padding can't: its percentages count from the parent, the cards' from the row. */
  .moment__cards::before,
  .moment__cards::after {
    content: "";
    flex: 0 0 calc((100% - 75%) / 2 - 0.5rem);
  }

  .moment__cards::-webkit-scrollbar {
    display: none;
  }

  /* No swiping into the hidden cards while they're still coming; the row scrolls itself */
  .moment__cards--counting {
    overflow-x: hidden;
  }

  .moment__card {
    display: flex;
    flex: 0 0 75%;
    align-items: center;
    gap: 0.875rem;
    padding: 0.875rem 1rem;
    text-align: left;
    background: #16a34a1a;
    border: 1px solid #16a34a50;
    border-radius: 0.875rem;
    scroll-snap-align: center;
    visibility: hidden;
    transition: box-shadow 0.3s ease-out;
  }

  /* The slide-in starts when the card's turn comes, not when the row is drawn */
  .moment__card--shown {
    visibility: visible;
    animation: moment-card-in 0.42s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  /* The card being counted lights up */
  .moment__card--new {
    box-shadow:
      0 0 0 2px #22c55e88,
      0 0 12px #22c55e44;
  }

  @keyframes moment-card-in {
    from {
      opacity: 0;
      transform: translateX(60px) scale(0.96);
    }
  }

  .moment__card-icon {
    flex-shrink: 0;
    font-size: 2rem;
    line-height: 1;
  }

  .moment__card-text {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }

  .moment__card-label {
    white-space: nowrap;
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #4ade80;
  }

  .moment__card-title {
    font-size: 1rem;
    font-weight: 700;
    color: #fff;
  }

  .moment__card-desc {
    font-size: 0.8125rem;
    color: #cbd5e1;
  }

  .moment__card-xp {
    flex-shrink: 0;
    margin-left: auto;
    font-size: 1rem;
    font-weight: 700;
    color: #4ade80;
  }

  /* The dots are buttons with a bigger tap area than the dot they draw */
  .moment__dots {
    display: flex;
    justify-content: center;
    /* As tall as the dots will be: style.css gives every button 44 px to tap */
    min-height: 44px;
    margin-top: 0.25rem;
  }

  .moment__dot {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.25rem;
    height: 1.5rem;
    padding: 0;
    background: none;
    border: 0;
    cursor: pointer;
  }

  .moment__dot::before {
    content: "";
    width: 0.375rem;
    height: 0.375rem;
    background: #334155;
    border-radius: 999px;
    transition:
      width 0.2s ease-out,
      background-color 0.2s ease-out;
  }

  .moment__dot--active::before {
    width: 1rem;
    background: #4ade80;
  }

  /* ── Continue ────────────────────────────────────────────────────────────── */

  .moment__continue {
    margin-top: 1.25rem;
    padding: 0.75rem 1.5rem;
    font-size: 1rem;
    color: #94a3b8;
    background: none;
    border: 0;
    border-radius: 0.5rem;
    cursor: pointer;
  }

  @media (hover: hover) {
    .moment__continue:hover {
      color: #fff;
    }
  }

  /* ── Transitions ─────────────────────────────────────────────────────────── */

  .moment-enter-active {
    transition: opacity 0.24s ease-out;
  }

  .moment-leave-active {
    transition: opacity 0.34s ease-in;
  }

  .moment-enter-from,
  .moment-leave-to {
    opacity: 0;
  }

  .moment-level-enter-active,
  .moment-level-leave-active {
    transition:
      opacity 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
      transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .moment-level-enter-from {
    opacity: 0;
    transform: translateY(60%);
  }

  .moment-level-leave-to {
    opacity: 0;
    transform: translateY(-60%);
  }

  /* Fades only, without rolling, gliding or popping */
  @media (prefers-reduced-motion: reduce) {
    .moment-level-enter-from,
    .moment-level-leave-to {
      transform: none;
    }

    .moment__card--shown,
    .moment__chip--lit {
      animation: none;
    }
  }
</style>
