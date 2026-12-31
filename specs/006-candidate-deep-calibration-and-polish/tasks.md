# Tasks 006: 候选人深度校准、`SidebarApp` v4.0 双视图对齐与性能基准任务清单

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（**前置条件：Stage 4 `005` 已完成；严禁写 `职业OS/`，严禁合并 `main`，协调者未指示前勿改 `specs/CURRENT.md`**）

## Phase 1 · 纯逻辑与打磨底层（Diff 配对 + L2 错位修复）
- [ ] **T-01**（`plugin-developer`）更新 `src/answerDiff.ts`：抽出共享 `pickBaselineAttempt`，新增并导出纯函数 `selectBestDiffPair(attempts)`（红题/最低分基线 vs 最高分目标，含乱序/全同分/空数组/单条安全边界）。
- [ ] **T-02**（`plugin-developer`）更新 `src/englishL2Coach.ts`：`L2CueCardData` 新增 `zhHintsAligned` 与 `standaloneZhHooks`；在 `extractL2CueCards` 中当 `sentences.length !== rawHooks.length` 时停止 1:1 错配 `zhHint`，改为提供清洗后的 `standaloneZhHooks`（保持均衡数据与兜底分支向后兼容）。

## Phase 2 · UI 打磨收口（`AnswerDiffPanel` & `EnglishL2Tab`）
- [ ] **T-03**（`plugin-developer`）更新 `src/ui/AnswerDiffPanel.tsx` 与 `styles.css`：
  - `split` 左右对照模式消费 `diff.textDiff.segments` 做纯 React 安全行内高亮（左列 `equal+del`，右列 `equal+add`，带 `−` / `+` 前缀与 `aria-label`，零 `dangerouslySetInnerHTML`）；
  - 新增快捷预设按钮「红题基线 vs 历史最高」（基于 `selectBestDiffPair`）；
  - 补充 `role="note"` 精确对比微文案（说明近义改写可能同时触发「已补漏点」与「新增漏点」）；
  - 微调合并视图相邻 `.cd-diff-seg-del` / `.cd-diff-seg-add` 间距。
- [ ] **T-04**（`plugin-developer`）更新 `src/ui/EnglishL2Tab.tsx` 与 `styles.css`：当 `!cueData.zhHintsAligned && cueData.standaloneZhHooks` 时，在 `双语拆句对照` 内渲染独立对照条 `[data-testid="l2-standalone-zh-hooks"]`（显式显示英文句数与中文抓手条数，含 `核心结论` 与编号 `实战抓手` 列表，并随 `SmoothCollapse` 收起不剧透）。

## Phase 3 · `SidebarApp.tsx` v4.0 双视图对齐与 `preview/` 视图切换
- [ ] **T-05**（`plugin-developer`）更新 `src/ui/shared.tsx`（`StopwatchPill`）：数字启用 `cd-tabular`，暂停/开始与重置图标按钮补齐中文 `aria-label` 与 `title`。
- [ ] **T-06**（`plugin-developer`）升级 `src/ui/SidebarApp.tsx` 与 `styles.css`：
  - 根容器 `.cd-app.cd-sidebar` 接入 `data-theme={preset}`（复用 Stage 4 `useThemeSnapshot()` / `normalizeUiThemePreset`）；
  - 接入 `BlindHintCollapse`（`SmoothCollapse` 非剧透口诀与 L2 救命缓冲句，切题自动收起）；
  - 新增紧凑 `SidebarTakeawayStrip`（`coreConclusion` + `pitfallGuard`，未提交时通过 `SmoothCollapse` 内联二次确认门禁解锁并同步调用 `ctrl.markSlotNonBlindRevealed`，无 `guide` 时展示诚实空态文案，零 `window.confirm`）；
  - 增加 `tabular-nums` 节奏徽章（`冲刺` / `黄金 30–60s` / `收口提醒` + 目标时长）；
  - 新增可选 `onOpenWorkspace` prop；全量补齐按钮/输入框 `aria-label` 与 `title`，确保零 `<select>` 与 `360px`/`380px` 零水平溢出。
- [ ] **T-07**（`plugin-developer`）更新 `preview/boot.tsx` 与 `preview/preview.css`：
  - 顶栏新增紧凑 `大屏主工作台 / 右侧精练快栏` 切换器（`role="group"`, `aria-pressed`）；
  - 窄栏模拟框 `.preview-sidebar-frame`（`380px`）挂载 `<SidebarApp ctrl={plugin.controller} onOpenWorkspace={() => setViewMode("workspace")} />`；
  - 暴露 `__CAREER_DRILL_PREVIEW__.setViewMode` / `getViewMode` 测试钩子。

## Phase 4 · 500/100 合成性能基准、清理验证与双层门禁
- [ ] **T-08**（`plugin-developer`）新增 `tests/stage5-perf.test.mjs`（并视情况接入 `package.json` `npm test`）：
  - 构造确定性 `100` 题 / `500` 条作答 / `12` 张项目弹药合成数据集；
  - 预热后测试并打印 `flattenDrillHistory`、`buildWeeklyReport`、`chartOptions`、`answerDiff`（含 `selectDefaultDiffPair` + `selectBestDiffPair` + `compareAttempts`）与 `rankProjectAmmoForQuestion`（×100 题）耗时，断言总计算 `< 100ms` 且零 `NaN`；
  - 覆盖 `DDT-01`～`DDT-13`（含 `Q-087` 6v5 错位 vs 3v3 均衡、`selectBestDiffPair` 边界、`split` 文本还原不变式与 XSS 防护）；
  - 静态验证 `EChartBox.tsx`（`ResizeObserver.disconnect` / `MutationObserver.disconnect` / `chart.dispose`）、`shared.tsx`（`obs.disconnect`）与 `EnglishL2Tab.tsx`（`clearTimeout`）清理契约。
- [ ] **T-09**（`plugin-developer`）扩展 `tests/e2e/preview.e2e.mjs`：
  - 验证 `GJ-01`～`GJ-04` 与 `GJ-06`（双视图切换、`SidebarApp` 6 主题状态 / 盲答提示 / 非盲答内联确认 / 窄栏零溢出、`AnswerDiffPanel` `split` 高亮与历史最高预设、`EnglishL2Tab` 独立抓手条、5 轮视图切换后无残留 `<canvas>` 与零 `ResizeObserver loop` / 零 `console.error` / 零 `pageerror` / 零外网请求）。
- [ ] **T-10**（`plugin-developer`）执行 Gate 1：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- [ ] **T-11**（`adversarial-qa`）执行 Gate 2 六维对抗质检：复核 `CareerDrillWorkspaceView` 与 `CareerDrillSidebarView` 双视图一致性、`split` 高亮原文还原、`Q-087` 6v5 零错配、`stage5-perf` `< 100ms` 实测数据、及 `职业OS/` 只读零漂移。
- [ ] **T-12**（`candidate-coach`）发版前候选人终审走查：在 `380px` 右侧精练快栏连刷 3 题体验盲答提示 → 节奏控时 → 提交后 `Spoken Master Takeaway` 复盘，切回大屏验证红转绿 `split` 对照与 L2 独立抓手条手感。
