# Tasks 005: `jhua-ui-ux` 三主题双模、签名悬浮交互与 `QA0-01` 根治任务清单

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（**严禁写 `职业OS/`，严禁合并 `main`，本任务完成前勿提前改 `specs/CURRENT.md`**）

## Phase 1 · 纯逻辑底座（主题校验 / TTL 计时器 / 快捷键仲裁）
- [ ] **T-01**（`plugin-developer`）更新 `src/types.ts`：新增 `UiThemePreset`（`"porcelain" | "sage" | "azure"`）与 `normalizeUiThemePreset(raw)`；在 `CareerDrillSettings` 与 `DEFAULT_SETTINGS` 新增 `uiThemePreset: "porcelain"`。
- [ ] **T-02**（`plugin-developer`）新增 `src/ui/dockTimer.ts`：实现 `computeDockAutoCollapseDelayMs(counts)`（运行中 `null` / 全成功 `15000` / 含失败 `30000`）与可注入时钟的 `DockTtlTimer`（支持 `start` / `pause` / `resume` / `cancel`，零 DOM 依赖）。
- [ ] **T-03**（`plugin-developer`）新增 `src/shortcuts.ts`：实现 `isEditableTarget(target)`、`SHORTCUT_DEFINITIONS`（含 `?`、`Ctrl+K/Cmd+K`、`Esc`、`Ctrl+Enter`、`Alt+N`、`Alt+H`、`Alt+1..7`）、`resolveShortcutAction(event, ctx)` 与 Escape 多层浮层仲裁逻辑。

## Phase 2 · 三主题精确令牌、动效原语与 ECharts 实时重绘
- [ ] **T-04**（`plugin-developer`）更新 `styles.css`：
  - 在 `.cd-app` / `.theme-dark .cd-app` / `.dark .cd-app` 作用域内完整写入 `porcelain` / `sage` / `azure` × Light/Dark 精确令牌（对齐 `jhua-ui-ux/references/themes-and-tokens.css` 与 Spec FR-001 表格）；将 `--cd-*` 别名映射到标准令牌（零全局宿主污染）。
  - 添加 `--jhua-ease-out: cubic-bezier(0.22, 1, 0.36, 1)`、`--jhua-ease-pop`、`.jhua-clickable-card`、`.jhua-collapse` / `.jhua-chevron`、`.jhua-popover-in`、`.jhua-dialog-in`、`.jhua-btn-glow-running`（`@property --jhua-glow-angle`）、`.jhua-fab-orb` 三态光晕与 `@media (prefers-reduced-motion: reduce)`。
  - **根治 `QA0-01`**：`.cd-dock` 与 `.cd-dock-pill` 迁至左下角（`left: 16px; bottom: 16px; z-index: 30; width: 308px; max-width: calc(100% - 96px)`）；`.cd-workspace-scroll` 预留 `padding-bottom: 96px`（并在 `.has-dock-open` 展开态动态保证提交按钮零遮挡）。
- [ ] **T-05**（`plugin-developer`）更新 `src/chartOptions.ts`、`src/ui/shared.tsx` 与 `src/ui/EChartBox.tsx`：
  - `chartOptions.ts` 新增 `ChartThemeTokens`、`FALLBACK_CHART_TOKENS`、`readChartThemeTokens(el)`；四类图表 builder 接入动态令牌并保持向后兼容。
  - `shared.tsx` 新增 `useThemeSnapshot()` Hook。
  - `EChartBox.tsx` 增加 `MutationObserver` 同时观察 `body`（`class`, `data-theme`）、`documentElement`（`class`, `data-theme`）与最近 `[data-theme]` 祖先节点，卸装时完整 `disconnect()` + `dispose()`。

## Phase 3 · 签名悬浮组件与工作台接入
- [ ] **T-06**（`plugin-developer`）重构 `src/ui/TaskQueueDock.tsx`：
  - 接入 `DockTtlTimer`（完成自动收起：成功 15s / 失败 30s；`onMouseEnter` / `onFocusCapture` 暂停，`onMouseLeave` 恢复；新任务取消）。
  - 接入 `.jhua-collapse` / `.jhua-chevron` 平滑折叠与 `aria-expanded`、`tabular-nums` 等宽实时秒数、手动 `×` 关闭（`aria-label` + `title`）、重试与清空已完成。
