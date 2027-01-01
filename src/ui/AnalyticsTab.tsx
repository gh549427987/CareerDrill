import React, { useMemo } from "react";
import { Calendar, FileText, RefreshCw } from "lucide-react";
import {
  buildActivityDays,
  buildDonutOption,
  buildModuleStackedBarOption,
  buildRadarOption,
  buildTrendOption,
  collectRecentTrendPoints,
  type ChartThemeTokens,
  type ModuleStatRow
} from "../chartOptions";
import type { DrillController } from "../state";
import { computeStreakStats } from "../streakTracker";
import { DailySprintAnalyticsBanner } from "./DailySprintCard";
import { EChartBox } from "./EChartBox";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ProgressBar
} from "./primitives";

export interface AnalyticsStatsSnapshot {
  total: number;
  green: number;
  yellow: number;
  red: number;
  unseen: number;
  due: number;
  done: number;
  avg: number | null;
  totalAttempts: number;
  moduleRows: ModuleStatRow[];
}

export interface AnalyticsTabProps {
  ctrl: DrillController;
  stats: AnalyticsStatsSnapshot;
  approvedCount: number;
  isDark: boolean;
  chartTokens: ChartThemeTokens;
  onGoStudio: () => void;
}

export const AnalyticsTab: React.FC<AnalyticsTabProps> = ({
  ctrl,
  stats,
  approvedCount,
  isDark,
  chartTokens,
  onGoStudio
}) => {
  const streakStats = useMemo(
    () => computeStreakStats(ctrl.plugin.progressStore),
    [ctrl.plugin.progressStore, ctrl.version]
  );

  return (
    <div className="cd-stack-md">
      <DailySprintAnalyticsBanner ctrl={ctrl} onGoStudio={onGoStudio} />
      <Card
        className="cd-streak-card"
        data-testid="analytics-streak-card"
        aria-label="连练打卡与红转绿统计"
      >
        <CardContent className="cd-streak-card-body">
          <div className="cd-streak-metrics">
            <div className="cd-streak-metric">
              <span className="cd-streak-metric-lbl">当前连练</span>
              <span className="cd-streak-metric-val cd-mono cd-tabular">
                {streakStats.currentStreakDays}
                <span className="cd-streak-metric-unit"> 天</span>
              </span>
            </div>
            <div className="cd-streak-metric">
              <span className="cd-streak-metric-lbl">历史最长</span>
              <span className="cd-streak-metric-val cd-mono cd-tabular">
                {streakStats.bestStreakDays}
                <span className="cd-streak-metric-unit"> 天</span>
              </span>
            </div>
            <div className="cd-streak-metric">
              <span className="cd-streak-metric-lbl">红转绿破局</span>
              <span className="cd-streak-metric-val cd-mono cd-tabular cd-color-green">
                {streakStats.redToGreenCount}
                <span className="cd-streak-metric-unit"> 题</span>
              </span>
            </div>
          </div>

          <div className="cd-streak-14-wrap">
            <div className="cd-muted-xs">
              近 14 天活跃（
              <span className="cd-mono cd-tabular">
                {streakStats.activeDaysCountLast14}/14
              </span>{" "}
              天）
            </div>
            <div
              className="cd-streak-14-row"
              role="list"
              aria-label="近 14 天练习活跃度"
            >
              {streakStats.activeDaysLast14.map((d) => {
                const aria = `${d.date}：${
                  d.active ? `${d.count} 次作答` : "无作答"
                }${d.isToday ? "（今日）" : ""}`;
                return (
                  <div
                    key={d.date}
                    role="listitem"
                    className="cd-streak-14-item"
                  >
                    <span
                      role="img"
                      aria-label={aria}
                      title={aria}
                      className={`cd-streak-day-cell ${
                        d.active ? "is-active" : "is-idle"
                      } ${d.isToday ? "is-today" : ""}`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>
      <div className="cd-kpi-grid">
        <Card>
          <CardContent className="cd-kpi">
            <div className="cd-kpi-lbl">题库覆盖进度</div>
            <div className="cd-kpi-val">
              {stats.done}
              <span className="cd-kpi-sub"> / {stats.total}</span>
            </div>
            <ProgressBar
              value={stats.total > 0 ? (stats.done / stats.total) * 100 : 0}
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="cd-kpi">
            <div className="cd-kpi-lbl">最近平均得分</div>
            <div className="cd-kpi-val cd-color-accent">
              {stats.avg !== null ? stats.avg.toFixed(1) : "—"}
              <span className="cd-kpi-sub"> / 10</span>
            </div>
            <div className="cd-muted-xs">目标 ≥ 8.0 分稳过</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="cd-kpi">
            <div className="cd-kpi-lbl">今日到期复刷</div>
            <div
              className={`cd-kpi-val ${
                stats.due > 0 ? "cd-color-red" : "cd-color-green"
              }`}
            >
              {stats.due}
              <span className="cd-kpi-sub"> 题</span>
            </div>
            <div className="cd-muted-xs">由 SM-2 算法自动调度</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="cd-kpi">
            <div className="cd-kpi-lbl">累计有效作答</div>
            <div className="cd-kpi-val">
              {stats.totalAttempts}
              <span className="cd-kpi-sub"> 次</span>
            </div>
            <div className="cd-muted-xs">已沉淀新经验 {approvedCount} 条</div>
          </CardContent>
        </Card>
      </div>

      <div className="cd-charts-grid">
        <Card>
          <CardHeader>
            <CardTitle>掌握度环形分布图</CardTitle>
            <CardDescription>鼠标悬停查看各档题数与占比</CardDescription>
          </CardHeader>
          <CardContent>
            <EChartBox
              height={250}
              option={buildDonutOption(
                {
                  green: stats.green,
                  yellow: stats.yellow,
                  red: stats.red,
                  unseen: stats.unseen
                },
                isDark,
                chartTokens
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>7 大模块能力雷达图</CardTitle>
            <CardDescription>一眼识别 Track B / D / 英文短板</CardDescription>
          </CardHeader>
          <CardContent>
            <EChartBox
              height={250}
              option={buildRadarOption(stats.moduleRows, isDark, chartTokens)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>近 15 次得分趋势图</CardTitle>
            <CardDescription>绿色虚线为 8 分可上场稳过线</CardDescription>
          </CardHeader>
          <CardContent>
            <EChartBox
              height={250}
              option={buildTrendOption(
                collectRecentTrendPoints(ctrl.plugin.progressStore, 15),
                isDark,
                chartTokens
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>分模块掌握度堆叠条状图</CardTitle>
            <CardDescription>掌握 / 卡壳 / 错题 / 未刷构成对比</CardDescription>
          </CardHeader>
          <CardContent>
            <EChartBox
              height={250}
              option={buildModuleStackedBarOption(
                stats.moduleRows,
                isDark,
                chartTokens
              )}
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="cd-row-between cd-wrap">
            <div>
              <CardTitle>近 14 天刷题打卡热力格</CardTitle>
              <CardDescription>
                所有记录同步写至 _drill_data/练习日志/YYYY-MM-DD.md
              </CardDescription>
            </div>
            <div className="cd-row-gap-sm cd-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => ctrl.openTodayLog()}
              >
                <FileText size={14} /> 打开今日日志
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => ctrl.exportWeeklyReport()}
              >
                <Calendar size={14} /> 导出近 7 天周报
              </Button>
              <Button size="sm" onClick={() => ctrl.syncDashboard()}>
                <RefreshCw size={14} /> 同步 Markdown 看板
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="cd-heat-row">
            {buildActivityDays(ctrl.plugin.progressStore, 14).map((d) => (
              <div
                key={d.date}
                className={`cd-heat-cell lvl-${d.level}`}
                title={`${d.date}：作答 ${d.count} 次`}
              >
                <span>{d.label.split("/")[1]}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
