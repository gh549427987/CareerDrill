# Spec 007: 今日 15 分钟冲刺包与模拟面试短板复刷闭环

- **编号**：`007-daily-sprint-and-mock-remediation`
- **状态**：`Draft`（待协调者激活并更新 `specs/CURRENT.md`）
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **前置依赖**：`001`～`006`（复用 `sm2.ts`、`mockInterview.ts`、`projectAmmoParser.ts`、`WorkspaceApp.tsx`、`MockInterviewTab.tsx`、`state.ts`）
- **目标版本**：CareerDrill v4.0 · Stage 6（每日轻量开练与模考复盘闭环）

## 1. 背景与目标

### 1.1 真实候选人痛点（为什么做 Stage 6）
从面试者每天真实打开 CareerDrill 的视角看，现在还有两个断档会让人「打开了却不知道从哪开始、考完了不知道怎么马上补」：
1. **选择瘫痪（每天只有 15 分钟，不想翻 100 题挑卷子）**：工作日下班或面试前热身时，候选人只想一键开练一份 **4 题、15 分钟** 的确定性微冲刺：先啃 2 道逾期/最低分红题，再练 1 道带 S 级真实商单弹药的 Track B/D 核心题（严禁混入 `doNotCite` 项目），最后用 1 道外企 L2 英文题收尾，而且**当天刷新页面题单不能乱跳**。
2. **模考报告与精练台断链**：在「模拟面试」交卷看到高危短板（`score <= 5`）和遗漏点后，只能看文字干瞪眼，不能一键把那道弱项带进「刷题工作台」配着口语详答 + 真实项目弹药定向复刷，也不能一键复制复盘 Markdown 贴到复盘笔记或发送给自己。

### 1.2 本次明确做什么（In Scope）
1. **「今日 15 分钟冲刺包」（`src/dailySprint.ts` + Studio / Analytics 紧凑卡片）**：
   - 纯确定性按本地日期 `YYYY-MM-DD` 播种组卷，生成去重后的 **4 题微冲刺**（题库不足 4 题时优雅收缩）：
     - `2` 道逾期/最低分红题（不足时依次回退黄题 → 未刷题 → 绿题）；
     - `1` 道带非 `doNotCite` S 级项目弹药的 Track B/D 核心题（严格排除 `doNotCite === true` 弹药）；
     - `1` 道外企 L2 英文题（`Q-086`～`Q-100`，优先按弱项挑）。
   - 显示 `tabular-nums` 完成进度（`doneCount / totalCount`，如 `2 / 4`），基于今日（本地日期）作答记录或当前会话已完成评测计算。
   - 一键 **`一键开练今日冲刺`**，按 `red` → `green` 节奏装入 Studio 问卷并切到第一道今日未练题。
   - 在 **数据仪表盘（Analytics）** 顶部展示紧凑 `"已完成 X/4"` 冲刺提醒条，一键跳回刷题工作台。
