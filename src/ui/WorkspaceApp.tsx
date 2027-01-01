import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookMarked,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Flame,
  GitCompare,
  Globe,
  History,
  Keyboard,
  Languages,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shuffle,
  Target,
  Timer,
  Trash2,
  Zap
} from "lucide-react";
import {
  applyTwoSpaceTabIndent,
  detectQuestionArchetype,
  type QuestionArchetype
} from "../caseAndCodeScaffold";
import {
  buildActivityDays,
  buildDonutOption,
  buildModuleStackedBarOption,
  buildRadarOption,
  buildTrendOption,
  collectRecentTrendPoints,
  readChartThemeTokens,
  type ModuleStatRow
} from "../chartOptions";
import {
  extractHistoryDates,
  filterHistoryRecords,
  flattenDrillHistory
} from "../history";
import { buildQuestionMocItems } from "../moc";
import { ALT_TAB_ORDER, resolveShortcutAction } from "../shortcuts";
import { formatLocalDate, getMastery } from "../sm2";
import type { DrillController } from "../state";
import { computeStreakStats } from "../streakTracker";
import {
  normalizeUiThemePreset,
  type DrillAttempt,
  type Mastery,
  type PickMode,
  type UiThemePreset
} from "../types";
import { AiCoachOrb } from "./AiCoachOrb";
import { appendL2PhraseSafe } from "./aiCoachHelpers";
import { AnswerDiffPanel } from "./AnswerDiffPanel";
import { AttemptDetailView } from "./AttemptDetailView";
import { CaseCodeAssistBar } from "./CaseCodeAssistBar";
import {
  DailySprintAnalyticsBanner,
  DailySprintCard
} from "./DailySprintCard";
import { EChartBox } from "./EChartBox";
import { EnglishL2Tab } from "./EnglishL2Tab";
import { FollowUpChainBar } from "./FollowUpChainBar";
import { JdPrepPanel } from "./JdPrepPanel";
import { MockInterviewTab } from "./MockInterviewTab";
import { OralFrameworkDrawer } from "./OralFrameworkDrawer";
import { OralScaffoldBar } from "./OralScaffoldBar";
import { ProjectAmmoPanel } from "./ProjectAmmoPanel";
import { ShortcutCheatDialog } from "./ShortcutCheatDialog";
import {
  BlindHintCollapse,
  PostAnswerGuidePanel,
  RedRescueBanner
} from "./SpokenGuidePanel";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CustomSelect,
  ProgressBar,
  TabsBar
} from "./primitives";
import {
  EvalFeedbackCard,
  MasteryBadge,
  StopwatchPill,
  useController,
  useThemeSnapshot
} from "./shared";
import { TaskQueueDock } from "./TaskQueueDock";

type MainTab =
  | "studio"
  | "english"
  | "mock"
  | "history"
  | "bank"
  | "analytics"
  | "inbox";

const MAIN_TAB_LABELS: Record<MainTab, string> = {
  studio: "刷题工作台",
  english: "外企英语",
  mock: "模拟面试",
  history: "作答记录",
  bank: "题库总览",
  analytics: "数据仪表盘",
  inbox: "经验与校准"
};

const THEME_PRESET_OPTIONS: ReadonlyArray<{
  id: UiThemePreset;
  label: string;
  title: string;
}> = [
  { id: "porcelain", label: "瓷白", title: "Porcelain 极简瓷白（默认）" },
  { id: "sage", label: "暖纸", title: "Sage Paper 林间暖纸（适合长阅读）" },
  { id: "azure", label: "晴空", title: "Azure Lab 晴空实验室（适合仪表盘与模考）" }
];

const INBOX_FACT_CATEGORIES = [
  "工作经历细节",
  "项目排障案例",
  "架构与质量体系",
  "英文表达亮点"
];

