/* In-memory Obsidian API & deterministic Mock grader for preview sandbox. */
import {
  PREVIEW_VAULT_BASE,
  createInitialVaultFiles,
  normalizeVaultPath
} from "./fixture-vault";

export type MockMode = "normal" | "slow" | "error";

interface MockGraderState {
  mode: MockMode;
  delayMs: number;
  lastError: string | null;
  callCount: number;
  listeners: Set<(mode: MockMode) => void>;
}

const mockState: MockGraderState & { lastPrompt: string } = {
  mode: "normal",
  delayMs: 1800,
  lastError: null,
  callCount: 0,
  lastPrompt: "",
  listeners: new Set()
};

export function getMockLastPrompt(): string {
  return mockState.lastPrompt;
}

export function getMockMode(): MockMode {
  return mockState.mode;
}

export function setMockMode(mode: MockMode): void {
  mockState.mode = mode;
  mockState.lastError = null;
  for (const fn of mockState.listeners) fn(mode);
}

export function subscribeMockMode(fn: (mode: MockMode) => void): () => void {
  mockState.listeners.add(fn);
  return () => {
    mockState.listeners.delete(fn);
  };
}

export function getMockDelayMs(): number {
  return mockState.delayMs;
}

export function setMockDelayMs(ms: number): void {
  const clamped = Math.max(0, Math.min(10000, Math.round(Number(ms) || 0)));
  mockState.delayMs = clamped;
}

export function getMockLastError(): string | null {
  return mockState.lastError;
}

export function getMockCallCount(): number {
  return mockState.callCount;
}

export function normalizePath(p: string): string {
  return normalizeVaultPath(p);
}

export class FileSystemAdapter {
  private files: Map<string, string>;
  private folders: Set<string>;
  private basePath: string;

  constructor(initialFiles?: Map<string, string>, basePath = PREVIEW_VAULT_BASE) {
    this.basePath = basePath;
    this.files = new Map();
    this.folders = new Set();
    this.reset(initialFiles ?? createInitialVaultFiles());
  }

  reset(nextFiles?: Map<string, string>): void {
    this.files.clear();
    this.folders.clear();
    const source = nextFiles ?? createInitialVaultFiles();
    for (const [k, v] of source.entries()) {
      const norm = normalizePath(k);
      this.files.set(norm, v);
      this.registerParents(norm);
    }
  }

  private registerParents(filePath: string): void {
    const parts = filePath.split("/").filter(Boolean);
    let cur = "";
    for (let i = 0; i < parts.length - 1; i++) {
      cur = cur ? `${cur}/${parts[i]}` : parts[i];
      this.folders.add(cur);
    }
  }

  getBasePath(): string {
    return this.basePath;
  }

  async exists(p: string): Promise<boolean> {
    const norm = normalizePath(p);
    return this.files.has(norm) || this.folders.has(norm);
  }

  async read(p: string): Promise<string> {
    const norm = normalizePath(p);
    const val = this.files.get(norm);
    if (val === undefined) {
      throw new Error(`FixtureVault file not found: ${norm}`);
    }
    return val;
  }

  async write(p: string, data: string): Promise<void> {
    const norm = normalizePath(p);
    this.files.set(norm, String(data));
    this.registerParents(norm);
  }

  async mkdir(p: string): Promise<void> {
    const norm = normalizePath(p);
    if (!norm) return;
    const parts = norm.split("/").filter(Boolean);
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      this.folders.add(cur);
    }
  }

  async list(dir: string): Promise<{ files: string[]; folders: string[] }> {
    const norm = normalizePath(dir);
    if (norm && !this.folders.has(norm) && !this.files.has(norm)) {
      throw new Error(`FixtureVault directory not found: ${norm}`);
    }
    const prefix = norm ? `${norm}/` : "";
    const files: string[] = [];
    const childFolders = new Set<string>();

    for (const filePath of this.files.keys()) {
      if (prefix && !filePath.startsWith(prefix)) continue;
      const rest = prefix ? filePath.slice(prefix.length) : filePath;
      if (!rest) continue;
      const slashIdx = rest.indexOf("/");
      if (slashIdx === -1) {
        files.push(filePath);
      } else {
        const child = rest.slice(0, slashIdx);
        childFolders.add(prefix ? `${prefix}${child}` : child);
      }
    }

    for (const folderPath of this.folders) {
      if (prefix && !folderPath.startsWith(prefix)) continue;
      const rest = prefix ? folderPath.slice(prefix.length) : folderPath;
      if (!rest) continue;
      const slashIdx = rest.indexOf("/");
      if (slashIdx === -1) {
        childFolders.add(folderPath);
      } else {
        const child = rest.slice(0, slashIdx);
        childFolders.add(prefix ? `${prefix}${child}` : child);
      }
    }

    return {
      files: files.sort((a, b) => a.localeCompare(b)),
      folders: Array.from(childFolders).sort((a, b) => a.localeCompare(b))
    };
  }

  snapshot(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of this.files.entries()) {
      out[k] = v;
    }
    return out;
  }
}

