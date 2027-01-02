import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LayoutPanelLeft,
  Moon,
  PanelRight,
  RotateCcw,
  ShieldCheck,
  Sun
} from "lucide-react";
import CareerDrillPlugin from "../src/main";
import { SidebarApp } from "../src/ui/SidebarApp";
import { WorkspaceApp } from "../src/ui/WorkspaceApp";
import {
  DEFAULT_SETTINGS,
  normalizeUiThemePreset,
  type CareerDrillSettings,
  type EngineMode,
  type ProgressStore,
  type SpokenGuideEntry,
  type UiThemePreset
} from "../src/types";
import {
  PREVIEW_DATA_FOLDER,
  createInitialVaultFiles
} from "./fixture-vault";
import { spawn as mockSpawn } from "./mock-node";
import {
  App,
  FileSystemAdapter,
  Notice,
  getMockCallCount,
  getMockDelayMs,
  getMockLastError,
  getMockLastPrompt,
  getMockMode,
  setMockDelayMs,
  setMockMode,
  subscribeMockMode,
  type MockMode
} from "./mock-obsidian";

const PREVIEW_DEFAULT_SETTINGS: Partial<CareerDrillSettings> = {
  ...DEFAULT_SETTINGS,
  engineMode: "llm-api",
  apiFormat: "openai-compatible",
  apiBaseUrl: "http://preview.mock/v1",
  apiKey: "preview-mock-key",
  apiModel: "preview-mock-grader",
  apiTemperature: 0.2,
  autoSyncDashboard: true,
  autoWriteDailyLog: true,
  uiSurfaceEdition: "classic",
  uiColorPalette: "linen"
};

export type RedesignEdition =
  | "classic"
  | "atelier-zen"
  | "atelier-glass"
  | "atelier-3d"
  | "atelier-spatial";

export type PreviewPalette =
  | "linen"
  | "matcha"
  | "twilight"
  | "aurora"
  | "rose"
  | "ink";

const REDESIGN_EDITIONS: ReadonlyArray<{
  id: RedesignEdition;
  label: string;
  title: string;
}> = [
  { id: "classic", label: "原版", title: "当前线上 Obsidian v4.6.0 样式" },
  {
    id: "atelier-zen",
    label: "Atelier 基准",
    title: "Atelier 静谧纸本（当前布局基准）"
  },
  {
    id: "atelier-glass",
    label: "毛玻璃流光",
    title: "方案一 · Aurora Glass：氛围极光画布 + 通透毛玻璃面板 + 镜面高光"
  },
  {
    id: "atelier-3d",
    label: "3D 软浮雕",
    title: "方案二 · Tactile 3D：立体双层阴影 + 物理按压3D按钮 + 凹陷书写槽"
  },
  {
    id: "atelier-spatial",
    label: "空间景深",
    title: "方案三 · Spatial Vision：悬浮空间玻璃窗 + 凝视微抬升 + 悬浮胶囊导航"
  }
];

const PREVIEW_PALETTES: ReadonlyArray<{
  id: PreviewPalette;
  label: string;
  swatch: string;
}> = [
  { id: "linen", label: "暖亚麻", swatch: "#b5462a" },
  { id: "matcha", label: "青瓷抹茶", swatch: "#1f6b52" },
  { id: "twilight", label: "暮光靛蓝", swatch: "#2553a8" },
  { id: "aurora", label: "极光紫青", swatch: "#6d28d9" },
  { id: "rose", label: "烟粉陶釉", swatch: "#9d3454" },
  { id: "ink", label: "玄墨黑金", swatch: "#18181b" }
];

function normalizeRedesign(raw: string | null | undefined): RedesignEdition {
  if (
    raw === "atelier-zen" ||
    raw === "atelier-glass" ||
    raw === "atelier-3d" ||
    raw === "atelier-spatial"
  ) {
    return raw;
  }
  if (raw === "atelier" || raw === "atelier-gallery") {
    return "atelier-zen";
  }
  return "classic";
}

