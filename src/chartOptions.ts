import type { EChartsCoreOption } from "echarts/core";
import type { ProgressStore } from "./types";

export interface ModuleStatRow {
  label: string;
  total: number;
  green: number;
  yellow: number;
  red: number;
  unseen: number;
  avgScore: number | null;
}

export interface TrendPoint {
  label: string;
  score: number;
  date: string;
}

export interface ActivityDay {
  date: string;
  label: string;
  count: number;
  level: 0 | 1 | 2 | 3;
}

function palette(isDark: boolean) {
  return {
    text: isDark ? "#fafafa" : "#09090b",
    muted: isDark ? "#a1a1aa" : "#71717a",
    border: isDark ? "#27272a" : "#e4e4e7",
    surface: isDark ? "#18181b" : "#ffffff",
    unseen: isDark ? "#27272a" : "#e4e4e7",
    accent: isDark ? "#818cf8" : "#4f46e5",
    green: "#10b981",
    amber: "#f59e0b",
    red: "#ef4444"
  };
}

function shortModuleName(name: string): string {
  return name
    .replace(/^[一二三四五六七八九十]+、/, "")
    .replace(/^Track\s*[BD]\s*·\s*/i, "")
    .replace(/^广佛外企高频\s*/, "")
    .trim();
}

export function buildDonutOption(
  counts: { green: number; yellow: number; red: number; unseen: number },
  isDark: boolean
): EChartsCoreOption {
  const p = palette(isDark);
  const total = counts.green + counts.yellow + counts.red + counts.unseen;
  const pct = total > 0 ? Math.round((counts.green / total) * 100) : 0;

  return {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "item",
      backgroundColor: p.surface,
      borderColor: p.border,
      borderWidth: 1,
      textStyle: { color: p.text, fontSize: 12 },
      formatter: "{b}: <b>{c}</b> 题 ({d}%)"
    },
    legend: {
      orient: "vertical",
      right: 6,
      top: "middle",
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 12,
      textStyle: { color: p.muted, fontSize: 12 }
    },
    title: {
      text: `${pct}%`,
      subtext: "掌握率",
      left: "34%",
      top: "center",
      textAlign: "center",
      itemGap: 4,
      textStyle: { color: p.text, fontSize: 24, fontWeight: 700 },
      subtextStyle: { color: p.muted, fontSize: 11 }
    },
    series: [
      {
        name: "掌握度",
        type: "pie",
        radius: ["56%", "78%"],
        center: ["35%", "50%"],
        avoidLabelOverlap: false,
        padAngle: 2,
        itemStyle: { borderRadius: 6, borderColor: p.surface, borderWidth: 2 },
        label: { show: false },
        emphasis: {
          scale: true,
          scaleSize: 6
        },
        data: [
          { value: counts.green, name: "掌握 (≥8分)", itemStyle: { color: p.green } },
          { value: counts.yellow, name: "卡壳 (6-7分)", itemStyle: { color: p.amber } },
          { value: counts.red, name: "错题 (≤5分)", itemStyle: { color: p.red } },
          { value: counts.unseen, name: "未刷", itemStyle: { color: p.unseen } }
        ]
      }
    ]
  };
}

export function buildRadarOption(
  rows: ModuleStatRow[],
  isDark: boolean
): EChartsCoreOption {
  const p = palette(isDark);
  const indicators =
    rows.length > 0
      ? rows.map((r) => ({ name: shortModuleName(r.label), max: 10 }))
      : [{ name: "暂无数据", max: 10 }];
  const values =
    rows.length > 0
      ? rows.map((r) => (r.avgScore !== null ? Number(r.avgScore.toFixed(1)) : 0))
      : [0];

  return {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "item",
      backgroundColor: p.surface,
      borderColor: p.border,
      borderWidth: 1,
      textStyle: { color: p.text, fontSize: 12 }
    },
    radar: {
      indicator: indicators,
      radius: "64%",
      center: ["50%", "53%"],
      splitNumber: 4,
      axisName: {
        color: p.muted,
        fontSize: 11,
        overflow: "truncate",
        width: 78
      },
      splitLine: { lineStyle: { color: p.border } },
      splitArea: {
        areaStyle: {
          color: isDark
            ? ["rgba(255,255,255,0.015)", "rgba(255,255,255,0.035)"]
            : ["rgba(0,0,0,0.01)", "rgba(0,0,0,0.03)"]
        }
      },
      axisLine: { lineStyle: { color: p.border } }
    },
    series: [
      {
        name: "模块均分",
        type: "radar",
        symbol: "circle",
        symbolSize: 6,
        lineStyle: { color: p.accent, width: 2 },
        itemStyle: { color: p.accent },
        areaStyle: { color: isDark ? "rgba(129,140,248,0.22)" : "rgba(79,70,229,0.16)" },
        data: [{ value: values, name: "最近均分 (/10)" }]
      }
    ]
  };
}

