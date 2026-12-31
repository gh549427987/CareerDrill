# Spec 014: 考前 10 分钟「黄金一页纸速览卡」与全量混沌压力 E2E（Pre-Interview One-Pager & Chaos Monkey E2E）

- **编号**：`014-pre-interview-onepager-and-chaos-e2e`
- **状态**：`Draft`（待协调者排期后更新 `specs/CURRENT.md` 生效；本任务不改 `specs/CURRENT.md`）
- **创建日期**：`2026-12-31`
- **所属波次**：Wave 5 / Stage 13
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2 质检）
- **目标版本**：`4.4.0`（分支：`feat/v4-studio`；当前仓库磁盘 `package.json` / `manifest.json` 实测为 `4.0.0`，`main` 锁定 `v3.0.0` 严禁合并）
- **前置依赖**：
  - `src/cheatSheet.ts`（60 行，既有 `ORAL_FRAMEWORK_CARDS` 4 张口语框架卡）
  - `src/ui/OralFrameworkDrawer.tsx`（49 行，折叠式口语框架抽屉）
  - `src/dailySprint.ts`（既有 `copyTextSafely` 安全剪贴板工具）
  - `src/englishL2Coach.ts`（既有 `BUILTIN_L2_BUFFER_LINES` 5 句救命缓冲句）
  - `src/ui/useDialogFocusTrap.ts`（Spec 012 契约的弹窗焦点陷阱 Hook；实施前若尚未合入则须一并落地）
  - `preview/boot.tsx`（既有 `window.__CAREER_DRILL_PREVIEW__` 控制句柄）

---

## 1. 背景与候选人痛点

在广佛外企（Track B：XR/AI 眼镜/智能硬件、Track D：AI Agent 评测与安全、L2 实用口语）真面试开始前 **最后 10 分钟**，候选人最容易犯两个错误：
1. **信息过载失焦**：在题库、复盘卡、错题本、英语 Tab 和个人校准清单之间来回切，越看越慌，反而忘了自己最常踩的 3–5 个失分坑和最硬的 S 级项目数字。
2. **口径越界风险**：高压临场容易脱口而出标了 `doNotCite` 或未核实的数字（如 `待核实` 的残余工时/压测拐点/事故真数），或者忘了自己之前手动标为「仅了解·不扣分」的 `softRules` 边界，一追问就露馅。

同时，经过 Wave 1–4 连续演进后，CareerDrill 已经拥有 **7 个主 Tab × 2 种视图（Workspace / Sidebar）× 6 种主题模式（3 套 preset × Light/Dark）× 多层弹窗与异步评分 mock**。常规 happy-path E2E 很难抓出快速切 Tab、连发快捷键、慢/错 mock 切换、反复开关弹窗时的 ECharts Canvas 泄漏、`console.error` 或焦点逃逸。

因此 Wave 5 聚焦两件高 ROI 交付：
1. **考前 10 分钟「黄金一页纸速览卡」（`src/cheatSheet.ts` + `src/ui/CheatSheetModal.tsx`）**：把「当前最弱红题避坑（≤5）+ Top S 级非 `doNotCite` 项目弹药 + 5 句 L2 救命缓冲 + 当前生效 `softRules`」浓缩成一张 **30 秒可扫完、一键导出 Markdown** 的模态一页纸。
2. **混沌压力与模糊测试 E2E（`tests/e2e/chaos-monkey.e2e.mjs`）**：多轮自动化遍历全 7 Tab、双视图、全 6 主题变体、高频快捷键轰炸、slow/error mock 翻转与弹窗焦点陷阱，守死 **`0 console.error`、`0 pageerror`、`0` 泄漏 Canvas、`0` Vault 字节漂移** 四条红线。

---

## 2. 源码基线与实测资产

