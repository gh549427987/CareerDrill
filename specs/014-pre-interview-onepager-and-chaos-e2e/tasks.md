# Tasks 014: 考前 10 分钟「黄金一页纸速览卡」与全量混沌压力 E2E

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **目标版本**：`4.4.0`（分支：`feat/v4-studio`）
- **状态图例**：`[ ]` 待办 / `[-]` 进行中 / `[x]` 已完成

---

## 任务清单（按执行顺序）

### T1 — 升级 `src/cheatSheet.ts` 纯函数聚合引擎
- [ ] 保留 `OralFrameworkCard` 与 `ORAL_FRAMEWORK_CARDS` 100% 不变。
- [ ] 新增类型 `CheatSheetRedPitfall`、`CheatSheetAmmoMetric`、`CheatSheetBufferLine`、`CheatSheetSoftRule`、`PreInterviewCheatSheet`、`BuildCheatSheetInput`。
- [ ] 实现 `buildPreInterviewCheatSheet(input)`：
  - 红题避坑 ≤ 5（过滤孤儿进度、`lastScore` 升序、`attemptsCount` 降序、`questionId` 升序、文本安全截断）；
  - Top S 级非 `doNotCite` 弹药 ≤ 5（白名单前置过滤、`!hasUnverified` 优先、`commercial` 优先、保留 `unverifiedFlags` 并统计 `excludedDoNotCiteCount`）；
  - 5 句 L2 救命缓冲（优先 vault 非空行，回退/补齐 `BUILTIN_L2_BUFFER_LINES`）；
  - 生效 `softRules`（过滤空白 `point`、`global` 优先于 `question`）。
- [ ] 实现 `formatCheatSheetMarkdown(sheet)`（纯 Markdown 导出、含 `待核实` 与拦截计数、无 HTML 脚本）。

### T2 — 编写单元测试 `tests/stage13.test.mjs`
- [ ] 覆盖 happy path：红题 ≤ 5 排序、S 级白名单过滤、5 句 L2 缓冲、`softRules` 排序、Markdown 导出结构。
- [ ] 覆盖边界用例：全空输入、孤儿进度键、空白 `softRules`、2,000 字超长截断、`doNotCite: true` 强排防泄漏反向断言、`hasUnverified` 显式标记。
- [ ] 将 `tests/stage13.test.mjs` 加入 `package.json` 的 `"test"` 脚本并验证全绿。

### T3 — 补齐 `Esc` 分层与构建 `src/ui/CheatSheetModal.tsx`
- [ ] 核实 `src/ui/useDialogFocusTrap.ts` 是否已就绪（未就绪则按 Spec 012 契约落地）。
- [ ] 在 `src/shortcuts.ts` 的 `ShortcutContext` 中增加 `cheatSheetDialogOpen?: boolean`，确保 `Esc` 优先关闭最顶层一页纸弹窗。
- [ ] 新建 `src/ui/CheatSheetModal.tsx`：
  - `role="dialog"`, `aria-modal="true"`, `data-testid="cheat-sheet-modal"`, `aria-labelledby`；
  - 2×2 紧凑布局 + `tabular-nums` + 3 套主题 × Light/Dark 令牌适配 + `待核实` 徽章；
  - 接入 `useDialogFocusTrap`（`Tab` / `Shift+Tab` 循环 + `Esc` 关闭 + 焦点归还）；
  - 一键 `复制 Markdown` + 单句 L2 复制均走 `copyTextSafely`，零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML`。
- [ ] 更新 `styles.css` 添加 `.cd-cheatsheet-*` 响应式与主题令牌样式。

### T4 — 挂载触发入口到 `OralFrameworkDrawer.tsx` 与主工作台
- [ ] `src/ui/OralFrameworkDrawer.tsx` 增加可选 `onOpenCheatSheet` prop 与「考前一页纸」按钮。
- [ ] `src/ui/WorkspaceApp.tsx`（及若已拆分的 `src/ui/StudioTab.tsx`）新增「考前速览」直达按钮、`cheatSheetOpen` 状态、`cheatSheetBtnRef` 焦点归还与 `<CheatSheetModal />` 挂载。
- [ ] 核实 `preview.e2e.mjs` 既有断言与焦点归还零回归。

### T5 — 编写混沌压力与模糊测试 `tests/e2e/chaos-monkey.e2e.mjs`
- [ ] 实现确定性 PRNG（Mulberry32，支持 `CHAOS_SEED` 环境变量复现）。
- [ ] 覆盖全 7 Tab（`studio` / `english` / `mock` / `history` / `bank` / `analytics` / `inbox`）、Workspace & Sidebar 双视图、全 6 主题变体（`porcelain` / `sage` / `azure` × `light` / `dark`）。
- [ ] 覆盖高频快捷键轰炸与 `<textarea>` 内按 `?` 不误弹保护。
- [ ] 覆盖 `slow` / `error` / `normal` mock 模式翻转与飞行中切 Tab。
- [ ] 覆盖 `ShortcutCheatDialog`、`CheatSheetModal`、`AiCoachOrb`（及可用时 `AnswerDiffPanel`）的 `Tab`/`Shift+Tab` 焦点陷阱与 `Esc` 归还。
- [ ] 实现四条硬断言：`0 console.error`、`0 pageerror`、`0` 原生 `alert/confirm/prompt`、`0` 泄漏 Canvas（离开 `analytics` 后归零且在页内 ≤ 4）、`0` `职业OS` SHA-256 字节漂移（离线环境显式 `SKIP`）。
- [ ] 在 `package.json` 添加 `"test:chaos": "node tests/e2e/chaos-monkey.e2e.mjs"`。

### T6 — 版本号升级与 Gate 1 / Gate 2 验收
- [ ] 在 `feat/v4-studio` 分支更新 `package.json` 与 `manifest.json` `"version"` 为 `"4.4.0"`。
- [ ] 静态安全扫描确认 `src/cheatSheet.ts` 与 `src/ui/CheatSheetModal.tsx` 无 `dangerouslySetInnerHTML`、`alert(`、`confirm(`、`prompt(`。
- [ ] 执行 Gate 1 全绿：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`、`npm run test:chaos`。
- [ ] 确认 `git diff --name-only` 未触碰 `职业OS/`、`specs/CURRENT.md`、`main` 分支。
- [ ] 移交 `adversarial-qa` 执行 Gate 2（6 维对抗质检），通过后按需热部署。
