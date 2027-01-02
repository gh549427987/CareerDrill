import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles
} from "lucide-react";
import { clampStepIndex } from "../learnLabTypes";
import { formatSectionLabel } from "../parser";
import type { DrillController } from "../state";
import { LearnDiagramView } from "./LearnLabEngines";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CollapsibleSectionCard,
  CustomSelect
} from "./primitives";
import { useController } from "./shared";

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

export const LearnLabTab: React.FC<{
  ctrl: DrillController;
  onJumpToStudio?: (qid: string) => void;
}> = ({ ctrl, onJumpToStudio }) => {
  useController(ctrl);
  const questions = ctrl.plugin.questions;

  const sections = useMemo(
    () => Array.from(new Set(questions.map((q) => q.section))),
    [questions]
  );
  const defaultSection = useMemo(
    () => sections.find((s) => /Track\s*B/i.test(s)) ?? "ALL",
    [sections]
  );

  const [sectionFilter, setSectionFilter] = useState<string>(defaultSection);
  const [search, setSearch] = useState("");
  const [activeQid, setActiveQid] = useState<string>(() => {
    const firstB =
      questions.find((q) => q.id === "Q-046") ??
      questions.find((q) => /Track\s*B/i.test(q.section)) ??
      questions[0];
    return firstB?.id ?? "";
  });
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [autoPlay, setAutoPlay] = useState<boolean>(() => !prefersReducedMotion());

  const sectionOptions = useMemo(
    () => [
      { value: "ALL", label: `全部模块（${questions.length}）` },
      ...sections.map((s) => ({ value: s, label: formatSectionLabel(s) }))
    ],
    [questions.length, sections]
  );

  const filteredQuestions = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return questions.filter((q) => {
      if (sectionFilter !== "ALL" && q.section !== sectionFilter) return false;
      if (!kw) return true;
      return (
        q.id.toLowerCase().includes(kw) ||
        q.question.toLowerCase().includes(kw) ||
        q.track.toLowerCase().includes(kw)
      );
    });
  }, [questions, sectionFilter, search]);

  useEffect(() => {
    if (
      filteredQuestions.length > 0 &&
      !filteredQuestions.some((q) => q.id === activeQid)
    ) {
      setActiveQid(filteredQuestions[0].id);
    }
  }, [filteredQuestions, activeQid]);

  const activeQuestion =
    questions.find((q) => q.id === activeQid) ?? filteredQuestions[0] ?? null;

  // Consume navigation target jumped from StudioTab ("去学习工坊")
  useEffect(() => {
    const targetId = ctrl.learnTargetQid;
    if (!targetId) return;
    const targetQ = questions.find((q) => q.id === targetId);
    ctrl.setLearnTargetQuestion(null);
    if (!targetQ) return;
    setSearch("");
    if (sectionFilter !== "ALL" && sectionFilter !== targetQ.section) {
      setSectionFilter(targetQ.section);
    }
    setActiveQid(targetQ.id);
    window.requestAnimationFrame(() => {
      const el = document.querySelector(`[data-learn-qid="${targetQ.id}"]`);
      if (el && typeof (el as HTMLElement).scrollIntoView === "function") {
        (el as HTMLElement).scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });
  }, [ctrl.learnTargetQid, questions, sectionFilter]);
  const activeSpec = activeQuestion
    ? ctrl.getLearnLabSpec(activeQuestion.id)
    : null;
  const activeProgress = activeQuestion
    ? ctrl.getLearnProgress(activeQuestion.id)
    : null;

  // Reset walkthrough step when changing question
  useEffect(() => {
    setStepIdx(0);
  }, [activeQuestion?.id]);

  // Gentle auto-walkthrough through diagram phases when enabled
  useEffect(() => {
    if (!autoPlay || !activeSpec || activeSpec.steps.length <= 1) return;
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % activeSpec.steps.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [autoPlay, activeSpec?.questionId, activeSpec?.steps.length]);

  const masteredCount = useMemo(
    () =>
      filteredQuestions.filter(
        (q) => ctrl.getLearnProgress(q.id)?.status === "mastered"
      ).length,
    [filteredQuestions, ctrl.version]
  );
  const pct =
    filteredQuestions.length > 0
      ? Math.round((masteredCount / filteredQuestions.length) * 100)
      : 0;

  const isGenerating =
    activeQuestion !== null && ctrl.generatingLabQid === activeQuestion.id;

  const safeStepIdx = activeSpec ? clampStepIndex(activeSpec, stepIdx) : 0;
  const activeStep = activeSpec ? activeSpec.steps[safeStepIdx] : null;

  const handleSelectStep = (idx: number) => {
    setStepIdx(idx);
    setAutoPlay(false);
  };

  return (
    <div className="cd-learn-shell">
      {/* Left Independent Concept Deck */}
      <aside className="cd-learn-deck-col">
        <Card className="cd-learn-deck-card">
          <CardHeader className="cd-stack-sm">
            <div className="cd-row-between">
              <CardTitle className="cd-row-gap-xs">
                <BookOpen size={16} /> 原理图解目录
              </CardTitle>
              <Badge variant="outline" className="cd-mono cd-tabular">
                {masteredCount} / {filteredQuestions.length}
              </Badge>
            </div>
            <div
              className="cd-learn-progress-track"
              aria-label={`学习进度 ${pct}%`}
            >
              <div
                className="cd-learn-progress-fill"
                style={{ width: `${pct}%` }}
              />
            </div>
            <CustomSelect
              value={sectionFilter}
              options={sectionOptions}
              onChange={setSectionFilter}
              ariaLabel="筛选学习模块"
            />
            <div className="cd-search-box">
              <Search size={14} className="cd-search-icon" />
              <input
                className="cd-search-input"
                placeholder="搜索题号 / 关键词…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </CardHeader>
          <div className="cd-learn-deck-list" role="list">
            {filteredQuestions.map((q) => {
              const spec = ctrl.getLearnLabSpec(q.id);
              const prog = ctrl.getLearnProgress(q.id);
              const mastered = prog?.status === "mastered";
              const isActive = q.id === activeQuestion?.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  role="listitem"
                  data-learn-qid={q.id}
                  className={`cd-learn-deck-item ${isActive ? "is-active" : ""} ${
                    mastered ? "is-mastered" : ""
                  }`}
                  onClick={() => setActiveQid(q.id)}
                >
                  <div className="cd-row-between">
                    <span className="cd-mono cd-tabular cd-bold">{q.id}</span>
                    <span className="cd-row-gap-xs">
                      {spec ? (
                        <Badge
                          variant={
                            spec.source === "builtin" ? "secondary" : "amber"
                          }
                          className="cd-bank-micro-badge"
                        >
                          {spec.source === "builtin" ? "图解" : "AI图解"}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="cd-bank-micro-badge"
                        >
                          待生成
                        </Badge>
                      )}
                      {mastered && (
                        <CheckCircle2 size={14} className="cd-lab-icon-ok" />
                      )}
                    </span>
                  </div>
                  <div className="cd-learn-deck-q">{q.question}</div>
                </button>
              );
            })}
          </div>
        </Card>
      </aside>

      {/* Right Calm Visual Concept Reader */}
      <section className="cd-learn-stage-col">
        {!activeQuestion ? (
          <Card>
            <CardContent className="cd-empty-state">暂无匹配题目</CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardHeader className="cd-stack-sm">
                <div className="cd-row-between cd-wrap">
                  <div className="cd-row-gap-xs cd-wrap">
                    <Badge variant="default" className="cd-mono cd-tabular">
                      {activeQuestion.id}
                    </Badge>
                    <Badge variant="outline">{activeQuestion.track}</Badge>
                    <Badge variant="outline">{activeQuestion.level}</Badge>
                    {activeProgress?.status === "mastered" && (
                      <Badge variant="green">已学懂</Badge>
                    )}
                  </div>
                  <div className="cd-row-gap-xs cd-wrap">
                    {activeSpec?.source === "ai-cached" && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isGenerating}
                        data-testid="learn-regenerate-btn"
                        title="结合最新 OB 知识库文档重新生成本题原理图解"
                        onClick={() =>
                          void ctrl.generateAndCacheLearnLab(activeQuestion)
                        }
                      >
                        {isGenerating ? (
                          <Loader2 size={13} className="cd-spin" />
                        ) : (
                          <RefreshCw size={13} />
                        )}
                        重新生成
                      </Button>
                    )}
                    {onJumpToStudio && (
                      <Button
                        variant="outline"
                        size="sm"
                        data-testid="learn-jump-studio-btn"
                        onClick={() => onJumpToStudio(activeQuestion.id)}
                      >
                        去刷这题 <ArrowRight size={13} />
                      </Button>
                    )}
                    <Button
                      variant={
                        activeProgress?.status === "mastered"
                          ? "outline"
                          : "default"
                      }
                      size="sm"
                      onClick={() =>
                        void ctrl.setLearnProgress(
                          activeQuestion.id,
                          activeProgress?.status === "mastered"
                            ? "learning"
                            : "mastered"
                        )
                      }
                    >
                      <CheckCircle2 size={13} />
                      {activeProgress?.status === "mastered"
                        ? "取消已学懂"
                        : "标记已学懂"}
                    </Button>
                  </div>
                </div>
                <CardTitle className="cd-q-headline">
                  {activeQuestion.question}
                </CardTitle>
              </CardHeader>

              <CardContent className="cd-stack-md">
                {activeSpec ? (
                  <>
                    {/* Everyday Plain-Language Analogy */}
                    <div className="cd-learn-analogy">
                      <div className="cd-learn-analogy-icon" aria-hidden="true">
                        <Lightbulb size={18} />
                      </div>
                      <div className="cd-learn-analogy-body">
                        <div className="cd-learn-analogy-lbl">
                          一句话通俗理解
                        </div>
                        <p className="cd-learn-analogy-txt">
                          {activeSpec.analogy}
                        </p>
                      </div>
                    </div>

                    {/* Animated Principle Diagram Frame */}
                    <div className="cd-learn-diagram-frame">
                      <div className="cd-learn-diagram-head">
                        <div className="cd-row-gap-xs cd-wrap">
                          <span className="cd-bold">{activeSpec.title}</span>
                          {activeSpec.sourceDocs && activeSpec.sourceDocs.length > 0 && (
                            <Badge
                              variant="outline"
                              title={`参考来源：${activeSpec.sourceDocs.join("、")}`}
                            >
                              依据 OB 库：{activeSpec.sourceDocs[0]}
                              {activeSpec.sourceDocs.length > 1
                                ? ` 等 ${activeSpec.sourceDocs.length} 份`
                                : ""}
                            </Badge>
                          )}
                        </div>
                        <button
                          type="button"
                          className={`cd-learn-play-btn ${
                            autoPlay ? "is-playing" : ""
                          }`}
                          onClick={() => setAutoPlay((v) => !v)}
                          aria-label={autoPlay ? "暂停自动演示" : "开启自动演示"}
                        >
                          {autoPlay ? <Pause size={12} /> : <Play size={12} />}
                          <span>{autoPlay ? "自动演示中" : "已暂停"}</span>
                        </button>
                      </div>

                      <LearnDiagramView
                        spec={activeSpec}
                        activeStepIndex={safeStepIdx}
                      />

                      {/* Walkthrough Step Pills */}
                      <div
                        className="cd-learn-steps-bar"
                        role="tablist"
                        aria-label="原理分步讲解"
                      >
                        {activeSpec.steps.map((st, idx) => (
                          <button
                            key={st.id}
                            type="button"
                            role="tab"
                            aria-selected={idx === safeStepIdx}
                            className={`cd-learn-step-pill ${
                              idx === safeStepIdx ? "is-active" : ""
                            }`}
                            onClick={() => handleSelectStep(idx)}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      {activeStep && (
                        <div
                          className={`cd-learn-step-caption is-${
                            activeStep.tone ?? "accent"
                          }`}
                          role="status"
                        >
                          {activeStep.caption}
                        </div>
                      )}
                    </div>

                    {/* Key Facts Row */}
                    {activeSpec.keyFacts.length > 0 && (
                      <div className="cd-learn-facts-grid">
                        {activeSpec.keyFacts.map((fact) => (
                          <div
                            key={fact.label}
                            className={`cd-learn-fact-tile is-${
                              fact.tone ?? "accent"
                            }`}
                          >
                            <span className="cd-learn-fact-lbl">
                              {fact.label}
                            </span>
                            <span className="cd-mono cd-tabular cd-learn-fact-val">
                              {fact.value}
                            </span>
                            {fact.note && (
                              <span className="cd-learn-fact-note">
                                {fact.note}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Open Plain-Language Teaching Sections */}
                    <div className="cd-learn-sections">
                      {activeSpec.sections.map((sec) => (
                        <article
                          key={sec.heading}
                          className="cd-learn-section-card"
                        >
                          <div className="cd-row-between cd-wrap">
                            <h3 className="cd-learn-sec-title">{sec.heading}</h3>
                            {sec.badge && (
                              <Badge variant="outline">{sec.badge}</Badge>
                            )}
                          </div>
                          <p className="cd-learn-sec-body">{sec.body}</p>
                          {sec.bullets && sec.bullets.length > 0 && (
                            <ul className="cd-learn-sec-bullets">
                              {sec.bullets.map((b, i) => (
                                <li key={i}>{b}</li>
                              ))}
                            </ul>
                          )}
                        </article>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="cd-lab-empty-gen">
                    <Sparkles size={22} className="cd-color-accent" />
                    <div className="cd-bold">这道题还没有可视化原理图解</div>
                    <div className="cd-muted-xs">
                      调用当前评分引擎生成一次动画原理图与通俗讲解，自动缓存到本地，之后永久离线秒开。
                    </div>
                    {ctrl.labGenerateError && (
                      <div className="cd-lab-diagnosis is-error" role="alert">
                        <div className="cd-row-gap-xs cd-bold">
                          <AlertTriangle size={14} /> 生成失败
                        </div>
                        <div className="cd-lab-diag-detail">
                          {ctrl.labGenerateError}
                        </div>
                      </div>
                    )}
                    <Button
                      disabled={isGenerating}
                      onClick={() =>
                        void ctrl.generateAndCacheLearnLab(activeQuestion)
                      }
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 size={14} className="cd-spin" /> 正在生成并缓存…
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} /> AI 生成本题原理图解
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {activeSpec && activeSpec.interviewTips.length > 0 && (
              <CollapsibleSectionCard
                id={`cd-learn-tips-${activeQuestion.id}`}
                title="面试答题要点与项目锚点"
                defaultOpen={false}
              >
                <ul className="cd-lab-takeaways">
                  {activeSpec.interviewTips.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </CollapsibleSectionCard>
            )}
          </>
        )}
      </section>
    </div>
  );
};
