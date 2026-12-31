# Spec 005: `jhua-ui-ux` 三主题双模、签名悬浮交互与 `QA0-01` 根治升级

- **编号**：`005-jhua-ui-ux-signature-upgrade`
- **状态**：`Draft`（待 Stage 3 Gate 2 通过后由协调者切换 `specs/CURRENT.md` 生效）
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **前置依赖**：`001-preview-sandbox-and-harness`（Stage 0）、`002-spoken-guides-and-project-ammo`（Stage 1）、`003-oral-scaffold-pressure-followup-diff`（Stage 2）、`004-foreign-l2-english-coach`（Stage 3）
- **目标版本**：CareerDrill v4.0 · Stage 4
- **设计真源**：[DESIGN.md](../../DESIGN.md) 与 `jhua-ui-ux`（`themes-and-tokens.css` / `component-patterns.md`）

## 1. 背景与目标

### 1.1 候选人真实痛点与既有缺陷账本
1. **`QA0-01` 既有遮挡硬伤（来自 [docs/exploration/qa-stage-0.md](../../docs/exploration/qa-stage-0.md)）**：
   - 在 `1440×900` 的「刷题工作台」中，触发慢批改展开右下角 `.cd-dock`（`styles.css:389-396`：`right: 20px; bottom: 20px; width: 336px; z-index: 40`）会直接覆盖两个核心提交按钮：
     - `仅提交留在本题`：重叠面积 **`3203 px²`**
     - `提交并下一题（Ctrl+Enter）`：重叠面积 **`7167 px²`（完全遮挡）**
   - 真实高强度刷题时，每提交一道题都必须先手动收起右下角队列才能点下一题，严重打断 30–60s 开口节奏。
2. **缺少低疲劳长阅读主题与图表实时联动**：
   - 现行 `styles.css` 仅硬编码 Zinc 灰黑双色；`src/chartOptions.ts` 的 `palette(isDark)` 写死固定色值，`src/ui/EChartBox.tsx` 未监听 `data-theme` 或 `body.theme-dark` 变化。
   - 长口语详答（如 `Creed v45→v70` 复盘、`moss 37/38 eval` 拆解、`KrabAgent` 边界）与 L2 英文对照阅读需要 `Sage Paper`（林间暖纸），数据分析与模拟面试需要 `Azure Lab`（晴空实验室），默认工作台需要 `Porcelain`（极简瓷白）。
3. **缺少统一悬浮教练入口与安全快捷键**：
   - 刷题卡壳时（如 `Q-001`～`Q-012` 痛点题）想快速看一眼「不剧透破题提示」或「L2 救命缓冲句」，或者确认当前 `agy-cli` / `llm-api` 引擎健康状态并手动切换，必须来回切 Tab 或进设置页；
   - 缺少 `?` 快捷键速查弹窗与 `Alt+1..7` / `Alt+H` / `Alt+N` / `Ctrl+K` 键盘流，影响临场模拟效率。

### 1.2 本次明确做什么（In Scope）
1. **三套主题预设 × 明暗双模（6 组完整视觉状态）**：
   - `Porcelain`（`porcelain`，极简瓷白 · 默认）
   - `Sage Paper`（`sage`，林间暖纸）
   - `Azure Lab`（`azure`，晴空实验室）
   - 严格采用 `jhua-ui-ux/references/themes-and-tokens.css` 精确 CSS 令牌，作用域收敛于 `.cd-app` / `[data-theme]`（**严禁污染 Obsidian 宿主全局样式**）。
   - `CareerDrillSettings` 新增持久化字段 `uiThemePreset: UiThemePreset`（默认值 `"porcelain"`），顶栏提供紧凑 pill 主题切换器（零裸 `<select>`）。
   - `src/ui/EChartBox.tsx` + `src/chartOptions.ts` 通过 `MutationObserver` 同时监听 `body.theme-dark`（`class`）与 `data-theme` 属性变化，从当前计算样式动态取值并实时 `setOption` 重绘。
2. **签名悬浮交互重构 & 永久根治 `QA0-01`**：
   - **左下角浮动任务卡（`src/ui/TaskQueueDock.tsx`）**：迁至左下角（`left: 16px; bottom: 16px; z-index: 30; width: 308px; max-width: calc(100vw - 96px)`），支持 `SmoothCollapse` 平滑折叠、**TTL 自动收起（成功 15s / 失败 30s，悬停暂停倒计时）**、`tabular-nums` 等宽已耗时、手动 `×` 关闭、单条重试与清空已完成。
   - **右下角 AI 教练悬浮球（`src/ui/AiCoachOrb.tsx`）**：`48×48px` 圆形 `.jhua-fab-orb`（`bottom-5 right-5 z-50`），支持运行态/提醒/异常三态语义光晕与未读 `tabular-nums` 角标、`Ctrl+K` / `Cmd+K` 开关、`Esc` 关闭、轻量当前题上下文标签、不剧透破题提示、L2 救命缓冲短句速查、以及 **`agy-cli` / `llm-api` 显式健康状态与手动切换入口（严禁静默降级）**。
   - **底部安全滚动留白**：`.cd-workspace-scroll` / `<main>` 预留 `padding-bottom: 96px`（`pb-24`），彻底消除 `1440×900` 与 `1024×768` 下浮层遮挡提交/追问按钮的问题。