2. **模拟面试短板复刷闭环（`src/ui/MockInterviewTab.tsx` + `src/ui/WorkspaceApp.tsx`）**：
   - 在已完成模拟面试报告的**每一条高危短板项**以及**报告摘要区**新增 **`带入精练台定向复刷`** 按钮：一键跳转到 `tab = "studio"` 并加载对应弱项题（连同既有 Spoken Guide 与 Project Ammo 面板立即可练）。
   - 新增 **`复制复盘 Markdown`** 按钮：调用 `formatMockReportMarkdown(report)`，走安全 `try/catch` 剪贴板写入（零 `alert()`/`confirm()`/`prompt()`），配合内联 Toast / 状态文案反馈。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止修改、创建或删除** `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS\` 下任何文件。
- **严禁编辑 `specs/CURRENT.md`**、已封版历史 Spec、或改动 `main` 分支。
- **严禁虚构任何项目指标**：只引用只读真源已存在事实（如 `Creed v45→v70`、`moss 37/38 eval`、`KrabAgent`、`勇拳冲锋`、`驼崽派对`、`RayNeo`、`智能体平台`、`CI/CD Jenkins`）；未核实项必须保持 `待核实` 标识。
- 不引入任何新第三方运行时依赖，不使用裸 `<select>`、`window.alert/confirm/prompt` 或 `dangerouslySetInnerHTML`。
- 不改动现有模拟面试计分规则（`determineMockVerdict`）、SM-2 更新算法或异步批改队列语义。

---

## 2. 功能与业务需求

### FR-001：纯确定性「今日 15 分钟冲刺包」编排器（`src/dailySprint.ts`）
1. **输入与输出契约**：
   - 核心纯函数：`composeDailySprintPack(input)`：
     - 输入：
       - `questions: DrillQuestion[]`
       - `progressMap: Record<string, QuestionProgress>`
       - `ammoCards: ProjectAmmoCard[]`
       - `guidesById?: Record<string, SpokenGuideEntry>`
       - `today?: string`（默认 `formatLocalDate(new Date())`，格式 `YYYY-MM-DD`）
       - `rankAmmoFn?: ...`（可注入，默认复用 `rankProjectAmmoForQuestion`）
     - 输出 `DailySprintPack`：
       - `date: string`（`YYYY-MM-DD`）
       - `targetCount: number`（固定上限 `4`，实际为 `Math.min(4, uniqueQuestions.length)`）
       - `items: DailySprintItem[]`（按 `red` → `green` 节奏排序、严格按 `question.id` 去重）
       - `fallbackNotes: string[]`（当红题不足、弹药题回退或题库 `< 4` 题时给出诚实中文说明）
   - `DailySprintItem` 字段：
     - `question: DrillQuestion`
     - `slotKind: "red-overdue" | "track-bd-ammo" | "foreign-l2" | "backfill"`
     - `slotLabel: string`（如 `红题攻坚`、`Track B/D 核心`、`外企 L2 英语`、`补位复刷`）
     - `mastery: Mastery`
     - `isFallback: boolean`
     - `fallbackReason?: string`
     - `linkedAmmo?: { id: string; title: string; tier: "S" | "A" | "B" }`（**严格排除 `doNotCite === true` 的卡片**）
2. **零随机漂移（Date-Seeded Determinism）**：
   - 严禁调用 `Math.random()` 或依赖 `Date.now()` 毫秒戳。
   - 使用基于 `YYYY-MM-DD` 字符串的确定性哈希函数（如 FNV-1a / 简单 32 位哈希）作为同优先级平局打散种子（仅在同一优先级桶、同分、同到期日时轮换，确保同一天任意刷新 100% 返回相同题序与相同 ID；跨天则自然轮换避免天天同一道题）。
3. **4 题配额与严格去重规则**：
   - 先对输入 `questions` 按 `question.id` 去重（保留首条）。空题库直接返回 `{ date, targetCount: 0, items: [], fallbackNotes: ["当前题库为空，无法生成今日冲刺包。"] }`。
   - **配额 A · `red-overdue`（最多 2 题）**：
     - 优先抽取 `mastery === "red"`（桶序：`逾期/今日到期红题` → `未到期红题`，桶内按 `lastScore` 升序 → `nextReviewDate` 升序 → 日期哈希）。
     - 不足 2 题时按顺序回退：`到期黄题` → `未到期黄题` → `未刷题（unseen）` → `到期绿题` → `未到期绿题`，并在 `isFallback = true` / `fallbackReason` 诚实标注。
   - **配额 B · `track-bd-ammo`（最多 1 题）**：
     - 候选池：排除已入选 ID，匹配 Track B 或 Track D（`q.track` 或 `q.section` 包含 `"track b"` / `"track d"`，不区分大小写）。
     - **S 级非 `doNotCite` 弹药判定**：筛选关联 `ammoCards` 中 `card.tier === "S" && card.doNotCite !== true` 且匹配该题的卡片（使用 `rankProjectAmmoForQuestion(q, guide, eligibleSCards, 1)`，严格先过滤掉 `card.doNotCite === true` 再排序！）。
     - 优先在「有非 `doNotCite` S 级弹药」的 Track B/D 题中按薄弱度 + 日期种子挑 1 题；若没有满足条件的，回退到任意未使用 Track B/D 核心题（无弹药时不挂 `doNotCite` 卡）；若仍无，回退到任意未使用弱项题，并标注 `fallbackReason`。
   - **配额 C · `foreign-l2`（最多 1 题）**：
     - 候选池：排除已入选 ID，题号满足 `Q-086`～`Q-100`（解析数值 `86 <= n <= 100`）；若该区间已被占满或不存在，再检查 `q.track === "外企英文"` / `q.section.includes("外企英文")`；仍无则标记回退。
   - **补位（仅当 `items.length < targetCount` 时）**：
     - 从尚未入选的题目中按薄弱度 + 日期种子补齐，直到 `items.length === targetCount`。
   - **节奏排序（`red` → `green`）**：
     - 保证最终 `items` 顺练时先啃难骨头再建立信心：`red-overdue`（及偏红/低分）在前 → `track-bd-ammo` 在中 → `foreign-l2` 在后（若发生绿题补位则置尾）。
4. **今日完成度计算（`computeDailySprintProgress`）**：
   - 判定单题今日已完成（满足任一即可）：
     - `progressMap[id]?.lastPracticedAt` 经 `new Date(ts)` 解析有效且 `formatLocalDate(dt) === today`；
     - `progressMap[id]?.history` 中存在任意 `attempt.timestamp` 解析有效且 `formatLocalDate(dt) === today`；
     - 调用方传入的 `sessionCompletedIds?.has(id)` 为 `true`。
   - 非法/空时间戳（`""`、`"bad-date"`、`undefined`）安全忽略为未完成，零抛错、零 `NaN`。
   - 返回 `{ doneCount, totalCount, completedIds: string[], percent: number, isAllDone: boolean }`。

### FR-002：Studio 紧凑冲刺卡片与 Analytics 提醒条
1. **刷题工作台（Studio）紧凑卡片（`src/ui/DailySprintCard.tsx`）**：
   - 置于 Studio 工具栏下方（或与工具栏紧邻的紧凑单卡片，桌面端高度克制不把题干挤出首屏）。
   - 展示要素：
     - 标题：`今日 15 分钟冲刺包` + 日期徽章（`YYYY-MM-DD`）+ 节奏提示（`约 15 min`）；
     - `tabular-nums` 完成计数：**`doneCount / totalCount`**（如 `2 / 4`，`isAllDone` 时显示 `今日冲刺已完成 4 / 4`）；
     - 紧凑进度条（`ProgressBar`）；
     - 4 个紧凑题号胶囊（如 `Q-003 · 红题`、`Q-018 · Track B 弹药`、`Q-087 · L2 英文`），已完成项带勾号与文字语义（`已完成`，不纯靠颜色），点击单个胶囊可直接加载该题开练；若关联弹药，仅显示非 `doNotCite` S 级卡片标题；
     - 主 CTA：**`一键开练今日冲刺`**（若已有进行中进度，文案可切换为 `继续今日冲刺`；题库为空时 `disabled` 并展示空态说明）。
   - 交互行为：点击 `一键开练今日冲刺` 调用 `ctrl.startDailySprintSession(pack)`：
     - 将 `pack.items.map(i => i.question)` 装入 `ctrl.sessionSlots`（严格维持 `red` → `green` 顺序）；
     - 设置 `ctrl.sessionLabel = "今日 15 分钟冲刺包（done/total）"`（或简短标签 `今日冲刺`）；
     - 自动定位到**第一道今日尚未完成**的槽位（全未完成或全已完成时定位到 `0`）；
     - 重置秒表并通知 UI 刷新。
2. **数据仪表盘（Analytics）紧凑提醒条**：
   - 在 Analytics Tab 顶部 KPI 网格上方或紧邻处渲染紧凑提醒卡片/横幅：
     - 文案：`今日 15 分钟冲刺 · 已完成 X/4`（数字启用 `cd-tabular` / `tabular-nums`）+ 简短状态（未完成时提示剩余题数，全部完成时提示「今日已达标」）；
     - 按钮：`去刷今日冲刺`（或已完成时 `回工作台复盘`）→ 点击切换 `setTab("studio")`（并支持未加载冲刺卷时直接启动或定位到冲刺卡片）。

### FR-003：模拟面试短板复刷闭环（`MockInterviewTab.tsx` + `WorkspaceApp.tsx`）
1. **单条高危短板「带入精练台定向复刷」**：
   - 在 `MockReportDetailPanel` 的 `高危短板（≤5 分）` 区块内，**每条** `report.weaknesses` 卡片新增按钮：**`带入精练台定向复刷`**（带明确 `aria-label`，如 `将 Q-006 带入精练台定向复刷`）。
   - 点击后：
     - 调用 `ctrl.jumpToQuestionId(w.questionId)`（若该题已在当前题库/缓存中则切入 Studio `sessionSlots` 并选中它，其 Spoken Guide 与 Project Ammo 自动渲染）；
     - 调用 `onJumpToStudio?.()`（在 `WorkspaceApp` 内执行 `setTab("studio")` 并滚动到顶部）；
     - 若极端情况下题库已被修改、该 `questionId` 找不到，给出内联提示文案或 `Notice`（不静默无响应、不抛错）。
2. **报告摘要区快捷复刷按钮**：
   - 在 `MockReportDetailPanel` 顶部操作栏（当 `report.weaknesses.length > 0` 时）新增 **`带入精练台定向复刷`**（或 `复刷全部短板 (N)`）：
     - 若有 1 条或以上短板，点击将全部短板题（按报告中已按分数升序排好的顺序）通过 `ctrl.loadQuestionsForRemediation(questionIds)` 装入 Studio（`sessionLabel = "模考短板复刷"`），并自动选中分数最低的第 1 题且跳转 `tab = "studio"`。
     - 若 `report.weaknesses.length === 0`（本场无 ≤5 分短板），不误导展示无效按钮（或改为置灰不可点，推荐直接隐藏/换为 `无高危短板` 徽章）。
3. **「复制复盘 Markdown」按钮与安全剪贴板反馈**：
   - 在 `MockReportDetailPanel` 顶部操作栏（紧邻 `打开 Markdown 报告`）新增 **`复制复盘 Markdown`** 按钮。
   - 调用 `formatMockReportMarkdown(report)` 生成完整 Markdown，通过安全 helper `copyTextSafely(text)` 执行：
     1. 优先 `if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(text)`（包在 `try/catch`）；
     2. 不可用或抛错时降级尝试临时 `<textarea>` + `document.execCommand("copy")`（同样包在 `try/catch` 并确保 finally 移除节点）；
     3. 仍失败时返回 `{ ok: false, reason }`，绝不抛出未捕获 Promise 拒绝。
   - **内联反馈（零 `alert()`/`confirm()`/`prompt()`）**：
     - 成功：按钮文案短暂变为 `已复制 Markdown` + 绿色内联提示条（`role="status"`、`aria-live="polite"`），约 `2.5s` 后自动复原（组件卸载时 `clearTimeout` 清理）；
     - 失败：显示清晰内联错误提示 `复制失败，请点击「打开 Markdown 报告」手动复制`（`role="alert"`）。
   - 同时保留既有 `打开 Markdown 报告`、`再考一场`、`返回列表` 按钮不变。

---

## 3. 验收与测试契约（For TP / QA）

### 3.1 Golden Journeys（核心黄金路径 `GJ-01`～`GJ-05`）
- **`GJ-01` 今日冲刺包确定性编排与去重**：
  - 打开刷题工作台，断言渲染「今日 15 分钟冲刺包」卡片，共 `4` 道唯一题（`2` 红/弱题 + `1` Track B/D 带非 `doNotCite` S 级弹药题 + `1` 外企 L2 `Q-086`～`Q-100`）；
  - 刷新页面/重新调用 `composeDailySprintPack`（同日 `YYYY-MM-DD`），断言返回的 `question.id` 列表与顺序 100% 一致；
  - 断言卡片上完成度显示 `tabular-nums`（如 `0 / 4`）。
- **`GJ-02` 一键开练与进度实时推进**：
  - 点击 **`一键开练今日冲刺`**，断言 Studio 问卷装入与冲刺包完全相同的 4 道题（按 `red` → `green` 节奏排序），选中第 1 道未完成题；
  - 提交完成其中 1 题并出分后，断言冲刺包计数即时更新为 **`1 / 4`**（或原基础上 `+1`）；
  - 切到 `数据仪表盘`（Analytics），断言看到 `"已完成 1/4"`（或当前实时进度）提醒条，点击按钮跳回 `studio`。
- **`GJ-03` 模考单条弱项「带入精练台定向复刷」**：
  - 在 `模拟面试` 完成一场含低分短板（`score <= 5`）的模拟面试（或展开历次含短板报告）；
  - 在某条短板项上点击 **`带入精练台定向复刷`**，断言自动切换到 `tab = "studio"`、当前题正是该短板题、且对应的口语详答折叠组件与项目弹药面板正常挂载可用。
- **`GJ-04` 模考摘要区批量复刷短板**：
  - 在含 ≥2 条短板的模拟报告摘要区点击批量复刷按钮，断言跳到 `studio` 且 `sessionSlots` 按分数升序装入全部短板题，第 1 题为最低分题。
- **`GJ-05` 「复制复盘 Markdown」成功与失败反馈**：
  - 成功路径：Mock `navigator.clipboard.writeText` resolve，点击 `复制复盘 Markdown`，断言剪贴板收到包含 YAML frontmatter 与各题得分表的 Markdown，出现 `已复制 Markdown` 内联状态提示（`role="status"`），零 `alert/confirm`；
  - 失败路径：Mock `navigator.clipboard.writeText` reject 且 `execCommand` 不可用/返回 `false`，点击后零未捕获异常、出现清晰内联错误提示引导使用 `打开 Markdown 报告`。

### 3.2 Mock 契约
1. **日期确定性**：单测与 E2E 可传入固定 `today`（如 `"2026-12-31"`）调用 `composeDailySprintPack` / `computeDailySprintProgress`，避免跨午夜运行抖动。
2. **剪贴板双态 Mock**：E2E 中通过 `page.addInitScript` 或 `page.evaluate` stub `navigator.clipboard.writeText` 分别测试 resolve 与 reject 两种状态。
3. **只读隔离**：所有测试仅使用内存夹具 / `preview/` 沙盒，严禁向 `职业OS/` 或磁盘真实报告目录写入。

### 3.3 DDT（边界与畸形输入矩阵）
| 用例 | 输入 / 条件 | 预期结果 |
| --- | --- | --- |
| `DDT-01` | 空题库 `questions = []` | `targetCount === 0`, `items === []`, `percent === 0`, UI 按钮禁用并显示空态文案 |
| `DDT-02` | 小题库 `1` / `2` / `3` 题 | 优雅收缩为 `1` / `2` / `3` 题，`targetCount === questions.length`，严格无重复 |
| `DDT-03` | `0` 道红题（仅黄题/未刷/绿题） | 前 2 个槽位依次回退 `yellow` → `unseen` → `green`，`isFallback === true` 且含诚实说明 |
| `DDT-04` | 全绿题库（10 道 `green`，无红无黄无未刷） | 仍确定性选出 4 道不重复题，零死循环、零报错，`isFallback === true` |
| `DDT-05` | 候选池高度重叠（同一题既是红题、又是 Track D、又是 `Q-087`） | 输出 `items` 按 `question.id` 严格去重，无重复题号 |
| `DDT-06` | Track B/D 题唯一匹配的 S 级弹药卡片标记 `doNotCite: true` | **绝不**把该 `doNotCite` 卡片作为 `linkedAmmo` 或 S 级弹药入选依据；若无其他非 `doNotCite` S 级卡，诚实回退 |
| `DDT-07` | 同日两次调用 vs 次日调用（含多道同分同桶红题） | 同日 `2026-12-31` 两次输出 ID 与顺序完全一致；次日 `2027-01-01` 仍合法去重且同桶平局可按日期确定性轮换 |
| `DDT-08` | 畸形 `lastPracticedAt`（`""`、`"not-a-date"`、前一天 `23:59:59` 本地时区 vs 当天 `00:00:01`） | 畸形值不抛错计为未完成；本地日期严格按 `formatLocalDate` 判断，不误用 UTC 跨日 |
| `DDT-09` | `copyTextSafely` 遭遇 `clipboard.writeText` reject 与无 `navigator.clipboard` | 优雅尝试 fallback 或返回 `{ ok: false }`，零未捕获 rejection，UI 显示内联错误提示 |
| `DDT-10` | `MockInterviewReport.weaknesses` 为空（全题 ≥ 6 分） | 不崩溃，摘要区无失效短板按钮，显示无高危短板正向状态；复制 Markdown 仍正常可用 |
| `DDT-11` | 短板项 `questionId` 不在当前题库/缓存中 | 点击复刷给出明确提示，不抛错、不破坏当前 Studio 会话 |

### 3.4 视觉与可访问性验收点
1. **`tabular-nums`**：冲刺包 `doneCount / totalCount`、Analytics `"已完成 X/4"` 提醒数字、单题胶囊序号均应用 `cd-tabular` / `font-variant-numeric: tabular-nums`。
2. **零 `<select>` 与零原生弹窗**：新增组件 `DailySprintCard`、`MockReportDetailPanel` 与 Analytics 提醒条内零裸 `<select>`、零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML`。
3. **语义化与读屏**：
   - 每个 `带入精练台定向复刷` 按钮带明确包含题号的 `aria-label`；
   - 复制成功提示使用 `role="status"` + `aria-live="polite"`，失败提示使用 `role="alert"`；
   - 冲刺包已完成题胶囊除颜色/勾号外必须包含文字或 `aria-label` 标注 `已完成`。
4. **主题与布局适配**：在 `porcelain` / `sage` / `azure` × Light/Dark 6 组组合下均清晰可读；在 `1024×768` 与 `1440×900` 视口下零水平溢出（`scrollWidth <= clientWidth + 1`）。
