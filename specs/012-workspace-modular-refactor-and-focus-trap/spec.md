# Spec 012: `WorkspaceApp` 模块化拆分、弹窗焦点陷阱（Focus Trap）与双视图跨栏同步

- **编号**：`012-workspace-modular-refactor-and-focus-trap`
- **状态**：`Draft`（待协调者更新 `specs/CURRENT.md` 后交由 `plugin-developer` 实施）
- **创建日期**：`2026-12-31`
- **所属波次**：Wave 3 / Stage 11
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2 质检）
- **目标版本**：`4.2.5`（分支：`feat/v4-studio`；当前仓库磁盘 `package.json` / `manifest.json` 实测为 `4.0.0`，`main` 锁定 `v3.0.0` 不动；实施前若前置提交已推进至 `4.2.x`，以 `4.2.5` 为准）
- **前置说明**：当前 `specs/` 目录尚未合入 `010`/`011` 文档，本 Spec 仅依赖现有已落地的 `src/ui/*` 与 `src/state.ts` 源码基线。

## 1. 背景与候选人痛点

在广佛外企（Track B: XR/AI 眼镜/智能硬件、Track D: AI Agent 评测与安全、L2 实用口语）高强度突击刷题期间，候选人暴露出三类真实工程与体验痛点：

1. **`src/ui/WorkspaceApp.tsx` 臃肿至 `2,382` 行**：刷题台、作答记录、题库总览、仪表盘、经验池与悬浮控件全部堆叠在单文件，后续微调任何 Tab（如冲刺包或红转绿复盘）都容易牵连全局重渲染或误伤 E2E 选择器。
2. **弹窗键盘焦点泄漏（A11y 隐患）**：`AnswerDiffPanel.tsx`（红转绿对比弹窗）虽然监听了 `Esc`，但缺少 `Tab` / `Shift+Tab` 焦点循环与关闭后焦点归还；`ShortcutCheatDialog.tsx`（快捷键速查弹窗）做了打开聚焦与关闭归还，但同样没有 `Tab` / `Shift+Tab` 焦点陷阱，且自身未直接监听 `Esc`（依赖 `WorkspaceApp` 外层键盘分发）。高频纯键盘复盘时焦点会漏到背景页面。
3. **双视图跨栏跳转语义断开**：在 Obsidian 右侧 `SidebarApp.tsx` 点击「今日冲刺 X/4」徽章（`.cd-sb-sprint-badge`）时，仅触发 `onOpenWorkspace` / `ctrl.plugin.activateWorkspaceView()`，**没有明确请求主工作台切回 `"studio"` 标签**。如果大屏主工作台当时正停在「数据仪表盘」「题库总览」或「作答记录」，候选人点冲刺徽章后仍停在旧 Tab，需要再手动找回刷题工作台。

## 2. 源码基线（实测行号）

| 文件 | 实测行数 | 关键区块 / 现状 |
| --- | --- | --- |
| `src/ui/WorkspaceApp.tsx` | `2,382` | `MainTab` (`106–113`), `stats` memo (`218–282`), `filteredBank` (`284–302`), `allHistory` (`697–727`), `studio` (`861–1386`, **526 行**), `history` (`1402–1643`, **242 行**), `bank` (`1645–1813`, **169 行**), `analytics` (`1815–1999`, **185 行**), `inbox` (`2001–2207`, **207 行**), `cd-float-switcher` + `cd-moc-dock` (`2211–2328`, **118 行**) |
| `src/ui/AnswerDiffPanel.tsx` | `517` | `data-testid="answer-diff-panel"`, `role="dialog"`, `aria-modal="true"`, 已有 `Esc` 关闭，**缺焦点陷阱、缺自动聚焦、缺关闭归还** |
| `src/ui/ShortcutCheatDialog.tsx` | `102` | `className="cd-shortcut-dialog jhua-dialog-in"`, `role="dialog"`, `aria-modal="true"`, 已有打开聚焦关闭按钮与归还，**缺 `Tab`/`Shift+Tab` 焦点陷阱、缺自身 `Esc` 兜底** |
| `src/ui/SidebarApp.tsx` | `476` | `.cd-sb-sprint-badge` (`291–300`) 调用 `handleOpenWorkspace()` (`213–219`)，未请求目标 Tab |
| `src/state.ts` | `1,866` | 已有 `jumpToTask()` (`1104`) / `jumpToQuestionId()` (`1130`) / `notify()` (`171`)；**尚无 `requestedWorkspaceTab` 属性** |
| `preview/boot.tsx` | `515` | 预览沙盒中 `SidebarApp` 与 `WorkspaceApp` 按 `viewMode` **互斥挂载**（`484–498`），与 Obsidian 双分栏常驻不同 |