export class Notice {
  message: string;
  timeout: number;

  constructor(message: string, timeout = 3600) {
    this.message = String(message ?? "");
    this.timeout = timeout;
    if (typeof document !== "undefined") {
      renderNoticeToast(this.message, this.timeout);
    }
  }
}

function renderNoticeToast(message: string, timeout: number): void {
  let root = document.getElementById("preview-notice-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "preview-notice-root";
    root.className = "preview-notice-root";
    root.setAttribute("aria-live", "polite");
    document.body.appendChild(root);
  }
  const toast = document.createElement("div");
  toast.className = "preview-notice-toast";
  toast.textContent = message;
  root.appendChild(toast);

  // Trigger smooth entrance on next frame
  window.requestAnimationFrame(() => {
    toast.classList.add("is-visible");
  });

  const maxToasts = 4;
  while (root.children.length > maxToasts) {
    root.firstElementChild?.remove();
  }

  const ms = Math.max(1200, Math.min(timeout || 3600, 10000));
  globalThis.setTimeout(() => {
    toast.classList.remove("is-visible");
    globalThis.setTimeout(() => toast.remove(), 220);
  }, ms);
}

export class WorkspaceLeaf {
  view: unknown = null;
  state: unknown = null;

  async setViewState(viewState: unknown): Promise<void> {
    this.state = viewState;
  }
}

type EventHandler = (...args: unknown[]) => unknown;

export class MockWorkspace {
  private listeners = new Map<string, Set<EventHandler>>();
  private leaves = new Map<string, WorkspaceLeaf[]>();
  public openedLinks: string[] = [];

  on(event: string, callback: EventHandler): { event: string; callback: EventHandler } {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(callback);
    return { event, callback };
  }

  off(event: string, callback: EventHandler): void {
    this.listeners.get(event)?.delete(callback);
  }

  getLeavesOfType(type: string): WorkspaceLeaf[] {
    return this.leaves.get(type) ?? [];
  }

  getLeaf(_mode?: string): WorkspaceLeaf {
    return new WorkspaceLeaf();
  }

  getRightLeaf(_split?: boolean): WorkspaceLeaf {
    return new WorkspaceLeaf();
  }

  revealLeaf(_leaf: WorkspaceLeaf): void {
    // no-op in standalone preview
  }

  detachLeavesOfType(type: string): void {
    this.leaves.delete(type);
  }

  openLinkText(
    link: string,
    _sourcePath?: string,
    _newLeaf?: boolean,
    _openViewState?: Record<string, unknown>
  ): void {
    this.openedLinks.push(link);
    new Notice(`预览沙盒：已拦截笔记跳转（${link}）`, 2600);
  }
}

export class MockVault {
  adapter: FileSystemAdapter;
  configDir = ".obsidian";

  constructor(adapter?: FileSystemAdapter) {
    this.adapter = adapter ?? new FileSystemAdapter();
  }
}

export class Scope {
  constructor(_parent?: Scope) {}
  register(
    _modifiers: string[],
    _key: string | null,
    _func: (...args: unknown[]) => unknown
  ): Record<string, unknown> {
    return {};
  }
}

export class App {
  vault: MockVault;
  workspace: MockWorkspace;
  scope: Scope;
  setting: {
    open: () => void;
    openTabById: (id: string) => void;
  };

