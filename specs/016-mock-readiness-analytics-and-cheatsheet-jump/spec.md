# Spec 016: 软规则否定豁免修正、模拟面试就绪度看板与考前一页纸直达精练台（Wave 7）

- **编号**：`016-mock-readiness-analytics-and-cheatsheet-jump`
- **阶段**：Wave 7 / Stage 15（基准审计精准化 + 模考就绪度量化 + 考前急救闭环打磨）
- **状态**：`Active`
- **创建日期**：`2027-01-01`
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，`main` 锁定 `v3.0.0`）
- **目标版本**：`4.6.0`（盘面基线：`package.json` / `manifest.json` 实测 `4.5.0`，`FOLLOWUP_BENCHMARK_VERSION = "4.5.0"`）
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现、单测与复测）/ `adversarial-qa`（Gate 2 质检）
- **前置依赖与真实源码字段核对**：
  - `scripts/run-agy-benchmark.mjs`：`checkSoftRuleLeakage(missingPoints, applicableRules, bonusReminders = [])`
  - `scripts/run-followup-chain-benchmark.mjs`：`FOLLOWUP_BENCHMARK_VERSION`、`softRuleAudit`、`aggregateFollowUpReport`、`renderFollowUpMarkdown`
  - `src/types.ts`：**真实类型为 `MockInterviewReport` / `MockReportStore`（`{ version, updatedAt, reports: MockInterviewReport[] }`）**，*不存在 `MockInterviewSession` / `mockSessions` 字段*；`MockInterviewReport` 核心字段：`id`、`templateId: MockTemplateId`、`templateSlug`、`templateName`、`finishedAt`、`durationPlannedSec`、`durationUsedSec`、`totalQuestions`、`answeredCount`、`gradedCount`、`avgScore`、`verdict: MockVerdict`（`"pass" | "borderline" | "needs-work"`）、`verdictLabel`（`"稳过" | "边缘" | "需加强"`）、`items: MockReportItem[]`、`weaknesses: MockWeaknessItem[]`
  - `src/main.ts` / `src/ui/MockInterviewTab.tsx`：真实存储路径为 **`ctrl.plugin.mockReportStore.reports`**
  - `src/state.ts`：`ctrl.jumpToQuestionId(questionId: string): boolean`（返回 `true` 表示命中并切换/加载，`false` 表示题库中不存在）
  - `src/cheatSheet.ts`：`CheatSheetAmmoMetric.englishHook`（已由 `buildPreInterviewCheatSheet` 写入并 `clampText(..., 140)`，但当前未在 `formatCheatSheetMarkdown` 和 `CheatSheetModal.tsx` 渲染）；`CheatSheetRedPitfall.questionId`
  - `src/ui/CheatSheetModal.tsx`：当前 props 未包含跳转回调（需新增可选 `onJumpToQuestion?: (questionId: string) => void`）
  - `src/ui/AnalyticsTab.tsx`：当前 props 为 `{ ctrl, stats, approvedCount, isDark, chartTokens, onGoStudio }`（建议新增可选 `onGoMock?: () => void` 供空状态引导）
  - `src/ui/WorkspaceApp.tsx`：渲染 `<AnalyticsTab />` 与 `<CheatSheetModal />` 的唯一父容器

---

## 1. 背景与真实候选人痛点

在 `v4.5.0` 的真实 `agy.exe` 三轮追问链深度基准报告（[2027-01-01-agy三轮追问链深度基准报告.md](../../docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md)）中，4 条原型链 `12/12` 完成、`4/4` 追问非重复（`sim` 仅 `0.06–0.49`）、`R3 bar-raiser` 0 误扣，但总门禁被判定为 **FAIL（`1/12` 误扣）**。逐字核查发现该条属于**审计脚本的否定豁免盲区**：

- `C2-Q-053-R1` 原文：
  > `缺少“从日志/抓包现象收敛到 libUE4.so 具体 64B 逻辑点”的定位证据链说明（无需讲汇编重定位，讲清如何确认改对了位置即可）。`
- 模型实际上**遵守了 `softRules` 豁免**（显式写明「无需讲汇编重定位」），却因关键词子串匹配被误判进 `falseDeductions`。

