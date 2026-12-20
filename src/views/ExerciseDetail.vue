<script setup lang="ts">
// ---------------------------------------------------------------------------
// Imports
// ---------------------------------------------------------------------------
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import VueApexCharts from 'vue3-apexcharts'
import type { ApexOptions } from 'apexcharts'
import { useHybridData } from '@/composables/useHybridData'
import { useExercises } from '@/composables/useExercises'
import Breadcrumbs from '@/components/Breadcrumbs.vue'
import ExerciseEditForm from '@/components/ExerciseEditForm.vue'
import CardioWeeklyChart from '@/components/CardioWeeklyChart.vue'
import type { ExerciseData, WorkoutSession } from '@/types/workout'
import {
  formatDuration,
  isSetCounted,
  setLoadKg,
  setProgressKg,
} from '@/composables/useSetMetrics'
import { useUnits } from '@/composables/useUnits'
import { formatAverageWeightNumber, toWeightUnit } from '@/composables/unitFormat'
import { startOfIsoWeek, getIsoWeekNumber } from '@/composables/useWeekStats'
import { getMuscleGroupColor, getMuscleGroupLabel } from '@/data/muscleGroups'
import { openGoogleSearch } from '@/composables/googleSearch'
import { templateColorOf } from '@/composables/templateColors'
import {
  averageEffort,
  cardioWeeks,
  collectCardioActivities,
  formatTotalTime,
  type CardioActivity,
} from '@/composables/useCardioActivities'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** One counted strength set of this exercise, with where and when it happened. */
type Performance = {
  id: string
  sessionId: string
  /** Progress kg: lbs converted, only the extra load on body weight sets. */
  weight: number
  /** Everything moved, in kg — what volume and intensity are built on. */
  load: number
  reps: number
  date: Date
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const route = useRoute()
const router = useRouter()
const workoutData = useHybridData()
const exercisesStore = useExercises()

const isLoading = computed(() => workoutData.isLoading.value)
const exercise = ref<any>(null)
const showEditForm = ref(false)

/** Weeks shown in the progress charts. */
const WEEKS_TO_SHOW = 12

// ID match whatever the type (route params are strings).
const sameId = (a: unknown, b: unknown) => String(a) === String(b)

/** The main (parent) exercise group. */
const mainExerciseForEdit = computed<ExerciseData | null>(() => {
  if (!exercise.value) return null
  const id = exercise.value.id as number
  const direct = exercisesStore.exercises.value.find((e) => e.id === id)
  if (direct) return direct
  return exercisesStore.exercises.value.find((e) => e.variants?.some((v) => v.id === id)) ?? null
})

/** True when the current page is for a variant (not a top-level exercise group). */
const isVariant = computed(() => {
  if (!exercise.value) return false
  const id = exercise.value.id as number
  return !exercisesStore.exercises.value.find((e) => e.id === id)
})

/** The ExerciseVariant object when viewing a variant page. */
const currentVariant = computed(() => {
  if (!isVariant.value || !mainExerciseForEdit.value) return null
  const id = exercise.value.id as number
  return mainExerciseForEdit.value.variants?.find((v) => v.id === id) ?? null
})

/** Re-reads the exercise after a save in the slide-over, so a rename shows at once. */
const onEditSaved = () => {
  showEditForm.value = false
  const id = exercise.value?.id as number | undefined
  if (!id) return
  const updated = workoutData.getExerciseById(id)
  if (updated) exercise.value = updated
}

/** Cardio is measured in time and distance, so the load-based analytics say nothing about it. */
const isCardio = computed(() => exercise.value?.trackingType === 'cardio')

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

// Weights and volumes are kg everywhere in here; these show them in the preferred unit
const {
  units,
  formatNumber,
  formatDate: formatDateIn,
  formatDistance,
  formatVolume,
  formatWeight,
} = useUnits()

/** Average load per rep, one decimal, in the preferred unit. */
const formatPerRep = (kg: number): string => {
  return formatNumber(toWeightUnit(kg, units.value.weight), 1)
}

/**
 * Back to where the page was opened from: the session, Exercises or a
 * session's details. Opened directly, there's nowhere in the app to go back
 * to, so Exercises. vue-router keeps the previous in-app path in history.state.
 * The router still scrolls the page it lands on to the top.
 */
const goBack = () => {
  const back = window.history.state?.back
  if (typeof back === 'string' && !back.startsWith('/login')) router.back()
  else router.push('/exercises')
}

const searchExerciseOnGoogle = () => {
  if (!exercise.value) {
    return
  }

  const trackingType = isCardio.value ? 'cardio' : 'strength'
  openGoogleSearch(exercise.value.name, trackingType)
}

// ---------------------------------------------------------------------------
// Sessions with this exercise
// ---------------------------------------------------------------------------

/** Completed sessions that include this exercise, newest first. */
const sessionsWithExercise = computed(() => {
  if (!exercise.value) return [] as Array<{ session: WorkoutSession; entry: any }>
  return workoutData.sessions.value
    .filter((s) => s.isCompleted)
    .map((session) => ({
      session,
      entry: session.exercises?.find((e) => sameId(e.exerciseId, exercise.value.id)),
    }))
    .filter((x) => x.entry)
    .sort((a, b) => new Date(b.session.date).getTime() - new Date(a.session.date).getTime())
})

/** Every counted strength set of this exercise, newest first. */
const performances = computed<Performance[]>(() => {
  const out: Performance[] = []
  sessionsWithExercise.value.forEach(({ session, entry }) => {
    ;(entry.sets || []).forEach((set: any) => {
      if (!isSetCounted(entry, set)) return
      out.push({
        id: `${session.id}-${set.id}`,
        sessionId: session.id,
        weight: setProgressKg(entry, set),
        load: setLoadKg(entry, set),
        reps: Number(set.reps),
        date: new Date(session.date),
      })
    })
  })
  return out
})

const lastTrainedLabel = computed(() => {
  const latest = isCardio.value ? cardioActivities.value[0]?.date : performances.value[0]?.date
  if (!latest) return 'Not trained yet'
  // Calendar days, so "yesterday" means yesterday rather than 24–48 hours ago;
  // never negative, in case a session's clock was slightly ahead.
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.max(
    0,
    Math.round((startOfDay(new Date()) - startOfDay(new Date(latest))) / 86_400_000)
  )
  if (diffDays === 0) return 'Last trained today'
  if (diffDays === 1) return 'Last trained yesterday'
  if (diffDays < 7) return `Last trained ${diffDays} days ago`
  if (diffDays < 30) {
    const weeks = Math.floor(diffDays / 7)
    return `Last trained ${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`
  }
  const months = Math.floor(diffDays / 30)
  return `Last trained ${months} ${months === 1 ? 'month' : 'months'} ago`
})

const sessionCountLabel = computed(() => {
  const n = isCardio.value
    ? cardioActivities.value.length
    : new Set(performances.value.map((p) => p.sessionId)).size
  return isCardio.value
    ? `${n} ${n === 1 ? 'activity' : 'activities'}`
    : `${n} ${n === 1 ? 'session' : 'sessions'}`
})

// ---------------------------------------------------------------------------
// History: the sessions with this exercise, as on the History page
// ---------------------------------------------------------------------------

/** Rows shown before “Show all”. */
const HISTORY_FIRST_ROWS = 6

const showAllHistory = ref(false)

type HistoryRow = {
  id: string
  name: string
  /** The template's colour as it is now; grey when it has none or was deleted. */
  color: string
  /** "Thu 15 Oct, 18:42 · 1 hr 5 min" */
  meta: string
}

const templatesById = computed(() => {
  const entries = workoutData.templates.value.map((template) => [template.id, template] as const)
  return new Map(entries)
})

/** "Thu 15 Oct, 18:42" or "Thu, Oct 15, 6:42 PM", like the History page; the year only when it isn't this one. */
const formatSessionDateTime = (date: Date): string => {
  const isThisYear = date.getFullYear() === new Date().getFullYear()
  const yearOption: Intl.DateTimeFormatOptions = isThisYear ? {} : { year: 'numeric' }

  return formatDateIn(date, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...yearOption,
    hour: 'numeric',
    minute: '2-digit',
  })
}