> **关键行数核算（透明约束）**：
> 仅拆出 4 个非 Studio Tab（`history` 242 + `bank` 169 + `analytics` 185 + `inbox` 207 = `803` 行 JSX，加对应局部状态/memo/无用 import 约 `60` 行），`WorkspaceApp.tsx` 会从 `2,382` 降至约 **`1,550` 行**，**仍高于 `< 1,000` 行目标**。
> 为确保 `WorkspaceApp.tsx < 1,000` 行硬指标达成且保持代码可读（严禁压缩换行或删注释凑行数），本 Spec 明确将 `studio` 区块 JSX（`861–1386`，`526` 行）与悬浮导航胶囊（`2211–2328`，`118` 行）一并下沉至 `src/ui/StudioTab.tsx`（可选辅助 `src/ui/StudioFloatingControls.tsx`），使 `WorkspaceApp.tsx` 稳定落在 **`~820–930` 行**。

## 3. 功能需求（FR）

### FR-001：`WorkspaceApp.tsx` 模块化拆分（`2,382` → `< 1,000` 行）
1. **必拆的 4 个强类型 Tab 模块**（Props 强类型定义并导出，严禁 `any`）：
   - `src/ui/HistoryReviewTab.tsx`：承载 `tab === "history"`（作答记录与复盘回看，含局部筛选状态 `historySearch` / `historyVerdict` / `historyDate` / `historyOnlyFollowUp` / `expandedHistoryIds` 与 `allHistory` / `attemptCountsByQ` / `historyDates` / `filteredHistory` 计算）。
   - `src/ui/QuestionBankTab.tsx`：承载 `tab === "bank"`（JD 突击面板 + 高频题库总览表格，含局部筛选状态 `search` / `masteryFilter` / `bankSection` / `bankExtraFilter` 与 `filteredBank`）。
     - **硬约束**：`jdPanelOpen`、`jdText`、`jdActivePresetId` **继续提升在 `WorkspaceApp` 内**，通过 props 透传给 `QuestionBankTab`，确保候选人跳去刷题再返回题库时不丢失已粘贴 JD 与突击包。
   - `src/ui/AnalyticsTab.tsx`：承载 `tab === "analytics"`（冲刺横幅 + 4 KPI + 4 ECharts 图表 + 近 14 天打卡热力格）。
   - `src/ui/FactInboxTab.tsx`：承载 `tab === "inbox"`（新工作经验待审池 + 手动录入表单 + 个人评分校准清单，含局部表单状态与 `INBOX_FACT_CATEGORIES`）。
2. **达标 `< 1,000` 行必拆主刷题模块**：
   - `src/ui/StudioTab.tsx`：承载 `tab === "studio"`（`861–1386`，工具栏、口语框架抽屉、今日冲刺卡、5 题进度条、当前题卡、作答框、评分回合、标准详答/弹药卡、折叠历史时间线），并将 `stepperRef` / `historyDetailsRef` / `scrollToAnchor` 通过强类型 props 接通。
   - 可选 `src/ui/StudioFloatingControls.tsx`：若拆出 `StudioTab.tsx` 后 `WorkspaceApp.tsx` 仍接近 `1,000` 行，将 `cd-float-switcher` + `cd-moc-dock`（`2211–2328`，`118` 行）一并拆出。
3. **100% 行为等价契约**：
   - 所有既有 `data-testid`、`aria-label`、`aria-expanded`、`aria-controls`、`aria-pressed`、`role`、`className`、键盘快捷键及文案 **100% 保持原样**，零视觉与 E2E 回归。
   - 共享类型 `MainTab` 从 `src/types.ts` 或 `src/ui/workspaceTypes.ts` 统一导出，避免循环依赖。