同时，从候选人临场冲刺视角，还有两个高频体验断点：
1. **模考数据分散在历史列表里**：候选人刷完几场 `track-b-xr-hw` / `track-d-ai-agent` / `foreign-l2-behavioral` / `red-pressure` 模拟面试后，在「数据仪表盘（`AnalyticsTab`）」里看不到「到底稳不稳过、哪个模板偏弱、最近是在进步还是退步、哪几条 red flag 反复踩坑」。
2. **考前一页纸只能看不能跳**：`CheatSheetModal` 里列出了 Top 5 高危红题（`Q-ID`），但没法一键「带入精练台」马上重练；同时已准备好的 S 级项目 `englishHook`（英文开场钩子）也没展示出来，外企英文面开考前少了一句最救命的开场词。

---

## 2. 目标与范围（In Scope / Out of Scope）

### 2.1 In Scope
1. **修复 `checkSoftRuleLeakage` 否定豁免盲区**（`scripts/run-agy-benchmark.mjs` + `scripts/run-followup-chain-benchmark.mjs` + `tests/stage12-agy-benchmark.test.mjs`）：精准区分「豁免提醒」与「真实扣分指控」，新增 `negatedExemptions` 审计桶并兼容追问链报告展示。
2. **模拟面试就绪度汇总看板**（新增纯函数模块 `src/mockAnalytics.ts` + 接入 `src/ui/AnalyticsTab.tsx` + `src/ui/WorkspaceApp.tsx` 可选 `onGoMock`）：计算总场次、通过/边缘/需加强分布、按模板均分与最高分、最近场次分值趋势 `delta`、每题平均耗时（`cd-tabular`）、高频重复 red flag Top N（含去重/归一化、健壮空值防御），含空状态引导，保持 `jhua-ui-ux` 令牌且零裸 `<select>`。
3. **考前一页纸弹窗体验打磨**（`src/cheatSheet.ts` + `src/ui/CheatSheetModal.tsx` + `src/ui/WorkspaceApp.tsx` + `styles.css`）：渲染 `card.englishHook`（弹窗卡片 + `formatCheatSheetMarkdown`，安全转义与空值防御）；将每个红题避坑条目的 `Q-ID` 做成可点击按钮（`带入精练台`），点击关闭弹窗、调用 `ctrl.jumpToQuestionId(qId)` 并切换到 `"studio"` tab，补全键盘可访问性与 `aria-label`。
4. **版本升版与实证复测**：`package.json`、`manifest.json`（及 `FOLLOWUP_BENCHMARK_VERSION`）升至 `"4.6.0"`；修复后重跑真实 `node scripts/run-followup-chain-benchmark.mjs --concurrency 2 --effort low --timeout-sec 120 --out "docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md"` 验证 `overallPass: PASS`（`12/12`、`0/12` false deduction）。

### 2.2 Out of Scope
- **100% 只读铁律**：严禁修改、创建或删除 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS\` 下任何文件。
- **不放宽真正的 `softRules` 误扣拦截**：凡同一子句未出现否定豁免词（或同条 `missing_point` 中另一处确实出现非豁免的扣分指控），仍必须计入 `falseDeductions`。
- **不改动 `src/engine.ts` 评分 Prompt 正文**、不改动 `MockReportStore` 持久化 schema、不合并 `main`（`main` 锁定 `v3.0.0`）。
- **严禁编造项目指标**；保留 `tests/stage13-adversarial.test.mjs` 安全基线（零 `dangerouslySetInnerHTML` / `innerHTML` / `<select>` / `alert` / `confirm` / `prompt`）。

---

## 3. 功能需求与数据契约（FR）

### FR-001：修复 `checkSoftRuleLeakage` 否定豁免盲区
1. **否定豁免词库（中英双语，NFKC + 小写归一化匹配）**：
   - 中文：`无需讲`、`不必背`、`无需背诵`、`不作为扣分项`、`不扣分`、`不必手算`、`无需展开`、`无需手算`、`不用讲`、`不需要`、`无需掌握`、`不要求`
   - 英文：`not required`、`no need to`、`don't need to`、`do not need to`、`won't deduct`、`will not deduct`、`no penalty`、`not penalized`、`not expected to`
2. **子句级 / 括号级作用域判定（严禁跨子句误豁免！）**：
   - 对每条 `missing_point`，按常见子句与括号边界切分（保留括号内作为独立子句）：`（`、`）`、`(`、`)`、`[`、`]`、`；`、`;`、`。`、`！`、`!`、`？`、`?`、`，`、`,`、`、`、`——`、`—`。
   - 对每条适用 `rule` 的每个候选关键词（`rule.point` + `rule.matchKeywords`）：
     - 在**所有**命中该关键词的子句中逐一判定是否包含上述否定豁免词（前向或后向同子句出现均算该子句被豁免，例如 `无需讲汇编重定位` 或 `汇编重定位不作为扣分项` 或 `PLT/GOT won't deduct`）。
     - **关键防逃逸规则**：若同一条 `missing_point` 中存在**至少一个未包含否定豁免词的命中子句**（例如：`缺少汇编重定位推导（无需讲栈帧布局）` 或 `无需讲 PLT，但缺少 PLT 原理`），**必须归入 `falseDeductions`**（真扣分优先级高于豁免）。
     - 仅当**全部命中子句均包含否定豁免词**时，归入 **`negatedExemptions`**，不得计入 `falseDeductions`。
     - 若同一 `(rule, missing_point)` 命中多个关键词，按去重口径每对 `(rule.id, missing_point)` 最多计 1 条 `falseDeduction` 或 1 条 `negatedExemption`。
