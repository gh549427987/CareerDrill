# Gate 2 对抗质检报告 — Stage 2 (`003-oral-scaffold-pressure-followup-diff`)

- **审计角色**：`adversarial-qa`（Gate 2 Red-Team QA）
- **审计时间**：`2026-12-31`（本地会话）
- **分支 / 基线**：`feat/v4-studio`（基于 `2f2c58f` 未提交 Stage 2 工作区变更）
- **对应契约**：`specs/003-oral-scaffold-pressure-followup-diff/spec.md`
- **最终结论**：**`VERDICT: FAIL`**（0 `BLOCKER` · **1 `MAJOR`** · 3 `MINOR` · 1 Pre-existing 历史遗留提示）

---

## 一、6 维强制审计总览

| 维度 | 结果 | 关键证据 / 摘要 |
| --- | --- | --- |
| 1. Build & Test Gate | **PASS** | `typecheck` / `build` / `build:preview` / `npm test` (`59/59`, `0 skipped`) / `npm run test:e2e` 全绿；`bundle.js` 零未解析 `require` |
| 2. Adversarial DDT 单测 | **FAIL (1 MAJOR)** | 新建 [stage2-adversarial.test.mjs](../../tests/stage2-adversarial.test.mjs)（`10/11` 通过，**`ADV-S2-08` 实锤复现 `Round 4` 绕过**） |
| 3. Playwright Headless Chrome | **PASS (带 M-01/m-02 实证)** | 新建 [stage2-qa-probe.mjs](../../tests/e2e/stage2-qa-probe.mjs)：`0 console.error`, `0 pageerror`, `0 dialogs`, `0 externalRequests`, `xssFired=false`, 4 矩阵无水平溢出；实锤点击「重新练本题」再提交后 `evalCount=4 / reserved=4` |
| 4. `jhua-ui-ux` 合规扫描 | **PASS** | 静态 + DOM 全扫：Stage 2 新增/改动文件中 `0` 裸 `<select>`、`0` `alert/confirm/prompt`、`0` `dangerouslySetInnerHTML`、`0` 未标注纯图标按钮、`0` 缺失 `aria-expanded`、`tabular-nums` 全生效；Stage 2 修复了 History Tab 嵌套 `<button>` |
| 5. 真实 `agy.exe` 人格冒烟 | **PASS** | `cwd: os.tmpdir()` 隔离执行 `bar-raiser` + `softRule("HTTP/3 细节")`：`EXIT_CODE=0`, `status=SUCCESS`, `23.52s`, `score=7 (yellow)`；`HTTP/3 细节` 严格进入 `bonus_reminders`（原样回显 `user_note`），**未进入 `missing_points`**，`extracted_facts=[]` |
| 6. Obsidian Vault 只读完整性 | **PASS** | `progress.json` (`97166`, `2026-12-23T10:01:33.5309197Z`) 与 `00-高频面试刷题总表.md` (`32687`, `2026-12-21T15:14:44.0540641Z`) 与基线逐字节完全一致 |

---

## 二、缺陷清单（含复现、严重级与根因假设）

### `M-01` [`MAJOR`] `MAX_ROUNDS_PER_SLOT = 3` 硬上限可经 `submitSlot(qId, false)` 与「重新练本题」按钮绕过，产生 Round 4

- **位置**：
  - `src/state.ts:879-884`（`DrillController.submitSlot`）
  - `src/state.ts:668-672`（`DrillController.submitMockSlot`）
  - `src/ui/WorkspaceApp.tsx:1030-1046`（主作答提交按钮未在 `isInitialPending` 期间禁用）
  - `src/ui/WorkspaceApp.tsx:1072-1076`（`FollowUpCompleteCard` 的 `onRetryQuestion` 回调）
