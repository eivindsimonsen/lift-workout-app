<script lang="ts" setup>
  import { computed } from "vue";
  import Breadcrumbs from "@/components/Breadcrumbs.vue";
  import LevelRing from "@/components/LevelRing.vue";
  import LevelWeeklyChart from "@/components/LevelWeeklyChart.vue";
  import LevelAchievementList from "@/components/LevelAchievementList.vue";
  import { useLevel } from "@/composables/useLevel";
  import { useUnits } from "@/composables/useUnits";
  import { LEVEL_XP_RULES } from "@/composables/levelRules";
  import { LEVEL_ACHIEVEMENT_XP } from "@/composables/levelAchievements";

  type LevelXpRuleRow = {
    label: string;
    value: string;
  };

  const { ready, progress, achievements, weeklyXp, thisWeekXp, averageWeekXp } = useLevel();

  // Fade in only when the content replaces placeholders, not on every visit
  const isFadeIn = !ready.value;

  /** Rows of placeholders in the achievement panel, as many as it shows. */
  const ACHIEVEMENT_PLACEHOLDER_ROWS = 8;

  const { formatNumber } = useUnits();

  const formatPlus = (value: number): string => {
    return `+${formatNumber(value)}`;
  };

  const totalXpText = computed(() => `${formatNumber(progress.value.totalXp)} XP total`);

  // Two lines, so the text never breaks in the middle on a narrow phone
  const levelProgressText = computed(() => {
    const { xpIntoLevel, xpForLevel } = progress.value;
    return `${formatNumber(xpIntoLevel)} / ${formatNumber(xpForLevel)} XP`;
  });

  const levelRemainingText = computed(() => {
    const { xpToNext, level } = progress.value;
    return `${formatNumber(xpToNext)} XP to level ${level + 1}`;
  });

  const earnedCount = computed(() => {
    return achievements.value.filter((achievement) => achievement.isEarned).length;
  });

  const achievementXpRange = computed(() => {
    const amounts = Object.values(LEVEL_ACHIEVEMENT_XP);
    const lowest = Math.min(...amounts);
    const highest = Math.max(...amounts);

    return `${formatPlus(lowest)} – ${formatNumber(highest)}`;
  });

  const xpRuleRows = computed<LevelXpRuleRow[]>(() => [
    {
      label: "Session completed",
      value: formatPlus(LEVEL_XP_RULES.session),
    },
    {
      label: "Every minute of the session",
      value: formatPlus(LEVEL_XP_RULES.perSessionMinute),
    },
    {
      label: "Every set",
      value: formatPlus(LEVEL_XP_RULES.perStrengthSet),
    },
    {
      label: "Every minute of cardio",
      value: formatPlus(LEVEL_XP_RULES.perCardioMinute),
    },
    {
      label: "New record",
      value: formatPlus(LEVEL_XP_RULES.record),
    },
    {
      label: "Every part of the weekly goal",
      value: formatPlus(LEVEL_XP_RULES.perTargetMet),
    },
    {
      label: "Whole weekly goal",
      value: `${formatPlus(LEVEL_XP_RULES.perGoalSet)} per goal set`,
    },
    {
      label: "Achievement",
      value: achievementXpRange.value,
    },
  ]);
</script>

