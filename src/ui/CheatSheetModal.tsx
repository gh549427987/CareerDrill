import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Flame,
  Languages,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X
} from "lucide-react";
import { Notice } from "obsidian";
import {
  buildPreInterviewCheatSheet,
  formatCheatSheetMarkdown
} from "../cheatSheet";
import { copyTextSafely } from "../dailySprint";
import type {
  DiagnosticRescueEntry,
  DrillQuestion,
  L2BufferLine,
  ProjectAmmoCard,
  QuestionProgress,
  SoftPointRule,
  SpokenGuideEntry
} from "../types";
import { Badge, Button } from "./primitives";
import { useDialogFocusTrap } from "./useDialogFocusTrap";

export interface CheatSheetModalProps {
  open: boolean;
  onClose: () => void;
  restoreFocusRef?: React.RefObject<HTMLElement | null>;
  questions: readonly DrillQuestion[];
  progressMap: Record<string, QuestionProgress>;
  ammoCards: readonly ProjectAmmoCard[];
  guidesById: Record<string, SpokenGuideEntry>;
  diagnosticsById: Record<string, DiagnosticRescueEntry>;
  vaultBufferLines: readonly L2BufferLine[];
  softRules: readonly SoftPointRule[];
  snapshotVersion?: number;
  onJumpToQuestion?: (questionId: string) => void;
}

const SOFT_RULES_VISIBLE_LIMIT = 12;