### FR-002：可复用弹窗焦点陷阱 Hook（`src/ui/useDialogFocusTrap.ts`）
1. **统一接口**：
   ```ts
   export interface UseDialogFocusTrapOptions {
     open: boolean;
     containerRef: React.RefObject<HTMLElement | null>;
     onClose: () => void;
     initialFocusRef?: React.RefObject<HTMLElement | null>;
     restoreFocusRef?: React.RefObject<HTMLElement | null>;
   }
   export function useDialogFocusTrap(options: UseDialogFocusTrapOptions): void;
   ```
2. **核心行为**：
   - **打开时记录触发源与自动聚焦**：保存 `document.activeElement as HTMLElement | null`；在微任务/宏任务（`window.setTimeout(..., 0)` 或 `requestAnimationFrame`，卸载时清理）优先聚焦 `initialFocusRef?.current`，否则聚焦弹窗容器内首个可聚焦元素，若容器内无任何可聚焦元素则聚焦容器本身（需支持 `tabIndex={-1}` 兜底）。
   - **可聚焦元素选择器**：筛选 `button:not([disabled])`, `[href]`, `input:not([disabled])`, `select:not([disabled])`, `textarea:not([disabled])`, `[tabindex]:not([tabindex="-1"])`，并排除 `aria-hidden="true"`、`hidden`、不可见（`offsetParent === null` 且非 `position: fixed`）的元素。
   - **`Tab` / `Shift+Tab` 循环（Zero Focus Leak）**：
     - 焦点位于最后一项按 `Tab` → `e.preventDefault()`，跳回第一项。
     - 焦点位于第一项按 `Shift+Tab` → `e.preventDefault()`，跳回最后一项。
     - 焦点意外落在容器外或容器本身按 `Tab` / `Shift+Tab` → `e.preventDefault()`，分别拉回第一项 / 最后一项。
     - 若容器内无任何可聚焦元素 → 按 `Tab` / `Shift+Tab` 一律 `e.preventDefault()`，禁止焦漏出背景页面。
   - **`Esc` 关闭**：当 `e.key === "Escape"` 且非输入法组合态（`!e.isComposing`）时，`e.preventDefault()`、`e.stopPropagation()` 并调用 `onClose()`（确保与外层 `WorkspaceApp` 全局快捷键不重复触发或误关下层 Coach Orb）。
   - **关闭/卸载时焦点归还**：按 `prevFocusedRef.current ?? restoreFocusRef?.current` 顺序还原；仅在元素存在、`isConnected === true` 且含 `focus` 函数时调用 `.focus()`，随后清空引用，严禁抛错。
3. **接入范围**：
   - `src/ui/AnswerDiffPanel.tsx`：挂载 `dialogRef` 到 `.cd-diff-dialog`，`initialFocusRef` 指向右上角关闭按钮（或首个交互控件），接入 `useDialogFocusTrap`，移除组件内重复的手动 `Escape` `useEffect`。
   - `src/ui/ShortcutCheatDialog.tsx`：挂载 `dialogRef` 到 `.cd-shortcut-dialog`，`initialFocusRef` 指向 `closeBtnRef`，透传 `restoreFocusRef`，接入 `useDialogFocusTrap`，移除重复的手动聚焦/归还 `useEffect`。
   - 同步确保 `WorkspaceApp.tsx` 打开 `AnswerDiffPanel` 时若支持 `Escape` 分层，不发生双关闭或错误穿透至 `coachOrbOpen`。

### FR-003：双视图跨栏 Tab 同步（`ctrl.requestedWorkspaceTab`）
1. **`DrillController`（`src/state.ts`）新增契约**：
   - 字段：`requestedWorkspaceTab: WorkspaceTab | null = null;`（`WorkspaceTab` 即 `"studio" | "english" | "mock" | "history" | "bank" | "analytics" | "inbox"`）。
   - 方法 `requestWorkspaceTab(tab: WorkspaceTab): void`：写入 `this.requestedWorkspaceTab = tab;` 并调用 `this.notify();`。
   - 方法 `consumeRequestedWorkspaceTab(): WorkspaceTab | null`：读取当前值；若非空则立即置为 `null`（**不触发二次 `notify()` 避免渲染震荡**）并返回目标 Tab；若为空返回 `null`。