| 文件 | 现状与关键契约 |
| --- | --- |
| `src/cheatSheet.ts` | `60` 行；导出 `OralFrameworkCard` 与 `ORAL_FRAMEWORK_CARDS`（4 张：`conclusion-first` / `star-metrics` / `dev-disagreement` / `honest-l2`）。**本 Spec 保留原导出 100% 不变，增量追加一页纸纯聚合函数与 Markdown 渲染器。** |
| `src/ui/OralFrameworkDrawer.tsx` | `49` 行；纯折叠卡片抽屉，只展示静态 `ORAL_FRAMEWORK_CARDS`。**新增轻量入口按钮打开 `CheatSheetModal`（「考前 10 分钟一页纸」），同时在 Studio 顶栏或工具栏提供直接触发入口。** |
| `src/dailySprint.ts` | 导出 `copyTextSafely(text: string): Promise<CopyTextResult>`（内置 Clipboard API + `execCommand` 兜底，零抛出、零 `alert`）。 |
| `src/englishL2Coach.ts` | 导出 `BUILTIN_L2_BUFFER_LINES`（5 句原话对齐只读 `07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md`）。 |
| `src/state.ts` | `DrillController` 持有 `plugin.questions`、`plugin.progress.items`、`plugin.projectAmmoBundle.cards`、`plugin.spokenGuideBundle.l2BufferLines`、`plugin.spokenGuideBundle.diagnosticsById`、`plugin.rubricOverrides.rules`。 |
| `src/shortcuts.ts` | `ALT_TAB_ORDER` 固定 7 个 Tab：`studio` / `english` / `mock` / `history` / `bank` / `analytics` / `inbox`；已有 `Ctrl/Cmd+K`、`?`、`Esc`、`Ctrl/Cmd+Enter`、`Alt+N`、`Alt+H`、`Alt+1`–`Alt+7`。 |
| `src/types.ts` | 3 套主题预设 `UI_THEME_PRESETS` = `porcelain` / `sage` / `azure` × 2 模式（`light` / `dark`）= **6 种主题变体**。 |
| `preview/boot.tsx` | `window.__CAREER_DRILL_PREVIEW__` 暴露 `setMockMode("normal" \| "slow" \| "error")`、`setMockDelayMs`、`setTheme`、`setThemePreset`、`setViewMode("workspace" \| "sidebar")`、`resetVault`、`getVaultSnapshot`、`jumpToQuestion`。 |

### 真实可引用项目弹药基线（严格只读核验自 `职业OS/03-项目复盘/00-项目沉淀总账.md`）
- **已验证 S 级主战口径**（仍以运行时 `tier === "S" && !doNotCite` 为准）：
  - `Creed 单机化修复`（`v45→v70`，64B 补丁与双机验收；残余风险项与各阶段工时占比 `待核实`）
  - `企业数据 agent 计划（moss）`（20 期权限收敛实测、`37/38` eval 基线与安全 `100%`；接口压测拐点与红队测试集 `待核实`）
  - `KrabAgent`（5 款游戏跨模型实盘基准与 PICO 社区门禁；自动化 Judge/pass^k MVE `待核实`）
  - `勇拳冲锋`（多轮内存/观察者效应）& `驼崽派对`（边缘加速 A/B 实测；LBE/驼崽事故真数 `待核实`）
  - `测试工程化与 CI/CD Jenkins`（Diff Coverage 与流水线缺陷拦截统计 `待核实`）
- **明确不作硬指标吹嘘项**：`RayNeo`（`1. 已扫描建档`，待盘点评估）、`智能体平台`（A 级支撑，待盘点）。严禁在代码或默认文案中伪造任何提效百分比或 QPS 数字。

---

## 3. 功能需求（FR）

### FR-001：升级 `src/cheatSheet.ts`（纯函数合成引擎，零 IO / 零 DOM / 零 React）

保持 `OralFrameworkCard` 与 `ORAL_FRAMEWORK_CARDS` 原样不动，新增以下强类型数据结构与纯函数：