const createHistoryRow = (session: WorkoutSession): HistoryRow => {
  const template = session.templateId ? templatesById.value.get(session.templateId) : null
  const dateText = formatSessionDateTime(new Date(session.date))
  const durationText = formatTotalTime(session.duration * 60)

  return {
    id: session.id,
    name: session.templateName,
    color: templateColorOf(template),
    meta: `${dateText} · ${durationText}`,
  }
}

/** Newest first, strength and cardio alike. */
const historyRows = computed<HistoryRow[]>(() => {
  return sessionsWithExercise.value.map(({ session }) => createHistoryRow(session))
})

const visibleHistory = computed(() => {
  if (showAllHistory.value) {
    return historyRows.value
  }

  return historyRows.value.slice(0, HISTORY_FIRST_ROWS)
})

// ---------------------------------------------------------------------------
// Strength: overview and progress
// ---------------------------------------------------------------------------

const strengthStats = computed(() => {
  const sets = performances.value.length
  const reps = performances.value.reduce((sum, p) => sum + p.reps, 0)
  const avgWeight = sets > 0 ? performances.value.reduce((sum, p) => sum + p.weight, 0) / sets : 0
  return [
    {
      label: 'Sessions',
      value: String(new Set(performances.value.map((p) => p.sessionId)).size),
      unit: '',
    },
    { label: 'Sets', value: formatNumber(sets), unit: '' },
    { label: 'Reps', value: formatNumber(reps), unit: '' },
    { label: 'Avg weight', value: formatAverageWeightNumber(avgWeight, units.value), unit: units.value.weight },
  ]
})

