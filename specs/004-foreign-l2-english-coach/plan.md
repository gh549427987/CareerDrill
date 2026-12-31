# Plan 004: 广佛外企 L2 实用英语教练专页与口语评分校准技术方案

- **对应 Spec**：[spec.md](./spec.md)
- **分支**：`feat/v4-studio`（严禁合并 `main`）
- **设计原则**：纯逻辑模块解耦（`src/englishL2Coach.ts`）+ 复用 Stage 1 `SpokenGuideBundle` / `ProjectAmmoCard` 与 Stage 2 `oralScaffold` / `SmoothCollapse` + 独立 UI 子组件（不膨胀 `WorkspaceApp.tsx`）+ 100% 保留 `softRules` 与反教科书评分铁律。

## 1. 架构与模块拓扑

```text
纯逻辑层（零 IO / 零 DOM，Node 单测直测）
  ├─ src/englishL2Coach.ts（新增）
  │   ├─ L2_SENTENCE_FRAMES / getL2SentenceFrames(bundleBufferLines)
  │   ├─ splitL2Sentences(text)
  │   ├─ extractL2CueCards(question, guide, linkedAmmo)
  │   ├─ estimateL2SpeakingDuration(text, targetSec)   // 110–130 wpm，对齐 Stage 2
  │   ├─ insertL2PhraseNonDestructive(draft, phrase)
  │   └─ normalizeLanguageMode(raw)
  └─ src/engine.ts（最小扩展）
      └─ buildDrillPrompt(..., languageMode?: DrillLanguageMode)

类型与状态层（向后兼容旧版 progress.json）
  ├─ src/types.ts       （新增 DrillLanguageMode；可选字段 defaultLanguageMode / languageMode）
  ├─ src/settings.ts    （默认语言模式可选设置，零裸 <select>）
  └─ src/state.ts       （submitSlot 透传 languageMode；写回 evalRound & attempt）

独立 UI 组件层（复用 SmoothCollapse / CustomSelect / Badge / Button / EvalFeedbackCard）
  ├─ src/ui/EnglishL2Tab.tsx   （外企英语专页：3 步渐进模式 + 筛选卡池 + 句式库 + L2 作答区）
  └─ src/ui/WorkspaceApp.tsx   （仅挂载 "english" Tab 入口，保持最小改动）
```

## 2. 既有仓库字段对齐说明（重要）
经核查仓库真实代码：
- `SpokenGuideEntry`（`src/types.ts`）使用 **`l2English: string`** 与 **`l2Keywords: string[]`**（**不是** `l2Vocab`），本模块直接读取 `l2Keywords`。
- `SpokenGuideBundle` 已内置 **`l2BufferLines: L2BufferLine[]`**（`{ index, en, zh }`），由只读 `07-详解` 解析而来，直接复用并配逐字对齐的内建离线兜底。
- `ProjectAmmoCard` 已内置 **`englishHook: string`**，作为 Track B/D 无专属 `l2English` 题目的安全英文兜底来源。
- `WorkspaceApp.tsx` 当前 `MainTab = "studio" | "mock" | "history" | "bank" | "analytics" | "inbox"`，扩展为增加 `"english"`。

## 3. 核心纯模块接口契约（`src/englishL2Coach.ts`）

```ts
export type DrillLanguageMode = "zh" | "en-l2";
export type L2PracticeStep = "bilingual" | "cue-cards" | "blind";
export type L2DeckFilter = "all" | "q086-q100" | "track-b" | "track-d";
export type L2FrameCategory =
  | "star-open"
  | "tech-action"
  | "metrics-impact"
  | "honest-tradeoff"
  | "clarify"
  | "survival-buffer";

export interface L2SentenceFrame {
  id: string;
  category: L2FrameCategory;
  categoryLabel: string;
  labelZh: string;
  en: string;
  zh: string;
  source: "vault" | "builtin";
}

export interface L2SentencePair {
  index: number;
  en: string;
  zhHint?: string;
  wordCount: number;
  minSec: number; // at 130 wpm
  maxSec: number; // at 110 wpm
}

export interface L2CueCardData {
  questionId: string;
  hasDedicatedL2: boolean;
  sourceLabel: "spoken-guide" | "project-ammo" | "fallback";
  keyVerbs: string[];
  keyMetrics: string[];
  keyPhrases: string[];
  bilingualLines: L2SentencePair[];
  fallbackNotice?: string;
}

export interface L2DurationEstimate {
  enWords: number;
  zhChars: number;
  hasMixedLanguage: boolean;
  minSec: number;       // 130 wpm (+ 240 zh cpm)
  maxSec: number;       // 110 wpm (+ 200 zh cpm)
  estimatedSec: number; // 120 wpm (+ 220 zh cpm)
  targetSec: number;
  barPercent: number;   // clamped 0..100
  band: "empty" | "short" | "sweet" | "long" | "over";
  label: string;
}

export interface L2PhraseInsertResult {
  nextDraft: string;
  prevDraft: string;
  applied: boolean;
  reason: "appended" | "duplicate" | "empty-phrase";
}
```

