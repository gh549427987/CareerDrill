import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clock,
  FilePlus2,
  Languages,
  MessageSquareText,
  Undo2
} from "lucide-react";
import { analyzeSpokenFluency } from "../fluencyAnalyzer";
import {
  PACING_TARGETS,
  estimateSpeakingDuration,
  evaluateSelfChecks,
  getSuggestedTargetDuration,
  hasScaffoldMarker,
  insertScaffoldNonDestructive,
  type PacingTargetSec,
  type ScaffoldInsertAction,
  type ScaffoldLang,
  type SelfCheckId
} from "../oralScaffold";
import { Badge, Button } from "./primitives";
import { SmoothCollapse } from "./SmoothCollapse";
import { isForeignL2QuestionId } from "./SpokenGuidePanel";

export interface OralScaffoldBarProps {
  questionId: string;
  questionText: string;
  draft: string;
  onChangeDraft: (next: string) => void;
  defaultTargetSec?: PacingTargetSec;
  onPersistTargetSec?: (sec: PacingTargetSec) => void;
  round?: number;
  compact?: boolean;
  initialLanguage?: ScaffoldLang;
  elapsedSec?: number;
}

export const OralScaffoldBar: React.FC<OralScaffoldBarProps> = ({
  questionId,
  questionText,
  draft,
  onChangeDraft,
  defaultTargetSec = 60,
  onPersistTargetSec,
  round = 1,
  compact = false,
  initialLanguage,
  elapsedSec
}) => {
  const defaultLang: ScaffoldLang =
    initialLanguage ?? (isForeignL2QuestionId(questionId) ? "en" : "zh");
  const [targetSec, setTargetSec] = useState<PacingTargetSec>(() =>
    getSuggestedTargetDuration(questionText, questionId, round, defaultTargetSec)
  );
  const [scaffoldLang, setScaffoldLang] = useState<ScaffoldLang>(defaultLang);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [undoDraft, setUndoDraft] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>("");
  const [manualChecks, setManualChecks] = useState<
    Partial<Record<SelfCheckId, boolean>>
  >({});
  const [activeHintId, setActiveHintId] = useState<SelfCheckId | null>(null);
  const [fillerTipOpen, setFillerTipOpen] = useState(false);

  // Reset per-question ephemeral UI state
  useEffect(() => {
    setTargetSec(
      getSuggestedTargetDuration(questionText, questionId, round, defaultTargetSec)
    );
    setScaffoldLang(
      initialLanguage ?? (isForeignL2QuestionId(questionId) ? "en" : "zh")
    );
    setConfirmOpen(false);
    setUndoDraft(null);
    setStatusNote("");
    setManualChecks({});
    setActiveHintId(null);
    setFillerTipOpen(false);
  }, [questionId, round, initialLanguage]);

  // Clear undo when draft is manually cleared
  useEffect(() => {
    if (draft === "" && undoDraft === "") {
      setUndoDraft(null);
      setStatusNote("");
    }
  }, [draft, undoDraft]);

  const pacing = useMemo(
    () => estimateSpeakingDuration(draft, targetSec),
    [draft, targetSec]
  );

  const alreadyHasScaffold = useMemo(
    () => hasScaffoldMarker(draft, scaffoldLang),
    [draft, scaffoldLang]
  );

  const checks = useMemo(
    () => evaluateSelfChecks(draft, manualChecks),
    [draft, manualChecks]
  );

  const fluency = useMemo(
    () => analyzeSpokenFluency(draft, elapsedSec),
    [draft, elapsedSec]
  );

  const topFillerTokens = useMemo(
    () =>
      fluency.fillerHits
        .slice(0, 3)
        .map((h) => h.token)
        .join("、"),
    [fluency.fillerHits]
  );

  const primaryFillerTip = fluency.fillerHits[0]?.tip ?? "";
  const fillerStripId = `cd-fluency-tip-${questionId}-r${round}`;
  const showFillerRow =
    fluency.totalFillers > 0 ||
    (!compact && fluency.effectiveUnits >= 8) ||
    fluency.paceAvailable;

  const activeHintItem = useMemo(
    () => checks.find((c) => c.id === activeHintId) ?? null,
    [checks, activeHintId]
  );

  const noBlameItem = checks.find((c) => c.id === "noBlame");

  const handleSelectTarget = (sec: PacingTargetSec) => {
    setTargetSec(sec);
    onPersistTargetSec?.(sec);
  };

  const applyScaffold = (action: ScaffoldInsertAction) => {
    const res = insertScaffoldNonDestructive(draft, scaffoldLang, action);
    if (!res.applied) {
      setStatusNote("已包含结构骨架");
      setConfirmOpen(false);
      return;
    }
    setUndoDraft(res.prevDraft);
    onChangeDraft(res.nextDraft);
    setConfirmOpen(false);
    setStatusNote(
      res.mode === "direct"
        ? "已插入骨架"
        : res.mode === "prepend"
        ? "已追加骨架到开头"
        : "已追加骨架到末尾"
    );
  };

  const handleInsertClick = () => {
    if (alreadyHasScaffold) {
      setStatusNote("已包含结构骨架");
      return;
    }
    if (draft.trim() === "") {
      applyScaffold("prepend");
      return;
    }
    setConfirmOpen((v) => !v);
  };

  const handleUndo = () => {
    if (undoDraft === null) return;
    onChangeDraft(undoDraft);
    setUndoDraft(null);
    setStatusNote("已撤销骨架插入");
  };

  const handleToggleCheck = (id: SelfCheckId) => {
    const item = checks.find((c) => c.id === id);
    if (!item) return;
    if (id === "noBlame" && item.status === "warn") {
      setActiveHintId((prev) => (prev === id ? null : id));
      return;
    }
    setManualChecks((prev) => ({
      ...prev,
      [id]: item.status !== "pass"
    }));
    setActiveHintId((prev) => (prev === id ? null : id));
  };

  const bandBadgeVariant =
    pacing.band === "sweet"
      ? "green"
      : pacing.band === "short" || pacing.band === "long"
      ? "amber"
      : pacing.band === "over"
      ? "red"
      : "outline";

  const countParts: string[] = [];
  if (pacing.zhChars > 0) countParts.push(`中文约 ${pacing.zhChars} 字`);
  if (pacing.enWords > 0) countParts.push(`英文约 ${pacing.enWords} 词`);
  const countSummary =
    countParts.length > 0
      ? countParts.join(" · ")
      : scaffoldLang === "en"
      ? "英文 0 词"
      : "中文 0 字";

  const confirmStripId = `cd-scaffold-confirm-${questionId}-r${round}`;
  const hintStripId = `cd-selfcheck-hint-${questionId}-r${round}`;
  const pctText = `${Math.round(pacing.ratio * 100)}%`;

  return (
    <div
      className={`cd-scaffold-bar ${compact ? "is-compact" : ""}`}
      data-testid={compact ? "oral-scaffold-compact" : "oral-scaffold-bar"}
    >
      {/* Row 1: Target Pacing Selector + Live Readout */}
      <div className="cd-row-between cd-wrap cd-gap-xs">
        <div className="cd-row-gap-xs cd-wrap">
          <Clock size={13} className="cd-muted-xs cd-shrink-0" />
          <span className="cd-scaffold-label">目标节奏</span>
          <div
            className="cd-seg-group"
            role="group"
            aria-label="口述目标时长"
          >
            {PACING_TARGETS.map((sec) => {
              const active = sec === targetSec;
              return (
                <button
                  key={sec}
                  type="button"
                  className={`cd-seg-pill cd-mono cd-tabular ${
                    active ? "is-active" : ""
                  }`}
                  aria-pressed={active}
                  onClick={() => handleSelectTarget(sec)}
                >
                  {sec}s
                </button>
              );
            })}
          </div>
          <Badge variant={bandBadgeVariant} className="cd-pacing-badge">
            {pacing.label}
          </Badge>
        </div>

        <div className="cd-pacing-readout cd-mono cd-tabular">
          <span>{countSummary}</span>
          <span className="cd-pacing-sep">·</span>
          <span>
            预计 ~{pacing.estimatedSec}s（目标 {targetSec}s · {pctText}）
          </span>
        </div>
      </div>

      {/* Live Clamped Pacing Progress Bar */}
      <div
        className="cd-pacing-track"
        role="progressbar"
        aria-label="口述节奏进度"
        aria-valuemin={0}
        aria-valuemax={targetSec}
        aria-valuenow={Math.min(pacing.estimatedSec, targetSec)}
        aria-valuetext={`${pacing.estimatedSec} 秒，${pacing.label}`}
      >
        <div
          className={`cd-pacing-fill is-${pacing.band}`}
          style={{ width: `${pacing.barPercent}%` }}
        />
      </div>

      {/* Row 2: Non-destructive Structural Scaffold Controls + Self-Check Pills */}
      {!compact && (
        <div className="cd-scaffold-actions-row">
          <div className="cd-row-gap-xs cd-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={alreadyHasScaffold}
              aria-expanded={draft.trim() !== "" && !alreadyHasScaffold ? confirmOpen : undefined}
              aria-controls={confirmStripId}
              onClick={handleInsertClick}
            >
              <FilePlus2 size={13} />
              {alreadyHasScaffold ? "已包含结构骨架" : "插入三段骨架"}
            </Button>

            <button
              type="button"
              className="cd-seg-pill cd-scaffold-lang-btn"
              title="切换骨架语言（中文三段 / 外企 L2 英文）"
              aria-label={`切换骨架语言，当前${scaffoldLang === "zh" ? "中文" : "英文"}`}
              aria-pressed={scaffoldLang === "en"}
              onClick={() => {
                setScaffoldLang((prev) => (prev === "zh" ? "en" : "zh"));
                setConfirmOpen(false);
                setStatusNote("");
              }}
            >
              <Languages size={12} />
              <span>{scaffoldLang === "zh" ? "中" : "EN"}</span>
            </button>

            {undoDraft !== null && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleUndo}
              >
                <Undo2 size={12} /> 撤销
              </Button>
            )}

            {statusNote && (
              <span className="cd-muted-xs cd-scaffold-status" role="status">
                {statusNote}
              </span>
            )}
          </div>

          {/* 4 Non-Blocking Self-Check Pills */}
          <div
            className="cd-selfcheck-group"
            role="group"
            aria-label="提交前轻量自检"
          >
            {checks.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`cd-selfcheck-pill is-${item.status}`}
                aria-pressed={item.status === "pass"}
                title={item.hint}
                onClick={() => handleToggleCheck(item.id)}
              >
                {item.status === "pass" && <Check size={11} />}
                {item.status === "warn" && <AlertTriangle size={11} />}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Non-destructive Inline Confirmation Strip (ZERO window.confirm!) */}
      {!compact && (
        <SmoothCollapse id={confirmStripId} open={confirmOpen}>
          <div
            className="cd-scaffold-confirm"
            role="region"
            aria-label="无损插入骨架确认"
          >
            <span className="cd-scaffold-confirm-text">
              输入框已有内容，选择无损操作方式（绝不覆盖原文）：
            </span>
            <div className="cd-row-gap-xs cd-wrap">
              <Button
                type="button"
                size="sm"
                onClick={() => applyScaffold("prepend")}
              >
                追加到开头
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyScaffold("append")}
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
      )}

      {/* Risk word warning or clicked self-check tip */}
      {!compact && (
        <SmoothCollapse
          id={hintStripId}
          open={Boolean(
            activeHintItem || (noBlameItem && noBlameItem.status === "warn")
          )}
        >
          {(activeHintItem || noBlameItem) && (
            <div
              className={`cd-selfcheck-hint ${
                (activeHintItem?.status ?? noBlameItem?.status) === "warn"
                  ? "is-warn"
                  : ""
              }`}
              role="status"
            >
              {(activeHintItem?.status ?? noBlameItem?.status) === "warn" && (
                <AlertTriangle size={13} className="cd-shrink-0" />
              )}
              <span>
                {(activeHintItem ?? noBlameItem)?.hint}
              </span>
            </div>
          )}
        </SmoothCollapse>
      )}

      {/* Compact risk-word warning in follow-up mode */}
      {compact && noBlameItem && noBlameItem.status === "warn" && (
        <div className="cd-selfcheck-hint is-warn" role="status">
          <AlertTriangle size={13} className="cd-shrink-0" />
          <span>{noBlameItem.hint}</span>
        </div>
      )}

      {/* Gentle Non-Blocking Spoken Fluency & Filler Pill */}
      {showFillerRow && (
        <div className="cd-fluency-inline">
          <div className="cd-row-gap-xs cd-wrap">
            {fluency.totalFillers > 0 ? (
              <button
                type="button"
                className="cd-fluency-pill is-warn"
                data-testid="fluency-filler-pill"
                aria-expanded={fillerTipOpen}
                aria-controls={fillerStripId}
                onClick={() => setFillerTipOpen((v) => !v)}
              >
                <MessageSquareText size={11} />
                <span className="cd-mono cd-tabular">
                  口头禅 {fluency.totalFillers} 处（{topFillerTokens}）
                </span>
              </button>
            ) : !compact && fluency.effectiveUnits >= 8 ? (
              <span
                className="cd-fluency-pill is-clean"
                data-testid="fluency-filler-pill"
              >
                <Check size={11} />
                <span className="cd-mono cd-tabular">表达干净 · 0 口头禅</span>
              </span>
            ) : null}

            {fluency.paceAvailable && (
              <span
                className={`cd-fluency-pill is-pace-${fluency.paceBand}`}
                title={fluency.paceTip}
              >
                <span className="cd-mono cd-tabular">
                  {fluency.primaryPaceLabel}
                </span>
                <span>{fluency.paceFeedback}</span>
              </span>
            )}
          </div>

          {fluency.totalFillers > 0 && (
            <SmoothCollapse id={fillerStripId} open={fillerTipOpen}>
              <div className="cd-fluency-tip" role="status">
                <span>
                  温和提示（不拦截提交）：{primaryFillerTip}
                </span>
              </div>
            </SmoothCollapse>
          )}
        </div>
      )}
    </div>
  );
};