3. **全局动效、快捷键与无障碍合规收口**：
   - 统一主缓动 `cubic-bezier(0.22, 1, 0.36, 1)`、`jhua-clickable-card`、`jhua-btn-glow-running`、以及 `@media (prefers-reduced-motion: reduce)`。
   - 新增 `src/ui/ShortcutCheatDialog.tsx`（`jhua-dialog-in`，`Esc` 关闭），实现 `?`、`Ctrl+K` / `Cmd+K`、`Ctrl+Enter` / `Cmd+Enter`、`Alt+N`、`Alt+H`、`Alt+1..7`（焦点安全：在 `<input>` / `<textarea>` / `[contenteditable]` 中打字不误触单键 `?`）。
   - 全仓库 UI 静态与 DOM 合规审计：零裸 `<select>`、零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML`、所有纯图标按钮含 `aria-label` + `title`、所有折叠触发器含 `aria-expanded`、所有数值启用 `tabular-nums`、状态色必配中文文字标签。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止写入、修改或删除** `职业OS/` 下任何文件。
- **严禁编辑 `specs/CURRENT.md`** 或已封版历史 Spec；本 Spec 仅由协调者在 Stage 3 Gate 2 通过后激活。
- 不接入外部 Google Fonts CDN、不引入任何在线遥测/埋点、不增加第三方 UI 大框架（维持 `React 18` + `lucide-react` + `echarts` + 仓库既有轻量原语）。
- 不做 `AiCoachOrb` 内的自由多轮流式聊天代理（保持轻量教练浮窗：当前题上下文 + 非剧透提示 + L2 短句 + 引擎健康与手动切换），不替候选人编造任何未核实项目指标（未核实项必须标 `待核实`）。
- 不在 Obsidian 真实环境做静默降级或自动修改 `data.json` 之外的宿主主题。

---

## 2. 功能与业务需求

### FR-001：三主题预设（`Porcelain` / `Sage Paper` / `Azure Lab`）× Light/Dark 双模
1. **类型与持久化（`src/types.ts`）**：
   - `export type UiThemePreset = "porcelain" | "sage" | "azure";`
   - `CareerDrillSettings` 新增 `uiThemePreset: UiThemePreset;`（`DEFAULT_SETTINGS.uiThemePreset = "porcelain"`）。
   - 新增纯校验函数 `normalizeUiThemePreset(raw: unknown): UiThemePreset`：仅接受 `"porcelain" | "sage" | "azure"`，脏值/缺失值/大小写异常统一安全回退 `"porcelain"`。
2. **精确 CSS 令牌真源（逐项对齐 `jhua-ui-ux/references/themes-and-tokens.css`）**：

| Token | Porcelain Light | Porcelain Dark | Sage Light | Sage Dark | Azure Light | Azure Dark |
| --- | --- | --- | --- | --- | --- | --- |
| `--background` | `#ffffff` | `#0b1120` | `#faf9f5` | `#121713` | `#f8fbff` | `#07101f` |
| `--foreground` | `#0f172a` | `#f1f5f9` | `#1c241d` | `#edf2ec` | `#0c192c` | `#e8f1ff` |
| `--sidebar` | `#f8fafc` | `#0f172a` | `#f2f4ee` | `#161d17` | `#eff5fc` | `#0b1628` |
| `--sidebar-foreground` | `#334155` | `#cbd5e1` | `#364136` | `#c7d1c6` | `#2a4365` | `#bfd2ea` |
| `--card` | `#ffffff` | `#111a2e` | `#ffffff` | `#1a221c` | `#ffffff` | `#0e1d36` |
| `--card-foreground` | `#0f172a` | `#f1f5f9` | `#1c241d` | `#edf2ec` | `#0c192c` | `#e8f1ff` |
| `--popover` | `#ffffff` | `#111a2e` | `#ffffff` | `#1a221c` | `#ffffff` | `#0e1d36` |
| `--popover-foreground` | `#0f172a` | `#f1f5f9` | `#1c241d` | `#edf2ec` | `#0c192c` | `#e8f1ff` |
| `--primary` | `#2563eb` | `#3b82f6` | `#0f766e` | `#2dd4bf` | `#1d4ed8` | `#60a5fa` |
| `--primary-foreground` | `#ffffff` | `#ffffff` | `#ffffff` | `#0e1915` | `#ffffff` | `#07101f` |
| `--secondary` | `#f1f5f9` | `#1e293b` | `#ecefe7` | `#222c24` | `#e8f0fb` | `#16294a` |
| `--secondary-foreground` | `#0f172a` | `#f1f5f9` | `#1c241d` | `#edf2ec` | `#1e3a8a` | `#e8f1ff` |
| `--muted` | `#f1f5f9` | `#1e293b` | `#f0f1eb` | `#222c24` | `#edf3fb` | `#16294a` |
| `--muted-foreground` | `#64748b` | `#94a3b8` | `#626b60` | `#96a395` | `#5b7290` | `#8ea6c8` |
| `--accent` | `#eff6ff` | `#1e293b` | `#e6f4f1` | `#1e332d` | `#e0ecff` | `#1d355e` |
| `--accent-foreground` | `#1d4ed8` | `#93c5fd` | `#0f766e` | `#5eead4` | `#1e40af` | `#93c5fd` |
| `--success` | `#16a34a` | `#22c55e` | `#15803d` | `#4ade80` | `#0d9488` | `#2dd4bf` |
| `--success-foreground` | `#ffffff` | `#052e16` | `#ffffff` | `#052e16` | `#ffffff` | `#07101f` |
| `--warning` | `#d97706` | `#f59e0b` | `#b45309` | `#fbbf24` | `#d97706` | `#fbbf24` |
| `--warning-foreground` | `#ffffff` | `#451a03` | `#ffffff` | `#451a03` | `#ffffff` | `#07101f` |
| `--destructive` | `#dc2626` | `#ef4444` | `#c2410c` | `#fb923c` | `#e11d48` | `#fb7185` |
| `--destructive-foreground` | `#ffffff` | `#ffffff` | `#ffffff` | `#121713` | `#ffffff` | `#07101f` |
| `--border` | `#e2e8f0` | `#25334d` | `#dfe2d8` | `#2c382e` | `#d5e2f2` | `#223b63` |
| `--input` | `#cbd5e1` | `#334155` | `#cbd0c3` | `#3b4a3d` | `#bfd2ea` | `#2c4a7a` |
| `--ring` | `#2563eb` | `#60a5fa` | `#0f766e` | `#2dd4bf` | `#1d4ed8` | `#60a5fa` |

   - 既有 `--cd-*` 语义变量（`--cd-bg`, `--cd-card`, `--cd-fg`, `--cd-accent`, `--cd-border`, `--cd-green`, `--cd-amber`, `--cd-red` 等）全部映射至上述标准令牌，确保 Stage 0–3 已完成视图无缝继承三主题。
   - **作用域隔离铁律**：在 `styles.css` 中统一挂载在 `.cd-app` / `.cd-app[data-theme="..."]` 与 `.theme-dark .cd-app[data-theme="..."]`（以及独立预览沙盒中 `preview/boot.tsx` 同步镜像 `data-theme` 至 `document.documentElement` 与 `.dark` / `.theme-dark` 类），**禁止直接改写 Obsidian 宿主全局 `body` 背景或他人插件变量**。
   - **双模选择器约定**：支持 `.theme-dark .cd-app[data-theme="..."]`（Obsidian 约定）与 `.dark .cd-app[data-theme="..."]`（Tailwind / `jhua-ui-ux` 约定）等价生效。