/**
 * Heaviest set per week over the last WEEKS_TO_SHOW calendar weeks. Weeks
 * without training stay in as gaps, so a break shows as a break.
 */
const progressWeeks = computed(() => {
  const end = startOfIsoWeek(new Date())
  const weeks: Array<{ key: number; weekNumber: number; weight: number | null; reps: number }> = []
  for (let i = WEEKS_TO_SHOW - 1; i >= 0; i--) {
    const start = new Date(end)
    start.setDate(start.getDate() - i * 7)
    weeks.push({ key: start.getTime(), weekNumber: getIsoWeekNumber(start), weight: null, reps: 0 })
  }
  const byKey = new Map(weeks.map((w) => [w.key, w]))
  performances.value.forEach((p) => {
    const week = byKey.get(startOfIsoWeek(p.date).getTime())
    if (!week) return
    if (
      week.weight === null ||
      p.weight > week.weight ||
      (p.weight === week.weight && p.reps > week.reps)
    ) {
      week.weight = p.weight
      week.reps = p.reps
    }
  })
  return weeks
})

const hasProgress = computed(() => progressWeeks.value.some((w) => w.weight !== null))

/** Direct labels at the ends — where it started and where it is — instead of a number per point. */
const progressCaption = computed(() => {
  const points = progressWeeks.value.filter((w) => w.weight !== null)
  if (points.length === 0) return null
  const first = points[0]
  const last = points[points.length - 1]
  if (points.length === 1) return `${formatWeight(last.weight!)} in week ${last.weekNumber}`
  return `From ${formatWeight(first.weight!)} in week ${first.weekNumber} to ${formatWeight(last.weight!)} in week ${last.weekNumber}`
})