export const CheatSheetModal: React.FC<CheatSheetModalProps> = ({
  open,
  onClose,
  restoreFocusRef,
  questions,
  progressMap,
  ammoCards,
  guidesById,
  diagnosticsById,
  vaultBufferLines,
  softRules,
  snapshotVersion,
  onJumpToQuestion
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const lineCopyTimerRef = useRef<number | null>(null);

  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [copyMsg, setCopyMsg] = useState("");
  const [copiedLineIdx, setCopiedLineIdx] = useState<number | null>(null);
  const [lineCopyError, setLineCopyError] = useState("");
  const [showAllRules, setShowAllRules] = useState(false);

  useDialogFocusTrap({
    open,
    containerRef: dialogRef,
    initialFocusRef: closeBtnRef,
    restoreFocusRef,
    onClose
  });

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (lineCopyTimerRef.current !== null) {
        window.clearTimeout(lineCopyTimerRef.current);
        lineCopyTimerRef.current = null;
      }
    };
  }, []);

  // Reset transient feedback whenever modal re-opens
  useEffect(() => {
    if (open) {
      setCopyState("idle");
      setCopyMsg("");
      setCopiedLineIdx(null);
      setLineCopyError("");
      setShowAllRules(false);
    }
  }, [open]);

  const sheet = useMemo(() => {
    if (!open) return null;
    return buildPreInterviewCheatSheet({
      questions,
      progressMap,
      ammoCards,
      guidesById,
      diagnosticsById,
      vaultBufferLines,
      softRules
    });
  }, [
    open,
    questions,
    progressMap,
    ammoCards,
    guidesById,
    diagnosticsById,
    vaultBufferLines,
    softRules,
    snapshotVersion
  ]);

  if (!open || !sheet) return null;

  const notifySafe = (msg: string) => {
    try {
      new Notice(msg);
    } catch {
      // Ignore in environments without Obsidian Notice
    }
  };

  const handleCopyMarkdown = async () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const md = formatCheatSheetMarkdown(sheet);
    const res = await copyTextSafely(md);
    if (res.ok) {
      setCopyState("copied");
      setCopyMsg("已复制 Markdown");
      notifySafe("已复制考前黄金一页纸 Markdown");
    } else {
      setCopyState("failed");
      setCopyMsg("复制失败，请手动复制");
      notifySafe("复制失败，请检查剪贴板权限");
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyState("idle");
      setCopyMsg("");
      copyTimerRef.current = null;
    }, 2500);
  };

  const handleCopyLine = async (idx: number, enText: string) => {
    if (lineCopyTimerRef.current !== null) {
      window.clearTimeout(lineCopyTimerRef.current);
      lineCopyTimerRef.current = null;
    }
    const res = await copyTextSafely(enText);
    if (res.ok) {
      setCopiedLineIdx(idx);
      setLineCopyError("");
      lineCopyTimerRef.current = window.setTimeout(() => {
        setCopiedLineIdx(null);
        lineCopyTimerRef.current = null;
      }, 2000);
    } else {
      setCopiedLineIdx(null);
      setLineCopyError(`第 ${idx} 句复制失败`);
      lineCopyTimerRef.current = window.setTimeout(() => {
        setLineCopyError("");
        lineCopyTimerRef.current = null;
      }, 2500);
    }
  };

  const counts = sheet.snapshotCounts;
  const hasMoreRules = sheet.softRules.length > SOFT_RULES_VISIBLE_LIMIT;
  const visibleRules =
    hasMoreRules && !showAllRules
      ? sheet.softRules.slice(0, SOFT_RULES_VISIBLE_LIMIT)
      : sheet.softRules;

  return (
    <div
      className="cd-cheatsheet-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="cd-cheatsheet-dialog jhua-dialog-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cd-cheatsheet-modal-title"
        data-testid="cheat-sheet-modal"
      >
        {/* Header */}
        <div className="cd-cheatsheet-head">
          <div className="cd-cheatsheet-head-left">
            <Sparkles size={16} className="cd-color-accent cd-shrink-0" />
            <h2 id="cd-cheatsheet-modal-title" className="cd-cheatsheet-title">
              考前 10 分钟 · 黄金一页纸速览卡
            </h2>
            <div className="cd-cheatsheet-stats">
              <Badge variant="red" className="cd-mono cd-tabular">
                红 {counts.redCount}
              </Badge>
              <Badge variant="amber" className="cd-mono cd-tabular">
                黄 {counts.yellowCount}
              </Badge>
              <Badge variant="green" className="cd-mono cd-tabular">
                绿 {counts.greenCount}
              </Badge>
            </div>
          </div>

          <div className="cd-cheatsheet-head-actions">
            {copyMsg && (
              <span
                className={`cd-cheatsheet-copy-feedback ${
                  copyState === "failed" ? "is-error" : "is-ok"
                }`}
                role={copyState === "failed" ? "alert" : "status"}
                aria-live="polite"
              >
                {copyMsg}
              </span>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopyMarkdown()}
              data-testid="cheat-sheet-copy-md"
            >
              {copyState === "copied" ? <Check size={14} /> : <Copy size={14} />}
              {copyState === "copied"
                ? "已复制"
                : copyState === "failed"
                ? "复制失败"
                : "复制 Markdown"}
            </Button>
            <Button
              ref={closeBtnRef}
              type="button"
              variant="ghost"
              size="icon"
              aria-label="关闭考前一页纸"
              title="关闭考前一页纸 (Esc)"
              onClick={onClose}
            >
              <X size={15} />
            </Button>
          </div>
        </div>

        {/* 2x2 Responsive One-Pager Body */}
        <div className="cd-cheatsheet-body">
          <div className="cd-cheatsheet-grid">
            {/* Q1: Top-Left Red Pitfalls */}
            <section
              className="cd-cheatsheet-card"
              aria-label="高危红题避坑"
              data-testid="cheat-sheet-pitfalls"
            >
              <div className="cd-cheatsheet-card-head">
                <div className="cd-row-gap-xs">
                  <Flame size={14} className="cd-color-red cd-shrink-0" />
                  <h3 className="cd-cheatsheet-card-title">高危红题避坑</h3>
                </div>
                <Badge variant="outline" className="cd-mono cd-tabular">
                  Top {sheet.redPitfalls.length} / 5
                </Badge>
              </div>

              {sheet.redPitfalls.length === 0 ? (
                <div className="cd-cheatsheet-empty">
                  当前暂无红题，稳住先说结论的节奏！
                </div>
              ) : (
                <ul className="cd-cheatsheet-list">
                  {sheet.redPitfalls.map((item) => (
                    <li key={item.questionId} className="cd-cheatsheet-item">
                      <div className="cd-cheatsheet-item-top cd-wrap">
                        {onJumpToQuestion ? (
                          <button
                            type="button"
                            className="cd-cheatsheet-qid-btn cd-mono cd-tabular"
                            data-testid={`cheat-sheet-jump-${item.questionId}`}
                            aria-label={`将 ${item.questionId} 带入精练台`}
                            title={`点击关闭一页纸并将 ${item.questionId} 带入精练台`}
                            onClick={() => onJumpToQuestion(item.questionId)}
                          >
                            <span>{item.questionId}</span>
                            <span className="cd-cheatsheet-qid-btn-hint">
                              带入精练台
                              <ArrowUpRight size={11} />
                            </span>
                          </button>
                        ) : (
                          <span className="cd-cheatsheet-qid cd-mono cd-tabular">
                            {item.questionId}
                          </span>
                        )}
                        <Badge variant="red" className="cd-mono cd-tabular">
                          {item.score} / 10
                        </Badge>
                        <span className="cd-muted-xs cd-mono cd-tabular">
                          {item.attemptsCount} 次
                        </span>
                      </div>
                      <div className="cd-cheatsheet-pitfall-text">
                        坑：{item.pitfallText}
                      </div>
                      {item.fixOneLiner && (
                        <div className="cd-cheatsheet-fix-text">
                          破：{item.fixOneLiner}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Q2: Top-Right S-tier Project Ammo */}
            <section
              className="cd-cheatsheet-card"
              aria-label="S 级可引用项目弹药"
              data-testid="cheat-sheet-ammo"
            >
              <div className="cd-cheatsheet-card-head">
                <div className="cd-row-gap-xs">
                  <ShieldCheck size={14} className="cd-color-accent cd-shrink-0" />
                  <h3 className="cd-cheatsheet-card-title">S 级可引用项目弹药</h3>
                </div>
                <Badge variant="default" className="cd-mono cd-tabular">
                  {sheet.topAmmo.length} 张
                </Badge>
              </div>

              {sheet.topAmmo.length === 0 ? (
                <div className="cd-cheatsheet-empty">
                  暂无已核实的 S 级项目卡片，仅引用真实做过的经历。
                </div>
              ) : (
                <ul className="cd-cheatsheet-list">
                  {sheet.topAmmo.map((card) => (
                    <li key={card.id} className="cd-cheatsheet-item">
                      <div className="cd-cheatsheet-item-top cd-wrap">
                        <span className="cd-cheatsheet-ammo-title">
                          {card.title}
                        </span>
                        <Badge variant="outline">{card.tierBadgeLabel}</Badge>
                        {card.hasUnverified && (
                          <Badge
                            variant="amber"
                            title={
                              card.unverifiedFlags.length > 0
                                ? `待核实：${card.unverifiedFlags.join(" / ")}`
                                : "含待核实口径，面试勿报死"
                            }
                          >
                            <AlertTriangle size={11} /> 待核实
                          </Badge>
                        )}
                      </div>
                      {card.oneLinePitch && (
                        <div className="cd-cheatsheet-ammo-pitch">
                          {card.oneLinePitch}
                        </div>
                      )}
                      {card.topMetricOrHighlight && (
                        <div className="cd-cheatsheet-ammo-metric">
                          实证：{card.topMetricOrHighlight}
                        </div>
                      )}
                      {card.honestBoundary && (
                        <div className="cd-cheatsheet-ammo-boundary">
                          边界：{card.honestBoundary}
                        </div>
                      )}
                      {card.englishHook && card.englishHook.trim() && (
                        <div className="cd-cheatsheet-ammo-hook">
                          英文开场：{card.englishHook}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <div className="cd-cheatsheet-card-foot cd-mono cd-tabular">
                已自动拦截 {counts.excludedDoNotCiteCount} 张 doNotCite / 非 S 级卡片
              </div>
            </section>

            {/* Q3: Bottom-Left 5 L2 Survival Buffers */}
            <section
              className="cd-cheatsheet-card"
              aria-label="5 句 L2 救命缓冲"
              data-testid="cheat-sheet-l2"
            >
              <div className="cd-cheatsheet-card-head">
                <div className="cd-row-gap-xs">
                  <Languages size={14} className="cd-color-accent cd-shrink-0" />
                  <h3 className="cd-cheatsheet-card-title">5 句 L2 救命缓冲</h3>
                </div>
                <Badge variant="outline" className="cd-mono cd-tabular">
                  {sheet.l2Buffers.length} 句
                </Badge>
              </div>

              {lineCopyError && (
                <div
                  className="cd-cheatsheet-copy-feedback is-error"
                  role="alert"
                  aria-live="polite"
                >
                  {lineCopyError}
                </div>
              )}

              <ul className="cd-cheatsheet-list">
                {sheet.l2Buffers.map((line) => {
                  const isCopied = copiedLineIdx === line.index;
                  return (
                    <li
                      key={`${line.index}-${line.en}`}
                      className="cd-cheatsheet-l2-item"
                    >
                      <div className="cd-cheatsheet-l2-main">
                        <div className="cd-cheatsheet-l2-meta">
                          <span className="cd-cheatsheet-l2-idx cd-mono cd-tabular">
                            {line.index}
                          </span>
                          <Badge variant="secondary">{line.labelZh}</Badge>
                        </div>
                        <div className="cd-cheatsheet-l2-en">{line.en}</div>
                        {line.zh && (
                          <div className="cd-cheatsheet-l2-zh">{line.zh}</div>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="cd-shrink-0"
                        aria-label={`复制第 ${line.index} 句 L2 缓冲句`}
                        title={`复制：${line.labelZh}`}
                        onClick={() => void handleCopyLine(line.index, line.en)}
                      >
                        {isCopied ? (
                          <Check size={13} className="cd-color-green" />
                        ) : (
                          <Copy size={13} />
                        )}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Q4: Bottom-Right Active softRules */}
            <section
              className="cd-cheatsheet-card"
              aria-label="当前生效 softRules"
              data-testid="cheat-sheet-softrules"
            >
              <div className="cd-cheatsheet-card-head">
                <div className="cd-row-gap-xs">
                  <SlidersHorizontal
                    size={14}
                    className="cd-color-accent cd-shrink-0"
                  />
                  <h3 className="cd-cheatsheet-card-title">
                    仅了解·不扣分（softRules）
                  </h3>
                </div>
                <Badge variant="outline" className="cd-mono cd-tabular">
                  {counts.activeSoftRules} 条
                </Badge>
              </div>

              {sheet.softRules.length === 0 ? (
                <div className="cd-cheatsheet-empty">
                  暂无忽略规则，按默认标准自检。
                </div>
              ) : (
                <>
                  <ul className="cd-cheatsheet-list">
                    {visibleRules.map((rule, idx) => (
                      <li
                        key={rule.id || `${rule.scope}-${rule.questionId || "global"}-${idx}-${rule.point}`}
                        className="cd-cheatsheet-item"
                      >
                        <div className="cd-cheatsheet-item-top cd-wrap">
                          <Badge
                            variant={rule.scope === "global" ? "default" : "outline"}
                            className={
                              rule.scope === "question"
                                ? "cd-mono cd-tabular"
                                : undefined
                            }
                          >
                            {rule.scope === "global"
                              ? "全局"
                              : rule.questionId || "单题"}
                          </Badge>
                          <span className="cd-cheatsheet-rule-point">
                            {rule.point}
                          </span>
                        </div>
                        {rule.note && (
                          <div className="cd-cheatsheet-rule-note">
                            备注：{rule.note}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {hasMoreRules && (
                    <div className="cd-cheatsheet-card-foot">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-expanded={showAllRules}
                        onClick={() => setShowAllRules((v) => !v)}
                      >
                        {showAllRules
                          ? "收起多余规则"
                          : `展开全部 ${sheet.softRules.length} 条（Markdown 默认全量导出）`}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
