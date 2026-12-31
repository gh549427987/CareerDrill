import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Loader2,
  PauseCircle,
  RotateCw,
  Trash2,
  X
} from "lucide-react";
import type { DrillController } from "../state";
import type { GradingTask } from "../types";
import {
  DockTtlTimer,
  computeDockAutoCollapseDelayMs,
  type DockTimerSnapshot
} from "./dockTimer";
import { Badge, Button } from "./primitives";

const IDLE_TIMER_SNAP: DockTimerSnapshot = {
  active: false,
  paused: false,
  remainingMs: 0,
  totalMs: 0
};

export const TaskQueueDock: React.FC<{
  ctrl: DrillController;
  onJumpToQuestion: (questionId: string) => void;
  onJumpToTask?: (task: GradingTask) => void;
  onDockOpenChange?: (isOpen: boolean) => void;
}> = ({ ctrl, onJumpToQuestion, onJumpToTask, onDockOpenChange }) => {
  const dockRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<DockTtlTimer | null>(null);
  const [listExpanded, setListExpanded] = useState(true);
  const [timerSnap, setTimerSnap] = useState<DockTimerSnapshot>(IDLE_TIMER_SNAP);
  const [, setTick] = useState(0);
  const hoverPausedRef = useRef(false);

  const counts = ctrl.activeTaskCounts;
  const activeTotal = counts.running + counts.queued;
  const hasTasks = ctrl.tasks.length > 0;
  const isDockOpen = hasTasks && !ctrl.dockCollapsed;

  // Report expanded state so workspace scroll can reserve safe bottom clearance.
  useEffect(() => {
    onDockOpenChange?.(isDockOpen);
  }, [isDockOpen, onDockOpenChange]);

  // Create TTL timer once.
  useEffect(() => {
    const timer = new DockTtlTimer(
      () => {
        hoverPausedRef.current = false;
        ctrl.setDockCollapsed(true);
      },
      undefined,
      (snap) => setTimerSnap(snap)
    );
    timerRef.current = timer;
    return () => {
      hoverPausedRef.current = false;
      timer.cancel();
      timerRef.current = null;
    };
  }, [ctrl]);

  // Manage TTL lifecycle whenever task counts or collapse state changes.
  const finishedSig = `${counts.running}:${counts.queued}:${counts.done}:${counts.error}:${ctrl.dockCollapsed}`;
  useEffect(() => {
    const timer = timerRef.current;
    if (!timer) return;
    if (!hasTasks || ctrl.dockCollapsed) {
      hoverPausedRef.current = false;
      timer.cancel();
      setTimerSnap(IDLE_TIMER_SNAP);
      return;
    }
    const delayMs = computeDockAutoCollapseDelayMs(counts);
    if (delayMs === null) {
      timer.cancel();
      return;
    }
    timer.start(delayMs);
    if (hoverPausedRef.current) {
      timer.pause();
    }
  }, [finishedSig, hasTasks]);

  // Tick remaining seconds readout smoothly while TTL countdown is active and running.
  useEffect(() => {
    if (!timerSnap.active || timerSnap.paused) return;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 500);
    return () => window.clearInterval(id);
  }, [timerSnap.active, timerSnap.paused]);

  // Auto-open dock cleanly when a brand-new running task arrives.
  const prevActiveRef = useRef(activeTotal);
  useEffect(() => {
    if (activeTotal > prevActiveRef.current && ctrl.dockCollapsed) {
      ctrl.setDockCollapsed(false);
    }
    prevActiveRef.current = activeTotal;
  }, [activeTotal, ctrl]);

  if (!hasTasks) return null;

  const shouldCapHeight =
    ctrl.tasks.length >= 2 ||
    ctrl.tasks.some((t) => t.status === "running" && t.isFollowUp);
  const now = Date.now();
  const liveSnap = timerRef.current?.getSnapshot() ?? timerSnap;
  const remainingSec = liveSnap.active
    ? Math.max(1, Math.ceil(liveSnap.remainingMs / 1000))
    : 0;

  if (ctrl.dockCollapsed) {
    const hasErrorOnly = activeTotal === 0 && counts.error > 0;
    return (
      <button
        type="button"
        className={`cd-dock-pill jhua-dialog-in ${
          activeTotal > 0 ? "is-busy" : hasErrorOnly ? "is-error" : "is-done"
        }`}
        aria-expanded={false}
        aria-label="展开后台批改队列"
        title="展开后台批改队列"
        onClick={() => {
          ctrl.markTaskNoticesRead();
          ctrl.setDockCollapsed(false);
        }}
      >
        {activeTotal > 0 ? (
          <Loader2 size={14} className="cd-spin" />
        ) : hasErrorOnly ? (
          <AlertCircle size={14} />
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
      </button>
    );
  }

  const handlePause = () => {
    hoverPausedRef.current = true;
    timerRef.current?.pause();
  };

  const handleResume = () => {
    hoverPausedRef.current = false;
    timerRef.current?.resume();
  };

  const handleManualCollapse = () => {
    hoverPausedRef.current = false;
    timerRef.current?.cancel();
    ctrl.setDockCollapsed(true);
  };

  const handleBlurCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (dockRef.current && next && dockRef.current.contains(next)) {
      return;
    }
    handleResume();
  };

  return (
    <div
      ref={dockRef}
      className={`cd-dock jhua-dialog-in ${shouldCapHeight ? "is-capped" : ""}`}
      role="region"
      aria-label="后台批改队列"
      data-ttl-active={liveSnap.active ? "true" : "false"}
      data-ttl-paused={liveSnap.paused ? "true" : "false"}
      onMouseEnter={handlePause}
      onMouseLeave={handleResume}
      onFocusCapture={handlePause}
      onBlurCapture={handleBlurCapture}
    >
      <div className="cd-dock-header">
        <button
          type="button"
          className="cd-dock-header-toggle"
          aria-expanded={listExpanded}
          aria-controls="cd-dock-collapse-region"
          aria-label={listExpanded ? "折叠任务列表" : "展开任务列表"}
          title={listExpanded ? "折叠任务列表" : "展开任务列表"}
          onClick={() => setListExpanded((v) => !v)}
        >
          <span
            className="jhua-chevron"
            data-open={listExpanded ? "true" : "false"}
          >
            <ChevronRight size={13} />
          </span>
          {activeTotal > 0 ? (
            <Loader2 size={14} className="cd-spin cd-color-accent" />
          ) : counts.error > 0 ? (
            <AlertCircle size={14} className="cd-color-red" />
          ) : (
            <CheckCircle2 size={14} className="cd-color-green" />
          )}
          <span className="cd-dock-title">后台批改队列</span>
          <Badge variant="outline" className="cd-mono cd-tabular">
            {activeTotal > 0
              ? `处理 ${counts.running} · 排 ${counts.queued}`
              : counts.error > 0
              ? `成 ${counts.done} · 败 ${counts.error}`
              : `全完 ${counts.done}`}
          </Badge>
        </button>

        <div className="cd-row-gap-xs">
          {counts.done + counts.error > 0 && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="清空已完成任务"
              title="清空已完成任务"
              onClick={() => ctrl.clearFinishedTasks()}
            >
              <Trash2 size={13} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-expanded={true}
            aria-label="收起任务队列"
            title="收起任务队列"
            onClick={handleManualCollapse}
          >
            <X size={14} />
          </Button>
        </div>
      </div>

      {liveSnap.active && (
        <div
          className={`cd-dock-ttl-bar ${liveSnap.paused ? "is-paused" : ""}`}
          role="status"
          data-testid="dock-ttl-bar"
        >
          {liveSnap.paused ? (
            <>
              <PauseCircle size={12} />
              <span>已暂停自动收起</span>
              <span className="cd-mono cd-tabular">剩 {remainingSec}s</span>
            </>
          ) : (
            <>
              <Clock size={12} />
              <span>
                {counts.error > 0 ? "含失败任务 · " : "全部完成 · "}
                <span className="cd-mono cd-tabular">{remainingSec}s</span> 后收起（悬停暂停）
              </span>
            </>
          )}
        </div>
      )}

      <div
        id="cd-dock-collapse-region"
        className="jhua-collapse"
        data-open={listExpanded ? "true" : "false"}
        aria-hidden={!listExpanded}
      >
        <div className="jhua-collapse-inner">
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
                  role="button"
                  tabIndex={0}
                  className={`cd-dock-item is-${task.status}`}
                  onClick={() => {
                    ctrl.markTaskNoticesRead();
                    if (onJumpToTask) onJumpToTask(task);
                    else onJumpToQuestion(task.questionId);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      ctrl.markTaskNoticesRead();
                      if (onJumpToTask) onJumpToTask(task);
                      else onJumpToQuestion(task.questionId);
                    }
                  }}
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
                      <span className="cd-mono cd-tabular cd-bold cd-dock-qid">
                        {task.questionId}
                        {task.isFollowUp ? " · 追问" : ""}
                      </span>
                      {task.status === "running" && (
                        <span className="cd-mono cd-tabular cd-muted-xs">
                          运行中 {elapsedSec}s
                        </span>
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
                          className="cd-mono cd-tabular"
                        >
                          {task.verdict === "green"
                            ? "稳"
                            : task.verdict === "red"
                            ? "错"
                            : "边"}{" "}
                          {task.score}/10
                        </Badge>
                      )}
                      {task.status === "error" && (
                        <button
                          type="button"
                          className="cd-dock-retry"
                          aria-label={`重试 ${task.questionId}`}
                          title={`重试 ${task.questionId}`}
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
      </div>
    </div>
  );
};