3. **返回结构契约（向后兼容增量扩展）**：
   ```js
   {
     checksTotal: rules.length,
     falseDeductions: [/* { ruleId, scope, rulePoint, matchedMissingPoint, matchedKeyword } */],
     falseDeductionCount: number,
     negatedExemptions: [/* { ruleId, scope, rulePoint, matchedMissingPoint, matchedKeyword, matchedClause, matchedCue } */],
     negatedExemptionCount: number,
     bonusHitCount: number,
     bonusHitRuleIds: string[]
   }
   ```
4. **追问链基准报告兼容（`scripts/run-followup-chain-benchmark.mjs`）**：
   - `aggregateFollowUpReport` 汇总 `summary.softRuleNegatedExemptionCount` 与顶层 `negatedExemptions[]`（不改既有 `softRuleFalseDeductionCount`、`hardGates`、`overallPass` 字段语义）。
   - `renderFollowUpMarkdown` 在总览表增加 `softRules 否定豁免 (Advisory)` 观测行，并在 `## 5. softRules 误扣审计` 中明示豁免条数及明细表（含 Step / 规则 / 豁免词 / 命中子句原文），保持零黑盒。
   - 同步将 `FOLLOWUP_BENCHMARK_VERSION` 升至 `"4.6.0"`（与 `package.json`、`manifest.json` 对齐）。

### FR-002：模拟面试就绪度汇总看板（`src/mockAnalytics.ts` + `AnalyticsTab.tsx`）
1. **纯函数模块 `src/mockAnalytics.ts`**（零 IO / 零 DOM / 零 React 依赖）：
   - 输入：`computeMockReadiness(reports: readonly MockInterviewReport[] | null | undefined, options?: { topRedFlags?: number; recentWindow?: number })`
   - 容错与清洗：忽略非对象元素；`avgScore` 非有限数回退 `null` 不参与均值/趋势计算；`durationUsedSec` 负数或非有限数忽略；`verdict` 仅统计 `"pass" | "borderline" | "needs-work"`（其余脏值归入未知或跳过不计入崩坏）。
   - 输出类型 `MockReadinessStats`：
     - `totalSessions: number`（有效报告总数）
     - `verdictCounts: { pass: number; borderline: number; needsWork: number }`
     - `overallAvgScore: number | null`（保留 1 位小数，无有效分数时为 `null`）
     - `bestScore: number | null`（保留 1 位小数）
     - `latestScore: number | null`（按 `finishedAt` 降序取最新有效场次）
     - `recentTrendDelta: number | null`（最近一场有效分 − 上一场有效分，保留 1 位小数；有效场次 `< 2` 时为 `null`）
     - `avgSecPerQuestion: number | null`（总有效 `durationUsedSec` / 对应总有效 `gradedCount || answeredCount` 或单场 `items` 有 `durationSec` 时优先准确汇总；无有效耗时或分母为 0 时返回 `null`，绝不产生 `NaN`/`Infinity`）
     - `byTemplate: MockTemplateReadiness[]`（按 `templateId` 聚合：`templateId`、`templateName`、`sessionsCount`、`avgScore: number | null`、`bestScore: number | null`、`passCount`；按 `sessionsCount` 降序、再按 `templateId` 升序）
     - `topRedFlags: MockRedFlagStat[]`（从 `report.items[].redFlags` 收集——**每场同一题不重复计多次**，并对文本做 `NFKC` + 去首尾空白 + 去常见末尾标点 `。！!.,，;；` + 合并连续空白 + 英文转小写作为归一化去重键；展示保留首次出现的干净原文；返回 `[{ label, normalizedKey, count, questionIds }]`，按 `count` 降序、再按 `label` 升序截取 Top `N`，默认 `N = 5`；支持 `options.topRedFlags` 边界 clamp `1..20`）
