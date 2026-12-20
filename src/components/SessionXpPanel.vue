<script lang="ts" setup>
  import { computed, ref } from "vue";
  import { useLevel } from "@/composables/useLevel";
  import { useHybridData } from "@/composables/useHybridData";
  import { getAchievementTitle, getLevelEntryText } from "@/composables/levelRules";
  import { findLevelAchievement } from "@/composables/levelAchievements";
  import type { WorkoutSessionXpEntry } from "@/types/workout";
  import { useUnits } from "@/composables/useUnits";

  type SessionXpPill = "pr" | "goal" | null;

  type SessionXpRow = {
    key: string;
    title: string;
    detail: string;
    pill: SessionXpPill;
    xp: number;
  };

  type SessionXpAchievementRow = {
    key: string;
    icon: string;
    title: string;
    xp: number;
  };

  const props = defineProps<{
    sessionId: string;
  }>();

  /** Shown when an achievement is no longer in the list. */
  const FALLBACK_ACHIEVEMENT_ICON = "🏅";

  const workoutData = useHybridData();
  const { ready, getSessionXp } = useLevel();

  // Closed by default: the summary is enough, the rows take a lot of room
  const isOpen = ref(false);
  const rowsId = `xp-rows-${props.sessionId}`;

  const sessionXp = computed(() => getSessionXp(props.sessionId));

  // Only a session with saved XP holds a place; older sessions never get a panel
  const hasSavedXp = computed(() => {
    const session = workoutData.sessions.value.find((item) => item.id === props.sessionId);
    return Boolean(session?.xp);
  });

  const isPlaceholder = computed(() => !ready.value && hasSavedXp.value);

  const { units, formatNumber } = useUnits();

  const formatPlus = (value: number): string => {
    return `+${formatNumber(value)}`;
  };

  const pillOf = (entry: WorkoutSessionXpEntry): SessionXpPill => {
    if (entry.kind === "record") {
      return "pr";
    }

    if (entry.kind === "target" || entry.kind === "weekGoal") {
      return "goal";
    }

    return null;
  };

  const createRow = (entry: WorkoutSessionXpEntry, index: number): SessionXpRow => {
    const text = getLevelEntryText(entry, units.value);

    // A sub-target's detail is “Goal met”, which the pill already says
    const detail = entry.kind === "target" ? "" : text.detail;

    return {
      key: `${entry.kind}-${index}`,
      title: text.title,
      detail,
      pill: pillOf(entry),
      xp: entry.xp,
    };
  };

  const createAchievementRow = (entry: WorkoutSessionXpEntry, index: number): SessionXpAchievementRow => {
    const achievement = findLevelAchievement(entry.achievementId ?? "", units.value);

    return {
      key: `${entry.achievementId ?? "achievement"}-${index}`,
      icon: achievement?.icon ?? FALLBACK_ACHIEVEMENT_ICON,
      title: getAchievementTitle(entry, units.value),
      xp: entry.xp,
    };
  };

  const rows = computed(() => {
    const entries = sessionXp.value?.entries ?? [];
    const list: SessionXpRow[] = [];

    entries.forEach((entry, index) => {
      if (entry.kind !== "achievement") {
        list.push(createRow(entry, index));
      }
    });

    return list;
  });

  const achievementRows = computed(() => {
    const entries = sessionXp.value?.entries ?? [];
    const list: SessionXpAchievementRow[] = [];

    entries.forEach((entry, index) => {
      if (entry.kind === "achievement") {
        list.push(createAchievementRow(entry, index));
      }
    });

    return list;
  });

  // The bar shows the level as it was around this session: before in muted green, the gain in green
  const bar = computed(() => {
    if (!sessionXp.value) {
      return {
        beforePercent: 0,
        gainPercent: 0,
      };
    }

    const { before, after } = sessionXp.value;
    const isNewLevel = after.level > before.level;

    // On a new level the bar starts from zero in the new level
    const beforeShare = isNewLevel ? 0 : before.share;
    const gainShare = Math.max(after.share - beforeShare, 0);

    return {
      beforePercent: beforeShare * 100,
      gainPercent: gainShare * 100,
    };
  });

  const levelXpText = computed(() => {
    if (!sessionXp.value) {
      return "";
    }

    const { xpIntoLevel, xpForLevel } = sessionXp.value.after;
    return `${formatNumber(xpIntoLevel)} / ${formatNumber(xpForLevel)} XP`;
  });

  const remainingText = computed(() => {
    if (!sessionXp.value) {
      return "";
    }

    const { xpToNext, level } = sessionXp.value.after;
    return `${formatNumber(xpToNext)} XP to level ${level + 1}`;
  });

  const progressText = computed(() => `${levelXpText.value} · ${remainingText.value}`);
</script>

