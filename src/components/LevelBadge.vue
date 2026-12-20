<script lang="ts" setup>
  import { computed } from "vue";
  import LevelRing from "@/components/LevelRing.vue";
  import { useLevel } from "@/composables/useLevel";

  const { ready, progress } = useLevel();

  // Fade in only when the badge replaces a placeholder, not on every visit
  const isFadeIn = !ready.value;

  const levelText = computed(() => `Level ${progress.value.level}`);
  const levelNumber = computed(() => String(progress.value.level));
  const ariaLabel = computed(() => `${levelText.value}. Open the level page`);
</script>

<template>
  <router-link v-if="ready" to="/level" :class="['level-badge', { 'fade-in': isFadeIn }]" :aria-label="ariaLabel">
    <LevelRing :share="progress.share" size="badge" :label="levelNumber" />
    <span class="level-badge__text">{{ levelText }}</span>
  </router-link>

  <!-- Placeholder until the sessions and the level start are read -->
  <span v-else class="level-badge" aria-hidden="true">
    <span class="level-badge__ring skeleton skeleton--circle"></span>
    <span class="level-badge__bar skeleton"></span>
  </span>
</template>

<style scoped>
  .level-badge {
    position: relative;
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.4rem;
    box-sizing: border-box;
    height: 2.25rem;
    padding: 0 0.75rem 0 0.3rem;
    border: 1px solid var(--lift-panel-edge);
    border-radius: 999px;
    background: var(--lift-panel);
    box-shadow: var(--lift-panel-shadow);
    backdrop-filter: blur(20px) saturate(150%);
    -webkit-backdrop-filter: blur(20px) saturate(150%);
    white-space: nowrap;
    transition: border-color 0.15s;
  }

  /* The pill is 36 px; this makes the touch area 44 px */
  .level-badge::before {
    content: "";
    position: absolute;
    inset: -0.25rem 0;
  }

  a.level-badge:active {
    border-color: #374151;
  }

  .level-badge__text {
    font-size: 0.75rem;
    font-weight: 600;
    color: #f1f5f9;
  }

  .level-badge__ring {
    width: 1.6rem;
    height: 1.6rem;
  }

  .level-badge__bar {
    width: 2.75rem;
    height: 0.625rem;
  }
</style>
