# Spec 006: 候选人深度校准、`SidebarApp` v4.0 双视图对齐与性能基准收口

- **编号**：`006-candidate-deep-calibration-and-polish`
- **状态**：`Draft`（待 Stage 4 验收完成后由协调者更新 `specs/CURRENT.md` 激活）
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **前置依赖**：`001-preview-sandbox-and-harness`（Stage 0）～ `005-jhua-ui-ux-signature-upgrade`（Stage 4）
- **目标版本**：CareerDrill v4.0 · Stage 5（最终打磨与发版前压测）
- **参考走查**：[ux-review-stage-2.md](../../docs/exploration/ux-review-stage-2.md)、[ux-review-stage-3.md](../../docs/exploration/ux-review-stage-3.md)

## 1. 背景与目标

### 1.1 真实候选人痛点（为什么做 Stage 5）
经过 Stage 0–4，大屏工作台已具备百题详答、口语骨架、三轮追问、红转绿 Diff、外企 L2 特训与 `jhua-ui-ux` 三主题悬浮体验，但发版前仍有三类会直接拖慢日常刷题手感的问题：
1. **右侧窄栏 `SidebarApp.tsx` 仍停留在 v3.0 时代**：平时边看 `职业OS` 笔记边在 Obsidian 右侧边栏用 `精练快栏`（`CareerDrillSidebarView`）快刷时，没有 `data-theme` 三主题联动、没有不剧透 `BlindHintCollapse`、没有提交后精炼的 `Spoken Master Takeaway`（`coreConclusion` + `pitfallGuard`）、没有 `nonBlindRevealed` 非盲答标记对齐、缺少节奏 `tabular-nums` 标识与 `aria-label` 合规；且 `preview/` 沙盒从未挂载过它，E2E 完全覆盖不到第二个已注册视图。
2. **Stage 2 / Stage 3 走查遗留的 2 处真实小摩擦**：
   - `AnswerDiffPanel.tsx` 切到「左右对照（`split`）」后丢失了差异高亮，左右只剩纯文本；如果最新发挥回退（例如 `8 → 5`），缺少一键「红题基线 vs 历史最高」按钮；也缺少一句说明精确匹配对比边界，避免模型近义改写让人看晕。
   - `EnglishL2Tab.tsx`（+ `englishL2Coach.ts`）按数组下标硬把 `coreConclusion` + `actionHooks` 配给拆出来的英文句子。以只读真源 `Q-087` 为例，`l2English` 有 6 句，而中文「核心结论 + 4 条抓手」共 5 条，导致第 5 句（`I ran full acceptance tests on two PICO devices...`）下面错配了不相干的备选弹药 `moss` 提示。
3. **缺少全量数据规模性能与生命周期清理护栏**：随着刷题累积到 `100` 题 / `500` 条作答，纯计算管线与频繁切 Tab/视图时的 `ResizeObserver` / `MutationObserver` / ECharts `dispose()` 必须有自动化基准证明不卡顿、不泄漏。

### 1.2 本次明确做什么（In Scope）
1. **`SidebarApp.tsx` v4.0 双视图对齐 + `preview/boot.tsx` 视图切换器**：
   - 将 `data-theme` 三主题预设（`porcelain` / `sage` / `azure` × Light/Dark）、`SmoothCollapse` 非剧透 `BlindHintCollapse`、精简提交后 `Spoken Master Takeaway`（`coreConclusion` + `pitfallGuard`）、`nonBlindRevealed` 非盲答标记对齐、`tabular-nums` 节奏徽章、零 `<select>` 与完整 `aria-label`/`title` 引入右侧 `精练快栏`。
   - 在 `preview/boot.tsx` 顶栏新增紧凑 `大屏主工作台 / 右侧精练快栏` 切换器（及测试钩子），让 E2E 完整覆盖 `CareerDrillWorkspaceView` 与 `CareerDrillSidebarView` 两个已注册 Obsidian 视图。