3. **顶栏紧凑主题切换器**：
   - 在 `WorkspaceApp.tsx` 顶栏右侧提供紧凑 pill 切换组（`瓷白` / `暖纸` / `晴空`），带 `role="radiogroup"` 与 `aria-label="切换界面主题预设"`，每个按钮带 `role="radio"`、`aria-checked`、`title`；或使用现有封装组件 `CustomSelect`（**严禁裸 `<select>`**）。
   - 切换立即生效并调用 `ctrl.setThemePreset(preset)` 持久化到插件设置 `data.json`（预览沙盒持久化于内存态并可通过 `window.__CAREER_DRILL_PREVIEW__.setThemePreset(preset)` 驱动）。
   - `src/settings.ts` 同步提供主题预设切换项（通过 `addDropdown` 或封装选项按钮与工作台一致）。

### FR-002：主题联动 ECharts（`src/ui/EChartBox.tsx` & `src/chartOptions.ts`）
1. **动态令牌读取**：
   - 新增纯工具 `readChartThemeTokens(el?: Element | null): ChartThemeTokens`（位于 `src/chartOptions.ts`），从 `getComputedStyle(el ?? document.documentElement)` 动态读取 `--foreground`、`--muted-foreground`、`--border`、`--card`、`--primary`、`--success`、`--warning`、`--destructive`、`--secondary`。
   - 当处于无 DOM 的 Node 单元测试环境或 CSS 变量为空时，安全回退到对应 `preset + isDark` 的内置精确色板（与上表 100% 一致）。
