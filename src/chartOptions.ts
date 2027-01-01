import type { EChartsCoreOption } from "echarts/core";
import {
  normalizeUiThemePreset,
  type ProgressStore,
  type UiThemePreset
} from "./types";

export interface ChartThemeTokens {
  isDark: boolean;
  foreground: string;
  mutedForeground: string;
  border: string;
  card: string;
  primary: string;
  secondary: string;
  success: string;
  warning: string;
  destructive: string;
}

/**
 * Exact fallback tokens synced verbatim with jhua-ui-ux/references/themes-and-tokens.css
 * and Spec 005 FR-001 table (used in Node unit tests or when CSS vars are empty).
 */
export const FALLBACK_CHART_TOKENS: Record<
  UiThemePreset,
  { light: ChartThemeTokens; dark: ChartThemeTokens }
> = {
  porcelain: {
    light: {
      isDark: false,
      foreground: "#0f172a",
      mutedForeground: "#64748b",
      border: "#e2e8f0",
      card: "#ffffff",
      primary: "#2563eb",
      secondary: "#f1f5f9",
      success: "#16a34a",
      warning: "#d97706",
      destructive: "#dc2626"
    },
    dark: {
      isDark: true,
      foreground: "#f1f5f9",
      mutedForeground: "#94a3b8",
      border: "#25334d",
      card: "#111a2e",
      primary: "#3b82f6",
      secondary: "#1e293b",
      success: "#22c55e",
      warning: "#f59e0b",
      destructive: "#ef4444"
    }
  },
  sage: {
    light: {
      isDark: false,
      foreground: "#1c241d",
      mutedForeground: "#626b60",
      border: "#dfe2d8",
      card: "#ffffff",
      primary: "#0f766e",
      secondary: "#ecefe7",
      success: "#15803d",
      warning: "#b45309",
      destructive: "#c2410c"
    },
    dark: {
      isDark: true,
      foreground: "#edf2ec",
      mutedForeground: "#96a395",
      border: "#2c382e",
      card: "#1a221c",
      primary: "#2dd4bf",
      secondary: "#222c24",
      success: "#4ade80",
      warning: "#fbbf24",
      destructive: "#fb923c"
    }
  },
  azure: {
    light: {
      isDark: false,
      foreground: "#0c192c",
      mutedForeground: "#5b7290",
      border: "#d5e2f2",
      card: "#ffffff",
      primary: "#1d4ed8",
      secondary: "#e8f0fb",
      success: "#0d9488",
      warning: "#d97706",
      destructive: "#e11d48"
    },
    dark: {
      isDark: true,
      foreground: "#e8f1ff",
      mutedForeground: "#8ea6c8",
      border: "#223b63",
      card: "#0e1d36",
      primary: "#60a5fa",
      secondary: "#16294a",
      success: "#2dd4bf",
      warning: "#fbbf24",
      destructive: "#fb7185"
    }
  }
};

function detectDarkMode(el?: Element | null, fallback?: boolean): boolean {
  if (typeof fallback === "boolean") return fallback;
  if (typeof document === "undefined") return false;
  const host = el && typeof el.closest === "function" ? el.closest(".cd-app") : null;
  if (host?.classList.contains("theme-dark") || host?.classList.contains("dark")) {
    return true;
  }
  return (
    document.body?.classList.contains("theme-dark") ||
    document.documentElement?.classList.contains("dark") ||
    document.documentElement?.classList.contains("theme-dark") ||
    false
  );
}

/**
 * Dynamically reads active theme tokens from CSS variables on `el` (or documentElement).
 * Safely falls back to exact FR-001 preset tokens in headless Node environments.
 */