// In the preferred unit, so the axis gets round numbers in it
const progressSeries = computed(() => [
  {
    name: 'Heaviest set',
    data: progressWeeks.value.map((w) => (w.weight === null ? null : toWeightUnit(w.weight, units.value.weight))),
  },
])

const axisLabel = {
  colors: '#94a3b8',
  fontSize: '11px',
  fontFamily: 'Inter, system-ui, sans-serif',
}

const progressOptions = computed<ApexOptions>(() => ({
  chart: {
    type: 'line',
    toolbar: { show: false },
    zoom: { enabled: false },
    animations: { enabled: false },
    parentHeightOffset: 0,
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  colors: ['#f97316'],
  stroke: { curve: 'straight', width: 2 },
  // 8px markers with a 2px ring in the panel colour, so overlapping points stay separate.
  markers: { size: 4, strokeColors: '#111827', strokeWidth: 2, hover: { size: 6 } },
  grid: {
    borderColor: '#334155',
    strokeDashArray: 0,
    xaxis: { lines: { show: false } },
    yaxis: { lines: { show: true } },
    padding: { left: 4, right: 8, top: 0, bottom: 0 },
  },
  xaxis: {
    categories: progressWeeks.value.map((w) => String(w.weekNumber)),
    labels: { style: axisLabel, rotate: 0, hideOverlappingLabels: true },
    axisBorder: { show: false },
    axisTicks: { show: false },
    tooltip: { enabled: false },
  },
  yaxis: {
    tickAmount: 4,
    forceNiceScale: true,
    labels: {
      style: axisLabel,
      formatter: (v: number) => (v == null ? '' : formatNumber(Math.round(v * 2) / 2, 1)),
    },
  },
  tooltip: {
    theme: 'dark',
    x: {
      formatter: (_: unknown, opts?: { dataPointIndex: number }) =>
        `Week ${progressWeeks.value[opts?.dataPointIndex ?? 0]?.weekNumber ?? ''}`,
    },
    y: {
      formatter: (v: number, opts?: { dataPointIndex: number }) => {
        const week = progressWeeks.value[opts?.dataPointIndex ?? 0]
        if (v == null || week?.weight == null) {
          return ''
        }

        return `${formatWeight(week.weight)} × ${week.reps}`
      },
      title: { formatter: () => '' },
    },
    marker: { show: false },
  },
  dataLabels: { enabled: false },
  legend: { show: false },
}))

// ---------------------------------------------------------------------------
// Strength: volume
// ---------------------------------------------------------------------------

const volumeStats = computed(() => {
  const byWeek = new Map<number, number>()
  const byMonth = new Map<string, { date: Date; volume: number }>()

  performances.value.forEach((p) => {
    const volume = p.load * p.reps
    const week = startOfIsoWeek(p.date).getTime()
    byWeek.set(week, (byWeek.get(week) ?? 0) + volume)
    const monthKey = `${p.date.getFullYear()}-${p.date.getMonth()}`
    const month = byMonth.get(monthKey) ?? {
      date: new Date(p.date.getFullYear(), p.date.getMonth(), 1),
      volume: 0,
    }
    month.volume += volume
    byMonth.set(monthKey, month)
  })

  const bestWeekEntry = [...byWeek.entries()].sort((a, b) => b[1] - a[1])[0]
  const bestMonthEntry = [...byMonth.values()].sort((a, b) => b.volume - a.volume)[0]

  // Calendar weeks: the last four (this one included) against the four before them.
  const thisWeek = startOfIsoWeek(new Date())
  const sumWeeks = (fromAgo: number, toAgo: number) => {
    let sum = 0
    for (let i = fromAgo; i < toAgo; i++) {
      const start = new Date(thisWeek)
      start.setDate(start.getDate() - i * 7)
      sum += byWeek.get(start.getTime()) ?? 0
    }
    return sum
  }
  const last4 = sumWeeks(0, 4)
  const prev4 = sumWeeks(4, 8)

  return {
    bestWeek: bestWeekEntry
      ? { volume: bestWeekEntry[1], weekNumber: getIsoWeekNumber(new Date(bestWeekEntry[0])) }
      : null,
    bestMonth: bestMonthEntry
      ? {
          volume: bestMonthEntry.volume,
          label: formatDateIn(bestMonthEntry.date, { month: 'long', year: 'numeric' }),
        }
      : null,
    trend: prev4 > 0 ? Math.round(((last4 - prev4) / prev4) * 100) : null,
  }
})

/** Average load per rep in the six most recent weeks with training, oldest first. */
const intensityWeeks = computed(() => {
  const byWeek = new Map<number, { volume: number; reps: number }>()
  performances.value.forEach((p) => {
    const key = startOfIsoWeek(p.date).getTime()
    const week = byWeek.get(key) ?? { volume: 0, reps: 0 }
    week.volume += p.load * p.reps
    week.reps += p.reps
    byWeek.set(key, week)
  })
  return [...byWeek.entries()]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 6)
    .reverse()
    .map(([key, w]) => ({
      key,
      weekNumber: getIsoWeekNumber(new Date(key)),
      kgPerRep: w.reps > 0 ? w.volume / w.reps : 0,
    }))
})