1. **输入输出类型**：
   ```ts
   export interface CheatSheetRedPitfall {
     questionId: string;
     title: string;
     section: string;
     score: number;         // lastScore 或 bestScore（缺省 0）
     attemptsCount: number;
     pitfallText: string;   // 优先级：diagnostic.lossReason > guide.pitfallGuard > 最新 redFlags[0] > 最新 missingPoints[0] > 题干前 48 字兜底
     fixOneLiner: string;   // 优先级：guide.oneLiner > diagnostic.p7Rewrite（截断）> ""
   }

   export interface CheatSheetAmmoMetric {
     id: string;
     title: string;
     tierBadgeLabel: string;
     oneLinePitch: string;
     topMetricOrHighlight: string; // 取 highlights[0]，无则取 statusStatement
     honestBoundary: string;       // 取 honestBoundaries[0]
     englishHook: string;
     hasUnverified: boolean;
     unverifiedFlags: string[];    // 若有，UI 显式标「待核实」徽章
   }

   export interface CheatSheetBufferLine {
     index: number;
     labelZh: string;
     en: string;
     zh: string;
     source: "vault" | "builtin";
   }

   export interface CheatSheetSoftRule {
     id: string;
     point: string;
     scope: SoftPointScope;
     questionId?: string;
     note: string;
   }

   export interface PreInterviewCheatSheet {
     generatedAt: string;           // ISO 或传入固定时间戳（便于单测确定性）
     snapshotCounts: {
       totalQuestions: number;
       redCount: number;
       yellowCount: number;
       greenCount: number;
       activeSoftRules: number;
       excludedDoNotCiteCount: number; // 统计被拦截掉的 doNotCite / 非 S 级弹药数，增强透明感
     };
     redPitfalls: CheatSheetRedPitfall[];   // 严格 ≤ 5，按分数升序、同分按 attemptsCount 降序、再按 questionId 升序
     topAmmo: CheatSheetAmmoMetric[];       // 严格 ≤ 5，只取 tier === "S" && !doNotCite，禁止混入 A/B 或 doNotCite
     l2Buffers: CheatSheetBufferLine[];     // 固定最多 5 条（优先 vault 非空行，否则回退 BUILTIN_L2_BUFFER_LINES）
     softRules: CheatSheetSoftRule[];       // 当前生效全部规则（UI 展示默认全列，若 > 12 条显示折叠提示并全量导出 Markdown）
     isFallbackEmptyState: {
       redPitfalls: boolean; // 无红题时返回 true（可选回退展示 ≤3 条最低黄题并标注来源，或在 UI 显示“暂无红题，稳住节奏！”）
       topAmmo: boolean;
       softRules: boolean;
     };
   }
   ```
2. **核心聚合函数 `buildPreInterviewCheatSheet(input)`**：
   - **纯函数铁律**：零 `window` / `document` / `localStorage` / Obsidian API 依赖，可在 `node --test` 直接导入执行。
   - **Red 避坑筛选**：
     - 使用既有 `getMastery(progress)` 识别 `mastery === "red"` 题目。
     - 过滤掉不存在于 `questions` 中的孤儿进度键（防脏数据崩溃）。
     - 排序：`lastScore` 升序 → `attemptsCount` 降序 → `questionId` 字典序升序，截取前 `5` 条。
     - 单条文本长度安全截断（`pitfallText` ≤ 120 字符，`fixOneLiner` ≤ 100 字符），避免一页纸被长段撑爆。
   - **Top S 级非 `doNotCite` 项目弹药**：
     - **严格白名单前置**：`card && card.tier === "S" && card.doNotCite !== true`。**任何 `doNotCite: true` 或 `tier !== "S"` 卡片绝对禁止进入 `topAmmo`**（即使它分数再高或 `highlights` 再多），同时累加 `excludedDoNotCiteCount`。
     - 排序：优先 `!card.hasUnverified` 在前（核实口径优先），次之 `originKind === "commercial"` 优先，再次 `highlights.length` 降序，最后 `id` 升序；截取前 `5` 条（可配置 `maxAmmo = 5`，硬上限 `5`）。
     - 若某条 S 级卡仍带 `hasUnverified: true`，保留但必须在 UI 与 Markdown 中显式标注 `（含待核实项）`，严禁隐瞒。
   - **5 句 L2 救命缓冲**：
     - 优先使用 `vaultBufferLines` 中 `en.trim().length > 0` 的条目（按原顺序最多 5 条，`source: "vault"`）。
     - 为空或长度不足 5 时，用 `BUILTIN_L2_BUFFER_LINES` 补齐或全量回退至 5 条（按 `en.toLowerCase()` 去重），确保**考前总有 5 句顺口短英文**。
     - 示例兜底口径（逐字复用 `src/englishL2Coach.ts`）：
       - `"My spoken English is still improving, so I will speak slowly and clearly."`
       - `"Sorry, could you say that again a bit more slowly?"`
       - `"Let me think for a few seconds to give a clear example."`
       - `"Do you mean how I test it, or how I work with the team?"`
       - `"I do not know the exact word right now, so I will say it in a simple way."`
   - **生效 `softRules`**：
     - 过滤非法条目（缺少 `point.trim()` 的脏记录忽略）。
     - 保留 `scope`（`"global"` / `"question"`）、`questionId` 与 `note`（截断 ≤ 120 字符），按 `global` 在前、`question` 在后排序。
