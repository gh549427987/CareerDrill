import { Notice } from "obsidian";
import * as path from "path";
import {
  buildDailySprintPack,
  computeDailySprintProgress,
  fnv1aHash,
  isTimestampOnLocalDate,
  type DailySprintPack,
  type DailySprintProgress
} from "./dailySprint";
import {
  INTERVIEWER_PERSONAS,
  MAX_ROUNDS_PER_SLOT,
  normalizePersona,
  runEvaluation
} from "./engine";
import type CareerDrillPlugin from "./main";
import {
  generateMockReport,
  getMockTemplate,
  pickMockQuestions
} from "./mockInterview";
import { normalizeLanguageMode } from "./englishL2Coach";
import { normalizeTargetDuration } from "./oralScaffold";
import { rankProjectAmmoForQuestion } from "./projectAmmoParser";
import {
  addDays,
  buildRedDrillBatch,
  formatLocalDate,
  getMastery,
  pickQuestionBatch,
  scoreToMastery,
  updateProgress
} from "./sm2";
import {
  appendDailyLogMarkdown,
  approveFactToPool,
  exportWeeklyReportMarkdown,
  saveMockReportMarkdown,
  syncDashboardMarkdown
} from "./store";
import {
  isWorkspaceTab,
  normalizeUiColorPalette,
  normalizeUiSurfaceEdition,
  normalizeUiThemePreset,
  type DiagnosticRescueEntry,
  type DrillLanguageMode,
  type DrillQuestion,
  type EngineMode,
  type FollowUpHistoryDigestItem,
  type FollowUpPromptContext,
  type GradingTask,
  type InterviewerPersona,
  type LearnMasteryStatus,
  type LearnProgressItem,
  type Mastery,
  type MockInterviewReport,
  type MockSessionState,
  type MockTemplateId,
  type PacingTargetSec,
  type PendingFact,
  type PickMode,
  type RankedProjectAmmo,
  type SessionSlot,
  type SlotEvalRound,
  type SoftPointRule,
  type SoftPointScope,
  type SpokenGuideEntry,
  type UiColorPalette,
  type UiSurfaceEdition,
  type UiThemePreset,
  type WorkspaceTab
} from "./types";
import { buildWeeklyReport } from "./weeklyReport";
import {
  collectLearnVaultContext,
  generateLearnLabWithActiveEngine
} from "./learnLabGenerator";
import { TRACK_B_LABS } from "./learnLabTrackB";
import type { LearnLabSpec } from "./learnLabTypes";

type Listener = () => void;

export interface CachedUnsavedDraft {
  draft: string;
  followUpDraft: string;
  followUpFromSubmittedRound?: boolean;
  updatedAt: number;
}

export const MAX_UNSAVED_DRAFT_CACHE = 100;

function makeSlot(question: DrillQuestion): SessionSlot {
  return {
    question,
    draft: "",
    followUpDraft: "",
    status: "idle",
    evalRounds: [],
    currentFollowUpQuestion: "",
    showAnchor: false
  };
}

export class DrillController {
  plugin: CareerDrillPlugin;
  private listeners = new Set<Listener>();
  private stopwatchTimer: number | null = null;
  private queueTickTimer: number | null = null;
  private mockTimer: number | null = null;
  private runningCount = 0;
  private readonly maxConcurrent = 2;
  private writeChain: Promise<void> = Promise.resolve();
  // Keeps metadata for questions even if user switched to a new session while a task was running
  private questionCache = new Map<string, DrillQuestion>();
  // Universal in-memory LRU vault for unsubmitted Studio drafts (never written to disk/vault)
  private unsavedDraftCache = new Map<string, CachedUnsavedDraft>();

  version = 0;
  sectionFilter = "ALL";
  pickMode: PickMode = "smart";
  sessionSize = 5;
  sessionLabel: string | null = null;

  sessionSlots: SessionSlot[] = [];
  activeSlotIndex = 0;
  tasks: GradingTask[] = [];
  dockCollapsed = false;
  unreadTaskNoticeCount = 0;
  coachOrbOpen = false;
  requestedWorkspaceTab: WorkspaceTab | null = null;

  stopwatchSec = 0;
  stopwatchRunning = false;

  // Ephemeral L2 coach drafts persisted across main tab switches
  l2DraftsByQid: Record<string, string> = {};
  l2UndoByQid: Record<string, string | null> = {};

  // Daily Sprint Pack pinned per local date so turning a red item green never
  // swaps it out underneath the candidate mid-session.
  private pinnedDailySprint: {
    date: string;
    bankSig: string;
    pack: DailySprintPack;
  } | null = null;

  // Mock Interview state (kept separate from Studio session, sharing the async grading queue)
  mockSession: MockSessionState | null = null;
  activeMockReport: MockInterviewReport | null = null;
  mockFinalizing = false;

  constructor(plugin: CareerDrillPlugin) {
    this.plugin = plugin;
  }

  get currentSlot(): SessionSlot | null {
    if (this.sessionSlots.length === 0) return null;
    const idx = Math.max(
      0,
      Math.min(this.activeSlotIndex, this.sessionSlots.length - 1)
    );
    return this.sessionSlots[idx];
  }

  get currentQuestion(): DrillQuestion | null {
    return this.currentSlot?.question ?? null;
  }