// ---------------------------------------------------------------------------
// Cardio
// ---------------------------------------------------------------------------

/** Every finished activity with this exercise, newest first. */
const cardioActivities = computed<CardioActivity[]>(() => {
  if (!exercise.value || !isCardio.value) return []
  return collectCardioActivities(workoutData.sessions.value || []).filter((a) =>
    sameId(a.exerciseId, exercise.value.id)
  )
})

const cardioWeekly = computed(() => cardioWeeks(cardioActivities.value, new Date(), WEEKS_TO_SHOW))

const cardioStats = computed(() => {
  const activities = cardioActivities.value
  const seconds = activities.reduce((sum, a) => sum + a.seconds, 0)
  const metres = activities.reduce((sum, a) => sum + a.metres, 0)
  const effort = averageEffort(activities)

  const stats = [
    { label: 'Total time', value: formatTotalTime(seconds) },
    {
      label: 'Avg per activity',
      value: activities.length > 0 ? formatDuration(seconds / activities.length) : '–',
    },
  ]
  if (metres > 0) stats.push({ label: 'Distance', value: formatDistance(metres) })
  if (effort !== null)
    stats.push({ label: 'Avg effort', value: `${formatNumber(effort, 1)}/10` })
  return stats
})

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

onMounted(() => {
  const exerciseId = route.params.id as string
  const foundExercise = workoutData.getExerciseById(exerciseId)
  if (foundExercise) exercise.value = foundExercise
  else router.push('/exercises')
})
</script>