  constructor(adapter?: FileSystemAdapter) {
    this.vault = new MockVault(adapter);
    this.workspace = new MockWorkspace();
    this.scope = new Scope();
    this.setting = {
      open: () => new Notice("预览沙盒：设置面板由顶部工具栏模拟控制", 2400),
      openTabById: (_id: string) => {}
    };
  }
}

export class Menu {
  items: Array<{ title: string; icon?: string; handler?: () => void }> = [];

  addItem(
    cb: (item: {
      setTitle: (t: string) => unknown;
      setIcon: (i: string) => unknown;
      onClick: (fn: () => void) => unknown;
    }) => void
  ): this {
    const entry: { title: string; icon?: string; handler?: () => void } = {
      title: ""
    };
    const item = {
      setTitle: (t: string) => {
        entry.title = t;
        return item;
      },
      setIcon: (i: string) => {
        entry.icon = i;
        return item;
      },
      onClick: (fn: () => void) => {
        entry.handler = fn;
        return item;
      }
    };
    cb(item);
    this.items.push(entry);
    return this;
  }
}

export class Editor {
  getSelection(): string {
    return "";
  }
}

export class MarkdownView {
  file: { path: string } | null = null;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
}

export class Plugin {
  app: App;
  manifest: PluginManifest;
  private memoryData: Record<string, unknown> | null = null;
  registeredViews = new Map<string, (leaf: WorkspaceLeaf) => ItemView>();
  commands: unknown[] = [];

  constructor(app: App, manifest: PluginManifest) {
    this.app = app;
    this.manifest = manifest;
  }

  registerView(type: string, factory: (leaf: WorkspaceLeaf) => ItemView): void {
    this.registeredViews.set(type, factory);
  }

  addRibbonIcon(_icon: string, _title: string, _callback: () => void): HTMLElement {
    return document.createElement("button");
  }

  addCommand(cmd: unknown): unknown {
    this.commands.push(cmd);
    return cmd;
  }

  registerEvent(_ref: unknown): void {
    // no-op
  }

  addSettingTab(_tab: PluginSettingTab): void {
    // no-op
  }

  async loadData(): Promise<Record<string, unknown> | null> {
    return this.memoryData ? cloneData(this.memoryData) : null;
  }

  async saveData(data: Record<string, unknown>): Promise<void> {
    this.memoryData = cloneData(data);
  }
}

