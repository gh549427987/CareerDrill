import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Circle,
  Code2,
  FilePlus2,
  IndentIncrease,
  LayoutGrid,
  RotateCcw,
  SlidersHorizontal,
  Type,
  Undo2
} from "lucide-react";
import {
  ARCHETYPE_OPTIONS,
  CODE_TEAR_STEPS,
  detectQuestionArchetype,
  evaluateCaseDimensions,
  hasCaseMatrixMarker,
  insertCaseMatrixNonDestructive,
  nextCaseDimensionOverride,
  resolveEffectiveArchetype,
  type CaseDimensionId,
  type CaseDimensionOverride,
  type CaseMatrixInsertAction,
  type CodeTearStepId,
  type QuestionArchetype
} from "../caseAndCodeScaffold";
import { Badge, Button } from "./primitives";
import { SmoothCollapse } from "./SmoothCollapse";

export interface CaseCodeAssistBarProps {
  questionId: string;
  questionText: string;
  questionTrack?: string;
  draft: string;
  onChangeDraft: (next: string) => void;
  monospaceEnabled: boolean;
  onToggleMonospace: (next: boolean) => void;
  tabIndentEnabled: boolean;
  onToggleTabIndent: (next: boolean) => void;
  statusNotice?: string;
  onArchetypeChange?: (effective: QuestionArchetype) => void;
}

