import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  Globe,
  Languages,
  Loader2,
  MessageSquareQuote,
  Search,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  Volume2,
  VolumeX
} from "lucide-react";
import { speakEnglishText, stopEnglishSpeech } from "../tts";
import { buildAskAiPrompt } from "./aiCoachHelpers";
import { MAX_ROUNDS_PER_SLOT } from "../engine";
import {
  L2_DURATION_TARGETS,
  L2_FRAME_CATEGORIES,
  estimateL2SpeakingDuration,
  extractL2CueCards,
  filterL2Deck,
  getL2SentenceFrames,
  insertL2PhraseNonDestructive,
  isQ086ToQ100Question,
  splitL2Sentences,
  type L2DeckFilter,
  type L2DurationTargetSec,
  type L2FrameCategory,
  type L2MasteryFilter,
  type L2PracticeStep
} from "../englishL2Coach";
import { isCtrlOrMetaEnter } from "../shortcuts";
import { getMastery } from "../sm2";
import type { DrillController } from "../state";
import type { DrillQuestion } from "../types";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "./primitives";
import { EvalFeedbackCard, MasteryBadge, useController } from "./shared";
import { SmoothCollapse } from "./SmoothCollapse";

const DECK_FILTER_OPTIONS: ReadonlyArray<{ id: L2DeckFilter; label: string }> = [
  { id: "all", label: "全部 L2 训练池" },
  { id: "q086-q100", label: "外企行为面 Q-086~Q-100" },
  { id: "track-b", label: "Track B · XR/硬件英文" },
  { id: "track-d", label: "Track D · AI Agent 英文" }
];

const MASTERY_FILTER_OPTIONS: ReadonlyArray<{
  id: L2MasteryFilter;
  label: string;
}> = [
  { id: "all", label: "全部" },
  { id: "red", label: "红题优先" },
  { id: "yellow", label: "黄题巩固" },
  { id: "unseen", label: "未刷" }
];

const PRACTICE_STEPS: ReadonlyArray<{
  id: L2PracticeStep;
  stepNum: string;
  label: string;
  shortDesc: string;
}> = [
  {
    id: "bilingual",
    stepNum: "1",
    label: "双语拆句对照",
    shortDesc: "短句与中文对照"
  },
  {
    id: "cue-cards",
    stepNum: "2",
    label: "关键词盲说",
    shortDesc: "仅看线索脱稿讲"
  },
  {
    id: "blind",
    stepNum: "3",
    label: "全盲自由作答",
    shortDesc: "零提示实战开口"
  }
];

async function copyTextSafe(
  text: string
): Promise<{ ok: boolean; message: string }> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(text);
      return { ok: true, message: "已复制" };
    }
    return {
      ok: false,
      message: "当前环境不支持自动复制，请选中文本按 Ctrl+C"
    };
  } catch {
    return {
      ok: false,
      message: "当前环境不支持自动复制，请选中文本按 Ctrl+C"
    };
  }
}