2. **Stage 2 / 3 走查打磨项收口**：
   - `AnswerDiffPanel.tsx`：`split` 左右对照模式接入行内差异高亮 + 新增快捷按钮「红题基线 vs 历史最高」+ 精确文本/要点对比说明微文案。
   - `EnglishL2Tab.tsx` / `englishL2Coach.ts`：当英文句子数与中文抓手总数不一致时，取消硬按索引错配，改为在「双语拆句对照」内渲染独立紧凑的中文「实战抓手」对照条（彻底修复 `Q-087` 6 句 vs 5 条错配）。
3. **500 条作答 / 100 道题合成性能与清理基准（`tests/stage5-perf.test.mjs`）**：
   - 断言 `flattenDrillHistory`、`buildWeeklyReport`、`chartOptions`、`answerDiff` 与 `rankProjectAmmoForQuestion` 在 `500` 条作答 / `100` 题合成数据上的总计算耗时 `< 100ms`。
   - 断言切 Tab / 卸载视图时 `ResizeObserver.disconnect()`、`MutationObserver.disconnect()` 与 ECharts `chart.dispose()` 完整清理。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止修改、创建或删除** `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS\` 下任何文件。
- **严禁编辑 `specs/CURRENT.md`**、已封版历史 Spec、或与本次无关的模块。
- 不替候选人编造任何未核实项目数字；仅引用只读真源已有事实（`Creed v45→v70`、`64-byte libUE4.so`、`moss 37/38 eval`、`confirm_id TTL 600s`、`owner 403`、`KrabAgent`、`勇拳冲锋`、`驼崽派对`、`RayNeo`、`智能体平台`、`CI/CD Jenkins`），未核实项必须显式标 `待核实`。
- 不在 `SidebarApp` 塞入完整大屏表格、图表、或自由多轮聊天代理（保持窄栏 30–60s 快刷专注度）。
- 不引入新第三方运行时依赖，不使用 `dangerouslySetInnerHTML`、`window.alert/confirm/prompt` 或裸 `<select>`。

---

## 2. 功能与业务需求

### FR-001：`SidebarApp.tsx` v4.0 双视图对齐（`CareerDrillSidebarView`）
1. **三主题与明暗双模联动**：
   - 根容器 `.cd-app.cd-sidebar` 复用 `useThemeSnapshot()`（Stage 4 产物；若无则读取 `ctrl.plugin.settings.uiThemePreset` 并通过 `normalizeUiThemePreset` 安全归一化）挂载 `data-theme={preset}`，确保在 `porcelain` / `sage` / `azure` × Light/Dark 全部 6 组状态下与主工作台视觉完全统一，且作用域严格收敛于 `.cd-app`（绝不污染 Obsidian 宿主）。
   - 若用户尚未在主工作台切过主题，窄栏默认安全呈现 `porcelain`。
2. **`SmoothCollapse` 非剧透 `BlindHintCollapse`**：
   - 在当前题卡片内复用既有 `<BlindHintCollapse questionId={q.id} guide={qGuide} l2BufferLines={ctrl.plugin.spokenGuideBundle.l2BufferLines} />`（自带 `SmoothCollapse`、默认折叠、切题自动重置、`aria-expanded` 与 L2 5 行救命缓冲句）。
   - **反剧透原则**：在未提交且未确认非盲答前，`BlindHintCollapse` 仅展示口诀与防踩雷提示，绝不直接暴露 `coreConclusion` / `actionHooks` / `ideal_answer` 全文；原有 `锚点` 按钮若保留则须继续默认收起。
3. **精炼提交后 `Spoken Master Takeaway` + `nonBlindRevealed` 对齐**：
   - 新增紧凑纯呈现组件/区块 `SidebarTakeawayStrip`（可置于 `SidebarApp.tsx` 内或复用 `SpokenGuidePanel.tsx` 导出）：
     - **已提交（`isPostSubmit`）或已确认非盲答（`Boolean(slot.nonBlindRevealed)`）时**：展开精简「核心拍板 + 防坑边界」卡片（仅显示 `guide.coreConclusion` 与 `guide.pitfallGuard`；若 `guide` 缺失则显示诚实空态文案 `暂无本题口语详答，先按结论→真实抓手→边界复述。` 绝不编造答案）。
     - **未提交且未确认非盲答时**：展示单行折叠门禁（`SmoothCollapse` + `aria-expanded`），点击「急救看拍板（标非盲）」需**内联二次确认**（零 `window.confirm()`），确认后调用 `ctrl.markSlotNonBlindRevealed(slotIdx)`，与 `WorkspaceApp` 的 `nonBlindRevealed` 语义 100% 同步（写入同一 `slot.nonBlindRevealed`，提交记录时 `nonBlind: true`）。
     - 若关联 `guide` 中 `pitfallGuard` / 备注涉及未核实指标，按原样呈现并保留 `待核实` 标识。
4. **`tabular-nums` 节奏徽章（Pacing Badge）**：
   - 题卡头部紧邻 `<StopwatchPill ctrl={ctrl} />` 展示紧凑节奏徽章（如 `目标 45–60s` 或 `guide.suggestedDuration`，缺失时默认 `目标 30–60s`），以及实时状态文字（`< 30s`：`冲刺`；`30–60s`：`黄金 30–60s`；`> 60s`：`收口提醒`；均配中文文字标签，禁止纯靠颜色传达）。
   - 计时数字、`busyCount`、徽章中所有数字统一应用 `cd-tabular` / `font-variant-numeric: tabular-nums`（同时补齐 `StopwatchPill` 内部时间与按钮的 `cd-tabular` 与 `aria-label`）。
5. **窄栏无障碍与零 `<select>` 合规**：
   - `SidebarApp.tsx` 内**零裸 `<select>`**、**零 `alert/confirm/prompt`**、**零 `dangerouslySetInnerHTML`**。
   - 所有交互按钮具备清晰中文 `aria-label` 与 `title`（特别是紧凑引擎按钮 `AGY`/`API`、展开大屏 `大屏`、重置/暂停秒表、`详答`、`锚点`、`提交并下一题`）。
   - 作答 `<textarea>` 必须具备 `aria-label="右侧精练快栏作答输入框"`。
   - 在 `360px` 窄栏宽度下零水平溢出（`scrollWidth <= clientWidth + 1`），底部预留安全呼吸空间避免长内容紧贴底边。

### FR-002：`preview/boot.tsx` 双视图切换器
1. **顶栏紧凑视图切换组**：
   - 在 `preview/boot.tsx` 的 `.preview-topbar-right` 新增分段按钮组（`role="group"`，`aria-label="预览视图模式"`），包含两个按钮（使用 `lucide-react` 图标 + 中文文字，带 `aria-pressed` 与 `title`）：
     - **`大屏主工作台`**（挂载 `<WorkspaceApp ctrl={plugin.controller} />`，对应 `CareerDrillWorkspaceView`）
     - **`右侧精练快栏`**（挂载窄栏模拟容器 `.preview-sidebar-frame` 内 `<SidebarApp ctrl={plugin.controller} />`，宽度限定 `380px`、`max-width: 100%`、居中或靠右呈现，对应 `CareerDrillSidebarView`）
2. **共享控制器与主题镜像**：
   - 切换视图时**共用同一个 `plugin.controller` 实例与内存夹具**，不重置作答进度、不丢失草稿、不重新请求 Mock；
   - 两个视图均同步响应 `preview/` 顶栏的 `normal / slow / error` Mock 模式、Light/Dark 双模与 `uiThemePreset` 预设。
   - 在 `SidebarApp` 视图中点击「大屏」按钮时（或通过预览适配回调），也能平滑切回 `大屏主工作台`（避免预览里点「大屏」无响应）。
3. **测试钩子扩展（`window.__CAREER_DRILL_PREVIEW__`）**：
   - 新增 `setViewMode(mode: "workspace" | "sidebar"): void` 与 `getViewMode(): "workspace" | "sidebar"`（纯沙盒控制，严禁影响 Obsidian 生产包）。

### FR-003：`AnswerDiffPanel.tsx` Stage 2 打磨项收口
1. **`左右对照（split）` 行内差异高亮**：
   - 将当前 `split` 模式中纯文本渲染 `{diff.before.userAnswer}` / `{diff.after.userAnswer}` 升级为消费 `diff.textDiff.segments` 的安全 React 渲染（**严禁 `dangerouslySetInnerHTML`**）：
     - 左列（基线作答）：仅渲染 `seg.type === "equal"`（普通文本）与 `seg.type === "del"`（`.cd-diff-seg-del` + `− ` 前缀 + `aria-label="删除：..."`）；
     - 右列（对比作答）：仅渲染 `seg.type === "equal"`（普通文本）与 `seg.type === "add"`（`.cd-diff-seg-add` + `+ ` 前缀 + `aria-label="新增：..."`）。
   - **不变式**：左列拼接文本必须严格等于截断后的 `before.userAnswer`，右列拼接文本必须严格等于截断后的 `after.userAnswer`；`identical === true` 时两边均正常显示完整文本并保留顶部状态提示。
   - 在合并高亮（`merged`）模式下，相邻的 `del` 与 `add` span 保持清晰水平留白/内边距，避免中文紧贴难读。
2. **快捷预设按钮「红题基线 vs 历史最高」**：
   - 在 `src/answerDiff.ts` 新增纯函数 `selectBestDiffPair(attempts: DrillAttempt[]): DefaultDiffPair | null`：
     - **基线（`before`）**：复用 `selectDefaultDiffPair` 基线规则（优先红题 / `score <= 5` 中最低分，同分取最早；无红题取全局最低分）；
     - **目标（`after`）**：在与基线不同的记录中取最高分（同分取最新时间，无时间则取较大原下标）。
     - `attempts.length < 2` 或无有效配对时返回 `null`。
   - 在 `AnswerDiffPanel.tsx` 的配对控制栏保留「重置为红题基线 vs 最新」按钮，并在旁新增 **`红题基线 vs 历史最高`** 按钮（当 `bestPair` 不存在或当前已选中该配对时可合理 `disabled` 或给出 `aria-pressed` 指示）。
3. **精确匹配差异说明微文案**：
   - 在对比面板「作答原文对比」头部或结构化亮点区下方展示一句克制提示（`role="note"`）：
     - `基于模型原话与原文精确对比，近义表述可能同时出现在「已补漏点」与「新增漏点」中。`

### FR-004：`EnglishL2Tab.tsx` 错位抓手修复（`Q-087` 6 vs 5 根治）
1. **数据层显式对齐判定（`src/englishL2Coach.ts`）**：
   - 保持 `extractL2CueCards(question, guide, linkedAmmo)` 向后兼容，并在 `L2CueCardData` 上新增可选结构：
     - `zhHintsAligned: boolean`（仅当存在 `dedicatedEn` 且拆出的英文句子数 `===` 中文抓手总数 `coreConclusion + actionHooks.length`，且总数 `> 0` 时为 `true`；否则为 `false`）；
     - `standaloneZhHooks?: { coreConclusion?: string; actionHooks: string[] }`（保留清洗后的中文「核心结论」与「实战抓手」条目，剥离 Markdown 强调符）。
   - **硬约束**：当 `dedicatedEn` 拆句数 `!==` 中文抓手总数（如真实 `职业OS` 真源里的 `Q-087`：6 句英文 vs 1 条核心结论 + 4 条抓手 = 5 条，且第 4 条是备选弹药 `moss`），**禁止**把 `zhHints[idx]` 硬贴到单句英文 `bilingualLines[idx].zhHint` 上（所有句子的 `zhHint` 置为 `undefined`），防止错配误导背句。
   - 当两者数量严格相等（如 3 句 vs 3 条）且为 `dedicatedEn` 时，维持既有逐句 `zhHint` 渲染；通用兜底（`L2_GENERIC_STARTER_FRAMES`）和 `project-ammo` 维持原行为。
2. **UI 独立紧凑「实战抓手」对照条（`src/ui/EnglishL2Tab.tsx`）**：
   - 在 `双语拆句对照` 折叠区（`[data-testid="l2-bilingual-lines"]`）内，当 `!cueData.zhHintsAligned && cueData.standaloneZhHooks` 且至少有 `coreConclusion` 或 `actionHooks.length > 0` 时，渲染独立的中文对照条 `data-testid="l2-standalone-zh-hooks"`：
     - 标题明确标出数量差异（如：`中文思路与实战抓手（5 条 · 独立对照，英文共 6 句，避免按序错配）`，数字启用 `cd-tabular`）；
     - 单独一行展示 **`核心结论`**；
     - 下方编号列表展示全部 **`实战抓手`**（保留原始真实关键词如 `moss` / `Creed` / `64-byte` 且不硬挂到某一句英文下面）。
   - `Q-087` 等错位题切换步骤到 `Cue-Cards` 或 `全盲` 时，该对照条必须跟随 `双语拆句对照` 的 `SmoothCollapse` 一并收起，**绝不剧透盲说**。

### FR-005：500 条作答 / 100 题合成性能基准与观察器清理校验
1. **自动化基准测试文件 `tests/stage5-perf.test.mjs`**：
   - 使用 Node 内置 `node:test`、`node:assert/strict` 与 `performance.now()`（零新增依赖），构造确定性合成数据集：
     - `100` 道题目（覆盖 Track A/B/C/D + 外企英文 `Q-001`～`Q-100`）；
     - `500` 条 `DrillAttempt`（每题 2–10 条不等，包含红/黄/绿、`hitPoints`、`missingPoints`、`redFlags`、`durationSec`、中文与 L2 英文真实长度文本、跨 14 天时间戳）；
     - `12` 张合成 `ProjectAmmoCard` 与对应 `SpokenGuideEntry`。
   - 预热 1 轮后执行计时，**打印各项耗时（ms）** 并断言核心计算总耗时 **`< 100ms`**（同时每项给出合理单项护栏防止单一模块回归掩盖）：
     1. `flattenDrillHistory(store, questions)`
     2. `buildWeeklyReport(store, questions, fixedNow)`
     3. `chartOptions` 全套构建（`buildActivityDays` + `collectRecentTrendPoints` + `buildDonutOption` + `buildRadarOption` + `buildTrendOption` + `buildModuleStackedBarOption`）
     4. `answerDiff` 批量对比（对所有作答数 `>= 2` 的题目执行 `selectDefaultDiffPair` + `selectBestDiffPair` + `compareAttempts`）
     5. `rankProjectAmmoForQuestion(q, guide, cards, 5)`（遍历全部 100 题）
2. **生命周期清理验证（双层）**：
   - **静态 + 单测契约层（`tests/stage5-perf.test.mjs`）**：校验 `src/ui/EChartBox.tsx` 的 `useEffect` cleanup 明确调用 `ResizeObserver.disconnect()`、`MutationObserver.disconnect()`（若存在）与 `chart.dispose()`；校验 `src/ui/shared.tsx` 的主题监听 Hook 调用 `obs.disconnect()`；校验 `src/ui/EnglishL2Tab.tsx` 清理 `feedbackTimerRef` / `copyTimerRef`。
   - **Playwright E2E 运行时层（`tests/e2e/preview.e2e.mjs`）**：连续在 `大屏主工作台`（`刷题工作台` → `数据仪表盘` → `外企英语`）与 `右侧精练快栏` 之间来回切换 **5 轮**，断言：
     - 切换回非图表视图后页面中无残留 ECharts `<canvas>`（`0` 个）；
     - `console.error === 0`、`pageerror === 0`、无 `"ResizeObserver loop"` 警告/错误；
     - 视图切回 `右侧精练快栏` 与 `大屏主工作台` 后状态与主题依旧一致。

---

## 3. 验收与测试契约（For TP / QA）

### 3.1 Golden Journeys（核心黄金路径 `GJ-01`～`GJ-06`）
- **`GJ-01` 双视图切换与 `SidebarApp` v4.0 对齐**：
  - 在 `preview/` 顶栏点击「右侧精练快栏」，断言挂载 `.cd-app.cd-sidebar`（`data-theme` 与主工作台一致）；依次切换 `porcelain` / `sage` / `azure` 与 Light/Dark，断言 `--background` / `--primary` / `--card` 同步更新；
  - 断言 `BlindHintCollapse` 默认收起，展开可见口诀且**不剧透完整详答**；
  - 在窄栏输入草稿并提交，断言出现精炼 `Spoken Master Takeaway`（含 `coreConclusion` 与 `pitfallGuard`）与 `tabular-nums` 节奏徽章；
  - 点击「大屏」按钮成功切回 `WorkspaceApp`，且刚才提交的进度与任务计数完整保留。
- **`GJ-02` `SidebarApp` 非盲答急救门禁对齐**：
  - 在未提交的新题上展开 `Spoken Master Takeaway` 急救门禁，断言无 `window.confirm` 弹窗，出现内联确认按钮；点击「确认展开（非盲答）」后调用 `markSlotNonBlindRevealed` 并在提交时透传 `nonBlind: true`（切回主工作台同样处于 `nonBlindRevealed` 状态）。
- **`GJ-03` `AnswerDiffPanel` 左右对照高亮与「红题基线 vs 历史最高」**：
  - 在多作答题目（如含 `red` 4 分 → `green` 8 分 → 最新 5 分）打开 `AnswerDiffPanel`：
    - 默认配对为 `红题基线 vs 最新`（4 → 5）；
    - 点击「红题基线 vs 历史最高」，断言切换为 `4 → 8`（绿标）；
    - 切到「左右对照（`split`）」，断言左列含 `.cd-diff-seg-del` 高亮（无 `.cd-diff-seg-add`），右列含 `.cd-diff-seg-add` 高亮（无 `.cd-diff-seg-del`）；
    - 断言存在精确匹配对比微文案说明，且 `dangerouslySetInnerHTML` 零使用。
- **`GJ-04` `EnglishL2Tab` 句数与抓手错位隔离（`Q-087` 场景）**：
  - 在 `Q-087` 模拟 6 句英文 vs 5 条中文抓手（含备选弹药 `moss`）场景下，断言 `[data-testid="l2-bilingual-lines"]` 中**每句英文下方均未错挂无关的 `moss` 行内提示**，而独立对照条 `[data-testid="l2-standalone-zh-hooks"]` 完整呈现 `核心结论` 与全部 `实战抓手`；
  - 切到 `Cue-Cards` 或 `全盲` 模式，断言独立对照条随 `SmoothCollapse` 一并收起不剧透。
- **`GJ-05` 500 条作答 / 100 题基准达标**：
  - 运行 `tests/stage5-perf.test.mjs`，断言总计算耗时 `< 100ms` 且全部生命周期清理静态契约通过。
- **`GJ-06` 多轮视图切换零泄漏与零异常**：
  - Playwright 连续切换 `大屏` ↔ `快栏`、`数据仪表盘` ↔ `外企英语` ↔ `刷题工作台` 共 5 轮，断言离开仪表盘后残留 `<canvas>` 为 `0`、`console.error === 0`、`pageerror === 0`、零外网请求。

### 3.2 Mock 契约
1. `preview/boot.tsx` 扩展 `window.__CAREER_DRILL_PREVIEW__`：
   - `setViewMode("workspace" | "sidebar")`
   - `getViewMode(): "workspace" | "sidebar"`
2. **禁止污染只读真源**：`职业OS/` 绝对只读；因 `preview/fixture-vault.ts` 中既有 `Q-087` 为 3 句 vs 3 条（balanced），单元测试与 E2E 须使用合成/补充的错位测试数据（6 句 vs 5 条含 `moss`）验证独立对照条，**不得改动真实 Obsidian Vault**。
3. **无静默降级**：在 `SidebarApp` 点击 `AGY` / `API` 切换与错误态仍遵守「严禁静默降级」，`agy-cli` 在预览沙盒不可用时必须明确报错并给出切换入口。

### 3.3 DDT（边界与畸形输入矩阵）
| 用例 | 输入 / 条件 | 预期结果 |
| --- | --- | --- |
| `DDT-01` | `SidebarApp` 下 `slot === null`（无当前题） | 优雅空态，不抛错，主题属性与顶部按钮仍正常 |
| `DDT-02` | `SidebarApp` 遇 `guide === null` 且已提交 | `Spoken Master Takeaway` 显示诚实空态文案，零编造指标 |
| `DDT-03` | `SidebarApp` 下 `uiThemePreset` 为脏值 `"neon"` / `undefined` | 安全回退 `"porcelain"` |
| `DDT-04` | `selectBestDiffPair([])` / 单条作答 `[a]` | 返回 `null`，不越界 |
| `DDT-05` | `selectBestDiffPair` 乱序数组：红 4 分（最早）、绿 9 分（中间）、黄 6 分（最新） | 返回 `before = 4`, `after = 9`（与默认 `4 → 6` 不同） |
| `DDT-06` | `selectBestDiffPair` 全绿同分 `[8, 8, 8]` | 返回最早作答为基线、最新不同作答为目标，无同下标自比较 |
| `DDT-07` | `split` 模式含 XSS `<img src=x onerror=alert(1)>` 的 `userAnswer` | 纯文本安全渲染在 `.cd-diff-seg-del` / `.cd-diff-seg-add` 中，零脚本执行 |
| `DDT-08` | `split` 模式 `segments` 左列拼接 (`equal+del`) 与右列拼接 (`equal+add`) | 分别严格还原 `before.userAnswer` 与 `after.userAnswer`（含空串与超长截断场景） |
| `DDT-09` | `extractL2CueCards` 错位数据：6 句英文 + 1 `coreConclusion` + 4 `actionHooks`（第 4 条为 `moss`） | `zhHintsAligned === false`；所有 `bilingualLines[i].zhHint === undefined`；`standaloneZhHooks` 完整保留 1 结论 + 4 抓手 |
| `DDT-10` | `extractL2CueCards` 均衡数据：3 句英文 + 1 `coreConclusion` + 2 `actionHooks` | `zhHintsAligned === true`；每句保留对应 `zhHint` |
| `DDT-11` | `extractL2CueCards` 有 6 句英文但 `coreConclusion` 空、`actionHooks` 为空 | `zhHintsAligned === false`，`standaloneZhHooks` 为空/不渲染空壳提示条 |
| `DDT-12` | `stage5-perf`：500 条作答 / 100 题合成夹具（含超长文本与缺省字段） | 5 大纯计算管线总耗时 `< 100ms`，零 `NaN`、零抛错 |
| `DDT-13` | `stage5-perf` 静态清理检查 | `EChartBox.tsx`、`shared.tsx`、`EnglishL2Tab.tsx` 均完整存在对应 `disconnect()` / `dispose()` / `clearTimeout()` |

### 3.4 视觉与可访问性验收点
1. **双视图 `tabular-nums`**：`SidebarApp` 秒表时间、队列计数、`targetSec` 节奏徽章及 `AnswerDiffPanel` 分差数字计算样式为 `font-variant-numeric: tabular-nums`。
2. **零 `<select>` 与零原生弹窗**：`SidebarApp`、`WorkspaceApp`、`AnswerDiffPanel`、`EnglishL2Tab`、`preview/boot.tsx` 中 `document.querySelectorAll("select").length === 0`，零 `alert/confirm/prompt`。
3. **窄栏零溢出**：`SidebarApp` 在 `360px` / `380px` 宽度框内及 `1024×768` / `1440×900` 视口下，`scrollWidth <= clientWidth + 1`。
4. **色盲友好 & 读屏语义**：
   - `AnswerDiffPanel` `split` 模式增删项同时具备 `−` / `+` 前缀、背景/下划线区分与中文 `aria-label`；
   - `SidebarApp` 节奏徽章同时含中文状态文字（`冲刺` / `黄金 30–60s` / `收口提醒`）；
   - 所有纯图标按钮含非空 `aria-label` + `title`；所有折叠触发器含 `aria-expanded`；`preview` 视图切换按钮含 `aria-pressed`。
5. **三主题 × 双模视觉一致**：在 `porcelain` / `sage` / `azure` × Light/Dark 切换时，`SidebarApp`、`AnswerDiffPanel` 与 `EnglishL2Tab` 独立抓手条全部跟随主题令牌实时变化，文字对比度清晰可读。
