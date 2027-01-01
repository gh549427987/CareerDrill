import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Columns2,
  GitCompare,
  Rows3,
  RotateCcw,
  TrendingUp,
  X
} from "lucide-react";
import {
  compareAttempts,
  formatScoreDelta,
  selectBestDiffPair,
  selectDefaultDiffPair
} from "../answerDiff";
import type { DrillAttempt } from "../types";
import { Badge, Button, Card, CardContent, CustomSelect } from "./primitives";
import { useDialogFocusTrap } from "./useDialogFocusTrap";

function formatAttemptScoreValue(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "—";
  const num = Number(raw);
  return Number.isFinite(num) ? String(num) : "—";
}

function formatAttemptOption(attempt: DrillAttempt, idx: number): string {
  const ts = String(attempt.timestamp ?? "");
  const shortDate = ts.length >= 16 ? ts.slice(5, 16).replace("T", " ") : `#${idx + 1}`;
  const v =
    attempt.verdict === "green"
      ? "绿"
      : attempt.verdict === "yellow"
      ? "黄"
      : "红";
  const roundTag = attempt.isFollowUp ? " · 追问" : "";
  return `#${idx + 1} · ${formatAttemptScoreValue(attempt.score)}/10 (${v})${roundTag} · ${shortDate}`;
}

export interface AnswerDiffPanelProps {
  open: boolean;
  questionId: string;
  questionText: string;
  attempts: DrillAttempt[];
  onClose: () => void;
}

