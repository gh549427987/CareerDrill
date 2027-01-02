import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Focus,
  GitCompare,
  History,
  LayoutList,
  Lightbulb,
  Loader2,
  Send,
  Settings,
  Shuffle,
  Sparkles,
  Trash2
} from "lucide-react";
import { Notice } from "obsidian";
import { copyTextSafely } from "../dailySprint";
import { formatSectionLabel } from "../parser";
import { buildAskAiPrompt } from "./aiCoachHelpers";
import { SmoothCollapse } from "./SmoothCollapse";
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
  CollapsibleSectionCard,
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
  historyDetailsRef: React.RefObject<HTMLDivElement>;
  onScrollToAnchor: (id: string) => void;
  onOpenDiff: (
    questionId: string,
    questionText: string,
    attempts: DrillAttempt[]
  ) => void;
  onOpenCheatSheet?: () => void;
  cheatSheetBtnRef?: React.RefObject<HTMLButtonElement>;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onJumpToLearn?: (qid: string) => void;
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
  cheatSheetBtnRef,
  focusMode = false,
  onToggleFocusMode,
  onJumpToLearn
}) => {
  const [showQRules, setShowQRules] = useState(false);
  const [showFrameworkDrawer, setShowFrameworkDrawer] = useState(false);
  const [monospaceEnabled, setMonospaceEnabled] = useState(false);
  const [tabIndentEnabled, setTabIndentEnabled] = useState(false);
  const [assistNotice, setAssistNotice] = useState("");
  const [focusChromeOpen, setFocusChromeOpen] = useState(false);
  const [focusScaffoldOpen, setFocusScaffoldOpen] = useState(false);
  const [manualReveal, setManualReveal] = useState(false);
  const [relatedDocsOpen, setRelatedDocsOpen] = useState(false);
  const [copiedAskAi, setCopiedAskAi] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [expandedTimelineIdx, setExpandedTimelineIdx] = useState<number | null>(null);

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
      setManualReveal(false);
      setRelatedDocsOpen(false);
      setCopiedAskAi(false);
      setExpandedTimelineIdx(null);
    }
    prevQKeyRef.current = key;
  }, [ctrl.activeSlotIndex, q?.id]);

  const showReviewPanels =
    !focusMode || isPostSubmit || manualReveal || Boolean(slot?.nonBlindRevealed);

  const relatedDocItems = React.useMemo(() => {
    if (!q) return [];
    const list: Array<{
      id: string;
      badge: string;
      label: string;
      sub: string;
      onOpen: () => void;
    }> = [];
    if (qGuide?.sourceFile && qGuide.sourceFile !== "summary-only") {
      list.push({
        id: `guide-${q.id}`,
        badge: "百题详答",
        label: `本题专属详答 · ${q.id}`,
        sub: qGuide.sourceFile,
        onOpen: () => ctrl.openSpokenGuideOrNote(q, qGuide)
      });
    }
    if (q.detailLink) {
      list.push({
        id: `detail-${q.id}`,
        badge: "专题笔记",
        label: q.detailLink,
        sub: q.detailHeading ? `定位章节：${q.detailHeading}` : "题库总表对应专题 MD",
        onOpen: () =>
          ctrl.openDetailLink(
            q.detailHeading ? `${q.detailLink}#${q.detailHeading}` : q.detailLink
          )
      });
    }
    for (const r of qRankedAmmo.slice(0, 3)) {
      const card = r.card;
      if (!card.sourceFile) continue;
      list.push({
        id: `ammo-${card.id}`,
        badge: card.originKind === "personal-experiment" ? "个人预研" : "项目复盘",
        label: card.title,
        sub: card.sourceFile,
        onOpen: () => ctrl.openVaultFilePath(card.sourceFile)
      });
    }
    return list;
  }, [ctrl, q, qGuide, qRankedAmmo]);

  const handleCopyAskAi = useCallback(async () => {
    if (!q) return;
    const prompt = buildAskAiPrompt(q, { draft: slot?.draft, guide: qGuide });
    const res = await copyTextSafely(prompt);
    if (res.ok) {
      setCopiedAskAi(true);
      new Notice("已复制完整提问词，可直接粘贴去问任何 AI！");
      window.setTimeout(() => setCopiedAskAi(false), 2200);
    } else {
      new Notice("复制失败，请手动选中题干复制");
    }
  }, [q, slot?.draft, qGuide]);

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

  const chromeContent = (
    <>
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
    </>
  );

  return (
    <div className={`cd-studio-stack ${focusMode ? "is-focus-mode" : ""}`}>
      {focusMode ? (
        <>
          <div className="cd-focus-strip" data-testid="studio-focus-strip">
            <div className="cd-row-gap-sm cd-wrap">
              <Badge variant="default" className="cd-mono cd-tabular">
                {ctrl.sessionSlots.length > 0
                  ? `${ctrl.activeSlotIndex + 1} / ${ctrl.sessionSlots.length}`
                  : "0 / 0"}
                {q ? ` · ${q.id}` : ""}
              </Badge>
              <span className="cd-muted-xs cd-mono cd-tabular">
                已提交 {sessionAnsweredCount}/{ctrl.sessionSlots.length}
                {sessionAvg !== null ? ` · 均分 ${sessionAvg}` : ""}
              </span>
              {showReviewPanels ? (
                <Badge variant="green">复盘阶段</Badge>
              ) : (
                <Badge variant="secondary">专注作答</Badge>
              )}
            </div>
            <div className="cd-row-gap-xs cd-wrap">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={ctrl.activeSlotIndex <= 0}
                onClick={() => ctrl.selectSlot(ctrl.activeSlotIndex - 1)}
              >
                <ChevronLeft size={13} /> 上一题
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={ctrl.activeSlotIndex >= ctrl.sessionSlots.length - 1}
                onClick={() => ctrl.selectSlot(ctrl.activeSlotIndex + 1)}
              >
                下一题 <ChevronRight size={13} />
              </Button>
              <Button
                type="button"
                variant={focusChromeOpen ? "secondary" : "outline"}
                size="sm"
                aria-expanded={focusChromeOpen}
                onClick={() => setFocusChromeOpen((v) => !v)}
              >
                题卷与冲刺{" "}
                <span
                  className="cd-collapse-chevron--down"
                  data-open={focusChromeOpen ? "true" : "false"}
                >
                  <ChevronDown size={13} />
                </span>
              </Button>
              {onToggleFocusMode && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onToggleFocusMode}
                  title="切换专注作答 / 全景展示模式"
                  data-testid="studio-focus-toggle"
                >
                  <LayoutList size={13} /> 全景
                </Button>
              )}
            </div>
          </div>
          <SmoothCollapse id="cd-focus-chrome" open={focusChromeOpen}>
            <div className="cd-studio-stack">{chromeContent}</div>
          </SmoothCollapse>
        </>
      ) : (
        <>
          {onToggleFocusMode && (
            <div className="cd-row-between cd-wrap">
              <span />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onToggleFocusMode}
                data-testid="studio-focus-toggle"
              >
                <Focus size={13} /> 切换专注模式
              </Button>
            </div>
          )}
          {chromeContent}
        </>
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
              <CardDescription>{formatSectionLabel(q.section)}</CardDescription>
            </CardHeader>
            <CardContent className="cd-stack-md">
              {showReviewPanels &&
                qDiagnostic &&
                qDiagnostic.status !== "green" &&
                ctrl.hasRescueAlert(q.id) && (
                  <RedRescueBanner
                    diagnostic={qDiagnostic}
                    hasRubricOverride={qSoftRules.length > 0}
                  />
                )}

              <div className="cd-row-gap-sm cd-wrap">
                {(qGuide?.sourceFile || q.detailLink) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => ctrl.openSpokenGuideOrNote(q, qGuide)}
                    title={
                      qGuide?.sourceFile && qGuide.sourceFile !== "summary-only"
                        ? `直达本题专属详答：${qGuide.sourceFile}`
                        : `打开专题笔记：${q.detailLink}`
                    }
                  >
                    <FileText size={14} /> 打开详答笔记
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopyAskAi()}
                  data-testid="studio-copy-ask-ai-btn"
                  title="复制完整提问词，直接粘贴问 ChatGPT / Claude / Gemini / DeepSeek"
                >
                  {copiedAskAi ? <Check size={14} /> : <Copy size={14} />}
                  {copiedAskAi ? "已复制问 AI" : "复制问 AI"}
                </Button>
                {onJumpToLearn && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onJumpToLearn(q.id)}
                    data-testid="studio-jump-learn-btn"
                    title="跳转到学习工坊查看本题原理图解与通俗讲解"
                  >
                    <Lightbulb size={14} /> 去学习工坊
                  </Button>
                )}
                {relatedDocItems.length > 0 && (
                  <Button
                    type="button"
                    variant={relatedDocsOpen ? "secondary" : "outline"}
                    size="sm"
                    aria-expanded={relatedDocsOpen}
                    onClick={() => setRelatedDocsOpen((v) => !v)}
                    data-testid="studio-related-docs-btn"
                  >
                    <BookOpen size={14} /> 关联文档 ({relatedDocItems.length})
                  </Button>
                )}
                {showReviewPanels && q.anchor && (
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
                {showReviewPanels && qMergedAttempts.length >= 2 && (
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
                {showReviewPanels && qSoftRules.length > 0 && (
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

              <SmoothCollapse id={`cd-related-docs-${q.id}`} open={relatedDocsOpen}>
                <div className="cd-related-docs-panel" data-testid="studio-related-docs-panel">
                  {relatedDocItems.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      className="cd-related-doc-item"
                      onClick={doc.onOpen}
                    >
                      <span className="cd-row-gap-xs cd-wrap">
                        <Badge variant="outline">{doc.badge}</Badge>
                        <span>{doc.label}</span>
                        <span className="cd-muted-xs">{doc.sub}</span>
                      </span>
                      <ExternalLink size={13} className="cd-shrink-0" />
                    </button>
                  ))}
                </div>
              </SmoothCollapse>

              {showReviewPanels && (
                <BlindHintCollapse
                  questionId={q.id}
                  guide={qGuide}
                  l2BufferLines={ctrl.plugin.spokenGuideBundle.l2BufferLines}
                  toggleSignal={hintToggleSignal}
                />
              )}

              {showReviewPanels && q.anchor && (
                <SmoothCollapse
                  id={`cd-anchor-callout-${q.id}`}
                  open={Boolean(slot.showAnchor)}
                >
                  <div className="cd-anchor-callout">
                    <div className="cd-callout-title">参考得分锚点</div>
                    <div>{q.anchor}</div>
                  </div>
                </SmoothCollapse>
              )}

              {qSoftRules.length > 0 && (
                <SmoothCollapse
                  id={`cd-soft-rules-${q.id}`}
                  open={showQRules}
                >
                  <div className="cd-callout cd-callout--bonus">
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
                </SmoothCollapse>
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
                  {slot.draft.trim().length} 字
                </span>
              </div>
              {!focusMode ? (
                <FollowUpChainBar
                  persona={ctrl.plugin.settings.interviewerPersona}
                  onSelectPersona={(p) => void ctrl.setInterviewerPersona(p)}
                  evalRounds={slot.evalRounds}
                  isPending={isInitialPending || isFollowUpPending}
                />
              ) : null}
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
              {focusMode ? (
                <>
                  <button
                    type="button"
                    className="cd-focus-scaffold-toggle"
                    aria-expanded={focusScaffoldOpen}
                    onClick={() => setFocusScaffoldOpen((v) => !v)}
                  >
                    <span>辅助脚手架</span>
                    <ChevronDown size={13} />
                  </button>
                  <SmoothCollapse id={`cd-focus-scaffold-${q.id}`} open={focusScaffoldOpen}>
                    <div className="cd-stack-sm">
                      <FollowUpChainBar
                        persona={ctrl.plugin.settings.interviewerPersona}
                        onSelectPersona={(p) => void ctrl.setInterviewerPersona(p)}
                        evalRounds={slot.evalRounds}
                        isPending={isInitialPending || isFollowUpPending}
                      />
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
                    </div>
                  </SmoothCollapse>
                </>
              ) : (
                <>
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
                </>
              )}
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

      {/* 5b. Spoken Standard Guide & Project Ammo Cards (Focus-gated until submit/reveal) */}
      {slot && q && !showReviewPanels && (
        <div className="cd-focus-review-gate" data-testid="studio-focus-gate">
          <span>专注作答中 · 提交后解锁解析与弹药</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setManualReveal(true);
              ctrl.markSlotNonBlindRevealed(ctrl.activeSlotIndex);
            }}
            data-testid="studio-focus-reveal-btn"
          >
            <Eye size={13} /> 不会？看提示与解析
          </Button>
        </div>
      )}
      {slot && q && showReviewPanels && (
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

      {/* 6. Smooth Collapsible History Timeline (zero native <details> snap!) */}
      {showReviewPanels && qProg && qProg.history.length > 0 && (
        <div
          ref={historyDetailsRef}
          data-moc-id="anchor-history"
          className="cd-moc-anchor"
        >
          <CollapsibleSectionCard
            id={`cd-studio-history-${q!.id}`}
            title="本题历史作答"
            icon={<History size={15} className="cd-color-accent" />}
            badges={
              <Badge variant="outline" className="cd-mono cd-tabular">
                {qProg.history.length} 次 · 最高 {qProg.bestScore}/10
              </Badge>
            }
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            bodyClassName="cd-timeline"
          >
            {[...qProg.history].reverse().map((h, i) => {
              const rowOpen = expandedTimelineIdx === i;
              const rowId = `cd-timeline-row-${q!.id}-${i}`;
              return (
                <div key={i} className="cd-timeline-item-card">
                  <button
                    type="button"
                    className="cd-timeline-head-btn"
                    aria-expanded={rowOpen}
                    aria-controls={rowId}
                    onClick={() => setExpandedTimelineIdx(rowOpen ? null : i)}
                  >
                    <div className="cd-row-gap-xs cd-wrap">
                      <span
                        className="cd-collapse-chevron"
                        data-open={rowOpen ? "true" : "false"}
                      >
                        <ChevronRight size={13} />
                      </span>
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
                    <span className="cd-muted-xs cd-mono cd-tabular">
                      <Clock size={11} />{" "}
                      {h.timestamp.slice(0, 16).replace("T", " ")}
                    </span>
                  </button>
                  <SmoothCollapse id={rowId} open={rowOpen}>
                    <div className="cd-timeline-body">
                      <AttemptDetailView
                        ctrl={ctrl}
                        questionId={q!.id}
                        questionText={q!.question}
                        attempt={h}
                        showManualFactButton
                      />
                    </div>
                  </SmoothCollapse>
                </div>
              );
            })}
          </CollapsibleSectionCard>
        </div>
      )}
    </div>
  );
};