function normalizePalette(raw: string | null | undefined): PreviewPalette {
  if (
    raw === "matcha" ||
    raw === "twilight" ||
    raw === "aurora" ||
    raw === "rose" ||
    raw === "ink"
  ) {
    return raw;
  }
  return "linen";
}

function readInitialRedesign(): RedesignEdition {
  if (typeof window === "undefined") return "classic";
  const params = new URLSearchParams(window.location.search);
  return normalizeRedesign(params.get("design"));
}

function readInitialPalette(): PreviewPalette {
  if (typeof window === "undefined") return "linen";
  const params = new URLSearchParams(window.location.search);
  return normalizePalette(params.get("palette"));
}

function applyRedesignAttr(edition: RedesignEdition): void {
  const safe = normalizeRedesign(edition);
  document.documentElement.setAttribute("data-redesign", safe);
  document.body.setAttribute("data-redesign", safe);
  try {
    const url = new URL(window.location.href);
    if (safe === "classic") url.searchParams.delete("design");
    else url.searchParams.set("design", safe);
    window.history.replaceState({}, "", url.toString());
  } catch {
    // ignore history errors in restricted sandboxes
  }
}

function applyPaletteAttr(palette: PreviewPalette): void {
  const safe = normalizePalette(palette);
  document.documentElement.setAttribute("data-palette", safe);
  document.body.setAttribute("data-palette", safe);
  try {
    const url = new URL(window.location.href);
    if (safe === "linen") url.searchParams.delete("palette");
    else url.searchParams.set("palette", safe);
    window.history.replaceState({}, "", url.toString());
  } catch {
    // ignore history errors in restricted sandboxes
  }
}

interface PreviewControlHandle {
  setMockMode: (mode: MockMode) => void;
  getMockMode: () => MockMode;
  setMockDelayMs: (ms: number) => void;
  getMockDelayMs: () => number;
  resetVault: () => Promise<void>;
  getVaultSnapshot: () => {
    files: Record<string, string>;
    progress: ProgressStore;
    totalAttempts: number;
    mockMode: MockMode;
    mockCallCount: number;
    lastError: string | null;
  };
  invokeSpawnCheck: () => { threw: boolean; message: string };
  jumpToQuestion: (questionId: string) => void;
  setTheme: (theme: "light" | "dark") => void;
  setThemePreset: (preset: UiThemePreset) => void;
  getThemePreset: () => UiThemePreset;
  setRedesign: (edition: RedesignEdition) => void;
  getRedesign: () => RedesignEdition;
  setPalette: (palette: PreviewPalette) => void;
  getPalette: () => PreviewPalette;
  setEngineMode: (mode: EngineMode) => void;
  getEngineMode: () => EngineMode;
  getPersona: () => string;
  getSlotRoundInfo: (questionId: string) => {
    evalCount: number;
    taskCount: number;
    reserved: number;
  } | null;
  tryDirectFollowUpSubmit: (questionId: string) => {
    tasksBefore: number;
    tasksAfter: number;
  };
  getLastMockPrompt: () => string;
  getLastTaskLanguageMode: () => string | null;
  setViewMode: (mode: "workspace" | "sidebar") => void;
  getViewMode: () => "workspace" | "sidebar";
  patchSpokenGuide: (
    questionId: string,
    patch: Partial<SpokenGuideEntry>
  ) => void;
  forceCurrentSlotError: (errorMessage: string) => void;
  setSlotDraftById: (questionId: string, draft: string) => void;
  getSlotDraftById: (questionId: string) => string | null;
  getUnsavedDraftCacheSize: () => number;
  startNewSessionBatch: (size?: number) => void;
  startRedDrillBatch: () => boolean;
  startDailySprintBatch: () => number;
  loadRemediationBatch: (questionIds: string[]) => number;
  seedEvalRoundOnSlot: (
    questionId: string,
    userAnswer: string,
    durationSec: number
  ) => void;
  seedStreakProgressFixture: () => void;
}

