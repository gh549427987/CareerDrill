# Tasks 012: `WorkspaceApp` 模块化拆分、焦点陷阱与跨栏同步执行清单

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **分支**：`feat/v4-studio`（禁止触碰 `main`、`specs/CURRENT.md`、`职业OS/`）

## Task Checklist

- [ ] **T1**：在 `src/types.ts` 导出 `WorkspaceTab` 联合类型；在 `src/state.ts` 增加 `requestedWorkspaceTab: WorkspaceTab | null = null`、`requestWorkspaceTab(tab)` 与 `consumeRequestedWorkspaceTab()`（消费即清空且不触发二次 `notify()`）。
- [ ] **T2**：新增 `src/ui/useDialogFocusTrap.ts`（支持 `Tab`/`Shift+Tab` 循环、零泄漏、空容器保护、`!e.isComposing` 守卫、`Esc` 关闭并 `stopPropagation()`、关闭/卸载时安全归还焦点且 `onClose` ref 化防抖）。
- [ ] **T3**：将 `useDialogFocusTrap` 接入 `src/ui/AnswerDiffPanel.tsx`（含 `dialogRef` + `closeBtnRef` + 移除重复 `Escape` listener）与 `src/ui/ShortcutCheatDialog.tsx`（含 `dialogRef` + `closeBtnRef` + `restoreFocusRef` + 移除重复聚焦 effect）。
- [ ] **T4**：在 `src/ui/SidebarApp.tsx` 将 `.cd-sb-sprint-badge` 的 `onClick` 改为调用 `ctrl.requestWorkspaceTab("studio")` 后再 `handleOpenWorkspace()`；在 `src/ui/WorkspaceApp.tsx` 消费 `requestedWorkspaceTab` 并在 `"studio"` 时平滑滚顶。
- [ ] **T5**：拆出 4 个强类型 Tab 模块（保持 props/testids/aria/样式 100% 等价）：
  - `src/ui/HistoryReviewTab.tsx`（含历史筛选状态与 `allHistory`/`filteredHistory` memo）
  - `src/ui/QuestionBankTab.tsx`（含题库筛选状态；JD 文本与突击包状态保留在 `WorkspaceApp` 透传）
  - `src/ui/AnalyticsTab.tsx`（4 KPI + 4 ECharts + 14 天热力格 + 冲刺横幅）
  - `src/ui/FactInboxTab.tsx`（待审经验池 + 手动录入表单 + 校准规则清单）
- [ ] **T6**：拆出 `src/ui/StudioTab.tsx`（必要时含 `src/ui/StudioFloatingControls.tsx` 承载悬浮切题条与左侧 MOC 胶囊），验证 `src/ui/WorkspaceApp.tsx` 总行数严格 **`< 1,000` 行**。
- [ ] **T7**：更新 `package.json` 与 `manifest.json` 的 `"version"` 为 `"4.2.5"`。
- [ ] **T8**：补充单元测试（建议 `tests/stage11-refactor-and-focus-trap.test.mjs` 或并入 `package.json` `"test"` 脚本）：
  - `ctrl.requestWorkspaceTab` / `consumeRequestedWorkspaceTab` 幂等清理与非法值守卫。
  - `src/ui/WorkspaceApp.tsx` 行数 `< 1000` 静态断言。
  - 验证拆分后的 6 个新模块文件存在且不含 `dangerouslySetInnerHTML`。
- [ ] **T9**：补充 E2E 断言（`tests/e2e/preview.e2e.mjs`）：
  - `ShortcutCheatDialog` 连续 `Tab` / `Shift+Tab` 零泄漏 + `Esc` 归还触发按钮。
  - `AnswerDiffPanel` 连续 `Tab` / `Shift+Tab` 零泄漏 + `Esc` 归还触发按钮。
  - 跨栏冲刺徽章 `.cd-sb-sprint-badge` → `"studio"` Tab 激活且 `requestedWorkspaceTab` 已被清空。
  - 已有 `WorkspaceApp` 常驻 `"analytics"` 时调用 `ctrl.requestWorkspaceTab("studio")` 即时切换且之后手动切去 `"bank"` 不被回拉。
  - 既有全部 E2E 用例零回归。
- [ ] **T10**：执行 Gate 1 全量验证并记录结果：
  - `npm run typecheck`
  - `npm run build`
  - `npm run build:preview`
  - `npm test`
  - `npm run test:e2e`
- [ ] **T11**：确认 `git status` 未触碰 `职业OS/`、`specs/CURRENT.md` 或 `main`，移交 `adversarial-qa` 执行 Gate 2 质检。