2. **`MutationObserver` 双源监听**：
   - `src/ui/EChartBox.tsx` 内部维护 `themeVersion` 状态，同时观察：
     1. `document.body` 的 `attributes: ["class", "data-theme"]`（响应 Obsidian `theme-dark` / `theme-light` 切换）；
     2. `document.documentElement` 的 `attributes: ["class", "data-theme"]`（响应 `preview/` 与 `.dark` 切换）；
     3. 容器最近的 `[data-theme]` 祖先节点（`.cd-app`）的 `attributes: ["data-theme", "class"]`。
   - 任一属性变更即递增 `themeVersion` 并触发可选回调 `onThemeChange` / 通过 React Context 或 `useThemeSnapshot()` 让 `WorkspaceApp` 重新计算 `buildDonutOption`、`buildRadarOption`、`buildTrendOption`、`buildModuleStackedBarOption`，即时更新 `textStyle`、`axisLine`、`splitLine`、`tooltip`（`backgroundColor: card`, `borderColor: border`, `textStyle.color: foreground`）与系列主色。
   - **生命周期安全**：组件卸载时必须同时调用 `themeObserver.disconnect()`、`resizeObserver.disconnect()` 和 `chart.dispose()`，零内存泄漏。

### FR-003：`TaskQueueDock` 左下角重定位与 TTL 自动收起（根治 `QA0-01`）
1. **定位与响应式约束**：
   - 在独立视口下等价于 `left: 16px; bottom: 16px; z-index: 30; width: 308px; max-width: calc(100vw - 96px)`；
   - 在 `.cd-workspace-shell` 内使用 `position: absolute; left: 16px; bottom: 16px; z-index: 30; width: 308px; max-width: calc(100% - 96px);`（留足至少 `96px` 给右下角 `48px` AI 悬浮球与间距，**永不跨屏侵入其他 Obsidian 窗格，且在任何窄屏下绝不与右侧悬浮球相撞**）。
   - 收起态 pill `.cd-dock-pill` 同样固定于左下角 `left: 16px; bottom: 16px; z-index: 30`。
2. **平滑折叠与动效**：
   - 展开/收起采用 `.jhua-collapse`（`grid-template-rows: 0fr -> 1fr`, `280ms`, `cubic-bezier(0.22, 1, 0.36, 1)`）与旋转箭头 `.jhua-chevron`，触发按钮补齐 `aria-expanded`、`aria-label` 与 `title`。
   - 卡片表面样式采用 `border-radius: 12px`、半透明毛玻璃 `backdrop-filter: blur(12px)`、`jhua-dialog-in` 入场动效。
3. **等宽计时与状态信号**：
   - 运行中任务必须实时递增显示 `tabular-nums` 等宽秒数（如 `12s`，每秒更新一次或由控制器驱动）+ 旋转图标 + 任务 ID/标题截断 + 文字状态标签（禁止只靠颜色区分）。
   - 进行中的长任务提交按钮同步支持 `.jhua-btn-glow-running` 流光旋转边框，且保留文字与计数。
4. **TTL 自动收起与悬停暂停（纯可测计时逻辑）**：
   - 当全部任务完成（`running === 0 && queued === 0`）且面板处于展开态时，自动启动收起倒计时：
     - 全成功（`error === 0`）：默认 **`15000ms`（15s）**；
     - 含失败（`error > 0`）：默认 **`30000ms`（30s）**。
   - **悬停暂停铁律**：鼠标移入（`onMouseEnter`）或键盘聚焦（`onFocusCapture`）时立即暂停倒计时（保留剩余毫秒数，并在 UI 可见微弱提示如 `已暂停自动收起` 或暂停图标）；移出（`onMouseLeave`）后从剩余时间继续计时。
   - 面板右上角提供手动关闭/收起 `×` 按钮（`aria-label="收起任务队列"`, `title="收起任务队列"`），以及 `清空已完成` 按钮（`aria-label="清空已完成任务"`）。
   - 抽离纯函数/状态计算器 `computeDockAutoCollapseDelayMs(counts)` 与 `DockTtlTimer` 逻辑，便于单元测试验证 15s / 30s / 悬停暂停 / 新任务入队重置。

### FR-004：右下角 `AiCoachOrb.tsx`（AI 教练悬浮球与轻量面板）
1. **球体视觉与定位**：
   - `.jhua-fab-orb`：在 `.cd-workspace-shell` 内固定于右下角 `right: 20px; bottom: 20px; z-index: 50`（独立预览全视口等价于 `fixed bottom-5 right-5 z-50`），`width: 48px; height: 48px; border-radius: 9999px`。
   - 图标采用 `lucide-react`（如 `<Bot size={20} />` / `<Sparkles size={20} />`），禁用 Emoji。
   - 必带 `aria-label`（随开合态动态切换 `"打开 AI 教练助手 (Ctrl+K)"` / `"收起 AI 教练助手 (Esc)"`）、`title`、`aria-expanded={open}`、`aria-controls="cd-ai-coach-panel"`。
   - **三态语义光晕 + 角标**：
     - 有批改任务运行中：`is-running`（主色光晕，不依赖单一旋转动画）；
     - 有未读批改完成通知：`has-notice`（成功绿光晕）+ 右上角 `tabular-nums` 未读数字徽标（面板展开时清零）；
     - 有失败任务或当前评分引擎不可用：`has-notice has-error`（错误红光晕）。
