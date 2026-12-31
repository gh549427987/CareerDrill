import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Crosshair,
  Languages,
  Play,
  Sparkles,
  Trash2
} from "lucide-react";
import { copyTextSafely } from "../dailySprint";
import {
  buildJdPrepPack,
  formatJdPrepMarkdown,
  JD_MAX_LENGTH,
  JD_PRESETS
} from "../jdPrep";
import type { DrillController } from "../state";
import {
  Badge,
  Button,
  Card,
  CardContent
} from "./primitives";
import { MasteryBadge, useController } from "./shared";
import { SmoothCollapse } from "./SmoothCollapse";

export interface JdPrepPanelProps {
  ctrl: DrillController;
  onJumpToStudio: () => void;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  jdText?: string;
  onJdTextChange?: (next: string) => void;
  activePresetId?: string | null;
  onActivePresetIdChange?: (next: string | null) => void;
}

export const JdPrepPanel: React.FC<JdPrepPanelProps> = ({
  ctrl,
  onJumpToStudio,
  open: controlledOpen,
  onOpenChange,
  jdText: controlledJdText,
  onJdTextChange,
  activePresetId: controlledPresetId,
  onActivePresetIdChange
}) => {
  useController(ctrl);

  const [innerOpen, setInnerOpen] = useState(false);
  const [innerJdText, setInnerJdText] = useState("");
  const [innerActivePresetId, setInnerActivePresetId] = useState<string | null>(
    null
  );
  const open = controlledOpen ?? innerOpen;
  const setOpen = (next: boolean) => {
    setInnerOpen(next);
    onOpenChange?.(next);
  };
  const jdText = controlledJdText ?? innerJdText;
  const setJdText = (next: string) => {
    setInnerJdText(next);
    onJdTextChange?.(next);
  };
  const activePresetId =
    controlledPresetId !== undefined ? controlledPresetId : innerActivePresetId;
  const setActivePresetId = (next: string | null) => {
    setInnerActivePresetId(next);
    onActivePresetIdChange?.(next);
  };

  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">(
    "idle"
  );
  const [copyErrorMsg, setCopyErrorMsg] = useState("");
  const [loadErrorMsg, setLoadErrorMsg] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const pack = useMemo(
    () =>
      buildJdPrepPack({
        jdText,
        questions: ctrl.plugin.questions,
        progressMap: ctrl.plugin.progressStore.items,
        ammoCards: ctrl.plugin.projectAmmoBundle.cards,
        guidesById: ctrl.plugin.spokenGuideBundle.guidesById,
        l2BufferLines: ctrl.plugin.spokenGuideBundle.l2BufferLines
      }),
    [
      jdText,
      ctrl.plugin.questions,
      ctrl.plugin.progressStore.items,
      ctrl.plugin.projectAmmoBundle.cards,
      ctrl.plugin.spokenGuideBundle.guidesById,
      ctrl.plugin.spokenGuideBundle.l2BufferLines,
      ctrl.version
    ]
  );

  const handleApplyPreset = (presetId: string, text: string) => {
    setActivePresetId(presetId);
    setJdText(text);
    setLoadErrorMsg(null);
    setOpen(true);
  };

  const handleClear = () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setActivePresetId(null);
    setJdText("");
    setLoadErrorMsg(null);
    setCopyState("idle");
    setCopyErrorMsg("");
  };

  const handleLoadIntoStudio = () => {
    if (pack.questions.length === 0) return;
    const loaded = ctrl.loadQuestionsForRemediation(
      pack.questions.map((item) => item.question.id),
      "JD 定向突击"
    );
    if (loaded === 0) {
      setLoadErrorMsg("当前题库中未找到匹配题目，无法装入精练台");
      return;
    }
    setLoadErrorMsg(null);
    onJumpToStudio();
  };

  const handleCopyMarkdown = async () => {
    if (pack.questions.length === 0) return;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const md = formatJdPrepMarkdown(pack);
    const res = await copyTextSafely(md);
    if (res.ok) {
      setCopyState("copied");
      setCopyErrorMsg("");
      copyTimerRef.current = window.setTimeout(() => {
        setCopyState("idle");
        copyTimerRef.current = null;
      }, 2500);
    } else {
      setCopyState("error");
      setCopyErrorMsg("复制失败，当前环境禁止剪贴板写入，请重试或手动复制");
    }
  };

  const panelId = "cd-jd-prep-collapse";

  return (
    <Card className="cd-jd-card" data-testid="jd-prep-panel">
      <CardContent className="cd-jd-shell">
        <div className="cd-jd-header">
          <button
            type="button"
            className="cd-jd-toggle-btn"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
          >
            <Crosshair size={15} className="cd-color-accent cd-shrink-0" />
            <span className="cd-jd-title">投前 48h · 目标 JD 定向突击包</span>
            <Badge variant="outline" className="cd-mono cd-tabular">
              离线 0 LLM
            </Badge>
            {!pack.isEmptyInput && (
              <Badge variant="default" className="cd-mono cd-tabular">
                已配 {pack.questions.length} 题
              </Badge>
            )}
            <ChevronDown
              size={15}
              className={`cd-collapse-chevron ${open ? "is-open" : ""}`}
              aria-hidden="true"
            />
          </button>

          <div className="cd-jd-header-presets">
            {JD_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant={activePresetId === preset.id ? "secondary" : "outline"}
                onClick={() => handleApplyPreset(preset.id, preset.jdText)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </div>

        <SmoothCollapse id={panelId} open={open}>
          <div className="cd-jd-body">
            {/* JD Paste Area */}
            <div className="cd-stack-xs">
              <div className="cd-row-between cd-wrap cd-gap-xs">
                <span className="cd-muted-xs">
                  粘贴任意中/英/混排岗位 JD，本地词边界匹配（不调用 LLM、不上传外部）
                </span>
                <div className="cd-row-gap-xs">
                  <span
                    className={`cd-muted-xs cd-mono cd-tabular ${
                      pack.wasTruncated ? "cd-color-amber" : ""
                    }`}
                    data-testid="jd-char-count"
                  >
                    {jdText.length} / {JD_MAX_LENGTH} 字符
                    {pack.wasTruncated ? "（已截断）" : ""}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={!jdText}
                    onClick={handleClear}
                  >
                    <Trash2 size={12} /> 清空
                  </Button>
                </div>
              </div>
              <textarea
                className="cd-textarea cd-jd-textarea"
                aria-label="目标岗位 JD 粘贴区"
                placeholder="粘贴目标公司岗位 JD，或点击上方 Track B / Track D 示例预设一键生成 48h 突击包……"
                value={jdText}
                onChange={(e) => {
                  setActivePresetId(null);
                  setJdText(e.target.value);
                  setLoadErrorMsg(null);
                }}
              />
            </div>

            {/* Honest Fallback Notices */}
            {pack.fallbackNotes.length > 0 && (
              <div className="cd-jd-notice" role="note">
                {pack.fallbackNotes.join("；")}
              </div>
            )}

            {!pack.isEmptyInput && (
              <div className="cd-stack-md">
                {/* Track Weights + Deduped Keywords */}
                <div className="cd-jd-meta-row">
                  <div className="cd-row-gap-xs cd-wrap">
                    <span className="cd-jd-sub-label">赛道权重</span>
                    {pack.trackWeights.length === 0 ? (
                      <Badge variant="outline">无直接赛道命中</Badge>
                    ) : (
                      pack.trackWeights.map((tw) => (
                        <Badge
                          key={tw.key}
                          variant="default"
                          className="cd-mono cd-tabular"
                          data-testid={`jd-track-pill-${tw.key}`}
                        >
                          {tw.label} · {tw.score}
                        </Badge>
                      ))
                    )}
                  </div>

                  {pack.matchedKeywords.length > 0 && (
                    <div className="cd-row-gap-xs cd-wrap">
                      <span className="cd-jd-sub-label">
                        命中关键词（
                        <span className="cd-mono cd-tabular">
                          {pack.matchedKeywords.length}
                        </span>
                        ）
                      </span>
                      {pack.matchedKeywords.map((kw) => (
                        <span key={kw} className="cd-jd-kw-chip">
                          {kw}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* 8-Question Pack Preview */}
                <div className="cd-stack-xs">
                  <div className="cd-jd-sub-label">
                    定向突击真题（
                    <span className="cd-mono cd-tabular">
                      {pack.questions.length}
                    </span>
                    ）· 按薄弱度 Red → Yellow → Unseen → Green 排序
                  </div>
                  {pack.questions.length === 0 ? (
                    <div className="cd-muted-xs">当前题库为空，暂无题目可装入。</div>
                  ) : (
                    <div
                      className="cd-jd-q-grid"
                      data-testid="jd-question-list"
                    >
                      {pack.questions.map((item) => (
                        <div
                          key={item.question.id}
                          className={`cd-jd-q-item is-${item.mastery}`}
                        >
                          <div className="cd-row-between cd-gap-xs cd-wrap">
                            <div className="cd-row-gap-xs">
                              <span className="cd-mono cd-tabular cd-bold">
                                {item.question.id}
                              </span>
                              <MasteryBadge mastery={item.mastery} />
                            </div>
                            <Badge
                              variant={item.isFallback ? "amber" : "outline"}
                              className="cd-jd-micro-badge"
                            >
                              {item.isFallback
                                ? "回退补位"
                                : item.matchedTerms.slice(0, 2).join(" / ")}
                            </Badge>
                          </div>
                          <div className="cd-jd-q-text">
                            {item.question.question}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Top 3 Non-doNotCite Ammo + 2 L2 Lines */}
                <div className="cd-two-col">
                  <div className="cd-jd-box">
                    <div className="cd-row-between cd-gap-xs">
                      <span className="cd-jd-sub-label">
                        <Sparkles size={12} /> 主推项目弹药（Top{" "}
                        <span className="cd-mono cd-tabular">
                          {pack.ammoCards.length}
                        </span>
                        ）
                      </span>
                      <span className="cd-muted-xs">已硬过滤 doNotCite</span>
                    </div>
                    {pack.ammoCards.length === 0 ? (
                      <div className="cd-muted-xs">
                        暂无匹配的非 doNotCite 项目弹药卡。
                      </div>
                    ) : (
                      <div
                        className="cd-stack-xs"
                        data-testid="jd-ammo-list"
                      >
                        {pack.ammoCards.map((item) => (
                          <div
                            key={item.card.id}
                            className="cd-jd-ammo-item"
                            data-ammo-donotcite={String(item.card.doNotCite)}
                          >
                            <div className="cd-row-gap-xs cd-wrap">
                              <strong className="cd-jd-ammo-title">
                                {item.card.title}
                              </strong>
                              <Badge
                                variant={
                                  item.card.tier === "S" ? "green" : "secondary"
                                }
                              >
                                {item.card.tierBadgeLabel}
                              </Badge>
                              {item.card.hasUnverified && (
                                <Badge variant="amber">待核实</Badge>
                              )}
                            </div>
                            {item.matchReasons.length > 0 && (
                              <div className="cd-muted-xs">
                                {item.matchReasons.join(" · ")}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="cd-jd-box">
                    <span className="cd-jd-sub-label">
                      <Languages size={12} /> L2 英语开场 / 缓冲句（
                      <span className="cd-mono cd-tabular">
                        {pack.l2Lines.length}
                      </span>
                      ）
                    </span>
                    <div className="cd-stack-xs" data-testid="jd-l2-list">
                      {pack.l2Lines.map((line, idx) => (
                        <div key={idx} className="cd-jd-l2-item">
                          <div className="cd-row-gap-xs cd-wrap">
                            <Badge variant="outline">{line.usageLabel}</Badge>
                          </div>
                          <div className="cd-jd-l2-en">{line.en}</div>
                          <div className="cd-muted-xs">{line.zh}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Action Row */}
                <div className="cd-row-gap-sm cd-wrap">
                  <Button
                    type="button"
                    size="sm"
                    disabled={pack.questions.length === 0}
                    onClick={handleLoadIntoStudio}
                  >
                    <Play size={13} />
                    一键装入精练台开刷（
                    <span className="cd-mono cd-tabular">
                      {pack.questions.length}
                    </span>{" "}
                    题）
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pack.questions.length === 0}
                    onClick={() => void handleCopyMarkdown()}
                  >
                    {copyState === "copied" ? (
                      <Check size={13} />
                    ) : (
                      <Copy size={13} />
                    )}
                    {copyState === "copied"
                      ? "已复制 48h 清单"
                      : "复制 48h 备战清单 Markdown"}
                  </Button>
                </div>

                {copyState === "copied" && (
                  <div
                    className="cd-copy-feedback is-ok"
                    role="status"
                    aria-live="polite"
                  >
                    <CheckCircle2 size={13} /> 已复制 48h 备战清单 Markdown 到剪贴板
                  </div>
                )}
                {copyState === "error" && (
                  <div className="cd-copy-feedback is-error" role="alert">
                    <AlertCircle size={13} /> {copyErrorMsg}
                  </div>
                )}
                {loadErrorMsg && (
                  <div className="cd-copy-feedback is-error" role="alert">
                    <AlertCircle size={13} /> {loadErrorMsg}
                  </div>
                )}
              </div>
            )}
          </div>
        </SmoothCollapse>
      </CardContent>
    </Card>
  );
};