export const WorkspaceApp: React.FC<{ ctrl: DrillController }> = ({ ctrl }) => {
  useController(ctrl);
  const appRef = useRef<HTMLDivElement | null>(null);
  const orbButtonRef = useRef<HTMLButtonElement | null>(null);
  const shortcutBtnRef = useRef<HTMLButtonElement | null>(null);
  const themePreset = normalizeUiThemePreset(ctrl.plugin.settings.uiThemePreset);
  const themeSnap = useThemeSnapshot(appRef);
  const isDark = themeSnap.isDark;
  const chartTokens = useMemo(
    () => readChartThemeTokens(appRef.current, themePreset, isDark),
    [themePreset, isDark, themeSnap.tokenSignature]
  );
  const [tab, setTab] = useState<MainTab>("studio");
  const [coachOrbOpen, setCoachOrbOpen] = useState(false);
  const [shortcutDialogOpen, setShortcutDialogOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [hintToggleSignal, setHintToggleSignal] = useState(0);
  const [search, setSearch] = useState("");
  const [masteryFilter, setMasteryFilter] = useState<"ALL" | Mastery>("ALL");
  const [bankSection, setBankSection] = useState("ALL");
  const [bankExtraFilter, setBankExtraFilter] = useState<"ALL" | "rescue" | "l2">("ALL");
  // Lifted JD Prep state so jumping to Studio and returning preserves pasted JD & pack
  const [jdPanelOpen, setJdPanelOpen] = useState(false);
  const [jdText, setJdText] = useState("");
  const [jdActivePresetId, setJdActivePresetId] = useState<string | null>(null);
  const [showQRules, setShowQRules] = useState(false);
  const [showFrameworkDrawer, setShowFrameworkDrawer] = useState(false);
  const [showFloatingSwitcher, setShowFloatingSwitcher] = useState(false);
  const [activeMocId, setActiveMocId] = useState("anchor-question");
  const [diffTarget, setDiffTarget] = useState<{
    questionId: string;
    questionText: string;
    attempts: DrillAttempt[];
  } | null>(null);

  // History Review Tab state
  const [historySearch, setHistorySearch] = useState("");
  const [historyVerdict, setHistoryVerdict] = useState<
    "ALL" | "green" | "yellow" | "red"
  >("ALL");
  const [historyDate, setHistoryDate] = useState<string>("ALL");
  const [historyOnlyFollowUp, setHistoryOnlyFollowUp] = useState(false);
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<
    Record<string, boolean>
  >({});

  // Manual Experience Form state (Inbox Tab)
  const [manualInboxOpen, setManualInboxOpen] = useState(false);
  const [manualInboxQid, setManualInboxQid] = useState("MANUAL");
  const [manualInboxCategory, setManualInboxCategory] = useState(
    INBOX_FACT_CATEGORIES[0]
  );
  const [manualInboxSummary, setManualInboxSummary] = useState("");
  const [manualInboxQuote, setManualInboxQuote] = useState("");
  const [savingManualInbox, setSavingManualInbox] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stepperRef = useRef<HTMLDivElement | null>(null);
  const historyDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const prevSlotKeyRef = useRef<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);

  // Stage 10 (Wave 2): per-question Case Design & Code-Tear assist state
  const [monospaceEnabled, setMonospaceEnabled] = useState(false);
  const [tabIndentEnabled, setTabIndentEnabled] = useState(false);
  const [assistNotice, setAssistNotice] = useState("");

  const questions = ctrl.plugin.questions;
  const items = ctrl.plugin.progressStore.items;
  const pendingFacts = ctrl.plugin.factInbox.items.filter(
    (f) => f.status === "pending"
  );
  const approvedCount = ctrl.plugin.factInbox.items.filter(
    (f) => f.status === "approved"
  ).length;
  const allSoftRules = ctrl.plugin.rubricOverrides.rules;

  const sections = useMemo(
    () => Array.from(new Set(questions.map((q) => q.section))),
    [questions]
  );

  const stats = useMemo(() => {
    const today = formatLocalDate(new Date());
    let green = 0,
      yellow = 0,
      red = 0,
      unseen = 0,
      due = 0,
      sum = 0,
      done = 0,
      totalAttempts = 0;

    const map = new Map<string, ModuleStatRow & { sum: number; done: number }>();

    for (const q of questions) {
      const m = getMastery(items, q.id);
      if (m === "green") green++;
      else if (m === "yellow") yellow++;
      else if (m === "red") red++;
      else unseen++;

      const p = items[q.id];
      if (p && p.nextReviewDate <= today) due++;
      if (p && p.attemptsCount > 0) {
        done++;
        sum += p.lastScore;
        totalAttempts += p.attemptsCount;
      }

      const row = map.get(q.section) ?? {
        label: q.section,
        total: 0,
        green: 0,
        yellow: 0,
        red: 0,
        unseen: 0,
        avgScore: null,
        sum: 0,
        done: 0
      };
      row.total++;
      if (m === "green") row.green++;
      else if (m === "yellow") row.yellow++;
      else if (m === "red") row.red++;
      else row.unseen++;
      if (p && p.attemptsCount > 0) {
        row.done++;
        row.sum += p.lastScore;
        row.avgScore = row.sum / row.done;
      }
      map.set(q.section, row);
    }

    return {
      total: questions.length,
      green,
      yellow,
      red,
      unseen,
      due,
      done,
      avg: done > 0 ? sum / done : null,
      totalAttempts,
      moduleRows: Array.from(map.values())
    };
  }, [questions, items, ctrl.version]);

  const filteredBank = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return questions.filter((q) => {
      if (bankSection !== "ALL" && q.section !== bankSection) return false;
      const m = getMastery(items, q.id);
      if (masteryFilter !== "ALL" && m !== masteryFilter) return false;
      if (bankExtraFilter === "rescue" && !ctrl.hasRescueAlert(q.id)) return false;
      if (bankExtraFilter === "l2" && !ctrl.hasL2Guide(q.id)) return false;
      if (!kw) return true;
      return (
        q.id.toLowerCase().includes(kw) ||
        q.question.toLowerCase().includes(kw) ||
        q.track.toLowerCase().includes(kw) ||
        q.section.toLowerCase().includes(kw)
      );
    });
  }, [questions, items, search, masteryFilter, bankSection, bankExtraFilter, ctrl.version]);

  const slot = ctrl.currentSlot;
  const q = slot?.question ?? null;
  const qProg = q ? items[q.id] : undefined;
  const qMastery: Mastery = q ? getMastery(items, q.id) : "unseen";
  const qSoftRules = q ? ctrl.getApplicableSoftRules(q.id) : [];
  const qGuide = q ? ctrl.getSpokenGuide(q.id) : null;
  const qDiagnostic = q ? ctrl.getDiagnostic(q.id) : null;
  const qRankedAmmo = useMemo(
    () => (q ? ctrl.getRankedProjectAmmo(q, 3) : []),
    [q?.id, ctrl.version, ctrl.plugin.projectAmmoBundle.cards.length]
  );
  const isPostSubmit = Boolean(slot && slot.evalRounds.length > 0);
  const hasHistory = Boolean(qProg && qProg.history.length > 0);
  const qMergedAttempts = useMemo<DrillAttempt[]>(() => {
    if (!q) return [];
    const base = qProg?.history ? [...qProg.history] : [];
    const seen = new Set(
      base.map((a) => `${a.timestamp}::${String(a.userAnswer ?? "").trim()}`)
    );
    if (slot) {
      for (const r of slot.evalRounds) {
        const key = `${r.timestamp}::${String(r.userAnswer ?? "").trim()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        base.push({
          timestamp: r.timestamp,
          engine: r.engineLabel,
          userAnswer: r.userAnswer,
          score: r.evalResult.score,
          verdict: r.evalResult.verdict,
          durationSec: r.durationSec,
          isFollowUp: r.isFollowUp,
          followUpQuestion: r.isFollowUp ? r.promptQuestion : undefined,
          summary: r.evalResult.summary,
          hitPoints: r.evalResult.hit_points,
          missingPoints: r.evalResult.missing_points,
          bonusReminders: r.evalResult.bonus_reminders,
          redFlags: r.evalResult.red_flags,
          corrections: r.evalResult.corrections,
          idealZh: r.evalResult.ideal_answer_zh,
          idealEn: r.evalResult.ideal_answer_en,
          nonBlind: r.nonBlind,
          persona: r.persona,
          followUpRound: r.round
        });
      }
    }
    return base;
  }, [q?.id, qProg?.history.length, slot?.evalRounds.length, ctrl.version]);
  const openDiffForQuestion = useCallback(
    (questionId: string, questionText: string, attemptsList: DrillAttempt[]) => {
      setDiffTarget({
        questionId,
        questionText,
        attempts: attemptsList
      });
    },
    []
  );
  const mocItems = useMemo(
    () => buildQuestionMocItems(slot, hasHistory),
    [slot, slot?.evalRounds.length, slot?.question.id, hasHistory]
  );

  // Observe whether the top "面试题进度" stepper card is visible in scrollRef
  useEffect(() => {
    if (tab !== "studio" || ctrl.sessionSlots.length === 0) {
      setShowFloatingSwitcher(false);
      return;
    }
    const root = scrollRef.current;
    const target = stepperRef.current;
    if (!root || !target) {
      setShowFloatingSwitcher(false);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setShowFloatingSwitcher(!entry.isIntersecting);
      },
      {
        root,
        threshold: 0.05
      }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [tab, ctrl.sessionSlots.length]);

  // Reset scroll to top when switching between questions in Studio
  useEffect(() => {
    const key = `${ctrl.activeSlotIndex}:${q?.id ?? ""}`;
    if (prevSlotKeyRef.current === null) {
      prevSlotKeyRef.current = key;
      return;
    }
    if (prevSlotKeyRef.current !== key) {
      prevSlotKeyRef.current = key;
      setActiveMocId("anchor-question");
      setShowQRules(false);
      if (tab === "studio" && scrollRef.current) {
        scrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  }, [ctrl.activeSlotIndex, q?.id, tab]);

  // Keep activeMocId valid when switching questions or eval rounds change
  useEffect(() => {
    if (mocItems.length === 0) return;
    if (!mocItems.some((item) => item.id === activeMocId)) {
      setActiveMocId(mocItems[0].id);
    }
  }, [mocItems, activeMocId]);

  // Reset Case/Code assist toggles on question switch (Tab indent ALWAYS defaults OFF)
  useEffect(() => {
    if (!q) {
      setMonospaceEnabled(false);
      setTabIndentEnabled(false);
      setAssistNotice("");
      return;
    }
    const detected = detectQuestionArchetype(q.id, q.question, q.track);
    setMonospaceEnabled(detected === "code-tear");
    setTabIndentEnabled(false);
    setAssistNotice("");
    pendingSelectionRef.current = null;
  }, [q?.id]);

  // Restore exact caret/selection after controlled Tab / Shift+Tab indentation
  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    const el = composerRef.current;
    if (!pending || !el) return;
    pendingSelectionRef.current = null;
    try {
      el.setSelectionRange(pending.start, pending.end);
    } catch {
      // Ignore if element is not selectable
    }
  }, [slot?.draft]);

  const handleAssistArchetypeChange = useCallback(
    (effective: QuestionArchetype) => {
      const isCode = effective === "code-tear";
      setMonospaceEnabled(isCode);
      if (!isCode) {
        setTabIndentEnabled(false);
      }
      setAssistNotice("");
    },
    []
  );

  // Scroll-spy for left-side current-question MOC
  useEffect(() => {
    if (tab !== "studio" || mocItems.length === 0) return;
    const container = scrollRef.current;
    if (!container) return;

    let rafId: number | null = null;
    const updateActive = () => {
      rafId = null;
      const anchors = Array.from(
        container.querySelectorAll<HTMLElement>("[data-moc-id]")
      );
      if (anchors.length === 0) return;

      const atBottom =
        container.scrollTop + container.clientHeight >=
        container.scrollHeight - 24;
      if (atBottom) {
        const lastId = anchors[anchors.length - 1].dataset.mocId;
        if (lastId) setActiveMocId(lastId);
        return;
      }

      const containerTop = container.getBoundingClientRect().top;
      const activationLine = containerTop + 110;
      let currentId = anchors[0].dataset.mocId ?? "anchor-question";
      for (const el of anchors) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= activationLine) {
          currentId = el.dataset.mocId ?? currentId;
        } else {
          break;
        }
      }
      setActiveMocId(currentId);
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateActive);
      }
    };

    updateActive();
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      container.removeEventListener("scroll", onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [tab, mocItems, q?.id]);

  const scrollToTop = useCallback(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    setActiveMocId("anchor-question");
  }, []);

  const scrollToBottom = useCallback(() => {
    const container = scrollRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    if (mocItems.length > 0) {
      setActiveMocId(mocItems[mocItems.length - 1].id);
    }
  }, [mocItems]);

  const scrollToAnchor = useCallback((id: string) => {
    const container = scrollRef.current;
    if (!container) return;
    if (id === "anchor-history" && historyDetailsRef.current) {
      historyDetailsRef.current.open = true;
    }
    window.requestAnimationFrame(() => {
      const target = container.querySelector<HTMLElement>(
        `[data-moc-id="${id}"]`
      );
      if (!target) return;
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const offset = 74;
      const nextTop = Math.max(
        0,
        targetRect.top - containerRect.top + container.scrollTop - offset
      );
      container.scrollTo({ top: nextTop, behavior: "smooth" });
      setActiveMocId(id);
    });
  }, []);

  const sessionAnsweredCount = ctrl.sessionSlots.filter(
    (s) => s.status !== "idle" || s.evalRounds.length > 0
  ).length;
  const sessionDoneSlots = ctrl.sessionSlots.filter(
    (s) => s.evalRounds.length > 0
  );
  const sessionAvg =
    sessionDoneSlots.length > 0
      ? (
          sessionDoneSlots.reduce(
            (acc, s) => acc + s.evalRounds[s.evalRounds.length - 1].evalResult.score,
            0
          ) / sessionDoneSlots.length
        ).toFixed(1)
      : null;

  const hasNextIdle = ctrl.getNextIdleSlotIndex() !== -1;

  const toggleCoachOrb = useCallback(() => {
    setCoachOrbOpen((prev) => {
      const next = !prev;
      ctrl.setCoachOrbOpen(next);
      return next;
    });
  }, [ctrl]);

  const closeCoachOrb = useCallback(() => {
    setCoachOrbOpen(false);
    ctrl.setCoachOrbOpen(false);
    window.setTimeout(() => {
      orbButtonRef.current?.focus();
    }, 0);
  }, [ctrl]);

  // Global keyboard shortcuts (focus-safe for editable targets)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const targetNode = e.target as Node | null;
      const appEl = appRef.current;
      // Scope shortcuts safely inside .cd-app when running inside multi-pane Obsidian
      if (
        appEl &&
        targetNode &&
        targetNode !== document.body &&
        targetNode !== document.documentElement &&
        !appEl.contains(targetNode)
      ) {
        return;
      }

      const action = resolveShortcutAction(
        {
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          shiftKey: e.shiftKey,
          isComposing: e.isComposing,
          target: e.target
        },
        {
          availableTabs: ALT_TAB_ORDER,
          shortcutDialogOpen,
          diffDialogOpen: diffTarget !== null,
          coachOrbOpen
        }
      );
      if (!action) return;

      if (action.type === "close-top-layer") {
        e.preventDefault();
        if (action.layer === "shortcuts") {
          setShortcutDialogOpen(false);
        } else if (action.layer === "diff") {
          setDiffTarget(null);
        } else if (action.layer === "coach-orb") {
          closeCoachOrb();
        }
        return;
      }

      if (action.type === "toggle-coach-orb") {
        e.preventDefault();
        toggleCoachOrb();
        return;
      }

      if (action.type === "toggle-shortcuts") {
        e.preventDefault();
        setShortcutDialogOpen((v) => !v);
        return;
      }

      if (action.type === "switch-tab") {
        e.preventDefault();
        setTab(action.tab);
        return;
      }

      if (action.type === "next-question") {
        e.preventDefault();
        if (tab === "studio") {
          ctrl.drawNext();
        } else {
          setTab("studio");
          ctrl.drawNext();
        }
        return;
      }

      if (action.type === "toggle-blind-hint") {
        e.preventDefault();
        if (tab === "studio") {
          setHintToggleSignal((n) => n + 1);
        } else if (!coachOrbOpen) {
          toggleCoachOrb();
        }
        return;
      }

      if (action.type === "submit-active") {
        if (e.defaultPrevented) return;
        if (tab === "studio" && q && slot) {
          const isPending =
            slot.status === "queued" || slot.status === "grading";
          if (!isPending && slot.draft.trim()) {
            e.preventDefault();
            ctrl.submitSlot(q.id, false, hasNextIdle);
          }
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    ctrl,
    tab,
    q,
    slot,
    hasNextIdle,
    shortcutDialogOpen,
    diffTarget,
    coachOrbOpen,
    toggleCoachOrb,
    closeCoachOrb
  ]);

  const handleInsertL2Phrase = useCallback(
    (phrase: string): { ok: boolean; message: string } => {
      if (!q) {
        return { ok: false, message: "当前未选定题目" };
      }
      if (tab === "english") {
        const current = ctrl.l2DraftsByQid[q.id] ?? "";
        const res = appendL2PhraseSafe(current, phrase);
        if (!res.applied) {
          return {
            ok: false,
            message: res.reason === "duplicate" ? "草稿已包含此句" : "无法插入空短句"
          };
        }
        ctrl.setL2UndoDraft(q.id, res.prevDraft);
        ctrl.setL2Draft(q.id, res.nextDraft);
        return { ok: true, message: "已插入 L2 草稿" };
      }
      const currentDraft = slot?.draft ?? "";
      const res = appendL2PhraseSafe(currentDraft, phrase);
      if (!res.applied) {
        return {
          ok: false,
          message: res.reason === "duplicate" ? "草稿已包含此句" : "无法插入空短句"
        };
      }
      ctrl.setSlotDraft(q.id, res.nextDraft);
      return { ok: true, message: "已追加到作答框" };
    },
    [ctrl, q, slot, tab]
  );

  const isInitialPending =
    slot !== null &&
    slot.evalRounds.length === 0 &&
    (slot.status === "queued" || slot.status === "grading");
  const isFollowUpPending =
    slot !== null &&
    slot.evalRounds.length > 0 &&
    (slot.status === "queued" || slot.status === "grading");

  const allHistory = useMemo(
    () => flattenDrillHistory(ctrl.plugin.progressStore, questions),
    [ctrl.plugin.progressStore, questions, ctrl.version]
  );
  const streakStats = useMemo(
    () => computeStreakStats(ctrl.plugin.progressStore),
    [ctrl.plugin.progressStore, ctrl.version]
  );
  const attemptCountsByQ = useMemo(() => {
    const map: Record<string, number> = {};
    for (const rec of allHistory) {
      map[rec.questionId] = (map[rec.questionId] ?? 0) + 1;
    }
    return map;
  }, [allHistory]);
  const historyDates = useMemo(
    () => extractHistoryDates(allHistory),
    [allHistory]
  );
  const filteredHistory = useMemo(
    () =>
      filterHistoryRecords(allHistory, {
        search: historySearch,
        verdict: historyVerdict,
        date: historyDate,
        onlyFollowUp: historyOnlyFollowUp
      }),
    [allHistory, historySearch, historyVerdict, historyDate, historyOnlyFollowUp]
  );

  const sectionOptions = [
    { value: "ALL", label: `全部模块（${questions.length}）` },
    ...sections.map((s) => ({ value: s, label: s }))
  ];
  const modeOptions = [
    { value: "smart", label: "智能错题（SM-2）" },
    { value: "sequential", label: "顺序推进" },
    { value: "random", label: "随机抽题" }
  ];
  const sizeOptions = [
    { value: "3", label: "3 题一卷" },
    { value: "5", label: "5 题一卷" },
    { value: "10", label: "10 题一卷" }
  ];

  const isAgy = ctrl.plugin.settings.engineMode === "agy-cli";

  return (
    <div
      ref={appRef}
      className="cd-app cd-workspace-shell"
      data-theme={themePreset}
    >
      {/* Top SaaS Navbar */}
      <header className="cd-navbar">
        <div className="cd-navbar-left">
          <div className="cd-logo">
            <Target size={18} />
          </div>
          <div>
            <div className="cd-logo-title">Career Drill · 面试精练台</div>
            <div className="cd-logo-sub">
              只读题库 · 异步问卷 · 已刷 {stats.done}/{stats.total}
            </div>
          </div>
        </div>

        <TabsBar
          className="cd-navbar-tabs"
          activeId={tab}
          onChange={(id) => setTab(id as MainTab)}
          items={[
            { id: "studio", label: "刷题工作台", icon: <Target size={14} /> },
            { id: "english", label: "外企英语", icon: <Languages size={14} /> },
            {
              id: "mock",
              label: ctrl.mockSession ? "模拟面试 · 进行中" : "模拟面试",
              icon: <Timer size={14} />
            },
            { id: "history", label: "作答记录", icon: <History size={14} /> },
            { id: "bank", label: "题库总览", icon: <BookOpen size={14} /> },
            { id: "analytics", label: "数据仪表盘", icon: <BarChart3 size={14} /> },
            {
              id: "inbox",
              label: "经验与校准",
              icon: <Lightbulb size={14} />,
              badge: pendingFacts.length
            }
          ]}
        />

        <div className="cd-navbar-right">
          <div
            className="cd-theme-pills"
            role="radiogroup"
            aria-label="切换界面主题预设"
          >
            {THEME_PRESET_OPTIONS.map((opt) => {
              const active = themePreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-theme-option={opt.id}
                  title={opt.title}
                  className={`cd-theme-pill ${active ? "is-active" : ""}`}
                  onClick={() => void ctrl.setThemePreset(opt.id)}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <Button
            variant="outline"
            size="sm"
            className={isAgy ? "cd-engine-agy" : "cd-engine-api"}
            onClick={() => ctrl.toggleEngine()}
            title="点击切换 AGY CLI ↔ LLM API"
          >
            {isAgy ? <Zap size={13} /> : <Globe size={13} />}
            {isAgy ? "AGY CLI" : "LLM API"}
          </Button>
          <Button
            ref={shortcutBtnRef}
            variant="ghost"
            size="icon"
            aria-label="快捷键速查 (?)"
            title="快捷键速查 (?)"
            onClick={() => setShortcutDialogOpen((v) => !v)}
          >
            <Keyboard size={15} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="重载题库"
            title="重载题库"
            onClick={() => ctrl.reloadData()}
          >
            <RefreshCw size={15} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="打开插件设置"
            title="打开插件设置"
            onClick={() => ctrl.openSettings()}
          >
            <Settings size={15} />
          </Button>
        </div>
      </header>

      {/* Body wrapper keeps ALL floating controls strictly inside this tab */}
      <div className="cd-workspace-body">
        {/* Scrollable Main Content */}
        <div
          className={`cd-workspace-scroll ${dockOpen ? "has-dock-open" : ""}`}
          ref={scrollRef}
        >
          <main
            className={`cd-main ${
              tab === "studio" && mocItems.length > 0 ? "cd-main--with-moc" : ""
            }`}
          >
          {tab === "studio" && (
            <div className="cd-studio-stack">
              {/* 1. Toolbar */}
              <Card>
                <CardContent className="cd-toolbar-row cd-wrap">
                  <CustomSelect
                    className="cd-flex-1"
                    value={ctrl.sectionFilter}
                    options={sectionOptions}
                    onChange={(v) => ctrl.setSectionFilter(v)}
                  />
                  <CustomSelect
                    className="cd-w-44"
                    value={ctrl.pickMode}
                    options={modeOptions}
                    onChange={(v) => ctrl.setPickMode(v as PickMode)}
                  />
                  <CustomSelect
                    className="cd-w-32"
                    value={String(ctrl.sessionSize)}
                    options={sizeOptions}
                    onChange={(v) => ctrl.setSessionSize(Number(v))}
                  />
                  <Button
                    variant="outline"
                    className={`cd-red-drill-btn ${stats.red > 0 ? "has-reds" : ""}`}
                    onClick={() => ctrl.startRedDrillSession(10)}
                    title="一键按分数升序打包当前红题（无红题时自动回退黄题）"
                  >
                    <Flame size={14} />
                    红题攻坚{stats.red > 0 ? ` (${stats.red})` : ""}
                  </Button>
                  <Button
                    variant={showFrameworkDrawer ? "secondary" : "outline"}
                    onClick={() => setShowFrameworkDrawer((v) => !v)}
                    title="展开 / 折叠 P7 口语框架速查抽屉"
                  >
                    <BookMarked size={14} />
                    口语框架
                  </Button>
                  <Button
                    onClick={() => ctrl.startNewSession(ctrl.sessionSize)}
                  >
                    <Shuffle size={14} /> 开启新问卷
                  </Button>
                </CardContent>
              </Card>

              {/* 1b. Collapsible P7 Oral Framework Quick-Reference Drawer */}
              <OralFrameworkDrawer
                open={showFrameworkDrawer}
                onClose={() => setShowFrameworkDrawer(false)}
              />

              {/* 1c. Daily 15-Minute Sprint Pack Compact Card */}
              <DailySprintCard ctrl={ctrl} />

              {/* 2. Session Stepper Bar (5 Questions per Quiz) */}
              {ctrl.sessionSlots.length > 0 && (
                <div ref={stepperRef} className="cd-moc-anchor">
                  <Card>
                  <CardContent className="cd-stepper-card">
                    <div className="cd-row-between cd-wrap">
                      <div className="cd-row-gap-sm cd-wrap">
                        <span className="cd-section-label">
                          面试题进度：{sessionAnsweredCount}/{ctrl.sessionSlots.length} 已提交
                        </span>
                        {ctrl.sessionLabel && (
                          <Badge
                            variant={
                              ctrl.sessionLabel.includes("红题")
                                ? "red"
                                : "amber"
                            }
                          >
                            {ctrl.sessionLabel}
                          </Badge>
                        )}
                        <Badge variant="outline">
                          已出分 {sessionDoneSlots.length}/{ctrl.sessionSlots.length}
                        </Badge>
                        {sessionAvg !== null && (
                          <Badge variant="green">本轮均分 {sessionAvg}/10</Badge>
                        )}
                      </div>
                      <div className="cd-row-gap-xs">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={ctrl.activeSlotIndex <= 0}
                          onClick={() => ctrl.selectSlot(ctrl.activeSlotIndex - 1)}
                        >
                          <ChevronLeft size={14} /> 上一题
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={
                            ctrl.activeSlotIndex >= ctrl.sessionSlots.length - 1
                          }
                          onClick={() => ctrl.selectSlot(ctrl.activeSlotIndex + 1)}
                        >
                          下一题 <ChevronRight size={14} />
                        </Button>
                      </div>
                    </div>

                    <div className="cd-stepper-grid">
                      {ctrl.sessionSlots.map((s, idx) => {
                        const isActive = idx === ctrl.activeSlotIndex;
                        const lastR = s.evalRounds[s.evalRounds.length - 1];
                        const statusCls =
                          s.status === "grading"
                            ? "is-grading"
                            : s.status === "queued"
                            ? "is-queued"
                            : s.status === "error"
                            ? "is-error"
                            : lastR
                            ? `is-done-${lastR.evalResult.verdict}`
                            : "is-idle";

                        return (
                          <button
                            key={s.question.id}
                            type="button"
                            className={`cd-step-pill ${statusCls} ${
                              isActive ? "is-active" : ""
                            }`}
                            onClick={() => ctrl.selectSlot(idx)}
                          >
                            <div className="cd-step-top">
                              <span className="cd-step-index">{idx + 1}</span>
                              <span className="cd-mono cd-step-id">
                                {s.question.id}
                              </span>
                            </div>
                            <div className="cd-step-bottom">
                              <span className={`cd-step-status-pill ${statusCls}`}>
                                {s.status === "grading" && (
                                  <>
                                    <Loader2 size={11} className="cd-spin" /> 批改中
                                  </>
                                )}
                                {s.status === "queued" && (
                                  <>
                                    <Clock size={11} /> 排队中
                                  </>
                                )}
                                {s.status === "error" && (
                                  <>
                                    <AlertCircle size={11} /> 失败
                                  </>
                                )}
                                {s.status !== "grading" &&
                                  s.status !== "queued" &&
                                  s.status !== "error" &&
                                  lastR && (
                                    <span>{lastR.evalResult.score} / 10</span>
                                  )}
                                {s.status === "idle" && !lastR && (
                                  <span>待作答</span>
                                )}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
                </div>
              )}

              {/* 3. Active Question Card */}
              {slot && q ? (
                <div data-moc-id="anchor-question" className="cd-moc-anchor">
                  <Card className={`cd-question-card cd-question-card--${qMastery}`}>
                  <CardHeader>
                    <div className="cd-row-between cd-wrap">
                      <div className="cd-row-gap-xs cd-wrap">
                        <Badge variant="default">
                          第 {ctrl.activeSlotIndex + 1} 题 · {q.id}
                        </Badge>
                        <Badge variant="secondary">{q.track}</Badge>
                        <Badge variant="outline">{q.level}</Badge>
                        <MasteryBadge
                          mastery={qMastery}
                          label={
                            qProg
                              ? `历史 ${qProg.attemptsCount} 次 · 均 ${qProg.avgScore}`
                              : "未刷"
                          }
                        />
                      </div>
                      <StopwatchPill ctrl={ctrl} />
                    </div>
                    <CardTitle className="cd-q-headline">{q.question}</CardTitle>
                    <CardDescription>{q.section}</CardDescription>
                  </CardHeader>
                  <CardContent className="cd-stack-md">
                    {qDiagnostic &&
                      qDiagnostic.status !== "green" &&
                      ctrl.hasRescueAlert(q.id) && (
                        <RedRescueBanner
                          diagnostic={qDiagnostic}
                          hasRubricOverride={qSoftRules.length > 0}
                        />
                      )}

                    <div className="cd-row-gap-sm cd-wrap">
                      {q.detailLink && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => ctrl.openDetailLink(q.detailLink)}
                        >
                          <FileText size={14} /> 打开详答笔记
                        </Button>
                      )}
                      {q.anchor && (
                        <Button
                          variant="outline"
                          size="sm"
                          title="含参考要点，建议先盲答后再查看（防剧透）"
                          onClick={() => ctrl.toggleAnchor(q.id)}
                        >
                          {slot.showAnchor ? <EyeOff size={14} /> : <Eye size={14} />}
                          {slot.showAnchor ? "隐藏得分锚点" : "查看得分锚点"}
                          {!slot.showAnchor && (
                            <span className="cd-anchor-friction">（盲答后看）</span>
                          )}
                        </Button>
                      )}
                      {qMergedAttempts.length >= 2 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            openDiffForQuestion(q.id, q.question, qMergedAttempts)
                          }
                        >
                          <GitCompare size={14} /> 对比历史演进
                        </Button>
                      )}
                      {qSoftRules.length > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-expanded={showQRules}
                          aria-controls={`cd-soft-rules-${q.id}`}
                          onClick={() => setShowQRules((v) => !v)}
                        >
                          <Settings size={13} /> 已校准 {qSoftRules.length} 条
                        </Button>
                      )}
                    </div>

                    <BlindHintCollapse
                      questionId={q.id}
                      guide={qGuide}
                      l2BufferLines={ctrl.plugin.spokenGuideBundle.l2BufferLines}
                      toggleSignal={hintToggleSignal}
                    />

                    {slot.showAnchor && q.anchor && (
                      <div className="cd-anchor-callout">
                        <div className="cd-callout-title">参考得分锚点</div>
                        <div>{q.anchor}</div>
                      </div>
                    )}

                    {showQRules && qSoftRules.length > 0 && (
                      <div
                        id={`cd-soft-rules-${q.id}`}
                        className="cd-callout cd-callout--bonus"
                      >
                        <div className="cd-callout-title">
                          本题生效的「仅了解·不扣分」校准规则
                        </div>
                        {qDiagnostic &&
                          qDiagnostic.status !== "green" &&
                          ctrl.hasRescueAlert(q.id) && (
                            <div className="cd-rescue-override-warn">
                              真面试仍可能扣分，建议仍覆盖该要点。
                            </div>
                          )}
                        <div className="cd-bonus-list">
                          {qSoftRules.map((r) => (
                            <div key={r.id} className="cd-bonus-item">
                              <div className="cd-row-between">
                                <span className="cd-bonus-point">
                                  [{r.scope === "global" ? "全局" : "本题"}] {r.point}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => ctrl.removeSoftRule(r.id)}
                                >
                                  <Trash2 size={12} /> 移除
                                </Button>
                              </div>
                              {r.note && (
                                <div className="cd-bonus-note">备注：{r.note}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
                </div>
              ) : (
                <Card>
                  <CardContent className="cd-empty-state">
                    未能加载题目，请检查设置中的只读题库路径后点击右上角重载。
                  </CardContent>
                </Card>
              )}

              {/* 4. Answer Composer (100% Width, Non-Blocking Async Submit!) */}
              {slot && q && (
                <div data-moc-id="anchor-composer" className="cd-moc-anchor">
                  <Card>
                  <CardHeader className="cd-stack-sm">
                    <div className="cd-row-between cd-wrap">
                      <CardTitle>我的作答</CardTitle>
                      <span className="cd-muted-xs cd-mono cd-tabular">
                        {slot.draft.trim().length} 字 · 提交即入后台队列，无需等待
                      </span>
                    </div>
                    <FollowUpChainBar
                      persona={ctrl.plugin.settings.interviewerPersona}
                      onSelectPersona={(p) => void ctrl.setInterviewerPersona(p)}
                      evalRounds={slot.evalRounds}
                      isPending={isInitialPending || isFollowUpPending}
                    />
                  </CardHeader>
                  <CardContent className="cd-stack-sm">
                    {isInitialPending && (
                      <div className="cd-queue-banner">
                        <Loader2 size={14} className="cd-spin cd-color-accent" />
                        <span>
                          本题已进入后台批改队列（{slot.status === "grading" ? "正在评分" : "排队中"}），你可以放心切到下一题继续作答！
                        </span>
                      </div>
                    )}
                    {slot.status === "error" && slot.errorMessage && (
                      <div className="cd-callout cd-callout--red">
                        <div className="cd-callout-title">
                          <AlertCircle size={14} /> 上次批改失败：{slot.errorMessage}
                        </div>
                      </div>
                    )}
                    {slot.draftAutoRestored && (
                      <div
                        className="cd-draft-restored-banner"
                        data-testid="draft-restored-banner"
                        role="status"
                        aria-live="polite"
                      >
                        <span>已自动恢复未提交草稿</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => ctrl.dismissDraftRestoredNotice(q.id)}
                        >
                          知道了
                        </Button>
                      </div>
                    )}
                    <OralScaffoldBar
                      questionId={q.id}
                      questionText={q.question}
                      draft={slot.draft}
                      onChangeDraft={(next) => ctrl.setSlotDraft(q.id, next)}
                      defaultTargetSec={
                        ctrl.plugin.settings.defaultTargetDurationSec
                      }
                      onPersistTargetSec={(sec) =>
                        void ctrl.setDefaultTargetDuration(sec)
                      }
                      round={1}
                      elapsedSec={ctrl.stopwatchSec}
                    />
                    <CaseCodeAssistBar
                      questionId={q.id}
                      questionText={q.question}
                      questionTrack={q.track}
                      draft={slot.draft}
                      onChangeDraft={(next) => ctrl.setSlotDraft(q.id, next)}
                      monospaceEnabled={monospaceEnabled}
                      onToggleMonospace={(next) => setMonospaceEnabled(next)}
                      tabIndentEnabled={tabIndentEnabled}
                      onToggleTabIndent={(next) => {
                        setTabIndentEnabled(next);
                        setAssistNotice(
                          next
                            ? "已开启 Tab 2 空格缩进（按 Esc 立即退出）"
                            : "已退出 Tab 缩进模式，Tab 已恢复焦点切换"
                        );
                      }}
                      statusNotice={assistNotice}
                      onArchetypeChange={handleAssistArchetypeChange}
                    />
                    <textarea
                      ref={composerRef}
                      className={`cd-textarea cd-textarea--lg ${
                        monospaceEnabled ? "cd-textarea--mono" : ""
                      }`.trim()}
                      placeholder="写下要点或口述转写……&#10;按 Ctrl+Enter 将本题送入后台队列并自动进入下一题！"
                      value={slot.draft}
                      onChange={(e) => ctrl.setSlotDraft(q.id, e.target.value)}
                      onBlur={() => {
                        pendingSelectionRef.current = null;
                      }}
                      onKeyDown={(e) => {
                        // WCAG 2.1.2 No Keyboard Trap: Esc ALWAYS exits Tab indent mode immediately
                        if (tabIndentEnabled && e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          e.nativeEvent.stopPropagation();
                          pendingSelectionRef.current = null;
                          setTabIndentEnabled(false);
                          setAssistNotice(
                            "已退出 Tab 缩进模式，Tab 已恢复焦点切换"
                          );
                          return;
                        }
                        if (tabIndentEnabled && e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
                          e.preventDefault();
                          const el = e.currentTarget;
                          const next = applyTwoSpaceTabIndent(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0, e.shiftKey);
                          if (next.value !== el.value) { pendingSelectionRef.current = { start: next.selectionStart, end: next.selectionEnd }; ctrl.setSlotDraft(q.id, next.value); }
                          else pendingSelectionRef.current = null;
                          return;
                        }
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                          e.preventDefault();
                          ctrl.submitSlot(q.id, false, hasNextIdle);
                        }
                      }}
                    />
                    <div className="cd-row-between cd-wrap cd-composer-actions">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!slot.draft}
                        onClick={() => ctrl.setSlotDraft(q.id, "")}
                      >
                        <Trash2 size={14} /> 清空
                      </Button>
                      <div className="cd-row-gap-sm">
                        {hasNextIdle && (
                          <Button
                            variant="outline"
                            disabled={isInitialPending}
                            onClick={() => ctrl.submitSlot(q.id, false, false)}
                          >
                            仅提交留在本题
                          </Button>
                        )}
                        <Button
                          className={
                            isInitialPending ? "jhua-btn-glow-running" : undefined
                          }
                          disabled={isInitialPending}
                          onClick={() =>
                            ctrl.submitSlot(q.id, false, hasNextIdle)
                          }
                        >
                          <Send size={14} />
                          {isInitialPending
                            ? "后台批改中…"
                            : hasNextIdle
                            ? "提交并下一题（Ctrl+Enter）"
                            : "提交本题评分（Ctrl+Enter）"}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
                </div>
              )}

              {/* 5. Evaluation Rounds (100% Width) */}
              {slot &&
                q &&
                slot.evalRounds.map((evalRound, idx) => (
                  <div
                    key={`${q.id}-r${evalRound.round}-${idx}`}
                    data-moc-id={`anchor-eval-${idx}`}
                    className="cd-moc-anchor"
                  >
                    <EvalFeedbackCard
                      ctrl={ctrl}
                      questionId={q.id}
                      questionText={q.question}
                      evalRound={evalRound}
                      followUpDraft={slot.followUpDraft}
                      isLatestRound={idx === slot.evalRounds.length - 1}
                      isFollowUpPending={isFollowUpPending}
                      progress={qProg}
                      totalRoundsCompleted={slot.evalRounds.length}
                      canCompareDiff={qMergedAttempts.length >= 2}
                      onOpenDiff={() =>
                        openDiffForQuestion(q.id, q.question, qMergedAttempts)
                      }
                      onRetryQuestion={() => {
                        ctrl.resetSlotChain(q.id);
                        scrollToAnchor("anchor-composer");
                      }}
                    />
                  </div>
                ))}

              {/* 5b. Spoken Standard Guide & Project Ammo Cards */}
              {slot && q && (
                <>
                  <PostAnswerGuidePanel
                    questionId={q.id}
                    guide={qGuide}
                    diagnostic={qDiagnostic}
                    isPostSubmit={isPostSubmit}
                    nonBlindRevealed={Boolean(slot.nonBlindRevealed)}
                    onConfirmNonBlindReveal={() =>
                      ctrl.markSlotNonBlindRevealed(ctrl.activeSlotIndex)
                    }
                  />
                  <ProjectAmmoPanel
                    questionId={q.id}
                    ranked={qRankedAmmo}
                    allCards={ctrl.plugin.projectAmmoBundle.cards}
                    isPostSubmit={isPostSubmit}
                  />
                </>
              )}

              {/* 6. Collapsible History Timeline (Expandable Full Review!) */}
              {qProg && qProg.history.length > 0 && (
                <details
                  ref={historyDetailsRef}
                  data-moc-id="anchor-history"
                  className="cd-card cd-history-details cd-moc-anchor"
                >
                  <summary className="cd-history-summary">
                    <span className="cd-row-gap-xs">
                      <History size={15} /> 本题历史作答（{qProg.history.length} 次 · 最高 {qProg.bestScore}/10）
                    </span>
                  </summary>
                  <CardContent className="cd-timeline">
                    {[...qProg.history].reverse().map((h, i) => (
                      <details key={i} className="cd-timeline-details">
                        <summary className="cd-timeline-summary">
                          <div className="cd-row-gap-xs cd-wrap">
                            <MasteryBadge
                              mastery={h.verdict}
                              label={`${h.score}/10`}
                            />
                            {h.nonBlind && <Badge variant="amber">非盲答</Badge>}
                            {h.isFollowUp && (
                              <Badge variant="default">追问</Badge>
                            )}
                            <span className="cd-timeline-preview">
                              {h.userAnswer.replace(/\s+/g, " ").slice(0, 60)}
                              {h.userAnswer.length > 60 ? "…" : ""}
                            </span>
                          </div>
                          <span className="cd-muted-xs">
                            <Clock size={11} />{" "}
                            {h.timestamp.slice(0, 16).replace("T", " ")}
                          </span>
                        </summary>
                        <div className="cd-timeline-body">
                          <AttemptDetailView
                            ctrl={ctrl}
                            questionId={q!.id}
                            questionText={q!.question}
                            attempt={h}
                            showManualFactButton
                          />
                        </div>
                      </details>
                    ))}
                  </CardContent>
                </details>
              )}
            </div>
          )}

          {tab === "english" && <EnglishL2Tab ctrl={ctrl} />}

          {tab === "mock" && (
            <MockInterviewTab
              ctrl={ctrl}
              onJumpToStudio={() => {
                setTab("studio");
                window.requestAnimationFrame(() => {
                  scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                });
              }}
            />
          )}

          {tab === "history" && (
            <div className="cd-stack-md">
              <Card>
                <CardHeader className="cd-stack-md">
                  <div className="cd-row-between cd-wrap">
                    <div>
                      <CardTitle>作答记录与复盘回看</CardTitle>
                      <CardDescription>
                        共 {allHistory.length} 次作答（覆盖 {stats.done} 题）· 全部数据保存在 OB 库{" "}
                        <code className="cd-ideal-code">
                          {ctrl.plugin.settings.dataFolder}
                        </code>
                        ，自动随 Syncthing 多设备同步
                      </CardDescription>
                    </div>
                    <div className="cd-row-gap-sm cd-wrap">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => ctrl.reloadData()}
                      >
                        <RefreshCw size={14} /> 刷新同步数据
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          ctrl.openLogByDate(
                            historyDate === "ALL"
                              ? formatLocalDate(new Date())
                              : historyDate
                          )
                        }
                      >
                        <FileText size={14} /> 打开当日日志
                      </Button>
                    </div>
                  </div>

                  <div className="cd-toolbar-row cd-wrap" style={{ padding: 0 }}>
                    <div className="cd-search-box cd-flex-1">
                      <Search size={14} className="cd-search-icon" />
                      <input
                        className="cd-search-input"
                        placeholder="搜索题号 / 题目 / 我的原话 / AI 总评 / 遗漏点…"
                        value={historySearch}
                        onChange={(e) => setHistorySearch(e.target.value)}
                      />
                    </div>
                    <CustomSelect
                      className="cd-w-44"
                      value={historyDate}
                      options={[
                        { value: "ALL", label: `全部日期（${allHistory.length}）` },
                        ...historyDates.map((d) => ({
                          value: d.date,
                          label: `${d.date}（${d.count}）`
                        }))
                      ]}
                      onChange={setHistoryDate}
                    />
                  </div>

                  <div className="cd-row-gap-xs cd-wrap">
                    {(
                      [
                        { id: "ALL", label: `全部 (${allHistory.length})`, dot: null },
                        { id: "red", label: "错题 (0-5)", dot: "is-red" },
                        { id: "yellow", label: "卡壳 (6-7)", dot: "is-yellow" },
                        { id: "green", label: "掌握 (8-10)", dot: "is-green" }
                      ] as Array<{
                        id: "ALL" | "green" | "yellow" | "red";
                        label: string;
                        dot: string | null;
                      }>
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`cd-filter-pill ${
                          historyVerdict === item.id ? "is-active" : ""
                        }`}
                        onClick={() => setHistoryVerdict(item.id)}
                      >
                        {item.dot && (
                          <span
                            aria-hidden="true"
                            className={`cd-status-dot ${item.dot}`}
                          />
                        )}
                        <span>{item.label}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`cd-filter-pill ${
                        historyOnlyFollowUp ? "is-active" : ""
                      }`}
                      onClick={() => setHistoryOnlyFollowUp((v) => !v)}
                    >
                      仅看追问
                    </button>
                  </div>
                </CardHeader>
              </Card>

              {filteredHistory.length === 0 ? (
                <Card>
                  <CardContent className="cd-empty-state">
                    没有匹配的作答记录。
                  </CardContent>
                </Card>
              ) : (
                <div className="cd-stack-sm">
                  {filteredHistory.map((rec, idx) => {
                    const hasManualToggle =
                      Object.keys(expandedHistoryIds).length > 0;
                    const isExpanded = hasManualToggle
                      ? Boolean(expandedHistoryIds[rec.uid])
                      : idx === 0;
                    const toggle = () =>
                      setExpandedHistoryIds((prev) => {
                        const base =
                          Object.keys(prev).length === 0
                            ? { [filteredHistory[0].uid]: true }
                            : prev;
                        return { ...base, [rec.uid]: !isExpanded };
                      });

                    return (
                      <Card key={rec.uid} className="cd-history-card">
                        <div className="cd-history-head-btn">
                          <button
                            type="button"
                            className="cd-history-head-main cd-history-toggle-main"
                            aria-expanded={isExpanded}
                            onClick={toggle}
                          >
                            <div className="cd-row-gap-xs cd-wrap">
                              <MasteryBadge
                                mastery={rec.attempt.verdict}
                                label={`${rec.attempt.score}/10`}
                              />
                              <Badge variant="default">{rec.questionId}</Badge>
                              <Badge variant="outline">
                                第 {rec.attemptIndex} 次
                              </Badge>
                              {rec.attempt.nonBlind && (
                                <Badge variant="amber">非盲答</Badge>
                              )}
                              {rec.attempt.isFollowUp && (
                                <Badge variant="secondary">追问</Badge>
                              )}
                              {typeof rec.attempt.calibratedScore === "number" && (
                                <Badge variant="green">
                                  已校准 {rec.attempt.calibratedScore}分
                                </Badge>
                              )}
                              <span className="cd-muted-xs">
                                <Clock size={11} /> {rec.date} {rec.timeLabel}
                              </span>
                            </div>
                            <div className="cd-history-qtitle">
                              {rec.questionText}
                            </div>
                            {!isExpanded && (
                              <div className="cd-history-preview">
                                {rec.attempt.userAnswer || "（空作答）"}
                              </div>
                            )}
                          </button>

                          <div className="cd-history-head-actions">
                            {(attemptCountsByQ[rec.questionId] ?? 0) >= 2 && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  openDiffForQuestion(
                                    rec.questionId,
                                    rec.questionText,
                                    items[rec.questionId]?.history ?? []
                                  )
                                }
                              >
                                <GitCompare size={13} /> 对比演进
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                ctrl.jumpToQuestionId(rec.questionId);
                                setTab("studio");
                              }}
                            >
                              重练此题
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => ctrl.openLogByDate(rec.date)}
                            >
                              <FileText size={13} /> 日志
                            </Button>
                            <button
                              type="button"
                              className="cd-history-chevron"
                              aria-label={isExpanded ? "收起详情" : "展开详情"}
                              aria-expanded={isExpanded}
                              onClick={toggle}
                              title={isExpanded ? "收起详情" : "展开详情"}
                            >
                              {isExpanded ? (
                                <ChevronUp size={15} />
                              ) : (
                                <ChevronDown size={15} />
                              )}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="cd-history-body">
                            <AttemptDetailView
                              ctrl={ctrl}
                              questionId={rec.questionId}
                              questionText={rec.questionText}
                              attempt={rec.attempt}
                              showManualFactButton
                            />
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === "bank" && (
            <div className="cd-stack-md">
              <JdPrepPanel
                ctrl={ctrl}
                open={jdPanelOpen}
                onOpenChange={setJdPanelOpen}
                jdText={jdText}
                onJdTextChange={setJdText}
                activePresetId={jdActivePresetId}
                onActivePresetIdChange={setJdActivePresetId}
                onJumpToStudio={() => {
                  setTab("studio");
                  window.requestAnimationFrame(() => {
                    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                  });
                }}
              />
              <Card>
              <CardHeader className="cd-stack-md">
                <div className="cd-row-between cd-wrap">
                  <div>
                    <CardTitle>TOP {stats.total} 高频题库总览</CardTitle>
                    <CardDescription>
                      点击任意一行加入当前问卷并立即跳转；左侧只读源文档永不被修改。
                    </CardDescription>
                  </div>
                  <div className="cd-row-gap-sm">
                    <div className="cd-search-box">
                      <Search size={14} className="cd-search-icon" />
                      <input
                        className="cd-search-input"
                        placeholder="搜索题号 / 关键词 / 赛道…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <CustomSelect
                      className="cd-w-44"
                      value={bankSection}
                      options={sectionOptions}
                      onChange={setBankSection}
                    />
                  </div>
                </div>
                <div className="cd-row-gap-xs cd-wrap">
                  {(
                    [
                      ["ALL", "全部"],
                      ["unseen", `未刷 (${stats.unseen})`],
                      ["red", `错题 (${stats.red})`],
                      ["yellow", `卡壳 (${stats.yellow})`],
                      ["green", `掌握 (${stats.green})`]
                    ] as Array<["ALL" | Mastery, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`cd-filter-pill ${
                        masteryFilter === id ? "is-active" : ""
                      }`}
                      onClick={() => setMasteryFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`cd-filter-pill ${
                      bankExtraFilter === "rescue" ? "is-active" : ""
                    }`}
                    aria-pressed={bankExtraFilter === "rescue"}
                    onClick={() =>
                      setBankExtraFilter((v) => (v === "rescue" ? "ALL" : "rescue"))
                    }
                  >
                    有急救
                  </button>
                  <button
                    type="button"
                    className={`cd-filter-pill ${
                      bankExtraFilter === "l2" ? "is-active" : ""
                    }`}
                    aria-pressed={bankExtraFilter === "l2"}
                    onClick={() =>
                      setBankExtraFilter((v) => (v === "l2" ? "ALL" : "l2"))
                    }
                  >
                    有 L2
                  </button>
                </div>
              </CardHeader>
              <CardContent className="cd-table-wrap">
                <table className="cd-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>赛道</th>
                      <th>难度</th>
                      <th>面试高频题</th>
                      <th>状态</th>
                      <th>次数</th>
                      <th>最近分</th>
                      <th>下次复习</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBank.map((row) => {
                      const p = items[row.id];
                      const m = getMastery(items, row.id);
                      return (
                        <tr
                          key={row.id}
                          className="cd-table-row"
                          onClick={() => {
                            ctrl.loadQuestion(row);
                            setTab("studio");
                          }}
                        >
                          <td className="cd-mono cd-bold">{row.id}</td>
                          <td>
                            <Badge variant="outline">{row.track}</Badge>
                          </td>
                          <td className="cd-muted-xs">{row.level}</td>
                          <td className="cd-table-q">
                            <div>{row.question}</div>
                            {(Boolean(ctrl.getSpokenGuide(row.id)) ||
                              ctrl.hasRescueAlert(row.id) ||
                              ctrl.hasL2Guide(row.id)) && (
                              <div className="cd-bank-badges">
                                {ctrl.getSpokenGuide(row.id) && (
                                  <Badge variant="outline" className="cd-bank-micro-badge">
                                    详答
                                  </Badge>
                                )}
                                {ctrl.hasRescueAlert(row.id) && (
                                  <Badge variant="red" className="cd-bank-micro-badge">
                                    急救
                                  </Badge>
                                )}
                                {ctrl.hasL2Guide(row.id) && (
                                  <Badge variant="secondary" className="cd-bank-micro-badge">
                                    L2
                                  </Badge>
                                )}
                              </div>
                            )}
                          </td>
                          <td>
                            <MasteryBadge mastery={m} />
                          </td>
                          <td className="cd-mono">{p?.attemptsCount ?? 0}</td>
                          <td className="cd-mono cd-bold">
                            {p ? `${p.lastScore}/10` : "—"}
                          </td>
                          <td className="cd-muted-xs cd-mono">
                            {p?.nextReviewDate ?? "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filteredBank.length === 0 && (
                  <div className="cd-empty-state">无匹配题目</div>
                )}
              </CardContent>
            </Card>
            </div>
          )}

          {tab === "analytics" && (
            <div className="cd-stack-md">
              <DailySprintAnalyticsBanner
                ctrl={ctrl}
                onGoStudio={() => {
                  setTab("studio");
                  window.requestAnimationFrame(() => {
                    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                  });
                }}
              />
              <Card
                className="cd-streak-card"
                data-testid="analytics-streak-card"
                aria-label="连练打卡与红转绿统计"
              >
                <CardContent className="cd-streak-card-body">
                  <div className="cd-streak-metrics">
                    <div className="cd-streak-metric">
                      <span className="cd-streak-metric-lbl">当前连练</span>
                      <span className="cd-streak-metric-val cd-mono cd-tabular">
                        {streakStats.currentStreakDays}
                        <span className="cd-streak-metric-unit"> 天</span>
                      </span>
                    </div>
                    <div className="cd-streak-metric">
                      <span className="cd-streak-metric-lbl">历史最长</span>
                      <span className="cd-streak-metric-val cd-mono cd-tabular">
                        {streakStats.bestStreakDays}
                        <span className="cd-streak-metric-unit"> 天</span>
                      </span>
                    </div>
                    <div className="cd-streak-metric">
                      <span className="cd-streak-metric-lbl">红转绿破局</span>
                      <span className="cd-streak-metric-val cd-mono cd-tabular cd-color-green">
                        {streakStats.redToGreenCount}
                        <span className="cd-streak-metric-unit"> 题</span>
                      </span>
                    </div>
                  </div>

                  <div className="cd-streak-14-wrap">
                    <div className="cd-muted-xs">
                      近 14 天活跃（
                      <span className="cd-mono cd-tabular">
                        {streakStats.activeDaysCountLast14}/14
                      </span>{" "}
                      天）
                    </div>
                    <div
                      className="cd-streak-14-row"
                      role="list"
                      aria-label="近 14 天练习活跃度"
                    >
                      {streakStats.activeDaysLast14.map((d) => {
                        const aria = `${d.date}：${
                          d.active ? `${d.count} 次作答` : "无作答"
                        }${d.isToday ? "（今日）" : ""}`;
                        return (
                          <div
                            key={d.date}
                            role="listitem"
                            className="cd-streak-14-item"
                          >
                            <span
                              role="img"
                              aria-label={aria}
                              title={aria}
                              className={`cd-streak-day-cell ${
                                d.active ? "is-active" : "is-idle"
                              } ${d.isToday ? "is-today" : ""}`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
              <div className="cd-kpi-grid">
                <Card>
                  <CardContent className="cd-kpi">
                    <div className="cd-kpi-lbl">题库覆盖进度</div>
                    <div className="cd-kpi-val">
                      {stats.done}
                      <span className="cd-kpi-sub"> / {stats.total}</span>
                    </div>
                    <ProgressBar
                      value={
                        stats.total > 0 ? (stats.done / stats.total) * 100 : 0
                      }
                    />
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="cd-kpi">
                    <div className="cd-kpi-lbl">最近平均得分</div>
                    <div className="cd-kpi-val cd-color-accent">
                      {stats.avg !== null ? stats.avg.toFixed(1) : "—"}
                      <span className="cd-kpi-sub"> / 10</span>
                    </div>
                    <div className="cd-muted-xs">目标 ≥ 8.0 分稳过</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="cd-kpi">
                    <div className="cd-kpi-lbl">今日到期复刷</div>
                    <div
                      className={`cd-kpi-val ${
                        stats.due > 0 ? "cd-color-red" : "cd-color-green"
                      }`}
                    >
                      {stats.due}
                      <span className="cd-kpi-sub"> 题</span>
                    </div>
                    <div className="cd-muted-xs">由 SM-2 算法自动调度</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="cd-kpi">
                    <div className="cd-kpi-lbl">累计有效作答</div>
                    <div className="cd-kpi-val">
                      {stats.totalAttempts}
                      <span className="cd-kpi-sub"> 次</span>
                    </div>
                    <div className="cd-muted-xs">
                      已沉淀新经验 {approvedCount} 条
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div className="cd-charts-grid">
                <Card>
                  <CardHeader>
                    <CardTitle>掌握度环形分布图</CardTitle>
                    <CardDescription>鼠标悬停查看各档题数与占比</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <EChartBox
                      height={250}
                      option={buildDonutOption(
                        {
                          green: stats.green,
                          yellow: stats.yellow,
                          red: stats.red,
                          unseen: stats.unseen
                        },
                        isDark,
                        chartTokens
                      )}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>7 大模块能力雷达图</CardTitle>
                    <CardDescription>一眼识别 Track B / D / 英文短板</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <EChartBox
                      height={250}
                      option={buildRadarOption(
                        stats.moduleRows,
                        isDark,
                        chartTokens
                      )}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>近 15 次得分趋势图</CardTitle>
                    <CardDescription>绿色虚线为 8 分可上场稳过线</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <EChartBox
                      height={250}
                      option={buildTrendOption(
                        collectRecentTrendPoints(ctrl.plugin.progressStore, 15),
                        isDark,
                        chartTokens
                      )}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>分模块掌握度堆叠条状图</CardTitle>
                    <CardDescription>掌握 / 卡壳 / 错题 / 未刷构成对比</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <EChartBox
                      height={250}
                      option={buildModuleStackedBarOption(
                        stats.moduleRows,
                        isDark,
                        chartTokens
                      )}
                    />
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <div className="cd-row-between cd-wrap">
                    <div>
                      <CardTitle>近 14 天刷题打卡热力格</CardTitle>
                      <CardDescription>
                        所有记录同步写至 _drill_data/练习日志/YYYY-MM-DD.md
                      </CardDescription>
                    </div>
                    <div className="cd-row-gap-sm cd-wrap">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => ctrl.openTodayLog()}
                      >
                        <FileText size={14} /> 打开今日日志
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => ctrl.exportWeeklyReport()}
                      >
                        <Calendar size={14} /> 导出近 7 天周报
                      </Button>
                      <Button size="sm" onClick={() => ctrl.syncDashboard()}>
                        <RefreshCw size={14} /> 同步 Markdown 看板
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="cd-heat-row">
                    {buildActivityDays(ctrl.plugin.progressStore, 14).map((d) => (
                      <div
                        key={d.date}
                        className={`cd-heat-cell lvl-${d.level}`}
                        title={`${d.date}：作答 ${d.count} 次`}
                      >
                        <span>{d.label.split("/")[1]}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {tab === "inbox" && (
            <div className="cd-stack-md">
              <Card>
                <CardHeader className="cd-stack-sm">
                  <div className="cd-row-between cd-wrap">
                    <div>
                      <CardTitle>新工作经验待审池</CardTitle>
                      <CardDescription>
                        待确认 {pendingFacts.length} 条 · 已沉淀 {approvedCount} 条。数据保存在 OB 库{" "}
                        <code className="cd-ideal-code">
                          {ctrl.plugin.settings.dataFolder}
                        </code>
                        （<code>fact-inbox.json</code> &{" "}
                        <code>rubric-overrides.json</code>），随 Syncthing 多设备同步。只有你点确认，才会追加到《_原话与细节采集池.md》。
                      </CardDescription>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => setManualInboxOpen((v) => !v)}
                    >
                      <Plus size={14} /> 手动录入经验
                    </Button>
                  </div>

                  {manualInboxOpen && (
                    <div className="cd-manual-fact-form">
                      <div className="cd-row-between cd-wrap">
                        <span className="cd-callout-title">
                          <Lightbulb size={14} /> 手动新增一条待审工作经验
                        </span>
                        <input
                          className="cd-soft-input"
                          style={{ width: 140 }}
                          placeholder="关联题号（如 Q-006）"
                          value={manualInboxQid}
                          onChange={(e) => setManualInboxQid(e.target.value)}
                        />
                      </div>
                      <div className="cd-row-gap-xs cd-wrap">
                        {INBOX_FACT_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            className={`cd-filter-pill ${
                              manualInboxCategory === cat ? "is-active" : ""
                            }`}
                            onClick={() => setManualInboxCategory(cat)}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      <input
                        className="cd-soft-input"
                        placeholder="一句话事实提炼（必填）：如“在弱网测试中用代理限速复现断连重传”"
                        value={manualInboxSummary}
                        onChange={(e) => setManualInboxSummary(e.target.value)}
                      />
                      <textarea
                        className="cd-textarea cd-textarea--sm"
                        placeholder="原话或项目细节描述（必填，保留真实数字/取舍/场景）"
                        value={manualInboxQuote}
                        onChange={(e) => setManualInboxQuote(e.target.value)}
                      />
                      <div className="cd-row-gap-sm">
                        <Button
                          size="sm"
                          disabled={savingManualInbox}
                          onClick={async () => {
                            setSavingManualInbox(true);
                            try {
                              const created = await ctrl.addManualFact({
                                questionId: manualInboxQid || "MANUAL",
                                questionText:
                                  manualInboxQid && manualInboxQid !== "MANUAL"
                                    ? questions.find(
                                        (q) => q.id === manualInboxQid.trim()
                                      )?.question ?? manualInboxQid
                                    : "手动录入工作经验",
                                quote: manualInboxQuote,
                                summary: manualInboxSummary,
                                category: manualInboxCategory
                              });
                              if (created) {
                                setManualInboxOpen(false);
                                setManualInboxSummary("");
                                setManualInboxQuote("");
                                setManualInboxQid("MANUAL");
                              }
                            } finally {
                              setSavingManualInbox(false);
                            }
                          }}
                        >
                          保存到待审池
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setManualInboxOpen(false)}
                        >
                          取消
                        </Button>
                      </div>
                    </div>
                  )}
                </CardHeader>
              </Card>

              {pendingFacts.length === 0 ? (
                <Card>
                  <CardContent className="cd-empty-state">
                    暂无待审新经验。在刷题时顺口提及真实项目细节，AI 会自动抽取到这里等待你把关。
                  </CardContent>
                </Card>
              ) : (
                <div className="cd-two-col">
                  {pendingFacts.map((fact) => (
                    <Card key={fact.id}>
                      <CardHeader>
                        <div className="cd-row-between">
                          <Badge variant="amber">{fact.category}</Badge>
                          <Badge variant="outline">{fact.questionId}</Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="cd-stack-sm">
                        <input
                          className="cd-search-input"
                          value={fact.summary}
                          onChange={(e) =>
                            ctrl.updateFactSummary(fact.id, e.target.value)
                          }
                        />
                        <div className="cd-fact-quote">“{fact.quote}”</div>
                        <div className="cd-muted-xs">
                          建议归属：{fact.suggested_target}
                        </div>
                        <div className="cd-row-gap-sm">
                          <Button
                            size="sm"
                            onClick={() => ctrl.approveFact(fact)}
                          >
                            确认追加采集池
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => ctrl.dismissFact(fact)}
                          >
                            忽略
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              <Card>
                <CardHeader>
                  <CardTitle>个人评分校准清单（仅了解 · 不扣分）</CardTitle>
                  <CardDescription>
                    共 {allSoftRules.length} 条规则（保存在 _drill_data/rubric-overrides.json）。这些点在下次批改时不会扣分，只会进入「提分提醒区」。
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {allSoftRules.length === 0 ? (
                    <div className="cd-empty-state">
                      暂无校准规则。在刷题评分卡片中点击任意「遗漏关键点」即可设为仅了解并添加备注。
                    </div>
                  ) : (
                    <div className="cd-bonus-list">
                      {allSoftRules.map((r) => (
                        <div key={r.id} className="cd-bonus-item">
                          <div className="cd-row-between cd-wrap">
                            <div className="cd-row-gap-xs cd-wrap">
                              <Badge
                                variant={
                                  r.scope === "global" ? "default" : "outline"
                                }
                              >
                                {r.scope === "global"
                                  ? "全局同类题"
                                  : r.questionId ?? "单题"}
                              </Badge>
                              <span className="cd-bonus-point">{r.point}</span>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => ctrl.removeSoftRule(r.id)}
                            >
                              <Trash2 size={13} /> 取消忽略
                            </Button>
                          </div>
                          {r.note && (
                            <div className="cd-bonus-note">你的备注：{r.note}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </main>
        </div>

        {/* Floating Top Question Switcher (appears when "面试题进度" scrolls out of view) */}
        {tab === "studio" &&
          showFloatingSwitcher &&
          ctrl.sessionSlots.length > 0 && (
            <nav
              className="cd-float-switcher"
              aria-label="悬浮切换面试题"
            >
              {ctrl.sessionSlots.map((s, idx) => {
                const isActive = idx === ctrl.activeSlotIndex;
                const lastR = s.evalRounds[s.evalRounds.length - 1];
                const statusCls =
                  s.status === "grading"
                    ? "is-grading"
                    : s.status === "queued"
                    ? "is-queued"
                    : s.status === "error"
                    ? "is-error"
                    : lastR
                    ? `is-done-${lastR.evalResult.verdict}`
                    : "is-idle";

                const statusText =
                  s.status === "grading"
                    ? "批改中"
                    : s.status === "queued"
                    ? "排队"
                    : s.status === "error"
                    ? "失败"
                    : lastR
                    ? `${lastR.evalResult.score}分`
                    : "待答";

                return (
                  <button
                    key={s.question.id}
                    type="button"
                    className={`cd-float-q ${statusCls} ${
                      isActive ? "is-active" : ""
                    }`}
                    title={`第 ${idx + 1} 题 · ${s.question.id}（${statusText}）\n${s.question.question}`}
                    onClick={() => {
                      if (idx === ctrl.activeSlotIndex) {
                        scrollToTop();
                      } else {
                        ctrl.selectSlot(idx);
                      }
                    }}
                  >
                    <span className={`cd-float-dot ${statusCls}`} />
                    <span className="cd-float-idx">{idx + 1}</span>
                    <span className="cd-mono cd-float-qid">{s.question.id}</span>
                    <span className="cd-float-meta">
                      {s.status === "grading" ? (
                        <Loader2 size={10} className="cd-spin" />
                      ) : (
                        statusText
                      )}
                    </span>
                  </button>
                );
              })}
            </nav>
          )}

        {/* Left-Side Vertical Current-Question MOC Floating Capsule */}
        {tab === "studio" && mocItems.length > 0 && (
          <nav
            className="cd-moc-dock"
            aria-label="当前题目目录导航"
          >
            <button
              type="button"
              className="cd-moc-btn cd-moc-edge"
              aria-label="回到顶部"
              title="回到顶部"
              onClick={scrollToTop}
            >
              <ArrowUp size={13} />
            </button>
            <div className="cd-moc-divider" />
            <div className="cd-moc-items">
              {mocItems.map((item) => {
                const isActive = activeMocId === item.id;
                let verdictCls = "";
                if (item.kind === "eval" && slot) {
                  const idx = Number(item.id.replace("anchor-eval-", ""));
                  const round = slot.evalRounds[idx];
                  if (round?.evalResult?.verdict) {
                    verdictCls = `is-verdict-${round.evalResult.verdict}`;
                  }
                }
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`cd-moc-btn cd-moc-item ${verdictCls} ${
                      isActive ? "is-active" : ""
                    }`}
                    title={item.title}
                    onClick={() => scrollToAnchor(item.id)}
                  >
                    {verdictCls && <span className={`cd-moc-dot ${verdictCls}`} />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="cd-moc-divider" />
            <button
              type="button"
              className="cd-moc-btn cd-moc-edge"
              aria-label="直达底部"
              title="直达底部"
              onClick={scrollToBottom}
            >
              <ArrowDown size={13} />
            </button>
          </nav>
        )}

        {/* Bottom-Left Floating Task Queue Card (scoped to this tab, fixes QA0-01!) */}
        <TaskQueueDock
          ctrl={ctrl}
          onDockOpenChange={setDockOpen}
          onJumpToQuestion={(qid) => {
            ctrl.jumpToQuestionId(qid);
            setTab("studio");
          }}
          onJumpToTask={(task) => {
            const targetTab = ctrl.jumpToTask(task);
            setTab(targetTab);
          }}
        />

        {/* Bottom-Right Floating AI Coach Orb */}
        <AiCoachOrb
          ctrl={ctrl}
          open={coachOrbOpen}
          onToggle={toggleCoachOrb}
          onClose={closeCoachOrb}
          orbButtonRef={orbButtonRef}
          activeTabLabel={MAIN_TAB_LABELS[tab]}
          activeQuestion={q}
          activeMastery={qMastery}
          activeLanguageMode={
            tab === "english"
              ? "en-l2"
              : ctrl.plugin.settings.defaultLanguageMode ?? "zh"
          }
          onInsertL2Phrase={handleInsertL2Phrase}
          onOpenSettings={() => ctrl.openSettings()}
        />

        {/* Keyboard Shortcut Cheat Dialog (?) */}
        <ShortcutCheatDialog
          open={shortcutDialogOpen}
          onClose={() => setShortcutDialogOpen(false)}
          restoreFocusRef={shortcutBtnRef}
        />

        {/* Red-to-Green Attempt Evolution Diff Dialog (Studio & History entry) */}
        <AnswerDiffPanel
          open={diffTarget !== null}
          questionId={diffTarget?.questionId ?? ""}
          questionText={diffTarget?.questionText ?? ""}
          attempts={diffTarget?.attempts ?? []}
          onClose={() => setDiffTarget(null)}
        />
      </div>
    </div>
  );
};
