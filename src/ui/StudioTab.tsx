import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Flame,
  GitCompare,
  History,
  Loader2,
  Send,
  Settings,
  Shuffle,
  Sparkles,
  Trash2
} from "lucide-react";
import {
  applyTwoSpaceTabIndent,
  detectQuestionArchetype,
  type QuestionArchetype
} from "../caseAndCodeScaffold";
import { isCtrlOrMetaEnter } from "../shortcuts";
import type { DrillController } from "../state";
import type {
  DiagnosticRescueEntry,
  DrillAttempt,
  DrillQuestion,
  Mastery,
  PickMode,
  QuestionProgress,
  RankedProjectAmmo,
  SessionSlot,
  SoftPointRule,
  SpokenGuideEntry
} from "../types";
import { AttemptDetailView } from "./AttemptDetailView";
import { CaseCodeAssistBar } from "./CaseCodeAssistBar";
import { DailySprintCard } from "./DailySprintCard";
import { FollowUpChainBar } from "./FollowUpChainBar";
import { OralFrameworkDrawer } from "./OralFrameworkDrawer";
import { OralScaffoldBar } from "./OralScaffoldBar";
import { ProjectAmmoPanel } from "./ProjectAmmoPanel";
import {
  BlindHintCollapse,
  PostAnswerGuidePanel,
  RedRescueBanner
} from "./SpokenGuidePanel";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CustomSelect
} from "./primitives";
import { EvalFeedbackCard, MasteryBadge, StopwatchPill } from "./shared";

export interface StudioTabProps {
  ctrl: DrillController;
  slot: SessionSlot | null;
  q: DrillQuestion | null;
  qProg: QuestionProgress | undefined;
  qMastery: Mastery;
  qSoftRules: SoftPointRule[];
  qGuide: SpokenGuideEntry | null;
  qDiagnostic: DiagnosticRescueEntry | null;
  qRankedAmmo: RankedProjectAmmo[];
  qMergedAttempts: DrillAttempt[];
  isPostSubmit: boolean;
  redCount: number;
  sectionOptions: Array<{ value: string; label: string }>;
  modeOptions: Array<{ value: string; label: string }>;
  sizeOptions: Array<{ value: string; label: string }>;
  hintToggleSignal: number;
  hasNextIdle: boolean;
  isInitialPending: boolean;
  isFollowUpPending: boolean;
  stepperRef: React.RefObject<HTMLDivElement>;
  historyDetailsRef: React.RefObject<HTMLDetailsElement>;
  onScrollToAnchor: (id: string) => void;
  onOpenDiff: (
    questionId: string,
    questionText: string,
    attempts: DrillAttempt[]
  ) => void;
  onOpenCheatSheet?: () => void;
  cheatSheetBtnRef?: React.RefObject<HTMLButtonElement>;
}