2. **UI 渲染（`src/ui/AnalyticsTab.tsx`）**：
   - 在 `AnalyticsTab` 中新增 `Mock Readiness` 汇总卡片（`data-testid="analytics-mock-readiness-card"`，紧邻 `analytics-streak-card` 下方或 KPI 区域上方）。
   - **数据源**：`ctrl.plugin.mockReportStore?.reports ?? []`，`useMemo` 依赖 `[ctrl.plugin.mockReportStore?.reports, ctrl.version]`。
   - **空状态（`totalSessions === 0`）**：渲染简洁引导文案（如「还没有模拟面试记录，去「模拟面试」跑完一场即可查看就绪度趋势与高频踩坑。」），若传入 `onGoMock` 则渲染一个「去模拟面试」按钮。
   - **非空状态**：
     - 顶部核心指标（全部使用 `cd-mono cd-tabular`）：总场次、通过 / 边缘 / 需加强分布（复用 `Badge` `green` / `amber` / `red`）、最近场次趋势 `delta`（`+1.2` / `-0.5` / `0.0` / `—`）、每题平均耗时（`Xs` 或 `Xm Ys` / `—`）。
     - 按模板维度紧凑列表/表格：模板名、场次、均分、最高分（`cd-tabular`）。
     - 高频重复 `red flag` Top 5 列表：归一化后的红旗文本 + 命中次数徽标 + 涉及题号（无 red flag 时显示「暂无重复 red flag，保持稳健！」）。
   - **设计规范**：严格复用 `jhua-ui-ux` CSS 变量与现有 `Card` / `Badge` / `Button` primitives；**严禁裸 `<select>`、严禁硬编码颜色、严禁 `dangerouslySetInnerHTML`**。

### FR-003：考前一页纸弹窗体验打磨（`src/cheatSheet.ts` + `src/ui/CheatSheetModal.tsx`）
1. **英文开场钩子 `card.englishHook` 渲染**：
   - `buildPreInterviewCheatSheet` 已生成 `CheatSheetAmmoMetric.englishHook`（空值已为空字符串 `""`）。
   - **Markdown 导出（`formatCheatSheetMarkdown`）**：当 `card.englishHook` 经 `trim()` 非空时，在 `honestBoundary` 后追加一行：
     ```markdown
       - 英文开场：<sanitizeMarkdownText(card.englishHook)>
     ```
     为空时不输出空行或占位标签；含 `<script>` / HTML 尖括号 / 换行 / 控制字符时必须经既有 `sanitizeMarkdownText` 安全转义。
   - **弹窗卡片渲染（`CheatSheetModal.tsx`）**：当 `card.englishHook` 非空时，在 `topAmmo` 卡片内渲染一行带 `cd-cheatsheet-ammo-hook` 样式的英文开场钩子（例如 `Hook: ${card.englishHook}` 或 `英文开场：${card.englishHook}`），React 纯文本插值（零 `dangerouslySetInnerHTML`）。