export const AnswerDiffPanel: React.FC<AnswerDiffPanelProps> = ({
  open,
  questionId,
  questionText,
  attempts,
  onClose
}) => {
  const defaultPair = useMemo(
    () => selectDefaultDiffPair(attempts),
    [attempts]
  );
  const bestPair = useMemo(
    () => selectBestDiffPair(attempts),
    [attempts]
  );

  const [beforeIdx, setBeforeIdx] = useState<number>(
    defaultPair?.beforeIndex ?? 0
  );
  const [afterIdx, setAfterIdx] = useState<number>(
    defaultPair?.afterIndex ?? Math.max(0, attempts.length - 1)
  );
  const [viewMode, setViewMode] = useState<"merged" | "split">("merged");

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  // Reset indices whenever panel opens or question changes
  useEffect(() => {
    if (!open) return;
    if (defaultPair) {
      setBeforeIdx(defaultPair.beforeIndex);
      setAfterIdx(defaultPair.afterIndex);
    }
  }, [open, questionId, defaultPair]);

  useDialogFocusTrap({
    open,
    containerRef: dialogRef,
    initialFocusRef: closeBtnRef,
    onClose
  });

  const diff = useMemo(() => {
    if (attempts.length < 2) return null;
    const safeBefore =
      beforeIdx >= 0 && beforeIdx < attempts.length ? beforeIdx : 0;
    const safeAfter =
      afterIdx >= 0 && afterIdx < attempts.length
        ? afterIdx
        : attempts.length - 1;
    return compareAttempts(
      attempts[safeBefore],
      attempts[safeAfter],
      safeBefore,
      safeAfter
    );
  }, [attempts, beforeIdx, afterIdx]);

  if (!open) return null;

  const selectOptions = attempts.map((att, idx) => ({
    value: String(idx),
    label: formatAttemptOption(att, idx)
  }));

  const bestMatchesDefault = Boolean(
    bestPair &&
      defaultPair &&
      bestPair.beforeIndex === defaultPair.beforeIndex &&
      bestPair.afterIndex === defaultPair.afterIndex
  );

  const deltaClass =
    diff && diff.scoreDelta > 0
      ? "cd-color-green"
      : diff && diff.scoreDelta < 0
      ? "cd-color-red"
      : "cd-muted-xs";

  const transitionVariant =
    diff?.verdictTransition.to === "green"
      ? "green"
      : diff?.verdictTransition.to === "yellow"
      ? "amber"
      : "red";

  return (
    <div
      className="cd-diff-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="cd-diff-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`${questionId} 红转绿作答演进对比`}
        data-testid="answer-diff-panel"
      >
        <div className="cd-diff-dialog-head">
          <div className="cd-stack-xs cd-flex-1">
            <div className="cd-row-gap-xs cd-wrap">
              <GitCompare size={16} className="cd-color-accent cd-shrink-0" />
              <h3 className="cd-diff-title">
                红转绿作答演进对比 · <span className="cd-mono">{questionId}</span>
              </h3>
            </div>
            <div className="cd-muted-xs cd-diff-qstem">{questionText}</div>
          </div>
          <Button
            ref={closeBtnRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="关闭对比面板"
            title="关闭（Esc）"
            onClick={onClose}
          >
            <X size={16} />
          </Button>
        </div>

        <div className="cd-diff-dialog-body">
          {attempts.length < 2 || !diff ? (
            <Card>
              <CardContent className="cd-empty-state">
                再完成 <span className="cd-mono cd-tabular">1</span> 次作答即可解锁红转绿对比。
              </CardContent>
            </Card>
          ) : (
            <div className="cd-stack-md">
              {/* Pair Selectors */}
              <div className="cd-diff-selectors">
                <div className="cd-diff-sel-col">
                  <span className="cd-scaffold-label">基线作答</span>
                  <CustomSelect
                    value={String(diff.beforeIndex)}
                    options={selectOptions}
                    onChange={(v) => setBeforeIdx(Number(v))}
                  />
                </div>
                <ArrowRight size={15} className="cd-muted-xs cd-diff-sel-arrow" />
                <div className="cd-diff-sel-col">
                  <span className="cd-scaffold-label">对比作答</span>
                  <CustomSelect
                    value={String(diff.afterIndex)}
                    options={selectOptions}
                    onChange={(v) => setAfterIdx(Number(v))}
                  />
                </div>
                <div className="cd-diff-sel-actions">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (defaultPair) {
                        setBeforeIdx(defaultPair.beforeIndex);
                        setAfterIdx(defaultPair.afterIndex);
                      }
                    }}
                  >
                    <RotateCcw size={13} /> 重置为红题基线 vs 最新
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!bestPair}
                    aria-pressed={Boolean(
                      bestPair &&
                        diff.beforeIndex === bestPair.beforeIndex &&
                        diff.afterIndex === bestPair.afterIndex
                    )}
                    title="对比红题基线与历史最高分作答"
                    onClick={() => {
                      if (bestPair) {
                        setBeforeIdx(bestPair.beforeIndex);
                        setAfterIdx(bestPair.afterIndex);
                      }
                    }}
                  >
                    <TrendingUp size={13} /> 红题基线 vs 历史最高
                    {bestMatchesDefault ? "（与最新相同）" : ""}
                  </Button>
                </div>
              </div>

              {/* KPI Summary Strip */}
              <div className="cd-diff-kpi-grid">
                <div className="cd-diff-kpi">
                  <span className="cd-muted-xs">分数变化</span>
                  <div className="cd-diff-kpi-val cd-mono cd-tabular">
                    {formatAttemptScoreValue(diff.before.score)} →{" "}
                    {formatAttemptScoreValue(diff.after.score)}
                    <span className={`cd-diff-delta ${deltaClass}`}>
                      （{formatScoreDelta(diff.scoreDelta)}）
                    </span>
                  </div>
                </div>
                <div className="cd-diff-kpi">
                  <span className="cd-muted-xs">评级跃迁</span>
                  <div>
                    <Badge variant={transitionVariant}>
                      {diff.verdictTransition.label}
                    </Badge>
                  </div>
                </div>
                <div className="cd-diff-kpi">
                  <span className="cd-muted-xs">命中与补齐</span>
                  <div className="cd-diff-kpi-meta cd-mono cd-tabular">
                    新增命中 {diff.newlyHitPoints.length} · 已补漏点{" "}
                    {diff.resolvedMissingPoints.length}
                  </div>
                </div>
                <div className="cd-diff-kpi">
                  <span className="cd-muted-xs">雷区与缺口</span>
                  <div className="cd-diff-kpi-meta cd-mono cd-tabular">
                    已清雷区 {diff.clearedRedFlags.length} · 剩余缺口{" "}
                    {diff.remainingMissingPoints.length}
                    {diff.durationDeltaSec !== null && (
                      <>
                        {" "}
                        · 耗时 {diff.durationDeltaSec > 0 ? "+" : ""}
                        {diff.durationDeltaSec}s
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Structured Points Two-Column */}
              <div className="cd-two-col">
                <div className="cd-callout cd-callout--green cd-stack-xs">
                  <div className="cd-callout-title">
                    <CheckCircle2 size={14} /> 进步亮点（已补漏点 / 已清雷区 / 新增命中）
                  </div>
                  {diff.resolvedMissingPoints.length === 0 &&
                  diff.clearedRedFlags.length === 0 &&
                  diff.newlyHitPoints.length === 0 ? (
                    <div className="cd-muted-xs">暂无明显新增亮点</div>
                  ) : (
                    <ul className="cd-bullet-list">
                      {diff.resolvedMissingPoints.map((p, i) => (
                        <li key={`rm-${i}`}>
                          <Badge variant="green" className="cd-diff-chip">
                            已补漏点
                          </Badge>{" "}
                          {p}
                        </li>
                      ))}
                      {diff.clearedRedFlags.map((p, i) => (
                        <li key={`cf-${i}`}>
                          <Badge variant="green" className="cd-diff-chip">
                            已清雷区
                          </Badge>{" "}
                          {p}
                        </li>
                      ))}
                      {diff.newlyHitPoints.map((p, i) => (
                        <li key={`nh-${i}`}>
                          <Badge variant="default" className="cd-diff-chip">
                            新增命中
                          </Badge>{" "}
                          {p}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="cd-callout cd-callout--amber cd-stack-xs">
                  <div className="cd-callout-title">
                    <AlertTriangle size={14} /> 仍待补缺口与雷区
                  </div>
                  {diff.remainingMissingPoints.length === 0 &&
                  diff.remainingRedFlags.length === 0 ? (
                    <div className="cd-muted-xs">当前无明显遗漏或表达雷区</div>
                  ) : (
                    <ul className="cd-bullet-list">
                      {diff.remainingMissingPoints.map((p, i) => (
                        <li key={`rem-${i}`}>
                          <Badge
                            variant={p.isNew ? "amber" : "outline"}
                            className="cd-diff-chip"
                          >
                            {p.isNew ? "新增漏点" : "仍缺"}
                          </Badge>{" "}
                          {p.text}
                        </li>
                      ))}
                      {diff.remainingRedFlags.map((p, i) => (
                        <li key={`rrf-${i}`}>
                          <Badge variant="red" className="cd-diff-chip">
                            {p.isNew ? "新增雷区" : "残留雷区"}
                          </Badge>{" "}
                          {p.text}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="cd-diff-precision-note" role="note">
                基于模型原话与原文精确对比，近义表述可能同时出现在「已补漏点」与「新增漏点」中。
              </div>

              {/* Safe React Text Diff (ZERO dangerouslySetInnerHTML) */}
              <Card>
                <div className="cd-diff-text-head">
                  <span className="cd-section-label">作答原文对比</span>
                  <div className="cd-row-gap-xs">
                    {diff.textDiff.truncated && (
                      <Badge variant="amber">超长已安全截断对比</Badge>
                    )}
                    <div
                      className="cd-seg-group"
                      role="group"
                      aria-label="对比视图模式"
                    >
                      <button
                        type="button"
                        className={`cd-seg-pill ${
                          viewMode === "merged" ? "is-active" : ""
                        }`}
                        aria-pressed={viewMode === "merged"}
                        onClick={() => setViewMode("merged")}
                      >
                        <Rows3 size={12} /> 合并高亮
                      </button>
                      <button
                        type="button"
                        className={`cd-seg-pill ${
                          viewMode === "split" ? "is-active" : ""
                        }`}
                        aria-pressed={viewMode === "split"}
                        onClick={() => setViewMode("split")}
                      >
                        <Columns2 size={12} /> 左右对照
                      </button>
                    </div>
                  </div>
                </div>
                <CardContent className="cd-diff-text-body">
                  {diff.textDiff.identical ? (
                    <div className="cd-diff-identical-note" role="status">
                      两次作答文本完全一致，建议补充新抓手或切换更高压人格重练。
                    </div>
                  ) : null}

                  {viewMode === "merged" ? (
                    <div className="cd-diff-merged" aria-label="合并文本差异">
                      {diff.textDiff.segments.length === 0 ? (
                        <span className="cd-muted-xs">（空文本）</span>
                      ) : (
                        diff.textDiff.segments.map((seg, idx) => {
                          if (seg.type === "del") {
                            return (
                              <span
                                key={idx}
                                className="cd-diff-seg-del"
                                aria-label={`删除：${seg.text}`}
                              >
                                − {seg.text}
                              </span>
                            );
                          }
                          if (seg.type === "add") {
                            return (
                              <span
                                key={idx}
                                className="cd-diff-seg-add"
                                aria-label={`新增：${seg.text}`}
                              >
                                + {seg.text}
                              </span>
                            );
                          }
                          return (
                            <span key={idx} className="cd-diff-seg-eq">
                              {seg.text}
                            </span>
                          );
                        })
                      )}
                    </div>
                  ) : (
                    <div className="cd-two-col">
                      <div className="cd-diff-split-col" data-testid="diff-split-before">
                        <div className="cd-section-label">
                          基线作答（#{diff.beforeIndex + 1} ·{" "}
                          <span className="cd-mono cd-tabular">
                            {formatAttemptScoreValue(diff.before.score)}/10
                          </span>
                          ）
                        </div>
                        <div className="cd-diff-split-text">
                          {diff.before.userAnswer ? (
                            diff.textDiff.segments
                              .filter((seg) => seg.type !== "add")
                              .map((seg, idx) =>
                                seg.type === "del" ? (
                                  <span
                                    key={idx}
                                    className="cd-diff-seg-del"
                                    aria-label={`删除：${seg.text}`}
                                  >
                                    − {seg.text}
                                  </span>
                                ) : (
                                  <span key={idx} className="cd-diff-seg-eq">
                                    {seg.text}
                                  </span>
                                )
                              )
                          ) : (
                            <span className="cd-muted-xs">（空）</span>
                          )}
                        </div>
                      </div>
                      <div className="cd-diff-split-col" data-testid="diff-split-after">
                        <div className="cd-section-label">
                          对比作答（#{diff.afterIndex + 1} ·{" "}
                          <span className="cd-mono cd-tabular">
                            {formatAttemptScoreValue(diff.after.score)}/10
                          </span>
                          ）
                        </div>
                        <div className="cd-diff-split-text">
                          {diff.after.userAnswer ? (
                            diff.textDiff.segments
                              .filter((seg) => seg.type !== "del")
                              .map((seg, idx) =>
                                seg.type === "add" ? (
                                  <span
                                    key={idx}
                                    className="cd-diff-seg-add"
                                    aria-label={`新增：${seg.text}`}
                                  >
                                    + {seg.text}
                                  </span>
                                ) : (
                                  <span key={idx} className="cd-diff-seg-eq">
                                    {seg.text}
                                  </span>
                                )
                              )
                          ) : (
                            <span className="cd-muted-xs">（空）</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