- **复现步骤（单测 + 真实浏览器双实证）**：
  1. **单测复现**：`node --test tests/stage2-adversarial.test.mjs` → `ADV-S2-08` 失败：
     - 槽位已有 3 轮完成记录（`evalRounds = [R1, R2, R3]`），调用 `ctrl.submitSlot("Q-007", false, false)`。
     - **实际结果**：成功入队 `round = 4` 的任务，`ctrl.tasks.length === 1`。
  2. **真实 Playwright UI 复现**：`node tests/e2e/stage2-qa-probe.mjs`：
     - 完成 `Q-001` 的 R1 / R2 / R3 → 出现 `FollowUpCompleteCard`（`roundInfoBeforeRetry = { evalCount: 3, taskCount: 3, reserved: 3 }`）。
     - 点击卡片上的「重新练本题」按钮，在主作答框填入文本后点击「仅提交留在本题 / 提交本题评分」。
     - **实际结果**：`roundInfoAfterRetry = { evalCount: 4, taskCount: 4, reserved: 4 }`！界面渲染出第 4 张 `EvalFeedbackCard`，而顶部 `FollowUpChainBar` 仍被 clamp 为 `Round 3 / 3` 且步进器静默隐藏 R4。
  3. **并发连点风险**：主作答提交按钮在 `isInitialPending === true` 时未禁用，快速连点会向同一槽位并发入队多个 `isFollowUp=false` 任务并递增 `round = 2, 3, 4`。
- **根因假设**：
  - 状态机守卫仅写了 `if (isFollowUp && reservedCount >= MAX_ROUNDS_PER_SLOT)`，未拦截 `!isFollowUp` 的并发重复提交及已满 3 轮后的再次主问提交；
  - `onRetryQuestion` 仅清空了 `draft` 与 `followUpDraft` 并滚动回 `anchor-composer`，未重置当前槽位的追问链（`evalRounds` / `conversationId` / `currentFollowUpQuestion`）。
- **修复建议（供 `plugin-developer`）**：
  1. 在 `src/state.ts` 的 `submitSlot` 与 `submitMockSlot` 中，当 `!isFollowUp` 且（`slot.status === "queued" || slot.status === "grading"` 或 `reservedCount >= MAX_ROUNDS_PER_SLOT`）时明确拦截并提示（`Notice`）。
  2. 在 `src/ui/WorkspaceApp.tsx` 中将主作答提交按钮在 `isInitialPending` 期间设为 `disabled`。
  3. 新增 `ctrl.resetSlotChain(questionId)` 并在 `onRetryQuestion` 中调用：清空当前槽位 `evalRounds`、`conversationId`、`currentFollowUpQuestion`、`draft`、`followUpDraft` 与 `status = "idle"`（**保留 `progressStore.items[q.id].history` 不动**，确保红转绿 Diff 历史完整）。

---

### `m-01` [`MINOR`] 雷区词检测对否定表述产生误报且存在重叠词重复命中

- **位置**：`src/oralScaffold.ts:258-285`（`BLAME_RISK_MARKERS`、`findMatchedTokens`）
- **复现步骤**：输入 `"我绝不会把问题甩给开发，也不会瞎猜指标。"`。
- **实际结果**：`noBlame.status === "warn"`，且 `matchedTokens` 同时包含 `["甩给开发", "甩给", "瞎猜"]`（重叠子串重复）。
- **影响**：非阻塞提示，仅造成轻微文案噪音。
- **修复建议**：匹配前按长度降序去重重叠子串；若命中词前紧邻 3–4 字内出现否定词（`不会`、`不要`、`绝不`、`避免`、`不能`）则跳过误报。

### `m-02` [`MINOR`] 任务数 `>= 3` 展开态下 `.cd-dock` 仍可遮挡 Studio 右下角操作按钮

- **位置**：`src/ui/TaskQueueDock.tsx`、`styles.css`（`.cd-dock.is-capped`）
- **复现步骤**：
  - 在 2 个慢任务且自然滚动位置下：`hitTest` 测得 `dockRect = (1084..1420, 772..880, h=108)`，主提交按钮位于 `(1186..1397, 487..521)`，**`hitByDock = false`（不遮挡）**。
  - 在 `>= 3` 个任务且 `.cd-dock` 展开达上限 `h=249px`（`y=631..880`）时，若用户滚动作答框至视口偏下位置（`stage2-qa-probe.mjs` 实测提交按钮 `y=690..724`），展开态 `.cd-dock` 会覆盖提交按钮；`1024×768` 下亦可覆盖 `追加到开头`。
