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
  const evalObj = buildDeterministicEval(promptText);
  const contentStr = JSON.stringify(evalObj);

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