2. **`SidebarApp.tsx` 接入**：
   - 新增专用于冲刺徽章的点击处理 `handleOpenSprintWorkspace()`：
     1. 调用 `ctrl.requestWorkspaceTab("studio");`
     2. 调用 `handleOpenWorkspace();`（保留 `onOpenWorkspace` 回调与 `ctrl.plugin.activateWorkspaceView()` 既有逻辑）。
   - `.cd-sb-sprint-badge` 的 `onClick` 改为 `handleOpenSprintWorkspace`（保持 `aria-label` 与文案不变）。
3. **`WorkspaceApp.tsx` 消费**：
   - 在 `useEffect` 中监听 `[ctrl, ctrl.requestedWorkspaceTab, ctrl.version]`：若 `ctrl.requestedWorkspaceTab` 非空，调用 `const next = ctrl.consumeRequestedWorkspaceTab();`，执行 `setTab(next);`，并在 `next === "studio"` 时通过 `window.requestAnimationFrame` 将 `scrollRef.current` 平滑滚回顶部（`top: 0`）。
   - **消费后幂等清理**：再次重渲染或切换 Tab（如用户主动切去 `"analytics"`）时，`ctrl.requestedWorkspaceTab` 已为 `null`，严禁把用户强行弹回 `"studio"`。

### FR-004：版本号与只读安全边界
- 分支 `feat/v4-studio` 下将 `package.json` 与 `manifest.json` 的 `"version"` 更新至 `"4.2.5"`。
- `main` 分支保持锁定 `v3.0.0`，严禁合并；Obsidian 真库 `职业OS/` **100% 只读**，严禁任何测试或代码写入。

## 4. 明确不做清单（Out of Scope）
- 不修改任何评分引擎、SM-2、口语详答解析、项目弹药排序、今日冲刺包或 JD 匹配算法逻辑。
- 不改动 `src/ui/AiCoachOrb.tsx` 或 `src/ui/EnglishL2Tab.tsx`、`src/ui/MockInterviewTab.tsx` 内部业务逻辑。
- 不引入任何新的第三方 npm 运行时依赖（如 `focus-trap-react` 或 Radix Dialog）。
- 不修改 `specs/CURRENT.md` 或任何已封版历史 Spec，不改动 `职业OS/` 下任何文件。

## 5. 验收与测试契约（For TP / QA）

### 5.1 Happy Path（单元测试 + E2E）
1. **行数门禁断言**：`src/ui/WorkspaceApp.tsx` 总行数严格 `< 1000` 行；新建模块 `src/ui/AnalyticsTab.tsx`、`src/ui/QuestionBankTab.tsx`、`src/ui/HistoryReviewTab.tsx`、`src/ui/FactInboxTab.tsx`、`src/ui/StudioTab.tsx`、`src/ui/useDialogFocusTrap.ts` 均存在且 `npm run typecheck` 零错误。
2. **既有 E2E 全量零回归**：`npm run test:e2e` 现有全部测试场景 100% 通过（所有 Tab 切换、JD 状态往返保留、红转绿 Diff 合并/对照、主题切换、快捷键速查、侧栏/大屏双向体验）。
3. **Focus Trap 循环与归还 E2E**：
   - 打开 `ShortcutCheatDialog`（按 `?` 或点击导航栏「快捷键速查 (?)」按钮）：
     - 断言对话框打开后 `document.activeElement` 位于 `.cd-shortcut-dialog` 内。
     - 连续按 `Tab` 键 5 次、连续按 `Shift+Tab` 键 5 次，断言每一步 `document.activeElement` 始终在 `.cd-shortcut-dialog` 内部（**零泄漏到背景页面**）。
     - 按 `Escape` 关闭，断言弹窗消失且 `document.activeElement` 准确归还给触发打开的「快捷键速查 (?)」按钮。
   - 打开 `AnswerDiffPanel`（从 Studio 或 History 点击「对比历史演进」/「对比演进」按钮）：
     - 断言对话框打开后 `document.activeElement` 位于 `[data-testid="answer-diff-panel"]` 内。
     - 连续按 `Tab` 键遍历全部交互元素直至回环到首个焦点，再按 `Shift+Tab` 回环至最后一个焦点，每步均在弹窗容器内（**零泄漏**）。
     - 按 `Escape` 关闭，断言弹窗消失且焦点回到触发打开的按钮。