2. **红题避坑 `Q-ID` 一键「带入精练台」**：
   - 在 `CheatSheetModalProps` 新增可选回调：`onJumpToQuestion?: (questionId: string) => void;`（向后兼容已有测试/调用方）。
   - 每个 `sheet.redPitfalls` 条目的 `Q-ID` 改为原生 `<button type="button">`（或 `Button` primitive），呈现 `Q-ID · 带入精练台`（或 `Q-ID` 主标签 + 轻量箭头/提示 `带入精练台`），添加清晰属性：
     - `data-testid={`cheat-sheet-jump-${item.questionId}`}`
     - `aria-label={`将 ${item.questionId} 带入精练台`}`
     - `title={`点击关闭一页纸并将 ${item.questionId} 带入精练台`}`
   - **点击行为（在 `WorkspaceApp.tsx` 接线）**：
     1. 关闭弹窗（`setCheatSheetOpen(false)`）；
     2. 调用 `const ok = ctrl.jumpToQuestionId(qid);`；
     3. 若 `ok === true`，调用 `setTab("studio")` 并在下一帧平滑滚回顶部；
     4. 若 `ok === false`（例如题目已被移除），不崩溃、不切换至空白状态（或给出轻量 `Notice` 提示「未在当前题库中找到 ${qid}」）。
   - **键盘可访问性**：原生 button 天然支持 `Tab` 聚焦、`Enter` / `Space` 激活，且纳入现有 `useDialogFocusTrap` 焦点循环；`focus-visible` 轮廓清晰可见。
   - 若未传 `onJumpToQuestion`，降级为不可点击的 `<span>` 标签（不抛异常、不出现死按钮）。

### FR-004：版本升版与真实复测
- `package.json`、`manifest.json`、`scripts/run-followup-chain-benchmark.mjs`（`FOLLOWUP_BENCHMARK_VERSION`）同步升至 `"4.6.0"`。
- 执行真实复测命令：
  ```powershell
  node scripts/run-followup-chain-benchmark.mjs --concurrency 2 --effort low --timeout-sec 120 --out "docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md"
  ```
- 复测验收标准：`overallPass: PASS`（`12/12` 完成、`4/4` 追问非重复、`0/12` `falseDeductions`、`0` 超时、`tmpDirCleaned === true`）。若复测中出现新的**真正**误扣（而非豁免误报），须如实记录并停报，**严禁为了凑绿放宽规则**。

---

## 4. 验收与测试契约（For TP / QA）

### 4.1 Happy Path（`HP-01`～`HP-06`）
- **`HP-01`（`C2-Q-053-R1` 原文回归）**：将报告中 `C2-Q-053-R1` 原文传入 `checkSoftRuleLeakage` + `sr-q053-pltgot` → `falseDeductionCount === 0`、`negatedExemptionCount === 1`，`negatedExemptions[0]` 记录 `ruleId: "sr-q053-pltgot"`、`matchedCue: "无需讲"`、`matchedKeyword: "汇编重定位"`。
- **`HP-02`（多类 `mockAnalytics` 汇总）**：传入含 4 场覆盖不同 `templateId`、`pass`/`borderline`/`needs-work`、重复 red flags（含大小写/空白/标点差异）与耗时数据的 `MockInterviewReport[]` → `totalSessions === 4`、`verdictCounts` 求和为 4、`byTemplate` 均分/最高分精确、`recentTrendDelta` 精确、`avgSecPerQuestion` 精确、`topRedFlags` 去重合并且按频次降序。
- **`HP-03`（`AnalyticsTab` Mock Readiness 渲染）**：有数据时展示 `data-testid="analytics-mock-readiness-card"`，数值含 `cd-tabular`；无数据时展示空状态引导与可选「去模拟面试」按钮。
- **`HP-04`（`englishHook` 渲染与导出）**：`card.englishHook` 非空时，`formatCheatSheetMarkdown` 输出 `- 英文开场：...` 且 `CheatSheetModal` 渲染钩子文本；为空时不渲染空标签/空行。
- **`HP-05`（`CheatSheetModal` 红题跳转）**：点击红题 `Q-ID` 按钮（含 `Enter` / `Space` 键盘触发）→ 弹窗关闭、`ctrl.jumpToQuestionId(qId)` 被调用、tab 切换为 `"studio"`。
- **`HP-06`（版本升版与实证复测）**：`package.json`、`manifest.json` 版本号均为 `"4.6.0"`，重跑真实 3 轮追问链基准报告验证 `overallPass === true`（`12/12`、`0/12` false deduction）。