<template>
  <div class="space-y-5 pb-24 md:pb-8">
    <Breadcrumbs
      :breadcrumbs="[{ name: 'Exercises', path: '/exercises' }, { name: exercise?.name || 'Exercise' }]"
    />

    <!-- Header -->
    <header class="flex items-center gap-3">
      <!-- Opened from several places (also mid-session), so back goes where the user came from -->
      <button
        type="button"
        class="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-[#3F302A] transition-colors hover:bg-[#4A3A32]"
        aria-label="Back"
        @click="goBack"
      >
        <svg class="h-5 w-5 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M15 19l-7-7 7-7"
          />
        </svg>
      </button>

      <div class="min-w-0 flex-1">
        <h1 class="ed-title">{{ exercise?.name }}</h1>
        <p v-if="exercise" class="ed-meta">
          <span v-for="group in exercise.muscleGroups ?? []" :key="group" class="ed-meta__group">
            <span class="ed-meta__dot" :style="{ backgroundColor: getMuscleGroupColor(group) }"></span>
            {{ getMuscleGroupLabel(group) }}
          </span>
          <span>{{ sessionCountLabel }}</span>
        </p>
        <!-- Own line: as a third meta item it wraps on phones and leaves a stray "·" -->
        <p v-if="exercise" class="ed-meta-sub">{{ lastTrainedLabel }}</p>
      </div>

      <button
        type="button"
        class="ed-icon-btn"
        title="Edit"
        aria-label="Edit exercise"
        @click="showEditForm = true"
      >
        <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
          />
        </svg>
      </button>
    </header>

    <!-- Right under the header: it's used often, and at the bottom it was a long scroll away -->
    <button
      v-if="exercise"
      type="button"
      class="btn-secondary w-full"
      @click="searchExerciseOnGoogle"
    >
      Search on Google ↗
    </button>

    <!-- Unified edit drawer for both variants and groups -->
    <ExerciseEditForm
      v-model:visible="showEditForm"
      :variant="isVariant ? currentVariant : null"
      :parent-exercise-id="isVariant ? (mainExerciseForEdit?.id ?? null) : null"
      :exercise="!isVariant ? mainExerciseForEdit : null"
      @saved="onEditSaved"
      @deleted="router.push('/exercises')"
    />

    <!-- Loading -->
    <div v-if="isLoading" class="animate-pulse space-y-4">
      <div class="ed-panel h-72"></div>
      <div class="ed-panel h-40"></div>
    </div>

    <!-- Not found -->
    <div v-else-if="!exercise" class="ed-panel ed-empty">
      <p class="text-sm text-dark-300">Exercise not found.</p>
    </div>

    <!-- ── Cardio ─────────────────────────────────────────────────────────── -->
    <template v-else-if="isCardio">
      <section class="ed-panel">
        <h2 class="ed-section-title">
          <span class="ed-section-title__dot ed-section-title__dot--cardio"></span>
          Overview
        </h2>
        <dl class="ed-stats">
          <div v-for="stat in cardioStats" :key="stat.label" class="ed-stat">
            <dt>{{ stat.label }}</dt>
            <dd>{{ stat.value }}</dd>
          </div>
        </dl>
        <div class="ed-divider">
          <CardioWeeklyChart :weeks="cardioWeekly" />
        </div>
      </section>
    </template>

    <!-- ── Strength ───────────────────────────────────────────────────────── -->
    <template v-else>
      <!-- Overview and progress: one panel -->
      <section class="ed-panel">
        <h2 class="ed-section-title">
          <span class="ed-section-title__dot ed-section-title__dot--strength"></span>
          Progress
        </h2>
        <dl class="ed-stats">
          <div v-for="stat in strengthStats" :key="stat.label" class="ed-stat">
            <dt>{{ stat.label }}</dt>
            <dd>
              {{ stat.value }}
              <span v-if="stat.unit" class="ed-stat__unit">{{ stat.unit }}</span>
            </dd>
          </div>
        </dl>

        <div class="ed-divider">
          <h3 class="ed-sub-title">Heaviest set per week</h3>
          <p class="ed-chart-unit">{{ units.weight === 'lbs' ? 'Pounds' : 'Kilograms' }} · last {{ WEEKS_TO_SHOW }} weeks</p>
          <div v-if="!hasProgress" class="ed-chart-empty">No sets in this period yet.</div>
          <template v-else>
            <VueApexCharts
              type="line"
              height="200"
              :options="progressOptions"
              :series="progressSeries"
            />
            <p v-if="progressCaption" class="ed-caption">{{ progressCaption }}</p>
          </template>
        </div>
      </section>

      <!-- Volume and intensity -->
      <!-- <section v-if="volumeStats.bestWeek" class="ed-panel">
        <h2 class="ed-section-title">Volume</h2>
        <div class="ed-lines">
          <div class="ed-line">
            <span class="ed-line__label">Best week</span>
            <span class="ed-line__value">
              {{ formatVolume(volumeStats.bestWeek.volume) }} <span class="ed-line__soft">week {{ volumeStats.bestWeek.weekNumber }}</span>
            </span>
          </div>
          <div v-if="volumeStats.bestMonth" class="ed-line">
            <span class="ed-line__label">Best month</span>
            <span class="ed-line__value">
              {{ formatVolume(volumeStats.bestMonth.volume) }} <span class="ed-line__soft">{{ volumeStats.bestMonth.label }}</span>
            </span>
          </div>
          <div class="ed-line">
            <span class="ed-line__label">Last 4 weeks vs. 4 before</span>
            <span v-if="volumeStats.trend !== null" class="ed-line__value" :class="volumeStats.trend >= 0 ? 'ed-line__value--up' : 'ed-line__value--down'">
              {{ volumeStats.trend > 0 ? "+" : "" }}{{ volumeStats.trend }} %
            </span>
            <span v-else class="ed-line__value ed-line__soft">Not enough data</span>
          </div>
        </div>
        <div v-if="intensityWeeks.length > 0" class="ed-divider">
          <h3 class="ed-sub-title">Avg {{ units.weight }} per rep</h3>
          <div class="ed-strip">
            <div v-for="week in intensityWeeks" :key="week.key" class="ed-strip__cell">
              <span class="ed-strip__label">Week {{ week.weekNumber }}</span>
              <span class="ed-strip__value">{{ formatPerRep(week.kgPerRep) }}</span>
            </div>
          </div>
        </div>
      </section> -->
    </template>

    <!-- ── History: the sessions with this exercise, styled like the History page ── -->
    <section v-if="!isLoading && exercise" class="ed-panel ed-panel--list">
      <h2 class="ed-section-title ed-history-title">History</h2>

      <p v-if="historyRows.length === 0" class="ed-history-empty">No sessions with this exercise yet.</p>

      <router-link
        v-for="row in visibleHistory"
        :key="row.id"
        :to="`/session/${row.id}`"
        class="ed-history-row"
      >
        <div class="ed-history-row__main">
          <p class="ed-history-row__name">
            <span class="ed-history-row__dot" :style="{ backgroundColor: row.color }"></span>
            <span class="truncate">{{ row.name }}</span>
          </p>
          <p class="ed-history-row__meta">{{ row.meta }}</p>
        </div>

        <svg class="ed-history-row__chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
        </svg>
      </router-link>

      <button
        v-if="historyRows.length > HISTORY_FIRST_ROWS"
        type="button"
        class="ed-history-more"
        @click="showAllHistory = !showAllHistory"
      >
        {{ showAllHistory ? 'Show fewer' : 'Show all' }}
      </button>
    </section>
  </div>
