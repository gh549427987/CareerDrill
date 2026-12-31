# Plan 003: 口述节奏脚手架、多轮压力追问与红转绿作答对比技术方案

- **对应 Spec**：[spec.md](./spec.md)
- **分支**：`feat/v4-studio`（严禁合并 `main`）
- **设计原则**：纯逻辑模块解耦 + 独立 UI 子组件（不膨胀 `WorkspaceApp.tsx`）+ 向后兼容旧 `progress.json` + 100% 保留 `softRules` 与反教科书评分铁律。

## 1. 架构与模块拓扑

```text
纯逻辑层（零 IO / 零 DOM，Node 单测直测）
  ├─ src/oralScaffold.ts
  │   ├─ estimateSpeakingDuration(text, targetSec)
  │   ├─ insertScaffoldNonDestructive(draft, mode, action)
  │   └─ evaluateSelfChecks(draft, manualOverrides)
  ├─ src/answerDiff.ts
  │   ├─ selectDefaultDiffPair(attempts)
  │   ├─ compareAttempts(before, after)
  │   └─ computeTextDiff(beforeText, afterText)
  └─ src/engine.ts（扩展）
      ├─ INTERVIEWER_PERSONAS / normalizePersona()
      ├─ MAX_ROUNDS_PER_SLOT = 3
      └─ buildDrillPrompt(..., { persona, round, maxRounds, historyDigest })

状态与设置层（最小侵入）
  ├─ src/types.ts       （新增 InterviewerPersona、可选字段）
  ├─ src/settings.ts    （默认人格与默认目标时长，零裸 <select>）
  └─ src/state.ts       （人格切换、3 轮上限硬门禁、防并发 Round 4、多轮 digest）

独立 UI 组件层（复用 SmoothCollapse / CustomSelect / Badge / Button）
  ├─ src/ui/OralScaffoldBar.tsx    （节奏条 + 60/90/120s pill + 非破坏性骨架 + 4 项自检）
  ├─ src/ui/FollowUpChainBar.tsx   （3 人格 pill + Round 1/3→3/3 步进器 + 收官卡）
  ├─ src/ui/AnswerDiffPanel.tsx    （任意两次作答对比 + 要点增减 + 安全词/句 Diff）
  ├─ src/ui/TaskQueueDock.tsx      （轻量高度上限与防遮挡护栏，不抢 Stage 4 重定位）
  └─ src/ui/WorkspaceApp.tsx       （仅挂载入口：Studio + History Tab 对比按钮 + pb-24）
```

## 2. 核心纯模块接口契约

### 2.1 `src/oralScaffold.ts`
```ts
export type PacingTargetSec = 60 | 90 | 120;
export type PacingBand = "empty" | "short" | "sweet" | "long" | "over";
export type ScaffoldLang = "zh" | "en";
export type ScaffoldInsertAction = "prepend" | "append";

export interface PacingEstimate {
  zhChars: number;
  enWords: number;
  estimatedSec: number;
  minSec: number;
  maxSec: number;
  targetSec: PacingTargetSec;
  ratio: number;         // estimatedSec / targetSec (unclamped)
  barPercent: number;    // clamped 0..100 for CSS width
  band: PacingBand;
  label: string;         // 中文带语义标签
}

export interface ScaffoldInsertResult {
  nextDraft: string;
  prevDraft: string;
  applied: boolean;
  mode: "direct" | "prepend" | "append" | "noop";
  alreadyHasScaffold: boolean;
}

export interface SelfCheckItem {
  id: "conclusion" | "example" | "bounded" | "noBlame";
  label: string;
  status: "pass" | "pending" | "warn";
  autoDetected: boolean;
  matchedTokens: string[];
  hint: string;
}
```
- `zhChars`：`/[\u4e00-\u9fff]/g` 匹配数；`enWords`：`/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g` 匹配数（剔除嵌入无间隔纯中文词中不单独算词的边界情况可保持清晰可测）。
- `estimatedSec = Math.round(zhChars / (220 / 60) + enWords / (120 / 60))`；`minSec` 用 `(240, 130)`，`maxSec` 用 `(200, 110)`。
- `insertScaffoldNonDestructive(draft, lang, action)`:
  - 检测是否含 `【核心结论】`（zh）或 `[Takeaway]`（en），若已含则返回 `alreadyHasScaffold: true, applied: false, mode: "noop"`。
  - 若 `draft.trim() === ""`，直接返回骨架且 `mode: "direct"`。
  - 否则按 `prepend` / `append` 无损拼接（中间用 `\n\n` 分隔），保留 `prevDraft` 供单步撤销。