3. **Markdown 导出纯函数 `formatCheatSheetMarkdown(sheet)`**：
   - 生成结构清晰、适合手机微信收藏 / Obsidian 临时笔记的一页纸 Markdown：
     - 标题 + 统计行（红/黄/绿题数、已拦截 `doNotCite` 数量、生效 `softRules` 数）
     - `## 1. 高危红题避坑（Top ≤5）`
     - `## 2. S 级可引用项目弹药（已排除 doNotCite）`（含诚实边界与 `待核实` 显式标记）
     - `## 3. 5 句 L2 救命缓冲句`
     - `## 4. 仅了解·不扣分（active softRules）`
   - **严禁输出 HTML `<script>` 或未转义控制字符**（仅输出纯 Markdown 文本）。

---

### FR-002：新增 `src/ui/CheatSheetModal.tsx`（「考前 10 分钟 · 黄金一页纸速览卡」）

1. **视觉与排版（严格遵守 `jhua-ui-ux` + 一页纸可扫性）**：
   - 使用 `role="dialog"`、`aria-modal="true"`、`aria-labelledby="cd-cheatsheet-modal-title"`、`data-testid="cheat-sheet-modal"`。
   - **一页纸紧凑 2×2 网格**（桌面 `≥ 900px` 为 2×2 卡片网格，`1024×768` / 窄屏自动单列不产生水平滚动条，`scrollWidth <= clientWidth + 1`）：
     1. **左上｜高危红题避坑（≤5）**：展示 `Q-ID` + 分数徽章（`tabular-nums`）+ 1 行失分坑 + 1 行破题口径。若无红题，显示清爽空态「当前暂无红题，稳住先说结论的节奏！」。
     2. **右上｜S 级可引用项目弹药**：每卡展示项目名、`oneLinePitch`、核心实证句、1 行诚实边界；若有 `hasUnverified` 必须挂琥珀色 `待核实` 标签；底注显示「已自动拦截 N 张 `doNotCite` / 非 S 级卡片」。
     3. **左下｜5 句 L2 救命缓冲**：每句配中文功能短标签 + 粗体英文短句 + 极简中文释义 + 一键复制单句按钮（调用 `copyTextSafely`）。
     4. **右下｜当前生效 `softRules`（仅了解·不扣分）**：标明作用域（`全局` / `Q-ID`）、知识点名与备注；为空时显示「暂无忽略规则，按默认标准自检」。
   - **顶部 Header 操作栏**：
     - 标题：`考前 10 分钟 · 黄金一页纸速览卡`
     - 迷你统计徽章（红/黄/绿题数，全部使用 `cd-tabular` / `font-variant-numeric: tabular-nums`）
     - **`复制 Markdown` 按钮**：调用 `copyTextSafely(formatCheatSheetMarkdown(sheet))`，成功/失败通过**内联状态反馈文案（`已复制` / `复制失败，请手动复制`）+ `Notice`** 呈现，**严禁 `alert` / `confirm` / `prompt`**。
     - **关闭按钮（`X`）**：`aria-label="关闭考前一页纸"`。
2. **A11y 与安全红线**：
   - 接入 `useDialogFocusTrap({ open, containerRef, onClose, initialFocusRef: closeBtnRef, restoreFocusRef })`：
     - 打开时聚焦关闭按钮；
     - `Tab` / `Shift+Tab` 严格循环在弹窗内部，零泄漏到背景；
     - 按 `Esc`（非 IME 组合态）立即关闭并把焦点归还给触发按钮；
     - 点击遮罩层（`e.target === e.currentTarget`）关闭。
   - **零 `dangerouslySetInnerHTML`**、零裸 `<select>`、零嵌套 `<button>`、零未标注图标按钮。
   - 全面使用 CSS 设计令牌（`var(--card)` / `var(--border)` / `var(--foreground)` / `var(--primary)`），兼容 **3 套 preset（`porcelain` / `sage` / `azure`）× Light / Dark 共 6 种主题变体**。
   - 弹窗内 `Escape` 分层优先级：在 `src/shortcuts.ts` 中若存在全局层叠判断，确保 `CheatSheetModal` 位于最顶层时按 `Esc` 只关闭一页纸，不误关下层 `AiCoachOrb` 或其他面板。
