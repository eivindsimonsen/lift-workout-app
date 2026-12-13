<script lang="ts" setup>
  import { computed } from "vue";

  type LevelRingSize = "badge" | "hero";

  const props = defineProps<{
    /** How far into the level, 0–1. */
    share: number;
    size: LevelRingSize;
    label?: string;
  }>();

  const RADIUS = 16;

  const strokeWidth = computed(() => {
    if (props.size === "badge") {
      return 3.5;
    }

    return 3;
  });

  // The circle has pathLength 100, so the fill is the share in percent
  const fillLength = computed(() => {
    const share = Math.min(Math.max(props.share, 0), 1);
    return share * 100;
  });

  // Round caps draw a dot even for a zero-length dash
  const hasFill = computed(() => fillLength.value > 0);
</script>

<template>
  <span class="level-ring" :class="`level-ring--${size}`">
    <svg class="level-ring__svg" viewBox="0 0 36 36" aria-hidden="true">
      <circle class="level-ring__track" cx="18" cy="18" :r="RADIUS" :stroke-width="strokeWidth" />
      <circle
        v-if="hasFill"
        class="level-ring__fill"
        cx="18"
        cy="18"
        :r="RADIUS"
        :stroke-width="strokeWidth"
        pathLength="100"
        :stroke-dasharray="`${fillLength} 100`" />
    </svg>

    <span v-if="label" class="level-ring__label">{{ label }}</span>
  </span>
</template>

<style scoped>
  .level-ring {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
  }

  .level-ring--badge {
    width: 1.6rem;
    height: 1.6rem;
  }

  .level-ring--hero {
    width: 4.6rem;
    height: 4.6rem;
  }

  .level-ring__svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }

  .level-ring__track,
  .level-ring__fill {
    fill: none;
  }

  .level-ring__track {
    stroke: #1f2937;
  }

  .level-ring__fill {
    stroke: #22c55e;
    stroke-linecap: round;
  }

  .level-ring__label {
    position: relative;
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .level-ring--badge .level-ring__label {
    font-size: 0.625rem;
    color: #fff;
  }

  .level-ring--hero .level-ring__label {
    font-size: 1.75rem;
    color: #4ade80;
  }
</style>