</template>

<style scoped>
/* ── Header ──────────────────────────────────────────────────────────────── */

/* A notch below the other page titles: exercise names are long, and the longest are still cut with “…” */
.ed-title {
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.2;
  color: #fff;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ed-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.625rem;
  margin-top: 0.25rem;
  font-size: 0.8125rem;
  color: #94a3b8;
}

.ed-meta > span + span::before {
  content: '·';
  margin-right: 0.625rem;
  color: #475569;
}

.ed-meta-sub {
  margin-top: 0.125rem;
  font-size: 0.75rem;
  color: #64748b;
}

.ed-meta__group {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  font-weight: 600;
  color: #e2e8f0;
}

.ed-meta__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
}

.ed-icon-btn {
  flex-shrink: 0;
  width: 2.5rem;
  height: 2.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #94a3b8;
  background: #1e293b;
  border: 1px solid #334155;
  border-radius: 0.75rem;
  cursor: pointer;
  transition:
    color 0.15s,
    background 0.15s;
}

.ed-icon-btn:active {
  color: #fff;
  background: #334155;
}

/* ── Panels and titles ───────────────────────────────────────────────────── */

.ed-panel {
  padding: 1.125rem;
  background: #111827;
  border: 1px solid #1f2937;
  border-radius: 1rem;
}

/* Navigable rows run edge to edge, so the pressed state fills the row. */
.ed-panel--list {
  padding: 0;
  overflow: hidden;
}

