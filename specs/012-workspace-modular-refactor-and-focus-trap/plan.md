# Plan 012: `WorkspaceApp` 模块化拆分、焦点陷阱与跨栏同步实施计划

- **对应 Spec**：[spec.md](./spec.md)
- **分支与版本**：`feat/v4-studio` → 目标版本 `4.2.5`

## 1. `WorkspaceApp.tsx` 行数拆解预算表

基于当前 `src/ui/WorkspaceApp.tsx` 实测 `2,382` 行：

| 目标模块 | 迁入原文件区块（实测行号） | 预计迁出 | 预计新文件行数 |
| --- | --- | --- | --- |
| `src/ui/HistoryReviewTab.tsx` | `180–188`（状态）+ `697–727`（memo）+ `1402–1643`（JSX） | `~280` 行 | `~290–330` 行 |
| `src/ui/QuestionBankTab.tsx` | `159–162`（筛选状态）+ `284–302`（memo）+ `1645–1813`（JSX） | `~195` 行 | `~220–260` 行 |
| `src/ui/AnalyticsTab.tsx` | `1815–1999`（JSX）+ 图表构建函数 import | `~195` 行 | `~210–250` 行 |
| `src/ui/FactInboxTab.tsx` | `136–141`（常量）+ `190–198`（表单状态）+ `2001–2207`（JSX） | `~225` 行 | `~240–280` 行 |
| `src/ui/StudioTab.tsx` | `861–1386`（JSX） | `~526` 行 | `~540–580` 行 |
| `src/ui/StudioFloatingControls.tsx`（按需） | `2211–2328`（悬浮切题条 + 左侧 MOC） | `~118` 行 | `~130–160` 行 |
| **清理冗余 import + 新增 JSX 装配标签** | — | 净减 `~10` 行 | — |
| **拆分后 `WorkspaceApp.tsx`** | 顶栏、主题/快捷键、滚动监听、弹窗挂载、Tab 路由 | 合计减 `~1,550` 行 | **`~830–930` 行（`< 1,000`）** |

> 关键设计原则：
> - **状态下沉最小化**：`jdPanelOpen`、`jdText`、`jdActivePresetId` 保持在 `WorkspaceApp.tsx`（确保跨 Tab 往返保真）；`stats` 与 `sections` 保留在 `WorkspaceApp.tsx` 供顶栏、Studio 与 Analytics 复用。
> - **DOM 结构零变化**：迁移 JSX 时不改变任何 DOM 层级、CSS 类名、`data-testid`、`aria-*` 或文案。

## 2. 接口契约设计

### 2.1 `WorkspaceTab` 统一类型
在 `src/types.ts` 新增（避免 `state.ts` 反向依赖 `src/ui/*`）：
```ts
export type WorkspaceTab =
  | "studio"
  | "english"
  | "mock"
  | "history"
  | "bank"
  | "analytics"
  | "inbox";
```
`WorkspaceApp.tsx` 直接 `type MainTab = WorkspaceTab`（或直接复用 `WorkspaceTab`）。

### 2.2 `src/ui/useDialogFocusTrap.ts`
- **无外部依赖**，纯 React hooks（`useEffect`, `useRef`）。
- 使用 `FOCUSABLE_SELECTOR` 查询容器内元素，并用 `isVisibleFocusable(el)` 过滤 `offsetParent === null`（允许 `getComputedStyle(el).position === "fixed"` 或祖先含 `fixed`）。
- 仅在 `open === true` 时绑定 `window.addEventListener("keydown", onKeyDown, true)`（捕获阶段优先处理弹窗 `Escape` / `Tab`，避免与背景层冲突）。
- 内部维护 `prevFocusedRef`：
  - `open` 由 `false → true` 时捕获 `document.activeElement` 并 `setTimeout(..., 0)` 聚焦目标元素。
  - `open` 由 `true → false`（或组件卸载）时尝试归还到 `prevFocusedRef.current ?? restoreFocusRef?.current`（校验 `el.isConnected`）。
- `onClose` 通过 `onCloseRef` 持有最新引用，避免父组件传入内联箭头函数导致 `useEffect` 反复解绑/重绑及误重置焦点。