<template>
  <div class="space-y-5 pb-24 md:pb-8">
    <Breadcrumbs
      :breadcrumbs="[
        { name: 'Sessions', path: '/' },
        { name: 'Level' },
      ]" />

    <!-- Header -->
    <header class="flex items-center gap-3">
      <router-link
        to="/"
        class="inline-flex items-center justify-center w-10 h-10 flex-shrink-0 bg-[#3F302A] hover:bg-[#4A3A32] rounded-lg transition-colors"
        aria-label="Back to sessions">
        <svg class="w-5 h-5 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
        </svg>
      </router-link>

      <div class="min-w-0">
        <h1 class="lv-title">Level</h1>
        <p v-if="ready" :class="['lv-meta', { 'fade-in': isFadeIn }]">
          <span>{{ totalXpText }}</span>
        </p>
        <p v-else class="lv-meta" aria-hidden="true">
          <span class="lv-ph-bar skeleton w-44"></span>
        </p>
      </div>
    </header>

    <!-- Level, this week and XP per week -->
    <section class="lv-panel">
      <div v-if="ready" :class="['lv-level', { 'fade-in': isFadeIn }]">
        <LevelRing :share="progress.share" size="hero" :label="String(progress.level)" />

        <div class="lv-level__text">
          <p class="lv-level__name">Level {{ progress.level }}</p>
          <p class="lv-level__title">{{ progress.title }}</p>
          <p class="lv-level__progress">{{ levelProgressText }}</p>
          <p class="lv-level__remaining">{{ levelRemainingText }}</p>
        </div>
      </div>
      <div v-else class="lv-level" aria-hidden="true">
        <span class="lv-ph-ring skeleton skeleton--circle"></span>

        <div class="lv-level__text">
          <span class="lv-ph-bar lv-ph-bar--name skeleton w-20"></span>
          <span class="lv-ph-bar skeleton w-24"></span>
          <span class="lv-ph-bar skeleton w-28"></span>
          <span class="lv-ph-bar skeleton w-32"></span>
        </div>
      </div>

      <dl class="lv-stats lv-divider">
        <div class="lv-stat">
          <dt>This week</dt>
          <dd v-if="ready" :class="{ 'fade-in': isFadeIn }">
            {{ formatNumber(thisWeekXp) }}
            <span class="lv-stat__unit">XP</span>
          </dd>
          <dd v-else aria-hidden="true">
            <span class="lv-ph-bar lv-ph-bar--stat skeleton w-20"></span>
          </dd>
        </div>

        <div class="lv-stat">
          <dt>Avg per week</dt>
          <dd v-if="ready" :class="{ 'fade-in': isFadeIn }">
            {{ formatNumber(averageWeekXp) }}
            <span class="lv-stat__unit">XP</span>
          </dd>
          <dd v-else aria-hidden="true">
            <span class="lv-ph-bar lv-ph-bar--stat skeleton w-20"></span>
          </dd>
        </div>
      </dl>

      <div class="lv-divider">
        <LevelWeeklyChart v-if="ready" :class="{ 'fade-in': isFadeIn }" :weeks="weeklyXp" />
        <div v-else aria-hidden="true">
          <span class="lv-ph-bar skeleton w-24"></span>
          <span class="lv-ph-chart skeleton"></span>
        </div>
      </div>
    </section>

    <!-- Achievements -->
    <section class="lv-panel">
      <div class="lv-section-head">
        <h2 class="lv-section-title">Achievements</h2>
        <span v-if="ready" class="lv-section-meta">{{ earnedCount }} of {{ achievements.length }}</span>
      </div>

      <LevelAchievementList v-if="ready" :class="{ 'fade-in': isFadeIn }" :achievements="achievements" />
      <ul v-else class="lv-ph-list" aria-hidden="true">
        <li v-for="row in ACHIEVEMENT_PLACEHOLDER_ROWS" :key="row" class="lv-ph-row">
          <span class="lv-ph-icon skeleton skeleton--circle"></span>
          <span class="lv-ph-row__text">
            <span class="lv-ph-bar skeleton w-28"></span>
            <span class="lv-ph-bar skeleton w-40"></span>
          </span>
        </li>
      </ul>
    </section>

    <!-- How XP is earned -->
    <section class="lv-panel">
      <h2 class="lv-section-title">How you earn XP</h2>

      <ul class="lv-rules">
        <li v-for="rule in xpRuleRows" :key="rule.label" class="lv-rule">
          <span class="lv-rule__label">{{ rule.label }}</span>
          <span class="lv-rule__value">{{ rule.value }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
  /* ── Header ──────────────────────────────────────────────────────────────── */

  .lv-title {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.2;
    color: #fff;
  }

  .lv-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.625rem;
    min-height: 1.25rem;
    margin-top: 0.25rem;
    font-size: 0.8125rem;
    color: #94a3b8;
  }

  /* ── Panels ──────────────────────────────────────────────────────────────── */

  .lv-panel {
    padding: 1.125rem;
    background: var(--lift-panel);
    border: 1px solid var(--lift-panel-edge);
    box-shadow: var(--lift-panel-shadow);
    backdrop-filter: blur(20px) saturate(150%);
    -webkit-backdrop-filter: blur(20px) saturate(150%);
    border-radius: 1rem;
  }

  .lv-divider {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid #1f2937;
  }

  .lv-section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .lv-section-title {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94a3b8;
  }

  .lv-section-meta {
    font-size: 0.75rem;
    font-weight: 600;
    color: #4ade80;
    white-space: nowrap;
  }

  /* ── Level ───────────────────────────────────────────────────────────────── */

  .lv-level {
    display: flex;
    align-items: center;
    gap: 1rem;
  }

  .lv-level__text {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }

  .lv-level__name {
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1.2;
    color: #fff;
  }

  .lv-level__title {
    font-size: 0.875rem;
    font-weight: 600;
    color: #4ade80;
  }

  .lv-level__progress {
    margin-top: 0.25rem;
    font-size: 0.8125rem;
    color: #94a3b8;
  }

  .lv-level__remaining {
    font-size: 0.8125rem;
    color: #64748b;
  }

  /* ── Key figures ─────────────────────────────────────────────────────────── */

  .lv-stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.875rem 1rem;
  }

  .lv-stat dt {
    font-size: 0.6875rem;
    color: #64748b;
  }

  .lv-stat dd {
    margin-top: 0.125rem;
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1.15;
    color: #fff;
    white-space: nowrap;
  }

  .lv-stat__unit {
    font-size: 0.8125rem;
    font-weight: 500;
    color: #94a3b8;
  }

  /* ── How XP is earned ────────────────────────────────────────────────────── */

  .lv-rules {
    margin-top: 0.5rem;
  }

  .lv-rule {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    padding: 0.875rem 0;
  }

  .lv-rule + .lv-rule {
    border-top: 1px solid #1f2937;
  }

  .lv-rule__label {
    font-size: 0.9375rem;
    font-weight: 600;
    color: #f1f5f9;
  }

  .lv-rule__value {
    margin-left: auto;
    font-size: 0.875rem;
    font-weight: 600;
    color: #4ade80;
    text-align: right;
  }

  /* ── Placeholders ────────────────────────────────────────────────────────── */

  .lv-ph-bar {
    height: 0.75rem;
  }

  .lv-ph-bar--name {
    height: 1.25rem;
  }

  .lv-ph-bar--stat {
    height: 1.4rem;
  }

  .lv-ph-ring {
    flex-shrink: 0;
    width: 4.6rem;
    height: 4.6rem;
  }

  .lv-level__text .lv-ph-bar + .lv-ph-bar {
    margin-top: 0.375rem;
  }

  .lv-ph-chart {
    height: 180px;
    margin-top: 1.25rem;
  }

  .lv-ph-list {
    margin-top: 0.75rem;
  }

  .lv-ph-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0;
  }

  .lv-ph-icon {
    flex-shrink: 0;
    width: 2rem;
    height: 2rem;
  }

  .lv-ph-row__text {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }
</style>