export function readChartThemeTokens(
  el?: Element | null,
  presetOverride?: UiThemePreset,
  isDarkOverride?: boolean
): ChartThemeTokens {
  const isDark = detectDarkMode(el, isDarkOverride);
  const rawPreset =
    presetOverride ??
    (el && typeof el.getAttribute === "function"
      ? el.getAttribute("data-theme")
      : null) ??
    (typeof document !== "undefined"
      ? document.documentElement?.getAttribute("data-theme") ||
        document.body?.getAttribute("data-theme")
      : null);
  const preset = normalizeUiThemePreset(rawPreset);
  const base = FALLBACK_CHART_TOKENS[preset][isDark ? "dark" : "light"];

  if (typeof getComputedStyle !== "function") {
    return { ...base };
  }
  const target =
    el ??
    (typeof document !== "undefined"
      ? document.querySelector(".cd-app") ?? document.documentElement
      : null);
  if (!target) return { ...base };

  const styles = getComputedStyle(target);
  const pick = (name: string, fallback: string): string => {
    const val = styles.getPropertyValue(name)?.trim();
    return val && isValidCssColor(val) ? val : fallback;
  };

  return {
    isDark,
    foreground: pick("--foreground", base.foreground),
    mutedForeground: pick("--muted-foreground", base.mutedForeground),
    border: pick("--border", base.border),
    card: pick("--card", base.card),
    primary: pick("--primary", base.primary),
    secondary: pick("--secondary", base.secondary),
    success: pick("--success", base.success),
    warning: pick("--warning", base.warning),
    destructive: pick("--destructive", base.destructive)
  };
}

function isValidCssColor(raw: string): boolean {
  const v = raw.trim();
  if (!v || /NaN|undefined|javascript:/i.test(v)) return false;
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)) return true;
  if (/^rgba?\(\s*\d{1,3}(?:\.\d+)?\s*,\s*\d{1,3}(?:\.\d+)?\s*,\s*\d{1,3}(?:\.\d+)?(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(v)) {
    return true;
  }
  if (/^hsla?\(\s*\d{1,3}(?:\.\d+)?(?:deg)?\s*,\s*\d{1,3}(?:\.\d+)?%\s*,\s*\d{1,3}(?:\.\d+)?%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i.test(v)) {
    return true;
  }
  return false;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(clean)) return hex;
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return hex;
  }
  return `rgba(${r},${g},${b},${alpha})`;
}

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

function palette(isDark: boolean, tokens?: ChartThemeTokens) {
  const t = tokens ?? readChartThemeTokens(null, "porcelain", isDark);
  return {
    isDark: t.isDark,
    text: t.foreground,
    muted: t.mutedForeground,
    border: t.border,
    surface: t.card,
    unseen: t.isDark ? t.border : t.secondary,
    accent: t.primary,
    green: t.success,
    amber: t.warning,
    red: t.destructive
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
  isDark: boolean,
  tokens?: ChartThemeTokens
): EChartsCoreOption {
  const p = palette(isDark, tokens);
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
  isDark: boolean,
  tokens?: ChartThemeTokens
): EChartsCoreOption {
  const p = palette(isDark, tokens);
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
      radius: "52%",
      center: ["50%", "53%"],
      splitNumber: 4,
      axisNameGap: 7,
      axisName: {
        color: p.muted,
        fontSize: 10.5,
        lineHeight: 14,
        formatter: (value?: string) => {
          const s = String(value ?? "").trim();
          if (s.length <= 7) return s;
          if (s.includes(" / ")) {
            const parts = s.split(" / ");
            return parts.length >= 3
              ? `${parts[0]} / ${parts[1]}\n${parts.slice(2).join(" / ")}`
              : parts.join("\n");
          }
          const mid = Math.ceil(s.length / 2);
          return `${s.slice(0, mid)}\n${s.slice(mid)}`;
        }
      },
      splitLine: { lineStyle: { color: p.border } },
      splitArea: {
        areaStyle: {
          color: p.isDark
            ? ["rgba(255,255,255,0.02)", "rgba(255,255,255,0.045)"]
            : ["rgba(15,23,42,0.012)", "rgba(15,23,42,0.03)"]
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
        areaStyle: { color: hexToRgba(p.accent, p.isDark ? 0.24 : 0.16) },
        data: [{ value: values, name: "最近均分 (/10)" }]
      }
    ]
  };
}

export function buildTrendOption(
  points: TrendPoint[],
  isDark: boolean,
  tokens?: ChartThemeTokens
): EChartsCoreOption {
  const p = palette(isDark, tokens);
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
              { offset: 0, color: hexToRgba(p.accent, p.isDark ? 0.28 : 0.2) },
              { offset: 1, color: hexToRgba(p.accent, 0.01) }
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
  isDark: boolean,
  tokens?: ChartThemeTokens
): EChartsCoreOption {
  const p = palette(isDark, tokens);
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