- [ ] **T-07**（`plugin-developer`）新增 `src/ui/AiCoachOrb.tsx`：
  - `48×48px` `.jhua-fab-orb`（`right: 20px; bottom: 20px; z-index: 50`），`is-running` / `has-notice` / `has-notice has-error` 光晕与未读 `tabular-nums` 角标。
  - 展开轻量面板：当前题上下文 chip、默认折叠的「不剧透破题提示」（严禁泄露标杆全文，无核实指标标 `待核实`）、L2 救命缓冲短句速查（安全复制 / 无损插入草稿）、显式 `agy-cli` / `llm-api` 健康检测卡与手动切换按钮（**严禁静默降级**）。
- [ ] **T-08**（`plugin-developer`）新增 `src/ui/ShortcutCheatDialog.tsx`：居中克制弹窗（`.jhua-dialog-in`、`role="dialog"`、`aria-modal="true"`、`Esc` 关闭、焦点记录与归还）。
- [ ] **T-09**（`plugin-developer`）更新 `src/state.ts`、`src/settings.ts`、`src/ui/WorkspaceApp.tsx` 与 `preview/boot.tsx`：
  - 持久化 `uiThemePreset` 与顶栏紧凑主题 pill 切换器（`瓷白` / `暖纸` / `晴空`）+ `?` 快捷键按钮；
  - 挂载 `data-theme`（Obsidian `.cd-app` 与 `preview` 的 `document.documentElement` 同步镜像）；
  - 接线 `AiCoachOrb`、`ShortcutCheatDialog`、全局快捷键监听、以及 `preview/` 的 `__CAREER_DRILL_PREVIEW__` 主题/引擎测试钩子（`agy-cli` 沙盒明确报错零静默降级）。

## Phase 4 · 无障碍审计、自动化测试与双层门禁
- [ ] **T-10**（`plugin-developer`）执行全仓库合规扫描与收口：确认零裸 `<select>`、零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML`、所有纯图标按钮含 `aria-label` + `title`、所有折叠触发器含 `aria-expanded`、所有数字指标使用 `tabular-nums`。
- [ ] **T-11**（`plugin-developer`）新增单元测试 `tests/stage4-ui-upgrade.test.mjs` 并接入 `npm test`，完整覆盖 `DDT-01`～`DDT-18`。
- [ ] **T-12**（`plugin-developer`）扩展 `tests/e2e/preview.e2e.mjs`：
  - 覆盖 3 主题 × 2 模式 × 2 视口 = **12 组合矩阵**；
  - 对每个组合执行精确 `overlapArea === 0` 几何断言（`.cd-dock` vs 提交/追问按钮、`.jhua-fab-orb` vs 提交/追问按钮、`.cd-dock` vs `.jhua-fab-orb`）；
  - 覆盖 `GJ-01`～`GJ-06`（含 ECharts 重绘、TTL 悬停暂停、`AiCoachOrb` 零静默降级、`?` 弹窗聚焦保护、`prefers-reduced-motion: reduce`、0 水平溢出、`0 console.error` / `0 pageerror`、零外网请求）。
- [ ] **T-13**（`plugin-developer`）执行 Gate 1：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- [ ] **T-14**（`adversarial-qa`）执行 Gate 2 六维对抗质检（特别复核 `QA0-01` 在 `1440×900` 与 `1024×768` 的像素重叠值为 `0 px²`、`agy-cli` 零静默降级、6 主题令牌精确度与 Obsidian Vault 只读零漂移）。
- [ ] **T-15**（`candidate-coach`）真实候选人走查：在 `Sage Paper` 暖纸模式通读一道长详答，在 `Azure Lab` 晴空模式查看仪表盘与模拟面试，连按 `?` / `Ctrl+K` / `Alt+H` / `Alt+N` / `Ctrl+Enter` 验证高强度刷题手感丝滑不挡按钮。