2. **快捷键**：
   - `Ctrl+K` / `Cmd+K`：切换面板展开/收起（`e.preventDefault()`，即使焦点在作答框内也响应）；
   - `Escape`：面板展开时优先关闭面板并把焦点归还球体按钮（不破坏其他独立弹层逻辑）。
3. **轻量面板内容（严格防剧透 & 反幻觉）**：
   - 入场动效 `jhua-popover-in` / `jhua-dialog-in`，定位在球体正上方（`right: 20px; bottom: 80px; z-index: 50; width: 360px; max-width: calc(100% - 32px); max-height: min(520px, calc(100% - 108px)); overflow-y: auto`）。
   - **区块 A — 当前题轻量上下文标签（Context Chips）**：
     - 紧凑展示：当前 Tab 中文名、当前题号（如 `Q-001`）、Track/模块、当前掌握状态徽标（绿/黄/红/未刷，带中文文字）、当前语言模式（`中文口述` / `L2 英语`）。
   - **区块 B — 不剧透破题提示（Non-Spoiler Hint）**：
     - 默认折叠（`SmoothCollapse` + `aria-expanded`），点击仅展示 `SpokenGuideEntry.oneLiner` / `ammoHint` / 题干核心关键词或通用结构骨架（`结论 → 真实案例 → 边界取舍`）；
     - **严禁直接剧透完整 `ideal_answer_zh` / `ideal_answer_en` 或 `anchor` 全文**。无专属详答时明确显示「暂无专属破题卡，建议先搭三步骨架：一句结论 → 一个真实项目动作 → 一个诚实边界」。
   - **区块 C — L2 实用短句速查**：
     - 展示 3–5 条精简 L2 救命缓冲句（优先读取 `SpokenGuideBundle.l2BufferLines`，缺失时复用 Stage 3 内建只读常量），每条支持一键 `复制`（失败时内联提示，零 `alert()`）或 `插入草稿`（当前激活作答框非空安全追加，零 XSS / 零覆盖）。
   - **区块 D — 引擎健康状态与手动切换（严禁静默降级！）**：
     - 明确展示当前选中引擎（`AGY CLI` / `LLM API`）+ 健康状态文字徽标（`可用` / `未检测` / `异常` / `待配置`）：
       - `agy-cli`：调用健康检查接口（桌面插件调用 `detectAgyCliPath()`，预览沙盒显式返回不可用原因 `预览沙盒禁调本地 agy.exe`）；不可用时渲染克制错误卡，写明 **失败原因 + 设置路径指引 + 一键手动切换到 `LLM API` 按钮**；
       - `llm-api`：检查 `apiBaseUrl` / `apiKey` / `apiModel` 是否完整；缺失时渲染错误卡并给出配置入口。
     - **铁律**：切换必须由用户显式点击触发并写入设置，**严禁后台偷偷将 `agy-cli` 回退到 `llm-api`，严禁在失败时伪造假评分**。
     - 严禁编造任何未核实指标（若涉及 `职业OS` 关联项目且标 `hasUnverified`，显式附带 `待核实` 标签）。

### FR-005：滚动底部避让（`QA0-01` 双保险）
- `.cd-workspace-scroll`（所有 Tab 主内容滚动容器，含 `刷题工作台`、`模拟面试`、`作答记录`、`题库总览`、`数据仪表盘`、`经验与校准`、`外企英语`）统一设置 **`padding-bottom: 96px`**（原为 `84px`）。
- 保证在 `1440×900` 和 `1024×768` 两个视口下，即使滚动到页底、**同时展开左下角 `.cd-dock` 与显示右下角 `.jhua-fab-orb`**，页面上的主提交按钮、追问提交按钮及关键表单操作按钮均具有完全无遮挡的可点击区域（交集面积 `=== 0 px²`）。

### FR-006：全局动效、快捷键矩阵与 `ShortcutCheatDialog.tsx`
1. **统一动效原语（对齐 `jhua-ui-ux/references/themes-and-tokens.css`）**：
   - 全局曲线变量：`--jhua-ease-out: cubic-bezier(0.22, 1, 0.36, 1)`、`--jhua-ease-pop: cubic-bezier(0.16, 1, 0.3, 1)`、`--jhua-dur-fast: 150ms`、`--jhua-dur-base: 200ms`、`--jhua-dur-panel: 280ms`、`--jhua-dur-collapse: 280ms`。
   - 提供并应用：`.jhua-clickable-card`（可点击题卡/项目卡/报告卡）、`.jhua-collapse` / `.jhua-chevron`（平滑折叠）、`.jhua-popover-in`、`.jhua-dialog-in`、`.jhua-btn-glow-running`（`@property --jhua-glow-angle` 旋转流光边框，带文字与计时双信号）。
   - 全局 `@media (prefers-reduced-motion: reduce)`（收敛 `animation-duration` / `transition-duration` 到 `0.01ms` 并禁用 `scroll-behavior: smooth`）。
