import React, { useState } from "react";
import { Notice } from "obsidian";
import {
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  Lightbulb,
  Sparkles,
  Undo2,
  XCircle
} from "lucide-react";
import type { DrillController } from "../state";
import type { DrillAttempt, SoftPointScope } from "../types";
import { Button } from "./primitives";
import { FormattedIdealText } from "./shared";
import { SmoothCollapse } from "./SmoothCollapse";

const FACT_CATEGORIES = [
  "工作经历细节",
  "项目排障案例",
  "架构与质量体系",
  "英文表达亮点"
];

async function copyText(text: string, label: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    new Notice(`已复制${label}`);
  } catch {
    new Notice("复制失败，请手动选中");
  }
}

export const AttemptDetailView: React.FC<{
  ctrl: DrillController;
  questionId: string;
  questionText: string;
  attempt: DrillAttempt;
  showManualFactButton?: boolean;
}> = ({
  ctrl,
  questionId,
  questionText,
  attempt,
  showManualFactButton = true
}) => {
  const [idealLang, setIdealLang] = useState<"zh" | "en">(
    attempt.idealZh ? "zh" : "en"
  );
  const [editingPoint, setEditingPoint] = useState<string | null>(null);
  const [softNote, setSoftNote] = useState("");
  const [softScope, setSoftScope] = useState<SoftPointScope>("question");

  const [factOpen, setFactOpen] = useState(false);
  const [factQuote, setFactQuote] = useState(attempt.userAnswer ?? "");
  const [factSummary, setFactSummary] = useState("");
  const [factCategory, setFactCategory] = useState(FACT_CATEGORIES[0]);
  const [savingFact, setSavingFact] = useState(false);

  const hitPoints = attempt.hitPoints ?? [];
  const missingPoints = attempt.missingPoints ?? [];
  const bonusReminders = attempt.bonusReminders ?? [];
  const redFlags = attempt.redFlags ?? [];
  const corrections = attempt.corrections ?? [];
  const hasIdeal = Boolean(attempt.idealZh || attempt.idealEn);
  const activeIdeal =
    idealLang === "zh"
      ? attempt.idealZh ?? ""
      : attempt.idealEn ?? "";

  const findRuleForPoint = (point: string) =>
    ctrl.plugin.rubricOverrides.rules.find(
      (r) =>
        r.point === point &&
        (r.scope === "global" || r.questionId === questionId)
    );

  const saveSoftPoint = async (point: string) => {
    await ctrl.markPointAsSoft(point, softNote, softScope, questionId);
    setEditingPoint(null);
    setSoftNote("");
  };

  const handleSaveManualFact = async () => {
    setSavingFact(true);
    try {
      const created = await ctrl.addManualFact({
        questionId,
        questionText,
        quote: factQuote,
        summary: factSummary,
        category: factCategory
      });
      if (created) {
        setFactOpen(false);
        setFactSummary("");
      }
    } finally {
      setSavingFact(false);
    }
  };

  return (
    <div className="cd-attempt-detail">
      {attempt.isFollowUp && attempt.followUpQuestion && (
        <div className="cd-anchor-callout">
          <div className="cd-callout-title">追问原题</div>
          <div>{attempt.followUpQuestion}</div>
        </div>
      )}

      {/* Verbatim Answer */}
      <div className="cd-attempt-answer">
        <div className="cd-row-between cd-wrap">
          <div className="cd-callout-title">我的作答（原话）</div>
          {showManualFactButton && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFactQuote(attempt.userAnswer ?? "");
                setFactOpen((v) => !v);
              }}
            >
              <Lightbulb size={13} /> 收入经验池
            </Button>
          )}
        </div>
        <div className="cd-attempt-answer-text">
          {attempt.userAnswer || "（空）"}
        </div>
      </div>

      {/* Inline Manual Experience Capture Form */}
      {showManualFactButton && (
        <SmoothCollapse
          id={`cd-attempt-fact-${questionId}`}
          open={factOpen}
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
                    factCategory === cat ? "is-active" : ""
                  }`}
                  onClick={() => setFactCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
            <input
              className="cd-soft-input"
              placeholder="一句话事实提炼（必填）：如“在某压测中通过分桶定位端到端延迟尖刺”"
              value={factSummary}
              onChange={(e) => setFactSummary(e.target.value)}
            />
            <textarea
              className="cd-textarea cd-textarea--sm"
              placeholder="原话内容（保留细节）"
              value={factQuote}
              onChange={(e) => setFactQuote(e.target.value)}
            />
            <div className="cd-row-gap-sm">
              <Button
                size="sm"
                disabled={savingFact}
                onClick={handleSaveManualFact}
              >
                保存到待审池
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setFactOpen(false)}
              >
                取消
              </Button>
            </div>
          </div>
        </SmoothCollapse>
      )}

      {/* AI Summary */}
      {attempt.summary && (
        <div className="cd-eval-summary">
          <strong>AI 总评：</strong>
          {attempt.summary}
        </div>
      )}

      {/* Hit vs Missing Points */}
      {(hitPoints.length > 0 || missingPoints.length > 0) && (
        <div className="cd-two-col">
          {hitPoints.length > 0 && (
            <div className="cd-callout cd-callout--green">
              <div className="cd-callout-title">
                <CheckCircle2 size={14} /> 命中得分点
              </div>
              <ul className="cd-bullet-list">
                {hitPoints.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {missingPoints.length > 0 && (
            <div className="cd-callout cd-callout--amber">
              <div className="cd-row-between cd-wrap">
                <div className="cd-callout-title">
                  <XCircle size={14} /> 遗漏关键点
                </div>
                <span className="cd-muted-xs">点击可设为「仅了解·不扣分」</span>
              </div>
              <div className="cd-miss-list">
                {missingPoints.map((p, i) => {
                  const isOpen = editingPoint === p;
                  return (
                    <div key={i} className="cd-miss-wrap">
                      <button
                        type="button"
                        className={`cd-miss-item ${isOpen ? "is-open" : ""}`}
                        onClick={() => {
                          if (isOpen) {
                            setEditingPoint(null);
                          } else {
                            setEditingPoint(p);
                            setSoftNote("");
                            setSoftScope("question");
                          }
                        }}
                      >
                        <span className="cd-miss-text">• {p}</span>
                        <span className="cd-miss-action">仅了解</span>
                      </button>
                      <SmoothCollapse
                        id={`cd-attempt-soft-${questionId}-${i}`}
                        open={isOpen}
                        unmountWhenClosed
                      >
                        <div className="cd-soft-editor">
                          <input
                            className="cd-soft-input"
                            placeholder="备注：如“一线极少用，只需了解概念”"
                            value={softNote}
                            onChange={(e) => setSoftNote(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                saveSoftPoint(p);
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
                                size="sm"
                                onClick={() => saveSoftPoint(p)}
                              >
                                保存忽略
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

      {/* Bonus / Soft Reminders */}
      {bonusReminders.length > 0 && (
        <div className="cd-callout cd-callout--bonus">
          <div className="cd-callout-title">
            <Lightbulb size={14} /> 提分提醒区（不扣分 · 仅了解）
          </div>
          <div className="cd-bonus-list">
            {bonusReminders.map((b, i) => {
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
      {redFlags.length > 0 && (
        <div className="cd-callout cd-callout--red">
          <div className="cd-callout-title">
            <AlertTriangle size={14} /> 表达雷区
          </div>
          <ul className="cd-bullet-list">
            {redFlags.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Corrections */}
      {corrections.length > 0 && (
        <div className="cd-stack-xs">
          <div className="cd-section-label">逐句纠错替换</div>
          {corrections.map((c, i) => (
            <div key={i} className="cd-diff-box">
              {c.original && <div className="cd-diff-del">− {c.original}</div>}
              <div className="cd-diff-add">+ {c.improved}</div>
              {c.reason && <div className="cd-muted-xs">{c.reason}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Ideal Answers */}
      {hasIdeal && (
        <div className="cd-ideal-box">
          <div className="cd-ideal-head">
            <div className="cd-mini-tabs">
              {attempt.idealZh && (
                <button
                  type="button"
                  className={`cd-mini-tab ${
                    idealLang === "zh" ? "is-active" : ""
                  }`}
                  onClick={() => setIdealLang("zh")}
                >
                  <Sparkles size={12} /> 中文 P7 口语标杆
                </button>
              )}
              {attempt.idealEn && (
                <button
                  type="button"
                  className={`cd-mini-tab ${
                    idealLang === "en" ? "is-active" : ""
                  }`}
                  onClick={() => setIdealLang("en")}
                >
                  英文 L2 口语
                </button>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                copyText(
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
    </div>
  );
};