declare global {
  interface Window {
    __CAREER_DRILL_PREVIEW__?: PreviewControlHandle;
  }
}

function countTotalAttempts(progress: ProgressStore): number {
  let total = 0;
  for (const item of Object.values(progress.items ?? {})) {
    total += Array.isArray(item.history) ? item.history.length : 0;
  }
  return total;
}

function applyBodyTheme(isDark: boolean): void {
  document.body.classList.remove("theme-light", "theme-dark");
  document.body.classList.add(isDark ? "theme-dark" : "theme-light");
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.classList.toggle("theme-dark", isDark);
  document.documentElement.classList.toggle("theme-light", !isDark);
}

function applyThemePresetAttr(preset: UiThemePreset): void {
  const safe = normalizeUiThemePreset(preset);
  document.documentElement.setAttribute("data-theme", safe);
  document.body.setAttribute("data-theme", safe);
}

const adapter = new FileSystemAdapter(createInitialVaultFiles());
const mockApp = new App(adapter);
const plugin = new CareerDrillPlugin(
  mockApp as unknown as CareerDrillPlugin["app"],
  {
    id: "career-drill",
    name: "Career Drill (Preview Sandbox)",
    version: "3.0.0-preview",
    author: "CareerDrill",
    minAppVersion: "1.5.0",
    description: "Offline browser preview sandbox"
  }
);

async function initPlugin(): Promise<void> {
  await plugin.saveData({ ...PREVIEW_DEFAULT_SETTINGS });
  await plugin.onload();
  await plugin.ensureLoaded();
}

async function resetSandboxVault(): Promise<void> {
  adapter.reset(createInitialVaultFiles());
  setMockMode("normal");
  plugin.controller.tasks = [];
  plugin.controller.sessionSlots = [];
  plugin.controller.activeSlotIndex = 0;
  plugin.controller.sessionLabel = null;
  plugin.controller.mockSession = null;
  plugin.controller.activeMockReport = null;
  plugin.controller.l2DraftsByQid = {};
  plugin.controller.l2UndoByQid = {};
  plugin.controller.clearUnsavedDraftCache();
  plugin.controller.invalidateDailySprintPack();
  await plugin.saveData({ ...PREVIEW_DEFAULT_SETTINGS });
  await plugin.loadSettings();
  await plugin.reloadAllData();
  plugin.controller.startNewSession(plugin.controller.sessionSize, true);
  plugin.controller.notify();
  new Notice("已重置内存夹具至初始 20 条作答记录");
}

const MOCK_MODES: Array<{
  id: MockMode;
  label: string;
  title: string;
  icon: React.ReactNode;
}> = [
  {
    id: "normal",
    label: "正常",
    title: "normal 模式：确定性结构化 Mock 评分响应",
    icon: <CheckCircle2 size={13} />
  },
  {
    id: "slow",
    label: "慢响应",
    title: "slow 模式：延迟 1800ms 后返回，验证批改中与任务队列计时",
    icon: <Clock size={13} />
  },
  {
    id: "error",
    label: "模拟报错",
    title: "error 模式：返回 HTTP 500，验证错误态与草稿保留",
    icon: <AlertTriangle size={13} />
  }
];