.ed-empty {
  padding: 2rem 1rem;
  text-align: center;
}

.ed-section-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #94a3b8;
}

.ed-section-title__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
}

.ed-section-title__dot--strength {
  background: #f97316;
}

.ed-section-title__dot--cardio {
  background: #06b6d4;
}

.ed-sub-title {
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #64748b;
}

.ed-divider {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid #1f2937;
}

/* ── Key figures ─────────────────────────────────────────────────────────── */

.ed-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.875rem 1rem;
  margin-top: 0.875rem;
}

@media (min-width: 640px) {
  .ed-stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.ed-stat dt {
  font-size: 0.6875rem;
  color: #64748b;
}

.ed-stat dd {
  margin-top: 0.125rem;
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.15;
  color: #fff;
  white-space: nowrap;
}

.ed-stat__unit {
  margin-left: 0.1875rem;
  font-size: 0.8125rem;
  font-weight: 500;
  color: #94a3b8;
}

/* ── Charts ──────────────────────────────────────────────────────────────── */

.ed-chart-unit {
  margin-top: 0.125rem;
  margin-bottom: 0.5rem;
  font-size: 0.75rem;
  color: #64748b;
}

.ed-chart-empty {
  padding: 2rem 0;
  font-size: 0.875rem;
  color: #64748b;
  text-align: center;
}

.ed-caption {
  margin-top: 0.25rem;
  font-size: 0.75rem;
  color: #94a3b8;
}

/* ── History: the same rows as the History page (History.vue, .hx-row) ───── */

.ed-history-title {
  padding: 1.125rem 1.125rem 0.5rem;
}

.ed-history-empty {
  padding: 1rem 1.125rem 1.5rem;
  font-size: 0.875rem;
  color: #64748b;
}

.ed-history-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.875rem 1.125rem;
  border-top: 1px solid #1f2937;
  transition: background 0.15s;
}

.ed-history-row:active {
  background: #161f2e;
}

@media (hover: hover) {
  .ed-history-row:hover {
    background: #161f2e;
  }
}

.ed-history-row__main {
  flex: 1;
  min-width: 0;
}

.ed-history-row__name {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.9375rem;
  font-weight: 600;
  color: #f1f5f9;
}

.ed-history-row__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  flex-shrink: 0;
}

.ed-history-row__meta {
  margin-top: 0.1875rem;
  padding-left: 1rem; /* lines up under the name, past the dot */
  font-size: 0.75rem;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ed-history-row__chevron {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
  color: #475569;
}

.ed-history-more {
  width: 100%;
  padding: 0.75rem 1.125rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #94a3b8;
  border-top: 1px solid #1f2937;
  transition: background 0.15s;
}

.ed-history-more:active {
  background: #161f2e;
}

@media (hover: hover) {
  .ed-history-more:hover {
    background: #161f2e;
  }
}

/* ── Volume ──────────────────────────────────────────────────────────────── */

.ed-lines {
  margin-top: 0.5rem;
}

.ed-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.625rem 0;
}

.ed-line + .ed-line {
  border-top: 1px solid #1f2937;
}

.ed-line__label {
  font-size: 0.875rem;
  color: #cbd5e1;
}

.ed-line__value {
  font-size: 0.9375rem;
  font-weight: 700;
  color: #fff;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.ed-line__soft {
  font-weight: 500;
  font-size: 0.8125rem;
  color: #64748b;
}

.ed-line__value--up {
  color: #22c55e;
}

.ed-line__value--down {
  color: #f87171;
}

.ed-strip {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.5rem;
  margin-top: 0.625rem;
}

.ed-strip__cell {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-width: 0;
}

.ed-strip__label {
  font-size: 0.6875rem;
  color: #64748b;
  white-space: nowrap;
}

.ed-strip__value {
  font-size: 0.9375rem;
  font-weight: 700;
  color: #fff;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
