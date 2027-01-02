import React, { useEffect, useState } from "react";
import { Notice } from "obsidian";
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Clipboard,
  Flame,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Undo2,
  XCircle
} from "lucide-react";
import {
  INTERVIEWER_PERSONAS,
  MAX_ROUNDS_PER_SLOT,
  normalizePersona
} from "../engine";
import { analyzeSpokenFluency } from "../fluencyAnalyzer";
import { isCtrlOrMetaEnter } from "../shortcuts";
import type { DrillController } from "../state";
import { SmoothCollapse } from "./SmoothCollapse";
import {
  normalizeUiThemePreset,
  type Mastery,
  type QuestionProgress,
  type SlotEvalRound,
  type SoftPointScope,
  type UiThemePreset
} from "../types";
import { FollowUpCompleteCard } from "./FollowUpChainBar";
import { OralScaffoldBar } from "./OralScaffoldBar";
import { Badge, Button, Card, CardContent, Separator } from "./primitives";
import { isForeignL2QuestionId } from "./SpokenGuidePanel";

export function useController(ctrl: DrillController): number {
  const [, setTick] = useState(ctrl.version);
  useEffect(() => ctrl.subscribe(() => setTick((t) => t + 1)), [ctrl]);
  return ctrl.version;
}

export interface ThemeSnapshot {
  isDark: boolean;
  preset: UiThemePreset;
  tokenSignature: string;
}

function readThemeSnapshot(hostEl?: Element | null): ThemeSnapshot {
  if (typeof document === "undefined") {
    return { isDark: false, preset: "porcelain", tokenSignature: "ssr" };
  }
  const host =
    hostEl ??
    (typeof document.querySelector === "function"
      ? document.querySelector(".cd-app")
      : null);
  const isDark =
    document.body.classList.contains("theme-dark") ||
    document.documentElement.classList.contains("dark") ||
    document.documentElement.classList.contains("theme-dark") ||
    Boolean(host?.classList.contains("dark")) ||
    Boolean(host?.classList.contains("theme-dark"));
  const preset = normalizeUiThemePreset(
    host?.getAttribute("data-theme") ??
      document.documentElement.getAttribute("data-theme") ??
      document.body.getAttribute("data-theme")
  );
  const redesignAttr =
    host?.getAttribute("data-redesign") ??
    document.documentElement.getAttribute("data-redesign") ??
    "";
  const paletteAttr =
    host?.getAttribute("data-palette") ??
    document.documentElement.getAttribute("data-palette") ??
    "";
  let tokenSignature = `${preset}:${redesignAttr}:${paletteAttr}:${isDark ? "dark" : "light"}`;
  if (typeof getComputedStyle === "function" && host) {
    const cs = getComputedStyle(host);
    tokenSignature += `|${cs.getPropertyValue("--background").trim()}|${cs
      .getPropertyValue("--primary")
      .trim()}|${cs.getPropertyValue("--card").trim()}|${cs
      .getPropertyValue("--border")
      .trim()}`;
  }
  return { isDark, preset, tokenSignature };
}

export function useThemeSnapshot(
  hostRef?: React.RefObject<HTMLElement | null>
): ThemeSnapshot {
  const [snap, setSnap] = useState<ThemeSnapshot>(() =>
    readThemeSnapshot(hostRef?.current)
  );

  useEffect(() => {
    const sync = () => {
      const next = readThemeSnapshot(hostRef?.current);
      setSnap((prev) =>
        prev.isDark === next.isDark &&
        prev.preset === next.preset &&
        prev.tokenSignature === next.tokenSignature
          ? prev
          : next
      );
    };

    const obs = new MutationObserver(() => {
      sync();
    });
    const opts: MutationObserverInit = {
      attributes: true,
      attributeFilter: ["class", "data-theme", "data-redesign", "data-palette"]
    };
    obs.observe(document.body, opts);
    obs.observe(document.documentElement, opts);
    const hostEl = hostRef?.current ?? document.querySelector(".cd-app");
    if (hostEl && hostEl !== document.body && hostEl !== document.documentElement) {
      obs.observe(hostEl, opts);
    }
    sync();
    return () => obs.disconnect();
  }, [hostRef]);

  return snap;
}

