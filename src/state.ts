import { Notice } from "obsidian";
import * as path from "path";
import { runEvaluation } from "./engine";
import type CareerDrillPlugin from "./main";
import {
  addDays,
  formatLocalDate,
  getMastery,
  pickQuestionBatch,
  scoreToMastery,
  updateProgress
} from "./sm2";
import {
  appendDailyLogMarkdown,
  approveFactToPool,
  syncDashboardMarkdown
} from "./store";
import type {
  DrillQuestion,
  GradingTask,
  Mastery,
  PendingFact,
  PickMode,
  SessionSlot,
  SlotEvalRound,
  SoftPointRule,
  SoftPointScope
} from "./types";

type Listener = () => void;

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
  private runningCount = 0;
  private readonly maxConcurrent = 2;
  private writeChain: Promise<void> = Promise.resolve();
  // Keeps metadata for questions even if user switched to a new session while a task was running
  private questionCache = new Map<string, DrillQuestion>();

  version = 0;
  sectionFilter = "ALL";
  pickMode: PickMode = "smart";
  sessionSize = 5;

  sessionSlots: SessionSlot[] = [];
  activeSlotIndex = 0;
  tasks: GradingTask[] = [];
  dockCollapsed = false;

  stopwatchSec = 0;
  stopwatchRunning = false;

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

  setSlotDraft(questionId: string, val: string): void {
    const slot = this.findSlot(questionId);
    if (!slot) return;
    slot.draft = val;
    this.notify();
  }

  setSlotFollowUpDraft(questionId: string, val: string): void {
    const slot = this.findSlot(questionId);
    if (!slot) return;
    slot.followUpDraft = val;
    this.notify();
  }

  toggleAnchor(questionId?: string): void {
    const slot = questionId ? this.findSlot(questionId) : this.currentSlot;
    if (!slot) return;
    slot.showAnchor = !slot.showAnchor;
    this.notify();
  }

  toggleDockCollapsed(): void {
    this.dockCollapsed = !this.dockCollapsed;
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
    if (this.queueTickTimer !== null) {
      window.clearInterval(this.queueTickTimer);
      this.queueTickTimer = null;
    }
    this.listeners.clear();
  }

  private findSlot(questionId: string): SessionSlot | undefined {
    return this.sessionSlots.find((s) => s.question.id === questionId);
  }

  startNewSession(size = this.sessionSize, silent = false): void {
    this.sessionSize = size;
    const pool = this.getFilteredQuestions();
    if (pool.length === 0) {
      if (!silent) new Notice("当前筛选范围没有题目");
      return;
    }
    const exclude = new Set(this.sessionSlots.map((s) => s.question.id));
    const batch = pickQuestionBatch(
      pool,
      this.plugin.progressStore.items,
      this.pickMode,
      size,
      exclude
    );
    batch.forEach((q) => this.questionCache.set(q.id, q));
    this.sessionSlots = batch.map(makeSlot);
    this.activeSlotIndex = 0;
    this.stopStopwatch();
    this.stopwatchSec = 0;
    if (!silent) {
      new Notice(`已生成 ${batch.length} 题新问卷，答完每题可立即切下一题`);
    }
    this.notify();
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
      this.selectSlot(existingIdx);
      return;
    }
    this.sessionSlots.push(makeSlot(q));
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
    autoAdvance = true
  ): void {
    const slot = this.findSlot(questionId);
    if (!slot) return;

    const answer = (isFollowUp ? slot.followUpDraft : slot.draft).trim();
    if (!answer) {
      new Notice("请先输入你的口述/作答内容");
      return;
    }

    const lastRound = slot.evalRounds[slot.evalRounds.length - 1];
    const followUpContext =
      isFollowUp && lastRound
        ? {
            prevQuestion: slot.currentFollowUpQuestion,
            prevSummary: lastRound.evalResult.summary
          }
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
      round: slot.evalRounds.length + 1,
      answer,
      conversationId: isFollowUp ? slot.conversationId : undefined,
      followUpContext,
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
    const slot = this.findSlot(task.questionId);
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
    const slot = this.findSlot(task.questionId);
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
      const res = await runEvaluation(
        this.plugin.settings,
        question,
        task.answer,
        schemaPath,
        vaultBase,
        {
          conversationId: task.conversationId,
          followUpContext: task.followUpContext,
          softRules: this.getApplicableSoftRules(task.questionId)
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
        timestamp: nowIso
      };

      // Attach result to slot if still active in current session
      const targetSlot = this.findSlot(task.questionId);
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
        idealEn: res.evalResult.ideal_answer_en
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
    } catch (e) {
      const msg = (e as Error).message;
      task.status = "error";
      task.finishedAt = Date.now();
      task.error = msg;
      const targetSlot = this.findSlot(task.questionId);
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

    const slot = qId ? this.findSlot(qId) : this.currentSlot;
    if (slot) {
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
      for (const slot of this.sessionSlots) {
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
    const slot = questionId ? this.findSlot(questionId) : this.currentSlot;
    if (!slot || slot.evalRounds.length === 0) return;

    const clamped = Math.max(0, Math.min(10, Math.round(newScore)));
    const newVerdict = scoreToMastery(clamped) as "green" | "yellow" | "red";

    const roundObj = roundNumber
      ? slot.evalRounds.find((r) => r.round === roundNumber)
      : slot.evalRounds[slot.evalRounds.length - 1];
    if (!roundObj) return;

    roundObj.evalResult = {
      ...roundObj.evalResult,
      score: clamped,
      verdict: newVerdict
    };

    const qId = slot.question.id;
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
