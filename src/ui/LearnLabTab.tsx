import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Trophy
} from "lucide-react";
import { formatSectionLabel } from "../parser";
import {
  evaluateLabState,
  getDefaultControlValues,
  type LabControlValues
} from "../learnLabTypes";
import type { DrillController } from "../state";
import { LearnLabEngineView } from "./LearnLabEngines";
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

export const LearnLabTab: React.FC<{ ctrl: DrillController }> = ({ ctrl }) => {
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
    const firstB = questions.find((q) => q.id === "Q-046") ?? questions.find((q) => /Track\s*B/i.test(q.section)) ?? questions[0];
    return firstB?.id ?? "";
  });
  const [controlValuesByQid, setControlValuesByQid] = useState<
    Record<string, LabControlValues>
  >({});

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
  const activeSpec = activeQuestion
    ? ctrl.getLearnLabSpec(activeQuestion.id)
    : null;
  const activeProgress = activeQuestion
    ? ctrl.getLearnProgress(activeQuestion.id)
    : null;

  const activeValues = useMemo(() => {
    if (!activeSpec) return {};
    return (
      controlValuesByQid[activeSpec.questionId] ??
      getDefaultControlValues(activeSpec)
    );
  }, [activeSpec, controlValuesByQid]);

  const evaluation = useMemo(
    () => (activeSpec ? evaluateLabState(activeSpec, activeValues) : null),
    [activeSpec, activeValues]
  );

  useEffect(() => {
    if (
      activeQuestion &&
      evaluation?.challengeSolved &&
      activeProgress?.status !== "mastered"
    ) {
      void ctrl.setLearnProgress(activeQuestion.id, "mastered", true);
    }
  }, [
    activeQuestion?.id,
    evaluation?.challengeSolved,
    activeProgress?.status
  ]);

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

  const handleControlChange = (id: string, next: number | boolean | string) => {
    if (!activeSpec) return;
    setControlValuesByQid((prev) => ({
      ...prev,
      [activeSpec.questionId]: {
        ...(prev[activeSpec.questionId] ?? getDefaultControlValues(activeSpec)),
        [id]: next
      }
    }));
  };

  const handleReset = () => {
    if (!activeSpec) return;
    setControlValuesByQid((prev) => ({
      ...prev,
      [activeSpec.questionId]: getDefaultControlValues(activeSpec)
    }));
  };

  const isGenerating =
    activeQuestion !== null && ctrl.generatingLabQid === activeQuestion.id;

  return (
    <div className="cd-learn-shell">
      {/* Left Independent Course Deck */}
      <aside className="cd-learn-deck-col">
        <Card className="cd-learn-deck-card">
          <CardHeader className="cd-stack-sm">
            <div className="cd-row-between">
              <CardTitle className="cd-row-gap-xs">
                <FlaskConical size={16} /> 课程实验目录
              </CardTitle>
              <Badge variant="outline" className="cd-mono cd-tabular">
                {masteredCount} / {filteredQuestions.length}
              </Badge>
            </div>
            <div className="cd-learn-progress-track" aria-label={`学习进度 ${pct}%`}>
              <div className="cd-learn-progress-fill" style={{ width: `${pct}%` }} />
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
                          variant={spec.source === "builtin" ? "secondary" : "amber"}
                          className="cd-bank-micro-badge"
                        >
                          {spec.source === "builtin" ? "实验台" : "AI缓存"}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="cd-bank-micro-badge">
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

      {/* Right Interactive Lab Stage */}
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
                  <div className="cd-row-gap-xs">
                    {activeSpec && (
                      <Button variant="outline" size="sm" onClick={handleReset}>
                        <RotateCcw size={13} /> 重置实验
                      </Button>
                    )}
                    <Button
                      variant={activeProgress?.status === "mastered" ? "outline" : "default"}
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
                {activeSpec && evaluation ? (
                  <>
                    <div className="cd-lab-kpi-row">
                      {evaluation.metrics.map((m) => (
                        <div
                          key={m.label}
                          className={`cd-lab-kpi-tile is-${m.tone ?? "accent"}`}
                        >
                          <span className="cd-lab-kpi-lbl">{m.label}</span>
                          <span className="cd-mono cd-tabular cd-lab-kpi-val">
                            {m.value}
                          </span>
                        </div>
                      ))}
                    </div>

                    <LearnLabEngineView
                      spec={activeSpec}
                      values={activeValues}
                      onChange={handleControlChange}
                    />

                    <div
                      className={`cd-lab-diagnosis is-${evaluation.severity}`}
                      role="status"
                    >
                      <div className="cd-lab-diag-title">
                        {evaluation.headline}
                      </div>
                      <div className="cd-lab-diag-detail">
                        {evaluation.detail}
                      </div>
                    </div>

                    <div
                      className={`cd-lab-challenge ${
                        evaluation.challengeSolved ? "is-solved" : ""
                      }`}
                    >
                      <div className="cd-row-between cd-wrap">
                        <span className="cd-row-gap-xs cd-bold">
                          <Trophy size={15} /> {activeSpec.challenge.label}
                        </span>
                        <Badge variant={evaluation.challengeSolved ? "green" : "amber"}>
                          {evaluation.challengeSolved ? "已通关" : "待完成"}
                        </Badge>
                      </div>
                      <div className="cd-muted-xs">
                        {activeSpec.challenge.hint}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="cd-lab-empty-gen">
                    <Sparkles size={22} className="cd-color-accent" />
                    <div className="cd-bold">这道题还没有互动实验台</div>
                    <div className="cd-muted-xs">
                      调用当前评分引擎生成一次 JSON 实验台，自动缓存到本地，之后永久离线秒开。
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
                      onClick={() => void ctrl.generateAndCacheLearnLab(activeQuestion)}
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 size={14} className="cd-spin" /> 正在生成并缓存…
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} /> AI 生成本题互动实验台
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {activeSpec && activeSpec.takeaways.length > 0 && (
              <CollapsibleSectionCard
                id={`cd-learn-takeaways-${activeQuestion.id}`}
                title="核心原理与记忆锚点"
                defaultOpen={false}
              >
                <ul className="cd-lab-takeaways">
                  {activeSpec.takeaways.map((t, i) => (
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
