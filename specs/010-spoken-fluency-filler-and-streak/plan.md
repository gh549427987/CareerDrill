# Plan 010: 口语流畅度与口头禅感知、连练打卡与红转绿统计、全局未提交草稿保险箱

- **对应 Spec**：[spec.md](./spec.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写入 `职业OS/`，本阶段不修改 `specs/CURRENT.md`）
- **目标版本**：`4.1.0`
- **最小改动原则**：最大化复用 `src/oralScaffold.ts`（计数与语速基准）、`src/sm2.ts`（`formatLocalDate` / `addDays`）、`src/ui/DailySprintCard.tsx` 与 `src/ui/OralScaffoldBar.tsx`，零新第三方依赖。

## 1. 文件改动边界

### 新增文件
| 文件 | 职责 | 依赖 |
| --- | --- | --- |
| `src/fluencyAnalyzer.ts` | 纯函数口头禅上下文检测 + 实测语速分档（`durationSec >= 10`），零 IO / 零 DOM | 无（或仅复用纯常数/类型） |
| `src/streakTracker.ts` | 纯只读聚合 `currentStreakDays` / `bestStreakDays` / `activeDaysLast14` / `redToGreenCount` | `./sm2`（`formatLocalDate`, `addDays`）, `./types` |
| `tests/stage9-fluency-streak-vault.test.mjs` | 覆盖 `DDT-01`～`DDT-14`、`ProgressStore` 只读零突变、100 条 LRU、ReDoS 压测 | Node 内置 `node:test` / `node:assert/strict` |

### 最小化修改文件
| 文件 | 改动内容 |
| --- | --- |
| `src/types.ts` | `SessionSlot` 增加可选字段 `draftAutoRestored?: boolean;` |
| `src/state.ts` | 新增 `MAX_UNSAVED_DRAFT_CACHE = 100`、`unsavedDraftCache: Map<string, CachedUnsavedDraft>` 与统一 helper `stashDisplacedSlots()` / `applyCachedDraft()`；接入全部 4 个批量替换方法（`startNewSession`、`startRedDrillSession`、`startDailySprintSession`、`loadQuestionsForRemediation`）及 `loadQuestion`；在 `resetSlotChain` / `submitSlot` / 空草稿编辑时正确清理；新增 `dismissDraftRestoredNotice(questionId)` |
| `src/ui/OralScaffoldBar.tsx` | 接入 `analyzeSpokenFluency(draft)` 轻量非阻塞口头禅胶囊与改写建议条（`role="status"`）；新增可选 `elapsedSec?: number` |
| `src/ui/shared.tsx` | 在 `EvalFeedbackCard` 接入 `analyzeSpokenFluency(evalRound.userAnswer, evalRound.durationSec)` 展示口头禅计数与 `durationSec >= 10` 实测语速（`cd-tabular`） |
| `src/ui/DailySprintCard.tsx` | 接入 `computeStreakStats(ctrl.plugin.progressStore)` 渲染紧凑 `连练 N 天 · 最长 M 天 · 红转绿 K 题` 条 |
| `src/ui/WorkspaceApp.tsx` | Studio 输入框上方挂载轻量 `已自动恢复未提交草稿` 横幅；Analytics Tab 挂载连练 KPI 与 `activeDaysLast14` 14 天活跃小条 |
| `styles.css` | 新增 `.cd-fluency-*`、`.cd-streak-*`、`.cd-draft-restored-banner` 紧凑样式，全量复用现有设计令牌，作用域严格收敛 `.cd-app` |
| `package.json` | `version` 升至 `"4.1.0"`；将 `tests/stage9-fluency-streak-vault.test.mjs` 接入 `npm test` |
| `manifest.json` | `version` 升至 `"4.1.0"` |
| `tests/e2e/preview.e2e.mjs` | 新增 Stage 9 E2E 验证 `GJ-01`～`GJ-04`、100 条边界与六套主题/双视口零溢出 |

## 2. 关键技术设计决策

### 2.1 上下文感知口头禅分析（`src/fluencyAnalyzer.ts`）
- **零 ReDoS**：所有匹配采用单遍线性正则（无嵌套量化器）或 `indexOf` 滑动窗口 + 固定长度上下文切片（`before = text.slice(Math.max(0, idx - 24), idx)`，`after = text.slice(end, end + 16)`）。
- **英文 `like` 上下文分类**：
  - 白名单放行优先：若命中比较/动词短语（`/(?:would|could|should|'d)\s+$/i`、`/` 动词 `/(?:looks?|feels?|seems?|acts?|works?|sounds?|behave[sd]?|runs?|something|anything|nothing|just|tools?|projects?|metrics?|systems?|models?|devices?|frameworks?|cases?|examples?)\s+$/i`，或后接 `to\s+[a-z]/i` / `a\s+[a-z]/i` 且前无停顿逗号/犹豫词），判定为正当表达跳过；
  - 其余情况仅当符合填充特征（逗号包裹 `,\s*like\s*,`、句首 `like,`、紧跟 `um/uh/well/so/was/is/were/be` 且后非名词比较）时计数。
- **中文 `然后` 单次顺序放行**：
  - 记录全部命中位置；若总次数 `=== 1`，检查前 `40` 字内是否含顺序引导词（`/(?:先|首先|第一步|第一|起初)/`）且 `after` 不以 `/(?:呢|就是|那个|呃|嗯|…|\.\.\.|，)/` 开头 → 放行 `0` 命中；
  - 若总次数 `>= 2`，跳过首个受顺序引导词修饰的 `然后`，将其余 `然后` 计为口头禅；若无顺序引导词且出现犹豫特征则计入。
- **语速计算口径一致性**：
  - 常数与 `src/oralScaffold.ts` 保持完全同步（`ZH_MID = 220 CPM`, `EN_MID = 120 WPM`），确保候选人在写稿期看到的预估秒数与交卷后看到的实测语速分档不打架。
  - `durationSec < 10` 直接返回 `paceAvailable: false`，宁缺毋滥。

### 2.2 纯只读连练与红转绿（`src/streakTracker.ts`）
- `parseLocalDateSafe(raw: unknown, todayStr: string): string | null`：仅接受非空字符串，经 `new Date(raw)` 解析后检查 `!Number.isNaN(dt.getTime())`，转换为 `formatLocalDate(dt)`；若 `localDate > todayStr` 则返回 `null` 防止脏数据污染未来。
- `redToGreenIds`：仅依据有限数值分数判定 `minHistoryScore <= 5 && Math.max(validBestScore, maxHistoryScore) >= 8`，杜绝空历史或 `NaN` 误报。
- 返回结果全部为新创建的对象与数组，对传入的 `ProgressStore` 绝对零修改。

### 2.3 `unsavedDraftCache` 统一链路（`src/state.ts`）
- 抽出两个私有小函数消除 4 处批量替换重复代码：
  1. `stashSlotsToDraftCache(slots: SessionSlot[]): number`：遍历即将被替换的旧槽位，对每个有未提交非空草稿的槽位更新 LRU `Map`（先 `delete` 再 `set`，超出 `100` 时 `delete(keys().next().value)`）；
  2. `hydrateSlotFromDraftCache(slot: SessionSlot): boolean`：若命中缓存，先 `delete` 再 `set` 刷新 LRU 热度，仅向空字段回填并置 `slot.draftAutoRestored = true`。
- **与既有同批保草稿行为的关系**：`startDailySprintSession` 和 `loadQuestionsForRemediation` 原本只在 `prevById` 中保草稿；升级为统一走 `unsavedDraftCache` 后，既保留了「同批重排不丢草稿」，也补齐了「跨 `startNewSession` / `startRedDrillSession` / `loadQuestion` 来回切不丢草稿」。
- **零僵尸草稿保证**：`submitSlot` 主问提交清除缓存 `draft`；追问提交清除缓存 `followUpDraft`；`resetSlotChain` 整条删除缓存；手动删光输入框同步清除。

## 3. 风险与回滚预案
- **风险 1**：`like` / `就是` / `然后` 上下文规则过度敏感或漏检。
  - **缓解**：只针对高置信度口头禅模式提示，宁少误报不制造噪音；所有规则均由 `DDT-01`～`DDT-04` 锁定，且 UI 非阻塞。
- **风险 2**：`unsavedDraftCache` 误恢复已提交回答为「未提交草稿」。
  - **缓解**：`stashSlotsToDraftCache` 严格比对最近一轮主问 `userAnswer`，且 `submitSlot` / `resetSlotChain` 主动清理缓存。
- **风险 3**：Analytics 增加 14 天条或 `DailySprintCard` 增加徽章导致 `1024×768` 溢出。
  - **缓解**：采用 `flex-wrap` + `gap` 紧凑胶囊与小方格（`14 × 10–12px`），E2E 强断言 `scrollWidth <= clientWidth + 1`。
- **回滚**：所有改动集中在 `feat/v4-studio` 分支独立 commit，无磁盘格式迁移，无 Obsidian Vault 写入，回退 commit 或执行 `npm run rollback:v3` 即可秒级恢复。