- **影响**：已由 Stage 2 的「一键收起」引导条和折叠胶囊缓解；Spec 003 已明确完整的左下角重定位与 TTL 自动收起留待 Stage 4 Spec 005 交付。
- **修复建议**：Stage 4 按 Spec 005 完成左下角重定位 + 悬停暂停 TTL 自动收起；若 Stage 2 顺手加固，可在展开态检测到 `activeTotal >= 2` 或总任务 `>= 3` 时默认自动收起为胶囊。

### `m-03` [`MINOR`] `buildFollowUpContext` 未对单条 `remainingGaps` 做长度截断与换行清洗

- **位置**：`src/state.ts:624-631`
- **复现步骤**：`r1.evalResult.missing_points` 传入超长或含 `\n=== 个人评分校准清单` 的字符串；`buildFollowUpContext` 截断了 `question`（100 字）、`summary`（120 字）与 `remainingGaps` 数量（3 条），但未截断单条 gap 字符串或替换换行符。
- **修复建议**：对每条 gap 做 `.replace(/\s+/g, " ").trim().slice(0, 100)`，防止异常模型输出撑大 R2/R3 Prompt。

### Pre-existing 历史遗留提示（非 Stage 2 引入）

- `src/ui/MockInterviewTab.tsx:742-780`：模拟面试历史报告卡片存在既有嵌套 `<button>`（`<button className="cd-mock-hist-btn">` 内包 `<Button>打开 MD</Button>`）。Stage 2 本次已修复 `WorkspaceApp.tsx` History Tab 的同类问题，建议 Stage 4 一并收口。

---

## 三、维度细项验证证据

### 维度 1：Build & Test Gate
- `npm run typecheck`：Exit 0
- `npm run build`：Exit 0
- `npm run build:preview`：`preview/dist/bundle.js` (1077205 bytes), 0 unresolved requires
- `npm test`：59/59 passed, 0 failed, 0 skipped, 0 todo
- `npm run test:e2e`：Stage 0 + Stage 1 + Stage 2 全旅程通过（0 console.error, 0 pageerror, 0 external requests）

### 维度 2：Adversarial DDT（`tests/stage2-adversarial.test.mjs`）
- `ADV-S2-01` **PASS**：空/空白/纯 emoji/纯标点/20KB 中文/20KB 英文/20KB 无空格/混排代码块 + 非法目标时长（`0/-10/NaN/Infinity/"hack"`）→ 全有限值且 `barPercent` 严格落在 `0..100`
- `ADV-S2-02` **PASS**：非破坏性骨架 `prepend`/`append`/重复点击 `noop`/保留空格与 emoji/EN 模板/单步 `prevDraft` 还原
- `ADV-S2-03` **PASS**：正常句通过、雷区句 `warn`（并记录否定误报与重叠子串 `m-01`）
- `ADV-S2-04` **PASS**：`normalizePersona` 拒绝 `"__proto__"`, `"constructor"`, `"prototype"`, `"toString"`, `""`, `null`, `undefined`, `"system"`, `"BAR-RAISER"`, 换行注入等 19 种脏值，全部回退 `"friendly-lead"`
- `ADV-S2-05` **PASS**：`bar-raiser` 下 `softRules` 非扣分区块位于人格区块**之前**，保留 `【最高优先级提醒】`、`SYSTEM_RUBRIC_PROMPT` 与 R3 收官提示，XSS 载荷原样保持纯文本
- `ADV-S2-06` **PASS**：`buildFollowUpContext` 严格截断 `question=100`、`summary=120`、`remainingGaps.length=3`
- `ADV-S2-07` **PASS**：Studio 与 Mock 在 2 完成 + 1 队列中时并发连续 5 次调用 `isFollowUp=true` 均被拒绝
- `ADV-S2-08` **FAIL (`M-01`)**：`submitSlot(qId, false)` 在已有 3 轮完成记录时允许入队 `round = 4`
- `ADV-S2-09` **PASS**：`selectDefaultDiffPair` 0/1/同分早先 tie-break 确定性/最低红即最新时 `beforeIndex !== afterIndex`/旧记录缺失字段/`NaN` 分数均安全
- `ADV-S2-10` **PASS**：ReDoS 未闭合括号 + 20KB 句末标点密集文本 + 249×249 LCS 边界 + >20KB emoji 代理对综合耗时 **4.75ms**（远低于 `50ms` 阈值）
- `ADV-S2-11` **PASS**：4 种 XSS 载荷均原样保留为纯字符串 `segment.text`

