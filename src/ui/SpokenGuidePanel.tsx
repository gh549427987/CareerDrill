import React, { useEffect, useRef, useState } from "react";
import { Notice } from "obsidian";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clipboard,
  Clock,
  Globe,
  HelpCircle,
  LifeBuoy,
  ShieldAlert,
  Sparkles,
  Target
} from "lucide-react";
import type {
  DiagnosticRescueEntry,
  L2BufferLine,
  SpokenGuideEntry
} from "../types";
import { Badge, Button, Card, CardContent } from "./primitives";
import { renderInlineRichText } from "./shared";
import { SmoothCollapse } from "./SmoothCollapse";

async function copyTextSafely(text: string, label: string): Promise<void> {
  const cleanLabel = label.trim();
  try {
    await navigator.clipboard.writeText(text);
    new Notice(`已复制 ${cleanLabel}`);
  } catch {
    new Notice(`复制 ${cleanLabel} 失败，请手动选中文本复制`);
  }
}

export function isForeignL2QuestionId(questionId: string): boolean {
  const m = String(questionId ?? "").match(/^Q-(\d{3})$/);
  if (!m) return false;
  const num = Number(m[1]);
  return num >= 86 && num <= 100;
}

export const RedRescueBanner: React.FC<{
  diagnostic: DiagnosticRescueEntry;
  hasRubricOverride?: boolean;
}> = ({ diagnostic, hasRubricOverride = false }) => {
  if (
    diagnostic.status !== "red" &&
    !(diagnostic.severity === "critical" && diagnostic.status !== "green")
  ) {
    return null;
  }

  const isCritical = diagnostic.severity === "critical";

  return (
    <div
      className={`cd-rescue-banner ${isCritical ? "is-critical" : "is-red"}`}
      role="status"
      aria-label="红题急救提示"
    >
      <div className="cd-rescue-banner-head">
        <div className="cd-row-gap-xs cd-wrap">
          <Badge variant="red">
            {isCritical ? "概念硬伤高危" : "红题急救"}
          </Badge>
          {diagnostic.attemptsCount !== null && (
            <span className="cd-rescue-stat cd-mono cd-tabular">
              历史 {diagnostic.attemptsCount} 次
            </span>
          )}
          {diagnostic.statsSummary && (
            <span className="cd-rescue-stat cd-mono cd-tabular">
              {diagnostic.statsSummary}
            </span>
          )}
          {diagnostic.mainDuration && (
            <span className="cd-rescue-stat cd-mono cd-tabular">
              <Clock size={11} /> 主问 {diagnostic.mainDuration}
            </span>
          )}
        </div>
      </div>
      {diagnostic.lossReason && (
        <div className="cd-rescue-reason">
          <AlertTriangle size={13} className="cd-shrink-0" />
          <span>{renderInlineRichText(diagnostic.lossReason)}</span>
        </div>
      )}
      {hasRubricOverride && (
        <div className="cd-rescue-override-warn">
          <ShieldAlert size={13} className="cd-shrink-0" />
          <span>已启用豁免规则：真面试仍可能扣分，建议仍覆盖该要点。</span>
        </div>
      )}
    </div>
  );
};

