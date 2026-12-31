# Tasks 008: 投前 48h · 目标 JD 定向突击包与 Stage 6 A11y / 健壮性收口

- **关联**：[spec.md](./spec.md) · [plan.md](./plan.md)
- **分支**：`feat/v4-studio`

---

## Task 1：共享纯函数导出（零逻辑变化）
- [ ] `src/projectAmmoParser.ts`：导出 `tokenMatchesText`、`normalizeTrackCode`、`extractCardMatchTokens`。
- [ ] `src/dailySprint.ts`：提取并导出 `fnv1aHash(input: string): number`，`hashDateSeed` 内部直接复用。

## Task 2：关闭 Stage 6 4 项 `MINOR` + 草稿保护
- [ ] `QA6-01`（`src/ui/DailySprintCard.tsx`）：冲刺胶囊改用 `<div role="listitem">` 包裹普通 `<button type="button">`，移除按钮上的 `role="listitem"`。
- [ ] `QA6-02`（`src/state.ts`）：`getDailySprintPack` 中 `bankSig` 改为覆盖全部 `question.id` + `ammoCard.id` + `tier` + `doNotCite` 的全量 FNV-1a 哈希。
- [ ] `QA6-03`（`src/ui/MockInterviewTab.tsx`）：为全部 4 个 `.cd-mock-kpi-val` 补齐 `cd-tabular`。
- [ ] `QA6-04`（`src/ui/SidebarApp.tsx`）：错误横幅条件改为 `slot.status === "error"`，增加空 `errorMessage` 兜底文案 + 内联 `切换评分通道` 按钮（调用 `ctrl.toggleEngine()`）。
- [ ] **草稿保护**（`src/state.ts`）：实现 `makeSlotPreservingDraft`，在 `startDailySprintSession` 与 `loadQuestionsForRemediation` 中保留重叠题的非空 `draft` / `followUpDraft` 并提示保留题数。

## Task 3：纯确定性 JD 匹配引擎（`src/jdPrep.ts`）
- [ ] 定义 `JD_MAX_LENGTH = 20000`、`JD_PRESETS`（`Track B · XR / AI 眼镜测开`、`Track D · AI Agent 评测与安全`）。
- [ ] 实现 `buildJdPrepPack(input)`：赛道权重计算、词边界安全去重关键词、8 题定向精选（匹配题内 `Red → Yellow → Unseen → Green`，不足/0 命中诚实回退）、Top 3 非 `doNotCite` 弹药（硬过滤）、2 句匹配 L2 开场/缓冲句。
- [ ] 实现 `formatJdPrepMarkdown(pack)`：纯文本 Markdown 备战清单导出，标注 `待核实` 与回退说明。

## Task 4：`JdPrepPanel.tsx` UI 与 `WorkspaceApp.tsx` 极小接线
- [ ] 新建 `src/ui/JdPrepPanel.tsx`：可折叠面板、2 个预设按钮、JD 粘贴 `<textarea>`（含 `aria-label` 与字符计数）、Track 权重 / 关键词 / 8 题 / Top 3 弹药 / 2 句 L2 预览。
- [ ] 实现双按钮：`一键装入精练台开刷 (N 题)`（草稿安全 + 跳 `studio`）与 `复制 48h 备战清单 Markdown`（`copyTextSafely` + `role="status"`/`role="alert"` + 卸载 `clearTimeout`）。
- [ ] `src/ui/WorkspaceApp.tsx`：在 `tab === "bank"` 顶部挂载 `<JdPrepPanel />`。
- [ ] `styles.css`：补齐 `.cd-jd-*` 紧凑样式，兼容 `porcelain` / `sage` / `azure` 明暗双主题与 `1024px` 视口。

## Task 5：单测 + E2E + Gate 1
- [ ] 新增 `tests/stage7-jd-prep-and-a11y.test.mjs`，覆盖 `DDT-01`～`DDT-10`。
- [ ] 新增 `tests/e2e/stage7-jd-prep-and-a11y.e2e.mjs`，覆盖 `GJ-01`～`GJ-03`、双视口双主题、`SidebarApp` 空错误兜底与 `切换评分通道`、复制成功/失败双态。
- [ ] 检查既有 E2E 中若有针对 `button[role="listitem"]` 的旧选择器则同步适配为真实 `listitem > button` 断言。
- [ ] 运行 Gate 1 全部命令：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- [ ] 核对只读真源 `职业OS/` 未被改动后，交由 `adversarial-qa` 执行 Gate 2，再交由 `candidate-coach` 走查。