3. **入口挂载（最小侵入）**：
   - 在 `OralFrameworkDrawer.tsx` 头部栏右侧（紧邻「收起」按钮）增加按钮 **`考前一页纸`**（点击触发 `onOpenCheatSheet?.()`）。
   - 在 `WorkspaceApp.tsx` / `StudioTab.tsx`（若 Spec 012 已拆分）工具栏「口语框架」旁提供一键直达按钮 **`考前速览`**（点击直接打开 `CheatSheetModal`，无需先展开抽屉），并将 `cheatSheetBtnRef` 传作 `restoreFocusRef`。
   - **可选零冲突快捷键**：若需支持快捷打开，优先仅走按钮触发，不强行占用已有的 `?` / `Ctrl+K` / `Alt+1..7` / `Alt+N` / `Alt+H`；避免破坏既有快捷键契约。

---

### FR-003：`tests/e2e/chaos-monkey.e2e.mjs`（多轮模糊测试与压力扫描）

新增独立 Playwright 脚本 `tests/e2e/chaos-monkey.e2e.mjs`（并在 `package.json` 增加可选脚本 `"test:chaos": "node tests/e2e/chaos-monkey.e2e.mjs"`，保持原 `test:e2e` 稳定不拖慢常规 CI）。

**必须覆盖的混沌测试维度（确定性伪随机种子 `CHAOS_SEED`，默认固定如 `20261231`，支持环境变量覆盖以复现）：**
1. **7 大 Tab 全量快速巡航（≥ 3 轮）**：
   - 依次及随机乱序遍历 `ALT_TAB_ORDER` 全部 7 个 Tab：`studio`、`english`、`mock`、`history`、`bank`、`analytics`、`inbox`。
   - 包含 `Alt+1`–`Alt+7` 键盘直切与点击 Tab 按钮混打。
2. **双视图切换压力**：
   - 通过 `window.__CAREER_DRILL_PREVIEW__.setViewMode("sidebar" | "workspace")`（或界面按钮）在 Workspace 与 Sidebar 之间高频切换 ≥ 6 次，确认每次渲染无白屏、无崩溃、无水平溢出。
3. **6 种主题模式全遍历**：
   - 遍历 `["porcelain", "sage", "azure"] × ["light", "dark"]` 共 **6 个变体**，校验 `.cd-app` 的 `data-theme` 与 `body.theme-dark`/`theme-light` 同步，且无 `getComputedStyle` 异常或未闭合覆盖层。
4. **高频快捷键轰炸**：
   - 连续快速发送 `Ctrl+K`、`?`、`Escape`、`Alt+H`、`Alt+N`、`Alt+1`–`Alt+7`。
   - 额外校验聚焦在 `<textarea>` / `<input>` 内连按 `?` 时，**不会误弹出快捷键速查弹窗**（可编辑保护红线）。
5. **Slow / Error / Normal Mock 翻转压力**：
   - 通过 `window.__CAREER_DRILL_PREVIEW__.setMockMode("slow")` + `setMockDelayMs(800)` 提交作答 → 飞行中切 Tab 再切回 → 切至 `setMockMode("error")` 再提交 → 恢复 `normal` 再提交，断言界面始终有清晰错误/排队状态，不卡死、不产生未捕获 Promise 拒绝。
6. **弹窗焦点陷阱循环测试（含新增 `CheatSheetModal`）**：
   - 分别打开与关闭 `ShortcutCheatDialog`（`?`）、`CheatSheetModal`（「考前速览」）、`AnswerDiffPanel`（若有可对比记录）、`AiCoachOrb`（`Ctrl+K`）。
   - 对每个模态 dialog 执行 `Tab` × 6 与 `Shift+Tab` × 6，断言每步 `document.activeElement` 始终留在弹窗容器内；按 `Esc` 关闭后确认弹窗卸载且焦点归还。
