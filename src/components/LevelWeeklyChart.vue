<script lang="ts" setup>
  import { computed } from "vue";
  import VueApexCharts from "vue3-apexcharts";
  import type { ApexOptions } from "apexcharts";
  import type { LevelWeekXp } from "@/composables/useLevel";
  import { useUnits } from "@/composables/useUnits";

  /**
   * XP per week as green columns from zero, the week in progress lighter.
   * Only the first and last week are named on the axis.
   */
  const props = defineProps<{
    weeks: LevelWeekXp[];
  }>();

  const BAR_COLOR = "#22c55e";
  const CURRENT_BAR_COLOR = "#22c55e80";

  const { formatNumber } = useUnits();

  const formatXp = (xp: number): string => {
    return `${formatNumber(xp)} XP`;
  };

  const values = computed(() => props.weeks.map((week) => week.xp));
  const hasData = computed(() => values.value.some((xp) => xp > 0));

  const bestWeek = computed(() => {
    let best: LevelWeekXp | null = null;

    for (const week of props.weeks) {
      if (!best || week.xp > best.xp) {
        best = week;
      }
    }

    return best;
  });

  const bestWeekText = computed(() => {
    if (!bestWeek.value || bestWeek.value.xp === 0) {
      return null;
    }

    return `${formatXp(bestWeek.value.xp)} in week ${bestWeek.value.weekNumber}`;
  });

  // Only the first and last week get a label, so the axis reads “Week 39 … Week 50”
  const categories = computed(() => {
    const lastIndex = props.weeks.length - 1;

    return props.weeks.map((week, index) => {
      const isEnd = index === 0 || index === lastIndex;
      if (!isEnd) {
        return "";
      }

      return `Week ${week.weekNumber}`;
    });
  });

  const barColors = computed(() => {
    return props.weeks.map((week) => {
      if (week.isCurrent) {
        return CURRENT_BAR_COLOR;
      }

      return BAR_COLOR;
    });
  });

  const series = computed(() => [
    {
      name: "XP",
      data: values.value,
    },
  ]);

  const axisLabel = {
    colors: "#94a3b8",
    fontSize: "11px",
    fontFamily: "Inter, system-ui, sans-serif",
  };

  const weekNumberAt = (index: number | undefined): string => {
    const week = props.weeks[index ?? 0];
    if (!week) {
      return "";
    }

    return `Week ${week.weekNumber}`;
  };

  const options = computed<ApexOptions>(() => ({
    chart: {
      type: "bar",
      toolbar: { show: false },
      zoom: { enabled: false },
      animations: { enabled: false },
      parentHeightOffset: 0,
      fontFamily: "Inter, system-ui, sans-serif",
    },
    colors: barColors.value,
    plotOptions: {
      bar: {
        distributed: true,
        columnWidth: "45%",
        borderRadius: 4,
        borderRadiusApplication: "end",
      },
    },
    dataLabels: { enabled: false },
    grid: {
      borderColor: "#334155",
      strokeDashArray: 0,
      xaxis: { lines: { show: false } },
      yaxis: { lines: { show: true } },
      padding: {
        left: 4,
        right: 12,
        top: 0,
        bottom: 0,
      },
    },
    xaxis: {
      categories: categories.value,
      labels: {
        style: axisLabel,
        rotate: 0,
        hideOverlappingLabels: false,
      },
      axisBorder: { show: false },
      axisTicks: { show: false },
      tooltip: { enabled: false },
    },
    yaxis: {
      min: 0,
      tickAmount: 4,
      forceNiceScale: true,
      labels: {
        style: axisLabel,
        formatter: (value: number) => formatNumber(value),
      },
    },
    tooltip: {
      theme: "dark",
      x: {
        formatter: (_: unknown, opts?: { dataPointIndex: number }) => weekNumberAt(opts?.dataPointIndex),
      },
      y: {
        formatter: (value: number) => formatXp(value),
        title: { formatter: () => "" },
      },
      marker: { show: false },
    },
    states: {
      hover: { filter: { type: "lighten" } },
      active: { filter: { type: "none" } },
    },
    legend: { show: false },
  }));
</script>

<template>
  <div class="lweek">
    <h3 class="lweek__title">XP per week</h3>
    <p class="lweek__unit">Last {{ weeks.length }} weeks</p>

    <div v-if="!hasData" class="lweek__empty">No XP in this period yet.</div>
    <template v-else>
      <VueApexCharts type="bar" height="180" :options="options" :series="series" />
      <p v-if="bestWeekText" class="lweek__caption">
        Best week: <strong>{{ bestWeekText }}</strong>
      </p>
    </template>
  </div>
</template>

<style scoped>
  /* Same as a sub-title inside a panel — the chart always sits in one */
  .lweek__title {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: #64748b;
  }

  .lweek__unit {
    margin-top: 0.125rem;
    margin-bottom: 0.5rem;
    font-size: 0.75rem;
    color: #64748b;
  }

  .lweek__empty {
    padding: 2rem 0;
    font-size: 0.875rem;
    color: #64748b;
    text-align: center;
  }

  .lweek__caption {
    margin-top: 0.25rem;
    font-size: 0.75rem;
    color: #94a3b8;
  }

  .lweek__caption strong {
    color: #e2e8f0;
    font-weight: 600;
  }
</style>