2. **快捷键分发器（`src/shortcuts.ts` 纯判定函数 + `WorkspaceApp.tsx` 监听）**：
   - `isEditableTarget(target: EventTarget | null): boolean`：准确识别 `<input>`、`<textarea>`、`<select>`、`isContentEditable` 及带 `role="textbox"` 的节点。
   - **完整快捷键表**：

| 快捷键 | 动作 | 输入框聚焦时是否触发 | 备注 |
| --- | --- | --- | --- |
| `?`（即 `key === "?"`） | 打开/关闭 `ShortcutCheatDialog` | **否（严禁拦截打字！）** | `ctrlKey`/`metaKey`/`altKey` 按下时不触发 |
| `Ctrl+K` / `Cmd+K` | 展开/收起 `AiCoachOrb` | 是（`preventDefault`） | 与 `jhua-ui-ux` 约定一致 |
| `Escape` | 按层级关闭顶层浮层：`ShortcutCheatDialog` → `AiCoachOrb` → `CustomSelect`/抽屉 | 是 | 单次只关最顶层 |
| `Ctrl+Enter` / `Cmd+Enter` | 提交当前作答评分（或当前追问） | 是 | 与既有工作室习惯一致 |
| `Alt+N` | 跳到下一题 | 是（`preventDefault`） | 仅在有题槽的刷题/英语视图生效 |
| `Alt+H` | 切换当前题「不剧透破题提示」折叠态 | 是（`preventDefault`） | 无专属提示时仍展开通用骨架提示 |
| `Alt+1` | 切到 Tab 1：`刷题工作台` (`studio`) | 是（`preventDefault`） | 索引越界安全忽略 |
| `Alt+2` | 切到 Tab 2：`模拟面试` (`mock`) | 是（`preventDefault`） | |
| `Alt+3` | 切到 Tab 3：`作答记录` (`history`) | 是（`preventDefault`） | |
| `Alt+4` | 切到 Tab 4：`题库总览` (`bank`) | 是（`preventDefault`） | |
| `Alt+5` | 切到 Tab 5：`数据仪表盘` (`analytics`) | 是（`preventDefault`） | |
| `Alt+6` | 切到 Tab 6：`经验与校准` (`inbox`) | 是（`preventDefault`） | |
| `Alt+7` | 切到 Tab 7：`外企英语` (`english`) | 是（`preventDefault`） | 若 Tab 列表中存在 `english` 则切换 |

   - 顶栏右侧同时提供 `?` 快捷键入口按钮（`Keyboard` SVG 图标，`aria-label="快捷键速查 (?)"`, `title="快捷键速查 (?)"`）。
   - `ShortcutCheatDialog.tsx` 使用居中克制弹窗 + 轻背景遮罩 + `.jhua-dialog-in` 入场 + `role="dialog"` + `aria-modal="true"` + `aria-labelledby` + `Esc` 与点击遮罩关闭 + 打开时焦点落入弹窗、关闭时焦点归还触发源。

### FR-007：全仓库无障碍与反模式合规审计
- 严格执行以下 **零容忍检查清单**（覆盖 `src/`、`preview/` 与新组件）：
  1. 零裸 `<select>`（全部走 `CustomSelect` 或 accessible pill radiogroup）；
  2. 零 `window.alert()` / `window.confirm()` / `window.prompt()`；
  3. 零 `dangerouslySetInnerHTML`；
  4. 零外部 Google Fonts CDN；
  5. 所有纯图标 `<button>` 必须具备非空 `aria-label` 与 `title`；
  6. 所有折叠/展开触发器必须具备 `aria-expanded`（`true`/`false`）；
  7. 所有分数、耗时、倒计时、计数、进度、徽标数字、字数、预估时长启用 `font-variant-numeric: tabular-nums`；
  8. 所有状态色徽章（绿/黄/红/运行中/错误）必须同时附带中文文字标签。

---

## 3. 验收与测试契约（For TP / QA）

### 3.1 Happy Path（核心黄金路径 `GJ-01`～`GJ-06`）
- **`GJ-01` 三主题 × 双模即时切换与持久化**：
  - 依次在顶栏切换 `瓷白 (porcelain)` → `暖纸 (sage)` → `晴空 (azure)`，并在每个预设下切换 Light / Dark（共 6 组合）。
  - 断言：`.cd-app` 的 `data-theme` 与 `body` 类名同步更新；`getComputedStyle(.cd-app).getPropertyValue("--background")`、`--primary`、`--card`、`--border` 精确匹配 FR-001 令牌表（hex 值归一化比对）；刷新/重读设置后 `uiThemePreset` 保持不变。
