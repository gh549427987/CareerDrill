import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Globe,
  LifeBuoy,
  Loader2,
  Maximize2,
  Send,
  ShieldAlert,
  Shuffle,
  Target,
  Zap
} from "lucide-react";
import { isCtrlOrMetaEnter } from "../shortcuts";
import { getMastery } from "../sm2";
import type { DrillController } from "../state";
import {
  normalizeUiColorPalette,
  normalizeUiSurfaceEdition,
  normalizeUiThemePreset,
  type Mastery,
  type SpokenGuideEntry
} from "../types";
import { Badge, Button, Card, CardContent } from "./primitives";
import {
  EvalFeedbackCard,
  MasteryBadge,
  StopwatchPill,
  renderInlineRichText,
  useController,
  useThemeSnapshot
} from "./shared";
import { SmoothCollapse } from "./SmoothCollapse";
import { BlindHintCollapse } from "./SpokenGuidePanel";

function computeSidebarPacing(
  stopwatchSec: number,
  suggestedDuration?: string
): { label: string; variant: "outline" | "default" | "green" | "amber" } {
  const target = suggestedDuration?.trim() || "30–60s";
  if (stopwatchSec <= 0) {
    return { label: `目标 ${target}`, variant: "outline" };
  }
  if (stopwatchSec < 30) {
    return { label: "冲刺", variant: "default" };
  }
  if (stopwatchSec <= 60) {
    return { label: "黄金 30–60s", variant: "green" };
  }
  return { label: "收口提醒", variant: "amber" };
}

