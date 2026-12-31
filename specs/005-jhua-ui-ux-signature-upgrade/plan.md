# Plan 005: `jhua-ui-ux` 三主题双模、签名悬浮交互与 `QA0-01` 根治技术方案

- **对应 Spec**：[spec.md](./spec.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写入 `职业OS/`）
- **最小改动原则**：复用既有 React 18 / `lucide-react` / `echarts` / `primitives.tsx` 体系，不引入外部组件库、不依赖 Google Fonts CDN。

## 1. 模块与文件改动边界

### 新增文件
| 文件 | 职责 | 纯度 / 依赖 |
| --- | --- | --- |
| `src/shortcuts.ts` | `isEditableTarget`、`resolveShortcutAction`、`SHORTCUT_DEFINITIONS` 快捷键表、浮层 Escape 层级仲裁 | 纯函数，零 DOM 副作用（方便 Node 单测） |
| `src/ui/AiCoachOrb.tsx` | 右下角 48×48 `.jhua-fab-orb` + 轻量教练浮窗（当前题上下文、不剧透提示、L2 救命短句一键复制/插入、显式 `agy-cli`/`llm-api` 健康卡与手动切换） | React UI，复用 `SpokenGuideBundle` 与 `engine.ts` |
| `src/ui/ShortcutCheatDialog.tsx` | `?` 快捷键速查居中弹窗（`jhua-dialog-in`、`role="dialog"`、`Esc` 关闭、焦点归还） | React UI |
| `src/ui/dockTimer.ts` | `computeDockAutoCollapseDelayMs` 与可注入时钟的 `DockTtlTimer`（15s/30s、悬停暂停、新任务取消） | 纯 TS 状态计时器，可被 Node 单测精确假时钟校验 |
| `tests/stage4-ui-upgrade.test.mjs` | 覆盖 `DDT-01`～`DDT-18`（主题校验、色板回退、TTL 假时钟、快捷键判定、不剧透提示与 XSS 安全性、图表 token） | Node `--test` |

### 最小化修改文件
| 文件 | 改动内容 |
| --- | --- |
| `src/types.ts` | 新增 `UiThemePreset`、`normalizeUiThemePreset`；`CareerDrillSettings` 与 `DEFAULT_SETTINGS` 增加 `uiThemePreset: "porcelain"` |
| `src/state.ts` | 增加 `setThemePreset(preset)`、`setEngineModeExplicit(mode)`、`unreadDoneTaskCount` / `markTaskNoticesRead()`、以及供 `AiCoachOrb` 调用的不剧透提示与 L2 短句插入回调 |
| `src/settings.ts` | 设置页补充 `界面主题预设`（`porcelain`/`sage`/`azure`）同步项 |
| `src/chartOptions.ts` | 新增 `ChartThemeTokens`、`FALLBACK_CHART_TOKENS`、`readChartThemeTokens(el)`；四类图表 builder 支持传入可选 `tokens` 并保留 `(..., isDark)` 向后兼容 |
| `src/ui/EChartBox.tsx` | 挂载 `MutationObserver` 同时监听 `body`、`documentElement` 与最近 `[data-theme]` 祖先的 `class` 与 `data-theme`，通知重绘或透传实时 `themeKey` |
| `src/ui/shared.tsx` | 新增 `useThemeSnapshot()` Hook（同时返回 `{ isDark, preset, tokenSignature }`），供 `WorkspaceApp` 与 `EChartBox` 共享响应式主题变化 |
| `src/ui/TaskQueueDock.tsx` | 左下角重定位、`.jhua-collapse` 平滑折叠、`DockTtlTimer`（成功 15s / 失败 30s，悬停/聚焦暂停）、每秒刷新的 `tabular-nums` 等宽耗时、`×` 关闭按钮与 `aria-label` / `aria-expanded` |
| `src/ui/WorkspaceApp.tsx` | 根容器 `.cd-app` 挂载 `data-theme={preset}`；顶栏添加紧凑主题 pill 切换器与 `?` 按钮；接入全局快捷键监听、`AiCoachOrb`、`ShortcutCheatDialog`；确保底部 `pb-24` (`96px`) |
| `styles.css` | 注入 `porcelain`/`sage`/`azure` × Light/Dark 完整精确令牌（作用域限定 `.cd-app`）；将既有 `--cd-*` 别名映射到标准令牌；补齐 `.jhua-clickable-card`、`.jhua-collapse`、`.jhua-chevron`、`.jhua-popover-in`、`.jhua-dialog-in`、`.jhua-btn-glow-running`、`.jhua-fab-orb` 与 `@media (prefers-reduced-motion: reduce)`；迁移 `.cd-dock` / `.cd-dock-pill` 至左下角 `left: 16px; bottom: 16px; z-index: 30; width: 308px; max-width: calc(100% - 96px)`；`.cd-workspace-scroll` `padding-bottom: 96px` |
| `preview/boot.tsx` | 同步 `data-theme` 至 `document.documentElement` 与 `.dark`/`.theme-dark` 类；在 `__CAREER_DRILL_PREVIEW__` 暴露 `setThemePreset`、`getThemePreset`、`setEngineMode`；保证 `agy-cli` 健康检测在沙盒显式报错、零静默降级 |
| `tests/e2e/preview.e2e.mjs` | 新增 Stage 4 12 组合矩阵（3 主题 × 2 模式 × 2 视口）精确 `overlapArea === 0` 断言、TTL 悬停暂停、`AiCoachOrb`、`ShortcutCheatDialog`、`prefers-reduced-motion`、无障碍扫描 |

## 2. 关键技术设计决策

### 2.1 Scoped CSS 变量防污染策略（Obsidian 插件兼容性）
- **决策**：所有三主题令牌定义在 `.cd-app[data-theme="porcelain|sage|azure"]`（默认 `.cd-app` 即 `porcelain`），暗色覆盖使用 `.theme-dark .cd-app[data-theme="..."]` 与 `.dark .cd-app[data-theme="..."]` 联合选择器。
- **独立预览兼容**：`preview/boot.tsx` 同步维护 `document.body.classList`（`theme-light` / `theme-dark`）与 `document.documentElement.dataset.theme`。
- **原因**：Obsidian 同时加载多个插件，绝不能改写全局 `:root` / `body` 背景造成宿主串色；联合选择器确保在 Obsidian 和独立浏览器沙盒均 100% 精准生效。

### 2.2 根治 `QA0-01` 的双保险布局模型
1. **水平分槽**：
   - 左下角：`TaskQueueDock`（`.cd-dock` / `.cd-dock-pill`）固定 `left: 16px; bottom: 16px; z-index: 30; width: 308px; max-width: calc(100% - 96px)`。
   - 右下角：`AiCoachOrb`（`.jhua-fab-orb`）固定 `right: 20px; bottom: 20px; z-index: 50; width: 48px; height: 48px`。
   - 最小安全间隙：在 `1024px` 视口下，左右两组件间空白 `>= 1024 - 16 - 308 - 48 - 20 = 632px`；即便极限窄屏 `<= 400px`，`max-width: calc(100% - 96px)` 也保证永不相撞。
2. **垂直避让**：
   - `.cd-workspace-scroll` 底部固定预留 `padding-bottom: 96px`（大于 `orb` 高度 `48px + 20px = 68px` 并留出 `28px` 呼吸空间），确保滚动至页底后所有提交按钮与追问按钮全部上移至 `y < viewportHeight - 96px`，与左右两个浮层物理分离，**实现 `overlapArea === 0 px²`**。
   - 注意：若在 `1440×900` 未滚动状态下测试按钮位于视口底边上方（比如刚进页面表单较短或滚动条可滚动到页底），验收脚本和真实交互都以「滚动到按钮可见/页底」时按钮完全无遮挡为准；同时若页面短到无可滚动区域，`padding-bottom: 96px` 依然保证内容末行与视口底边距离 `>= 96px`！若表单刚好撑满 900px，把提交按钮置于滚动内容流末尾 + `pb-24` 会确保滚动到底后 `bottom <= 804px`，避开 `y >= 832px` 的悬浮球与 `y >= 760px`（展开态）的任务卡区域——等等，**绝妙的边界提醒！**
   - **关键几何校核**：若 `.cd-dock` 展开态高度可达 `220px`（例如 `y: 664..884` at `900px`），而底部提交按钮处于左侧或宽屏居中区域时，只靠 `padding-bottom: 96px` 可能在展开多条任务时压到按钮左侧！因此必须在实现中同时保证：
     - **A**：提交操作栏 `justify-content: flex-end` 或置于卡片内右侧区域（远离左下角 `left: 16..324px`），且在 `.cd-dock` 展开态出现时，为 `.cd-dock` 保持紧凑高度（`max-height: 260px`）并在有活跃 `.cd-dock` 时给 `.cd-workspace-scroll` 动态附加类 `.has-dock-open`（提供额外 `padding-bottom` 或右侧错位），确保 **哪怕 `.cd-dock` 展开 1–2 条任务且用户滚动到底部，两个提交按钮的包围盒与 `.cd-dock` 和 `.jhua-fab-orb` 的交集面积也严格为 `0 px²`！**

### 2.3 ECharts 双重监听防闪烁机制
- `useThemeSnapshot(hostRef)` 在 `WorkspaceApp` 内监听 `document.body`、`document.documentElement` 与 `.cd-app` 的 `class` / `data-theme` 属性变化。
- 切换主题时，React 先更新 `data-theme` 属性 → `MutationObserver` 回调下一微任务读取最新 `getComputedStyle(host)` 的 `--*` 变量 → 更新 `chartTokens` → `buildXxxOption(data, isDark, chartTokens)` 生成新 option → `EChartBox` 执行 `chart.setOption(option, { notMerge: true })`。
- `EChartBox` 本身也保留独立 `MutationObserver`（监听 `body.theme-dark` 与 `data-theme`）以触发可选 `onThemeChange` 与兜底重绘，保证即使被其他组件单独挂载也符合契约。

### 2.4 `AiCoachOrb` 引擎健康检查与零静默降级
- 健康检测函数 `inspectEngineHealth(settings)` 返回：
  ```ts
  export interface EngineHealthStatus {
    mode: EngineMode;
    healthy: boolean;
    badgeLabel: string; // "可用" | "不可用" | "待配置"
    reason?: string;
    fixHint?: string;
    canSwitchTo: EngineMode;
    switchLabel: string;
  }
  ```
- **桌面插件**：`engineMode === "agy-cli"` 时调用 `detectAgyCliPath()`（并校验用户显式配置的 `agyCliPath` 是否存在）；`engineMode === "llm-api"` 时校验 `apiBaseUrl` 与 `apiModel`（非本地端点还校验 `apiKey`）。
- **预览沙盒**：`preview/boot.tsx` 通过 `mock-node.ts` 的 `existsSync` 恒返 `false` 且 `spawn` 显式抛错，因此切到 `agy-cli` 时 `inspectEngineHealth` 必返 `healthy: false`，原因明确包含 `"预览沙盒禁调本地 agy.exe（严禁静默降级）"`，按钮提供一键**手动**切换至 `LLM API`。

### 2.5 快捷键与焦点的无冲突策略
- 全局监听挂在 `window.addEventListener("keydown", handler)`（注意在 Obsidian 中避免误拦其他插件输入，先检查事件目标是否位于 `.cd-app` 内或当前插件 Leaf 为活跃视图）。
- `isEditableTarget(e.target)` 为 `true` 时，屏蔽单键 `?`；放行 `Ctrl+K` / `Cmd+K`、`Ctrl+Enter` / `Cmd+Enter`、`Escape`、`Alt+N`、`Alt+H`、`Alt+1..7`。
- `ShortcutCheatDialog` 开启时记录 `document.activeElement`，关闭时安全调用 `.focus()` 归还焦点。

## 3. 风险与回滚预案
- **风险 1**：Obsidian 内置样式优先级高于 `.cd-app` 导致按钮/卡片颜色被覆盖。
  - **缓解**：沿用现有 `.cd-app` 高权重作用域，并在 Playwright 实测计算样式；必要时使用 `.cd-app button.cd-btn`。
- **风险 2**：`TaskQueueDock` 展开时在 `1024×768` 与左侧表单按钮重叠。
  - **缓解**：§2.2 的 `.has-dock-open` 动态底部留白 + 提交按钮右侧排布 + 12 组合 E2E `overlapArea === 0` 硬门禁。
- **风险 3**：`@property --jhua-glow-angle` 在极老 WebView 中不支持动画。
  - **缓解**：CSS 中提供静态主色描边与文字状态作为基础降级，动效仅作增强，绝非唯一信号。
- **回滚**：若 Gate 2 阻断，独立分支 `feat/v4-studio` 可回退至上一提交；生产端随时可用 `npm run rollback:v3`。