<template>
  <!-- Placeholder in the panel's shape until the level data is read -->
  <section v-if="isPlaceholder" class="xp-panel" aria-hidden="true">
    <span class="xp-ph-head">
      <span class="xp-ph-bar skeleton w-20"></span>
      <span class="xp-ph-bar xp-ph-bar--total skeleton w-24"></span>
    </span>
    <span class="xp-ph-bar xp-ph-bar--track skeleton"></span>
    <span class="xp-ph-bar skeleton w-48"></span>
  </section>

  <section v-else-if="ready && sessionXp" class="xp-panel">
    <!-- The summary opens the rows: the whole summary is the button, inside the heading -->
    <h2>
      <button type="button" class="xp-summary" :aria-expanded="isOpen" :aria-controls="rowsId" @click="isOpen = !isOpen">
        <span class="xp-head">
          <span class="xp-title">Earned</span>
          <span class="xp-head__end">
            <span class="xp-total">
              {{ formatPlus(sessionXp.xp) }}
              <span class="xp-total__unit">XP</span>
            </span>
            <svg
              :class="['xp-chevron', { 'xp-chevron--open': isOpen }]"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7" />
            </svg>
          </span>
        </span>

        <span class="xp-bar" role="img" :aria-label="progressText">
          <span class="xp-bar__before" :style="{ width: `${bar.beforePercent}%` }"></span>
          <span class="xp-bar__gain" :style="{ width: `${bar.gainPercent}%` }"></span>
        </span>

        <!-- Two parts, so a narrow phone breaks between them and never inside one -->
        <span class="xp-progress">
          <span>
            <span class="xp-level">Level {{ sessionXp.after.level }}</span>
            · {{ levelXpText }}
          </span>
          <span class="xp-progress__remaining">{{ remainingText }}</span>
        </span>
      </button>
    </h2>

    <!-- v-show, so aria-controls always points at an element -->
    <ul v-show="isOpen" :id="rowsId" class="xp-rows">
      <li v-for="row in rows" :key="row.key" class="xp-row">
        <div class="xp-row__text">
          <span class="xp-row__title">
            {{ row.title }}
            <span v-if="row.pill === 'pr'" class="xp-pill xp-pill--pr">PR</span>
            <span v-if="row.pill === 'goal'" class="xp-pill xp-pill--goal">Goal met</span>
          </span>
          <span v-if="row.detail" class="xp-row__detail">{{ row.detail }}</span>
        </div>

        <span class="xp-row__xp">{{ formatPlus(row.xp) }}</span>
      </li>

      <li v-for="row in achievementRows" :key="row.key" class="xp-row">
        <span class="xp-row__icon" aria-hidden="true">{{ row.icon }}</span>

        <div class="xp-row__text">
          <span class="xp-row__title">{{ row.title }}</span>
          <span class="xp-row__detail">New achievement</span>
        </div>

        <span class="xp-row__xp">{{ formatPlus(row.xp) }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
  .xp-panel {
    display: block;
    padding: 1.125rem;
    background: var(--lift-panel);
    border: 1px solid var(--lift-panel-edge);
    box-shadow: var(--lift-panel-shadow);
    backdrop-filter: blur(20px) saturate(150%);
    -webkit-backdrop-filter: blur(20px) saturate(150%);
    border-radius: 1rem;
  }

  /* The summary is one button: reset to look like the panel's own text */
  .xp-summary {
    display: block;
    width: 100%;
    text-align: left;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .xp-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .xp-head__end {
    display: flex;
    align-items: center;
    gap: 0.375rem;
  }

  .xp-chevron {
    flex-shrink: 0;
    width: 1rem;
    height: 1rem;
    color: #64748b;
    transition: transform 0.15s ease;
  }

  .xp-chevron--open {
    transform: rotate(180deg);
  }

  .xp-title {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94a3b8;
  }

  .xp-level {
    font-weight: 600;
    color: #4ade80;
    white-space: nowrap;
  }

  .xp-total {
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1.2;
    color: #4ade80;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .xp-total__unit {
    font-size: 0.75rem;
    font-weight: 500;
    color: #94a3b8;
  }

  /* ── Level bar ───────────────────────────────────────────────────────────── */

  .xp-bar {
    display: flex;
    height: 0.5rem;
    margin-top: 0.75rem;
    overflow: hidden;
    background: #0d1117;
    border-radius: 4px;
  }

  .xp-bar__before {
    background: #1f6b3a;
  }

  .xp-bar__gain {
    background: #22c55e;
    border-radius: 0 4px 4px 0;
  }

  .xp-progress {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    column-gap: 0.75rem;
    margin-top: 0.5rem;
    font-size: 0.8125rem;
    color: #94a3b8;
  }

  .xp-progress__remaining {
    color: #64748b;
  }

  /* ── Rows ────────────────────────────────────────────────────────────────── */

  .xp-rows {
    margin-top: 1rem;
  }

  .xp-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.875rem 0;
    border-top: 1px solid #1f2937;
  }

  .xp-row__icon {
    flex-shrink: 0;
    width: 2rem;
    font-size: 1.375rem;
    line-height: 1;
    text-align: center;
  }

  .xp-row__text {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }

  .xp-row__title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.9375rem;
    font-weight: 600;
    color: #f1f5f9;
  }

  .xp-row__detail {
    font-size: 0.75rem;
    color: #64748b;
  }

  .xp-row__xp {
    flex-shrink: 0;
    margin-left: auto;
    font-size: 0.875rem;
    font-weight: 700;
    color: #4ade80;
    font-variant-numeric: tabular-nums;
  }

  /* ── Pills ───────────────────────────────────────────────────────────────── */

  .xp-pill {
    flex-shrink: 0;
    padding: 0.0625rem 0.4375rem;
    font-size: 0.625rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    border-radius: 999px;
  }

  .xp-pill--pr {
    color: #fdba74;
    background: #f9731618;
    border: 1px solid #f9731640;
  }

  .xp-pill--goal {
    color: #4ade80;
    background: #16a34a1a;
    border: 1px solid #16a34a50;
  }

  /* ── Placeholders ────────────────────────────────────────────────────────── */

  .xp-ph-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .xp-ph-bar {
    height: 0.75rem;
  }

  .xp-ph-head + .xp-ph-bar,
  .xp-ph-bar + .xp-ph-bar {
    margin-top: 0.75rem;
  }

  .xp-ph-bar--total {
    height: 1.5rem;
  }

  .xp-ph-bar--track {
    height: 0.5rem;
  }
</style>