export const CaseCodeAssistBar: React.FC<CaseCodeAssistBarProps> = ({
  questionId,
  questionText,
  questionTrack,
  draft,
  onChangeDraft,
  monospaceEnabled,
  onToggleMonospace,
  tabIndentEnabled,
  onToggleTabIndent,
  statusNotice = "",
  onArchetypeChange
}) => {
  const autoArchetype = useMemo(
    () => detectQuestionArchetype(questionId, questionText, questionTrack),
    [questionId, questionText, questionTrack]
  );

  const [manualOverride, setManualOverride] =
    useState<QuestionArchetype | null>(null);
  const [renderedExpandedMode, setRenderedExpandedMode] = useState<
    "case-design" | "code-tear"
  >(() =>
    autoArchetype === "code-tear" ? "code-tear" : "case-design"
  );

  // Case Design session state
  const [dimOverrides, setDimOverrides] = useState<
    Partial<Record<CaseDimensionId, CaseDimensionOverride>>
  >({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [undoDraft, setUndoDraft] = useState<string | null>(null);
  const [localStatus, setLocalStatus] = useState<string>("");

  // Code-Tear session state
  const [completedSteps, setCompletedSteps] = useState<
    Partial<Record<CodeTearStepId, boolean>>
  >({});
  const [activeStepId, setActiveStepId] = useState<CodeTearStepId | null>(null);

  const effective = useMemo(
    () => resolveEffectiveArchetype(autoArchetype, manualOverride),
    [autoArchetype, manualOverride]
  );

  // Reset all per-question ephemeral state when switching questions
  useEffect(() => {
    setManualOverride(null);
    setDimOverrides({});
    setConfirmOpen(false);
    setUndoDraft(null);
    setLocalStatus("");
    setCompletedSteps({});
    setActiveStepId(null);
    if (autoArchetype === "case-design" || autoArchetype === "code-tear") {
      setRenderedExpandedMode(autoArchetype);
    }
  }, [questionId, autoArchetype]);

  useEffect(() => {
    if (
      effective.archetype === "case-design" ||
      effective.archetype === "code-tear"
    ) {
      setRenderedExpandedMode(effective.archetype);
    }
  }, [effective.archetype]);

  // Clear undo when draft is emptied after an undo-ready clear, and auto-close stale inline confirm
  useEffect(() => {
    if (draft.trim() === "" && confirmOpen) {
      setConfirmOpen(false);
    }
    if (draft === "" && undoDraft === "") {
      setUndoDraft(null);
      setLocalStatus("");
    }
  }, [draft, undoDraft, confirmOpen]);

  const evaluation = useMemo(
    () => evaluateCaseDimensions(draft, dimOverrides),
    [draft, dimOverrides]
  );

  const hasMatrix = useMemo(() => hasCaseMatrixMarker(draft), [draft]);

  const completedStepCount = useMemo(
    () => CODE_TEAR_STEPS.filter((s) => completedSteps[s.id]).length,
    [completedSteps]
  );

  const activeStep = useMemo(
    () => CODE_TEAR_STEPS.find((s) => s.id === activeStepId) ?? null,
    [activeStepId]
  );

  const handleSelectArchetype = (next: QuestionArchetype) => {
    if (next === autoArchetype) {
      setManualOverride(null);
    } else {
      setManualOverride(next);
    }
    setConfirmOpen(false);
    setLocalStatus("");
    onArchetypeChange?.(next);
  };

  const handleResetAuto = () => {
    setManualOverride(null);
    setConfirmOpen(false);
    setLocalStatus("");
    onArchetypeChange?.(autoArchetype);
  };

  const handleToggleDimension = (dimId: CaseDimensionId) => {
    const dim = evaluation.dimensions.find((d) => d.id === dimId);
    if (!dim) return;
    setDimOverrides((prev) => ({
      ...prev,
      [dimId]: nextCaseDimensionOverride(dim)
    }));
  };

  const applyMatrixInsert = (action: CaseMatrixInsertAction) => {
    const res = insertCaseMatrixNonDestructive(draft, action);
    if (!res.applied) {
      setConfirmOpen(false);
      setLocalStatus("已包含 8 维矩阵");
      return;
    }
    setUndoDraft(res.prevDraft);
    onChangeDraft(res.nextDraft);
    setConfirmOpen(false);
    setLocalStatus(
      res.mode === "direct"
        ? "已插入 8 维矩阵骨架"
        : res.mode === "prepend"
        ? "已追加 8 维矩阵到开头"
        : "已追加 8 维矩阵到末尾"
    );
  };

  const handleInsertMatrixClick = () => {
    if (hasMatrix) {
      setLocalStatus("已包含 8 维矩阵");
      return;
    }
    if (draft.trim() === "") {
      applyMatrixInsert("prepend");
      return;
    }
    setConfirmOpen((prev) => !prev);
  };

  const handleUndoInsert = () => {
    if (undoDraft === null) return;
    onChangeDraft(undoDraft);
    setUndoDraft(null);
    setLocalStatus("已撤销 8 维矩阵插入");
  };

  const handleToggleCodeStep = (stepId: CodeTearStepId) => {
    setCompletedSteps((prev) => ({
      ...prev,
      [stepId]: !prev[stepId]
    }));
    setActiveStepId(stepId);
  };

  const safeQid = questionId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const bodyId = `cd-assist-body-${safeQid}`;
  const confirmId = `cd-matrix-confirm-${safeQid}`;
  const stepHintId = `cd-code-step-hint-${safeQid}`;
  const displayedCodeNotice = statusNotice || localStatus;

  const ModeIcon =
    effective.archetype === "case-design"
      ? LayoutGrid
      : effective.archetype === "code-tear"
      ? Code2
      : SlidersHorizontal;

  const readoutText =
    effective.archetype === "case-design"
      ? evaluation.summaryText
      : effective.archetype === "code-tear"
      ? `${completedStepCount} / 4 步已完成`
      : "";

  return (
    <div
      className="cd-assist-bar"
      data-testid="case-code-assist-bar"
      data-archetype={effective.archetype}
      data-auto-archetype={autoArchetype}
    >
      {/* Always-visible slim single-line header */}
      <div className="cd-assist-top-row">
        <div className="cd-row-gap-xs cd-wrap">
          <ModeIcon size={13} className="cd-muted-xs cd-shrink-0" />
          <span className="cd-assist-label">辅助模式</span>
          <div
            className="cd-seg-group"
            role="group"
            aria-label="作答辅助模式"
          >
            {ARCHETYPE_OPTIONS.map((opt) => {
              const active = effective.archetype === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-archetype-option={opt.id}
                  className={`cd-seg-pill cd-assist-mode-pill ${
                    active ? "is-active" : ""
                  }`}
                  aria-pressed={active}
                  onClick={() => handleSelectArchetype(opt.id)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span
            className={`cd-assist-source ${
              effective.isManual ? "is-manual" : "is-auto"
            }`}
            data-testid="assist-source-label"
          >
            {effective.isManual ? "手动" : "自动"}
          </span>
          {effective.isManual && (
            <button
              type="button"
              className="cd-assist-reset-btn"
              data-testid="assist-reset-auto"
              title={`恢复自动识别（${
                ARCHETYPE_OPTIONS.find((o) => o.id === autoArchetype)?.label ??
                "通用"
              }）`}
              onClick={handleResetAuto}
            >
              <RotateCcw size={11} />
              <span>恢复自动</span>
            </button>
          )}
        </div>

        {readoutText && (
          <span
            className="cd-assist-readout cd-mono cd-tabular"
            data-testid="assist-readout"
          >
            {readoutText}
          </span>
        )}
      </div>

      {/* Collapsible Mode Body (0fr -> 1fr via SmoothCollapse) */}
      <SmoothCollapse id={bodyId} open={effective.archetype !== "general"}>
        <div className="cd-assist-body">
          {renderedExpandedMode === "case-design" ? (
            <div
              className="cd-assist-section"
              data-testid="case-design-panel"
            >
              <div
                className="cd-radar-chips"
                role="group"
                aria-label="用例设计 8 维雷达"
              >
                {evaluation.dimensions.map((dim) => {
                  const titleText = dim.keywordMatched
                    ? `已命中关键词：${dim.matchedTerms.join("、")}（点击手动切换）`
                    : `${dim.hint}（点击手动标记）`;
                  return (
                    <button
                      key={dim.id}
                      type="button"
                      data-dimension-id={dim.id}
                      data-dimension-source={dim.source}
                      className={`cd-radar-chip ${
                        dim.checked ? "is-covered" : "is-pending"
                      }`}
                      aria-pressed={dim.checked}
                      title={titleText}
                      onClick={() => handleToggleDimension(dim.id)}
                    >
                      {dim.checked ? (
                        <Check size={11} className="cd-shrink-0" />
                      ) : (
                        <Circle size={10} className="cd-shrink-0" />
                      )}
                      <span>{dim.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="cd-assist-actions-row">
                <div className="cd-row-gap-xs cd-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={hasMatrix}
                    aria-expanded={
                      draft.trim() !== "" && !hasMatrix
                        ? confirmOpen
                        : undefined
                    }
                    aria-controls={confirmId}
                    onClick={handleInsertMatrixClick}
                  >
                    <FilePlus2 size={13} />
                    {hasMatrix ? "已包含 8 维矩阵" : "插入 8 维矩阵"}
                  </Button>
                  {undoDraft !== null && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleUndoInsert}
                    >
                      <Undo2 size={12} /> 撤销
                    </Button>
                  )}
                  {localStatus && (
                    <span
                      className="cd-assist-status"
                      role="status"
                      aria-live="polite"
                    >
                      {localStatus}
                    </span>
                  )}
                </div>
                <span className="cd-muted-xs">
                  空白骨架不计覆盖 · 填写后自动点亮
                </span>
              </div>

              {/* Inline non-destructive confirmation strip (ZERO window.confirm!) */}
              <SmoothCollapse id={confirmId} open={confirmOpen}>
                <div
                  className="cd-scaffold-confirm"
                  role="region"
                  aria-label="无损插入 8 维矩阵确认"
                >
                  <span className="cd-scaffold-confirm-text">
                    输入框已有内容，选择无损插入位置（绝不覆盖原文）：
                  </span>
                  <div className="cd-row-gap-xs cd-wrap">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => applyMatrixInsert("prepend")}
                    >
                      追加到开头
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => applyMatrixInsert("append")}
                    >
                      追加到末尾
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmOpen(false)}
                    >
                      取消
                    </Button>
                  </div>
                </div>
              </SmoothCollapse>
            </div>
          ) : (
            <div className="cd-assist-section" data-testid="code-tear-panel">
              <div className="cd-assist-actions-row">
                <div className="cd-row-gap-xs cd-wrap">
                  <button
                    type="button"
                    data-testid="toggle-monospace"
                    className={`cd-assist-toggle ${
                      monospaceEnabled ? "is-active" : ""
                    }`}
                    aria-pressed={monospaceEnabled}
                    onClick={() => onToggleMonospace(!monospaceEnabled)}
                  >
                    <Type size={12} />
                    <span>等宽字体</span>
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-tab-indent"
                    className={`cd-assist-toggle ${
                      tabIndentEnabled ? "is-active" : ""
                    }`}
                    aria-pressed={tabIndentEnabled}
                    title="开启后 Tab 插入 2 空格、Shift+Tab 反缩进，按 Esc 立即退出"
                    onClick={() => onToggleTabIndent(!tabIndentEnabled)}
                  >
                    <IndentIncrease size={12} />
                    <span>Tab 2空格缩进</span>
                  </button>
                  {tabIndentEnabled && (
                    <Badge
                      variant="amber"
                      className="cd-assist-esc-hint"
                      data-testid="tab-indent-esc-hint"
                    >
                      按 Esc 退出缩进
                    </Badge>
                  )}
                </div>

                {displayedCodeNotice && (
                  <span
                    className="cd-assist-status"
                    data-testid="code-tear-status"
                    role="status"
                    aria-live="polite"
                  >
                    {displayedCodeNotice}
                  </span>
                )}
              </div>

              <div
                className="cd-code-steps-row"
                role="group"
                aria-label="手撕代码 4 步边写边说"
              >
                {CODE_TEAR_STEPS.map((step) => {
                  const done = Boolean(completedSteps[step.id]);
                  return (
                    <button
                      key={step.id}
                      type="button"
                      data-step-id={step.id}
                      className={`cd-code-step-pill ${
                        done ? "is-done" : "is-pending"
                      }`}
                      aria-pressed={done}
                      title={`${step.zhHint} · ${step.enHint}`}
                      onClick={() => handleToggleCodeStep(step.id)}
                    >
                      <span className="cd-code-step-num cd-mono cd-tabular">
                        {step.order}
                      </span>
                      {done ? (
                        <Check size={11} className="cd-shrink-0" />
                      ) : (
                        <Circle size={10} className="cd-shrink-0" />
                      )}
                      <span>{step.label}</span>
                    </button>
                  );
                })}
              </div>

              <SmoothCollapse id={stepHintId} open={activeStep !== null}>
                {activeStep && (
                  <div
                    className="cd-code-step-hint"
                    data-testid="code-step-hint"
                    role="status"
                  >
                    <span className="cd-code-step-hint-zh">
                      第 {activeStep.order} 步 · {activeStep.zhHint}
                    </span>
                    <span className="cd-code-step-hint-en cd-mono">
                      &ldquo;{activeStep.enHint}&rdquo;
                    </span>
                  </div>
                )}
              </SmoothCollapse>
            </div>
          )}
        </div>
      </SmoothCollapse>
    </div>
  );
};
