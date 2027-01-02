import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Bot,
  Check,
  ChevronRight,
  Copy,
  FilePlus2,
  Lightbulb,
  Settings,
  ShieldAlert,
  Sparkles,
  X
} from "lucide-react";
import { inspectEngineHealth } from "../engine";
import { BUILTIN_L2_BUFFER_LINES } from "../englishL2Coach";
import type { DrillController } from "../state";
import type { DrillLanguageMode, DrillQuestion, Mastery } from "../types";
import { buildNonSpoilerHint } from "./aiCoachHelpers";
import { Badge, Button } from "./primitives";
import { MasteryBadge } from "./shared";
import { SmoothCollapse } from "./SmoothCollapse";

async function copySafe(text: string): Promise<{ ok: boolean; msg: string }> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(text);
      return { ok: true, msg: "已复制" };
    }
    return { ok: false, msg: "请手动选中复制" };
  } catch {
    return { ok: false, msg: "复制失败，请手动复制" };
  }
}

export interface AiCoachOrbProps {
  ctrl: DrillController;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  orbButtonRef: React.RefObject<HTMLButtonElement>;
  activeTabLabel: string;
  activeQuestion: DrillQuestion | null;
  activeMastery: Mastery;
  activeLanguageMode: DrillLanguageMode;
  onInsertL2Phrase: (phrase: string) => { ok: boolean; message: string };
  onOpenSettings: () => void;
}