const PreviewShell: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mockMode, setMockModeState] = useState<MockMode>(getMockMode());
  const [isDark, setIsDark] = useState<boolean>(() =>
    document.body.classList.contains("theme-dark")
  );
  const [resetting, setResetting] = useState(false);
  const [viewMode, setViewModeState] = useState<"workspace" | "sidebar">(
    "workspace"
  );
  const [redesign, setRedesignState] = useState<RedesignEdition>(() =>
    readInitialRedesign()
  );
  const [palette, setPaletteState] = useState<PreviewPalette>(() =>
    readInitialPalette()
  );
  const redesignRef = React.useRef<RedesignEdition>(redesign);
  const paletteRef = React.useRef<PreviewPalette>(palette);
  const setRedesign = (edition: RedesignEdition) => {
    const safe = normalizeRedesign(edition);
    redesignRef.current = safe;
    setRedesignState(safe);
    applyRedesignAttr(safe);
    void plugin.controller.setSurfaceEdition(safe);
  };
  const setPalette = (next: PreviewPalette) => {
    const safe = normalizePalette(next);
    paletteRef.current = safe;
    setPaletteState(safe);
    applyPaletteAttr(safe);
    void plugin.controller.setColorPalette(safe);
  };
  const viewModeRef = React.useRef<"workspace" | "sidebar">("workspace");
  const setViewMode = (mode: "workspace" | "sidebar") => {
    const safe = mode === "sidebar" ? "sidebar" : "workspace";
    viewModeRef.current = safe;
    setViewModeState(safe);
  };
  const [statsSummary, setStatsSummary] = useState({ questions: 0, attempts: 0 });

  useEffect(() => {
    const syncStats = () => {
      setStatsSummary({
        questions: plugin.questions.length,
        attempts: countTotalAttempts(plugin.progressStore)
      });
    };

    const unsubMock = subscribeMockMode((m) => setMockModeState(m));
    const unsubCtrl = plugin.controller.subscribe(() => {
      syncStats();
      applyThemePresetAttr(
        normalizeUiThemePreset(plugin.settings.uiThemePreset)
      );
      const nextRedesign = normalizeRedesign(plugin.settings.uiSurfaceEdition);
      if (redesignRef.current !== nextRedesign) {
        redesignRef.current = nextRedesign;
        setRedesignState(nextRedesign);
        applyRedesignAttr(nextRedesign);
      }
      const nextPalette = normalizePalette(plugin.settings.uiColorPalette);
      if (paletteRef.current !== nextPalette) {
        paletteRef.current = nextPalette;
        setPaletteState(nextPalette);
        applyPaletteAttr(nextPalette);
      }
    });

    initPlugin()
      .then(() => {
        const initEd = readInitialRedesign();
        const initPal = readInitialPalette();
        plugin.settings.uiSurfaceEdition = initEd;
        plugin.settings.uiColorPalette = initPal;
        redesignRef.current = initEd;
        paletteRef.current = initPal;
        setRedesignState(initEd);
        setPaletteState(initPal);
        applyRedesignAttr(initEd);
        applyPaletteAttr(initPal);
        applyThemePresetAttr(
          normalizeUiThemePreset(plugin.settings.uiThemePreset)
        );
        syncStats();
        setReady(true);
      })
      .catch((err: unknown) => {
        setLoadError((err as Error)?.message ?? String(err));
      });

    window.__CAREER_DRILL_PREVIEW__ = {
      setMockMode: (mode: MockMode) => {
        setMockMode(mode);
      },
      getMockMode: () => getMockMode(),
      setMockDelayMs: (ms: number) => setMockDelayMs(ms),
      getMockDelayMs: () => getMockDelayMs(),
      resetVault: async () => {
        await resetSandboxVault();
      },
      getVaultSnapshot: () => {
        const files = adapter.snapshot();
        const rawProgress = files[`${PREVIEW_DATA_FOLDER}/progress.json`];
        const parsedProgress = rawProgress
          ? (JSON.parse(rawProgress) as ProgressStore)
          : { version: 1, updatedAt: "", items: {} };
        return {
          files,
          progress: parsedProgress,
          totalAttempts: countTotalAttempts(parsedProgress),
          mockMode: getMockMode(),
          mockCallCount: getMockCallCount(),
          lastError: getMockLastError()
        };
      },
      invokeSpawnCheck: () => {
        try {
          mockSpawn();
          return { threw: false, message: "unexpected success" };
        } catch (err: unknown) {
          return {
            threw: true,
            message: (err as Error)?.message ?? String(err)
          };
        }
      },
      jumpToQuestion: (questionId: string) => {
        plugin.controller.jumpToQuestionId(questionId);
      },
      setTheme: (theme: "light" | "dark") => {
        const nextDark = theme === "dark";
        applyBodyTheme(nextDark);
        setIsDark(nextDark);
      },
      setThemePreset: (preset: UiThemePreset) => {
        const safe = normalizeUiThemePreset(preset);
        applyThemePresetAttr(safe);
        void plugin.controller.setThemePreset(safe);
      },
      getThemePreset: () =>
        normalizeUiThemePreset(plugin.settings.uiThemePreset),
      setRedesign: (edition: RedesignEdition) => setRedesign(edition),
      getRedesign: () => redesignRef.current,
      setPalette: (p: PreviewPalette) => setPalette(p),
      getPalette: () => paletteRef.current,
      setEngineMode: (mode: EngineMode) => {
        void plugin.controller.setEngineModeExplicit(mode);
      },
      getEngineMode: () => plugin.settings.engineMode,
      getPersona: () => plugin.settings.interviewerPersona,
      getSlotRoundInfo: (questionId: string) => {
        const slot = plugin.controller.sessionSlots.find(
          (s) => s.question.id === questionId
        );
        if (!slot) return null;
        const taskCount = plugin.controller.tasks.filter(
          (t) => t.questionId === questionId
        ).length;
        return {
          evalCount: slot.evalRounds.length,
          taskCount,
          reserved: plugin.controller.getSlotReservedRoundCount(slot, "studio")
        };
      },
      tryDirectFollowUpSubmit: (questionId: string) => {
        const slot = plugin.controller.sessionSlots.find(
          (s) => s.question.id === questionId
        );
        if (slot) slot.followUpDraft = "尝试发起第 4 轮追问";
        const tasksBefore = plugin.controller.tasks.length;
        plugin.controller.submitSlot(questionId, true, false);
        const tasksAfter = plugin.controller.tasks.length;
        return { tasksBefore, tasksAfter };
      },
      getLastMockPrompt: () => getMockLastPrompt(),
      getLastTaskLanguageMode: () => plugin.controller.tasks[0]?.languageMode ?? null,
      setViewMode: (mode: "workspace" | "sidebar") => setViewMode(mode),
      getViewMode: () => viewModeRef.current,
      requestWorkspaceTab: (tab: string) => {
        plugin.controller.requestWorkspaceTab(tab as never);
      },
      getRequestedWorkspaceTab: () => plugin.controller.requestedWorkspaceTab,
      patchSpokenGuide: (
        questionId: string,
        patch: Partial<SpokenGuideEntry>
      ) => {
        const existing = plugin.spokenGuideBundle.guidesById[questionId];
        if (!existing) return;
        plugin.spokenGuideBundle.guidesById[questionId] = {
          ...existing,
          ...patch
        };
        plugin.controller.notify();
      },
      forceCurrentSlotError: (errorMessage: string) => {
        const slot = plugin.controller.currentSlot;
        if (!slot) return;
        slot.status = "error";
        slot.errorMessage = errorMessage;
        plugin.controller.notify();
      },
      setSlotDraftById: (questionId: string, draft: string) => {
        plugin.controller.setSlotDraft(questionId, draft);
      },
      getSlotDraftById: (questionId: string) => {
        const slot = plugin.controller.sessionSlots.find(
          (s) => s.question.id === questionId
        );
        return slot ? slot.draft : null;
      },
      getUnsavedDraftCacheSize: () =>
        plugin.controller.unsavedDraftCacheSize,
      startNewSessionBatch: (size?: number) => {
        plugin.controller.startNewSession(size);
      },
      startRedDrillBatch: () => plugin.controller.startRedDrillSession(10),
      startDailySprintBatch: () => plugin.controller.startDailySprintSession(),
      loadRemediationBatch: (questionIds: string[]) =>
        plugin.controller.loadQuestionsForRemediation(questionIds, "模考短板复刷"),
      seedEvalRoundOnSlot: (
        questionId: string,
        userAnswer: string,
        durationSec: number
      ) => {
        plugin.controller.jumpToQuestionId(questionId);
        const slot = plugin.controller.sessionSlots.find(
          (s) => s.question.id === questionId
        );
        if (!slot) return;
        slot.evalRounds = [
          {
            round: 1,
            isFollowUp: false,
            promptQuestion: slot.question.question,
            userAnswer,
            durationSec,
            engineLabel: "preview-mock",
            timestamp: new Date().toISOString(),
            evalResult: {
              score: 8,
              verdict: "green",
              summary: "结构清晰，数据与边界交代到位。",
              hit_points: ["核心结论先行"],
              missing_points: [],
              bonus_reminders: [],
              red_flags: [],
              corrections: [],
              ideal_answer_zh: "核心结论 + 证据链 + 边界。",
              ideal_answer_en: "Takeaway + Example + Trade-off.",
              follow_up_question: "",
              extracted_facts: []
            }
          }
        ];
        slot.status = "done";
        plugin.controller.notify();
      },
      seedStreakProgressFixture: () => {
        const now = new Date();
        const localIso = (daysAgo: number) => {
          const dt = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() - daysAgo,
            12,
            0,
            0
          );
          return dt.toISOString();
        };
        const mkAttempt = (daysAgo: number, score: number) => ({
          timestamp: localIso(daysAgo),
          engine: "preview-mock",
          userAnswer: "fixture answer",
          score,
          verdict:
            score >= 8
              ? ("green" as const)
              : score >= 6
              ? ("yellow" as const)
              : ("red" as const),
          summary: "fixture",
          missingPoints: [],
          redFlags: []
        });
        plugin.progressStore.items = {
          "Q-001": {
            id: "Q-001",
            mastery: "green",
            attemptsCount: 2,
            bestScore: 8,
            lastScore: 8,
            avgScore: 6,
            easeFactor: 2.5,
            intervalDays: 3,
            repetitions: 2,
            nextReviewDate: "2027-01-03",
            lastPracticedAt: localIso(0),
            history: [mkAttempt(2, 4), mkAttempt(0, 8)]
          },
          "Q-002": {
            id: "Q-002",
            mastery: "green",
            attemptsCount: 2,
            bestScore: 9,
            lastScore: 9,
            avgScore: 7,
            easeFactor: 2.5,
            intervalDays: 3,
            repetitions: 2,
            nextReviewDate: "2027-01-03",
            lastPracticedAt: localIso(1),
            history: [mkAttempt(2, 5), mkAttempt(1, 9)]
          }
        };
        plugin.controller.notify();
      }
    };

    return () => {
      unsubMock();
      unsubCtrl();
    };
  }, []);

  const handleToggleTheme = () => {
    const next = !isDark;
    applyBodyTheme(next);
    setIsDark(next);
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      await resetSandboxVault();
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      className="preview-shell"
      data-preview-mode={mockMode}
      data-redesign={redesign}
      data-palette={palette}
    >
      <header className="preview-topbar" role="banner" aria-label="预览沙盒控制条">
        <div className="preview-topbar-left">
          <span className="preview-sandbox-badge">
            <ShieldCheck size={13} />
            预览沙盒 · 确定性 Mock
          </span>
          <div
            className="preview-mode-group preview-design-group"
            role="group"
            aria-label="视觉重设计方案切换"
          >
            {REDESIGN_EDITIONS.map((ed) => {
              const active = redesign === ed.id;
              return (
                <button
                  key={ed.id}
                  type="button"
                  data-redesign-opt={ed.id}
                  aria-pressed={active}
                  title={ed.title}
                  className={`preview-mode-btn ${active ? "is-active" : ""}`}
                  onClick={() => setRedesign(ed.id)}
                >
                  <span>{ed.label}</span>
                </button>
              );
            })}
          </div>
          {redesign !== "classic" && (
            <div
              className="preview-palette-group"
              role="group"
              aria-label="Atelier 主题配色切换"
            >
              <span className="preview-palette-label">
                配色 ·{" "}
                {PREVIEW_PALETTES.find((p) => p.id === palette)?.label ?? "暖亚麻"}
              </span>
              {PREVIEW_PALETTES.map((p) => {
                const active = palette === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-palette-opt={p.id}
                    aria-label={`配色：${p.label}`}
                    aria-pressed={active}
                    title={`配色：${p.label}`}
                    className={`preview-palette-dot ${active ? "is-active" : ""}`}
                    style={{ backgroundColor: p.swatch }}
                    onClick={() => setPalette(p.id)}
                  />
                );
              })}
            </div>
          )}
          {ready && (
            <span className="preview-stat-pill" aria-label="夹具数据统计">
              {statsSummary.questions} 题 · {statsSummary.attempts} 条记录
            </span>
          )}
        </div>

        <div className="preview-topbar-right">
          <div
            className="preview-mode-group"
            role="group"
            aria-label="预览视图模式"
          >
            <button
              type="button"
              data-view="workspace"
              aria-pressed={viewMode === "workspace"}
              title="切换至大屏主工作台（CareerDrillWorkspaceView）"
              className={`preview-mode-btn ${
                viewMode === "workspace" ? "is-active" : ""
              }`}
              onClick={() => setViewMode("workspace")}
            >
              <LayoutPanelLeft size={13} />
              <span>大屏主工作台</span>
            </button>
            <button
              type="button"
              data-view="sidebar"
              aria-pressed={viewMode === "sidebar"}
              title="切换至右侧精练快栏（CareerDrillSidebarView · 380px）"
              className={`preview-mode-btn ${
                viewMode === "sidebar" ? "is-active" : ""
              }`}
              onClick={() => setViewMode("sidebar")}
            >
              <PanelRight size={13} />
              <span>右侧精练快栏</span>
            </button>
          </div>

          <div
            className="preview-mode-group"
            role="group"
            aria-label="Mock 评分响应模式"
          >
            {MOCK_MODES.map((m) => {
              const active = mockMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-mode={m.id}
                  aria-pressed={active}
                  title={m.title}
                  className={`preview-mode-btn ${active ? "is-active" : ""}`}
                  onClick={() => setMockMode(m.id)}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="preview-action-btn"
            disabled={resetting}
            title="重置内存夹具并恢复初始 20 条作答记录"
            onClick={handleReset}
          >
            <RotateCcw size={13} />
            <span>{resetting ? "重置中" : "重置夹具"}</span>
          </button>

          <button
            type="button"
            className="preview-action-btn preview-action-btn--icon"
            aria-label={isDark ? "切换为浅色模式" : "切换为深色模式"}
            title={isDark ? "切换为浅色模式" : "切换为深色模式"}
            onClick={handleToggleTheme}
          >
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>

      <main className="preview-workspace-mount">
        {loadError ? (
          <div className="preview-loading" role="alert">
            预览沙盒加载失败：{loadError}
          </div>
        ) : !ready ? (
          <div className="preview-loading">正在初始化离线夹具与工作台…</div>
        ) : viewMode === "sidebar" ? (
          <div className="preview-sidebar-backdrop">
            <div
              className="preview-sidebar-frame"
              data-testid="preview-sidebar-frame"
            >
              <SidebarApp
                ctrl={plugin.controller}
                onOpenWorkspace={() => setViewMode("workspace")}
              />
            </div>
          </div>
        ) : (
          <WorkspaceApp ctrl={plugin.controller} />
        )}
      </main>
    </div>
  );
};

// Ensure initial theme class & redesign attribute exist before React mounts
if (
  !document.body.classList.contains("theme-light") &&
  !document.body.classList.contains("theme-dark")
) {
  applyBodyTheme(false);
}
applyRedesignAttr(readInitialRedesign());
applyPaletteAttr(readInitialPalette());

const mountEl = document.getElementById("preview-root");
if (mountEl) {
  createRoot(mountEl).render(<PreviewShell />);
}