- `evaluateSelfChecks(draft, manualOverrides)`:
  - `noBlame` 采用黑名单启发式匹配（如 `甩给`、`开发的问题`、`产品没说清`、`不是我的锅`、`我太菜`、`跟网关没关系`、`瞎猜`），命中即 `warn` 并返回 `matchedTokens`。
  - 其他三项支持启发式自动点亮 + 用户手动 toggle 覆盖。

### 2.2 `src/answerDiff.ts`
```ts
export interface DiffSegment {
  type: "equal" | "add" | "del";
  text: string;
}

export interface TextDiffResult {
  segments: DiffSegment[];
  identical: boolean;
  truncated: boolean;
  mode: "sentence" | "line" | "fallback";
}

export interface AttemptDiffSummary {
  before: DrillAttempt;
  after: DrillAttempt;
  beforeIndex: number;
  afterIndex: number;
  scoreDelta: number;
  verdictTransition: {
    from: DrillAttempt["verdict"];
    to: DrillAttempt["verdict"];
    label: string; // 如 "红 → 绿"
  };
  durationDeltaSec: number | null;
  newlyHitPoints: string[];
  resolvedMissingPoints: string[];
  remainingMissingPoints: Array<{ text: string; isNew: boolean }>;
  clearedRedFlags: string[];
  remainingRedFlags: Array<{ text: string; isNew: boolean }>;
  textDiff: TextDiffResult;
}
```
- **性能保护**：
  - 文本预裁剪保护上限 `MAX_DIFF_CHARS = 20000`（超过则截断并标 `truncated: true`）。
  - 分句 token 超过 `MAX_LCS_TOKENS = 250`（或两侧乘积 `> 62500`）时，退化为「公共前缀段 + 差异中段 + 公共后缀段」（`mode: "fallback"`，`truncated: true`），复杂度 `O(N)`，保证 **20KB 字符串 `< 50ms`**。
- **默认对比选择 `selectDefaultDiffPair`**：
  - 复制一份带原索引的列表，按 `timestamp` 升序排序（非法日期保持原顺序稳定排序）。
  - `before`：先筛 `verdict === "red" || score <= 5`，按 `score` 升序、再按时间升序取首条；无红题时对全集按同样规则取首条。
  - `after`：默认取时间最新一条；若最新就是 `before` 本身，则取倒数第二条（若存在）确保两者不同。

### 2.3 `src/engine.ts` 人格与多轮上下文扩展
- 导出 `INTERVIEWER_PERSONAS`、`normalizePersona(value)`、`MAX_ROUNDS_PER_SLOT = 3`。
- `buildDrillPrompt` 第 3 参数兼容原 `{ prevQuestion, prevSummary }` 并扩展可选字段：
  ```ts
  export interface FollowUpPromptContext {
    prevQuestion: string;
    prevSummary: string;
    round?: number;
    maxRounds?: number;
    historyDigest?: Array<{
      round: number;
      question: string;
      score: number;
      summary: string;
      remainingGaps: string[];
    }>;
  }
  ```
- 第 5 参数新增可选 `persona?: InterviewerPersona`（默认 `"friendly-lead"`，先过 `normalizePersona` 白名单）。
- 插入顺序铁律：
  1. `SYSTEM_RUBRIC_PROMPT`（原封不动）
  2. `=== 本次考察题目 ===`
  3. `=== 个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders） ===`（最高优先级）
  4. `=== 面试官人格（仅影响追问风格与反馈语气，绝不覆盖上方不扣分清单） ===`
  5. `=== 当前处于连环追问轮（Round X / 3） ===`（含 `historyDigest` 精简摘要）
  6. `=== 候选人真实作答 ===`

### 2.4 `src/state.ts` 3 轮硬门禁与人格持久化
- 新增方法：
  - `setInterviewerPersona(persona: InterviewerPersona): Promise<void>`（持久化 `settings.interviewerPersona` + Notice）。
  - `setDefaultTargetDuration(sec: PacingTargetSec): Promise<void>`（持久化 `settings.defaultTargetDurationSec`）。
  - `getSlotReservedRoundCount(slot: SessionSlot): number`：计算 `slot.evalRounds.length + (该槽位当前 queued/running 任务数)`，用于并发安全判断。
- 在 `submitSlot` 与 `submitMockSlot` 当 `isFollowUp === true` 时：
  - 检查 `reservedCount >= MAX_ROUNDS_PER_SLOT` → 直接 `Notice` 拒绝入队，杜绝任何 `Round 4`。
  - 自动携带 `persona = this.plugin.settings.interviewerPersona` 与 `historyDigest`（截取每轮前 120 字 summary + 前 3 条 missingPoints，控制 Prompt 长度）。
- 在 `executeTask` 写入 `evalRound` 与 `attempt` 时，同步记录 `persona` 与 `followUpRound`（均为可选字段，向后兼容旧版 `progress.json`）。

## 3. 文件变更清单