export const StudioTab: React.FC<StudioTabProps> = ({
  ctrl,
  slot,
  q,
  qProg,
  qMastery,
  qSoftRules,
  qGuide,
  qDiagnostic,
  qRankedAmmo,
  qMergedAttempts,
  isPostSubmit,
  redCount,
  sectionOptions,
  modeOptions,
  sizeOptions,
  hintToggleSignal,
  hasNextIdle,
  isInitialPending,
  isFollowUpPending,
  stepperRef,
  historyDetailsRef,
  onScrollToAnchor,
  onOpenDiff,
  onOpenCheatSheet,
  cheatSheetBtnRef
}) => {
  const [showQRules, setShowQRules] = useState(false);
  const [showFrameworkDrawer, setShowFrameworkDrawer] = useState(false);
  const [monospaceEnabled, setMonospaceEnabled] = useState(false);
  const [tabIndentEnabled, setTabIndentEnabled] = useState(false);
  const [assistNotice, setAssistNotice] = useState("");

  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(
    null
  );
  const prevQKeyRef = useRef<string | null>(null);

  // Reset per-question panel state when switching questions
  useEffect(() => {
    const key = `${ctrl.activeSlotIndex}:${q?.id ?? ""}`;
    if (prevQKeyRef.current !== null && prevQKeyRef.current !== key) {
      setShowQRules(false);
    }
    prevQKeyRef.current = key;
  }, [ctrl.activeSlotIndex, q?.id]);

  // Reset Case/Code assist toggles on question switch (Tab indent ALWAYS defaults OFF)
  useEffect(() => {
    if (!q) {
      setMonospaceEnabled(false);
      setTabIndentEnabled(false);
      setAssistNotice("");
      return;
    }
    const detected = detectQuestionArchetype(q.id, q.question, q.track);
    setMonospaceEnabled(detected === "code-tear");
    setTabIndentEnabled(false);
    setAssistNotice("");
    pendingSelectionRef.current = null;
  }, [q?.id]);

  // Restore exact caret/selection after controlled Tab / Shift+Tab indentation
  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    const el = composerRef.current;
    if (!pending || !el) return;
    pendingSelectionRef.current = null;
    try {
      el.setSelectionRange(pending.start, pending.end);
    } catch {
      // Ignore if element is not selectable
    }
  }, [slot?.draft]);

  const handleAssistArchetypeChange = useCallback(
    (effective: QuestionArchetype) => {
      const isCode = effective === "code-tear";
      setMonospaceEnabled(isCode);
      if (!isCode) {
        setTabIndentEnabled(false);
      }
      setAssistNotice("");
    },
    []
  );

  const sessionAnsweredCount = ctrl.sessionSlots.filter(
    (s) => s.status !== "idle" || s.evalRounds.length > 0
  ).length;
  const sessionDoneSlots = ctrl.sessionSlots.filter(
    (s) => s.evalRounds.length > 0
  );
  const sessionAvg =
    sessionDoneSlots.length > 0
      ? (
          sessionDoneSlots.reduce(
            (acc, s) =>
              acc + s.evalRounds[s.evalRounds.length - 1].evalResult.score,
            0
          ) / sessionDoneSlots.length
        ).toFixed(1)
      : null;

  return (
    <div className="cd-studio-stack">
      {/* 1. Toolbar */}
      <Card>
        <CardContent className="cd-toolbar-row cd-wrap">
          <CustomSelect
            className="cd-flex-1"
            value={ctrl.sectionFilter}
            options={sectionOptions}
            onChange={(v) => ctrl.setSectionFilter(v)}
          />
          <CustomSelect
            className="cd-w-44"
            value={ctrl.pickMode}
            options={modeOptions}
            onChange={(v) => ctrl.setPickMode(v as PickMode)}
          />
          <CustomSelect
            className="cd-w-32"
            value={String(ctrl.sessionSize)}
            options={sizeOptions}
            onChange={(v) => ctrl.setSessionSize(Number(v))}
          />
          <Button
            variant="outline"
            className={`cd-red-drill-btn ${redCount > 0 ? "has-reds" : ""}`}
            onClick={() => ctrl.startRedDrillSession(10)}
            title="一键按分数升序打包当前红题（无红题时自动回退黄题）"
          >
            <Flame size={14} />
            红题攻坚{redCount > 0 ? ` (${redCount})` : ""}
          </Button>
          <Button
            variant={showFrameworkDrawer ? "secondary" : "outline"}
            aria-expanded={showFrameworkDrawer}
            onClick={() => setShowFrameworkDrawer((v) => !v)}
            title="展开 / 折叠 P7 口语框架速查抽屉"
          >
            <BookMarked size={14} />
            口语框架
          </Button>
          {onOpenCheatSheet && (
            <Button
              ref={cheatSheetBtnRef}
              type="button"
              variant="outline"
              onClick={onOpenCheatSheet}
              title="打开考前 10 分钟黄金一页纸速览卡"
              data-testid="studio-open-cheatsheet-btn"
            >
              <Sparkles size={14} />
              考前速览
            </Button>
          )}
          <Button onClick={() => ctrl.startNewSession(ctrl.sessionSize)}>
            <Shuffle size={14} /> 开启新问卷
          </Button>
        </CardContent>
      </Card>

      {/* 1b. Collapsible P7 Oral Framework Quick-Reference Drawer */}
      <OralFrameworkDrawer
        open={showFrameworkDrawer}
        onClose={() => setShowFrameworkDrawer(false)}
        onOpenCheatSheet={onOpenCheatSheet}
      />

      {/* 1c. Daily 15-Minute Sprint Pack Compact Card */}
      <DailySprintCard ctrl={ctrl} />

      {/* 2. Session Stepper Bar (5 Questions per Quiz) */}
      {ctrl.sessionSlots.length > 0 && (
        <div ref={stepperRef} className="cd-moc-anchor">
          <Card>
            <CardContent className="cd-stepper-card">
              <div className="cd-row-between cd-wrap">
                <div className="cd-row-gap-sm cd-wrap">
                  <span className="cd-section-label">
                    面试题进度：{sessionAnsweredCount}/
                    {ctrl.sessionSlots.length} 已提交
                  </span>
                  {ctrl.sessionLabel && (
                    <Badge
                      variant={
                        ctrl.sessionLabel.includes("红题") ? "red" : "amber"
                      }
                    >
                      {ctrl.sessionLabel}
                    </Badge>
                  )}
                  <Badge variant="outline">
                    已出分 {sessionDoneSlots.length}/{ctrl.sessionSlots.length}
                  </Badge>
                  {sessionAvg !== null && (
                    <Badge variant="green">本轮均分 {sessionAvg}/10</Badge>
                  )}
                </div>
                <div className="cd-row-gap-xs">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={ctrl.activeSlotIndex <= 0}
                    onClick={() => ctrl.selectSlot(ctrl.activeSlotIndex - 1)}
                  >
                    <ChevronLeft size={14} /> 上一题
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={
                      ctrl.activeSlotIndex >= ctrl.sessionSlots.length - 1
                    }
                    onClick={() => ctrl.selectSlot(ctrl.activeSlotIndex + 1)}
                  >
                    下一题 <ChevronRight size={14} />
                  </Button>
                </div>
              </div>

              <div className="cd-stepper-grid">
                {ctrl.sessionSlots.map((s, idx) => {
                  const isActive = idx === ctrl.activeSlotIndex;
                  const lastR = s.evalRounds[s.evalRounds.length - 1];
                  const statusCls =
                    s.status === "grading"
                      ? "is-grading"
                      : s.status === "queued"
                      ? "is-queued"
                      : s.status === "error"
                      ? "is-error"
                      : lastR
                      ? `is-done-${lastR.evalResult.verdict}`
                      : "is-idle";

                  return (
                    <button
                      key={s.question.id}
                      type="button"
                      className={`cd-step-pill ${statusCls} ${
                        isActive ? "is-active" : ""
                      }`}
                      onClick={() => ctrl.selectSlot(idx)}
                    >
                      <div className="cd-step-top">
                        <span className="cd-step-index">{idx + 1}</span>
                        <span className="cd-mono cd-step-id">
                          {s.question.id}
                        </span>
                      </div>
                      <div className="cd-step-bottom">
                        <span className={`cd-step-status-pill ${statusCls}`}>
                          {s.status === "grading" && (
                            <>
                              <Loader2 size={11} className="cd-spin" /> 批改中
                            </>
                          )}
                          {s.status === "queued" && (
                            <>
                              <Clock size={11} /> 排队中
                            </>
                          )}
                          {s.status === "error" && (
                            <>
                              <AlertCircle size={11} /> 失败
                            </>
                          )}
                          {s.status !== "grading" &&
                            s.status !== "queued" &&
                            s.status !== "error" &&
                            lastR && <span>{lastR.evalResult.score} / 10</span>}
                          {s.status === "idle" && !lastR && <span>待作答</span>}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 3. Active Question Card */}
      {slot && q ? (
        <div data-moc-id="anchor-question" className="cd-moc-anchor">
          <Card className={`cd-question-card cd-question-card--${qMastery}`}>
            <CardHeader>
              <div className="cd-row-between cd-wrap">
                <div className="cd-row-gap-xs cd-wrap">
                  <Badge variant="default">
                    第 {ctrl.activeSlotIndex + 1} 题 · {q.id}
                  </Badge>
                  <Badge variant="secondary">{q.track}</Badge>
                  <Badge variant="outline">{q.level}</Badge>
                  <MasteryBadge
                    mastery={qMastery}
                    label={
                      qProg
                        ? `历史 ${qProg.attemptsCount} 次 · 均 ${qProg.avgScore}`
                        : "未刷"
                    }
                  />
                </div>
                <StopwatchPill ctrl={ctrl} />
              </div>
              <CardTitle className="cd-q-headline">{q.question}</CardTitle>
              <CardDescription>{q.section}</CardDescription>
            </CardHeader>
            <CardContent className="cd-stack-md">
              {qDiagnostic &&
                qDiagnostic.status !== "green" &&
                ctrl.hasRescueAlert(q.id) && (
                  <RedRescueBanner
                    diagnostic={qDiagnostic}
                    hasRubricOverride={qSoftRules.length > 0}
                  />
                )}

              <div className="cd-row-gap-sm cd-wrap">
                {q.detailLink && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => ctrl.openDetailLink(q.detailLink)}
                  >
                    <FileText size={14} /> 打开详答笔记
                  </Button>
                )}
                {q.anchor && (
                  <Button
                    variant="outline"
                    size="sm"
                    title="含参考要点，建议先盲答后再查看（防剧透）"
                    onClick={() => ctrl.toggleAnchor(q.id)}
                  >
                    {slot.showAnchor ? <EyeOff size={14} /> : <Eye size={14} />}
                    {slot.showAnchor ? "隐藏得分锚点" : "查看得分锚点"}
                    {!slot.showAnchor && (
                      <span className="cd-anchor-friction">（盲答后看）</span>
                    )}
                  </Button>
                )}
                {qMergedAttempts.length >= 2 && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onOpenDiff(q.id, q.question, qMergedAttempts)
                    }
                  >
                    <GitCompare size={14} /> 对比历史演进
                  </Button>
                )}
                {qSoftRules.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-expanded={showQRules}
                    aria-controls={`cd-soft-rules-${q.id}`}
                    onClick={() => setShowQRules((v) => !v)}
                  >
                    <Settings size={13} /> 已校准 {qSoftRules.length} 条
                  </Button>
                )}
              </div>

              <BlindHintCollapse
                questionId={q.id}
                guide={qGuide}
                l2BufferLines={ctrl.plugin.spokenGuideBundle.l2BufferLines}
                toggleSignal={hintToggleSignal}
              />

              {slot.showAnchor && q.anchor && (
                <div className="cd-anchor-callout">
                  <div className="cd-callout-title">参考得分锚点</div>
                  <div>{q.anchor}</div>
                </div>
              )}

              {showQRules && qSoftRules.length > 0 && (
                <div
                  id={`cd-soft-rules-${q.id}`}
                  className="cd-callout cd-callout--bonus"
                >
                  <div className="cd-callout-title">
                    本题生效的「仅了解·不扣分」校准规则
                  </div>
                  {qDiagnostic &&
                    qDiagnostic.status !== "green" &&
                    ctrl.hasRescueAlert(q.id) && (
                      <div className="cd-rescue-override-warn">
                        真面试仍可能扣分，建议仍覆盖该要点。
                      </div>
                    )}
                  <div className="cd-bonus-list">
                    {qSoftRules.map((r) => (
                      <div key={r.id} className="cd-bonus-item">
                        <div className="cd-row-between">
                          <span className="cd-bonus-point">
                            [{r.scope === "global" ? "全局" : "本题"}] {r.point}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => ctrl.removeSoftRule(r.id)}
                          >
                            <Trash2 size={12} /> 移除
                          </Button>
                        </div>
                        {r.note && (
                          <div className="cd-bonus-note">备注：{r.note}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className="cd-empty-state">
            未能加载题目，请检查设置中的只读题库路径后点击右上角重载。
          </CardContent>
        </Card>
      )}

      {/* 4. Answer Composer (100% Width, Non-Blocking Async Submit!) */}
      {slot && q && (
        <div data-moc-id="anchor-composer" className="cd-moc-anchor">
          <Card>
            <CardHeader className="cd-stack-sm">
              <div className="cd-row-between cd-wrap">
                <CardTitle>我的作答</CardTitle>
                <span className="cd-muted-xs cd-mono cd-tabular">
                  {slot.draft.trim().length} 字 · 提交即入后台队列，无需等待
                </span>
              </div>
              <FollowUpChainBar
                persona={ctrl.plugin.settings.interviewerPersona}
                onSelectPersona={(p) => void ctrl.setInterviewerPersona(p)}
                evalRounds={slot.evalRounds}
                isPending={isInitialPending || isFollowUpPending}
              />
            </CardHeader>
            <CardContent className="cd-stack-sm">
              {isInitialPending && (
                <div className="cd-queue-banner">
                  <Loader2 size={14} className="cd-spin cd-color-accent" />
                  <span>
                    本题已进入后台批改队列（
                    {slot.status === "grading" ? "正在评分" : "排队中"}
                    ），你可以放心切到下一题继续作答！
                  </span>
                </div>
              )}
              {slot.status === "error" && slot.errorMessage && (
                <div className="cd-callout cd-callout--red">
                  <div className="cd-callout-title">
                    <AlertCircle size={14} /> 上次批改失败：{slot.errorMessage}
                  </div>
                </div>
              )}
              {slot.draftAutoRestored && (
                <div
                  className="cd-draft-restored-banner"
                  data-testid="draft-restored-banner"
                  role="status"
                  aria-live="polite"
                >
                  <span>已自动恢复未提交草稿</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => ctrl.dismissDraftRestoredNotice(q.id)}
                  >
                    知道了
                  </Button>
                </div>
              )}
              <OralScaffoldBar
                questionId={q.id}
                questionText={q.question}
                draft={slot.draft}
                onChangeDraft={(next) => ctrl.setSlotDraft(q.id, next)}
                defaultTargetSec={ctrl.plugin.settings.defaultTargetDurationSec}
                onPersistTargetSec={(sec) =>
                  void ctrl.setDefaultTargetDuration(sec)
                }
                round={1}
                elapsedSec={ctrl.stopwatchSec}
              />
              <CaseCodeAssistBar
                questionId={q.id}
                questionText={q.question}
                questionTrack={q.track}
                draft={slot.draft}
                onChangeDraft={(next) => ctrl.setSlotDraft(q.id, next)}
                monospaceEnabled={monospaceEnabled}
                onToggleMonospace={(next) => setMonospaceEnabled(next)}
                tabIndentEnabled={tabIndentEnabled}
                onToggleTabIndent={(next) => {
                  setTabIndentEnabled(next);
                  setAssistNotice(
                    next
                      ? "已开启 Tab 2 空格缩进（按 Esc 立即退出）"
                      : "已退出 Tab 缩进模式，Tab 已恢复焦点切换"
                  );
                }}
                statusNotice={assistNotice}
                onArchetypeChange={handleAssistArchetypeChange}
              />
              <textarea
                ref={composerRef}
                className={`cd-textarea cd-textarea--lg ${
                  monospaceEnabled ? "cd-textarea--mono" : ""
                }`.trim()}
                placeholder="写下要点或口述转写……&#10;按 Ctrl+Enter 将本题送入后台队列并自动进入下一题！"
                value={slot.draft}
                onChange={(e) => ctrl.setSlotDraft(q.id, e.target.value)}
                onBlur={() => {
                  pendingSelectionRef.current = null;
                }}
                onKeyDown={(e) => {
                  // WCAG 2.1.2 No Keyboard Trap: Esc ALWAYS exits Tab indent mode immediately
                  if (tabIndentEnabled && e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    e.nativeEvent.stopPropagation();
                    pendingSelectionRef.current = null;
                    setTabIndentEnabled(false);
                    setAssistNotice("已退出 Tab 缩进模式，Tab 已恢复焦点切换");
                    return;
                  }
                  if (tabIndentEnabled && e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const next = applyTwoSpaceTabIndent(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0, e.shiftKey);
                    if (next.value !== el.value) { pendingSelectionRef.current = { start: next.selectionStart, end: next.selectionEnd }; ctrl.setSlotDraft(q.id, next.value); }
                    else pendingSelectionRef.current = null;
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
                      isComposing: e.nativeEvent.isComposing
                    })
                  ) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.nativeEvent.stopImmediatePropagation();
                    ctrl.submitSlot(q.id, false, hasNextIdle);
                  }
                }}
              />
              <div className="cd-row-between cd-wrap cd-composer-actions">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!slot.draft}
                  onClick={() => ctrl.setSlotDraft(q.id, "")}
                >
                  <Trash2 size={14} /> 清空
                </Button>
                <div className="cd-row-gap-sm">
                  {hasNextIdle && (
                    <Button
                      variant="outline"
                      disabled={isInitialPending}
                      onClick={() => ctrl.submitSlot(q.id, false, false)}
                    >
                      仅提交留在本题
                    </Button>
                  )}
                  <Button
                    className={
                      isInitialPending ? "jhua-btn-glow-running" : undefined
                    }
                    disabled={isInitialPending}
                    onClick={() => ctrl.submitSlot(q.id, false, hasNextIdle)}
                  >
                    <Send size={14} />
                    {isInitialPending
                      ? "后台批改中…"
                      : hasNextIdle
                      ? "提交并下一题（Ctrl+Enter）"
                      : "提交本题评分（Ctrl+Enter）"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 5. Evaluation Rounds (100% Width) */}
      {slot &&
        q &&
        slot.evalRounds.map((evalRound, idx) => (
          <div
            key={`${q.id}-r${evalRound.round}-${idx}`}
            data-moc-id={`anchor-eval-${idx}`}
            className="cd-moc-anchor"
          >
            <EvalFeedbackCard
              ctrl={ctrl}
              questionId={q.id}
              questionText={q.question}
              evalRound={evalRound}
              followUpDraft={slot.followUpDraft}
              isLatestRound={idx === slot.evalRounds.length - 1}
              isFollowUpPending={isFollowUpPending}
              progress={qProg}
              totalRoundsCompleted={slot.evalRounds.length}
              canCompareDiff={qMergedAttempts.length >= 2}
              onOpenDiff={() => onOpenDiff(q.id, q.question, qMergedAttempts)}
              onRetryQuestion={() => {
                ctrl.resetSlotChain(q.id);
                onScrollToAnchor("anchor-composer");
              }}
            />
          </div>
        ))}

      {/* 5b. Spoken Standard Guide & Project Ammo Cards */}
      {slot && q && (
        <>
          <PostAnswerGuidePanel
            questionId={q.id}
            guide={qGuide}
            diagnostic={qDiagnostic}
            isPostSubmit={isPostSubmit}
            nonBlindRevealed={Boolean(slot.nonBlindRevealed)}
            onConfirmNonBlindReveal={() =>
              ctrl.markSlotNonBlindRevealed(ctrl.activeSlotIndex)
            }
          />
          <ProjectAmmoPanel
            questionId={q.id}
            ranked={qRankedAmmo}
            allCards={ctrl.plugin.projectAmmoBundle.cards}
            isPostSubmit={isPostSubmit}
          />
        </>
      )}

      {/* 6. Collapsible History Timeline (Expandable Full Review!) */}
      {qProg && qProg.history.length > 0 && (
        <details
          ref={historyDetailsRef}
          data-moc-id="anchor-history"
          className="cd-card cd-history-details cd-moc-anchor"
        >
          <summary className="cd-history-summary">
            <span className="cd-row-gap-xs">
              <History size={15} /> 本题历史作答（{qProg.history.length} 次 · 最高{" "}
              {qProg.bestScore}/10）
            </span>
          </summary>
          <CardContent className="cd-timeline">
            {[...qProg.history].reverse().map((h, i) => (
              <details key={i} className="cd-timeline-details">
                <summary className="cd-timeline-summary">
                  <div className="cd-row-gap-xs cd-wrap">
                    <MasteryBadge
                      mastery={h.verdict}
                      label={`${h.score}/10`}
                    />
                    {h.nonBlind && <Badge variant="amber">非盲答</Badge>}
                    {h.isFollowUp && <Badge variant="default">追问</Badge>}
                    <span className="cd-timeline-preview">
                      {h.userAnswer.replace(/\s+/g, " ").slice(0, 60)}
                      {h.userAnswer.length > 60 ? "…" : ""}
                    </span>
                  </div>
                  <span className="cd-muted-xs">
                    <Clock size={11} />{" "}
                    {h.timestamp.slice(0, 16).replace("T", " ")}
                  </span>
                </summary>
                <div className="cd-timeline-body">
                  <AttemptDetailView
                    ctrl={ctrl}
                    questionId={q!.id}
                    questionText={q!.question}
                    attempt={h}
                    showManualFactButton
                  />
                </div>
              </details>
            ))}
          </CardContent>
        </details>
      )}
    </div>
  );
};
