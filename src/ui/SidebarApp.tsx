import React from "react";
import {
  Eye,
  EyeOff,
  FileText,
  Globe,
  Loader2,
  Maximize2,
  Send,
  Shuffle,
  Target,
  Zap
} from "lucide-react";
import { getMastery } from "../sm2";
import type { DrillController } from "../state";
import type { Mastery } from "../types";
import { Badge, Button, Card, CardContent } from "./primitives";
import {
  EvalFeedbackCard,
  MasteryBadge,
  StopwatchPill,
  useController
} from "./shared";

export const SidebarApp: React.FC<{ ctrl: DrillController }> = ({ ctrl }) => {
  useController(ctrl);
  const slot = ctrl.currentSlot;
  const q = slot?.question ?? null;
  const items = ctrl.plugin.progressStore.items;
  const qProg = q ? items[q.id] : undefined;
  const qMastery: Mastery = q ? getMastery(items, q.id) : "unseen";
  const isAgy = ctrl.plugin.settings.engineMode === "agy-cli";
  const taskCounts = ctrl.activeTaskCounts;
  const busyCount = taskCounts.running + taskCounts.queued;
  const isPending =
    slot !== null && (slot.status === "queued" || slot.status === "grading");
  const lastRound = slot?.evalRounds[slot.evalRounds.length - 1];

  return (
    <div className="cd-app cd-sidebar">
      <div className="cd-sb-header">
        <div className="cd-row-gap-xs">
          <Target size={16} className="cd-color-accent" />
          <span className="cd-sb-title">精练快栏</span>
          {busyCount > 0 && (
            <Badge variant="default">
              <Loader2 size={10} className="cd-spin" /> {busyCount}
            </Badge>
          )}
        </div>
        <div className="cd-row-gap-xs">
          <Button
            variant="outline"
            size="sm"
            className={isAgy ? "cd-engine-agy" : "cd-engine-api"}
            onClick={() => ctrl.toggleEngine()}
          >
            {isAgy ? <Zap size={12} /> : <Globe size={12} />}
            {isAgy ? "AGY" : "API"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            title="在主标签页展开全宽问卷工作台"
            onClick={() => ctrl.plugin.activateWorkspaceView()}
          >
            <Maximize2 size={12} /> 大屏
          </Button>
        </div>
      </div>

      <div className="cd-row-gap-sm">
        <Button
          size="sm"
          className="cd-flex-1"
          onClick={() => ctrl.drawNext()}
        >
          <Shuffle size={13} /> 下一题
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => ctrl.openTodayLog()}
        >
          <FileText size={13} /> 今日日志
        </Button>
      </div>

      {slot && q ? (
        <Card className={`cd-question-card cd-question-card--${qMastery}`}>
          <CardContent className="cd-stack-sm">
            <div className="cd-row-between cd-wrap">
              <div className="cd-row-gap-xs">
                <Badge variant="default">{q.id}</Badge>
                <Badge variant="secondary">{q.track}</Badge>
                <MasteryBadge mastery={qMastery} />
              </div>
              <StopwatchPill ctrl={ctrl} />
            </div>

            <div className="cd-sb-question">{q.question}</div>

            <div className="cd-row-gap-xs cd-wrap">
              {q.detailLink && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => ctrl.openDetailLink(q.detailLink)}
                >
                  <FileText size={12} /> 详答
                </Button>
              )}
              {q.anchor && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => ctrl.toggleAnchor(q.id)}
                >
                  {slot.showAnchor ? <EyeOff size={12} /> : <Eye size={12} />}
                  锚点
                </Button>
              )}
            </div>

            {slot.showAnchor && q.anchor && (
              <div className="cd-anchor-callout">{q.anchor}</div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="cd-empty-state">
            在左侧文档选中问题右键练习，或点「大屏」开启 5 题问卷。
          </CardContent>
        </Card>
      )}

      {slot && q && (
        <div className="cd-stack-sm">
          {isPending && (
            <div className="cd-queue-banner">
              <Loader2 size={13} className="cd-spin cd-color-accent" />
              <span>后台批改中，可先切下一题</span>
            </div>
          )}
          <textarea
            className="cd-textarea"
            placeholder="写下要点或口述转写（Ctrl+Enter 异步提交）…"
            value={slot.draft}
            onChange={(e) => ctrl.setSlotDraft(q.id, e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                ctrl.submitSlot(q.id, false, true);
              }
            }}
          />
          <Button onClick={() => ctrl.submitSlot(q.id, false, true)}>
            <Send size={13} /> 提交并下一题
          </Button>
        </div>
      )}

      {slot && q && lastRound && (
        <EvalFeedbackCard
          ctrl={ctrl}
          questionId={q.id}
          evalRound={lastRound}
          followUpDraft={slot.followUpDraft}
          isLatestRound
          isFollowUpPending={isPending}
          progress={qProg}
          compact
        />
      )}
    </div>
  );
};