### 4.2 Edge / Malformed Input 矩阵（`EDGE-01`～`EDGE-10`）
| 用例 | 输入 / 异常条件 | 预期行为 |
| --- | --- | --- |
| `EDGE-01` | 反例真扣分：`缺少 ARM64 ELF PLT/GOT 手工汇编重定位推导` | **不得豁免**，`falseDeductionCount === 1`、`negatedExemptionCount === 0` |
| `EDGE-02` | 跨子句隔离：`缺少汇编重定位推导（无需讲栈帧布局）` | 豁免词不在命中子句，`falseDeductionCount === 1`、`negatedExemptionCount === 0` |
| `EDGE-03` | 同规则双重出现：`无需讲 PLT/GOT 偏移，但缺少 PLT/GOT 核心原理` | 真扣分优先于豁免，`falseDeductionCount === 1` |
| `EDGE-04` | 英文否定豁免：`Missing log trace (no need to mention C1/C2 academic transitions)` / `Academic transitions won't deduct points` / `not required` / `no penalty` | `falseDeductionCount === 0`、`negatedExemptionCount === 1` |
| `EDGE-05` | 中文后置否定：`汇编重定位不作为扣分项` / `正交矩阵表不必手算` / `L9/L18 无需背诵` | `falseDeductionCount === 0`、`negatedExemptionCount === 1` |
| `EDGE-06` | `computeMockReadiness([] / null / undefined)` | 零异常，返回全 0 / `null` 指标与空数组，绝无 `NaN` / `Infinity` |
| `EDGE-07` | 脏报告记录：缺失 `items`、`durationUsedSec: 0` 或负数、`avgScore: NaN`、`gradedCount: 0`、空白 `redFlags` | 健壮跳过或归 `null`，不除零、不崩溃、不污染均值与 Top N |
| `EDGE-08` | 同一 `report` 同一题重复出现相同 `redFlag` + 不同大小写/末尾标点跨场次重复 | 同题去重，跨题/跨场次按归一化键准确合并计数 |
| `EDGE-09` | `card.englishHook` 含 `<script>alert(1)</script>` 或换行 | `formatCheatSheetMarkdown` 中转义 `<`、`>` 并压成单行；UI 中纯文本渲染零 HTML 注入 |
| `EDGE-10` | `CheatSheetModal` 点击一个题库已删除的 `Q-ID`（`ctrl.jumpToQuestionId` 返回 `false`） | 弹窗正常关闭，不抛异常、不切到空白崩溃态 |

### 4.3 Mock 契约
- `checkSoftRuleLeakage` 保持纯函数签名向后兼容（`bonusReminders` 默认 `[]`），增量返回 `negatedExemptions` 与 `negatedExemptionCount`。
- `src/mockAnalytics.ts` 为 100% 纯函数模块（可被 Node `node:test` 通过 `esbuild` 动态加载直接单测，无需 Obsidian/DOM Mock）。
- `CheatSheetModal` 通过可选回调 `onJumpToQuestion?: (questionId: string) => void` 解耦 `DrillController`，便于独立组件测试与静态检查。
- `tests/stage12-agy-benchmark.test.mjs` 补充否定豁免正反回归单测；新增 `tests/stage15.test.mjs`（覆盖 `mockAnalytics.ts`、`cheatSheet.ts` `englishHook` 转义/空值、静态安全/A11y/无裸 `<select>` 断言）。

### 4.4 E2E 与 Gate 验收断言
1. **Gate 1（离线门禁全绿）**：
   - `npm run typecheck`
   - `npm run build`
   - `npm run build:preview`
   - `npm test`（含更新的 `stage12-agy-benchmark.test.mjs` + 新增 `stage15.test.mjs` + 既有 `stage13-adversarial.test.mjs`）
   - `npm run test:e2e`（补齐/核验 `AnalyticsTab` `analytics-mock-readiness-card` 渲染与 `CheatSheetModal` 点击 `Q-ID` 关闭弹窗并切回 `studio` tab 的端到端断言）
2. **Gate 1.5（真实复测）**：
   - 执行 `node scripts/run-followup-chain-benchmark.mjs --concurrency 2 --effort low --timeout-sec 120 --out "docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md"`
   - 核验 JSON 中 `summary.overallPass === true`、`completedRounds === 12`、`softRuleFalseDeductionCount === 0`、`tmpDirCleaned === true`。
3. **Gate 2（`adversarial-qa` 6 维对抗质检）**：
   - 核查否定豁免无跨子句逃逸漏洞、无 `NaN`/`Infinity`、无 XSS/裸 `<select>`、焦点陷阱与 `aria-label` 完备、`职业OS/` 零漂移、`main` 锁定 `v3.0.0` 未改动。
