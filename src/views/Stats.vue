<script setup lang="ts">
  // ---------------------------------------------------------------------------
  // Imports
  // ---------------------------------------------------------------------------
  import { computed, ref, watch } from "vue";
  import { useHybridData } from "@/composables/useHybridData";
  import type { WorkoutSession } from "@/types/workout";
  import { isCardioExercise, isSetCounted, setReps, setVolume, formatDuration, formatDistance } from "@/composables/useSetMetrics";
  import { STRENGTH_MUSCLE_GROUP_NAMES, MUSCLE_GROUP_COLORS } from "@/composables/useTrainingGoals";
  import { averageEffort, cardioRecords, cardioWeeks, collectCardioActivities, formatTotalTime, type CardioActivity } from "@/composables/useCardioActivities";
  import CardioWeeklyChart from "@/components/CardioWeeklyChart.vue";
  import { DEFAULT_TEMPLATE_COLOR, templateColorOf } from "@/composables/templateColors";

  // ---------------------------------------------------------------------------
  // Period
  // ---------------------------------------------------------------------------

  const workoutData = useHybridData();
  const isLoading = computed(() => workoutData.isLoading.value);

  const selectedYear = ref<string | number>(new Date().getFullYear());

  const availableYears = computed(() => {
    const years = new Set<number>();
    workoutData.completedSessions.value.forEach((session) => years.add(new Date(session.date).getFullYear()));
    years.add(new Date().getFullYear());
    return [...years].sort((a, b) => b - a);
  });

  const filteredSessions = computed(() => {
    if (selectedYear.value === "all") return workoutData.completedSessions.value;
    const year = Number(selectedYear.value);
    return workoutData.completedSessions.value.filter((s) => new Date(s.date).getFullYear() === year);
  });

  // ---------------------------------------------------------------------------
  // Formatting
  // ---------------------------------------------------------------------------

  const formatNumber = (num: number): string => new Intl.NumberFormat("no-NO").format(Math.round(num));
  const formatDecimal = (num: number): string => num.toLocaleString("no-NO", { maximumFractionDigits: 1 });

  const formatDate = (date: Date): string => new Intl.DateTimeFormat("no-NO", { day: "numeric", month: "short", year: "numeric" }).format(new Date(date));

  const formatEffortAverage = (effort: number | null): string | null => (effort === null ? null : formatDecimal(effort));

  // ---------------------------------------------------------------------------
  // Overview — every session, whatever kind
  // ---------------------------------------------------------------------------

  const totalMinutes = computed(() => filteredSessions.value.reduce((sum, s) => sum + (s.duration || 0), 0));

  /** Sessions per week between the first and the last session of the period. */
  const sessionsPerWeek = computed(() => {
    const sessions = filteredSessions.value;
    if (sessions.length < 2) return sessions.length;
    const times = sessions.map((s) => new Date(s.date).getTime());
    const weeks = Math.max(1, Math.ceil((Math.max(...times) - Math.min(...times)) / (7 * 86_400_000)));
    return sessions.length / weeks;
  });

  const overviewStats = computed(() => {
    const count = filteredSessions.value.length;
    return [
      { label: "Økter", value: formatNumber(count) },
      { label: "Total tid", value: formatTotalTime(totalMinutes.value * 60) },
      { label: "Snitt per økt", value: count > 0 ? formatTotalTime((totalMinutes.value / count) * 60) : "–" },
      { label: "Økter per uke", value: count > 0 ? formatDecimal(Math.round(sessionsPerWeek.value * 10) / 10) : "–" },
    ];
  });

  // ---------------------------------------------------------------------------
  // Calendar
  // ---------------------------------------------------------------------------

  const currentMonth = ref(new Date());

  const monthLabel = computed(() => new Intl.DateTimeFormat("no-NO", { month: "long", year: "numeric" }).format(currentMonth.value));

  const canGoPrev = computed(() => selectedYear.value === "all" || currentMonth.value.getMonth() > 0);

  const canGoNext = computed(() => {
    const next = new Date(currentMonth.value.getFullYear(), currentMonth.value.getMonth() + 1, 1);
    if (selectedYear.value !== "all" && next.getFullYear() !== Number(selectedYear.value)) return false;
    return next <= new Date();
  });

  const changeMonth = (delta: number) => {
    if ((delta < 0 && !canGoPrev.value) || (delta > 0 && !canGoNext.value)) return;
    currentMonth.value = new Date(currentMonth.value.getFullYear(), currentMonth.value.getMonth() + delta, 1);
  };

  // A past year opens on December, so the end of that year shows first.
  watch(selectedYear, (year) => {
    const now = new Date();
    if (year === "all" || Number(year) === now.getFullYear()) currentMonth.value = now;
    else currentMonth.value = new Date(Number(year), 11, 1);
  });

  const WEEKDAY_LABELS = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"];

  const templatesById = computed(() => new Map(workoutData.templates.value.map((t) => [t.id, t])));

  /**
   * The colours of each day's sessions, in the order they were done: each session
   * shows its template's colour as it is now. A deleted template, or one without
   * a colour, falls back to orange so a trained day never looks untrained.
   * Two sessions from the same template give one colour.
   */
  const dayColors = computed(() => {
    const colors = new Map<number, string[]>();
    [...workoutData.completedSessions.value]
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .forEach((session) => {
        const d = new Date(session.date);
        const key = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const template = session.templateId ? templatesById.value.get(session.templateId) : null;
        const color = templateColorOf(template, DEFAULT_TEMPLATE_COLOR);
        const day = colors.get(key) ?? [];
        if (!day.includes(color)) day.push(color);
        colors.set(key, day);
      });
    return colors;
  });

  /** One colour fills the day; several split it into equal vertical stripes, first session on the left. */
  const dayBackground = (colors: string[]): string => {
    if (colors.length === 1) return colors[0];
    const step = 100 / colors.length;
    const stops = colors.map((color, i) => `${color} ${i * step}% ${(i + 1) * step}%`);
    return `linear-gradient(90deg, ${stops.join(", ")})`;
  };

  type CalendarDay = { key: string; date: Date; inMonth: boolean; colors: string[]; isToday: boolean };

  const calendarWeeks = computed(() => {
    const first = new Date(currentMonth.value.getFullYear(), currentMonth.value.getMonth(), 1);
    const last = new Date(currentMonth.value.getFullYear(), currentMonth.value.getMonth() + 1, 0);
    const start = new Date(first);
    start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
    const end = new Date(last);
    end.setDate(last.getDate() + (6 - ((last.getDay() + 6) % 7)));

    const today = new Date();
    const todayKey = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

    const weeks: CalendarDay[][] = [];
    const cursor = new Date(start);
    while (cursor <= end) {
      const week: CalendarDay[] = [];
      for (let i = 0; i < 7; i++) {
        const date = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
        week.push({
          key: `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
          date,
          inMonth: date.getMonth() === currentMonth.value.getMonth(),
          colors: dayColors.value.get(date.getTime()) ?? [],
          isToday: date.getTime() === todayKey,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(week);
    }
    return weeks;
  });

  /** Training and rest days in the month shown — up to today, for the current month. */
  const monthSummary = computed(() => {
    const today = new Date();
    let training = 0;
    let rest = 0;
    calendarWeeks.value.flat().forEach((day) => {
      if (!day.inMonth || day.date > today) return;
      if (day.colors.length > 0) training += 1;
      else rest += 1;
    });
    return { training, rest };
  });

  // ---------------------------------------------------------------------------
  // Strength
  // ---------------------------------------------------------------------------

  const strengthTotals = computed(() => {
    let sets = 0;
    let reps = 0;
    let volume = 0;
    let sessions = 0;
    filteredSessions.value.forEach((session) => {
      let had = false;
      session.exercises.forEach((ex) => {
        if (isCardioExercise(ex)) return;
        ex.sets.forEach((set) => {
          if (!isSetCounted(ex, set)) return;
          had = true;
          sets += 1;
          reps += setReps(ex, set);
          volume += setVolume(ex, set);
        });
      });
      if (had) sessions += 1;
    });
    return { sets, reps, volume, sessions };
  });

  const hasStrength = computed(() => strengthTotals.value.sets > 0);

  const strengthStats = computed(() => {
    const t = strengthTotals.value;
    return [
      { label: "Volum", value: formatNumber(t.volume), unit: "kg" },
      { label: "Sett", value: formatNumber(t.sets), unit: "" },
      { label: "Reps", value: formatNumber(t.reps), unit: "" },
      { label: "Snitt per økt", value: t.sessions > 0 ? formatNumber(t.volume / t.sessions) : "–", unit: t.sessions > 0 ? "kg" : "" },
    ];
  });

  /**
   * Share of the period's sets per strength muscle group; untrained groups stay in at 0 %.
   * Sets and not volume: kilos can't be compared across groups (a leg press set outweighs a curl),
   * while a set counts the same everywhere, as in the weekly goals and on a session's details.
   */
  const muscleGroups = computed(() => {
    const setsByGroup = new Map<string, number>(STRENGTH_MUSCLE_GROUP_NAMES.map((name) => [name, 0]));

    for (const session of filteredSessions.value) {
      for (const ex of session.exercises) {
        if (isCardioExercise(ex)) {
          continue;
        }

        const group = workoutData.exerciseIndex.value.get(Number(ex.exerciseId))?.category;
        if (!group || !setsByGroup.has(group)) {
          continue;
        }

        const sets = ex.sets.filter((set) => isSetCounted(ex, set)).length;
        setsByGroup.set(group, (setsByGroup.get(group) ?? 0) + sets);
      }
    }

    const totalSets = [...setsByGroup.values()].reduce((sum, sets) => sum + sets, 0) || 1;

    const rows = [...setsByGroup.entries()].map(([name, sets]) => {
      return {
        name,
        color: MUSCLE_GROUP_COLORS[name] ?? "#6b7280",
        sets,
        pct: Math.round((sets / totalSets) * 100),
      };
    });

    return rows.sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name, "no"));
  });

  /** Share of reps in each range, strength sets only. */
  const repRanges = computed(() => {
    const reps = { strength: 0, hypertrophy: 0, endurance: 0 };
    filteredSessions.value.forEach((session) =>
      session.exercises.forEach((ex) => {
        if (isCardioExercise(ex)) return;
        ex.sets.forEach((set) => {
          if (!isSetCounted(ex, set)) return;
          const r = Number(set.reps) || 0;
          if (r <= 5) reps.strength += r;
          else if (r <= 12) reps.hypertrophy += r;
          else reps.endurance += r;
        });
      }),
    );
    const total = reps.strength + reps.hypertrophy + reps.endurance || 1;
    const pct = (n: number) => Math.round((n / total) * 100);
    return { strength: pct(reps.strength), hypertrophy: pct(reps.hypertrophy), endurance: pct(reps.endurance) };
  });

  const VOLUME_MILESTONES = [5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];

  const volumeMilestone = computed(() => {
    const current = Math.max(0, Math.round(strengthTotals.value.volume));
    const top = VOLUME_MILESTONES[VOLUME_MILESTONES.length - 1];
    const next = VOLUME_MILESTONES.find((t) => current < t) ?? top;
    const isMax = current >= top;
    return { current, next, isMax, pct: isMax ? 100 : Math.min(100, Math.round((current / next) * 100)) };
  });

  // ---------------------------------------------------------------------------
  // Cardio
  // ---------------------------------------------------------------------------

  /** Cardio totals for the period, set by set. */
  const cardioStats = computed(() => {
    let seconds = 0;
    let metres = 0;
    let sets = 0;

    filteredSessions.value.forEach((session) => {
      session.exercises.forEach((exercise) => {
        if (!isCardioExercise(exercise)) return;
        exercise.sets.forEach((set) => {
          if (!isSetCounted(exercise, set)) return;
          seconds += Number(set.duration) || 0;
          metres += Number(set.distance) || 0;
          sets += 1;
        });
      });
    });

    return { hasData: sets > 0, seconds, metres };
  });

  /** Cardio as activities — one per cardio exercise per session — for the period. */
  const cardioActivities = computed(() => collectCardioActivities(filteredSessions.value));

  /** The chart ends this week, or with the last week of a past year being viewed. */
  const cardioChartEnd = computed(() => {
    if (selectedYear.value === "all") return new Date();
    const year = Number(selectedYear.value);
    return year < new Date().getFullYear() ? new Date(year, 11, 31) : new Date();
  });

  const cardioWeeklyStats = computed(() => cardioWeeks(cardioActivities.value, cardioChartEnd.value, 12));

  const cardioOverview = computed(() => {
    const stats = [
      { label: "Total tid", value: formatTotalTime(cardioStats.value.seconds) },
      { label: "Aktiviteter", value: formatNumber(cardioActivities.value.length) },
    ];
    if (cardioStats.value.metres > 0) stats.push({ label: "Distanse", value: formatDistance(cardioStats.value.metres) });
    const effort = formatEffortAverage(averageEffort(cardioActivities.value));
    if (effort) stats.push({ label: "Snitt anstrengelse", value: `${effort}/10` });
    return stats;
  });

  /** Time per activity type, biggest first — where the cardio actually went. */
  const cardioByActivity = computed(() => {
    const groups = new Map<number, { exerciseId: number; name: string; seconds: number; metres: number; activities: CardioActivity[] }>();
    cardioActivities.value.forEach((activity) => {
      const group = groups.get(activity.exerciseId) ?? {
        exerciseId: activity.exerciseId,
        // Current library name if the exercise still exists, else what was logged.
        name: workoutData.exerciseIndex.value.get(activity.exerciseId)?.name ?? activity.name,
        seconds: 0,
        metres: 0,
        activities: [],
      };
      group.seconds += activity.seconds;
      group.metres += activity.metres;
      group.activities.push(activity);
      groups.set(activity.exerciseId, group);
    });

    const rows = [...groups.values()].sort((a, b) => b.seconds - a.seconds);
    const longest = Math.max(1, ...rows.map((r) => r.seconds));
    return rows.map((row) => ({
      exerciseId: row.exerciseId,
      name: row.name,
      seconds: row.seconds,
      metres: row.metres,
      count: row.activities.length,
      effort: formatEffortAverage(averageEffort(row.activities)),
      share: Math.max(2, Math.round((row.seconds / longest) * 100)),
    }));
  });

  const cardioRecordTiles = computed(() => {
    const records = cardioRecords(cardioActivities.value);
    const tiles: Array<{ label: string; value: string; detail: string }> = [];
    if (records.longest) tiles.push({ label: "Lengste aktivitet", value: formatDuration(records.longest.seconds), detail: `${records.longest.name} · ${formatDate(records.longest.date)}` });
    if (records.farthest) tiles.push({ label: "Lengste distanse", value: formatDistance(records.farthest.metres), detail: `${records.farthest.name} · ${formatDate(records.farthest.date)}` });
    if (records.bestWeek) tiles.push({ label: "Beste uke", value: formatTotalTime(records.bestWeek.seconds), detail: `Uke ${records.bestWeek.weekNumber}` });
    return tiles;
  });
</script>

<template>
  <div class="space-y-5 pb-24 md:pb-8">
    <!-- Header -->
    <!-- Wraps only on the narrowest phones (320px), where icon, title and the period picker don't fit on one line -->
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <!-- Same icon as the bottom navigation, like the other main pages -->
        <div class="w-10 h-10 flex-shrink-0 bg-primary-500/20 rounded-lg flex items-center justify-center" aria-hidden="true">
          <svg class="w-6 h-6 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
        </div>
        <div class="min-w-0">
          <h1 class="st-title">Statistikk</h1>
          <!-- Just the count: the period stands in the picker beside it, and repeating it pushed the picker onto its own line -->
          <p v-if="!isLoading" class="st-meta">{{ filteredSessions.length }} {{ filteredSessions.length === 1 ? "økt" : "økter" }}</p>
        </div>
      </div>

      <label class="st-select">
        <span class="sr-only">Periode</span>
        <select v-model="selectedYear">
          <option value="all">Hele perioden</option>
          <option v-for="year in availableYears" :key="year" :value="year">{{ year }}</option>
        </select>
        <svg class="st-select__chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
        </svg>
      </label>
    </header>

    <!-- Loading -->
    <div v-if="isLoading" class="space-y-4 animate-pulse">
      <div class="st-panel h-56"></div>
      <div class="st-panel h-72"></div>
    </div>

    <template v-else>
      <!-- ── Overview: every session ─────────────────────────────────────── -->
      <section class="st-panel">
        <h2 class="st-section-title">Oversikt</h2>
        <dl class="st-stats">
          <div v-for="stat in overviewStats" :key="stat.label" class="st-stat">
            <dt>{{ stat.label }}</dt>
            <dd>{{ stat.value }}</dd>
          </div>
        </dl>

        <p v-if="filteredSessions.length === 0" class="st-empty">Ingen fullførte økter i perioden.</p>

        <!-- Calendar -->
        <div class="st-divider">
          <div class="st-cal-head">
            <button type="button" class="st-cal-nav" :disabled="!canGoPrev" aria-label="Forrige måned" @click="changeMonth(-1)">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <div class="st-cal-title">
              <span class="st-cal-month">{{ monthLabel }}</span>
              <span class="st-cal-sum">{{ monthSummary.training }} treningsdager · {{ monthSummary.rest }} hviledager</span>
            </div>
            <button type="button" class="st-cal-nav" :disabled="!canGoNext" aria-label="Neste måned" @click="changeMonth(1)">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          <div class="st-cal-grid st-cal-grid--labels">
            <span v-for="label in WEEKDAY_LABELS" :key="label">{{ label }}</span>
          </div>
          <div class="st-cal-grid">
            <template v-for="(week, wi) in calendarWeeks" :key="wi">
              <span
                v-for="day in week"
                :key="day.key"
                class="st-day"
                :class="{
                  'st-day--out': !day.inMonth,
                  'st-day--trained': day.inMonth && day.colors.length > 0,
                  'st-day--today': day.isToday,
                }"
                :style="day.inMonth && day.colors.length > 0 ? { background: dayBackground(day.colors) } : undefined">
                {{ day.date.getDate() }}
              </span>
            </template>
          </div>
        </div>
      </section>

      <!-- ── Strength ───────────────────────────────────────────────────── -->
      <section v-if="hasStrength" class="st-panel">
        <h2 class="st-section-title"><span class="st-dot st-dot--strength"></span>Styrke</h2>
        <dl class="st-stats">
          <div v-for="stat in strengthStats" :key="stat.label" class="st-stat">
            <dt>{{ stat.label }}</dt>
            <dd>
              {{ stat.value }}<span v-if="stat.unit" class="st-stat__unit">{{ stat.unit }}</span>
            </dd>
          </div>
        </dl>

        <div class="st-divider">
          <h3 class="st-sub-title">Muskelgrupper</h3>
          <p class="st-sub-hint">Andel av settene</p>
          <div class="st-rows">
            <div v-for="group in muscleGroups" :key="group.name" class="st-share" :class="{ 'st-share--muted': group.sets === 0 }">
              <div class="st-share__top">
                <span class="st-dot" :style="{ backgroundColor: group.color }"></span>
                <span class="st-share__name">{{ group.name }}</span>
                <span class="st-share__value">{{ group.pct }} %</span>
              </div>
              <div class="st-track"><div class="st-fill" :style="{ width: group.pct + '%', backgroundColor: group.color }"></div></div>
            </div>
          </div>
        </div>

        <div class="st-divider">
          <h3 class="st-sub-title">Rep-områder</h3>
          <div class="st-ranges">
            <div class="st-range">
              <span class="st-range__value">{{ repRanges.strength }} %</span>
              <span class="st-range__label">Styrke 1–5</span>
            </div>
            <div class="st-range">
              <span class="st-range__value">{{ repRanges.hypertrophy }} %</span>
              <span class="st-range__label">Hypertrofi 6–12</span>
            </div>
            <div class="st-range">
              <span class="st-range__value">{{ repRanges.endurance }} %</span>
              <span class="st-range__label">Utholdenhet 13+</span>
            </div>
          </div>
        </div>

        <div class="st-divider">
          <div class="st-milestone__head">
            <h3 class="st-sub-title">Volummilepæl</h3>
            <span class="st-milestone__value">
              {{ formatNumber(volumeMilestone.current) }}
              <span class="st-share__soft">/ {{ formatNumber(volumeMilestone.next) }} kg</span>
            </span>
          </div>
          <div class="st-track st-track--thick"><div class="st-fill st-fill--strength" :style="{ width: volumeMilestone.pct + '%' }"></div></div>
          <p class="st-sub-hint">{{ volumeMilestone.isMax ? "Du har nådd høyeste milepæl. Rått!" : `${volumeMilestone.pct} % av veien til neste milepæl` }}</p>
        </div>
      </section>

      <!-- ── Cardio ─────────────────────────────────────────────────────── -->
      <section v-if="cardioStats.hasData" class="st-panel">
        <h2 class="st-section-title"><span class="st-dot st-dot--cardio"></span>Kondisjon</h2>
        <dl class="st-stats">
          <div v-for="stat in cardioOverview" :key="stat.label" class="st-stat">
            <dt>{{ stat.label }}</dt>
            <dd>{{ stat.value }}</dd>
          </div>
        </dl>

        <div class="st-divider">
          <CardioWeeklyChart :weeks="cardioWeeklyStats" />
        </div>

        <div class="st-divider">
          <h3 class="st-sub-title">Per aktivitet</h3>
          <div class="st-rows">
            <div v-for="row in cardioByActivity" :key="row.exerciseId" class="st-share">
              <div class="st-share__top">
                <span class="st-share__name">{{ row.name }}</span>
                <span class="st-share__value">
                  {{ formatTotalTime(row.seconds) }}<span v-if="row.metres > 0" class="st-share__soft"> · {{ formatDistance(row.metres) }}</span>
                </span>
              </div>
              <div class="st-track"><div class="st-fill st-fill--cardio" :style="{ width: row.share + '%' }"></div></div>
              <p class="st-share__meta">
                {{ row.count }} {{ row.count === 1 ? "gang" : "ganger" }}<template v-if="row.effort"> · snitt anstrengelse {{ row.effort }}/10</template>
              </p>
            </div>
          </div>
        </div>

        <div v-if="cardioRecordTiles.length > 0" class="st-divider">
          <h3 class="st-sub-title">Rekorder</h3>
          <dl class="st-stats st-stats--records">
            <div v-for="record in cardioRecordTiles" :key="record.label" class="st-stat">
              <dt>{{ record.label }}</dt>
              <dd>{{ record.value }}</dd>
              <p class="st-stat__detail">{{ record.detail }}</p>
            </div>
          </dl>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
  /* ── Header ──────────────────────────────────────────────────────────────── */

  .st-title {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.2;
    color: #fff;
  }

  .st-meta {
    margin-top: 0.25rem;
    font-size: 0.8125rem;
    color: #94a3b8;
  }

  /* A native select dressed as the app's filter button — keeps the OS picker on phones. */
  .st-select {
    position: relative;
    flex-shrink: 0;
  }

  .st-select select {
    min-height: 2.5rem;
    padding: 0 2.25rem 0 0.875rem;
    font-size: 0.875rem;
    font-weight: 600;
    color: #e2e8f0;
    background: #1e293b;
    border: 1px solid #334155;
    border-radius: 0.75rem;
    -webkit-appearance: none;
    appearance: none;
    cursor: pointer;
  }

  .st-select select:focus {
    outline: none;
    border-color: #f97316;
    box-shadow: 0 0 0 3px #f9731620;
  }

  .st-select__chevron {
    position: absolute;
    right: 0.75rem;
    top: 50%;
    width: 1rem;
    height: 1rem;
    color: #94a3b8;
    transform: translateY(-50%);
    pointer-events: none;
  }

  /* ── Panels and titles ───────────────────────────────────────────────────── */

  .st-panel {
    padding: 1.125rem;
    background: #111827;
    border: 1px solid #1f2937;
    border-radius: 1rem;
  }

  .st-section-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .st-section-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94a3b8;
  }

  .st-section-meta {
    font-size: 0.75rem;
    font-weight: 600;
    color: #94a3b8;
  }

  .st-sub-title {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #64748b;
  }

  .st-sub-hint {
    margin-top: 0.125rem;
    font-size: 0.75rem;
    color: #64748b;
  }

  .st-divider {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid #1f2937;
  }

  .st-empty {
    margin-top: 0.75rem;
    font-size: 0.875rem;
    color: #64748b;
  }

  .st-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .st-dot--strength {
    background: #f97316;
  }

  .st-dot--cardio {
    background: #06b6d4;
  }

  /* ── Key figures ─────────────────────────────────────────────────────────── */

  .st-stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.875rem 1rem;
    margin-top: 0.875rem;
  }

  @media (min-width: 640px) {
    .st-stats {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .st-stats--records {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .st-stat dt {
    font-size: 0.6875rem;
    color: #64748b;
  }

  .st-stat dd {
    margin-top: 0.125rem;
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1.15;
    color: #fff;
    white-space: nowrap;
  }

  .st-stat__unit {
    margin-left: 0.1875rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: #94a3b8;
  }

  .st-stat__detail {
    margin-top: 0.125rem;
    font-size: 0.6875rem;
    color: #64748b;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── Share rows with bars ────────────────────────────────────────────────── */

  .st-rows {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 0.625rem;
  }

  .st-share__top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .st-share__name {
    flex: 1;
    min-width: 0;
    font-size: 0.875rem;
    color: #e2e8f0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-share__value {
    font-size: 0.8125rem;
    font-weight: 600;
    color: #e2e8f0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .st-share__soft {
    font-weight: 500;
    color: #64748b;
  }

  .st-share__meta {
    margin-top: 0.25rem;
    font-size: 0.6875rem;
    color: #64748b;
  }

  /* Untrained groups stay in the list, dimmed — a gap is worth seeing. */
  .st-share--muted .st-share__name,
  .st-share--muted .st-share__value {
    color: #64748b;
  }

  .st-share--muted .st-dot {
    opacity: 0.45;
  }

  .st-track {
    height: 0.3125rem;
    margin-top: 0.3125rem;
    background: #0d1117;
    border-radius: 2px 4px 4px 2px;
    overflow: hidden;
  }

  .st-track--thick {
    height: 0.5rem;
    margin-top: 0.5rem;
  }

  /* Square at the start, 4px-rounded at the data end. */
  .st-fill {
    height: 100%;
    border-radius: 0 4px 4px 0;
  }

  .st-fill--strength {
    background: #f97316;
  }

  .st-fill--cardio {
    background: #06b6d4;
  }

  /* ── Rep ranges and milestone ────────────────────────────────────────────── */

  .st-ranges {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
    margin-top: 0.625rem;
  }

  .st-range {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }

  .st-range__value {
    font-size: 1.125rem;
    font-weight: 700;
    color: #fff;
    white-space: nowrap;
  }

  .st-range__label {
    font-size: 0.6875rem;
    line-height: 1.3;
    color: #64748b;
  }

  .st-milestone__head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .st-milestone__value {
    font-size: 0.875rem;
    font-weight: 700;
    color: #fff;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* ── Calendar ────────────────────────────────────────────────────────────── */

  .st-cal-head {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .st-cal-title {
    flex: 1;
    min-width: 0;
    text-align: center;
  }

  .st-cal-month {
    display: block;
    font-size: 0.9375rem;
    font-weight: 600;
    color: #f1f5f9;
    text-transform: capitalize;
  }

  .st-cal-sum {
    display: block;
    margin-top: 0.125rem;
    font-size: 0.75rem;
    color: #64748b;
  }

  .st-cal-nav {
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
  }

  .st-cal-nav:disabled {
    color: #475569;
    cursor: not-allowed;
  }

  .st-cal-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.25rem;
    margin-top: 0.375rem;
  }

  .st-cal-grid--labels {
    margin-top: 0.875rem;
    font-size: 0.625rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #64748b;
    text-align: center;
  }

  .st-day {
    aspect-ratio: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.75rem;
    font-weight: 500;
    color: #64748b;
    background: #0d1117;
    border-radius: 0.5rem;
    font-variant-numeric: tabular-nums;
  }

  .st-day--out {
    background: transparent;
    color: #334155;
  }

  /* A trained day: background is the session's template colour (split when there were several) */
  .st-day--trained {
    color: #fff;
    font-weight: 700;
  }

  .st-day--today {
    box-shadow: inset 0 0 0 2px #f1f5f9;
  }
</style>