- **`GJ-02` ECharts 实时重绘**：
  - 切到「数据仪表盘」，在 `porcelain/light` → `sage/dark` → `azure/light` 切换后，无需刷新页面，所有 `<canvas>` 存在且宽高 `> 0`，且通过导出选项/像素采样确认图表颜色（如 `tooltip` / `series` / 背景文字对比度）随主题实际变化，零报错、零 `ResizeObserver loop` 异常。
- **`GJ-03` `QA0-01` 根治验证（左下角 `TaskQueueDock` 生命周期）**：
  - 在 `slow` 模式下触发一次或两次后台批改。
  - 断言：`.cd-dock` 渲染于左下角（`rect.left <= 32` 且靠近底边）；运行中实时显示 `tabular-nums` 秒数且悬停不消失；完成后成功态 15s / 失败态 30s 自动收起；在 5s 处悬停 `mouseenter` 保持超过 16s 仍保持展开，移出 `mouseleave` 后恢复计时并收起；点击 `×` 立即收起。
- **`GJ-04` `AiCoachOrb` 交互与无静默降级**：
  - 按 `Ctrl+K` 打开右下角 `.jhua-fab-orb` 面板；确认显示当前题上下文标签（如 `Q-001`、Track、掌握状态中文徽标）；展开「不剧透破题提示」确认不包含完整标杆答案；点击 L2 救命缓冲句「插入草稿」安全追加且不覆盖已有内容。
  - 当引擎设为 `agy-cli` 且不可用时（如预览沙盒），确认显示红光晕 `has-notice has-error` 与明确错误原因卡片（含 `"预览沙盒禁调本地 agy.exe"` 与 `"严禁静默降级"` 语义），**未自动切换为 `llm-api`**；点击手动切换按钮后才显式切至 `llm-api`。
  - 按 `Esc` 关闭面板并归还焦点。
- **`GJ-05` 快捷键与 `ShortcutCheatDialog`**：
  - 在非输入区按 `?` 弹出 `ShortcutCheatDialog`（含 `role="dialog"` 与 `jhua-dialog-in`）；按 `Esc` 关闭。
  - 在作答 `<textarea>` 内输入 `Why? Really?` 断言弹窗 **未打开**。
  - 验证 `Alt+1`..`Alt+7` 正确切换 Tab、`Alt+H` 切换提示折叠态、`Alt+N` 切至下一题、`Ctrl+Enter` 提交作答。
- **`GJ-06` 全站滚动留白与无障碍**：
  - 滚动到刷题工作台及外企英语页底部，所有核心操作按钮完全可见可点，无遮挡。

### 3.2 Edge / 畸形输入与单元测试 DDT（`DDT-01`～`DDT-18`）
| 用例 | 输入 / 条件 | 预期结果 |
| --- | --- | --- |
| `DDT-01` | `normalizeUiThemePreset(undefined)` / `null` / `""` / `123` / `"neon"` / `"SAGE"` | 全部安全回退 `"porcelain"`，不抛错 |
| `DDT-02` | `normalizeUiThemePreset("sage")` / `"azure"` / `"porcelain"` | 精确返回对应合法值 |
| `DDT-03` | `readChartThemeTokens(null)`（无 DOM Node 环境）+ 6 组 `(preset, isDark)` | 返回与 FR-001 令牌表一致的非空十六进制色板，无 `ReferenceError` |
| `DDT-04` | `computeDockAutoCollapseDelayMs({ running: 1, queued: 0, done: 0, error: 0 })` | 返回 `null`（运行中禁止自动收起） |
| `DDT-05` | `computeDockAutoCollapseDelayMs({ running: 0, queued: 0, done: 2, error: 0 })` | 返回 `15000` |
| `DDT-06` | `computeDockAutoCollapseDelayMs({ running: 0, queued: 0, done: 1, error: 1 })` | 返回 `30000`（有失败延长至 30s） |
| `DDT-07` | `DockTtlTimer`：15s 倒计时在 6s 处 `pause()`，经过 20s 仍未收起；`resume()` 后再经过 9s 触发收起 | 悬停暂停精确冻结剩余毫秒数，零早触发 |
| `DDT-08` | `DockTtlTimer`：完成态倒计时期间新任务入队 `cancel()` | 立即取消旧倒计时 |
| `DDT-09` | `isEditableTarget`：`<input>`、`<textarea>`、`<select>`、`contentEditable=true`、`role="textbox"` | 全部返回 `true`；`<div>` / `<button>` / `null` 返回 `false` |
| `DDT-10` | `resolveShortcutAction({ key: "?", target: textarea })` | 返回 `null`（绝不劫持输入） |
| `DDT-11` | `resolveShortcutAction({ key: "?", target: body })` | 返回 `{ type: "toggle-shortcuts" }` |
| `DDT-12` | `resolveShortcutAction({ key: "k", ctrlKey: true, target: textarea })` 与 `metaKey: true` | 均返回 `{ type: "toggle-coach-orb" }` |
| `DDT-13` | `resolveShortcutAction({ key: "Escape", ... })` 叠加多层浮层 | 严格按优先级一次只关闭最顶层：`ShortcutCheatDialog` → `AiCoachOrb` |
| `DDT-14` | `resolveShortcutAction({ key: "7", altKey: true })` 在仅 6 个 Tab 与 7 个 Tab 两种配置下 | 7 Tab 切换 `english`；6 Tab 安全返回 `null` 不越界 |
| `DDT-15` | `buildNonSpoilerHint(entry, question)` 含完整 `ideal_answer_zh` / `anchor` 与 XSS 字符串 `<img src=x onerror=alert(1)>` | 不泄露标杆全文，纯文本安全渲染零 HTML 注入 |
| `DDT-16` | `AiCoachOrb` 插入 L2 短句：草稿为空、已有中文、已有同句重复、超长 5000 字 | 无损追加、去重、无覆盖、不卡顿 |
| `DDT-17` | `AiCoachOrb` 引擎健康态：`agy-cli` 缺失 / `llm-api` 缺 Key / 正常 | 状态精准映射为文字标签 + 错误原因 + 手动切换入口，零静默降级 |
| `DDT-18` | `src/chartOptions.ts` 四类图表构建函数（Donut/Radar/Trend/StackedBar）传入自定义 `ChartThemeTokens` | 返回合法 option 且 `tooltip.backgroundColor` / `textStyle.color` / `lineStyle.color` 精确使用传入令牌 |

