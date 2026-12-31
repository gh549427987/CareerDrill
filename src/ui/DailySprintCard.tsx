import React, { useMemo } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Play,
  Sparkles,
  Timer
} from "lucide-react";
import type { DrillController } from "../state";
import { computeStreakStats } from "../streakTracker";
import { Badge, Button, Card, CardContent, ProgressBar } from "./primitives";
import { useController } from "./shared";

export const DailySprintCard: React.FC<{ ctrl: DrillController }> = ({
  ctrl
}) => {
  useController(ctrl);

  const pack = useMemo(
    () => ctrl.getDailySprintPack(),
    [
      ctrl.plugin.questions.length,
      ctrl.plugin.projectAmmoBundle.cards.length,
      ctrl.version
    ]
  );

  const progress = useMemo(
    () => ctrl.getDailySprintProgress(pack),
    [pack, ctrl.version]
  );

  const streak = useMemo(
    () => computeStreakStats(ctrl.plugin.progressStore),
    [ctrl.version]
  );

  const completedSet = useMemo(
    () => new Set(progress.completedIds),
    [progress.completedIds]
  );

  const isEmpty = pack.targetCount === 0;
  const activeQid = ctrl.currentQuestion?.id;

  const ctaLabel = isEmpty
    ? "题库为空"
    : progress.isAllDone
    ? "重刷今日冲刺"
    : progress.doneCount > 0
    ? "继续今日冲刺"
    : "一键开练今日冲刺";

  return (
    <Card
      className="cd-sprint-card"
      data-testid="daily-sprint-card"
      aria-label="今日 15 分钟冲刺包"
    >
      <CardContent className="cd-sprint-content">
        <div className="cd-sprint-head">
          <div className="cd-sprint-title-row">
            <span className="cd-sprint-icon" aria-hidden="true">
              {progress.isAllDone ? (
                <CheckCircle2 size={15} className="cd-color-green" />
              ) : (
                <Flame size={15} className="cd-color-red" />
              )}
            </span>
            <span className="cd-sprint-title">今日 15 分钟冲刺包</span>
            <Badge variant="outline" className="cd-mono cd-tabular">
              {pack.date}
            </Badge>
            <Badge variant="secondary" className="cd-mono cd-tabular">
              <Timer size={11} /> 约 15 min
            </Badge>
            <Badge
              variant={progress.isAllDone ? "green" : "default"}
              className="cd-mono cd-tabular"
              data-testid="daily-sprint-counter"
            >
              {progress.isAllDone
                ? `今日冲刺已完成 ${progress.doneCount} / ${progress.totalCount}`
                : `${progress.doneCount} / ${progress.totalCount}`}
            </Badge>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={isEmpty}
            onClick={() => ctrl.startDailySprintSession(pack)}
          >
            <Play size={13} />
            {ctaLabel}
          </Button>
        </div>

        <div className="cd-sprint-progress-wrap">
          <ProgressBar value={progress.percent} />
        </div>

        {isEmpty ? (
          <div className="cd-muted-xs" data-testid="daily-sprint-empty">
            当前题库为空，无法生成今日冲刺包。请检查题库路径后点击右上角重载。
          </div>
        ) : (
          <div className="cd-sprint-pills" role="list" aria-label="今日冲刺题目">
            {pack.items.map((item) => {
              const q = item.question;
              const isDone = completedSet.has(q.id);
              const isCurrent = activeQid === q.id;
              const masteryTone =
                isDone
                  ? "is-done"
                  : item.mastery === "red"
                  ? "is-red"
                  : item.mastery === "yellow"
                  ? "is-yellow"
                  : item.mastery === "green"
                  ? "is-green"
                  : "is-unseen";

              return (
                <div key={q.id} role="listitem">
                  <button
                    type="button"
                    className={`cd-sprint-pill jhua-clickable-card ${masteryTone} ${
                      isCurrent ? "is-current" : ""
                    }`}
                    aria-label={`${q.id} ${item.slotLabel}${
                      isDone ? " 已完成" : " 未完成"
                    }${item.linkedAmmo ? `，弹药 ${item.linkedAmmo.title}` : ""}`}
                    title={q.question}
                    onClick={() => ctrl.jumpToQuestionId(q.id)}
                  >
                    <span className="cd-sprint-pill-top">
                      <span className="cd-mono cd-tabular cd-bold">{q.id}</span>
                      <span className="cd-sprint-pill-kind">
                        {item.slotLabel}
                      </span>
                      {isDone && (
                        <span className="cd-sprint-pill-done">
                          <CheckCircle2 size={11} /> 已完成
                        </span>
                      )}
                    </span>
                    {item.linkedAmmo && (
                      <span className="cd-sprint-pill-ammo">
                        <Sparkles size={10} /> S 级 · {item.linkedAmmo.title}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!isEmpty && pack.fallbackNotes.length > 0 && (
          <div className="cd-sprint-fallback-note">
            注：{pack.fallbackNotes.join("；")}
          </div>
        )}

        <div
          className="cd-sprint-streak-bar"
          data-testid="daily-sprint-streak-bar"
        >
          <span className="cd-streak-chip">
            连练{" "}
            <strong className="cd-mono cd-tabular">
              {streak.currentStreakDays}
            </strong>{" "}
            天
          </span>
          <span className="cd-streak-sep" aria-hidden="true">
            ·
          </span>
          <span className="cd-streak-chip">
            最长{" "}
            <strong className="cd-mono cd-tabular">
              {streak.bestStreakDays}
            </strong>{" "}
            天
          </span>
          <span className="cd-streak-sep" aria-hidden="true">
            ·
          </span>
          <span className="cd-streak-chip is-accent">
            红转绿{" "}
            <strong className="cd-mono cd-tabular">
              {streak.redToGreenCount}
            </strong>{" "}
            题
          </span>
        </div>
      </CardContent>
    </Card>
  );
};

export const DailySprintAnalyticsBanner: React.FC<{
  ctrl: DrillController;
  onGoStudio: () => void;
}> = ({ ctrl, onGoStudio }) => {
  useController(ctrl);

  const pack = useMemo(
    () => ctrl.getDailySprintPack(),
    [
      ctrl.plugin.questions.length,
      ctrl.plugin.projectAmmoBundle.cards.length,
      ctrl.version
    ]
  );

  const progress = useMemo(
    () => ctrl.getDailySprintProgress(pack),
    [pack, ctrl.version]
  );

  const remaining = Math.max(0, progress.totalCount - progress.doneCount);

  return (
    <Card
      className={`cd-sprint-banner ${
        progress.isAllDone ? "is-done" : "is-pending"
      }`}
      data-testid="daily-sprint-analytics-banner"
    >
      <CardContent className="cd-sprint-banner-body">
        <div className="cd-row-gap-sm cd-wrap">
          {progress.isAllDone ? (
            <CheckCircle2 size={16} className="cd-color-green cd-shrink-0" />
          ) : (
            <Flame size={16} className="cd-color-red cd-shrink-0" />
          )}
          <span className="cd-sprint-banner-text">
            今日 15 分钟冲刺 ·{" "}
            <strong className="cd-mono cd-tabular">
              已完成 {progress.doneCount}/{progress.totalCount}
            </strong>
          </span>
          <Badge variant={progress.isAllDone ? "green" : "amber"}>
            {progress.totalCount === 0
              ? "题库为空"
              : progress.isAllDone
              ? "今日已达标"
              : `还差 ${remaining} 题`}
          </Badge>
        </div>

        <Button type="button" size="sm" variant="outline" onClick={onGoStudio}>
          {progress.isAllDone ? "回工作台复盘" : "去刷今日冲刺"}
          <ArrowRight size={13} />
        </Button>
      </CardContent>
    </Card>
  );
};
