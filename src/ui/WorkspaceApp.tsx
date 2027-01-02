import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  FlaskConical,
  Globe,
  History,
  Keyboard,
  Languages,
  Lightbulb,
  RefreshCw,
  Settings,
  Target,
  Timer,
  Zap
} from "lucide-react";
import { Notice } from "obsidian";
import { readChartThemeTokens, type ModuleStatRow } from "../chartOptions";
import { buildQuestionMocItems } from "../moc";
import { formatSectionLabel } from "../parser";
import { ALT_TAB_ORDER, resolveShortcutAction } from "../shortcuts";
import { formatLocalDate, getMastery } from "../sm2";
import type { DrillController } from "../state";
import {
  isWorkspaceTab,
  normalizeUiColorPalette,
  normalizeUiSurfaceEdition,
  normalizeUiThemePreset,
  type DrillAttempt,
  type Mastery,
  type UiThemePreset,
  type WorkspaceTab
} from "../types";
import { AiCoachOrb } from "./AiCoachOrb";
import { AtelierThemePicker } from "./AtelierThemePicker";
import { appendL2PhraseSafe } from "./aiCoachHelpers";
import { AnalyticsTab } from "./AnalyticsTab";
import { AnswerDiffPanel } from "./AnswerDiffPanel";
import { CheatSheetModal } from "./CheatSheetModal";
import { EnglishL2Tab } from "./EnglishL2Tab";
import { FactInboxTab } from "./FactInboxTab";
import { HistoryReviewTab } from "./HistoryReviewTab";
import { LearnLabTab } from "./LearnLabTab";
import { MockInterviewTab } from "./MockInterviewTab";
import { QuestionBankTab } from "./QuestionBankTab";
import { ShortcutCheatDialog } from "./ShortcutCheatDialog";
import { StudioFloatingControls } from "./StudioFloatingControls";
import { StudioTab } from "./StudioTab";
import { TaskQueueDock } from "./TaskQueueDock";
import { Button, TabsBar } from "./primitives";
import { useController, useThemeSnapshot } from "./shared";

const MAIN_TAB_LABELS: Record<WorkspaceTab, string> = {
  learn: "学习工坊",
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
  {
    id: "azure",
    label: "晴空",
    title: "Azure Lab 晴空实验室（适合仪表盘与模考）"
  }
];