### 3.3 Mock 契约（`preview/` 沙盒隔离与零静默降级）
1. `window.__CAREER_DRILL_PREVIEW__` 扩展可选只读/控制钩子：`setThemePreset(preset)`、`getThemePreset()`、`setEngineMode(mode)`（仅用于测试 `agy-cli` 不可用时的显式错误 UI 与手动切换路径）。
2. 在 `preview/` 中切换为 `agy-cli` 时，健康检查必须明确返回不可用（原因含 `"预览沙盒禁调本地 agy.exe"` 与 `"严禁静默降级"`），绝不偷偷走 `http://preview.mock/`。
3. ECharts 预览沙盒不发任何外网请求（`externalReqs === []`），所有颜色从本地 CSS 令牌读取。
4. Obsidian Vault 路径 100% 不可达、只读校验无字节/时间漂移。

### 3.4 Playwright E2E 包围盒非重叠与 12 组合全矩阵断言
> **强制覆盖：3 主题预设 (`porcelain` / `sage` / `azure`) × 2 模式 (`light` / `dark`) × 2 视口 (`1440×900` / `1024×768`) = 12 组合矩阵！**

对每个组合在 `刷题工作台`（展开 `.cd-dock` 处于 `slow` 运行态 + 渲染 `.jhua-fab-orb` + 滚动到底部）执行精确几何断言：

```ts
function overlapArea(a: DOMRect, b: DOMRect): number {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return x * y;
}
```

1. **`.cd-dock` 与所有提交/追问按钮零重叠**：
   - `overlapArea(dockRect, submitStayBtnRect) === 0`
   - `overlapArea(dockRect, submitNextBtnRect) === 0`
   - 若存在追问提交按钮：`overlapArea(dockRect, followUpSubmitBtnRect) === 0`
2. **`.jhua-fab-orb` 与所有提交/追问按钮零重叠**：
   - `overlapArea(orbRect, submitStayBtnRect) === 0`
   - `overlapArea(orbRect, submitNextBtnRect) === 0`
   - 若存在追问提交按钮：`overlapArea(orbRect, followUpSubmitBtnRect) === 0`
3. **`.cd-dock` 与 `.jhua-fab-orb` 互不重叠**：
   - `overlapArea(dockRect, orbRect) === 0`
   - 位置约束：`dockRect.left <= 32`（严格靠左），`viewportWidth - orbRect.right <= 32`（严格靠右），`orbRect.width === 48 && orbRect.height === 48`。
4. **无水平溢出滚动条**：`scrollEl.scrollWidth <= scrollEl.clientWidth + 1` 与 `document.documentElement.scrollWidth <= window.innerWidth + 1`。
5. **运行时零异常与零外网请求**：`console.error === 0`、`pageerror === 0`、非 `127.0.0.1` 请求 === `0`。
6. **DOM 合规扫描**：
   - `document.querySelectorAll("select").length === 0`
   - 纯图标按钮全部含非空 `aria-label` 与 `title`
   - 折叠触发按钮全部含 `aria-expanded`
   - `tabular-nums` 在计时器/分数/未读角标上计算样式为 `"tabular-nums"`
   - 启用 `prefers-reduced-motion: reduce` 模拟下，关键元素 `animation-duration` / `transition-duration` 收敛至 `<= 0.01ms`（或 `0s`）。