| 文件 | 变更类型 | 职责 |
| --- | --- | --- |
| `src/types.ts` | 小改 | 新增 `InterviewerPersona`、`PacingTargetSec`、`CareerDrillSettings` 新默认值、`DrillAttempt`/`SlotEvalRound`/`GradingTask` 可选字段 |
| `src/oralScaffold.ts` | 新增 | 节奏估算、非破坏性骨架插入、提交前 4 项自检纯函数 |
| `src/answerDiff.ts` | 新增 | 默认红转绿选对、语义要点对比、带性能护栏的安全文本 Diff 纯函数 |
| `src/engine.ts` | 小改 | `INTERVIEWER_PERSONAS`、`normalizePersona`、`MAX_ROUNDS_PER_SLOT`、`buildDrillPrompt` 安全注入人格与多轮摘要 |
| `src/state.ts` | 小改 | 人格/时长 setter、3 轮上限硬门禁（防并发 Round 4）、记录 `persona` / `followUpRound` |
| `src/settings.ts` | 小改 | 增加「默认面试官人格」与「默认口述目标时长」自定义 pill 控件（零裸 `<select>`） |
| `src/ui/OralScaffoldBar.tsx` | 新增 | `60/90/120s` 目标切换、实时 `tabular-nums` 节奏条、内联无损骨架插入/撤销、4 项自检 pill |
| `src/ui/FollowUpChainBar.tsx` | 新增 | 3 人格 pill 选择器、`Round 1 / 3` → `3 / 3` 步进器与收官卡 |
| `src/ui/AnswerDiffPanel.tsx` | 新增 | `CustomSelect` 任选两次作答、KPI 分差卡、要点增减双栏、安全词/句 Diff（合并/对照切换）、空态与相同态 |
| `src/ui/TaskQueueDock.tsx` | 小改 | 补齐 `aria-label`/`aria-expanded` + 追问/多任务展开高度上限护栏（不越界重定位） |
| `src/ui/WorkspaceApp.tsx` | 最小修改 | Studio 挂载 `OralScaffoldBar`、`FollowUpChainBar`、`AnswerDiffPanel` 入口与 `pb-24`；History Tab 挂载 `对比演进` 按钮 |
| `styles.css` | 小改 | 新增语义令牌样式，Light/Dark 自适应，`1440×900` & `1024×768` 无溢出 |

## 4. 风险与应对

1. **Bar Raiser 人格误伤 `softRules` 导致不该扣分的点被扣**：在 `buildDrillPrompt` 中把校准清单放在人格区块之前，并在人格文案中显式重复“绝不覆盖上方不扣分清单”，辅以 `DDT-10` 单元测试锁死。
2. **并发连点提交出现 Round 4**：使用 `getSlotReservedRoundCount(slot)` 同时计入已完成轮次与 `queued/running` 任务数；UI 层在 `queued`/`grading` 态禁用提交按钮，双保险。
3. **20KB 超长作答 Diff 卡死页面**：`computeTextDiff` 严格限制字符与 LCS 矩阵规模，超限退化为 `O(N)` 前后缀 diff + `truncated: true` 标记。
4. **旧版 `progress.json` 缺少 `hitPoints`/`persona`/`durationSec`**：全部按可选字段安全归一化，零运行时报错。
5. **与 Stage 4 `.cd-dock` 冲突**：Stage 2 仅加最小 `max-height`、底部留白 `pb-24` 与无障碍属性，不做位置迁移、不写 TTL 自动消失、不加 `AiCoachOrb`。
6. **无损插入骨架导致用户辛苦打的草稿丢失**：非空必走内联选择条（默认推荐追加到开头），绝不使用 `window.confirm()`，且提供单步撤销。

## 5. 测试与门禁策略

- **单元测试（`npm test`）**：新增 `tests/oralScaffold.test.mjs` 与 `tests/answerDiff.test.mjs`（以及扩展 prompt/state 单测），完整覆盖 [spec.md](./spec.md) §3.3 的 `DDT-01`～`DDT-16`。
- **E2E 测试（`npm run test:e2e`）**：扩展 `tests/e2e/preview.e2e.mjs` 覆盖 `GJ-01`～`GJ-04`、`1440×900` & `1024×768`、Light & Dark、零裸 `<select>`、零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML`、`0 console.error` / `0 pageerror`、零外网请求。
- **Gate 1 必过命令**：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- **Gate 2**：交 `adversarial-qa` 执行 6 维对抗质检（重点压测 Round 4 并发截断、人格与 `softRules` 优先级、20KB/XSS Diff、非空骨架无损性）。
- **候选人走查**：`candidate-coach` 亲自按真实红题 `Q-001` / `Q-007` / `Q-087` 体验三轮压力追问与红转绿对比。
