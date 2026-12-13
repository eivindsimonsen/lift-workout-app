<script lang="ts" setup>
  /**
   * The moment after a session: the ring fills with the XP the session gave, then any
   * new achievements one at a time.
   */
  import { computed, onBeforeUnmount, ref, watch } from "vue";
  import { useLevel, type LevelSessionXp } from "@/composables/useLevel";
  import { useGoalStreak } from "@/composables/useGoalStreak";
  import { useSessionXpMoment } from "@/composables/useSessionXpMoment";
  import { useBodyScrollLock } from "@/composables/useBodyScrollLock";
  import { vibrate } from "@/composables/useHaptics";
  import { getLevelEntryText, type LevelProgress } from "@/composables/levelRules";
  import type { LevelAchievement } from "@/composables/levelAchievements";

  type MomentChip = {
    key: string;
    text: string;
    xp: number;
  };

  /** One turn of the ring inside one level. `base` is the muted part from before the session. */
  type RingLap = {
    level: number;
    base: number;
    from: number;
    to: number;
  };

  /** How long the session's XP may take to appear before the moment is skipped. */
  const XP_WAIT_MS = 3000;

  // The ring takes about this long per full turn, within these bounds in total
  const MS_PER_TURN = 1100;
  const MIN_RING_MS = 700;
  const MAX_RING_MS = 2600;

  // A short pause on the full ring before it starts over in the new level.
  // The pauses share a total, so a jump of many levels doesn't drag on.
  const LEVEL_UP_PAUSE_MS = 220;
  const MAX_PAUSE_TOTAL_MS = 440;

  const { ready, getSessionXp } = useLevel();
  const { thisWeekStreak, current: streakWeeks } = useGoalStreak();
  const { momentRequest } = useSessionXpMoment();

  const overlayEl = ref<HTMLElement | null>(null);
  const isOpen = ref(false);

  const xp = ref(0);
  const line = ref("");
  const chips = ref<MomentChip[]>([]);
  const cards = ref<LevelAchievement[]>([]);

  // -1 until the ring is done; then the index of the achievement on show
  const cardIndex = ref(-1);

  const ringLevel = ref(1);
  const ringBase = ref(0);
  const ringShare = ref(0);

  const card = computed(() => cards.value[cardIndex.value] ?? null);

  useBodyScrollLock(() => isOpen.value, overlayEl);

  // ---------------------------------------------------------------------------
  // Text
  // ---------------------------------------------------------------------------

  const formatNumber = (value: number): string => {
    return value.toLocaleString("no-NO");
  };

  const formatPlus = (value: number): string => {
    return `+${formatNumber(value)}`;
  };

  const toNextLevelText = (after: LevelProgress): string => {
    return `${formatNumber(after.xpToNext)} XP til nivå ${after.level + 1}`;
  };

  const weeksInRowText = (weeks: number): string => {
    if (weeks === 1) {
      return "1 uke på rad";
    }

    return `${weeks} uker på rad`;
  };

  /** The line under the XP: the week goal, the session count, a new level, or what's left. */
  const buildSessionLine = (sessionXp: LevelSessionXp): string => {
    const hasWeekGoal = sessionXp.entries.some((entry) => entry.kind === "weekGoal");
    if (hasWeekGoal) {
      return `Ukesmålet nådd · ${toNextLevelText(sessionXp.after)}`;
    }

    const streak = thisWeekStreak.value;
    const isSessionCountReached = streak.isReached && streak.sessions === streak.target;
    if (isSessionCountReached) {
      return `${streak.sessions} av ${streak.target} økter · ${weeksInRowText(streakWeeks.value)}`;
    }

    const isNewLevel = sessionXp.after.level > sessionXp.before.level;
    if (isNewLevel) {
      return "Nytt nivå!";
    }

    return toNextLevelText(sessionXp.after);
  };

  const buildChips = (sessionXp: LevelSessionXp): MomentChip[] => {
    const list: MomentChip[] = [];

    sessionXp.entries.forEach((entry, index) => {
      if (entry.kind === "achievement") {
        return;
      }

      list.push({
        key: `${entry.kind}-${index}`,
        text: getLevelEntryText(entry).chip,
        xp: entry.xp,
      });
    });

    return list;
  };

  // ---------------------------------------------------------------------------
  // Ring
  // ---------------------------------------------------------------------------

  /** The turns from one level and share to another: up to the full ring, then on from 0. */
  const buildLaps = (before: LevelProgress, after: LevelProgress): RingLap[] => {
    if (after.level === before.level) {
      return [
        {
          level: before.level,
          base: before.share,
          from: before.share,
          to: after.share,
        },
      ];
    }

    const laps: RingLap[] = [
      {
        level: before.level,
        base: before.share,
        from: before.share,
        to: 1,
      },
    ];

    for (let level = before.level + 1; level < after.level; level++) {
      laps.push({
        level,
        base: 0,
        from: 0,
        to: 1,
      });
    }

    laps.push({
      level: after.level,
      base: 0,
      from: 0,
      to: after.share,
    });

    return laps;
  };

  const isReducedMotion = (): boolean => {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  };

  const easeOutCubic = (t: number): number => {
    return 1 - Math.pow(1 - t, 3);
  };

  const showLap = (lap: RingLap, share: number) => {
    ringLevel.value = lap.level;
    ringBase.value = lap.base;
    ringShare.value = share;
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

  /** Moves the ring's share from `lap.from` to `lap.to` over `ms`. */
  const animateLap = (lap: RingLap, ms: number, isLast: boolean, run: number): Promise<void> => {
    return new Promise((resolve) => {
      const startTime = performance.now();

      const step = (now: number) => {
        if (isStale(run)) {
          resolve();
          return;
        }

        const progressShare = ms > 0 ? Math.min((now - startTime) / ms, 1) : 1;
        const eased = isLast ? easeOutCubic(progressShare) : progressShare;
        showLap(lap, lap.from + (lap.to - lap.from) * eased);

        if (progressShare < 1) {
          frame = requestAnimationFrame(step);
          return;
        }

        resolve();
      };

      frame = requestAnimationFrame(step);
    });
  };

  // Where the ring ends, so «Fortsett» can skip to it
  let finalLap: RingLap | null = null;

  const playRing = async (laps: RingLap[], run: number) => {
    const lastLap = laps[laps.length - 1];
    if (!lastLap) {
      return;
    }

    finalLap = lastLap;

    const isLevelUp = laps.length > 1;

    if (isReducedMotion()) {
      showLap(lastLap, lastLap.to);
      if (isLevelUp) {
        vibrate([100, 50, 100]);
      }
      return;
    }

    const totalLength = laps.reduce((sum, lap) => sum + (lap.to - lap.from), 0);
    const totalMs = Math.min(Math.max(totalLength * MS_PER_TURN, MIN_RING_MS), MAX_RING_MS);

    const levelUps = laps.length - 1;
    const pauseMs = Math.min(LEVEL_UP_PAUSE_MS, MAX_PAUSE_TOTAL_MS / Math.max(levelUps, 1));

    for (const [index, lap] of laps.entries()) {
      const isLast = index === laps.length - 1;
      const lapMs = totalLength > 0 ? (totalMs * (lap.to - lap.from)) / totalLength : 0;

      await animateLap(lap, lapMs, isLast, run);
      if (isStale(run)) {
        return;
      }

      if (!isLast) {
        await wait(pauseMs);
      }
    }

    if (isLevelUp) {
      vibrate([100, 50, 100]);
    }
  };

  // Muted part from before the session, then the new XP after it; pathLength is 100
  const baseDash = computed(() => `${ringBase.value * 100} 100`);
  const gainDash = computed(() => `${Math.max(ringShare.value - ringBase.value, 0) * 100} 100`);
  const gainOffset = computed(() => -ringBase.value * 100);

  // Round caps draw a dot even for a zero-length dash
  const hasBase = computed(() => ringBase.value > 0);
  const hasGain = computed(() => ringShare.value > ringBase.value);

  // ---------------------------------------------------------------------------
  // Open, advance and close
  // ---------------------------------------------------------------------------

  const open = () => {
    currentRun += 1;
    clearTimers();

    cardIndex.value = -1;
    isOpen.value = true;
    vibrate(100);

    return currentRun;
  };

  const showNextCard = () => {
    cardIndex.value += 1;
    vibrate([60, 40, 60]);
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

    const run = open();

    xp.value = sessionXp.xp;
    line.value = buildSessionLine(sessionXp);
    chips.value = buildChips(sessionXp);
    cards.value = sessionXp.achievements;

    const laps = buildLaps(sessionXp.before, sessionXp.after);
    const [firstLap] = laps;
    if (firstLap) {
      showLap(firstLap, firstLap.from);
    }

    await playRing(laps, run);
    if (isStale(run)) {
      return;
    }

    if (cards.value.length > 0) {
      showNextCard();
    }
  };

  const close = () => {
    currentRun += 1;
    clearTimers();

    isOpen.value = false;
  };

  /** Stops the ring where it would have ended. */
  const skipRing = () => {
    currentRun += 1;
    clearTimers();

    if (finalLap) {
      showLap(finalLap, finalLap.to);
    }
  };

  /** «Fortsett»: the next achievement, or out when there are no more. */
  const proceed = () => {
    const hasNextCard = cardIndex.value + 1 < cards.value.length;
    if (!hasNextCard) {
      close();
      return;
    }

    // Tapped while the ring still fills: the achievements aren't skipped
    const isRingDone = cardIndex.value >= 0;
    if (!isRingDone) {
      skipRing();
    }

    showNextCard();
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
    <div v-if="isOpen" ref="overlayEl" class="moment" role="dialog" aria-modal="true" aria-label="XP for økta">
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
          <span class="moment__level-label">Nivå</span>
        </div>

        <p class="moment__xp">{{ formatPlus(xp) }} XP</p>
        <p class="moment__line" aria-live="polite">{{ line }}</p>

        <ul v-if="chips.length > 0" class="moment__chips">
          <li v-for="chip in chips" :key="chip.key" class="moment__chip">
            {{ chip.text }}
            <span class="moment__chip-xp">{{ formatPlus(chip.xp) }}</span>
          </li>
        </ul>

        <!-- New achievements, one at a time -->
        <Transition name="moment-card" mode="out-in">
          <div v-if="card" :key="card.id" class="moment__card" aria-live="polite">
            <span class="moment__card-icon" aria-hidden="true">{{ card.icon }}</span>

            <div class="moment__card-text">
              <span class="moment__card-label">Ny prestasjon</span>
              <span class="moment__card-title">{{ card.title }}</span>
              <span class="moment__card-desc">{{ card.description }}</span>
            </div>

            <span class="moment__card-xp">{{ formatPlus(card.xp) }}</span>
          </div>
        </Transition>

        <button type="button" class="moment__continue" @click="proceed">Fortsett</button>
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

  .moment__xp {
    margin-top: 1.75rem;
    font-size: 2.25rem;
    font-weight: 700;
    line-height: 1.2;
    color: #fff;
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

  .moment__chip {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.25rem 0.625rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: #cbd5e1;
    background: #1f2937;
    border-radius: 999px;
  }

  .moment__chip-xp {
    color: #4ade80;
  }

  /* ── Achievement card ────────────────────────────────────────────────────── */

  .moment__card {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    width: 100%;
    margin-top: 1.25rem;
    padding: 0.875rem 1rem;
    text-align: left;
    background: #16a34a1a;
    border: 1px solid #16a34a50;
    border-radius: 0.875rem;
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

  .moment-card-enter-active {
    transition:
      opacity 0.26s ease-out,
      transform 0.26s ease-out;
  }

  .moment-card-leave-active {
    transition:
      opacity 0.16s ease-in,
      transform 0.16s ease-in;
  }

  .moment-card-enter-from {
    opacity: 0;
    transform: translateY(8px);
  }

  .moment-card-leave-to {
    opacity: 0;
    transform: translateY(-8px);
  }

  /* Fades only, without rolling or gliding */
  @media (prefers-reduced-motion: reduce) {
    .moment-level-enter-from,
    .moment-level-leave-to,
    .moment-card-enter-from,
    .moment-card-leave-to {
      transform: none;
    }
  }
</style>