7. **四条硬断言（零容忍）**：
   - **`0 console.error`**（收集整个浏览器生命周期所有 `page.on("console")` 中 `type() === "error"`）。
   - **`0 pageerror`**（收集所有 `page.on("pageerror")`）。
   - **`0` 泄漏 Canvas**：在反复切入/切出包含 4 个 ECharts 图表的 `analytics` Tab ≥ 4 轮并最终停留在非图表 Tab（如 `studio` 或 `bank`）后，断言页面内 `document.querySelectorAll("canvas").length === 0`，且停留在 `analytics` 时 canvas 数量恒定有界（≤ 4，不随切入轮次线性增长）。
   - **`0` Vault 字节漂移**：脚本启动前与结束前，对只读真实路径 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS` 执行 SHA-256 快照比对（复用 `tests/stage8-real-vault-contract.test.mjs` 的 `collectVaultSnapshot` 思路；若离线环境该目录不存在则打印 `SKIP` 但仍校验 `preview/` 沙盒未写向任何外部目录）。

---

### FR-004：版本升级与红线边界
- 分支 `feat/v4-studio` 下将 `package.json` 与 `manifest.json` 的 `"version"` 升级为 `"4.4.0"`。
- `main` 分支锁定 `v3.0.0`，严禁合并；Obsidian 真库 `职业OS/` **100% 只读**，严禁写入、新建或删除任何文件。

---

## 4. 明确不做清单（Out of Scope）
- 不修改现有 `ORAL_FRAMEWORK_CARDS` 4 张卡片的内容与结构（向后 100% 兼容）。
- 不改动评分引擎 `src/engine.ts`、SM-2 算法 `src/sm2.ts`、JD 匹配 `src/jdPrep.ts` 或每日冲刺 `src/dailySprint.ts` 业务逻辑。
- 不引入任何新的 npm 依赖（不引入 PDF 导出库、Markdown 渲染库、fuzz 库）。
- 不在 `CheatSheetModal` 中提供在线编辑或保存至 Obsidian Vault 的写入功能（严格保持只读速览）。
- 不修改 `specs/CURRENT.md` 或任何已封版历史 Spec。

---

## 5. 验收与测试契约（For TP / QA）

### 5.1 Happy Path（单元测试 + E2E）
1. **纯函数单元测试（`tests/stage13.test.mjs`）**：
   - 构造含 8 道红题（不同分数与作答次数）、3 张 S 级非 `doNotCite` 卡、2 张 S 级 `doNotCite: true` 卡、2 张 A/B 级卡、1 张带 `hasUnverified: true` 的 S 级卡、6 条 `l2BufferLines`、4 条 `softRules`（含 `global` 与 `question`）的夹具：
     - `redPitfalls.length === 5`，且严格按 `lastScore` 升序排列（同分按 `attemptsCount` 降序）。
     - `topAmmo` 中**零 `doNotCite` 卡、零 A/B 级卡**，`snapshotCounts.excludedDoNotCiteCount` 准确统计被排除数量。
     - 带 `hasUnverified: true` 的 S 级卡保留 `unverifiedFlags` 并排在已核实 S 级卡之后。
     - `l2Buffers.length === 5`，且优先采用 vault 行。
     - `softRules` 保留全部 4 条，`global` 排在 `question` 之前。
     - `formatCheatSheetMarkdown(sheet)` 包含四大章节标题、5 条红题 ID、0 条 `doNotCite` 卡标题、显式 `待核实` 字样、以及 5 句英文救命句。
2. **`CheatSheetModal` 交互与 A11y E2E**：
   - 点击「考前速览」按钮（或先展开「口语框架」再点抽屉内「考前一页纸」按钮）打开 `[data-testid="cheat-sheet-modal"]`。
   - 断言 4 个模块（红题避坑 / S 级弹药 / L2 救命缓冲 / `softRules`）均可见，且数字使用 `tabular-nums`。
   - 断言弹窗内无 `alert/confirm/prompt` 调用、无裸 `<select>`、无嵌套 `<button>`、无 `scrollWidth > clientWidth + 1`。
   - 断言焦点陷阱：`Tab` × 6 与 `Shift+Tab` × 6 每一步 `document.activeElement` 都在 `[data-testid="cheat-sheet-modal"]` 内。
   - 点击「复制 Markdown」，断言按钮出现内联反馈文案（`已复制` 或受限环境下 `复制失败` 不抛错）。
   - 按 `Escape` 关闭弹窗，断言弹窗从 DOM 卸载且焦点归还给触发按钮。
3. **混沌 E2E（`tests/e2e/chaos-monkey.e2e.mjs`）**：
   - 连续跑 ≥ 3 轮确定性种子遍历（7 Tab × Workspace/Sidebar × 6 主题变体 × 快捷键轰炸 × slow/error mock 翻转 × 弹窗焦点陷阱）。
   - 断言：
     - `consoleErrors.length === 0`
     - `pageErrors.length === 0`
     - 退出 `analytics` 后 `canvasCount === 0`，且多轮进出 `analytics` 时最大 `canvasCount <= 4`
     - Vault SHA-256 `byteDrift === 0`（离线无真库时显式记录 `SKIP`）
     - 退出码为 `0`，并输出结构化 JSON 摘要（种子、总动作数、各维度覆盖计数、耗时、canvas 峰值）。

### 5.2 Edge / Malformed Input 边界断言
1. **全空数据夹具**：`questions = []`, `progress.items = {}`, `ammoCards = []`, `l2BufferLines = []`, `softRules = []` 时，`buildPreInterviewCheatSheet()` 不抛错：`redPitfalls = []`, `topAmmo = []`, `l2Buffers` 仍返回内置 5 句 `BUILTIN_L2_BUFFER_LINES`, `softRules = []`，对应 `isFallbackEmptyState` 标记正确。
2. **孤儿进度 / 脏规则 / 超长文本**：
   - `progress.items` 含不存在于 `questions` 的 `Q-999` → 安全忽略。
   - `softRules` 含空 `point: "   "` → 安全过滤。
   - 单条 `lossReason` / `note` 长达 2,000 字符 → 自动安全截断，不撑爆一页纸布局。
3. **`doNotCite` 防泄漏铁律**：即使某张 `tier: "S"` 卡片的 `doNotCite: true` 且排名字段最优，也**绝对不得出现在 `topAmmo` 或导出 Markdown 的正文中**。
4. **剪贴板 API 拒绝权限**：Mock `navigator.clipboard.writeText` 抛 `NotAllowedError` 且 `execCommand` 返回 `false` 时，`copyTextSafely` 静默返回 `{ ok: false }`，弹窗展示非阻塞提示，**zero unhandled rejection**、**zero `alert()`**。
5. **IME 组合态与叠层 `Esc`**：
   - `e.isComposing === true` 按 `Esc` 不关闭 `CheatSheetModal`。
   - `AiCoachOrb` 与 `CheatSheetModal` 同时打开时按 `Esc`，仅关闭最顶层 `CheatSheetModal`，下层 `AiCoachOrb` 保持原状态。
6. **无 `dangerouslySetInnerHTML` 静态审计**：扫描 `src/ui/CheatSheetModal.tsx` 与 `src/cheatSheet.ts`，严禁出现 `dangerouslySetInnerHTML`、`alert(`、`confirm(`、`prompt(`。
7. **输入框内按 `?`**：`chaos-monkey.e2e.mjs` 在作答框 `<textarea>` 内触发 `page.keyboard.type("?")`，断言不弹出 `ShortcutCheatDialog`。

### 5.3 Mock 契约
- 所有单元测试运行于 `node --test`，零真实网络、零 Vault 写入。
- `chaos-monkey.e2e.mjs` 使用 `preview/serve.mjs` 的临时空闲端口 `127.0.0.1:0` 与独立沙盒 `preview/`；通过 `window.__CAREER_DRILL_PREVIEW__.setMockMode("normal" | "slow" | "error")` 控制延迟与失败，**严禁调用真实 `agy.exe` 或外网 LLM API**。
- 种子化伪随机（如 Mulberry32）保证任何一次失败都能用 `CHAOS_SEED=<seed>` 100% 稳定复现。

### 5.4 Gate 1 / Gate 2 执行断言
- Gate 1 全绿：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`、`node tests/e2e/chaos-monkey.e2e.mjs`。
- 核对 `package.json` 与 `manifest.json` 的 `"version"` 均为 `"4.4.0"`。
- 核对 `git diff --name-only` 未触碰 `职业OS/`、`specs/CURRENT.md`、`main` 分支。