### 3.1 关键算法细节
1. **词数与 L2 语速（`110–130 wpm`）**：
   - `enWords` 匹配 `/[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g`（处理 `64-byte`、`v45`、`libUE4.so`、`600-second`、`37/38` 等工程 token，避免被误拆成碎渣）。
   - `zhChars` 匹配 `/[\u4e00-\u9fff]/g`。
   - `minSec = Math.round(enWords / (130 / 60) + zhChars / (240 / 60))`；`maxSec = Math.round(enWords / (110 / 60) + zhChars / (200 / 60))`；`estimatedSec = Math.round(enWords / (120 / 60) + zhChars / (220 / 60))`。
   - 与 Stage 2 `src/oralScaffold.ts` 保持同一四档状态带语义（若 `oralScaffold.ts` 已存在可复用其基础计数/状态带 helper）。
2. **拆句与指标/动词抽取**：
   - `splitL2Sentences(text)` 保护常见缩写与文件名点号（如 `libUE4.so`、`v1.0`、`e.g.`、`i.e.`）不被误切。
   - `keyMetrics` 提取数字/版本/规格正则：如 `64-byte`、`37/38`、`100%`、`600s`、`600-second`、`403`、`6GB`、`1GB+`、`1080p`、`v45`、`v70`、`\b(two|three|four|seven|thirty|twelve)\s+[A-Za-z]+`。
   - `keyVerbs` 使用工程口语高频动词白名单扫描 `l2English` 原文（仅返回原文实际出现的动词，去重上限 8）。
   - `keyPhrases` 直接清洗 `guide.l2Keywords`（trim + 大小写不敏感去重）。
3. **无专属 L2 段落时的安全兜底**：
   - 优先级：`linkedAmmo.englishHook` → `question.question` + `question.anchor` 技术名词提取 + 3 句通用 L2 起手框架（`[Takeaway]`、`[Real Example]`、`[Trade-off]`）。
   - 绝不凭空编造未核实数字或项目业绩。
4. **`buildDrillPrompt()` 校准注入兼容方案**：
   - 为避免破坏既有调用签名，支持在 `buildDrillPrompt` 尾部新增可选 `languageMode?: DrillLanguageMode`（若 Stage 2 已将参数整合为选项对象，则同时兼容 `options.languageMode`）。
   - 仅在 `normalizeLanguageMode(languageMode) === "en-l2"` 时追加校准区块；默认 `"zh"` 零变化。
   - 校准区块中显式重申：`个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders）` 仍居最高优先级，严禁被 `en-l2` 或 `bar-raiser` 覆盖。

## 4. UI 组件设计（`src/ui/EnglishL2Tab.tsx`）
- **布局结构（`1440×900` 双栏，`1024×768` 自适应收窄/堆叠，零水平溢出）**：
  - 左侧可筛选卡池（搜索 + 赛道 pill + mastery pill + 题目卡片列表，标注 `专属 L2` / `兜底` 与 `tabular-nums` 时长）。
  - 右侧练习工作室：
    1. 题目头部（题号、赛道、`MasteryBadge`、专属/兜底徽标、上一题/下一题）。
    2. 三步渐进切换器：`双语拆句对照` / `关键词提示盲说 Cue-Cards` / `全盲自由作答`。
    3. 两个独立 `SmoothCollapse` 容器（`280ms`, `cubic-bezier(0.22, 1, 0.36, 1)`，带 `aria-expanded`）：
       - 完整双语拆句区（仅 `bilingual` 模式展开）
       - Cue-Cards 区（`bilingual` 与 `cue-cards` 展开；`blind` 收起；`cue-cards` 下允许点按“偷看 1 句英文”）
    4. 可折叠 `L2 句式库与救命缓冲句`（6 分类 pill + `复制` / `插入草稿` + 内联状态徽标与单步 `撤销`）。
    5. 英文作答框 + `tabular-nums` 词数 & `110–130 wpm` 区间进度条 + 目标时长 pill（`45s / 60s / 90s`）+ `按 L2 标准评分` 按钮（复用 `ctrl.submitSlot` + `languageMode: "en-l2"`）。
    6. 评分反馈区（复用 `EvalFeedbackCard`，底部留 `pb-24` 防 `.cd-dock` 遮挡）。
- **Clipboard 安全封装**：
  - 封装 `copyTextSafe(text)`，先尝试 `navigator.clipboard.writeText`，若无权限或不可用则安全返回 `{ ok: false, message: "当前环境不支持自动复制，请选中文本按 Ctrl+C" }`，通过内联徽标提示，绝不 `alert()`、绝不抛出未处理 Promise rejection。

## 5. 测试与风险防线
- **主要风险 1：误切 `libUE4.so` / `3.15` 等含点号工程名词** → `splitL2Sentences` 编写专门正则保护并纳入单测。
- **主要风险 2：`en-l2` 误伤 `softRules` 或被 `bar-raiser` 覆盖** → 单测显式验证组合场景 `languageMode: "en-l2" + persona: "bar-raiser" + softRules` 同时包含三段核心约束文案。
- **主要风险 3：无 `SmoothCollapse` 回退风险** → 确认 Stage 2 已导出 `SmoothCollapse` 至 `src/ui/primitives.tsx` 后直接复用（若并行开发，以 Stage 2 契约为唯一真源，不重复造轮子）。
- **主要风险 4：Vault 只读边界** → 任何测试与预览仅访问 `preview/` 夹具；严禁读写 `职业OS/`。