export const BlindHintCollapse: React.FC<{
  questionId: string;
  guide: SpokenGuideEntry | null;
  l2BufferLines: L2BufferLine[];
  toggleSignal?: number;
}> = ({ questionId, guide, l2BufferLines, toggleSignal = 0 }) => {
  const [hintOpen, setHintOpen] = useState(false);
  const [bufferOpen, setBufferOpen] = useState(false);
  const prevToggleSignalRef = useRef(toggleSignal);

  // Always reset to collapsed when switching questions (anti-spoiler!)
  useEffect(() => {
    setHintOpen(false);
    setBufferOpen(false);
  }, [questionId]);

  useEffect(() => {
    if (toggleSignal !== prevToggleSignalRef.current) {
      prevToggleSignalRef.current = toggleSignal;
      if (toggleSignal > 0) {
        setHintOpen((v) => !v);
      }
    }
  }, [toggleSignal]);

  const hasNonSpoilerHint = Boolean(
    guide && (guide.oneLiner || guide.pitfallGuard || guide.suggestedDuration)
  );
  const showL2Buffers =
    isForeignL2QuestionId(questionId) && l2BufferLines.length > 0;

  if (!hasNonSpoilerHint && !showL2Buffers) return null;

  const hintPanelId = `cd-blind-hint-${questionId}`;
  const bufferPanelId = `cd-l2-buffer-${questionId}`;

  return (
    <div className="cd-stack-xs">
      <div className="cd-row-gap-sm cd-wrap">
        {hasNonSpoilerHint && (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={hintOpen}
            aria-controls={hintPanelId}
            onClick={() => setHintOpen((v) => !v)}
          >
            <span
              className="cd-collapse-chevron"
              data-open={hintOpen ? "true" : "false"}
            >
              <ChevronRight size={13} />
            </span>
            破题口诀与防踩雷
            {guide?.suggestedDuration && (
              <span className="cd-muted-xs cd-mono cd-tabular">
                （{guide.suggestedDuration}）
              </span>
            )}
          </Button>
        )}

        {showL2Buffers && (
          <Button
            variant="outline"
            size="sm"
            aria-expanded={bufferOpen}
            aria-controls={bufferPanelId}
            onClick={() => setBufferOpen((v) => !v)}
          >
            <span
              className="cd-collapse-chevron"
              data-open={bufferOpen ? "true" : "false"}
            >
              <ChevronRight size={13} />
            </span>
            <Globe size={13} />
            外企 L2 开口救命缓冲句
            <span className="cd-mono cd-tabular">({l2BufferLines.length})</span>
          </Button>
        )}
      </div>

      {hasNonSpoilerHint && guide && (
        <SmoothCollapse id={hintPanelId} open={hintOpen}>
          <div className="cd-blind-hint-box">
            <div className="cd-blind-hint-tag">
              轻量口诀提示（含核心骨架，看过建议重刷纯盲答）
            </div>
            {guide.oneLiner && (
              <div className="cd-blind-hint-row">
                <span className="cd-blind-hint-lbl">一句话口诀</span>
                <span className="cd-blind-hint-val">
                  {renderInlineRichText(guide.oneLiner)}
                </span>
              </div>
            )}
            {guide.pitfallGuard && (
              <div className="cd-blind-hint-row">
                <span className="cd-blind-hint-lbl">高频痛点防线</span>
                <span className="cd-blind-hint-val">
                  {renderInlineRichText(guide.pitfallGuard)}
                </span>
              </div>
            )}
            {guide.suggestedDuration && (
              <div className="cd-blind-hint-row">
                <span className="cd-blind-hint-lbl">建议口述时长</span>
                <span className="cd-blind-hint-val cd-mono cd-tabular">
                  {guide.suggestedDuration}
                </span>
              </div>
            )}
          </div>
        </SmoothCollapse>
      )}

      {showL2Buffers && (
        <SmoothCollapse id={bufferPanelId} open={bufferOpen}>
          <div className="cd-l2-buffer-box">
            <div className="cd-callout-title">
              <Globe size={13} /> 外企 L2 开口救命缓冲句（5 行速查）
            </div>
            <ol className="cd-l2-buffer-list">
              {l2BufferLines.map((line) => (
                <li key={line.index} className="cd-l2-buffer-item">
                  <div className="cd-row-between cd-gap-xs">
                    <code className="cd-ideal-code cd-l2-buffer-en">
                      {line.en}
                    </code>
                    <Button
                      variant="ghost"
                      size="sm"
                      title="复制此句"
                      aria-label={`复制第 ${line.index} 条救命缓冲句`}
                      onClick={() => copyTextSafely(line.en, "L2 缓冲句")}
                    >
                      <Clipboard size={12} />
                    </Button>
                  </div>
                  {line.zh && <div className="cd-muted-xs">{line.zh}</div>}
                </li>
              ))}
            </ol>
          </div>
        </SmoothCollapse>
      )}
    </div>
  );
};

