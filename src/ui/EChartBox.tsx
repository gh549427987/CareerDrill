import React, { useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import {
  BarChart,
  LineChart,
  PieChart,
  RadarChart
} from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

echarts.use([
  PieChart,
  RadarChart,
  BarChart,
  LineChart,
  TooltipComponent,
  LegendComponent,
  GridComponent,
  MarkLineComponent,
  TitleComponent,
  CanvasRenderer
]);

export const EChartBox: React.FC<{
  option: EChartsCoreOption;
  height?: number;
  className?: string;
  onThemeChange?: () => void;
}> = ({ option, height = 260, className, onThemeChange }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const onThemeChangeRef = useRef(onThemeChange);
  const [themeVersion, setThemeVersion] = useState(0);

  useEffect(() => {
    onThemeChangeRef.current = onThemeChange;
  }, [onThemeChange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "canvas" });
    chartRef.current = chart;

    const ro = new ResizeObserver(() => {
      if (chartRef.current && !chartRef.current.isDisposed()) {
        chartRef.current.resize();
      }
    });
    ro.observe(el);

    const themeObs = new MutationObserver(() => {
      setThemeVersion((v) => v + 1);
      onThemeChangeRef.current?.();
    });
    const obsOpts: MutationObserverInit = {
      attributes: true,
      attributeFilter: ["class", "data-theme"]
    };
    const observed = new Set<Element>();
    const watch = (node: Element | null) => {
      if (!node || observed.has(node)) return;
      observed.add(node);
      themeObs.observe(node, obsOpts);
    };
    watch(document.body);
    watch(document.documentElement);
    watch(el.closest("[data-theme]"));

    return () => {
      themeObs.disconnect();
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (chartRef.current && !chartRef.current.isDisposed()) {
      chartRef.current.setOption(option, { notMerge: true });
      if (themeVersion > 0) {
        chartRef.current.resize();
      }
    }
  }, [option, themeVersion]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width: "100%", height: `${height}px` }}
    />
  );
};