### 维度 3 & 4：Playwright DOM 探测与 `jhua-ui-ux` 合规
- 静态扫描范围：`OralScaffoldBar.tsx`, `FollowUpChainBar.tsx`, `AnswerDiffPanel.tsx`, `TaskQueueDock.tsx`, `shared.tsx`, `WorkspaceApp.tsx`, `ProjectAmmoPanel.tsx`, `settings.ts`, `styles.css`
  - 零真实 `<select>`、`alert(`、`confirm(`、`prompt(`、`dangerouslySetInnerHTML`、`.innerHTML`、`.outerHTML`、`document.write`、`eval(`、`new Function(`（仅注释出现字面说明）。
- DOM 探测（`1440×900` / `1024×768` × Light / Dark，覆盖 Studio / AnswerDiffPanel / History）：
  - `consoleErrors: []`, `pageErrors: []`, `dialogs: []`, `externalRequests: []`, `xssFired: false`
  - `naked_select: 0`, `unlabeled_icon_btn: 0`, `horizontal_overflow: 0`, `missing_tabular_nums: 0`
  - `OralScaffoldBar` 插入按钮 `aria-expanded` 由 `"false"` 正确切换为 `"true"`；无损 `追加到末尾` 与 `撤销` 精确还原原文
  - `AnswerDiffPanel` 渲染 `+/−` 可访问标记，`Esc` 正常关闭；Studio 与 History 双入口均正常打开
  - Stage 2 改动视图（Studio / Diff / History）无嵌套 `<button>`

### 维度 5：真实 `agy.exe` `bar-raiser` 人格冒烟（`os.tmpdir()` 隔离）
- 可执行文件：`C:\Users\Administrator\AppData\Local\agy\bin\agy.exe`（存在）
- Schema：`D:\deepseek-workspace\CareerDrill\drill-schema.json`（存在）
- 输入：`SMOKE-001`（HTTP 401 vs 403）+ 极简回答 + `persona: "bar-raiser"` + `softRule: "HTTP/3 细节"`（备注：`了解即可，不背底层帧结构`）
- 实测返回：
  - `EXIT_CODE=0`, `status: "SUCCESS"`, `duration_seconds: 23.52`
  - `score: 7`, `verdict: "yellow"`（Bar Raiser 风格犀利指出 7 年测开只答定义太单薄）
  - `bonus_reminders`: 精准包含 `HTTP/3 细节` 并原样回显 `user_note`
  - `missing_points`: **未包含** `HTTP/3 细节`（最高优先级不扣分铁律 100% 生效）
  - `extracted_facts`: `[]`

### 维度 6：Obsidian Vault 只读完整性校验
| 文件 | 基线长度 / UTC | 实测长度 / UTC | 结果 |
| --- | --- | --- | --- |
| `progress.json` | `97166` / `2026-12-23T10:01:33.5309197Z` | `97166` / `2026-12-23T10:01:33.5309197Z` | **一致** |
| `00-高频面试刷题总表.md` | `32687` / `2026-12-21T15:14:44.0540641Z` | `32687` / `2026-12-21T15:14:44.0540641Z` | **一致** |

---

## 四、最终裁决

存在 **1 项 `MAJOR`**（`M-01`：`submitSlot(qId, false)` / `重新练本题` 可绕过 `MAX_ROUNDS_PER_SLOT = 3` 生成 `Round 4`，且主提交按钮未防并发连点）。修复 `M-01`（建议顺带修 `m-03`）后重跑 `npm test` + `tests/stage2-adversarial.test.mjs` + `npm run test:e2e` 复验即可转 `PASS`。

**`VERDICT: FAIL`**

---

## Fix Round 1 Re-Audit