export const SidebarTakeawayStrip: React.FC<{
  questionId: string;
  guide: SpokenGuideEntry | null;
  isPostSubmit: boolean;
  nonBlindRevealed: boolean;
  onConfirmNonBlindReveal: () => void;
}> = ({
  questionId,
  guide,
  isPostSubmit,
  nonBlindRevealed,
  onConfirmNonBlindReveal
}) => {
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setConfirmOpen(false);
  }, [questionId]);

  const unlocked = isPostSubmit || nonBlindRevealed;
  const confirmId = `cd-sb-takeaway-confirm-${questionId}`;
  const hasTakeaway = Boolean(
    guide && (guide.coreConclusion?.trim() || guide.pitfallGuard?.trim())
  );

  if (!unlocked) {
    return (
      <Card className="cd-sb-takeaway-card is-locked">
        <CardContent className="cd-stack-xs">
          <div className="cd-row-between cd-wrap cd-gap-xs">
            <span className="cd-sb-takeaway-locked-label">
              <BookOpen size={13} className="cd-color-accent" />
              <span>提交后解锁核心拍板</span>
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={confirmOpen}
              aria-controls={confirmId}
              aria-label="急救看拍板（标非盲）"
              title="卡壳时可临时看核心拍板，但将标记为非盲答"
              onClick={() => setConfirmOpen((v) => !v)}
            >
              <LifeBuoy size={12} /> 急救看拍板（标非盲）
            </Button>
          </div>
          <SmoothCollapse id={confirmId} open={confirmOpen}>
            <div className="cd-guide-confirm-strip cd-sb-confirm-strip">
              <span className="cd-muted-xs">
                提前查看拍板会将本轮标记为<strong>非盲答</strong>，确定展开吗？
              </span>
              <div className="cd-row-gap-xs cd-wrap">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmOpen(false)}
                >
                  再想一想
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onConfirmNonBlindReveal();
                    setConfirmOpen(false);
                  }}
                >
                  确认展开（非盲答）
                </Button>
              </div>
            </div>
          </SmoothCollapse>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className="cd-sb-takeaway-card is-unlocked"
      data-testid="sidebar-takeaway-strip"
    >
      <CardContent className="cd-stack-xs">
        <div className="cd-row-between cd-wrap cd-gap-xs">
          <span className="cd-sb-takeaway-title">
            <BookOpen size={13} className="cd-color-accent" />
            <span>Spoken Master Takeaway</span>
          </span>
          {nonBlindRevealed && <Badge variant="amber">非盲答</Badge>}
        </div>
        {hasTakeaway && guide ? (
          <div className="cd-stack-xs">
            {guide.coreConclusion?.trim() && (
              <div className="cd-sb-takeaway-row">
                <span className="cd-sb-takeaway-lbl">核心拍板</span>
                <div className="cd-sb-takeaway-val">
                  {renderInlineRichText(guide.coreConclusion)}
                </div>
              </div>
            )}
            {guide.pitfallGuard?.trim() && (
              <div className="cd-sb-takeaway-row is-guard">
                <span className="cd-sb-takeaway-lbl">
                  <ShieldAlert size={11} /> 防坑边界
                </span>
                <div className="cd-sb-takeaway-val">
                  {renderInlineRichText(guide.pitfallGuard)}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="cd-muted-xs" data-testid="sidebar-takeaway-empty">
            暂无本题口语详答，先按结论→真实抓手→边界复述。
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export const SidebarApp: React.FC<{
  ctrl: DrillController;
  onOpenWorkspace?: () => void;
}> = ({ ctrl, onOpenWorkspace }) => {
  useController(ctrl);
  const rootRef = useRef<HTMLDivElement>(null);
  const themeSnap = useThemeSnapshot(rootRef);
  const themePreset = ctrl.plugin.settings.uiThemePreset
    ? normalizeUiThemePreset(ctrl.plugin.settings.uiThemePreset)
    : themeSnap.preset;
  const surfaceEdition = normalizeUiSurfaceEdition(
    ctrl.plugin.settings.uiSurfaceEdition
  );
  const colorPalette = normalizeUiColorPalette(
    ctrl.plugin.settings.uiColorPalette
  );

  const slot = ctrl.currentSlot;
  const q = slot?.question ?? null;
  const qGuide = q ? ctrl.getSpokenGuide(q.id) : null;
  const items = ctrl.plugin.progressStore.items;
  const qProg = q ? items[q.id] : undefined;
  const qMastery: Mastery = q ? getMastery(items, q.id) : "unseen";
  const isAgy = ctrl.plugin.settings.engineMode === "agy-cli";
  const taskCounts = ctrl.activeTaskCounts;
  const busyCount = taskCounts.running + taskCounts.queued;
  const isPending =
    slot !== null && (slot.status === "queued" || slot.status === "grading");
  const lastRound = slot?.evalRounds[slot.evalRounds.length - 1];
  const isPostSubmit = Boolean(slot && slot.evalRounds.length > 0);
  const pacing = computeSidebarPacing(
    ctrl.stopwatchSec,
    qGuide?.suggestedDuration
  );
  const sprintProgress = useMemo(() => {
    const pack = ctrl.getDailySprintPack();
    return ctrl.getDailySprintProgress(pack);
  }, [
    ctrl.plugin.questions.length,
    ctrl.plugin.projectAmmoBundle.cards.length,
    ctrl.version
  ]);

  const lastCtrlEnterAtRef = useRef(0);
  const triggerSidebarSubmit = () => {
    const now = Date.now();
    if (now - lastCtrlEnterAtRef.current < 150) return;
    if (!q || !slot || isPending) return;
    if (slot.evalRounds.length > 0 && slot.followUpDraft.trim()) {
      lastCtrlEnterAtRef.current = now;
      ctrl.submitSlot(q.id, true, false);
      return;
    }
    if (slot.draft.trim()) {
      lastCtrlEnterAtRef.current = now;
      ctrl.submitSlot(q.id, false, true);
    }
  };
  const triggerSidebarSubmitRef = useRef(triggerSidebarSubmit);
  triggerSidebarSubmitRef.current = triggerSidebarSubmit;

  useEffect(() => {
    const onScopeSubmit = () => triggerSidebarSubmitRef.current();
    const onWindowKeyDown = (e: KeyboardEvent) => {
      const rootEl = rootRef.current;
      const targetNode = e.target as Node | null;
      if (
        rootEl &&
        targetNode &&
        targetNode !== document.body &&
        targetNode !== document.documentElement &&
        !rootEl.contains(targetNode)
      ) {
        return;
      }
      if (
        isCtrlOrMetaEnter({
          key: e.key,
          code: e.code,
          keyCode: e.keyCode,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          isComposing: e.isComposing
        })
      ) {
        e.preventDefault();
        triggerSidebarSubmitRef.current();
      }
    };
    const rootEl = rootRef.current;
    rootEl?.addEventListener("career-drill:submit-active", onScopeSubmit);
    window.addEventListener("keydown", onWindowKeyDown);
    return () => {
      rootEl?.removeEventListener("career-drill:submit-active", onScopeSubmit);
      window.removeEventListener("keydown", onWindowKeyDown);
    };
  }, []);

  const handleOpenWorkspace = () => {
    if (onOpenWorkspace) {
      onOpenWorkspace();
    } else {
      void ctrl.plugin.activateWorkspaceView();
    }
  };

  const handleOpenSprintWorkspace = () => {
    ctrl.requestWorkspaceTab("studio");
    handleOpenWorkspace();
  };

  return (
    <div
      ref={rootRef}
      className="cd-app cd-sidebar"
      data-theme={themePreset}
      data-redesign={surfaceEdition}
      data-palette={colorPalette}
      data-testid="sidebar-app"
    >
      <div className="cd-sb-header">
        <div className="cd-row-gap-xs cd-wrap">
          <Target size={16} className="cd-color-accent" />
          <span className="cd-sb-title">精练快栏</span>
          {busyCount > 0 && (
            <Badge variant="default" className="cd-mono cd-tabular">
              <Loader2 size={10} className="cd-spin" /> {busyCount}
            </Badge>
          )}
        </div>
        <div className="cd-row-gap-xs cd-wrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={isAgy ? "cd-engine-agy" : "cd-engine-api"}
            aria-label={`切换评分引擎，当前 ${isAgy ? "AGY CLI" : "LLM API"}`}
            title={`切换评分引擎（当前 ${isAgy ? "AGY CLI" : "LLM API"}）`}
            onClick={() => ctrl.toggleEngine()}
          >
            {isAgy ? <Zap size={12} /> : <Globe size={12} />}
            {isAgy ? "AGY" : "API"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label="展开大屏主工作台"
            title="在主标签页展开全宽问卷工作台"
            onClick={handleOpenWorkspace}
          >
            <Maximize2 size={12} /> 大屏
          </Button>
        </div>
      </div>

      <div className="cd-row-gap-sm cd-wrap">
        <Button
          type="button"
          size="sm"
          className="cd-flex-1"
          aria-label="抽下一题"
          title="抽下一题"
          onClick={() => ctrl.drawNext()}
        >
          <Shuffle size={13} /> 下一题
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label="打开今日日志"
          title="打开今日日志"
          onClick={() => ctrl.openTodayLog()}
        >
          <FileText size={13} /> 今日日志
        </Button>
        {sprintProgress.totalCount > 0 && (
          <button
            type="button"
            className={`cd-sb-sprint-badge cd-mono cd-tabular ${
              sprintProgress.isAllDone ? "is-done" : ""
            }`}
            aria-label={`今日冲刺 ${sprintProgress.doneCount}/${sprintProgress.totalCount}，点击前往大屏工作台`}
            title="前往大屏工作台查看今日 15 分钟冲刺包"
            onClick={handleOpenSprintWorkspace}
          >
            <Flame size={11} />
            今日冲刺 {sprintProgress.doneCount}/{sprintProgress.totalCount}
          </button>
        )}
      </div>

      {slot && q ? (
        <Card className={`cd-question-card cd-question-card--${qMastery}`}>
          <CardContent className="cd-stack-sm">
            <div className="cd-row-between cd-wrap cd-gap-xs">
              <div className="cd-row-gap-xs cd-wrap">
                <Badge variant="default" className="cd-mono cd-tabular">
                  {q.id}
                </Badge>
                <Badge variant="secondary">{q.track}</Badge>
                <MasteryBadge mastery={qMastery} />
              </div>
              <div className="cd-row-gap-xs cd-wrap">
                <Badge
                  variant={pacing.variant}
                  className="cd-mono cd-tabular cd-sb-pacing-badge"
                  data-testid="sidebar-pacing-badge"
                >
                  {pacing.label}
                </Badge>
                <StopwatchPill ctrl={ctrl} />
              </div>
            </div>

            <div className="cd-sb-question">{q.question}</div>

            <BlindHintCollapse
              questionId={q.id}
              guide={qGuide}
              l2BufferLines={ctrl.plugin.spokenGuideBundle.l2BufferLines}
            />

            <div className="cd-row-gap-xs cd-wrap">
              {q.detailLink && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="打开详答文档"
                  title="打开只读详答文档"
                  onClick={() => ctrl.openDetailLink(q.detailLink)}
                >
                  <FileText size={12} /> 详答
                </Button>
              )}
              {q.anchor && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-expanded={slot.showAnchor}
                  aria-label={slot.showAnchor ? "隐藏得分锚点" : "查看得分锚点"}
                  title="建议先盲答后再展开得分锚点"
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
            <div className="cd-queue-banner" role="status">
              <Loader2 size={13} className="cd-spin cd-color-accent" />
              <span>后台批改中，可先切下一题</span>
            </div>
          )}
          {slot.status === "error" && (
            <div className="cd-callout cd-callout--red cd-sb-error-banner" role="alert">
              <div className="cd-row-between cd-wrap cd-gap-xs">
                <div className="cd-callout-title">
                  <AlertCircle size={14} />{" "}
                  {slot.errorMessage?.trim()
                    ? `上次批改失败：${slot.errorMessage.trim()}`
                    : "批改遇到未知错误，请重试或切换评分通道"}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`切换评分通道为 ${isAgy ? "API" : "AGY CLI"}`}
                  onClick={() => ctrl.toggleEngine()}
                >
                  {isAgy ? <Globe size={12} /> : <Zap size={12} />}
                  切换评分通道
                </Button>
              </div>
            </div>
          )}
          <textarea
            className="cd-textarea"
            aria-label="右侧精练快栏作答输入框"
            placeholder="写下要点或口述转写（Ctrl+Enter 异步提交）…"
            value={slot.draft}
            onChange={(e) => ctrl.setSlotDraft(q.id, e.target.value)}
            onKeyDown={(e) => {
              if (
                isCtrlOrMetaEnter({
                  key: e.key,
                  code: e.code,
                  keyCode: e.keyCode,
                  ctrlKey: e.ctrlKey,
                  metaKey: e.metaKey,
                  altKey: e.altKey,
                  isComposing: e.nativeEvent.isComposing
                })
              ) {
                e.preventDefault();
                e.stopPropagation();
                e.nativeEvent.stopImmediatePropagation();
                triggerSidebarSubmit();
              }
            }}
          />
          <div className="cd-sb-submit-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cd-flex-1"
              disabled={isPending}
              aria-label="仅提交本题留在此页"
              title="提交本题并留在当前题查看拍板"
              onClick={() => ctrl.submitSlot(q.id, false, false)}
            >
              <Send size={12} /> 提交看拍板
            </Button>
            <Button
              type="button"
              size="sm"
              className={`cd-flex-1 ${
                isPending ? "jhua-btn-glow-running" : ""
              }`}
              disabled={isPending}
              aria-label="提交并切下一题"
              title="提交本题并自动跳到下一道未答题"
              onClick={() => ctrl.submitSlot(q.id, false, true)}
            >
              <Send size={12} /> {isPending ? "批改中…" : "提交并下一题"}
            </Button>
          </div>

          <SidebarTakeawayStrip
            questionId={q.id}
            guide={qGuide}
            isPostSubmit={isPostSubmit}
            nonBlindRevealed={Boolean(slot.nonBlindRevealed)}
            onConfirmNonBlindReveal={() =>
              ctrl.markSlotNonBlindRevealed(ctrl.activeSlotIndex)
            }
          />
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