export function useIsDark(): boolean {
  const read = () =>
    document.body.classList.contains("theme-dark") ||
    document.documentElement.classList.contains("dark");
  const [dark, setDark] = useState<boolean>(read);
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(read()));
    const opts: MutationObserverInit = {
      attributes: true,
      attributeFilter: ["class", "data-theme", "data-redesign", "data-palette"]
    };
    obs.observe(document.body, opts);
    obs.observe(document.documentElement, opts);
    return () => obs.disconnect();
  }, []);
  return dark;
}

export function formatClock(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export const MasteryBadge: React.FC<{ mastery: Mastery; label?: string }> = ({
  mastery,
  label
}) => {
  const variant =
    mastery === "green"
      ? "green"
      : mastery === "yellow"
      ? "amber"
      : mastery === "red"
      ? "red"
      : "outline";
  const text =
    label ??
    (mastery === "green"
      ? "掌握"
      : mastery === "yellow"
      ? "卡壳"
      : mastery === "red"
      ? "错题"
      : "未刷");
  return <Badge variant={variant}>{text}</Badge>;
};

export const StopwatchPill: React.FC<{ ctrl: DrillController }> = ({ ctrl }) => {
  const warn = ctrl.stopwatchSec >= 60 && ctrl.stopwatchSec < 180;
  const over = ctrl.stopwatchSec >= 180;
  return (
    <div
      className={`cd-stopwatch ${warn ? "is-warn" : ""} ${
        over ? "is-over" : ""
      }`}
      aria-label={`计时器 ${formatClock(ctrl.stopwatchSec)}`}
    >
      <span className="cd-stopwatch-time cd-tabular">{formatClock(ctrl.stopwatchSec)}</span>
      <button
        type="button"
        className="cd-sw-btn"
        aria-label={ctrl.stopwatchRunning ? "暂停计时" : "开始计时"}
        title={ctrl.stopwatchRunning ? "暂停计时" : "开始计时"}
        onClick={() => ctrl.toggleStopwatch()}
      >
        {ctrl.stopwatchRunning ? <Pause size={12} /> : <Play size={12} />}
      </button>
      <button
        type="button"
        className="cd-sw-btn"
        aria-label="重置计时"
        title="重置计时"
        onClick={() => ctrl.resetStopwatch()}
      >
        <RotateCcw size={12} />
      </button>
    </div>
  );
};

export type IdealBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] };

/**
 * Pure Markdown-lite block parser for ideal spoken answers.
 * Converts walls of text or Markdown bullet lists into crisp structured blocks.
 */
export function parseIdealBlocks(text: string): IdealBlock[] {
  const rawLines = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n");

  const blocks: IdealBlock[] = [];
  let listBuf: string[] = [];
  let paraBuf: string[] = [];

  const flushList = () => {
    if (listBuf.length > 0) {
      blocks.push({ kind: "list", items: [...listBuf] });
      listBuf = [];
    }
  };
  const flushPara = () => {
    if (paraBuf.length > 0) {
      blocks.push({ kind: "paragraph", text: paraBuf.join(" ").trim() });
      paraBuf = [];
    }
  };

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      flushPara();
      continue;
    }
    const bulletMatch = trimmed.match(/^(?:[-*•]|(?:\d+[.、)）]))\s+(.+)$/);
    if (bulletMatch) {
      flushPara();
      listBuf.push(bulletMatch[1].trim());
    } else {
      flushList();
      paraBuf.push(trimmed);
    }
  }
  flushList();
  flushPara();
  return blocks;
}

export function renderInlineRichText(text: string): React.ReactNode[] {
  const lines = String(text ?? "").split("\n");
  const out: React.ReactNode[] = [];
  lines.forEach((line, lineIdx) => {
    if (lineIdx > 0) {
      out.push(<br key={`br-${lineIdx}`} />);
    }
    const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let key = 0;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        out.push(line.slice(lastIndex, match.index));
      }
      const token = match[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        out.push(
          <strong key={`b-${lineIdx}-${key++}`} className="cd-ideal-bold">
            {token.slice(2, -2)}
          </strong>
        );
      } else if (token.startsWith("`") && token.endsWith("`")) {
        out.push(
          <code key={`c-${lineIdx}-${key++}`} className="cd-ideal-code">
            {token.slice(1, -1)}
          </code>
        );
      }
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < line.length) {
      out.push(line.slice(lastIndex));
    }
  });
  return out;
}

