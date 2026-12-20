<script lang="ts" setup>
  import { computed, ref } from "vue";
  import type { LevelAchievement } from "@/composables/levelAchievements";
  import { useUnits } from "@/composables/useUnits";

  /**
   * The achievements as compact rows: earned ones first, newest on top, with
   * date and XP; the rest in grey with the XP they would give.
   */
  const props = defineProps<{
    achievements: LevelAchievement[];
  }>();

  /** How many rows show before “Show all”. */
  const PREVIEW_COUNT = 8;

  const isShowingAll = ref(false);

  const timeOf = (achievement: LevelAchievement): number => {
    if (!achievement.earnedAt) {
      return 0;
    }

    return achievement.earnedAt.getTime();
  };

  const sortedAchievements = computed(() => {
    const earned = props.achievements.filter((achievement) => achievement.isEarned);
    const locked = props.achievements.filter((achievement) => !achievement.isEarned);

    const newestFirst = [...earned].sort((a, b) => timeOf(b) - timeOf(a));

    return [...newestFirst, ...locked];
  });

  const visibleAchievements = computed(() => {
    if (isShowingAll.value) {
      return sortedAchievements.value;
    }

    return sortedAchievements.value.slice(0, PREVIEW_COUNT);
  });

  const hasMore = computed(() => sortedAchievements.value.length > PREVIEW_COUNT);

  const toggleText = computed(() => {
    if (isShowingAll.value) {
      return "Show fewer";
    }

    return `Show all (${sortedAchievements.value.length})`;
  });

  const { formatDate, formatNumber } = useUnits();

  /** “3 Nov” or “Nov 3”, with the year only when it isn't this year. */
  const formatEarnedDate = (date: Date): string => {
    const isThisYear = date.getFullYear() === new Date().getFullYear();

    const options: Intl.DateTimeFormatOptions = {
      day: "numeric",
      month: "short",
    };

    if (!isThisYear) {
      options.year = "numeric";
    }

    return formatDate(date, options);
  };

  const formatXp = (xp: number): string => {
    return `+${formatNumber(xp)}`;
  };
</script>

<template>
  <div>
    <ul class="lach">
      <li
        v-for="achievement in visibleAchievements"
        :key="achievement.id"
        :class="['lach__row', { 'lach__row--locked': !achievement.isEarned }]">
        <span class="lach__icon" aria-hidden="true">{{ achievement.icon }}</span>

        <span class="lach__text">
          <span class="lach__title">{{ achievement.title }}</span>
          <span class="lach__desc">{{ achievement.description }}</span>
          <span v-if="achievement.earnedAt" class="lach__date">Earned {{ formatEarnedDate(achievement.earnedAt) }}</span>
        </span>

        <span class="lach__xp">{{ formatXp(achievement.xp) }}</span>
      </li>
    </ul>

    <button v-if="hasMore" type="button" class="lach__more" @click="isShowingAll = !isShowingAll">
      {{ toggleText }}
    </button>
  </div>
</template>

<style scoped>
  .lach {
    display: grid;
    gap: 0.25rem 1rem;
    margin-top: 0.75rem;
  }

  @media (min-width: 640px) {
    .lach {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .lach__row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0;
  }

  .lach__icon {
    flex-shrink: 0;
    width: 2rem;
    font-size: 1.375rem;
    line-height: 1;
    text-align: center;
  }

  .lach__text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .lach__title {
    font-size: 0.875rem;
    font-weight: 600;
    color: #f1f5f9;
  }

  .lach__desc,
  .lach__date {
    font-size: 0.75rem;
    color: #64748b;
  }

  .lach__xp {
    flex-shrink: 0;
    margin-left: auto;
    font-size: 0.8125rem;
    font-weight: 700;
    color: #4ade80;
    font-variant-numeric: tabular-nums;
  }

  /* Not yet earned: still readable as a goal, clearly not a trophy */
  .lach__row--locked .lach__icon {
    filter: grayscale(1);
    opacity: 0.4;
  }

  .lach__row--locked .lach__title {
    color: #64748b;
  }

  .lach__row--locked .lach__xp {
    font-weight: 600;
    color: #475569;
  }

  /* A text button, but with a full 44 px touch target */
  .lach__more {
    display: inline-flex;
    align-items: center;
    min-height: 2.75rem;
    margin-top: 0.125rem;
    padding: 0 0.25rem 0 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: #f97316;
    cursor: pointer;
  }
</style>