### 2.3 `src/ui/AnswerDiffPanel.tsx` 与 `src/ui/ShortcutCheatDialog.tsx`
- `AnswerDiffPanel.tsx`：
  - 新增 `dialogRef = useRef<HTMLDivElement | null>(null)` 与 `closeBtnRef = useRef<HTMLButtonElement | null>(null)`。
  - 调用 `useDialogFocusTrap({ open, containerRef: dialogRef, initialFocusRef: closeBtnRef, onClose })`。
  - 删除原有的 `Escape` `useEffect`（由 Hook 统一托管）。
- `ShortcutCheatDialog.tsx`：
  - 新增 `dialogRef = useRef<HTMLDivElement | null>(null)`。
  - 调用 `useDialogFocusTrap({ open, containerRef: dialogRef, initialFocusRef: closeBtnRef, restoreFocusRef, onClose })`。
  - 删除原有的手动焦点捕获/归还 `useEffect`。

### 2.4 跨栏同步 `ctrl.requestedWorkspaceTab`
- `src/state.ts`：
  - `requestedWorkspaceTab: WorkspaceTab | null = null;`
  - `requestWorkspaceTab(tab: WorkspaceTab): void` → 赋值 + `this.notify()`
  - `consumeRequestedWorkspaceTab(): WorkspaceTab | null` → 读取、校验合法性、置 `null`（不调用 `notify()`）、返回。
- `src/ui/SidebarApp.tsx`：
  - `handleOpenSprintWorkspace()` → 先 `ctrl.requestWorkspaceTab("studio")` 再 `handleOpenWorkspace()`。
- `src/ui/WorkspaceApp.tsx`：
  - `useEffect` 检测 `ctrl.requestedWorkspaceTab`，消费后 `setTab(req)` 并在 `"studio"` 时平滑回顶。

## 3. 风险与回退方案

| 风险 | 应对措施 |
| --- | --- |
| `AnswerDiffPanel` 内含 `CustomSelect` 下拉弹层，焦点可能瞬移 | `CustomSelect` 渲染在 `.cd-diff-dialog` DOM 内部时天然被 `contains()` 覆盖；若为 Portal，需确保 Tab 测试覆盖关闭后回环行为并逐项验收 |
| `onClose` 内联函数导致 Hook 频繁重跑 | 用 `useRef` 存 `onClose`，effect 依赖仅保留 `[open, containerRef, initialFocusRef, restoreFocusRef]` |
| `WorkspaceApp.tsx` 拆完 4 个 Tab 后仍 `> 1,000` 行 | 已在计划中强制纳入 `StudioTab.tsx`（+ 按需 `StudioFloatingControls.tsx`），并在测试中加入 `< 1000` 行断言 |
| `ShortcutCheatDialog` 与 `AnswerDiffPanel` 同时与 `WorkspaceApp` 的全局 `Escape` 监听器竞争 | Hook 在捕获阶段拦截 `Escape` 并 `stopPropagation()`，且在 `AnswerDiffPanel` / `ShortcutCheatDialog` 已打开时不会穿透关闭下层 `AiCoachOrb` |

## 4. 验证顺序
1. 新增 `src/ui/useDialogFocusTrap.ts` 与 `WorkspaceTab` 类型。
2. 先完成 `SidebarApp` ↔ `ctrl.requestedWorkspaceTab` ↔ `WorkspaceApp` 跨栏同步与两个弹窗 Focus Trap 接线。
3. 依次抽离 `AnalyticsTab` → `FactInboxTab` → `QuestionBankTab` → `HistoryReviewTab` → `StudioTab`（+ 按需 `StudioFloatingControls`）。
4. 升级 `package.json` 与 `manifest.json` 到 `4.2.5`。
5. 补齐单测与 E2E（含 `WorkspaceApp.tsx < 1000` 行、焦点陷阱 `Tab`/`Shift+Tab`/`Esc` 与归还、跨栏冲刺徽章同步）。
6. 跑满 Gate 1（`typecheck`, `build`, `build:preview`, `test`, `test:e2e`）→ 移交 `adversarial-qa` Gate 2。