function renderInlineFormatted(text: string): React.ReactNode[] {
  return renderInlineRichText(text);
}

export const FormattedIdealText: React.FC<{ text: string }> = ({ text }) => {
  const blocks = parseIdealBlocks(text);
  if (blocks.length === 0) return <span className="cd-muted-xs">暂无内容</span>;

  return (
    <div className="cd-ideal-formatted">
      {blocks.map((block, idx) =>
        block.kind === "list" ? (
          <ul key={idx} className="cd-ideal-ul">
            {block.items.map((item, j) => (
              <li key={j} className="cd-ideal-li">
                {renderInlineFormatted(item)}
              </li>
            ))}
          </ul>
        ) : (
          <p key={idx} className="cd-ideal-p">
            {renderInlineFormatted(block.text)}
          </p>
        )
      )}
    </div>
  );
};

async function copyToClipboard(text: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    new Notice(`已复制${label}`);
  } catch {
    new Notice("复制失败，请手动选中");
  }
}

const FACT_CATEGORIES = [
  "工作经历细节",
  "项目排障案例",
  "架构与质量体系",
  "英文表达亮点"
];

export const EvalFeedbackCard: React.FC<{
  ctrl: DrillController;
  questionId: string;
  questionText?: string;
  evalRound: SlotEvalRound;
  followUpDraft: string;
  isLatestRound: boolean;
  isFollowUpPending: boolean;
  progress?: QuestionProgress;
  compact?: boolean;
  totalRoundsCompleted?: number;
  maxRounds?: number;
  canCompareDiff?: boolean;
  onDraftFollowUp?: (val: string) => void;
  onSubmitFollowUp?: () => void;
  onNextQuestion?: () => void;
  onOpenDiff?: () => void;
  onRetryQuestion?: () => void;
}> = ({
  ctrl,
  questionId,
  questionText,
  evalRound,
  followUpDraft,
  isLatestRound,
  isFollowUpPending,
  progress,
  compact = false,
  totalRoundsCompleted,
  maxRounds = MAX_ROUNDS_PER_SLOT,
  canCompareDiff = false,
  onDraftFollowUp,
  onSubmitFollowUp,
  onNextQuestion,
  onOpenDiff,
  onRetryQuestion
}) => {
  const [idealLang, setIdealLang] = useState<"zh" | "en">(
    evalRound.languageMode === "en-l2" ? "en" : "zh"
  );
  const [editingPoint, setEditingPoint] = useState<string | null>(null);
  const [softNote, setSoftNote] = useState("");
  const [softScope, setSoftScope] = useState<SoftPointScope>("question");
  const [manualFactOpen, setManualFactOpen] = useState(false);
  const [manualFactQuote, setManualFactQuote] = useState(evalRound.userAnswer);
  const [manualFactSummary, setManualFactSummary] = useState("");
  const [manualFactCategory, setManualFactCategory] = useState(FACT_CATEGORIES[0]);
  const [savingManualFact, setSavingManualFact] = useState(false);

  const ev = evalRound.evalResult;
  const fluency = analyzeSpokenFluency(
    evalRound.userAnswer,
    evalRound.durationSec
  );
  const topFillerText = fluency.fillerHits
    .slice(0, 3)
    .map((h) => h.token)
    .join("、");
  const paceBadgeVariant =
    fluency.paceBand === "golden"
      ? "green"
      : fluency.paceBand === "fast" || fluency.paceBand === "slow"
      ? "amber"
      : "outline";
  const verdictVariant =
    ev.verdict === "green" ? "green" : ev.verdict === "yellow" ? "amber" : "red";
  const verdictText =
    ev.verdict === "green"
      ? "稳妥过关"
      : ev.verdict === "yellow"
      ? "核心沾边 · 需打磨"
      : "答偏 / 漏关键点";

  const activeIdeal =
    idealLang === "zh" ? ev.ideal_answer_zh : ev.ideal_answer_en;

  const openSoftEditor = (point: string) => {
    if (editingPoint === point) {
      setEditingPoint(null);
      return;
    }
    setEditingPoint(point);
    setSoftNote("");
    setSoftScope("question");
  };

  const saveSoftPoint = async (point: string, bonusPlusOne: boolean) => {
    await ctrl.markPointAsSoft(point, softNote, softScope, questionId);
    setEditingPoint(null);
    setSoftNote("");
    if (bonusPlusOne && ev.score < 10) {
      await ctrl.recalibrateCurrentScore(
        ev.score + 1,
        questionId,
        evalRound.round
      );
    }
  };

  const findRuleForPoint = (point: string) =>
    ctrl.plugin.rubricOverrides.rules.find(
      (r) =>
        r.point === point &&
        (r.scope === "global" || r.questionId === questionId)
    );

  return (
    <Card className={`cd-eval-card cd-eval-card--${ev.verdict}`}>
      <CardContent className="cd-stack-md">
        {/* Header Score Row + Quick Score Recalibration */}
        <div className="cd-eval-header-wrap">
          <div className="cd-eval-header">
            <div className={`cd-score-circle is-${ev.verdict}`}>
              <span className="cd-score-num">{ev.score}</span>
              <span className="cd-score-den">/10</span>
            </div>
            <div className="cd-eval-title-col">
              <div className="cd-row-gap-sm cd-wrap">
                <Badge variant={verdictVariant}>{verdictText}</Badge>
                {evalRound.nonBlind && <Badge variant="amber">非盲答</Badge>}
                {evalRound.isFollowUp && (
                  <Badge variant="default" className="cd-mono cd-tabular">
                    追问轮 #{evalRound.round}
                  </Badge>
                )}
                {evalRound.persona && (
                  <Badge variant="secondary">
                    {INTERVIEWER_PERSONAS[normalizePersona(evalRound.persona)].shortLabel}
                  </Badge>
                )}
                {evalRound.languageMode === "en-l2" && (
                  <Badge variant="default">L2 英语校准</Badge>
                )}
                {evalRound.engineLabel && (
                  <Badge variant="outline">{evalRound.engineLabel}</Badge>
                )}
              </div>
              <div className="cd-muted-xs cd-tabular">
                {typeof evalRound.durationSec === "number"
                  ? `耗时 ${evalRound.durationSec.toFixed(1)}s`
                  : ""}
                {progress
                  ? `${
                      typeof evalRound.durationSec === "number" ? " · " : ""
                    }下次复习 ${progress.nextReviewDate}（+${progress.intervalDays}天）`
                  : ""}
              </div>
              <div
                className="cd-eval-fluency-strip"
                data-testid="eval-fluency-strip"
              >
                <Badge
                  variant={fluency.totalFillers > 0 ? "amber" : "green"}
                  className="cd-mono cd-tabular"
                >
                  {fluency.totalFillers > 0
                    ? `口头禅 ${fluency.totalFillers} 处（${topFillerText}）`
                    : "口头禅 0 处"}
                </Badge>
                {fluency.paceAvailable ? (
                  <Badge
                    variant={paceBadgeVariant}
                    className="cd-mono cd-tabular"
                    title={fluency.paceTip}
                  >
                    {fluency.primaryPaceLabel} · {fluency.paceFeedback}
                  </Badge>
                ) : (
                  <span className="cd-muted-xs">耗时 &lt; 10s，未计实测语速</span>
                )}
              </div>
            </div>
          </div>

          <div className="cd-recal-row">
            <Button
              variant="outline"
              size="sm"
              title="将本次作答中的真实项目细节手动收入经验待审池"
              onClick={() => {
                setManualFactQuote(evalRound.userAnswer);
                setManualFactOpen((v) => !v);
              }}
            >
              <Lightbulb size={12} /> 收入经验池
            </Button>
            {ev.score < 10 && (
              <Button
                variant="outline"
                size="sm"
                title="如果被教科书点误扣分，快速上调 +1 分"
                onClick={() =>
                  ctrl.recalibrateCurrentScore(
                    ev.score + 1,
                    questionId,
                    evalRound.round
                  )
                }
              >
                <Plus size={12} /> 1 分
              </Button>
            )}
            {ev.score < 8 && (
              <Button
                variant="secondary"
                size="sm"
                title="主观已过关，直接标为掌握 (8分) 并同步 SM-2"
                onClick={() =>
                  ctrl.recalibrateCurrentScore(8, questionId, evalRound.round)
                }
              >
                <BookmarkCheck size={12} /> 标为掌握(8分)
              </Button>
            )}
          </div>
        </div>

        {/* Inline Manual Fact Capture */}
        <SmoothCollapse
          id={`cd-manual-fact-${questionId}-${evalRound.round}`}
          open={manualFactOpen}
          unmountWhenClosed
        >
          <div className="cd-manual-fact-form">
            <div className="cd-callout-title">
              <Lightbulb size={14} /> 手动收入经验待审池（写入 OB 库，支持 Syncthing 同步）
            </div>
            <div className="cd-row-gap-sm cd-wrap">
              {FACT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`cd-filter-pill ${
                    manualFactCategory === cat ? "is-active" : ""
                  }`}
                  onClick={() => setManualFactCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
            <input
              className="cd-soft-input"
              placeholder="一句话事实提炼（必填）：如“压测中通过分桶定位端到端延迟尖刺”"
              value={manualFactSummary}
              onChange={(e) => setManualFactSummary(e.target.value)}
            />
            <textarea
              className="cd-textarea cd-textarea--sm"
              placeholder="原话内容（保留细节）"
              value={manualFactQuote}
              onChange={(e) => setManualFactQuote(e.target.value)}
            />
            <div className="cd-row-gap-sm">
              <Button
                size="sm"
                disabled={savingManualFact}
                onClick={async () => {
                  setSavingManualFact(true);
                  try {
                    const created = await ctrl.addManualFact({
                      questionId,
                      questionText: questionText ?? evalRound.promptQuestion,
                      quote: manualFactQuote,
                      summary: manualFactSummary,
                      category: manualFactCategory
                    });
                    if (created) {
                      setManualFactOpen(false);
                      setManualFactSummary("");
                    }
                  } finally {
                    setSavingManualFact(false);
                  }
                }}
              >
                保存到待审池
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setManualFactOpen(false)}
              >
                取消
              </Button>
            </div>
          </div>
        </SmoothCollapse>

        {/* If follow-up round, show what prompt was answered */}
        {evalRound.isFollowUp && (
          <div className="cd-anchor-callout">
            <div className="cd-callout-title">追问原题</div>
            <div>{evalRound.promptQuestion}</div>
            <div className="cd-muted-xs cd-mt-xs">你的接招：{evalRound.userAnswer}</div>
          </div>
        )}

        {/* Summary */}
        <div className="cd-eval-summary">{ev.summary}</div>

        {/* Hit vs Missing (clickable missing items!) */}
        {(ev.hit_points.length > 0 || ev.missing_points.length > 0) && (
          <div className={compact ? "cd-stack-sm" : "cd-two-col"}>
            {ev.hit_points.length > 0 && (
              <div className="cd-callout cd-callout--green">
                <div className="cd-callout-title">
                  <CheckCircle2 size={14} /> 命中得分点
                </div>
                <ul className="cd-bullet-list">
                  {ev.hit_points.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
            {ev.missing_points.length > 0 && (
              <div className="cd-callout cd-callout--amber">
                <div className="cd-row-between cd-wrap">
                  <div className="cd-callout-title">
                    <XCircle size={14} /> 遗漏关键点
                  </div>
                  <span className="cd-muted-xs">点击可设为「仅了解·不扣分」</span>
                </div>
                <div className="cd-miss-list">
                  {ev.missing_points.map((p, i) => {
                    const isOpen = editingPoint === p;
                    return (
                      <div key={i} className="cd-miss-wrap">
                        <button
                          type="button"
                          className={`cd-miss-item ${isOpen ? "is-open" : ""}`}
                          onClick={() => openSoftEditor(p)}
                        >
                          <span className="cd-miss-text">• {p}</span>
                          <span className="cd-miss-action">仅了解</span>
                        </button>
                        <SmoothCollapse
                          id={`cd-soft-editor-${questionId}-${evalRound.round}-${i}`}
                          open={isOpen}
                          unmountWhenClosed
                        >
                          <div className="cd-soft-editor">
                            <input
                              className="cd-soft-input"
                              placeholder="备注：如“一线很少用，只需了解概念，面试不主动讲”"
                              value={softNote}
                              onChange={(e) => setSoftNote(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  saveSoftPoint(p, false);
                                } else if (e.key === "Escape") {
                                  setEditingPoint(null);
                                }
                              }}
                            />
                            <div className="cd-row-between cd-wrap">
                              <div className="cd-scope-group">
                                <button
                                  type="button"
                                  className={`cd-scope-pill ${
                                    softScope === "question" ? "is-active" : ""
                                  }`}
                                  onClick={() => setSoftScope("question")}
                                >
                                  仅本题
                                </button>
                                <button
                                  type="button"
                                  className={`cd-scope-pill ${
                                    softScope === "global" ? "is-active" : ""
                                  }`}
                                  onClick={() => setSoftScope("global")}
                                >
                                  全局同类题
                                </button>
                              </div>
                              <div className="cd-row-gap-xs">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingPoint(null)}
                                >
                                  取消
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => saveSoftPoint(p, false)}
                                >
                                  保存忽略
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => saveSoftPoint(p, true)}
                                >
                                  保存并 +1 分
                                </Button>
                              </div>
                            </div>
                          </div>
                        </SmoothCollapse>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dedicated Bonus / Soft Reminders Zone */}
        {ev.bonus_reminders && ev.bonus_reminders.length > 0 && (
          <div className="cd-callout cd-callout--bonus">
            <div className="cd-row-between cd-wrap">
              <div className="cd-callout-title">
                <Lightbulb size={14} /> 提分提醒区（不扣分 · 仅了解）
              </div>
              <span className="cd-muted-xs">下次未提到也不扣分，防追问扫一眼</span>
            </div>
            <div className="cd-bonus-list">
              {ev.bonus_reminders.map((b, i) => {
                const rule = findRuleForPoint(b.point);
                return (
                  <div key={i} className="cd-bonus-item">
                    <div className="cd-row-between">
                      <span className="cd-bonus-point">{b.point}</span>
                      {rule && (
                        <button
                          type="button"
                          className="cd-undo-link"
                          onClick={() => ctrl.removeSoftRule(rule.id)}
                          title="取消忽略，恢复为正常评分点"
                        >
                          <Undo2 size={11} /> 取消忽略
                        </button>
                      )}
                    </div>
                    {b.user_note && (
                      <div className="cd-bonus-note">你的备注：{b.user_note}</div>
                    )}
                    {b.tip && <div className="cd-muted-xs">{b.tip}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Red Flags */}
        {ev.red_flags.length > 0 && (
          <div className="cd-callout cd-callout--red">
            <div className="cd-callout-title">
              <AlertTriangle size={14} /> 表达雷区
            </div>
            <ul className="cd-bullet-list">
              {ev.red_flags.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Diff Corrections */}
        {ev.corrections.length > 0 && (
          <div className="cd-stack-xs">
            <div className="cd-section-label">逐句纠错替换</div>
            {ev.corrections.map((c, i) => (
              <div key={i} className="cd-diff-box">
                {c.original && <div className="cd-diff-del">− {c.original}</div>}
                <div className="cd-diff-add">+ {c.improved}</div>
                {c.reason && <div className="cd-muted-xs">{c.reason}</div>}
              </div>
            ))}
          </div>
        )}

        {/* Ideal Answer Switcher */}
        {(ev.ideal_answer_zh || ev.ideal_answer_en) && (
          <div className="cd-ideal-box">
            <div className="cd-ideal-head">
              <div className="cd-mini-tabs">
                <button
                  type="button"
                  className={`cd-mini-tab ${idealLang === "zh" ? "is-active" : ""}`}
                  onClick={() => setIdealLang("zh")}
                >
                  <Sparkles size={12} /> 中文 P7 口语标杆
                </button>
                <button
                  type="button"
                  className={`cd-mini-tab ${idealLang === "en" ? "is-active" : ""}`}
                  onClick={() => setIdealLang("en")}
                >
                  英文 L2 口语
                </button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  copyToClipboard(
                    activeIdeal,
                    idealLang === "zh" ? "中文标杆答法" : "英文版"
                  )
                }
              >
                <Clipboard size={13} /> 复制
              </Button>
            </div>
            <div key={idealLang} className="cd-ideal-body cd-fade-swap">
              <FormattedIdealText text={activeIdeal} />
            </div>
          </div>
        )}

        {/* Newly Extracted Experience Facts */}
        {ev.extracted_facts.length > 0 && (
          <div className="cd-fact-panel">
            <div className="cd-callout-title">
              <Lightbulb size={14} /> 捕获到 {ev.extracted_facts.length} 条新工作经验（点确认才入库）
            </div>
            {ev.extracted_facts.map((ef, idx) => {
              const matching = ctrl.plugin.factInbox.items.find(
                (i) => i.quote === ef.quote
              );
              return (
                <div key={idx} className="cd-fact-row">
                  <div className="cd-fact-summary">{ef.summary}</div>
                  <div className="cd-fact-quote">“{ef.quote}”</div>
                  {matching && matching.status === "pending" ? (
                    <div className="cd-row-gap-sm">
                      <Button
                        size="sm"
                        onClick={() => ctrl.approveFact(matching)}
                      >
                        确认追加采集池
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => ctrl.dismissFact(matching)}
                      >
                        忽略
                      </Button>
                    </div>
                  ) : (
                    <Badge variant="outline">
                      {matching?.status === "approved" ? "已入池" : "已忽略"}
                    </Badge>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Follow-up Round (Only shown on latest round) */}
        {isLatestRound &&
          ((totalRoundsCompleted ?? evalRound.round) >= maxRounds &&
          !isFollowUpPending ? (
            <>
              <Separator />
              <FollowUpCompleteCard
                maxRounds={maxRounds}
                canCompareDiff={canCompareDiff}
                onOpenDiff={() => onOpenDiff?.()}
                onNextQuestion={() =>
                  onNextQuestion ? onNextQuestion() : ctrl.drawNext()
                }
                onRetryQuestion={onRetryQuestion}
              />
            </>
          ) : (
            ev.follow_up_question && (
              <>
                <Separator />
                <div className="cd-stack-sm">
                  <div className="cd-row-between cd-wrap">
                    <div className="cd-callout-title">
                      <Flame size={14} /> 面试官连环追问
                    </div>
                    <Badge variant="outline" className="cd-mono cd-tabular">
                      Round {Math.min(maxRounds, (totalRoundsCompleted ?? evalRound.round) + 1)} / {maxRounds}
                    </Badge>
                  </div>
                  <div className="cd-followup-q">{ev.follow_up_question}</div>
                  {isFollowUpPending ? (
                    <div className="cd-queue-banner">
                      <Loader2 size={14} className="cd-spin cd-color-accent" />
                      <span>追问回答已进入后台批改队列，你可以先切换其他题目查看或继续作答。</span>
                    </div>
                  ) : (
                    <>
                      <OralScaffoldBar
                        questionId={questionId}
                        questionText={ev.follow_up_question}
                        draft={followUpDraft}
                        onChangeDraft={(val) =>
                          onDraftFollowUp
                            ? onDraftFollowUp(val)
                            : ctrl.setSlotFollowUpDraft(questionId, val)
                        }
                        defaultTargetSec={ctrl.plugin.settings.defaultTargetDurationSec}
                        onPersistTargetSec={(sec) =>
                          void ctrl.setDefaultTargetDuration(sec)
                        }
                        round={(totalRoundsCompleted ?? evalRound.round) + 1}
                        initialLanguage={
                          evalRound.languageMode === "en-l2"
                            ? "en"
                            : isForeignL2QuestionId(questionId)
                            ? "en"
                            : "zh"
                        }
                        compact
                      />
                      <textarea
                        className="cd-textarea cd-textarea--sm"
                        placeholder="在这里接招追问（Ctrl+Enter 异步提交，不卡住切换）…"
                        value={followUpDraft}
                        onChange={(e) =>
                          onDraftFollowUp
                            ? onDraftFollowUp(e.target.value)
                            : ctrl.setSlotFollowUpDraft(questionId, e.target.value)
                        }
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
                            if (onSubmitFollowUp) onSubmitFollowUp();
                            else ctrl.submitSlot(questionId, true, false);
                          }
                        }}
                      />
                      <div className="cd-row-gap-sm cd-wrap">
                        <Button
                          size="sm"
                          disabled={isFollowUpPending}
                          onClick={() =>
                            onSubmitFollowUp
                              ? onSubmitFollowUp()
                              : ctrl.submitSlot(questionId, true, false)
                          }
                        >
                          提交追问（后台批改）
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            onNextQuestion ? onNextQuestion() : ctrl.drawNext()
                          }
                        >
                          切到下一题 <ArrowRight size={13} />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </>
            )
          ))}
      </CardContent>
    </Card>
  );
};