  get activeTaskCounts(): {
    running: number;
    queued: number;
    done: number;
    error: number;
  } {
    let running = 0,
      queued = 0,
      done = 0,
      error = 0;
    for (const t of this.tasks) {
      if (t.status === "running") running++;
      else if (t.status === "queued") queued++;
      else if (t.status === "done") done++;
      else error++;
    }
    return { running, queued, done, error };
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  notify(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  requestWorkspaceTab(tab: WorkspaceTab): void {
    if (!isWorkspaceTab(tab)) return;
    this.requestedWorkspaceTab = tab;
    this.notify();
  }

  consumeRequestedWorkspaceTab(): WorkspaceTab | null {
    const raw = this.requestedWorkspaceTab;
    if (raw === null) return null;
    this.requestedWorkspaceTab = null;
    return isWorkspaceTab(raw) ? raw : null;
  }

  private enqueueWrite(fn: () => Promise<void>): Promise<void> {
    this.writeChain = this.writeChain
      .then(fn)
      .catch((err) => {
        console.error("[career-drill] write lock error:", err);
      });
    return this.writeChain;
  }

  private syncQueueTicker(): void {
    const hasRunning = this.tasks.some((t) => t.status === "running");
    if (hasRunning && this.queueTickTimer === null) {
      this.queueTickTimer = window.setInterval(() => {
        this.notify();
      }, 1000);
    } else if (!hasRunning && this.queueTickTimer !== null) {
      window.clearInterval(this.queueTickTimer);
      this.queueTickTimer = null;
    }
  }

  ensureInitialQuestion(): void {
    if (this.sessionSlots.length === 0 && this.plugin.questions.length > 0) {
      this.startNewSession(this.sessionSize, true);
    }
  }

  getFilteredQuestions(): DrillQuestion[] {
    if (this.sectionFilter === "ALL") return this.plugin.questions;
    return this.plugin.questions.filter(
      (q) => q.section === this.sectionFilter
    );
  }

  getMastery(id: string): Mastery {
    return getMastery(this.plugin.progressStore.items, id);
  }

  getPendingFactsCount(): number {
    return this.plugin.factInbox.items.filter((f) => f.status === "pending")
      .length;
  }

  getApplicableSoftRules(questionId: string): SoftPointRule[] {
    return this.plugin.rubricOverrides.rules.filter(
      (r) => r.scope === "global" || r.questionId === questionId
    );
  }

  getSpokenGuide(questionId: string): SpokenGuideEntry | null {
    return this.plugin.spokenGuideBundle.guidesById[questionId] ?? null;
  }

  getDiagnostic(questionId: string): DiagnosticRescueEntry | null {
    return this.plugin.spokenGuideBundle.diagnosticsById[questionId] ?? null;
  }

  hasL2Guide(questionId: string): boolean {
    const g = this.getSpokenGuide(questionId);
    if (g && (g.l2English || g.l2Keywords.length > 0)) return true;
    const n = Number(questionId.replace("Q-", ""));
    return !Number.isNaN(n) && n >= 86 && n <= 100;
  }

  hasRescueAlert(questionId: string): boolean {
    const d = this.getDiagnostic(questionId);
    return Boolean(
      d && (d.status === "red" || (d.severity === "critical" && d.status !== "green"))
    );
  }

  markSlotNonBlindRevealed(slotIndex = this.activeSlotIndex): void {
    const slot = this.sessionSlots[slotIndex];
    if (!slot || slot.nonBlindRevealed) return;
    slot.nonBlindRevealed = true;
    this.notify();
  }

  getRankedProjectAmmo(
    question: DrillQuestion,
    limit = 3
  ): RankedProjectAmmo[] {
    return rankProjectAmmoForQuestion(
      question,
      this.getSpokenGuide(question.id),
      this.plugin.projectAmmoBundle.cards,
      limit
    );
  }

  getNextIdleSlotIndex(afterIndex = this.activeSlotIndex): number {
    const n = this.sessionSlots.length;
    if (n <= 1) return -1;
    for (let step = 1; step < n; step++) {
      const idx = (afterIndex + step) % n;
      if (this.sessionSlots[idx].status === "idle") {
        return idx;
      }
    }
    return -1;
  }

  setSectionFilter(val: string): void {
    this.sectionFilter = val;
    this.notify();
  }

  setPickMode(val: PickMode): void {
    this.pickMode = val;
    this.notify();
  }

  setSessionSize(size: number): void {
    this.sessionSize = size;
    this.notify();
  }

  get unsavedDraftCacheSize(): number {
    return this.unsavedDraftCache.size;
  }

  clearUnsavedDraftCache(): void {
    this.unsavedDraftCache.clear();
    for (const s of this.sessionSlots) {
      s.draftAutoRestored = false;
    }
  }

  dismissDraftRestoredNotice(questionId: string): void {
    const slot = this.findSlot(questionId);
    if (!slot || !slot.draftAutoRestored) return;
    slot.draftAutoRestored = false;
    this.notify();
  }

  private hasUnsubmittedMainDraft(slot: SessionSlot): boolean {
    const trimmed = slot.draft.trim();
    if (!trimmed) return false;
    // Ignore draft that matches an already-submitted in-flight main task
    const inFlightSame = this.tasks.some(
      (t) =>
        (t.status === "queued" || t.status === "running") &&
        !t.isFollowUp &&
        (t.source ?? "studio") === "studio" &&
        t.questionId === slot.question.id &&
        t.answer.trim() === trimmed
    );
    if (inFlightSame) return false;
    for (let i = slot.evalRounds.length - 1; i >= 0; i--) {
      const round = slot.evalRounds[i];
      if (!round.isFollowUp) {
        return round.userAnswer.trim() !== trimmed;
      }
    }
    return true;
  }

  private writeDraftCacheEntry(
    questionId: string,
    draft: string,
    followUpDraft: string,
    followUpFromSubmittedRound = false
  ): boolean {
    if (draft.trim().length === 0 && followUpDraft.trim().length === 0) {
      return false;
    }
    this.unsavedDraftCache.delete(questionId);
    this.unsavedDraftCache.set(questionId, {
      draft,
      followUpDraft,
      followUpFromSubmittedRound:
        followUpDraft.trim().length > 0 ? followUpFromSubmittedRound : false,
      updatedAt: Date.now()
    });
    while (this.unsavedDraftCache.size > MAX_UNSAVED_DRAFT_CACHE) {
      const oldestKey = this.unsavedDraftCache.keys().next().value;
      if (oldestKey === undefined) break;
      this.unsavedDraftCache.delete(oldestKey);
    }
    return true;
  }

  private clearDraftCacheField(
    questionId: string,
    field: "main" | "followUp" | "all"
  ): void {
    if (field === "all") {
      this.unsavedDraftCache.delete(questionId);
      return;
    }
    const existing = this.unsavedDraftCache.get(questionId);
    if (!existing) return;
    const nextDraft = field === "main" ? "" : existing.draft;
    const nextFollowUp = field === "followUp" ? "" : existing.followUpDraft;
    if (nextDraft.trim().length === 0 && nextFollowUp.trim().length === 0) {
      this.unsavedDraftCache.delete(questionId);
      return;
    }
    this.writeDraftCacheEntry(
      questionId,
      nextDraft,
      nextFollowUp,
      field === "followUp" ? false : Boolean(existing.followUpFromSubmittedRound)
    );
  }

  private stashSlotsToDraftCache(slots: SessionSlot[]): number {
    let stashed = 0;
    for (const s of slots) {
      const qid = s.question.id;
      const hasEval = s.evalRounds.length > 0;
      const main = this.hasUnsubmittedMainDraft(s) ? s.draft : "";
      const followUp = s.followUpDraft.trim().length > 0 ? s.followUpDraft : "";
      if (!main && !followUp) continue;
      const existing = this.unsavedDraftCache.get(qid);
      // Do not carry forward stale cached main draft when main round is already submitted
      const mergedDraft = hasEval ? main : main || existing?.draft || "";
      const mergedFollowUp = followUp || existing?.followUpDraft || "";
      const fromSubmitted =
        followUp.trim().length > 0
          ? hasEval
          : Boolean(existing?.followUpFromSubmittedRound);
      if (
        this.writeDraftCacheEntry(
          qid,
          mergedDraft,
          mergedFollowUp,
          fromSubmitted
        )
      ) {
        stashed++;
      }
    }
    return stashed;
  }

  private hydrateSlotFromDraftCache(slot: SessionSlot): boolean {
    const qid = slot.question.id;
    const cached = this.unsavedDraftCache.get(qid);
    if (!cached) return false;
    // Touch entry to refresh LRU recency
    this.unsavedDraftCache.delete(qid);
    this.unsavedDraftCache.set(qid, cached);

    let restoredMain = false;
    let restoredFollowUp = false;
    if (slot.draft.trim().length === 0 && cached.draft.trim().length > 0) {
      slot.draft = cached.draft;
      restoredMain = true;
    }
    // Never resurrect a submitted-round follow-up draft onto a fresh Round-1 slot
    if (
      (slot.evalRounds.length > 0 || !cached.followUpFromSubmittedRound) &&
      slot.followUpDraft.trim().length === 0 &&
      cached.followUpDraft.trim().length > 0
    ) {
      slot.followUpDraft = cached.followUpDraft;
      restoredFollowUp = true;
    }
    // Only show main-composer restore banner when a main draft was actually restored
    if (restoredMain) {
      slot.draftAutoRestored = true;
    }
    return restoredMain || restoredFollowUp;
  }

  private formatDraftVaultNote(stashed: number, restored: number): string {
    const parts: string[] = [];
    if (stashed > 0) parts.push(`已暂存 ${stashed} 题`);
    if (restored > 0) parts.push(`已恢复 ${restored} 题`);
    if (parts.length === 0) return "";
    return `（${parts.join(" · ")}未提交草稿）`;
  }

  setSlotDraft(questionId: string, val: string): void {
    const slot = this.findSlot(questionId);
    if (!slot) return;
    slot.draft = val;
    if (val.trim().length === 0) {
      slot.draftAutoRestored = false;
      this.clearDraftCacheField(questionId, "main");
    } else if (slot.draftAutoRestored) {
      // Once candidate actively edits, keep draft in sync if they later switch away
      this.writeDraftCacheEntry(questionId, val, slot.followUpDraft);
    }
    this.notify();
  }

  setL2Draft(questionId: string, val: string): void {
    this.l2DraftsByQid[questionId] = val;
    const slot = this.findSlot(questionId);
    if (slot) {
      slot.draft = val;
      if (val.trim().length === 0) {
        slot.draftAutoRestored = false;
        this.clearDraftCacheField(questionId, "main");
      }
    }
    this.notify();
  }

  setL2UndoDraft(questionId: string, prevDraft: string | null): void {
    this.l2UndoByQid[questionId] = prevDraft;
    this.notify();
  }

  setSlotFollowUpDraft(questionId: string, val: string): void {
    const slot = this.findSlot(questionId);
    if (!slot) return;
    slot.followUpDraft = val;
    if (val.trim().length === 0) {
      this.clearDraftCacheField(questionId, "followUp");
      if (slot.draft.trim().length === 0) {
        slot.draftAutoRestored = false;
      }
    }
    this.notify();
  }

  toggleAnchor(questionId?: string): void {
    const slot = questionId
      ? this.findSlot(questionId) ?? this.findMockSlot(questionId)
      : this.currentSlot;
    if (!slot) return;
    slot.showAnchor = !slot.showAnchor;
    this.notify();
  }

  toggleDockCollapsed(): void {
    this.dockCollapsed = !this.dockCollapsed;
    this.notify();
  }

  setDockCollapsed(collapsed: boolean): void {
    if (this.dockCollapsed === collapsed) return;
    this.dockCollapsed = collapsed;
    this.notify();
  }

  markTaskNoticesRead(): void {
    if (this.unreadTaskNoticeCount === 0) return;
    this.unreadTaskNoticeCount = 0;
    this.notify();
  }

  setCoachOrbOpen(open: boolean): void {
    this.coachOrbOpen = open;
    if (open && this.unreadTaskNoticeCount > 0) {
      this.unreadTaskNoticeCount = 0;
    }
    this.notify();
  }

  async setThemePreset(preset: UiThemePreset): Promise<void> {
    const safe = normalizeUiThemePreset(preset);
    if (this.plugin.settings.uiThemePreset === safe) return;
    this.plugin.settings.uiThemePreset = safe;
    await this.plugin.saveSettings();
    this.notify();
  }

  async setSurfaceEdition(edition: UiSurfaceEdition): Promise<void> {
    const safe = normalizeUiSurfaceEdition(edition);
    if (this.plugin.settings.uiSurfaceEdition === safe) return;
    this.plugin.settings.uiSurfaceEdition = safe;
    await this.plugin.saveSettings();
    this.notify();
  }

  generatingLabQid: string | null = null;
  labGenerateError: string | null = null;
  learnTargetQid: string | null = null;

  setLearnTargetQuestion(questionId: string | null): void {
    this.learnTargetQid = questionId;
    this.notify();
  }

  getLearnLabSpec(questionId: string): LearnLabSpec | null {
    return (
      TRACK_B_LABS[questionId] ??
      this.plugin.cachedLearnLabs?.[questionId] ??
      null
    );
  }

  getLearnProgress(questionId: string): LearnProgressItem | null {
    return this.plugin.learnProgressStore?.items?.[questionId] ?? null;
  }

  async setLearnProgress(
    questionId: string,
    status: LearnMasteryStatus,
    challengeSolved?: boolean
  ): Promise<void> {
    if (!this.plugin.learnProgressStore) {
      this.plugin.learnProgressStore = { version: 1, updatedAt: "", items: {} };
    }
    const prev = this.plugin.learnProgressStore.items[questionId];
    this.plugin.learnProgressStore.items[questionId] = {
      questionId,
      status,
      challengeSolved:
        challengeSolved !== undefined
          ? challengeSolved || Boolean(prev?.challengeSolved)
          : Boolean(prev?.challengeSolved),
      updatedAt: new Date().toISOString()
    };
    await this.plugin.persistLearnProgress();
    this.notify();
  }

  async generateAndCacheLearnLab(question: DrillQuestion): Promise<LearnLabSpec | null> {
    if (this.generatingLabQid) return null;
    this.generatingLabQid = question.id;
    this.labGenerateError = null;
    this.notify();
    try {
      const guide = this.getSpokenGuide(question.id);
      const diagnostic = this.getDiagnostic(question.id);
      const vaultCtx = await collectLearnVaultContext(
        this.plugin.app,
        this.plugin.settings,
        question,
        guide,
        diagnostic
      );
      const spec = await generateLearnLabWithActiveEngine(
        this.plugin.settings,
        question,
        vaultCtx,
        this.plugin.getVaultBasePath()
      );
      if (vaultCtx.sourceDocs.length > 0 && (!spec.sourceDocs || spec.sourceDocs.length === 0)) {
        spec.sourceDocs = vaultCtx.sourceDocs;
      }
      await this.plugin.persistCachedLearnLab(spec);
      new Notice(`已生成并缓存 ${question.id} 原理图解`);
      return spec;
    } catch (err) {
      const msg = (err as Error)?.message ?? String(err);
      this.labGenerateError = msg;
      new Notice(`生成图解失败：${msg}`);
      return null;
    } finally {
      this.generatingLabQid = null;
      this.notify();
    }
  }

  async setColorPalette(palette: UiColorPalette): Promise<void> {
    const safe = normalizeUiColorPalette(palette);
    if (this.plugin.settings.uiColorPalette === safe) return;
    this.plugin.settings.uiColorPalette = safe;
    await this.plugin.saveSettings();
    this.notify();
  }

  async setEngineModeExplicit(mode: EngineMode): Promise<void> {
    const safe: EngineMode = mode === "llm-api" ? "llm-api" : "agy-cli";
    this.plugin.settings.engineMode = safe;
    await this.plugin.saveSettings();
    new Notice(
      `已手动切换评分引擎：${safe === "agy-cli" ? "AGY CLI" : "LLM API"}`
    );
    this.notify();
  }

  toggleStopwatch(): void {
    if (this.stopwatchRunning) {
      this.stopStopwatch();
    } else {
      this.stopwatchRunning = true;
      this.stopwatchTimer = window.setInterval(() => {
        this.stopwatchSec++;
        this.notify();
      }, 1000);
    }
    this.notify();
  }

  stopStopwatch(): void {
    this.stopwatchRunning = false;
    if (this.stopwatchTimer !== null) {
      window.clearInterval(this.stopwatchTimer);
      this.stopwatchTimer = null;
    }
  }

  resetStopwatch(): void {
    this.stopStopwatch();
    this.stopwatchSec = 0;
    this.notify();
  }

  dispose(): void {
    this.stopStopwatch();
    this.stopMockTimer();
    if (this.queueTickTimer !== null) {
      window.clearInterval(this.queueTickTimer);
      this.queueTickTimer = null;
    }
    this.listeners.clear();
  }

  private findSlot(questionId: string): SessionSlot | undefined {
    return this.sessionSlots.find((s) => s.question.id === questionId);
  }

  private findMockSlot(questionId: string): SessionSlot | undefined {
    return this.mockSession?.slots.find((s) => s.question.id === questionId);
  }

  private startMockTicker(): void {
    this.stopMockTimer();
    this.mockTimer = window.setInterval(() => {
      if (!this.mockSession || this.mockSession.status !== "running") {
        this.stopMockTimer();
        return;
      }
      if (this.mockSession.remainingSec <= 1) {
        this.mockSession.remainingSec = 0;
        this.stopMockTimer();
        new Notice("⏰ 模拟面试倒计时结束，正在自动交卷并汇总报告！");
        void this.finishMockSession(false, false);
        return;
      }
      this.mockSession.remainingSec -= 1;
      this.notify();
    }, 1000);
  }

  private stopMockTimer(): void {
    if (this.mockTimer !== null) {
      window.clearInterval(this.mockTimer);
      this.mockTimer = null;
    }
  }

  getMockPendingTaskCount(sessionId?: string): number {
    const id = sessionId ?? this.mockSession?.id;
    if (!id) return 0;
    return this.tasks.filter(
      (t) =>
        t.source === "mock" &&
        t.mockSessionId === id &&
        (t.status === "queued" || t.status === "running")
    ).length;
  }

  getNextIdleMockSlotIndex(afterIndex = this.mockSession?.activeSlotIndex ?? 0): number {
    const slots = this.mockSession?.slots ?? [];
    const n = slots.length;
    if (n <= 1) return -1;
    for (let step = 1; step < n; step++) {
      const idx = (afterIndex + step) % n;
      if (slots[idx].status === "idle") return idx;
    }
    return -1;
  }

  startNewSession(size = this.sessionSize, silent = false): void {
    this.sessionSize = size;
    this.sessionLabel = null;
    const pool = this.getFilteredQuestions();
    if (pool.length === 0) {
      if (!silent) new Notice("当前筛选范围没有题目");
      return;
    }
    const stashedCount = this.stashSlotsToDraftCache(this.sessionSlots);
    const exclude = new Set(this.sessionSlots.map((s) => s.question.id));
    const batch = pickQuestionBatch(
      pool,
      this.plugin.progressStore.items,
      this.pickMode,
      size,
      exclude
    );
    batch.forEach((q) => this.questionCache.set(q.id, q));
    let restoredCount = 0;
    this.sessionSlots = batch.map((q) => {
      const slot = makeSlot(q);
      if (this.hydrateSlotFromDraftCache(slot)) restoredCount++;
      return slot;
    });
    this.activeSlotIndex = 0;
    this.stopStopwatch();
    this.stopwatchSec = 0;
    if (!silent) {
      const vaultNote = this.formatDraftVaultNote(stashedCount, restoredCount);
      new Notice(
        `已生成 ${batch.length} 题新问卷，答完每题可立即切下一题${vaultNote}`
      );
    }
    this.notify();
  }

  startRedDrillSession(maxCount = 10): boolean {
    const result = buildRedDrillBatch(
      this.plugin.questions,
      this.plugin.progressStore.items,
      maxCount
    );
    if (result.questions.length === 0) {
      new Notice("🎉 当前暂无红题或黄题！可以先开启普通新问卷积累作答。");
      return false;
    }
    const stashedCount = this.stashSlotsToDraftCache(this.sessionSlots);
    result.questions.forEach((q) => this.questionCache.set(q.id, q));
    let restoredCount = 0;
    this.sessionSlots = result.questions.map((q) => {
      const slot = makeSlot(q);
      if (this.hydrateSlotFromDraftCache(slot)) restoredCount++;
      return slot;
    });
    this.activeSlotIndex = 0;
    this.sessionLabel = result.fellBackToYellow
      ? `黄题回退专卷（${result.questions.length}/${result.totalMatched}）`
      : `红题攻坚专卷（${result.questions.length}/${result.totalMatched}）`;
    this.stopStopwatch();
    this.stopwatchSec = 0;
    const vaultNote = this.formatDraftVaultNote(stashedCount, restoredCount);
    if (result.fellBackToYellow) {
      new Notice(
        `当前暂无红题，已回退打包 ${result.questions.length} 道黄题（按分数升序），已切到第 1 题${vaultNote}`
      );
    } else {
      new Notice(
        `🔥 红题攻坚专卷已开启：已按分数升序打包 ${result.questions.length} 道红题（共 ${result.totalMatched} 题），已切到第 1 题${vaultNote}`
      );
    }
    this.notify();
    return true;
  }

  invalidateDailySprintPack(): void {
    this.pinnedDailySprint = null;
  }

  getDailySprintPack(today?: string): DailySprintPack {
    const targetDate =
      typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today)
        ? today
        : formatLocalDate(new Date());
    const qs = this.plugin.questions;
    const cards = this.plugin.projectAmmoBundle.cards;
    const qSig = qs.map((q) => q.id).join("\u0001");
    const cSig = cards
      .map((c) => `${c.id}:${c.tier}:${c.doNotCite ? "1" : "0"}`)
      .join("\u0001");
    const bankSig = `${qs.length}:${cards.length}:${fnv1aHash(
      `${qSig}\u0002${cSig}`
    ).toString(16)}`;

    if (
      !this.pinnedDailySprint ||
      this.pinnedDailySprint.date !== targetDate ||
      this.pinnedDailySprint.bankSig !== bankSig
    ) {
      const fresh = buildDailySprintPack({
        questions: qs,
        progressMap: this.plugin.progressStore.items,
        ammoCards: this.plugin.projectAmmoBundle.cards,
        guidesById: this.plugin.spokenGuideBundle.guidesById,
        today: targetDate
      });
      this.pinnedDailySprint = { date: targetDate, bankSig, pack: fresh };
    }

    const base = this.pinnedDailySprint.pack;
    return {
      ...base,
      items: base.items.map((item) => ({
        ...item,
        mastery: this.getMastery(item.question.id)
      }))
    };
  }

  private collectSessionCompletedIds(today: string): Set<string> {
    const set = new Set<string>();
    const scanSlots = (slots: SessionSlot[]) => {
      for (const s of slots) {
        if (
          s.evalRounds.some((r) =>
            isTimestampOnLocalDate(r.timestamp, today)
          )
        ) {
          set.add(s.question.id);
        }
      }
    };
    scanSlots(this.sessionSlots);
    if (this.mockSession) scanSlots(this.mockSession.slots);
    return set;
  }

  getDailySprintProgress(
    pack?: DailySprintPack,
    today?: string
  ): DailySprintProgress {
    const targetPack = pack ?? this.getDailySprintPack(today);
    const targetDate = today ?? targetPack.date;
    const sessionCompleted = this.collectSessionCompletedIds(targetDate);
    return computeDailySprintProgress(
      targetPack,
      this.plugin.progressStore.items,
      sessionCompleted,
      targetDate
    );
  }

  private resolveUniqueQuestionsByIds(questionIds: string[]): DrillQuestion[] {
    const resolved: DrillQuestion[] = [];
    const seen = new Set<string>();
    for (const rawId of questionIds ?? []) {
      const id = String(rawId ?? "").trim();
      if (!id || seen.has(id)) continue;
      const found =
        this.questionCache.get(id) ??
        this.plugin.questions.find((q) => q.id === id);
      if (found) {
        seen.add(id);
        resolved.push(found);
      }
    }
    return resolved;
  }

  startDailySprintSession(packOrIds?: DailySprintPack | string[]): number {
    let pack: DailySprintPack | null = null;
    let questions: DrillQuestion[];

    if (Array.isArray(packOrIds)) {
      questions = this.resolveUniqueQuestionsByIds(packOrIds);
    } else {
      pack = packOrIds ?? this.getDailySprintPack();
      questions = pack.items.map((item) => item.question);
    }

    if (questions.length === 0) {
      new Notice("当前题库为空或未找到目标题目，无法开启今日冲刺包");
      return 0;
    }

    const stashedCount = this.stashSlotsToDraftCache(this.sessionSlots);
    let restoredCount = 0;
    questions.forEach((q) => this.questionCache.set(q.id, q));
    this.sessionSlots = questions.map((q) => {
      const slot = makeSlot(q);
      if (this.hydrateSlotFromDraftCache(slot)) restoredCount++;
      return slot;
    });

    const today = pack?.date ?? formatLocalDate(new Date());
    const progress = pack
      ? this.getDailySprintProgress(pack, today)
      : computeDailySprintProgress(
          {
            date: today,
            targetCount: questions.length,
            items: questions.map((question) => ({
              question,
              slotKind: "backfill",
              slotLabel: "今日冲刺",
              mastery: this.getMastery(question.id),
              isFallback: false
            })),
            fallbackNotes: []
          },
          this.plugin.progressStore.items,
          this.collectSessionCompletedIds(today),
          today
        );

    const completedSet = new Set(progress.completedIds);
    const firstUndoneIdx = questions.findIndex((q) => !completedSet.has(q.id));
    this.activeSlotIndex = firstUndoneIdx !== -1 ? firstUndoneIdx : 0;
    this.sessionLabel = `今日冲刺（${progress.doneCount}/${progress.totalCount}）`;
    this.stopStopwatch();
    this.stopwatchSec = 0;

    const draftNote = this.formatDraftVaultNote(stashedCount, restoredCount);
    new Notice(
      `已开启今日 15 分钟冲刺包（${questions.length} 题），已定位第 ${
        this.activeSlotIndex + 1
      } 题${draftNote}`
    );
    this.notify();
    return questions.length;
  }

  loadQuestionsForRemediation(
    questionIds: string[],
    label = "模考短板复刷"
  ): number {
    const resolved = this.resolveUniqueQuestionsByIds(questionIds);
    if (resolved.length === 0) {
      new Notice("当前题库中未找到对应短板题目，无法载入精练台");
      return 0;
    }

    const stashedCount = this.stashSlotsToDraftCache(this.sessionSlots);
    let restoredCount = 0;
    resolved.forEach((q) => this.questionCache.set(q.id, q));
    this.sessionSlots = resolved.map((q) => {
      const slot = makeSlot(q);
      if (this.hydrateSlotFromDraftCache(slot)) restoredCount++;
      return slot;
    });
    this.activeSlotIndex = 0;
    this.sessionLabel = `${label}（${resolved.length} 题）`;
    this.stopStopwatch();
    this.stopwatchSec = 0;
    const draftNote = this.formatDraftVaultNote(stashedCount, restoredCount);
    new Notice(
      `已将 ${resolved.length} 道题目带入精练台，从第 1 题开始复刷${draftNote}`
    );
    this.notify();
    return resolved.length;
  }

  startMockSession(templateId: MockTemplateId): boolean {
    const template = getMockTemplate(templateId);
    const picked = pickMockQuestions(
      template,
      this.plugin.questions,
      this.plugin.progressStore.items
    );
    if (picked.questions.length === 0) {
      new Notice("当前题库为空，无法开启模拟面试。");
      return false;
    }
    picked.questions.forEach((q) => this.questionCache.set(q.id, q));
    const plannedSec = template.durationMinutes * 60;
    this.mockSession = {
      id: `MOCK-${Date.now().toString(36).toUpperCase()}`,
      template,
      selectionNote: picked.note,
      slots: picked.questions.map(makeSlot),
      activeSlotIndex: 0,
      startedAt: new Date().toISOString(),
      durationPlannedSec: plannedSec,
      remainingSec: plannedSec,
      status: "running",
      earlySubmit: false
    };
    this.activeMockReport = null;
    this.startMockTicker();
    new Notice(
      `已开启「${template.name}」（${picked.questions.length} 题 · ${template.durationMinutes} 分钟）`
    );
    this.notify();
    return true;
  }

  toggleMockTimer(): void {
    if (!this.mockSession) return;
    if (this.mockSession.status === "running") {
      this.pauseMockTimer();
    } else if (this.mockSession.status === "paused") {
      this.resumeMockTimer();
    }
  }

  pauseMockTimer(): void {
    if (!this.mockSession || this.mockSession.status !== "running") return;
    this.mockSession.status = "paused";
    this.stopMockTimer();
    this.notify();
  }

  resumeMockTimer(): void {
    if (!this.mockSession || this.mockSession.status !== "paused") return;
    this.mockSession.status = "running";
    this.startMockTicker();
    this.notify();
  }

  selectMockSlot(index: number): void {
    if (!this.mockSession) return;
    if (index < 0 || index >= this.mockSession.slots.length) return;
    this.mockSession.activeSlotIndex = index;
    this.notify();
  }

  setMockSlotDraft(questionId: string, val: string): void {
    const slot = this.findMockSlot(questionId);
    if (!slot) return;
    slot.draft = val;
    this.notify();
  }

  setMockSlotFollowUpDraft(questionId: string, val: string): void {
    const slot = this.findMockSlot(questionId);
    if (!slot) return;
    slot.followUpDraft = val;
    this.notify();
  }

  toggleMockAnchor(questionId?: string): void {
    if (!this.mockSession) return;
    const slot = questionId
      ? this.findMockSlot(questionId)
      : this.mockSession.slots[this.mockSession.activeSlotIndex];
    if (!slot) return;
    slot.showAnchor = !slot.showAnchor;
    this.notify();
  }

  getSlotReservedRoundCount(
    slot: SessionSlot,
    source: "studio" | "mock" = "studio",
    mockSessionId?: string
  ): number {
    const inFlight = this.tasks.filter((t) => {
      if (t.status !== "queued" && t.status !== "running") return false;
      if (t.questionId !== slot.question.id) return false;
      const taskSource = t.source ?? "studio";
      if (taskSource !== source) return false;
      if (source === "mock" && mockSessionId && t.mockSessionId !== mockSessionId) {
        return false;
      }
      return true;
    }).length;
    return slot.evalRounds.length + inFlight;
  }

  private buildFollowUpContext(
    slot: SessionSlot,
    nextRound: number
  ): FollowUpPromptContext | undefined {
    const lastRound = slot.evalRounds[slot.evalRounds.length - 1];
    if (!lastRound) return undefined;
    const historyDigest: FollowUpHistoryDigestItem[] = slot.evalRounds.map((r) => ({
      round: r.round,
      question: String(r.promptQuestion ?? "").replace(/\s+/g, " ").trim().slice(0, 100),
      score: r.evalResult.score,
      summary: String(r.evalResult.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 120),
      remainingGaps: (r.evalResult.missing_points ?? [])
        .slice(0, 3)
        .map((g) => String(g ?? "").replace(/\s+/g, " ").trim().slice(0, 80))
        .filter(Boolean)
    }));
    return {
      prevQuestion: slot.currentFollowUpQuestion,
      prevSummary: lastRound.evalResult.summary,
      round: nextRound,
      maxRounds: MAX_ROUNDS_PER_SLOT,
      historyDigest
    };
  }

  private hasInFlightMainTask(
    slot: SessionSlot,
    source: "studio" | "mock",
    mockSessionId?: string
  ): boolean {
    return this.tasks.some((t) => {
      if (t.status !== "queued" && t.status !== "running") return false;
      if (t.isFollowUp) return false;
      if (t.questionId !== slot.question.id) return false;
      if ((t.source ?? "studio") !== source) return false;
      if (source === "mock" && mockSessionId && t.mockSessionId !== mockSessionId) {
        return false;
      }
      return true;
    });
  }

  /**
   * Resets ONLY the in-memory Studio slot chain so the candidate can start a fresh
   * 3-round drill while preserving progressStore.items[questionId].history for Diff.
   */
  resetSlotChain(questionId: string): boolean {
    const slot = this.findSlot(questionId);
    if (!slot) return false;
    slot.draft = "";
    slot.followUpDraft = "";
    slot.draftAutoRestored = false;
    this.clearDraftCacheField(questionId, "all");
    slot.status = "idle";
    slot.activeTaskId = undefined;
    slot.evalRounds = [];
    slot.conversationId = undefined;
    slot.currentFollowUpQuestion = "";
    slot.errorMessage = undefined;
    slot.nonBlindRevealed = false;
    this.stopStopwatch();
    this.stopwatchSec = 0;
    new Notice(`已重置 ${questionId} 本轮作答链，历史记录已保留用于对比演进`);
    this.notify();
    return true;
  }

  async setInterviewerPersona(persona: InterviewerPersona): Promise<void> {
    const safe = normalizePersona(persona);
    if (this.plugin.settings.interviewerPersona === safe) return;
    this.plugin.settings.interviewerPersona = safe;
    await this.plugin.saveSettings();
    new Notice(`已切换面试官人格：${INTERVIEWER_PERSONAS[safe].label}`);
    this.notify();
  }

  async setDefaultTargetDuration(sec: PacingTargetSec): Promise<void> {
    const safe = normalizeTargetDuration(sec);
    if (this.plugin.settings.defaultTargetDurationSec === safe) return;
    this.plugin.settings.defaultTargetDurationSec = safe;
    await this.plugin.saveSettings();
    this.notify();
  }

  async setDefaultLanguageMode(mode: DrillLanguageMode): Promise<void> {
    const safe = normalizeLanguageMode(mode);
    if (this.plugin.settings.defaultLanguageMode === safe) return;
    this.plugin.settings.defaultLanguageMode = safe;
    await this.plugin.saveSettings();
    new Notice(
      `已切换默认作答语言模式：${safe === "en-l2" ? "L2 外企英语" : "中文口述"}`
    );
    this.notify();
  }

  submitMockSlot(
    questionId: string,
    isFollowUp = false,
    autoAdvance = true
  ): void {
    const session = this.mockSession;
    if (!session) return;
    const slot = this.findMockSlot(questionId);
    if (!slot) return;

    const reservedCount = this.getSlotReservedRoundCount(slot, "mock", session.id);
    if (reservedCount >= MAX_ROUNDS_PER_SLOT) {
      new Notice("本题已完成 3/3 轮作答链，可切换下一题继续模考");
      return;
    }
    if (!isFollowUp && this.hasInFlightMainTask(slot, "mock", session.id)) {
      new Notice("本题主问正在后台批改中，请勿重复提交");
      return;
    }

    const answer = (isFollowUp ? slot.followUpDraft : slot.draft).trim();
    if (!answer) {
      new Notice("请先输入你的模拟面试口述/作答内容");
      return;
    }

    const nextRound = reservedCount + 1;
    const persona = normalizePersona(this.plugin.settings.interviewerPersona);
    const followUpContext = isFollowUp
      ? this.buildFollowUpContext(slot, nextRound)
      : undefined;

    const taskId = `MTASK-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`;

    const task: GradingTask = {
      id: taskId,
      questionId: slot.question.id,
      questionTitle: isFollowUp
        ? slot.currentFollowUpQuestion || slot.question.question
        : slot.question.question,
      isFollowUp,
      round: nextRound,
      answer,
      conversationId: isFollowUp ? slot.conversationId : undefined,
      followUpContext,
      persona,
      source: "mock",
      mockSessionId: session.id,
      status: "queued",
      enqueuedAt: Date.now()
    };

    this.questionCache.set(slot.question.id, slot.question);
    this.tasks.unshift(task);
    slot.activeTaskId = taskId;
    slot.status = "queued";
    slot.errorMessage = undefined;
    if (isFollowUp) {
      slot.followUpDraft = "";
    }

    let advanced = false;
    if (autoAdvance && !isFollowUp) {
      const currentIdx = session.slots.findIndex(
        (s) => s.question.id === questionId
      );
      const nextIdle = this.getNextIdleMockSlotIndex(currentIdx);
      if (nextIdle !== -1) {
        session.activeSlotIndex = nextIdle;
        advanced = true;
      }
    }

    new Notice(
      advanced
        ? `已加入后台批改队列，已自动切至第 ${session.activeSlotIndex + 1} 题`
        : "已加入后台批改队列（倒计时继续，可切换其他题）"
    );
    this.notify();
    this.pumpQueue();
  }

  async finishMockSession(
    earlySubmit = true,
    forceImmediate = false
  ): Promise<MockInterviewReport | null> {
    const session = this.mockSession;
    if (!session || this.mockFinalizing) return null;

    this.stopMockTimer();
    session.earlySubmit = session.earlySubmit || earlySubmit;

    const pendingCount = this.getMockPendingTaskCount(session.id);
    if (pendingCount > 0 && !forceImmediate) {
      session.status = "awaiting-grades";
      new Notice(
        `已交卷，正在等待后台 ${pendingCount} 道题批改完成，出分后将自动汇总并同步报告`
      );
      this.notify();
      return null;
    }

    this.mockFinalizing = true;
    try {
      const finishedAt = new Date();
      const usedSec = session.durationPlannedSec - session.remainingSec;
      const report = generateMockReport({
        id: session.id,
        template: session.template,
        selectionNote: session.selectionNote,
        slots: session.slots,
        startedAt: session.startedAt,
        finishedAt,
        durationPlannedSec: session.durationPlannedSec,
        durationUsedSec: usedSec,
        earlySubmit: session.earlySubmit,
        dataFolder: this.plugin.settings.dataFolder
      });

      await this.enqueueWrite(async () => {
        const mdPath = await saveMockReportMarkdown(
          this.plugin.app,
          this.plugin.settings,
          report
        );
        report.markdownPath = mdPath;
        this.plugin.mockReportStore.reports.unshift(report);
        await this.plugin.persistMockReports();
      });

      this.activeMockReport = report;
      this.mockSession = null;
      new Notice(
        `📊 模拟面试报告已生成（${report.verdictLabel} · ${report.avgScore}/10），已写入 OB 库`
      );
      this.notify();
      return report;
    } catch (e) {
      new Notice(`生成模拟面试报告失败：${(e as Error).message}`, 8000);
      return null;
    } finally {
      this.mockFinalizing = false;
      this.notify();
    }
  }

  abandonMockSession(): void {
    this.stopMockTimer();
    this.mockSession = null;
    new Notice("已放弃当前模拟面试（已出分单题记录仍保留在 progress.json）");
    this.notify();
  }

  clearActiveMockReport(): void {
    this.activeMockReport = null;
    this.notify();
  }

  async openMockReportMarkdown(report: MockInterviewReport): Promise<void> {
    if (!report.markdownPath) return;
    if (await this.plugin.app.vault.adapter.exists(report.markdownPath)) {
      this.plugin.app.workspace.openLinkText(report.markdownPath, "", false);
    } else {
      const saved = await saveMockReportMarkdown(
        this.plugin.app,
        this.plugin.settings,
        report
      );
      this.plugin.app.workspace.openLinkText(saved, "", false);
    }
  }

  jumpToTask(task: GradingTask): "studio" | "mock" {
    if (
      task.source === "mock" &&
      this.mockSession &&
      this.mockSession.id === task.mockSessionId
    ) {
      const idx = this.mockSession.slots.findIndex(
        (s) => s.question.id === task.questionId
      );
      if (idx !== -1) {
        this.selectMockSlot(idx);
        return "mock";
      }
    }
    this.jumpToQuestionId(task.questionId);
    return "studio";
  }

  selectSlot(index: number): void {
    if (index < 0 || index >= this.sessionSlots.length) return;
    this.activeSlotIndex = index;
    this.stopStopwatch();
    this.stopwatchSec = 0;
    this.notify();
  }

  jumpToQuestionId(questionId: string): boolean {
    const idx = this.sessionSlots.findIndex((s) => s.question.id === questionId);
    if (idx !== -1) {
      this.selectSlot(idx);
      return true;
    }
    const known =
      this.questionCache.get(questionId) ??
      this.plugin.questions.find((q) => q.id === questionId);
    if (known) {
      this.loadQuestion(known);
      return true;
    }
    return false;
  }

  loadQuestion(q: DrillQuestion): void {
    this.questionCache.set(q.id, q);
    const existingIdx = this.sessionSlots.findIndex(
      (s) => s.question.id === q.id
    );
    if (existingIdx !== -1) {
      const existingSlot = this.sessionSlots[existingIdx];
      this.hydrateSlotFromDraftCache(existingSlot);
      this.selectSlot(existingIdx);
      return;
    }
    const slot = makeSlot(q);
    this.hydrateSlotFromDraftCache(slot);
    this.sessionSlots.push(slot);
    this.activeSlotIndex = this.sessionSlots.length - 1;
    this.stopStopwatch();
    this.stopwatchSec = 0;
    this.notify();
  }

  loadCustomSelection(selectedText: string, sourceFile: string): void {
    const cleaned = selectedText.trim();
    if (!cleaned) {
      new Notice("请先在左侧文档中选中一段问题或术语");
      return;
    }
    const id = `CUST-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    this.loadQuestion({
      id,
      section: "划词练习",
      track: "文档划词",
      level: "自定义",
      question: cleaned,
      anchor: "",
      detailLink: sourceFile.replace(/\.md$/i, ""),
      detailNote: sourceFile.replace(/\.md$/i, ""),
      detailHeading: "",
      isCustom: true,
      sourceFile
    });
    new Notice("已加入当前问卷并切换至该题");
  }

  drawNext(): void {
    const nextIdle = this.getNextIdleSlotIndex();
    if (nextIdle !== -1) {
      this.selectSlot(nextIdle);
      return;
    }
    if (this.sessionSlots.length > 1) {
      this.selectSlot((this.activeSlotIndex + 1) % this.sessionSlots.length);
      return;
    }
    this.startNewSession(this.sessionSize);
  }

  async toggleEngine(): Promise<void> {
    this.plugin.settings.engineMode =
      this.plugin.settings.engineMode === "agy-cli" ? "llm-api" : "agy-cli";
    await this.plugin.saveSettings();
    new Notice(
      `已切换评分引擎：${
        this.plugin.settings.engineMode === "agy-cli" ? "AGY CLI" : "LLM API"
      }`
    );
    this.notify();
  }

  async reloadData(): Promise<void> {
    await this.plugin.reloadAllData();
    this.invalidateDailySprintPack();
    this.ensureInitialQuestion();
    new Notice(`已加载 ${this.plugin.questions.length} 道高频题`);
    this.notify();
  }

  /**
   * Non-blocking submission: pushes the grading task onto the background queue
   * and immediately advances to the next unanswered slot when autoAdvance=true.
   */
  submitSlot(
    questionId: string,
    isFollowUp: boolean,
    autoAdvance = true,
    languageMode?: DrillLanguageMode
  ): void {
    const slot = this.findSlot(questionId);
    if (!slot) return;

    const reservedCount = this.getSlotReservedRoundCount(slot, "studio");
    if (reservedCount >= MAX_ROUNDS_PER_SLOT) {
      new Notice(
        "本题已完成 3/3 轮追问链，可查看对比演进、点击「重新练本题」或切换下一题"
      );
      return;
    }
    if (!isFollowUp && this.hasInFlightMainTask(slot, "studio")) {
      new Notice("本题主问正在后台批改中，请勿重复提交");
      return;
    }

    const answer = (isFollowUp ? slot.followUpDraft : slot.draft).trim();
    if (!answer) {
      new Notice("请先输入你的口述/作答内容");
      return;
    }

    const nextRound = reservedCount + 1;
    const persona = normalizePersona(this.plugin.settings.interviewerPersona);
    const resolvedLanguageMode = normalizeLanguageMode(
      languageMode ?? this.plugin.settings.defaultLanguageMode
    );
    const followUpContext = isFollowUp
      ? this.buildFollowUpContext(slot, nextRound)
      : undefined;

    const taskId = `TASK-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 5)}`;

    const task: GradingTask = {
      id: taskId,
      questionId: slot.question.id,
      questionTitle: isFollowUp
        ? slot.currentFollowUpQuestion || slot.question.question
        : slot.question.question,
      isFollowUp,
      round: nextRound,
      answer,
      conversationId: isFollowUp ? slot.conversationId : undefined,
      followUpContext,
      persona,
      languageMode: resolvedLanguageMode,
      nonBlind: Boolean(slot.nonBlindRevealed),
      status: "queued",
      enqueuedAt: Date.now()
    };

    this.questionCache.set(slot.question.id, slot.question);
    this.tasks.unshift(task);
    slot.activeTaskId = taskId;
    slot.status = "queued";
    slot.errorMessage = undefined;
    if (isFollowUp) {
      slot.followUpDraft = "";
      this.clearDraftCacheField(questionId, "followUp");
    } else {
      slot.draftAutoRestored = false;
      this.clearDraftCacheField(questionId, "main");
    }

    // Move immediately to the next unanswered question so user never waits!
    let advanced = false;
    if (autoAdvance && !isFollowUp) {
      const currentIdx = this.sessionSlots.findIndex(
        (s) => s.question.id === questionId
      );
      const nextIdle = this.getNextIdleSlotIndex(currentIdx);
      if (nextIdle !== -1) {
        this.activeSlotIndex = nextIdle;
        this.stopStopwatch();
        this.stopwatchSec = 0;
        advanced = true;
      }
    }

    new Notice(
      advanced
        ? `已加入后台批改队列，已为你切换至第 ${this.activeSlotIndex + 1} 题`
        : "已加入后台批改队列（可继续切换其他题）"
    );
    this.notify();
    this.pumpQueue();
  }

  retryTask(taskId: string): void {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task || task.status !== "error") return;
    task.status = "queued";
    task.error = undefined;
    task.startedAt = undefined;
    task.finishedAt = undefined;
    const slot =
      task.source === "mock"
        ? this.findMockSlot(task.questionId)
        : this.findSlot(task.questionId);
    if (slot) {
      slot.status = "queued";
      slot.activeTaskId = task.id;
      slot.errorMessage = undefined;
    }
    this.notify();
    this.pumpQueue();
  }

  clearFinishedTasks(): void {
    this.tasks = this.tasks.filter(
      (t) => t.status === "queued" || t.status === "running"
    );
    this.notify();
  }

  private pumpQueue(): void {
    while (this.runningCount < this.maxConcurrent) {
      // Oldest queued task first (FIFO)
      const nextTask = [...this.tasks]
        .reverse()
        .find((t) => t.status === "queued");
      if (!nextTask) break;
      this.executeTask(nextTask);
    }
  }

  private async executeTask(task: GradingTask): Promise<void> {
    this.runningCount++;
    task.status = "running";
    task.startedAt = Date.now();
    const isMockTask = task.source === "mock";
    const slot = isMockTask
      ? this.mockSession?.id === task.mockSessionId
        ? this.findMockSlot(task.questionId)
        : undefined
      : this.findSlot(task.questionId);
    if (slot && slot.activeTaskId === task.id) {
      slot.status = "grading";
    }
    this.syncQueueTicker();
    this.notify();

    const question =
      slot?.question ??
      this.questionCache.get(task.questionId) ??
      this.plugin.questions.find((q) => q.id === task.questionId);

    try {
      if (!question) {
        throw new Error(`找不到题目 ${task.questionId}`);
      }

      const schemaPath = path.join(
        this.plugin.getPluginAbsDir(),
        "drill-schema.json"
      );
      const vaultBase = this.plugin.getVaultBasePath();
      const taskPersona = normalizePersona(
        task.persona ?? this.plugin.settings.interviewerPersona
      );
      const taskLang = normalizeLanguageMode(
        task.languageMode ?? this.plugin.settings.defaultLanguageMode
      );
      const res = await runEvaluation(
        this.plugin.settings,
        question,
        task.answer,
        schemaPath,
        vaultBase,
        {
          conversationId: task.conversationId,
          followUpContext: task.followUpContext,
          softRules: this.getApplicableSoftRules(task.questionId),
          persona: taskPersona,
          languageMode: taskLang
        }
      );

      const nowIso = new Date().toISOString();
      const evalRound: SlotEvalRound = {
        round: task.round,
        isFollowUp: task.isFollowUp,
        promptQuestion: task.questionTitle,
        userAnswer: task.answer,
        evalResult: res.evalResult,
        engineLabel: res.engineLabel,
        durationSec: res.durationSec,
        timestamp: nowIso,
        nonBlind: task.nonBlind ? true : undefined,
        persona: taskPersona,
        languageMode: taskLang
      };

      // Attach result to slot if still active in current Studio or Mock session
      const targetSlot = isMockTask
        ? this.mockSession?.id === task.mockSessionId
          ? this.findMockSlot(task.questionId)
          : undefined
        : this.findSlot(task.questionId);
      if (targetSlot) {
        targetSlot.evalRounds.push(evalRound);
        targetSlot.conversationId = res.conversationId;
        targetSlot.currentFollowUpQuestion = res.evalResult.follow_up_question;
        if (targetSlot.activeTaskId === task.id) {
          targetSlot.status = "done";
          targetSlot.activeTaskId = undefined;
          targetSlot.errorMessage = undefined;
        }
      }

      task.status = "done";
      task.finishedAt = Date.now();
      task.score = res.evalResult.score;
      task.verdict = res.evalResult.verdict;

      const attempt = {
        timestamp: nowIso,
        engine: res.engineLabel,
        userAnswer: task.answer,
        score: res.evalResult.score,
        verdict: res.evalResult.verdict,
        durationSec: res.durationSec,
        isFollowUp: task.isFollowUp,
        followUpQuestion: task.isFollowUp ? task.questionTitle : undefined,
        summary: res.evalResult.summary,
        hitPoints: res.evalResult.hit_points,
        missingPoints: res.evalResult.missing_points,
        bonusReminders: res.evalResult.bonus_reminders,
        redFlags: res.evalResult.red_flags,
        corrections: res.evalResult.corrections,
        idealZh: res.evalResult.ideal_answer_zh,
        idealEn: res.evalResult.ideal_answer_en,
        nonBlind: task.nonBlind ? true : undefined,
        persona: taskPersona,
        languageMode: taskLang,
        followUpRound: task.round
      };

      // Serialize all file persistence to prevent race conditions across concurrent tasks
      await this.enqueueWrite(async () => {
        const prev = this.plugin.progressStore.items[question.id];
        this.plugin.progressStore.items[question.id] = updateProgress(
          prev,
          question.id,
          res.evalResult.score,
          attempt
        );
        await this.plugin.persistProgress();

        if (this.plugin.settings.autoWriteDailyLog) {
          await appendDailyLogMarkdown(
            this.plugin.app,
            this.plugin.settings,
            question,
            attempt
          );
        }

        if (res.evalResult.extracted_facts.length > 0) {
          let added = false;
          for (const f of res.evalResult.extracted_facts) {
            const dup = this.plugin.factInbox.items.some(
              (existing) => existing.quote === f.quote
            );
            if (dup) continue;
            const pf: PendingFact = {
              id: `FACT-${Date.now().toString(36)}-${Math.random()
                .toString(36)
                .slice(2, 6)}`,
              questionId: question.id,
              questionText: question.question,
              createdAt: nowIso,
              status: "pending",
              ...f
            };
            this.plugin.factInbox.items.unshift(pf);
            added = true;
          }
          if (added) await this.plugin.persistInbox();
        }

        if (this.plugin.settings.autoSyncDashboard) {
          await syncDashboardMarkdown(
            this.plugin.app,
            this.plugin.settings,
            this.plugin.questions,
            this.plugin.progressStore
          );
        }
      });

      new Notice(
        `✅ ${question.id} 批改完成：${res.evalResult.score}/10`
      );
      if (!this.coachOrbOpen) {
        this.unreadTaskNoticeCount += 1;
      }
    } catch (e) {
      const msg = (e as Error).message;
      task.status = "error";
      task.finishedAt = Date.now();
      task.error = msg;
      if (!this.coachOrbOpen) {
        this.unreadTaskNoticeCount += 1;
      }
      const targetSlot = isMockTask
        ? this.mockSession?.id === task.mockSessionId
          ? this.findMockSlot(task.questionId)
          : undefined
        : this.findSlot(task.questionId);
      if (targetSlot && targetSlot.activeTaskId === task.id) {
        targetSlot.status = "error";
        targetSlot.errorMessage = msg;
      }
      new Notice(`❌ ${task.questionId} 评分失败：${msg}`, 7000);
    } finally {
      this.runningCount--;
      this.syncQueueTicker();
      this.notify();
      this.pumpQueue();

      if (
        isMockTask &&
        this.mockSession &&
        this.mockSession.id === task.mockSessionId &&
        this.mockSession.status === "awaiting-grades" &&
        this.getMockPendingTaskCount(this.mockSession.id) === 0
      ) {
        void this.finishMockSession(this.mockSession.earlySubmit, true);
      }
    }
  }

  async markPointAsSoft(
    pointText: string,
    note: string,
    scope: SoftPointScope,
    questionId?: string
  ): Promise<SoftPointRule> {
    const qId = questionId ?? this.currentQuestion?.id;
    const cleanPoint = pointText.trim();
    const cleanNote = note.trim();
    const existing = this.plugin.rubricOverrides.rules.find(
      (r) =>
        r.point === cleanPoint &&
        r.scope === scope &&
        (scope === "global" || r.questionId === qId)
    );

    let rule: SoftPointRule;
    if (existing) {
      existing.note = cleanNote;
      rule = existing;
    } else {
      rule = {
        id: `SOFT-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        questionId: scope === "question" ? qId : undefined,
        point: cleanPoint,
        note: cleanNote,
        scope,
        createdAt: new Date().toISOString()
      };
      this.plugin.rubricOverrides.rules.unshift(rule);
    }

    await this.enqueueWrite(() => this.plugin.persistRubricOverrides());

    const matchingSlots = qId
      ? [...this.sessionSlots, ...(this.mockSession?.slots ?? [])].filter(
          (s) => s.question.id === qId
        )
      : this.currentSlot
      ? [this.currentSlot]
      : [];
    for (const slot of matchingSlots) {
      for (const r of slot.evalRounds) {
        if (r.evalResult.missing_points.includes(pointText)) {
          r.evalResult = {
            ...r.evalResult,
            missing_points: r.evalResult.missing_points.filter(
              (p) => p !== pointText
            ),
            bonus_reminders: [
              ...r.evalResult.bonus_reminders.filter(
                (b) => b.point !== cleanPoint
              ),
              {
                point: cleanPoint,
                user_note: cleanNote,
                tip:
                  scope === "global"
                    ? "已设为全局仅了解：今后同类问题不扣分，仅作防追问提醒。"
                    : "已设为本题仅了解：下次作答本题不再扣分，仅作防追问提醒。"
              }
            ]
          };
        }
      }
    }

    new Notice(
      scope === "global"
        ? "已设为「全局仅了解」：以后同类题不再扣分"
        : "已设为「本题仅了解」：下次作答不再扣分"
    );
    this.notify();
    return rule;
  }

  async removeSoftRule(ruleId: string): Promise<void> {
    const target = this.plugin.rubricOverrides.rules.find(
      (r) => r.id === ruleId
    );
    this.plugin.rubricOverrides.rules = this.plugin.rubricOverrides.rules.filter(
      (r) => r.id !== ruleId
    );
    await this.enqueueWrite(() => this.plugin.persistRubricOverrides());
    if (target) {
      for (const slot of [
        ...this.sessionSlots,
        ...(this.mockSession?.slots ?? [])
      ]) {
        for (const r of slot.evalRounds) {
          r.evalResult = {
            ...r.evalResult,
            bonus_reminders: r.evalResult.bonus_reminders.filter(
              (b) => b.point !== target.point
            )
          };
        }
      }
    }
    new Notice("已取消忽略，恢复为正常评分点");
    this.notify();
  }

  async recalibrateCurrentScore(
    newScore: number,
    questionId?: string,
    roundNumber?: number
  ): Promise<void> {
    const targetSlots = questionId
      ? [...this.sessionSlots, ...(this.mockSession?.slots ?? [])].filter(
          (s) => s.question.id === questionId && s.evalRounds.length > 0
        )
      : this.currentSlot && this.currentSlot.evalRounds.length > 0
      ? [this.currentSlot]
      : [];
    if (targetSlots.length === 0) return;

    const clamped = Math.max(0, Math.min(10, Math.round(newScore)));
    const newVerdict = scoreToMastery(clamped) as "green" | "yellow" | "red";

    let primaryRoundObj: SlotEvalRound | undefined;
    for (const slot of targetSlots) {
      const roundObj = roundNumber
        ? slot.evalRounds.find((r) => r.round === roundNumber)
        : slot.evalRounds[slot.evalRounds.length - 1];
      if (!roundObj) continue;
      roundObj.evalResult = {
        ...roundObj.evalResult,
        score: clamped,
        verdict: newVerdict
      };
      if (!primaryRoundObj) primaryRoundObj = roundObj;
    }
    if (!primaryRoundObj) return;
    const roundObj = primaryRoundObj;
    const qId = targetSlots[0].question.id;
    await this.enqueueWrite(async () => {
      const prog = this.plugin.progressStore.items[qId];
      if (prog && prog.history.length > 0) {
        const latest = prog.history[prog.history.length - 1];
        latest.score = clamped;
        latest.verdict = newVerdict;
        latest.calibratedScore = clamped;
        latest.bonusReminders = roundObj.evalResult.bonus_reminders;

        prog.lastScore = clamped;
        prog.mastery = newVerdict;
        prog.bestScore = Math.max(...prog.history.map((h) => h.score));
        const sum = prog.history.reduce((acc, h) => acc + h.score, 0);
        prog.avgScore = Number((sum / prog.history.length).toFixed(2));

        const today = formatLocalDate(new Date());
        if (clamped >= 8) prog.intervalDays = Math.max(3, prog.intervalDays);
        else if (clamped >= 6)
          prog.intervalDays = Math.min(3, Math.max(1, prog.intervalDays));
        else prog.intervalDays = 1;
        prog.nextReviewDate = addDays(today, prog.intervalDays);

        await this.plugin.persistProgress();
        if (this.plugin.settings.autoSyncDashboard) {
          await syncDashboardMarkdown(
            this.plugin.app,
            this.plugin.settings,
            this.plugin.questions,
            this.plugin.progressStore
          );
        }
      }
    });

    new Notice(`已校准 ${qId} 得分：${clamped}/10（SM-2 排期已同步）`);
    this.notify();
  }

  async addManualFact(input: {
    questionId: string;
    questionText: string;
    quote: string;
    summary: string;
    category?: string;
    suggestedTarget?: string;
  }): Promise<PendingFact | null> {
    const cleanQuote = input.quote.trim();
    const cleanSummary = input.summary.trim();
    if (!cleanQuote || !cleanSummary) {
      new Notice("请填写原话内容与一句话事实提炼");
      return null;
    }

    const existing = this.plugin.factInbox.items.find(
      (f) => f.quote.trim() === cleanQuote && f.status !== "dismissed"
    );
    if (existing) {
      new Notice("该条原话已在经验待审池中");
      return existing;
    }

    const fact: PendingFact = {
      id: `FACT-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 6)}`,
      questionId: input.questionId.trim() || "MANUAL",
      questionText: input.questionText.trim() || "手动录入工作经验",
      quote: cleanQuote,
      summary: cleanSummary,
      category: input.category?.trim() || "工作经历细节",
      suggested_target:
        input.suggestedTarget?.trim() ||
        "09-真实面试回答指南/_原话与细节采集池.md",
      createdAt: new Date().toISOString(),
      status: "pending"
    };

    this.plugin.factInbox.items.unshift(fact);
    await this.enqueueWrite(() => this.plugin.persistInbox());
    new Notice("已收入经验待审池（已写入 OB 库，支持多设备同步）");
    this.notify();
    return fact;
  }

  async approveFact(fact: PendingFact): Promise<void> {
    try {
      await this.enqueueWrite(async () => {
        await approveFactToPool(this.plugin.app, this.plugin.settings, fact);
        fact.status = "approved";
        await this.plugin.persistInbox();
      });
      new Notice("已追加到《_原话与细节采集池.md》");
      this.notify();
    } catch (e) {
      new Notice(`写入采集池失败：${(e as Error).message}`, 8000);
    }
  }

  async dismissFact(fact: PendingFact): Promise<void> {
    fact.status = "dismissed";
    await this.enqueueWrite(() => this.plugin.persistInbox());
    this.notify();
  }

  updateFactSummary(factId: string, summary: string): void {
    const f = this.plugin.factInbox.items.find((i) => i.id === factId);
    if (f) {
      f.summary = summary;
      this.notify();
    }
  }

  async syncDashboard(): Promise<void> {
    const p = await syncDashboardMarkdown(
      this.plugin.app,
      this.plugin.settings,
      this.plugin.questions,
      this.plugin.progressStore
    );
    new Notice(`已同步看板：${p}`);
    this.plugin.app.workspace.openLinkText(p, "", false);
  }

  async exportWeeklyReport(): Promise<string> {
    const report = buildWeeklyReport(
      this.plugin.progressStore,
      this.plugin.questions,
      new Date()
    );
    const outPath = await exportWeeklyReportMarkdown(
      this.plugin.app,
      this.plugin.settings,
      report
    );
    new Notice(`已导出近 7 天刷题周报：${outPath}`);
    this.plugin.app.workspace.openLinkText(outPath, "", false);
    return outPath;
  }

  async openLogByDate(dateStr: string): Promise<void> {
    const p = `${this.plugin.settings.dataFolder}/练习日志/${dateStr}.md`;
    if (await this.plugin.app.vault.adapter.exists(p)) {
      this.plugin.app.workspace.openLinkText(p, "", false);
    } else {
      new Notice(`未找到 ${dateStr} 的练习日志`);
    }
  }

  async openTodayLog(): Promise<void> {
    await this.openLogByDate(formatLocalDate(new Date()));
  }

  openDetailLink(link: string): void {
    if (!link) return;
    this.plugin.app.workspace.openLinkText(
      link,
      this.plugin.settings.questionBankPath,
      false
    );
  }

  private resolveHeadingTarget(
    normalizedPath: string,
    questionId?: string,
    fallbackHeading?: string,
    fallbackLine?: number
  ): { heading?: string; line?: number } {
    const app = this.plugin.app as unknown as {
      vault?: { getAbstractFileByPath?: (p: string) => unknown };
      metadataCache?: {
        getFirstLinkpathDest?: (link: string, src: string) => unknown;
        getFileCache?: (file: unknown) => {
          headings?: Array<{
            heading?: string;
            position?: { start?: { line?: number } };
          }>;
        } | null;
      };
    };

    const file =
      app.vault?.getAbstractFileByPath?.(normalizedPath) ??
      app.metadataCache?.getFirstLinkpathDest?.(
        normalizedPath,
        this.plugin.settings.questionBankPath
      );
    const cache = file ? app.metadataCache?.getFileCache?.(file) : null;
    const headings = cache?.headings;

    if (questionId && Array.isArray(headings) && headings.length > 0) {
      const escaped = questionId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const qRe = new RegExp(`^\`?${escaped}\\b`, "i");
      const hit = headings.find(
        (h) => typeof h?.heading === "string" && qRe.test(h.heading.trim())
      );
      if (hit?.heading) {
        return {
          heading: hit.heading,
          line:
            typeof hit.position?.start?.line === "number"
              ? hit.position.start.line
              : fallbackLine
        };
      }
    }

    const sanitized = fallbackHeading
      ? fallbackHeading
          .replace(/^#+\s*/, "")
          .replace(/`/g, "")
          .replace(/\*\*/g, "")
          .trim()
      : undefined;
    return {
      heading: sanitized || undefined,
      line: typeof fallbackLine === "number" ? fallbackLine : undefined
    };
  }

  /**
   * Opens a vault markdown file path (e.g. spoken guide or project review note)
   * and jumps directly to the exact heading/line in both Reading & Editing modes.
   */
  openVaultFilePath(
    filePath: string,
    heading?: string,
    options?: { questionId?: string; line?: number }
  ): void {
    const cleaned = String(filePath ?? "").trim();
    if (!cleaned) return;
    const normalized = cleaned.replace(/\\/g, "/");
    const resolved = this.resolveHeadingTarget(
      normalized,
      options?.questionId,
      heading,
      options?.line
    );
    const target = resolved.heading
      ? `${normalized}#${resolved.heading}`
      : normalized;
    const openState =
      resolved.heading || typeof resolved.line === "number"
        ? {
            eState: {
              ...(typeof resolved.line === "number"
                ? { line: resolved.line }
                : {}),
              ...(resolved.heading ? { subpath: `#${resolved.heading}` } : {})
            }
          }
        : undefined;
    this.plugin.app.workspace.openLinkText(
      target,
      this.plugin.settings.questionBankPath,
      false,
      openState
    );
  }

  /**
   * Prioritizes opening the exact per-question spoken guide note (jumping straight
   * to the exact ### Q-NNN heading & line) when available, otherwise falls back
   * to the question bank's topic detailLink.
   */
  openSpokenGuideOrNote(
    question: DrillQuestion,
    guide: SpokenGuideEntry | null
  ): void {
    if (guide?.sourceFile && guide.sourceFile !== "summary-only") {
      const folder = String(this.plugin.settings.spokenGuideFolder ?? "")
        .replace(/\\/g, "/")
        .replace(/\/+$/, "");
      const rawFile = guide.sourceFile.replace(/\\/g, "/").replace(/^\/+/, "");
      const fullPath =
        rawFile.includes("/") || !folder ? rawFile : `${folder}/${rawFile}`;
      this.openVaultFilePath(fullPath, guide.sourceHeading ?? question.id, {
        questionId: question.id,
        line: guide.sourceLine
      });
      return;
    }
    if (question.detailLink) {
      this.openVaultFilePath(
        question.detailLink,
        question.detailHeading,
        { questionId: question.id }
      );
    }
  }

  openSettings(): void {
    const appAny = this.plugin.app as unknown as {
      setting?: { open: () => void; openTabById: (id: string) => void };
    };
    if (appAny.setting) {
      appAny.setting.open();
      appAny.setting.openTabById(this.plugin.manifest.id);
    }
  }
}