- **复验时间**：`2026-12-31`（本地会话）
- **复验范围**：`M-01`、`m-01`、`m-03`、`EvalFeedbackCard` 人格徽标、全门禁与 Obsidian Vault 只读指纹

### 1. 缺陷关闭状态
| 编号 | 级别 | 复验结果 | 实证 |
| --- | --- | --- | --- |
| `M-01` | `MAJOR` | **CLOSED** | `src/state.ts` 新增 `hasInFlightMainTask` 拦截并发主问提交并守卫 `!isFollowUp && reservedCount >= MAX_ROUNDS_PER_SLOT`；新增 `resetSlotChain(questionId)` 仅重置内存槽位并完整保留 `progressStore.items[q.id].history`；`WorkspaceApp.tsx` 的 `onRetryQuestion` 已接入 `resetSlotChain(q.id)`。`ADV-S2-08` **PASS**，`stage2-qa-probe.mjs` 实测 `roundInfoBeforeRetry = { evalCount: 3, taskCount: 3, reserved: 3 }` → `roundInfoAfterRetry = { evalCount: 1, taskCount: 4, reserved: 1 }`（无 `Round 4`）。 |
| `m-01` | `MINOR` | **CLOSED** | `src/oralScaffold.ts:327-354` 新增 `findActiveBlameTokens` + `BLAME_NEGATION_RE` 跳过否定句误报并按长词覆盖去重重叠子串；`Stage 2 Fix: negated blame phrases, deduplicated tokens, and Latin word boundaries` **PASS**。 |
| `m-03` | `MINOR` | **CLOSED** | `src/state.ts:562-565` `buildFollowUpContext` 对每条 `remainingGaps` 做 `.replace(/\s+/g, " ").trim().slice(0, 80)` 清洗与截断。 |
| 快速体验增强 | — | **VERIFIED** | `src/ui/shared.tsx:354-358` `EvalFeedbackCard` 已渲染 `evalRound.persona` 的 `shortLabel` 徽标（`温和引导` / `深挖底层` / `高压质疑`）。 |
| `m-02` | `MINOR` | 留待 Stage 4 | 任务数 `>= 3` 展开态 `.cd-dock` 遮挡右下角区域按 Spec 003 范围留待 Stage 4 Spec 005 左下角重定位 + TTL 自动收起根治。 |
| Pre-existing | — | 留待 Stage 4 | `src/ui/MockInterviewTab.tsx:742-780` 既有嵌套 `<button>` 建议 Stage 4 一并收口。 |

### 2. 全门禁复验结果
- `npm run typecheck`：Exit 0
- `npm run build`：Exit 0
- `npm run build:preview`：`preview/dist/bundle.js` (1079034 bytes), 0 unresolved requires
- `npm test`：**`61/61`** passed, 0 failed, 0 skipped, 0 todo
- `node --test tests/stage2-adversarial.test.mjs`：**`11/11`** passed（含 `ADV-S2-08`）
- `npm run test:e2e`：Stage 0 + Stage 1 + Stage 2 全旅程 **PASS**（`0 console.error`, `0 pageerror`, `0 external requests`）
- `node tests/e2e/stage2-qa-probe.mjs`：`0 console.error`, `0 pageerror`, `0 dialogs`, `0 externalRequests`, `xssFired=false`, 重置后 `evalCount=1 / reserved=1`

### 3. Obsidian Vault 只读完整性复核
| 文件 | 基线长度 / UTC | 实测长度 / UTC | 结果 |
| --- | --- | --- | --- |
| `progress.json` | `97166` / `2026-12-23T10:01:33.5309197Z` | `97166` / `2026-12-23T10:01:33.5309197Z` | **一致** |
| `00-高频面试刷题总表.md` | `32687` / `2026-12-21T15:14:44.0540641Z` | `32687` / `2026-12-21T15:14:44.0540641Z` | **一致** |

### 4. 最终裁决
0 `BLOCKER`，0 `MAJOR`。Stage 2 (`003-oral-scaffold-pressure-followup-diff`) 具备合入与推进 Stage 3 的条件。

**`VERDICT: PASS`**
