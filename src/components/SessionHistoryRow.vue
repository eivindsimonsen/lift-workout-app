<script setup lang="ts">
/**
 * One finished session as a row that opens it: the template's colour dot and name,
 * a meta line under it, and optionally a figure on the right. Used by the History
 * page and the History panel on the exercise page, so the two always look the same.
 */

type SessionHistoryRowProps = {
  sessionId: string
  name: string
  /** The template's colour; grey when it has none. */
  color: string
  /** "Thu 15 Oct, 18:42 · 1 hr 5 min" */
  meta: string
  /** The figure on the right, like the volume. Left out, the row has no right side. */
  value?: string
  unit?: string
  label?: string
  isCardio?: boolean
}

defineProps<SessionHistoryRowProps>()
</script>

<template>
  <router-link :to="`/session/${sessionId}`" class="session-row">
    <div class="session-row__main">
      <p class="session-row__name">
        <span class="session-row__dot" :style="{ backgroundColor: color }"></span>
        <span class="truncate">{{ name }}</span>
      </p>
      <p class="session-row__meta">{{ meta }}</p>
    </div>

    <div v-if="value" class="session-row__side">
      <p class="session-row__value">
        {{ value }}<span v-if="unit" class="session-row__unit">{{ unit }}</span>
      </p>
      <p class="session-row__label" :class="{ 'session-row__label--cardio': isCardio }">{{ label }}</p>
    </div>

    <svg class="session-row__chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
    </svg>
  </router-link>
</template>

<style scoped>
/* Rows run edge to edge in their panel, so the pressed state fills the whole row. */
.session-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.875rem 1.125rem;
  transition: background 0.15s;
}

.session-row + .session-row {
  border-top: 1px solid #1f2937;
}

.session-row:active {
  background: var(--lift-panel-pressed);
}

@media (hover: hover) {
  .session-row:hover {
    background: var(--lift-panel-pressed);
  }
}

.session-row__main {
  flex: 1;
  min-width: 0;
}

.session-row__name {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9375rem;
  font-weight: 600;
  color: #f1f5f9;
}

.session-row__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  flex-shrink: 0;
}

.session-row__meta {
  margin-top: 0.1875rem;
  padding-left: 1rem; /* lines up under the name, past the dot */
  font-size: 0.75rem;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-row__side {
  flex-shrink: 0;
  text-align: right;
}

.session-row__value {
  font-size: 0.9375rem;
  font-weight: 700;
  color: #fff;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.session-row__unit {
  margin-left: 0.1875rem;
  font-size: 0.75rem;
  font-weight: 500;
  color: #94a3b8;
}

.session-row__label {
  margin-top: 0.125rem;
  font-size: 0.6875rem;
  color: #64748b;
  white-space: nowrap;
}

.session-row__label--cardio {
  color: #22d3ee;
}

.session-row__chevron {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  color: #475569;
}
</style>
