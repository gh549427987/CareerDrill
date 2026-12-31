import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  RotateCw,
  Trash2
} from "lucide-react";
import type { DrillController } from "../state";
import type { GradingTask } from "../types";
import { Badge, Button } from "./primitives";

export const TaskQueueDock: React.FC<{
  ctrl: DrillController;
  onJumpToQuestion: (questionId: string) => void;
  onJumpToTask?: (task: GradingTask) => void;
}> = ({ ctrl, onJumpToQuestion, onJumpToTask }) => {
  if (ctrl.tasks.length === 0) return null;

  const counts = ctrl.activeTaskCounts;
  const activeTotal = counts.running + counts.queued;
  const hasRunningFollowUp = ctrl.tasks.some(
    (t) => t.status === "running" && t.isFollowUp
  );
  const shouldCapHeight = ctrl.tasks.length >= 2 || hasRunningFollowUp;
  const now = Date.now();

  if (ctrl.dockCollapsed) {
    return (
      <button
        type="button"
        className={`cd-dock-pill ${activeTotal > 0 ? "is-busy" : "is-done"}`}
        aria-expanded={false}
        aria-label="展开后台批改队列"
        onClick={() => ctrl.toggleDockCollapsed()}
        title="展开后台批改队列"
      >
        {activeTotal > 0 ? (
          <Loader2 size={14} className="cd-spin" />
        ) : (
          <CheckCircle2 size={14} />
        )}
        <span className="cd-mono cd-tabular">
          {activeTotal > 0
            ? `批改中 ${counts.running}${
                counts.queued > 0 ? ` · 排队 ${counts.queued}` : ""
              }`
            : `已完成 ${counts.done}`}
          {counts.error > 0 ? ` · 失败 ${counts.error}` : ""}
        </span>
        <ChevronUp size={13} />
      </button>
    );
  }

  return (
    <div
      className={`cd-dock ${shouldCapHeight ? "is-capped" : ""}`}
      role="region"
      aria-label="后台批改队列"
    >
      <div className="cd-dock-header">
        <div className="cd-row-gap-xs">
          {activeTotal > 0 ? (
            <Loader2 size={14} className="cd-spin cd-color-accent" />
          ) : (
            <CheckCircle2 size={14} className="cd-color-green" />
          )}
          <span className="cd-dock-title">后台批改队列</span>
          <Badge variant="outline" className="cd-mono cd-tabular">
            {activeTotal > 0
              ? `处理 ${counts.running} · 排 ${counts.queued}`
              : `全完 ${counts.done}`}
          </Badge>
        </div>
        <div className="cd-row-gap-xs">
          {counts.done + counts.error > 0 && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="清空已完成任务"
              title="清空已完成"
              onClick={() => ctrl.clearFinishedTasks()}
            >
              <Trash2 size={13} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-expanded={true}
            aria-label="收起后台批改队列"
            title="收起队列"
            onClick={() => ctrl.toggleDockCollapsed()}
          >
            <ChevronDown size={14} />
          </Button>
        </div>
      </div>

      {shouldCapHeight && activeTotal >= 2 && (
        <div className="cd-dock-tip">
          <span>多任务运行中，可点右上角收起以免遮挡</span>
          <button
            type="button"
            className="cd-dock-collapse-link"
            onClick={() => ctrl.toggleDockCollapsed()}
          >
            一键收起
          </button>
        </div>
      )}

      <div className={`cd-dock-list ${shouldCapHeight ? "is-capped" : ""}`}>
        {ctrl.tasks.map((task) => {
          const elapsedSec = task.startedAt
            ? Math.max(
                0,
                Math.floor(((task.finishedAt ?? now) - task.startedAt) / 1000)
              )
            : 0;
          return (
            <div
              key={task.id}
              className={`cd-dock-item is-${task.status}`}
              onClick={() =>
                onJumpToTask
                  ? onJumpToTask(task)
                  : onJumpToQuestion(task.questionId)
              }
            >
              <div className="cd-dock-icon">
                {task.status === "running" && (
                  <Loader2 size={14} className="cd-spin cd-color-accent" />
                )}
                {task.status === "queued" && (
                  <Clock size={14} className="cd-muted-xs" />
                )}
                {task.status === "done" && (
                  <CheckCircle2
                    size={14}
                    className={
                      task.verdict === "green"
                        ? "cd-color-green"
                        : task.verdict === "red"
                        ? "cd-color-red"
                        : "cd-color-amber"
                    }
                  />
                )}
                {task.status === "error" && (
                  <AlertCircle size={14} className="cd-color-red" />
                )}
              </div>

              <div className="cd-dock-body">
                <div className="cd-row-between">
                  <span className="cd-mono cd-bold cd-dock-qid">
                    {task.questionId}
                    {task.isFollowUp ? " · 追问" : ""}
                  </span>
                  {task.status === "running" && (
                    <span className="cd-mono cd-muted-xs">{elapsedSec}s</span>
                  )}
                  {task.status === "queued" && (
                    <span className="cd-muted-xs">排队中</span>
                  )}
                  {task.status === "done" && (
                    <Badge
                      variant={
                        task.verdict === "green"
                          ? "green"
                          : task.verdict === "red"
                          ? "red"
                          : "amber"
                      }
                    >
                      {task.score}/10
                    </Badge>
                  )}
                  {task.status === "error" && (
                    <button
                      type="button"
                      className="cd-dock-retry"
                      onClick={(e) => {
                        e.stopPropagation();
                        ctrl.retryTask(task.id);
                      }}
                    >
                      <RotateCw size={11} /> 重试
                    </button>
                  )}
                </div>
                <div className="cd-dock-qtext">{task.questionTitle}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