export const EnglishL2Tab: React.FC<{ ctrl: DrillController }> = ({ ctrl }) => {
  useController(ctrl);

  const [deckFilter, setDeckFilter] = useState<L2DeckFilter>("all");
  const [masteryFilter, setMasteryFilter] = useState<L2MasteryFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>("");
  const [step, setStep] = useState<L2PracticeStep>("bilingual");
  const [targetSec, setTargetSec] = useState<L2DurationTargetSec>(60);
  const [framesOpen, setFramesOpen] = useState(false);
  const [frameCategory, setFrameCategory] =
    useState<L2FrameCategory>("survival-buffer");
  const [peekIndex, setPeekIndex] = useState<number | null>(null);
  const [phraseFeedback, setPhraseFeedback] = useState<{
    id: string;
    kind: "ok" | "warn";
    text: string;
  } | null>(null);
  const [draftNotice, setDraftNotice] = useState<{
    text: string;
    canUndo: boolean;
  } | null>(null);
  const [ttsRate, setTtsRate] = useState<0.8 | 0.95 | 1.1>(0.95);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  useEffect(() => () => stopEnglishSpeech(), []);

  const handleToggleSpeak = (key: string, text: string) => {
    if (speakingKey === key) {
      stopEnglishSpeech();
      setSpeakingKey(null);
      setTtsNotice(null);
      return;
    }
    setTtsNotice(null);
    const ok = speakEnglishText(text, {
      rate: ttsRate,
      onStart: () => setSpeakingKey(key),
      onEnd: () => setSpeakingKey((cur) => (cur === key ? null : cur)),
      onError: (msg) => {
        setSpeakingKey(null);
        setTtsNotice(msg);
      }
    });
    if (ok) {
      setSpeakingKey(key);
    }
  };
  const [copyNote, setCopyNote] = useState<string>("");

  const feedbackTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const questions = ctrl.plugin.questions;
  const progressItems = ctrl.plugin.progressStore.items;

  const filteredDeck = useMemo(
    () =>
      filterL2Deck(
        questions,
        progressItems,
        deckFilter,
        masteryFilter,
        search
      ),
    [questions, progressItems, deckFilter, masteryFilter, search, ctrl.version]
  );

  // Keep selected question valid inside filteredDeck (prefer Q-087 if available on first load)
  useEffect(() => {
    if (filteredDeck.length === 0) {
      if (selectedQuestionId !== "") setSelectedQuestionId("");
      return;
    }
    if (filteredDeck.some((q) => q.id === selectedQuestionId)) return;
    const preferred =
      filteredDeck.find((q) => q.id === "Q-087") ??
      filteredDeck.find((q) => isQ086ToQ100Question(q)) ??
      filteredDeck[0];
    setSelectedQuestionId(preferred.id);
  }, [filteredDeck, selectedQuestionId]);

  // Reset ephemeral per-question hints when switching cards
  useEffect(() => {
    setPeekIndex(null);
    setDraftNotice(null);
    setCopyNote("");
  }, [selectedQuestionId]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activeIndex = useMemo(
    () => filteredDeck.findIndex((q) => q.id === selectedQuestionId),
    [filteredDeck, selectedQuestionId]
  );
  const activeQuestion: DrillQuestion | null =
    activeIndex >= 0 ? filteredDeck[activeIndex] : filteredDeck[0] ?? null;

  useEffect(() => {
    stopEnglishSpeech();
    setSpeakingKey(null);
    setTtsNotice(null);
  }, [activeQuestion?.id]);

  const activeGuide = activeQuestion
    ? ctrl.getSpokenGuide(activeQuestion.id)
    : null;
  const activeRankedAmmo = useMemo(
    () => (activeQuestion ? ctrl.getRankedProjectAmmo(activeQuestion, 2) : []),
    [activeQuestion?.id, ctrl.version, ctrl.plugin.projectAmmoBundle.cards.length]
  );
  const linkedAmmoWithHook = useMemo(
    () =>
      activeRankedAmmo.find(
        (r) =>
          !r.card.doNotCite &&
          typeof r.card.englishHook === "string" &&
          r.card.englishHook.trim().length > 0
      )?.card ?? null,
    [activeRankedAmmo]
  );

  const cueData = useMemo(
    () =>
      activeQuestion
        ? extractL2CueCards(activeQuestion, activeGuide, linkedAmmoWithHook)
        : null,
    [activeQuestion, activeGuide, linkedAmmoWithHook]
  );

  const allFrames = useMemo(
    () => getL2SentenceFrames(ctrl.plugin.spokenGuideBundle.l2BufferLines),
    [ctrl.plugin.spokenGuideBundle.l2BufferLines]
  );
  const bufferSource = useMemo(
    () =>
      allFrames.find((f) => f.category === "survival-buffer")?.source ??
      "builtin",
    [allFrames]
  );
  const visibleFrames = useMemo(
    () => allFrames.filter((f) => f.category === frameCategory),
    [allFrames, frameCategory]
  );

  const activeSlot = activeQuestion
    ? ctrl.sessionSlots.find((s) => s.question.id === activeQuestion.id) ?? null
    : null;
  const activeDraft = activeQuestion
    ? ctrl.l2DraftsByQid[activeQuestion.id] ?? ""
    : "";
  const activeUndo = activeQuestion
    ? ctrl.l2UndoByQid[activeQuestion.id] ?? null
    : null;
  const hasUnreplacedPlaceholder = useMemo(
    () => /\[[^\]]{2,}\]/.test(activeDraft),
    [activeDraft]
  );

  const duration = useMemo(
    () => estimateL2SpeakingDuration(activeDraft, targetSec),
    [activeDraft, targetSec]
  );

  const isPending = Boolean(
    activeSlot &&
      (activeSlot.status === "queued" || activeSlot.status === "grading")
  );
  const reservedRounds = activeSlot
    ? ctrl.getSlotReservedRoundCount(activeSlot, "studio")
    : 0;
  const isAtRoundCap = reservedRounds >= MAX_ROUNDS_PER_SLOT;

  const setTransientPhraseFeedback = (
    id: string,
    kind: "ok" | "warn",
    text: string
  ) => {
    setPhraseFeedback({ id, kind, text });
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setPhraseFeedback((prev) => (prev?.id === id ? null : prev));
    }, 2200);
  };

  const setDraftForQuestion = (questionId: string, nextVal: string) => {
    ctrl.setL2Draft(questionId, nextVal);
  };

  const handleCopyPhrase = async (id: string, text: string) => {
    const res = await copyTextSafe(text);
    setTransientPhraseFeedback(id, res.ok ? "ok" : "warn", res.message);
    if (!res.ok) {
      setCopyNote(res.message);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopyNote(""), 4000);
    } else {
      setCopyNote("");
    }
  };

  const handleInsertPhrase = (id: string, phrase: string) => {
    if (!activeQuestion) return;
    const res = insertL2PhraseNonDestructive(activeDraft, phrase);
    if (!res.applied) {
      if (res.reason === "duplicate") {
        setTransientPhraseFeedback(id, "warn", "草稿已包含此句，未重复插入");
        setDraftNotice({ text: "草稿已包含此句，未重复插入", canUndo: false });
      }
      return;
    }
    ctrl.setL2UndoDraft(activeQuestion.id, res.prevDraft);
    setDraftForQuestion(activeQuestion.id, res.nextDraft);
    setTransientPhraseFeedback(id, "ok", "已插入草稿");
    setDraftNotice({ text: "已插入草稿", canUndo: true });
  };

  const handleUndoDraft = () => {
    if (!activeQuestion || activeUndo === null) return;
    setDraftForQuestion(activeQuestion.id, activeUndo);
    ctrl.setL2UndoDraft(activeQuestion.id, null);
    setDraftNotice({ text: "已撤销上次插入", canUndo: false });
  };

  const handleSubmitL2 = () => {
    if (!activeQuestion) return;
    if (isPending || isAtRoundCap) return;
    const cleaned = activeDraft.trim();
    if (!cleaned) {
      setDraftNotice({ text: "请先写下或口述转写你的英文回答", canUndo: false });
      return;
    }
    ctrl.loadQuestion(activeQuestion);
    ctrl.setSlotDraft(activeQuestion.id, activeDraft);
    ctrl.submitSlot(activeQuestion.id, false, false, "en-l2");
    setDraftNotice({ text: "已按 L2 实用英语标准送入后台评分", canUndo: false });
  };

  const handleSubmitL2Ref = useRef(handleSubmitL2);
  handleSubmitL2Ref.current = handleSubmitL2;

  useEffect(() => {
    const onSubmitL2 = () => handleSubmitL2Ref.current();
    document.addEventListener("career-drill:submit-english-l2", onSubmitL2);
    return () =>
      document.removeEventListener(
        "career-drill:submit-english-l2",
        onSubmitL2
      );
  }, []);

  const handlePrevCard = () => {
    if (filteredDeck.length === 0) return;
    const nextIdx =
      activeIndex <= 0 ? filteredDeck.length - 1 : activeIndex - 1;
    setSelectedQuestionId(filteredDeck[nextIdx].id);
  };

  const handleNextCard = () => {
    if (filteredDeck.length === 0) return;
    const nextIdx =
      activeIndex < 0 || activeIndex >= filteredDeck.length - 1
        ? 0
        : activeIndex + 1;
    setSelectedQuestionId(filteredDeck[nextIdx].id);
  };

  const bandBadgeVariant =
    duration.band === "sweet"
      ? "green"
      : duration.band === "short" || duration.band === "long"
      ? "amber"
      : duration.band === "over"
      ? "red"
      : "outline";

  const showBilingual = step === "bilingual";
  const showCueCards = step === "bilingual" || step === "cue-cards";

  const bilingualCollapseId = `cd-l2-bilingual-${activeQuestion?.id ?? "none"}`;
  const cueCollapseId = `cd-l2-cues-${activeQuestion?.id ?? "none"}`;
  const framesCollapseId = "cd-l2-frames-drawer";

  return (
    <div className="cd-l2-shell pb-24" data-testid="english-l2-tab">
      {/* Left Filterable Deck */}
      <aside className="cd-l2-deck-col" aria-label="外企 L2 练习题卡池">
        <Card className="cd-l2-deck-card">
          <CardHeader className="cd-stack-sm">
            <div className="cd-row-between cd-wrap">
              <CardTitle className="cd-row-gap-xs">
                <Languages size={16} /> L2 练习卡池
              </CardTitle>
              <Badge variant="outline" className="cd-mono cd-tabular">
                {filteredDeck.length} 题
              </Badge>
            </div>
            <div className="cd-search-box">
              <Search size={14} className="cd-search-icon" />
              <input
                className="cd-search-input"
                aria-label="搜索外企 L2 练习题"
                placeholder="搜题号 / 题干 / 关键词…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div
              className="cd-l2-filter-stack"
              role="group"
              aria-label="赛道筛选"
            >
              {DECK_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={deckFilter === opt.id}
                  className={`cd-filter-pill ${
                    deckFilter === opt.id ? "is-active" : ""
                  }`}
                  onClick={() => setDeckFilter(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div
              className="cd-row-gap-xs cd-wrap"
              role="group"
              aria-label="掌握度筛选"
            >
              {MASTERY_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={masteryFilter === opt.id}
                  className={`cd-filter-pill cd-l2-mastery-pill ${
                    masteryFilter === opt.id ? "is-active" : ""
                  }`}
                  onClick={() => setMasteryFilter(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="cd-l2-deck-list">
            {filteredDeck.length === 0 ? (
              <div className="cd-empty-state">
                当前筛选下没有题目，试试切回「全部 L2 训练池」。
              </div>
            ) : (
              filteredDeck.map((item) => {
                const isSelected = activeQuestion?.id === item.id;
                const m = getMastery(progressItems, item.id);
                const g = ctrl.getSpokenGuide(item.id);
                const hasDedicated = Boolean(
                  g && splitL2Sentences(g.l2English).length > 0
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isSelected}
                    className={`cd-l2-deck-item jhua-clickable-card ${
                      isSelected ? "is-active" : ""
                    }`}
                    onClick={() => setSelectedQuestionId(item.id)}
                  >
                    <div className="cd-row-between cd-gap-xs">
                      <span className="cd-mono cd-tabular cd-bold cd-l2-qid">
                        {item.id}
                      </span>
                      <div className="cd-row-gap-xs cd-wrap">
                        <MasteryBadge mastery={m} />
                        <Badge variant={hasDedicated ? "default" : "outline"}>
                          {hasDedicated ? "专属 L2" : "兜底练习"}
                        </Badge>
                      </div>
                    </div>
                    <div className="cd-l2-deck-stem">{item.question}</div>
                    <div className="cd-l2-deck-meta cd-mono cd-tabular">
                      <span>{item.track}</span>
                      <span>·</span>
                      <span>{item.level}</span>
                      {g?.suggestedDuration && (
                        <>
                          <span>·</span>
                          <span>{g.suggestedDuration}</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>
      </aside>

      {/* Right Practice Studio */}
      <section className="cd-l2-studio-col" aria-label="外企 L2 渐进口语特训区">
        {!activeQuestion || !cueData ? (
          <Card>
            <CardContent className="cd-empty-state">
              请在左侧选择一道题目开始 L2 实用英语特训。
            </CardContent>
          </Card>
        ) : (
          <>
            {/* 1. Question Header & 3-Step Progressive Mode */}
            <Card>
              <CardHeader className="cd-stack-sm">
                <div className="cd-row-between cd-wrap cd-gap-sm">
                  <div className="cd-row-gap-xs cd-wrap">
                    <Badge variant="default" className="cd-mono cd-tabular">
                      {activeQuestion.id}
                    </Badge>
                    <Badge variant="secondary">{activeQuestion.track}</Badge>
                    <Badge variant="outline" className="cd-mono cd-tabular">
                      {activeQuestion.level}
                    </Badge>
                    <MasteryBadge
                      mastery={getMastery(progressItems, activeQuestion.id)}
                    />
                    <Badge
                      variant={cueData.hasDedicatedL2 ? "green" : "amber"}
                    >
                      {cueData.hasDedicatedL2
                        ? "专属 L2 范文"
                        : cueData.sourceLabel === "project-ammo"
                        ? "弹药钩子兜底"
                        : "通用句式兜底"}
                    </Badge>
                  </div>

                  <div className="cd-row-gap-xs">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="上一题"
                      title="上一题"
                      onClick={handlePrevCard}
                    >
                      <ChevronLeft size={14} /> 上一题
                    </Button>
                    <span className="cd-muted-xs cd-mono cd-tabular">
                      {activeIndex + 1}/{filteredDeck.length}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="下一题"
                      title="下一题"
                      onClick={handleNextCard}
                    >
                      下一题 <ChevronRight size={14} />
                    </Button>
                  </div>
                </div>

                <h2 className="cd-l2-question-title">
                  {activeQuestion.question}
                </h2>
                <p className="cd-muted-xs">
                  L2 实用口语定位：主谓宾短句、高频词、每句说完停半秒；不要求雅思/GRE 高级词汇。
                </p>

                {/* 3-Step Progressive Speaking Mode Segmented Control */}
                <div
                  className="cd-l2-steps"
                  role="tablist"
                  aria-label="三步渐进口语模式"
                >
                  {PRACTICE_STEPS.map((s) => {
                    const active = step === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-l2-step={s.id}
                        className={`cd-l2-step-btn ${active ? "is-active" : ""}`}
                        onClick={() => {
                          setStep(s.id);
                          setPeekIndex(null);
                        }}
                      >
                        <span className="cd-l2-step-num cd-mono cd-tabular">
                          {s.stepNum}
                        </span>
                        <span className="cd-l2-step-text">
                          <span className="cd-l2-step-label">{s.label}</span>
                          <span className="cd-l2-step-desc">{s.shortDesc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </CardHeader>

              <CardContent className="cd-stack-sm">
                {/* Honest Fallback Notice for Track B/D lacking dedicated L2 paragraph */}
                {cueData.fallbackNotice && (
                  <div
                    className="cd-l2-fallback-notice"
                    role="status"
                    data-testid="l2-fallback-notice"
                  >
                    <AlertCircle size={14} className="cd-shrink-0" />
                    <span>{cueData.fallbackNotice}</span>
                  </div>
                )}

                {/* Collapsible Section A: Full Bilingual Sentence Breakdown */}
                <div className="cd-l2-collapse-box">
                  <button
                    type="button"
                    className="cd-l2-collapse-trigger"
                    aria-expanded={showBilingual}
                    aria-controls={bilingualCollapseId}
                    onClick={() =>
                      setStep((prev) =>
                        prev === "bilingual" ? "cue-cards" : "bilingual"
                      )
                    }
                  >
                    <span className="cd-row-gap-xs">
                      <span
                        className="cd-collapse-chevron"
                        data-open={showBilingual ? "true" : "false"}
                      >
                        <ChevronRight size={14} />
                      </span>
                      <BookOpenCheck size={14} />
                      <span>
                        {cueData.hasDedicatedL2
                          ? "双语逐句拆解（L2 范文）"
                          : "参考起手句式拆解（兜底）"}
                      </span>
                      <Badge variant="outline" className="cd-mono cd-tabular">
                        {cueData.bilingualLines.length} 句
                      </Badge>
                    </span>
                    <span className="cd-muted-xs cd-row-gap-xs">
                      {showBilingual ? (
                        <>
                          <EyeOff size={13} /> 收起范文练习盲说
                        </>
                      ) : (
                        <>
                          <Eye size={13} /> 展开双语拆句
                        </>
                      )}
                    </span>
                  </button>
                  <SmoothCollapse id={bilingualCollapseId} open={showBilingual}>
                    <div
                      className="cd-l2-sentences"
                      data-testid="l2-bilingual-lines"
                    >
                      {cueData.bilingualLines.length > 0 && (
                        <div className="cd-l2-tts-bar" data-testid="l2-tts-bar">
                          <div className="cd-row-gap-xs cd-wrap">
                            <Button
                              type="button"
                              variant={speakingKey === "full" ? "secondary" : "outline"}
                              size="sm"
                              className={`cd-l2-tts-btn ${
                                speakingKey === "full" ? "is-speaking" : ""
                              }`}
                              data-testid="l2-tts-full-btn"
                              onClick={() =>
                                handleToggleSpeak(
                                  "full",
                                  cueData.bilingualLines.map((l) => l.en).join(" ")
                                )
                              }
                            >
                              {speakingKey === "full" ? (
                                <VolumeX size={13} />
                              ) : (
                                <Volume2 size={13} />
                              )}
                              {speakingKey === "full" ? "停止朗读" : "朗读整段"}
                            </Button>
                            <div className="cd-seg-group" role="group" aria-label="朗读语速">
                              {([0.8, 0.95, 1.1] as const).map((r) => (
                                <button
                                  key={r}
                                  type="button"
                                  aria-pressed={ttsRate === r}
                                  className={`cd-seg-pill cd-mono cd-tabular ${
                                    ttsRate === r ? "is-active" : ""
                                  }`}
                                  onClick={() => setTtsRate(r)}
                                >
                                  {r}x
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="cd-row-gap-xs cd-wrap">
                            {ttsNotice && (
                              <span className="cd-muted-xs" role="status">
                                {ttsNotice}
                              </span>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                void handleCopyPhrase(
                                  "ask-ai-en",
                                  buildAskAiPrompt(activeQuestion, {
                                    draft: activeDraft,
                                    language: "en-l2"
                                  })
                                )
                              }
                            >
                              {phraseFeedback?.id === "ask-ai-en" &&
                              phraseFeedback.kind === "ok" ? (
                                <Check size={12} />
                              ) : (
                                <Copy size={12} />
                              )}
                              复制问 AI
                            </Button>
                          </div>
                        </div>
                      )}
                      {cueData.bilingualLines.map((line) => (
                        <div key={line.index} className="cd-l2-sentence-row">
                          <div className="cd-l2-sentence-head">
                            <span className="cd-l2-sentence-idx cd-mono cd-tabular">
                              #{line.index}
                            </span>
                            <span className="cd-l2-sentence-en">{line.en}</span>
                            <div className="cd-l2-sentence-actions">
                              <span className="cd-muted-xs cd-mono cd-tabular">
                                {line.wordCount}w · {line.minSec}–{line.maxSec}s
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className={`cd-l2-tts-btn ${
                                  speakingKey === `sent-${line.index}`
                                    ? "is-speaking"
                                    : ""
                                }`}
                                title="TTS 朗读本句"
                                aria-label={`朗读第 ${line.index} 句`}
                                onClick={() =>
                                  handleToggleSpeak(`sent-${line.index}`, line.en)
                                }
                              >
                                {speakingKey === `sent-${line.index}` ? (
                                  <VolumeX size={12} />
                                ) : (
                                  <Volume2 size={12} />
                                )}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                title="复制此句"
                                aria-label={`复制第 ${line.index} 句`}
                                onClick={() =>
                                  void handleCopyPhrase(
                                    `sent-${line.index}`,
                                    line.en
                                  )
                                }
                              >
                                {phraseFeedback?.id === `sent-${line.index}` &&
                                phraseFeedback.kind === "ok" ? (
                                  <Check size={12} />
                                ) : (
                                  <Copy size={12} />
                                )}
                              </Button>
                            </div>
                          </div>
                          {line.zhHint && (
                            <div className="cd-l2-sentence-zh">
                              <span className="cd-l2-zh-tag">中文思路对应</span>
                              <span>{line.zhHint}</span>
                            </div>
                          )}
                        </div>
                      ))}

                      {!cueData.zhHintsAligned &&
                        cueData.standaloneZhHooks &&
                        (cueData.standaloneZhHooks.coreConclusion ||
                          cueData.standaloneZhHooks.actionHooks.length > 0) && (
                          <div
                            className="cd-l2-standalone-hooks"
                            data-testid="l2-standalone-zh-hooks"
                          >
                            <div className="cd-l2-standalone-head">
                              <span className="cd-l2-standalone-title">
                                中文思路与实战抓手
                              </span>
                              <span className="cd-muted-xs cd-mono cd-tabular">
                                {(cueData.standaloneZhHooks.coreConclusion
                                  ? 1
                                  : 0) +
                                  cueData.standaloneZhHooks.actionHooks
                                    .length}{" "}
                                条 · 独立对照，英文共{" "}
                                {cueData.bilingualLines.length}{" "}
                                句，避免按序错配
                              </span>
                            </div>
                            {cueData.standaloneZhHooks.coreConclusion && (
                              <div className="cd-l2-standalone-core">
                                <span className="cd-l2-zh-tag">核心结论</span>
                                <span>
                                  {cueData.standaloneZhHooks.coreConclusion}
                                </span>
                              </div>
                            )}
                            {cueData.standaloneZhHooks.actionHooks.length >
                              0 && (
                              <ol className="cd-l2-standalone-list">
                                {cueData.standaloneZhHooks.actionHooks.map(
                                  (hook, idx) => (
                                    <li
                                      key={idx}
                                      className="cd-l2-standalone-item"
                                    >
                                      <span className="cd-mono cd-tabular cd-l2-standalone-num">
                                        {idx + 1}.
                                      </span>
                                      <span>{hook}</span>
                                    </li>
                                  )
                                )}
                              </ol>
                            )}
                          </div>
                        )}
                    </div>
                  </SmoothCollapse>
                </div>

                {/* Collapsible Section B: Cue-Cards (Verbs / Metrics / Key Phrases) */}
                <div className="cd-l2-collapse-box">
                  <button
                    type="button"
                    className="cd-l2-collapse-trigger"
                    aria-expanded={showCueCards}
                    aria-controls={cueCollapseId}
                    onClick={() =>
                      setStep((prev) =>
                        prev === "blind" ? "cue-cards" : "blind"
                      )
                    }
                  >
                    <span className="cd-row-gap-xs">
                      <span
                        className="cd-collapse-chevron"
                        data-open={showCueCards ? "true" : "false"}
                      >
                        <ChevronRight size={14} />
                      </span>
                      <Sparkles size={14} />
                      <span>Cue-Cards 关键词提示（脱稿抓手）</span>
                    </span>
                    <span className="cd-muted-xs cd-row-gap-xs">
                      {showCueCards ? (
                        <>
                          <EyeOff size={13} /> 进入全盲收起
                        </>
                      ) : (
                        <>
                          <Eye size={13} /> 展开关键词提示
                        </>
                      )}
                    </span>
                  </button>
                  <SmoothCollapse id={cueCollapseId} open={showCueCards}>
                    <div className="cd-l2-cues" data-testid="l2-cue-cards">
                      <div className="cd-l2-cue-grid">
                        <div className="cd-l2-cue-group">
                          <div className="cd-l2-cue-label">
                            核心动词 ({cueData.keyVerbs.length})
                          </div>
                          <div className="cd-l2-chip-wrap">
                            {cueData.keyVerbs.length > 0 ? (
                              cueData.keyVerbs.map((v) => (
                                <Badge key={v} variant="outline">
                                  {v}
                                </Badge>
                              ))
                            ) : (
                              <span className="cd-muted-xs">暂无提取动词</span>
                            )}
                          </div>
                        </div>

                        <div className="cd-l2-cue-group">
                          <div className="cd-l2-cue-label">
                            真实数字 / 指标 ({cueData.keyMetrics.length})
                          </div>
                          <div className="cd-l2-chip-wrap">
                            {cueData.keyMetrics.length > 0 ? (
                              cueData.keyMetrics.map((m) => (
                                <Badge
                                  key={m}
                                  variant="green"
                                  className="cd-mono cd-tabular"
                                >
                                  {m}
                                </Badge>
                              ))
                            ) : (
                              <span className="cd-muted-xs">
                                原文无核实数字（切勿编造）
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="cd-l2-cue-group cd-l2-cue-group--wide">
                          <div className="cd-l2-cue-label">
                            高频短语 / 实体 ({cueData.keyPhrases.length})
                          </div>
                          <div className="cd-l2-chip-wrap">
                            {cueData.keyPhrases.length > 0 ? (
                              cueData.keyPhrases.map((p) => (
                                <Badge key={p} variant="secondary">
                                  {p}
                                </Badge>
                              ))
                            ) : (
                              <span className="cd-muted-xs">暂无短语提示</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* In cue-cards step, allow peeking 1 single sentence without spoiling the whole paragraph */}
                      {step === "cue-cards" &&
                        cueData.bilingualLines.length > 0 && (
                          <div className="cd-l2-peek-bar">
                            <span className="cd-muted-xs">
                              卡壳时可临时偷看 1 句：
                            </span>
                            <div className="cd-row-gap-xs cd-wrap">
                              {cueData.bilingualLines.map((line, idx) => {
                                const open = peekIndex === idx;
                                return (
                                  <button
                                    key={line.index}
                                    type="button"
                                    aria-pressed={open}
                                    className={`cd-filter-pill cd-mono cd-tabular ${
                                      open ? "is-active" : ""
                                    }`}
                                    onClick={() =>
                                      setPeekIndex(open ? null : idx)
                                    }
                                  >
                                    {open ? `收起 #${line.index}` : `偷看 #${line.index}`}
                                  </button>
                                );
                              })}
                            </div>
                            {peekIndex !== null &&
                              cueData.bilingualLines[peekIndex] && (
                                <div className="cd-l2-peek-text">
                                  {cueData.bilingualLines[peekIndex].en}
                                </div>
                              )}
                          </div>
                        )}
                    </div>
                  </SmoothCollapse>
                </div>
              </CardContent>
            </Card>

            {/* 2. Collapsible Sentence Frame Bank & 5 Survival Buffer Lines */}
            <Card>
              <button
                type="button"
                className="cd-l2-drawer-head"
                aria-expanded={framesOpen}
                aria-controls={framesCollapseId}
                onClick={() => setFramesOpen((v) => !v)}
              >
                <span className="cd-row-gap-xs cd-wrap">
                  <span
                    className="cd-collapse-chevron"
                    data-open={framesOpen ? "true" : "false"}
                  >
                    <ChevronRight size={15} />
                  </span>
                  <MessageSquareQuote size={16} />
                  <span className="cd-card-title">L2 句式库与救命缓冲句</span>
                  <Badge variant="outline" className="cd-mono cd-tabular">
                    {allFrames.length} 句
                  </Badge>
                  <Badge
                    variant={bufferSource === "vault" ? "green" : "secondary"}
                  >
                    {bufferSource === "vault"
                      ? "Vault 07-详解真源"
                      : "内建离线兜底"}
                  </Badge>
                </span>
                <span className="cd-muted-xs">
                  {framesOpen ? "收起" : "展开即插即用"}
                </span>
              </button>

              <SmoothCollapse id={framesCollapseId} open={framesOpen}>
                <CardContent className="cd-stack-sm cd-l2-drawer-body">
                  <div
                    className="cd-row-gap-xs cd-wrap"
                    role="group"
                    aria-label="L2 句式分类"
                  >
                    {L2_FRAME_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={frameCategory === cat.id}
                        className={`cd-filter-pill ${
                          frameCategory === cat.id ? "is-active" : ""
                        }`}
                        onClick={() => setFrameCategory(cat.id)}
                      >
                        {cat.labelZh}
                      </button>
                    ))}
                  </div>

                  {copyNote && (
                    <div
                      className="cd-l2-fallback-notice"
                      role="status"
                      data-testid="l2-copy-note"
                    >
                      <AlertCircle size={13} className="cd-shrink-0" />
                      <span>{copyNote}</span>
                    </div>
                  )}

                  <div className="cd-l2-frames-list">
                    {visibleFrames.map((frame) => {
                      const fb =
                        phraseFeedback?.id === frame.id ? phraseFeedback : null;
                      return (
                        <div key={frame.id} className="cd-l2-frame-item">
                          <div className="cd-l2-frame-copy-col">
                            <div className="cd-row-gap-xs cd-wrap">
                              <Badge variant="outline">{frame.labelZh}</Badge>
                              <span className="cd-l2-frame-en">{frame.en}</span>
                            </div>
                            <div className="cd-muted-xs">{frame.zh}</div>
                          </div>
                          <div className="cd-l2-frame-actions">
                            {fb && (
                              <Badge
                                variant={fb.kind === "ok" ? "green" : "amber"}
                                className="cd-l2-inline-fb"
                                role="status"
                              >
                                {fb.text}
                              </Badge>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                void handleCopyPhrase(frame.id, frame.en)
                              }
                            >
                              <Copy size={12} /> 复制
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                handleInsertPhrase(frame.id, frame.en)
                              }
                            >
                              <FilePlus2 size={12} /> 插入草稿
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </SmoothCollapse>
            </Card>

            {/* 3. Speaking Composer + Live 110-130 wpm Duration Bar */}
            <Card>
              <CardHeader className="cd-stack-sm">
                <div className="cd-row-between cd-wrap cd-gap-xs">
                  <CardTitle className="cd-row-gap-xs">
                    <Globe size={16} /> 英文口述作答
                  </CardTitle>
                  <Badge variant="default">en-l2 校准模式</Badge>
                </div>

                <div className="cd-row-between cd-wrap cd-gap-xs">
                  <div className="cd-row-gap-xs cd-wrap">
                    <Clock size={13} className="cd-muted-xs" />
                    <span className="cd-scaffold-label">目标时长</span>
                    <div
                      className="cd-seg-group"
                      role="group"
                      aria-label="L2 英文目标口述时长"
                    >
                      {L2_DURATION_TARGETS.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          aria-pressed={targetSec === sec}
                          className={`cd-seg-pill cd-mono cd-tabular ${
                            targetSec === sec ? "is-active" : ""
                          }`}
                          onClick={() => setTargetSec(sec)}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                    <Badge variant={bandBadgeVariant}>{duration.label}</Badge>
                  </div>

                  <div
                    className="cd-pacing-readout cd-mono cd-tabular"
                    data-testid="l2-wpm-readout"
                  >
                    <span>{duration.enWords} words</span>
                    {duration.zhChars > 0 && (
                      <>
                        <span className="cd-pacing-sep">·</span>
                        <span>中文 {duration.zhChars} 字</span>
                      </>
                    )}
                    <span className="cd-pacing-sep">·</span>
                    <span>
                      {duration.minSec}–{duration.maxSec}s（~{duration.estimatedSec}s / 目标 {targetSec}s）
                    </span>
                  </div>
                </div>

                <div
                  className="cd-pacing-track"
                  role="progressbar"
                  aria-label="L2 英文口述时长进度"
                  aria-valuemin={0}
                  aria-valuemax={targetSec}
                  aria-valuenow={Math.min(duration.estimatedSec, targetSec)}
                  aria-valuetext={`${duration.estimatedSec} 秒，${duration.label}`}
                >
                  <div
                    className={`cd-pacing-fill is-${duration.band}`}
                    style={{ width: `${duration.barPercent}%` }}
                  />
                </div>

                {duration.hasMixedLanguage && (
                  <div className="cd-muted-xs" role="status">
                    已检测到中英混排占位词，已安全按英文 110–130 wpm + 中文 200–240 字/分钟合计估算。
                  </div>
                )}
              </CardHeader>

              <CardContent className="cd-stack-sm">
                {isPending && (
                  <div className="cd-queue-banner">
                    <Loader2 size={14} className="cd-spin cd-color-accent" />
                    <span>
                      本题正在按 L2 实用英语标准后台评分（
                      {activeSlot?.status === "grading" ? "评分中" : "排队中"}
                      ），无需阻塞等待。
                    </span>
                  </div>
                )}

                {activeSlot?.status === "error" && activeSlot.errorMessage && (
                  <div className="cd-callout cd-callout--red">
                    <div className="cd-callout-title">
                      <AlertCircle size={14} /> 上次批改失败：
                      {activeSlot.errorMessage}
                    </div>
                  </div>
                )}

                {hasUnreplacedPlaceholder && (
                  <div
                    className="cd-l2-fallback-notice"
                    role="status"
                    data-testid="l2-placeholder-warning"
                  >
                    <AlertCircle size={13} className="cd-shrink-0" />
                    <span>
                      提示：草稿中仍包含未替换的方括号占位符（如{" "}
                      <code>[metric]</code>），建议替换为真实项目信息后再提交评分（不阻塞提交）。
                    </span>
                  </div>
                )}

                <textarea
                  className="cd-textarea cd-textarea--lg"
                  data-testid="l2-answer-textarea"
                  aria-label="外企 L2 英文口述作答输入框"
                  placeholder="Write short, clear spoken English sentences (e.g. First, the problem was... Then I checked...). Press Ctrl+Enter to grade with L2 rubric."
                  value={activeDraft}
                  onChange={(e) => {
                    setDraftForQuestion(activeQuestion.id, e.target.value);
                    if (draftNotice) setDraftNotice(null);
                  }}
                  onKeyDown={(e) => {
                    if (
                      isCtrlOrMetaEnter({
                        key: e.key,
                        code: e.code,
                        keyCode: e.keyCode,
                        ctrlKey: e.ctrlKey,
                        metaKey: e.metaKey,
                        altKey: e.altKey,
                        isComposing: e.nativeEvent.isComposing
                      })
                    ) {
                      e.preventDefault();
                      e.stopPropagation();
                      e.nativeEvent.stopImmediatePropagation();
                      handleSubmitL2();
                    }
                  }}
                />

                <div className="cd-row-between cd-wrap cd-gap-xs">
                  <div className="cd-row-gap-xs cd-wrap">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={!activeDraft}
                      onClick={() => {
                        setDraftForQuestion(activeQuestion.id, "");
                        ctrl.setL2UndoDraft(activeQuestion.id, null);
                        setDraftNotice(null);
                      }}
                    >
                      <Trash2 size={14} /> 清空
                    </Button>
                    {draftNotice && (
                      <Badge variant="outline" role="status">
                        {draftNotice.text}
                      </Badge>
                    )}
                    {activeUndo !== null && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleUndoDraft}
                      >
                        <Undo2 size={12} /> 撤销
                      </Button>
                    )}
                  </div>

                  <div className="cd-row-gap-xs cd-wrap">
                    {isAtRoundCap && (
                      <Badge variant="amber" className="cd-mono cd-tabular">
                        已完成 {MAX_ROUNDS_PER_SLOT}/{MAX_ROUNDS_PER_SLOT} 轮
                      </Badge>
                    )}
                    <Button
                      type="button"
                      disabled={isPending || isAtRoundCap}
                      onClick={handleSubmitL2}
                    >
                      <Send size={14} />
                      {isPending
                        ? "L2 评分中…"
                        : isAtRoundCap
                        ? "已达 3 轮上限"
                        : "按 L2 标准评分"}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 4. Evaluation Rounds (reuses EvalFeedbackCard with en-l2 follow-ups) */}
            {activeSlot &&
              activeSlot.evalRounds.map((evalRound, idx) => (
                <EvalFeedbackCard
                  key={`${activeQuestion.id}-l2-r${evalRound.round}-${idx}`}
                  ctrl={ctrl}
                  questionId={activeQuestion.id}
                  questionText={activeQuestion.question}
                  evalRound={evalRound}
                  followUpDraft={activeSlot.followUpDraft}
                  isLatestRound={idx === activeSlot.evalRounds.length - 1}
                  isFollowUpPending={isPending}
                  progress={progressItems[activeQuestion.id]}
                  totalRoundsCompleted={activeSlot.evalRounds.length}
                  onDraftFollowUp={(v) =>
                    ctrl.setSlotFollowUpDraft(activeQuestion.id, v)
                  }
                  onSubmitFollowUp={() =>
                    ctrl.submitSlot(activeQuestion.id, true, false, "en-l2")
                  }
                  onNextQuestion={handleNextCard}
                  onRetryQuestion={() => {
                    ctrl.setL2Draft(activeQuestion.id, "");
                    ctrl.setL2UndoDraft(activeQuestion.id, null);
                    ctrl.resetSlotChain(activeQuestion.id);
                  }}
                />
              ))}
          </>
        )}
      </section>
    </div>
  );
};