function cloneData<T>(value: T): T {
  if (typeof globalThis.structuredClone === "function") {
    return globalThis.structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function decorateObsidianElement(el: HTMLElement): HTMLElement {
  const anyEl = el as HTMLElement & {
    empty?: () => void;
    addClass?: (cls: string) => void;
    createEl?: (tag: string, opts?: { text?: string; cls?: string }) => HTMLElement;
  };
  if (!anyEl.empty) {
    anyEl.empty = function () {
      this.innerHTML = "";
    };
  }
  if (!anyEl.addClass) {
    anyEl.addClass = function (cls: string) {
      this.classList.add(cls);
    };
  }
  if (!anyEl.createEl) {
    anyEl.createEl = function (tag: string, opts?: { text?: string; cls?: string }) {
      const child = decorateObsidianElement(document.createElement(tag));
      if (opts?.text) child.textContent = opts.text;
      if (opts?.cls) child.className = opts.cls;
      this.appendChild(child);
      return child;
    };
  }
  return el;
}

export class ItemView {
  leaf: WorkspaceLeaf;
  scope: Scope | null = null;
  contentEl: HTMLElement & {
    empty: () => void;
    addClass: (cls: string) => void;
    createEl: (tag: string, opts?: { text?: string; cls?: string }) => HTMLElement;
  };

  constructor(leaf: WorkspaceLeaf) {
    this.leaf = leaf;
    this.contentEl = decorateObsidianElement(
      document.createElement("div")
    ) as ItemView["contentEl"];
  }

  getViewType(): string {
    return "preview-view";
  }

  getDisplayText(): string {
    return "Preview View";
  }

  getIcon(): string {
    return "target";
  }
}

export class PluginSettingTab {
  app: App;
  plugin: Plugin;
  containerEl: HTMLElement & {
    empty: () => void;
    addClass: (cls: string) => void;
    createEl: (tag: string, opts?: { text?: string; cls?: string }) => HTMLElement;
  };

  constructor(app: App, plugin: Plugin) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = decorateObsidianElement(
      document.createElement("div")
    ) as PluginSettingTab["containerEl"];
  }

  display(): void {}
}

export class Setting {
  constructor(_containerEl: HTMLElement) {}
  setName(_name: string): this {
    return this;
  }
  setDesc(_desc: string): this {
    return this;
  }
  addDropdown(_cb: (dd: unknown) => void): this {
    return this;
  }
  addText(_cb: (t: unknown) => void): this {
    return this;
  }
  addButton(_cb: (b: unknown) => void): this {
    return this;
  }
  addToggle(_cb: (t: unknown) => void): this {
    return this;
  }
}

export interface RequestUrlParam {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  throw?: boolean;
}

export interface RequestUrlResponse {
  status: number;
  text: string;
  json: unknown;
  headers: Record<string, string>;
}

function buildDeterministicEval(promptText: string) {
  const answerMarker = "=== 候选人真实作答 ===";
  const afterMarker = promptText.includes(answerMarker)
    ? promptText.split(answerMarker).slice(1).join(answerMarker)
    : promptText;
  const userAnswer = afterMarker
    .replace("请严格返回 JSON 对象。", "")
    .trim();

  const qIdMatch = promptText.match(/题号:\s*(Q-\d{3}|TEST-\d{3})/);
  const questionId = qIdMatch?.[1] ?? "Q-001";
  const isEnglishL2Mode = promptText.includes("languageMode: en-l2");

  const hitKeywords = [
    { key: "等价类", label: "等价类划分覆盖核心输入域" },
    { key: "边界值", label: "边界值覆盖长度/格式极值" },
    { key: "状态迁移", label: "状态迁移（过期/锁定/重试）" },
    { key: "弱网", label: "弱网中断与幂等重试" },
    { key: "安全", label: "防刷限流与基础安全校验" },
    { key: "PICO", label: "双 PICO 真机闭环验收" },
    { key: "MCP", label: "摘除直连 MCP 收敛权限面" },
    { key: "ICMP", label: "区分边缘 ICMP 与端到端延迟" },
    { key: "risk", label: "risk-based prioritization" },
    { key: "patch", label: "clear patch verification" }
  ];

  const lower = userAnswer.toLowerCase();
  const matched = hitKeywords.filter((k) =>
    lower.includes(k.key.toLowerCase())
  );

  let score = 4;
  if (userAnswer.length >= 25) score += 2;
  score += Math.min(4, matched.length);
  if (userAnswer.includes("手动点") && matched.length < 2) {
    score = Math.min(score, 3);
  }
  score = Math.max(0, Math.min(10, score));

  const verdict: "green" | "yellow" | "red" =
    score >= 8 ? "green" : score >= 6 ? "yellow" : "red";

  const hitPoints =
    matched.length > 0
      ? matched.map((m) => m.label)
      : ["已给出基本口述回应（预览 Mock 确定性评分）"];

  const missingPoints: string[] = [];
  if (score < 8) {
    if (!lower.includes("状态迁移")) {
      missingPoints.push("状态迁移与异常回滚闭环");
    }
    if (!lower.includes("弱网") && !lower.includes("安全")) {
      missingPoints.push("安全限流或弱网幂等保护");
    }
  }

  const redFlags: string[] = [];
  if (userAnswer.includes("手动点")) {
    redFlags.push("表达偏初级：避免直接说“手动点”，请改用分层测试策略表述。");
  }

  if (isEnglishL2Mode) {
    const words =
      userAnswer.match(/[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g) ?? [];
    const l2BonusSignals = [
      { key: "pico", label: "真实真机证据（PICO devices）" },
      { key: "64-byte", label: "量化最小改动（64-byte patch）" },
      { key: "first", label: "结论/步骤清晰衔接（First, ...）" },
      { key: "trade-off", label: "诚实边界与取舍表述（trade-off）" },
      { key: "core", label: "优先保核心流程（core flow）" }
    ];
    const l2Hits = l2BonusSignals.filter((s) =>
      lower.includes(s.key)
    );
    let l2Score = words.length >= 25 ? 7 : words.length >= 10 ? 6 : 4;
    l2Score += Math.min(2, l2Hits.length);
    l2Score = Math.max(0, Math.min(10, l2Score));
    const l2Verdict: "green" | "yellow" | "red" =
      l2Score >= 8 ? "green" : l2Score >= 6 ? "yellow" : "red";

    return {
      score: l2Score,
      verdict: l2Verdict,
      summary: `[预览 Mock · en-l2 校准 · ${questionId}] 本次英文作答约 ${words.length} 词，按 L2 实用短句标准评分（不惩罚简单高频词），当前判定：${
        l2Verdict === "green"
          ? "清晰顺口 · 稳妥过关"
          : l2Verdict === "yellow"
          ? "能听懂 · 建议再补 1 个真实动作"
          : "偏短 · 建议用 3 句短句撑起结构"
      }。`,
      hit_points:
        l2Hits.length > 0
          ? l2Hits.map((m) => m.label)
          : ["使用清晰高频词与短句表达（L2 友好不扣简单词分）"],
      missing_points:
        l2Score < 8
          ? ["可再补 1 句真实动作或诚实边界（如时间紧先保核心流）"]
          : [],
      bonus_reminders: [
        {
          point: "学术/母语级高阶词汇（softRules 不扣分示例）",
          user_note: "L2 实用口语不要求 GRE 词，绝对不扣分",
          tip: "保持主谓宾短句，说完停半秒最稳。"
        }
      ],
      red_flags: [],
      corrections: [
        {
          original: userAnswer.slice(0, 60) || "(short spoken answer)",
          improved:
            "First, the problem was clear. I tested the core flow on real devices.",
          reason: "L2 短句改写：高频词、<= 18 词、易听懂好停顿。"
        }
      ],
      ideal_answer_zh: [
        "**核心结论：用短句按“结论 → 动作 → 边界”说清楚就够用。**",
        "- **开场**：一句话亮出你做了什么。",
        "- **动作**：用真实项目或真机动作支撑，不编造未核实数字。",
        "- **边界**：诚实说出取舍或未测范围。"
      ].join("\n"),
      ideal_answer_en: [
        "**Core takeaway: short, clear sentences work best in real interviews.**",
        "- **Action**: I checked the issue with logs and real devices.",
        "- **Result**: I verified the core flow before release.",
        "- **Trade-off**: I noted the risk for cases we did not test yet."
      ].join("\n"),
      follow_up_question:
        "Why did you check the core flow first?（为什么先验核心主流程？）",
      extracted_facts: []
    };
  }

  return {
    score,
    verdict,
    summary: `[预览 Mock · ${questionId}] 本次作答 ${userAnswer.length} 字，命中 ${matched.length} 个关键信号，当前判定：${
      verdict === "green" ? "稳妥过关" : verdict === "yellow" ? "核心沾边 · 需打磨" : "需补齐关键结构"
    }。`,
    hit_points: hitPoints,
    missing_points: missingPoints,
    bonus_reminders: [
      {
        point: "教科书冷门术语（预览校准示例）",
        user_note: "不扣分，防追问扫一眼即可",
        tip: "面试官追问时补 1 句真实工程取舍即可。"
      }
    ],
    red_flags: redFlags,
    corrections: [
      {
        original: userAnswer.slice(0, 60) || "（原始回答较短）",
        improved: "先给 1 句分层结论，再按“输入边界 → 状态迁移 → 风险取舍”展开 3 条短句。",
        reason: "预览沙盒确定性纠错示例：强化结论前置。"
      }
    ],
    ideal_answer_zh: [
      "**核心结论：先给分层判断和风险优先级，再用可验证动作撑起回答。**",
      "- **功能与边界**：等价类、边界值、空值与粘贴空格等高频异常一次说清。",
      "- **状态与安全**：验证码过期/锁定、防刷限流与弱网重试幂等。",
      "- **项目锚点**：按需衔接已核实案例（如 Creed v70 / moss / KrabAgent），未核实细节直接标注待核实。"
    ].join("\n"),
    ideal_answer_en: [
      "**Core takeaway: lead with risk layers, then support with concrete checks.**",
      "- **Inputs**: cover valid, invalid, empty, and edge values.",
      "- **States**: test expiry, lockout, and duplicate submit protection.",
      "- **Trade-off**: prioritize high-risk paths first under tight deadlines."
    ].join("\n"),
    follow_up_question: `针对 ${questionId}：如果线上同时出现弱网抖动和高并发重试，你怎么证明你的护栏不会误伤正常用户？`,
    extracted_facts: []
  };
}

function buildDeterministicLearnDiagram(promptText: string): Record<string, unknown> {
  const qidMatch = promptText.match(/题号[：:]\s*([^\s|]+)/);
  const qTextMatch = promptText.match(/题目[：:]\s*([^\n]+)/);
  const qid = qidMatch?.[1]?.trim() || "Q-000";
  const qText = qTextMatch?.[1]?.trim() || `${qid} 核心原理`;
  const isBlackBox = qid === "Q-001" || /黑盒|用例设计/i.test(qText);
  const isCompare = /vs|区别|对比/i.test(qText);

  if (isBlackBox) {
    return {
      schemaVersion: 2,
      title: "黑盒测试用例设计：六大方法全景图（预览 Mock）",
      analogy: "把海量输入测试想象成挑作业检查：先分抽屉挑代表（等价类），盯紧刚好及格的边缘人（边界值），多条件组合用表格（判定表/正交），有流程状态就画流转图（状态迁移），最后靠经验抓调皮鬼（错误推测）。",
      diagramKind: "pipeline",
      steps: [
        { id: "s1", label: "① 等价类", caption: "把无穷输入分成有效/无效几大抽屉，每组挑 1 个代表，先砍重复。", highlightIds: ["n1"], tone: "accent" },
        { id: "s2", label: "② 边界值", caption: "专门在等价类边沿补刀（最小-1/最小/最大/最大+1），抓 < 与 <= 错误。", highlightIds: ["n2"], tone: "warn" },
        { id: "s3", label: "③ 判定表", caption: "多条件互相组合（如券+会员+满减）时，用真值表穷举无遗漏规则。", highlightIds: ["n3"], tone: "ok" },
        { id: "s4", label: "④ 正交实验", caption: "因子太多爆炸时，挑正交代表组合用最少用例覆盖两两交互。", highlightIds: ["n4"], tone: "accent" },
        { id: "s5", label: "⑤ 状态迁移", caption: "针对订单/房间等有生命周期的功能，覆盖合法与非法跳转。", highlightIds: ["n5"], tone: "ok" },
        { id: "s6", label: "⑥ 错误推测", caption: "靠经验与历史线上坑补漏：空值、粘贴空格、双击提交、弱网超时。", highlightIds: ["n6"], tone: "error" }
      ],
      keyFacts: [
        { label: "必背数量", value: "6 大方法", note: "缺一易丢基本功分", tone: "accent" },
        { label: "日常高频", value: "等价+边界+状态+经验", note: "工作里天天用", tone: "ok" },
        { label: "加分进阶", value: "判定表+正交", note: "多条件组合场景", tone: "warn" }
      ],
      sections: [
        {
          heading: "六大方法怎么按场景选？（预览 Mock）",
          badge: "OB 依据",
          body: "单字段输入用等价类 + 边界值；多条件联动用判定表 / 正交；有生命周期状态用状态迁移；最后一律用错误推测兜底历史踩坑点。",
          bullets: [
            "正式接通 OB 库概念卡与 AGY CLI 后，会直接引用你的影核 / 驼崽派对 / 勇拳冲锋真实案例。",
            "诚实边界：如未正式算过正交矩阵表，照实说凭经验挑变动组合即可。"
          ]
        }
      ],
      interviewTips: [
        "先一口气报齐全部 6 个名字，再按「场景 + 1 个例子」展开。",
        "主动区分「日常高频 4 种」和「面试加分 2 种（判定表/正交）」，非常真实可信。"
      ],
      pipelineNodes: [
        { id: "n1", title: "1. 等价类划分", sub: "同类挑代表降冗余", tone: "accent" },
        { id: "n2", title: "2. 边界值分析", sub: "卡临界抓 < 和 <=", tone: "warn" },
        { id: "n3", title: "3. 判定表/因果图", sub: "多条件组合全覆盖", tone: "ok" },
        { id: "n4", title: "4. 正交实验法", sub: "多因子少用例降维", tone: "accent" },
        { id: "n5", title: "5. 状态迁移法", sub: "订单/房间状态流转", tone: "ok" },
        { id: "n6", title: "6. 错误推测法", sub: "经验与历史坑补漏", tone: "error" }
      ]
    };
  }

  if (isCompare) {
    return {
      schemaVersion: 2,
      title: `${qid} 核心概念对比图解（预览 Mock）`,
      analogy: `把「${qText.slice(0, 22)}${qText.length > 22 ? "…" : ""}」想象成工厂里的不同分工：先搞清楚各自管什么资源、边界在哪里，再记它们怎么协作。`,
      diagramKind: "compare",
      steps: [
        {
          id: "s1",
          label: "① 资源边界",
          caption: "核心区别先看「是否共享资源」：独立隔离更安全，共享通信更轻量。",
          highlightIds: ["r1"],
          tone: "accent"
        },
        {
          id: "s2",
          label: "② 切换成本",
          caption: "粒度越细切换越快，但也越依赖调度与并发安全控制。",
          highlightIds: ["r2"],
          tone: "ok"
        },
        {
          id: "s3",
          label: "③ 故障影响",
          caption: "隔离强的方案崩溃只影响自己；共享内存一旦越界可能连累同组任务。",
          highlightIds: ["r3"],
          tone: "warn"
        }
      ],
      keyFacts: [
        { label: "记忆主线", value: "边界 → 成本", note: "先抓本质差异", tone: "accent" },
        { label: "高频追问", value: "场景选型", note: "何时用哪一个", tone: "ok" },
        { label: "缓存状态", value: "离线已缓存", note: "预览 Mock 生成", tone: "warn" }
      ],
      sections: [
        {
          heading: "一句话抓本质（预览 Mock 示例）",
          badge: "核心拆解",
          body: `这道题考察的是对「${qText}」的结构化区分能力。回答时不要背字典定义，先按「资源隔离、切换开销、故障半径」三个维度拉开对比。`,
          bullets: [
            "真正上线到 Obsidian 并接通 AGY CLI / LLM API 后，这里会生成贴合本题具体术语的专属图解。",
            "本预览沙盒零外部请求，返回确定性 Mock 数据仅用于验证渲染与缓存闭环。"
          ]
        },
        {
          heading: "怎么回答最不容易被追问卡住",
          badge: "避坑重点",
          body: "说完对比表格后主动补一个真实工程取舍例子（例如稳定性优先选隔离、高并发 IO 选轻量协同），面试官会立刻觉得你是懂落地的。",
          bullets: [
            "先说结论，再给 2–3 条对照维度。",
            "结尾落到「测试视角下怎么验边界与故障隔离」。"
          ]
        }
      ],
      interviewTips: [
        "对比类题目固定套路：一句话定位 → 3 个对比维度 → 典型使用场景。",
        "正式环境点击生成后，数据会永久缓存在 _drill_data/learn-labs/<Q-ID>.json。"
      ],
      compareData: {
        leftTitle: "重隔离方案",
        rightTitle: "轻协同方案",
        rows: [
          { id: "r1", aspect: "资源边界", left: "独立空间 / 强隔离", right: "共享上下文 / 易通信" },
          { id: "r2", aspect: "切换成本", left: "开销较高", right: "轻量快速" },
          { id: "r3", aspect: "故障半径", left: "局部可控", right: "需防并发污染" }
        ]
      }
    };
  }

  return {
    schemaVersion: 2,
    title: `${qid} 原理链路图解（预览 Mock）`,
    analogy: `理解「${qText.slice(0, 22)}${qText.length > 22 ? "…" : ""}」就像看一条流水线：请求从入口进来，逐站校验和处理，哪一站慢或出错就在哪一站亮红灯。`,
    diagramKind: "pipeline",
    steps: [
      {
        id: "s1",
        label: "① 输入与边界",
        caption: "先看输入怎么进来、有哪些合法/异常边界和前置校验。",
        highlightIds: ["n1"],
        tone: "accent"
      },
      {
        id: "s2",
        label: "② 核心处理",
        caption: "中间层负责核心逻辑与状态流转，重点关注并发与幂等。",
        highlightIds: ["n2"],
        tone: "ok"
      },
      {
        id: "s3",
        label: "③ 异常兜底",
        caption: "最后看超时、重试、降级与日志证据是否能形成闭环。",
        highlightIds: ["n3"],
        tone: "warn"
      }
    ],
    keyFacts: [
      { label: "拆解顺序", value: "输入→核心→兜底", note: "通用链路模板", tone: "accent" },
      { label: "缓存状态", value: "离线已缓存", note: "预览 Mock 生成", tone: "ok" }
    ],
    sections: [
      {
        heading: "通用原理拆解（预览 Mock 示例）",
        badge: "预览演示",
        body: `围绕「${qText}」，建议沿数据流向一步步梳理：谁触发、经过哪些节点、失败时怎么保护系统并留下可定位日志。`,
        bullets: [
          "接通真实 AGY CLI / LLM API 后会替换为针对本题的深度通俗图解。",
          "本次结果仅在预览内存沙盒中演示生成 → 渲染 → 缓存完整流程。"
        ]
      }
    ],
    interviewTips: [
      "顺着流水线节点讲清主路径，再补 1–2 个异常兜底与监控指标。",
      "正式环境会持久化保存到 _drill_data/learn-labs/<Q-ID>.json，二次打开 0 token。"
    ],
    pipelineNodes: [
      { id: "n1", title: "输入校验", sub: "边界 / 合法性", tone: "accent" },
      { id: "n2", title: "核心处理", sub: "状态 / 并发", tone: "ok" },
      { id: "n3", title: "兜底监控", sub: "降级 / 证据", tone: "warn" }
    ]
  };
}

function extractPromptFromBody(body?: string): string {
  if (!body) return "";
  try {
    const parsed = JSON.parse(body) as {
      messages?: Array<{ role?: string; content?: string }>;
      contents?: Array<{ parts?: Array<{ text?: string }> }>;
    };
    if (Array.isArray(parsed.messages)) {
      const userMsg = [...parsed.messages]
        .reverse()
        .find((m) => m.role === "user");
      if (userMsg?.content) return userMsg.content;
    }
    const geminiText = parsed.contents?.[0]?.parts?.[0]?.text;
    if (geminiText) return geminiText;
  } catch {
    return body;
  }
  return "";
}

export async function requestUrl(
  param: RequestUrlParam
): Promise<RequestUrlResponse> {
  const url = String(param?.url ?? "");
  // Strictly forbid external network calls from the preview sandbox!
  if (!url.startsWith("http://preview.mock/") && !url.startsWith("https://preview.mock/")) {
    throw new Error(`预览沙盒拦截非 Mock 网络请求：${url}`);
  }

  mockState.callCount++;

  if (mockState.mode === "slow") {
    await new Promise((resolve) => globalThis.setTimeout(resolve, mockState.delayMs));
  }

  if (mockState.mode === "error") {
    const errPayload = {
      error: "Mock grading service error (preview simulated)"
    };
    mockState.lastError = errPayload.error;
    return {
      status: 500,
      text: JSON.stringify(errPayload),
      json: errPayload,
      headers: { "content-type": "application/json" }
    };
  }

  const promptText = extractPromptFromBody(param.body);
  mockState.lastPrompt = promptText;
  const isLearnDiagramPrompt =
    promptText.includes("可视化原理图解") &&
    promptText.includes('"diagramKind"');
  const payloadObj = isLearnDiagramPrompt
    ? buildDeterministicLearnDiagram(promptText)
    : buildDeterministicEval(promptText);
  const contentStr = JSON.stringify(payloadObj);

  if (url.includes(":generateContent")) {
    const geminiPayload = {
      candidates: [
        {
          content: {
            parts: [{ text: contentStr }]
          }
        }
      ]
    };
    return {
      status: 200,
      text: JSON.stringify(geminiPayload),
      json: geminiPayload,
      headers: { "content-type": "application/json" }
    };
  }

  const openAiPayload = {
    id: `preview-mock-${mockState.callCount}`,
    object: "chat.completion",
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: contentStr
        },
        finish_reason: "stop"
      }
    ]
  };
  return {
    status: 200,
    text: JSON.stringify(openAiPayload),
    json: openAiPayload,
    headers: { "content-type": "application/json" }
  };
}