export const AiCoachOrb: React.FC<AiCoachOrbProps> = ({
  ctrl,
  open,
  onToggle,
  onClose,
  orbButtonRef,
  activeTabLabel,
  activeQuestion,
  activeMastery,
  activeLanguageMode,
  onInsertL2Phrase,
  onOpenSettings
}) => {
  const [hintOpen, setHintOpen] = useState(false);
  const [phraseFeedback, setPhraseFeedback] = useState<{
    index: number;
    kind: "ok" | "warn";
    text: string;
  } | null>(null);

  // Reset hint collapsed whenever the active question changes (strict anti-spoiler).
  useEffect(() => {
    setHintOpen(false);
    setPhraseFeedback(null);
  }, [activeQuestion?.id]);

  const counts = ctrl.activeTaskCounts;
  const isRunning = counts.running + counts.queued > 0;
  const engineHealth = useMemo(
    () => inspectEngineHealth(ctrl.plugin.settings),
    [
      ctrl.plugin.settings.engineMode,
      ctrl.plugin.settings.agyCliPath,
      ctrl.plugin.settings.apiBaseUrl,
      ctrl.plugin.settings.apiModel,
      ctrl.plugin.settings.apiKey,
      ctrl.version
    ]
  );

  const hasError = counts.error > 0 || !engineHealth.healthy;
  const unreadCount = ctrl.unreadTaskNoticeCount;
  const hasNotice = unreadCount > 0 || hasError;

  const qGuide = activeQuestion ? ctrl.getSpokenGuide(activeQuestion.id) : null;
  const hint = useMemo(
    () => buildNonSpoilerHint(qGuide, activeQuestion),
    [qGuide, activeQuestion]
  );
  const rankedAmmo = useMemo(
    () => (activeQuestion ? ctrl.getRankedProjectAmmo(activeQuestion, 2) : []),
    [activeQuestion?.id, ctrl.version]
  );
  const hasUnverifiedAmmo = rankedAmmo.some((r) => r.card.hasUnverified);

  const bufferLines = useMemo(() => {
    const vaultLines = ctrl.plugin.spokenGuideBundle.l2BufferLines;
    if (Array.isArray(vaultLines) && vaultLines.length > 0) {
      return vaultLines.slice(0, 5);
    }
    return BUILTIN_L2_BUFFER_LINES.slice(0, 5);
  }, [ctrl.plugin.spokenGuideBundle.l2BufferLines]);

  const orbClasses = [
    "jhua-fab-orb",
    isRunning ? "is-running" : "",
    hasNotice ? "has-notice" : "",
    hasError ? "has-error" : ""
  ]
    .filter(Boolean)
    .join(" ");

  const ariaLabel = open
    ? "收起 AI 教练助手 (Esc)"
    : "打开 AI 教练助手 (Ctrl+K)";

  const showBadgeCount = unreadCount > 0 ? unreadCount : 0;
  const [panelMounted, setPanelMounted] = useState(open);
  const [panelVisible, setPanelVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setPanelMounted(true);
      const raf = window.requestAnimationFrame(() => setPanelVisible(true));
      return () => window.cancelAnimationFrame(raf);
    }
    setPanelVisible(false);
    const timer = window.setTimeout(() => setPanelMounted(false), 260);
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <>
      {panelMounted && (
        <section
          id="cd-ai-coach-panel"
          className="cd-coach-panel"
          data-open={panelVisible ? "true" : "false"}
          role="dialog"
          aria-label="AI 教练助手"
        >
          <div className="cd-coach-panel-head">
            <div className="cd-row-gap-xs">
              <Sparkles size={15} className="cd-color-accent" />
              <span className="cd-coach-panel-title">AI 教练速查助手</span>
              {isRunning && (
                <Badge variant="default" className="cd-mono cd-tabular">
                  批改中 {counts.running}
                </Badge>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="关闭 AI 教练助手"
              title="关闭 (Esc)"
              onClick={onClose}
            >
              <X size={14} />
            </Button>
          </div>

          <div className="cd-coach-panel-body">
            {/* Section A: Lightweight Context Chips */}
            <div className="cd-coach-section">
              <div className="cd-coach-sec-label">当前上下文</div>
              <div className="cd-coach-chips">
                <Badge variant="secondary">{activeTabLabel}</Badge>
                {activeQuestion ? (
                  <>
                    {activeTabLabel !== "刷题工作台" && (
                      <Badge variant="outline">刷题台当前题</Badge>
                    )}
                    <Badge variant="default" className="cd-mono cd-tabular">
                      {activeQuestion.id}
                    </Badge>
                    <Badge variant="outline">{activeQuestion.track}</Badge>
                    <MasteryBadge mastery={activeMastery} />
                  </>
                ) : (
                  <Badge variant="outline">未选定题目</Badge>
                )}
                <Badge variant="outline">
                  {activeLanguageMode === "en-l2" ? "L2 英语" : "中文口述"}
                </Badge>
                {hasUnverifiedAmmo && (
                  <Badge variant="amber">待核实</Badge>
                )}
              </div>
            </div>

            {/* Section B: Non-Spoiler Opening Hint (Default Collapsed) */}
            <div className="cd-coach-section">
              <button
                type="button"
                className="cd-coach-collapse-btn"
                aria-expanded={hintOpen}
                aria-controls="cd-coach-hint-body"
                onClick={() => setHintOpen((v) => !v)}
              >
                <span className="cd-row-gap-xs">
                  <span
                    className="jhua-chevron"
                    data-open={hintOpen ? "true" : "false"}
                  >
                    <ChevronRight size={13} />
                  </span>
                  <Lightbulb size={13} className="cd-color-accent" />
                  <span>不剧透破题提示</span>
                </span>
                <span className="cd-muted-xs cd-mono cd-tabular">
                  {hint.suggestedDuration}
                </span>
              </button>

              <SmoothCollapse id="cd-coach-hint-body" open={hintOpen}>
                <div className="cd-coach-hint-box" data-testid="coach-hint-box">
                  <div className="cd-coach-hint-line">
                    <span className="cd-coach-hint-lbl">破题骨架</span>
                    <span>{hint.oneLiner}</span>
                  </div>
                  {hint.pitfallGuard && (
                    <div className="cd-coach-hint-line">
                      <span className="cd-coach-hint-lbl">防雷提醒</span>
                      <span>{hint.pitfallGuard}</span>
                    </div>
                  )}
                  {hint.ammoHint && (
                    <div className="cd-coach-hint-line">
                      <span className="cd-coach-hint-lbl">弹药线索</span>
                      <span>{hint.ammoHint}</span>
                    </div>
                  )}
                  {!hint.hasDedicated && (
                    <div className="cd-muted-xs">
                      通用提示：先给判断，再举真实项目动作，最后补诚实边界。
                    </div>
                  )}
                </div>
              </SmoothCollapse>
            </div>

            {/* Section C: L2 Survival Buffer Phrases */}
            <div className="cd-coach-section">
              <div className="cd-row-between">
                <span className="cd-coach-sec-label">L2 救命缓冲短句</span>
                <span className="cd-muted-xs cd-mono cd-tabular">
                  {bufferLines.length} 句
                </span>
              </div>
              <div className="cd-coach-phrase-list">
                {bufferLines.map((line) => {
                  const fb =
                    phraseFeedback?.index === line.index
                      ? phraseFeedback
                      : null;
                  return (
                    <div key={line.index} className="cd-coach-phrase-item">
                      <div className="cd-coach-phrase-en">{line.en}</div>
                      {line.zh && <div className="cd-muted-xs">{line.zh}</div>}
                      <div className="cd-coach-phrase-actions">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`复制第 ${line.index} 条缓冲句`}
                          title="复制此句"
                          onClick={async () => {
                            const r = await copySafe(line.en);
                            setPhraseFeedback({
                              index: line.index,
                              kind: r.ok ? "ok" : "warn",
                              text: r.msg
                            });
                          }}
                        >
                          {fb?.kind === "ok" && fb.text === "已复制" ? (
                            <Check size={12} />
                          ) : (
                            <Copy size={12} />
                          )}
                          复制
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`插入第 ${line.index} 条缓冲句到草稿`}
                          title="无损追加到当前作答草稿"
                          onClick={() => {
                            const res = onInsertL2Phrase(line.en);
                            setPhraseFeedback({
                              index: line.index,
                              kind: res.ok ? "ok" : "warn",
                              text: res.message
                            });
                          }}
                        >
                          <FilePlus2 size={12} />
                          插入草稿
                        </Button>
                        {fb && (
                          <span
                            className={
                              fb.kind === "ok"
                                ? "cd-coach-fb-ok"
                                : "cd-coach-fb-warn"
                            }
                          >
                            {fb.text}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section D: Explicit Engine Health & Manual Switch (ZERO Silent Fallback!) */}
            <div className="cd-coach-section">
              <div className="cd-row-between">
                <span className="cd-coach-sec-label">评分引擎状态</span>
                <Badge variant={engineHealth.healthy ? "green" : "red"}>
                  {engineHealth.mode === "agy-cli" ? "AGY CLI" : "LLM API"} ·{" "}
                  {engineHealth.badgeLabel}
                </Badge>
              </div>

              <div
                className={`cd-coach-health-card ${
                  engineHealth.healthy ? "is-healthy" : "is-error"
                }`}
                role={engineHealth.healthy ? "status" : "alert"}
                data-testid="coach-engine-health"
              >
                <div className="cd-coach-health-reason">
                  {engineHealth.healthy ? (
                    <Sparkles size={13} className="cd-shrink-0 cd-color-green" />
                  ) : (
                    <ShieldAlert
                      size={14}
                      className="cd-shrink-0 cd-color-red"
                    />
                  )}
                  <span>{engineHealth.reason}</span>
                </div>
                {engineHealth.fixHint && (
                  <div className="cd-coach-health-fix">
                    <AlertTriangle size={12} className="cd-shrink-0" />
                    <span>{engineHealth.fixHint}</span>
                  </div>
                )}
                <div className="cd-coach-health-actions">
                  <Button
                    type="button"
                    variant={engineHealth.healthy ? "outline" : "default"}
                    size="sm"
                    onClick={() =>
                      void ctrl.setEngineModeExplicit(engineHealth.canSwitchTo)
                    }
                  >
                    <ArrowRightLeft size={12} />
                    {engineHealth.switchLabel}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onOpenSettings}
                  >
                    <Settings size={12} />
                    打开设置
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <button
        ref={orbButtonRef}
        type="button"
        className={orbClasses}
        aria-label={ariaLabel}
        title={ariaLabel}
        aria-expanded={open}
        aria-controls="cd-ai-coach-panel"
        onClick={onToggle}
      >
        <Bot size={20} />
        {showBadgeCount > 0 && (
          <span
            className={`cd-orb-badge cd-mono cd-tabular ${
              hasError ? "is-error" : "is-clean"
            }`}
          >
            {showBadgeCount > 99 ? "99+" : showBadgeCount}
          </span>
        )}
      </button>
    </>
  );
};