4. **跨视图 Tab 同步（Unit + E2E）**：
   - 单元测试：`ctrl.requestWorkspaceTab("studio")` 后 `ctrl.requestedWorkspaceTab === "studio"`；调用 `ctrl.consumeRequestedWorkspaceTab()` 返回 `"studio"` 且立即变为 `null`；二次调用返回 `null`。
   - E2E（覆盖双场景）：
     - **场景 A（预览端互斥切换）**：大屏先切到「数据仪表盘」(`analytics`) → 切到「侧栏视图」→ 点击 `.cd-sb-sprint-badge`（「今日冲刺 X/4」）→ 断言切回大屏后当前激活 Tab 为「刷题工作台」(`studio`) 且 `ctrl.requestedWorkspaceTab === null`（已消费清理）。
     - **场景 B（模拟 Obsidian 双栏常驻）**：大屏停在「数据仪表盘」(`analytics`) 时，通过暴露的控制器调用 `ctrl.requestWorkspaceTab("studio")` → 断言无需重新挂载即立刻切到「刷题工作台」(`studio`)，且随后用户点击「题库总览」(`bank`) 不会被拉回 `"studio"`。

### 5.2 Edge / Malformed Input 边界断言
1. **无任何可聚焦元素的空弹窗**：`useDialogFocusTrap` 面对空容器时，按 `Tab` / `Shift+Tab` 必须拦截（`preventDefault()`）且不抛错、不泄漏焦点到 `document.body`。
2. **触发元素已从 DOM 卸载**：弹窗打开期间若 `prevFocusedRef.current` 被移除（`isConnected === false`），关闭时自动跳过/降级到 `restoreFocusRef`，严禁抛出异常。
3. **IME 输入法组合态按 `Esc`**：`e.isComposing === true` 时按 `Esc` 不得误关闭弹窗。
4. **非法/重复 `requestedWorkspaceTab`**：`ctrl.consumeRequestedWorkspaceTab()` 在无请求时返回 `null`，不触发多余 `notify()`；`WorkspaceApp` 仅接受合法 `MainTab` 枚举值，忽略未知脏字符串并安全清空为 `null`。
5. **跨 Tab 往返状态保真**：在 `QuestionBankTab` 的 `JdPrepPanel` 粘贴 JD 并生成突击包 → 跳到 `studio` → 再切回 `bank`，断言 JD 文本与突击包仍在（证明提升状态未误删）。
6. **只读弹窗与背景并存**：`AiCoachOrb` 与 `AnswerDiffPanel` 同时打开时按 `Escape`，仅关闭最顶层弹窗，不误关下层。

### 5.3 Mock 契约
- E2E 与单元测试全部运行于独立沙盒 `preview/` 与临时端口 `127.0.0.1:0`，使用离线夹具，不依赖公网或 `agy.exe`。
- `preview/boot.tsx` 如需供场景 B 调用控制器，须仅在测试/预览沙盒暴露（禁止改动生产 `src/main.ts` 行为）；亦可通过既有预览调试句柄或新增轻量测试挂钩。
- 严禁 mock `useDialogFocusTrap` 本身去测 Focus Trap——必须使用真实浏览器键盘事件 `page.keyboard.press("Tab" / "Shift+Tab" / "Escape")`。

### 5.4 Gate 1 / Gate 2 执行断言
- Gate 1 全绿：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- 核对 `package.json` 与 `manifest.json` 版本均为 `"4.2.5"`。
- 核对 `git diff --name-only` 未触碰 `职业OS/`、`specs/CURRENT.md`、`main` 分支。