export const PostAnswerGuidePanel: React.FC<{
  questionId: string;
  guide: SpokenGuideEntry | null;
  diagnostic: DiagnosticRescueEntry | null;
  isPostSubmit: boolean;
  nonBlindRevealed: boolean;
  onConfirmNonBlindReveal: () => void;
}> = ({
  questionId,
  guide,
  diagnostic,
  isPostSubmit,
  nonBlindRevealed,
  onConfirmNonBlindReveal
}) => {
  const [manualConfirmOpen, setManualConfirmOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => {
    setManualConfirmOpen(false);
    setPanelOpen(true);
  }, [questionId]);

  const unlocked = isPostSubmit || nonBlindRevealed;
  const confirmStripId = `cd-guide-confirm-${questionId}`;
  const hasDetailedContent = Boolean(
    guide &&
      (guide.coreConclusion ||
        guide.actionHooks.length > 0 ||
        guide.followUpDefenses.length > 0 ||
        guide.pitfallBoundary.length > 0 ||
        guide.l2English)
  );
  const hasRewrite = Boolean(diagnostic?.p7Rewrite);

  // Pre-submit locked gate: allow inline manual emergency reveal (NO confirm() dialog!)
  if (!unlocked) {
    return (
      <Card className="cd-guide-locked-card">
        <CardContent className="cd-guide-locked-body">
          <div className="cd-row-between cd-wrap cd-gap-sm">
            <div className="cd-row-gap-xs">
              <BookOpen size={15} className="cd-color-accent" />
              <span className="cd-guide-locked-title">
                30–60s 口语标准详答（提交作答后自动解锁）
              </span>
              {guide?.sourceFile && guide.sourceFile !== "summary-only" && (
                <Badge variant="outline">已关联详答</Badge>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              aria-expanded={manualConfirmOpen}
              aria-controls={confirmStripId}
              onClick={() => setManualConfirmOpen((v) => !v)}
            >
              <LifeBuoy size={13} /> 急救展开完整详答
            </Button>
          </div>

          <SmoothCollapse id={confirmStripId} open={manualConfirmOpen}>
            <div className="cd-guide-confirm-strip">
              <span className="cd-muted-xs">
                卡壳时可临时看稿，但<strong>本轮将标记为「非盲答」</strong>。确定现在展开完整详答吗？
              </span>
              <div className="cd-row-gap-xs">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setManualConfirmOpen(false)}
                >
                  再想一想
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onConfirmNonBlindReveal();
                    setManualConfirmOpen(false);
                    setPanelOpen(true);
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

  // Unlocked but missing guide file -> graceful empty state (never fabricate answers!)
  if (!hasDetailedContent && !hasRewrite) {
    return (
      <Card className="cd-guide-card">
        <CardContent className="cd-empty-state">
          未找到该题号（<span className="cd-mono">{questionId}</span>）对应的口语详答，可在设置中检查只读详答目录。
        </CardContent>
      </Card>
    );
  }

  const contentId = `cd-spoken-guide-${questionId}`;

  return (
    <Card className="cd-guide-card">
      <div className="cd-guide-head">
        <button
          type="button"
          className="cd-guide-toggle-btn"
          aria-expanded={panelOpen}
          aria-controls={contentId}
          onClick={() => setPanelOpen((v) => !v)}
        >
          <span
            className="cd-collapse-chevron"
            data-open={panelOpen ? "true" : "false"}
          >
            <ChevronRight size={15} />
          </span>
          <BookOpen size={15} className="cd-color-accent" />
          <span className="cd-guide-title">30–60s 口语标准详答</span>
          {nonBlindRevealed && (
            <Badge variant="amber">非盲答</Badge>
          )}
          {guide?.suggestedDuration && (
            <Badge variant="outline" className="cd-mono cd-tabular">
              {guide.suggestedDuration}
            </Badge>
          )}
        </button>
        {guide?.sourceFile && guide.sourceFile !== "summary-only" && (
          <span className="cd-muted-xs cd-guide-source">{guide.sourceFile}</span>
        )}
      </div>

      <SmoothCollapse id={contentId} open={panelOpen}>
        <CardContent className="cd-stack-md cd-guide-content">
          {/* P7 Rescue Comparison (diagnostic original issue vs P7 rewrite) */}
          {diagnostic && (diagnostic.originalQuoteIssue || diagnostic.p7Rewrite) && (
            <div className="cd-guide-diff-card">
              <div className="cd-callout-title">
                <LifeBuoy size={14} /> 我的原话雷区 vs P7 急救改写话术
              </div>
              <div className="cd-two-col">
                {diagnostic.originalQuoteIssue && (
                  <div className="cd-callout cd-callout--red">
                    <div className="cd-section-label">代表性原话与问题</div>
                    <div className="cd-guide-text">
                      {renderInlineRichText(diagnostic.originalQuoteIssue)}
                    </div>
                  </div>
                )}
                {diagnostic.p7Rewrite && (
                  <div className="cd-callout cd-callout--green">
                    <div className="cd-row-between cd-gap-xs">
                      <span className="cd-section-label">P7 急救改写话术</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label="复制 P7 急救改写话术"
                        onClick={() =>
                          copyTextSafely(diagnostic.p7Rewrite, "P7 急救改写话术")
                        }
                      >
                        <Clipboard size={12} /> 复制
                      </Button>
                    </div>
                    <div className="cd-guide-text">
                      {renderInlineRichText(diagnostic.p7Rewrite)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4-section spoken guide */}
          {guide && guide.coreConclusion && (
            <div className="cd-guide-section">
              <div className="cd-callout-title">
                <Target size={14} className="cd-color-accent" /> 核心结论
              </div>
              <div className="cd-guide-core">
                {renderInlineRichText(guide.coreConclusion)}
              </div>
            </div>
          )}

          {guide && guide.actionHooks.length > 0 && (
            <div className="cd-guide-section">
              <div className="cd-callout-title">
                <CheckCircle2 size={14} className="cd-color-green" /> 实战抓手
              </div>
              <ul className="cd-ideal-ul">
                {guide.actionHooks.map((hook, i) => (
                  <li key={i} className="cd-ideal-li">
                    {renderInlineRichText(hook)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {guide && guide.followUpDefenses.length > 0 && (
            <div className="cd-guide-section">
              <div className="cd-callout-title">
                <HelpCircle size={14} /> 高频追问与接招
              </div>
              <div className="cd-stack-xs">
                {guide.followUpDefenses.map((item, i) => (
                  <div key={i} className="cd-guide-followup-item">
                    <div className="cd-guide-followup-q">
                      {renderInlineRichText(item.question)}
                    </div>
                    {item.answer && (
                      <div className="cd-guide-followup-a">
                        {renderInlineRichText(item.answer)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {guide && guide.pitfallBoundary.length > 0 && (
            <div className="cd-callout cd-callout--amber">
              <div className="cd-callout-title">
                <AlertTriangle size={14} /> 避坑 / 诚实边界
              </div>
              <ul className="cd-ideal-ul">
                {guide.pitfallBoundary.map((p, i) => (
                  <li key={i} className="cd-ideal-li">
                    {renderInlineRichText(p)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* L2 English blockquote + vocab chips */}
          {guide && guide.l2English && (
            <div className="cd-guide-l2-box">
              <div className="cd-row-between cd-wrap cd-gap-xs">
                <div className="cd-callout-title">
                  <Sparkles size={14} className="cd-color-accent" /> L2 英文口语版
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="复制 L2 英文口语版"
                  onClick={() => copyTextSafely(guide.l2English, "L2 英文口语版")}
                >
                  <Clipboard size={12} /> 复制
                </Button>
              </div>
              <blockquote className="cd-guide-l2-quote">
                {guide.l2English}
              </blockquote>
              {guide.l2Keywords.length > 0 && (
                <div className="cd-l2-vocab-wrap">
                  <span className="cd-muted-xs">高频词汇：</span>
                  {guide.l2Keywords.map((kw, i) => (
                    <span key={i} className="cd-vocab-chip">
                      {kw}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </SmoothCollapse>
    </Card>
  );
};