export const WorkspaceApp: React.FC<{ ctrl: DrillController }> = ({ ctrl }) => {
  useController(ctrl);
  const appRef = useRef<HTMLDivElement | null>(null);
  const orbButtonRef = useRef<HTMLButtonElement | null>(null);
  const shortcutBtnRef = useRef<HTMLButtonElement | null>(null);
  const cheatSheetBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stepperRef = useRef<HTMLDivElement | null>(null);
  const historyDetailsRef = useRef<HTMLDivElement | null>(null);
  const prevSlotKeyRef = useRef<string | null>(null);
  const lastCtrlEnterAtRef = useRef(0);

  const themePreset = normalizeUiThemePreset(ctrl.plugin.settings.uiThemePreset);
  const surfaceEdition = normalizeUiSurfaceEdition(ctrl.plugin.settings.uiSurfaceEdition);
  const colorPalette = normalizeUiColorPalette(ctrl.plugin.settings.uiColorPalette);
  const themeSnap = useThemeSnapshot(appRef);
  const isDark = themeSnap.isDark;
  const chartTokens = useMemo(
    () => readChartThemeTokens(appRef.current, themePreset, isDark),
    [themePreset, isDark, themeSnap.tokenSignature]
  );

  const [tab, setTab] = useState<WorkspaceTab>("studio");
  const [focusMode, setFocusMode] = useState<boolean>(() => surfaceEdition.startsWith("atelier"));
  const [coachOrbOpen, setCoachOrbOpen] = useState(false);
  const [shortcutDialogOpen, setShortcutDialogOpen] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [hintToggleSignal, setHintToggleSignal] = useState(0);
  const [showFloatingSwitcher, setShowFloatingSwitcher] = useState(false);
  const [activeMocId, setActiveMocId] = useState("anchor-question");
  const [diffTarget, setDiffTarget] = useState<{
    questionId: string;
    questionText: string;
    attempts: DrillAttempt[];
  } | null>(null);

  // Lifted JD Prep state so jumping to Studio and returning preserves pasted JD & pack
  const [jdPanelOpen, setJdPanelOpen] = useState(false);
  const [jdText, setJdText] = useState("");
  const [jdActivePresetId, setJdActivePresetId] = useState<string | null>(null);

  useEffect(() => {
    setFocusMode(surfaceEdition.startsWith("atelier"));
  }, [surfaceEdition]);

  // Consume cross-view tab navigation requests from SidebarApp (idempotent, no extra notify)
  useEffect(() => {
    if (!ctrl.requestedWorkspaceTab) return;
    const next = ctrl.consumeRequestedWorkspaceTab();
    if (!next || !isWorkspaceTab(next)) return;
    setTab(next);
    if (next === "studio") {
      window.requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }, [ctrl, ctrl.requestedWorkspaceTab, ctrl.version]);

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
      { root, threshold: 0.05 }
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
    if (id === "anchor-history") {
      const btn = container.querySelector<HTMLButtonElement>(
        '[data-moc-id="anchor-history"] .cd-collapsible-toggle[aria-expanded="false"]'
      );
      btn?.click();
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

  const jumpToStudio = useCallback((smoothScrollTop = false) => {
    setTab("studio");
    if (smoothScrollTop) {
      window.requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }, []);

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

  const triggerActiveSubmit = useCallback((): boolean => {
    const now = Date.now();
    if (now - lastCtrlEnterAtRef.current < 150) return false;
    if (tab === "studio" && q && slot) {
      if (slot.status === "queued" || slot.status === "grading") return false;
      if (slot.evalRounds.length > 0 && slot.followUpDraft.trim()) { lastCtrlEnterAtRef.current = now; ctrl.submitSlot(q.id, true, false); return true; }
      if (slot.draft.trim()) { lastCtrlEnterAtRef.current = now; ctrl.submitSlot(q.id, false, hasNextIdle); return true; }
      return false;
    }
    if (tab === "mock" && ctrl.mockSession) {
      const s = ctrl.mockSession;
      const ms = s.slots[s.activeSlotIndex];
      if (!ms || ms.status === "queued" || ms.status === "grading") return false;
      if (ms.evalRounds.length > 0 && ms.followUpDraft.trim()) { lastCtrlEnterAtRef.current = now; ctrl.submitMockSlot(ms.question.id, true, false); return true; }
      if (ms.draft.trim()) {
        const nextIdx = s.slots.findIndex((it, i) => i !== s.activeSlotIndex && it.status === "idle" && it.evalRounds.length === 0);
        lastCtrlEnterAtRef.current = now; ctrl.submitMockSlot(ms.question.id, false, nextIdx !== -1); return true;
      }
      return false;
    }
    if (tab === "english" && appRef.current) {
      lastCtrlEnterAtRef.current = now;
      appRef.current.dispatchEvent(new CustomEvent("career-drill:submit-english-l2", { bubbles: true }));
      return true;
    }
    return false;
  }, [ctrl, tab, q, slot, hasNextIdle]);

  // Global keyboard shortcuts (focus-safe for editable targets)
  useEffect(() => {
    const onScopeSubmit = () => {
      triggerActiveSubmit();
    };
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
          code: e.code,
          keyCode: e.keyCode,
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
          cheatSheetDialogOpen: cheatSheetOpen,
          diffDialogOpen: diffTarget !== null,
          coachOrbOpen
        }
      );
      if (!action) return;

      if (action.type === "close-top-layer") {
        e.preventDefault();
        if (action.layer === "shortcuts") {
          setShortcutDialogOpen(false);
        } else if (action.layer === "cheat-sheet") {
          setCheatSheetOpen(false);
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
        if (triggerActiveSubmit()) {
          e.preventDefault();
        }
      }
    };

    const appEl = appRef.current;
    appEl?.addEventListener("career-drill:submit-active", onScopeSubmit);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      appEl?.removeEventListener("career-drill:submit-active", onScopeSubmit);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    ctrl,
    tab,
    q,
    slot,
    hasNextIdle,
    shortcutDialogOpen,
    cheatSheetOpen,
    diffTarget,
    coachOrbOpen,
    toggleCoachOrb,
    closeCoachOrb,
    triggerActiveSubmit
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
            message:
              res.reason === "duplicate" ? "草稿已包含此句" : "无法插入空短句"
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
          message:
            res.reason === "duplicate" ? "草稿已包含此句" : "无法插入空短句"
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

  const sectionOptions = useMemo(
    () => [
      { value: "ALL", label: `全部模块（${questions.length}）` },
      ...sections.map((s) => ({ value: s, label: formatSectionLabel(s) }))
    ],
    [questions.length, sections]
  );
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
      data-redesign={surfaceEdition}
      data-palette={colorPalette}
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
              已刷 {stats.done} / {stats.total}
            </div>
          </div>
        </div>

        <TabsBar
          className="cd-navbar-tabs"
          activeId={tab}
          onChange={(id) => setTab(id as WorkspaceTab)}
          items={[
            { id: "learn", label: "学习工坊", icon: <FlaskConical size={14} /> },
            { id: "studio", label: "刷题工作台", icon: <Target size={14} /> },
            { id: "english", label: "外企英语", icon: <Languages size={14} /> },
            {
              id: "mock",
              label: ctrl.mockSession ? "模拟面试 · 进行中" : "模拟面试",
              icon: <Timer size={14} />
            },
            { id: "history", label: "作答记录", icon: <History size={14} /> },
            { id: "bank", label: "题库总览", icon: <BookOpen size={14} /> },
            {
              id: "analytics",
              label: "数据仪表盘",
              icon: <BarChart3 size={14} />
            },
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
          <AtelierThemePicker
            ctrl={ctrl}
            surfaceEdition={surfaceEdition}
            colorPalette={colorPalette}
          />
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
            <div key={tab} className="cd-tab-stage">
            {tab === "learn" && <LearnLabTab ctrl={ctrl} onJumpToStudio={(qid) => { if (ctrl.jumpToQuestionId(qid)) jumpToStudio(true); }} />}
            {tab === "studio" && (
              <StudioTab
                ctrl={ctrl}
                slot={slot}
                q={q}
                qProg={qProg}
                qMastery={qMastery}
                qSoftRules={qSoftRules}
                qGuide={qGuide}
                qDiagnostic={qDiagnostic}
                qRankedAmmo={qRankedAmmo}
                qMergedAttempts={qMergedAttempts}
                isPostSubmit={isPostSubmit}
                redCount={stats.red}
                sectionOptions={sectionOptions}
                modeOptions={modeOptions}
                sizeOptions={sizeOptions}
                hintToggleSignal={hintToggleSignal}
                hasNextIdle={hasNextIdle}
                isInitialPending={isInitialPending}
                isFollowUpPending={isFollowUpPending}
                stepperRef={stepperRef}
                historyDetailsRef={historyDetailsRef}
                onScrollToAnchor={scrollToAnchor}
                onOpenDiff={openDiffForQuestion}
                onOpenCheatSheet={() => setCheatSheetOpen(true)}
                cheatSheetBtnRef={cheatSheetBtnRef}
                focusMode={focusMode}
                onToggleFocusMode={() => setFocusMode((v) => !v)}
                onJumpToLearn={(qid) => { ctrl.setLearnTargetQuestion(qid); setTab("learn"); }}
              />
            )}

            {tab === "english" && <EnglishL2Tab ctrl={ctrl} />}

            {tab === "mock" && (
              <MockInterviewTab
                ctrl={ctrl}
                onJumpToStudio={() => jumpToStudio(true)}
              />
            )}

            {tab === "history" && (
              <HistoryReviewTab
                ctrl={ctrl}
                doneCount={stats.done}
                onJumpToStudio={() => jumpToStudio(false)}
                onOpenDiff={openDiffForQuestion}
              />
            )}

            {tab === "bank" && (
              <QuestionBankTab
                ctrl={ctrl}
                stats={{
                  total: stats.total,
                  unseen: stats.unseen,
                  red: stats.red,
                  yellow: stats.yellow,
                  green: stats.green
                }}
                sectionOptions={sectionOptions}
                jdPanelOpen={jdPanelOpen}
                onJdPanelOpenChange={setJdPanelOpen}
                jdText={jdText}
                onJdTextChange={setJdText}
                jdActivePresetId={jdActivePresetId}
                onJdActivePresetIdChange={setJdActivePresetId}
                onJumpToStudio={jumpToStudio}
              />
            )}

            {tab === "analytics" && (
              <AnalyticsTab
                ctrl={ctrl}
                stats={stats}
                approvedCount={approvedCount}
                isDark={isDark}
                chartTokens={chartTokens}
                onGoStudio={() => jumpToStudio(true)}
                onGoMock={() => setTab("mock")}
              />
            )}

            {tab === "inbox" && (
              <FactInboxTab
                ctrl={ctrl}
                questions={questions}
                pendingFacts={pendingFacts}
                approvedCount={approvedCount}
                allSoftRules={allSoftRules}
              />
            )}
            </div>
          </main>
        </div>

        {/* Studio Floating Question Switcher & Left MOC Capsule */}
        {tab === "studio" && (
          <StudioFloatingControls
            ctrl={ctrl}
            showFloatingSwitcher={showFloatingSwitcher && !focusMode}
            mocItems={mocItems}
            activeMocId={activeMocId}
            slot={slot}
            onScrollToTop={scrollToTop}
            onScrollToBottom={scrollToBottom}
            onScrollToAnchor={scrollToAnchor}
          />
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

        {/* Pre-Interview 10-Minute One-Pager Cheat Sheet Modal */}
        <CheatSheetModal
          open={cheatSheetOpen}
          onClose={() => setCheatSheetOpen(false)}
          restoreFocusRef={cheatSheetBtnRef}
          questions={questions}
          progressMap={items}
          ammoCards={ctrl.plugin.projectAmmoBundle.cards}
          guidesById={ctrl.plugin.spokenGuideBundle.guidesById}
          diagnosticsById={ctrl.plugin.spokenGuideBundle.diagnosticsById}
          vaultBufferLines={ctrl.plugin.spokenGuideBundle.l2BufferLines}
          softRules={allSoftRules}
          snapshotVersion={ctrl.version}
          onJumpToQuestion={(qid) => {
            setCheatSheetOpen(false);
            if (ctrl.jumpToQuestionId(qid)) {
              setTab("studio");
              window.requestAnimationFrame(() => {
                scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
              });
            } else {
              try {
                new Notice(`未在当前题库中找到 ${qid}`);
              } catch {
                // Ignore in environments without Obsidian Notice
              }
            }
          }}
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