export function buildTrendOption(
  points: TrendPoint[],
  isDark: boolean
): EChartsCoreOption {
  const p = palette(isDark);
  const labels = points.map((pt, i) => `${pt.label}#${i + 1}`);
  const data = points.map((pt) => ({
    value: pt.score,
    itemStyle: {
      color: pt.score >= 8 ? p.green : pt.score >= 6 ? p.amber : p.red
    },
    meta: pt
  }));

  return {
    backgroundColor: "transparent",
    grid: { left: 32, right: 16, top: 22, bottom: 26 },
    tooltip: {
      trigger: "axis",
      backgroundColor: p.surface,
      borderColor: p.border,
      borderWidth: 1,
      textStyle: { color: p.text, fontSize: 12 },
      formatter: (params: unknown) => {
        const arr = Array.isArray(params) ? params : [params];
        const first = arr[0] as { data?: { meta?: TrendPoint } } | undefined;
        const m = first?.data?.meta;
        if (!m) return "";
        return `${m.date}<br/><b>${m.label}</b>：<b>${m.score} / 10</b>`;
      }
    },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: labels,
      axisLine: { lineStyle: { color: p.border } },
      axisLabel: {
        color: p.muted,
        fontSize: 10,
        formatter: (val: string) => val.split("#")[0]
      },
      axisTick: { show: false }
    },
    yAxis: {
      type: "value",
      min: 0,
      max: 10,
      interval: 2,
      axisLabel: { color: p.muted, fontSize: 10 },
      splitLine: { lineStyle: { color: p.border, type: "dashed" } }
    },
    series: [
      {
        name: "得分",
        type: "line",
        smooth: 0.35,
        symbol: "circle",
        symbolSize: 8,
        lineStyle: { color: p.accent, width: 2.5 },
        areaStyle: {
          color: {
            type: "linear",
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: isDark ? "rgba(129,140,248,0.28)" : "rgba(79,70,229,0.20)" },
              { offset: 1, color: "rgba(79,70,229,0.01)" }
            ]
          }
        },
        markLine: {
          silent: true,
          symbol: "none",
          lineStyle: { color: p.green, type: "dashed", width: 1.5 },
          label: { color: p.green, fontSize: 10, formatter: "8分稳过" },
          data: [{ yAxis: 8 }]
        },
        data
      }
    ]
  };
}

export function buildModuleStackedBarOption(
  rows: ModuleStatRow[],
  isDark: boolean
): EChartsCoreOption {
  const p = palette(isDark);
  const rev = [...rows].reverse();
  const names = rev.map((r) => shortModuleName(r.label));

  return {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: p.surface,
      borderColor: p.border,
      borderWidth: 1,
      textStyle: { color: p.text, fontSize: 12 }
    },
    legend: {
      bottom: 0,
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: p.muted, fontSize: 11 }
    },
    grid: { left: 10, right: 16, top: 8, bottom: 32, containLabel: true },
    xAxis: {
      type: "value",
      axisLabel: { color: p.muted, fontSize: 10 },
      splitLine: { lineStyle: { color: p.border, type: "dashed" } }
    },
    yAxis: {
      type: "category",
      data: names,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: p.text,
        fontSize: 11,
        width: 115,
        overflow: "truncate"
      }
    },
    series: [
      {
        name: "掌握",
        type: "bar",
        stack: "total",
        barMaxWidth: 18,
        itemStyle: { color: p.green },
        data: rev.map((r) => r.green)
      },
      {
        name: "卡壳",
        type: "bar",
        stack: "total",
        itemStyle: { color: p.amber },
        data: rev.map((r) => r.yellow)
      },
      {
        name: "错题",
        type: "bar",
        stack: "total",
        itemStyle: { color: p.red },
        data: rev.map((r) => r.red)
      },
      {
        name: "未刷",
        type: "bar",
        stack: "total",
        itemStyle: { color: p.unseen, borderRadius: [0, 4, 4, 0] },
        data: rev.map((r) => r.unseen)
      }
    ]
  };
}

export function buildActivityDays(
  store: ProgressStore,
  days = 14,
  now: Date = new Date()
): ActivityDay[] {
  const counts = new Map<string, number>();
  for (const prog of Object.values(store.items)) {
    for (const h of prog.history) {
      const dt = new Date(h.timestamp);
      if (Number.isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(dt.getDate()).padStart(2, "0")}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  const out: ActivityDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getDate()).padStart(2, "0")}`;
    const c = counts.get(key) ?? 0;
    const level: 0 | 1 | 2 | 3 = c === 0 ? 0 : c <= 2 ? 1 : c <= 5 ? 2 : 3;
    out.push({
      date: key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      count: c,
      level
    });
  }
  return out;
}

export function collectRecentTrendPoints(
  store: ProgressStore,
  limit = 15
): TrendPoint[] {
  const all: Array<{ ts: number; point: TrendPoint }> = [];
  for (const [id, prog] of Object.entries(store.items)) {
    for (const h of prog.history) {
      const dt = new Date(h.timestamp);
      const ts = Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
      const dateStr = Number.isNaN(dt.getTime())
        ? ""
        : `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
            2,
            "0"
          )}-${String(dt.getDate()).padStart(2, "0")}`;
      all.push({
        ts,
        point: { label: id, score: h.score, date: dateStr }
      });
    }
  }
  all.sort((a, b) => a.ts - b.ts);
  return all.slice(-limit).map((x) => x.point);
}
